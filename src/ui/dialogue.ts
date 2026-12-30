import { h } from './dom';

/**
 * Dialogue presentation.
 *
 * Spoken lines appear in a panel at the bottom: the speaker's name on a plate in their light
 * colour, the line typed out at that character's pace, and for V-TGM the German subtitle under
 * her English line (canon). ICH's narration is a caption without a panel, in typewriter face.
 * Announcements run in a bar at the top and never block. Choices are buttons above the panel.
 *
 * The player sets the pace: one input completes the typing, the next one continues. Lines can
 * carry a `hold` (a beat before they can be continued) and `auto` (continue by themselves).
 * All timing advances through `update(dt)`, so it follows the game clock.
 */
export type Who = 'ich' | 'r3mi' | 'vtgm' | 'troll' | 'pa' | 'note';

export interface Line {
  who: Who;
  /** The line as spoken: German, or English for V-TGM. */
  text: string;
  /** German subtitle (V-TGM only). */
  sub?: string;
  /** Silence before the line appears (s). */
  pre?: number;
  /** Beat after the text is complete before it can be continued (s). */
  hold?: number;
  /** Continue by itself this many seconds after the text is complete. */
  auto?: number;
  /** Speaker label for announcements ("KAPITÄN", "T-R0LL1"). */
  label?: string;
}

export const NAMES: Record<Who, string> = { ich: 'ICH', r3mi: 'R-3MI', vtgm: 'V-TGM', troll: 'T-R0LL1', pa: 'DURCHSAGE', note: '' };

/** Characters per second, per voice. */
const CPS: Record<Who, number> = { ich: 40, r3mi: 50, vtgm: 40, troll: 42, pa: 40, note: 34 };

interface Glyph { el: HTMLElement; at: number; ch: string }

interface Active {
  line: Line;
  el: HTMLElement;
  glyphs: Glyph[];
  t: number;
  end: number;
  readyAt: number;
  ready: boolean;
  resolve: () => void;
  closing: boolean;
  lastChar: number;
}

export interface DialogueDeps {
  /** Called for every revealed character (voice blips, talk animation). */
  onChar(who: Who, ch: string, i: number): void;
  onLineStart(line: Line): void;
  onLineEnd(line: Line): void;
}

export interface DialogueSettings { speed: number }

export class Dialogue {
  readonly layer = h('div', { class: 'dlg-layer', 'aria-live': 'polite' });
  readonly paEl = h('div', { class: 'pa', role: 'status' });
  private active: Active | null = null;
  private paActive: Active | null = null;
  private choiceEl: HTMLElement | null = null;
  private timers: { left: number; done: () => void }[] = [];
  settings: DialogueSettings = { speed: 1 };
  /** While true, lines resolve at once without being shown (skipping a scene). */
  skipping = false;

  constructor(readonly root: HTMLElement, readonly deps: DialogueDeps) {
    root.append(this.layer, this.paEl);
  }

  /** A spoken line, a caption or a choice is waiting for the player. */
  get busy(): boolean { return !!this.active || !!this.choiceEl; }
  get choosing(): boolean { return !!this.choiceEl; }
  get speaking(): Who | null { return this.active?.line.who ?? null; }

  /** Shows a line and resolves when it is dismissed (input or `auto`). */
  async say(line: Line): Promise<void> {
    if (this.skipping) return;
    if (line.who === 'pa') return this.pa(line);
    if (line.pre) await this.wait(line.pre);
    if (this.skipping) return;
    this.close();
    const note = line.who === 'note';
    const el = h('div', { class: `dlg ${line.who}` });
    if (!note) el.append(h('div', { class: 'plate' }, h('span', { class: 'dot' }), h('span', { class: 'name', text: line.label ?? NAMES[line.who] })));
    const txt = h('div', { class: 'txt' });
    el.append(txt);
    const glyphs = this.build(txt, line.text, line.who);
    let end = glyphs.length ? glyphs[glyphs.length - 1].at : 0;
    if (line.sub) {
      const sub = h('div', { class: 'sub' });
      el.append(sub);
      // the subtitle types along with the line, so reading never lags behind
      const sg = this.build(sub, line.sub, line.who, Math.max(0.6, end) / Math.max(1, line.sub.length));
      glyphs.push(...sg.map((g) => ({ ...g, ch: '' })));
      glyphs.sort((a, b) => a.at - b.at);
      end = Math.max(end, sg.length ? sg[sg.length - 1].at : 0);
    }
    el.append(h('span', { class: 'next', 'aria-hidden': 'true' }));
    this.layer.append(el);
    return new Promise((resolve) => {
      this.active = { line, el, glyphs, t: 0, end, readyAt: end + (line.hold ?? 0.12), ready: false, resolve, closing: false, lastChar: -1 };
      this.deps.onLineStart(line);
    });
  }

  /** An announcement over the cabin speakers (top bar, continues by itself, never blocks). */
  pa(line: Line): Promise<void> {
    if (this.skipping) return Promise.resolve();
    this.paActive?.resolve();
    const el = this.paEl;
    el.innerHTML = '';
    el.append(h('span', { class: 'who', text: `DURCHSAGE · ${line.label ?? 'KAPITÄN'}` }));
    const txt = h('span', { class: 'txt' });
    el.append(txt);
    const glyphs = this.build(txt, line.text, 'pa');
    const end = glyphs.length ? glyphs[glyphs.length - 1].at : 0;
    el.classList.add('show');
    return new Promise((resolve) => {
      this.paActive = { line, el, glyphs, t: 0, end, readyAt: end + (line.hold ?? 0.6), ready: false, resolve, closing: false, lastChar: -1 };
      this.deps.onLineStart(line);
    });
  }

  /** Presents choices; resolves with the chosen index. */
  choose(options: string[]): Promise<number> {
    this.choiceEl?.remove();
    // ignores input for a moment, so a tap meant to continue the previous line can't pick an answer
    const wrap = h('div', { class: 'choices arming', role: 'menu' });
    window.setTimeout(() => wrap.classList.remove('arming'), 400);
    return new Promise((resolve) => {
      const pick = (i: number): void => {
        if (wrap.classList.contains('arming')) return;
        wrap.remove();
        this.choiceEl = null;
        document.removeEventListener('keydown', onKey, true);
        resolve(i);
      };
      let sel = 0;
      const btns = options.map((o, i) => {
        const b = h('button', { class: 'choice', role: 'menuitem' }, h('span', { class: 'k', text: `${i + 1}` }), h('span', { class: 'o', text: o }));
        b.addEventListener('click', (e) => { e.stopPropagation(); pick(i); });
        return b;
      });
      const mark = (): void => btns.forEach((b, i) => b.classList.toggle('sel', i === sel));
      const onKey = (e: KeyboardEvent): void => {
        const n = Number(e.key);
        if (n >= 1 && n <= options.length) { e.preventDefault(); e.stopPropagation(); pick(n - 1); }
        else if (e.key === 'ArrowDown' || e.key === 's') { sel = (sel + 1) % options.length; mark(); e.preventDefault(); e.stopPropagation(); }
        else if (e.key === 'ArrowUp' || e.key === 'w') { sel = (sel - 1 + options.length) % options.length; mark(); e.preventDefault(); e.stopPropagation(); }
        else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); pick(sel); }
      };
      document.addEventListener('keydown', onKey, true);
      wrap.append(...btns);
      this.root.append(wrap);
      this.choiceEl = wrap;
      mark();
    });
  }

  /** Player input: completes the typing, or continues. Returns true if it consumed the input. */
  advance(): boolean {
    const a = this.active;
    if (!a) return false;
    if (!a.ready) {
      if (a.t < a.end) { a.t = a.end; this.reveal(a); }
      a.readyAt = Math.min(a.readyAt, a.t + 0.1);
      return true;
    }
    this.finish(a);
    return true;
  }

  close(): void {
    if (this.active) this.finish(this.active);
  }

  /** Resolves and removes everything that is on screen or pending (skip, scene change). */
  flush(): void {
    const timers = this.timers;
    this.timers = [];
    for (const t of timers) t.done();
    if (this.active) this.finish(this.active);
    if (this.paActive) {
      const p = this.paActive;
      this.paActive = null;
      this.paEl.classList.remove('show');
      p.resolve();
    }
  }

  private finish(a: Active): void {
    if (a.closing) return;
    a.closing = true;
    if (this.active === a) this.active = null;
    a.el.classList.add('out');
    window.setTimeout(() => a.el.remove(), 160);
    this.deps.onLineEnd(a.line);
    a.resolve();
  }

  update(dt: number): void {
    const a = this.active;
    if (a && !a.closing) {
      a.t += dt * this.settings.speed;
      this.reveal(a);
      if (!a.ready && a.t >= a.readyAt) { a.ready = true; a.el.classList.add('ready'); }
      if (a.ready && a.line.auto !== undefined && a.t >= a.readyAt + a.line.auto) this.finish(a);
    }
    const p = this.paActive;
    if (p && !p.closing) {
      p.t += dt * this.settings.speed;
      this.reveal(p);
      if (p.t >= p.readyAt + (p.line.auto ?? 1.4)) {
        p.closing = true;
        this.paActive = null;
        this.paEl.classList.remove('show');
        this.deps.onLineEnd(p.line);
        p.resolve();
      }
    }
    if (this.timers.length) {
      const due = this.timers.filter((t) => (t.left -= dt) <= 0);
      if (due.length) { this.timers = this.timers.filter((t) => t.left > 0); for (const t of due) t.done(); }
    }
  }

  /** Waits in dialogue time, stepped by update(). */
  private wait(s: number): Promise<void> {
    return new Promise((r) => { this.timers.push({ left: s, done: r }); });
  }

  /** Builds per-character spans with reveal times (punctuation pauses). */
  private build(parent: HTMLElement, text: string, who: Who, fixedStep?: number): Glyph[] {
    const out: Glyph[] = [];
    let t = 0;
    const cps = CPS[who];
    const chars = Array.from(text);
    // words are kept together so a line never breaks inside one while it types
    let word: HTMLElement | null = null;
    for (let i = 0; i < chars.length; i++) {
      const ch = chars[i];
      if (ch === ' ') { word = null; parent.append(' '); t += fixedStep ?? 1 / cps; continue; }
      if (!word) { word = h('span', { class: 'w' }); parent.append(word); }
      const span = document.createElement('span');
      span.textContent = ch;
      span.className = 'c';
      word.append(span);
      out.push({ el: span, at: t, ch });
      if (fixedStep !== undefined) { t += fixedStep; continue; }
      t += 1 / cps;
      const next = chars[i + 1];
      if (ch === '…') t += 0.4;
      else if ((ch === '.' || ch === '!' || ch === '?') && (next === ' ' || next === undefined)) t += 0.26;
      else if (ch === ',' || ch === ';' || ch === ':') t += 0.11;
      else if (ch === '–') t += 0.2;
    }
    return out;
  }

  private reveal(a: Active): void {
    for (let i = a.lastChar + 1; i < a.glyphs.length; i++) {
      const g = a.glyphs[i];
      if (g.at > a.t) break;
      g.el.classList.add('on');
      a.lastChar = i;
      if (g.ch) this.deps.onChar(a.line.who, g.ch, i);
    }
  }
}
