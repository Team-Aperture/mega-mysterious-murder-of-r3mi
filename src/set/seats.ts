import * as THREE from 'three';
import { disc, group, mesh, tube, RAD } from '../three/geo';
import { fabricTexture, PAL } from '../three/materials';
import type { Build } from './build';
import { bakeParts, copies, dimmable, extrude, fabric, instances, loop, matrix, paint, rbox, scaleUv, shadows, slab, stadium, type P2 } from './kit';
import type { SeatLetter } from './cabin';
import { ROWS, rowX, SEAT } from './layout';

/**
 * The seats: nine blocks of three, drawn from six prototypes (cushion, backrest fabric,
 * backrest hard parts, tray table, aisle armrest, block frame) with instancing.
 *
 * Moving parts are ordinary meshes that share the prototypes' geometries: the backrests of
 * 13C, 14C and 15C (hinged at `SEAT.hingeX/hingeY`), the tray tables that hang on them and on
 * 13B (the tray of seat n hangs on the back of seat n-1), and the aisle armrests of rows 13-15.
 *
 * Frames: a seat faces -X. "Back space" has its origin at the hinge, y along the backrest and
 * x toward the rear, so the padded front is at x = 0 (where a passenger's back rests) and the
 * shell at x = SEAT.backThick.
 */
const L = SEAT.backLean;
const SEATS: Array<[SeatLetter, number]> = [['C', SEAT.zC], ['B', SEAT.zB], ['A', SEAT.zA]];
const CUSHION_W = 0.42;
const BACK_W = 0.4;
/** Fabric tiles per metre. */
const WEAVE = 7;
/** Tray pivot in back space, and the tray's size. */
const TRAY_U = SEAT.backThick + 0.012;
export const TRAY_PIVOT_Y = SEAT.trayY - 0.01;
const TRAY_V = (TRAY_PIVOT_Y - SEAT.hingeY + TRAY_U * Math.sin(L * RAD)) / Math.cos(L * RAD);
const TRAY_X0 = 0.015, TRAY_D = 0.25, TRAY_W = 0.38;
/** Armrest pivot (row space). */
const ARM_X = SEAT.hingeX + 0.012, ARM_Y = SEAT.armY - 0.028;
const ARM_Z = { aisle: SEAT.zC + 0.2165, cb: (SEAT.zC + SEAT.zB) / 2, ba: (SEAT.zB + SEAT.zA) / 2, wall: SEAT.zA - 0.2375 };
/** Rows whose C backrest, armrest and trays move. */
const LIVE_ROWS = [13, 14, 15];

const GREY = 0xb3b7c0;
const GREY_DARK = 0x8a8f99;
const PAD = 0x2f333c;

/* ------------------------------------------------------------------ prototypes */

function panProto(): THREE.Group {
  const g = new THREE.Group();
  const o = loop([[-0.228, 0.456], [-0.243, 0.43], [-0.238, 0.396], [-0.212, 0.379], [-0.05, 0.373], [0.19, 0.375], [0.224, 0.386], [0.236, 0.412], [0.231, 0.446], [0.12, 0.457], [-0.05, 0.461], [-0.17, 0.463]], 26);
  const m = mesh(extrude(o, CUSHION_W, 0.02, 180, WEAVE), fabric(PAL.seat, PAL.seatDark, 'seat'), g);
  m.castShadow = false;
  // the belt, left lying open on the cushion: the buckle half from the aisle side, the tongue half from the other
  const web = paint(0x2a2f3d, 'matte');
  const steel = paint(PAL.alu, 'metal');
  const half = (z0: number, x1: number, z1: number, buckle: boolean): void => {
    const x0 = 0.205, len = Math.hypot(x1 - x0, z1 - z0);
    const s = group(g, [(x0 + x1) / 2, 0.4645, (z0 + z1) / 2], [0, -Math.atan2(z1 - z0, x1 - x0) / RAD, 0]);
    slab(web, s, [0, 0, 0], len, 0.003, 0.044).castShadow = false;
    if (buckle) rbox(steel, s, [len / 2 + 0.012, 0.004, 0], 0.062, 0.013, 0.052, 0.004).castShadow = false;
    else {
      slab(steel, s, [len / 2 + 0.02, 0.0015, 0], 0.05, 0.003, 0.03).castShadow = false;
      slab(web, s, [len / 2 - 0.01, 0.0025, 0], 0.03, 0.006, 0.05).castShadow = false;
    }
  };
  half(0.185, -0.03, 0.07, true);
  half(-0.185, 0.04, -0.08, false);
  return g;
}

/** Backrest in back space: [fabric part, hard parts]. */
function backProto(): THREE.Group {
  const g = new THREE.Group();
  const weave = fabric(PAL.seat, PAL.seatDark, 'seat');
  const o = loop([[0.0, 0.012], [-0.012, 0.05], [-0.02, 0.13], [-0.018, 0.22], [-0.008, 0.33], [-0.004, 0.45], [-0.006, 0.572], [0.02, 0.588], [0.05, 0.578], [0.058, 0.45], [0.058, 0.12], [0.05, 0.02], [0.025, 0.006]], 26);
  mesh(extrude(o, BACK_W, 0.022, 180, WEAVE), weave, g).castShadow = false;

  // headrest: dark leather, with a white paper cover over its top
  const head = loop([[-0.01, 0.56], [-0.03, 0.6], [-0.036, 0.68], [-0.03, 0.745], [-0.008, 0.776], [0.03, 0.78], [0.058, 0.768], [0.068, 0.73], [0.066, 0.62], [0.05, 0.565], [0.02, 0.555]], 24);
  mesh(extrude(head, 0.35, 0.03, 180), paint(PAL.leather, 'satin'), g);
  const outer: P2[] = [[-0.0405, 0.632], [-0.0398, 0.69], [-0.0335, 0.748], [-0.0105, 0.7806], [0.03, 0.7846], [0.0605, 0.7722], [0.0722, 0.735], [0.0712, 0.688]];
  const cx = 0.016, cy = 0.67;
  const inner = outer.map(([x, y]): P2 => { const l = Math.hypot(x - cx, y - cy); return [x - ((x - cx) / l) * 0.0032, y - ((y - cy) / l) * 0.0032]; });
  mesh(extrude([...outer, ...inner.reverse()], 0.27, 0, 60), paint(0xf1efe9, 'matte'), g).castShadow = false;

  // the hard shell on the back
  const shell: P2[] = [[0.052, -0.035], [0.086, -0.03], [SEAT.backThick - 0.002, 0.0], [SEAT.backThick - 0.002, 0.7], [0.09, 0.745], [0.07, 0.766], [0.05, 0.755], [0.056, 0.7], [0.056, 0.0]];
  mesh(extrude(shell, BACK_W + 0.012, 0.012, 38), paint(GREY, 'matte'), g);
  // the seat pocket with a safety card and a magazine in it
  const pocket: P2[] = [[0.097, 0.04], [0.118, 0.046], [0.126, 0.12], [0.122, 0.262], [0.108, 0.27], [0.097, 0.27]];
  mesh(extrude(pocket, 0.33, 0.01, 50), paint(0x2a303f, 'satin'), g).castShadow = false;
  slab(paint(0x596072, 'matte'), g, [0.1215, 0.262, 0], 0.004, 0.012, 0.31).castShadow = false;
  const card = group(g, [0.111, 0.262, 0.075], [0, 0, -3]);
  slab(paint(0xf3f2ec, 'matte'), card, [0, 0, 0], 0.0025, 0.088, 0.118).castShadow = false;
  slab(paint(0xb8362c, 'matte'), card, [0.0004, 0.034, 0], 0.003, 0.02, 0.118).castShadow = false;
  for (let i = 0; i < 3; i++) slab(paint(0x3f5c9a, 'matte'), card, [0.0016, 0.012, -0.036 + i * 0.036], 0.0005, 0.016, 0.024).castShadow = false;
  slab(paint(0x77839a, 'matte'), g, [0.115, 0.25, -0.07], 0.004, 0.095, 0.17).castShadow = false;
  slab(paint(0xe8e6de, 'matte'), g, [0.1172, 0.287, -0.07], 0.0005, 0.012, 0.15).castShadow = false;
  // the latch that holds the tray
  rbox(paint(GREY_DARK, 'satin'), g, [SEAT.backThick + 0.004, 0.588, 0], 0.012, 0.024, 0.034, 0.004).castShadow = false;
  return g;
}

/** Tray table in its own space: origin at the pivot, +X = away from the seat back when down, +Y = its top. */
function trayProto(): THREE.Group {
  const g = new THREE.Group();
  rbox(paint(0xd3d6db, 'satin'), g, [TRAY_X0 + TRAY_D / 2, 0.002, 0], TRAY_D, 0.016, TRAY_W, 0.006);
  // a shallow recess for a cup
  disc(paint(0xc3c6cc, 'satin'), g, [TRAY_X0 + 0.07, 0.0103, 0.115], 0.04, 0.0012, 'y', 0.2, 16).castShadow = false;
  for (const s of [1, -1]) slab(paint(0x6e737c, 'metal'), g, [0.05, 0, s * (TRAY_W / 2 + 0.007)], 0.12, 0.012, 0.01).castShadow = false;
  return g;
}

/** An armrest in its own space: origin at the rear pivot, the pad runs toward -X. */
function armProto(buttons: boolean): THREE.Group {
  const g = new THREE.Group();
  const front = -(SEAT.armLen + ARM_X - SEAT.hingeX);
  mesh(extrude(stadium(front, 0.014, -0.012, 0.028, 4), 0.05, 0.011, 180), paint(PAD, 'satin'), g);
  const beam: P2[] = [[front + 0.07, -0.012], [-0.02, -0.012], [0.012, -0.02], [0.0, -0.052], [-0.05, -0.064], [-0.22, -0.036]];
  mesh(extrude(beam, 0.034, 0.006, 40), paint(GREY, 'matte'), g);
  disc(paint(0x4c515c, 'satin'), g, [0, -0.012, 0], 0.024, 0.054, 'z', 0.22, 14);
  if (buttons) {
    // call button (with a small blue mark) and the recline button, on the side that faces the aisle
    const z = 0.0172;
    disc(paint(0xe3e8f0, 'satin'), g, [CALL_X, BTN_Y, z], 0.0095, 0.004, 'z', 0.3, 12).castShadow = false;
    disc(paint(0x3f7ee8, 'gloss'), g, [CALL_X, BTN_Y, z + 0.0018], 0.0042, 0.002, 'z', 0.3, 8).castShadow = false;
    disc(paint(0xa9adb6, 'metal'), g, [RECL_X, BTN_Y, z], 0.0095, 0.004, 'z', 0.3, 12).castShadow = false;
    disc(paint(0x2a2d34, 'satin'), g, [RECL_X, BTN_Y, z + 0.0018], 0.005, 0.002, 'z', 0.3, 8).castShadow = false;
  }
  return g;
}
/** Buttons on the aisle armrest, in armrest space. */
const CALL_X = 0.05 - ARM_X, RECL_X = 0.12 - ARM_X, BTN_Y = -0.027;

/** What holds three seats together: pan frames, fixed armrests, end panels, beams and legs. Row space. */
function blockProto(): THREE.Group {
  const g = new THREE.Group();
  const alu = paint(PAL.alu, 'metal');
  const frame = paint(GREY_DARK, 'matte');
  for (const [, z] of SEATS) slab(frame, g, [0.022, 0.352, z], 0.44, 0.05, 0.43);
  // fixed armrests between the seats and at the wall, each on a bracket
  const bracket: P2[] = [[0.2, 0.36], [0.31, 0.36], [0.316, 0.6], [0.292, 0.636], [0.24, 0.636], [0.224, 0.6]];
  for (const z of [ARM_Z.cb, ARM_Z.ba, ARM_Z.wall]) {
    const a = armProto(false);
    a.position.set(ARM_X, ARM_Y, z);
    g.add(a);
    const br = mesh(extrude(bracket, 0.03, 0.005, 40), paint(GREY, 'matte'), g);
    br.position.z = z;
  }
  // end panels: a low rail under the cushion (legs can swing over it when the armrest is up)
  // and a post at the rear that carries the armrest
  const shroud: P2[] = [[-0.215, 0.318], [0.29, 0.305], [0.324, 0.36], [0.317, 0.6], [0.293, 0.638], [0.238, 0.638], [0.221, 0.6], [0.212, 0.46], [0.185, 0.402], [-0.19, 0.402], [-0.222, 0.375]];
  for (const z of [ARM_Z.aisle + 0.009, ARM_Z.wall - 0.008]) {
    const s = mesh(extrude(shroud, 0.028, 0.008, 40), paint(0xa4a8b1, 'satin'), g);
    s.position.z = z;
  }
  // beams and legs
  const z0 = SEAT.zA - 0.21, z1 = SEAT.zC + 0.2;
  for (const x of [-0.13, 0.17]) tube(alu, g, [x, 0.33, z0], [x, 0.33, z1], 0.021, 0.021, 8);
  for (const z of [ARM_Z.cb, ARM_Z.ba]) {
    // each leg is a flat aluminium beam: front leg, raked rear leg, a foot rail in the seat track
    const leg = (a: P2, c: P2, w: number): void => {
      const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
      const m = slab(alu, g, [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, z], w, len, 0.03);
      m.rotation.z = Math.atan2(-(c[0] - a[0]), c[1] - a[1]);
    };
    leg([-0.105, 0.012], [-0.13, 0.335], 0.042);
    leg([0.315, 0.012], [0.17, 0.335], 0.042);
    slab(alu, g, [0.105, 0.016, z], 0.5, 0.026, 0.04);
    tube(paint(0x5f646e, 'steel'), g, [-0.19, 0.115, z], [-0.118, 0.17, z], 0.007, 0.007, 6).castShadow = false;
  }
  // the bar that keeps bags under the seat
  tube(paint(0x5f646e, 'steel'), g, [-0.19, 0.115, z0 + 0.02], [-0.19, 0.115, z1 - 0.02], 0.007, 0.007, 6).castShadow = false;
  return g;
}

/* ------------------------------------------------------------------ sleepers */

/**
 * A passenger asleep under a blanket, in seat space (the sleeper faces -X): a round head, and
 * one lofted surface that leaves the head at its widest line and falls over the chest, across
 * the lap and down the shins. `lean` tips the head toward +Z or -Z, `slump` lowers it.
 */
function blanketGeometry(lean: number, slump: number): THREE.BufferGeometry {
  const HEAD_R = 0.11;
  const hx = 0.253, hy = 1.075 - slump;
  // [x, y, half width, depth of the wrap]
  const rings: Array<[number, number, number, number]> = [
    [hx - 0.105, hy, 0.117, 0.105],
    [0.156, 1.0 - slump * 0.8, 0.138, 0.118],
    [0.122, 0.94 - slump * 0.5, 0.2, 0.17],
    [0.075, 0.86, 0.232, 0.21],
    [0.02, 0.75, 0.24, 0.24],
    [-0.06, 0.668, 0.236, 0.24],
    [-0.16, 0.63, 0.224, 0.19],
    [-0.26, 0.61, 0.21, 0.165],
    [-0.335, 0.545, 0.2, 0.15],
    [-0.362, 0.37, 0.19, 0.13],
    [-0.376, 0.15, 0.196, 0.11],
    [-0.395, 0.04, 0.21, 0.09],
  ];
  const path = new THREE.CatmullRomCurve3(rings.map(([x, y, w]) => new THREE.Vector3(x, y, w)), false, 'centripetal');
  const depth = new THREE.CatmullRomCurve3(rings.map(([, , , d], i) => new THREE.Vector3(i, d, 0)), false, 'centripetal');
  const NR = 30, NC = 10;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  let run = 0;
  let prev: THREE.Vector3 | null = null;
  for (let i = 0; i <= NR; i++) {
    const t = i / NR;
    const p = path.getPoint(t);
    const tan = path.getTangent(t);
    const l = Math.hypot(tan.x, tan.y) || 1;
    const nx = tan.y / l, ny = -tan.x / l;                 // outward: forward at the chest, up over the lap
    const d = depth.getPoint(t).y;
    const w = p.z;
    // how much this ring belongs to the head (it leans as one, and is round like it)
    const headness = Math.max(0, Math.min(1, (p.y - (0.93 - slump * 0.5)) / 0.13));
    if (prev) run += Math.hypot(p.x - prev.x, p.y - prev.y);
    prev = p;
    for (let j = 0; j <= NC; j++) {
      const a = (-1 + (2 * j) / NC) * Math.PI / 2;
      // round at the head; a little flatter on top with straight sides further down
      const c = Math.pow(1 - Math.cos(a), 1 - 0.15 * (1 - headness));
      const fold = (0.007 * Math.sin(i * 0.9 + j * 1.3) + 0.004 * Math.sin(i * 2.3 - j * 1.9)) * (1 - headness);
      pos.push(p.x - nx * (d * c - fold), p.y - ny * (d * c - fold), w * Math.sin(a) + lean * headness);
      uv.push(run * 5, (j / NC) * w * 2 * 5);
    }
    if (i > 0) for (let j = 0; j < NC; j++) {
      const a = (i - 1) * (NC + 1) + j, b = a + 1, c = a + NC + 1, e = c + 1;
      idx.push(a, c, b, b, c, e);
    }
  }
  // the head
  const ball = new THREE.SphereGeometry(HEAD_R, 14, 10);
  const bp = ball.getAttribute('position'), bu = ball.getAttribute('uv'), bi = ball.index!;
  const base = pos.length / 3;
  for (let i = 0; i < bp.count; i++) {
    pos.push(hx + bp.getX(i), hy + bp.getY(i) * 1.02, lean + bp.getZ(i) * 1.06);
    uv.push(bu.getX(i) * 3.4, bu.getY(i) * 1.7);
  }
  for (let i = 0; i < bi.count; i++) idx.push(base + bi.getX(i));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Who sleeps where: [row, seat, blanket colour, head lean variant, size, turn]. */
const SLEEPERS: Array<[number, SeatLetter, number, 0 | 1, number, number]> = [
  [10, 'C', 0x7b8498, 1, 1.0, 3],
  [10, 'A', 0x8c7d74, 0, 0.96, -4],
  [11, 'A', 0x768a7e, 1, 0.98, -5],
  [12, 'C', 0x8c788b, 0, 1.03, 2],
  [15, 'A', 0x7e828e, 1, 0.95, -3],
  [16, 'B', 0x748391, 0, 1.0, 4],
  [17, 'C', 0x978672, 1, 1.0, 0],
  [18, 'A', 0x807794, 0, 0.97, -2],
];

/* ------------------------------------------------------------------ build */

export interface Seats {
  setRecline(row: number, k: number): void;
  setTray(row: number, seat: SeatLetter, k: number): void;
  setArmrest(row: number, k: number): void;
  reset(): void;
  /** Called with the tray of 14B: true while it is down far enough for the cup to stand on it. */
  onTray14B: ((down: boolean) => void) | null;
}

interface LiveBack { group: THREE.Group; k: number }
interface LiveTray { group: THREE.Group; k: number; back: LiveBack | null }
interface LiveArm { group: THREE.Group; k: number }

export function buildSeats(b: Build): Seats {
  // one draw call per material and prototype: the hard parts cast the shadows, the cushions do not
  const weave = fabric(PAL.seat, PAL.seatDark, 'seat');
  const proto = (g: THREE.Group, cast: boolean): ReturnType<typeof bakeParts> => { shadows(g, cast, weave); return bakeParts(g); };
  const pan = proto(panProto(), false);
  const back = proto(backProto(), true);
  const tray = proto(trayProto(), false);
  const arm = proto(armProto(true), true);
  const block = proto(blockProto(), true);

  const backs = new Map<number, LiveBack>();
  const trays = new Map<string, LiveTray>();
  const arms = new Map<number, LiveArm>();
  const root = b.live;

  const backM = (row: number, z: number): THREE.Matrix4 => matrix([rowX(row) + SEAT.hingeX, SEAT.hingeY, z], -L);
  const trayLocal = matrix([TRAY_U, TRAY_V, 0], 90);
  const panMs: THREE.Matrix4[] = [], backMs: THREE.Matrix4[] = [], trayMs: THREE.Matrix4[] = [], armMs: THREE.Matrix4[] = [], blockMs: THREE.Matrix4[] = [];

  const liveTray = (parent: THREE.Object3D, key: string, backRef: LiveBack | null): void => {
    const tg = group(parent, [TRAY_U, TRAY_V, 0], [0, 0, 90]);
    tg.name = `tray.${key}`;
    for (const m of copies(tray, tg, `tray.${key}`)) m.castShadow = true;
    trays.set(key, { group: tg, k: 0, back: backRef });
  };

  for (let row: number = ROWS.first; row <= ROWS.last; row++) {
    blockMs.push(matrix([rowX(row), 0, 0]));
    const live = LIVE_ROWS.includes(row);
    for (const [letter, z] of SEATS) {
      panMs.push(matrix([rowX(row), 0, z]));
      b.mark(`seat${row}${letter}`, [rowX(row), SEAT.panY, z]);
      const behind = `${row + 1}${letter}`;
      const hasTray = row < ROWS.last;
      if (live && letter === 'C') {
        const bg = group(root, [rowX(row) + SEAT.hingeX, SEAT.hingeY, z], [0, 0, -L]);
        bg.name = `back.${row}C`;
        copies(back, bg, `back.${row}C`);
        const lb: LiveBack = { group: bg, k: 0 };
        backs.set(row, lb);
        b.mark(`back${row}C`, [0.03, SEAT.backLen, 0], bg);
        liveTray(bg, behind, lb);
      } else {
        backMs.push(backM(row, z));
        if (row === 13 && letter === 'B') {
          // the tray of 14B: movable, on a fixed backrest
          const hold = group(root, [rowX(row) + SEAT.hingeX, SEAT.hingeY, z], [0, 0, -L]);
          liveTray(hold, behind, null);
        } else if (hasTray) trayMs.push(backM(row, z).multiply(trayLocal));
      }
    }
    if (live) {
      const ag = group(root, [rowX(row) + ARM_X, ARM_Y, ARM_Z.aisle]);
      ag.name = `armrest.${row}`;
      copies(arm, ag, `armrest.${row}`);
      arms.set(row, { group: ag, k: 0 });
      if (row === 13) {
        b.mark('call13', [CALL_X, BTN_Y, 0.02], ag);
        b.mark('recline13', [RECL_X, BTN_Y, 0.02], ag);
      }
    } else armMs.push(matrix([rowX(row) + ARM_X, ARM_Y, ARM_Z.aisle]));
  }
  instances(pan, panMs, root, 'seat.pan');
  instances(back, backMs, root, 'seat.back');
  instances(tray, trayMs, root, 'seat.tray');
  instances(arm, armMs, root, 'seat.arm');
  instances(block, blockMs, root, 'seat.block');

  /* ---- sleepers ---- */
  const blanketTex = fabricTexture(0xdcdcdc, 0xc4c4c4, 'blanket');
  const blanket = new THREE.MeshStandardMaterial({ color: 0xffffff, map: blanketTex, roughness: 0.95, metalness: 0, side: THREE.DoubleSide });
  blanket.name = 'set.blanket';
  dimmable(blanket, 'blanket');
  const variants = [blanketGeometry(0.03, 0.0), blanketGeometry(-0.04, 0.025)];
  variants.forEach((geo, v) => {
    scaleUv(geo, 1.6);
    const who = SLEEPERS.filter((s) => s[3] === v);
    const im = new THREE.InstancedMesh(geo, blanket, who.length);
    im.name = `set.sleepers.${v}`;
    const col = new THREE.Color();
    who.forEach(([row, letter, colour, , size, turn], i) => {
      const z = SEATS.find((s) => s[0] === letter)![1];
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(rowX(row), 0, z),
        new THREE.Quaternion().setFromEuler(new THREE.Euler(0, turn * RAD, 0)),
        new THREE.Vector3(1, size, size),
      );
      im.setMatrixAt(i, m);
      im.setColorAt(i, col.set(colour));
    });
    im.castShadow = true;
    im.receiveShadow = true;
    im.userData.keep = true;
    im.computeBoundingSphere();
    root.add(im);
  });
  b.mark('sleeper12', [rowX(12) + 0.1, 0.95, SEAT.zC]);
  // the reader in 17C fell asleep too: the book lies open on the blanket, the lamp is still on
  const book = group(b.S, [rowX(17) - 0.1, 0.66, SEAT.zC + 0.01], [0, 10, 22]);
  for (const s of [1, -1]) {
    const half = group(book, [0, 0, s * 0.002], [s * -14, 0, 0]);
    slab(paint(0x4c6a70, 'matte', true), half, [0, 0.008, s * 0.055], 0.165, 0.004, 0.11).castShadow = false;
    slab(paint(0xece6d6, 'matte', true), half, [0, 0.002, s * 0.054], 0.155, 0.009, 0.1).castShadow = false;
  }

  // small things people brought: a rucksack and a tote under the seats in front of two sleepers,
  // and the reader's shoes, taken off and put neatly next to the seat leg
  const pack = group(b.S, [rowX(11) + 0.03, 0, SEAT.zC - 0.01], [0, 6, 0]);
  rbox(paint(0x3e4654, 'matte', true), pack, [0, 0.15, 0], 0.26, 0.3, 0.3, 0.07, 2);
  rbox(paint(0x333a46, 'matte', true), pack, [-0.12, 0.12, 0], 0.05, 0.17, 0.22, 0.02).castShadow = false;
  slab(paint(0x9aa0aa, 'matte', true), pack, [-0.147, 0.17, 0], 0.003, 0.012, 0.16).castShadow = false;
  const tote = group(b.S, [rowX(16) + 0.02, 0, SEAT.zC + 0.02], [0, -8, 0]);
  rbox(paint(0x8a7a62, 'matte', true), tote, [0, 0.13, 0], 0.3, 0.26, 0.16, 0.03, 2);
  for (const z of [0.05, -0.05]) tube(paint(0x6b5d49, 'matte', true), tote, [-0.08, 0.25, z], [0.08, 0.25, z], 0.008, 0.008, 6).castShadow = false;
  for (const dz of [0, 0.11]) {
    const shoe = group(b.S, [rowX(17) - 0.33, 0, SEAT.zC + 0.07 + dz], [0, dz ? 4 : -3, 0]);
    rbox(paint(0x2a2623, 'satin', true), shoe, [0, 0.035, 0], 0.24, 0.07, 0.085, 0.03, 2);
    rbox(paint(0x15130f, 'matte', true), shoe, [0.05, 0.062, 0], 0.11, 0.02, 0.06, 0.008).castShadow = false;
  }

  /* ---- moving parts ---- */
  const pose = (t: LiveTray): void => {
    const rec = t.back ? t.back.k : 0;
    // stowed: along the backrest. Down: level, whatever the backrest does.
    t.group.rotation.z = (90 + (L + rec * SEAT.recline - 90) * t.k) * RAD;
  };
  const seats: Seats = {
    onTray14B: null,
    setRecline(row, k) {
      const lb = backs.get(row);
      if (!lb) return;
      lb.k = Math.min(1.25, Math.max(-0.15, k));
      lb.group.rotation.z = -(L + lb.k * SEAT.recline) * RAD;
      for (const t of trays.values()) if (t.back === lb) pose(t);
      const a = arms.get(row);
      if (a) seats.setArmrest(row, a.k);
    },
    setTray(row, seat, k) {
      const t = trays.get(`${row}${seat}`);
      if (!t) return;
      t.k = Math.min(1, Math.max(0, k));
      pose(t);
      if (row === 14 && seat === 'B') seats.onTray14B?.(t.k > 0.97);
    },
    setArmrest(row, k) {
      const a = arms.get(row);
      if (!a) return;
      a.k = Math.min(1.1, Math.max(0, k));
      const rec = backs.get(row)?.k ?? 0;
      // up: the pad stands along the backrest
      a.group.rotation.z = -a.k * (90 + L + rec * SEAT.recline) * RAD;
    },
    reset() {
      for (const row of LIVE_ROWS) { seats.setRecline(row, 0); seats.setArmrest(row, 0); }
      for (const key of trays.keys()) seats.setTray(Number(key.slice(0, -1)), key.slice(-1) as SeatLetter, key === '14B' ? 1 : 0);
    },
  };
  seats.reset();

  // where the tray of 14B is when it is down (its top, in the middle)
  const px = rowX(13) + SEAT.hingeX + TRAY_U * Math.cos(L * RAD) + TRAY_V * Math.sin(L * RAD);
  b.mark('tray14B', [px + TRAY_X0 + TRAY_D / 2, SEAT.trayY, SEAT.zB]);
  return seats;
}

/** World x of a point on the tray of 14B (0 = its pivot), for whatever stands on it. */
export const tray14X = (along: number): number => rowX(13) + SEAT.hingeX + TRAY_U * Math.cos(L * RAD) + TRAY_V * Math.sin(L * RAD) + along;
