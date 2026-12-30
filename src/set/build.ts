import * as THREE from 'three';
import type { V3 } from '../three/geo';
import { anchor, beamTexture, Dots, Halos, Pools } from './kit';
import type { Chan, Rig } from './lights';

/**
 * What the builders of the set share while they work: the group that is baked at the end, the
 * group for moving parts, the instanced lamps and glows, the named places, and the light rig.
 */
type Glowing = Dots | Pools | Halos;
interface Bind { target: Glowing | THREE.Color; index: number; chan: Chan; r: number; g: number; b: number }

const TMP = [0, 0, 0];
const C = new THREE.Color();

export class Build {
  /** Static parts: merged into a handful of meshes when the set is finished. */
  readonly S = new THREE.Group();
  /** Moving parts, instanced meshes, glows. */
  readonly live = new THREE.Group();
  readonly dots = new Dots(220);
  readonly pools = new Pools(150);
  readonly halos = new Halos(72);
  /** Faint cones of light under lamps, seen from the open side. */
  readonly beams = new Pools(24, beamTexture(), 'set.beams');
  readonly anchors: Record<string, THREE.Object3D> = {};
  /** Materials that several builders use. */
  readonly shared: Record<string, THREE.Material> = {};
  private readonly binds: Bind[] = [];

  constructor(readonly group: THREE.Group, readonly rig: Rig) {
    this.S.name = 'set.static';
    this.live.name = 'set.live';
    group.add(this.S, this.live);
    this.live.add(this.dots.mesh, this.pools.mesh, this.halos.mesh, this.beams.mesh);
    rig.listen(() => this.refresh());
  }

  /** A named place of the set, in world space (or hanging on a moving part). */
  mark(name: string, pos: V3, parent: THREE.Object3D = this.live): THREE.Object3D {
    const a = anchor(parent, pos, name);
    this.anchors[name] = a;
    return a;
  }

  /** Makes an instanced lamp, pool or halo follow a light channel: its colour is channel x tint x gain. */
  follow(target: Glowing, index: number, chan: Chan, tint: number, gain = 1): void {
    C.set(tint);
    this.binds.push({ target, index, chan, r: C.r * gain, g: C.g * gain, b: C.b * gain });
  }

  /** Makes a colour (a material's `color` or `emissive`) follow a light channel. */
  followColor(target: THREE.Color, chan: Chan, tint: number, gain = 1): void {
    C.set(tint);
    this.binds.push({ target, index: -1, chan, r: C.r * gain, g: C.g * gain, b: C.b * gain });
  }

  /** A lens with its halo, both on one channel. Returns the lens index. */
  lamp(pos: V3, radius: number, rot: V3, chan: Chan, tint: number, gain: number, halo = 0, haloGain = 0.35): number {
    const i = this.dots.add(pos, radius, rot);
    this.follow(this.dots, i, chan, tint, gain);
    if (halo > 0) this.follow(this.halos, this.halos.add(pos, halo), chan, tint, haloGain);
    return i;
  }

  refresh(): void {
    for (const b of this.binds) {
      const c = this.rig.chan(b.chan, TMP);
      if (b.index < 0) (b.target as THREE.Color).setRGB(c[0] * b.r, c[1] * b.g, c[2] * b.b);
      else (b.target as Glowing).set(b.index, c[0] * b.r, c[1] * b.g, c[2] * b.b);
    }
  }
}
