import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { haloTexture, mesh, type V3 } from '../three/geo';
import { cloth } from '../three/materials';

/**
 * The set builder's kit.
 *
 * The cabin is modelled like the characters, from the shapes in three/geo.ts. But a set is
 * hundreds of small parts, and a phone cannot afford a draw call for each. So the parts are
 * modelled with *paints* (a colour and a finish, see `paint`), and `bake` then merges every
 * painted mesh under a group into ONE mesh whose vertices carry the colour and the finish.
 * Anything with an ordinary material is merged per material. Repeated parts (seats, bin doors,
 * lamps) are baked once as a prototype and drawn with `InstancedMesh`.
 *
 * Lamps, halos and light pools are instanced too (`Dots`, `Halos`, `Pools`): one draw call
 * each for the whole cabin, with a colour per instance that the light rig fades.
 */

/* ------------------------------------------------------------------ paints */

export type Finish = 'matte' | 'satin' | 'gloss' | 'metal' | 'steel' | 'rubber';
const FINISH: Record<Finish, readonly [roughness: number, metalness: number]> = {
  matte: [0.8, 0],
  satin: [0.52, 0],
  gloss: [0.24, 0],
  metal: [0.36, 1],
  steel: [0.52, 1],
  rubber: [0.93, 0],
};

interface PaintData { color: THREE.Color; rough: number; metal: number; dim: boolean }
const paints = new Map<string, THREE.MeshStandardMaterial>();

/**
 * A paint: colour + finish. Meshes that use it are merged by `bake` into one vertex-coloured
 * mesh. `dim` paints ignore the small point lights (for the lining, the bins and everything
 * else a reading lamp must not shine through).
 */
export function paint(color: number, finish: Finish = 'matte', dim = false): THREE.MeshStandardMaterial {
  const key = `${color.toString(16)}.${finish}.${dim ? 'd' : 'l'}`;
  let m = paints.get(key);
  if (!m) {
    const [rough, metal] = FINISH[finish];
    m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
    m.name = `paint.${key}`;
    const data: PaintData = { color: new THREE.Color(color), rough, metal, dim };
    m.userData.paint = data;
    paints.set(key, m);
  }
  return m;
}

/**
 * How much of the environment's diffuse light reaches the set (the characters keep all of it).
 * The studio environment is a constant grey fill; without this the cabin could never go dark.
 * The light rig fades the value with the lighting state.
 */
export const AMBIENT = { value: 1 };
/** The same for the environment's reflections (metal legs and trims would otherwise shine in the dark). */
export const GLOSS = { value: 1 };

/** Makes a material's share of the environment follow `AMBIENT` (diffuse light) and `GLOSS` (reflections). */
export function dimmable<T extends THREE.Material>(m: T, key: string): T {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    prev?.call(m, shader, renderer);
    shader.uniforms.uAmbient = AMBIENT;
    shader.uniforms.uGloss = GLOSS;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uAmbient;\nuniform float uGloss;')
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\niblIrradiance *= uAmbient;\nradiance *= uGloss;');
  };
  const prevKey = m.customProgramCacheKey;
  m.customProgramCacheKey = () => `${prevKey.call(m)}|dimmable.${key}`;
  return m;
}

/** Makes a material ignore point lights (they have no shadows, so they would shine through walls). */
export function ignorePointLights(m: THREE.Material, key: string): void {
  const prev = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    prev?.call(m, shader, renderer);
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_begin>',
      THREE.ShaderChunk.lights_fragment_begin.replace('#if ( NUM_POINT_LIGHTS > 0 ) && defined( RE_Direct )', '#if 0'),
    );
  };
  const prevKey = m.customProgramCacheKey;
  m.customProgramCacheKey = () => `${prevKey.call(m)}|nopoint.${key}`;
}

const paintMats: Array<THREE.MeshStandardMaterial | null> = [null, null];
/** The one material behind all paints: colour, roughness and metalness come from the vertices. */
export function paintMaterial(dim = false): THREE.MeshStandardMaterial {
  const i = dim ? 1 : 0;
  let m = paintMats[i];
  if (m) return m;
  m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 1, vertexColors: true, envMapIntensity: 1 });
  m.name = dim ? 'set.paint.dim' : 'set.paint';
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aSurf;\nvarying vec2 vSurf;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = aSurf;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSurf;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor *= vSurf.x;')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor *= vSurf.y;');
  };
  m.customProgramCacheKey = () => 'set.paint';
  dimmable(m, 'paint');
  if (dim) ignorePointLights(m, 'paint');
  paintMats[i] = m;
  return m;
}

const fabrics = new Map<string, THREE.MeshStandardMaterial>();
/** The set's own copy of a woven cloth (see `cloth` in three/materials.ts), so that it can be dimmed with the cabin. */
export function fabric(color: number, accent: number, key: string, roughness = 0.92): THREE.MeshStandardMaterial {
  let m = fabrics.get(key);
  if (!m) {
    m = dimmable(cloth(color, accent, key, roughness).clone(), `fabric.${key}`);
    m.name = `set.fabric.${key}`;
    fabrics.set(key, m);
  }
  return m;
}

/* ------------------------------------------------------------------ baking */

interface Bucket {
  material: THREE.Material;
  painted: boolean;
  /** An ordinary material with vertex colours (the unlit gradients of the jet bridge). */
  coloured: boolean;
  cast: boolean;
  recv: boolean;
  pos: number[];
  nor: number[];
  uv: number[];
  col: number[];
  surf: number[];
  idx: number[];
  count: number;
}

export interface Part {
  geometry: THREE.BufferGeometry;
  material: THREE.Material;
  cast: boolean;
  recv: boolean;
}

const M4 = new THREE.Matrix4();
const INV = new THREE.Matrix4();
const N3 = new THREE.Matrix3();
const P3 = new THREE.Vector3();

function collect(root: THREE.Object3D, remove: boolean): Map<string, Bucket> {
  const buckets = new Map<string, Bucket>();
  root.updateMatrixWorld(true);
  INV.copy(root.matrixWorld).invert();
  const done: THREE.Mesh[] = [];
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || (m as unknown as THREE.InstancedMesh).isInstancedMesh || m.userData.keep || Array.isArray(m.material)) return;
    const mat = m.material as THREE.Material;
    const pd = mat.userData.paint as PaintData | undefined;
    const key = `${pd ? (pd.dim ? 'paint.d' : 'paint.l') : mat.uuid}.${m.castShadow ? 1 : 0}${m.receiveShadow ? 1 : 0}`;
    let b = buckets.get(key);
    if (!b) {
      b = { material: pd ? paintMaterial(pd.dim) : mat, painted: !!pd, coloured: !pd && mat.vertexColors, cast: m.castShadow, recv: m.receiveShadow, pos: [], nor: [], uv: [], col: [], surf: [], idx: [], count: 0 };
      buckets.set(key, b);
    }
    const g = m.geometry;
    const pa = g.getAttribute('position');
    const na = g.getAttribute('normal');
    const ua = g.getAttribute('uv');
    const ca = b.coloured ? g.getAttribute('color') : undefined;
    M4.multiplyMatrices(INV, m.matrixWorld);
    N3.getNormalMatrix(M4);
    const flip = M4.determinant() < 0;
    const base = b.count;
    for (let i = 0; i < pa.count; i++) {
      P3.fromBufferAttribute(pa, i).applyMatrix4(M4);
      b.pos.push(P3.x, P3.y, P3.z);
      if (na) P3.fromBufferAttribute(na, i).applyMatrix3(N3).normalize(); else P3.set(0, 1, 0);
      b.nor.push(P3.x, P3.y, P3.z);
      if (ua) b.uv.push(ua.getX(i), ua.getY(i)); else b.uv.push(0, 0);
      if (pd) {
        b.col.push(pd.color.r, pd.color.g, pd.color.b);
        b.surf.push(pd.rough, pd.metal);
      } else if (b.coloured) {
        if (ca) b.col.push(ca.getX(i), ca.getY(i), ca.getZ(i)); else b.col.push(1, 1, 1);
      }
    }
    b.count += pa.count;
    const ix = g.index;
    const n = ix ? ix.count : pa.count;
    for (let i = 0; i < n; i += 3) {
      const a = base + (ix ? ix.getX(i) : i), c = base + (ix ? ix.getX(i + 1) : i + 1), d = base + (ix ? ix.getX(i + 2) : i + 2);
      if (flip) b.idx.push(a, d, c); else b.idx.push(a, c, d);
    }
    done.push(m);
  });
  if (remove) {
    for (const m of done) {
      const parent = m.parent;
      if (!parent) continue;
      if (m.children.length) {
        // keep what hangs on it (anchors, halos): a plain group takes its place
        const g = new THREE.Group();
        g.name = m.name;
        g.position.copy(m.position);
        g.quaternion.copy(m.quaternion);
        g.scale.copy(m.scale);
        while (m.children.length) g.add(m.children[0]);
        parent.add(g);
      }
      parent.remove(m);
    }
    prune(root);
  }
  return buckets;
}

/** Removes groups that have nothing left in them. */
function prune(o: THREE.Object3D): void {
  for (const c of [...o.children]) {
    prune(c);
    if ((c as THREE.Group).isGroup && c.children.length === 0) o.remove(c);
  }
}

function toGeometry(b: Bucket): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  if (b.painted || b.coloured) g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
  if (b.painted) g.setAttribute('aSurf', new THREE.Float32BufferAttribute(b.surf, 2));
  g.setIndex(b.count > 65535 ? new THREE.Uint32BufferAttribute(b.idx, 1) : new THREE.Uint16BufferAttribute(b.idx, 1));
  g.computeBoundingSphere();
  g.computeBoundingBox();
  return g;
}

/**
 * Merges every mesh under `root` (except `InstancedMesh` and meshes marked `userData.keep`)
 * into one mesh per paint group or material, in `root`'s space. The source meshes are removed;
 * groups, anchors, lights and kept meshes stay where they are.
 */
export function bake(root: THREE.Object3D, name = 'baked'): THREE.Mesh[] {
  const out: THREE.Mesh[] = [];
  for (const b of collect(root, true).values()) {
    const m = new THREE.Mesh(toGeometry(b), b.material);
    m.name = `${name}.${b.material.name || 'mat'}`;
    m.castShadow = b.cast;
    m.receiveShadow = b.recv;
    m.userData.keep = true;
    root.add(m);
    out.push(m);
  }
  return out;
}

/**
 * Gives every mesh under `root` the same shadow flags, so that `bake` merges them into one mesh
 * per material (meshes that differ in their flags cannot share a draw call). `except`: a
 * material whose meshes keep casting no shadow (the cushions: their shells cast for them).
 */
export function shadows(root: THREE.Object3D, cast: boolean, except?: THREE.Material): void {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.castShadow = cast && m.material !== except;
    m.receiveShadow = true;
  });
}

/** Like `bake`, but returns the merged geometries (in `root`'s space) for instancing. */
export function bakeParts(root: THREE.Object3D): Part[] {
  const out: Part[] = [];
  for (const b of collect(root, false).values()) out.push({ geometry: toGeometry(b), material: b.material, cast: b.cast, recv: b.recv });
  return out;
}

/** Draws baked parts many times: one `InstancedMesh` per part. */
export function instances(parts: Part[], matrices: THREE.Matrix4[], parent: THREE.Object3D, name: string): THREE.InstancedMesh[] {
  return parts.map((p, k) => {
    const im = new THREE.InstancedMesh(p.geometry, p.material, matrices.length);
    im.name = `${name}.${k}`;
    matrices.forEach((m, i) => im.setMatrixAt(i, m));
    im.instanceMatrix.needsUpdate = true;
    im.castShadow = p.cast;
    im.receiveShadow = p.recv;
    im.userData.keep = true;
    im.computeBoundingSphere();
    im.computeBoundingBox();
    parent.add(im);
    return im;
  });
}

/** Draws baked parts once, as ordinary meshes that share the parts' geometries (movable copies). */
export function copies(parts: Part[], parent: THREE.Object3D, name: string): THREE.Mesh[] {
  return parts.map((p, k) => {
    const m = new THREE.Mesh(p.geometry, p.material);
    m.name = `${name}.${k}`;
    m.castShadow = p.cast;
    m.receiveShadow = p.recv;
    m.userData.keep = true;
    parent.add(m);
    return m;
  });
}

export function matrix(pos: V3, rotZdeg = 0, scale: V3 = [1, 1, 1]): THREE.Matrix4 {
  return new THREE.Matrix4().compose(
    new THREE.Vector3(...pos),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, rotZdeg * Math.PI / 180)),
    new THREE.Vector3(...scale),
  );
}

/* ------------------------------------------------------------------ shapes */

export type P2 = [number, number];

/** A plain box (12 triangles): panels and anything whose edges nobody sees closely. */
export function slab(mat: THREE.Material, parent: THREE.Object3D | undefined, pos: V3, w: number, h: number, d: number): THREE.Mesh {
  return mesh(new THREE.BoxGeometry(w, h, d), mat, parent, pos);
}

/** A rounded box with few segments (108 triangles at seg 1). */
export function rbox(mat: THREE.Material, parent: THREE.Object3D | undefined, pos: V3, w: number, h: number, d: number, r = 0.01, seg = 1): THREE.Mesh {
  const rr = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4);
  return mesh(new RoundedBoxGeometry(w, h, d, seg, rr), mat, parent, pos);
}

/** A closed smooth outline through the given points (`n` samples). */
export function loop(pts: P2[], n = 32): THREE.Vector2[] {
  const c = new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, 0)), true, 'centripetal');
  return c.getPoints(n).slice(0, n).map((p) => new THREE.Vector2(p.x, p.y));
}

/** Outline of a rounded rectangle centred on the origin, counter-clockwise, `n` points per corner. */
export function roundRect(w: number, h: number, r: number, n = 6): THREE.Vector2[] {
  const out: THREE.Vector2[] = [];
  const hw = w / 2, hh = h / 2;
  const rr = Math.min(r, hw, hh);
  const corners: Array<[number, number, number]> = [[hw - rr, -hh + rr, -90], [hw - rr, hh - rr, 0], [-hw + rr, hh - rr, 90], [-hw + rr, -hh + rr, 180]];
  for (const [cx, cy, a0] of corners) {
    for (let i = 0; i <= n; i++) {
      const a = (a0 + (i / n) * 90) * Math.PI / 180;
      out.push(new THREE.Vector2(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr));
    }
  }
  return out;
}

/** Outline of a stadium (a bar with round ends) from x0 to x1, counter-clockwise. */
export function stadium(x0: number, x1: number, y0: number, y1: number, n = 6): THREE.Vector2[] {
  const r = (y1 - y0) / 2, cy = (y0 + y1) / 2;
  const out: THREE.Vector2[] = [];
  for (let i = 0; i <= n; i++) { const a = -Math.PI / 2 + (i / n) * Math.PI; out.push(new THREE.Vector2(x1 - r + Math.cos(a) * r, cy + Math.sin(a) * r)); }
  for (let i = 0; i <= n; i++) { const a = Math.PI / 2 + (i / n) * Math.PI; out.push(new THREE.Vector2(x0 + r + Math.cos(a) * r, cy + Math.sin(a) * r)); }
  return out;
}

/**
 * An outline in the XY plane, extruded along Z to `width` (centred), with rounded side edges.
 * `crease` (degrees): edges sharper than this stay sharp, everything else is smooth-shaded.
 * UVs are in metres times `uvScale`.
 */
export function extrude(outline: THREE.Vector2[] | P2[], width: number, bevel = 0, crease = 40, uvScale = 1, bevelSeg = 2): THREE.BufferGeometry {
  const pts = (outline as Array<THREE.Vector2 | P2>).map((p) => (Array.isArray(p) ? new THREE.Vector2(p[0], p[1]) : p));
  const b = Math.min(bevel, width / 2 - 1e-4);
  const depth = width - 2 * b;
  const g: THREE.BufferGeometry = new THREE.ExtrudeGeometry(new THREE.Shape(pts), {
    depth, steps: 1, curveSegments: 1,
    bevelEnabled: b > 0.0005, bevelSize: b, bevelThickness: b, bevelOffset: -b, bevelSegments: bevelSeg,
  });
  g.translate(0, 0, -depth / 2);
  const out = toCreasedNormals(g, crease * Math.PI / 180);
  if (uvScale !== 1) scaleUv(out, uvScale);
  return out;
}

export function scaleUv(g: THREE.BufferGeometry, s: number, t = s): void {
  const uv = g.getAttribute('uv');
  if (!uv) return;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * s, uv.getY(i) * t);
}

/** A quad strip between two polylines with the same number of points (closed: joins the ends). */
export function strip(a: THREE.Vector3[], b: THREE.Vector3[], closed = true, crease = 50): THREE.BufferGeometry {
  const n = a.length;
  const pos: number[] = [];
  const quad = (p: THREE.Vector3, q: THREE.Vector3, r: THREE.Vector3, s: THREE.Vector3): void => {
    pos.push(p.x, p.y, p.z, q.x, q.y, q.z, r.x, r.y, r.z, p.x, p.y, p.z, r.x, r.y, r.z, s.x, s.y, s.z);
  };
  const m = closed ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const j = (i + 1) % n;
    quad(a[i], a[j], b[j], b[i]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
  return toCreasedNormals(g, crease * Math.PI / 180);
}

/** Lifts a 2D outline into 3D. */
export function lift(o: THREE.Vector2[], f: (p: THREE.Vector2) => V3): THREE.Vector3[] {
  return o.map((p) => new THREE.Vector3(...f(p)));
}

/** A flat panel in a plane, from a 2D outline with optional holes; `place` maps outline points to space. */
export function panel(outline: THREE.Vector2[] | P2[], holes: THREE.Vector2[][], place: (x: number, y: number) => V3, normal: V3, uv?: (x: number, y: number) => P2): THREE.BufferGeometry {
  const pts = (outline as Array<THREE.Vector2 | P2>).map((p) => (Array.isArray(p) ? new THREE.Vector2(p[0], p[1]) : p));
  const shape = new THREE.Shape(pts);
  for (const h of holes) shape.holes.push(new THREE.Path(h));
  const g = new THREE.ShapeGeometry(shape, 1);
  const pa = g.getAttribute('position');
  const ua = g.getAttribute('uv');
  const na = g.getAttribute('normal');
  for (let i = 0; i < pa.count; i++) {
    const x = pa.getX(i), y = pa.getY(i);
    const p = place(x, y);
    pa.setXYZ(i, p[0], p[1], p[2]);
    na.setXYZ(i, normal[0], normal[1], normal[2]);
    if (uv) { const t = uv(x, y); ua.setXY(i, t[0], t[1]); }
  }
  // make the winding agree with the normal
  const ix = g.index!;
  if (ix.count >= 3) {
    const a = new THREE.Vector3().fromBufferAttribute(pa, ix.getX(0));
    const b = new THREE.Vector3().fromBufferAttribute(pa, ix.getX(1));
    const c = new THREE.Vector3().fromBufferAttribute(pa, ix.getX(2));
    const fn = b.sub(a).cross(c.sub(a));
    if (fn.dot(new THREE.Vector3(...normal)) < 0) {
      for (let i = 0; i < ix.count; i += 3) { const t = ix.getX(i + 1); ix.setX(i + 1, ix.getX(i + 2)); ix.setX(i + 2, t); }
    }
  }
  return g;
}

/* ------------------------------------------------------------------ instanced lamps and glows */

const C = new THREE.Color();
const MX = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const S = new THREE.Vector3();
const T = new THREE.Vector3();
const E = new THREE.Euler();

abstract class Glows {
  readonly mesh: THREE.InstancedMesh;
  private n = 0;
  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, readonly capacity: number, name: string) {
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.name = name;
    this.mesh.count = 0;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    this.mesh.frustumCulled = false;
    this.mesh.userData.keep = true;
    this.mesh.setColorAt(0, C.setRGB(0, 0, 0));
  }
  protected push(pos: V3, rot: V3, scale: V3): number {
    if (this.n >= this.capacity) throw new Error(`${this.mesh.name}: more than ${this.capacity} instances`);
    const i = this.n++;
    MX.compose(T.set(...pos), Q.setFromEuler(E.set(rot[0] * Math.PI / 180, rot[1] * Math.PI / 180, rot[2] * Math.PI / 180)), S.set(...scale));
    this.mesh.setMatrixAt(i, MX);
    this.mesh.setColorAt(i, C.setRGB(0, 0, 0));
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    return i;
  }
  /** Linear colour times intensity; values above 1 bloom. */
  set(i: number, r: number, g: number, b: number): void {
    this.mesh.setColorAt(i, C.setRGB(r, g, b));
    this.mesh.instanceColor!.needsUpdate = true;
  }
  move(i: number, pos: V3, rot: V3, scale: V3): void {
    MX.compose(T.set(...pos), Q.setFromEuler(E.set(rot[0] * Math.PI / 180, rot[1] * Math.PI / 180, rot[2] * Math.PI / 180)), S.set(...scale));
    this.mesh.setMatrixAt(i, MX);
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Small lit lenses (reading lamps, call lights, floor path lights): unlit domes, one colour each. */
export class Dots extends Glows {
  constructor(capacity: number) {
    // a low dome on the XY plane, bulging toward +Z
    const g = new THREE.SphereGeometry(1, 10, 3, 0, Math.PI * 2, 0, Math.PI / 2);
    g.rotateX(Math.PI / 2);
    g.scale(1, 1, 0.45);
    super(g, new THREE.MeshBasicMaterial({ color: 0xffffff }), capacity, 'set.dots');
  }
  /** A lens of radius `r` at `pos`, bulging along the direction given by `rot` (degrees; 0 = toward +Z). */
  add(pos: V3, r: number, rot: V3 = [0, 0, 0], stretch = 1): number { return this.push(pos, rot, [r * stretch, r, r]); }
}

/** Soft additive light pools lying on surfaces (and upright glows on walls). */
export class Pools extends Glows {
  constructor(capacity: number, tex: THREE.Texture = haloTexture(), name = 'set.pools') {
    const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, map: tex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
    super(new THREE.PlaneGeometry(1, 1), mat, capacity, name);
    this.mesh.renderOrder = 5;
  }
  /** A pool of size w x h; `rot` in degrees ([-90,0,0] lies flat on the floor, [0,0,0] faces the camera side). */
  add(pos: V3, w: number, h: number, rot: V3 = [-90, 0, 0]): number { return this.push(pos, rot, [w, h, 1]); }
}

/** Camera-facing halos around lamps: all of them in one draw call. */
export class Halos extends Glows {
  constructor(capacity: number) {
    const mat = new THREE.ShaderMaterial({
      uniforms: { map: { value: haloTexture() } },
      vertexShader: /* glsl */`
        varying vec2 vUv;
        varying vec3 vCol;
        void main() {
          vUv = uv;
          #ifdef USE_INSTANCING_COLOR
            vCol = instanceColor;
          #else
            vCol = vec3(1.0);
          #endif
          #ifdef USE_INSTANCING
            mat4 im = instanceMatrix;
          #else
            mat4 im = mat4(1.0);
          #endif
          vec4 c = modelViewMatrix * im * vec4(0.0, 0.0, 0.0, 1.0);
          float s = length(im[0].xyz);
          c.xy += position.xy * s;
          gl_Position = projectionMatrix * c;
        }`,
      fragmentShader: /* glsl */`
        uniform sampler2D map;
        varying vec2 vUv;
        varying vec3 vCol;
        void main() {
          float a = texture2D(map, vUv).a;
          gl_FragColor = vec4(vCol * a, 1.0);
        }`,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    });
    super(new THREE.PlaneGeometry(1, 1), mat, capacity, 'set.halos');
    this.mesh.renderOrder = 6;
  }
  add(pos: V3, size: number): number { return this.push(pos, [0, 0, 0], [size, size, size]); }
}

let beamTex: THREE.CanvasTexture | null = null;
/** A soft cone of light as seen from the side: bright and narrow at the top (the lamp), wide and faint below. */
export function beamTexture(): THREE.CanvasTexture {
  if (beamTex) return beamTex;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const x = c.getContext('2d')!;
  const img = x.createImageData(64, 128);
  for (let j = 0; j < 128; j++) for (let i = 0; i < 64; i++) {
    const v = (j + 0.5) / 128, u = ((i + 0.5) / 64) * 2 - 1;
    const w = 0.06 + 0.7 * v;
    const a = Math.exp(-((u / w) ** 2) * 2.2) * Math.pow(1 - v, 0.9) * Math.min(1, v * 14) * (1 - Math.min(1, Math.abs(u)) ** 6) * (0.35 + 0.65 * (1 - v));
    const o = (j * 64 + i) * 4;
    img.data[o] = img.data[o + 1] = img.data[o + 2] = 255;
    img.data[o + 3] = Math.round(255 * Math.min(1, a));
  }
  x.putImageData(img, 0, 0);
  beamTex = new THREE.CanvasTexture(c);
  return beamTex;
}

/* ------------------------------------------------------------------ self-lit surfaces */

let lit: THREE.MeshBasicMaterial | null = null;
/** One unlit material whose colours come from the vertices: places with their own light (the jet bridge). */
export function selfLit(): THREE.MeshBasicMaterial {
  if (!lit) { lit = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true }); lit.name = 'set.selflit'; }
  return lit;
}

/** A quad a-b-c-d (counter-clockwise seen from its front) with a linear colour at each corner. */
export function gquad(a: V3, b: V3, c: V3, d: V3, ca: V3, cb: V3 = ca, cc: V3 = cb, cd: V3 = ca): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([...a, ...b, ...c, ...d], 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute([...ca, ...cb, ...cc, ...cd], 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.computeVertexNormals();
  return g;
}

/* ------------------------------------------------------------------ small things */

/** An empty object at a world position: a named place of the set. */
export function anchor(parent: THREE.Object3D, pos: V3, name: string): THREE.Object3D {
  const o = new THREE.Object3D();
  o.name = `anchor.${name}`;
  o.position.set(...pos);
  parent.add(o);
  return o;
}

/** Draws on a canvas that is kept, so the texture can be redrawn later (screens). */
export function liveTexture(w: number, h: number): { tex: THREE.CanvasTexture; ctx: CanvasRenderingContext2D; w: number; h: number } {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return { tex, ctx: c.getContext('2d')!, w, h };
}

export const hex = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;
