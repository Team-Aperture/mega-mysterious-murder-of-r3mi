import * as THREE from 'three';

/**
 * A flexible tube whose centre line is rewritten every frame (hoses, cables).
 * The geometry is allocated once; `update` only rewrites positions and normals.
 *
 * `ribs` > 0 gives it real corrugation: the radius pulses along the length, so the ribs show
 * in the silhouette and catch the light, like the ribbed hoses in the robots' portraits.
 */
export interface TubeOpts {
  radius: number;
  /** Rings along the length. */
  rings?: number;
  /** Vertices around. */
  sides?: number;
  /** Number of ribs along the whole tube (0 = smooth). */
  ribs?: number;
  /** Rib height as a fraction of the radius. */
  ribDepth?: number;
}

const T = new THREE.Vector3();
const T0 = new THREE.Vector3();
const NRM = new THREE.Vector3();
const BIN = new THREE.Vector3();
const P = new THREE.Vector3();
const Q = new THREE.Quaternion();
const AX = new THREE.Vector3();

export class TubeMesh {
  readonly mesh: THREE.Mesh;
  private readonly pos: THREE.BufferAttribute;
  private readonly nor: THREE.BufferAttribute;
  private readonly rings: number;
  private readonly sides: number;
  private readonly radii: Float32Array;
  private readonly slope: Float32Array;
  private readonly curve = new THREE.CatmullRomCurve3([], false, 'centripetal');

  constructor(material: THREE.Material, o: TubeOpts) {
    const ribs = o.ribs ?? 0, depth = o.ribDepth ?? 0.16;
    // a rib needs about eight rings to read as a rib and not as a zigzag
    const rings = this.rings = Math.max(o.rings ?? 48, ribs * 8);
    const sides = this.sides = o.sides ?? 10;
    this.radii = new Float32Array(rings + 1);
    this.slope = new Float32Array(rings + 1);
    for (let i = 0; i <= rings; i++) {
      const u = i / rings;
      const ph = u * ribs * Math.PI * 2;
      // rounded crests, narrower valleys
      const crest = 0.5 + 0.5 * Math.cos(ph);
      this.radii[i] = o.radius * (ribs ? 1 - depth * (1 - Math.pow(crest, 0.7)) : 1);
      // how much the surface leans along the tube (for the normals)
      this.slope[i] = ribs ? Math.sin(ph) * depth * 1.1 : 0;
    }
    const n = (rings + 1) * (sides + 1);
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    this.nor = new THREE.BufferAttribute(new Float32Array(n * 3), 3);
    this.pos.setUsage(THREE.DynamicDrawUsage);
    this.nor.setUsage(THREE.DynamicDrawUsage);
    const uv = new Float32Array(n * 2);
    const idx: number[] = [];
    for (let i = 0; i <= rings; i++) for (let j = 0; j <= sides; j++) {
      const k = i * (sides + 1) + j;
      uv[k * 2] = j / sides;
      uv[k * 2 + 1] = i / rings;
      if (i < rings && j < sides) {
        const a = k, b = k + 1, c = k + sides + 1, d = c + 1;
        idx.push(a, c, b, b, c, d);
      }
    }
    g.setAttribute('position', this.pos);
    g.setAttribute('normal', this.nor);
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
  }

  /**
   * @param points centre line, in the space of the mesh's parent
   */
  update(points: THREE.Vector3[]): void {
    const { rings, sides } = this;
    this.curve.points = points;
    const pa = this.pos.array as Float32Array, na = this.nor.array as Float32Array;
    // a first normal that is perpendicular to the first tangent
    this.curve.getTangent(0, T0);
    NRM.set(0, 1, 0);
    if (Math.abs(T0.y) > 0.9) NRM.set(1, 0, 0);
    NRM.addScaledVector(T0, -NRM.dot(T0)).normalize();
    for (let i = 0; i <= rings; i++) {
      const u = i / rings;
      this.curve.getPoint(u, P);
      this.curve.getTangent(u, T);
      if (i > 0) {
        // parallel transport: rotate the frame by the turn of the tangent
        AX.crossVectors(T0, T);
        const s = AX.length();
        if (s > 1e-6) {
          AX.multiplyScalar(1 / s);
          Q.setFromAxisAngle(AX, Math.asin(Math.min(1, s)));
          NRM.applyQuaternion(Q);
        }
        NRM.addScaledVector(T, -NRM.dot(T)).normalize();
      }
      T0.copy(T);
      BIN.crossVectors(T, NRM);
      const r = this.radii[i], sl = this.slope[i];
      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * Math.PI * 2;
        const ca = Math.cos(a), sa = Math.sin(a);
        const nx = NRM.x * ca + BIN.x * sa, ny = NRM.y * ca + BIN.y * sa, nz = NRM.z * ca + BIN.z * sa;
        const k = (i * (sides + 1) + j) * 3;
        pa[k] = P.x + nx * r;
        pa[k + 1] = P.y + ny * r;
        pa[k + 2] = P.z + nz * r;
        let mx = nx + T.x * sl, my = ny + T.y * sl, mz = nz + T.z * sl;
        const il = 1 / Math.hypot(mx, my, mz);
        mx *= il; my *= il; mz *= il;
        na[k] = mx;
        na[k + 1] = my;
        na[k + 2] = mz;
      }
    }
    this.pos.needsUpdate = true;
    this.nor.needsUpdate = true;
  }
}
