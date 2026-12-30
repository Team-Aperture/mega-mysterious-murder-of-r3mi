import * as THREE from 'three';
import { blocked, type ClipDef } from '../rig/clip';
import type { BoneDef, Rig } from '../rig/rig';
import { ball, box, capsule, disc, group, haloSprite, lathe, latheSmooth, mesh, noShadow, ring, shellCap, tube, RAD } from '../three/geo';
import { glow, graphite, joint, metal, PAL, rubber, shell } from '../three/materials';
import { Hose, Lag, socket, type CharacterDef, type CharacterParts, type Feature, type Led } from './actor';
import { Optic } from './optic';
import { Tank } from './tank';

/**
 * R-3MI, built from the canon portrait (docs/reference/r3mi_neutral.png):
 * a tall, slender unit with a bone-white egg helmet, ONE green eye, a white chest shield over a
 * ribbed navy waist, graphite limbs, and a tank of green liquid high on his back.
 *
 * Handedness is real here: the big ringed shoulder disc, the ringed elbow and the bright fluid
 * hose belong to his LEFT arm (+X in model space). Exactly three hoses: crown -> junction
 * behind the head -> tank top, and tank bottom -> left elbow.
 *
 * 2.10 m tall. Model space: he faces +Z, his left is +X, feet on y = 0.
 */
const HIP_Y = 0.955;
const HEAD_C: [number, number, number] = [0, 0.225, 0.012]; // head centre above the skull-base pivot

export const R3MI_BONES: BoneDef[] = [
  { name: 'root', at: [0, 0, 0] },
  { name: 'pelvis', parent: 'root', at: [0, HIP_Y, 0] },
  { name: 'waist', parent: 'pelvis', at: [0, 0.055, 0] },
  { name: 'chest', parent: 'waist', at: [0, 0.215, 0] },
  { name: 'neck', parent: 'chest', at: [0, 0.335, 0.005] },
  { name: 'head', parent: 'neck', at: [0, 0.075, 0] },
  { name: 'tank', parent: 'chest', at: [0, 0.445, -0.3], rot: [-11, 0, 0] },
  { name: 'armL', parent: 'chest', at: [0.232, 0.262, 0] },
  { name: 'foreL', parent: 'armL', at: [0, -0.325, 0] },
  { name: 'handL', parent: 'foreL', at: [0, -0.345, 0] },
  { name: 'fingersL', parent: 'handL', at: [0, -0.108, 0.004] },
  { name: 'armR', parent: 'chest', at: [-0.232, 0.262, 0] },
  { name: 'foreR', parent: 'armR', at: [0, -0.325, 0] },
  { name: 'handR', parent: 'foreR', at: [0, -0.345, 0] },
  { name: 'fingersR', parent: 'handR', at: [0, -0.108, 0.004] },
  { name: 'legL', parent: 'pelvis', at: [0.105, -0.005, 0] },
  { name: 'shinL', parent: 'legL', at: [0, -0.44, 0] },
  { name: 'footL', parent: 'shinL', at: [0, -0.415, 0] },
  { name: 'legR', parent: 'pelvis', at: [-0.105, -0.005, 0] },
  { name: 'shinR', parent: 'legR', at: [0, -0.44, 0] },
  { name: 'footR', parent: 'shinR', at: [0, -0.415, 0] },
];

function build(rig: Rig): CharacterParts {
  const white = shell(PAL.shell);
  const dark = graphite(PAL.limb);
  const darkHi = graphite(PAL.limbHi);
  const black = joint();
  const navy = metal(PAL.navy, 0.42);
  const leds: Record<string, Led> = {};
  const features: Feature[] = [];
  const anchors: Record<string, THREE.Object3D> = {};
  const led = (name: string, intensity = 3.2): THREE.MeshStandardMaterial => {
    const m = glow(PAL.r3Accent, intensity);
    leds[name] = { mat: m, base: intensity };
    return m;
  };

  /* ---------------------------------------------------------------- pelvis and waist */
  const pelvis = rig.bone('pelvis');
  ball(dark, pelvis, [0, 0.0, 0], 0.122, 0.086, 0.104);
  // bone-white hip caps that flow into the thigh plates
  for (const s of [1, -1]) {
    const cap = ball(white, pelvis, [s * 0.128, -0.006, 0.006], 0.058, 0.094, 0.092);
    cap.rotation.z = s * 10 * RAD;
    disc(black, pelvis, [s * 0.105, -0.005, 0], 0.066, 0.078, 'x');
  }
  // codpiece plate
  box(darkHi, pelvis, [0, -0.05, 0.062], 0.09, 0.085, 0.055, 0.022);

  const waist = rig.bone('waist');
  // a dark core with five navy ribs
  tube(black, waist, [0, -0.02, 0], [0, 0.2, 0], 0.062, 0.068);
  for (let i = 0; i < 5; i++) {
    const y = 0.012 + i * 0.04;
    const r = 0.078 + i * 0.004;
    const rib = mesh(new THREE.TorusGeometry(r, 0.016, 10, 36), navy, waist, [0, y, 0]);
    rib.rotation.x = Math.PI / 2;
    rib.scale.set(1.12, 0.86, 1); // wider than deep
  }

  /* ---------------------------------------------------------------- chest */
  const chest = rig.bone('chest');
  // the shield: a lathed vase, flattened front to back, shoulders wide, tapering to the waist
  const shield = latheSmooth(white, chest, [
    [0.0, -0.04], [0.074, -0.034], [0.098, 0.0], [0.124, 0.07], [0.158, 0.16], [0.186, 0.235],
    [0.19, 0.288], [0.162, 0.335], [0.108, 0.358], [0.055, 0.366], [0.0, 0.368],
  ], 44, 40);
  shield.scale.set(1.1, 1, 0.7);
  // dark flanks under the arms (the shield does not wrap all the way round)
  for (const s of [1, -1]) {
    const flank = ball(dark, chest, [s * 0.14, 0.118, -0.012], 0.058, 0.12, 0.086);
    flank.rotation.z = -s * 12 * RAD;
    // rim light strip on the flank
  }
  // centre seam
  box(black, chest, [0, 0.175, 0.106], 0.004, 0.3, 0.03, 0.001);
  // the U-shaped neckline with its dark collar
  const collar = lathe(black, chest, [[0.0, 0.33], [0.062, 0.335], [0.074, 0.352], [0.066, 0.372], [0.0, 0.376]], 28);
  collar.scale.set(1, 1, 0.9);
  // chest slot light: two lit cells in a dark slot, low on the chest, in front of the seam
  const slot = box(black, chest, [0, 0.062, 0.074], 0.034, 0.076, 0.03, 0.008);
  slot.rotation.x = 11 * RAD;
  const cellA = box(led('chest', 2.6), chest, [0, 0.078, 0.0865], 0.019, 0.024, 0.012, 0.004);
  const cellB = box(leds.chest.mat, chest, [0, 0.047, 0.0812], 0.019, 0.024, 0.012, 0.004);
  cellA.rotation.x = cellB.rotation.x = 11 * RAD;
  noShadow(cellA);
  noShadow(cellB);
  // the plate below the slot that reaches down to the waist
  const belly = box(darkHi, chest, [0, -0.012, 0.058], 0.06, 0.075, 0.035, 0.012);
  belly.rotation.x = 16 * RAD;
  // shoulder sockets
  for (const s of [1, -1]) disc(black, chest, [s * 0.2, 0.262, 0], 0.07, 0.05, 'x');
  // back plate and the mast that carries the tank
  box(dark, chest, [0, 0.2, -0.118], 0.16, 0.22, 0.05, 0.02);
  tube(black, chest, [0, 0.27, -0.13], [0, 0.4, -0.215], 0.022, 0.02);
  box(black, chest, [0, 0.4, -0.215], 0.07, 0.085, 0.07, 0.014);

  /* ---------------------------------------------------------------- neck and head */
  const neck = rig.bone('neck');
  tube(black, neck, [0, -0.02, 0], [0, 0.085, 0], 0.036, 0.032);
  for (let i = 0; i < 3; i++) ring(dark, neck, [0, 0.005 + i * 0.026, 0], 0.037, 0.009, 'y');

  const head = rig.bone('head');
  const hc = group(head, HEAD_C);
  // the egg: slightly taller than deep, a touch narrower than deep
  const egg = latheSmooth(white, hc, [
    [0.0, -0.228], [0.075, -0.218], [0.132, -0.168], [0.166, -0.085], [0.178, 0.01], [0.168, 0.1],
    [0.136, 0.172], [0.085, 0.218], [0.035, 0.234], [0.0, 0.237],
  ], 48, 44);
  egg.scale.set(0.93, 1, 1.02);
  // graphite panel on the back quarter of the head
  const back = shellCap(dark, hc, 0.1825, 180 - 72, 144, 34, 96);
  back.scale.set(0.93, 1.22, 1.02);
  back.rotation.y = Math.PI / 2; // sphere phi starts at +X; turn it so the patch sits at -Z
  // centre seam over the crown (a thin ring in the YZ plane)
  const seam = mesh(new THREE.TorusGeometry(0.1795, 0.0028, 6, 64, Math.PI * 1.22), black, hc);
  // the torus arc starts at +X and runs counter-clockwise in its XY plane; stand it up in the
  // YZ plane so that it starts above the eye, runs over the crown and ends under the back
  seam.rotation.set(0, -Math.PI / 2, 0);
  seam.rotateZ(42 * RAD);
  seam.scale.set(1.02, 1.3, 1);
  noShadow(seam);
  // the eye: a deep black bezel with the optic inside
  const eyeY = -0.03, eyeZ = 0.172; // far enough forward that the egg does not poke through the glass
  const bezel = disc(black, hc, [0, eyeY, eyeZ - 0.004], 0.09, 0.05, 'z', 0.35, 40);
  bezel.name = 'bezel';
  ring(black, hc, [0, eyeY, eyeZ + 0.02], 0.08, 0.011, 'z');
  const optic = new Optic({ radius: 0.071, color: PAL.r3Eye, arc: 1, ringWidth: 0.08, travel: 0.2, light: 0.3 });
  optic.group.position.set(0, eyeY, eyeZ + 0.0225);
  hc.add(optic.group);
  const eyeAnchor = group(hc, [0, eyeY, eyeZ + 0.03]);
  anchors.eye = eyeAnchor;
  anchors.headTop = group(hc, [0, 0.24, 0]);
  // crown port (where the first hose plugs in), tilted back
  const port = group(hc, [0, 0.214, -0.07], [-22, 0, 0]);
  disc(black, port, [0, 0.008, 0], 0.03, 0.026, 'y', 0.3);
  disc(dark, port, [0, 0.026, 0], 0.022, 0.02, 'y', 0.3);
  // small vent slots on the side panel
  for (const s of [1, -1]) for (let i = 0; i < 3; i++) {
    const v = box(black, hc, [s * 0.158, -0.02 + i * 0.03, -0.075], 0.006, 0.012, 0.05, 0.002);
    v.rotation.y = -s * 24 * RAD;
  }

  /* ---------------------------------------------------------------- arms */
  for (const s of [1, -1] as const) {
    const L = s === 1;
    const side = L ? 'L' : 'R';
    const arm = rig.bone(`arm${side}`);
    const fore = rig.bone(`fore${side}`);
    const hand = rig.bone(`hand${side}`);
    const fingers = rig.bone(`fingers${side}`);
    // shoulder: his left carries the big stepped disc with the green ring; the right is plain
    if (L) {
      disc(black, arm, [0.012, 0, 0], 0.088, 0.064, 'x', 0.3, 36);
      disc(black, arm, [0.052, 0, 0], 0.064, 0.03, 'x', 0.35, 36);
      disc(darkHi, arm, [0.071, 0, 0], 0.036, 0.014, 'x', 0.3);
      const r = ring(led('shoulder', 2.4), arm, [0.069, 0, 0], 0.05, 0.0075, 'x');
      const halo = haloSprite(PAL.r3Accent, 0.22, 0.16);
      halo.position.set(0.085, 0, 0);
      arm.add(halo);
      leds.shoulder.halo = halo;
      leds.shoulder.haloBase = 0.16;
      r.name = 'shoulder ring';
      // the white cowl of the chest plate arcs over this disc
      const cowl = shellCap(white, chest, 0.102, 20, 140, 8, 62, [0.222, 0.268, 0]);
      cowl.rotation.set(0, 0, -Math.PI / 2 + 0.25);
      cowl.scale.set(1, 1, 1.02);
    } else {
      disc(black, arm, [-0.008, 0, 0], 0.068, 0.056, 'x', 0.3, 32);
      disc(darkHi, arm, [-0.04, 0, 0], 0.04, 0.014, 'x', 0.3);
    }
    // upper arm
    tube(dark, arm, [0, -0.03, 0], [0, -0.3, 0], 0.044, 0.04);
    ring(black, arm, [0, -0.085, 0], 0.045, 0.009, 'y');
    ring(black, arm, [0, -0.25, 0], 0.042, 0.009, 'y');
    tube(darkHi, arm, [0, -0.11, 0], [0, -0.225, 0], 0.0465, 0.0445);
    // elbow: ringed on the left
    disc(black, fore, [0, 0, 0], 0.056, L ? 0.098 : 0.09, 'x', 0.3, 30);
    if (L) {
      disc(darkHi, fore, [0.052, 0, 0], 0.028, 0.01, 'x', 0.3);
      ring(led('elbow', 2.3), fore, [0.05, 0, 0], 0.04, 0.0065, 'x');
      const halo = haloSprite(PAL.r3Accent, 0.15, 0.14);
      halo.position.set(0.064, 0, 0);
      fore.add(halo);
      leds.elbow.halo = halo;
      leds.elbow.haloBase = 0.14;
      // socket for the fluid hose, on the back of the elbow
      const sock = group(fore, [0.004, 0.0, -0.052], [90, 0, 0]);
      disc(black, sock, [0, -0.008, 0], 0.03, 0.026, 'y', 0.3);
      anchors.elbowSocket = sock;
    } else {
      disc(darkHi, fore, [-0.047, 0, 0], 0.028, 0.01, 'x', 0.3);
    }
    // forearm with its cuff
    tube(dark, fore, [0, -0.04, 0], [0, -0.31, 0], 0.042, 0.035);
    tube(darkHi, fore, [0, -0.235, 0], [0, -0.3, 0], 0.041, 0.039);
    ring(black, fore, [0, -0.228, 0], 0.041, 0.007, 'y');
    disc(black, hand, [0, 0, 0], 0.033, 0.062, 'x', 0.3);
    // hand: a dark palm with a dorsal plate, four long fingers and a thumb
    box(black, hand, [0, -0.058, 0], 0.084, 0.098, 0.036, 0.014);
    box(darkHi, hand, [0, -0.056, -0.017], 0.064, 0.07, 0.012, 0.005);
    const fm = rubber(0x16141a);
    for (let i = 0; i < 4; i++) {
      const fx = -0.0315 + i * 0.021;
      const len = [0.088, 0.1, 0.095, 0.078][i];
      const f = group(fingers, [fx, 0, 0], [-14, 0, 0]);
      capsule(fm, f, [0, 0, 0], [0, -len * 0.55, 0], 0.0102);
      disc(black, f, [0, 0, 0], 0.0122, 0.02, 'x', 0.2, 12);
      const f2 = group(f, [0, -len * 0.55, 0], [-22, 0, 0]);
      capsule(fm, f2, [0, 0, 0], [0, -len * 0.5, 0], 0.0094);
      disc(black, f2, [0, 0, 0], 0.011, 0.019, 'x', 0.2, 12);
    }
    const th = group(hand, [s * 0.044, -0.034, 0.014], [-30, 0, s * 38]);
    capsule(fm, th, [0, 0, 0], [0, -0.054, 0], 0.0115);
    const th2 = group(th, [0, -0.054, 0], [-18, 0, -s * 14]);
    capsule(fm, th2, [0, 0, 0], [0, -0.042, 0], 0.0102);
    anchors[`palm${side}`] = group(hand, [0, -0.085, 0.035]);
  }

  /* ---------------------------------------------------------------- legs */
  for (const s of [1, -1] as const) {
    const side = s === 1 ? 'L' : 'R';
    const leg = rig.bone(`leg${side}`);
    const shin = rig.bone(`shin${side}`);
    const foot = rig.bone(`foot${side}`);
    // thigh: graphite behind, a long bone-white plate in front that tapers to the knee
    tube(dark, leg, [0, -0.03, -0.022], [0, -0.41, -0.012], 0.058, 0.046);
    const plateT = latheSmooth(white, leg, [[0.0, -0.38], [0.03, -0.375], [0.049, -0.345], [0.06, -0.26], [0.07, -0.14], [0.071, -0.04], [0.05, 0.02], [0.0, 0.03]], 28, 24, [s * 0.004, 0, 0.016]);
    plateT.scale.set(1, 1, 0.8);
    // knee
    disc(black, shin, [0, 0, 0], 0.064, 0.11, 'x', 0.3, 32);
    disc(darkHi, shin, [s * 0.057, 0, 0], 0.034, 0.012, 'x', 0.3);
    disc(darkHi, shin, [-s * 0.057, 0, 0], 0.034, 0.012, 'x', 0.3);
    // shin with a lighter front greave
    tube(dark, shin, [0, -0.045, 0], [0, -0.39, 0], 0.052, 0.042);
    const greave = capsule(darkHi, shin, [0, -0.1, 0.02], [0, -0.32, 0.016], 0.042);
    greave.scale.z = 0.72;
    ring(black, shin, [0, -0.365, 0], 0.045, 0.009, 'y');
    // ankle and boot
    disc(black, foot, [0, 0, 0], 0.05, 0.098, 'x', 0.3);
    const boot = box(dark, foot, [0, -0.05, 0.05], 0.13, 0.098, 0.3, 0.032, 4);
    boot.name = 'boot';
    const toe = box(darkHi, foot, [0, -0.034, 0.132], 0.116, 0.06, 0.13, 0.026); // toe cap
    toe.rotation.x = 10 * RAD;
    box(rubber(), foot, [0, -0.092, 0.05], 0.136, 0.022, 0.306, 0.01); // sole
    box(black, foot, [0, -0.04, -0.092], 0.104, 0.078, 0.034, 0.014); // heel block
  }

  /* ---------------------------------------------------------------- tank and hoses */
  const tankBone = rig.bone('tank');
  const tank = new Tank({ radius: 0.082, height: 0.4, color: 0x2fd565, level: 0.6 });
  tank.glow = 0.82;
  tankBone.add(tank.group);
  // sockets on the tank: top (hose from the junction) and bottom-back (the fluid hose)
  const topSock = group(tankBone, [0, 0.205, 0]);
  disc(black, topSock, [0, 0.012, 0], 0.03, 0.03, 'y', 0.3);
  const botSock = group(tankBone, [0.02, -0.205, -0.03]);
  disc(black, botSock, [0, -0.01, 0], 0.026, 0.026, 'y', 0.3);
  // the junction ("hub") behind the head, on a bracket from the tank mount
  const hub = group(chest, [0, 0.7, -0.222]);
  ball(black, hub, [0, 0, 0], 0.034);
  disc(dark, hub, [0, 0.012, -0.004], 0.026, 0.05, 'y', 0.3);
  tube(black, chest, [0, 0.44, -0.215], [0, 0.69, -0.222], 0.012);
  const hoseMat = new THREE.MeshStandardMaterial({ color: 0x5f7a26, roughness: 0.48, metalness: 0.2 });
  const root = rig.root;
  // 1: crown port -> hub, a round hoop over the back of the head
  features.push(new Hose(root, socket(port, [0, 0.036, 0], [0, 0.24, 0.02]), socket(hub, [0, 0.03, -0.004], [0, 0.36, -0.05]), hoseMat,
    { radius: 0.027, ribs: 12, ribDepth: 0.24, sides: 12 }, { points: 9, stiffness: 420, zeta: 0.4 }));
  // 2: hub -> tank top, a second hoop
  features.push(new Hose(root, socket(hub, [0, 0.0, -0.03], [0, 0.3, -0.2]), socket(topSock, [0, 0.03, 0], [0, 0.34, 0.05]), hoseMat,
    { radius: 0.027, ribs: 13, ribDepth: 0.24, sides: 12 }, { points: 9, stiffness: 520, zeta: 0.4 }));
  // 3: the fluid hose, tank bottom -> the back of the left elbow; it bows out behind the upper arm
  const fluidMat = new THREE.MeshStandardMaterial({ color: 0x1f6f38, emissive: PAL.r3Fluid, emissiveIntensity: 0.85, roughness: 0.35 });
  leds.fluidHose = { mat: fluidMat, base: 0.85 };
  features.push(new Hose(root, socket(botSock, [0, -0.024, 0], [0.12, -0.2, -0.12]), socket(anchors.elbowSocket, [0, -0.024, 0], [0.04, -0.3, 0.02]), fluidMat,
    { radius: 0.024, ribs: 26, ribDepth: 0.14, sides: 12 }, { points: 11, stiffness: 300, zeta: 0.36 }));

  // the head sits on a thin neck: let it lag a little
  features.push(new Lag(head, [0, 0.3, 0], { freq: 3.2, zeta: 0.55, limit: 5 }));

  anchors.tankCap = group(tankBone, [0, 0.215, 0.03]);
  anchors.chest = group(chest, [0, 0.18, 0.12]);
  return { optic, tank, features, leds, anchors };
}

/* ------------------------------------------------------------------ clips */

/** A slight stoop: he never quite stands at full height indoors. */
const STOOP = { 'chest.rx': 5, 'neck.rx': 4, 'head.rx': 3, 'armL.rz': 7, 'armR.rz': -7, 'foreL.rx': -8, 'foreR.rx': -8, 'fingersL.rx': -18, 'fingersR.rx': -18 };

const CLIPS: ClipDef[] = [
  blocked('idle', 4.2, [
    [0, { ...STOOP, 'pelvis.y': 0 }, 'sineInOut'],
    [2.1, { ...STOOP, 'pelvis.y': -0.008, 'chest.rx': 6.2, 'head.rx': 2.2, 'armL.rz': 8, 'armR.rz': -8, 'foreL.rx': -10, 'foreR.rx': -10 }, 'sineInOut'],
    [4.2, { ...STOOP, 'pelvis.y': 0 }],
  ], { loop: true }),
  blocked('tpose', 1, [[0, {}], [1, {}]], { loop: true }),
];

export const R3MI: CharacterDef = {
  id: 'r3mi',
  name: 'R-3MI',
  height: 2.1,
  eyeHeight: 1.86,
  bones: R3MI_BONES,
  limbs: [
    { name: 'legL', upper: 'legL', lower: 'shinL', end: 'footL', pole: [0.04, 0, 1] },
    { name: 'legR', upper: 'legR', lower: 'shinR', end: 'footR', pole: [-0.04, 0, 1] },
    { name: 'armL', upper: 'armL', lower: 'foreL', end: 'handL', pole: [0.35, 0, -1] },
    { name: 'armR', upper: 'armR', lower: 'foreR', end: 'handR', pole: [-0.35, 0, -1] },
  ],
  ikSpaces: ['chest', 'head', 'tank'],
  gait: {
    stride: 1.22, speed: 1.0, halfWidth: 0.14, lift: 0.13, duty: 0.6,
    bob: 0.034, sway: 0.022, hipTwist: 7, chestTwist: 6, lean: 4, armSwing: 19, elbowBend: 12, roll: 2.2, footRoll: 20,
    bones: { pelvis: 'pelvis', chest: 'chest', armL: 'armL', armR: 'armR', foreL: 'foreL', foreR: 'foreR', head: 'head' },
  },
  look: { from: 'head', bones: [['head', 0.72, 0.7], ['neck', 0.1, 0.1], ['chest', 0.12, 0.08]], maxYaw: 80, maxPitch: 38 },
  clips: CLIPS,
  build,
  footprint: 0.3,
};
