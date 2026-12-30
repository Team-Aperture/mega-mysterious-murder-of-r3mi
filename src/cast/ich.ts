import * as THREE from 'three';
import type { EaseSpec } from '../engine/ease';
import { blocked, flattenPose, type ClipDef, type PoseSpec } from '../rig/clip';
import type { BoneDef, Rig } from '../rig/rig';
import { SEAT } from '../set/layout';
import { ball, box, capsule, disc, group, haloSprite, haloTexture, lathe, mesh, noShadow, ring, tube, RAD } from '../three/geo';
import { cloth, drawTexture, glass, glow, metal, PAL, plastic, rubber } from '../three/materials';
import { Lag, type Actor, type CharacterDef, type CharacterParts, type Feature, type Led } from './actor';

/**
 * ICH, the player: a small person in a long ochre coat with the hood up (the figure of KA-III,
 * rebuilt as a stop-motion puppet). Under the hood there is only shadow: no eyes, no mouth, no
 * face. A leather strap runs from the left shoulder to the right hip and carries a dim amber
 * lamp; a small pack hangs on it at the back.
 *
 * 1.62 m to the top of the hood. Model space: faces +Z, the left side is +X, feet on y = 0.
 *
 * The rest pose is the relaxed standing pose (soft knees, arms a little off the body, mittens
 * half closed), so a clip that keys nothing at all already stands properly, and the small
 * accents (`talk`, `nod`, `shrug`) work both as base clips and as additive overlays.
 *
 * The lower coat is ten rigid pieces of cloth on their own bones: front, side and back panels,
 * hinged at the belt, the front and side ones with a second piece hinged at knee height. The
 * `Skirt` feature lets them hang, pushes them out of the way of the legs and lets them swing a
 * beat late (see below).
 *
 * Things the story can show (`props`): `hat` (on its own bone on top of the hood, it wobbles),
 * `magnifier` and `tin` (both in the right hand; the mitten closes around whichever is shown).
 */

/* ------------------------------------------------------------------ proportions */

const HIP_Y = 0.82;
/** The chest turns and leans around this point above the hips (the belt). */
const WAIST = 0.085;
const THIGH = 0.385;
const SHIN = 0.37;
const ANKLE = 0.085;
const HIP_X = 0.07;
const SHOULDER: [number, number, number] = [0.164, 0.246, 0];
const UPPER = 0.245;
const FORE = 0.235;
/** Top of the hood above the neck pivot. */
const HOOD_TOP = 0.37;
/** Face opening of the hood: centre height above the neck, height, half width, and how square the oval is. */
const FACE = { y: 0.122, h: 0.31, w: 0.108, p: 2.7 };
/** Where eyes would be, above the neck pivot. */
const EYE_Y = 0.16;

// soft knees: the legs are a little longer than the distance from hip to ankle
const REACH0 = HIP_Y - ANKLE;
const KNEE_X = (THIGH * THIGH - SHIN * SHIN + REACH0 * REACH0) / (2 * REACH0);
const KNEE_H = Math.sqrt(THIGH * THIGH - KNEE_X * KNEE_X);
/** Rest angles (degrees): thigh forward of vertical, shin behind vertical. */
const THIGH_REST = Math.asin(KNEE_H / THIGH) / RAD;
const SHIN_REST = Math.asin(KNEE_H / SHIN) / RAD;

/* ------------------------------------------------------------------ the lower coat */

/** Belt line, fold line (where the second pieces hang) and hem, in pelvis space. */
const SK_TOP = 0.072;
const SK_FOLD = -0.278;
const SK_HEM = -0.52;
/**
 * Cross-section of the coat at a height: half width, half depth, and how square it is
 * (2 = an ellipse, as at the belt; further down the front, sides and back flatten, which is what
 * lets the rigid pieces fold along straight lines). An A-line: it widens toward the hem.
 */
function skirtSection(y: number): [number, number, number] {
  const t = (SK_TOP - y) / (SK_TOP - SK_HEM);
  // (a little extra width just below the belt keeps the hips inside)
  return [0.163 + 0.066 * t + 0.01 * Math.min(1, t / 0.14), 0.127 + 0.083 * t, 2.4 + 0.7 * Math.min(1, t / 0.2)];
}
/** Point on the coat: `a` is measured from the front (+Z) toward the left (+X), radians. */
function skirtPoint(a: number, y: number, off = 0): THREE.Vector3 {
  const [rx, rz, n] = skirtSection(y);
  const s = Math.sin(a), c = Math.cos(a);
  return new THREE.Vector3((rx + off) * Math.sign(s) * Math.pow(Math.abs(s), 2 / n), y, (rz + off) * Math.sign(c) * Math.pow(Math.abs(c), 2 / n));
}

interface PanelDef {
  name: string;
  /** Angular range in degrees (front = 0, left = 90). */
  a0: number;
  a1: number;
  /** Which way the panel swings out (degrees: 0 forward, 90 left, 180 back). */
  yaw: number;
  /** Radial offset, so that neighbours overlap without fighting. */
  off: number;
  /** A second piece below the fold line. */
  two: boolean;
  /** Carries the dark edge of the front opening on this end (0 = a0, 1 = a1). */
  edge?: 0 | 1;
  /**
   * A gusset on this end: cloth that runs from the edge back into the coat, behind the
   * neighbouring panel. When the panel swings out it is what closes the gap, like a pleat.
   */
  gusset?: 0 | 1;
}
const PANELS: PanelDef[] = [
  { name: 'skirtFL', a0: -0.7, a1: 47, yaw: 0, off: 0.002, two: true, edge: 0, gusset: 1 },
  { name: 'skirtFR', a0: -47, a1: 0.7, yaw: 0, off: 0, two: true, gusset: 0 },
  { name: 'skirtBL', a0: 133, a1: 179.5, yaw: 180, off: 0, two: false, gusset: 0 },
  { name: 'skirtBR', a0: -179.5, a1: -133, yaw: 180, off: 0, two: false, gusset: 1 },
  { name: 'skirtSL', a0: 45, a1: 135, yaw: 90, off: 0.006, two: true },
  { name: 'skirtSR', a0: -135, a1: -45, yaw: -90, off: 0.006, two: true },
];

/** Hinge of a panel piece whose top edge is at height `y` (pelvis space). */
function panelHinge(p: PanelDef, y: number): THREE.Vector3 {
  if (Math.abs(p.yaw) === 90) return skirtPoint(((p.a0 + p.a1) / 2) * RAD, y, p.off);
  // front and back panels swing straight forward / back: hinge on the chord of the top edge
  return skirtPoint(p.a0 * RAD, y, p.off).add(skirtPoint(p.a1 * RAD, y, p.off)).multiplyScalar(0.5);
}
function toPanel(p: PanelDef, v: THREE.Vector3, hinge: THREE.Vector3): THREE.Vector3 {
  return v.sub(hinge).applyAxisAngle(UP, -p.yaw * RAD);
}
const UP = new THREE.Vector3(0, 1, 0);

function skirtBones(): BoneDef[] {
  const out: BoneDef[] = [];
  for (const p of PANELS) {
    const h = panelHinge(p, SK_TOP);
    out.push({ name: p.name, parent: 'pelvis', at: [h.x, h.y, h.z], rot: [0, p.yaw, 0] });
    if (p.two) {
      const h2 = toPanel(p, panelHinge(p, SK_FOLD), h);
      out.push({ name: `${p.name}2`, parent: p.name, at: [h2.x, h2.y, h2.z] });
    }
  }
  return out;
}

export const ICH_BONES: BoneDef[] = [
  { name: 'root', at: [0, 0, 0] },
  { name: 'pelvis', parent: 'root', at: [0, HIP_Y, 0] },
  { name: 'chest', parent: 'pelvis', at: [0, WAIST, 0] },
  { name: 'neck', parent: 'chest', at: [0, 0.3, 0] },
  { name: 'head', parent: 'neck', at: [0, 0.045, 0] },
  // where the gaze is measured from: the middle of the face opening
  { name: 'gaze', parent: 'head', at: [0, EYE_Y, 0.1] },
  { name: 'hat', parent: 'head', at: [0, HOOD_TOP - 0.008, -0.014] },
  { name: 'pack', parent: 'chest', at: [0, 0.2, -0.128] },
  { name: 'armL', parent: 'chest', at: SHOULDER, rot: [0, 0, 7] },
  { name: 'foreL', parent: 'armL', at: [0, -UPPER, 0], rot: [-14, 0, 0] },
  { name: 'handL', parent: 'foreL', at: [0, -FORE, 0], rot: [0, -90, 0] },
  { name: 'fingersL', parent: 'handL', at: [0, -0.074, 0.004], rot: [-18, 0, 0] },
  { name: 'armR', parent: 'chest', at: [-SHOULDER[0], SHOULDER[1], SHOULDER[2]], rot: [0, 0, -7] },
  { name: 'foreR', parent: 'armR', at: [0, -UPPER, 0], rot: [-14, 0, 0] },
  { name: 'handR', parent: 'foreR', at: [0, -FORE, 0], rot: [0, 90, 0] },
  { name: 'fingersR', parent: 'handR', at: [0, -0.074, 0.004], rot: [-18, 0, 0] },
  { name: 'legL', parent: 'pelvis', at: [HIP_X, 0, 0], rot: [-THIGH_REST, 0, 0] },
  { name: 'shinL', parent: 'legL', at: [0, -THIGH, 0], rot: [THIGH_REST + SHIN_REST, 0, 0] },
  { name: 'footL', parent: 'shinL', at: [0, -SHIN, 0], rot: [-SHIN_REST, 0, 0] },
  { name: 'legR', parent: 'pelvis', at: [-HIP_X, 0, 0], rot: [-THIGH_REST, 0, 0] },
  { name: 'shinR', parent: 'legR', at: [0, -THIGH, 0], rot: [THIGH_REST + SHIN_REST, 0, 0] },
  { name: 'footR', parent: 'shinR', at: [0, -SHIN, 0], rot: [-SHIN_REST, 0, 0] },
  ...skirtBones(),
];

/* ------------------------------------------------------------------ modelling helpers */

/** Weave cells per metre / 32: how often the 128 px fabric tile repeats per metre. */
const WEAVE = 7;

/** Rescales the UVs of a generated shape so that the fabric has the same grain everywhere. */
function weave<T extends THREE.Mesh>(m: T, around: number, along: number): T {
  const uv = m.geometry.getAttribute('uv') as THREE.BufferAttribute;
  const su = Math.max(1, Math.round(around * WEAVE)), sv = along * WEAVE;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  return m;
}

/** Bakes several meshes (built with the modelling kit under a scratch parent) into one. */
function fuse(mat: THREE.Material, parent: THREE.Object3D, parts: THREE.Mesh[]): THREE.Mesh {
  const baked = parts.map((m) => {
    m.updateMatrix();
    m.removeFromParent();
    return (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix);
  });
  return mesh(joined(baked), mat, parent);
}

/** Joins non-indexed geometries that carry the same attributes into one. */
function joined(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const out = new THREE.BufferGeometry();
  for (const name of Object.keys(parts[0].attributes)) {
    const size = parts[0].getAttribute(name).itemSize;
    const data: number[] = [];
    for (const g of parts) data.push(...(g.getAttribute(name).array as ArrayLike<number> as number[]));
    out.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
  }
  return out;
}

/** Samples a smooth profile given as [radius, y] (y rising) and returns a lookup radius(y). */
function profile(pts: Array<[number, number]>, n = 40): { pts: THREE.Vector2[]; r: (y: number) => number } {
  const p = new THREE.SplineCurve(pts.map(([r, y]) => new THREE.Vector2(r, y))).getPoints(n);
  const r = (y: number): number => {
    if (y <= p[0].y) return p[0].x;
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1], b = p[i];
      if (y <= b.y && b.y > a.y) return a.x + (b.x - a.x) * Math.max(0, (y - a.y) / (b.y - a.y));
    }
    return p[p.length - 1].x;
  };
  return { pts: p, r };
}

/** Torso profile in chest space: [half width, y]. The depth is the width times TORSO_FLAT. */
const TORSO_FLAT = 0.76;
const TORSO = profile([
  [0.0, -0.06], [0.1, -0.055], [0.15, -0.03], [0.158, 0.0], [0.166, 0.1], [0.168, 0.185], [0.158, 0.235],
  [0.132, 0.272], [0.09, 0.298], [0.0, 0.312],
], 36);
const torsoR = TORSO.r;
/** Point and outward normal on the torso at angle `t` (0 = front, toward the left) and height y. */
function torsoAt(t: number, y: number, p: THREE.Vector3, n: THREE.Vector3): void {
  const r = Math.max(0.02, torsoR(y));
  const slope = (torsoR(y + 0.004) - torsoR(y - 0.004)) / 0.008;
  p.set(r * Math.sin(t), y, r * TORSO_FLAT * Math.cos(t));
  n.set(Math.sin(t) / r, -slope / r, Math.cos(t) / (TORSO_FLAT * r)).normalize();
}

/**
 * The chest strap: a band that lies on the torso along a tilted plane (high on the left
 * shoulder, low on the right hip). Returns the geometry and the place for the lamp.
 */
function strapGeometry(width: number, lift: number): { geo: THREE.BufferGeometry; plane: (x: number) => number } {
  // through the left shoulder next to the neck and the right hip just above the belt
  const hi: [number, number] = [0.105, 0.29], lo: [number, number] = [-0.157, 0.036];
  const k = (hi[1] - lo[1]) / (hi[0] - lo[0]);
  const y0 = lo[1] - k * lo[0];
  const plane = (x: number): number => y0 + k * x;
  const N = 64;
  const P = new THREE.Vector3(), Nn = new THREE.Vector3(), Q = new THREE.Vector3(), T = new THREE.Vector3(), C = new THREE.Vector3();
  const centre: THREE.Vector3[] = [], normal: THREE.Vector3[] = [];
  for (let i = 0; i < N; i++) {
    const t = (i / N) * Math.PI * 2;
    // where the plane meets the torso at this angle (bisection: the shoulder slope is too steep to iterate)
    let ya = -0.05, yb = 0.31;
    for (let it = 0; it < 22; it++) {
      const m = (ya + yb) / 2;
      if (m - plane(torsoR(m) * Math.sin(t)) < 0) ya = m; else yb = m;
    }
    const y = (ya + yb) / 2;
    torsoAt(t, y, P, Nn);
    centre.push(P.clone());
    normal.push(Nn.clone());
  }
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let i = 0; i <= N; i++) {
    const c = centre[i % N], n = normal[i % N];
    T.copy(centre[(i + 1) % N]).sub(centre[(i + N - 1) % N]).normalize();
    C.crossVectors(n, T).normalize();
    // four points across the band: skin, top edge, top edge, skin
    const pts: Array<[number, number]> = [[-0.5, -0.004], [-0.46, lift], [0.46, lift], [0.5, -0.004]];
    pts.forEach(([s, h], j) => {
      Q.copy(c).addScaledVector(C, s * width).addScaledVector(n, h);
      pos.push(Q.x, Q.y, Q.z);
      uv.push(i / N * 8, j / 3);
    });
    // the top of the loop lies under the collar: leave it out (it would only poke through the shoulder)
    if (i < N && !(c.y > 0.272 && centre[(i + 1) % N].y > 0.272)) for (let j = 0; j < 3; j++) {
      const a = i * 4 + j, b = a + 4;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return { geo, plane };
}

interface PanelShape {
  geo: THREE.BufferGeometry;
  /** Length from the hinge to the far edge, rest angle of that line from straight down, half width. */
  len: number;
  flare: number;
  half: number;
  /** How far the middle of the cloth stands in front of the hinge axis, and how much the edges fall back. */
  z0: number;
  sag: number;
}
interface Tints { hem: THREE.Color; lining: THREE.Color; edge: THREE.Color }

/**
 * One rigid piece of the lower coat, in the space of its bone: an outer face, a dark lining,
 * the rim between them, and (front and back panels) the gusset. Vertex colours tint the hem,
 * the front edge and everything that is the inside of the coat.
 */
function panelShape(p: PanelDef, y0: number, y1: number, tint: Tints): PanelShape {
  const hinge = panelHinge(p, y0);
  const a0 = p.a0 * RAD, a1 = p.a1 * RAD;
  // columns; the panel that overlaps at the front opening gets a narrow dark strip along that edge
  const us = [0, 0.14, 0.28, 0.42, 0.57, 0.71, 0.86, 1];
  const strip = 0.035;
  if (p.edge === 0) us.splice(1, 0, strip, strip + 0.008);
  else if (p.edge === 1) us.splice(us.length - 1, 0, 1 - strip - 0.008, 1 - strip);
  const hemmed = y1 <= SK_HEM + 1e-6;
  const hemH = 0.05, h = y0 - y1;
  const vs = hemmed ? [0, 0.3, 0.6, 1 - (hemH + 0.006) / h, 1 - hemH / h, 1] : [0, 0.34, 0.67, 1];
  const white = new THREE.Color(1, 1, 1);
  const nu = us.length, nv = vs.length;
  const rowTint = (j: number): THREE.Color => (hemmed && j >= nv - 2 ? tint.hem : white);
  const sheet = (off: number, flip: boolean, lining: boolean): THREE.BufferGeometry => {
    const pos: number[] = [], uv: number[] = [], col: number[] = [], idx: number[] = [];
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = a0 + (a1 - a0) * us[i], y = y0 + (y1 - y0) * vs[j];
      const v = toPanel(p, skirtPoint(a, y, p.off + off), hinge);
      pos.push(v.x, v.y, v.z);
      uv.push(a * 0.2 * WEAVE, y * WEAVE);
      let c = rowTint(j);
      if (lining) c = tint.lining;
      else if (p.edge === 0 ? i <= 1 : p.edge === 1 && i >= nu - 2) c = tint.edge;
      col.push(c.r, c.g, c.b);
    }
    for (let j = 0; j < nv - 1; j++) for (let i = 0; i < nu - 1; i++) {
      const a = j * nu + i, b = a + 1, c = a + nu, d = c + 1;
      if (flip) idx.push(a, b, c, b, d, c); else idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  const THICK = 0.007;
  const outer = sheet(0, false, false), lin = sheet(-THICK, true, true);
  const po = outer.getAttribute('position'), pi = lin.getAttribute('position'), co = outer.getAttribute('color');
  const pos: number[] = [], uv: number[] = [], col: number[] = [];
  const tri = (pts: THREE.Vector3[], c: THREE.Color[]): void => {
    pts.forEach((v, k) => {
      pos.push(v.x, v.y, v.z);
      uv.push(v.z * WEAVE, v.y * WEAVE);
      col.push(c[k].r, c[k].g, c[k].b);
    });
  };
  const at = (src: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number): THREE.Vector3 => new THREE.Vector3(src.getX(i), src.getY(i), src.getZ(i));
  // the rim between the two faces
  const loop: number[] = [];
  for (let i = 0; i < nu; i++) loop.push(i);
  for (let j = 1; j < nv; j++) loop.push(j * nu + nu - 1);
  for (let i = nu - 2; i >= 0; i--) loop.push((nv - 1) * nu + i);
  for (let j = nv - 2; j >= 1; j--) loop.push(j * nu);
  for (let k = 0; k < loop.length; k++) {
    const a = loop[k], b = loop[(k + 1) % loop.length];
    const ca = new THREE.Color(co.getX(a), co.getY(a), co.getZ(a)).multiplyScalar(0.8);
    const cb = new THREE.Color(co.getX(b), co.getY(b), co.getZ(b)).multiplyScalar(0.8);
    tri([at(po, a), at(pi, a), at(po, b)], [ca, ca, cb]);
    tri([at(po, b), at(pi, a), at(pi, b)], [cb, ca, cb]);
  }
  // the gusset: from the edge straight back into the coat (panel space: -Z), deeper toward the hem
  if (p.gusset !== undefined) {
    const col0 = p.gusset === 0 ? 0 : nu - 1;
    // which way the outside of the gusset faces: away from the middle of the panel
    const outward = Math.sign(po.getX(col0) - po.getX(p.gusset === 0 ? nu - 1 : 0));
    // … but never so deep that it would come out on the other side of the coat
    const edgeA = p.gusset === 0 ? a0 : a1;
    const depth = (y: number): number => {
      const [, rz, n] = skirtSection(y);
      return Math.max(0, Math.min(0.16, 0.02 + (SK_TOP - y) * 3, 2 * rz * Math.pow(Math.abs(Math.cos(edgeA)), 2 / n) - 0.016));
    };
    const inset = p.yaw === 180 ? 0.006 : 0;
    for (let j = 0; j < nv - 1; j++) {
      const e0 = at(pi, j * nu + col0), e1 = at(pi, (j + 1) * nu + col0);
      e0.x -= outward * inset;
      e1.x -= outward * inset;
      const w0 = e0.clone(), w1 = e1.clone();
      w0.z -= depth(y0 + (y1 - y0) * vs[j]);
      w1.z -= depth(y0 + (y1 - y0) * vs[j + 1]);
      const c0 = rowTint(j), c1 = rowTint(j + 1), li = tint.lining;
      // the outside is coat, the inside lining; each is wound to face its own way
      const shift = (v: THREE.Vector3): THREE.Vector3 => v.clone().setX(v.x - outward * 0.004);
      if (outward > 0) {
        tri([e0, e1, w0], [c0, c1, c0]);
        tri([e1, w1, w0], [c1, c1, c0]);
        tri([e0, w0, e1].map(shift), [li, li, li]);
        tri([e1, w0, w1].map(shift), [li, li, li]);
      } else {
        tri([e0, w0, e1], [c0, c0, c1]);
        tri([e1, w0, w1], [c1, c0, c1]);
        tri([e0, e1, w0].map(shift), [li, li, li]);
        tri([e1, w1, w0].map(shift), [li, li, li]);
      }
    }
  }
  // a lip under the fold line of an upper piece: when the piece below folds down (over a knee), the
  // two curved edges part a little, and this is what one sees in the slit instead of the leg
  if (p.two && !hemmed) {
    for (let i = 0; i < nu - 1; i++) {
      const k0 = (nv - 1) * nu + i, k1 = k0 + 1;
      const e0 = at(pi, k0), e1 = at(pi, k1);
      const l0 = e0.clone().addScaledVector(e0.clone().sub(at(po, k0)).normalize(), 0.032);
      const l1 = e1.clone().addScaledVector(e1.clone().sub(at(po, k1)).normalize(), 0.032);
      const w = [white, white, white];
      tri([e0, l0, e1], w);
      tri([e1, l0, l1], w);
      tri([e0, e1, l0], w);
      tri([e1, l1, l0], w);
    }
  }
  const extra = new THREE.BufferGeometry();
  extra.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  extra.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  extra.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  extra.computeVertexNormals();
  const geo = joined([outer.toNonIndexed(), lin.toNonIndexed(), extra]);
  // measurements for the simulation
  const mid = (a0 + a1) / 2;
  const top = toPanel(p, skirtPoint(mid, y0, p.off), hinge);
  const bot = toPanel(p, skirtPoint(mid, y1, p.off), hinge);
  const corner = toPanel(p, skirtPoint(a0, (y0 + y1) / 2, p.off), hinge);
  const centre = toPanel(p, skirtPoint(mid, (y0 + y1) / 2, p.off), hinge);
  const half = Math.abs(corner.x - centre.x);
  return {
    geo,
    len: Math.hypot(bot.y, bot.z - top.z),
    flare: Math.atan2(bot.z - top.z, -bot.y),
    half,
    z0: top.z,
    sag: Math.max(0, centre.z - corner.z) / Math.max(1e-4, half * half),
  };
}

/* ------------------------------------------------------------------ the hood */

/** Hood profile in head space (above the neck pivot): [half width, y], from the shoulders to the crown. */
const HOOD_PROFILE = profile([
  [0.144, -0.05], [0.165, 0.0], [0.184, 0.07], [0.19, 0.15], [0.18, 0.23], [0.152, 0.295], [0.105, 0.343], [0.05, 0.365], [0.0, HOOD_TOP],
], 44);
/** The hood is a little deeper than wide, and sits a little behind the neck. */
const HOOD_DEPTH = 1.05;
const HOOD_Z = -0.008;

function faceHalfWidth(y: number): number {
  const t = Math.abs((y - FACE.y) / (FACE.h / 2));
  return t >= 1 ? 0 : FACE.w * Math.pow(1 - Math.pow(t, FACE.p), 1 / FACE.p);
}
/** Point on the hood: `a` from the front toward the left (radians), y above the neck. */
function hoodPoint(a: number, y: number, out: THREE.Vector3): THREE.Vector3 {
  const r = HOOD_PROFILE.r(y);
  const f = Math.max(0, Math.cos(a));
  // the brow stands further out than the chin, so the opening looks slightly down
  return out.set(r * Math.sin(a), y, HOOD_Z + r * HOOD_DEPTH * Math.cos(a) + 0.075 * (y - 0.06) * f * f);
}
const H_A = new THREE.Vector3(), H_B = new THREE.Vector3(), H_C = new THREE.Vector3();
function hoodNormal(a: number, y: number, out: THREE.Vector3): THREE.Vector3 {
  if (y > HOOD_TOP - 0.003) return out.set(0, 1, 0);
  const e = 0.004;
  const yy = Math.min(y, HOOD_TOP - e - 0.001);
  hoodPoint(a + e, y, H_A).sub(hoodPoint(a - e, y, H_B));
  hoodPoint(a, yy + e, H_C).sub(hoodPoint(a, yy - e, H_B));
  return out.crossVectors(H_A, H_C).normalize();
}

/**
 * The hood as cloth: the profile turned around the head, with the face opening left out. Rows
 * run around the head from one edge of the opening to the other, so the edge is a clean line.
 * Returns the outer face, the inner face (set back, turned inside out), the edge line, and the
 * "shadow": a dark sleeve and lid a few centimetres inside the opening. Everything in there is
 * the same unlit black, so one cannot see how shallow it is; but it closes the hood, and an arm
 * or a hat that dips into the hood from outside never shows up in the face.
 */
function hoodGeometry(): { outer: THREE.BufferGeometry; inner: THREE.BufferGeometry; shadow: THREE.BufferGeometry; edge: THREE.Vector3[] } {
  const y0 = FACE.y - FACE.h / 2, y1 = FACE.y + FACE.h / 2;
  const ys: number[] = [-0.05];
  const K = 18;
  for (let k = 0; k <= K; k++) ys.push(FACE.y - (FACE.h / 2) * Math.cos((Math.PI * k) / K));
  ys.push(0.283, 0.3, 0.318, 0.334, 0.348, 0.359, 0.367, HOOD_TOP);
  const NU = 44, around = Math.round(1.19 * WEAVE);
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  const pin: number[] = [], nin: number[] = [], iin: number[] = [];
  const P = new THREE.Vector3(), N = new THREE.Vector3();
  const left: THREE.Vector3[] = [], right: THREE.Vector3[] = [];
  const deepL: THREE.Vector3[] = [], deepR: THREE.Vector3[] = [];
  const DEEP = 0.042;
  ys.forEach((y, j) => {
    const open = y > y0 && y < y1 ? Math.asin(Math.min(0.999, faceHalfWidth(y) / HOOD_PROFILE.r(y))) : 0;
    for (let i = 0; i <= NU; i++) {
      const a = open + (i / NU) * (Math.PI * 2 - 2 * open);
      hoodPoint(a, y, P);
      hoodNormal(a, y, N);
      pos.push(P.x, P.y, P.z);
      nor.push(N.x, N.y, N.z);
      uv.push((a / (Math.PI * 2)) * around, y * WEAVE);
      pin.push(P.x - N.x * 0.009, P.y - N.y * 0.009, P.z - N.z * 0.009);
      nin.push(-N.x, -N.y, -N.z);
      if (y >= y0 && y <= y1) {
        if (i === 0) { left.push(P.clone().addScaledVector(N, -0.003)); deepL.push(P.clone().addScaledVector(N, -DEEP)); }
        if (i === NU) { right.push(P.clone().addScaledVector(N, -0.003)); deepR.push(P.clone().addScaledVector(N, -DEEP)); }
      }
    }
    if (j > 0) for (let i = 0; i < NU; i++) {
      const a = (j - 1) * (NU + 1) + i, b = a + 1, c = a + NU + 1, d = c + 1;
      idx.push(a, b, c, b, d, c);
      iin.push(a, c, b, b, c, d);
    }
  });
  const make = (p: number[], n: number[], i: number[]): THREE.BufferGeometry => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(i);
    return g;
  };
  // the two ends of the opening are single points: keep one of each
  const edge = [...left, ...right.reverse().slice(1, -1)];
  const deep = [...deepL, ...deepR.reverse().slice(1, -1)];
  // the shadow: a sleeve from the edge inward, and a lid across its far end (a fan round the middle)
  const mid = new THREE.Vector3();
  for (const d of deep) mid.add(d);
  mid.multiplyScalar(1 / deep.length);
  mid.z -= 0.012;
  const sp: number[] = [];
  const put = (...vs: THREE.Vector3[]): void => { for (const v of vs) sp.push(v.x, v.y, v.z); };
  for (let i = 0; i < edge.length; i++) {
    const k = (i + 1) % edge.length;
    put(edge[i], deep[i], edge[k], edge[k], deep[i], deep[k]);
    put(mid, deep[i], deep[k]);
  }
  const shadow = new THREE.BufferGeometry();
  shadow.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
  shadow.setAttribute('normal', new THREE.Float32BufferAttribute(new Array(sp.length).fill(0), 3));
  shadow.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((sp.length / 3) * 2).fill(0), 2));
  return { outer: make(pos, nor, idx), inner: make(pin, nin, iin), shadow, edge };
}

/* ------------------------------------------------------------------ the coat's movement */

interface SkirtSeg {
  bone: THREE.Object3D;
  shape: PanelShape;
  lag: Lag;
  /** Limits of the swing away from the body (radians; negative = toward the body). */
  lo: number;
  hi: number;
  /** How much of the tilt against gravity the piece takes up (1 = it always hangs straight down). */
  hang: number;
  /** How far from the hinge a leg still pushes this piece. */
  reach: number;
  /** Where the swing ended up this frame. */
  out: number;
  /** Side panels: the front and back panel they follow, and which way "forward" turns them. */
  follow?: [SkirtSeg, SkirtSeg, number];
}

const XAXIS = new THREE.Vector3(1, 0, 0);
const ZAXIS = new THREE.Vector3(0, 0, 1);
const S_INV = new THREE.Matrix4();
const S_BASE = new THREE.Quaternion();
const S_Q = new THREE.Quaternion();
const S_REL = new THREE.Quaternion();
const S_V = new THREE.Vector3();
const S_Y = new THREE.Vector3();
const S_Z = new THREE.Vector3();
const S_A = new THREE.Vector3();
const S_B = new THREE.Vector3();
const S_C = new THREE.Vector3();

/**
 * The lower coat. Every piece is a rigid sheet on its own bone; a clip may pose it (that is how
 * the coat lies over the thighs in the seat). On top of the clip, each piece
 *   1. hangs: it turns toward straight down when the body leans or lies,
 *   2. is pushed outward by the legs (knees while walking, thighs while sitting),
 *   3. stays above the floor,
 *   4. swings a beat late (a `Lag` spring), without swinging back into the legs.
 * All of it is a rotation about the hinge axis of the posed piece, so nothing here fights a pose
 * that a clip sets. The side panels also follow their neighbours a little, forward with the
 * front panel and back with the back panel, so the coat moves as one piece of cloth.
 */
class Skirt implements Feature {
  private readonly segs: SkirtSeg[] = [];
  private readonly legs: Array<[THREE.Object3D, THREE.Object3D, THREE.Object3D]> = [];
  /** Leg sample spheres in world space: centre and radius. */
  private readonly pts: THREE.Vector3[] = [];
  private readonly rad: number[] = [];

  constructor(rig: Rig) {
    for (const s of ['L', 'R']) this.legs.push([rig.bone(`leg${s}`), rig.bone(`shin${s}`), rig.bone(`foot${s}`)]);
    for (let i = 0; i < 12; i++) this.pts.push(new THREE.Vector3());
  }

  add(bone: THREE.Object3D, shape: PanelShape, reach: number, lo: number, hi: number, hang: number, spring: { freq: number; zeta: number; limit: number }): SkirtSeg {
    const f = shape.flare;
    const lag = new Lag(bone, [0, -shape.len * Math.cos(f), shape.z0 + shape.len * Math.sin(f)], spring);
    const seg: SkirtSeg = { bone, shape, lag, lo: lo * RAD, hi: hi * RAD, hang, reach, out: 0 };
    this.segs.push(seg);
    return seg;
  }

  reset(): void { for (const s of this.segs) { s.lag.reset(); s.out = 0; } }

  private sample(): void {
    let n = 0;
    const put = (p: THREE.Vector3, r: number): void => { this.pts[n].copy(p); this.rad[n++] = r; };
    for (const [hip, knee, ankle] of this.legs) {
      S_A.setFromMatrixPosition(hip.matrixWorld);
      S_B.setFromMatrixPosition(knee.matrixWorld);
      S_C.setFromMatrixPosition(ankle.matrixWorld);
      put(S_V.lerpVectors(S_A, S_B, 0.38), 0.074);
      put(S_V.lerpVectors(S_A, S_B, 0.72), 0.069);
      put(S_B, 0.067);
      put(S_V.lerpVectors(S_B, S_C, 0.4), 0.061);
      put(S_V.lerpVectors(S_B, S_C, 0.75), 0.059);
      put(S_C, 0.062);
    }
  }

  /**
   * Smallest swing (radians) that keeps the piece clear of the legs; -Infinity if nothing is near.
   * `reach` is how far from the hinge a leg still counts: an upper piece also answers for the
   * knee just below its fold line, because the piece hanging there cannot bend round it.
   */
  private clear(s: PanelShape, reach: number): number {
    let need = -Infinity;
    for (let i = 0; i < this.pts.length; i++) {
      const p = S_V.copy(this.pts[i]).applyMatrix4(S_INV);
      let r = this.rad[i];
      const side = Math.abs(p.x) - s.half;
      if (side > 0) {
        if (side >= r) continue;
        r = Math.sqrt(r * r - side * side);
      }
      const z = p.z - s.z0 + s.sag * Math.min(p.x * p.x, s.half * s.half);
      const down = -p.y;
      if (down < 0 && z < r) continue; // above the hinge and inside: nothing to push
      const d = Math.hypot(down, z);
      if (d > reach + r || d < 1e-4) continue;
      if (d > reach) r *= (reach + r - d) / r;
      // the piece is a line from the hinge: it clears the leg when it is tangent to it
      const a = Math.atan2(z, down) + Math.asin(Math.min(0.8, r / d)) - s.flare;
      if (a > need) need = a;
    }
    return need;
  }

  update(dt: number, a: Actor): void {
    this.sample();
    const floor = a.root.position.y + 0.012;
    for (const s of this.segs) {
      const b = s.bone, sh = s.shape;
      // the posed hinge frame
      S_BASE.copy(b.quaternion);
      if (s.follow) {
        const [front, back, dir] = s.follow;
        S_BASE.multiply(S_Q.setFromAxisAngle(ZAXIS, dir * 0.34 * (Math.max(0, front.out) - Math.max(0, back.out))));
        b.quaternion.copy(S_BASE);
      }
      b.updateMatrixWorld(true);
      S_INV.copy(b.matrixWorld).invert();
      const m = b.matrixWorld.elements;
      const scale = Math.hypot(m[4], m[5], m[6]);
      const yUp = m[5] / scale, zUp = m[9] / scale, hingeY = m[13];
      // 1. gravity, seen from the hinge
      S_Y.set(0, -1, 0).transformDirection(S_INV);
      const planar = Math.hypot(S_Y.y, S_Y.z);
      let want = planar > 0.05 ? Math.atan2(S_Y.z, -S_Y.y) * s.hang * Math.min(1, planar * 2) : 0;
      // 2. the legs
      const need = scale > 0.5 ? this.clear(sh, s.reach) : -Infinity;
      let lo = Math.max(s.lo, need), hi = Math.max(s.hi, lo);
      want = Math.min(hi, Math.max(lo, want));
      // 3. the floor: the far edge stays above it. That wins over the legs and over the limits of
      // the hinge, so a piece that cannot hang lies down on the floor instead of going through it.
      const A = -sh.len * scale * yUp, B = sh.len * scale * zUp, C = Math.hypot(A, B);
      const k = C > 1e-5 ? (floor - hingeY) / C : -2;
      if (k > -1 && k < 1) {
        // the edge is high enough within `w` of `mid` (where the piece points straight up); of all
        // the turns of that range, take the one nearest to what the hinge allows
        const w = Math.acos(k);
        let mid = Math.atan2(B, A) - sh.flare;
        mid += Math.PI * 2 * Math.round(((lo + hi) / 2 - mid) / (Math.PI * 2));
        if (mid - w > hi) lo = hi = mid - w;
        else if (mid + w < lo) lo = hi = mid + w;
        else { lo = Math.max(lo, mid - w); hi = Math.min(hi, mid + w); }
        want = Math.min(hi, Math.max(lo, want));
      }
      b.quaternion.copy(S_BASE).multiply(S_Q.setFromAxisAngle(XAXIS, -want));
      b.updateMatrixWorld(true);
      // 4. the swing
      s.lag.update(dt);
      S_REL.copy(S_BASE).invert().multiply(b.quaternion);
      S_Z.set(0, -Math.cos(sh.flare), Math.sin(sh.flare)).applyQuaternion(S_REL);
      const now = Math.atan2(S_Z.z, -S_Z.y) - sh.flare;
      s.out = Math.min(hi, Math.max(lo, now));
      if (Math.abs(s.out - now) > 1e-5) {
        b.quaternion.copy(S_BASE).multiply(S_Q.setFromAxisAngle(XAXIS, now - s.out)).multiply(S_REL);
        b.updateMatrixWorld(true);
      }
    }
  }
}

const F_P = new THREE.Vector3();
const F_GOAL = new THREE.Vector3(-0.07, 0.1, 0.2);

/**
 * The tin lives in the right coat pocket. When it is shown while both hands are in the pockets
 * (the `pocket` loop), the right hand comes out with it and holds it up in front of the chest,
 * palm up, and the hood dips toward it; when it is hidden again, the hand goes back in.
 * (In every other clip the tin simply sits in the hand, wherever the hand is.)
 */
class Fetch implements Feature {
  private w = 0;
  constructor(private readonly tin: THREE.Object3D, private readonly hand: THREE.Object3D, private readonly head: THREE.Object3D) {}
  reset(): void { this.w = 0; }
  update(dt: number, a: Actor): void {
    const want = this.tin.visible && a.anim.current() === 'pocket' ? 1 : 0;
    this.w = want > this.w ? Math.min(1, this.w + dt / 0.42) : Math.max(0, this.w - dt / 0.36);
    if (this.w <= 0) return;
    const k = this.w * this.w * (3 - 2 * this.w);
    const arm = a.limbs.get('armR');
    if (!arm) return;
    // from where the clip has the wrist (chest space) to the place in front of the chest
    arm.solve(arm.endInParent(F_P).lerp(F_GOAL, k), 1);
    this.hand.scale.setScalar(this.hand.scale.x + (1 - this.hand.scale.x) * k);
    this.hand.quaternion.multiply(S_Q.setFromAxisAngle(XAXIS, 64 * RAD * k));
    arm.upper.updateMatrixWorld(true);
    this.head.quaternion.multiply(S_Q.setFromAxisAngle(XAXIS, 11 * RAD * k));
    this.head.updateMatrixWorld(true);
  }
}

/** Closes the mitten around whatever is shown in that hand. */
class Grip implements Feature {
  constructor(private readonly fingers: THREE.Object3D, private readonly held: Array<[THREE.Object3D, number]>) {}
  update(): void {
    let curl = 0;
    for (const [o, c] of this.held) if (o.visible && c > curl) curl = c;
    if (!curl) return;
    const q = this.fingers.quaternion;
    if (2 * Math.atan2(q.x, q.w) > -curl * RAD) {
      q.setFromAxisAngle(XAXIS, -curl * RAD);
      this.fingers.updateMatrixWorld(true);
    }
  }
}

/* ------------------------------------------------------------------ the model */

let coatTinted: THREE.MeshStandardMaterial | null = null;

function build(rig: Rig): CharacterParts {
  const coat = cloth(PAL.coat, PAL.coatDark, 'coat');
  // the same cloth with vertex colours, for the pieces that carry a hem and a lining
  if (!coatTinted) {
    coatTinted = coat.clone();
    coatTinted.vertexColors = true;
  }
  const coatV = coatTinted;
  const trim = cloth(PAL.coatDark, 0x6c4812, 'coatTrim');
  const leather = plastic(0x70482a, 0.6);
  const dark = plastic(PAL.strap, 0.55);
  const glove = plastic(PAL.glove, 0.78);
  const trouser = cloth(PAL.trouser, 0x252933, 'trouser');
  const boot = plastic(PAL.boot, 0.46);
  const brass = metal(PAL.brass, 0.34);
  const features: Feature[] = [];
  const leds: Record<string, Led> = {};
  const anchors: Record<string, THREE.Object3D> = {};
  const props: Record<string, THREE.Object3D> = {};
  // pieces that end up in one mesh are built here first
  const tmp = new THREE.Group();

  /* ---------------------------------------------------------------- hips, belt */
  const pelvis = rig.bone('pelvis');
  // what is under the coat: one rounded block from the seat to the waist (it shows when the coat
  // opens), with a pad over each hip joint, so the top of a thigh never shows when sitting
  const core = weave(lathe(coat, tmp, [[0, -0.112], [0.09, -0.104], [0.142, -0.06], [0.158, 0.0], [0.162, 0.085], [0.146, 0.13], [0.09, 0.16], [0, 0.168]], 28), 0.95, 0.4);
  core.scale.z = 0.775;
  fuse(coat, pelvis, [core, ...[1, -1].map((sx) => weave(ball(coat, tmp, [sx * 0.074, -0.02, 0.04], 0.074, 0.086, 0.08, 16), 0.5, 0.27))]);
  // the belt; under it the dark line of the front opening goes on, over it sits the buckle
  const belt = lathe(dark, tmp, [[0.158, -0.024], [0.169, -0.02], [0.1705, 0], [0.169, 0.02], [0.158, 0.024]], 36, [0, WAIST, 0]);
  belt.scale.z = 0.79;
  fuse(dark, pelvis, [belt, box(dark, tmp, [0, -0.012, 0.118], 0.011, 0.17, 0.014, 0.004, 1), box(dark, tmp, [0, WAIST, 0.137], 0.03, 0.022, 0.01, 0.003, 1)]);
  box(brass, pelvis, [0, WAIST, 0.1335], 0.052, 0.042, 0.012, 0.005, 2);

  /* ---------------------------------------------------------------- lower coat */
  // vertex colours multiply the fabric, so "coatDark" has to be expressed relative to "coat"
  const base = new THREE.Color(PAL.coat), hemC = new THREE.Color(PAL.coatDark);
  const tint = {
    hem: new THREE.Color(hemC.r / base.r, hemC.g / base.g, hemC.b / base.b),
    lining: new THREE.Color(0.2, 0.17, 0.14),
    edge: new THREE.Color(0.2, 0.17, 0.14),
  };
  const skirt = new Skirt(rig);
  const segs: Record<string, SkirtSeg> = {};
  for (const p of PANELS) {
    const upper = panelShape(p, SK_TOP, p.two ? SK_FOLD : SK_HEM, tint);
    mesh(upper.geo, coatV, rig.bone(p.name));
    const back = p.yaw === 180;
    segs[p.name] = skirt.add(rig.bone(p.name), upper, upper.len + (p.two ? 0.17 : 0), back ? -14 : -7, 115, back ? 0.92 : 0.85, { freq: p.two ? 2.7 : 2.2, zeta: 0.5, limit: p.two ? 10 : 12 });
    if (p.two) {
      const lower = panelShape(p, SK_FOLD, SK_HEM, tint);
      mesh(lower.geo, coatV, rig.bone(`${p.name}2`));
      skirt.add(rig.bone(`${p.name}2`), lower, lower.len, -120, 60, 1, { freq: 2.3, zeta: 0.4, limit: 18 });
    }
  }
  // pocket welts on the side panels, just behind the front panels
  for (const p of PANELS.filter((q) => Math.abs(q.yaw) === 90)) {
    const sgn = Math.sign(p.yaw), a = sgn * 57 * RAD;
    const at = toPanel(p, skirtPoint(a, -0.052, p.off + 0.002), panelHinge(p, SK_TOP));
    const welt = box(dark, rig.bone(p.name), [at.x, at.y, at.z], 0.014, 0.118, 0.008, 0.003, 1);
    welt.rotation.set(0, (sgn * 57 - p.yaw) * 0.72 * RAD, -sgn * 13 * RAD, 'YXZ');
  }
  segs.skirtSL.follow = [segs.skirtFL, segs.skirtBL, -1];
  segs.skirtSR.follow = [segs.skirtFR, segs.skirtBR, 1];
  features.push(skirt);

  /* ---------------------------------------------------------------- torso */
  const chest = rig.bone('chest');
  const torso = weave(mesh(new THREE.LatheGeometry(TORSO.pts, 32), coat, tmp), 0.95, 0.42);
  torso.scale.z = TORSO_FLAT;
  // the soft roll of cloth where the hood meets the shoulders
  const collar = weave(lathe(coat, tmp, [[0.1, 0.264], [0.156, 0.265], [0.179, 0.28], [0.177, 0.3], [0.152, 0.316], [0.1, 0.318]], 32, [0, 0, -0.004]), 1.1, 0.2);
  collar.scale.z = 0.93;
  fuse(coat, chest, [torso, collar]);
  // the strap and its lamp
  const strap = strapGeometry(0.044, 0.005);
  mesh(strap.geo, leather, chest);
  const lampX = -0.036;
  const lp = new THREE.Vector3(), ln = new THREE.Vector3();
  {
    // the place on the front of the torso where the strap passes x = lampX
    const y = strap.plane(lampX);
    const t = Math.asin(Math.max(-1, Math.min(1, lampX / torsoR(y))));
    torsoAt(t, y, lp, ln);
  }
  const lamp = group(chest, [lp.x, lp.y, lp.z]);
  lamp.rotation.set(-Math.asin(ln.y), Math.atan2(ln.x, ln.z), 0, 'YXZ');
  box(dark, lamp, [0, 0, 0.012], 0.04, 0.05, 0.02, 0.007, 2);
  fuse(brass, lamp, [box(brass, tmp, [0, 0.027, 0.011], 0.022, 0.008, 0.014, 0.003, 1), ring(brass, tmp, [0, -0.002, 0.0235], 0.0138, 0.0028, 'z', 20)]);
  const lampGlow = glow(PAL.amber, 1.6);
  noShadow(disc(lampGlow, lamp, [0, -0.002, 0.0225], 0.0125, 0.006, 'z', 0.3, 18));
  const halo = haloSprite(PAL.amber, 0.15, 0.2);
  halo.position.set(0, -0.002, 0.04);
  lamp.add(halo);
  leds.lamp = { mat: lampGlow, base: 1.6, halo, haloBase: 0.2 };
  anchors.lamp = group(lamp, [0, -0.002, 0.028]);
  anchors.chest = group(chest, [0, 0.17, 0.14]);

  /* ---------------------------------------------------------------- pack */
  const packBone = rig.bone('pack');
  const canvas = cloth(0x5b4631, 0x3c2e20, 'pack');
  const pk = group(packBone, [0, 0, 0], [0, 0, -8]);
  weave(box(canvas, pk, [0, -0.03, -0.04], 0.2, 0.2, 0.1, 0.04, 3), 0.4, 0.2);
  box(leather, pk, [0, 0.036, -0.046], 0.208, 0.1, 0.104, 0.04, 3);
  fuse(brass, pk, [box(brass, tmp, [0, -0.02, -0.0975], 0.034, 0.03, 0.01, 0.004, 1), box(brass, tmp, [0, 0.03, -0.0985], 0.012, 0.07, 0.006, 0.002, 1)]);
  features.push(new Lag(packBone, [0, -0.12, -0.05], { freq: 3.4, zeta: 0.4, limit: 6 }));

  /* ---------------------------------------------------------------- hood */
  const head = rig.bone('head');
  const hg = hoodGeometry();
  mesh(hg.outer, coat, head);
  // the rolled edge of the face opening
  const rim = mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hg.edge, true), 64, 0.0135, 7, true), trim, head);
  weave(rim, 0.7, 0.09);
  // inside: nothing but darkness (unlit, so no lamp in the cabin ever reaches in)
  const shadow = new THREE.MeshBasicMaterial({ color: PAL.hoodIn, side: THREE.DoubleSide });
  const floorGeo = new THREE.CircleGeometry(1, 20);
  floorGeo.rotateX(-Math.PI / 2);
  floorGeo.scale(0.151, 1, 0.151 * HOOD_DEPTH);
  floorGeo.translate(0, -0.02, HOOD_Z);
  noShadow(mesh(joined([hg.inner.toNonIndexed(), floorGeo.toNonIndexed(), hg.shadow]), shadow, head));
  // … and, deep in it, the hint of a chin: a soft patch one shade lighter than the shadow, nothing more
  // (a flat patch just in front of the dark lid, facing out of the opening: seen from the side it is not there)
  const chin = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.13), new THREE.MeshBasicMaterial({ map: haloTexture(), color: 0x27201c, transparent: true, opacity: 0.6, depthWrite: false }));
  chin.position.set(0, 0.052, 0.14);
  chin.rotation.x = -0.3;
  head.add(chin);
  anchors.eye = group(head, [0, EYE_Y, 0.165]);
  anchors.headTop = group(head, [0, HOOD_TOP, HOOD_Z]);
  const headLag = new Lag(head, [0, 0.36, 0], { freq: 3.4, zeta: 0.6, limit: 3 });

  /* ---------------------------------------------------------------- arms */
  for (const s of [1, -1] as const) {
    const side = s === 1 ? 'L' : 'R';
    const arm = rig.bone(`arm${side}`);
    const fore = rig.bone(`fore${side}`);
    const hand = rig.bone(`hand${side}`);
    const fingers = rig.bone(`fingers${side}`);
    // sleeve: a soft upper tube that rounds off the shoulder and the elbow, a forearm that widens to the cuff
    weave(capsule(coat, arm, [0, 0, 0], [0, -UPPER, 0], 0.055, 16), 0.35, 0.42);
    weave(tube(coat, fore, [0, 0.012, 0], [0, -FORE + 0.03, 0], 0.053, 0.061, 16), 0.36, 0.22);
    weave(tube(trim, fore, [0, -FORE + 0.064, 0], [0, -FORE + 0.022, 0], 0.0622, 0.0648, 16), 0.4, 0.04);
    // mitten: wrist, palm and thumb in one piece, and one piece for the four fingers
    fuse(glove, hand, [
      tube(glove, tmp, [0, 0.04, 0], [0, -0.004, 0], 0.036, 0.034, 12),
      box(glove, tmp, [0, -0.04, 0], 0.074, 0.09, 0.044, 0.021, 2),
      capsule(glove, tmp, [s * 0.03, -0.022, 0.01], [s * 0.056, -0.064, 0.026], 0.015, 8),
    ]);
    box(glove, fingers, [0, -0.03, 0], 0.072, 0.074, 0.039, 0.019, 2);
    anchors[`palm${side}`] = group(hand, [0, -0.05, 0.03]);
  }

  /* ---------------------------------------------------------------- legs */
  for (const s of [1, -1] as const) {
    const side = s === 1 ? 'L' : 'R';
    const leg = rig.bone(`leg${side}`);
    const shin = rig.bone(`shin${side}`);
    const foot = rig.bone(`foot${side}`);
    weave(tube(trouser, leg, [0, 0.01, 0], [0, -THIGH, 0], 0.063, 0.055, 14), 0.38, 0.39);
    fuse(trouser, shin, [
      weave(ball(trouser, tmp, [0, 0, 0], 0.057, 0.057, 0.057, 14), 0.36, 0.18),
      weave(tube(trouser, tmp, [0, 0, 0], [0, -0.27, 0], 0.055, 0.048, 14), 0.32, 0.27),
    ]);
    // boot: a short shaft with a rolled top on the shin, the shoe on the foot
    fuse(boot, shin, [tube(boot, tmp, [0, -0.25, 0], [0, -SHIN - 0.01, 0], 0.054, 0.053, 14), ring(boot, tmp, [0, -0.25, 0], 0.05, 0.0095, 'y', 18)]);
    fuse(boot, foot, [box(boot, tmp, [0, -0.03, 0.036], 0.11, 0.086, 0.2, 0.042, 3), ball(boot, tmp, [0, -0.036, 0.112], 0.06, 0.042, 0.07, 16)]);
    box(rubber(), foot, [0, -0.0735, 0.045], 0.118, 0.023, 0.252, 0.011, 2);
  }

  /* ---------------------------------------------------------------- things to wear and to hold */
  // the detective hat: a toy fedora, much too small, perched on top of the hood
  const hatBone = rig.bone('hat');
  const hat = group(hatBone, [0, 0, 0], [-5, 0, 8]);
  const felt = cloth(PAL.hat, 0x57432c, 'hat', 0.86);
  const brim = weave(lathe(felt, tmp, [[0.04, 0.008], [0.07, 0.003], [0.086, 0.005], [0.093, 0.013], [0.09, 0.018], [0.07, 0.012], [0.04, 0.014]], 28), 0.55, 0.16);
  brim.scale.z = 1.07;
  const crown = weave(mesh(new THREE.LatheGeometry(new THREE.SplineCurve([
    [0.057, 0.0], [0.058, 0.03], [0.054, 0.058], [0.043, 0.074], [0.024, 0.072], [0.0, 0.062],
  ].map(([r, y]) => new THREE.Vector2(r, y))).getPoints(14), 24), felt, tmp, [0, 0.008, 0]), 0.36, 0.13);
  crown.scale.set(0.88, 1, 1.06);
  fuse(felt, hat, [brim, crown]);
  disc(dark, hat, [0, 0.021, 0], 0.0596, 0.018, 'y', 0.15, 24).scale.set(0.88, 1, 1.06);
  props.hat = hat;
  const hatLag = new Lag(hatBone, [0, 0.09, 0], { freq: 3.1, zeta: 0.28, limit: 11 });

  const handR = rig.bone('handR');
  // the toy magnifier: gripped across the palm, the lens beyond the thumb and flat like the palm, so
  // that it shows its round face to the side when the arm hangs
  const mag = group(handR, [0, -0.046, 0.031]);
  capsule(plastic(PAL.handle, 0.45), mag, [0.036, 0, 0], [-0.062, 0, 0], 0.0115, 10);
  fuse(brass, mag, [disc(brass, tmp, [-0.073, 0, 0], 0.0135, 0.014, 'x', 0.3, 14), ring(brass, tmp, [-0.135, 0, 0], 0.0495, 0.0058, 'z', 32)]);
  noShadow(disc(glass(), mag, [-0.135, 0, 0], 0.047, 0.005, 'z', 0.45, 28));
  props.magnifier = mag;

  // the tin: small, flat, round, with a white label
  const tin = group(handR, [0, -0.048, 0.034]);
  disc(metal(0xbfc3c9, 0.38), tin, [0, 0, 0], 0.03, 0.017, 'z', 0.3, 24);
  const label = new THREE.MeshStandardMaterial({ roughness: 0.7, map: drawTexture(128, 128, (c, w, h) => {
    c.fillStyle = '#f4f1e6';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#2d6a4a';
    c.lineWidth = 5;
    c.beginPath();
    c.arc(w / 2, h / 2, w / 2 - 8, 0, Math.PI * 2);
    c.stroke();
    c.fillStyle = '#2d6a4a';
    c.font = '700 21px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('PFEFFER', w / 2, h / 2 - 12);
    c.fillText('MINZ', w / 2, h / 2 + 13);
  }) });
  mesh(new THREE.CircleGeometry(0.0245, 24), label, tin, [0, 0, 0.0088]);
  props.tin = tin;
  features.push(new Fetch(tin, handR, head), headLag, hatLag, new Grip(rig.bone('fingersR'), [[mag, 82], [tin, 38]]));

  anchors.pocketR = group(pelvis, [-0.158, -0.03, 0.062]);
  anchors.pocketL = group(pelvis, [0.158, -0.03, 0.062]);
  return { features, leds, anchors, props };
}

/* ------------------------------------------------------------------ clips */

type Pose3 = [number, PoseSpec, EaseSpec?];

/**
 * A one-shot that begins and ends standing at rest: every bone it moves (and every arm IK
 * weight) is 0 at both ends. Arm goals are left alone, so a goal is already in place while its
 * weight fades in. Because the rest pose is the standing pose, such a clip can also be played
 * as an additive overlay on top of `sit`.
 */
function gesture(name: string, duration: number, poses: Pose3[], opts: Partial<ClipDef> = {}): ClipDef {
  const flat = poses.map(([t, p, e]) => [t, flattenPose(p), e] as [number, Record<string, number>, EaseSpec?]);
  const zero: Record<string, number> = {};
  for (const [, p] of flat) for (const k of Object.keys(p)) {
    if (k.startsWith('@') && !k.startsWith('@ik.arm')) continue;
    zero[k] = k.endsWith('.s') ? 1 : 0;
  }
  const last = flat[flat.length - 1];
  flat[0][1] = { ...zero, ...flat[0][1] };
  last[1] = { ...zero, ...last[1] };
  return blocked(name, duration, flat, opts);
}

/** Arm goal: `space` 0 = the ground under the actor, 1 = chest, 2 = head (the hood). */
function reach(side: 'L' | 'R', space: 0 | 1 | 2, x: number, y: number, z: number, weight = 1): PoseSpec {
  return { [`@ik.arm${side}`]: weight, [`@arm${side}.space`]: space, [`@arm${side}.x`]: x, [`@arm${side}.y`]: y, [`@arm${side}.z`]: z };
}

/* seat ---------------------------------------------------------------------------------------- */

/** The hips rest on a cushion whose top is at SEAT.panY (the seat gives a little). */
const SIT_Y = SEAT.panY + 0.102 - HIP_Y;
/** The hips sit 5 cm behind the seat centre: the pack then just touches the backrest. */
const SIT_Z = -0.05;
/** Thigh angle from straight down when the shin stands upright with the foot flat on the floor. */
const SIT_THIGH = Math.acos((HIP_Y + SIT_Y - ANKLE - SHIN) / THIGH) / RAD;
const SIT_LEGS: PoseSpec = {
  '@ik.legL': 0, '@ik.legR': 0,
  'legL.rx': -(SIT_THIGH - THIGH_REST), 'legR.rx': -(SIT_THIGH - THIGH_REST), 'legL.ry': 4, 'legR.ry': -4,
  'shinL.rx': SIT_THIGH - THIGH_REST - SHIN_REST, 'shinR.rx': SIT_THIGH - THIGH_REST - SHIN_REST,
  'footL.rx': SHIN_REST, 'footR.rx': SHIN_REST,
};
const SIT_COAT: PoseSpec = {
  // the front panels lie over the thighs and fold down in front of the knees; sides and back are sat upon
  'skirtFL.rx': -57, 'skirtFR.rx': -57, 'skirtFL2.rx': 57, 'skirtFR2.rx': 57,
  'skirtSL.s': 0.06, 'skirtSR.s': 0.06, 'skirtBL.s': 0.06, 'skirtBR.s': 0.06,
};
/** Hands on the thighs (wrist goals in the actor's ground frame). */
const SIT_HANDS: PoseSpec = {
  ...reach('L', 0, 0.1, 0.602, 0.185), ...reach('R', 0, -0.1, 0.602, 0.185),
  'handL.rx': 6, 'handR.rx': 6, 'handL.ry': 62, 'handR.ry': -62, 'fingersL.rx': 8, 'fingersR.rx': 8,
};
const SIT: PoseSpec = {
  ...SIT_LEGS, ...SIT_COAT, ...SIT_HANDS,
  'pelvis.y': SIT_Y, 'pelvis.z': SIT_Z, 'chest.rx': -2, 'chest.y': 0, 'neck.rx': 0, 'head.rx': 1, 'head.rz': 0,
};
const DOZE: PoseSpec = { ...SIT, 'chest.rx': 5, 'neck.rx': 16, 'head.rx': 21, 'head.rz': 5 };

/* floor --------------------------------------------------------------------------------------- */

/**
 * Flat on the front: the root bone lies forward, the body rests on belt buckle, hood and toes.
 * The hips stay over the actor's place on the floor (the feet end up 0.8 m behind it, the hood
 * 0.4 to 0.8 m ahead): `trip` is the fall as seen from the falling body, and the scene carries
 * the actor forward while it plays, the way a stumble at walking pace does.
 */
const PRONE_Z = -0.8;
const PRONE: PoseSpec = {
  '@ik.legL': 0, '@ik.legR': 0,
  'root.rx': 87.5, 'root.y': 0.108, 'root.z': PRONE_Z,
  'pelvis.y': 0, 'pelvis.z': 0, 'pelvis.rx': 0, 'chest.rx': 0, 'chest.ry': 0, 'neck.rx': -10, 'head.rx': -14, 'head.rz': 6,
  'legL.rx': THIGH_REST - 5, 'legR.rx': THIGH_REST - 4, 'legL.ry': 5, 'legR.ry': -7,
  'shinL.rx': -(THIGH_REST + SHIN_REST) + 4, 'shinR.rx': -(THIGH_REST + SHIN_REST) + 3,
  'footL.rx': SHIN_REST + 62, 'footR.rx': SHIN_REST + 58,
  'armL.rx': -163, 'armL.rz': 24, 'foreL.rx': -6, 'handL.rx': 0, 'fingersL.rx': 16,
  'armR.rx': -158, 'armR.rz': -36, 'foreR.rx': -22, 'handR.rx': 0, 'fingersR.rx': 16,
  'hat.rz': 0,
};

const CLIPS: ClipDef[] = [
  /* breathing, weight on both feet */
  blocked('idle', 4.4, [
    [0, { 'chest.rx': 0, 'chest.y': 0, 'head.rx': 0, 'armL.rz': 0, 'armR.rz': 0, 'pelvis.y': 0 }, 'sineInOut'],
    [2.2, { 'chest.rx': 0.9, 'chest.y': 0.003, 'head.rx': -0.8, 'armL.rz': 0.9, 'armR.rz': -0.9, 'pelvis.y': -0.002 }, 'sineInOut'],
    [4.4, { 'chest.rx': 0, 'chest.y': 0, 'head.rx': 0, 'armL.rz': 0, 'armR.rz': 0, 'pelvis.y': 0 }],
  ], { loop: true }),

  /* a spoken accent: the hood dips, the right hand lifts a little */
  gesture('talk', 0.9, [
    [0, {}, 'quadOut'],
    [0.17, { 'head.rx': 7, 'neck.rx': 2.5, 'chest.rx': 1.5, 'armR.rx': -9, 'foreR.rx': -20, 'handR.rx': -6 }, 'sineInOut'],
    [0.42, { 'head.rx': -2, 'neck.rx': 0, 'chest.rx': 0, 'armR.rx': -15, 'foreR.rx': -36, 'handR.rx': 12, 'fingersR.rx': 10 }, 'sineInOut'],
    [0.9, {}],
  ]),
  gesture('nod', 0.6, [
    [0, {}, 'quadOut'],
    [0.15, { 'head.rx': 12, 'neck.rx': 4 }, 'sineInOut'],
    [0.36, { 'head.rx': -3, 'neck.rx': -1 }, 'sineInOut'],
    [0.6, {}],
  ]),
  gesture('shrug', 1.0, [
    [0, {}, 'quadOut'],
    [0.24, { 'armL.y': 0.03, 'armR.y': 0.03, 'armL.rz': 8, 'armR.rz': -8, 'foreL.rx': -30, 'foreR.rx': -30, 'handL.ry': 60, 'handR.ry': -60, 'fingersL.rx': 12, 'fingersR.rx': 12, 'head.rz': 7, 'head.rx': 3, 'chest.y': 0.006 }, 'sineInOut'],
    [0.58, { 'armL.y': 0.027, 'armR.y': 0.027, 'head.rz': 8 }, 'sineInOut'],
    [1.0, {}],
  ]),

  /* both hands in the coat pockets, shoulders up a little */
  blocked('pocket', 4, [
    [0, { ...reach('L', 1, 0.126, -0.07, 0.062), ...reach('R', 1, -0.126, -0.07, 0.062), 'armL.y': 0.012, 'armR.y': 0.012, 'chest.rx': 2, 'head.rx': 4, 'neck.rx': 2, 'handL.s': 0.3, 'handR.s': 0.3, 'fingersL.rx': -40, 'fingersR.rx': -40 }, 'sineInOut'],
    [2, { 'armL.y': 0.016, 'armR.y': 0.016, 'chest.rx': 2.8, 'head.rx': 3 }, 'sineInOut'],
    [4, { 'armL.y': 0.012, 'armR.y': 0.012, 'chest.rx': 2, 'head.rx': 4 }],
  ], { loop: true }),

  /* leaning in with the magnifier: the hand about 0.75 m high and 0.45 m in front, the lens turned a little toward the hood */
  blocked('examineLow', 3.2, [
    [0, {
      ...reach('R', 0, -0.07, 0.775, 0.42),
      'pelvis.rx': 10, 'pelvis.z': -0.07, 'pelvis.y': -0.03, 'chest.rx': 24, 'neck.rx': 8, 'head.rx': 14, 'head.rz': -4,
      'handR.rx': 0, 'handR.ry': -30, 'handR.rz': 0, 'fingersR.rx': -60,
      'armL.rx': -24, 'armL.rz': 3, 'foreL.rx': -12,
    }, 'sineInOut'],
    [1.6, { '@armR.x': -0.055, '@armR.y': 0.765, '@armR.z': 0.435, 'chest.rx': 25.5, 'head.rx': 15.5, 'head.rz': -6, 'armL.rx': -25 }, 'sineInOut'],
    [3.2, { '@armR.x': -0.07, '@armR.y': 0.775, '@armR.z': 0.42, 'chest.rx': 24, 'head.rx': 14, 'head.rz': -4, 'armL.rx': -24 }],
  ], { loop: true }),

  /* standing straight, up on the toes a little, the magnifier held up: about 1.6 m high, 0.35 m in front */
  blocked('examineHigh', 3.2, [
    [0, {
      ...reach('R', 0, -0.13, 1.565, 0.31),
      '@footL.y': 0.028, '@footR.y': 0.028, '@footL.rx': 12, '@footR.rx': 12, 'pelvis.y': 0.04,
      'chest.rx': -5, 'neck.rx': -8, 'head.rx': -16, 'head.rz': -3, 'armR.y': 0.02,
      'handR.rx': 0, 'handR.ry': -60, 'handR.rz': 0, 'fingersR.rx': -60, 'armL.rz': 3, 'foreL.rx': -8,
    }, 'sineInOut'],
    [1.6, { '@armR.x': -0.118, '@armR.y': 1.572, '@armR.z': 0.318, 'head.rx': -18, 'head.rz': -5, 'chest.rx': -6 }, 'sineInOut'],
    [3.2, { '@armR.x': -0.13, '@armR.y': 1.565, '@armR.z': 0.31, 'head.rx': -16, 'head.rz': -3, 'chest.rx': -5 }],
  ], { loop: true }),

  /* the right hand reaches forward at chest height, closes, comes back to the chest (and stays there) */
  blocked('take', 1.2, [
    [0, { ...reach('R', 1, -0.14, 0.14, 0.4, 0), 'chest.rx': 0, 'chest.ry': 0, 'head.rx': 0, 'neck.rx': 0, 'fingersR.rx': 0, 'handR.rx': 0, 'handR.ry': 0 }, 'quadOut'],
    [0.38, { '@ik.armR': 1, 'chest.rx': 7, 'chest.ry': 7, 'head.rx': 6, 'fingersR.rx': 14, 'handR.ry': 0 }, 'sineInOut'],
    [0.52, { 'fingersR.rx': -46, 'chest.rx': 8 }, 'sineInOut'],
    // … held where the hood can look at it: the palm turned up, the thing lying in it
    [0.95, { '@armR.x': -0.07, '@armR.y': 0.1, '@armR.z': 0.2, 'chest.rx': 1, 'chest.ry': 0, 'head.rx': 14, 'neck.rx': 6, 'handR.rx': 62, 'fingersR.rx': -30 }, 'sineInOut'],
    [1.2, { '@armR.x': -0.07, '@armR.y': 0.095, '@armR.z': 0.195, 'head.rx': 15, 'handR.rx': 66 }],
  ], { events: [{ t: 0.5, name: 'grab' }] }),

  /* the right hand goes into the right coat pocket and comes back out empty */
  gesture('stow', 1.2, [
    [0, { ...reach('R', 1, -0.126, -0.07, 0.062, 0) }, 'sineInOut'],
    [0.3, { '@ik.armR': 0.85, 'handR.s': 1, 'fingersR.rx': -44 }, 'sineInOut'],
    [0.44, { '@ik.armR': 1, 'head.rx': 8, 'head.ry': -14, 'chest.ry': -4, 'fingersR.rx': -44, 'handR.s': 0.3, 'armR.y': 0.012 }, 'sineInOut'],
    [0.8, { 'fingersR.rx': 4, 'head.rx': 6, 'handR.s': 0.3 }, 'sineInOut'],
    [0.96, { '@ik.armR': 0.7, 'handR.s': 1 }, 'sineInOut'],
    [1.2, {}],
  ], { events: [{ t: 0.6, name: 'stowed' }] }),

  /* seated: hips on the cushion, thighs forward, feet flat on the floor, hands on the thighs */
  blocked('sit', 5, [
    [0, { ...SIT }, 'sineInOut'],
    [2.5, { 'chest.rx': -1, 'chest.y': 0.003, 'head.rx': 0.2 }, 'sineInOut'],
    [5, { 'chest.rx': -2, 'chest.y': 0, 'head.rx': 1 }],
  ], { loop: true }),
  /* asleep in the seat: the hood has sunk forward */
  blocked('doze', 6.4, [
    [0, { ...DOZE, '@led.lamp': 0.5 }, 'sineInOut'],
    [3.4, { 'chest.rx': 6.6, 'chest.y': 0.004, 'neck.rx': 17, 'head.rx': 22.5, '@led.lamp': 0.64 }, 'sineInOut'],
    [6.4, { 'chest.rx': 5, 'chest.y': 0, 'neck.rx': 16, 'head.rx': 21, '@led.lamp': 0.5 }],
  ], { loop: true }),
  /* waking with a start, from `doze` into `sit` */
  blocked('wake', 0.7, [
    [0, { ...DOZE, 'armL.y': 0, 'armR.y': 0, '@led.lamp': 0.5 }, 'expoOut'],
    [0.14, { '@led.lamp': 1, 'chest.rx': -6, 'neck.rx': -6, 'head.rx': -9, 'head.rz': -2, 'armL.y': 0.03, 'armR.y': 0.03, '@armL.y': 0.71, '@armR.y': 0.72, '@armL.z': 0.13, '@armR.z': 0.12, 'fingersL.rx': 16, 'fingersR.rx': 16, 'chest.y': 0.012 }, 'sineInOut'],
    [0.36, { 'chest.rx': -3, 'neck.rx': -1, 'head.rx': -2, 'head.rz': 0, 'armL.y': 0.012, 'armR.y': 0.012, '@armL.y': 0.66, '@armR.y': 0.66 }, 'sineInOut'],
    [0.7, { ...SIT, 'armL.y': 0, 'armR.y': 0 }],
  ]),

  /* a stumble at walking pace over something at shin height, down flat on the front; it stays down */
  blocked('trip', 2.4, [
    [0, {
      '@ik.legL': 1, '@ik.legR': 1, '@footL.z': 0.16, '@footL.y': 0.05, '@footL.rx': 0, '@footR.z': -0.14, '@footR.y': 0, '@footR.rx': 0,
      'root.rx': 0, 'root.y': 0, 'root.z': 0, 'pelvis.y': 0, 'pelvis.z': 0, 'pelvis.rx': 0, 'chest.rx': 0, 'chest.ry': 0, 'neck.rx': 0, 'head.rx': 0, 'head.rz': 0,
      'legL.rx': 0, 'legR.rx': 0, 'legL.ry': 0, 'legR.ry': 0, 'shinL.rx': 0, 'shinR.rx': 0, 'footL.rx': 0, 'footR.rx': 0,
      'armL.rx': 8, 'armL.rz': 0, 'foreL.rx': 0, 'handL.rx': 0, 'fingersL.rx': 0, 'armR.rx': -8, 'armR.rz': 0, 'foreR.rx': 0, 'handR.rx': 0, 'fingersR.rx': 0, 'hat.rz': 0,
    }, 'quadIn'],
    // the leading foot catches and is left behind; the body keeps going
    [0.14, {
      '@footL.z': -0.1, '@footL.y': 0.08, '@footL.rx': 26, '@footR.z': -0.36, '@footR.y': 0.05, '@footR.rx': 30,
      'pelvis.y': -0.04, 'pelvis.rx': 8, 'chest.rx': 16, 'neck.rx': -6, 'head.rx': -10,
      'armL.rx': -70, 'armL.rz': 30, 'armR.rx': -30, 'armR.rz': -40, 'foreL.rx': -20, 'foreR.rx': -30, 'fingersL.rx': 16, 'fingersR.rx': 16,
    }, 'linear'],
    // arms windmill, the feet leave the floor
    [0.34, {
      '@ik.legL': 0, '@ik.legR': 0,
      'root.rx': 32, 'root.y': 0.02, 'root.z': -0.3, 'pelvis.y': 0, 'pelvis.rx': 0, 'chest.rx': 14, 'neck.rx': -10, 'head.rx': -14,
      'legL.rx': 18, 'shinL.rx': 22, 'legR.rx': 34, 'shinR.rx': 10, 'footL.rx': 30, 'footR.rx': 44,
      'armL.rx': -175, 'armL.rz': 40, 'armR.rx': 60, 'armR.rz': -50, 'foreL.rx': -10, 'foreR.rx': -40,
    }, 'linear'],
    [0.56, {
      'root.rx': 64, 'root.y': 0.07, 'root.z': -0.62, 'chest.rx': 6, 'neck.rx': -12, 'head.rx': -16,
      'legL.rx': 10, 'shinL.rx': 2, 'legR.rx': 26, 'shinR.rx': -6, 'footL.rx': 50, 'footR.rx': 60,
      'armL.rx': -120, 'armL.rz': 50, 'armR.rx': -150, 'armR.rz': -60, 'foreL.rx': -40, 'foreR.rx': -30,
    }, 'quadIn'],
    // down
    [0.74, { ...PRONE, 'root.rx': 88.5, 'root.y': 0.1, 'chest.rx': -2, 'neck.rx': -4, 'head.rx': -6, 'legL.rx': THIGH_REST + 14, 'legR.rx': THIGH_REST + 20, 'shinL.rx': -(THIGH_REST + SHIN_REST) + 14, 'shinR.rx': -(THIGH_REST + SHIN_REST) + 10 }, 'quadOut'],
    // the legs and the hood bounce once
    [0.9, { 'root.rx': 86.6, 'root.y': 0.112, 'chest.rx': 1, 'neck.rx': -14, 'head.rx': -18, 'legL.rx': THIGH_REST + 4, 'legR.rx': THIGH_REST + 8, 'shinL.rx': -(THIGH_REST + SHIN_REST) + 26, 'shinR.rx': -(THIGH_REST + SHIN_REST) + 34, 'hat.rz': 10 }, 'quadIn'],
    [1.12, { ...PRONE, 'hat.rz': -4 }, 'sineInOut'],
    [1.5, { 'hat.rz': 0, 'head.rx': -13, 'fingersR.rx': 24 }, 'sineInOut'],
    [2.0, { ...PRONE }, 'sineInOut'],
    [2.4, { ...PRONE }],
  ], {
    events: [{ t: 0.74, name: 'thud' }],
    // the lamp flickers when it hits the floor
    tracks: { '@led.lamp': [{ t: 0, v: 1, e: 'step' }, { t: 0.74, v: 0.15, e: 'linear' }, { t: 0.84, v: 1, e: 'step' }, { t: 0.92, v: 0.35, e: 'linear' }, { t: 1.04, v: 1 }] },
  }),

  /* up again: onto hands and knees, onto the feet, straighten */
  blocked('getUp', 1.8, [
    [0, {
      ...PRONE, 'pelvis.rx': 0, '@footL.z': 0, '@footL.y': 0, '@footL.rx': 0, '@footR.z': 0, '@footR.y': 0, '@footR.rx': 0,
      ...reach('L', 0, 0.19, 0.045, 0.42, 0), ...reach('R', 0, -0.19, 0.045, 0.42, 0), 'handL.rx': 0, 'handR.rx': 0,
    }, 'sineInOut'],
    // the hands come back beside the chest, the hood lifts
    [0.32, { '@ik.armL': 1, '@ik.armR': 1, 'neck.rx': -18, 'head.rx': -22, 'head.rz': 0, 'root.rx': 86.5, 'root.y': 0.115, 'handL.rx': 50, 'handR.rx': 50, 'fingersL.rx': 18, 'fingersR.rx': 18 }, 'sineInOut'],
    // push: hands and knees, the knees drawn up under the hips
    [0.75, {
      'root.rx': 80, 'root.y': 0.303, 'root.z': -0.81, 'chest.rx': 2, 'neck.rx': -12, 'head.rx': -12,
      'legL.rx': THIGH_REST - 82, 'legR.rx': THIGH_REST - 80, 'legL.ry': 0, 'legR.ry': 0,
      'shinL.rx': -(THIGH_REST + SHIN_REST) + 90, 'shinR.rx': -(THIGH_REST + SHIN_REST) + 88, 'footL.rx': SHIN_REST + 64, 'footR.rx': SHIN_REST + 60,
      'handL.rx': 70, 'handR.rx': 70,
    }, 'sineInOut'],
    // rock back onto the feet
    [1.1, {
      '@ik.legL': 1, '@ik.legR': 1, '@ik.armL': 0, '@ik.armR': 0,
      'root.rx': 0, 'root.y': 0, 'root.z': 0, 'pelvis.y': -0.3, 'pelvis.z': -0.09, 'pelvis.rx': 28, 'chest.rx': 32, 'neck.rx': -6, 'head.rx': -8,
      'armL.rx': -46, 'armL.rz': 8, 'foreL.rx': -30, 'armR.rx': -50, 'armR.rz': -8, 'foreR.rx': -34, 'fingersL.rx': 0, 'fingersR.rx': 0, 'handL.rx': 10, 'handR.rx': 10,
      'legL.rx': 0, 'legR.rx': 0, 'shinL.rx': 0, 'shinR.rx': 0, 'footL.rx': 0, 'footR.rx': 0,
    }, 'sineInOut'],
    // and up
    [1.5, { 'pelvis.y': -0.012, 'pelvis.z': 0, 'pelvis.rx': 1, 'chest.rx': -3, 'neck.rx': 0, 'head.rx': -3, 'armL.rx': 6, 'armL.rz': 3, 'foreL.rx': -10, 'armR.rx': 6, 'armR.rz': -3, 'foreR.rx': -10, 'handL.rx': 0, 'handR.rx': 0 }, 'sineInOut'],
    [1.8, { 'pelvis.y': 0, 'pelvis.rx': 0, 'chest.rx': 0, 'head.rx': 0, 'armL.rx': 0, 'armL.rz': 0, 'foreL.rx': 0, 'armR.rx': 0, 'armR.rz': 0, 'foreR.rx': 0 }],
  ]),

  /* the hood tips toward the right hand, the hand nudges the hat straight, both come back */
  gesture('hatFix', 1.0, [
    [0, { ...reach('R', 1, -0.305, 0.59, 0.04, 0), 'hat.rz': -9, 'hat.rx': 5 }, 'sineInOut'],
    [0.32, { '@ik.armR': 1, 'armR.y': 0.035, 'neck.rz': 9, 'head.rz': 19, 'head.rx': 4, 'chest.rz': 2, 'fingersR.rx': 12, 'handR.rz': -30, 'hat.rz': -9, 'hat.rx': 5 }, 'sineInOut'],
    [0.48, { '@armR.x': -0.29, '@armR.y': 0.6, 'hat.rz': 4, 'hat.rx': 0, 'handR.rz': -42 }, 'sineInOut'],
    [0.62, { '@armR.x': -0.305, '@armR.y': 0.59, 'hat.rz': 0, 'head.rz': 17, 'handR.rz': -30 }, 'sineInOut'],
    [1.0, { 'hat.rz': 0, 'hat.rx': 0 }],
  ]),

  /* both hands lift the hat from chest height; the hood bows to meet it; the hat lands on top */
  gesture('hatOn', 1.4, [
    [0, { ...reach('L', 2, 0.09, -0.22, 0.25, 0), ...reach('R', 2, -0.09, -0.22, 0.25, 0), 'hat.y': -0.58, 'hat.z': 0.26, 'hat.rx': 14 }, 'sineInOut'],
    [0.28, { '@ik.armL': 1, '@ik.armR': 1, 'head.rx': 6, 'neck.rx': 3, 'chest.rx': 2, 'fingersL.rx': -22, 'fingersR.rx': -22, 'handL.rz': 0, 'handR.rz': 0, 'hat.y': -0.58, 'hat.z': 0.26, 'hat.rx': 14 }, 'sineInOut'],
    // up in front of the hood and over the brow, not through it
    [0.5, { '@armL.x': 0.2, '@armL.y': 0.05, '@armL.z': 0.27, '@armR.x': -0.2, '@armR.y': 0.05, '@armR.z': 0.27, 'head.rx': 15, 'neck.rx': 9, 'hat.y': -0.31, 'hat.z': 0.29, 'hat.rx': 8, 'armL.y': 0.02, 'armR.y': 0.02 }, 'sineInOut'],
    [0.66, { '@armL.x': 0.165, '@armL.y': 0.335, '@armL.z': 0.2, '@armR.x': -0.165, '@armR.y': 0.335, '@armR.z': 0.2, 'head.rx': 19, 'neck.rx': 12, 'hat.y': 0.004, 'hat.z': 0.2, 'hat.rx': 4, 'armL.y': 0.03, 'armR.y': 0.03, 'handL.rz': 24, 'handR.rz': -24 }, 'sineInOut'],
    [0.78, { '@armL.x': 0.158, '@armL.y': 0.33, '@armL.z': 0.035, '@armR.x': -0.158, '@armR.y': 0.33, '@armR.z': 0.035, 'head.rx': 20, 'neck.rx': 13, 'chest.rx': 4, 'hat.y': 0.01, 'hat.z': 0, 'hat.rx': 0, 'handL.rz': 30, 'handR.rz': -30 }, 'quadIn'],
    [0.86, { 'hat.y': -0.004, 'head.rx': 23, 'fingersL.rx': 8, 'fingersR.rx': 8 }, 'sineInOut'],
    [0.98, { 'hat.y': 0, 'head.rx': 17, 'neck.rx': 10, '@armL.x': 0.21, '@armR.x': -0.21, '@armL.z': 0.08, '@armR.z': 0.08 }, 'sineInOut'],
    [1.4, { 'hat.y': 0, 'hat.z': 0, 'hat.rx': 0 }],
  ], { events: [{ t: 0.28, name: 'hat.grab' }, { t: 0.78, name: 'hat.on' }] }),

  blocked('tpose', 1, [[0, {}], [1, {}]], { loop: true }),
];

export const ICH: CharacterDef = {
  id: 'ich',
  name: 'ICH',
  height: 1.62,
  eyeHeight: 1.41,
  bones: ICH_BONES,
  limbs: [
    { name: 'legL', upper: 'legL', lower: 'shinL', end: 'footL', pole: [0.04, 0, 1] },
    { name: 'legR', upper: 'legR', lower: 'shinR', end: 'footR', pole: [-0.04, 0, 1] },
    { name: 'armL', upper: 'armL', lower: 'foreL', end: 'handL', pole: [0.55, -0.45, -0.7] },
    { name: 'armR', upper: 'armR', lower: 'foreR', end: 'handR', pole: [-0.55, -0.45, -0.7] },
  ],
  ikSpaces: ['chest', 'head'],
  gait: {
    stride: 1.0, speed: 1.15, halfWidth: 0.076, lift: 0.09, duty: 0.56,
    bob: 0.046, sway: 0.016, hipTwist: 6, chestTwist: 5, lean: 3, armSwing: 17, elbowBend: 12, roll: 1.6, footRoll: 20,
    bones: { pelvis: 'pelvis', chest: 'chest', armL: 'armL', armR: 'armR', foreL: 'foreL', foreR: 'foreR', head: 'head' },
  },
  look: { from: 'gaze', bones: [['head', 0.66, 0.62], ['neck', 0.18, 0.22], ['chest', 0.12, 0.06]], maxYaw: 78, maxPitch: 36 },
  clips: CLIPS,
  overlays: ['talk', 'nod', 'shrug', 'take', 'stow', 'hatFix', 'hatOn'],
  build,
  footprint: 0.27,
};
