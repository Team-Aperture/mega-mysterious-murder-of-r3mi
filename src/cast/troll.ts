import * as THREE from 'three';
import { blocked, type ClipDef, type Key } from '../rig/clip';
import type { BoneDef, Rig } from '../rig/rig';
import { ball, box, capsule, disc, group, haloSprite, lathe, mesh, noShadow, ring, tube } from '../three/geo';
import { cloth, drawTexture, glass, glow, metal, PAL, plastic, rubber } from '../three/materials';
import type { Actor, CharacterDef, CharacterParts, Feature, Led } from './actor';

/**
 * T-R0LL1, the cabin crew of Flight 303: an autonomous service trolley. Brushed aluminium,
 * rubber bumpers, four small wheels, and on top the coffee pot, the cups, the forms and the
 * stamp. Its whole face is a small display on a stalk: two dots and a line, pale blue.
 *
 * 0.30 m wide, 0.78 m long, 0.95 m to the top, 1.2 m with the display. Model space: it faces
 * +Z and drives along its length; its left is +X; the wheels stand on y = 0.
 *
 * It has no legs and no gait: when the story tells it to go somewhere it simply rolls, and the
 * `Wheels` feature turns the wheels by the distance covered and keeps them on the floor when
 * the chassis tips.
 */
const W = 0.3;
const L = 0.78;
const TOP = 0.95;
const FLOOR = 0.105; // underside of the chassis
const WHEEL_R = 0.04;
const WHEEL_X = 0.108;
const WHEEL_Z = 0.3;
/** The drawer in the front end: middle of its front, and how far it slides out. */
const DRAWER: [number, number, number] = [0, 0.73, L / 2];
const DRAWER_OUT = 0.3;
/** Where the stalk of the display stands. */
const STALK_Z = 0.3;

export const TROLL_BONES: BoneDef[] = [
  { name: 'root', at: [0, 0, 0] },
  { name: 'body', parent: 'root', at: [0, 0, 0] },
  { name: 'neck', parent: 'body', at: [0, TOP + 0.085, STALK_Z] },
  { name: 'head', parent: 'neck', at: [0, 0.075, 0.006], rot: [-7, 0, 0] },
  { name: 'drawer', parent: 'body', at: DRAWER },
  { name: 'wheelFL', parent: 'body', at: [WHEEL_X, WHEEL_R, WHEEL_Z] },
  { name: 'wheelFR', parent: 'body', at: [-WHEEL_X, WHEEL_R, WHEEL_Z] },
  { name: 'wheelBL', parent: 'body', at: [WHEEL_X, WHEEL_R, -WHEEL_Z] },
  { name: 'wheelBR', parent: 'body', at: [-WHEEL_X, WHEEL_R, -WHEEL_Z] },
];

/* ------------------------------------------------------------------ helpers */

/** Bakes several meshes (built with the modelling kit under a scratch parent) into one. */
function fuse(mat: THREE.Material, parent: THREE.Object3D, parts: THREE.Mesh[]): THREE.Mesh {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [];
  for (const m of parts) {
    m.updateMatrix();
    const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone();
    g.applyMatrix4(m.matrix);
    pos.push(...(g.getAttribute('position').array as ArrayLike<number> as number[]));
    nor.push(...(g.getAttribute('normal').array as ArrayLike<number> as number[]));
    uv.push(...(g.getAttribute('uv').array as ArrayLike<number> as number[]));
    m.removeFromParent();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return mesh(g, mat, parent);
}

/** Scales the UVs of a cloth piece so that the weave is small enough to read as felt. */
function grainOf<T extends THREE.Mesh>(m: T, u: number, v: number): T {
  const uv = m.geometry.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * u, uv.getY(i) * v);
  return m;
}

const V = new THREE.Vector3();

/**
 * Turns the wheels by the distance each hub has travelled along the heading (so it follows the
 * actor rolling down the aisle as well as a clip that nudges the chassis), and keeps the lowest
 * wheels on the floor: when a clip tips the chassis forward, it tips over its front wheels.
 */
class Wheels implements Feature {
  private readonly prev: THREE.Vector3[] = [];
  private readonly angle: number[] = [];
  private started = false;

  constructor(private readonly body: THREE.Object3D, private readonly hubs: THREE.Object3D[], private readonly spin: THREE.Object3D[]) {
    for (let i = 0; i < hubs.length; i++) { this.prev.push(new THREE.Vector3()); this.angle.push(0); }
  }

  reset(): void {
    this.started = false;
    for (let i = 0; i < this.spin.length; i++) { this.angle[i] = 0; this.spin[i].rotation.x = 0; }
  }

  update(_dt: number, a: Actor): void {
    // 1. the floor
    let low = Infinity;
    for (const h of this.hubs) low = Math.min(low, h.matrixWorld.elements[13] - WHEEL_R);
    const lift = a.root.position.y - low;
    if (Math.abs(lift) > 1e-5) {
      this.body.position.y += lift;
      this.body.updateMatrixWorld(true);
    }
    // 2. the roll
    const fx = Math.sin(a.heading), fz = Math.cos(a.heading);
    for (let i = 0; i < this.hubs.length; i++) {
      V.setFromMatrixPosition(this.hubs[i].matrixWorld);
      if (this.started) {
        this.angle[i] += ((V.x - this.prev[i].x) * fx + (V.z - this.prev[i].z) * fz) / WHEEL_R;
        this.spin[i].rotation.x = this.angle[i];
      }
      this.prev[i].copy(V);
    }
    this.started = true;
  }
}

/** A brushed grain for the aluminium: fine horizontal streaks, a few percent lighter and darker. */
function brushedTexture(): THREE.CanvasTexture {
  const t = drawTexture(128, 128, (c, w, h) => {
    c.fillStyle = '#e9e9e9';
    c.fillRect(0, 0, w, h);
    let seed = 7;
    const rnd = (): number => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let y = 0; y < h; y++) {
      const v = Math.round(222 + rnd() * 33);
      c.fillStyle = `rgb(${v},${v},${v})`;
      const x0 = Math.floor(rnd() * w);
      c.fillRect(x0, y, Math.floor(40 + rnd() * 88), 1);
      c.fillRect(0, y, Math.max(0, x0 + 60 - w), 1);
    }
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 3);
  return t;
}

/** The face: two dots and a line. With `blink`, the dots are drawn shut (two short dashes). */
function faceTexture(blink = false): THREE.CanvasTexture {
  return drawTexture(256, 176, (c, w, h) => {
    c.fillStyle = '#020406';
    c.fillRect(0, 0, w, h);
    c.fillStyle = c.strokeStyle = `#${PAL.trollBlue.toString(16)}`;
    c.lineWidth = 10;
    c.lineCap = 'round';
    for (const x of [86, 170]) {
      c.beginPath();
      if (blink) { c.moveTo(x - 15, 74); c.lineTo(x + 15, 74); c.stroke(); }
      else { c.arc(x, 72, 17, 0, Math.PI * 2); c.fill(); }
    }
    c.beginPath();
    c.moveTo(110, 122);
    c.lineTo(146, 122);
    c.stroke();
  });
}

/** Shows the blinking face while a clip keys `@face.blink` above one half. */
class Blink implements Feature {
  constructor(private readonly mat: THREE.MeshStandardMaterial, private readonly open: THREE.Texture, private readonly shut: THREE.Texture) {}
  update(_dt: number, a: Actor): void {
    const want = (a.rig.pose.params['face.blink'] ?? 0) > 0.5 ? this.shut : this.open;
    if (this.mat.emissiveMap !== want) this.mat.emissiveMap = want;
  }
}

/** Formular 303-T, as printed. */
function formTexture(): THREE.CanvasTexture {
  return drawTexture(256, 360, (c, w, h) => {
    c.fillStyle = '#f3f1e8';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#1b2a44';
    c.fillRect(14, 14, w - 28, 44);
    c.fillStyle = '#f3f1e8';
    c.font = '700 23px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('FORMULAR 303-T', w / 2, 37);
    c.fillStyle = '#1b2a44';
    c.font = '700 13px sans-serif';
    c.textAlign = 'left';
    c.fillText('MELDUNG EINES VORFALLS', 16, 78);
    c.strokeStyle = '#6a7388';
    c.lineWidth = 2;
    for (let i = 0; i < 7; i++) {
      const y = 108 + i * 24;
      c.strokeRect(16, y - 8, 14, 14);
      c.beginPath();
      c.moveTo(40, y + 5);
      c.lineTo(w - 18 - (i % 3) * 26, y + 5);
      c.stroke();
    }
    c.font = '11px sans-serif';
    c.fillText('in dreifacher Ausfertigung', 16, h - 62);
    c.beginPath();
    c.moveTo(16, h - 28);
    c.lineTo(132, h - 28);
    c.stroke();
    c.strokeStyle = '#b5322c';
    c.lineWidth = 4;
    c.beginPath();
    c.arc(w - 56, h - 54, 30, 0, Math.PI * 2);
    c.stroke();
  });
}

/* ------------------------------------------------------------------ the model */

function build(rig: Rig): CharacterParts {
  // the frame is brushed aluminium; the large flat faces are the same metal with a satin finish and
  // a brushed grain, so that they stay light from every side instead of mirroring the dark cabin
  const alu = metal(PAL.alu, 0.45);
  const grain = brushedTexture();
  const skin = new THREE.MeshStandardMaterial({ color: PAL.alu, map: grain, metalness: 0.45, roughness: 0.46, envMapIntensity: 1.25 });
  const panel = new THREE.MeshStandardMaterial({ color: 0xc6cbd3, map: grain, metalness: 0.4, roughness: 0.5, envMapIntensity: 1.2 });
  const frame = metal(PAL.aluDark, 0.5);
  const steel = metal(0xd3d6db, 0.28);
  const black = plastic(0x15161a, 0.5);
  const dark = plastic(0x23262d, 0.7);
  const bumper = rubber(0x1b1b20);
  const white = plastic(0xf1efe8, 0.75);
  const features: Feature[] = [];
  const leds: Record<string, Led> = {};
  const anchors: Record<string, THREE.Object3D> = {};
  const props: Record<string, THREE.Object3D> = {};
  const tmp = new THREE.Group();

  /* ---------------------------------------------------------------- chassis */
  const body = rig.bone('body');
  const H = TOP - FLOOR;
  box(skin, body, [0, FLOOR + H / 2, 0], W, H, L, 0.022, 3);
  // corner posts and the top frame, in the brushed aluminium
  const posts: THREE.Mesh[] = [box(alu, tmp, [0, TOP - 0.012, 0], W + 0.004, 0.024, L + 0.004, 0.012, 2)];
  for (const sx of [1, -1]) for (const sz of [1, -1]) posts.push(box(alu, tmp, [sx * (W / 2 - 0.016), FLOOR + H / 2, sz * (L / 2 - 0.016)], 0.038, H - 0.02, 0.038, 0.016, 2));
  fuse(alu, body, posts);
  // rubber: a band round the foot, and a bar across the top of each end
  fuse(bumper, body, [
    box(bumper, tmp, [0, FLOOR + 0.048, 0], W + 0.022, 0.056, L + 0.024, 0.02, 2),
    box(bumper, tmp, [0, TOP - 0.05, L / 2 + 0.002], W + 0.012, 0.05, 0.026, 0.012, 2),
    box(bumper, tmp, [0, TOP - 0.05, -L / 2 - 0.002], W + 0.012, 0.05, 0.026, 0.012, 2),
  ]);
  // drawer fronts on both long sides, four high, each with a handle
  const fronts: THREE.Mesh[] = [], handles: THREE.Mesh[] = [];
  const rowH = 0.156, row0 = FLOOR + 0.118 + rowH / 2;
  for (const sx of [1, -1]) for (let i = 0; i < 4; i++) {
    const y = row0 + i * (rowH + 0.012);
    fronts.push(box(panel, tmp, [sx * (W / 2 + 0.001), y, 0], 0.008, rowH, L - 0.085, 0.004, 1));
    handles.push(capsule(frame, tmp, [sx * (W / 2 + 0.012), y + 0.046, -0.055], [sx * (W / 2 + 0.012), y + 0.046, 0.055], 0.0065, 8));
    for (const dz of [-0.05, 0.05]) handles.push(box(frame, tmp, [sx * (W / 2 + 0.006), y + 0.046, dz], 0.012, 0.009, 0.009, 0.002, 1));
  }
  // both ends: a door below (front: under the drawer), a push bar at the back
  fronts.push(box(panel, tmp, [0, 0.38, L / 2 + 0.001], W - 0.074, 0.42, 0.008, 0.004, 1));
  fronts.push(box(panel, tmp, [0, 0.5, -L / 2 - 0.001], W - 0.074, 0.66, 0.008, 0.004, 1));
  // a latch on each door
  handles.push(box(frame, tmp, [0.07, 0.5, L / 2 + 0.007], 0.03, 0.06, 0.008, 0.003, 1));
  handles.push(box(frame, tmp, [0.07, 0.62, -L / 2 - 0.007], 0.03, 0.06, 0.008, 0.003, 1));
  handles.push(capsule(frame, tmp, [-0.1, 0.8, -L / 2 - 0.03], [0.1, 0.8, -L / 2 - 0.03], 0.008, 8));
  for (const sx of [1, -1]) handles.push(box(frame, tmp, [sx * 0.1, 0.8, -L / 2 - 0.015], 0.012, 0.012, 0.03, 0.003, 1));
  fuse(panel, body, fronts);
  // the dark hole the drawer slides out of
  handles.push(box(frame, tmp, [DRAWER[0], DRAWER[1], L / 2 - 0.003], 0.236, 0.186, 0.01, 0.003, 1));
  // castor brackets
  for (const sx of [1, -1]) for (const sz of [1, -1]) {
    handles.push(box(frame, tmp, [sx * WHEEL_X, FLOOR - 0.008, sz * WHEEL_Z], 0.07, 0.018, 0.07, 0.006, 1));
    for (const o of [1, -1]) handles.push(box(frame, tmp, [sx * WHEEL_X + o * 0.021, WHEEL_R + 0.022, sz * WHEEL_Z], 0.005, 0.066, 0.03, 0.002, 1));
  }
  fuse(frame, body, handles);
  // the two brake pedals at the front: red to stop, green to go
  box(plastic(0xc0322c, 0.5), body, [-0.06, FLOOR - 0.016, L / 2 + 0.014], 0.07, 0.016, 0.05, 0.006, 2);
  box(plastic(0x2f9a57, 0.5), body, [0.06, FLOOR - 0.016, L / 2 + 0.014], 0.07, 0.016, 0.05, 0.006, 2);
  // top: a dark work surface inside a rail
  box(dark, body, [0, TOP + 0.001, 0], W - 0.03, 0.006, L - 0.03, 0.002, 1);
  const rw = W / 2 - 0.014, rl = L / 2 - 0.014, rr = 0.03, ry = TOP + 0.042;
  const loop: THREE.Vector3[] = [];
  for (const [cx, cz, a0] of [[rw - rr, rl - rr, 0], [-(rw - rr), rl - rr, 90], [-(rw - rr), -(rl - rr), 180], [rw - rr, -(rl - rr), 270]] as Array<[number, number, number]>) {
    for (let k = 0; k <= 3; k++) {
      const a = ((a0 + k * 30) * Math.PI) / 180;
      loop.push(new THREE.Vector3(cx + Math.cos(a) * rr, ry, cz + Math.sin(a) * rr));
    }
  }
  const rail: THREE.Mesh[] = [mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(loop, true, 'catmullrom', 0.1), 60, 0.0065, 6, true), steel, tmp)];
  for (const sx of [1, -1]) for (const z of [-rl + rr, 0, rl - rr]) rail.push(tube(steel, tmp, [sx * rw, TOP, z], [sx * rw, ry, z], 0.005, 0.005, 8));
  for (const sz of [1, -1]) rail.push(tube(steel, tmp, [0, TOP, sz * rl], [0, ry, sz * rl], 0.005, 0.005, 8));
  fuse(steel, body, rail);

  // its name, on the front door
  const plate = new THREE.MeshStandardMaterial({ map: drawTexture(256, 64, (c, w, h) => {
    c.fillStyle = '#141820';
    c.fillRect(0, 0, w, h);
    c.fillStyle = `#${PAL.trollBlue.toString(16)}`;
    c.font = '700 40px sans-serif';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.fillText('T-R0LL1', w / 2, h / 2 + 3);
  }), roughness: 0.5 });
  mesh(new THREE.PlaneGeometry(0.12, 0.03), plate, body, [-0.03, 0.5, L / 2 + 0.0056]);

  /* ---------------------------------------------------------------- wheels */
  const hubs: THREE.Object3D[] = [], spins: THREE.Object3D[] = [];
  for (const n of ['FL', 'FR', 'BL', 'BR']) {
    const hub = rig.bone(`wheel${n}`);
    const spin = group(hub);
    disc(bumper, spin, [0, 0, 0], WHEEL_R, 0.03, 'x', 0.35, 22);
    // a light hub with a bar across it, so one can see it turn
    fuse(steel, spin, [disc(steel, tmp, [0, 0, 0], 0.021, 0.034, 'x', 0.2, 14), box(steel, tmp, [0, 0, 0], 0.036, 0.05, 0.012, 0.003, 1)]);
    hubs.push(hub);
    spins.push(spin);
  }
  features.push(new Wheels(body, hubs, spins));

  /* ---------------------------------------------------------------- the drawer in the front end */
  const drawer = rig.bone('drawer');
  box(skin, drawer, [0, 0, 0.007], 0.25, 0.2, 0.016, 0.006, 2);
  fuse(frame, drawer, [
    capsule(frame, tmp, [-0.05, 0.02, 0.03], [0.05, 0.02, 0.03], 0.0075, 8),
    box(frame, tmp, [-0.045, 0.02, 0.02], 0.012, 0.01, 0.022, 0.002, 1),
    box(frame, tmp, [0.045, 0.02, 0.02], 0.012, 0.01, 0.022, 0.002, 1),
    // the tray behind the front: floor, two sides, back
    box(frame, tmp, [0, -0.082, -0.15], 0.222, 0.006, 0.3, 0.002, 1),
    box(frame, tmp, [0.108, -0.064, -0.15], 0.006, 0.042, 0.3, 0.002, 1),
    box(frame, tmp, [-0.108, -0.064, -0.15], 0.006, 0.042, 0.3, 0.002, 1),
    box(frame, tmp, [0, -0.064, -0.297], 0.222, 0.042, 0.006, 0.002, 1),
  ]);
  anchors.drawer = group(drawer, [0, -0.075, -0.15]);

  // the Junior-Detektiv-Set, lying in the drawer: hat, magnifier, notepad
  const set = group(drawer, [0, -0.079, -0.15]);
  const felt = cloth(PAL.hat, 0x57432c, 'hat', 0.86);
  const brass = metal(PAL.brass, 0.34);
  const hat = group(set, [-0.01, 0.002, -0.05], [-7, 20, 5]);
  grainOf(disc(felt, hat, [0, 0.005, 0], 0.088, 0.009, 'y', 0.45, 24), 4, 1.3).scale.set(1, 1, 1.06);
  grainOf(mesh(new THREE.LatheGeometry(new THREE.SplineCurve([
    [0.057, 0.0], [0.058, 0.03], [0.054, 0.058], [0.043, 0.074], [0.024, 0.072], [0.0, 0.062],
  ].map(([r, y]) => new THREE.Vector2(r, y))).getPoints(14), 22), felt, hat, [0, 0.008, 0]), 3, 1).scale.set(0.9, 1, 1.05);
  disc(black, hat, [0, 0.02, 0], 0.0595, 0.017, 'y', 0.15, 20).scale.set(0.9, 1, 1.05);
  const mag = group(set, [0.012, 0.012, 0.1], [0, -14, 0]);
  capsule(plastic(PAL.handle, 0.45), mag, [0.09, 0, 0], [0.0, 0, 0], 0.0115, 10);
  disc(brass, mag, [-0.006, 0, 0], 0.0135, 0.014, 'x', 0.3, 12);
  ring(brass, mag, [-0.062, 0, 0], 0.0495, 0.0058, 'y', 28).castShadow = true;
  noShadow(disc(glass(), mag, [-0.062, 0, 0], 0.047, 0.004, 'y', 0.4, 24));
  const pad = group(set, [0.062, 0.007, -0.075], [0, -8, 0]);
  box(white, pad, [0, 0, 0], 0.062, 0.014, 0.088, 0.003, 1);
  box(plastic(0x1b2a44, 0.6), pad, [0, 0.0005, -0.038], 0.064, 0.016, 0.014, 0.003, 1);
  props.detectiveSet = set;

  /* ---------------------------------------------------------------- on top */
  // the coffee pot in its holder, at the back
  const potZ = -0.27;
  lathe(steel, body, [[0, 0.004], [0.052, 0.004], [0.057, 0.02], [0.057, 0.13], [0.05, 0.16], [0.034, 0.178], [0, 0.18]], 28, [0, TOP, potZ]);
  fuse(black, body, [
    disc(black, tmp, [0, TOP + 0.186, potZ], 0.036, 0.022, 'y', 0.3, 20),
    ball(black, tmp, [0, TOP + 0.204, potZ], 0.014, 0.012, 0.014, 12),
    mesh(new THREE.TorusGeometry(0.046, 0.0085, 8, 16, Math.PI * 1.1), black, tmp, [0, TOP + 0.094, potZ - 0.052], [0, 90, -99]),
    tube(black, tmp, [0, TOP + 0.13, potZ + 0.05], [0, TOP + 0.168, potZ + 0.082], 0.012, 0.008, 10),
  ]);
  fuse(frame, body, [
    lathe(frame, tmp, [[0.063, 0], [0.068, 0], [0.068, 0.05], [0.063, 0.05]], 28, [0, TOP + 0.004, potZ]),
    disc(frame, tmp, [0, TOP + 0.005, potZ], 0.066, 0.006, 'y', 0.2, 24),
  ]);
  // a stack of paper cups
  const cups: Array<[number, number]> = [[0, 0], [0.027, 0]];
  for (let i = 0; i < 7; i++) cups.push([0.0335 + (i === 0 ? 0.002 : 0), 0.062 + i * 0.011], [0.036, 0.066 + i * 0.011], [0.0335, 0.07 + i * 0.011]);
  cups.push([0.03, 0.14], [0, 0.14]);
  lathe(white, body, cups, 20, [-0.07, TOP + 0.004, -0.07]);
  ring(plastic(PAL.trollBlue, 0.6), body, [-0.07, TOP + 0.04, -0.07], 0.0312, 0.004, 'y', 20);
  // the tray with the forms and the stamp
  const trayZ = 0.1;
  fuse(black, body, [
    box(black, tmp, [0, TOP + 0.008, trayZ], 0.22, 0.008, 0.17, 0.003, 1),
    box(black, tmp, [0, TOP + 0.018, trayZ - 0.083], 0.22, 0.026, 0.006, 0.002, 1),
    box(black, tmp, [0.108, TOP + 0.018, trayZ], 0.006, 0.026, 0.17, 0.002, 1),
    box(black, tmp, [-0.108, TOP + 0.018, trayZ], 0.006, 0.026, 0.17, 0.002, 1),
    box(black, tmp, [0, TOP + 0.014, trayZ + 0.083], 0.22, 0.018, 0.006, 0.002, 1),
    // the stamp's rubber
    box(black, tmp, [0.07, TOP + 0.026, trayZ - 0.03], 0.042, 0.016, 0.028, 0.004, 1),
  ]);
  fuse(white, body, [
    box(white, tmp, [-0.03, TOP + 0.017, trayZ + 0.006], 0.125, 0.01, 0.15, 0.001, 1),
    box(white, tmp, [-0.026, TOP + 0.024, trayZ + 0.002], 0.125, 0.004, 0.15, 0.001, 1).rotateY(0.09),
  ]);
  lathe(plastic(0x8a5a2b, 0.55), body, [[0, 0], [0.012, 0], [0.01, 0.012], [0.0075, 0.03], [0.015, 0.046], [0.012, 0.06], [0, 0.064]], 14, [0.07, TOP + 0.034, trayZ - 0.03]);
  anchors.tray = group(body, [0.075, TOP + 0.005, -0.075]);

  // Formular 303-T: one sheet, standing lengthwise in the tray, printed on both sides so that it
  // can be read from either side of the aisle
  const form = group(body, [-0.028, TOP + 0.02, trayZ + 0.01], [0, 0, 7]);
  const paper = new THREE.MeshStandardMaterial({ map: formTexture(), roughness: 0.8 });
  for (const s of [1, -1]) {
    const sheet = mesh(new THREE.PlaneGeometry(0.128, 0.18), paper, form, [s * 0.0006, 0.09, 0], [0, s * 90, 0]);
    sheet.receiveShadow = false;
  }
  props.form = form;

  /* ---------------------------------------------------------------- the face */
  // the stalk on the chassis, and the swivel under the display
  fuse(frame, body, [
    disc(frame, tmp, [0, TOP + 0.008, STALK_Z], 0.034, 0.012, 'y', 0.3, 20),
    tube(frame, tmp, [0, TOP + 0.01, STALK_Z], [0, TOP + 0.082, STALK_Z], 0.011, 0.009, 12),
  ]);
  const neck = rig.bone('neck');
  ball(steel, neck, [0, 0.002, 0], 0.016, 0.016, 0.016, 14);
  const head = rig.bone('head');
  fuse(black, head, [
    box(black, tmp, [0, 0, 0], 0.16, 0.112, 0.02, 0.012, 2),
    tube(black, tmp, [0, -0.05, -0.006], [0, -0.076, -0.006], 0.009, 0.009, 10),
    // the stalk of the beacon
    tube(black, tmp, [0.058, 0.05, 0], [0.058, 0.086, 0], 0.0042, 0.0042, 8),
    disc(black, tmp, [0.058, 0.088, 0], 0.011, 0.006, 'y', 0.2, 12),
  ]);
  const faceOpen = faceTexture(), faceShut = faceTexture(true);
  const faceMat = new THREE.MeshStandardMaterial({ color: 0x000000, emissive: 0xffffff, emissiveMap: faceOpen, emissiveIntensity: 1.35, roughness: 0.35, metalness: 0 });
  features.push(new Blink(faceMat, faceOpen, faceShut));
  noShadow(mesh(new THREE.PlaneGeometry(0.146, 0.1), faceMat, head, [0, 0, 0.0104]));
  leds.face = { mat: faceMat, base: 1.35 };
  const beaconMat = glow(PAL.trollBlue, 2.6);
  noShadow(ball(beaconMat, head, [0.058, 0.098, 0], 0.0125, 0.013, 0.0125, 14));
  const halo = haloSprite(PAL.trollBlue, 0.15, 0.32);
  halo.position.set(0.058, 0.098, 0);
  head.add(halo);
  leds.beacon = { mat: beaconMat, base: 2.6, halo, haloBase: 0.32 };
  anchors.eye = group(head, [0, 0.012, 0.03]);
  anchors.headTop = group(head, [0, 0.062, 0]);
  anchors.beacon = group(head, [0.058, 0.098, 0]);

  return { features, leds, anchors, props };
}

/* ------------------------------------------------------------------ clips */

/** The dots shut for a moment at each of these times. */
function blinks(...at: number[]): Key[] {
  const keys: Key[] = [{ t: 0, v: 0, e: 'step' }];
  for (const t of at) keys.push({ t, v: 1, e: 'step' }, { t: t + 0.11, v: 0, e: 'step' });
  return keys;
}

/**
 * A barely visible hum: the display on its stalk trembles by half a millimetre. (The chassis
 * cannot: the wheels stand on the floor.)
 */
function hum(duration: number, period = 0.16): Key[] {
  const keys: Key[] = [];
  for (let t = 0, i = 0; t < duration - 1e-6; t += period / 2, i++) keys.push({ t, v: i % 2 ? 0.0007 : 0, e: 'sineInOut' });
  return keys;
}

/**
 * The beacon glows faintly while T-R0LL1 stands by and is fully lit while it speaks (`talk`).
 * Every clip keys it, because an LED that no clip keys is fully on.
 */
const STANDBY = 0.22;

const CLIPS: ClipDef[] = [
  /* standing by: it hums, and the display tilts a little now and then */
  blocked('idle', 6.4, [
    [0, { 'head.rz': 0, 'head.rx': 0, 'neck.ry': 0, '@led.beacon': STANDBY }, 'sineInOut'],
    [1.5, { 'head.rz': 0 }, 'sineInOut'],
    [1.9, { 'head.rz': 5 }, 'sineInOut'],
    [3.0, { 'head.rz': 5, 'neck.ry': 0 }, 'sineInOut'],
    [3.4, { 'head.rz': 0, 'neck.ry': -7, 'head.rx': 0 }, 'sineInOut'],
    [4.6, { 'neck.ry': -7, 'head.rx': 3 }, 'sineInOut'],
    [5.1, { 'neck.ry': 0, 'head.rx': 0 }, 'sineInOut'],
    [6.4, { 'head.rz': 0, 'head.rx': 0, 'neck.ry': 0 }],
  ], { loop: true, tracks: { 'neck.y': hum(6.4), '@face.blink': blinks(2.5, 5.6) } }),

  /* the display nods; the beacon is lit */
  // (everything here is an offset from standing by, so the clip also works as an additive accent)
  blocked('talk', 0.8, [
    [0, { 'head.rx': 0, 'head.rz': 0, '@led.beacon': 0 }, 'quadOut'],
    [0.14, { 'head.rx': 11, '@led.beacon': 0.8 }, 'sineInOut'],
    [0.34, { 'head.rx': -3, '@led.beacon': 0.25 }, 'sineInOut'],
    [0.52, { 'head.rx': 4, '@led.beacon': 0.8 }, 'sineInOut'],
    [0.8, { 'head.rx': 0, '@led.beacon': 0 }],
  ]),

  /* a bow: the whole trolley tips forward over its front wheels and comes back */
  blocked('bow', 1.2, [
    [0, { 'body.rx': 0, 'head.rx': 0, '@led.beacon': STANDBY }, 'sineInOut'],
    [0.42, { 'body.rx': 8, 'head.rx': 9 }, 'sineInOut'],
    [0.72, { 'body.rx': 8, 'head.rx': 7 }, 'sineInOut'],
    [1.08, { 'body.rx': -0.6, 'head.rx': -2 }, 'sineInOut'],
    [1.2, { 'body.rx': 0, 'head.rx': 0 }],
  ]),

  /* it runs into something: forward 6 cm, a dead stop, a rock, back 12 cm, forward again */
  blocked('bump', 1.4, [
    [0, { 'body.z': 0, 'body.rx': 0, 'head.rx': 0, 'head.rz': 0, '@led.beacon': STANDBY }, 'quadIn'],
    [0.22, { 'body.z': 0.06, 'body.rx': 0, 'head.rx': 0 }, 'expoOut'],
    [0.3, { 'body.z': 0.06, 'body.rx': 3.2, 'head.rx': 14, '@led.beacon': 1 }, 'sineInOut'],
    [0.42, { 'body.rx': -1.4, 'head.rx': -6 }, 'sineInOut'],
    [0.54, { 'body.rx': 0.6, 'head.rx': 3, 'head.rz': 6 }, 'sineInOut'],
    [0.66, { 'body.z': 0.06, 'body.rx': 0, 'head.rx': 0 }, 'sineInOut'],
    [1.02, { 'body.z': -0.06, 'body.rx': -0.8, 'head.rz': 6, '@led.beacon': STANDBY }, 'sineInOut'],
    [1.12, { 'body.z': -0.06, 'body.rx': 0 }, 'sineInOut'],
    [1.4, { 'body.z': 0, 'head.rz': 0 }],
  ], { events: [{ t: 0.22, name: 'bump' }] }),

  /* the drawer in the front end slides out (+Z) … */
  blocked('drawerOpen', 0.7, [
    [0, { 'drawer.z': 0, 'head.rx': 0, 'body.rx': 0, '@led.beacon': STANDBY }, 'quadIn'],
    [0.1, { 'drawer.z': 0.012, 'head.rx': 6 }, 'backOut'],
    [0.56, { 'drawer.z': DRAWER_OUT, 'head.rx': 8, 'body.rx': 0.5 }, 'sineInOut'],
    [0.7, { 'drawer.z': DRAWER_OUT, 'head.rx': 0, 'body.rx': 0 }],
  ]),
  /* … stays out … */
  blocked('drawerOpenHold', 6.4, [
    [0, { 'drawer.z': DRAWER_OUT, 'head.rz': 0, 'head.rx': 0, '@led.beacon': STANDBY }, 'sineInOut'],
    [2.2, { 'head.rz': -5, 'head.rx': 4 }, 'sineInOut'],
    [4.4, { 'head.rz': 0, 'head.rx': 0 }, 'sineInOut'],
    [6.4, { 'drawer.z': DRAWER_OUT, 'head.rz': 0, 'head.rx': 0 }],
  ], { loop: true, tracks: { 'neck.y': hum(6.4), '@face.blink': blinks(1.4, 4.9) } }),
  /* … and shuts with a click */
  blocked('drawerClose', 0.6, [
    [0, { 'drawer.z': DRAWER_OUT, 'body.z': 0, 'head.rx': 0, '@led.beacon': STANDBY }, 'quadIn'],
    [0.38, { 'drawer.z': 0, 'body.z': 0, 'head.rx': 3 }, 'expoOut'],
    [0.44, { 'drawer.z': 0, 'body.z': -0.004, 'head.rx': -3 }, 'sineInOut'],
    [0.6, { 'drawer.z': 0, 'body.z': 0, 'head.rx': 0 }],
  ]),
];

export const TROLL: CharacterDef = {
  id: 'troll',
  name: 'T-R0LL1',
  height: 1.2,
  eyeHeight: 1.12,
  bones: TROLL_BONES,
  limbs: [],
  look: { from: 'head', bones: [['head', 0.9, 0.8], ['neck', 0.1, 0.0]], maxYaw: 150, maxPitch: 32 },
  clips: CLIPS,
  build,
  footprint: 0.34,
};
