import * as THREE from 'three';
import { splitArmGoals } from '../rig/clip';
import { Actor } from '../cast/actor';
import { CAST } from '../cast/index';
import { PITCH, SEAT } from '../set/layout';
import { Stage, type QualitySetting } from '../three/stage';

/**
 * Model viewer: one character (or several copies turned to different sides) in a neutral
 * studio. Everything is set through the URL, and the frame is simulated with fixed steps from
 * zero, so a given URL always shows the same picture.
 *
 *   ?dev=model&c=r3mi                 front view
 *   &turn=0,90,180,270                copies standing next to each other, each turned by so many degrees
 *   &clip=idle&t=1.5                  clip and time (seconds simulated before the picture is taken)
 *   &expr=happy                       eye expression
 *   &walk=1                           walks on the spot (the camera rides along)
 *   &look=1,1.5,2                     world point to look at
 *   &yaw=20&pitch=8&dist=6&fov=28&ty=1.05   camera
 *   &pose=armL.rx:-40,foreL.rx:-60    extra pose values on top of the clip (degrees / metres)
 *   &props=hat,magnifier              shows things the character can wear or hold
 *   &seat=1                           draws a stand-in airline seat (and the one in front) around the origin,
 *                                     for seated poses: use it with turn=-90 (seats face -X) and one copy
 *   &recline=1                        reclines the seat in front
 *   &q=high|mid|low                   quality tier
 *   &live=1                           keeps running and lets you orbit with the mouse
 */
export async function startViewer(host: HTMLElement, params: URLSearchParams): Promise<void> {
  const num = (k: string, d: number): number => (params.has(k) ? Number(params.get(k)) : d);
  const stage = new Stage(host, (params.get('q') as QualitySetting | null) ?? 'high');
  const scene = stage.scene;
  scene.background = new THREE.Color(params.get('bg') === 'light' ? 0x8a8f98 : 0x11131a);

  // studio: a floor that fades into the backdrop, a key light with shadows, a cool rim
  const floor = new THREE.Mesh(new THREE.CircleGeometry(14, 64), new THREE.MeshStandardMaterial({ color: 0x23262e, roughness: 0.82, metalness: 0.05 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  scene.fog = new THREE.Fog(scene.background.getHex(), 9, 22);
  const key = new THREE.DirectionalLight(0xfff1dd, 2.6);
  key.position.set(-3.2, 5.5, 4.5);
  key.castShadow = stage.tier.shadows > 0;
  key.shadow.mapSize.setScalar(stage.tier.shadows || 512);
  key.shadow.camera.left = -4; key.shadow.camera.right = 4; key.shadow.camera.top = 4; key.shadow.camera.bottom = -1;
  key.shadow.camera.near = 1; key.shadow.camera.far = 16;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  scene.add(key, key.target);
  const rim = new THREE.DirectionalLight(0x8fb4ff, 1.5);
  rim.position.set(3.5, 3.2, -5);
  scene.add(rim);
  scene.add(new THREE.HemisphereLight(0xbcc6e0, 0x1a1c22, 0.55));

  const def = CAST[params.get('c') ?? 'r3mi'];
  if (!def) throw new Error(`unknown character "${params.get('c')}"`);
  const turns = (params.get('turn') ?? '0').split(',').map(Number);
  const gap = num('gap', Math.max(1.0, def.height * 0.62));
  const actors: Actor[] = [];
  turns.forEach((deg, i) => {
    const a = new Actor(def);
    a.place((i - (turns.length - 1) / 2) * gap, 0, deg);
    scene.add(a.root);
    actors.push(a);
  });
  key.target.position.set(0, def.height * 0.5, 0);

  if (params.has('seat')) scene.add(seatProxy(num('recline', 0)));

  const clip = params.get('clip');
  const expr = params.get('expr');
  const extra = (params.get('pose') ?? '').split(',').filter(Boolean).map((kv) => kv.split(':') as [string, string]);
  const look = params.get('look')?.split(',').map(Number);
  const walk = num('walk', 0);
  for (const a of actors) {
    if (clip && a.has(clip)) void a.play(clip, { fade: 0 });
    if (expr) a.express(expr, true);
    for (const pr of (params.get('props') ?? '').split(',').filter(Boolean)) a.show(pr);
    if (look) a.look = new THREE.Vector3(look[0], look[1], look[2]);
    if (extra.length) {
      // a one-key additive clip made from the URL
      a.anim.add(splitArmGoals({ name: '__url', duration: 1, loop: true, tracks: Object.fromEntries(extra.map(([k, v]) => [k, [{ t: 0, v: Number(v) }]])) }));
      void a.play('__url', { layer: 'url', additive: true, fade: 0 });
    }
    if (walk) void a.walkTo(a.x + Math.sin(a.heading) * 1000, { z: a.z + Math.cos(a.heading) * 1000, speed: walk });
  }

  const t = num('t', 0.5);
  const H = 1 / 60;
  const origin = actors.map((a) => ({ x: a.x, z: a.z }));
  const stepAll = (dt: number): void => {
    actors.forEach((a, i) => {
      a.update(dt);
      if (walk) {
        // treadmill: put the actor back and keep everything else
        a.root.position.x -= a.x - origin[i].x;
        a.root.position.z -= a.z - origin[i].z;
        a.root.updateMatrixWorld(true);
      }
    });
  };
  for (let i = 0, n = Math.round(t / H); i < n; i++) stepAll(H);

  // camera
  const cam = stage.camera;
  let yaw = num('yaw', 0) * Math.PI / 180, pitch = num('pitch', 6) * Math.PI / 180;
  let dist = num('dist', def.height * 2.6 + (turns.length - 1) * gap * 0.9);
  const ty = num('ty', def.height * 0.52), tx = num('tx', 0);
  cam.fov = num('fov', 28);
  const place = (): void => {
    cam.position.set(tx + Math.sin(yaw) * Math.cos(pitch) * dist, ty + Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist);
    cam.lookAt(tx, ty, 0);
    cam.updateProjectionMatrix();
    stage.focus.set(tx, ty, 0);
  };
  place();
  stage.dofAmount = num('dof', 0.5);
  stage.render(H);
  stage.render(H);
  (window as unknown as Record<string, unknown>).__viewer = { stage, actors };
  (window as unknown as { __ready: boolean }).__ready = true;

  if (!params.has('live')) return;
  let drag = false, px = 0, py = 0;
  stage.canvas.addEventListener('pointerdown', (e) => { drag = true; px = e.clientX; py = e.clientY; });
  addEventListener('pointerup', () => { drag = false; });
  addEventListener('pointermove', (e) => {
    if (!drag) return;
    yaw -= (e.clientX - px) * 0.006;
    pitch = Math.max(-0.2, Math.min(1.2, pitch + (e.clientY - py) * 0.004));
    px = e.clientX; py = e.clientY;
  });
  addEventListener('wheel', (e) => { dist = Math.max(1, dist * (1 + Math.sign(e.deltaY) * 0.08)); });
  let last = performance.now();
  const frame = (now: number): void => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    stepAll(dt);
    place();
    stage.render(dt);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

/** A grey stand-in for seat C of a row and the seat in front of it, from the layout's measurements. */
function seatProxy(recline: number): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x3a4a78, roughness: 0.9 });
  const add = (w: number, h: number, d: number, x: number, y: number, z: number, parent: THREE.Object3D = g): THREE.Mesh => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    m.castShadow = m.receiveShadow = true;
    parent.add(m);
    return m;
  };
  for (const [dx, rec] of [[0, 0], [-PITCH, recline]] as const) {
    add(SEAT.depth, 0.1, SEAT.width, dx, SEAT.panY - 0.05, 0);
    add(0.05, SEAT.panY - 0.1, SEAT.width * 0.8, dx, (SEAT.panY - 0.1) / 2, 0);
    const back = new THREE.Group();
    back.position.set(dx + SEAT.hingeX, SEAT.hingeY, 0);
    back.rotation.z = -(SEAT.backLean + rec * SEAT.recline) * Math.PI / 180;
    add(SEAT.backThick, SEAT.backLen, SEAT.width, SEAT.backThick / 2, SEAT.backLen / 2, 0, back);
    g.add(back);
    // the armrest on the window side (the aisle one is folded up)
    add(SEAT.armLen, 0.04, 0.05, dx + SEAT.hingeX - SEAT.armLen / 2, SEAT.armY - 0.02, -SEAT.width / 2 - 0.03);
  }
  return g;
}
