import * as THREE from 'three';
import type { Tier } from '../three/stage';
import { Build } from './build';
import { buildFront } from './front';
import { bake } from './kit';
import { rowX, SEAT } from './layout';
import { Rig } from './lights';
import { buildOverhead } from './overhead';
import { BAG_TOP, COFFEE_LEVEL, coffeeCup, packingList, travelBag } from './props';
import { buildRear } from './rear';
import { buildSeats, tray14X } from './seats';
import { buildShell } from './shell';
import { glowSigns } from './signs';
import { buildWindows } from './windows';

/**
 * The cabin of Flight 303 as a cut-away set (see layout.ts for every measurement).
 * This file is the contract between the set and the game; `buildCabin` builds it.
 */
export type LightState = 'boarding' | 'night' | 'alert';
export type SeatLetter = 'A' | 'B' | 'C';

export interface Cabin {
  readonly group: THREE.Group;
  /**
   * Named points in world space: places the story refers to (hotspots, camera targets, where
   * props stand). Guaranteed names:
   *   door          inside the boarding door, on the floor, where a passenger steps in
   *   galleyCoffee  the coffee machine in the front galley
   *   window11, window14   centre of the window pane in those rows
   *   sleeper12     the sleeping passenger in row 12
   *   tray14B       top surface of the tray table of seat 14B (the cup stands here)
   *   coffee14      the surface of the coffee in the cup on that tray
   *   sign14        the seatbelt sign above row 14
   *   screen        the info screen (the one between rows 12 and 13; `screen2` is near row 16)
   *   bag14         R-3MI's travel bag (its top, where the packing list lies)
   *   call13, recline13   the two buttons on the aisle armrest of seat 13C
   * The full set also has: window<row>, sign<row> and bin<row> for every row; seat<row><A|B|C>
   * (centre of the cushion top) for every seat; back13C, back14C, back15C (top edge of those
   * backrests: they move with the recline); screen2, galley, cockpit, gate, exitFront, exitRear,
   * lavatory, curtain. Anchors on moving parts (back.., call13, recline13, coffee14, bag14)
   * move with them: read `getWorldPosition` when you need them.
   */
  readonly anchors: Record<string, THREE.Object3D>;
  readonly light: LightState;
  /** Blends all cabin lighting to a state (`instant`: no fade). */
  setLight(state: LightState, instant?: boolean): void;
  /** Backrest of the aisle seat in a row: 0 = upright, 1 = fully reclined. */
  setRecline(row: number, k: number): void;
  /** Tray table used by the passenger in that seat: 0 = stowed, 1 = down. */
  setTray(row: number, seat: SeatLetter, k: number): void;
  /** Boarding door: 0 = shut, 1 = open. */
  setDoor(k: number): void;
  /** Overhead bin above a row: 0 = shut, 1 = open. */
  setBin(row: number, k: number): void;
  /** Blue call light above a row. */
  setCall(row: number, on: boolean): void;
  /** Line of text and progress (0..1) on the info screens. */
  setScreen(text: string, progress: number): void;
  /** Advances rain, flicker and fades. Deterministic: only `dt` moves it. */
  update(dt: number): void;
  /** Called at start and whenever the quality tier changes (shadow maps, optional lights). */
  applyTier(tier: Tier): void;
  /** Puts every moving part back (doors shut, seats upright, …) without changing the light. */
  reset(): void;

  /* ---- added with the full set ---- */

  /** Window shade of a row: 0 = up, 1 = down. */
  setShade(row: number, k: number): void;
  /** Aisle-side armrest of rows 13, 14 and 15: 0 = down, 1 = folded up along the backrest. */
  setArmrest(row: number, k: number): void;
  /** The lavatory's indicator: occupied (red, "BESETZT") or vacant (green, "FREI", the start state). */
  setLavatory(occupied: boolean): void;
  /** Props that belong to the set and that the story may hide or move: `cup14`, `bag14`, `list14`. */
  readonly props: Record<string, THREE.Object3D>;
}

/** How fast the light on the vending machine at the gate blinks (seconds per cycle). */
const BLINK = 2.6;

export function buildCabin(): Cabin {
  const group = new THREE.Group();
  group.name = 'cabin';
  const rig = new Rig(group);
  const b = new Build(group, rig);

  buildShell(b);
  const windows = buildWindows(b);
  const seats = buildSeats(b);
  const overhead = buildOverhead(b);
  const front = buildFront(b);
  const rear = buildRear(b);
  // lit signs are one material: bright enough to glow a little, in every state
  b.followColor(glowSigns().color, 'sign', 0xffffff, 1.65);

  /* ---- props that belong to the set ---- */
  const props: Record<string, THREE.Object3D> = {};
  // the coffee R-3MI does not drink, on the tray of 14B: its surface never moves
  const cup = coffeeCup();
  cup.position.set(tray14X(0.085), SEAT.trayY, SEAT.zB + 0.115);
  b.live.add(cup);
  props.cup14 = cup;
  b.mark('coffee14', [0, COFFEE_LEVEL, 0], cup);
  seats.onTray14B = (down) => { cup.visible = down; };
  // his travel bag on the floor in front of 14B, unzipped, the packing list on top
  const bag = travelBag();
  bag.position.set(rowX(14) - 0.42, 0, SEAT.zB + 0.01);
  bag.rotation.y = 4 * Math.PI / 180;
  b.live.add(bag);
  props.bag14 = bag;
  const list = packingList();
  list.position.set(0.03, BAG_TOP + 0.004, 0.045);
  list.rotation.set(0.12, -0.2, 0.02);
  bag.add(list);
  props.list14 = list;
  b.mark('bag14', [0, BAG_TOP + 0.02, 0], bag);

  // everything that never moves becomes a handful of meshes
  bake(b.S, 'set');
  b.refresh();
  group.updateMatrixWorld(true);

  let time = 0;
  const cabin: Cabin = {
    group,
    anchors: b.anchors,
    props,
    get light() { return rig.state; },
    setLight(state, instant) { rig.set(state, instant); },
    setRecline(row, k) { seats.setRecline(row, k); },
    setTray(row, seat, k) { seats.setTray(row, seat, k); },
    setDoor(k) { front.setDoor(k); },
    setBin(row, k) { overhead.setBin(row, k); },
    setCall(row, on) { overhead.setCall(row, on); },
    setScreen(text, progress) { overhead.setScreen(text, progress); },
    setShade(row, k) { windows.setShade(row, k); },
    setArmrest(row, k) { seats.setArmrest(row, k); },
    setLavatory(occupied) { rear.setLavatory(occupied); },
    update(dt) {
      time += dt;
      rig.update(dt);
      overhead.update(dt);
      // one light on the machine blinks: on for half the cycle, with soft edges
      const ph = (time / BLINK) % 1;
      const blink = Math.min(1, Math.max(0, Math.min(ph / 0.06, (0.5 - ph) / 0.06)));
      windows.update(time, blink);
    },
    applyTier(tier) { rig.applyTier(tier); },
    reset() {
      seats.reset();
      windows.reset();
      overhead.reset();
      front.setDoor(0);
      rear.setLavatory(false);
      cup.visible = true;
    },
  };
  return cabin;
}
