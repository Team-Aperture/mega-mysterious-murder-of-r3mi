import * as THREE from 'three';
import { disc, group, mesh, tube } from '../three/geo';
import { PAL } from '../three/materials';
import type { Build } from './build';
import { fabric, paint, panel, rbox, slab, type P2 } from './kit';
import { AISLE, BUILT, CABIN } from './layout';
import { ceilAt, DARK, extrudeX, under, X1 } from './shell';
import { glowSigns, printSigns, signQuad } from './signs';

/**
 * The tail end of the set: the lavatory (a folding door toward the aisle, a lit WC sign with
 * an indicator), the rear wall with a dark blue curtain across the aisle, and an exit sign
 * that hangs turned so the camera can read it.
 */
const VACANT: [number, number, number] = [0.12, 1.7, 0.55];
const OCCUPIED: [number, number, number] = [2.3, 0.2, 0.12];

export interface Rear {
  setLavatory(occupied: boolean): void;
}

export function buildRear(b: Build): Rear {
  const S = b.S;
  const wall = paint(PAL.wall, 'satin', true);
  const alu = paint(PAL.trim, 'metal', true);
  const darkP = paint(DARK, 'satin', true);
  const rx = CABIN.rearX, lx0 = BUILT.lavX0, lz = BUILT.lavZ;

  /* ---- lavatory ---- */
  const h = ceilAt(lz) - 0.002;
  slab(wall, S, [(lx0 + rx) / 2 + 0.0005, h / 2, lz - 0.015], rx - lx0 - 0.001, h, 0.03);
  mesh(extrudeX(under(CABIN.wallZ, lz - 0.012, 16), lx0, lx0 + 0.03, 0, 30), wall, S);
  slab(darkP, S, [(lx0 + rx) / 2, 0.03, lz + 0.001], rx - lx0, 0.06, 0.004).castShadow = false;
  // the folding door: two leaves, the fold in the middle, hinges at the rear
  const dx = BUILT.lavDoorX, dw = BUILT.lavDoorW, dh = 1.86;
  const door = group(S, [dx, 0, lz]);
  slab(paint(0x9ea3ac, 'satin', true), door, [0, dh / 2 + 0.03, 0.002], dw + 0.05, dh + 0.05, 0.004).castShadow = false;
  const leaf = paint(0xcfd2d8, 'satin', true);
  for (const s of [1, -1]) {
    rbox(leaf, door, [s * (dw / 4 + 0.0015), dh / 2 + 0.035, 0.008], dw / 2 - 0.007, dh - 0.01, 0.012, 0.004).castShadow = false;
    // a pressed panel in each leaf
    slab(paint(0xc3c6cd, 'satin', true), door, [s * (dw / 4 + 0.0015), 1.15, 0.0145], dw / 2 - 0.06, 1.1, 0.001).castShadow = false;
    // louvres at the bottom
    for (let i = 0; i < 4; i++) slab(paint(0x6b707a, 'satin', true), door, [s * (dw / 4 + 0.0015), 0.2 + i * 0.045, 0.0148], dw / 2 - 0.06, 0.014, 0.002).castShadow = false;
  }
  slab(paint(0x4a4e57, 'satin', true), door, [0, dh / 2 + 0.035, 0.012], 0.006, dh - 0.01, 0.008).castShadow = false;
  slab(alu, door, [dw / 2 + 0.004, dh / 2 + 0.035, 0.012], 0.014, dh - 0.04, 0.012).castShadow = false;
  // handle and the bolt with its little window
  tube(alu, door, [-0.06, 1.0, 0.016], [-0.06, 1.0, 0.045], 0.006, 0.006, 6);
  tube(alu, door, [-0.06, 1.12, 0.016], [-0.06, 1.12, 0.045], 0.006, 0.006, 6);
  tube(alu, door, [-0.06, 0.99, 0.045], [-0.06, 1.13, 0.045], 0.008, 0.008, 8);
  rbox(paint(0xb9bdc6, 'metal', true), door, [-0.13, 1.22, 0.0165], 0.1, 0.045, 0.006, 0.003).castShadow = false;
  const bolt = (name: string): THREE.Mesh => {
    const m = mesh(signQuad(name, 0.074, name === 'frei' ? 0.0247 : 0.0185), printSigns(), b.live, [dx - 0.13, 1.22, lz + 0.021]);
    m.castShadow = false;
    m.userData.keep = true;
    return m;
  };
  const frei = bolt('frei'), besetzt = bolt('besetzt');
  mesh(signQuad('wcDoor', 0.09, 0.056), printSigns(), door, [0.105, 1.5, 0.0152]).castShadow = false;
  // the lit sign above the door, and the lamp that says whether it is free
  const sy = dh + 0.2;
  rbox(paint(0x22252b, 'satin', true), door, [0, sy, 0.012], 0.15, 0.1, 0.024, 0.006).castShadow = false;
  const wc = mesh(signQuad('wc', 0.13, 0.081), glowSigns(), door, [0, sy, 0.0245]);
  wc.castShadow = false;
  wc.receiveShadow = false;
  disc(paint(0x2a2d34, 'satin', true), door, [0.125, sy, 0.004], 0.022, 0.008, 'z', 0.2, 12).castShadow = false;
  const lamp = b.dots.add([dx + 0.125, sy, lz + 0.009], 0.014);
  const halo = b.halos.add([dx + 0.125, sy, lz + 0.03], 0.3);
  b.mark('lavatory', [dx, 1.1, lz + 0.02]);

  /* ---- rear wall and curtain ---- */
  const zc0 = lz, zc1 = 0.3, top = 2.02;
  const arch = under(CABIN.wallZ, AISLE.near, 22);
  const outline: P2[] = [arch[0], [zc0, 0], [zc0, top], [zc1, top], [zc1, 0], ...arch.slice(1)];
  mesh(extrudeX(outline, rx, X1, 0, 30), wall, S);
  slab(darkP, S, [(rx + X1) / 2, ceilAt(AISLE.near) / 2, AISLE.near + 0.0015], X1 - rx + 0.002, ceilAt(AISLE.near), 0.003).castShadow = false;
  mesh(panel(outline, [], (z, y) => [X1 + 0.0015, y, z], [1, 0, 0]), darkP, S).castShadow = false;
  // the curtain: gathered folds, deeper toward the hem
  const NZ = 44, NY = 6, FOLDS = 8;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let j = 0; j <= NZ; j++) for (let i = 0; i <= NY; i++) {
    const u = j / NZ, v = i / NY;
    const z = zc0 + 0.004 + (zc1 - zc0 - 0.008) * u, y = 0.035 + (top - 0.045) * v;
    const amp = 0.02 + 0.022 * (1 - v);
    const x = rx - 0.012 - amp * (0.5 + 0.5 * Math.cos(Math.PI * 2 * FOLDS * u + 0.7 * Math.sin(v * 3.1 + u * 9)));
    pos.push(x, y, z);
    uv.push(z * 7, y * 7);
  }
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NY; i++) {
    const a = j * (NY + 1) + i, c = a + 1, d = a + NY + 1, e = d + 1;
    idx.push(a, e, c, a, d, e);
  }
  const cg = new THREE.BufferGeometry();
  cg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  cg.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  cg.setIndex(idx);
  cg.computeVertexNormals();
  const drape = fabric(0x24387c, 0x3550a0, 'curtain');
  drape.side = THREE.DoubleSide;
  mesh(cg, drape, S);
  tube(alu, S, [rx - 0.03, top + 0.012, zc0], [rx - 0.03, top + 0.012, zc1], 0.011, 0.011, 8).castShadow = false;
  b.mark('curtain', [rx - 0.04, 1.1, (zc0 + zc1) / 2]);

  /* ---- exit sign: hangs from the ceiling, turned toward the open side ---- */
  const ez = -0.06, ey = ceilAt(ez) - 0.155;
  const ex = group(S, [rx - 0.24, ey, ez], [0, -42, 0]);
  rbox(paint(0x22252b, 'satin', true), ex, [0, 0, 0], 0.37, 0.145, 0.04, 0.008).castShadow = false;
  const exf = mesh(signQuad('exitRear', 0.345, 0.1294), glowSigns(), ex, [0, 0, 0.0206]);
  exf.castShadow = false;
  exf.receiveShadow = false;
  for (const s of [1, -1]) tube(alu, ex, [s * 0.13, 0.07, 0], [s * 0.13, 0.17, 0], 0.005, 0.005, 6).castShadow = false;
  b.follow(b.halos, b.halos.add([rx - 0.26, ey, ez + 0.05], 0.95), 'sign', 0x2fe07a, 0.06);
  b.mark('exitRear', [rx - 0.24, ey, ez]);

  const setLavatory = (occupied: boolean): void => {
    const c = occupied ? OCCUPIED : VACANT;
    b.dots.set(lamp, c[0], c[1], c[2]);
    b.halos.set(halo, c[0] * 0.08, c[1] * 0.08, c[2] * 0.08);
    frei.visible = !occupied;
    besetzt.visible = occupied;
  };
  setLavatory(false);
  return { setLavatory };
}
