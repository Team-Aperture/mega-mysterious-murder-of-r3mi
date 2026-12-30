import * as THREE from 'three';
import { Actor } from '../cast/actor';
import { CAST } from '../cast/index';
import { EXPRESSIONS } from '../cast/optic';
import { Stage, type QualitySetting } from '../three/stage';
import { h } from '../ui/dom';

/**
 * Figurenlabor: look at any character from any side, play any of its clips at any speed, pause
 * and step through it, switch expressions, let it walk on the spot, and show what it can wear
 * or hold. It is the place to check that an animation really is an animation.
 *
 * Open it from the title screen or at `?lab`. The view is kept in the address
 * (`?lab&c=vtgm&clip=eyeRoll&speed=0.5`), so it can be shared.
 */
export async function startLab(host: HTMLElement, ui: HTMLElement, params: URLSearchParams): Promise<void> {
  const stage = new Stage(host, (params.get('q') as QualitySetting | null) ?? 'auto');
  const scene = stage.scene;
  scene.background = new THREE.Color(0x12141b);
  scene.fog = new THREE.Fog(0x12141b, 9, 22);
  const floor = new THREE.Mesh(new THREE.CircleGeometry(14, 64), new THREE.MeshStandardMaterial({ color: 0x23262e, roughness: 0.82, metalness: 0.05 }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  const key = new THREE.DirectionalLight(0xfff1dd, 2.6);
  key.position.set(-3.2, 5.5, 4.5);
  key.castShadow = stage.tier.shadows > 0;
  key.shadow.mapSize.setScalar(stage.tier.shadows || 512);
  Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3.5, bottom: -1, near: 1, far: 16 });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  const rim = new THREE.DirectionalLight(0x8fb4ff, 1.5);
  rim.position.set(3.5, 3.2, -5);
  scene.add(key, key.target, rim, new THREE.HemisphereLight(0xbcc6e0, 0x1a1c22, 0.55));

  let actor!: Actor;
  let clip = '';
  let playing = true;
  let speed = Number(params.get('speed')) || 1;
  let walking = false;
  let time = 0;
  let duration = 1;
  let yaw = -0.5, pitch = 0.12, dist = 5;

  const names: Record<string, string> = { r3mi: 'R-3MI', vtgm: 'V-TGM', ich: 'ICH', troll: 'T-R0LL1' };
  const who = h('select', { 'aria-label': 'Figur' }, ...Object.keys(CAST).map((id) => h('option', { value: id, text: names[id] ?? id })));
  const clips = h('select', { 'aria-label': 'Bewegung' });
  const exprs = h('select', { 'aria-label': 'Ausdruck' });
  const play = h('button', { class: 'lab-btn', text: 'Pause' });
  const stepBtn = h('button', { class: 'lab-btn', text: 'Bild +' });
  const scrub = h('input', { type: 'range', min: 0, max: 1, step: 0.001, value: 0, 'aria-label': 'Zeit' });
  const spd = h('input', { type: 'range', min: 0.1, max: 2, step: 0.05, value: speed, 'aria-label': 'Tempo' });
  const spdLabel = h('span', { text: `${speed.toFixed(2)}×` });
  const walk = h('input', { type: 'checkbox', 'aria-label': 'Gehen' });
  const propBox = h('div', { class: 'lab-props' });
  const info = h('div', { class: 'lab-info' });
  const row = (label: string, ...el: (Node | string)[]): HTMLElement => h('label', { class: 'lab-row' }, h('span', { text: label }), ...el);
  const exprRow = row('Ausdruck', exprs);
  const panel = h('div', { class: 'lab' },
    h('h2', { text: 'Figurenlabor' }),
    row('Figur', who), row('Bewegung', clips), exprRow,
    h('div', { class: 'lab-row' }, play, stepBtn),
    row('Zeit', scrub), row('Tempo', spd, spdLabel), row('Gehen', walk), propBox, info,
    h('a', { class: 'lab-back', href: location.pathname, text: '← Zum Spiel' }),
  );
  ui.append(panel);

  const url = (): void => {
    const q = new URLSearchParams({ lab: '', c: actor.id, clip });
    if (speed !== 1) q.set('speed', String(speed));
    history.replaceState(null, '', `${location.pathname}?${q.toString().replace('lab=&', 'lab&')}`);
  };

  const setClip = (name: string): void => {
    clip = name;
    time = 0;
    actor.anim.reset(name);
    duration = actor.anim.clips.get(name)?.duration ?? 1;
    scrub.max = String(duration);
    clips.value = name;
    info.textContent = `${duration.toFixed(2)} s${actor.anim.clips.get(name)?.loop ? ' · Schleife' : ''}`;
    url();
  };

  const setActor = (id: string): void => {
    if (actor) scene.remove(actor.root);
    actor = new Actor(CAST[id]);
    actor.place(0, 0, 0);
    scene.add(actor.root);
    actor.blob.visible = stage.tier.shadows === 0;
    key.target.position.set(0, actor.def.height * 0.5, 0);
    dist = actor.def.height * 2.4 + 0.8;
    clips.innerHTML = '';
    for (const n of actor.anim.clips.keys()) if (n !== 'tpose') clips.append(h('option', { value: n, text: n }));
    exprs.innerHTML = '';
    const table = { ...EXPRESSIONS, ...(actor.def.expressions ?? {}) };
    for (const n of Object.keys(table)) exprs.append(h('option', { value: n, text: n }));
    exprRow.style.display = actor.parts.optic ? '' : 'none';
    propBox.innerHTML = '';
    for (const p of Object.keys(actor.parts.props ?? {})) {
      const cb = h('input', { type: 'checkbox' });
      cb.addEventListener('change', () => actor.show(p, cb.checked));
      propBox.append(h('label', { class: 'lab-check' }, cb, p));
    }
    walking = false;
    walk.checked = false;
    walk.disabled = !actor.gait;
    who.value = id;
    const want = params.get('clip');
    setClip(want && actor.has(want) ? want : actor.def.idleClip ?? 'idle');
  };

  who.addEventListener('change', () => { params.delete('clip'); setActor(who.value); });
  clips.addEventListener('change', () => setClip(clips.value));
  exprs.addEventListener('change', () => actor.express(exprs.value));
  play.addEventListener('click', () => { playing = !playing; play.textContent = playing ? 'Pause' : 'Weiter'; });
  stepBtn.addEventListener('click', () => { playing = false; play.textContent = 'Weiter'; tick(1 / 30); });
  scrub.addEventListener('input', () => {
    playing = false;
    play.textContent = 'Weiter';
    // re-simulate from the start of the clip to the chosen time, so springs and hoses agree
    const t = Number(scrub.value);
    actor.anim.reset(clip);
    time = 0;
    for (let i = 0, n = Math.round(t * 60); i < n; i++) tick(1 / 60, false);
  });
  spd.addEventListener('input', () => { speed = Number(spd.value); spdLabel.textContent = `${speed.toFixed(2)}×`; url(); });
  walk.addEventListener('change', () => {
    walking = walk.checked;
    if (walking) void actor.walkTo(1000, { z: 0 }); else { actor.stop(); actor.place(0, 0, 0); }
    actor.face(walking ? 90 : 0, true);
  });

  const tick = (dt: number, show = true): void => {
    actor.update(dt);
    if (walking) {
      // treadmill: keep the walker in the middle
      actor.root.position.x -= actor.x;
      actor.root.updateMatrixWorld(true);
    }
    time += dt;
    if (!show) return;
    const c = actor.anim.clips.get(clip);
    scrub.value = String(c?.loop ? time % duration : Math.min(time, duration));
  };

  // orbit with the pointer, zoom with the wheel or a pinch
  const pointers = new Map<number, { x: number; y: number }>();
  let pinch = 0;
  stage.canvas.addEventListener('pointerdown', (e) => { pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); stage.canvas.setPointerCapture(e.pointerId); });
  stage.canvas.addEventListener('pointerup', (e) => { pointers.delete(e.pointerId); pinch = 0; });
  stage.canvas.addEventListener('pointercancel', (e) => { pointers.delete(e.pointerId); pinch = 0; });
  stage.canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    if (pointers.size === 1) {
      yaw -= (e.clientX - p.x) * 0.006;
      pitch = Math.max(-0.15, Math.min(1.2, pitch + (e.clientY - p.y) * 0.004));
    }
    p.x = e.clientX;
    p.y = e.clientY;
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()];
      const d = Math.hypot(a.x - b.x, a.y - b.y);
      if (pinch) dist = Math.max(1.2, Math.min(12, dist * (pinch / d)));
      pinch = d;
    }
  });
  stage.canvas.addEventListener('wheel', (e) => { e.preventDefault(); dist = Math.max(1.2, Math.min(12, dist * (1 + Math.sign(e.deltaY) * 0.08))); }, { passive: false });

  setActor(CAST[params.get('c') ?? ''] ? params.get('c')! : 'r3mi');
  stage.dofAmount = 0.35;
  let last = performance.now();
  const frame = (now: number): void => {
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (playing) tick(dt * speed);
    const ty = actor.def.height * 0.52;
    stage.camera.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, ty + Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist);
    stage.camera.lookAt(0, ty, 0);
    stage.focus.set(0, ty, 0);
    stage.render(dt);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  (window as unknown as { __ready: boolean }).__ready = true;
}
