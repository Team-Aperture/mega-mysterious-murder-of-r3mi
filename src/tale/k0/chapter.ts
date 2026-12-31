import * as THREE from 'three';
import type { Actor } from '../../cast/actor';
import { face, follow, group, insert, two, wide, type ShotFn } from '../../play/director';
import type { Game, Hotspot } from '../../play/game';
import { FINDINGS_NEEDED, saveProgress, type Phase } from '../../play/state';
import { AISLE, CABIN, PLACES, rowX, SEAT } from '../../set/layout';
import type { Hud } from '../../ui/hud';
import { endScreen, logoUrl } from '../../ui/menus';
import { counted } from './casefile';
import { K0, type Say } from './lines';
import { act, arrange, ICH_Z, INV_Z, makeProps, PEEK_DX, R3MI_SIDE, show, X, type CabinX, type Props } from './stage';

/**
 * Kapitel 0 · Boarding abgeschlossen.
 *
 * The chapter is a chain of phases; the save file remembers which one the player is in. Each
 * scene is a plain async function built from `g.say`, `g.choose`, `g.wait`, `g.walk` and
 * `g.tween`, so a scene that is skipped simply runs through to its end. Every scene ends in the
 * state `arrange` defines for the next phase (and is put there outright if it was skipped).
 */
const L = K0;

export async function runChapter(g: Game, hud: Hud): Promise<void> {
  const props = makeProps(g);
  const c: Ctx = { g, hud, props };
  const save = (p: Phase): void => { g.progress.phase = p; saveProgress(g.progress); };
  let phase = g.progress.phase === 'done' ? 'board' : g.progress.phase;
  if (phase === 'board') { g.progress.findings = []; g.progress.oddities = []; g.progress.seen = []; }
  arrange(g, phase, props);
  g.audio.ambience(true);

  if (phase === 'board') { await board(c); save(phase = 'meet'); }
  if (phase === 'meet') { await meet(c); save(phase = 'secret'); }
  if (phase === 'secret') { await secret(c); save(phase = 'report'); }
  if (phase === 'report') { await report(c); save(phase = 'investigate'); }
  if (phase === 'investigate') { await investigate(c); save(phase = 'case'); }
  if (phase === 'case') { await theCase(c); save('done'); }
  endScreen(g);
}

interface Ctx { g: Game; hud: Hud; props: Props }

/* ------------------------------------------------------------------ helpers */

/** Tweens a number and hands every value to `fn` (doors, backrests, lights). */
function drive(g: Game, from: number, to: number, seconds: number, fn: (v: number) => void, curve: Parameters<Game['tween']>[3] = 'sineInOut'): Promise<void> {
  const o = { _v: from, get v() { return this._v; }, set v(x: number) { this._v = x; fn(x); } };
  fn(from);
  return g.tween(o, { v: to }, seconds, curve);
}

/** Runs a scene and, if it was skipped, puts the world where the next phase starts. */
async function scene(c: Ctx, next: Phase, run: () => Promise<void>): Promise<void> {
  let skipped = false;
  await c.g.scene(async () => {
    await run();
    skipped = c.g.skipping;
    if (skipped) arrange(c.g, next, c.props);
  });
}

const lookAt = (a: Actor, b: Actor | null): void => { a.look = b ? b.eyePoint(new THREE.Vector3()) : null; };
/** The small spoken accent, on top of whatever the actor is doing. */
const accent = (a: Actor): void => { if (a.has('talk')) void a.play('talk', { layer: 'accent', additive: true, fade: 0.12 }); };
const eyes = (a: Actor): (() => THREE.Vector3) => { const v = new THREE.Vector3(); return () => a.eyePoint(v); };

/* ------------------------------------------------------------------ 1 · Der letzte Passagier */

async function board(c: Ctx): Promise<void> {
  const { g } = c;
  const { ich, troll, r3mi, vtgm } = g.cast;
  const cabin = g.cabin;
  g.audio.music('night');
  await scene(c, 'board', async () => {
    // ICH comes in through the boarding door
    cabin.setDoor(1);
    ich.place(CABIN.doorX + 0.12, -1.25, 0);
    g.cam.cut(wide(-4.75, { dist: 5.4, y: 1.4, ty: 1.05, fov: 29 }));
    g.fadeLevel = 1;
    void g.fade(0, 1.4);
    lookAt(troll, ich);
    await g.wait(0.8);
    await g.walk(ich, X.ichDoor, { z: AISLE.z, speed: 0.95, face: -80 });
    lookAt(ich, troll);
    const shot = two(ich, troll, { dist: 3.6, favour: 0.45 });
    await g.say(L.board.pass, { shot, move: 1.2 });
    act(ich, 'take', { fade: 0.2 });
    await g.say(L.board.name);
    await g.say(L.board.system);
    await g.say(L.board.risk);
    await g.say(L.board.none, { anim: 'shrug' });
    act(troll, 'bow');
    await g.say(L.board.welcome, { anim: null });
    lookAt(ich, null);
    lookAt(troll, null);
    g.audio.sfx('door');
    void drive(g, 1, 0, 1.1, (v) => cabin.setDoor(v));
    g.cam.move(follow(ich), 1.6);
    ich.face(90);
    await g.wait(0.9);
  });
  // (a skipped arrival still ends at the door, which is where `board` starts)
  cabin.setDoor(0);
  ich.place(X.ichDoor, AISLE.z, 90);
  lookAt(r3mi, null);
  lookAt(vtgm, null);

  // the player walks down the aisle; the captain talks meanwhile
  g.cam.cut(follow(ich));
  g.walkMin = X.ichDoor - 0.1;
  g.walkMax = X.ichMeet + 0.2;
  g.walkZ = AISLE.z;
  c.hud.setGoal('Finde deinen Platz: <b>15C</b>, hinten bei den beiden.');
  g.setHotspots(boardSpots(c));
  g.setControl(true);
  g.hint(g.touch
    ? 'Tippe auf den Gang, um zu gehen. Tippe auf einen <b>Ring</b>, um dir etwas anzusehen.'
    : 'Klicke auf den Gang (oder <kbd>A</kbd> / <kbd>D</kbd>), um zu gehen. Klicke auf einen <b>Ring</b> (oder <kbd>E</kbd>), um dir etwas anzusehen.', 10);
  let announced = false;
  void (async () => {
    await g.wait(2.2);
    g.audio.sfx('chime');
    await g.wait(1.1);
    for (const l of [L.board.pa1, L.board.pa2, L.board.pa3]) {
      if (announced) return;
      await g.dialogue.pa({ who: 'pa', text: l.de, label: l.label });
    }
  })();
  await g.until(() => g.control && !g.busy && ich.x > X.ichMeet - 0.3);
  announced = true;
  g.setControl(false);
  g.setHotspots([]);
  g.hint(null);
  c.hud.setGoal('');
}

function boardSpots(c: Ctx): Hotspot[] {
  const { g } = c;
  const { troll, ich } = g.cast;
  const v = new THREE.Vector3();
  const seen = (id: string): void => { if (!g.progress.seen.includes(id)) { g.progress.seen.push(id); saveProgress(g.progress); } };
  const look = async (id: string, anchor: string, line: Say, shot: ShotFn): Promise<void> => {
    seen(id);
    g.cam.move(shot, 0.8);
    await g.say(line, { anim: null });
    g.cam.move(follow(ich), 0.8);
    void anchor;
  };
  const at = (name: string, dy = 0) => (): THREE.Vector3 => { g.spot(name, v); v.y += dy; return v; };
  return [
    { id: 'galley', label: 'Kaffeemaschine', at: at('galleyCoffee'), standX: CABIN.galleyX0 + 0.45, face: 170,
      use: () => look('galley', 'galleyCoffee', L.way.coffee, insert(at('galleyCoffee'), { dist: 2.4, rise: 0.2 })) },
    { id: 'window11', label: 'Fenster', at: at('window11'), standX: rowX(11) + CABIN.winDX + 0.05, face: 180,
      use: () => look('window11', 'window11', L.way.window, insert(at('window11'), { dist: 2.1, rise: 0.05 })) },
    { id: 'sleeper', label: 'Schlafender Passagier', at: at('sleeper12', 0.25), standX: rowX(12) - 0.5, face: 120,
      use: () => look('sleeper', 'sleeper12', L.way.sleeper, insert(at('sleeper12', 0.2), { dist: 2.6, rise: 0.4 })) },
    { id: 'troll', label: 'T-R0LL1', verb: 'Sprechen', at: () => troll.eyePoint(v), standX: X.ichDoor, face: -90,
      use: async () => { seen('troll'); accent(troll); await g.say(L.way.trolley, { shot: two(ich, troll, { dist: 3.6 }), move: 0.8, anim: null }); g.cam.move(follow(ich), 0.8); } },
  ];
}

/* ------------------------------------------------------------------ 2 + 3 · Wiedersehen, und der Sitz */

async function meet(c: Ctx): Promise<void> {
  const { g } = c;
  const { ich, r3mi, vtgm } = g.cast;
  const cabin = g.cabin as CabinX;
  await scene(c, 'secret', async () => {
    const all = group([ich, vtgm, r3mi], { pad: 1.5, fov: 27, ty: 1.2 });
    const onR = face(r3mi, { side: -0.5, dist: 2.9, ty: -0.25 });
    const onV = face(vtgm, { side: 0.6, dist: 2.3, ty: -0.02 });
    // wide enough for the tall one's whole head
    const rv = two(vtgm, r3mi, { dist: 4.3, favour: 0.7 });
    g.cam.move(all, 1.4);
    await g.walk(ich, X.ichMeet, { face: 75 });
    lookAt(ich, r3mi);
    lookAt(r3mi, ich);
    lookAt(vtgm, ich);
    r3mi.express('happy');
    act(r3mi, 'wave', { onEnd: () => r3mi.idle() });
    await g.say(L.reunion.there, { anim: null });
    await g.say(L.reunion.saw, { shot: onV, mood: 'deadpan' });
    await g.say(L.reunion.wait, { shot: rv, mood: 'happy' });
    lookAt(vtgm, r3mi);
    await g.say(L.reunion.trolley, { mood: 'deadpan' });
    await g.say(L.reunion.nodded, { shot: onR, mood: 'alarmed' });
    act(vtgm, 'eyeRoll');
    await g.say(L.reunion.sill, { shot: onV, mood: 'exasperated', anim: null });
    vtgm.express('deadpan');
    r3mi.express('neutral');
    lookAt(vtgm, ich);
    g.cam.move(all, 0.8);
    const pick = await g.choose('reunion', [L.reunion.q1, L.reunion.q2, L.reunion.q3]);
    if (pick === 0) {
      await g.say(L.reunion.a1r, { shot: onR, mood: 'happy' });
      await g.say(L.reunion.a1v, { shot: onV, mood: 'fond' });
    } else if (pick === 1) {
      act(r3mi, 'boast', { onEnd: () => r3mi.idle() });
      await g.say(L.reunion.a2r, { shot: onR, mood: 'happy', anim: null });
      await g.say(L.reunion.a2v, { shot: onV, mood: 'deadpan' });
    } else {
      await g.say(L.reunion.a3r, { shot: onR, mood: 'anxious' });
      await g.say(L.reunion.a3v, { shot: onV, mood: 'amused' });
    }
    vtgm.express('deadpan');
    // the coin
    r3mi.express('alarmed');
    r3mi.reach.armL = { point: g.spot('window13', new THREE.Vector3()), weight: 0 };
    void g.tween(r3mi.reach.armL, { weight: 0.9 }, 0.5, 'backOut');
    await g.say(L.reunion.coin, { shot: rv });
    void g.tween(r3mi.reach.armL, { weight: 0 }, 0.5);
    lookAt(vtgm, ich);
    await g.say(L.reunion.complaint, { shot: onV, mood: 'deadpan' });
    r3mi.express('neutral');

    /* ---- the seat ---- */
    g.cam.move(all, 0.9);
    g.audio.sfx('chime');
    await g.wait(0.9);
    await g.say(L.seat.pa);
    await g.wait(1.8);
    act(r3mi, 'boast', { onEnd: () => r3mi.idle() });
    await g.say(L.seat.love, { shot: onR, mood: 'anxious', anim: null });
    // V-TGM: three steps, a hop, and she is in
    g.cam.move(group([vtgm, r3mi], { pad: 1.6, fov: 27 }), 0.9);
    lookAt(vtgm, null);
    await g.walk(vtgm, PLACES.vtgm.x + 0.02, { speed: 0.7, face: -90 });
    act(vtgm, 'hop', { fade: 0.13 });
    g.audio.sfx('servo', { gain: 0.6 });
    await g.wait(0.2);
    await g.tween(vtgm, { z: PLACES.vtgm.z, x: PLACES.vtgm.x }, 0.35, 'sineInOut');
    act(vtgm, 'sit', { fade: 0.15 });
    await g.wait(0.2);
    g.audio.sfx('thud', { gain: 0.5 });
    await g.wait(0.4);
    await g.say(L.seat.thirteen, { shot: onV, mood: 'deadpan' });
    // R-3MI makes room, and the overhead bin makes a point
    lookAt(r3mi, ich);
    await g.say(L.seat.goFirst, { shot: two(ich, r3mi, { dist: 4.2, favour: 0.7 }), mood: 'happy' });
    lookAt(r3mi, null);
    g.cam.move(group([ich, r3mi], { pad: 1.2, fov: 28, shift: 0.5 }), 1.0);
    act(r3mi, 'duck', { onEnd: () => act(r3mi, 'ducked') });
    void g.tween(r3mi, { z: -0.42, x: -0.36 }, 0.7);
    r3mi.face(-10);
    await g.wait(0.86);
    g.audio.sfx('bonk');
    g.cam.bump(1.6);
    r3mi.express('panic');
    await g.wait(0.5);
    lookAt(ich, null);
    await g.walk(ich, X.ichRow, { z: ICH_Z, speed: 1.1, face: -84 });
    r3mi.express('annoyed');
    await g.say(L.seat.bin, { shot: face(r3mi, { side: -0.2, dist: 2.7, ty: -0.2 }), anim: null });
    r3mi.express('anxious');
    // first attempt
    const seatShot = group([vtgm, r3mi, ich], { pad: 1.0, fov: 27, ty: 1.05, dist: 5.0 });
    g.cam.move(seatShot, 1.0);
    r3mi.face(-90);
    void g.tween(r3mi, { x: PLACES.r3mi.x, z: PLACES.r3mi.z }, 0.6);
    act(r3mi, 'sitJam', { fade: 0.45 });
    await g.wait(0.5);
    g.audio.sfx('klonk');
    g.cam.bump(1.4);
    r3mi.express('panic');
    await g.wait(0.7);
    r3mi.express('annoyed');
    lookAt(ich, r3mi);
    await g.say(L.seat.built, { shot: face(r3mi, { side: -0.45, dist: 3.5, ty: -0.24 }), anim: null });
    // second attempt
    g.cam.move(seatShot, 0.7);
    act(r3mi, 'sitKnees', { fade: 0.5 });
    g.audio.sfx('servo');
    await g.wait(0.9);
    await g.say(L.seat.measured, { shot: face(vtgm, { side: 0.7, dist: 2.4 }), mood: 'deadpan' });
    await g.say(L.seat.fits, { shot: face(r3mi, { side: -0.45, dist: 3.5, ty: -0.24 }), mood: 'happy', anim: null });
    // the recline
    g.cam.move(seatShot, 0.6);
    await g.wait(0.3);
    act(vtgm, 'pressButton', { layer: 'arm', fade: 0.1 });
    await g.wait(0.45);
    g.audio.sfx('click');
    g.audio.sfx('creak');
    void drive(g, 0, 1, 0.32, (v) => cabin.setRecline(13, v), 'backOut');
    await g.wait(0.16);
    act(r3mi, 'flinch', { layer: 'accent', additive: true, fade: 0.04 });
    r3mi.express('panic');
    g.audio.sfx('bonk');
    g.cam.bump(1.8);
    await g.wait(0.7);
    await g.say(L.seat.knees, { shot: face(r3mi, { side: -0.45, dist: 3.5, ty: -0.24 }), anim: null });
    await g.say(L.seat.button, { shot: face(vtgm, { side: 0.7, dist: 2.4 }), mood: 'deadpan' });
    act(vtgm, 'pressButton', { layer: 'arm', fade: 0.1 });
    await g.wait(0.45);
    g.audio.sfx('click');
    void drive(g, 1, 0, 0.5, (v) => cabin.setRecline(13, v));
    // third attempt: sideways, legs in the aisle
    g.cam.move(seatShot, 0.7);
    r3mi.express('annoyed');
    await g.wait(0.3);
    g.audio.sfx('latch');
    void drive(g, 0, 1, 0.35, (v) => cabin.setArmrest?.(14, v));
    await g.wait(0.3);
    r3mi.face(R3MI_SIDE);
    act(r3mi, 'sitSide', { fade: 0.6 });
    g.audio.sfx('servo');
    await g.wait(0.9);
    r3mi.express('neutral');
    lookAt(r3mi, ich);
    await g.say(L.seat.legs, { shot: group([r3mi, ich], { pad: 1.4, fov: 27, ty: 1.0, shift: -0.2 }), move: 0.8, mood: 'happy' });
    lookAt(r3mi, null);
    lookAt(ich, null);
  });
}

/* ------------------------------------------------------------------ 4 + 5 · Das Geheimnis, Licht aus */

async function secret(c: Ctx): Promise<void> {
  const { g } = c;
  const { ich, r3mi, vtgm } = g.cast;
  const cabin = g.cabin as CabinX;
  const tank = r3mi.parts.tank;
  await scene(c, 'report', async () => {
    const trio = group([vtgm, r3mi, ich], { pad: 1.0, fov: 27, ty: 1.05, dist: 5.0 });
    const onV = face(vtgm, { side: 0.7, dist: 2.4 });
    const onR = face(r3mi, { side: 0.25, dist: 2.5, ty: -0.2 });
    const pair = two(r3mi, ich, { dist: 3.3, favour: 0.4, dx: 0.5 });
    g.cam.cut(trio);
    lookAt(vtgm, r3mi);
    await g.say(L.secret.count, { shot: onV, mood: 'deadpan' });
    await g.say(L.secret.eight, { shot: face(r3mi, { side: -0.4, dist: 2.7, ty: -0.2 }) });
    await g.say(L.secret.always, { shot: onV, mood: 'amused' });
    vtgm.express('deadpan');
    // she hops down and goes off toward the front
    g.cam.move(trio, 0.7);
    lookAt(vtgm, null);
    act(vtgm, 'hop', { fade: 0.13 });
    await g.wait(0.2);
    await g.tween(vtgm, { z: AISLE.z }, 0.5);
    vtgm.idle(0.15);
    lookAt(r3mi, vtgm);
    await g.walk(vtgm, CABIN.galleyX1 - 0.35, { speed: 0.85, face: 180 });
    // now the two of them are alone
    r3mi.express('anxious');
    act(r3mi, 'sitLean', { fade: 0.5 });
    lookAt(r3mi, ich);
    lookAt(ich, r3mi);
    await g.say(L.secret.gone, { shot: pair, move: 1.0 });
    await g.say(L.secret.fear, { shot: onR, mood: 'sad' });
    await g.say(L.secret.late, { mood: 'anxious' });
    g.cam.move(pair, 0.6);
    const q = await g.choose('secret', [L.secret.q1, L.secret.q2, L.secret.q3]);
    await g.say([L.secret.a1, L.secret.a2, L.secret.a3][q], { shot: onR, mood: q === 2 ? 'fond' : q === 1 ? 'happy' : 'sad' });
    // the tin
    show(r3mi, 'tin');
    act(r3mi, 'sitTin', { fade: 0.4 });
    r3mi.express('happy');
    g.audio.sfx('clink');
    const tinShot = insert(() => r3mi.parts.props!.tin.getWorldPosition(new THREE.Vector3()), { dist: 1.3, rise: 0.1, dx: 0.1, fov: 22 });
    await g.say(L.secret.tablets, { shot: pair, move: 0.6 });
    await g.say(L.secret.relaxed, { shot: onR });
    await g.say(L.secret.label, { shot: tinShot });
    await g.say(L.secret.disguise, { shot: onR, mood: 'happy' });
    await g.say(L.secret.strong, { mood: 'curious' });
    await g.say(L.secret.all, { shot: pair });
    await g.say(L.secret.leaflet, { shot: onR, mood: 'neutral' });
    await g.say(L.secret.coffee, { mood: 'happy' });
    // eight tablets
    r3mi.express('curious');
    lookAt(r3mi, null);
    let plops = 0;
    const prev = r3mi.onEvent;
    r3mi.onEvent = (name, a) => {
      if (name !== 'plop') { prev?.(name, a); return; }
      plops++;
      if (!g.skipping) { g.audio.sfx('plop', { gain: 0.8 }); if (plops === 1) g.audio.sfx('fizz', { gain: 0.6 }); }
      if (tank) tank.sparkleTarget = Math.min(1, plops / 8);
      // the eighth is in: the hand comes back the way it went
      if (plops === 8) act(r3mi, 'tabletDown', { fade: 0.08, onEnd: () => act(r3mi, 'sitTin', { fade: 0.2 }) });
    };
    g.cam.move(fixedOnTank(r3mi), 0.9);
    // up to the filler cap in one arc, then one tablet a round
    act(r3mi, 'tabletUp', { fade: 0.25, onEnd: () => act(r3mi, 'tablet', { fade: 0.06 }) });
    await g.say(L.secret.counting, { anim: null, hold: 0.4 });
    if (g.skipping) plops = 8; else await g.until(() => plops >= 8 || g.skipping);
    r3mi.onEvent = prev;
    if (tank) tank.sparkleTarget = 1;
    if (g.skipping) act(r3mi, 'sitTin', { fade: 0 }); else await g.wait(1.3);
    // the tin changes hands
    r3mi.express('neutral');
    lookAt(r3mi, ich);
    await g.say(L.secret.tin, { shot: pair, move: 0.7 });
    act(ich, 'take', { fade: 0.2 });
    await g.wait(0.45);
    show(r3mi, 'tin', false);
    show(ich, 'tin');
    g.audio.sfx('clink', { gain: 0.6 });
    act(r3mi, 'sitLean', { fade: 0.4 });
    await g.say(L.secret.promise, { shot: onR, mood: 'anxious' });
    g.cam.move(pair, 0.5);
    const p = await g.choose('promise', [L.secret.p1, L.secret.p2, L.secret.p3]);
    if (p === 0) await g.say(L.secret.p1r, { shot: onR, mood: 'happy' });
    else if (p === 1) await g.say(L.secret.p2r, { shot: onR, mood: 'happy' });
    else { await g.say(L.secret.p3r, { shot: onR, mood: 'happy' }); await g.say(L.secret.p3i, { shot: pair }); }
    act(ich, 'stow', { fade: 0.2 });
    await g.wait(0.7);
    show(ich, 'tin', false);
    // the tablets work
    r3mi.express('sleepy');
    await g.say(L.secret.out, { shot: onR, mood: 'sleepy', anim: null, hold: 0.3 });
    lookAt(r3mi, null);
    lookAt(ich, null);
    g.cam.move(face(r3mi, { side: -0.2, dist: 3.2, ty: -0.35 }), 1.2);
    const optic = r3mi.parts.optic;
    if (optic) optic.blinks = false;
    g.audio.sfx('powerdown');
    act(r3mi, 'powerDown', { fade: 0.4, onEnd: () => act(r3mi, 'sleep', { fade: 0.3 }) });
    if (tank) tank.sparkleTarget = 0.55;
    await g.wait(5.6);
    r3mi.express('off', true);
    act(r3mi, 'sleep', { fade: 0.2 });
    act(ich, 'pocket', { fade: 0.4 });
    await g.say(L.secret.pocket, { shot: face(ich, { side: 0.3, dist: 2.6 }), move: 1.2 });
    ich.idle(0.4);

    /* ---- Licht aus ---- */
    g.cam.move(trio, 1.0);
    await g.walk(vtgm, PLACES.vtgm.x - 0.75, { speed: 0.85, face: 70 });
    lookAt(vtgm, ich);
    await g.say(L.night.exits, { shot: face(vtgm, { side: -0.3, dist: 2.5 }), mood: 'deadpan' });
    lookAt(vtgm, r3mi);
    await g.say(L.night.asleep, { shot: two(vtgm, r3mi, { dist: 3.6, favour: 0.6 }), move: 0.6, mood: 'curious' });
    await g.say(L.night.nervous, { shot: face(vtgm, { side: -0.3, dist: 2.3 }), mood: 'fond' });
    vtgm.express('deadpan');
    lookAt(vtgm, null);
    g.cam.move(trio, 0.8);
    await g.walk(vtgm, PLACES.vtgm.x + 0.02, { speed: 0.7, face: -90 });
    act(vtgm, 'hop', { fade: 0.13 });
    await g.wait(0.2);
    await g.tween(vtgm, { z: PLACES.vtgm.z, x: PLACES.vtgm.x }, 0.35);
    act(vtgm, 'sit', { fade: 0.15 });
    await g.wait(0.2);
    g.audio.sfx('thud', { gain: 0.5 });
    // ICH sits down
    ich.face(-90);
    await g.tween(ich, { x: PLACES.ich.x, z: PLACES.ich.z }, 0.6);
    act(ich, 'sit', { fade: 0.4 });
    await g.wait(0.6);
    g.audio.sfx('chime');
    await g.wait(0.8);
    await g.dialogue.pa({ who: 'pa', text: L.night.pa.de, label: L.night.pa.label });
    cabin.setLight('night');
    g.audio.music(null);
    g.audio.ambience(true, 0.6);
    act(ich, 'doze', { fade: 1.2 });
    vtgm.express('closed');
    await g.wait(1.6);
    await g.say(L.night.eyes, { shot: wide(rowX(14), { dist: 6.0, fov: 28 }), move: 2.5 });
    await g.fade(1, 1.6);
    await g.card('DREI STUNDEN SPÄTER', 2.4, 'black');
  });
}

/** A camera angle from the tail side that shows the tank behind his shoulder. */
function fixedOnTank(r3mi: Actor): ShotFn {
  const v = new THREE.Vector3();
  return (s) => {
    r3mi.point('tank', v);
    s.target.set(v.x - 0.1, v.y - 0.08, v.z + 0.1);
    s.pos.set(v.x + 0.55, v.y + 0.18, v.z + 2.5);
    s.fov = 25;
    s.dof = 1;
  };
}

/* ------------------------------------------------------------------ 6 + 7 · Die Meldung, die Bordermittlung */

async function report(c: Ctx): Promise<void> {
  const { g } = c;
  const { ich, r3mi, vtgm, troll } = g.cast;
  const cabin = g.cabin as CabinX;
  await scene(c, 'investigate', async () => {
    const trio = group([vtgm, r3mi, ich], { pad: 1.1, fov: 27, ty: 1.05, dist: 5.0 });
    const onV = (): ShotFn => face(vtgm, { side: -0.25, dist: 2.3, ty: -0.02 });
    // once ICH stands in the aisle in front of her seat, she is filmed past him from the tail side
    const onVPast = face(vtgm, { side: 2.2, dist: 2.5, ty: -0.02 });
    const onT = face(troll, { side: -0.4, dist: 2.5, ty: -0.1 });
    g.cam.cut(wide(rowX(13) - 0.6, { dist: 6.0, fov: 28 }));
    g.fadeLevel = 1;
    void g.fade(0, 1.8);
    g.audio.ambience(true, 0.6);
    // the trolley comes down the aisle and meets his legs
    troll.place(rowX(11) - 0.8, AISLE.z, 90);
    g.audio.sfx('roll');
    await g.walk(troll, X.trollLegs, { speed: 0.6 });
    act(troll, 'bump');
    if (!troll.has('bump')) { g.audio.sfx('bump'); g.cam.bump(0.8); }
    await g.wait(0.9);
    await g.say(L.report.way1, { shot: two(troll, r3mi, { dist: 3.8, favour: 0.45 }), move: 1.0, anim: null });
    act(troll, 'bump');
    await g.wait(0.35);
    if (!troll.has('bump')) { g.audio.sfx('bump'); g.cam.bump(0.8); }
    await g.wait(0.7);
    await g.say(L.report.way2, { anim: null });
    vtgm.express('suspicious');
    lookAt(vtgm, r3mi);
    await g.say(L.report.legs, { shot: onV(), mood: 'deadpan' });
    await g.wait(0.9);
    // she climbs up and looks over the backrest
    g.cam.move(trio, 0.7);
    lookAt(vtgm, null);
    act(vtgm, 'hop', { fade: 0.13 });
    vtgm.face(90);
    await g.tween(vtgm, { y: SEAT.panY, x: PLACES.vtgm.x + PEEK_DX }, 0.45, 'sineOut');
    act(vtgm, 'peek', { fade: 0.2 });
    lookAt(vtgm, r3mi);
    vtgm.express('curious');
    await g.wait(0.8);
    // ICH wakes up
    act(ich, 'wake', { fade: 0.1, onEnd: () => act(ich, 'sit', { fade: 0.2 }) });
    await g.say(L.report.woke, { shot: face(ich, { side: -0.3, dist: 2.8 }), move: 0.9 });
    act(ich, 'idle', { fade: 0.4 });
    void g.tween(ich, { x: X.ichRow, z: ICH_Z }, 0.6);
    ich.face(-84);
    lookAt(ich, r3mi);
    await g.say(L.report.standby, { shot: two(vtgm, r3mi, { dist: 3.2, favour: 0.5 }), move: 0.8, mood: 'suspicious' });
    await g.say(L.report.test1, { shot: onV(), mood: 'attentive' });
    accent(troll);
    await g.say(L.report.correct, { shot: onT, anim: null });
    // his arm slides off his knee
    g.cam.move(face(r3mi, { side: -0.4, dist: 3.1, ty: -0.55 }), 0.6);
    await g.wait(0.5);
    act(r3mi, 'armDrop', { layer: 'arm', fade: 0.05, onEnd: () => act(r3mi, 'armHang', { layer: 'arm', fade: 0.1 }) });
    await g.wait(0.3);
    g.audio.sfx('klonk', { gain: 0.6 });
    vtgm.express('alarmed');
    await g.wait(1.6);
    // test two: she lifts the arm and lets go
    vtgm.express('attentive');
    const hand = new THREE.Vector3();
    r3mi.point('handR', hand);
    vtgm.reach.armL = { point: hand.clone(), weight: 0 };
    vtgm.reach.armR = { point: hand.clone().add(new THREE.Vector3(0, 0, -0.08)), weight: 0 };
    void g.tween(vtgm.reach.armL, { weight: 1 }, 0.5);
    await g.tween(vtgm.reach.armR, { weight: 1 }, 0.5);
    const lift = hand.clone().add(new THREE.Vector3(-0.05, 0.34, 0.02));
    r3mi.reach.armR = { point: hand.clone(), weight: 1 };
    void g.tween(r3mi.reach.armR.point, { x: lift.x, y: lift.y, z: lift.z }, 0.7);
    void g.tween(vtgm.reach.armL.point, { x: lift.x, y: lift.y, z: lift.z }, 0.7);
    await g.tween(vtgm.reach.armR.point, { x: lift.x, y: lift.y, z: lift.z - 0.08 }, 0.7);
    await g.wait(0.5);
    // she lets go: the arm falls from where she held it into its swing (no jump back to the knee first)
    act(r3mi, 'armDrop', { layer: 'arm', fade: 0.05, onEnd: () => act(r3mi, 'armHang', { layer: 'arm', fade: 0.1 }) });
    void g.tween(r3mi.reach.armR, { weight: 0 }, 0.3, 'quadIn');
    void g.tween(vtgm.reach.armL, { weight: 0 }, 0.4);
    void g.tween(vtgm.reach.armR, { weight: 0 }, 0.4);
    await g.wait(0.32);
    r3mi.reach.armR = undefined;
    g.audio.sfx('klonk', { gain: 0.6 });
    await g.wait(0.9);
    vtgm.reach.armL = undefined;
    vtgm.reach.armR = undefined;
    await g.say(L.report.test2, { shot: onV(), mood: 'suspicious' });
    lookAt(vtgm, ich);
    await g.say(L.report.saw, { shot: two(vtgm, ich, { dist: 4.2, favour: 0.35 }), move: 0.7 });
    const q = await g.choose('saw', [L.report.q1, L.report.q2, L.report.q3]);
    await g.say([L.report.a1, L.report.a2, L.report.a3][q], { shot: onV(), mood: q === 2 ? 'attentive' : 'deadpan' });
    if (q === 2) { act(ich, 'pocket', { fade: 0.4 }); await g.say(L.report.a3n, { shot: face(ich, { side: -0.3, dist: 2.6 }) }); ich.idle(0.4); }
    // the one quiet line
    lookAt(vtgm, r3mi);
    await g.wait(0.5);
    await g.say(L.report.sea, { shot: two(vtgm, r3mi, { dist: 2.9, favour: 0.35 }), move: 1.4, mood: 'fond', anim: null });
    await g.wait(0.6);
    // the call button
    vtgm.express('deadpan');
    g.cam.move(trio, 0.8);
    await g.wait(0.4);
    g.audio.sfx('ding');
    cabin.setCall(13, true);
    lookAt(vtgm, troll);
    lookAt(troll, vtgm);
    await g.wait(0.7);
    await g.say(L.report.death, { shot: onV(), mood: 'deadpan' });
    accent(troll);
    await g.say(L.report.menu, { shot: onT, anim: null });
    await g.say(L.report.order, { shot: onV(), mood: 'exasperated' });
    vtgm.express('deadpan');
    act(troll, 'bow');
    await g.say(L.report.form, { shot: onT, anim: null });
    show(troll, 'form');
    g.audio.sfx('paper');
    // the captain
    g.cam.move(wide(rowX(13) - 0.3, { dist: 6.4, fov: 29 }), 1.6);
    g.audio.sfx('chime');
    await g.wait(1.0);
    await g.dialogue.pa({ who: 'pa', text: L.report.pa1.de, label: L.report.pa1.label });
    await g.dialogue.pa({ who: 'pa', text: L.report.pa2.de, label: L.report.pa2.label });
    // lights on, and the title
    cabin.setLight('alert');
    g.audio.sfx('lightson');
    await g.wait(0.9);
    g.audio.sfx('sting');
    await g.card(`<img src="${logoUrl()}" alt="Der außerordentliche rätselhafte Todesfall von R-3MI">`, 3.6, 'sting black');
    g.audio.music('detective');

    /* ---- Die Bordermittlung ---- */
    troll.place(X.trollBack, AISLE.z, 90);
    lookAt(troll, ich);
    lookAt(vtgm, ich);
    lookAt(ich, troll);
    g.cam.cut(group([troll, r3mi, ich], { pad: 0.9, fov: 28, ty: 1.05 }));
    await g.wait(0.5);
    await g.say(L.duty.section, { shot: onT, move: 0.8 });
    await g.say(L.duty.you, { shot: group([troll, r3mi, ich], { pad: 0.9, fov: 28, ty: 1.05 }), move: 0.8 });
    // ICH steps forward, and R-3MI's legs are where he said they would be
    g.cam.move(wide(-0.35, { dist: 5.0, fov: 27, ty: 0.85, y: 1.2 }), 0.9);
    lookAt(ich, null);
    await g.walk(ich, 0.34, { speed: 1.25 });
    act(ich, 'trip', { fade: 0.08, onEnd: () => undefined }); // stays down until `getUp`
    g.audio.sfx('whoosh', { gain: 0.6 });
    await g.tween(ich, { x: X.ichFell }, 1.0, 'quadOut');
    if (!ich.has('trip')) { g.audio.sfx('thud'); g.cam.bump(2.5); }
    vtgm.express('exasperated');
    await g.wait(1.3);
    act(ich, 'getUp', { fade: 0, onEnd: () => ich.idle(0.3) });
    await g.wait(ich.has('getUp') ? 1.2 : 0.4);
    ich.face(25);
    await g.wait(ich.has('getUp') ? 0.7 : 0);
    await g.say(L.duty.warned, { shot: face(ich, { side: -0.4, dist: 2.8 }), move: 0.6 });
    lookAt(vtgm, ich);
    await g.say(L.duty.evidence, { shot: onVPast, mood: 'deadpan' });
    ich.face(-90);
    lookAt(ich, troll);
    await g.say(L.duty.notMe, { shot: two(troll, ich, { dist: 3.6 }), move: 0.6, anim: 'shrug' });
    ich.idle(0.3);
    accent(troll);
    await g.say(L.duty.kit, { shot: onT, anim: null });
    // the drawer, the hat
    g.cam.move(two(troll, ich, { dist: 3.4 }), 0.7);
    void g.walk(ich, X.ichKit, { speed: 0.8, face: -90 });
    g.audio.sfx('drawer');
    show(troll, 'detectiveSet');
    act(troll, 'drawerOpen', { onEnd: () => act(troll, 'drawerOpenHold', { fade: 0.05 }) });
    await g.wait(1.3);
    act(ich, 'take', { fade: 0.2 });
    await g.wait(0.5);
    show(troll, 'detectiveSet', false);
    act(ich, 'hatOn', { fade: 0.2, onEnd: () => ich.idle(0.3) });
    await g.wait(ich.has('hatOn') ? 0.75 : 0.2);
    show(ich, 'hat');
    g.audio.sfx('pop', { gain: 0.6 });
    await g.wait(0.8);
    show(ich, 'magnifier');
    act(troll, 'drawerClose', { onEnd: () => troll.idle(0.2) });
    g.audio.sfx('drawer', { gain: 0.7 });
    await g.wait(0.6);
    act(troll, 'bow');
    // both in frame: this is the first look at the hat
    await g.say(L.duty.office, { shot: two(troll, ich, { dist: 3.4 }), anim: null });
    lookAt(vtgm, ich);
    lookAt(ich, vtgm);
    ich.face(60);
    await g.say(L.duty.look, { shot: onVPast, mood: 'deadpan' });
    lookAt(ich, null);
  });
}

/* ------------------------------------------------------------------ the investigation */

async function investigate(c: Ctx): Promise<void> {
  const { g, hud } = c;
  const { ich, r3mi, vtgm, troll } = g.cast;
  const view = wide((X.invMin + X.invMax) / 2 + 0.25, { dist: 5.3, fov: 28, ty: 1.08, y: 1.4 });
  g.audio.music('detective');
  g.cam.move(view, 1.0);
  lookAt(vtgm, ich);
  lookAt(troll, ich);
  g.walkMin = X.invMin;
  g.walkMax = X.invMax;
  g.walkZ = INV_Z;
  void g.tween(ich, { z: INV_Z }, 0.4);
  hud.investigation(true);
  const goal = (): void => {
    const n = counted(g.progress.findings, g.progress.oddities);
    hud.setGoal(n >= FINDINGS_NEEDED
      ? 'Genug gesehen. Sprich mit <b>V-TGM</b>, oder sieh dich weiter um.'
      : `Untersuche mindestens <b>drei</b> Dinge in Reihe 14 (${n} von ${FINDINGS_NEEDED}). Sprich dann mit V-TGM.`);
  };
  goal();
  let reported = false;
  const v = new THREE.Vector3();
  const at = (name: string, dy = 0) => (): THREE.Vector3 => { g.spot(name, v); v.y += dy; return v; };
  const note = (page: 'findings' | 'oddities', id: string): void => {
    const list = g.progress[page];
    if (list.includes(id)) return;
    list.push(id);
    saveProgress(g.progress);
    g.audio.sfx('ding', { gain: 0.6 });
    hud.refresh(true);
    goal();
  };
  /** Lean in with the magnifier, look closely, talk, straighten up. */
  const examine = async (pose: 'examineLow' | 'examineHigh', shot: ShotFn, lines: () => Promise<void>): Promise<void> => {
    act(ich, pose, { fade: 0.3 });
    g.audio.sfx('swish', { gain: 0.5 });
    g.cam.move(shot, 0.9);
    await g.wait(0.5);
    try { await lines(); } finally {
      ich.idle(0.35);
      g.cam.move(view, 0.9);
    }
  };
  // V-TGM stands on her seat and ICH is always somewhere in front of it: she is filmed past him,
  // from the cockpit side while he stands by R-3MI's knees, from the tail side otherwise
  const onVCockpit = face(vtgm, { side: -0.7, dist: 2.5, ty: -0.02 });
  const onVTail = face(vtgm, { side: 2.0, dist: 2.5, ty: -0.02 });
  const onV: ShotFn = (s, dt) => (ich.x < -0.7 ? onVTail : onVCockpit)(s, dt);
  const onI = face(ich, { side: 0.25, dist: 2.7 });
  /** A caption of ICH looking back: ICH turns to the camera for it, like an aside. */
  const aside = async (line: Say): Promise<void> => {
    const was = ich.facingDeg;
    ich.face(18);
    act(ich, 'pocket', { fade: 0.35 });
    await g.say(line, { shot: onI, move: 0.6 });
    ich.idle(0.3);
    ich.face(was);
  };
  const tankPoint = (): THREE.Vector3 => r3mi.point('tank', v, [0, 0.12, 0]);

  const pocket = async (): Promise<void> => {
    if (!g.control || g.busy) return;
    g.setControl(false);
    const was = ich.facingDeg;
    ich.face(18);
    act(ich, 'pocket', { fade: 0.3 });
    g.cam.move(onI, 0.7);
    await g.say(L.find.pocketA, { anim: null });
    show(ich, 'magnifier', false); // one hand, one thing
    show(ich, 'tin');
    await g.say(L.find.pocketB, { anim: null });
    show(ich, 'tin', false);
    show(ich, 'magnifier');
    ich.idle(0.3);
    ich.face(was);
    g.cam.move(view, 0.8);
    note('findings', 'pocket');
    g.setControl(true);
  };
  hud.onPocket = () => void pocket();

  const spots: Hotspot[] = [
    { id: 'r3mi', label: 'R-3MI', at: () => r3mi.point('chest', v), standX: -0.5, face: 105,
      use: () => examine('examineHigh', face(r3mi, { side: 0.9, dist: 2.9, ty: -0.2 }), async () => {
        await g.say(L.find.r3miA, { anim: null });
        g.audio.sfx('snore', { gain: 0.25 });
        await g.say(L.find.r3miB, { anim: null });
        await g.say(L.find.r3miV, { shot: onV, mood: 'deadpan' });
        await aside(L.find.r3miN);
        note('findings', 'r3mi');
      }) },
    { id: 'tank', label: 'Tank', at: tankPoint, standX: -0.5, face: 110,
      use: () => examine('examineHigh', fixedOnTank(r3mi), async () => {
        await g.say(L.find.tankA, { anim: null });
        await g.say(L.find.tankV, { shot: onV, mood: 'alarmed' });
        vtgm.express('deadpan');
        await aside(L.find.tankN);
        note('findings', 'tank');
      }) },
    { id: 'bag', label: 'Reisetasche', at: at('bag14', 0.25), standX: -0.92, face: 140,
      use: () => examine('examineLow', insert(at('bag14', 0.15), { dx: 0.1, rise: 1.0, dist: 2.4, fov: 22 }), async () => {
        await g.say(L.find.bagA, { anim: null });
        await g.say(L.find.bagV, { mood: 'suspicious' });
        vtgm.express('deadpan');
        await aside(L.find.bagN);
        note('findings', 'bag');
      }) },
    { id: 'coffee', label: 'Kaffee', at: at('coffee14', 0.05), standX: -0.94, face: 135,
      use: () => examine('examineLow', insert(at('coffee14'), { dx: 0.6, rise: 0.8, dist: 2.4, fov: 16 }), async () => {
        await g.say(L.odd.coffeeA, { anim: null });
        await g.say(L.odd.coffeeB, { anim: null });
        await g.say(L.odd.coffeeV, { mood: 'attentive' });
        vtgm.express('deadpan');
        note('oddities', 'coffee');
      }) },
    // the window of row 13 is filmed from the tail side, over the empty seats 13A and 13B and past
    // V-TGM's hands on the backrest; ICH stands just outside that line
    { id: 'window', label: 'Fenster', at: at('window13'), standX: -0.6, face: -166,
      use: () => examine('examineHigh', insert(at('window13'), { dx: 1.6, rise: 0.9, dist: 3.3, fov: 14 }), async () => {
        await g.say(L.odd.windowA, { anim: null });
        await g.say(L.odd.windowB, { anim: null });
        note('oddities', 'window');
      }) },
    { id: 'sign', label: 'Anschnallzeichen', at: at('sign14'), standX: -0.5, face: 100,
      use: () => examine('examineHigh', insert(at('sign14'), { dx: -0.35, rise: -0.35, dist: 2.3 }), async () => {
        await g.say(L.odd.signA, { anim: null });
        await g.say(L.odd.signB, { anim: null });
        note('oddities', 'sign');
      }) },
    { id: 'screen', label: 'Bildschirm', at: at('screen'), standX: -1.4, face: 178,
      use: () => examine('examineHigh', insert(at('screen'), { dx: -0.9, rise: -0.25, dist: 2.3 }), async () => {
        await g.say(L.odd.screenA, { anim: null });
        accent(troll);
        await g.say(L.odd.screenT, { shot: face(troll, { side: -0.7, dist: 2.6, ty: -0.1 }), anim: null });
        note('oddities', 'screen');
      }) },
    { id: 'troll', label: 'T-R0LL1', verb: 'Sprechen', at: eyes(troll), standX: X.invMin, face: -90,
      use: async () => {
        g.cam.move(two(troll, ich, { dist: 3.4 }), 0.7);
        accent(troll);
        await g.say(L.more.wish, { anim: null });
        await g.say(L.more.howLong);
        accent(troll);
        await g.say(L.more.eightHours, { anim: null });
        g.cam.move(view, 0.8);
      } },
    { id: 'vtgm', label: 'V-TGM', verb: 'Sprechen', at: eyes(vtgm), standX: X.invMax, face: -110,
      use: async () => {
        if (counted(g.progress.findings, g.progress.oddities) < FINDINGS_NEEDED) {
          await g.say(L.more.notYet, { shot: onV, move: 0.6, mood: 'deadpan' });
          g.cam.move(view, 0.8);
          return;
        }
        reported = true;
      } },
  ];
  g.setHotspots(spots);
  g.setControl(true);
  g.hint(g.touch
    ? 'Tippe auf die <b>Ringe</b>, um Dinge zu untersuchen. Oben rechts: Fallakte und Manteltasche.'
    : 'Klicke auf die <b>Ringe</b> (oder <kbd>E</kbd>). <kbd>F</kbd> öffnet die Fallakte, <kbd>M</kbd> die Manteltasche.', 9);
  await g.until(() => reported);
  g.setControl(false);
  g.setHotspots([]);
  g.hint(null);
  hud.onPocket = null;
  hud.setGoal('');
  hud.investigation(false);
}

/* ------------------------------------------------------------------ 8 · Ein Fall */

async function theCase(c: Ctx): Promise<void> {
  const { g } = c;
  const { ich, r3mi, vtgm, troll } = g.cast;
  const tank = r3mi.parts.tank;
  await scene(c, 'done', async () => {
    // ICH stands by R-3MI's knees; V-TGM is filmed past ICH from the cockpit side
    const onV = face(vtgm, { side: -0.7, dist: 2.4, ty: -0.02 });
    const onT = face(troll, { side: 0.4, dist: 2.5, ty: -0.1 });
    g.audio.music(null);
    ich.place(X.invMax, INV_Z, -110);
    lookAt(vtgm, ich);
    lookAt(ich, vtgm);
    await g.say(L.case.all, { shot: two(vtgm, ich, { dist: 3.4, favour: 0.4, dx: -1.2 }), move: 0.8 });
    await g.say(L.case.sum, { shot: onV, mood: 'deadpan' });
    lookAt(vtgm, r3mi);
    await g.say(L.case.one, { shot: face(r3mi, { side: 0.9, dist: 2.9, ty: -0.2 }), move: 0.8 });
    await g.say(L.case.two, { shot: fixedOnTank(r3mi), move: 0.9 });
    if (tank) tank.sparkleTarget = 0.75;
    await g.say(L.case.three, { shot: onV, move: 0.9 });
    lookAt(vtgm, ich);
    vtgm.express('alarmed');
    g.audio.sfx('sting');
    await g.say(L.case.case, { shot: onV, mood: 'alarmed', hold: 0.4 });
    vtgm.express('deadpan');
    accent(troll);
    await g.say(L.case.formM, { shot: onT, anim: null });
    lookAt(vtgm, troll);
    await g.say(L.case.nobody, { shot: onV, mood: 'suspicious' });
    act(troll, 'bow');
    await g.say(L.case.arrange, { shot: onT, anim: null, hold: 0.5 });
    // the last image: ICH, and what is in the pocket
    lookAt(ich, null);
    lookAt(vtgm, r3mi);
    ich.face(18);
    act(ich, 'pocket', { fade: 0.5 });
    g.audio.music('night');
    g.cam.move(face(ich, { side: 0.3, dist: 2.5 }), 1.6);
    await g.wait(1.0);
    show(ich, 'magnifier', false); // one hand, one thing
    show(ich, 'tin');
    await g.say(L.case.weight, { hold: 0.6 });
    show(ich, 'tin', false);
    show(ich, 'magnifier');
    g.cam.move(wide(-0.4, { dist: 6.6, fov: 30 }), 4);
    await g.wait(1.2);
    await g.fade(1, 1.8);
    await g.card('FORTSETZUNG FOLGT<small>Kapitel 1 · Tatort Reihe 14</small>', 3.4, 'black');
  });
  g.fadeLevel = 1;
}
