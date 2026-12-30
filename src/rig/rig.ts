import * as THREE from 'three';

/**
 * A rig is a tree of rigid parts ("bones"). Robots are made of rigid parts anyway, and the one
 * person in the cast wears a coat that hides everything soft, so nothing in this game needs
 * skinning: every mesh simply hangs on a bone.
 *
 * Conventions: metres, Y up, the character faces +Z and its left side is +X.
 * A pose stores, per bone, a rotation delta (rx, ry, rz), a position delta (x, y, z) and a
 * uniform scale (s), all relative to the rest pose, plus free named parameters (eye, lights,
 * IK goals). Rotation deltas are applied in the order yaw (ry), pitch (rx), roll (rz):
 *   rx > 0  nods a head forward / swings a hanging limb backward
 *   ry > 0  turns to the character's left
 *   rz > 0  tilts to the character's right / lifts a hanging left arm sideways
 */
export interface BoneDef {
  name: string;
  parent?: string;
  /** Rest position in the parent's space. */
  at: [number, number, number];
  /** Rest rotation in degrees (XYZ order). */
  rot?: [number, number, number];
}

export const CH = { rx: 0, ry: 1, rz: 2, x: 3, y: 4, z: 5, s: 6 } as const;
export type Channel = keyof typeof CH;
export const NCH = 7;

export class Pose {
  readonly v: Float32Array;
  params: Record<string, number> = {};
  constructor(readonly bones: number) {
    this.v = new Float32Array(bones * NCH);
    this.reset();
  }
  reset(): void {
    this.v.fill(0);
    for (let i = 0; i < this.bones; i++) this.v[i * NCH + CH.s] = 1;
    this.params = {};
  }
  get(bone: number, ch: Channel): number { return this.v[bone * NCH + CH[ch]]; }
  set(bone: number, ch: Channel, value: number): void { this.v[bone * NCH + CH[ch]] = value; }
  add(bone: number, ch: Channel, value: number): void { this.v[bone * NCH + CH[ch]] += value; }
  param(name: string, fallback = 0): number { return this.params[name] ?? fallback; }
}

const E = new THREE.Euler(0, 0, 0, 'YXZ');
const Q = new THREE.Quaternion();
const DEG = Math.PI / 180;

export class Rig {
  /** Everything hangs under this group; the actor moves and turns it. */
  readonly root = new THREE.Group();
  readonly bones: THREE.Group[] = [];
  readonly names: string[] = [];
  readonly parents: number[] = [];
  readonly restPos: THREE.Vector3[] = [];
  readonly restQuat: THREE.Quaternion[] = [];
  readonly pose: Pose;
  private readonly index = new Map<string, number>();

  constructor(readonly id: string, defs: BoneDef[]) {
    this.root.name = id;
    for (const d of defs) {
      if (this.index.has(d.name)) throw new Error(`rig ${id}: duplicate bone ${d.name}`);
      const g = new THREE.Group();
      g.name = d.name;
      const p = d.parent === undefined ? -1 : this.index.get(d.parent);
      if (p === undefined) throw new Error(`rig ${id}: bone ${d.name} has unknown parent ${d.parent}`);
      (p < 0 ? this.root : this.bones[p]).add(g);
      const pos = new THREE.Vector3(...d.at);
      const q = new THREE.Quaternion();
      if (d.rot) q.setFromEuler(new THREE.Euler(d.rot[0] * DEG, d.rot[1] * DEG, d.rot[2] * DEG, 'XYZ'));
      g.position.copy(pos);
      g.quaternion.copy(q);
      this.index.set(d.name, this.bones.length);
      this.bones.push(g);
      this.names.push(d.name);
      this.parents.push(p);
      this.restPos.push(pos);
      this.restQuat.push(q);
    }
    this.pose = new Pose(this.bones.length);
  }

  has(name: string): boolean { return this.index.has(name); }
  boneIndex(name: string): number {
    const i = this.index.get(name);
    if (i === undefined) throw new Error(`rig ${this.id}: no bone "${name}"`);
    return i;
  }
  bone(name: string): THREE.Group { return this.bones[this.boneIndex(name)]; }

  /** Writes a pose into the bone transforms. */
  apply(pose: Pose = this.pose): void {
    const v = pose.v;
    for (let i = 0; i < this.bones.length; i++) {
      const o = i * NCH;
      const b = this.bones[i];
      const rp = this.restPos[i];
      b.position.set(rp.x + v[o + 3], rp.y + v[o + 4], rp.z + v[o + 5]);
      if (v[o] !== 0 || v[o + 1] !== 0 || v[o + 2] !== 0) {
        E.set(v[o], v[o + 1], v[o + 2], 'YXZ');
        b.quaternion.copy(this.restQuat[i]).multiply(Q.setFromEuler(E));
      } else {
        b.quaternion.copy(this.restQuat[i]);
      }
      const s = v[o + 6];
      b.scale.set(s, s, s);
    }
  }

  /** Rest position of a bone in root space (follows the rest transforms up the tree). */
  restInRoot(name: string, out = new THREE.Vector3()): THREE.Vector3 {
    let i = this.boneIndex(name);
    out.set(0, 0, 0);
    while (i >= 0) {
      out.applyQuaternion(this.restQuat[i]).add(this.restPos[i]);
      i = this.parents[i];
    }
    return out;
  }
}
