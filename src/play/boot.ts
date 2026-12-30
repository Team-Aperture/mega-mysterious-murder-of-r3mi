import { wide } from './director';
import { Game } from './game';
import { clearProgress, defaultProgress, loadProgress, PHASES, type Phase } from './state';
import { runChapter } from '../tale/k0/chapter';
import { arrange, makeProps } from '../tale/k0/stage';
import { rowX } from '../set/layout';
import type { QualitySetting } from '../three/stage';
import { h } from '../ui/dom';
import { Hud } from '../ui/hud';
import { Loading, openPause, titleScreen } from '../ui/menus';

/** Loading screen, title screen, then the chapter. */
export async function startGame(host: HTMLElement, ui: HTMLElement, params: URLSearchParams): Promise<void> {
  const loading = new Loading(ui);
  ui.append(h('div', { class: 'rotate', text: 'Im Querformat sieht man mehr von der Kabine.' }));
  await document.fonts.ready.catch(() => undefined);
  const q = params.get('q');
  const g = new Game(host, ui, q === 'low' || q === 'mid' || q === 'high' ? (q as QualitySetting) : undefined);
  (window as unknown as { __game: Game }).__game = g;
  if (params.has('speed')) g.timeScale = Math.max(0.25, Number(params.get('speed')) || 1);
  if (params.has('every')) g.renderEvery = Math.max(1, Math.round(Number(params.get('every')) || 1));
  loading.set(0.1, 'Bordkarten werden geprüft …');
  await g.load((k, label) => loading.set(k, label));
  const hud = new Hud(g);
  hud.onMenu = () => openPause(g);

  // behind the title: the cabin at night, the camera drifting slowly along the rows
  const saved = loadProgress();
  const canContinue = !!saved && saved.phase !== 'board' && saved.phase !== 'done';
  const props = makeProps(g);
  arrange(g, 'report', props);
  props.tin.removeFromParent();
  let t = 0;
  g.cam.cut((s, dt) => {
    t += dt;
    const x = rowX(14) - 0.6 + Math.sin(t * 0.07) * 1.6;
    wide(x, { dist: 6.2, fov: 29 })(s, dt);
    s.dof = 1;
  });
  g.start();
  loading.done();
  (window as unknown as { __ready: boolean }).__ready = true;

  // ?phase=secret jumps straight to the start of a phase (for looking at one scene)
  const jump = params.get('phase') as Phase | null;
  if (jump && PHASES.includes(jump)) {
    g.progress = { ...defaultProgress(), phase: jump };
    if (jump === 'case') g.progress.findings = ['r3mi', 'tank', 'bag'];
  } else {
    const how = params.get('start') === 'new' ? 'new' : params.get('start') === 'continue' && canContinue ? 'continue' : await titleScreen(g, canContinue);
    if (how === 'new') { clearProgress(); g.progress = defaultProgress(); }
  }
  await g.fade(1, 0.6);
  await runChapter(g, hud);
}
