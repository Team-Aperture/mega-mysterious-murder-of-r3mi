import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { disc, group, lathe, mesh, tube, RAD, type V3 } from '../three/geo';
import { glass, PAL } from '../three/materials';
import type { Build } from './build';
import { bake, gquad, paint, panel, rbox, selfLit, shadows, slab, strip } from './kit';
import { AISLE, BUILT, CABIN } from './layout';
import { ceilAt, DARK, DOOR_TOP, DOOR_X0, DOOR_X1, extrudeX, onLining, sOfY, under, wallAt, X0 } from './shell';
import { glowSigns, printSigns, signQuad } from './signs';

/**
 * The front of the set: the bulkhead with the cockpit door and a folded crew seat, the
 * boarding door in the far wall (it swings in toward the bulkhead and shows the mouth of the
 * jet bridge, which has its own warm light), the exit sign above it, and the galley tower
 * with the coffee machine.
 */
const DOOR_OPEN = 88;
const LEAF = 0.07;

export interface Front {
  setDoor(k: number): void;
}

/* ------------------------------------------------------------------ the door, shaped to the lining */

/** Grid lines across a rounded rectangle: dense in the corners, sparse in the middle. */
function gridLine(half: number, r: number, nc: number, nm: number): number[] {
  const out: number[] = [];
  for (let i = 0; i <= nc; i++) out.push(-half + (r * i) / nc);
  for (let i = 1; i <= nm; i++) out.push(-half + r + ((2 * half - 2 * r) * i) / nm);
  for (let i = 1; i <= nc; i++) out.push(half - r + (r * i) / nc);
  return out;
}
/** Moves a point of a rectangle's grid so that the rectangle's corners become round. */
function squircle(x: number, y: number, hw: number, hh: number, r: number): [number, number] {
  const ax = Math.abs(x) - (hw - r), ay = Math.abs(y) - (hh - r);
  if (ax > 0 && ay > 0) {
    const k = Math.max(ax, ay) / Math.hypot(ax, ay);
    return [Math.sign(x) * (hw - r + ax * k), Math.sign(y) * (hh - r + ay * k)];
  }
  return [x, y];
}

interface DoorShape { cx: number; s0: number; s1: number; hw: number; r: number }

/** A point of the door: x across, s along the lining, `off` along the inward normal. */
function doorPoint(x: number, s: number, off: number, origin: V3): THREE.Vector3 {
  const p = onLining(Math.max(0, s));
  return new THREE.Vector3(x - origin[0], p.y + p.ny * off - origin[1], p.z + p.nz * off - origin[2]);
}

/** A slab that follows the lining: inner face, outer face and the edge between them. */
function leafGeometry(d: DoorShape, offIn: number, offOut: number, origin: V3): THREE.BufferGeometry {
  const hh = (d.s1 - d.s0) / 2, sm = (d.s0 + d.s1) / 2;
  const xs = gridLine(d.hw, d.r, 4, 3), ss = gridLine(hh, d.r, 4, 16);
  const nx = xs.length, ns = ss.length;
  const pos: number[] = [], idx: number[] = [];
  const at = (i: number, j: number): [number, number] => squircle(xs[i], ss[j], d.hw, hh, d.r);
  for (const off of [offIn, offOut]) for (let j = 0; j < ns; j++) for (let i = 0; i < nx; i++) {
    const [x, s] = at(i, j);
    const p = doorPoint(d.cx + x, sm + s, off, origin);
    pos.push(p.x, p.y, p.z);
  }
  const N = nx * ns;
  for (let j = 0; j < ns - 1; j++) for (let i = 0; i < nx - 1; i++) {
    const a = j * nx + i, b = a + 1, c = a + nx, e = c + 1;
    idx.push(a, b, e, a, e, c);
    idx.push(N + a, N + e, N + b, N + a, N + c, N + e);
  }
  // the edge: walk the rim of the grid
  const rim: number[] = [];
  for (let i = 0; i < nx - 1; i++) rim.push(i);
  for (let j = 0; j < ns - 1; j++) rim.push(j * nx + nx - 1);
  for (let i = nx - 1; i > 0; i--) rim.push((ns - 1) * nx + i);
  for (let j = ns - 1; j > 0; j--) rim.push(j * nx);
  for (let k = 0; k < rim.length; k++) {
    const a = rim[k], b = rim[(k + 1) % rim.length];
    idx.push(a, N + a, N + b, a, N + b, b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const out = toCreasedNormals(g.toNonIndexed(), 50 * RAD);
  out.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((out.getAttribute('position').count) * 2), 2));
  return out;
}

/** The outline of the door (rounded) and of a rectangle around it, as matching rings on the lining. */
function doorRings(d: DoorShape, margin: number, off: number): { inner: THREE.Vector3[]; outer: THREE.Vector3[]; back: THREE.Vector3[] } {
  const hh = (d.s1 - d.s0) / 2, sm = (d.s0 + d.s1) / 2;
  const xs = gridLine(d.hw, d.r, 5, 3), ss = gridLine(hh, d.r, 5, 6);
  const rim: Array<[number, number]> = [];
  for (let i = 0; i < xs.length - 1; i++) rim.push([xs[i], -hh]);
  for (let j = 0; j < ss.length - 1; j++) rim.push([d.hw, ss[j]]);
  for (let i = xs.length - 1; i > 0; i--) rim.push([xs[i], hh]);
  for (let j = ss.length - 1; j > 0; j--) rim.push([-d.hw, ss[j]]);
  const inner: THREE.Vector3[] = [], outer: THREE.Vector3[] = [], back: THREE.Vector3[] = [];
  const O: V3 = [0, 0, 0];
  for (const [x, s] of rim) {
    const [qx, qs] = squircle(x, s, d.hw, hh, d.r);
    const p = doorPoint(d.cx + qx, sm + qs, off, O);
    inner.push(p);
    // the same point of the rim pushed out to a rectangle
    const ox = Math.abs(x) >= d.hw - 1e-6 ? Math.sign(x) * (d.hw + margin) : x * (1 + margin / d.hw);
    const os = Math.abs(s) >= hh - 1e-6 ? Math.sign(s) * (hh + margin) : s * (1 + margin / hh);
    outer.push(doorPoint(d.cx + ox, sm + os, off - 0.002, O));
    back.push(new THREE.Vector3(p.x, p.y, CABIN.wallZ - 0.14));
  }
  return { inner, outer, back };
}

/* ------------------------------------------------------------------ build */

export function buildFront(b: Build): Front {
  const S = b.S;
  const wall = paint(PAL.wall, 'satin', true);
  const steel = paint(PAL.alu, 'steel', true);
  const alu = paint(PAL.trim, 'metal', true);
  const darkP = paint(DARK, 'satin', true);
  const fx = CABIN.frontX;

  /* ---- bulkhead ---- */
  mesh(extrudeX(under(CABIN.wallZ, AISLE.near, 22), X0, fx, 0, 30), wall, S);
  slab(darkP, S, [(X0 + fx) / 2, ceilAt(AISLE.near) / 2, AISLE.near + 0.0015], fx - X0 + 0.002, ceilAt(AISLE.near), 0.003).castShadow = false;
  // from outside, the end of the set is one dark cut
  mesh(panel(under(CABIN.wallZ, AISLE.near, 22), [], (z, y) => [X0 - 0.0015, y, z], [-1, 0, 0]), darkP, S).castShadow = false;
  // the cockpit door: closed, with a frame, a lever, a spy hole and a keypad next to it
  const cd = group(S, [fx, 0, 0]);
  slab(paint(0xc8ccd3, 'satin', true), cd, [0.004, 0.985, 0], 0.008, 1.93, 0.58).castShadow = false;
  for (const z of [-0.3, 0.3]) slab(alu, cd, [0.007, 0.985, z], 0.014, 1.97, 0.022).castShadow = false;
  slab(alu, cd, [0.007, 1.96, 0], 0.014, 0.022, 0.622).castShadow = false;
  slab(steel, cd, [0.009, 0.12, 0], 0.003, 0.2, 0.56).castShadow = false;
  tube(alu, cd, [0.008, 1.05, 0.215], [0.034, 1.05, 0.215], 0.011, 0.011, 8);
  tube(alu, cd, [0.034, 1.05, 0.225], [0.034, 1.05, 0.105], 0.009, 0.008, 8);
  disc(paint(0x1b1d22, 'gloss', true), cd, [0.009, 1.58, 0], 0.013, 0.004, 'x', 0.3, 12).castShadow = false;
  mesh(signQuad('cockpit', 0.22, 0.046), printSigns(), cd, [0.0092, 1.76, 0], [0, 90, 0]).castShadow = false;
  rbox(paint(0x2a2d34, 'satin', true), cd, [0.014, 1.22, 0.352], 0.024, 0.12, 0.066, 0.006).castShadow = false;
  for (let i = 0; i < 6; i++) slab(paint(0x8c9099, 'satin', true), cd, [0.0265, 1.2 + Math.floor(i / 2) * 0.022, 0.342 + (i % 2) * 0.02], 0.002, 0.012, 0.012).castShadow = false;
  b.dots.set(b.dots.add([fx + 0.027, 1.266, 0.352], 0.0045, [0, 90, 0]), 1.6, 0.12, 0.08);
  b.mark('cockpit', [fx + 0.02, 1.2, 0]);
  // a folded crew seat on the far half of the bulkhead
  const js = group(S, [fx, 0, -0.7]);
  for (const s of [1, -1]) slab(alu, js, [0.012, 0.92, s * 0.225], 0.024, 1.56, 0.022).castShadow = false;
  rbox(paint(PAL.seat, 'matte', true), js, [0.04, 1.2, 0], 0.055, 0.46, 0.4, 0.022);
  rbox(paint(PAL.leather, 'satin', true), js, [0.035, 1.59, 0], 0.045, 0.16, 0.3, 0.02);
  rbox(paint(0xb3b7c0, 'matte', true), js, [0.05, 0.67, 0], 0.075, 0.42, 0.42, 0.02);
  for (const s of [1, -1]) slab(paint(0x23262d, 'matte', true), js, [0.069, 1.26, s * 0.09], 0.003, 0.36, 0.034).castShadow = false;
  rbox(alu, js, [0.072, 1.07, 0], 0.012, 0.045, 0.06, 0.004).castShadow = false;

  /* ---- boarding door ---- */
  const shape: DoorShape = { cx: CABIN.doorX, s0: 0.035, s1: sOfY(DOOR_TOP) - 0.012, hw: CABIN.doorW / 2 - 0.014, r: 0.15 };
  const hinge: V3 = [DOOR_X0 + 0.012, 0, CABIN.wallZ];
  const door = new THREE.Group();
  door.name = 'door';
  door.position.set(...hinge);
  b.live.add(door);
  const doorPaint = paint(0xd6d9de, 'satin', true);
  mesh(leafGeometry(shape, 0.004, -LEAF, hinge), doorPaint, door);
  const lx = (x: number): number => x - hinge[0];
  // slide pack, lever, placard
  rbox(paint(0xcdd0d6, 'satin', true), door, [lx(CABIN.doorX), 0.37, 0.06], 0.66, 0.5, 0.13, 0.05, 2);
  slab(paint(0xb04a3a, 'matte', true), door, [lx(CABIN.doorX), 0.52, 0.1262], 0.2, 0.024, 0.001).castShadow = false;
  tube(alu, door, [lx(CABIN.doorX - 0.2), 1.1, 0.004], [lx(CABIN.doorX - 0.2), 1.1, 0.07], 0.014, 0.014, 8);
  tube(alu, door, [lx(CABIN.doorX - 0.2), 1.1, 0.065], [lx(CABIN.doorX + 0.17), 1.15, 0.065], 0.014, 0.013, 8);
  tube(paint(0x24272e, 'rubber', true), door, [lx(CABIN.doorX + 0.02), 1.124, 0.065], [lx(CABIN.doorX + 0.18), 1.151, 0.065], 0.018, 0.018, 8);
  const pl = onLining(1.34);
  mesh(signQuad('placard', 0.13, 0.086), printSigns(), door, [lx(CABIN.doorX + 0.24), 1.28, pl.z - hinge[2] + 0.0055]).castShadow = false;
  // the round window: a ring on each side, and what one sees through it (the lit jet bridge)
  const wy = 1.52, ws = sOfY(wy), wp = onLining(ws);
  const lean = Math.atan2(-wp.ny, wp.nz) / RAD;
  const win = group(door, [lx(CABIN.doorX), wp.y, wp.z - hinge[2]], [lean, 0, 0]);
  mesh(new THREE.TorusGeometry(0.098, 0.016, 8, 28), paint(0x9da2ab, 'satin', true), win, [0, 0, 0.011]).castShadow = false;
  const view = new THREE.CircleGeometry(0.09, 24);
  {
    const col: number[] = [];
    const p = view.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const r = Math.hypot(p.getX(i), p.getY(i)) / 0.09, up = p.getY(i) / 0.09;
      const k = (1 - r * 0.75) * (0.55 + 0.45 * up);
      col.push(0.95 * k + 0.02, 0.62 * k + 0.02, 0.3 * k + 0.03);
    }
    view.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  }
  mesh(view, selfLit(), win, [0, 0, 0.0125]).castShadow = false;
  mesh(new THREE.CircleGeometry(0.088, 24), glass(0xdff6ff, 0.18), win, [0, 0, 0.016]).castShadow = false;
  const winOut = group(door, [lx(CABIN.doorX), wp.y - wp.ny * LEAF, wp.z - wp.nz * LEAF - hinge[2]], [lean, 180, 0]);
  mesh(new THREE.TorusGeometry(0.098, 0.012, 8, 28), paint(0x70757e, 'metal', true), winOut, [0, 0, 0.004]).castShadow = false;
  mesh(new THREE.CircleGeometry(0.092, 24), paint(0x0c0e14, 'gloss', true), winOut, [0, 0, 0.003]).castShadow = false;
  shadows(door, true, selfLit());
  bake(door, 'door');

  // the frame in the lining, and the jamb that runs out to the skin
  const rings = doorRings({ cx: shape.cx, s0: shape.s0 - 0.012, s1: shape.s1 + 0.012, hw: CABIN.doorW / 2, r: shape.r + 0.012 }, 0.075, 0.006);
  mesh(strip(rings.outer, rings.inner, true, 60), paint(PAL.wallShade, 'satin', true), S).castShadow = false;
  mesh(strip(rings.inner, rings.back, true, 60), paint(0x5a5f69, 'steel', true), S).castShadow = false;
  // the seal: a dark lip inside the frame that the closed door sits against
  const lipA = doorRings({ cx: shape.cx, s0: shape.s0 - 0.012, s1: shape.s1 + 0.012, hw: CABIN.doorW / 2, r: shape.r + 0.012 }, 0, -0.035).inner;
  const lipB = doorRings({ cx: shape.cx, s0: shape.s0 + 0.014, s1: shape.s1 - 0.014, hw: CABIN.doorW / 2 - 0.028, r: shape.r - 0.012 }, 0, -0.035).inner;
  mesh(strip(lipA, lipB, true, 60), paint(0x17191e, 'rubber', true), S).castShadow = false;
  slab(steel, S, [CABIN.doorX, 0.004, CABIN.wallZ + 0.07], CABIN.doorW + 0.06, 0.008, 0.26).castShadow = false;
  // a grab handle next to the door
  tube(alu, S, [DOOR_X1 + 0.1, 1.0, CABIN.wallZ + 0.045], [DOOR_X1 + 0.1, 1.36, CABIN.wallZ + 0.045], 0.012, 0.012, 8);
  for (const y of [1.0, 1.36]) tube(alu, S, [DOOR_X1 + 0.1, y, CABIN.wallZ], [DOOR_X1 + 0.1, y, CABIN.wallZ + 0.045], 0.01, 0.01, 6);

  /* ---- the mouth of the jet bridge: self-lit, warm ---- */
  const lit = selfLit();
  const bx0 = DOOR_X0 - 0.16, bx1 = DOOR_X1 + 0.16, bz0 = CABIN.wallZ - 0.14, bz1 = CABIN.wallZ - 1.55, by1 = 2.04;
  const add = (g: THREE.BufferGeometry): void => { const m = mesh(g, lit, S); m.castShadow = false; m.receiveShadow = false; };
  const top: V3 = [1.0, 0.78, 0.5], mid: V3 = [0.66, 0.48, 0.29], low: V3 = [0.32, 0.215, 0.13];
  const floorC: V3 = [0.1, 0.08, 0.07], floorF: V3 = [0.17, 0.13, 0.09], rubber: V3 = [0.035, 0.03, 0.03];
  // floor: a dark mat with a yellow line along each side
  add(gquad([bx0, -0.004, bz0], [bx1, -0.004, bz0], [bx1, -0.004, bz1], [bx0, -0.004, bz1], floorC, floorC, floorF, floorF));
  for (const x of [bx0 + 0.09, bx1 - 0.13]) add(gquad([x, -0.002, bz0], [x + 0.04, -0.002, bz0], [x + 0.04, -0.002, bz1], [x, -0.002, bz1], [0.62, 0.5, 0.1], [0.62, 0.5, 0.1], [0.8, 0.64, 0.14], [0.8, 0.64, 0.14]));
  add(gquad([bx0, by1, bz1], [bx1, by1, bz1], [bx1, by1, bz0], [bx0, by1, bz0], top, top, mid, mid));
  for (const [x, s] of [[bx0, 1], [bx1, -1]] as const) {
    const zn = bz0 - 0.12;                                   // where the rubber bellows end
    const a: V3 = [x, -0.004, s > 0 ? zn : bz1], c: V3 = [x, -0.004, s > 0 ? bz1 : zn];
    add(gquad(a, c, [c[0], 1.0, c[2]], [a[0], 1.0, a[2]], low, low, mid, mid));
    add(gquad([a[0], 1.0, a[2]], [c[0], 1.0, c[2]], [c[0], by1, c[2]], [a[0], by1, a[2]], mid, mid, top, top));
    // the bellows that seal against the fuselage
    const e: V3 = [x, -0.004, s > 0 ? bz0 : zn], f: V3 = [x, -0.004, s > 0 ? zn : bz0];
    add(gquad(e, f, [f[0], by1, f[2]], [e[0], by1, e[2]], rubber, rubber, [0.09, 0.07, 0.06], [0.09, 0.07, 0.06]));
    // corrugated panels (thin shadow lines), a handrail, and a strip light under the ceiling
    const d = 0.01 * s;
    const line = (y: number, h: number, col: V3): void => add(gquad([x + d, y - h, a[2]], [x + d, y - h, c[2]], [x + d, y + h, c[2]], [x + d, y + h, a[2]], col));
    for (let i = 0; i < 7; i++) line(0.2 + i * 0.25, 0.006, i < 3 ? [0.22, 0.15, 0.09] : [0.5, 0.36, 0.22]);
    line(0.93, 0.022, [0.12, 0.095, 0.08]);
    line(1.93, 0.02, [3.0, 2.3, 1.45]);
  }
  // the end wall: the tunnel turns toward the terminal here (a darker opening on the left); the gate sign hangs on the right
  add(gquad([bx0, -0.004, bz1], [bx1, -0.004, bz1], [bx1, 1.0, bz1], [bx0, 1.0, bz1], low, low, mid, mid));
  add(gquad([bx0, 1.0, bz1], [bx1, 1.0, bz1], [bx1, by1, bz1], [bx0, by1, bz1], mid, mid, top, top));
  add(gquad([bx0 + 0.04, 0, bz1 + 0.004], [bx0 + 0.5, 0, bz1 + 0.004], [bx0 + 0.5, 1.9, bz1 + 0.004], [bx0 + 0.04, 1.9, bz1 + 0.004], [0.07, 0.055, 0.05], [0.2, 0.15, 0.1], [0.36, 0.27, 0.17], [0.1, 0.08, 0.065]));
  add(gquad([bx0 + 0.5, 0, bz1 + 0.005], [bx0 + 0.53, 0, bz1 + 0.005], [bx0 + 0.53, 1.93, bz1 + 0.005], [bx0 + 0.5, 1.93, bz1 + 0.005], [0.16, 0.12, 0.09]));
  // ceiling lights (they bloom) and the yellow edge of the threshold
  for (const z of [bz0 - 0.45, bz0 - 1.1]) add(gquad([bx0 + 0.3, by1 - 0.004, z - 0.14], [bx1 - 0.3, by1 - 0.004, z - 0.14], [bx1 - 0.3, by1 - 0.004, z + 0.14], [bx0 + 0.3, by1 - 0.004, z + 0.14], [3.4, 2.7, 1.8]));
  add(gquad([bx0, 0, bz0 - 0.1], [bx1, 0, bz0 - 0.1], [bx1, 0, bz0 - 0.16], [bx0, 0, bz0 - 0.16], [0.75, 0.6, 0.12]));
  // seen from outside the set, the bridge is a dark box
  {
    const o = 0.02, k: V3 = [0.012, 0.013, 0.017];
    const x0 = bx0 - o, x1 = bx1 + o, y0 = -0.03, y1 = by1 + o, z0 = bz0, z1 = bz1 - o;
    add(gquad([x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1], k));
    add(gquad([x0, y0, z1], [x1, y0, z1], [x1, y0, z0], [x0, y0, z0], k));
    add(gquad([x0, y0, z1], [x0, y0, z0], [x0, y1, z0], [x0, y1, z1], k));
    add(gquad([x1, y0, z0], [x1, y0, z1], [x1, y1, z1], [x1, y1, z0], k));
    add(gquad([x1, y0, z1], [x0, y0, z1], [x0, y1, z1], [x1, y1, z1], k));
  }
  const gx = CABIN.doorX + 0.12, gy = 1.52;
  add(gquad([gx - 0.25, gy - 0.095, bz1 + 0.006], [gx + 0.25, gy - 0.095, bz1 + 0.006], [gx + 0.25, gy + 0.095, bz1 + 0.006], [gx - 0.25, gy + 0.095, bz1 + 0.006], [0.05, 0.04, 0.035]));
  const gate = mesh(signQuad('gate', 0.46, 0.1438), glowSigns(), S, [gx, gy, bz1 + 0.012]);
  gate.castShadow = false;
  gate.receiveShadow = false;
  b.mark('gate', [gx, gy, bz1 + 0.02]);
  b.mark('door', [CABIN.doorX, 0, CABIN.wallZ + 0.5]);
  // its light falls into the cabin when the door is open
  const spill = b.pools.add([CABIN.doorX + 0.05, 0.007, CABIN.wallZ + 0.62], 1.5, 1.5);

  /* ---- exit sign above the door ---- */
  const ey = 2.0;
  const ex = group(S, [CABIN.doorX, ey, wallAt(ey) + 0.075], [24, 0, 0]);
  rbox(paint(0x22252b, 'satin', true), ex, [0, 0, 0], 0.37, 0.145, 0.04, 0.008).castShadow = false;
  const exf = mesh(signQuad('exit', 0.345, 0.1294), glowSigns(), ex, [0, 0, 0.0206]);
  exf.castShadow = false;
  exf.receiveShadow = false;
  b.follow(b.halos, b.halos.add([CABIN.doorX, ey - 0.02, wallAt(ey) + 0.14], 0.95), 'sign', 0x2fe07a, 0.06);
  b.mark('exitFront', [CABIN.doorX, ey, wallAt(ey) + 0.1]);
  // two downlights over the door area
  for (const x of [CABIN.doorX - 0.3, CABIN.doorX + 0.45]) {
    const z = -0.75, y = ceilAt(z);
    disc(paint(0x8f949d, 'satin', true), S, [x, y - 0.004, z], 0.05, 0.012, 'y', 0.2, 12).castShadow = false;
    b.lamp([x, y - 0.011, z], 0.036, [90, 0, 0], 'entry', 0xfff0dc, 2.6, 0.4, 0.14);
    b.follow(b.pools, b.pools.add([x, 0.007, z + 0.1], 1.3, 1.2), 'entry', 0xffe6c4, 0.05);
  }

  /* ---- galley tower ---- */
  const gx0 = CABIN.galleyX0, gx1 = BUILT.galleyX1, gz = BUILT.galleyZ, gcx = (gx0 + gx1) / 2, gw = gx1 - gx0;
  const body = paint(0xd3d6db, 'satin', true);
  const depth = gz - CABIN.wallZ;
  // two side walls from floor to ceiling; the blocks between them reach a little into the walls,
  // so that no edge of one part ends exactly on the face of another (that sparkles)
  for (const x of [gx0, gx1 - 0.03]) mesh(extrudeX(under(CABIN.wallZ, gz, 14), x, x + 0.03, 0, 30), body, S);
  slab(body, S, [gcx, 0.51, (gz + CABIN.wallZ) / 2 - 0.0005], gw - 0.058, 1.02, depth - 0.001);
  mesh(extrudeX(under(wallAt(1.74), gz - 0.0005, 12, 1.74), gx0 + 0.029, gx1 - 0.029, 0, 30), body, S);
  const nicheZ = gz - 0.38;
  slab(paint(0xe4e6ea, 'satin', true), S, [gcx, 1.38, nicheZ - 0.01], gw - 0.06, 0.72, 0.02).castShadow = false;
  slab(steel, S, [gcx, 1.035, gz - 0.185], gw - 0.058, 0.03, 0.39).castShadow = false;
  slab(darkP, S, [gcx, 0.03, gz + 0.001], gw, 0.06, 0.004).castShadow = false;
  // stowed boxes above, behind a bar
  for (const [i, x] of [gx0 + 0.135, gx1 - 0.135].entries()) {
    rbox(steel, S, [x, 1.955, gz - 0.004], 0.225, 0.37, 0.03, 0.01).castShadow = false;
    rbox(paint(0x3b3f48, 'satin', true), S, [x, 2.095, gz + 0.014], 0.07, 0.03, 0.012, 0.004).castShadow = false;
    slab(paint(0x8c9099, 'metal', true), S, [x, 1.86, gz + 0.014], 0.11, 0.012, 0.01).castShadow = false;
    mesh(signQuad(i === 0 ? 'boxA' : 'boxB', 0.095, 0.038), printSigns(), S, [x, 1.975, gz + 0.0116]).castShadow = false;
  }
  tube(alu, S, [gx0 + 0.02, 1.775, gz + 0.02], [gx1 - 0.02, 1.775, gz + 0.02], 0.008, 0.008, 6).castShadow = false;
  // a drawer and a cart bay below
  rbox(paint(0xc9ccd2, 'satin', true), S, [gcx, 0.79, gz - 0.004], gw - 0.05, 0.4, 0.03, 0.01).castShadow = false;
  tube(alu, S, [gcx - 0.12, 0.9, gz + 0.026], [gcx + 0.12, 0.9, gz + 0.026], 0.008, 0.008, 6).castShadow = false;
  mesh(signQuad('boxC', 0.11, 0.044), printSigns(), S, [gcx, 0.74, gz + 0.0116]).castShadow = false;
  rbox(steel, S, [gcx, 0.31, gz - 0.004], gw - 0.05, 0.47, 0.03, 0.01).castShadow = false;
  for (const s of [1, -1]) rbox(paint(0x3b3f48, 'satin', true), S, [gcx + s * 0.15, 0.5, gz + 0.014], 0.05, 0.022, 0.012, 0.004).castShadow = false;
  mesh(signQuad('waste', 0.11, 0.037), printSigns(), S, [gcx, 0.33, gz + 0.0116]).castShadow = false;
  // the coffee machine on the worktop: steel body, a dark front with its lamp, a glass pot on the hot plate
  const cmx = gx1 - 0.17, top0 = 1.05;
  const cm = group(S, [cmx, top0, gz - 0.2]);
  rbox(steel, cm, [0, 0.19, -0.02], 0.21, 0.38, 0.22, 0.012);
  rbox(paint(0x24272e, 'satin', true), cm, [0, 0.31, 0.092], 0.18, 0.1, 0.012, 0.004).castShadow = false;
  slab(paint(0x15171c, 'matte', true), cm, [0, 0.13, 0.0905], 0.17, 0.2, 0.004).castShadow = false;
  for (const dx of [0.0, 0.04]) disc(paint(0xa9adb6, 'metal', true), cm, [dx, 0.31, 0.1], 0.011, 0.006, 'z', 0.3, 10).castShadow = false;
  b.dots.set(b.dots.add([cmx - 0.055, top0 + 0.31, gz - 0.2 + 0.099], 0.0095), 3.4, 1.25, 0.2);
  b.halos.set(b.halos.add([cmx - 0.055, top0 + 0.31, gz - 0.2 + 0.12], 0.26), 0.3, 0.11, 0.02);
  disc(steel, cm, [0, 0.008, 0.125], 0.068, 0.014, 'y', 0.2, 16).castShadow = false;
  slab(steel, cm, [0, 0.008, 0.06], 0.136, 0.014, 0.13).castShadow = false;
  const pot = group(cm, [0, 0.016, 0.125]);
  const coffee = lathe(paint(0x1a0d07, 'gloss', true), pot, [[0, 0.004], [0.05, 0.004], [0.056, 0.04], [0.05, 0.078], [0, 0.078]], 16);
  coffee.castShadow = false;
  const glassPot = lathe(glass(0xdff0ff, 0.2), pot, [[0.0, 0.0], [0.054, 0.0], [0.062, 0.04], [0.054, 0.095], [0.04, 0.118], [0.043, 0.128]], 18);
  glassPot.castShadow = false;
  mesh(new THREE.TorusGeometry(0.0425, 0.005, 6, 18), paint(0x1b1d22, 'satin', true), pot, [0, 0.128, 0], [90, 0, 0]).castShadow = false;
  rbox(paint(0x1b1d22, 'satin', true), pot, [0.076, 0.07, 0], 0.014, 0.085, 0.022, 0.005).castShadow = false;
  for (const y of [0.03, 0.11]) slab(paint(0x1b1d22, 'satin', true), pot, [0.064, y, 0], 0.02, 0.01, 0.018).castShadow = false;
  // paper cups and a box of sugar next to it
  const cups = group(S, [gx0 + 0.13, top0, gz - 0.14]);
  lathe(paint(0xf2f0ea, 'matte', true), cups, [[0, 0], [0.03, 0], [0.04, 0.1], [0.036, 0.1]], 14).castShadow = false;
  for (let i = 1; i <= 3; i++) mesh(new THREE.TorusGeometry(0.0405, 0.0028, 5, 14), paint(0xf7f5f0, 'matte', true), cups, [0, 0.1 + i * 0.012, 0], [90, 0, 0]).castShadow = false;
  rbox(paint(0xe9e2cf, 'matte', true), S, [gx0 + 0.14, top0 + 0.035, gz - 0.29], 0.12, 0.07, 0.08, 0.006).castShadow = false;
  // the work light of the niche, and where it falls
  const lightY = 1.73;
  const bar = b.dots.add([gcx, lightY, gz - 0.07], 0.011, [90, 0, 0], 17);
  b.follow(b.dots, bar, 'galley', 0xffe9c8, 2.8);
  b.follow(b.pools, b.pools.add([gcx, top0 + 0.006, gz - 0.2], 0.62, 0.5), 'galley', 0xffd9a8, 0.36);
  b.follow(b.pools, b.pools.add([gcx, 1.42, nicheZ + 0.004], 0.6, 0.8, [0, 0, 0]), 'galley', 0xffd9a8, 0.3);
  b.mark('galleyCoffee', [cmx, top0 + 0.2, gz - 0.1]);
  b.mark('galley', [gcx, 1.3, gz]);

  const setDoor = (k: number): void => {
    const kk = Math.min(1, Math.max(0, k));
    door.rotation.y = -kk * DOOR_OPEN * RAD;
    const e = Math.min(1, kk * 1.6);
    b.pools.set(spill, 1.0 * 0.5 * e, 0.72 * 0.5 * e, 0.42 * 0.5 * e);
  };
  setDoor(0);
  return { setDoor };
}
