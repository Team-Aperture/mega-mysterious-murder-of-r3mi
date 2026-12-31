import * as THREE from 'three';
import { clamp, damp, wrapAngle } from '../engine/math';
import { Animator, type PlayOpts } from '../rig/animator';
import { splitArmGoals, type ClipDef, type ClipEvent } from '../rig/clip';
import { Limb, type LimbDef } from '../rig/ik';
import { CH, NCH, Rig, type BoneDef } from '../rig/rig';
import { Rope, SpringBone, type RopeAnchor, type RopeOpts, type SpringBoneOpts } from '../rig/secondary';
import { TubeMesh, type TubeOpts } from '../rig/tubeMesh';
import { Gait, type GaitDef } from './gait';
import type { EyeState, Optic } from './optic';
import type { Tank } from './tank';

/**
 * A character on stage: a rig, an animator, a walk, a gaze, an eye, and everything that hangs
 * or glows on it.
 *
 * One `update(dt)` does everything in a fixed order (move, play clips, walk cycle, gaze, pose
 * the rig, leg and arm IK, springs, hoses, tank, eye, lights). Nothing advances outside of
 * it, so a scene can be replayed from zero and lands on the same frame every time.
 *
 * Pose parameters every character understands (clips key them as `@name`):
 *   power            1 = on; scales the eye and every LED (the power-down keys this to 0)
 *   eye.dim          extra factor on the eye only
 *   led.<name>       0..1 per LED
 *   ik.legL/ik.legR  1 = foot planted by IK (default), 0 = legs follow the clip (sitting)
 *   footL.x/y/z      offset of the planted foot from its standing place (root space, metres)
 *   footL.rx         pitch of the foot, degrees
 *   ik.armL/ik.armR  0 = arm follows the clip (default), 1 = wrist goes to the goal
 *   armL.x/y/z       the goal, in the space chosen by armL.space
 *                    (stored per space and blended as world positions: see `splitArmGoals`)
 *   armL.space       0 = the actor's ground frame, 1.. = one of the character's `ikSpaces`
 *   tank.sparkle     0..1 (only if keyed; otherwise the tank keeps its own state)
 */
export interface Feature {
  update(dt: number, a: Actor): void;
  reset?(a: Actor): void;
}

export interface LookDef {
  /** Bone at eye level; the gaze direction is measured from here. */
  from: string;
  /** [bone, share of the yaw, share of the pitch]. */
  bones: Array<[string, number, number]>;
  /** Degrees. */
  maxYaw: number;
  maxPitch: number;
}

export interface Led { mat: THREE.MeshStandardMaterial; base: number; halo?: THREE.Sprite; haloBase?: number }

export interface CharacterParts {
  optic?: Optic;
  tank?: Tank;
  features?: Feature[];
  leds?: Record<string, Led>;
  /** Named points: where props attach, where the camera looks. */
  anchors?: Record<string, THREE.Object3D>;
  /** Things the character can wear or hold (a hat, a magnifier). Hidden until the story shows them. */
  props?: Record<string, THREE.Object3D>;
}

export interface CharacterDef {
  id: string;
  /** Speaker name as shown in the game. */
  name: string;
  /** Standing height in metres (camera framing). */
  height: number;
  /** Height of the eye (or of what passes for a face). */
  eyeHeight: number;
  bones: BoneDef[];
  limbs: LimbDef[];
  /** Bones in whose space an arm goal can be given (`armL.space` = index + 1). */
  ikSpaces?: string[];
  gait?: GaitDef;
  look?: LookDef;
  clips: ClipDef[];
  expressions?: Record<string, Partial<EyeState>>;
  /** Attaches all meshes to the rig's bones and returns the live parts. */
  build(rig: Rig): CharacterParts;
  /** Clip played by `idle()`. */
  idleClip?: string;
  /**
   * One-shot gestures that are pure offsets from the standing pose. While the character is in
   * another loop (sitting, leaning on a backrest), `once()` lays them over that loop instead of
   * replacing it, so nobody stands up inside a seat to roll an eye.
   */
  overlays?: string[];
  /** Radius of the contact shadow on the floor. */
  footprint?: number;
}

const V = new THREE.Vector3();
const W = new THREE.Vector3();
const Q = new THREE.Quaternion();
const Q2 = new THREE.Quaternion();
const E = new THREE.Euler();
const DEG = Math.PI / 180;
/** Fastest turn of the head toward what is looked at (radians per second). */
const LOOK_SPEED = 4.2;
/** Fastest turn of the whole body on the spot (radians per second): a half turn takes about a third of a second. */
const TURN_SPEED = 9.5;

interface Walk { x: number; z: number; speed: number; then?: () => void; resolve?: () => void; keepHeading?: boolean }

export class Actor {
  readonly rig: Rig;
  readonly anim: Animator;
  readonly gait: Gait | null;
  readonly limbs = new Map<string, Limb>();
  readonly parts: CharacterParts;
  readonly root: THREE.Group;
  /** Position on the floor (world), and height above it. */
  x = 0;
  y = 0;
  z = 0;
  /** Heading in radians: 0 faces the camera (+Z), +90° faces +X. */
  heading = 0;
  private headingTarget = 0;
  turnRate = 9;
  /** World point to look at, or null. */
  look: THREE.Vector3 | null = null;
  private lookYaw = 0;
  private lookPitch = 0;
  expression = 'neutral';
  /** The loop one-shot clips return to. */
  home = 'idle';
  /** Fires for events keyed in clips and for footsteps (`step.L`, `step.R`). */
  onEvent: ((name: string, a: Actor) => void) | null = null;
  /** Programmatic arm goals in world space (cutscenes: a hand on a prop). */
  readonly reach: Record<string, { point: THREE.Vector3; weight: number } | undefined> = {};
  /** Contact shadow, shown on the low quality tier. */
  readonly blob: THREE.Mesh;

  private walk: Walk | null = null;
  private speed = 0;
  private readonly footRest: Record<string, THREE.Vector3> = {};
  private readonly spaces: THREE.Object3D[] = [];
  /** Per arm and frame of reference: the names of the weight and of the goal's three coordinates. */
  private readonly armKeys: Record<string, Array<[string, string, string, string]>> = {};
  /** Parameters that rest at zero when no clip keys them (foot offsets, eye offsets, a character's own). */
  private readonly zeroParams: string[];
  private readonly lookBones: Array<[number, number, number]> = [];
  private readonly lookFrom: THREE.Object3D | null;
  private readonly ledNames: string[];
  private time = 0;
  /** Set when the actor was moved by hand: hoses and springs start from rest instead of whipping across the room. */
  private teleported = true;

  constructor(readonly def: CharacterDef) {
    this.rig = new Rig(def.id, def.bones);
    this.root = this.rig.root;
    for (const l of def.limbs) this.limbs.set(l.name, new Limb(this.rig, l));
    this.parts = def.build(this.rig);
    this.anim = new Animator(this.rig, def.clips.map(splitArmGoals));
    this.anim.onEvent = (e: ClipEvent) => {
      // a clip can drop something into the character's own tank
      if (e.name === 'tank.drop') this.parts.tank?.drop();
      this.onEvent?.(e.name, this);
    };
    this.gait = def.gait ? new Gait(def.gait, this.rig) : null;
    if (this.gait) this.gait.onStep = (f) => this.onEvent?.(`step.${f}`, this);
    for (const side of ['L', 'R']) {
      const leg = this.limbs.get(`leg${side}`);
      if (leg) this.footRest[side] = this.rig.restInRoot(leg.def.end);
    }
    for (const s of def.ikSpaces ?? []) this.spaces.push(this.rig.bone(s));
    const own = /^(power|eye\.dim|tank\.sparkle|ik\.|led\.|arm[LR]\.[xyz]#)/;
    const seen = new Set<string>();
    for (const c of this.anim.clips.values()) for (const q of c.params) if (!own.test(q.name)) seen.add(q.name);
    for (const n of ['footL.x', 'footL.y', 'footL.z', 'footL.rx', 'footR.x', 'footR.y', 'footR.z', 'footR.rx', 'eye.x', 'eye.y']) seen.add(n);
    this.zeroParams = [...seen];
    for (const side of ['L', 'R']) {
      this.armKeys[side] = [];
      for (let f = 0; f <= this.spaces.length; f++) this.armKeys[side].push([`ik.arm${side}#${f}`, `arm${side}.x#${f}`, `arm${side}.y#${f}`, `arm${side}.z#${f}`]);
    }
    if (def.look) for (const [b, ys, ps] of def.look.bones) this.lookBones.push([this.rig.boneIndex(b), ys, ps]);
    this.lookFrom = def.look ? this.rig.bone(def.look.from) : null;
    this.ledNames = Object.keys(this.parts.leds ?? {});
    for (const o of Object.values(this.parts.props ?? {})) o.visible = false;
    const r = def.footprint ?? 0.3;
    this.blob = new THREE.Mesh(
      new THREE.CircleGeometry(r, 24),
      new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.42, depthWrite: false }),
    );
    this.blob.rotation.x = -Math.PI / 2;
    this.blob.position.y = 0.006;
    this.blob.visible = false;
    this.root.add(this.blob);
    this.reset();
  }

  get id(): string { return this.def.id; }
  get walking(): boolean { return this.walk !== null; }
  bone(name: string): THREE.Group { return this.rig.bone(name); }
  anchor(name: string): THREE.Object3D {
    const a = this.parts.anchors?.[name];
    if (!a) throw new Error(`${this.def.id}: no anchor "${name}"`);
    return a;
  }
  /** Shows or hides something the character wears or holds. */
  show(prop: string, visible = true): void {
    const o = this.parts.props?.[prop];
    if (!o) throw new Error(`${this.def.id}: no prop "${prop}"`);
    o.visible = visible;
  }
  shows(prop: string): boolean { return !!this.parts.props?.[prop]?.visible; }
  /** World position of a bone or anchor (plus an optional local offset). */
  point(name: string, out = new THREE.Vector3(), local?: [number, number, number]): THREE.Vector3 {
    const o = this.parts.anchors?.[name] ?? this.rig.bone(name);
    if (local) out.set(...local); else out.set(0, 0, 0);
    return o.localToWorld(out);
  }
  /** World position of the head centre / eye, for cameras and gazes. */
  eyePoint(out = new THREE.Vector3()): THREE.Vector3 {
    const eye = this.parts.anchors?.eye;
    if (eye) return eye.getWorldPosition(out);
    if (this.lookFrom) return this.lookFrom.getWorldPosition(out);
    return out.set(this.x, this.y + this.def.eyeHeight, this.z);
  }

  /* ------------------------------------------------------------------ acting */

  /**
   * Plays a clip. A looping clip on the base layer becomes the actor's "home": the loop that
   * one-shot clips return to (standing idle, sitting, sleeping).
   */
  play(name: string, opts: PlayOpts = {}): Promise<void> {
    if ((opts.layer ?? 'base') === 'base' && this.anim.clips.get(name)?.loop) this.home = name;
    return this.anim.play(name, opts);
  }
  has(name: string): boolean { return this.anim.has(name); }
  /** Back to the idle loop. */
  idle(fade = 0.3): void { void this.play(this.def.idleClip ?? 'idle', { fade }); }
  /** Plays a one-shot clip and then returns to whatever loop the actor was in. */
  once(name: string, fade = 0.2, then?: () => void): void {
    const home = this.home;
    if (home !== (this.def.idleClip ?? 'idle') && this.def.overlays?.includes(name)) {
      void this.anim.play(name, { layer: 'act', additive: true, fade: Math.min(fade, 0.15), onEnd: then });
      return;
    }
    void this.anim.play(name, { fade, onEnd: () => { void this.anim.play(home, { fade: 0.3 }); then?.(); } });
  }

  express(name: string, instant = false): void {
    this.expression = name;
    this.parts.optic?.express(name, this.def.expressions, instant);
  }

  /** Turns to a heading (degrees; 0 = toward the camera, 90 = toward +X). */
  face(deg: number, instant = false): void {
    this.headingTarget = deg * DEG;
    if (instant) this.heading = this.headingTarget;
  }
  /** Turns toward a point on the floor, `cheat` degrees short of it toward the camera. */
  faceTo(x: number, z: number, cheat = 0, instant = false): void {
    let a = Math.atan2(x - this.x, z - this.z);
    if (cheat) a -= Math.sign(wrapAngle(a)) * Math.min(Math.abs(wrapAngle(a)), cheat * DEG);
    this.headingTarget = a;
    if (instant) this.heading = a;
  }
  get facingDeg(): number { return this.heading / DEG; }

  place(x: number, z: number, deg?: number): void {
    this.x = x;
    this.z = z;
    if (deg !== undefined) this.face(deg, true);
    this.walk = null;
    this.speed = 0;
    this.teleported = true;
  }

  /**
   * Walks to a point on the floor. `then` runs inside the step in which the actor arrives
   * (use it, not the promise, to chain things in cutscenes).
   */
  walkTo(x: number, o: { z?: number; speed?: number; then?: () => void; keepHeading?: boolean } = {}): Promise<void> {
    this.walk?.resolve?.();
    return new Promise<void>((resolve) => {
      this.walk = { x, z: o.z ?? this.z, speed: o.speed ?? this.def.gait?.speed ?? 1, then: o.then, resolve, keepHeading: o.keepHeading };
    });
  }
  stop(): void {
    this.walk?.resolve?.();
    this.walk = null;
  }

  /* ------------------------------------------------------------------ simulation */

  /** Puts everything into its rest state (start of a scene, or before a replay). */
  reset(): void {
    this.walk = null;
    this.speed = 0;
    this.look = null;
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.y = 0;
    this.time = 0;
    this.headingTarget = this.heading;
    for (const k of Object.keys(this.reach)) this.reach[k] = undefined;
    this.gait?.reset();
    this.home = this.def.idleClip ?? 'idle';
    this.anim.reset(this.anim.has(this.def.idleClip ?? 'idle') ? (this.def.idleClip ?? 'idle') : undefined);
    this.express('neutral', true);
    this.parts.optic?.reset(hash(this.def.id));
    this.parts.tank?.reset();
    this.teleported = true;
    this.update(0);
  }

  update(dt: number): void {
    this.time += dt;
    const gait = this.gait;
    // 1. move
    if (this.walk) {
      const w = this.walk;
      const dx = w.x - this.x, dz = w.z - this.z;
      const dist = Math.hypot(dx, dz);
      // ease in from standing, ease out into the stop
      const want = Math.min(w.speed, Math.max(0.25, dist * 3.2));
      this.speed = damp(this.speed, want, 7, dt);
      const stepLen = this.speed * dt;
      if (dist <= Math.max(stepLen, 0.004)) {
        this.x = w.x;
        this.z = w.z;
        gait?.advance(dist);
        this.walk = null;
        this.speed = 0;
        w.resolve?.();
        w.then?.();
      } else {
        this.x += (dx / dist) * stepLen;
        this.z += (dz / dist) * stepLen;
        gait?.advance(stepLen);
        if (!w.keepHeading) this.headingTarget = Math.atan2(dx, dz);
      }
    }
    if (gait) gait.weight = damp(gait.weight, this.walk ? 1 : 0, this.walk ? 9 : 7, dt);
    this.heading += clamp(wrapAngle(this.headingTarget - this.heading) * (1 - Math.exp(-this.turnRate * dt)), -TURN_SPEED * dt, TURN_SPEED * dt);

    // 2. clips
    const pose = this.rig.pose;
    this.anim.update(dt);
    pose.reset();
    const prm = pose.params;
    prm['power'] = 1;
    prm['eye.dim'] = 1;
    prm['ik.legL'] = 1;
    prm['ik.legR'] = 1;
    prm['ik.armL'] = 0;
    prm['ik.armR'] = 0;
    prm['ik.armL.gain'] = 1;
    prm['ik.armR.gain'] = 1;
    for (const side of ['L', 'R']) for (const k of this.armKeys[side]) prm[k[0]] = 0;
    // everything else a clip can key starts from zero, so that it fades in and out with its clip
    // (a parameter with nothing underneath it would jump to its full value and back)
    for (const n of this.zeroParams) prm[n] = 0;
    for (const n of this.ledNames) prm[`led.${n}`] = 1;
    this.anim.evaluate(pose);

    // 3. walk cycle
    gait?.apply(pose);

    // 4. gaze
    const look = this.def.look;
    if (look && this.lookFrom) {
      let yaw = 0, pitch = 0;
      if (this.look) {
        this.lookFrom.getWorldPosition(V);
        W.copy(this.look).sub(V);
        // into the actor's ground frame
        const c = Math.cos(-this.heading), s = Math.sin(-this.heading);
        const lx = W.x * c + W.z * s, lz = -W.x * s + W.z * c;
        // Something behind the back is not looked at over the shoulder with the neck at its stop:
        // past the limit the turn eases off and is zero straight behind, so the head never has to
        // swing from one stop to the other when the target crosses there.
        const raw = Math.atan2(lx, lz);
        const max = look.maxYaw * DEG;
        const over = Math.abs(raw) - max;
        const ease = over <= 0 ? 1 : Math.max(0, 1 - over / Math.max(0.01, Math.PI - max));
        yaw = clamp(raw, -max, max) * ease;
        pitch = clamp(-Math.atan2(W.y, Math.hypot(lx, lz)), -look.maxPitch * DEG, look.maxPitch * DEG) * ease;
      }
      const py = this.lookYaw, pp = this.lookPitch;
      // eased, and never faster than a quick turn of the head
      const top = LOOK_SPEED * dt;
      this.lookYaw = py + clamp(damp(py, yaw, 6.5, dt) - py, -top, top);
      this.lookPitch = pp + clamp(damp(pp, pitch, 6.5, dt) - pp, -top, top);
      for (const [b, ys, ps] of this.lookBones) {
        pose.v[b * NCH + CH.ry] += this.lookYaw * ys;
        pose.v[b * NCH + CH.rx] += this.lookPitch * ps;
      }
      const optic = this.parts.optic;
      if (optic) {
        // the iris runs ahead of the head and settles back to the middle
        optic.lookX = clamp((yaw - this.lookYaw) / (28 * DEG) + (prm['eye.x'] ?? 0), -1, 1);
        optic.lookY = clamp(-(pitch - this.lookPitch) / (22 * DEG) + (prm['eye.y'] ?? 0), -1, 1);
      }
    }

    // 5. pose the rig and place it in the world
    this.rig.apply(pose);
    this.root.position.set(this.x, this.y, this.z);
    this.root.rotation.set(0, this.heading, 0);
    this.root.updateMatrixWorld(true);

    // 6. legs
    this.solveLeg('L', prm, gait ? gait.left.pos : null, gait ? gait.left.pitch : 0);
    this.solveLeg('R', prm, gait ? gait.right.pos : null, gait ? gait.right.pitch : 0);
    // 7. arms
    this.solveArm('L', prm);
    this.solveArm('R', prm);
    this.root.updateMatrixWorld(true);

    // 8. everything that follows the body
    if (this.teleported) {
      this.teleported = false;
      for (const f of this.parts.features ?? []) f.reset?.(this);
      this.parts.tank?.reset();
    }
    for (const f of this.parts.features ?? []) f.update(dt, this);
    const power = prm['power'];
    const tank = this.parts.tank;
    if (tank) {
      if (prm['tank.sparkle'] !== undefined) tank.sparkleTarget = prm['tank.sparkle'];
      tank.update(dt);
    }
    const optic = this.parts.optic;
    if (optic) {
      optic.dim = power * prm['eye.dim'];
      optic.update(dt);
    }
    const leds = this.parts.leds;
    if (leds) for (const n of this.ledNames) {
      const l = leds[n];
      const k = clamp(prm[`led.${n}`]) * power;
      l.mat.emissiveIntensity = l.base * k;
      if (l.halo) (l.halo.material as THREE.SpriteMaterial).opacity = (l.haloBase ?? 0.5) * k;
    }
  }

  private solveLeg(side: 'L' | 'R', prm: Record<string, number>, gaitPos: THREE.Vector3 | null, gaitPitch: number): void {
    const leg = this.limbs.get(`leg${side}`);
    if (!leg) return;
    const w = prm[`ik.leg${side}`];
    if (w <= 0.001) return;
    const rest = this.footRest[side];
    V.copy(rest);
    // the walk sets the stance width; standing still, the feet are under the same line
    if (gaitPos) { V.x = gaitPos.x; V.y += gaitPos.y; V.z += gaitPos.z; }
    V.x += prm[`foot${side}.x`] ?? 0;
    V.y += prm[`foot${side}.y`] ?? 0;
    V.z += prm[`foot${side}.z`] ?? 0;
    // ground frame -> world -> the space of the leg's parent bone
    V.applyMatrix4(this.root.matrixWorld);
    const parent = leg.upper.parent!;
    parent.worldToLocal(V);
    leg.solve(V, w);
    leg.upper.updateMatrixWorld(true);
    // keep the foot flat on the floor (plus toe-off / heel-strike pitch)
    const pitch = gaitPitch + (prm[`foot${side}.rx`] ?? 0) * DEG;
    leg.lower.getWorldQuaternion(Q).invert();
    this.root.getWorldQuaternion(Q2);
    Q.multiply(Q2);
    if (pitch) Q.multiply(Q2.setFromEuler(E.set(pitch, 0, 0)));
    if (w >= 0.999) leg.end.quaternion.copy(Q); else leg.end.quaternion.slerp(Q, w);
  }

  private solveArm(side: 'L' | 'R', prm: Record<string, number>): void {
    const arm = this.limbs.get(`arm${side}`);
    if (!arm) return;
    const parent = arm.upper.parent!;
    // 1. what the clips ask for: every frame of reference's goal as a world point, blended by weight
    let total = 0;
    W.set(0, 0, 0);
    const keys = this.armKeys[side];
    for (let f = 0; f < keys.length; f++) {
      const k = keys[f];
      const w = prm[k[0]];
      if (!(w > 0.0005)) continue;
      V.set(prm[k[1]] ?? 0, prm[k[2]] ?? 0, prm[k[3]] ?? 0);
      V.applyMatrix4((f === 0 ? this.root : this.spaces[f - 1]).matrixWorld);
      W.addScaledVector(V, w);
      total += w;
    }
    const held = clamp(total) * clamp(prm[`ik.arm${side}.gain`] ?? 1);
    // what the arm is held by, for whoever needs to know (a hand that rests on something does not swing)
    prm[`ik.arm${side}`] = held;
    if (held > 0.0005) {
      W.multiplyScalar(1 / total);
      parent.worldToLocal(W);
      arm.solve(W, held);
      arm.upper.updateMatrixWorld(true);
    }
    // 2. what the story asks for, on top of that
    const live = this.reach[`arm${side}`];
    if (live && live.weight > 0.001) {
      V.copy(live.point);
      parent.worldToLocal(V);
      arm.solve(V, clamp(live.weight));
      arm.upper.updateMatrixWorld(true);
    }
  }
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) || 1;
}

/* ------------------------------------------------------------------ ready-made features */

/** A hose between two sockets on the body: a simulated rope drawn as a (ribbed) tube. */
export class Hose implements Feature {
  readonly rope: Rope;
  readonly tube: TubeMesh;
  private readonly local: THREE.Vector3[] = [];
  private readonly inv = new THREE.Matrix4();

  constructor(private readonly root: THREE.Object3D, a: RopeAnchor, b: RopeAnchor, material: THREE.Material, tube: TubeOpts, rope: RopeOpts & { points?: number } = {}) {
    this.rope = new Rope(a, b, rope.points ?? 10, rope);
    this.tube = new TubeMesh(material, tube);
    for (let i = 0; i < this.rope.count; i++) this.local.push(new THREE.Vector3());
    root.add(this.tube.mesh);
  }
  reset(): void { this.rope.reset(); }
  update(dt: number): void {
    this.rope.step(dt);
    this.inv.copy(this.root.matrixWorld).invert();
    for (let i = 0; i < this.local.length; i++) this.local[i].copy(this.rope.points[i]).applyMatrix4(this.inv);
    this.tube.update(this.local);
  }
}

/** A bone that lags behind its parent (see SpringBone). */
export class Lag implements Feature {
  private readonly spring: SpringBone;
  constructor(bone: THREE.Object3D, tip: [number, number, number], o: SpringBoneOpts = {}) {
    this.spring = new SpringBone(bone, tip, o);
  }
  reset(): void { this.spring.reset(); }
  kick(x: number, y: number, z: number): void { this.spring.kick(x, y, z); }
  update(dt: number): void {
    this.spring.step(dt);
    this.spring.bone.updateMatrixWorld(true);
  }
}

/** Shorthand for a socket: a point on a bone and the direction the hose leaves in. */
export function socket(on: THREE.Object3D, at: [number, number, number], out: [number, number, number]): RopeAnchor {
  return { on, at: new THREE.Vector3(...at), out: new THREE.Vector3(...out) };
}
