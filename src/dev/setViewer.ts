import { Actor } from '../cast/actor';
import { CAST } from '../cast/index';
import { buildCabin, type LightState } from '../set/cabin';
import { AISLE, rowX } from '../set/layout';
import { Stage, type QualitySetting } from '../three/stage';

/**
 * Set viewer: the cabin on its own, with the cast standing in the aisle for scale.
 * Simulated from zero with fixed steps, so a URL always shows the same picture.
 *
 *   ?dev=set                         the default game view at row 14
 *   &light=boarding|night|alert      lighting state
 *   &x=0&y=1.45&dist=6.6&ty=1.1&fov=30   camera: stands at (x + dx, y, dist), looks at (x, ty, tz)
 *   &dx=0&tz=0                       camera offset along the cabin / target depth
 *   &cast=0                          leave the characters out
 *   &recline=13:1  &tray=14B:1  &door=1  &bin=14:1  &call=13     moving parts
 *   &t=1                             seconds simulated before the picture
 *   &q=high|mid|low                  quality tier
 *   &live=1                          keeps running; drag to pan along the cabin, wheel to zoom
 */
export async function startSetViewer(host: HTMLElement, params: URLSearchParams): Promise<void> {
  const num = (k: string, d: number): number => (params.has(k) ? Number(params.get(k)) : d);
  const stage = new Stage(host, (params.get('q') as QualitySetting | null) ?? 'high');
  const cabin = buildCabin();
  stage.scene.add(cabin.group);
  cabin.applyTier(stage.tier);
  cabin.setLight((params.get('light') as LightState | null) ?? 'boarding', true);

  const pair = (k: string): [string, number] | null => {
    const v = params.get(k);
    if (!v) return null;
    const [a, b] = v.split(':');
    return [a, Number(b ?? 1)];
  };
  const rec = pair('recline');
  if (rec) cabin.setRecline(Number(rec[0]), rec[1]);
  const tray = pair('tray');
  if (tray) cabin.setTray(Number(tray[0].slice(0, -1)), tray[0].slice(-1) as 'A' | 'B' | 'C', tray[1]);
  if (params.has('door')) cabin.setDoor(num('door', 1));
  const bin = pair('bin');
  if (bin) cabin.setBin(Number(bin[0]), bin[1]);
  if (params.has('call')) cabin.setCall(num('call', 13), true);

  const actors: Actor[] = [];
  if (params.get('cast') !== '0') {
    const spots: Array<[string, number, number]> = [['vtgm', rowX(13) - 0.1, 60], ['r3mi', rowX(14) + 0.1, -50], ['ich', rowX(15) + 0.2, -60], ['troll', rowX(12) - 0.3, 90]];
    for (const [id, x, deg] of spots) {
      const a = new Actor(CAST[id]);
      a.place(x, AISLE.z, deg);
      stage.scene.add(a.root);
      a.blob.visible = stage.tier.shadows === 0;
      actors.push(a);
    }
  }

  const H = 1 / 60;
  const step = (dt: number): void => {
    cabin.update(dt);
    for (const a of actors) a.update(dt);
  };
  for (let i = 0, n = Math.round(num('t', 0.5) / H); i < n; i++) step(H);

  const cam = stage.camera;
  let x = num('x', 0), dist = num('dist', 6.6);
  const y = num('y', 1.45), ty = num('ty', 1.1), tz = num('tz', 0), dx = num('dx', 0);
  cam.fov = num('fov', 30);
  const place = (): void => {
    cam.position.set(x + dx, y, dist);
    cam.lookAt(x, ty, tz);
    cam.updateProjectionMatrix();
    stage.focus.set(x, ty, tz);
  };
  place();
  stage.dofAmount = num('dof', 1);
  stage.render(H);
  stage.render(H);
  (window as unknown as Record<string, unknown>).__viewer = { stage, cabin, actors };
  (window as unknown as { __ready: boolean }).__ready = true;

  if (!params.has('live')) return;
  let drag = false, px = 0;
  stage.canvas.addEventListener('pointerdown', (e) => { drag = true; px = e.clientX; });
  addEventListener('pointerup', () => { drag = false; });
  addEventListener('pointermove', (e) => { if (drag) { x -= (e.clientX - px) * 0.01; px = e.clientX; } });
  addEventListener('wheel', (e) => { dist = Math.max(1.5, dist * (1 + Math.sign(e.deltaY) * 0.08)); });
  let last = performance.now();
  const frame = (now: number): void => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    step(dt);
    place();
    stage.render(dt);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
