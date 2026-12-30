import * as THREE from 'three';
import { Rng } from '../engine/math';
import { blocked, type ClipDef, type PoseSpec } from '../rig/clip';
import { CH, NCH, type BoneDef, type Rig } from '../rig/rig';
import { SEAT } from '../set/layout';
import { ball, box, capsule, disc, group, haloSprite, lathe, mesh, noShadow, span, tube, RAD, type V3 } from '../three/geo';
import { drawTexture, glow, graphite, joint, PAL, rubber, shell, wearTexture } from '../three/materials';
import { Hose, Lag, socket, type Actor, type CharacterDef, type CharacterParts, type Feature, type Led } from './actor';
import { EXPRESSIONS, Optic, type EyeState } from './optic';
import { Tank } from './tank';

/**
 * V-TGM, built from the canon portrait (docs/reference/vtgm_neutral.png): head and body are
 * ONE bone-white sphere with one very large red eye, big dark hubs at its sides that carry
 * long ribbed arms, short chunky legs on red bellows, and a tank of red liquid on her back
 * with a single hose that arches over to a socket on top.
 *
 * How she is put together: the sphere sits in a dark cup on the hips and can turn, nod and
 * roll in it (that is how she looks at things), and it hangs between the two hubs, which lie
 * exactly on its pitch axis. So when the sphere nods, the arms keep hanging (see `ArmHang`).
 *
 * 1.20 m to the top of the hose. Model space: she faces +Z, her left is +X, feet on y = 0.
 */
const R = 0.31; // the sphere
const C_Y = 0.8; // its centre above the floor
const HIP_Y = 0.53;
const HIP_X = 0.16;
const HUB_X = 0.385; // shoulder pivots
const ARM = 0.24;
const FORE = 0.24;
/** Hip -> knee and knee -> ankle. The knees are a little bent at rest, so the short legs have room to reach in a step. */
const KNEE: V3 = [0.02, -0.21, 0.045];
const ANKLE: V3 = [0.025, -0.21, -0.05];
/** The tank does not sit dead centre on her back but a little toward her right, as in the portrait. Degrees. */
const TANK_YAW = 20;
/** Her limbs are darker than R-3MI's (docs/REFERENCE_GUIDE.md, palette). */
const LIMB = 0x232028;
const LIMB_HI = 0x37333d;
/** The eye: radius of the glass and where its plane sits in front of the sphere's centre. */
const EYE_R = 0.13;
const EYE_Z = 0.262;

export const VTGM_BONES: BoneDef[] = [
  { name: 'root', at: [0, 0, 0] },
  { name: 'pelvis', parent: 'root', at: [0, HIP_Y, 0] },
  { name: 'body', parent: 'pelvis', at: [0, C_Y - HIP_Y, 0] },
  // on the sphere's back; its -Z points away from the sphere
  { name: 'tank', parent: 'body', at: [-0.3 * Math.sin(TANK_YAW * RAD), 0.05, -0.3 * Math.cos(TANK_YAW * RAD)], rot: [0, TANK_YAW, 0] },
  // the arms rest a little spread and bent: the rest pose is her neutral stance
  { name: 'armL', parent: 'body', at: [HUB_X, 0, 0], rot: [4, 0, 9] },
  { name: 'foreL', parent: 'armL', at: [0, -ARM, 0], rot: [-18, 0, -7] },
  // the hands hang with their backs forward, so a raised forearm brings the palm down
  { name: 'handL', parent: 'foreL', at: [0, -FORE, 0], rot: [0, -150, 0] },
  { name: 'fingersL', parent: 'handL', at: [0, -0.118, 0.004], rot: [-30, 0, 0] },
  { name: 'armR', parent: 'body', at: [-HUB_X, 0, 0], rot: [4, 0, -9] },
  { name: 'foreR', parent: 'armR', at: [0, -ARM, 0], rot: [-18, 0, 7] },
  { name: 'handR', parent: 'foreR', at: [0, -FORE, 0], rot: [0, 150, 0] },
  { name: 'fingersR', parent: 'handR', at: [0, -0.118, 0.004], rot: [-30, 0, 0] },
  { name: 'legL', parent: 'pelvis', at: [HIP_X, 0, 0] },
  { name: 'shinL', parent: 'legL', at: KNEE },
  { name: 'footL', parent: 'shinL', at: ANKLE },
  { name: 'legR', parent: 'pelvis', at: [-HIP_X, 0, 0] },
  { name: 'shinR', parent: 'legR', at: [-KNEE[0], KNEE[1], KNEE[2]] },
  { name: 'footR', parent: 'shinR', at: [-ANKLE[0], ANKLE[1], ANKLE[2]] },
];

/* ------------------------------------------------------------------ modelling helpers */

const V = new THREE.Vector3();
const NM = new THREE.Matrix3();
const QA = new THREE.Quaternion();
const QB = new THREE.Quaternion();
const QC = new THREE.Quaternion();
const VA = new THREE.Vector3();
const VB = new THREE.Vector3();
const AX = new THREE.Vector3(1, 0, 0);
const AZ = new THREE.Vector3(0, 0, 1);

/**
 * Bakes a sketch (meshes made with the modelling kit under a loose group) into ONE mesh per
 * material and hangs those on `bone`. She is modelled from about 130 small parts; baked, that
 * is fewer than 40 meshes, which is what a phone wants to draw.
 */
function fuse(sketch: THREE.Object3D, bone: THREE.Object3D): void {
  sketch.updateMatrixWorld(true);
  const byMat = new Map<THREE.Material, THREE.Mesh[]>();
  sketch.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    const mat = m.material as THREE.Material;
    const list = byMat.get(mat);
    if (list) list.push(m); else byMat.set(mat, [m]);
  });
  for (const [mat, list] of byMat) {
    let nv = 0, ni = 0;
    for (const m of list) {
      nv += m.geometry.attributes.position.count;
      ni += m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count;
    }
    const pos = new Float32Array(nv * 3), nor = new Float32Array(nv * 3), uv = new Float32Array(nv * 2);
    const idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    let vo = 0, io = 0;
    for (const m of list) {
      const g = m.geometry;
      const p = g.attributes.position, n = g.attributes.normal, t = g.attributes.uv;
      const mw = m.matrixWorld;
      NM.getNormalMatrix(mw);
      const flip = mw.determinant() < 0; // a mirrored part: turn its triangles round
      for (let i = 0; i < p.count; i++) {
        const k = vo + i;
        V.fromBufferAttribute(p, i).applyMatrix4(mw);
        pos[k * 3] = V.x; pos[k * 3 + 1] = V.y; pos[k * 3 + 2] = V.z;
        V.fromBufferAttribute(n, i).applyMatrix3(NM).normalize();
        nor[k * 3] = V.x; nor[k * 3 + 1] = V.y; nor[k * 3 + 2] = V.z;
        if (t) { uv[k * 2] = t.getX(i); uv[k * 2 + 1] = t.getY(i); }
      }
      const src = g.index;
      const count = src ? src.count : p.count;
      for (let i = 0; i < count; i += 3) {
        const a = (src ? src.getX(i) : i) + vo, b = (src ? src.getX(i + 1) : i + 1) + vo, c = (src ? src.getX(i + 2) : i + 2) + vo;
        idx[io++] = a; idx[io++] = flip ? c : b; idx[io++] = flip ? b : c;
      }
      vo += p.count;
      g.dispose();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    const out = new THREE.Mesh(g, mat);
    out.castShadow = list.some((m) => m.castShadow);
    out.receiveShadow = list.some((m) => m.receiveShadow);
    out.name = `${bone.name}:${mat.name || 'light'}`;
    bone.add(out);
  }
}

/**
 * A lathed stack of rings from `a` to `b`: `ribs` crests of radius `rc`, grooves of radius
 * `rv` between them. `flat` is the share of each rib that is crest (high = stacked segments
 * with narrow grooves, low = an accordion).
 */
function ribbed(mat: THREE.Material, parent: THREE.Object3D, a: V3, b: V3, ribs: number, rv: number, rc: number, flat: number, seg = 18): THREE.Mesh {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const h = len / ribs, e = (h * (1 - flat)) / 2;
  const pts: THREE.Vector2[] = [new THREE.Vector2(0, -len / 2)];
  for (let i = 0; i < ribs; i++) {
    const y = -len / 2 + i * h;
    // every crest corner twice: a doubled point makes a hard edge on a lathe
    pts.push(new THREE.Vector2(rv, y), new THREE.Vector2(rc, y + e), new THREE.Vector2(rc, y + e), new THREE.Vector2(rc, y + h - e), new THREE.Vector2(rc, y + h - e));
  }
  pts.push(new THREE.Vector2(rv, len / 2), new THREE.Vector2(0, len / 2));
  const m = mesh(new THREE.LatheGeometry(pts, seg), mat, parent);
  span(m, a, b);
  return m;
}

/** A thin dark line on the sphere: part of a great or small circle (a panel seam). */
function seam(mat: THREE.Material, parent: THREE.Object3D, radius: number, arcDeg: number, pos: V3 = [0, 0, 0]): THREE.Mesh {
  const m = mesh(new THREE.TorusGeometry(radius, 0.0024, 5, Math.max(6, Math.round((radius * arcDeg * RAD) / 0.022)), arcDeg * RAD), mat, parent, pos);
  m.castShadow = false;
  return m;
}

/** A slim ring (trim lines, LED rings): like the kit's `ring`, with as few sides as it can get away with. */
function band(mat: THREE.Material, parent: THREE.Object3D, pos: V3, r: number, tubeR: number, axis: 'x' | 'y' | 'z', seg = 32, sides = 6): THREE.Mesh {
  const g = new THREE.TorusGeometry(r, tubeR, sides, seg);
  if (axis === 'x') g.rotateY(Math.PI / 2);
  else if (axis === 'y') g.rotateX(Math.PI / 2);
  const m = mesh(g, mat, parent, pos);
  m.castShadow = false;
  return m;
}

/** A capsule from `a` to `b` with lean end caps (fingers). */
function pill(mat: THREE.Material, parent: THREE.Object3D, a: V3, b: V3, r: number, seg = 9): THREE.Mesh {
  const m = mesh(new THREE.CapsuleGeometry(r, Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), 3, seg), mat, parent);
  span(m, a, b);
  return m;
}

let shellMat: THREE.MeshPhysicalMaterial | undefined;
/**
 * Her shell: the shared worn lacquer, plus what years of service have left on it. The map is
 * laid out for a sphere whose poles are the eye and the back: u runs round the eye's axis,
 * v from the back (0) to the eye (1).
 */
function wornShell(): THREE.MeshPhysicalMaterial {
  if (shellMat) return shellMat;
  const m = shell(PAL.shellV, true).clone();
  m.name = 'vt.shell';
  const rough = wearTexture(true).clone();
  rough.repeat.set(3, 2);
  m.roughnessMap = rough;
  const map = drawTexture(512, 256, (c, w, h) => {
    const rng = new Rng(1303);
    c.fillStyle = '#ffffff';
    c.fillRect(0, 0, w, h);
    // every mark is drawn three times, so the map wraps round the sphere without a seam
    const wrap = (draw: (dx: number) => void): void => { for (const dx of [-w, 0, w]) draw(dx); };
    // nothing near the back pole, where the map is pinched
    const y0 = h * 0.04, y1 = h * 0.86;
    // the underside is at u = 1/4 (the sphere's poles are the eye and the back): it is the dirtier half
    for (const dx of [0, w]) {
      const g = c.createLinearGradient(dx - w * 0.02, 0, dx + w * 0.52, 0);
      g.addColorStop(0, 'rgba(104,96,84,0)');
      g.addColorStop(0.5, 'rgba(104,96,84,0.13)');
      g.addColorStop(1, 'rgba(104,96,84,0)');
      c.fillStyle = g;
      c.fillRect(dx - w * 0.02, 0, w * 0.54, h);
    }
    // grime: soft grey-brown clouds
    for (let i = 0; i < 46; i++) {
      const x = rng.range(0, w), y = rng.range(y0, y1), r = rng.range(14, 62), a = rng.range(0.03, 0.085);
      wrap((dx) => {
        const g = c.createRadialGradient(x + dx, y, 0, x + dx, y, r);
        g.addColorStop(0, `rgba(96,88,76,${a.toFixed(3)})`);
        g.addColorStop(1, 'rgba(96,88,76,0)');
        c.fillStyle = g;
        c.fillRect(x + dx - r, y - r, r * 2, r * 2);
      });
    }
    c.lineCap = 'round';
    // hairline scratches
    for (let i = 0; i < 150; i++) {
      const x = rng.range(0, w), y = rng.range(y0, y1), ang = rng.range(0, Math.PI), l = rng.range(5, 30);
      const light = rng.next() < 0.25;
      c.strokeStyle = light ? `rgba(255,255,255,${rng.range(0.3, 0.6).toFixed(2)})` : `rgba(58,52,46,${rng.range(0.1, 0.3).toFixed(2)})`;
      c.lineWidth = rng.range(0.5, 1.1);
      wrap((dx) => { c.beginPath(); c.moveTo(x + dx, y); c.lineTo(x + dx + Math.cos(ang) * l, y + Math.sin(ang) * l); c.stroke(); });
    }
    // gouges: a dark cut with a bright lip
    for (let i = 0; i < 11; i++) {
      const x = rng.range(0, w), y = rng.range(y0, y1), ang = rng.range(0, Math.PI), l = rng.range(7, 18), bend = rng.range(-4, 4);
      const ex = Math.cos(ang) * l, ey = Math.sin(ang) * l;
      wrap((dx) => {
        c.strokeStyle = 'rgba(46,42,38,0.5)';
        c.lineWidth = 1.2;
        c.beginPath(); c.moveTo(x + dx, y); c.quadraticCurveTo(x + dx + ex / 2 + bend, y + ey / 2 - bend, x + dx + ex, y + ey); c.stroke();
        c.strokeStyle = 'rgba(255,255,255,0.5)';
        c.lineWidth = 0.7;
        c.beginPath(); c.moveTo(x + dx + 1, y + 1.2); c.quadraticCurveTo(x + dx + ex / 2 + bend + 1, y + ey / 2 - bend + 1.2, x + dx + ex + 1, y + ey + 1.2); c.stroke();
      });
    }
    // chips in the lacquer
    for (let i = 0; i < 30; i++) {
      const x = rng.range(0, w), y = rng.range(y0, y1), r = rng.range(0.7, 1.7), sq = rng.range(0.7, 1.6), rot = rng.range(0, Math.PI);
      wrap((dx) => {
        c.fillStyle = `rgba(52,48,44,${rng.range(0.35, 0.65).toFixed(2)})`;
        c.beginPath(); c.ellipse(x + dx, y, r * sq, r, rot, 0, Math.PI * 2); c.fill();
      });
    }
  });
  map.wrapS = THREE.RepeatWrapping;
  m.map = map;
  return (shellMat = m);
}

let accentMat: THREE.MeshStandardMaterial | undefined;
/** The red of her bellows and trim rings: lacquer, not light. */
function accent(): THREE.MeshStandardMaterial {
  return (accentMat ??= new THREE.MeshStandardMaterial({ color: PAL.vtAccent, roughness: 0.4, metalness: 0.12, envMapIntensity: 1.1, name: 'vt.accent' }));
}

let hoseMat: THREE.MeshStandardMaterial | undefined;
const HOSE_RIBS = 13;
/** The hose: black ribs with red showing in the grooves (one stripe of texture per rib). */
function hoseMaterial(): THREE.MeshStandardMaterial {
  if (hoseMat) return hoseMat;
  const tex = drawTexture(4, 32, (c, w, h) => {
    c.fillStyle = '#1b181f';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#c0322c';
    c.fillRect(0, h * 0.36, w, h * 0.28);
  });
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, HOSE_RIBS);
  hoseMat = new THREE.MeshStandardMaterial({ color: 0xffffff, map: tex, roughness: 0.46, metalness: 0.25, name: 'vt.hose' });
  return hoseMat;
}

/**
 * The hubs lie on the sphere's pitch axis, and the arms hang from them: when the sphere nods
 * or looks up, the arms stay where gravity wants them instead of swinging along like the
 * hands of a clock. An arm that is placed by IK is left alone.
 */
class ArmHang implements Feature {
  private readonly body: number;
  private readonly arms: Array<[THREE.Object3D, string]>;
  constructor(rig: Rig) {
    this.body = rig.boneIndex('body') * NCH;
    this.arms = [[rig.bone('armL'), 'armL'], [rig.bone('armR'), 'armR']];
  }
  update(_dt: number, a: Actor): void {
    const v = a.rig.pose.v;
    const pitch = v[this.body + CH.rx];
    if (Math.abs(pitch) < 1e-5) return;
    // the body turns yaw, pitch, roll: take the pitch out again from the arm's point of view
    QB.setFromAxisAngle(AZ, v[this.body + CH.rz]);
    QC.copy(QB).invert();
    for (const [bone, name] of this.arms) {
      const held = Math.max(a.rig.pose.params[`ik.${name}`] ?? 0, a.reach[name]?.weight ?? 0);
      if (held >= 1) continue;
      QA.setFromAxisAngle(AX, -pitch * (1 - Math.max(0, held))).premultiply(QC).multiply(QB);
      bone.quaternion.premultiply(QA);
      bone.updateMatrixWorld(true);
    }
  }
}

/**
 * The slit lamp flares like a raised eyebrow. Clips key `@lamp.flare` from 0 (normal) to 1;
 * unlike `@led.lamp`, which can only dim, it rests at 0, so it also works in additive layers.
 */
class Brow implements Feature {
  private readonly base: number;
  private readonly haloBase: number;
  constructor(private readonly led: Led) {
    this.base = led.base;
    this.haloBase = led.haloBase ?? 0;
  }
  update(_dt: number, a: Actor): void {
    const k = Math.min(1, Math.max(0, a.rig.pose.params['lamp.flare'] ?? 0));
    this.led.base = this.base * (1 + 0.9 * k);
    this.led.haloBase = this.haloBase * (1 + 1.8 * k);
  }
}

/** A hand over the eye shades it: the glow and the light it throws go down while a palm lies on the glass. */
class Shade implements Feature {
  constructor(private readonly eye: THREE.Object3D, private readonly palms: THREE.Object3D[]) {}
  update(_dt: number, a: Actor): void {
    this.eye.getWorldPosition(VA);
    let open = 1;
    for (const p of this.palms) open = Math.min(open, (p.getWorldPosition(VB).distanceTo(VA) - 0.11) / 0.07);
    if (open >= 1) return;
    const prm = a.rig.pose.params;
    prm['eye.dim'] = (prm['eye.dim'] ?? 1) * (0.25 + 0.75 * Math.max(0, open));
  }
}

/* ------------------------------------------------------------------ the model */

function build(rig: Rig): CharacterParts {
  const white = wornShell();
  const dark = graphite(LIMB);
  const darkHi = graphite(LIMB_HI);
  const black = joint();
  const red = accent();
  const grip = rubber(0x16141a);
  const leds: Record<string, Led> = {};
  const features: Feature[] = [];
  const anchors: Record<string, THREE.Object3D> = {};
  const led = (name: string, color: number, intensity: number): THREE.MeshStandardMaterial => {
    const m = glow(color, intensity);
    leds[name] = { mat: m, base: intensity };
    return m;
  };
  const halo = (name: string, on: THREE.Object3D, at: V3, color: number, size: number, opacity: number): void => {
    const s = haloSprite(color, size, opacity);
    s.position.set(...at);
    on.add(s);
    leds[name].halo = s;
    leds[name].haloBase = opacity;
  };

  /* ---------------------------------------------------------------- the sphere */
  const body = rig.bone('body');
  const b = new THREE.Group();
  // the shell: a sphere whose pole points forward, with the pole cut away for the eye
  const open = Math.asin(0.15 / R);
  mesh(new THREE.SphereGeometry(R, 48, 26, 0, Math.PI * 2, open, Math.PI - open), white, b, undefined, [90, 0, 0]);
  // the bezel: a thick black ring that stands a little proud of the shell and funnels down to the glass,
  // then a red bead, then a raised rim of the shell itself
  lathe(black, b, [
    [0.1565, 0.25], [0.1565, 0.276], [0.153, 0.2815], [0.146, 0.2836], [0.14, 0.282], [0.134, 0.2725], [0.1296, 0.2618],
  ], 48).rotation.x = Math.PI / 2;
  band(red, b, [0, 0, 0.2688], 0.1608, 0.0046, 'z', 48);
  band(white, b, [0, 0, 0.2582], 0.1722, 0.0078, 'z', 48);
  const optic = new Optic({ radius: EYE_R, color: PAL.vtEye, arc: 0.12, ringWidth: 0.04, travel: 0.36, light: 0.8, dome: 0, glint: 0.4 });
  optic.group.position.set(0, 0, EYE_Z);
  body.add(optic.group);
  anchors.eye = group(body, [0, 0, 0.34]);
  anchors.headTop = group(body, [0, R, 0]);

  // panel seams: the meridian over the crown and under the eye, a ring round each hub, the belt through eye and hubs
  const rimA = 36.5, hubA = 28.5; // how far the eye's rim and the hub rings reach round the sphere, degrees
  const crown = seam(black, b, R + 0.0004, 236 - rimA); // from above the eye over the top and down the back into the cup
  crown.rotation.set(0, -Math.PI / 2, 0);
  crown.rotateZ(rimA * RAD);
  const chin = seam(black, b, R + 0.0004, 58 - rimA); // from under the eye down into the cup
  chin.rotation.set(0, -Math.PI / 2, 0);
  chin.rotateZ(-58 * RAD);
  for (const s of [1, -1]) seam(black, b, R * Math.sin(hubA * RAD) + 0.0004, 360, [s * R * Math.cos(hubA * RAD), 0, 0]).rotation.y = Math.PI / 2;
  const beltF = 90 - rimA - hubA;
  for (const [from, len] of [[hubA, beltF], [180 - hubA - beltF, beltF], [180 + hubA, 180 - 2 * hubA]]) {
    const belt = seam(black, b, R + 0.0004, len);
    belt.rotation.set(Math.PI / 2, 0, 0); // the arc now starts at her left (+X) and runs toward the front
    belt.rotateZ(from * RAD);
  }

  // the slit lamp, above the eye like an eyebrow
  const lampA = 26 * RAD;
  const lampG = group(b, [0, R * Math.cos(lampA), R * Math.sin(lampA)], [26, 0, 0]);
  box(black, lampG, [0, 0.004, 0], 0.104, 0.02, 0.052, 0.009, 2);
  noShadow(box(led('lamp', PAL.vtEye, 2.0), lampG, [0, 0.0125, 0], 0.064, 0.008, 0.02, 0.0035, 1));
  halo('lamp', body, [0, (R + 0.03) * Math.cos(lampA), (R + 0.03) * Math.sin(lampA)], PAL.vtEye, 0.17, 0.13);

  // the hose socket on top, toward the back and in line with the tank
  const sockA = 33 * RAD, sockY = TANK_YAW * RAD;
  const sockN: V3 = [-Math.sin(sockA) * Math.sin(sockY), Math.cos(sockA), -Math.sin(sockA) * Math.cos(sockY)];
  const sockG = group(group(b, [0, 0, 0], [0, TANK_YAW, 0]), [0, R * Math.cos(sockA), -R * Math.sin(sockA)], [-33, 0, 0]);
  disc(black, sockG, [0, 0.008, 0], 0.046, 0.032, 'y', 0.3, 24);
  disc(black, sockG, [0, 0.036, 0], 0.034, 0.03, 'y', 0.3, 20);

  // the hubs (the part that belongs to the sphere), each with a red pinstripe at its foot, and a vent above each
  for (const s of [1, -1]) {
    disc(black, b, [s * 0.302, 0, 0], 0.118, 0.05, 'x', 0.3, 36);
    disc(black, b, [s * 0.338, 0, 0], 0.09, 0.03, 'x', 0.3, 32);
    band(red, b, [s * 0.2885, 0, 0], 0.119, 0.0026, 'x', 40);
    const vent = group(b, [0, 0, 0], [-16, 0, -s * 40]);
    box(black, vent, [0, R - 0.002, 0], 0.042, 0.014, 0.092, 0.006, 1);
  }
  fuse(b, body);

  /* ---------------------------------------------------------------- hips */
  const pelvis = rig.bone('pelvis');
  const p = new THREE.Group();
  const cy = C_Y - HIP_Y;
  const cupA = 34 * RAD, cupR = R + 0.0085;
  // the cup the sphere sits and turns in, with a red line round its rim
  mesh(new THREE.SphereGeometry(cupR, 40, 6, 0, Math.PI * 2, Math.PI - cupA, cupA), dark, p, [0, cy, 0]);
  band(red, p, [0, cy - cupR * Math.cos(cupA) + 0.001, 0], cupR * Math.sin(cupA), 0.003, 'y', 44);
  // the lift column: hidden inside the sphere until it rises out of the cup
  tube(dark, p, [0, -0.03, 0], [0, 0.07, 0], 0.09, 0.09, 16);
  fuse(p, pelvis);

  /* ---------------------------------------------------------------- arms */
  for (const s of [1, -1] as const) {
    const side = s === 1 ? 'L' : 'R';
    const arm = rig.bone(`arm${side}`);
    const fore = rig.bone(`fore${side}`);
    const hand = rig.bone(`hand${side}`);
    const fingers = rig.bone(`fingers${side}`);

    // the turning part of the hub: yoke, cap and ring. It stays square to the hub axis although the arm rests spread.
    const a = new THREE.Group();
    const square = rig.restQuat[rig.boneIndex(`arm${side}`)].clone().invert();
    const hub = group(a);
    hub.quaternion.copy(square);
    disc(black, hub, [0, 0, 0], 0.068, 0.058, 'x', 0.3, 30);
    disc(black, hub, [s * 0.04, 0, 0], 0.055, 0.026, 'x', 0.35, 30);
    disc(black, hub, [s * 0.054, 0, 0], 0.02, 0.008, 'x', 0.3, 16);
    noShadow(band(led(`hub${side}`, PAL.vtAccent, 2.1), hub, [s * 0.0525, 0, 0], 0.037, 0.0072, 'x', 30, 8));
    V.set(s * 0.07, 0, 0).applyQuaternion(square);
    halo(`hub${side}`, arm, [V.x, V.y, V.z], PAL.vtAccent, 0.2, 0.14);
    // upper arm: a corrugated sleeve, black ribs with red in the grooves (the same make as the tank hose)
    tube(black, a, [0, -0.03, 0], [0, -0.07, 0], 0.041, 0.037, 16);
    ribbed(black, a, [0, -0.064, 0], [0, -0.214, 0], 5, 0.03, 0.045, 0.5, 16);
    tube(red, a, [0, -0.066, 0], [0, -0.212, 0], 0.039, 0.039, 14);
    fuse(a, arm);

    // elbow with a red ring on each face, three black segments, then the heavy cuff
    const f = new THREE.Group();
    disc(dark, f, [0, 0, 0], 0.048, 0.094, 'x', 0.08, 24);
    for (const o of [1, -1]) {
      band(red, f, [o * 0.0468, 0, 0], 0.03, 0.0042, 'x', 24);
      disc(dark, f, [o * 0.048, 0, 0], 0.016, 0.008, 'x', 0.3, 14);
    }
    ribbed(dark, f, [0, -0.04, 0], [0, -0.127, 0], 3, 0.036, 0.047, 0.8, 16);
    lathe(dark, f, [[0, -0.243], [0.046, -0.243], [0.058, -0.231], [0.06, -0.2], [0.058, -0.165], [0.053, -0.135], [0.038, -0.123], [0, -0.123]], 20);
    band(red, f, [0, -0.2385, 0], 0.0515, 0.004, 'y', 28);
    fuse(f, fore);

    // hand: a heavy gauntlet. Palm side is +Z, thumb outward.
    const h = new THREE.Group();
    ball(dark, h, [0, 0, 0], 0.04, 0.04, 0.04, 16);
    box(dark, h, [0, -0.064, 0.002], 0.132, 0.108, 0.06, 0.026, 2);
    ball(dark, h, [0, -0.06, -0.022], 0.056, 0.05, 0.024, 16);
    const th = group(h, [s * 0.058, -0.04, 0.02], [-40, 0, s * 24]);
    pill(dark, th, [0, 0, 0], [0, -0.05, 0], 0.0225, 10);
    const th2 = group(th, [0, -0.05, 0], [-28, 0, -s * 14]);
    pill(dark, th2, [0, 0, 0], [0, -0.036, 0], 0.0205, 10);
    fuse(h, hand);
    anchors[`palm${side}`] = group(hand, [0, -0.066, 0.034]);

    // four thick fingers on one knuckle bone, curled as they hang
    const fg = new THREE.Group();
    for (let i = 0; i < 4; i++) {
      const len = [0.06, 0.07, 0.068, 0.056][i];
      const f1 = group(fg, [(i - 1.5) * 0.033, 0, 0]);
      pill(grip, f1, [0, 0, 0], [0, -len * 0.55, 0], 0.019);
      const f2 = group(f1, [0, -len * 0.55, 0], [-42, 0, 0]);
      pill(grip, f2, [0, 0, 0], [0, -len * 0.5, 0], 0.018);
    }
    fuse(fg, fingers);
  }

  /* ---------------------------------------------------------------- legs */
  const legDir = new THREE.Vector3(...KNEE).normalize();
  const ankleDir = new THREE.Vector3(...ANKLE).normalize();
  for (const s of [1, -1] as const) {
    const side = s === 1 ? 'L' : 'R';
    const leg = rig.bone(`leg${side}`);
    const shin = rig.bone(`shin${side}`);
    const foot = rig.bone(`foot${side}`);
    const on = (t: number): V3 => [s * legDir.x * t, legDir.y * t, legDir.z * t];
    const down = (t: number, fwd = 0): V3 => [s * ankleDir.x * t, ankleDir.y * t, ankleDir.z * t + fwd];

    // thigh: a collar that turns in the hip (its top end stays hidden inside the sphere), then a slim red bellows
    const l = new THREE.Group();
    tube(dark, l, on(-0.07), on(0.055), 0.06, 0.055, 20);
    tube(dark, l, on(0.048), on(0.08), 0.047, 0.044, 20);
    ribbed(red, l, on(0.076), on(0.174), 3, 0.033, 0.047, 0.3, 20);
    fuse(l, leg);

    // knee: an axle with a cap on each side (the red rings), and the armoured shin that widens into the boot
    const k = new THREE.Group();
    disc(black, k, [0, 0, 0], 0.052, 0.1, 'x', 0.08, 24);
    const kneeLed = led(`knee${side}`, PAL.vtAccent, 2.0);
    for (const o of [1, -1]) {
      disc(black, k, [o * 0.06, 0, 0], 0.054, 0.024, 'x', 0.3, 24);
      disc(black, k, [o * 0.073, 0, 0], 0.014, 0.008, 'x', 0.3, 12);
      noShadow(band(kneeLed, k, [o * 0.0722, 0, 0], 0.03, 0.006, 'x', 26, 8));
    }
    halo(`knee${side}`, shin, [s * 0.088, 0, 0], PAL.vtAccent, 0.13, 0.11);
    tube(dark, k, down(0.02), down(0.2), 0.064, 0.09, 22);
    const greave = capsule(darkHi, k, down(0.05, 0.04), down(0.16, 0.055), 0.054, 12);
    greave.scale.z = 0.6;
    tube(darkHi, k, down(0.182), down(0.216), 0.094, 0.096, 22);
    fuse(k, shin);

    // ankle and the heavy boot: a tall heel block, a low toe, a sloping instep between them
    const ft = new THREE.Group();
    disc(dark, ft, [0, 0, 0], 0.042, 0.206, 'x', 0.1, 20);
    box(dark, ft, [0, -0.045, -0.02], 0.185, 0.11, 0.19, 0.03, 2);
    box(dark, ft, [0, -0.064, 0.105], 0.18, 0.072, 0.17, 0.026, 2);
    const instep = box(darkHi, ft, [0, -0.022, 0.092], 0.166, 0.04, 0.15, 0.016, 2);
    instep.rotation.x = 27 * RAD;
    box(darkHi, ft, [0, -0.05, 0.168], 0.17, 0.05, 0.05, 0.02, 2);
    box(dark, ft, [0, -0.099, 0.035], 0.192, 0.022, 0.31, 0.008, 1);
    fuse(ft, foot);
  }

  /* ---------------------------------------------------------------- tank and hose */
  const tankBone = rig.bone('tank');
  const tank = new Tank({ radius: 0.085, height: 0.37, color: PAL.vtFluid, level: 0.56 });
  tank.glow = 0.42;
  tank.group.position.set(0, 0, -0.14);
  tankBone.add(tank.group);
  const t = new THREE.Group();
  // two struts from the sphere hold the tank by its caps
  tube(black, t, [0, 0.169, -0.052], [0, 0.14, 0.075], 0.017, 0.017, 10);
  tube(black, t, [0, -0.169, -0.052], [0, -0.15, 0.03], 0.017, 0.017, 10);
  // filler neck on the top cap (the hose plugs in here) and a drain plug below
  disc(black, t, [0, 0.2, -0.14], 0.038, 0.03, 'y', 0.3, 20);
  disc(black, t, [0, 0.226, -0.14], 0.03, 0.026, 'y', 0.3, 18);
  disc(black, t, [0, -0.194, -0.14], 0.03, 0.018, 'y', 0.3, 18);
  fuse(t, tankBone);
  // the one hose: tank top -> over the top of the sphere -> socket
  const sockEnd: V3 = [(R + 0.05) * sockN[0], (R + 0.05) * sockN[1], (R + 0.05) * sockN[2]];
  features.push(new Hose(rig.root, socket(tankBone, [0, 0.237, -0.14], [0, 0.14, 0.012]), socket(body, sockEnd, [0.13 * sockN[0], 0.13 * sockN[1], 0.13 * sockN[2]]), hoseMaterial(),
    { radius: 0.0275, ribs: HOSE_RIBS, ribDepth: 0.22, sides: 12 }, { points: 9, stiffness: 1500, zeta: 0.45 }));

  // the sphere overshoots a little when she stops; the arms keep hanging when it nods
  features.push(new Lag(body, [0, R, 0], { freq: 2.6, zeta: 0.5, limit: 4 }));
  features.push(new ArmHang(rig));
  features.push(new Brow(leds.lamp));
  features.push(new Shade(anchors.eye, [anchors.palmL, anchors.palmR]));

  anchors.tankCap = group(tankBone, [0, 0.2, -0.14]);
  return { optic, tank, features, leds, anchors };
}

/* ------------------------------------------------------------------ clips */

/*
 * The rest pose is her neutral stance, so every one-shot below is a set of DELTAS that starts
 * and ends at zero. On the base layer it replaces the idle loop; over `sit` it can be played
 * on an additive layer and the legs stay where they are.
 */

/** Seated in an airline seat (layout.ts): the cup rests on the cushion, the legs stick out over the front edge. */
const SEAT_DROP = SEAT.panY - (C_Y - R - 0.0085);
const SIT_ARM = 16, SIT_FORE = -96;
const SIT: PoseSpec = {
  '@ik.legL': 0, '@ik.legR': 0,
  'pelvis.y': SEAT_DROP, 'pelvis.z': 0.14,
  'legL.rx': -78, 'legR.rx': -78, 'shinL.rx': 40, 'shinR.rx': 40, 'footL.rx': 28, 'footR.rx': 28,
  'armL.rx': SIT_ARM, 'armR.rx': SIT_ARM, 'foreL.rx': SIT_FORE, 'foreR.rx': SIT_FORE,
};
/**
 * The facepalm, in the sphere's own space: where the right wrist is when the hand lies on the eye, how the
 * hand is turned on its forearm there, and where the wrist hangs at rest (the arm is handed back to the pose there).
 */
const ON_EYE: V3 = [-0.135, -0.055, 0.372];
const PALM: V3 = [-63, -84.2, 5.4];
const HANG: V3 = [-0.429, -0.469, 0.041];
/**
 * Pressing the aisle armrest (seated; root space). PRESS is the left wrist at the bottom of the push, with the
 * fingers on the pad just above the call and recline buttons of seats.ts. PRESS_PATH is the way there: from
 * where the wrist rests in `sit`, round BELOW the shoulder (the elbow would whip about if the wrist passed
 * close to it), up to the hover point over the pad.
 */
const PRESS: V3 = [0.379, 0.718, -0.138];
const PRESS_PATH: V3[] = [[0.42, 0.572, 0.298], [0.46, 0.56, 0.08], [0.45, 0.64, -0.1], [0.409, 0.763, -0.138]];
const PRESS_HAND: V3 = [16.7, -126.9, -45.2];
const PRESS_HALF: V3 = [8, -63, -23];
const wrist = (p: V3): PoseSpec => ({ '@armL.x': p[0], '@armL.y': p[1], '@armL.z': p[2] });
/** Both planted feet, lifted and moved forward together (root space). */
const feet = (y: number, z: number): PoseSpec => ({ '@footL.y': y, '@footR.y': y, '@footL.z': z, '@footR.z': z });

const CLIPS: ClipDef[] = [
  // She is VERY still: one slow breath, and nothing else.
  blocked('idle', 5, [
    [0, { 'body.y': 0, 'body.s': 1 }, 'sineInOut'],
    [2.5, { 'body.y': 0.0015, 'body.s': 1.005 }, 'sineInOut'],
    [5, { 'body.y': 0, 'body.s': 1 }],
  ], { loop: true }),

  // A spoken line: the sphere tips toward the listener, the right hand comes up a little.
  blocked('talk', 0.9, [
    [0, { body: [0, 0, 0], 'armR.rx': 0, 'foreR.rx': 0, 'fingersR.rx': 0, '@lamp.flare': 0 }, 'quadOut'],
    [0.2, { body: [5, 0, 2.5], 'armR.rx': -9, 'foreR.rx': -30, 'fingersR.rx': 14, '@lamp.flare': 0.45 }, 'sineInOut'],
    [0.52, { body: [3.5, 0, 1.5], 'armR.rx': -7, 'foreR.rx': -24, 'fingersR.rx': 10, '@lamp.flare': 0.1 }, 'sineInOut'],
    [0.9, { body: [0, 0, 0], 'armR.rx': 0, 'foreR.rx': 0, 'fingersR.rx': 0, '@lamp.flare': 0 }],
  ]),

  blocked('nod', 0.6, [
    [0, { 'body.rx': 0, 'pelvis.y': 0 }, 'quadOut'],
    [0.17, { 'body.rx': 12, 'pelvis.y': -0.006 }, 'sineInOut'],
    [0.4, { 'body.rx': -2, 'pelvis.y': 0.001 }, 'sineInOut'],
    [0.6, { 'body.rx': 0, 'pelvis.y': 0 }],
  ]),

  // Her signature: the iris climbs up one side, goes over the top and comes down the other. The eyebrow goes with it.
  blocked('eyeRoll', 1.5, [
    [0, { '@eye.x': 0, '@eye.y': 0, body: [0, 0, 0], '@lamp.flare': 0 }, 'sineInOut'],
    [0.28, { '@eye.x': -0.85, '@eye.y': 0.45, body: [-2, 0, -2], '@lamp.flare': 0.5 }, 'sineInOut'],
    [0.6, { '@eye.x': -0.1, '@eye.y': 1, body: [-6, 0, 0], '@lamp.flare': 1 }, 'sineInOut'],
    [0.92, { '@eye.x': 0.85, '@eye.y': 0.5, body: [-3, 0, 2.5], '@lamp.flare': 0.6 }, 'sineInOut'],
    [1.25, { '@eye.x': 0.3, '@eye.y': -0.1, body: [0.5, 0, 0.8], '@lamp.flare': 0 }, 'sineInOut'],
    [1.5, { '@eye.x': 0, '@eye.y': 0, body: [0, 0, 0], '@lamp.flare': 0 }],
  ]),

  // A short breath in, then everything sinks: sphere, arms, lamp. She re-inflates slowly.
  blocked('sigh', 1.8, [
    [0, { 'pelvis.y': 0, 'body.y': 0, 'body.s': 1, 'body.rx': 0, 'armL.rz': 0, 'armR.rz': 0, 'foreL.rx': 0, 'foreR.rx': 0, 'fingersL.rx': 0, 'fingersR.rx': 0, '@led.lamp': 1 }, 'sineInOut'],
    [0.4, { 'pelvis.y': 0.008, 'body.y': 0.012, 'body.s': 1.02, 'body.rx': -3, 'armL.rz': 3, 'armR.rz': -3 }, 'quadIn'],
    [1.0, { 'pelvis.y': -0.045, 'body.y': -0.006, 'body.s': 0.985, 'body.rx': 7, 'armL.rz': -6, 'armR.rz': 6, 'foreL.rx': 12, 'foreR.rx': 12, 'fingersL.rx': 10, 'fingersR.rx': 10, '@led.lamp': 0.3 }, 'sineInOut'],
    [1.8, { 'pelvis.y': 0, 'body.y': 0, 'body.s': 1, 'body.rx': 0, 'armL.rz': 0, 'armR.rz': 0, 'foreL.rx': 0, 'foreR.rx': 0, 'fingersL.rx': 0, 'fingersR.rx': 0, '@led.lamp': 1 }],
  ]),

  // The big right hand swings out, lands on the eye and stays there. The goal is in the sphere's own space.
  blocked('facepalm', 2.4, [
    [0, { '@ik.armR': 0, '@armR.space': 1, '@armR.x': -0.43, '@armR.y': -0.3, '@armR.z': 0.2, handR: [0, 0, 0], 'fingersR.rx': 0, body: [0, 0, 0], 'pelvis.y': 0 }, 'linear'],
    [0.1, { '@ik.armR': 0 }, 'sineInOut'],
    [0.24, { '@ik.armR': 1, '@armR.x': -0.43, '@armR.y': -0.16, '@armR.z': 0.33, handR: PALM, 'fingersR.rx': 30, body: [-2, 0, 0] }, 'sineInOut'],
    [0.34, { '@armR.x': -0.24, '@armR.y': -0.09, '@armR.z': 0.43 }, 'quadIn'],
    [0.42, { '@armR.x': ON_EYE[0], '@armR.y': ON_EYE[1], '@armR.z': ON_EYE[2], body: [7, 0, 0], 'pelvis.y': -0.012 }, 'sineInOut'],
    [0.58, { body: [5, 0, 0], 'pelvis.y': -0.006 }, 'sineInOut'],
    [1.05, { body: [6, -3, 0] }, 'sineInOut'],
    [1.45, { body: [6, 3, 0] }, 'sineInOut'],
    [1.8, { '@armR.x': ON_EYE[0], '@armR.y': ON_EYE[1], '@armR.z': ON_EYE[2], handR: PALM, 'fingersR.rx': 30, body: [5, 0, 0] }, 'sineInOut'],
    [1.96, { '@armR.x': -0.26, '@armR.y': -0.1, '@armR.z': 0.42, body: [2, 0, 0], 'pelvis.y': 0 }, 'sineInOut'],
    [2.14, { '@armR.x': -0.44, '@armR.y': -0.3, '@armR.z': 0.2, 'fingersR.rx': 12, body: [0, 0, 0] }, 'sineInOut'],
    [2.28, { '@ik.armR': 1, '@armR.x': HANG[0], '@armR.y': HANG[1], '@armR.z': HANG[2], handR: [0, 0, 0], 'fingersR.rx': 0 }, 'sineInOut'],
    [2.4, { '@ik.armR': 0 }],
  ]),

  // The sphere jumps on its column, the arms fly out.
  blocked('startle', 0.6, [
    [0, { 'pelvis.y': 0, 'body.y': 0, 'body.s': 1, 'body.rx': 0, armL: [0, 0, 0], armR: [0, 0, 0], 'foreL.rx': 0, 'foreR.rx': 0, 'fingersL.rx': 0, 'fingersR.rx': 0, '@lamp.flare': 0 }, 'expoOut'],
    [0.1, { 'pelvis.y': 0.01, 'body.y': 0.05, 'body.s': 1.035, 'body.rx': -5, armL: [-8, 0, 52], armR: [-8, 0, -52], 'foreL.rx': 14, 'foreR.rx': 14, 'fingersL.rx': 28, 'fingersR.rx': 28, '@lamp.flare': 1 }, 'sineInOut'],
    [0.32, { 'pelvis.y': 0.004, 'body.y': 0.03, 'body.s': 1.02, 'body.rx': -3, armL: [-6, 0, 44], armR: [-6, 0, -44], '@lamp.flare': 0.8 }, 'sineInOut'],
    [0.6, { 'pelvis.y': 0, 'body.y': 0, 'body.s': 1, 'body.rx': 0, armL: [0, 0, 0], armR: [0, 0, 0], 'foreL.rx': 0, 'foreR.rx': 0, 'fingersL.rx': 0, 'fingersR.rx': 0, '@lamp.flare': 0 }],
  ]),

  // Deadpan: only the left arm moves. Forward and slightly down.
  blocked('point', 1.2, [
    [0, { armL: [0, 0, 0], 'foreL.rx': 0, 'handL.rx': 0, 'fingersL.rx': 0 }, [0.3, 1.35, 0.55, 1]],
    [0.3, { armL: [-76, 0, -4], 'foreL.rx': 13, 'handL.rx': 6, 'fingersL.rx': 26 }, 'sineInOut'],
    [0.85, { armL: [-74, 0, -4], 'foreL.rx': 12, 'handL.rx': 5, 'fingersL.rx': 26 }, 'sineInOut'],
    [1.2, { armL: [0, 0, 0], 'foreL.rx': 0, 'handL.rx': 0, 'fingersL.rx': 0 }],
  ]),

  // Seated. Her feet do not reach the floor: the shins dangle, one a beat behind the other.
  blocked('sit', 3.6, [
    [0, { ...SIT, 'shinL.rx': 35, 'shinR.rx': 45, 'body.s': 1 }, 'sineInOut'],
    [1.8, { ...SIT, 'shinL.rx': 45, 'shinR.rx': 35, 'body.s': 1.005 }, 'sineInOut'],
    [3.6, { ...SIT, 'shinL.rx': 35, 'shinR.rx': 45, 'body.s': 1 }],
  ], { loop: true }),

  // Over `sit`, on a layer of its own (override, not additive): the left hand goes to the aisle armrest and presses down.
  blocked('pressButton', 1.2, [
    [0, { '@ik.armL': 0, ...wrist(PRESS_PATH[0]), 'armL.rx': SIT_ARM, 'foreL.rx': SIT_FORE, handL: [0, 0, 0], 'fingersL.rx': 0 }, 'sineInOut'],
    [0.12, { '@ik.armL': 1 }, 'sineIn'],
    [0.22, { ...wrist(PRESS_PATH[1]) }, 'linear'],
    [0.3, { ...wrist(PRESS_PATH[2]), handL: PRESS_HALF, 'fingersL.rx': 10 }, 'sineOut'],
    [0.4, { ...wrist(PRESS_PATH[3]), handL: PRESS_HAND, 'fingersL.rx': 20 }, 'quadIn'],
    [0.5, { ...wrist(PRESS) }, 'quadOut'],
    [0.64, { ...wrist(PRESS) }, 'sineInOut'],
    [0.76, { ...wrist(PRESS_PATH[3]), handL: PRESS_HAND, 'fingersL.rx': 20 }, 'sineIn'],
    [0.86, { ...wrist(PRESS_PATH[2]), handL: PRESS_HALF, 'fingersL.rx': 10 }, 'linear'],
    [0.96, { ...wrist(PRESS_PATH[1]), handL: [0, 0, 0], 'fingersL.rx': 0 }, 'sineOut'],
    [1.1, { '@ik.armL': 1, ...wrist(PRESS_PATH[0]) }, 'sineInOut'],
    [1.2, { '@ik.armL': 0 }],
  ], { events: [{ t: 0.5, name: 'press' }] }),

  // Crouch, jump about half a metre straight up, knees pulled up in front, land. The story moves her sideways
  // meanwhile and usually cuts to the next loop while she is still in the air (into `sit`: the legs are already
  // forward and never reach for the floor through the seat). Played to its end, she lands on her feet.
  blocked('hop', 0.92, [
    [0, { 'root.y': 0, ...feet(0, 0), 'pelvis.y': 0, 'body.y': 0, 'body.rx': 0, armL: [0, 0, 0], armR: [0, 0, 0] }, 'quadOut'],
    [0.14, { 'pelvis.y': -0.075, 'body.y': -0.005, 'body.rx': 6, armL: [18, 0, 0], armR: [18, 0, 0] }, 'quadIn'],
    [0.22, { 'pelvis.y': 0.01, 'body.y': 0.01, 'body.rx': -2, armL: [-20, 0, 4], armR: [-20, 0, -4] }, 'quadOut'],
    [0.44, { 'root.y': 0.5, ...feet(0.64, 0.12), 'pelvis.y': 0, 'body.y': 0, armL: [-34, 0, 10], armR: [-34, 0, -10] }, 'quadIn'],
    [0.7, { 'root.y': 0.21, ...feet(0.35, 0.12), armL: [-12, 0, 6], armR: [-12, 0, -6] }, 'linear'],
    [0.78, { 'root.y': 0, ...feet(0, 0), 'body.rx': 0, armL: [6, 0, 0], armR: [6, 0, 0] }, 'quadOut'],
    [0.84, { 'pelvis.y': -0.06, 'body.y': -0.006, 'body.rx': 5 }, 'sineInOut'],
    [0.92, { 'pelvis.y': 0, 'body.y': 0, 'body.rx': 0, armL: [0, 0, 0], armR: [0, 0, 0] }],
  ]),

  // Standing on the cushion, facing backward, both hands on top of the backrest, the eye just over the edge.
  blocked('peek', 4, [
    [0, { 'pelvis.z': -0.06, '@footL.x': -0.07, '@footR.x': 0.07, '@footL.z': -0.1, '@footR.z': -0.1, 'body.rx': 8, 'body.s': 1, '@ik.armL': 1, '@ik.armR': 1, '@armL.x': 0.2, '@armL.y': 0.745, '@armL.z': 0.25, '@armR.x': -0.2, '@armR.y': 0.745, '@armR.z': 0.25, handL: [-20.9, -17.1, -72.4], handR: [-20.9, 17.1, 72.4], 'fingersL.rx': 4, 'fingersR.rx': 4 }, 'sineInOut'],
    [2, { 'body.rx': 9, 'body.s': 1.005 }, 'sineInOut'],
    [4, { 'body.rx': 8, 'body.s': 1 }],
  ], { loop: true }),

  // The eyebrow on its own (handy on an additive layer).
  blocked('brow', 0.7, [
    [0, { '@lamp.flare': 0 }, 'expoOut'],
    [0.12, { '@lamp.flare': 1 }, 'sineInOut'],
    [0.4, { '@lamp.flare': 0.85 }, 'sineInOut'],
    [0.7, { '@lamp.flare': 0 }],
  ]),
];

/**
 * Her eye is nearly twice the size of R-3MI's, so the same light would flood it: every
 * expression runs at lower power, with the tighter ring and bigger core of the portrait.
 */
const EYES: Record<string, Partial<EyeState>> = Object.fromEntries(
  Object.entries(EXPRESSIONS).map(([name, e]) => [name, { ring: 0.5, core: 0.24, ...e, power: (e.power ?? 1) * 0.36 }]),
);

export const VTGM: CharacterDef = {
  id: 'vtgm',
  name: 'V-TGM',
  height: 1.2,
  eyeHeight: C_Y,
  bones: VTGM_BONES,
  limbs: [
    { name: 'legL', upper: 'legL', lower: 'shinL', end: 'footL', pole: [0.04, 0, 1] },
    { name: 'legR', upper: 'legR', lower: 'shinR', end: 'footR', pole: [-0.04, 0, 1] },
    { name: 'armL', upper: 'armL', lower: 'foreL', end: 'handL', pole: [1, -0.4, -0.5] },
    { name: 'armR', upper: 'armR', lower: 'foreR', end: 'handR', pole: [-1, -0.4, -0.5] },
  ],
  ikSpaces: ['body'],
  gait: {
    stride: 0.5, speed: 0.75, halfWidth: HIP_X + KNEE[0] + ANKLE[0], lift: 0.045, duty: 0.62,
    bob: 0.022, sway: 0.024, hipTwist: 3, lean: 2, armSwing: 12, elbowBend: 5, roll: -6, footRoll: 10,
    bones: { pelvis: 'pelvis', armL: 'armL', armR: 'armR', foreL: 'foreL', foreR: 'foreR' },
  },
  look: { from: 'body', bones: [['body', 0.85, 0.75]], maxYaw: 75, maxPitch: 32 },
  clips: CLIPS,
  overlays: ['talk', 'nod', 'eyeRoll', 'sigh', 'facepalm', 'startle', 'point', 'brow'],
  expressions: EYES,
  build,
  footprint: 0.34,
};
