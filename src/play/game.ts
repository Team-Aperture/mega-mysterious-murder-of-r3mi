import * as THREE from 'three';
import { Audio } from '../audio/audio';
import { Actor } from '../cast/actor';
import { CAST } from '../cast/index';
import { ease, type EaseSpec } from '../engine/ease';
import { SequencePlayer, type SequenceDef } from '../engine/sequence';
import { buildCabin, type Cabin } from '../set/cabin';
import { AISLE, CABIN, rowX, SEAT } from '../set/layout';
import type { Say } from '../tale/k0/lines';
import { Stage, type QualitySetting } from '../three/stage';
import { Dialogue, type Line, type Who } from '../ui/dialogue';
import { h } from '../ui/dom';
import { Director, follow, type ShotFn } from './director';
import { defaultProgress, loadProgress, loadSettings, saveSettings, type Progress, type Settings } from './state';

/**
 * The game: one stage, one cabin, four actors, a camera director, the dialogue, and a clock.
 *
 * Everything that moves is advanced by `step(dt)` at a fixed rate, in a fixed order. Scenes are
 * plain async functions that call `say`, `beat`, `wait`, `walk` and `choose`; a scene can be
 * skipped at any point, and then the same function simply runs through to its end without
 * waiting (lines are not shown, beats are simulated at full speed, walks arrive at once), so
 * a skipped scene ends in exactly the state a watched one does.
 */
export const STEP = 1 / 60;

export interface Cast { ich: Actor; r3mi: Actor; vtgm: Actor; troll: Actor }

export interface Hotspot {
  id: string;
  /** Shown next to the marker. */
  label: string;
  /** Verb on the marker button for screen readers and the hint ("Ansehen", "Sprechen"). */
  verb?: string;
  /** Where the marker sits (world space). */
  at: () => THREE.Vector3;
  /** Where ICH stands to use it, and which way ICH then faces (degrees). */
  standX: number;
  face?: number;
  active?: () => boolean;
  use: () => Promise<void>;
}

export interface SayOpts {
  /** Shot to cut or move to when the line starts. */
  shot?: ShotFn;
  /** Seconds for the camera move (0 or undefined = cut). */
  move?: number;
  /** Expression of the speaker for this line (stays afterwards). */
  mood?: string;
  /** Clip the speaker plays (default: `talk` as an accent on top of whatever is playing). */
  anim?: string | null;
  /** Who the speaker looks at (an actor), or `null` to look nowhere. Default: unchanged. */
  to?: Actor | null;
  pre?: number;
  hold?: number;
  auto?: number;
}

interface Tween { obj: Record<string, number>; from: Record<string, number>; to: Record<string, number>; t: number; dur: number; curve: EaseSpec; done?: () => void; resolve: () => void }
interface Timer { left: number; done: () => void }

const SPEAKERS: Record<string, keyof Cast> = { ich: 'ich', r3mi: 'r3mi', vtgm: 'vtgm', troll: 'troll' };

export class Game {
  readonly stage: Stage;
  readonly cam: Director;
  readonly dialogue: Dialogue;
  readonly audio = new Audio();
  cabin!: Cabin;
  cast!: Cast;
  settings: Settings = loadSettings();
  progress: Progress = loadProgress() ?? defaultProgress();

  /** The player may walk and use things. */
  control = false;
  /** A scene (cutscene or conversation) is running. */
  inScene = false;
  /** The running scene is being skipped. */
  skipping = false;
  running = false;
  /** Game seconds per real second (tests speed this up). */
  timeScale = 1;
  /** Render only every n-th frame (tests). */
  renderEvery = 1;
  walkMin: number = AISLE.minX;
  /** Where in the aisle's width the player walks (the story moves it out of other actors' way). */
  walkZ: number = AISLE.z;
  walkMax: number = AISLE.maxX;
  /** Called every step while the player has control (the chapter watches for triggers here). */
  onTick: (() => void) | null = null;
  touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;

  private hotspots: Hotspot[] = [];
  private spotEls = new Map<string, HTMLElement>();
  private readonly spotLayer = h('div', { class: 'spots' });
  private readonly hintEl = h('div', { class: 'hint', role: 'status' });
  private readonly cardEl = h('div', { class: 'card' });
  private readonly fadeEl = h('div', { class: 'fade' });
  private readonly skipBtn = h('button', { class: 'skip', text: 'Überspringen' });
  private tweens: Tween[] = [];
  private timers: Timer[] = [];
  private beatPlayer: SequencePlayer<Game> | null = null;
  private acc = 0;
  private last = 0;
  private frameNo = 0;
  private hintTimer = 0;
  private usingSpot = false;
  private readonly keys = new Set<string>();
  private readonly tmp = new THREE.Vector3();
  private readonly ray = new THREE.Raycaster();
  /** Black level of the fade overlay, 0..1. */
  fadeLevel = 0;
  clock = 0;

  /**
   * @param quality forces a quality tier for this session (from the URL); otherwise the saved setting applies
   */
  constructor(readonly host: HTMLElement, readonly ui: HTMLElement, private readonly quality?: QualitySetting) {
    this.stage = new Stage(host, quality ?? this.settings.quality);
    this.cam = new Director(this.stage);
    this.dialogue = new Dialogue(ui, {
      onChar: (who, ch, i) => { if (!this.skipping) this.audio.blip(who, ch, i); },
      onLineStart: () => {},
      onLineEnd: () => {},
    });
    ui.append(this.spotLayer, this.cardEl, this.hintEl, this.fadeEl, this.skipBtn);
    this.skipBtn.addEventListener('click', (e) => { e.stopPropagation(); this.skip(); });
    this.applySettings();
    this.bindInput();
  }

  /* ------------------------------------------------------------------ setup */

  /** Builds the set and the cast. */
  async load(progress?: (k: number, label: string) => void): Promise<void> {
    progress?.(0.2, 'Kabine wird eingeräumt …');
    await nextFrame();
    this.cabin = buildCabin();
    this.stage.scene.add(this.cabin.group);
    progress?.(0.55, 'Passagiere steigen ein …');
    await nextFrame();
    const mk = (id: string): Actor => {
      const a = new Actor(CAST[id]);
      this.stage.scene.add(a.root);
      a.onEvent = (name) => this.actorEvent(name, a);
      return a;
    };
    this.cast = { ich: mk('ich'), r3mi: mk('r3mi'), vtgm: mk('vtgm'), troll: mk('troll') };
    this.applyTier();
    this.stage.onQuality = () => this.applyTier();
    this.cam.cut(follow(this.cast.ich));
    progress?.(0.9, 'Türen werden geschlossen …');
    await nextFrame();
    // one hidden frame, so shaders are compiled before the first real one
    this.step(0);
    this.stage.render(0);
    progress?.(1, '');
  }

  private applyTier(): void {
    const t = this.stage.tier;
    this.cabin.applyTier(t);
    for (const a of this.actors()) {
      a.blob.visible = t.shadows === 0;
      const light = a.parts.optic?.light;
      if (light) light.visible = t.glowLights;
    }
  }

  actors(): Actor[] { return [this.cast.ich, this.cast.r3mi, this.cast.vtgm, this.cast.troll]; }

  applySettings(): void {
    const s = this.settings;
    this.audio.volumes = { music: s.music, sfx: s.sfx, voice: s.voice };
    this.audio.muted = s.muted;
    this.audio.apply();
    this.dialogue.settings.speed = s.textSpeed;
    this.cam.calm = s.reducedMotion;
    this.stage.setQuality(this.quality ?? s.quality);
    document.body.classList.toggle('calm', s.reducedMotion);
  }
  saveSettings(): void { saveSettings(this.settings); this.applySettings(); }

  /* ------------------------------------------------------------------ the loop */

  start(): void {
    if (this.running) return;
    this.running = true;
    this.last = performance.now();
    const frame = (now: number): void => {
      if (!this.running) return;
      const real = Math.min(0.25, (now - this.last) / 1000);
      this.last = now;
      this.acc += real * this.timeScale;
      let n = 0;
      const max = Math.max(8, Math.ceil(8 * this.timeScale));
      while (this.acc >= STEP && n < max) { this.step(STEP); this.acc -= STEP; n++; }
      if (this.acc > STEP * 4) this.acc = 0;
      if (this.frameNo++ % this.renderEvery === 0) this.render(real);
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }
  stop(): void { this.running = false; }

  /** Advances the whole world by `dt` seconds. */
  step(dt: number): void {
    this.clock += dt;
    if (this.timers.length) {
      const due: Timer[] = [];
      this.timers = this.timers.filter((t) => ((t.left -= dt) <= 0 ? (due.push(t), false) : true));
      for (const t of due) t.done();
    }
    if (this.tweens.length) {
      const done: Tween[] = [];
      for (const tw of this.tweens) {
        tw.t = Math.min(1, tw.t + (tw.dur > 0 ? dt / tw.dur : 1));
        const k = ease(tw.curve)(tw.t);
        for (const key of Object.keys(tw.to)) tw.obj[key] = tw.from[key] + (tw.to[key] - tw.from[key]) * k;
        if (tw.t >= 1) done.push(tw);
      }
      if (done.length) {
        this.tweens = this.tweens.filter((t) => t.t < 1);
        for (const tw of done) { tw.done?.(); tw.resolve(); }
      }
    }
    this.beatPlayer?.update(dt);
    if (this.control && !this.usingSpot) this.walkKeys();
    for (const a of this.actors()) a.update(dt);
    this.cabin.update(dt);
    this.dialogue.update(dt);
    this.cam.update(dt);
    if (this.control) this.onTick?.();
    if (this.hintTimer > 0 && (this.hintTimer -= dt) <= 0) this.hintEl.classList.remove('show');
  }

  private render(real: number): void {
    this.stage.render(real);
    this.placeSpots();
    this.fadeEl.style.opacity = String(this.fadeLevel);
  }

  /* ------------------------------------------------------------------ what scenes are made of */

  /** Waits in game time. */
  wait(seconds: number): Promise<void> {
    if (this.skipping || seconds <= 0) return Promise.resolve();
    return new Promise((r) => { this.timers.push({ left: seconds, done: r }); });
  }

  /** Waits until `cond` holds (checked every step). */
  until(cond: () => boolean): Promise<void> {
    return new Promise((resolve) => {
      const check = (): void => {
        if (cond()) resolve(); else this.timers.push({ left: 0, done: check });
      };
      check();
    });
  }

  /** Animates numeric properties. `done` runs inside the step that finishes it. */
  tween<T extends object>(obj: T, to: Partial<Record<keyof T, number>>, seconds: number, curve: EaseSpec = 'sineInOut', done?: () => void): Promise<void> {
    const o = obj as unknown as Record<string, number>;
    const target = to as Record<string, number>;
    if (this.skipping || seconds <= 0) {
      for (const k of Object.keys(target)) o[k] = target[k];
      done?.();
      return Promise.resolve();
    }
    const from: Record<string, number> = {};
    for (const k of Object.keys(target)) from[k] = o[k];
    return new Promise((resolve) => { this.tweens.push({ obj: o, from, to: target, t: 0, dur: seconds, curve, done, resolve }); });
  }

  /** Walks an actor to a place. When the scene is being skipped, they are simply put there. */
  walk(a: Actor, x: number, o: { z?: number; speed?: number; face?: number } = {}): Promise<void> {
    if (this.skipping) {
      a.place(x, o.z ?? a.z, o.face);
      return Promise.resolve();
    }
    return a.walkTo(x, { z: o.z, speed: o.speed }).then(() => { if (o.face !== undefined) a.face(o.face); });
  }

  /** One spoken line (or caption, or announcement). */
  async say(s: Say, o: SayOpts = {}): Promise<void> {
    const who = s.who as Who;
    const speaker = SPEAKERS[s.who] ? this.cast[SPEAKERS[s.who]] : null;
    if (speaker) {
      if (o.mood) speaker.express(o.mood);
      if (o.to !== undefined) speaker.look = o.to ? o.to.eyePoint(new THREE.Vector3()) : null;
    }
    if (this.skipping) return;
    if (o.shot) { if (o.move) this.cam.move(o.shot, o.move); else this.cam.cut(o.shot); }
    const line: Line = s.en ? { who, text: s.en, sub: s.de } : { who, text: s.de };
    line.label = s.label;
    line.pre = o.pre;
    line.hold = o.hold;
    line.auto = o.auto;
    if (speaker && o.anim !== null) {
      const clip = o.anim ?? 'talk';
      if (speaker.has(clip)) {
        // the default is a small accent on top of whatever the speaker is doing; a named clip
        // is played in full and, if it is a one-shot, returns to the loop the speaker was in
        if (!o.anim) void speaker.play(clip, { layer: 'accent', additive: true, fade: 0.12 });
        else if (speaker.anim.clips.get(clip)?.loop) void speaker.play(clip, { fade: 0.25 });
        else speaker.once(clip);
      }
    }
    if (who === 'pa') { void this.dialogue.pa(line); return; }
    await this.dialogue.say(line);
  }

  /** Several lines in a row with the same options. */
  async says(lines: Say[], o: SayOpts = {}): Promise<void> {
    for (const l of lines) await this.say(l, o);
  }

  /**
   * Lets the player pick one of ICH's lines; returns its index. ICH then says it.
   * When the scene is skipped, the answer given last time (or the first) is used.
   */
  async choose(id: string, options: Say[], o: SayOpts = {}): Promise<number> {
    let pick = this.progress.choices[id] ?? 0;
    if (!this.skipping) {
      pick = await this.dialogue.choose(options.map((s) => s.de));
      this.progress.choices[id] = pick;
    }
    await this.say(options[pick], o);
    return pick;
  }

  /** Plays a timed piece of action (a deterministic sequence). */
  beat(def: SequenceDef<Game>): Promise<void> {
    const p = new SequencePlayer<Game>(def, this as Game, true);
    if (this.skipping) {
      p.skip((dt) => this.stepWorldOnly(dt));
      return Promise.resolve();
    }
    this.beatPlayer = p;
    return p.finished.then(() => { if (this.beatPlayer === p) this.beatPlayer = null; });
  }

  /** World without the beat player (used while fast-forwarding a beat). */
  private stepWorldOnly(dt: number): void {
    const keep = this.beatPlayer;
    this.beatPlayer = null;
    this.step(dt);
    this.beatPlayer = keep;
  }

  /** Runs a scene: no player control, letterbox, skip button. */
  async scene(run: () => Promise<void>, o: { skippable?: boolean; bars?: boolean } = {}): Promise<void> {
    const hadControl = this.control;
    this.setControl(false);
    this.inScene = true;
    document.body.classList.toggle('cinema', o.bars !== false);
    this.skipBtn.classList.toggle('on', o.skippable !== false);
    try {
      await run();
    } finally {
      this.skipBtn.classList.remove('on');
      document.body.classList.remove('cinema');
      this.inScene = false;
      if (this.skipping) this.endSkip();
      if (hadControl) this.setControl(true);
    }
  }

  /** Skips the running scene. */
  skip(): void {
    if (!this.inScene || this.skipping) return;
    this.skipping = true;
    this.audio.silent = true;
    this.dialogue.skipping = true;
    this.skipBtn.classList.remove('on');
    this.fadeLevel = 1;
    // everything pending resolves now; the scene function then runs through without waiting
    for (const a of this.actors()) a.stop();
    const timers = this.timers;
    this.timers = [];
    for (const t of timers) t.done();
    const tweens = this.tweens;
    this.tweens = [];
    for (const tw of tweens) { for (const k of Object.keys(tw.to)) tw.obj[k] = tw.to[k]; tw.done?.(); tw.resolve(); }
    const bp = this.beatPlayer;
    if (bp) { this.beatPlayer = null; bp.skip((dt) => this.stepWorldOnly(dt)); }
    this.dialogue.flush();
    this.cardEl.classList.remove('show');
  }

  private endSkip(): void {
    this.skipping = false;
    this.dialogue.skipping = false;
    this.audio.silent = false;
    // let springs and hoses settle where everybody ended up, then fade back in
    for (let i = 0; i < 20; i++) this.step(STEP);
    void this.fade(0, 0.5);
  }

  /** Fades to black (1) or back (0). */
  fade(level: number, seconds = 0.6): Promise<void> {
    return this.tween(this as unknown as { fadeLevel: number }, { fadeLevel: level }, seconds, 'sineInOut');
  }

  /** A title card over the picture. */
  async card(html: string, seconds = 2.6, cls = ''): Promise<void> {
    if (this.skipping) return;
    this.cardEl.className = `card ${cls}`;
    this.cardEl.innerHTML = html;
    void this.cardEl.offsetWidth;
    this.cardEl.classList.add('show');
    await this.wait(seconds);
    this.cardEl.classList.remove('show');
    await this.wait(0.5);
  }

  /** A hint at the bottom of the screen; `null` hides it. */
  hint(html: string | null, seconds = 7): void {
    if (html === null) { this.hintEl.classList.remove('show'); this.hintTimer = 0; return; }
    this.hintEl.innerHTML = html;
    this.hintEl.classList.add('show');
    this.hintTimer = seconds;
  }

  private actorEvent(name: string, a: Actor): void {
    if (this.skipping) return;
    if (name === 'step.L' || name === 'step.R') this.audio.sfx(`step.${a.id === 'ich' ? 'ich' : a.id === 'vtgm' ? 'vtgm' : 'r3mi'}`, { gain: 0.5 });
    else if (name === 'thud') { this.audio.sfx('thud'); this.cam.bump(2.5); }
    else if (name === 'bump') { this.audio.sfx('bump'); this.cam.bump(1.2); }
  }

  /* ------------------------------------------------------------------ the player's part */

  setControl(on: boolean): void {
    this.control = on;
    document.body.classList.toggle('playing', on);
    if (!on) { this.cast?.ich.stop(); this.keys.clear(); }
    this.refreshSpots();
  }

  setHotspots(list: Hotspot[]): void {
    this.hotspots = list;
    this.spotLayer.innerHTML = '';
    this.spotEls.clear();
    for (const s of list) {
      const b = h('button', { class: 'spot', 'aria-label': `${s.verb ?? 'Ansehen'}: ${s.label}` }, h('span', { class: 'ico', 'aria-hidden': 'true' }), h('span', { class: 'lbl', text: s.label }));
      b.addEventListener('click', (e) => { e.stopPropagation(); void this.useHotspot(s); });
      this.spotLayer.append(b);
      this.spotEls.set(s.id, b);
    }
    this.refreshSpots();
  }

  private refreshSpots(): void {
    this.spotLayer.classList.toggle('on', this.control);
  }

  private placeSpots(): void {
    if (!this.control) return;
    const out = { x: 0, y: 0, visible: true };
    const shown: Array<{ el: HTMLElement; x: number; y: number }> = [];
    for (const s of this.hotspots) {
      const el = this.spotEls.get(s.id)!;
      const on = !s.active || s.active();
      if (!on) { el.style.display = 'none'; continue; }
      this.stage.project(s.at(), out);
      const vis = out.visible && out.x > -40 && out.x < this.stage.width + 40;
      el.style.display = vis ? '' : 'none';
      if (vis) shown.push({ el, x: out.x, y: out.y });
    }
    // markers never sit on top of each other: push close pairs apart (a finger needs the room)
    const MIN = 52;
    for (let pass = 0; pass < 3; pass++) {
      for (let i = 0; i < shown.length; i++) for (let j = i + 1; j < shown.length; j++) {
        const a = shown[i], b = shown[j];
        let dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        if (d >= MIN) continue;
        if (d < 0.5) { dx = 0; dy = 1; } else { dx /= d; dy /= d; }
        const push = (MIN - d) / 2;
        a.x -= dx * push; a.y -= dy * push;
        b.x += dx * push; b.y += dy * push;
      }
    }
    for (const m of shown) m.el.style.transform = `translate(${m.x.toFixed(1)}px, ${m.y.toFixed(1)}px)`;
  }

  /** Walks ICH to a hotspot and uses it. */
  async useHotspot(s: Hotspot): Promise<void> {
    if (!this.control || this.usingSpot || (s.active && !s.active())) return;
    this.usingSpot = true;
    this.spotLayer.classList.remove('on');
    this.hint(null);
    const ich = this.cast.ich;
    try {
      const x = Math.max(this.walkMin, Math.min(this.walkMax, s.standX));
      if (Math.abs(ich.x - x) > 0.05) await ich.walkTo(x, { z: this.walkZ });
      if (s.face !== undefined) ich.face(s.face);
      await this.wait(0.2);
      await s.use();
    } finally {
      this.usingSpot = false;
      this.refreshSpots();
    }
  }

  /** True while ICH is busy with a hotspot (walking to it or using it). */
  get busy(): boolean { return this.usingSpot || this.dialogue.busy; }

  private walkKeys(): void {
    const ich = this.cast.ich;
    const left = this.keys.has('a') || this.keys.has('arrowleft');
    const right = this.keys.has('d') || this.keys.has('arrowright');
    if (left === right) {
      if (this.keyWalking) { this.keyWalking = false; ich.stop(); }
      return;
    }
    this.keyWalking = true;
    void ich.walkTo(left ? this.walkMin : this.walkMax, { z: this.walkZ });
  }
  private keyWalking = false;

  private bindInput(): void {
    const unlock = (): void => this.audio.unlock();
    addEventListener('pointerdown', unlock, { once: true });
    addEventListener('keydown', unlock, { once: true });

    this.stage.canvas.addEventListener('pointerdown', (e) => {
      if (this.dialogue.advance()) return;
      if (!this.control || this.usingSpot) return;
      // where on the aisle did the player point?
      const r = this.stage.canvas.getBoundingClientRect();
      const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      this.ray.setFromCamera(ndc, this.stage.camera);
      const o = this.ray.ray.origin, d = this.ray.ray.direction;
      if (Math.abs(d.z) < 1e-4) return;
      const t = (this.walkZ - o.z) / d.z;
      if (t <= 0) return;
      const x = Math.max(this.walkMin, Math.min(this.walkMax, o.x + d.x * t));
      void this.cast.ich.walkTo(x, { z: this.walkZ });
    });
    // a tap anywhere on the dialogue panel continues, too
    this.ui.addEventListener('pointerdown', (e) => {
      const el = e.target as HTMLElement;
      if (el.closest('.dlg')) this.dialogue.advance();
    });
    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const k = e.key.toLowerCase();
      if (document.querySelector('.overlay')) return;
      if (k === ' ' || k === 'enter' || k === 'e') {
        if (this.dialogue.choosing) return;
        if (this.dialogue.advance()) { e.preventDefault(); return; }
        // a focused button (a hotspot, the case file) handles its own Enter and Space
        if (k !== 'e' && (e.target as HTMLElement | null)?.closest?.('button, a, input, select')) return;
        if (this.control && !this.usingSpot && k !== ' ') {
          const s = this.nearestSpot();
          if (s) { e.preventDefault(); void this.useHotspot(s); }
        }
        return;
      }
      if (k === 'h' && this.control) { this.spotLayer.classList.toggle('labels'); return; }
      this.keys.add(k);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.key.toLowerCase()));
    addEventListener('blur', () => this.keys.clear());
  }

  private nearestSpot(): Hotspot | null {
    const ich = this.cast.ich;
    let best: Hotspot | null = null, bd = 1.3;
    for (const s of this.hotspots) {
      if (s.active && !s.active()) continue;
      const dx = Math.abs(s.at().x - ich.x);
      const dStand = Math.abs(s.standX - ich.x);
      const dd = Math.min(dx, dStand);
      if (dd < bd) { bd = dd; best = s; }
    }
    return best;
  }

  /** World position of an anchor of the set, by name. */
  spot(name: string, out = this.tmp): THREE.Vector3 {
    const a = this.cabin.anchors[name];
    if (a) return a.getWorldPosition(out);
    // a set that does not have this place yet: use where the layout says it should be, and say so once
    const p = EXPECTED[name];
    if (!p) throw new Error(`cabin has no anchor "${name}"`);
    if (!this.warned.has(name)) { this.warned.add(name); console.warn(`cabin has no anchor "${name}"; using the layout's position`); }
    return out.set(p[0], p[1], p[2]);
  }
  private readonly warned = new Set<string>();
}

const nextFrame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => r()));

/** Where the layout says the story's places are (used only while a set lacks an anchor). */
const EXPECTED: Record<string, [number, number, number]> = {
  door: [CABIN.doorX, 0, CABIN.wallZ + 0.5],
  galleyCoffee: [(CABIN.galleyX0 + CABIN.galleyX1) / 2, 1.15, -0.9],
  window11: [rowX(11) + CABIN.winDX, CABIN.winY, CABIN.wallZ],
  window13: [rowX(13) + CABIN.winDX, CABIN.winY, CABIN.wallZ],
  window14: [rowX(14) + CABIN.winDX, CABIN.winY, CABIN.wallZ],
  window15: [rowX(15) + CABIN.winDX, CABIN.winY, CABIN.wallZ],
  sleeper12: [rowX(12), 0.95, SEAT.zC],
  tray14B: [rowX(14) - 0.45, SEAT.trayY, SEAT.zB],
  coffee14: [rowX(14) - 0.45, SEAT.trayY + 0.09, SEAT.zB],
  sign13: [rowX(13), CABIN.binY - 0.05, CABIN.binZ],
  sign14: [rowX(14), CABIN.binY - 0.05, CABIN.binZ],
  screen: [rowX(12) + 0.45, CABIN.binY - 0.2, CABIN.binZ + 0.1],
  bag14: [rowX(14) - 0.42, 0.3, SEAT.zB],
  call13: [rowX(13) + 0.05, SEAT.armY, SEAT.zC + 0.27],
  recline13: [rowX(13) + 0.12, SEAT.armY, SEAT.zC + 0.27],
};
