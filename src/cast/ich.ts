import * as THREE from 'three';
import { blocked } from '../rig/clip';
import type { Rig } from '../rig/rig';
import type { CharacterDef, CharacterParts } from './actor';

/** Placeholder until the real model is built: a grey box of the right height. */
function build(rig: Rig): CharacterParts {
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.7, 0.3), new THREE.MeshStandardMaterial({ color: 0x888888 }));
  m.position.y = 1.7 / 2;
  rig.bone('root').add(m);
  return {};
}

export const ICH: CharacterDef = {
  id: 'ich',
  name: 'ICH',
  height: 1.7,
  eyeHeight: 1.5,
  bones: [{ name: 'root', at: [0, 0, 0] }],
  limbs: [],
  clips: [blocked('idle', 1, [[0, {}], [1, {}]], { loop: true })],
  build,
};
