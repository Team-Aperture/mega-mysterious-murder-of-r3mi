import * as THREE from 'three';
import { Rng } from '../engine/math';
import { mesh } from '../three/geo';
import { drawTexture, PAL } from '../three/materials';
import type { Build } from './build';
import { dimmable, extrude, fabric, ignorePointLights, paint, panel, roundRect, slab, type P2 } from './kit';
import { AISLE, CABIN, PITCH, ROWS, rowX } from './layout';

/**
 * The shell of the set: floor slab, fuselage lining and ceiling, with the cut shown as a dark
 * cross-section. The lining's cross-section is one curve: straight up from the floor at the
 * far wall to `Y0`, then a quarter ellipse over the seats to the apex above the aisle, ending
 * at the cut edge on the near side.
 */
export const Y0 = 1.34;
const A = -CABIN.wallZ;
const B = CABIN.ceilY - Y0;
/** Thickness of lining + insulation + skin. */
export const SKIN = 0.085;
/** The set is this long: the bulkheads stand in the last 6 cm at each end. */
export const X0 = CABIN.frontX - 0.06;
export const X1 = CABIN.rearX + 0.06;
export const SLAB = 0.16;
/** Panel seams fall midway between two windows. */
const SEAM = CABIN.winDX + PITCH / 2;
/** Door opening in the lining (the door and its frame are built in front.ts). */
export const DOOR_X0 = CABIN.doorX - CABIN.doorW / 2;
export const DOOR_X1 = CABIN.doorX + CABIN.doorW / 2;
export const DOOR_TOP = 1.86;
/** Hole in the lining for a window (the reveal narrows to the pane). */
export const WIN_HOLE = { w: CABIN.winW + 0.075, h: CABIN.winH + 0.075, r: 0.095 };

export const DARK = 0x14161c;

/** Height of the lining above a point of the floor. */
export const ceilAt = (z: number): number => Y0 + B * Math.sqrt(Math.max(0, 1 - (z / A) ** 2));
/** Z of the far wall's lining at a height. */
export const wallAt = (y: number): number => (y <= Y0 ? CABIN.wallZ : -A * Math.sqrt(Math.max(0, 1 - ((y - Y0) / B) ** 2)));

const thetaOfY = (y: number): number => Math.PI - Math.asin(Math.min(1, Math.max(0, (y - Y0) / B)));
const thetaOfZ = (z: number): number => Math.acos(Math.max(-1, Math.min(1, z / A)));
const THETA_END = thetaOfZ(AISLE.near);

/** Arc length along the arch from its foot (theta = PI) to theta. */
const ARC: number[] = [];
const ARC_N = 400;
{
  let s = 0;
  ARC.push(0);
  for (let i = 1; i <= ARC_N; i++) {
    const t = Math.PI - ((i - 0.5) / ARC_N) * (Math.PI - THETA_END);
    s += Math.hypot(A * Math.sin(t), B * Math.cos(t)) * ((Math.PI - THETA_END) / ARC_N);
    ARC.push(s);
  }
}
const arcAt = (theta: number): number => {
  const f = ((Math.PI - theta) / (Math.PI - THETA_END)) * ARC_N;
  const i = Math.max(0, Math.min(ARC_N - 1, Math.floor(f)));
  return ARC[i] + (ARC[i + 1] - ARC[i]) * (f - i);
};
/** Length of the whole cross-section curve (floor to cut edge): the lining texture's v runs over it. */
export const S_TOTAL = Y0 + ARC[ARC_N];
/** Distance along the curve from the floor to a height on the far wall. */
export const sOfY = (y: number): number => (y <= Y0 ? y : Y0 + arcAt(thetaOfY(y)));
export const sOfZ = (z: number): number => Y0 + arcAt(thetaOfZ(z));

export interface Sample { z: number; y: number; nz: number; ny: number; s: number }

/** A point of the lining at distance `s` along the curve, with the normal that points into the cabin. */
export function onLining(s: number): Sample {
  if (s <= Y0) return { z: CABIN.wallZ, y: s, nz: 1, ny: 0, s };
  // invert the arc length table
  const a = s - Y0;
  let lo = 0, hi = ARC_N;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ARC[m] < a) lo = m; else hi = m; }
  const f = lo + (a - ARC[lo]) / Math.max(1e-9, ARC[hi] - ARC[lo]);
  const t = Math.PI - (f / ARC_N) * (Math.PI - THETA_END);
  return atTheta(t);
}
function atTheta(t: number): Sample {
  const c = Math.cos(t), sn = Math.sin(t);
  const l = Math.hypot(c / A, sn / B);
  return { z: A * c, y: Y0 + B * sn, nz: -(c / A) / l, ny: -(sn / B) / l, s: Y0 + arcAt(t) };
}
/** Outline in (z, y) of the space under the lining between two z, standing on y = y0 (for walls across the cabin). */
export function under(z0: number, z1: number, n = 18, y0 = 0): P2[] {
  const out: P2[] = [[z0, y0], [z1, y0]];
  const t0 = thetaOfZ(z1), t1 = thetaOfZ(z0);
  for (let i = 0; i <= n; i++) {
    const s = atTheta(t0 + (t1 - t0) * (i / n));
    out.push([s.z, s.y]);
  }
  return out;
}

/** Extrudes an outline given in (z, y) along X from x0 to x1. */
export function extrudeX(outline: P2[] | THREE.Vector2[], x0: number, x1: number, bevel = 0, crease = 40): THREE.BufferGeometry {
  const g = extrude(outline, Math.abs(x1 - x0), bevel, crease);
  g.rotateY(-Math.PI / 2);
  g.translate((x0 + x1) / 2, 0, 0);
  return g;
}

/** Gives a geometry on the far wall the lining's texture coordinates (so it takes the wall's colour and wash). */
export function liningUv(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.getAttribute('position'), uv = g.getAttribute('uv');
  for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - SEAM) / PITCH, sOfY(p.getY(i)) / S_TOTAL);
  return g;
}

/** A strip of the lining swept along X. `off` moves it along the inward normal; `out` flips it to face outward. */
export function sweep(samples: Sample[], x0: number, x1: number, off = 0, out = false): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  samples.forEach((p, i) => {
    for (const x of [x0, x1]) {
      pos.push(x, p.y + p.ny * off, p.z + p.nz * off);
      nor.push(0, out ? -p.ny : p.ny, out ? -p.nz : p.nz);
      uv.push((x - SEAM) / PITCH, p.s / S_TOTAL);
    }
    if (i === 0) return;
    const a = (i - 1) * 2, b = a + 1, c = a + 2, d = a + 3;
    if (out) idx.push(a, c, b, b, c, d); else idx.push(a, b, d, a, d, c);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  return g;
}

/** Samples of the lining between two distances along the curve (dense on the arch). */
export function liningSamples(s0: number, s1: number): Sample[] {
  const out: Sample[] = [];
  if (s0 < Y0) out.push(onLining(s0));
  if (s1 <= Y0) { out.push(onLining(s1)); return out; }
  const a = Math.max(s0, Y0);
  const n = Math.max(2, Math.ceil((s1 - a) / 0.07));
  for (let i = 0; i <= n; i++) out.push(onLining(a + (s1 - a) * (i / n)));
  return out;
}

/* ------------------------------------------------------------------ textures */

/** Light grey panels: a seam per bay, a dado joint, return-air slots at the floor, a little life. */
function liningTexture(): THREE.CanvasTexture {
  const t = drawTexture(512, 512, (c, w, h) => {
    const yOf = (s: number): number => h * (1 - s / S_TOTAL);
    const base = new THREE.Color(PAL.wall);
    const g = c.createLinearGradient(0, yOf(0), 0, yOf(S_TOTAL));
    const low = base.clone().multiplyScalar(0.86), mid = base.clone(), top = new THREE.Color(0xe6e8ec);
    g.addColorStop(0, `#${low.getHexString()}`);
    g.addColorStop(sOfY(0.5) / S_TOTAL, `#${low.clone().lerp(mid, 0.5).getHexString()}`);
    g.addColorStop(sOfY(0.56) / S_TOTAL, `#${mid.getHexString()}`);
    g.addColorStop(sOfY(1.74) / S_TOTAL, `#${mid.getHexString()}`);
    g.addColorStop(1, `#${top.getHexString()}`);
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    // soft blotches (tiled in x)
    const rng = new Rng(303);
    for (let i = 0; i < 70; i++) {
      const x = rng.range(0, w), y = rng.range(0, h), r = rng.range(18, 70);
      const dark = rng.next() < 0.5;
      for (const ox of [-w, 0, w]) {
        const rg = c.createRadialGradient(x + ox, y, 0, x + ox, y, r);
        rg.addColorStop(0, dark ? 'rgba(60,66,84,0.045)' : 'rgba(255,255,255,0.05)');
        rg.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = rg;
        c.fillRect(x + ox - r, y - r, r * 2, r * 2);
      }
    }
    // dado joint
    const yd = yOf(0.53);
    c.fillStyle = 'rgba(70,76,92,0.75)';
    c.fillRect(0, yd, w, 1.4);
    c.fillStyle = 'rgba(255,255,255,0.5)';
    c.fillRect(0, yd + 1.4, w, 1);
    // return-air slots along the floor
    const y0 = yOf(0.16), y1 = yOf(0.06);
    c.fillStyle = 'rgba(40,44,56,0.8)';
    for (let i = 0; i < 12; i++) c.fillRect(22 + i * 40, y0, 26, y1 - y0);
    c.fillStyle = 'rgba(50,56,70,0.6)';
    c.fillRect(0, yOf(0.035), w, h - yOf(0.035));
    // the seam of the bay, and a second one across the ceiling
    const seam = (x: number, ya: number, yb: number): void => {
      c.fillStyle = 'rgba(64,70,86,0.85)';
      c.fillRect(x - 1.5, ya, 3, yb - ya);
      c.fillStyle = 'rgba(255,255,255,0.55)';
      c.fillRect(x + 1.5, ya, 1.2, yb - ya);
      c.fillStyle = 'rgba(255,255,255,0.3)';
      c.fillRect(x - 2.7, ya, 1.2, yb - ya);
    };
    seam(0, 0, h);
    seam(w, 0, h);
    seam(w / 2, 0, yOf(sOfZ(CABIN.binZ)));
    // the joint where the ceiling panel meets the bins
    const yc = yOf(sOfZ(CABIN.binZ - 0.02));
    c.fillStyle = 'rgba(64,70,86,0.7)';
    c.fillRect(0, yc, w, 1.5);
  });
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Where indirect light falls on the lining: under the bins (the sidewall wash) and around the ceiling strip. */
function washTexture(): THREE.CanvasTexture {
  const t = drawTexture(8, 512, (c, w, h) => {
    const img = c.createImageData(w, h);
    const sBin = sOfY(CABIN.binY), sStrip = sOfZ(STRIP_Z);
    for (let j = 0; j < h; j++) {
      const s = (1 - (j + 0.5) / h) * S_TOTAL;
      let v: number;
      if (s <= sBin) v = Math.exp(-(sBin - s) / 0.42) * 0.95 + 0.03;
      else v = Math.max(0.98 * Math.exp(-(s - sBin) / 0.3), 0.2 + 0.8 * Math.exp(-(((s - sStrip) / 0.3) ** 2)));
      const b = Math.round(255 * Math.pow(Math.min(1, v), 1 / 2.2));
      for (let i = 0; i < w; i++) {
        const o = (j * w + i) * 4;
        img.data[o] = img.data[o + 1] = img.data[o + 2] = b;
        img.data[o + 3] = 255;
      }
    }
    c.putImageData(img, 0, 0);
  });
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  return t;
}

/** Where the light strip runs on the ceiling. */
export const STRIP_Z = -0.27;

/* ------------------------------------------------------------------ build */

export function buildShell(b: Build): void {
  const S = b.S;
  const dark = paint(DARK, 'satin', true);
  const trim = paint(0xb4bac4, 'satin', true);

  /* ---- floor ---- */
  const zFar = CABIN.wallZ, zNear = AISLE.near;
  const carpet = fabric(PAL.carpet, 0x2e3d6c, 'carpet', 0.96);
  const cg = new THREE.PlaneGeometry(X1 - X0, zNear - zFar);
  cg.rotateX(-Math.PI / 2);
  {
    const uv = cg.getAttribute('uv'), p = cg.getAttribute('position');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (p.getX(i) + (X1 - X0) / 2) / 0.3, p.getZ(i) / 0.3);
  }
  const floor = mesh(cg, carpet, S, [(X0 + X1) / 2, 0, (zFar + zNear) / 2]);
  floor.castShadow = false;
  // the slab under it, cut clean at the front, with an aluminium edge
  const sl = slab(dark, S, [(X0 + X1) / 2, -SLAB / 2 - 0.001, (zFar - SKIN + zNear) / 2], X1 - X0, SLAB, zNear - zFar + SKIN);
  sl.castShadow = false;
  slab(trim, S, [(X0 + X1) / 2, -0.008, zNear + 0.003], X1 - X0, 0.022, 0.012).castShadow = false;
  slab(trim, S, [(X0 + X1) / 2, -SLAB + 0.006, zNear + 0.002], X1 - X0, 0.008, 0.008).castShadow = false;

  /* ---- lining ---- */
  const map = liningTexture();
  const wash = washTexture();
  const mkLining = (name: string): THREE.MeshStandardMaterial => {
    const m = new THREE.MeshStandardMaterial({ color: 0xffffff, map, roughness: 0.66, metalness: 0, emissive: 0xffffff, emissiveMap: wash, emissiveIntensity: 1 });
    m.name = name;
    dimmable(m, 'lining');
    b.followColor(m.emissive, 'wash', 0xffffff, 1);
    return m;
  };
  const wallMat = mkLining('set.lining.wall');
  b.shared.liningWall = wallMat;
  const ceilMat = mkLining('set.lining.ceiling');
  ignorePointLights(ceilMat, 'lining');

  // 1 flat lower wall with the window holes (left and right of the door)
  const uvWall = (x: number, y: number): P2 => [(x - SEAM) / PITCH, y / S_TOTAL];
  const holes: THREE.Vector2[][] = [];
  for (let n: number = ROWS.first; n <= ROWS.last; n++) {
    const cx = rowX(n) + CABIN.winDX;
    holes.push(roundRect(WIN_HOLE.w, WIN_HOLE.h, WIN_HOLE.r, 8).map((p) => new THREE.Vector2(p.x + cx, p.y + CABIN.winY)).reverse());
  }
  const flat = (x0: number, x1: number, hs: THREE.Vector2[][]): void => {
    const g = panel([[x0, 0], [x1, 0], [x1, Y0], [x0, Y0]], hs, (x, y) => [x, y, CABIN.wallZ], [0, 0, 1], uvWall);
    mesh(g, wallMat, S).castShadow = false;
  };
  flat(X0, DOOR_X0 - 0.03, []);
  flat(DOOR_X1 + 0.03, X1, holes);

  // 2 the arch: up to just above the bins' underside it is "wall" (reading lamps may fall on it),
  //   from there on "ceiling" (they may not)
  const sSplit = sOfY(CABIN.binY + 0.03), sDoor = sOfY(DOOR_TOP + 0.03);
  const lower = liningSamples(Y0, sSplit), upper = liningSamples(sSplit, S_TOTAL), overDoor = liningSamples(sDoor, S_TOTAL);
  const part = (samples: Sample[], x0: number, x1: number, m: THREE.Material): void => { mesh(sweep(samples, x0, x1), m, S).castShadow = false; };
  part(lower, X0, DOOR_X0 - 0.03, wallMat);
  part(lower, DOOR_X1 + 0.03, X1, wallMat);
  part(upper, X0, DOOR_X0 - 0.03, ceilMat);
  part(upper, DOOR_X1 + 0.03, X1, ceilMat);
  part(overDoor, DOOR_X0 - 0.03, DOOR_X1 + 0.03, ceilMat);

  // 3 the skin outside, and the cut: a dark cross-section at both ends and along the ceiling edge
  const all = [onLining(0), ...liningSamples(Y0, S_TOTAL)];
  all.unshift({ ...all[0], y: -SLAB });
  mesh(sweep(all, X0, X1, -SKIN, true), dark, S).castShadow = false;
  const section = all.slice(1);
  const ring: P2[] = [...section.map((p): P2 => [p.z, p.y]), ...section.slice().reverse().map((p): P2 => [p.z - p.nz * SKIN, p.y - p.ny * SKIN])];
  for (const [x, dir] of [[X0, -1], [X1, 1]] as const) {
    const g = panel(ring, [], (z, y) => [x, y, z], [dir, 0, 0]);
    mesh(g, dark, S).castShadow = false;
  }
  const end = section[section.length - 1];
  {
    // the cut edge of the ceiling: a strip from the lining to the skin, with a thin trim on the inside
    const a = new THREE.Vector3(0, end.y, end.z), o = new THREE.Vector3(0, end.y - end.ny * SKIN, end.z - end.nz * SKIN);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([X0, a.y, a.z, X1, a.y, a.z, X0, o.y, o.z, X1, o.y, o.z], 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(8), 2));
    g.setIndex([0, 1, 3, 0, 3, 2]);
    mesh(g, dark, S).castShadow = false;
    slab(trim, S, [(X0 + X1) / 2, end.y + end.ny * 0.002, end.z + 0.003], X1 - X0, 0.012, 0.01).castShadow = false;
  }

  /* ---- the light strip on the ceiling ---- */
  const st = onLining(sOfZ(STRIP_Z));
  const tilt = Math.atan2(-st.nz, -st.ny) * 180 / Math.PI;   // how far the ceiling leans there
  const stripGroup = new THREE.Group();
  stripGroup.position.set(0, st.y, st.z);
  stripGroup.rotation.x = tilt * Math.PI / 180;
  S.add(stripGroup);
  const xa = CABIN.frontX + 0.25, xb = CABIN.rearX - 0.25;
  slab(paint(0xb9bdc6, 'satin', true), stripGroup, [(xa + xb) / 2, -0.007, 0], xb - xa + 0.06, 0.014, 0.2).castShadow = false;
  const stripMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  stripMat.name = 'set.strip';
  b.followColor(stripMat.color, 'strip', 0xffffff, 1);
  const lens = mesh(new THREE.BoxGeometry(xb - xa, 0.012, 0.13), stripMat, stripGroup, [(xa + xb) / 2, -0.016, 0]);
  lens.castShadow = false;
  lens.receiveShadow = false;
  // a soft bloom of light on the ceiling next to the strip, where the camera can see it
  for (let x = xa + 0.4; x < xb; x += 0.95) b.follow(b.pools, b.pools.add([x, st.y - 0.03, st.z + 0.02], 1.5, 0.5, [90 + tilt, 0, 0]), 'strip', 0xffffff, 0.035);

  /* ---- floor path lights along the far edge of the aisle ---- */
  const zPath = AISLE.far + 0.035;
  slab(paint(0x23252c, 'rubber', true), S, [(xa + xb) / 2, 0.002, zPath], xb - xa, 0.004, 0.03).castShadow = false;
  let k = 0;
  for (let x = CABIN.frontX + 0.35; x < CABIN.rearX - 0.2; x += PITCH / 4, k++) {
    b.lamp([x, 0.004, zPath], 0.011, [-90, 0, 0], 'path', 0xd6e6ff, 1.5);
    if (k % 2 === 0) b.follow(b.pools, b.pools.add([x + PITCH / 8, 0.006, zPath + 0.05], 0.62, 0.34), 'path', 0x9fc4ff, 0.075);
  }
}

