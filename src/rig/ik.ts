import * as THREE from 'three';
import type { Rig } from './rig';

/**
 * Analytic two-bone IK (shoulder–elbow–wrist, hip–knee–ankle).
 *
 * `solve` puts the end bone's origin on a target given in the space of the upper bone's
 * PARENT, bending toward `pole`. With a weight below 1 the bones are turned only part of the way
 * from where forward kinematics had put them, so clips can fade a hand onto a contact point and
 * off again without a pop.
 */
export interface LimbDef {
  name: string;
  upper: string;
  lower: string;
  end: string;
  /** Where the middle joint bends to, as a direction in the space of the upper bone's parent. */
  pole: [number, number, number];
}

const T = new THREE.Vector3();
const TH = new THREE.Vector3();
const P = new THREE.Vector3();
const N = new THREE.Vector3();
const ELBOW = new THREE.Vector3();
const EH = new THREE.Vector3();
const V = new THREE.Vector3();
const C = new THREE.Vector3();
const M1 = new THREE.Matrix4();
const M2 = new THREE.Matrix4();
const QR = new THREE.Quaternion();
const QI = new THREE.Quaternion();
const FK_ELBOW = new THREE.Vector3();
const Q_UP = new THREE.Quaternion();
const Q_LO = new THREE.Quaternion();

export class Limb {
  readonly upper: THREE.Object3D;
  readonly lower: THREE.Object3D;
  readonly end: THREE.Object3D;
  /** Bone lengths. */
  readonly a: number;
  readonly b: number;
  readonly pole = new THREE.Vector3();
  private readonly restUpper: THREE.Quaternion;
  private readonly restLower: THREE.Quaternion;
  /** Rest direction of the upper bone, and its bend-plane normal, in parent space. */
  private readonly d0 = new THREE.Vector3();
  private readonly n0 = new THREE.Vector3();
  /** Rest direction of the lower bone in the upper bone's space. */
  private readonly l0 = new THREE.Vector3();
  private readonly restBasisInv = new THREE.Matrix4();
  private readonly lowerOffset: THREE.Vector3;
  private readonly endOffset: THREE.Vector3;

  constructor(rig: Rig, readonly def: LimbDef) {
    const iu = rig.boneIndex(def.upper), il = rig.boneIndex(def.lower), ie = rig.boneIndex(def.end);
    this.upper = rig.bones[iu];
    this.lower = rig.bones[il];
    this.end = rig.bones[ie];
    this.restUpper = rig.restQuat[iu];
    this.restLower = rig.restQuat[il];
    this.lowerOffset = rig.restPos[il];
    this.endOffset = rig.restPos[ie];
    this.a = this.lowerOffset.length();
    this.b = this.endOffset.length();
    this.pole.set(...def.pole).normalize();
    this.d0.copy(this.lowerOffset).normalize().applyQuaternion(this.restUpper);
    // the part of the pole that is perpendicular to the bone
    P.copy(this.pole).addScaledVector(this.d0, -this.pole.dot(this.d0));
    if (P.lengthSq() < 1e-8) throw new Error(`limb ${def.name}: pole is parallel to the rest bone`);
    P.normalize();
    this.n0.crossVectors(this.d0, P).normalize();
    C.crossVectors(this.d0, this.n0);
    M1.makeBasis(this.d0, this.n0, C);
    this.restBasisInv.copy(M1).transpose();
    this.l0.copy(this.endOffset).normalize().applyQuaternion(this.restLower);
  }

  get reach(): number { return this.a + this.b; }

  /** Current end position (from the bones' present rotations) in the upper bone's parent space. */
  endInParent(out: THREE.Vector3): THREE.Vector3 {
    FK_ELBOW.copy(this.lowerOffset).applyQuaternion(this.upper.quaternion).add(this.upper.position);
    QR.copy(this.upper.quaternion).multiply(this.lower.quaternion);
    return out.copy(this.endOffset).applyQuaternion(QR).add(FK_ELBOW);
  }

  /**
   * @param target end position in the space of the upper bone's parent
   * @param weight 0 leaves the pose alone, 1 reaches the target exactly
   * @param pole optional bend direction for this solve (parent space)
   *
   * With a weight in between, the limb is solved completely and each bone is then turned only that
   * part of the way from where it was. Blending rotations (rather than the target and the bend
   * direction) means a fade never passes through a pose where the elbow has nowhere to point, so
   * it cannot flip half-way.
   */
  solve(target: THREE.Vector3, weight = 1, pole?: THREE.Vector3): void {
    if (weight <= 0) return;
    const origin = this.upper.position;
    P.copy(pole ?? this.pole);
    T.copy(target);
    const partial = weight < 1;
    if (partial) { Q_UP.copy(this.upper.quaternion); Q_LO.copy(this.lower.quaternion); }
    T.sub(origin);
    let d = T.length();
    if (d < 1e-5) { T.set(0, -1e-5, 0); d = 1e-5; }
    TH.copy(T).multiplyScalar(1 / d);
    const { a, b } = this;
    d = Math.min(Math.max(d, Math.abs(a - b) + 1e-4), a + b - 1e-4);
    // pole, made perpendicular to the shoulder-to-target line
    P.addScaledVector(TH, -P.dot(TH));
    if (P.lengthSq() < 1e-8) {
      // degenerate: target lies along the pole; fall back to the rest pole direction
      P.crossVectors(this.n0, TH);
    }
    P.normalize();
    const x = (a * a - b * b + d * d) / (2 * d);
    const h = Math.sqrt(Math.max(0, a * a - x * x));
    ELBOW.copy(TH).multiplyScalar(x).addScaledVector(P, h);
    EH.copy(ELBOW).normalize();
    N.crossVectors(TH, P).normalize();
    // upper bone: rest frame (d0, n0) -> solved frame (elbow direction, plane normal)
    C.crossVectors(EH, N);
    M2.makeBasis(EH, N, C).multiply(this.restBasisInv);
    QR.setFromRotationMatrix(M2);
    this.upper.quaternion.copy(QR).multiply(this.restUpper);
    // lower bone: point at the (clamped) target, expressed in the upper bone's space
    V.copy(TH).multiplyScalar(d).sub(ELBOW).normalize();
    QI.copy(this.upper.quaternion).invert();
    V.applyQuaternion(QI);
    QR.setFromUnitVectors(this.l0, V);
    this.lower.quaternion.copy(QR).multiply(this.restLower);
    if (partial) {
      this.upper.quaternion.copy(Q_UP.slerp(this.upper.quaternion, weight));
      this.lower.quaternion.copy(Q_LO.slerp(this.lower.quaternion, weight));
    }
  }
}
