import * as THREE from 'three';
import { Spring } from '../engine/spring';
import { glass, joint } from '../three/materials';
import { disc, mesh, noShadow } from '../three/geo';

/**
 * The glass tank both robots carry: a cylinder of glowing liquid with bubbles.
 *
 * The liquid is a shader on a cylinder: bubbles rise, the level is cut off by a plane that
 * tilts when the tank is moved (a spring drives the tilt), and `sparkle` turns the calm liquid
 * into something that fizzes like a dissolving tablet. In this story that is a plot point.
 *
 * The tank's own space: the cylinder stands along +Y, centred on the origin.
 */
export interface TankOpts {
  radius: number;
  height: number;
  color: number;
  /** Fill level 0..1. */
  level?: number;
  /** Cap thickness. */
  cap?: number;
}

const VERT = /* glsl */ `
varying vec3 vPos;
varying vec3 vNormal;
varying vec3 vView;
void main() {
  vPos = position;
  vNormal = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vView = normalize(-mv.xyz);
  gl_Position = projectionMatrix * mv;
}`;

const FRAG = /* glsl */ `
varying vec3 vPos;
varying vec3 vNormal;
varying vec3 vView;
uniform vec3 uColor;
uniform float uTime;
uniform float uLevel;   // surface height (object space y)
uniform float uBottom;
uniform vec2 uTilt;     // surface slope in x and z
uniform float uGlow;
uniform float uSparkle;
uniform float uRadius;
#include <common>
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// one layer of rising bubbles on the cylinder wall
float bubbles(vec2 uv, float scale, float speed, float density) {
  vec2 g = vec2(uv.x * scale, uv.y * scale - uTime * speed);
  vec2 id = floor(g);
  vec2 f = fract(g) - 0.5;
  float h = hash(id);
  if (h > density) return 0.0;
  vec2 o = vec2(hash(id + 7.3), hash(id + 3.1)) - 0.5;
  f -= o * 0.55;
  float r = mix(0.10, 0.26, hash(id + 1.7));
  return smoothstep(r, r * 0.55, length(f));
}
void main() {
  float surf = uLevel + dot(uTilt, vPos.xz);
  if (vPos.y > surf) discard;
  float h = clamp((vPos.y - uBottom) / max(1e-4, uLevel - uBottom), 0.0, 1.0);
  float ang = atan(vPos.x, vPos.z);
  vec2 uv = vec2(ang / 6.2831853 * 6.0, vPos.y / uRadius * 0.5);
  float calm = bubbles(uv, 5.0, 0.35, 0.16) + bubbles(uv + 3.7, 8.0, 0.55, 0.12) * 0.7;
  float fizz = bubbles(uv + 1.3, 15.0, 1.3, 0.55) + bubbles(uv + 9.1, 22.0, 1.9, 0.5) * 0.8;
  float b = calm + fizz * uSparkle;
  // a volume look: brighter in the middle of the silhouette and toward the surface
  float facing = clamp(dot(normalize(vNormal), normalize(vView)), 0.0, 1.0);
  float depth = mix(0.35, 1.0, pow(facing, 0.8));
  vec3 deep = uColor * 0.32;
  vec3 bright = uColor * (1.0 + 0.35 * uSparkle);
  vec3 col = mix(deep, bright, smoothstep(0.0, 1.0, h) * 0.75 + 0.25) * depth;
  col += vec3(1.0) * b * (0.55 + 0.6 * uSparkle);
  // meniscus line
  col += uColor * smoothstep(0.012, 0.0, surf - vPos.y) * 0.9;
  gl_FragColor = vec4(col * uGlow, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Tank {
  readonly group = new THREE.Group();
  /** 0 = calm, 1 = fizzing. Blends by itself toward `sparkleTarget`. */
  sparkle = 0;
  sparkleTarget = 0;
  /** Brightness of the liquid. */
  glow = 1.15;
  level: number;
  private readonly mat: THREE.ShaderMaterial;
  private readonly surface: THREE.Mesh;
  private readonly tiltX = new Spring(0, 1.7, 0.22);
  private readonly tiltZ = new Spring(0, 1.7, 0.22);
  private readonly last = new THREE.Vector3();
  private readonly vel = new THREE.Vector3();
  private readonly tmp = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private started = false;
  private time = 0;
  private readonly bottom: number;
  private readonly innerH: number;
  /** Tablets on their way down: they sink, lie on the bottom and dissolve. */
  private readonly tablets: Array<{ mesh: THREE.Mesh; t: number; x: number; z: number; spin: number }> = [];
  private dropped = 0;

  constructor(readonly o: TankOpts) {
    const cap = o.cap ?? o.radius * 0.38;
    const r = o.radius, h = o.height;
    this.level = o.level ?? 0.62;
    this.bottom = -h / 2 + cap;
    this.innerH = h - cap * 2;
    const g = this.group;
    // caps
    disc(joint(), g, [0, h / 2 - cap / 2, 0], r * 1.12, cap, 'y', 0.3);
    disc(joint(), g, [0, -h / 2 + cap / 2, 0], r * 1.12, cap, 'y', 0.3);
    // liquid
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uColor: { value: new THREE.Color(o.color) },
        uTime: { value: 0 },
        uLevel: { value: 0 },
        uBottom: { value: this.bottom },
        uTilt: { value: new THREE.Vector2() },
        uGlow: { value: 1.15 },
        uSparkle: { value: 0 },
        uRadius: { value: r },
      },
      side: THREE.FrontSide,
    });
    const liquid = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.86, r * 0.86, this.innerH, 28, 1, true), this.mat);
    liquid.position.y = this.bottom + this.innerH / 2;
    g.add(liquid);
    // the surface of the liquid: a disc that tilts
    this.surface = new THREE.Mesh(new THREE.CircleGeometry(r * 0.86, 28), new THREE.MeshBasicMaterial({ color: new THREE.Color(o.color).multiplyScalar(1.5), side: THREE.DoubleSide }));
    g.add(this.surface);
    // glass
    const glassMat = glass(0xf2fff6, 0.13).clone();
    glassMat.side = THREE.FrontSide;
    glassMat.envMapIntensity = 1.25;
    const glassMesh = mesh(new THREE.CylinderGeometry(r, r, this.innerH + cap * 0.2, 28, 1, true), glassMat, g, [0, 0, 0]);
    glassMesh.renderOrder = 3;
    noShadow(glassMesh);
    liquid.castShadow = false;
    this.write();
  }

  /**
   * Drops a tablet into the tank: it sinks through the liquid, settles on the bottom and
   * dissolves. (The fizz is `sparkleTarget`; the story sets that.)
   */
  drop(): void {
    const r = this.o.radius;
    const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.2, r * 0.2, r * 0.09, 14), TABLET);
    // each one lands in a slightly different spot (deterministic: it depends on how many came before)
    const a = this.dropped * 2.4, d = r * 0.38 * ((this.dropped % 3) / 2);
    this.dropped++;
    this.tablets.push({ mesh, t: 0, x: Math.cos(a) * d, z: Math.sin(a) * d, spin: a });
    this.group.add(mesh);
  }

  reset(): void {
    for (const t of this.tablets) { this.group.remove(t.mesh); t.mesh.geometry.dispose(); }
    this.tablets.length = 0;
    this.dropped = 0;
    this.started = false;
    this.tiltX.reset(0);
    this.tiltZ.reset(0);
    this.sparkle = this.sparkleTarget;
    this.time = 0;
    this.write();
  }

  /** Call once per step, after the world matrices are up to date. */
  update(dt: number): void {
    this.time += dt;
    this.sparkle += (this.sparkleTarget - this.sparkle) * Math.min(1, dt * 1.6);
    const p = this.group.getWorldPosition(this.tmp);
    if (!this.started || dt <= 0) {
      this.last.copy(p);
      this.vel.set(0, 0, 0);
      this.started = true;
    } else {
      // the surface stands square to "effective gravity": gravity minus the tank's own
      // acceleration. Expressed in the tank's frame, that is where the surface wants to be;
      // the springs make it overshoot and slosh.
      const lim = 12, soft = 0.45;
      const vx = (p.x - this.last.x) / dt, vy = (p.y - this.last.y) / dt, vz = (p.z - this.last.z) / dt;
      const ax = Math.max(-lim, Math.min(lim, (vx - this.vel.x) / dt)) * soft;
      const ay = Math.max(-lim, Math.min(lim, (vy - this.vel.y) / dt)) * soft;
      const az = Math.max(-lim, Math.min(lim, (vz - this.vel.z) / dt)) * soft;
      this.vel.set(vx, vy, vz);
      this.last.copy(p);
      this.group.getWorldQuaternion(this.q).invert();
      this.tmp.set(ax, 9.81 + ay, az).normalize().applyQuaternion(this.q);
      this.tiltX.target = -this.tmp.x / Math.max(0.25, this.tmp.y);
      this.tiltZ.target = -this.tmp.z / Math.max(0.25, this.tmp.y);
      this.tiltX.step(dt);
      this.tiltZ.step(dt);
    }
    if (this.tablets.length) this.sink(dt);
    this.write();
  }

  private sink(dt: number): void {
    const top = this.bottom + this.innerH * this.level;
    const fall = 0.9, lie = 7;
    for (let i = this.tablets.length - 1; i >= 0; i--) {
      const t = this.tablets[i];
      t.t += dt;
      const k = Math.min(1, t.t / fall);
      // into the liquid quickly, then slower, tumbling
      const y = top + 0.03 - (top + 0.03 - this.bottom - 0.006) * (1 - (1 - k) * (1 - k));
      t.mesh.position.set(t.x * k, y, t.z * k);
      t.mesh.rotation.set(Math.sin(t.t * 9 + t.spin) * (1 - k) * 1.2, t.spin, Math.cos(t.t * 7 + t.spin) * (1 - k) * 1.2);
      const gone = Math.max(0, (t.t - fall) / lie);
      t.mesh.scale.setScalar(Math.max(0.001, 1 - gone));
      if (gone >= 1) {
        this.group.remove(t.mesh);
        t.mesh.geometry.dispose();
        this.tablets.splice(i, 1);
      }
    }
  }

  private write(): void {
    const u = this.mat.uniforms;
    const y = this.bottom + this.innerH * this.level;
    const tx = Math.max(-0.9, Math.min(0.9, this.tiltX.value));
    const tz = Math.max(-0.9, Math.min(0.9, this.tiltZ.value));
    u.uTime.value = this.time;
    u.uLevel.value = y;
    (u.uTilt.value as THREE.Vector2).set(tx, tz);
    u.uGlow.value = this.glow;
    u.uSparkle.value = this.sparkle;
    this.surface.position.y = y;
    // the disc follows the same plane: y = level + tx * x + tz * z
    this.surface.quaternion.setFromUnitVectors(Z, N.set(-tx, 1, -tz).normalize());
    (this.surface.material as THREE.MeshBasicMaterial).color.copy(u.uColor.value as THREE.Color).multiplyScalar(this.glow * (0.95 + 0.4 * this.sparkle));
  }
}
const Z = new THREE.Vector3(0, 0, 1);
const N = new THREE.Vector3();
const TABLET = new THREE.MeshStandardMaterial({ color: 0xeaf7e4, emissive: 0x9fe8b0, emissiveIntensity: 0.9, roughness: 0.7 });
