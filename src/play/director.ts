import * as THREE from 'three';
import type { Actor } from '../cast/actor';
import { ease, type EaseSpec } from '../engine/ease';
import { clamp, damp } from '../engine/math';
import { AISLE, CABIN } from '../set/layout';
import type { Stage } from '../three/stage';

/**
 * The camera, as a film crew would run it.
 *
 * A shot is a function that says, every step, where the camera stands, what it looks at, its
 * lens and how shallow the focus is. Shots may follow actors. The director cuts to a shot or
 * moves to it over some seconds; while it moves, both shots keep updating and are blended, so
 * a move between two following shots stays smooth.
 *
 * The cabin is a cut-away set: the camera always stays on the open side (z > MIN_Z) and inside
 * the length of the cabin, so it never sees past the ends of the set.
 */
export interface Shot {
  pos: THREE.Vector3;
  target: THREE.Vector3;
  fov: number;
  /** 0 = everything sharp, 1 = full miniature blur. */
  dof: number;
}
export type ShotFn = (out: Shot, dt: number) => void;

const MIN_Z = 1.3;
const newShot = (): Shot => ({ pos: new THREE.Vector3(0, 1.45, 6.6), target: new THREE.Vector3(0, 1.1, 0), fov: 30, dof: 1 });

export class Director {
  private cur: ShotFn = (s) => { s.pos.set(0, 1.45, 6.6); s.target.set(0, 1.1, 0); s.fov = 30; s.dof = 1; };
  private prev: ShotFn | null = null;
  private readonly a = newShot();
  private readonly b = newShot();
  readonly out = newShot();
  private t = 1;
  private dur = 0;
  private curve: EaseSpec = 'sineInOut';
  private time = 0;
  private jolt = 0;
  /** Reduced motion: moves become short, no handheld drift, no jolts. */
  calm = false;

  constructor(private readonly stage: Stage) {}

  /** Switches to a shot at once. */
  cut(shot: ShotFn): void {
    this.cur = shot;
    this.prev = null;
    this.t = 1;
  }

  /** Moves to a shot over `seconds`. */
  move(shot: ShotFn, seconds: number, curve: EaseSpec = 'sineInOut'): void {
    if (this.calm) seconds = Math.min(seconds, 0.35);
    if (seconds <= 0) { this.cut(shot); return; }
    // freeze where we are now as the start of the move, unless we are already following a shot
    const snap = newShot();
    copy(snap, this.out);
    this.prev = this.t >= 1 ? this.cur : (s) => copy(s, snap);
    this.cur = shot;
    this.t = 0;
    this.dur = seconds;
    this.curve = curve;
  }

  get moving(): boolean { return this.t < 1; }

  /** A small physical jolt (something heavy lands). Amount in centimetres. */
  bump(cm: number): void { if (!this.calm) this.jolt = Math.max(this.jolt, cm / 100); }

  update(dt: number): void {
    this.time += dt;
    this.cur(this.b, dt);
    const o = this.out;
    if (this.prev && this.t < 1) {
      this.t = Math.min(1, this.t + dt / this.dur);
      this.prev(this.a, dt);
      const k = ease(this.curve)(this.t);
      o.pos.lerpVectors(this.a.pos, this.b.pos, k);
      o.target.lerpVectors(this.a.target, this.b.target, k);
      o.fov = this.a.fov + (this.b.fov - this.a.fov) * k;
      o.dof = this.a.dof + (this.b.dof - this.a.dof) * k;
      if (this.t >= 1) this.prev = null;
    } else copy(o, this.b);
    // stay on the open side of the set and inside its length
    o.pos.z = Math.max(MIN_Z, o.pos.z);
    o.pos.x = clamp(o.pos.x, CABIN.frontX + 0.6, CABIN.rearX - 0.6);
    const cam = this.stage.camera;
    cam.position.copy(o.pos);
    if (!this.calm) {
      // a little life: the camera breathes, and jolts decay quickly
      const t = this.time;
      cam.position.x += Math.sin(t * 0.43) * 0.009 + Math.sin(t * 0.17 + 1.3) * 0.006;
      cam.position.y += Math.sin(t * 0.37 + 0.6) * 0.007;
      if (this.jolt > 0.0005) {
        cam.position.y += Math.sin(t * 58) * this.jolt;
        cam.position.x += Math.cos(t * 47) * this.jolt * 0.5;
        this.jolt *= Math.exp(-dt * 9);
      }
    }
    cam.lookAt(o.target);
    if (Math.abs(cam.fov - o.fov) > 0.001) { cam.fov = o.fov; cam.updateProjectionMatrix(); }
    this.stage.focus.copy(o.target);
    this.stage.dofAmount = o.dof;
  }
}

function copy(to: Shot, from: Shot): void {
  to.pos.copy(from.pos);
  to.target.copy(from.target);
  to.fov = from.fov;
  to.dof = from.dof;
}

/* ------------------------------------------------------------------ the shot list */

const P = new THREE.Vector3();
const Q = new THREE.Vector3();

/** The standard side view of a stretch of aisle, centred on `x`. */
export function wide(x: number, o: { dist?: number; y?: number; ty?: number; fov?: number; dof?: number; dx?: number } = {}): ShotFn {
  return (s) => {
    s.pos.set(x + (o.dx ?? 0), o.y ?? 1.45, o.dist ?? 6.6);
    s.target.set(x, o.ty ?? 1.1, AISLE.z);
    s.fov = o.fov ?? 30;
    s.dof = o.dof ?? 0.8;
  };
}

/** Gameplay camera: rides along with an actor, a little ahead of where they are going. */
export function follow(a: Actor, o: { dist?: number; y?: number; ty?: number; fov?: number; lead?: number; min?: number; max?: number } = {}): ShotFn {
  let x: number | null = null;
  return (s, dt) => {
    const ahead = a.walking ? Math.sin(a.heading) * (o.lead ?? 0.7) : 0;
    const want = clamp(a.x + ahead, o.min ?? CABIN.frontX + 2.6, o.max ?? CABIN.rearX - 2.6);
    x = x === null ? want : damp(x, want, 2.6, dt);
    s.pos.set(x, o.y ?? 1.45, o.dist ?? 6.6);
    s.target.set(x, o.ty ?? 1.1, AISLE.z);
    s.fov = o.fov ?? 30;
    s.dof = 0.75;
  };
}

/** Frames a group of actors from the side; the distance grows with how far apart they are. */
export function group(actors: Actor[], o: { dist?: number; y?: number; ty?: number; fov?: number; dx?: number; pad?: number; shift?: number } = {}): ShotFn {
  let cx: number | null = null, w: number | null = null;
  return (s, dt) => {
    let lo = Infinity, hi = -Infinity;
    for (const a of actors) { lo = Math.min(lo, a.x); hi = Math.max(hi, a.x); }
    const mid = (lo + hi) / 2 + (o.shift ?? 0);
    const span = hi - lo + (o.pad ?? 1.8);
    cx = cx === null ? mid : damp(cx, mid, 3, dt);
    w = w === null ? span : damp(w, span, 3, dt);
    const fov = o.fov ?? 28;
    // distance at which `span` metres fill about 70% of a 16:9 frame
    const dist = o.dist ?? clamp(w / (2 * Math.tan((fov * Math.PI) / 360) * 1.78 * 0.7), 3.2, 7.5);
    s.pos.set(cx + (o.dx ?? 0), o.y ?? 1.4, dist);
    s.target.set(cx, o.ty ?? 1.12, AISLE.z - 0.15);
    s.fov = fov;
    s.dof = 0.85;
  };
}

/**
 * A closer shot of one actor's face, from three-quarters: `side` -1 = camera toward the cockpit
 * side of them, +1 = toward the tail side.
 */
export function face(a: Actor, o: { side?: number; dist?: number; rise?: number; fov?: number; ty?: number; lift?: number } = {}): ShotFn {
  return (s) => {
    a.eyePoint(P);
    const dist = o.dist ?? 2.6;
    const side = o.side ?? 0;
    s.target.set(P.x, P.y + (o.ty ?? -0.12), P.z);
    s.pos.set(P.x + side * dist * 0.42, P.y + (o.rise ?? 0.05) + (o.lift ?? 0), Math.max(MIN_Z, P.z + dist));
    s.fov = o.fov ?? 26;
    s.dof = 1;
  };
}

/** Two actors in one close frame (a conversation across a short distance). */
export function two(a: Actor, b: Actor, o: { dist?: number; fov?: number; favour?: number; rise?: number; dx?: number } = {}): ShotFn {
  return (s) => {
    a.eyePoint(P);
    b.eyePoint(Q);
    const f = o.favour ?? 0.5;
    const tx = P.x + (Q.x - P.x) * f, ty = P.y + (Q.y - P.y) * f, tz = P.z + (Q.z - P.z) * f;
    const dist = o.dist ?? Math.max(3.0, Math.abs(Q.x - P.x) * 1.9 + 1.6);
    s.target.set(tx, ty - 0.18, tz);
    s.pos.set(tx + (o.dx ?? 0), ty + (o.rise ?? 0.08), Math.max(MIN_Z, tz + dist));
    s.fov = o.fov ?? 27;
    s.dof = 0.95;
  };
}

/** An insert: a close look at a thing (a cup, a window, a tank). */
export function insert(point: () => THREE.Vector3, o: { dist?: number; rise?: number; dx?: number; fov?: number } = {}): ShotFn {
  return (s) => {
    const p = point();
    const dist = o.dist ?? 1.7;
    s.target.copy(p);
    s.pos.set(p.x + (o.dx ?? 0), p.y + (o.rise ?? 0.25), Math.max(MIN_Z, p.z + dist));
    s.fov = o.fov ?? 24;
    s.dof = 1;
  };
}

/** A fixed camera position and target. */
export function fixed(pos: [number, number, number], target: [number, number, number], fov = 30, dof = 0.9): ShotFn {
  return (s) => {
    s.pos.set(...pos);
    s.target.set(...target);
    s.fov = fov;
    s.dof = dof;
  };
}
