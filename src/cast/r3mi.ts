import * as THREE from 'three';
import { blocked, type ClipDef } from '../rig/clip';
import type { BoneDef, Rig } from '../rig/rig';
import { ball, box, capsule, disc, group, haloSprite, lathe, latheSmooth, mesh, noShadow, ring, shellCap, tube, RAD } from '../three/geo';
import { drawTexture, glow, graphite, joint, metal, PAL, rubber, shell } from '../three/materials';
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
  { name: 'tank', parent: 'chest', at: [0, 0.445, -0.335], rot: [-11, 0, 0] },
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
  tube(black, chest, [0, 0.27, -0.13], [0, 0.4, -0.235], 0.022, 0.02);
  box(black, chest, [0, 0.4, -0.24], 0.07, 0.085, 0.08, 0.014);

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
  const optic = new Optic({ radius: 0.071, color: PAL.r3Eye, arc: 1, ringWidth: 0.08, travel: 0.2, light: 0.13 });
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
    { radius: 0.027, ribs: 24, ribDepth: 0.2, sides: 12 }, { points: 9, stiffness: 420, zeta: 0.4 }));
  // 2: hub -> tank top, a second hoop
  features.push(new Hose(root, socket(hub, [0, 0.0, -0.03], [0, 0.2, 0.0]), socket(topSock, [0, 0.03, 0], [0, 0.22, -0.02]), hoseMat,
    { radius: 0.027, ribs: 26, ribDepth: 0.2, sides: 12 }, { points: 9, stiffness: 520, zeta: 0.4 }));
  // 3: the fluid hose, tank bottom -> the back of the left elbow; it bows out behind the upper arm
  const fluidMat = new THREE.MeshStandardMaterial({ color: 0x1f6f38, emissive: PAL.r3Fluid, emissiveIntensity: 0.85, roughness: 0.35 });
  leds.fluidHose = { mat: fluidMat, base: 0.85 };
  features.push(new Hose(root, socket(botSock, [0, -0.024, 0], [0.12, -0.2, -0.12]), socket(anchors.elbowSocket, [0, -0.024, 0], [0.04, -0.3, 0.02]), fluidMat,
    { radius: 0.024, ribs: 40, ribDepth: 0.12, sides: 10 }, { points: 11, stiffness: 300, zeta: 0.36 }));

  // the head sits on a thin neck: let it lag a little
  features.push(new Lag(head, [0, 0.3, 0], { freq: 3.2, zeta: 0.55, limit: 5 }));

  // the filler cap the tablets go in through
  disc(dark, tankBone, [0, 0.212, 0.045], 0.022, 0.014, 'y', 0.3);
  disc(black, tankBone, [0, 0.222, 0.045], 0.012, 0.008, 'y', 0.3);
  anchors.tankCap = group(tankBone, [0, 0.215, 0.045]);
  anchors.chest = group(chest, [0, 0.18, 0.12]);

  // the tin of tablets (with the sticker he put on it), held between thumb and fingers of the right hand
  const tin = group(rig.bone('handR'), [0, -0.1, 0.05], [-90, 0, 0]);
  disc(metal(0x9aa0aa, 0.3), tin, [0, 0, 0], 0.034, 0.018, 'y', 0.25, 28);
  // the sticker is on both faces: whichever way he turns it, the audience can read it
  const sticker = new THREE.MeshStandardMaterial({ map: tinLabel(), roughness: 0.8 });
  for (const s of [1, -1]) {
    const label = mesh(new THREE.CircleGeometry(0.028, 28), sticker, tin, [0, s * 0.0096, 0], [-90 * s, 0, 0]);
    label.castShadow = false;
  }
  return { optic, tank, features, leds, anchors, props: { tin } };
}

/** The sticker on the tin: „PFEFFERMINZ", in his own block capitals. */
function tinLabel(): THREE.CanvasTexture {
  return drawTexture(256, 256, (c, w, h) => {
    c.fillStyle = '#f4f1e6';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#2f7d4c';
    c.fillRect(0, h * 0.2, w, 10);
    c.fillRect(0, h * 0.76, w, 10);
    c.fillStyle = '#1f2a22';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = '900 34px Nunito, sans-serif';
    c.fillText('PFEFFER-', w / 2, h * 0.42);
    c.fillText('MINZ', w / 2, h * 0.6);
  });
}

/* ------------------------------------------------------------------ clips */

/** A slight stoop: he never quite stands at full height indoors. */
const STOOP = { 'chest.rx': 5, 'neck.rx': 4, 'head.rx': 3, 'armL.rz': 7, 'armR.rz': -7, 'foreL.rx': -8, 'foreR.rx': -8, 'fingersL.rx': -18, 'fingersR.rx': -18 };

/** Seated on an airline cushion: how far the pelvis comes down from standing. */
const SIT_Y = -0.385;
/** Everything dark (the tablets switch off every light he has). */
const DARK = { '@eye.dim': 0, '@led.chest': 0, '@led.shoulder': 0, '@led.elbow': 0, '@led.fluidHose': 0.3 };
/** The cap of his tank, in chest space (where a hand has to go to drop something in). */
const CAP: [number, number, number] = [0.0, 0.715, -0.335];
/** Where his right hand holds the tin, in chest space. */
const TIN: [number, number, number] = [-0.2, 0.15, 0.24];
const armGoal = (side: 'L' | 'R', p: [number, number, number], space = 1, w = 1): Record<string, number> => ({
  [`@ik.arm${side}`]: w, [`@arm${side}.x`]: p[0], [`@arm${side}.y`]: p[1], [`@arm${side}.z`]: p[2], [`@arm${side}.space`]: space,
});

// seated, facing the front, perched on the front edge because the tank is in the way
const SIT_JAM = {
  'pelvis.y': SIT_Y, 'pelvis.z': 0.11, 'chest.rx': 13, 'neck.rx': -4, 'head.rx': -8,
  '@footL.z': 0.4, '@footR.z': 0.37, '@footL.x': 0.02, '@footR.x': -0.02,
  ...armGoal('L', [0.15, 0.665, 0.5], 0), ...armGoal('R', [-0.15, 0.665, 0.47], 0), 'handL.rx': -62, 'handR.rx': -62, 'fingersL.rx': -30, 'fingersR.rx': -30,
};
// knees up to the chin, feet on the edge of the cushion
const SIT_KNEES = {
  'pelvis.y': SIT_Y, 'pelvis.z': 0.02, 'chest.rx': 22, 'neck.rx': -6, 'head.rx': -14,
  '@footL.y': 0.48, '@footR.y': 0.48, '@footL.z': 0.27, '@footR.z': 0.27, '@footL.x': -0.03, '@footR.x': 0.03, '@footL.rx': 14, '@footR.rx': 14,
  ...armGoal('L', [0.1, 0.83, 0.43], 0), ...armGoal('R', [-0.1, 0.83, 0.43], 0), 'handL.rx': -40, 'handR.rx': -40, 'handL.rz': -50, 'handR.rz': 50, 'fingersL.rx': -40, 'fingersR.rx': -40,
};
// sideways on the seat, legs out in the aisle, left arm over the backrest
const SIT_SIDE = {
  'pelvis.y': SIT_Y, 'pelvis.z': -0.02, 'pelvis.rx': -4, 'chest.rx': 4, 'chest.rz': -4, 'neck.rx': 2, 'head.rx': 2,
  '@footL.z': 0.7, '@footL.x': 0.02, '@footL.rx': -8, '@footR.z': 0.5, '@footR.x': -0.02,
  ...armGoal('L', [0.19, 0.69, 0.4], 0), 'handL.rx': -8, 'fingersL.rx': -24,
  ...armGoal('R', [-0.19, 0.69, 0.33], 0), 'handR.rx': -8, 'fingersR.rx': -22,
};
/** Seated sideways with the tin held up in the right hand, the label toward the aisle. */
const HOLD_TIN = { ...SIT_SIDE, 'chest.ry': 8, ...armGoal('R', TIN), 'handR.rx': 80, 'handR.ry': 180, 'fingersR.rx': -22 };
/** The way of the left hand from the tin to the tank (chest space): over the tin, low across the lap, out past the side, up, over the shoulder, above the cap. */
const PICK: [number, number, number] = [TIN[0] + 0.03, TIN[1] + 0.06, TIN[2] - 0.02];
const LOW: [number, number, number] = [0.22, -0.06, 0.26];
const OUT: [number, number, number] = [0.52, 0.1, 0.12];
const SIDE: [number, number, number] = [0.56, 0.52, 0.02];
const OVER: [number, number, number] = [0.22, 0.84, -0.1];
const DROP: [number, number, number] = [CAP[0] + 0.02, CAP[1] + 0.05, CAP[2] + 0.02];
// asleep: slumped against the backrest, head tipped onto it, everything slack
const SLEEP = {
  ...SIT_SIDE, 'pelvis.z': 0.02, 'chest.rx': 9, 'chest.rz': -13, 'chest.ry': 6, 'neck.rx': 8, 'neck.rz': -8, 'head.rx': 16, 'head.rz': -18, 'head.ry': 10,
  ...armGoal('L', [0.22, 0.66, 0.34], 0), 'handL.rx': 8, 'fingersL.rx': -8,
  ...armGoal('R', [-0.2, 0.67, 0.3], 0), 'handR.rx': 6, 'fingersR.rx': -6,
  '@footL.z': 0.74, '@footL.rx': -16, '@footR.z': 0.56, '@footR.rx': -6,
};

const CLIPS: ClipDef[] = [
  blocked('idle', 4.2, [
    [0, { ...STOOP, 'pelvis.y': 0 }, 'sineInOut'],
    [2.1, { ...STOOP, 'pelvis.y': -0.008, 'chest.rx': 6.2, 'head.rx': 2.2, 'armL.rz': 8, 'armR.rz': -8, 'foreL.rx': -10, 'foreR.rx': -10 }, 'sineInOut'],
    [4.2, { ...STOOP, 'pelvis.y': 0 }],
  ], { loop: true }),
  blocked('tpose', 1, [[0, {}], [1, {}]], { loop: true }),

  // a spoken accent, played additively on top of whatever he is doing
  blocked('talk', 0.9, [
    [0, { 'head.rx': 0, 'head.rz': 0, 'chest.rx': 0, 'armR.rx': 0, 'foreR.rx': 0 }, 'sineOut'],
    [0.22, { 'head.rx': -5, 'head.rz': 4, 'chest.rx': -1.5, 'armR.rx': -9, 'foreR.rx': -16 }, 'sineInOut'],
    [0.5, { 'head.rx': 3, 'head.rz': -2, 'chest.rx': 1, 'armR.rx': -5, 'foreR.rx': -8 }, 'sineInOut'],
    [0.9, { 'head.rx': 0, 'head.rz': 0, 'chest.rx': 0, 'armR.rx': 0, 'foreR.rx': 0 }],
  ]),
  // „Hiii!": the big wave
  blocked('wave', 1.9, [
    [0, { ...STOOP }, 'backOut'],
    [0.32, { ...STOOP, 'pelvis.y': 0.02, 'chest.rx': -3, 'chest.rz': 4, 'head.rx': -8, 'head.rz': 8, 'armR.rz': -152, 'armR.rx': -14, 'foreR.rx': -18, 'foreR.rz': 22, 'fingersR.rx': 4, 'armL.rz': 22, 'foreL.rx': -28 }, 'sineInOut'],
    [0.56, { 'foreR.rz': -26, 'head.rz': 4 }, 'sineInOut'],
    [0.8, { 'foreR.rz': 24, 'head.rz': 8 }, 'sineInOut'],
    [1.04, { 'foreR.rz': -24, 'head.rz': 5 }, 'sineInOut'],
    [1.28, { 'foreR.rz': 16, 'head.rz': 6, 'pelvis.y': 0.02, 'chest.rx': -3, 'chest.rz': 4, 'head.rx': -8, 'armR.rz': -152, 'armR.rx': -14, 'foreR.rx': -18, 'fingersR.rx': 4, 'armL.rz': 22, 'foreL.rx': -28 }, 'sineInOut'],
    [1.9, { ...STOOP, 'pelvis.y': 0, 'head.rz': 0, 'chest.rz': 0, 'armR.rx': 0, 'foreR.rz': 0 }],
  ]),
  // nervous: fingertips tapping together in front of the chest
  blocked('fidget', 1.2, [
    [0, { ...STOOP, 'chest.rx': 8, 'head.rx': 6, ...armGoal('L', [0.05, 0.03, 0.27]), ...armGoal('R', [-0.05, 0.03, 0.27]), 'handL.rz': -30, 'handR.rz': 30, 'fingersL.rx': -32, 'fingersR.rx': -32 }, 'sineInOut'],
    [0.3, { ...armGoal('L', [0.018, 0.03, 0.27]), ...armGoal('R', [-0.018, 0.03, 0.27]) }, 'sineInOut'],
    [0.6, { ...armGoal('L', [0.05, 0.035, 0.27]), ...armGoal('R', [-0.05, 0.035, 0.27]) }, 'sineInOut'],
    [0.9, { ...armGoal('L', [0.018, 0.03, 0.27]), ...armGoal('R', [-0.018, 0.03, 0.27]) }, 'sineInOut'],
    [1.2, { ...armGoal('L', [0.05, 0.03, 0.27]), ...armGoal('R', [-0.05, 0.03, 0.27]) }],
  ], { loop: true }),
  // proud and loud: „Ich LIEBE Fliegen."
  blocked('boast', 1.6, [
    [0, { ...STOOP }, 'backOut'],
    [0.35, { 'chest.rx': -6, 'neck.rx': -4, 'head.rx': -8, 'armL.rz': 58, 'armR.rz': -58, 'armL.rx': -20, 'armR.rx': -20, 'foreL.rx': -40, 'foreR.rx': -40, 'fingersL.rx': 2, 'fingersR.rx': 2, 'pelvis.y': 0.015 }, 'sineInOut'],
    [1.1, { 'chest.rx': -5, 'head.rx': -6, 'armL.rz': 54, 'armR.rz': -54, 'armL.rx': -20, 'armR.rx': -20, 'foreL.rx': -44, 'foreR.rx': -44, 'pelvis.y': 0.01 }, 'sineInOut'],
    [1.6, { ...STOOP, 'neck.rx': 4, 'armL.rx': 0, 'armR.rx': 0, 'pelvis.y': 0 }],
  ]),
  // squeezing against the seats to let somebody pass, and meeting the overhead bin
  blocked('duck', 2.6, [
    [0, { ...STOOP, 'pelvis.y': 0 }, 'sineInOut'],
    [0.5, { 'pelvis.y': -0.06, 'chest.rx': 12, 'neck.rx': 6, 'head.rx': 8, 'armL.rz': 3, 'armR.rz': -3, 'foreL.rx': -30, 'foreR.rx': -30 }, 'in'],
    [0.86, { 'pelvis.y': 0.03, 'chest.rx': 2, 'neck.rx': -2, 'head.rx': -6 }, 'out'],
    [0.94, { 'pelvis.y': -0.07, 'chest.rx': 14, 'neck.rx': 12, 'head.rx': 16, 'head.rz': 6 }, 'sineInOut'],
    [1.3, { 'pelvis.y': -0.1, 'chest.rx': 15, 'neck.rx': 9, 'head.rx': 10, 'head.rz': -5, ...armGoal('R', [-0.05, 0.3, 0.14], 2, 1), 'fingersR.rx': -10 }, 'sineInOut'],
    [2.0, { 'pelvis.y': -0.1, 'chest.rx': 15, 'neck.rx': 9, 'head.rx': 10, 'head.rz': 4, ...armGoal('R', [-0.05, 0.3, 0.14], 2, 1) }, 'sineInOut'],
    [2.6, { 'pelvis.y': -0.09, 'chest.rx': 14, 'neck.rx': 8, 'head.rx': 8, 'head.rz': 0, ...armGoal('R', [-0.05, 0.3, 0.14], 2, 0) }],
  ], { events: [{ t: 0.88, name: 'bonk' }] }),
  blocked('ducked', 3, [
    [0, { ...STOOP, 'pelvis.y': -0.09, 'chest.rx': 14, 'neck.rx': 8, 'head.rx': 8, 'foreL.rx': -30, 'foreR.rx': -30 }, 'sineInOut'],
    [1.5, { ...STOOP, 'pelvis.y': -0.095, 'chest.rx': 15, 'neck.rx': 8, 'head.rx': 7, 'foreL.rx': -32, 'foreR.rx': -32 }, 'sineInOut'],
    [3, { ...STOOP, 'pelvis.y': -0.09, 'chest.rx': 14, 'neck.rx': 8, 'head.rx': 8, 'foreL.rx': -30, 'foreR.rx': -30 }],
  ], { loop: true }),
  // a jolt, played additively (his knees meet a backrest)
  blocked('flinch', 0.7, [
    [0, { 'chest.rx': 0, 'head.rx': 0, 'armL.rz': 0, 'armR.rz': 0, 'pelvis.y': 0 }, 'out'],
    [0.09, { 'chest.rx': -12, 'head.rx': -16, 'armL.rz': 30, 'armR.rz': -30, 'pelvis.y': 0.03 }, 'sineInOut'],
    [0.3, { 'chest.rx': 4, 'head.rx': 6, 'armL.rz': 8, 'armR.rz': -8, 'pelvis.y': -0.005 }, 'sineInOut'],
    [0.7, { 'chest.rx': 0, 'head.rx': 0, 'armL.rz': 0, 'armR.rz': 0, 'pelvis.y': 0 }],
  ]),

  blocked('sitJam', 3.4, [[0, SIT_JAM, 'sineInOut'], [1.7, { ...SIT_JAM, 'chest.rx': 14.5, 'head.rx': -7 }, 'sineInOut'], [3.4, SIT_JAM]], { loop: true }),
  blocked('sitKnees', 3.4, [[0, SIT_KNEES, 'sineInOut'], [1.7, { ...SIT_KNEES, 'chest.rx': 23.5, 'head.rx': -13 }, 'sineInOut'], [3.4, SIT_KNEES]], { loop: true }),
  blocked('sitSide', 4, [[0, SIT_SIDE, 'sineInOut'], [2, { ...SIT_SIDE, 'chest.rx': 5.2, 'pelvis.y': SIT_Y - 0.004, 'foreR.rx': -40 }, 'sineInOut'], [4, SIT_SIDE]], { loop: true }),
  // seated, leaning over to whisper to whoever is behind him
  blocked('sitLean', 4, [
    [0, { ...SIT_SIDE, 'chest.ry': 26, 'chest.rz': -10, 'chest.rx': 8, 'neck.ry': 8 }, 'sineInOut'],
    [2, { ...SIT_SIDE, 'chest.ry': 27, 'chest.rz': -11, 'chest.rx': 9, 'neck.ry': 8 }, 'sineInOut'],
    [4, { ...SIT_SIDE, 'chest.ry': 26, 'chest.rz': -10, 'chest.rx': 8, 'neck.ry': 8 }],
  ], { loop: true }),
  // seated, the tin held up in the right hand
  blocked('sitTin', 4, [
    [0, { ...SIT_SIDE, 'chest.ry': 22, 'chest.rz': -8, ...armGoal('R', TIN), 'handR.rx': 80, 'handR.ry': 180, 'fingersR.rx': -22 }, 'sineInOut'],
    [2, { ...SIT_SIDE, 'chest.ry': 23, 'chest.rz': -8.5, ...armGoal('R', [TIN[0], TIN[1] + 0.012, TIN[2]]), 'handR.rx': 80, 'handR.ry': 180, 'fingersR.rx': -22 }, 'sineInOut'],
    [4, { ...SIT_SIDE, 'chest.ry': 22, 'chest.rz': -8, ...armGoal('R', TIN), 'handR.rx': 80, 'handR.ry': 180, 'fingersR.rx': -22 }],
  ], { loop: true }),
  // The tablets. His left hand takes them from the tin and carries them to the filler cap behind
  // his shoulder in one arc (`tabletUp`), drops them in one at a time (`tablet`, a loop: one tablet
  // a round) and comes back the way it went (`tabletDown`).
  // The way matters. The elbow bends backward, so a hand that passes straight in front of its own
  // shoulder leaves the elbow no side to be on, and it flips; and a straight line from the tin to
  // the cap would go through his neck. So the hand swings low across his lap, out past his side
  // and up over the shoulder, at an even speed.
  blocked('tabletUp', 1.33, [
    [0, { ...HOLD_TIN, ...armGoal('L', PICK), 'handL.rx': -30, 'fingersL.rx': -20, 'head.ry': -8, 'head.rx': 10 }, 'sineInOut'],
    [0.2, { ...armGoal('L', [PICK[0], PICK[1] - 0.025, PICK[2]]), 'fingersL.rx': -62, 'head.rx': 12 }, 'quadIn'],
    [0.58, { ...armGoal('L', LOW), 'handL.rx': -20, 'head.ry': -2, 'head.rx': 8 }, 'linear'],
    [0.73, { ...armGoal('L', OUT), 'handL.rx': -10, 'chest.ry': 6, 'head.ry': 4, 'head.rx': 4 }, 'linear'],
    [0.9, { ...armGoal('L', SIDE), 'handL.rx': 10, 'chest.ry': 4, 'head.ry': 9, 'head.rx': 2 }, 'linear'],
    [1.09, { ...armGoal('L', OVER), 'handL.rx': 26, 'chest.ry': 3, 'head.ry': 12, 'head.rx': 0 }, 'quadOut'],
    [1.33, { ...armGoal('L', DROP), 'handL.rx': 40, 'chest.ry': 2, 'head.ry': 14, 'fingersL.rx': -62 }],
  ]),
  blocked('tablet', 0.5, [
    [0, { ...HOLD_TIN, 'chest.ry': 2, ...armGoal('L', DROP), 'handL.rx': 40, 'fingersL.rx': -62, 'head.ry': 14, 'head.rx': 0 }, 'sineInOut'],
    [0.15, { ...armGoal('L', [DROP[0], DROP[1] - 0.035, DROP[2]]), 'fingersL.rx': -12, 'head.rx': 5 }, 'sineInOut'],
    [0.32, { ...armGoal('L', DROP), 'fingersL.rx': -62, 'head.rx': 0 }, 'sineInOut'],
    [0.5, { ...armGoal('L', DROP), 'fingersL.rx': -62, 'head.rx': 0 }],
  ], { loop: true, events: [{ t: 0.16, name: 'tank.drop' }, { t: 0.16, name: 'plop' }] }),
  blocked('tabletDown', 1.05, [
    [0, { ...HOLD_TIN, 'chest.ry': 2, ...armGoal('L', DROP), 'handL.rx': 40, 'fingersL.rx': -30, 'head.ry': 14, 'head.rx': 0 }, 'quadIn'],
    [0.24, { ...armGoal('L', OVER), 'handL.rx': 26, 'chest.ry': 3, 'head.ry': 10 }, 'linear'],
    [0.43, { ...armGoal('L', SIDE), 'handL.rx': 10, 'chest.ry': 5, 'head.ry': 6 }, 'linear'],
    [0.6, { ...armGoal('L', OUT), 'handL.rx': -4, 'chest.ry': 8, 'head.ry': 3 }, 'quadOut'],
    [1.05, { 'chest.ry': 22, 'chest.rz': -8, ...armGoal('L', [0.19, 0.69, 0.4], 0), 'handL.rx': -8, 'fingersL.rx': -24, 'head.ry': 0 }],
  ]),
  // the lights go out one after the other, and he sinks against the backrest
  blocked('powerDown', 5.4, [
    [0, { ...SIT_SIDE, '@eye.dim': 1, '@led.chest': 1, '@led.shoulder': 1, '@led.elbow': 1, '@led.fluidHose': 1 }, 'sineInOut'],
    [0.9, { 'chest.rx': 7, 'head.rx': 8, '@eye.dim': 0.75 }, 'sineInOut'],
    [1.7, { 'chest.rx': 6, 'head.rx': 4, '@eye.dim': 0.9, '@led.chest': 1 }, 'in'],
    [2.3, { 'chest.rx': 8, 'chest.rz': -8, 'head.rx': 12, 'head.rz': -8, '@eye.dim': 0, '@led.chest': 1 }, 'sineInOut'],
    [3.0, { '@led.chest': 0, '@led.shoulder': 1, 'armR.rx': -40, 'foreR.rx': -30 }, 'sineInOut'],
    [3.6, { '@led.shoulder': 0, '@led.elbow': 1 }, 'sineInOut'],
    [4.2, { '@led.elbow': 0, '@led.fluidHose': 0.3 }, 'sineInOut'],
    [5.4, { ...SLEEP, ...DARK }],
  ], { events: [{ t: 2.3, name: 'off.eye' }, { t: 3.0, name: 'off.led' }, { t: 3.6, name: 'off.led' }, { t: 4.2, name: 'off.led' }] }),
  blocked('sleep', 6, [
    [0, { ...SLEEP, ...DARK }, 'sineInOut'],
    [3, { ...SLEEP, ...DARK, 'chest.rx': 9.9, 'head.rx': 16.6 }, 'sineInOut'],
    [6, { ...SLEEP, ...DARK }],
  ], { loop: true }),
  // his right arm slides off his knee and swings like a pendulum (played over `sleep`, right arm only)
  blocked('armDrop', 2.2, [
    [0, { '@ik.armR': 1, 'armR.rx': -30, 'armR.rz': -8, 'foreR.rx': -40, 'handR.rx': -40 }, 'in'],
    [0.3, { '@ik.armR': 0, 'armR.rx': 16, 'armR.rz': -14, 'foreR.rx': -6, 'handR.rx': 10 }, 'sineInOut'],
    [0.7, { 'armR.rx': -9, 'armR.rz': -12, 'foreR.rx': -14, 'handR.rx': 4 }, 'sineInOut'],
    [1.1, { 'armR.rx': 8, 'armR.rz': -13, 'foreR.rx': -8, 'handR.rx': 8 }, 'sineInOut'],
    [1.55, { 'armR.rx': -3, 'armR.rz': -12, 'foreR.rx': -10, 'handR.rx': 6 }, 'sineInOut'],
    [2.2, { 'armR.rx': 2, 'armR.rz': -12, 'foreR.rx': -9, 'handR.rx': 6 }],
  ], { events: [{ t: 0.3, name: 'clonk' }] }),
  // the arm hanging where it dropped (keeps the end of `armDrop`)
  blocked('armHang', 2, [
    [0, { '@ik.armR': 0, 'armR.rx': 2, 'armR.rz': -12, 'foreR.rx': -9, 'handR.rx': 6 }],
    [2, { '@ik.armR': 0, 'armR.rx': 2, 'armR.rz': -12, 'foreR.rx': -9, 'handR.rx': 6 }],
  ], { loop: true }),
];

export const R3MI: CharacterDef = {
  id: 'r3mi',
  name: 'R-3MI',
  height: 2.1,
  eyeHeight: 1.86,
  bones: R3MI_BONES,
  limbs: [
    { name: 'legL', upper: 'legL', lower: 'shinL', end: 'footL', pole: [0.04, 0.7, 1] },
    { name: 'legR', upper: 'legR', lower: 'shinR', end: 'footR', pole: [-0.04, 0.7, 1] },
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
