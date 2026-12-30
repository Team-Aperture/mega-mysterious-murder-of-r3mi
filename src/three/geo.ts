import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/**
 * Small modelling kit. Every model in the game is built in code from these few shapes
 * (no model files): capsules and tapered tubes for limbs, discs for joints, lathed profiles for
 * shells and cloth, rounded boxes for furniture.
 *
 * Conventions: metres, Y up. A character model faces +Z; its left is +X.
 */
export type V3 = [number, number, number];

const UP = new THREE.Vector3(0, 1, 0);
const A = new THREE.Vector3();
const B = new THREE.Vector3();

/** Adds a mesh to `parent` with shadows on. */
export function mesh(geo: THREE.BufferGeometry, mat: THREE.Material, parent?: THREE.Object3D, pos?: V3, rot?: V3): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.castShadow = true;
  m.receiveShadow = true;
  if (pos) m.position.set(...pos);
  if (rot) m.rotation.set(rot[0] * RAD, rot[1] * RAD, rot[2] * RAD);
  parent?.add(m);
  return m;
}
export const RAD = Math.PI / 180;

export function group(parent?: THREE.Object3D, pos?: V3, rot?: V3): THREE.Group {
  const g = new THREE.Group();
  if (pos) g.position.set(...pos);
  if (rot) g.rotation.set(rot[0] * RAD, rot[1] * RAD, rot[2] * RAD);
  parent?.add(g);
  return g;
}

/** Rotates a Y-aligned mesh so that it spans from `a` to `b` (in its parent's space). */
export function span(m: THREE.Object3D, a: V3, b: V3): void {
  A.set(...a);
  B.set(...b);
  m.position.copy(A).add(B).multiplyScalar(0.5);
  B.sub(A).normalize();
  m.quaternion.setFromUnitVectors(UP, B);
}

/** A tapered round tube from `a` to `b` (radius r0 at a, r1 at b). */
export function tube(mat: THREE.Material, parent: THREE.Object3D, a: V3, b: V3, r0: number, r1 = r0, seg = 20): THREE.Mesh {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const m = mesh(new THREE.CylinderGeometry(r1, r0, len, seg, 1), mat, parent);
  span(m, a, b);
  return m;
}

/** A capsule (rounded ends) from `a` to `b`. */
export function capsule(mat: THREE.Material, parent: THREE.Object3D, a: V3, b: V3, r: number, seg = 16): THREE.Mesh {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const m = mesh(new THREE.CapsuleGeometry(r, len, 6, seg), mat, parent);
  span(m, a, b);
  return m;
}

/**
 * A joint disc: a short cylinder whose axis is `axis` ('x' for elbows, knees and shoulders of
 * a character facing +Z). `bevel` rounds the rim with a chamfer.
 */
export function disc(mat: THREE.Material, parent: THREE.Object3D, pos: V3, r: number, thick: number, axis: 'x' | 'y' | 'z' = 'x', bevel = 0.18, seg = 28): THREE.Mesh {
  const pts: THREE.Vector2[] = [];
  const h = thick / 2, c = Math.min(r, h) * bevel * 2;
  pts.push(new THREE.Vector2(0, -h), new THREE.Vector2(r - c, -h), new THREE.Vector2(r, -h + c), new THREE.Vector2(r, h - c), new THREE.Vector2(r - c, h), new THREE.Vector2(0, h));
  const g = new THREE.LatheGeometry(pts, seg);
  if (axis === 'x') g.rotateZ(Math.PI / 2);
  else if (axis === 'z') g.rotateX(Math.PI / 2);
  return mesh(g, mat, parent, pos);
}

/** A torus ring (for glowing rings), axis as in `disc`. */
export function ring(mat: THREE.Material, parent: THREE.Object3D, pos: V3, r: number, tubeR: number, axis: 'x' | 'y' | 'z' = 'x', seg = 40): THREE.Mesh {
  const g = new THREE.TorusGeometry(r, tubeR, 10, seg);
  if (axis === 'x') g.rotateY(Math.PI / 2);
  else if (axis === 'y') g.rotateX(Math.PI / 2);
  const m = mesh(g, mat, parent, pos);
  m.castShadow = false;
  return m;
}

/** A lathed profile: `profile` is a list of [radius, y]. */
export function lathe(mat: THREE.Material, parent: THREE.Object3D | undefined, profile: Array<[number, number]>, seg = 32, pos?: V3): THREE.Mesh {
  const g = new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(0, r), y)), seg);
  return mesh(g, mat, parent, pos);
}

/** Like `lathe`, but the profile is smoothed with a spline first (`n` samples). */
export function latheSmooth(mat: THREE.Material, parent: THREE.Object3D | undefined, profile: Array<[number, number]>, seg = 36, n = 28, pos?: V3): THREE.Mesh {
  const curve = new THREE.SplineCurve(profile.map(([r, y]) => new THREE.Vector2(r, y)));
  const pts = curve.getPoints(n).map((p) => new THREE.Vector2(Math.max(0, p.x), p.y));
  return mesh(new THREE.LatheGeometry(pts, seg), mat, parent, pos);
}

/** An ellipsoid. */
export function ball(mat: THREE.Material, parent: THREE.Object3D | undefined, pos: V3, rx: number, ry = rx, rz = rx, seg = 32): THREE.Mesh {
  const m = mesh(new THREE.SphereGeometry(1, seg, Math.round(seg * 0.7)), mat, parent, pos);
  m.scale.set(rx, ry, rz);
  return m;
}

/** A box with rounded edges. */
export function box(mat: THREE.Material, parent: THREE.Object3D | undefined, pos: V3, w: number, h: number, d: number, r = 0.01, seg = 3): THREE.Mesh {
  const rr = Math.min(r, w / 2 - 1e-4, h / 2 - 1e-4, d / 2 - 1e-4);
  const g = rr > 0.0005 ? new RoundedBoxGeometry(w, h, d, seg, rr) : new THREE.BoxGeometry(w, h, d);
  return mesh(g, mat, parent, pos);
}

/**
 * A flat shape extruded along Z (plates, panels, cut-outs). `pts` is a closed outline of
 * [x, y]; `round` rounds the corners.
 */
export function plate(mat: THREE.Material, parent: THREE.Object3D | undefined, pts: Array<[number, number]>, depth: number, bevel = 0.004, pos?: V3): THREE.Mesh {
  const s = new THREE.Shape();
  pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 8 });
  g.translate(0, 0, -depth / 2);
  return mesh(g, mat, parent, pos);
}

/** Part of a sphere shell (helmet plates, visors): polar range in degrees from the +Y pole. */
export function shellCap(mat: THREE.Material, parent: THREE.Object3D | undefined, r: number, phi0: number, phiLen: number, theta0: number, thetaLen: number, pos?: V3, seg = 28): THREE.Mesh {
  const g = new THREE.SphereGeometry(r, seg, seg, phi0 * RAD, phiLen * RAD, theta0 * RAD, thetaLen * RAD);
  return mesh(g, mat, parent, pos);
}

/** Marks a subtree so that it neither casts nor receives shadows (glows, glass, decals). */
export function noShadow<T extends THREE.Object3D>(o: T): T {
  o.traverse((c) => { c.castShadow = false; c.receiveShadow = false; });
  return o;
}

/** A soft round additive sprite texture (halos, light pools). */
let halo: THREE.CanvasTexture | null = null;
export function haloTexture(): THREE.CanvasTexture {
  if (halo) return halo;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.12)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g;
  x.fillRect(0, 0, 128, 128);
  halo = new THREE.CanvasTexture(c);
  return halo;
}

/** A camera-facing glow sprite. */
export function haloSprite(color: number, size: number, opacity = 0.6): THREE.Sprite {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTexture(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
  s.scale.setScalar(size);
  return s;
}
