import * as THREE from 'three';
import { TAU } from '../engine/math';
import { CH, NCH, type Pose, type Rig } from '../rig/rig';

/**
 * Procedural walk. The cycle is driven by the distance actually travelled, and a planted foot
 * moves backward in the body's space exactly as fast as the body moves forward, so feet do
 * not slide, at any speed, on any path.
 *
 * The gait produces foot targets (for the leg IK) and adds the body motion that sells weight:
 * the pelvis dips at each footfall and shifts over the standing leg, hips and shoulders
 * counter-rotate, the arms swing against the legs.
 */
export interface GaitDef {
  /** Distance covered by one full cycle (two steps). */
  stride: number;
  /** Comfortable speed, m/s. */
  speed: number;
  /** Half the distance between the feet. */
  halfWidth: number;
  /** How high a swinging foot lifts. */
  lift: number;
  /** Share of the cycle a foot spends on the ground (0.5–0.7). */
  duty?: number;
  /** Pelvis: vertical bob and sideways shift, metres. */
  bob?: number;
  sway?: number;
  /** Degrees. */
  hipTwist?: number;
  chestTwist?: number;
  lean?: number;
  armSwing?: number;
  elbowBend?: number;
  /** Sideways roll of the pelvis bone (V-TGM's waddle). */
  roll?: number;
  /** Toe-off and heel-strike pitch of the foot, degrees. */
  footRoll?: number;
  bones: {
    pelvis: string;
    chest?: string;
    armL?: string;
    armR?: string;
    foreL?: string;
    foreR?: string;
    head?: string;
  };
}

export interface FootTarget {
  /** Position in the actor's root space. */
  pos: THREE.Vector3;
  /** Pitch of the foot, radians (positive = toe down). */
  pitch: number;
}

const smooth = (t: number): number => t * t * (3 - 2 * t);

export class Gait {
  /** 0..1 position in the cycle. At 0 the left heel has just struck. */
  phase = 0;
  /** 0 = standing, 1 = walking; eased by the actor. */
  weight = 0;
  readonly left: FootTarget = { pos: new THREE.Vector3(), pitch: 0 };
  readonly right: FootTarget = { pos: new THREE.Vector3(), pitch: 0 };
  /** Fires with 'L' or 'R' when a foot lands (for footstep sounds). */
  onStep: ((foot: 'L' | 'R') => void) | null = null;
  private readonly idx: Record<string, number> = {};

  constructor(readonly def: GaitDef, rig: Rig) {
    for (const [k, name] of Object.entries(def.bones)) if (name) this.idx[k] = rig.boneIndex(name);
  }

  reset(): void { this.phase = 0; this.weight = 0; }

  /** Advances the cycle by the distance walked. */
  advance(distance: number): void {
    if (distance <= 0) return;
    const before = this.phase;
    this.phase = (this.phase + distance / this.def.stride) % 1;
    if (this.onStep && this.weight > 0.5) {
      if (before > this.phase) this.onStep('L');
      else if (before < 0.5 && this.phase >= 0.5) this.onStep('R');
    }
  }

  private foot(u: number, side: number, out: FootTarget): void {
    const d = this.def;
    const duty = d.duty ?? 0.6;
    const half = (d.stride * duty) / 2;
    const roll = (d.footRoll ?? 22) * Math.PI / 180;
    let z: number, y = 0, pitch = 0;
    if (u < duty) {
      // on the ground: travels straight back under the body
      const s = u / duty;
      z = half * (1 - 2 * s);
      // heel-strike flattens quickly, the heel peels off at the end of the stance
      pitch = s < 0.12 ? -roll * 0.6 * (1 - s / 0.12) : s > 0.72 ? roll * ((s - 0.72) / 0.28) : 0;
      y = s > 0.72 ? ((s - 0.72) / 0.28) * d.lift * 0.22 : 0;
    } else {
      // in the air: swings forward, lifts, and reaches out with the heel
      const s = (u - duty) / (1 - duty);
      z = -half + 2 * half * smooth(s);
      y = d.lift * (0.22 * (1 - s) + Math.sin(Math.PI * Math.min(1, s * 1.08)) * 0.85) * (1 - s * 0.15);
      if (s > 0.92) y *= (1 - s) / 0.08;
      pitch = roll * (1 - s * 1.6);
      if (pitch < -roll * 0.6) pitch = -roll * 0.6;
    }
    const w = this.weight;
    out.pos.set(side * d.halfWidth, y * w, z * w);
    out.pitch = pitch * w;
  }

  /** Writes the body motion into the pose and computes the foot targets. */
  apply(pose: Pose): void {
    const d = this.def, w = this.weight, ph = this.phase;
    this.foot(ph, 1, this.left);
    this.foot((ph + 0.5) % 1, -1, this.right);
    if (w <= 0.0005) return;
    const v = pose.v, i = this.idx;
    const c1 = Math.cos(TAU * ph), s1 = Math.sin(TAU * ph);
    const c2 = Math.cos(2 * TAU * ph);
    const DEG = Math.PI / 180;
    const p = i.pelvis * NCH;
    // lowest just after each footfall, highest when one leg stands straight
    v[p + CH.y] += -(d.bob ?? 0.02) * w * (0.5 + 0.5 * Math.cos(2 * TAU * (ph - 0.06)));
    v[p + CH.x] += (d.sway ?? 0.015) * w * Math.sin(TAU * (ph - 0.05));
    v[p + CH.ry] += -(d.hipTwist ?? 6) * DEG * w * c1;
    v[p + CH.rz] += (d.roll ?? 2) * DEG * w * s1;
    v[p + CH.rx] += (d.lean ?? 3) * DEG * w;
    if (i.chest !== undefined) {
      const c = i.chest * NCH;
      v[c + CH.ry] += ((d.hipTwist ?? 6) + (d.chestTwist ?? 5)) * DEG * w * c1;
      v[c + CH.rz] += -(d.roll ?? 2) * 0.8 * DEG * w * s1;
      v[c + CH.rx] += 1.2 * DEG * w * c2;
    }
    const swing = (d.armSwing ?? 22) * DEG * w;
    const bend = (d.elbowBend ?? 14) * DEG * w;
    // arms lag a little behind the legs, which reads as loose rather than marching
    const ca = Math.cos(TAU * (ph - 0.04));
    if (i.armL !== undefined) v[i.armL * NCH + CH.rx] += swing * ca;
    if (i.armR !== undefined) v[i.armR * NCH + CH.rx] += -swing * ca;
    if (i.foreL !== undefined) v[i.foreL * NCH + CH.rx] += -bend * (0.6 - 0.5 * ca);
    if (i.foreR !== undefined) v[i.foreR * NCH + CH.rx] += -bend * (0.6 + 0.5 * ca);
    if (i.head !== undefined) {
      const h = i.head * NCH;
      v[h + CH.ry] += -(d.chestTwist ?? 5) * 0.6 * DEG * w * c1;
      v[h + CH.rx] += 1.5 * DEG * w * Math.cos(2 * TAU * (ph - 0.12));
    }
  }
}
