import { BoundClip, type ClipDef, type ClipEvent } from './clip';
import type { Pose, Rig } from './rig';

/**
 * Layered clip playback for one rig.
 *
 * - `base`: one active clip with cross-fades (idle, sit, gestures, gags).
 * - overlay layers: named slots ("arms", "accent", …) that blend on top, either replacing the
 *   bones they key (override) or adding to them (additive). Because each clip only keys the bones
 *   it needs, a clip is its own mask: an arm gesture can play while the gait drives the legs.
 *
 * All state advances only through `update(dt)`, so playback is deterministic and can be re-run
 * from zero to any time (that is how cutscenes are scrubbed and skipped).
 */
export interface PlayOpts {
  fade?: number;
  speed?: number;
  /** Start time inside the clip. */
  from?: number;
  /** Layer name; 'base' by default. */
  layer?: string;
  additive?: boolean;
  /** Layer weight (overlays). */
  weight?: number;
  /**
   * Called synchronously, inside the update that finishes the clip, when a non-looping clip
   * reaches its end (not when another clip replaces it). Use this, not the returned promise,
   * to chain clips in cutscenes: promise callbacks run after a synchronous seek or skip has
   * finished, so seeked frames would not match playback.
   */
  onEnd?: () => void;
}

interface Track {
  clip: BoundClip;
  time: number;
  speed: number;
  weight: number;
  target: number;
  fadeRate: number;
  done: boolean;
  resolve?: () => void;
  onEnd?: () => void;
}

interface Layer {
  name: string;
  additive: boolean;
  tracks: Track[];
}

export class Animator {
  readonly clips = new Map<string, BoundClip>();
  private readonly layers: Layer[] = [{ name: 'base', additive: false, tracks: [] }];
  onEvent: ((e: ClipEvent, clip: string) => void) | null = null;
  private sumW = new Float32Array(0);
  private sumV = new Float32Array(0);

  constructor(readonly rig: Rig, defs: ClipDef[] = []) {
    for (const d of defs) this.add(d);
  }

  add(def: ClipDef): void { this.clips.set(def.name, new BoundClip(def, this.rig)); }
  has(name: string): boolean { return this.clips.has(name); }

  private layer(name: string, additive = false): Layer {
    let l = this.layers.find((x) => x.name === name);
    if (!l) { l = { name, additive, tracks: [] }; this.layers.push(l); }
    return l;
  }

  /** Plays a clip; resolves when a non-looping clip reaches its end (or is replaced). */
  play(name: string, opts: PlayOpts = {}): Promise<void> {
    const clip = this.clips.get(name);
    if (!clip) throw new Error(`no clip "${name}" on ${this.rig.id}`);
    const layer = this.layer(opts.layer ?? 'base', opts.additive);
    if (opts.additive !== undefined) layer.additive = opts.additive;
    const fade = opts.fade ?? 0.2;
    const top = layer.tracks[layer.tracks.length - 1];
    if (top && top.clip === clip && !top.done && clip.loop && opts.from === undefined) {
      top.speed = opts.speed ?? top.speed;
      return Promise.resolve();
    }
    for (const t of layer.tracks) {
      t.target = 0;
      t.fadeRate = fade > 0 ? 1 / fade : Infinity;
      t.resolve?.();
      t.resolve = undefined;
      t.onEnd = undefined; // replaced, not finished
    }
    const isBase = layer.name === 'base';
    const track: Track = {
      clip,
      time: opts.from ?? 0,
      speed: opts.speed ?? 1,
      weight: isBase && layer.tracks.length === 0 ? 1 : fade > 0 ? 0 : 1,
      target: opts.weight ?? 1,
      fadeRate: fade > 0 ? 1 / fade : Infinity,
      done: false,
      onEnd: opts.onEnd,
    };
    layer.tracks.push(track);
    return new Promise<void>((res) => {
      if (clip.loop) { track.resolve = res; return; }
      track.resolve = res;
    });
  }

  /** Fades an overlay layer out. */
  stop(layerName: string, fade = 0.2): void {
    const l = this.layers.find((x) => x.name === layerName);
    if (!l) return;
    for (const t of l.tracks) {
      t.target = 0;
      t.fadeRate = fade > 0 ? 1 / fade : Infinity;
      t.resolve?.();
      t.resolve = undefined;
    }
  }

  /** Name of the dominant clip on a layer. */
  current(layerName = 'base'): string | null {
    const l = this.layers.find((x) => x.name === layerName);
    const t = l?.tracks[l.tracks.length - 1];
    return t && t.target > 0 ? t.clip.def.name : null;
  }

  currentTime(layerName = 'base'): number {
    const l = this.layers.find((x) => x.name === layerName);
    const t = l?.tracks[l.tracks.length - 1];
    return t ? t.time : 0;
  }

  update(dt: number): void {
    const ended: (() => void)[] = [];
    for (const l of this.layers) {
      for (const t of l.tracks) {
        const prev = t.time;
        t.time += dt * t.speed;
        if (this.onEvent) for (const e of t.clip.eventsBetween(prev, t.time)) this.onEvent(e, t.clip.def.name);
        if (!t.clip.loop && t.time >= t.clip.duration && !t.done) {
          t.done = true;
          t.time = t.clip.duration;
          const r = t.resolve;
          t.resolve = undefined;
          r?.();
          if (t.onEnd) { ended.push(t.onEnd); t.onEnd = undefined; }
        }
        if (t.weight !== t.target) {
          const step = t.fadeRate === Infinity ? 1 : dt * t.fadeRate;
          t.weight = t.weight < t.target ? Math.min(t.target, t.weight + step) : Math.max(t.target, t.weight - step);
        }
      }
      // drop fully faded tracks, but never the last base track
      l.tracks = l.tracks.filter((t, i) => t.weight > 0 || t.target > 0 || (l.name === 'base' && i === l.tracks.length - 1));
      if (l.name !== 'base') {
        // finished one-shot overlays fade out on their own
        for (const t of l.tracks) if (t.done && t.target > 0) { t.target = 0; t.fadeRate = 5; }
      }
    }
    // after the layer loops, so a chained play() does not modify a list being iterated
    for (const f of ended) f();
  }

  /**
   * Writes all layers into `pose` (which should start at rest).
   *
   * While a layer cross-fades, its clips are averaged by weight first and the average then covers
   * what lies below: a channel both clips key goes straight from one value to the other (two
   * seated poses stay seated in between), a channel only one of them keys fades to or from what is
   * underneath.
   */
  evaluate(pose: Pose): void {
    const v = pose.v;
    for (const l of this.layers) {
      if (l.additive) {
        for (const t of l.tracks) if (t.weight > 0) t.clip.apply(pose, t.time, t.weight, true);
        continue;
      }
      let n = 0;
      let only: Track | null = null;
      for (const t of l.tracks) if (t.weight > 0) { n++; only = t; }
      if (!only) continue;
      if (n === 1) { only.clip.apply(pose, only.time, Math.min(1, only.weight), false); continue; }
      if (this.sumW.length !== v.length) { this.sumW = new Float32Array(v.length); this.sumV = new Float32Array(v.length); }
      const sumW = this.sumW, sumV = this.sumV;
      sumW.fill(0);
      sumV.fill(0);
      const pW: Record<string, number> = {}, pV: Record<string, number> = {};
      for (const t of l.tracks) if (t.weight > 0) t.clip.gather(t.time, t.weight, sumW, sumV, pW, pV);
      for (let i = 0; i < v.length; i++) {
        const w = sumW[i];
        if (w > 0) v[i] += (sumV[i] / w - v[i]) * Math.min(1, w);
      }
      for (const name in pW) {
        const w = pW[name];
        const val = pV[name] / w;
        const cur = pose.params[name];
        pose.params[name] = cur === undefined || w >= 1 ? val : cur + (val - cur) * w;
      }
    }
  }

  /** Clears all layers and plays `name` instantly (used when re-simulating from zero). */
  reset(name?: string): void {
    for (const l of this.layers) {
      for (const t of l.tracks) { t.resolve?.(); t.resolve = undefined; }
      l.tracks = [];
    }
    if (name) void this.play(name, { fade: 0 });
  }
}
