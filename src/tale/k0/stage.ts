import * as THREE from 'three';
import type { Actor } from '../../cast/actor';
import type { Game } from '../../play/game';
import type { Phase } from '../../play/state';
import type { Cabin } from '../../set/cabin';
import { AISLE, PLACES, rowX, SEAT } from '../../set/layout';

/**
 * Kapitel 0: where everybody stands, sits and lies at the start of each phase, and the small
 * stage business that several scenes share (sitting down, the tin, lights).
 *
 * `arrange(g, phase)` puts the whole world into the state in which that phase begins. It is
 * used when a saved game is continued, and it is what every scene has to end in, so a scene
 * that was watched, a scene that was skipped and a loaded save all agree.
 */
export const X = {
  /** T-R0LL1 waits between the cockpit wall and the door. */
  trollHome: -5.56,
  /** Where ICH stands after stepping in. */
  ichDoor: -4.82,
  /** Where ICH stops for the reunion. */
  ichMeet: -2.05,
  vtgmMeet: -1.02,
  r3miMeet: 0.12,
  /** ICH's place in the aisle next to seat 15C. */
  ichRow: rowX(15) - 0.08,
  /** T-R0LL1 with its nose at R-3MI's legs, and two rows back to make room. */
  trollLegs: -1.02,
  trollBack: -1.98,
  /** Where ICH lands after falling over the legs. */
  ichFell: -0.86,
  /** The stretch of aisle ICH investigates from. */
  invMin: -1.42,
  invMax: -0.44,
} as const;

/** ICH stands a little to the far side of the aisle next to row 15, so that the hood stays in profile when ICH looks at R-3MI. */
export const ICH_Z = -0.14;

/** R-3MI sits turned toward the aisle and the front, like in his portrait. */
export const R3MI_SIDE = -35;

/** Optional parts of the set (present once the full cabin is built). */
export type CabinX = Cabin & {
  setArmrest?(row: number, k: number): void;
  setShade?(row: number, k: number): void;
};

/**
 * Plays a clip if this actor has it. A one-shot on the base layer returns by itself to the loop
 * the actor was in (standing, sitting, sleeping), unless `onEnd` says what comes next.
 */
export function act(a: Actor, clip: string, o: { fade?: number; layer?: string; additive?: boolean; onEnd?: () => void; speed?: number } = {}): void {
  if (!a.has(clip)) { o.onEnd?.(); return; }
  const loop = !!a.anim.clips.get(clip)?.loop;
  if (!loop && !o.layer && !o.onEnd) a.once(clip, o.fade ?? 0.25);
  else void a.play(clip, { fade: o.fade ?? 0.25, layer: o.layer, additive: o.additive, onEnd: o.onEnd, speed: o.speed });
}

/** Puts an actor into a seat (root on the floor at the seat centre). */
export function seat(a: Actor, who: keyof typeof PLACES, clip: string, heading = -90): void {
  const p = PLACES[who];
  a.place(p.x, p.z, heading);
  a.y = 0;
  act(a, clip, { fade: 0 });
}

/** A small flat tin with a white label, for R-3MI's hand. */
export function makeTin(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.033, 0.033, 0.016, 28), new THREE.MeshStandardMaterial({ color: 0x9aa0aa, roughness: 0.32, metalness: 0.9 }));
  body.castShadow = true;
  const label = new THREE.Mesh(new THREE.CircleGeometry(0.027, 28), new THREE.MeshStandardMaterial({ color: 0xf4f1e6, roughness: 0.8 }));
  label.rotation.x = -Math.PI / 2;
  label.position.y = 0.0085;
  const stripe = new THREE.Mesh(new THREE.PlaneGeometry(0.036, 0.007), new THREE.MeshStandardMaterial({ color: 0x2f7d4c, roughness: 0.8 }));
  stripe.rotation.x = -Math.PI / 2;
  stripe.position.y = 0.0088;
  g.add(body, label, stripe);
  return g;
}

/** Everything the chapter keeps besides the game itself. */
export interface Props {
  /** The tin in R-3MI's right hand. */
  tin: THREE.Group;
}

export function makeProps(g: Game): Props {
  const tin = makeTin();
  tin.rotation.x = Math.PI / 2;
  tin.visible = false;
  const palm = g.cast.r3mi.parts.anchors?.palmR;
  (palm ?? g.cast.r3mi.root).add(tin);
  return { tin };
}

const hide = (a: Actor, prop: string): void => { if (a.parts.props?.[prop]) a.show(prop, false); };
export const show = (a: Actor, prop: string, on = true): void => { if (a.parts.props?.[prop]) a.show(prop, on); };

/** The state in which a phase begins. */
export function arrange(g: Game, phase: Phase, props: Props): void {
  const { ich, r3mi, vtgm, troll } = g.cast;
  const cabin = g.cabin as CabinX;
  cabin.reset();
  for (const a of g.actors()) {
    a.reset();
    a.root.visible = true;
    if (a.parts.optic) a.parts.optic.blinks = true;
  }
  props.tin.visible = false;
  for (const p of ['hat', 'magnifier', 'tin']) hide(ich, p);
  for (const p of ['detectiveSet', 'form']) hide(troll, p);
  r3mi.reach.armL = undefined;
  r3mi.reach.armR = undefined;
  const tank = r3mi.parts.tank;
  if (tank) { tank.sparkleTarget = 0; tank.sparkle = 0; }
  g.fadeLevel = 0;

  const after = (p: Phase): boolean => ['board', 'meet', 'secret', 'report', 'investigate', 'case', 'done'].indexOf(phase) >= ['board', 'meet', 'secret', 'report', 'investigate', 'case', 'done'].indexOf(p);

  // T-R0LL1
  if (after('investigate')) { troll.place(X.trollBack, AISLE.z, 90); show(troll, 'form'); }
  else troll.place(X.trollHome, AISLE.z, 90);

  // V-TGM
  if (after('investigate')) {
    // standing on her seat, looking over the backrest
    vtgm.place(PLACES.vtgm.x, PLACES.vtgm.z, 90);
    vtgm.y = SEAT.panY;
    act(vtgm, 'peek', { fade: 0 });
  } else if (after('report')) seat(vtgm, 'vtgm', 'sit');
  else if (after('secret')) seat(vtgm, 'vtgm', 'sit');
  else vtgm.place(X.vtgmMeet, AISLE.z, -70);
  vtgm.express('deadpan', true);

  // R-3MI
  if (after('secret')) {
    seat(r3mi, 'r3mi', after('report') ? 'sleep' : 'sitSide', R3MI_SIDE);
    cabin.setArmrest?.(14, 1);
    if (after('report')) {
      r3mi.express('off', true);
      if (tank) { tank.sparkleTarget = 0.55; tank.sparkle = 0.55; }
      const optic = r3mi.parts.optic;
      if (optic) optic.blinks = false;
    }
    if (after('investigate')) act(r3mi, 'armHang', { layer: 'arm', fade: 0 });
  } else {
    r3mi.place(X.r3miMeet, AISLE.z, -60);
    r3mi.express('anxious', true);
  }

  // ICH
  if (after('investigate')) {
    ich.place(X.ichFell - 0.3, AISLE.z, 80);
    show(ich, 'hat');
    show(ich, 'magnifier');
  } else if (after('report')) seat(ich, 'ich', 'doze');
  else if (after('secret')) ich.place(X.ichRow, ICH_Z, -84);
  else if (after('meet')) ich.place(X.ichMeet, AISLE.z, 75);
  else ich.place(X.ichDoor, AISLE.z, -90);

  // light
  cabin.setLight(after('investigate') ? 'alert' : after('report') ? 'night' : 'boarding', true);
  if (after('investigate')) cabin.setCall(13, true);
  for (const a of g.actors()) a.update(0);
}
