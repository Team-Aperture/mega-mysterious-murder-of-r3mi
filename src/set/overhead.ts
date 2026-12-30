import * as THREE from 'three';
import { disc, group, mesh, RAD } from '../three/geo';
import { PAL } from '../three/materials';
import type { Build } from './build';
import { bakeParts, liveTexture, paint, rbox, shadows, slab, type P2 } from './kit';
import { BUILT, CABIN, PITCH, ROWS, rowX, SEAT } from './layout';
import type { Chan } from './lights';
import { ceilAt, extrudeX, liningSamples, sOfY, sOfZ, sweep, under, wallAt } from './shell';
import { glowSigns, printSigns, signQuad } from './signs';

/**
 * What hangs over the A and B seats: the overhead bins (one door per row, hinged at the top),
 * the rail under them with the row numbers, and a service panel per row with three reading
 * lamps. The seatbelt sign and the call light sit on a slanted band of the rail that faces the
 * aisle, so the camera on the open side can see them. Two info screens hang from the rail.
 */
const BIN_X0 = BUILT.galleyX1;
const BIN_X1 = rowX(ROWS.last) + PITCH / 2;
/** The fixed parts run on to the lavatory wall. */
const SHELL_X1 = BUILT.lavX0;
/** Hinge of the bin doors. */
const HINGE: [number, number] = [-0.838, 2.168];
const GAP = 0.012;
const BIN_OPEN = 98;
/** The slanted band under the rail: its middle, and how far it leans (degrees from vertical). */
const BAND = { z: -0.844, y: 1.726, lean: 34.8 };

export const SCREEN_DEFAULT = 'Ihre Flugroute wird geladen …';
const WARM = 0xffc98a;
const CALL_OFF: [number, number, number] = [0.012, 0.02, 0.05];
const CALL_ON: [number, number, number] = [0.5, 1.1, 3.6];

export interface Overhead {
  setBin(row: number, k: number): void;
  setCall(row: number, on: boolean): void;
  setScreen(text: string, progress: number): void;
  update(dt: number): void;
  reset(): void;
}

export function buildOverhead(b: Build): Overhead {
  const S = b.S;
  const shellPaint = paint(PAL.bin, 'satin', true);
  const inside = paint(0x4e525c, 'matte', true);
  const rows: number[] = [];
  for (let n: number = ROWS.first; n <= ROWS.last; n++) rows.push(n);
  const bay = (n: number): [number, number] => [Math.max(BIN_X0, rowX(n) - PITCH / 2), rowX(n) + PITCH / 2];

  /* ---- the fixed shell: floor of the bins, rail, header, lining inside, dividers ---- */
  const zBack = wallAt(CABIN.binY + 0.036) + 0.01;
  slab(shellPaint, S, [(BIN_X0 + SHELL_X1) / 2, CABIN.binY + 0.018, (zBack + -0.9) / 2], SHELL_X1 - BIN_X0, 0.036, -0.9 - zBack);
  const rail: P2[] = [[-0.9, 1.776], [-0.9, 1.706], [-0.862, 1.7], [-0.826, 1.752], [-0.802, 1.752], [-0.796, 1.79], [-0.812, 1.797], [-0.83, 1.776]];
  mesh(extrudeX(rail, BIN_X0, SHELL_X1, 0, 30), shellPaint, S);
  const header: P2[] = [[-0.862, 2.172], [-0.826, 2.172], [-0.821, ceilAt(-0.821) + 0.004], [-0.862, ceilAt(-0.862) + 0.004]];
  mesh(extrudeX(header, BIN_X0, SHELL_X1, 0, 30), shellPaint, S).castShadow = false;
  // a dark felt lining, so that an open bin is a cavity and not the outside of the ceiling
  const liner = liningSamples(sOfY(CABIN.binY + 0.03), sOfZ(-0.862));
  mesh(sweep(liner, BIN_X0, BIN_X1, 0.008), inside, S).castShadow = false;
  slab(inside, S, [(BIN_X0 + BIN_X1) / 2, CABIN.binY + 0.0375, (zBack - 0.9) / 2], BIN_X1 - BIN_X0, 0.003, -0.9 - zBack - 0.02).castShadow = false;
  const wallShape = under(zBack, -0.862, 10, CABIN.binY + 0.036);
  const divX = [BIN_X0 + 0.006, ...rows.map((n) => rowX(n) + PITCH / 2)];
  divX[divX.length - 1] -= 0.006;
  for (const x of divX) mesh(extrudeX(wallShape, x - 0.006, x + 0.006, 0, 30), paint(0x5d616b, 'matte', true), S).castShadow = false;
  // the sidewall wash: a thin lit line where the bins meet the wall
  const washMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  washMat.name = 'set.washline';
  b.followColor(washMat.color, 'wash', 0xffffff, 5.2);
  const wl = mesh(new THREE.BoxGeometry(SHELL_X1 - BIN_X0 - 0.04, 0.012, 0.024), washMat, S, [(BIN_X0 + SHELL_X1) / 2, CABIN.binY - 0.005, zBack + 0.03]);
  wl.castShadow = false;
  wl.receiveShadow = false;
  // what people put in: seen only when a bin is open
  const bags: Array<[number, number, number, number, number, number]> = [
    [14, -0.18, 0.5, 0.24, 0.36, 0x4b5162], [14, 0.27, 0.3, 0.2, 0.3, 0x6d5c4c],
    [15, -0.2, 0.36, 0.22, 0.3, 0x56624f], [15, 0.14, 0.26, 0.17, 0.26, 0x5a5466], [15, 0.36, 0.14, 0.26, 0.2, 0x7a6a58],
    [13, 0.05, 0.55, 0.23, 0.38, 0x3f444e], [12, -0.1, 0.4, 0.21, 0.3, 0x5c5548], [16, 0.1, 0.48, 0.25, 0.36, 0x4a5a66],
  ];
  for (const [row, dx, w, h, d, col] of bags) rbox(paint(col, 'matte', true), S, [rowX(row) + dx, CABIN.binY + 0.04 + h / 2, -0.9 - d / 2 - 0.03], w, h, d, 0.04, 2).castShadow = false;

  /* ---- bin doors: one instanced part, hinged at the top ---- */
  const door = new THREE.Group();
  const profile: P2[] = [[-0.808, 1.8], [-0.799, 1.88], [-0.798, 1.96], [-0.806, 2.06], [-0.83, 2.166], [-0.846, 2.164], [-0.822, 2.06], [-0.814, 1.96], [-0.815, 1.88], [-0.824, 1.802]];
  const local = profile.map(([z, y]): P2 => [z - HINGE[0], y - HINGE[1]]);
  mesh(extrudeX(local, -(PITCH - GAP) / 2, (PITCH - GAP) / 2, 0.004, 30), shellPaint, door);
  // the latch: a paddle in a recess, low in the middle
  const ly = 1.838 - HINGE[1], lz = -0.8 - HINGE[0];
  const latch = group(door, [0, ly, lz], [-6, 0, 0]);
  rbox(paint(0xc4c7cd, 'satin', true), latch, [0, 0, -0.002], 0.13, 0.05, 0.008, 0.003).castShadow = false;
  rbox(paint(0x8c9099, 'metal', true), latch, [0, -0.004, 0.004], 0.085, 0.022, 0.01, 0.004).castShadow = false;
  // a fixed panel closes the last few centimetres to the lavatory wall
  mesh(extrudeX(profile, BIN_X1 + 0.004, SHELL_X1, 0, 30), shellPaint, S);
  shadows(door, true);
  const doorParts = bakeParts(door);
  const doors = doorParts.map((p) => {
    const im = new THREE.InstancedMesh(p.geometry, p.material, rows.length);
    im.name = 'set.bindoors';
    im.castShadow = true;
    im.receiveShadow = true;
    im.frustumCulled = false;
    im.userData.keep = true;
    b.live.add(im);
    return im;
  });
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), SC = new THREE.Vector3(), AX = new THREE.Vector3(1, 0, 0);
  const setBin = (row: number, k: number): void => {
    const i = rows.indexOf(row);
    if (i < 0) return;
    const [x0, x1] = bay(row);
    Q.setFromAxisAngle(AX, -Math.min(1.1, Math.max(0, k)) * BIN_OPEN * RAD);
    M.compose(P.set((x0 + x1) / 2, HINGE[1], HINGE[0]), Q, SC.set((x1 - x0 - GAP) / (PITCH - GAP), 1, 1));
    for (const im of doors) { im.setMatrixAt(i, M); im.instanceMatrix.needsUpdate = true; }
  };

  /* ---- per row: number plate, service panel, lamps, seatbelt sign, call light ---- */
  const callLamps = new Map<number, { dot: number; halo: number; level: number; target: number }>();
  for (const n of rows) {
    const [x0, x1] = bay(n);
    const cx = rowX(n) + 0.03;
    b.mark(`bin${n}`, [(x0 + x1) / 2, 1.98, -0.79]);
    // row number, on the lip of the rail
    const plate = mesh(signQuad(`row${n}`, 0.07, 0.036), printSigns(), S, [rowX(n) - 0.3, 1.771, -0.7972], [9, 0, 0]);
    plate.castShadow = false;
    // the panel under the bin
    rbox(paint(0xd9dce1, 'satin', true), S, [cx, 1.722, -1.05], 0.56, 0.034, 0.3, 0.012).castShadow = false;
    const chanOf = (seat: number): Chan => (seat !== 2 ? 'readRest' : n === 13 ? 'read13' : n === 14 ? 'read14' : n === 15 ? 'read15' : n === 17 ? 'reader' : 'readRest');
    for (let s = 0; s < 3; s++) {
      const z = -1.14 + s * 0.09, x = cx - 0.12 + s * 0.12;
      disc(paint(0x3a3d45, 'satin', true), S, [x, 1.7045, z], 0.021, 0.004, 'y', 0.2, 10).castShadow = false;
      b.lamp([x, 1.7025, z], 0.014, [90, 0, 0], chanOf(s), 0xffd9a6, 3.2, s === 2 ? 0.2 : 0.12, 0.3);
    }
    // where the aisle seat's lamp falls: a faint cone, a pool on the cushions and a little on the aisle floor
    const ch = chanOf(2), lampX = cx + 0.12;
    b.follow(b.beams, b.beams.add([lampX - 0.07, 1.13, -0.86], 1.05, 1.2, [-16, 0, 0]), ch, WARM, ch === 'reader' ? 0.16 : 0.05);
    b.follow(b.pools, b.pools.add([rowX(n) - 0.01, SEAT.panY + 0.012, SEAT.zC], 0.6, 0.58), ch, 0xffdcb4, 0.1);
    b.follow(b.pools, b.pools.add([rowX(n) - 0.01, SEAT.panY + 0.012, SEAT.zB], 0.58, 0.54), ch, 0xffdcb4, 0.06);
    // seatbelt sign and call light on the slanted band
    const band = group(S, [cx, BAND.y, BAND.z], [BAND.lean, 0, 0]);
    slab(paint(0x1d1f25, 'satin', true), band, [0, 0, 0.0008], 0.118, 0.06, 0.0016).castShadow = false;
    const sign = mesh(signQuad('belt', 0.106, 0.05), glowSigns(), band, [0, 0, 0.002]);
    sign.castShadow = false;
    sign.receiveShadow = false;
    const sa = b.mark(`sign${n}`, [0, 0, 0.004], band);
    sa.updateWorldMatrix(true, false);
    b.follow(b.halos, b.halos.add([cx, BAND.y - 0.01, BAND.z + 0.02], 0.3), 'sign', PAL.signAmber, 0.1);
    disc(paint(0x2a2d34, 'satin', true), band, [0.105, 0, 0.001], 0.0145, 0.003, 'z', 0.2, 10).castShadow = false;
    const zc = BAND.z + 0.004 * Math.cos(BAND.lean * RAD), yc = BAND.y - 0.004 * Math.sin(BAND.lean * RAD);
    const dot = b.dots.add([cx + 0.105, yc, zc], 0.011, [BAND.lean, 0, 0]);
    const halo = b.halos.add([cx + 0.105, yc - 0.005, zc + 0.01], 0.34);
    b.dots.set(dot, ...CALL_OFF);
    callLamps.set(n, { dot, halo, level: 0, target: 0 });
  }
  const paintCall = (c: { dot: number; halo: number; level: number }): void => {
    const k = c.level;
    b.dots.set(c.dot, CALL_OFF[0] + (CALL_ON[0] - CALL_OFF[0]) * k, CALL_OFF[1] + (CALL_ON[1] - CALL_OFF[1]) * k, CALL_OFF[2] + (CALL_ON[2] - CALL_OFF[2]) * k);
    b.halos.set(c.halo, 0.05 * k, 0.14 * k, 0.5 * k);
  };

  /* ---- info screens ---- */
  const live = liveTexture(256, 160);
  const screenMat = new THREE.MeshBasicMaterial({ color: 0xffffff, map: live.tex });
  screenMat.name = 'set.screen';
  b.followColor(screenMat.color, 'screen', 0xffffff, 1);
  BUILT.screenX.forEach((x, i) => {
    const g = group(S, [x, 1.737, -0.775], [8, 18, 0]);
    for (const s of [1, -1]) slab(paint(0x2b2e36, 'satin', true), g, [s * 0.13, -0.012, -0.004], 0.022, 0.03, 0.016).castShadow = false;
    rbox(paint(0x1f2229, 'satin', true), g, [0, -0.158, 0], 0.42, 0.272, 0.03, 0.012);
    const face = mesh(new THREE.PlaneGeometry(0.384, 0.24), screenMat, g, [0, -0.158, 0.0156]);
    face.castShadow = false;
    face.receiveShadow = false;
    const a = b.mark(i === 0 ? 'screen' : 'screen2', [0, -0.158, 0.02], g);
    a.updateWorldMatrix(true, false);
    const w = a.getWorldPosition(new THREE.Vector3());
    b.follow(b.halos, b.halos.add([w.x, w.y, w.z + 0.03], 0.75), 'screen', 0x5f8fe0, 0.05);
  });
  let shown = '';
  const drawScreen = (text: string, progress: number): void => {
    // (the game may call this every frame while a bar fills: redraw only when the picture changes)
    const key = `${text}|${Math.round(Math.min(1, Math.max(0, progress)) * 200)}`;
    if (key === shown) return;
    shown = key;
    const c = live.ctx, w = live.w, h = live.h;
    const bg = c.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#0a1a3c');
    bg.addColorStop(1, '#050d22');
    c.fillStyle = bg;
    c.fillRect(0, 0, w, h);
    // header: flight number and a small aircraft mark
    c.fillStyle = '#12306a';
    c.fillRect(0, 0, w, 30);
    c.fillStyle = '#9fc4ff';
    c.font = '700 17px Arial, Helvetica, sans-serif';
    c.textBaseline = 'middle';
    c.textAlign = 'left';
    c.fillText('FLUG 303', 12, 16);
    c.textAlign = 'right';
    c.fillText('✈', w - 12, 16);
    // the line of text, wrapped to at most three lines
    const words = text.split(/\s+/).filter(Boolean);
    c.font = '700 23px Arial, Helvetica, sans-serif';
    const lines: string[] = [];
    let line = '';
    for (const word of words) {
      const t = line ? `${line} ${word}` : word;
      if (line && c.measureText(t).width > w - 26) { lines.push(line); line = word; } else line = t;
    }
    if (line) lines.push(line);
    const rows3 = lines.slice(0, 3);
    c.fillStyle = '#f2f6ff';
    c.textAlign = 'center';
    const lh = rows3.length > 2 ? 22 : 26;
    const top = 66 - (rows3.length - 1) * lh / 2 + (rows3.length > 2 ? 2 : 0);
    rows3.forEach((l, i) => c.fillText(l, w / 2, top + i * lh, w - 16));
    // progress bar and percentage
    const p = Math.min(1, Math.max(0, progress));
    const bx = 22, by = 112, bw = w - 44 - 46, bh = 16;
    c.strokeStyle = '#9fc4ff';
    c.lineWidth = 2;
    c.strokeRect(bx, by, bw, bh);
    c.fillStyle = '#6fb1ff';
    c.fillRect(bx + 3, by + 3, Math.max(0, (bw - 6) * p), bh - 6);
    c.fillStyle = '#f2f6ff';
    c.font = '700 19px Arial, Helvetica, sans-serif';
    c.textAlign = 'right';
    c.fillText(`${Math.round(p * 100)} %`, w - 18, by + bh / 2 + 1);
    live.tex.needsUpdate = true;
  };

  const api: Overhead = {
    setBin,
    setCall(row, on) {
      const c = callLamps.get(row);
      if (c) c.target = on ? 1 : 0;
    },
    setScreen: drawScreen,
    update(dt) {
      for (const c of callLamps.values()) {
        if (c.level === c.target) continue;
        const step = dt / 0.18;
        c.level = c.target > c.level ? Math.min(c.target, c.level + step) : Math.max(c.target, c.level - step);
        paintCall(c);
      }
    },
    reset() {
      for (const n of rows) setBin(n, 0);
      for (const c of callLamps.values()) { c.target = 0; c.level = 0; paintCall(c); }
      drawScreen(SCREEN_DEFAULT, 0);
    },
  };
  api.reset();
  return api;
}
