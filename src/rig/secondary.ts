import * as THREE from 'three';

/**
 * Secondary motion: things that follow the body a beat late.
 *
 * Both simulations run in WORLD space, so they react to everything: a clip, the walk, the
 * actor being moved by a cutscene. Both use fixed sub-steps, so the result does not depend on
 * the frame rate, and both can be `reset()` into their rest state (cutscene replays do that).
 */
const MAX_H = 1 / 120;
const A = new THREE.Vector3();
const B = new THREE.Vector3();
const C = new THREE.Vector3();
const Q = new THREE.Quaternion();
const QP = new THREE.Quaternion();
const M = new THREE.Matrix4();
const AX = new THREE.Vector3();

export interface SpringBoneOpts {
  /** Hz: how fast it swings back. */
  freq?: number;
  /** Damping ratio: 1 = no overshoot, 0.3 = bouncy. */
  zeta?: number;
  /** Largest deflection from the animated pose, degrees. */
  limit?: number;
  /** Extra downward pull (m/s²), for things that should hang. */
  gravity?: number;
}

/**
 * Lets a bone lag behind its parent like a pendulum with a spring: a hat on a hood, the hem of
 * a coat, a head on a thin neck. The bone's animated rotation is the rest; the spring adds a
 * deflection on top of it.
 */
export class SpringBone {
  private readonly tip = new THREE.Vector3();
  private readonly vel = new THREE.Vector3();
  private readonly tipLocal: THREE.Vector3;
  private readonly len: number;
  private started = false;
  freq: number;
  zeta: number;
  limit: number;
  gravity: number;

  /** @param tip a point on the bone, in the bone's own space, that should lag (its far end) */
  constructor(readonly bone: THREE.Object3D, tip: [number, number, number], o: SpringBoneOpts = {}) {
    this.tipLocal = new THREE.Vector3(...tip);
    this.len = this.tipLocal.length();
    this.freq = o.freq ?? 3;
    this.zeta = o.zeta ?? 0.4;
    this.limit = (o.limit ?? 35) * Math.PI / 180;
    this.gravity = o.gravity ?? 0;
  }

  reset(): void { this.started = false; this.vel.set(0, 0, 0); }

  /** Adds an impulse in world space (m/s), e.g. when something hits the hat. */
  kick(x: number, y: number, z: number): void { this.vel.x += x; this.vel.y += y; this.vel.z += z; }

  /**
   * Call after the rig pose was applied and the bone's parent has an up-to-date world matrix.
   * Reads the bone's animated rotation and overwrites it with the deflected one.
   */
  step(dt: number): void {
    const bone = this.bone;
    const parent = bone.parent!;
    // where the tip would be without the spring (world)
    A.copy(this.tipLocal).applyQuaternion(bone.quaternion).add(bone.position).applyMatrix4(parent.matrixWorld);
    if (!this.started || dt <= 0) {
      this.tip.copy(A);
      this.vel.set(0, 0, 0);
      this.started = true;
      return;
    }
    const w = 2 * Math.PI * this.freq;
    const n = Math.max(1, Math.ceil(dt / MAX_H));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      B.copy(A).sub(this.tip).multiplyScalar(w * w).addScaledVector(this.vel, -2 * this.zeta * w);
      B.y -= this.gravity;
      this.vel.addScaledVector(B, h);
      this.tip.addScaledVector(this.vel, h);
    }
    // bone origin in world space
    B.copy(bone.position).applyMatrix4(parent.matrixWorld);
    // desired direction, in parent space
    M.copy(parent.matrixWorld).invert();
    C.copy(this.tip).sub(B).transformDirection(M);
    // animated direction, in parent space
    A.copy(this.tipLocal).applyQuaternion(bone.quaternion).normalize();
    let angle = A.angleTo(C);
    if (angle > 1e-5) {
      if (angle > this.limit) {
        // clamp: turn the animated direction by exactly the limit toward the wanted one,
        // and pull the simulated tip back onto that cone
        AX.crossVectors(A, C).normalize();
        C.copy(A).applyAxisAngle(AX, this.limit);
        angle = this.limit;
        this.tip.copy(C).transformDirection(parent.matrixWorld).multiplyScalar(this.len).add(B);
        this.vel.multiplyScalar(0.6);
      }
      Q.setFromUnitVectors(A, C);
      bone.quaternion.premultiply(Q);
    }
  }
}

export interface RopeAnchor {
  /** The object the end is fixed to. */
  on: THREE.Object3D;
  /** Attachment point in that object's space. */
  at: THREE.Vector3;
  /** Direction in which the hose leaves the socket, times the "handle" length (object space). */
  out: THREE.Vector3;
}

export interface RopeOpts {
  /** How strongly each point is pulled to the rest curve (1/s²): 400 swings at about 3 Hz. */
  stiffness?: number;
  /** Damping ratio: 1 = settles without swinging, 0.3 = a few swings. */
  zeta?: number;
  gravity?: number;
}

/**
 * A hose between two sockets. Its rest shape is a cubic Bézier that leaves each socket along the
 * socket's own direction, recomputed from the sockets every step; the simulated points are
 * pulled toward that curve with inertia. So the hose always keeps a designed arc, and still
 * swings and trails when the body moves.
 */
export class Rope {
  readonly points: THREE.Vector3[] = [];
  private readonly prev: THREE.Vector3[] = [];
  private readonly rest: THREE.Vector3[] = [];
  private started = false;
  stiffness: number;
  zeta: number;
  gravity: number;

  constructor(readonly a: RopeAnchor, readonly b: RopeAnchor, readonly count = 12, o: RopeOpts = {}) {
    for (let i = 0; i < count; i++) {
      this.points.push(new THREE.Vector3());
      this.prev.push(new THREE.Vector3());
      this.rest.push(new THREE.Vector3());
    }
    this.stiffness = o.stiffness ?? 260;
    this.zeta = o.zeta ?? 0.38;
    this.gravity = o.gravity ?? 0;
  }

  reset(): void { this.started = false; }

  private computeRest(): void {
    const { a, b } = this;
    const p0 = A.copy(a.at).applyMatrix4(a.on.matrixWorld);
    const p3 = B.copy(b.at).applyMatrix4(b.on.matrixWorld);
    a.on.getWorldQuaternion(QP);
    const p1 = C.copy(a.out).applyQuaternion(QP).add(p0);
    b.on.getWorldQuaternion(QP);
    const p2 = P2.copy(b.out).applyQuaternion(QP).add(p3);
    const n = this.count;
    for (let i = 0; i < n; i++) {
      const t = i / (n - 1), u = 1 - t;
      const w0 = u * u * u, w1 = 3 * u * u * t, w2 = 3 * u * t * t, w3 = t * t * t;
      this.rest[i].set(
        p0.x * w0 + p1.x * w1 + p2.x * w2 + p3.x * w3,
        p0.y * w0 + p1.y * w1 + p2.y * w2 + p3.y * w3,
        p0.z * w0 + p1.z * w1 + p2.z * w2 + p3.z * w3,
      );
    }
  }

  /** Call when both sockets have up-to-date world matrices. */
  step(dt: number): void {
    this.computeRest();
    const n = this.count;
    if (!this.started || dt <= 0) {
      for (let i = 0; i < n; i++) { this.points[i].copy(this.rest[i]); this.prev[i].copy(this.rest[i]); }
      this.started = true;
      return;
    }
    const steps = Math.max(1, Math.ceil(dt / MAX_H));
    const h = dt / steps;
    const keep = Math.exp(-2 * this.zeta * Math.sqrt(this.stiffness) * h);
    for (let s = 0; s < steps; s++) {
      for (let i = 1; i < n - 1; i++) {
        const p = this.points[i], q = this.prev[i], r = this.rest[i];
        // the middle of the hose is softer than the parts near the sockets
        const t = i / (n - 1);
        const soft = 0.45 + 0.55 * Math.abs(2 * t - 1);
        const k = this.stiffness * soft * h * h;
        const vx = (p.x - q.x) * keep, vy = (p.y - q.y) * keep, vz = (p.z - q.z) * keep;
        q.copy(p);
        p.x += vx + (r.x - p.x) * k;
        p.y += vy + (r.y - p.y) * k - this.gravity * h * h;
        p.z += vz + (r.z - p.z) * k;
      }
    }
    this.points[0].copy(this.rest[0]);
    this.points[n - 1].copy(this.rest[n - 1]);
    this.prev[0].copy(this.rest[0]);
    this.prev[n - 1].copy(this.rest[n - 1]);
  }
}
const P2 = new THREE.Vector3();
