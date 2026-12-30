import type { Game } from '../play/game';
import { clearProgress } from '../play/state';
import { h } from './dom';

/** Loading screen, title screen, pause menu, settings, end screen. */
const LOGO = `${import.meta.env.BASE_URL}brand/logo.webp`;
const LOGO_SMALL = `${import.meta.env.BASE_URL}brand/logo-768.webp`;
export const logoUrl = (): string => (Math.max(innerWidth, innerHeight) * (devicePixelRatio || 1) < 1000 ? LOGO_SMALL : LOGO);

export class Loading {
  private readonly bar = h('i');
  private readonly txt = h('div', { class: 'txt', text: 'Bordkarten werden geprüft …' });
  readonly el = h('div', { class: 'loading' }, h('div', { class: 'bar' }, this.bar), this.txt);
  constructor(root: HTMLElement) { root.append(this.el); }
  set(k: number, label: string): void {
    this.bar.style.width = `${Math.round(k * 100)}%`;
    if (label) this.txt.textContent = label;
  }
  done(): void {
    this.el.classList.add('out');
    window.setTimeout(() => this.el.remove(), 600);
  }
}

function overlay(g: Game, title: string, build: (panel: HTMLElement, close: () => void) => void, onClose?: () => void): () => void {
  const panel = h('div', { class: 'panel', role: 'dialog', 'aria-label': title }, h('h2', { text: title }));
  const ov = h('div', { class: 'overlay' }, panel);
  const close = (): void => {
    ov.remove();
    removeEventListener('keydown', onKey, true);
    onClose?.();
  };
  const onKey = (e: KeyboardEvent): void => { if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close(); } };
  addEventListener('keydown', onKey, true);
  build(panel, close);
  g.ui.append(ov);
  (panel.querySelector('button, a') as HTMLElement | null)?.focus({ preventScroll: true });
  return close;
}

const button = (text: string, run: () => void, quiet = false): HTMLButtonElement => {
  const b = h('button', { class: quiet ? 'btn quiet' : 'btn', text });
  b.addEventListener('click', (e) => { e.stopPropagation(); run(); });
  return b;
};

/** Settings: sound, text speed, motion, graphics. */
export function openSettings(g: Game, onClose?: () => void): void {
  overlay(g, 'Einstellungen', (panel, close) => {
    const s = g.settings;
    const slider = (label: string, key: 'music' | 'sfx' | 'voice' | 'textSpeed', min: number, max: number, note?: string): HTMLElement => {
      const inp = h('input', { type: 'range', min, max, step: 0.05, value: s[key], 'aria-label': label });
      inp.addEventListener('input', () => { s[key] = Number(inp.value); g.saveSettings(); });
      return h('label', { class: 'row' }, h('span', {}, label, note ? h('small', { text: note }) : ''), inp);
    };
    const motion = h('input', { type: 'checkbox', 'aria-label': 'Bewegung reduzieren' });
    motion.checked = s.reducedMotion;
    motion.addEventListener('change', () => { s.reducedMotion = motion.checked; g.saveSettings(); });
    const mute = h('input', { type: 'checkbox', 'aria-label': 'Ton aus' });
    mute.checked = s.muted;
    mute.addEventListener('change', () => { s.muted = mute.checked; g.saveSettings(); });
    const q = h('select', { 'aria-label': 'Grafik' },
      h('option', { value: 'auto', text: 'Automatisch' }), h('option', { value: 'high', text: 'Hoch' }),
      h('option', { value: 'mid', text: 'Mittel' }), h('option', { value: 'low', text: 'Niedrig' }));
    q.value = s.quality;
    q.addEventListener('change', () => { s.quality = q.value as typeof s.quality; g.saveSettings(); });
    panel.append(
      slider('Musik', 'music', 0, 1), slider('Geräusche', 'sfx', 0, 1), slider('Stimmen', 'voice', 0, 1),
      h('label', { class: 'row' }, h('span', { text: 'Ton aus' }), mute),
      slider('Textgeschwindigkeit', 'textSpeed', 0.5, 2.5),
      h('label', { class: 'row' }, h('span', {}, 'Bewegung reduzieren', h('small', { text: 'Kurze Kamerafahrten, kein Wackeln.' })), motion),
      h('label', { class: 'row' }, h('span', {}, 'Grafik', h('small', { text: 'Automatisch schaltet herunter, wenn es ruckelt.' })), q),
      h('div', { class: 'col', style: 'margin-top:14px' }, button('Fertig', close)),
    );
  }, onClose);
}

/** Pause menu (Esc or the Menü button). */
export function openPause(g: Game): void {
  if (document.querySelector('.overlay')) return;
  const hadControl = g.control;
  g.setControl(false);
  g.stop();
  const resume = (): void => { g.start(); if (hadControl) g.setControl(true); };
  overlay(g, 'Pause', (panel, close) => {
    panel.append(h('div', { class: 'col' },
      button('Weiterspielen', close),
      button('Einstellungen', () => { openSettings(g); }, true),
      button('Kapitel von vorn', () => { clearProgress(); location.href = location.pathname; }, true),
      button('Hauptmenü', () => { location.href = location.pathname; }, true),
    ));
  }, resume);
}

/** Title screen. Resolves with 'new' or 'continue'. */
export function titleScreen(g: Game, canContinue: boolean): Promise<'new' | 'continue'> {
  return new Promise((resolve) => {
    const menu = h('div', { class: 'menu' });
    const el = h('div', { class: 'title' },
      h('img', { class: 'logo', src: logoUrl(), alt: 'Der außerordentliche rätselhafte Todesfall von R-3MI', draggable: 'false' }),
      h('div', { class: 'tag', text: 'Kapitel 0 · Boarding abgeschlossen' }),
      menu,
      h('div', { class: 'foot' }, 'Ein inoffizielles viertes Kalibrierungsanlage-Abenteuer von Team_Aperture · ',
        h('a', { href: `${import.meta.env.BASE_URL}classic/`, text: 'zum 2D-Prototyp' })),
    );
    const go = (how: 'new' | 'continue'): void => {
      g.audio.unlock();
      el.remove();
      resolve(how);
    };
    if (canContinue) menu.append(button('Weiterspielen', () => go('continue')));
    menu.append(button(canContinue ? 'Neues Spiel' : 'Spiel starten', () => go('new')));
    menu.append(button('Einstellungen', () => openSettings(g), true));
    menu.append(button('Figurenlabor', () => { location.href = `${location.pathname}?lab`; }, true));
    g.ui.append(el);
    (menu.querySelector('button') as HTMLElement).focus();
  });
}

/** After the last scene. */
export function endScreen(g: Game): void {
  const found = g.progress.oddities.length;
  overlay(g, 'Ende von Kapitel 0', (panel) => {
    panel.append(
      h('p', { text: 'R-3MI schläft. V-TGM ermittelt. Und in deiner Manteltasche liegt eine Dose, auf der „Pfefferminz“ steht.' }),
      h('p', { text: found >= 4
        ? 'Ungereimtheiten notiert: 4 von 4. Irgendetwas an diesem Flug ist merkwürdig. Du weißt nur noch nicht, was.'
        : `Ungereimtheiten notiert: ${found} von 4. Es gab noch mehr zu sehen, das nicht ganz passt.` }),
      h('div', { class: 'col' },
        button('Noch einmal spielen', () => { clearProgress(); location.href = location.pathname; }),
        button('Hauptmenü', () => { location.href = location.pathname; }, true),
      ),
    );
  });
}
