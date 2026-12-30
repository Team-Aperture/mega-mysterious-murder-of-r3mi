import * as THREE from 'three';
import type { Tier } from '../three/stage';
import type { LightState } from './cabin';
import { AMBIENT, GLOSS } from './kit';
import { AISLE, CABIN, rowX } from './layout';

/**
 * The cabin's light, as a small mixing desk.
 *
 * Real lights are few (a phone pays for each one in every pixel): ONE directional light with
 * shadows that stands in for the ceiling wash, a hemisphere fill, and four small point lights
 * without shadows for the reading lamps. Everything else that glows is a *channel*: a colour
 * that lamps, signs, light pools and halos multiply into their own tint. A lighting state is a
 * row of values for the lights and the channels; changing the state fades every value over
 * `FADE` seconds.
 */
export const FADE = 1.2;

/** Channels that set pieces listen to. Each is a linear RGB level (1 = nominal brightness). */
export type Chan =
  | 'strip'    // ceiling light strip above the aisle
  | 'wash'     // indirect light on the lining (under the bins, around the strip)
  | 'path'     // floor path lights
  | 'sign'     // seatbelt and exit signs (never off)
  | 'screen'   // info screens
  | 'read13' | 'read14' | 'read15'   // reading lamps over the three story rows
  | 'reader'   // the one passenger who reads at night (row 17)
  | 'readRest' // every other reading lamp
  | 'entry'    // downlights over the door area
  | 'galley'   // work light in the galley niche
  | 'cabin'    // what the interior looks like from a window pane (reflections, highlights on rain)
  | 'outside'; // the night's own glow around an open window (it only shows when the cabin is dark)

type Vec = readonly [number, number, number];
interface Mood {
  key: Vec; keyI: number;
  sky: Vec; ground: Vec; hemiI: number;
  /** Share of the studio environment's diffuse light that reaches the set. */
  env: number;
  /** Point light intensities (candela): rows 13, 14, 15 and the reader. */
  points: readonly [number, number, number, number];
  chan: Record<Chan, Vec>;
}

const lin = (hex: number, gain = 1): Vec => {
  const c = new THREE.Color(hex);
  return [c.r * gain, c.g * gain, c.b * gain];
};
const OFF: Vec = [0, 0, 0];

const WARM = 0xffc98a;

export const MOODS: Record<LightState, Mood> = {
  // night boarding: clear, cool from above, warm where people sit
  boarding: {
    key: lin(0xdfe9ff), keyI: 2.6,
    sky: lin(0xc9d6f5), ground: lin(0x2b2d3a), hemiI: 0.4,
    env: 0.34,
    points: [1.3, 1.3, 1.3, 0],
    chan: {
      strip: lin(0xe4efff, 2.2),
      wash: lin(0xcfe0ff, 0.42),
      path: lin(0xbcd6ff, 0.55),
      sign: [1, 1, 1],
      screen: [0.95, 0.95, 0.95],
      read13: lin(WARM, 1), read14: lin(WARM, 1), read15: lin(WARM, 1),
      reader: OFF,
      readRest: OFF,
      entry: lin(0xfff0d8, 1),
      galley: lin(0xffe2b8, 1),
      cabin: lin(0xcfe0ff, 0.8),
      outside: lin(0x3a5cff, 0.12),
    },
  },
  // lights dimmed for sleeping: blue and violet, practicals glow
  night: {
    key: lin(0x7088ff), keyI: 0.5,
    sky: lin(0x30409a), ground: lin(0x1a1030), hemiI: 0.42,
    env: 0.12,
    points: [0, 0, 0, 1.2],
    chan: {
      strip: lin(0x4a62e8, 0.2),
      wash: lin(0x5a3cff, 0.13),
      path: lin(0xa8ceff, 1.9),
      sign: [1, 1, 1],
      screen: [1.25, 1.25, 1.25],
      read13: OFF, read14: OFF, read15: OFF,
      reader: lin(WARM, 1),
      readRest: OFF,
      entry: lin(0x6f7cff, 0.12),
      galley: lin(0xffd9a8, 0.55),
      cabin: lin(0x4050c8, 0.16),
      outside: lin(0x3a5cff, 1),
    },
  },
  // everything on, a little brighter and whiter than boarding
  alert: {
    key: lin(0xf6f8ff), keyI: 3.0,
    sky: lin(0xe6ebf8), ground: lin(0x3a3c46), hemiI: 0.56,
    env: 0.5,
    points: [1.4, 1.4, 1.4, 1.4],
    chan: {
      strip: lin(0xf6f9ff, 3.4),
      wash: lin(0xe6eeff, 0.46),
      path: lin(0xcfe2ff, 0.9),
      sign: [1.08, 1.08, 1.08],
      screen: [1, 1, 1],
      read13: lin(WARM, 1.1), read14: lin(WARM, 1.1), read15: lin(WARM, 1.1),
      reader: lin(WARM, 1.1),
      readRest: lin(WARM, 1),
      entry: lin(0xfff4e4, 1.2),
      galley: lin(0xffe8c8, 1.1),
      cabin: lin(0xe6eeff, 1),
      outside: lin(0x3a5cff, 0.08),
    },
  },
};

const CHANS = Object.keys(MOODS.boarding.chan) as Chan[];
/** Layout of the flat value array: key rgb+i, sky rgb, ground rgb, hemi i, 4 points, env, then channels. */
const N_FIXED = 16;
const N = N_FIXED + CHANS.length * 3;

function flatten(m: Mood, out: Float32Array): void {
  out.set([...m.key, m.keyI, ...m.sky, ...m.ground, m.hemiI, ...m.points, m.env], 0);
  CHANS.forEach((c, i) => out.set(m.chan[c], N_FIXED + i * 3));
}

/** Rows whose reading lamps are real point lights, in the order of `Mood.points`. */
export const LAMP_ROWS = [13, 14, 15, 17] as const;

export class Rig {
  readonly key = new THREE.DirectionalLight(0xffffff, 1);
  readonly hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 1);
  readonly points: THREE.PointLight[] = [];
  state: LightState = 'boarding';
  private readonly from = new Float32Array(N);
  private readonly to = new Float32Array(N);
  private readonly cur = new Float32Array(N);
  private t = 1;
  private readonly listeners: Array<() => void> = [];
  private glow = true;

  constructor(parent: THREE.Object3D) {
    // the wash from the ceiling: from above and from the open side, so that shadows fall onto
    // the seats and the far wall and faces are lit for the camera
    const dir = new THREE.Vector3(0.2, 1, 0.62).normalize();
    const target = new THREE.Vector3((CABIN.frontX + CABIN.rearX) / 2, 1.0, -0.6);
    this.key.target.position.copy(target);
    this.key.position.copy(target).addScaledVector(dir, 7);
    // the shadow camera is rolled so that the cabin runs along its x axis, and fitted to the
    // box that holds the set and whoever stands in the aisle
    const s = this.key.shadow;
    const right = new THREE.Vector3(1, 0, 0).addScaledVector(dir, -dir.x).normalize();
    const up = new THREE.Vector3().crossVectors(dir, right);
    const cam = s.camera;
    cam.up.copy(up);
    const lo = new THREE.Vector3(CABIN.frontX - 0.2, -0.05, CABIN.wallZ - 0.12);
    const hi = new THREE.Vector3(CABIN.rearX + 0.2, 2.45, AISLE.near + 0.4);
    const box = { l: Infinity, r: -Infinity, b: Infinity, t: -Infinity, n: Infinity, f: -Infinity };
    for (let i = 0; i < 8; i++) {
      const d = new THREE.Vector3(i & 1 ? hi.x : lo.x, i & 2 ? hi.y : lo.y, i & 4 ? hi.z : lo.z).sub(this.key.position);
      const x = d.dot(right), y = d.dot(up), z = -d.dot(dir);
      box.l = Math.min(box.l, x); box.r = Math.max(box.r, x);
      box.b = Math.min(box.b, y); box.t = Math.max(box.t, y);
      box.n = Math.min(box.n, z); box.f = Math.max(box.f, z);
    }
    cam.left = box.l; cam.right = box.r; cam.bottom = box.b; cam.top = box.t;
    cam.near = Math.max(0.5, box.n - 0.3);
    cam.far = box.f + 0.3;
    cam.updateProjectionMatrix();
    s.bias = -0.0006;
    s.normalBias = 0.022;
    s.radius = 2.2;
    s.mapSize.set(2048, 2048);
    this.key.castShadow = true;
    parent.add(this.key, this.key.target, this.hemi);
    for (const row of LAMP_ROWS) {
      const p = new THREE.PointLight(WARM, 0, 2.7, 2);
      p.position.set(rowX(row) + 0.02, CABIN.binY - 0.05, CABIN.binZ - 0.12);
      p.castShadow = false;
      this.points.push(p);
      parent.add(p);
    }
    flatten(MOODS.boarding, this.cur);
    this.from.set(this.cur);
    this.to.set(this.cur);
    this.apply();
  }

  /** Calls `fn` whenever channel values change (and once now). */
  listen(fn: () => void): void {
    this.listeners.push(fn);
    fn();
  }

  /** Current level of a channel, written into `out`. */
  chan(name: Chan, out: number[] | Float32Array = TMP): number[] | Float32Array {
    const o = N_FIXED + CHANS.indexOf(name) * 3;
    out[0] = this.cur[o];
    out[1] = this.cur[o + 1];
    out[2] = this.cur[o + 2];
    return out;
  }

  set(state: LightState, instant = false): void {
    this.state = state;
    this.from.set(this.cur);
    flatten(MOODS[state], this.to);
    this.t = instant ? 1 : 0;
    if (instant) { this.cur.set(this.to); this.apply(); }
  }

  update(dt: number): void {
    if (this.t >= 1) return;
    this.t = Math.min(1, this.t + dt / FADE);
    const k = this.t * this.t * (3 - 2 * this.t);
    for (let i = 0; i < N; i++) this.cur[i] = this.from[i] + (this.to[i] - this.from[i]) * k;
    this.apply();
  }

  applyTier(tier: Tier): void {
    const s = this.key.shadow;
    this.key.castShadow = tier.shadows > 0;
    if (tier.shadows > 0 && s.mapSize.x !== tier.shadows) {
      s.mapSize.set(tier.shadows, tier.shadows);
      s.map?.dispose();
      s.map = null;
    }
    this.glow = tier.glowLights;
    for (const p of this.points) p.visible = this.glow;
  }

  private apply(): void {
    const c = this.cur;
    this.key.color.setRGB(c[0], c[1], c[2]);
    this.key.intensity = c[3];
    this.hemi.color.setRGB(c[4], c[5], c[6]);
    this.hemi.groundColor.setRGB(c[7], c[8], c[9]);
    this.hemi.intensity = c[10];
    for (let i = 0; i < 4; i++) this.points[i].intensity = c[11 + i];
    AMBIENT.value = c[15];
    GLOSS.value = Math.min(1, 0.22 + 1.15 * c[15]);
    for (const fn of this.listeners) fn();
  }
}

const TMP = [0, 0, 0];
