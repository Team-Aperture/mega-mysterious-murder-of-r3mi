import * as THREE from 'three';
import { damp } from '../engine/math';
import { glass } from '../three/materials';

/**
 * The robots' single eye: a glowing ring and core behind dark glass, with two shutter lids.
 * It is drawn by a small shader, so it stays sharp at any distance and every expression is a
 * handful of numbers that blend smoothly.
 *
 * The expression vocabulary follows the earlier games (neutral, happy, curious, suspicious,
 * annoyed, panic, sad, sleepy …). The light it gives off is real: the eye carries a point
 * light, and its brightness goes through the bloom.
 */
export interface EyeState {
  /** Upper lid edge at the centre (1.2 = fully open, 0 = half closed, -1.2 = shut). */
  top: number;
  /** Upper lid curvature (positive: lid droops at the sides, like a relaxed lid). */
  topCurve: number;
  /** Upper lid slant (positive: lower on the outer side; sad or worried). */
  topTilt: number;
  /** Lower lid edge at the centre (-1.2 = fully open). */
  bot: number;
  /** Lower lid curvature (negative: an arch, the "happy" eye). */
  botCurve: number;
  /** Radius of the glowing ring (in units of the eye radius). */
  ring: number;
  /** Radius of the bright core. */
  core: number;
  /** Brightness, 0 = dark. */
  power: number;
  /** 0..1 nervous trembling of the iris. */
  jitter: number;
}

export const EYE_NEUTRAL: EyeState = { top: 1.25, topCurve: 0, topTilt: 0, bot: -1.25, botCurve: 0, ring: 0.56, core: 0.2, power: 1, jitter: 0 };

export const EXPRESSIONS: Record<string, Partial<EyeState>> = {
  neutral: {},
  happy: { bot: -0.05, botCurve: -0.95, ring: 0.6, power: 1.15 },
  curious: { ring: 0.68, core: 0.24, power: 1.1 },
  attentive: { ring: 0.62, core: 0.22 },
  suspicious: { top: 0.28, topCurve: 0.1, ring: 0.5 },
  annoyed: { top: 0.2, bot: -0.2, ring: 0.5, core: 0.16 },
  deadpan: { top: 0.72, ring: 0.52, core: 0.19, power: 0.95 },
  exasperated: { top: 0.12, bot: -0.3, ring: 0.5, core: 0.15, power: 0.9 },
  anxious: { ring: 0.4, core: 0.13, jitter: 0.55, topTilt: 0.25, top: 1.0 },
  panic: { ring: 0.8, core: 0.1, jitter: 1, power: 1.25 },
  alarmed: { ring: 0.78, core: 0.26, power: 1.3 },
  sad: { top: 0.55, topTilt: 0.55, ring: 0.5, power: 0.8 },
  fond: { top: 0.85, topCurve: 0.35, bot: -0.75, botCurve: -0.25, ring: 0.58, power: 0.9 },
  amused: { bot: -0.45, botCurve: -0.5, ring: 0.58, power: 1.05 },
  sleepy: { top: 0.02, topCurve: 0.25, ring: 0.48, core: 0.15, power: 0.55 },
  closed: { top: -1.25, power: 0.35 },
  off: { top: 1.25, ring: 0.5, core: 0.18, power: 0 },
};

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv * 2.0 - 1.0;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const FRAG = /* glsl */ `
varying vec2 vUv;
uniform vec3 uColor;
uniform vec4 uLid;    // top, topCurve, bot, botCurve
uniform float uTilt;
uniform vec3 uIris;   // ring radius, core radius, ring width
uniform vec2 uLook;
uniform float uPower;
uniform float uArc;   // 1 = full ring, <1 = the ring is a crescent below the core (V-TGM)
uniform float uGlint;
#include <common>
void main() {
  vec2 p = vUv;
  float r0 = length(p);
  if (r0 > 1.0) discard;
  float aa = fwidth(r0) * 1.5 + 0.004;
  // the dark glass, a little lighter toward the middle, with faint concentric machining
  float groove = 0.5 + 0.5 * cos(r0 * 46.0);
  vec3 col = vec3(0.010, 0.011, 0.014) + vec3(0.012) * (1.0 - r0) + vec3(0.006) * groove * smoothstep(0.25, 0.9, r0);
  // iris
  vec2 q = p - uLook;
  float r = length(q);
  float ring = smoothstep(uIris.z + aa, uIris.z - aa, abs(r - uIris.x));
  float ang = atan(q.x, -q.y);                       // 0 at the bottom
  float arc = mix(smoothstep(2.3, 1.7, abs(ang)), 1.0, uArc);
  float core = smoothstep(uIris.y + aa, uIris.y - aa, r);
  float halo = exp(-r * r / max(1e-4, uIris.y * uIris.y * 3.2));
  float haze = exp(-r * r / (uIris.x * uIris.x * 1.4));
  vec3 lit = uColor * (ring * arc * 1.75 + halo * 0.95 + haze * 0.1) + vec3(1.0, 0.98, 0.94) * core * 2.3;
  // lids: straight shutters that can curve and slant
  float topEdge = uLid.x - uLid.y * p.x * p.x - uTilt * p.x;
  float botEdge = uLid.z - uLid.w * p.x * p.x;
  float open = smoothstep(topEdge + aa, topEdge - aa, p.y) * smoothstep(botEdge - aa, botEdge + aa, p.y);
  vec3 lid = vec3(0.022, 0.022, 0.028) + vec3(0.02) * smoothstep(0.05, 0.0, abs(p.y - topEdge)) ;
  col = mix(lid, col + lit * uPower, open);
  // a soft dark rim so the disc sits in its bezel
  col *= smoothstep(1.0, 0.88, r0) * 0.7 + 0.3;
  // a painted glint: the glass catches a light from the upper left
  vec2 gp = p - vec2(-0.42, 0.46);
  col += vec3(0.5, 0.56, 0.6) * smoothstep(0.2, 0.02, length(gp * vec2(1.0, 1.9))) * uGlint;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export interface OpticOpts {
  radius: number;
  color: number;
  /** 1 = full ring (R-3MI), lower = crescent (V-TGM). */
  arc?: number;
  /** Relative width of the ring line. */
  ringWidth?: number;
  /** How far the iris can travel (fraction of the radius). */
  travel?: number;
  /** Light the eye throws on its surroundings (candela-ish; 0 = none). */
  light?: number;
  /** Bulge of a real glass dome over the eye (0 = none, the default). */
  dome?: number;
  /** Strength of the painted glint on the glass. */
  glint?: number;
}

export class Optic {
  readonly group = new THREE.Group();
  readonly state: EyeState = { ...EYE_NEUTRAL };
  readonly target: EyeState = { ...EYE_NEUTRAL };
  readonly light: THREE.PointLight | null;
  /** Where the iris wants to be (-1..1); set by the actor's look-at. */
  lookX = 0;
  lookY = 0;
  /** Multiplies the brightness (power-down, flicker). */
  dim = 1;
  private readonly mat: THREE.ShaderMaterial;
  private readonly lightBase: number;
  private readonly travel: number;
  private lx = 0;
  private ly = 0;
  private t = 0;
  private blink = 0;
  private nextBlink = 3;
  private seed = 1;
  /** Set to false for characters that never blink (or while asleep). */
  blinks = true;

  constructor(readonly o: OpticOpts) {
    this.travel = o.travel ?? 0.2;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uColor: { value: new THREE.Color(o.color) },
        uLid: { value: new THREE.Vector4(1.25, 0, -1.25, 0) },
        uTilt: { value: 0 },
        uIris: { value: new THREE.Vector3(0.56, 0.2, o.ringWidth ?? 0.07) },
        uLook: { value: new THREE.Vector2() },
        uPower: { value: 1 },
        uArc: { value: o.arc ?? 1 },
        uGlint: { value: o.glint ?? 0.55 },
      },
    });
    const face = new THREE.Mesh(new THREE.CircleGeometry(o.radius, 48), this.mat);
    this.group.add(face);
    if ((o.dome ?? 0) > 0) {
      // a shallow glass dome: gives the eye a real highlight that moves with the camera
      const k = o.dome ?? 0;
      const R = o.radius * (1 + k * k) / (2 * k);
      const cap = new THREE.Mesh(
        new THREE.SphereGeometry(R, 32, 12, 0, Math.PI * 2, 0, Math.asin(Math.min(1, o.radius / R))),
        glass(0xffffff, 0.06),
      );
      cap.rotation.x = Math.PI / 2;
      cap.position.z = -(R - o.radius * k);
      cap.renderOrder = 2;
      this.group.add(cap);
    }
    this.lightBase = o.light ?? 0;
    this.light = this.lightBase > 0 ? new THREE.PointLight(o.color, this.lightBase, 3.2, 1.8) : null;
    if (this.light) {
      // a little in front of the glass, so it lights the face and whatever he looks at
      this.light.position.z = o.radius * 2.6;
      this.group.add(this.light);
    }
  }

  /** Sets the expression to blend to. Unknown names fall back to neutral. */
  express(name: string, table: Record<string, Partial<EyeState>> = EXPRESSIONS, instant = false): void {
    Object.assign(this.target, EYE_NEUTRAL, table[name] ?? EXPRESSIONS[name] ?? {});
    if (instant) Object.assign(this.state, this.target);
  }

  reset(seed = 1): void {
    Object.assign(this.state, this.target);
    this.lx = this.lookX;
    this.ly = this.lookY;
    this.t = 0;
    this.blink = 0;
    this.seed = seed;
    this.nextBlink = 2.5 + this.rand() * 3;
    this.write();
  }

  private rand(): number {
    // small deterministic generator, so replays blink at the same moments
    this.seed = (this.seed * 1664525 + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  update(dt: number): void {
    const s = this.state, g = this.target;
    const k = 14;
    s.top = damp(s.top, g.top, k, dt);
    s.topCurve = damp(s.topCurve, g.topCurve, k, dt);
    s.topTilt = damp(s.topTilt, g.topTilt, k, dt);
    s.bot = damp(s.bot, g.bot, k, dt);
    s.botCurve = damp(s.botCurve, g.botCurve, k, dt);
    s.ring = damp(s.ring, g.ring, 10, dt);
    s.core = damp(s.core, g.core, 10, dt);
    s.power = damp(s.power, g.power, 8, dt);
    s.jitter = damp(s.jitter, g.jitter, 6, dt);
    this.lx = damp(this.lx, this.lookX, 16, dt);
    this.ly = damp(this.ly, this.lookY, 16, dt);
    this.t += dt;
    if (this.blinks && s.power > 0.2 && g.top > 0.4) {
      this.nextBlink -= dt;
      if (this.nextBlink <= 0) { this.blink = 0.16; this.nextBlink = 2.2 + this.rand() * 4.2; }
    }
    if (this.blink > 0) this.blink = Math.max(0, this.blink - dt);
    this.write();
  }

  private write(): void {
    const s = this.state, u = this.mat.uniforms;
    // a blink: the upper lid comes down and goes up again
    const b = this.blink > 0 ? Math.sin((1 - this.blink / 0.16) * Math.PI) : 0;
    (u.uLid.value as THREE.Vector4).set(s.top - b * (s.top + 1.3), s.topCurve, s.bot, s.botCurve);
    u.uTilt.value = s.topTilt;
    (u.uIris.value as THREE.Vector3).setX(s.ring).setY(s.core);
    const j = s.jitter * 0.035;
    const jx = j ? Math.sin(this.t * 61.3) * j + Math.sin(this.t * 23.7) * j * 0.6 : 0;
    const jy = j ? Math.cos(this.t * 47.9) * j : 0;
    (u.uLook.value as THREE.Vector2).set(this.lx * this.travel + jx, this.ly * this.travel + jy);
    const flick = s.jitter > 0.6 ? 0.9 + 0.1 * Math.sin(this.t * 80) : 1;
    const power = s.power * this.dim * flick;
    u.uPower.value = power;
    if (this.light) this.light.intensity = this.lightBase * power * (1 - b * 0.7);
  }

  /** Current brightness (0..~1.3), for things that should follow the eye (rim glows). */
  get power(): number { return this.mat.uniforms.uPower.value as number; }
}
