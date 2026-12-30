import { ease, type EaseSpec } from '../engine/ease';
import { DEG } from '../engine/math';
import { CH, NCH, Pose, type Channel, type Rig } from './rig';

/**
 * Keyframed clips.
 *
 * Tracks are keyed by `"<bone>.<channel>"` (channels rx, ry, rz in DEGREES, x, y, z in metres,
 * s for uniform scale) or `"@<param>"` for free parameters (eye, lights, IK goals). The curve
 * on a key shapes the segment that *starts* at that key.
 *
 * Bone values are deltas from the rest pose, so a clip works on any rig that has the same
 * bone names.
 */
export interface Key { t: number; v: number; e?: EaseSpec }
export interface ClipEvent { t: number; name: string; data?: unknown }

export interface ClipDef {
  name: string;
  duration: number;
  loop?: boolean;
  tracks: Record<string, Key[]>;
  events?: ClipEvent[];
  description?: string;
}

interface Binding { bone: number; ch: number; keys: Key[]; deg: boolean }
interface ParamBinding { name: string; keys: Key[] }

/** A clip bound to one rig (track names resolved to indices once). */
export class BoundClip {
  readonly bones: Binding[] = [];
  readonly params: ParamBinding[] = [];

  constructor(readonly def: ClipDef, rig: Rig) {
    for (const [key, keys] of Object.entries(def.tracks)) {
      if (!keys.length) continue;
      const sorted = [...keys].sort((a, b) => a.t - b.t);
      if (key.startsWith('@')) {
        this.params.push({ name: key.slice(1), keys: sorted });
        continue;
      }
      const dot = key.lastIndexOf('.');
      const boneName = key.slice(0, dot);
      const ch = key.slice(dot + 1) as Channel;
      if (!(ch in CH)) throw new Error(`clip ${def.name}: bad channel in ${key}`);
      if (!rig.has(boneName)) throw new Error(`clip ${def.name}: rig ${rig.id} has no bone "${boneName}"`);
      this.bones.push({ bone: rig.boneIndex(boneName), ch: CH[ch], keys: sorted, deg: CH[ch] < 3 });
    }
  }

  get duration(): number { return this.def.duration; }
  get loop(): boolean { return !!this.def.loop; }

  /** Local clip time for a playhead (wraps or clamps). */
  localTime(t: number): number {
    const d = this.def.duration;
    if (d <= 0) return 0;
    if (this.def.loop) return ((t % d) + d) % d;
    return t < 0 ? 0 : t > d ? d : t;
  }

  /**
   * Writes the clip at time `t` into `pose`. With `additive`, values are added to (or for scale,
   * multiplied into) the pose instead of replacing it.
   */
  apply(pose: Pose, t: number, weight = 1, additive = false): void {
    const lt = this.localTime(t);
    const loopLen = this.def.loop ? this.def.duration : 0;
    const v = pose.v;
    for (const b of this.bones) {
      let val = sample(b.keys, lt, loopLen);
      if (b.deg) val *= DEG;
      const i = b.bone * NCH + b.ch;
      const isScale = b.ch === CH.s;
      if (additive) {
        if (isScale) v[i] *= 1 + (val - 1) * weight; else v[i] += val * weight;
      } else {
        v[i] += (val - v[i]) * weight;
      }
    }
    for (const p of this.params) {
      const val = sample(p.keys, lt, loopLen);
      const cur = pose.params[p.name];
      if (additive) pose.params[p.name] = (cur ?? 0) + val * weight;
      else pose.params[p.name] = cur === undefined || weight >= 1 ? val : cur + (val - cur) * weight;
    }
  }

  /**
   * Adds this clip, weighted, to per-channel sums. Used when several clips of one layer are
   * active at once (a cross-fade), so that they can be averaged before they touch the pose.
   */
  gather(t: number, weight: number, sumW: Float32Array, sumV: Float32Array, pW: Record<string, number>, pV: Record<string, number>): void {
    const lt = this.localTime(t);
    const loopLen = this.def.loop ? this.def.duration : 0;
    for (const b of this.bones) {
      let val = sample(b.keys, lt, loopLen);
      if (b.deg) val *= DEG;
      const i = b.bone * NCH + b.ch;
      sumW[i] += weight;
      sumV[i] += val * weight;
    }
    for (const p of this.params) {
      const val = sample(p.keys, lt, loopLen);
      pW[p.name] = (pW[p.name] ?? 0) + weight;
      pV[p.name] = (pV[p.name] ?? 0) + val * weight;
    }
  }

  /** Events whose time lies in (from, to], handling loop wraps. */
  eventsBetween(from: number, to: number): ClipEvent[] {
    const ev = this.def.events;
    if (!ev || to <= from) return [];
    const d = this.def.duration;
    if (!this.def.loop) return ev.filter((e) => e.t > from && e.t <= to);
    const out: ClipEvent[] = [];
    const n0 = Math.floor(from / d), n1 = Math.floor(to / d);
    for (let n = n0; n <= n1; n++) {
      for (const e of ev) {
        const at = n * d + e.t;
        if (at > from && at <= to) out.push(e);
      }
    }
    return out;
  }
}

/** Samples a sorted key list at `t`. With `loopLen`, the last key eases back into the first. */
export function sample(keys: Key[], t: number, loopLen = 0): number {
  const n = keys.length;
  if (n === 1) return keys[0].v;
  if (t <= keys[0].t) {
    if (loopLen > 0) {
      const last = keys[n - 1];
      const spanLen = loopLen - last.t + keys[0].t;
      if (spanLen > 0) return segment(last, keys[0], (t + loopLen - last.t) / spanLen);
    }
    return keys[0].v;
  }
  if (t >= keys[n - 1].t) {
    if (loopLen > 0) {
      const last = keys[n - 1];
      const spanLen = loopLen - last.t + keys[0].t;
      if (spanLen > 0) return segment(last, keys[0], (t - last.t) / spanLen);
    }
    return keys[n - 1].v;
  }
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (keys[mid].t <= t) lo = mid; else hi = mid;
  }
  const a = keys[lo], b = keys[hi];
  return segment(a, b, (t - a.t) / (b.t - a.t));
}

function segment(a: Key, b: Key, u: number): number {
  const k = ease(a.e)(u < 0 ? 0 : u > 1 ? 1 : u);
  return a.v + (b.v - a.v) * k;
}

/* ------------------------------------------------------------------ authoring helpers */

/**
 * One key pose. Keys are track names (`'armL.rx'`, `'@eye.open'`) with a number, or a bone
 * name with a rotation triple `[rx, ry, rz]` in degrees.
 */
export type PoseSpec = Record<string, number | [number, number, number]>;

export function flattenPose(spec: PoseSpec): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(spec)) {
    if (Array.isArray(v)) {
      out[`${k}.rx`] = v[0];
      out[`${k}.ry`] = v[1];
      out[`${k}.rz`] = v[2];
    } else out[k] = v;
  }
  return out;
}

/**
 * Pose-to-pose authoring: `poses` is a list of [time, pose, ease-into-next]. Every track
 * mentioned anywhere gets a key at every pose time (a missing value holds the previous one, or
 * the first one that is given). This mirrors how an animator blocks key poses.
 */
export function blocked(
  name: string,
  duration: number,
  poses: Array<[number, PoseSpec, EaseSpec?]>,
  opts: Partial<ClipDef> = {},
): ClipDef {
  const flat = poses.map(([t, p, e]) => [t, flattenPose(p), e] as const);
  const names = new Set<string>();
  for (const [, vals] of flat) for (const k of Object.keys(vals)) names.add(k);
  const tracks: Record<string, Key[]> = {};
  for (const tn of names) {
    let prev: number | undefined;
    for (const [, vals] of flat) if (vals[tn] !== undefined) { prev = vals[tn]; break; }
    if (prev === undefined) prev = tn.endsWith('.s') ? 1 : 0;
    tracks[tn] = flat.map(([t, vals, e]) => {
      const v = vals[tn] ?? prev!;
      prev = v;
      return { t, v, e };
    });
  }
  return { name, duration, ...opts, tracks: { ...tracks, ...(opts.tracks ?? {}) } };
}

/**
 * Mirrors a pose left/right: bones ending in L and R swap, and yaw, roll and sideways offsets
 * change sign. Use it to derive the second half of a walk or a left-handed gesture.
 */
export function mirrorPose(spec: PoseSpec): PoseSpec {
  const flat = flattenPose(spec);
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(flat)) {
    if (k.startsWith('@')) { out[k] = v; continue; }
    const dot = k.lastIndexOf('.');
    let bone = k.slice(0, dot);
    const ch = k.slice(dot + 1);
    if (/L$/.test(bone)) bone = `${bone.slice(0, -1)}R`;
    else if (/R$/.test(bone)) bone = `${bone.slice(0, -1)}L`;
    const flip = ch === 'ry' || ch === 'rz' || ch === 'x';
    out[`${bone}.${ch}`] = flip ? -v : v;
  }
  return out;
}
