import * as THREE from 'three';

/**
 * The image-based light: a tiny procedural "studio" (a dark room with a few glowing panels),
 * rendered once into a pre-filtered environment map. It gives every glossy shell, glass tank
 * and metal trim something to reflect, without shipping an HDR image.
 *
 * The panels are placed like the light sources of the cabin: long cool strips overhead, a row
 * of dim blue windows on one side, a few warm reading lamps.
 */
export function buildEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
  const scene = new THREE.Scene();
  const room = new THREE.Mesh(
    new THREE.BoxGeometry(24, 10, 24),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.012, 0.014, 0.024), side: THREE.BackSide }),
  );
  scene.add(room);

  const panel = (w: number, h: number, r: number, g: number, b: number, pos: [number, number, number], look: [number, number, number]) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b), side: THREE.DoubleSide }));
    m.position.set(...pos);
    m.lookAt(...look);
    scene.add(m);
  };
  // overhead strips (cool white), slightly in front of and behind the subject
  panel(14, 1.1, 5.2, 5.6, 6.4, [0, 4.6, 1.6], [0, 0, 0]);
  panel(14, 0.7, 3.0, 3.3, 3.9, [0, 4.6, -2.2], [0, 0, 0]);
  // big soft key from the camera side, upper left
  panel(5, 3.2, 2.3, 2.2, 2.0, [-5.5, 3.2, 8], [0, 1, 0]);
  // warm practicals
  panel(1.2, 1.2, 9, 6.2, 3.0, [4.5, 2.6, 5], [0, 1, 0]);
  panel(0.9, 0.9, 7, 4.6, 2.2, [-7, 1.8, -3], [0, 1, 0]);
  // the window row (dim blue night)
  for (let i = -4; i <= 4; i++) panel(0.7, 1.0, 0.25, 0.42, 0.9, [i * 2.2, 1.6, -9], [i * 2.2, 1.6, 0]);
  // a faint floor bounce so undersides are not black
  panel(16, 12, 0.05, 0.05, 0.075, [0, -4.4, 0], [0, 0, 0]);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(scene, 0.035);
  pmrem.dispose();
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
  });
  return target.texture;
}
