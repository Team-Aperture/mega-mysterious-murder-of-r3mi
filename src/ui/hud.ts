import type { Game } from '../play/game';
import { counted, FINDINGS, ODDITIES } from '../tale/k0/casefile';
import { h } from './dom';

/**
 * The few things on screen while the player has control: the current goal, the case file,
 * the coat pocket, the menu.
 */
export class Hud {
  readonly el = h('div', { class: 'hud' });
  private readonly goal = h('div', { class: 'goal' });
  private readonly fileBtn = h('button', { hidden: true }, 'Fallakte');
  private readonly count = h('span', { class: 'n', text: '0' });
  private readonly pocketBtn = h('button', { hidden: true }, 'Manteltasche');
  private readonly menuBtn = h('button', {}, 'Menü');
  onPocket: (() => void) | null = null;
  onMenu: (() => void) | null = null;

  constructor(private readonly g: Game) {
    this.fileBtn.append(this.count);
    this.el.append(this.goal, h('div', { class: 'btns' }, this.pocketBtn, this.fileBtn, this.menuBtn));
    g.ui.append(this.el);
    this.fileBtn.addEventListener('click', (e) => { e.stopPropagation(); this.openFile(); });
    this.pocketBtn.addEventListener('click', (e) => { e.stopPropagation(); this.onPocket?.(); });
    this.menuBtn.addEventListener('click', (e) => { e.stopPropagation(); this.onMenu?.(); });
    addEventListener('keydown', (e) => {
      if (document.querySelector('.overlay, .title')) return;
      const k = e.key.toLowerCase();
      // the pause menu is available at any time, also in the middle of a scene
      if (k === 'escape') { this.onMenu?.(); return; }
      if (!g.control || g.busy) return;
      if (k === 'f' && !this.fileBtn.hidden) this.openFile();
      else if (k === 'm' && !this.pocketBtn.hidden) this.onPocket?.();
    });
  }

  setGoal(html: string): void { this.goal.innerHTML = html; }

  /** Shows the case file and pocket buttons (from the investigation on). */
  investigation(on: boolean): void {
    this.fileBtn.hidden = !on;
    this.pocketBtn.hidden = !on;
    this.refresh(false);
  }

  refresh(flash: boolean): void {
    const p = this.g.progress;
    this.count.textContent = String(counted(p.findings, p.oddities));
    if (flash) {
      this.fileBtn.classList.remove('flash');
      void this.fileBtn.offsetWidth;
      this.fileBtn.classList.add('flash');
    }
  }

  openFile(): void {
    if (document.querySelector('.overlay')) return;
    const p = this.g.progress;
    const pages = [
      { name: 'Befunde', ids: p.findings, src: FINDINGS, empty: 'Noch nichts. V-TGM wartet.' },
      { name: 'Ungereimtheiten', ids: p.oddities, src: ODDITIES, empty: 'Noch nichts, das nicht passt.' },
    ];
    let cur = 0;
    const page = h('div', { class: 'page' });
    const tabs = h('div', { class: 'tabs', role: 'tablist' });
    const draw = (): void => {
      page.innerHTML = '';
      const pg = pages[cur];
      if (!pg.ids.length) page.append(h('div', { class: 'empty', text: pg.empty }));
      for (const id of pg.ids) {
        const e = pg.src[id];
        if (e) page.append(h('div', { class: 'entry' }, h('b', { text: e.title }), h('span', { text: e.note })));
      }
      [...tabs.children].forEach((t, i) => t.classList.toggle('on', i === cur));
    };
    pages.forEach((pg, i) => {
      const t = h('button', { class: 'tab', role: 'tab', text: `${pg.name} (${pg.ids.length})` });
      t.addEventListener('click', () => { cur = i; draw(); });
      tabs.append(t);
    });
    const close = h('button', { class: 'btn', text: 'Zuklappen' });
    const ov = h('div', { class: 'overlay' }, h('div', { class: 'panel file', role: 'dialog', 'aria-label': 'Fallakte' },
      h('header', {}, h('h2', { text: 'Fallakte · Flug 303 · Reihe 14' }), h('span', { class: 'stamp', text: 'BORDERMITTLUNG' })),
      tabs, page, h('footer', {}, close)));
    const done = (): void => { ov.remove(); removeEventListener('keydown', onKey, true); };
    const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape' || e.key.toLowerCase() === 'f') { e.stopPropagation(); e.preventDefault(); done(); } };
    close.addEventListener('click', done);
    ov.addEventListener('click', (e) => { if (e.target === ov) done(); });
    addEventListener('keydown', onKey, true);
    this.g.ui.append(ov);
    draw();
    close.focus({ preventScroll: true });
  }
}
