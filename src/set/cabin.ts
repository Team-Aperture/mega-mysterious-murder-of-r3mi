import * as THREE from 'three';
import type { Tier } from '../three/stage';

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
   *   screen        the info screen next to row 14/15
   *   bag14         R-3MI's travel bag
   *   call13, recline13   the two buttons on the aisle armrest of seat 13C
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
}

/** Placeholder until the real set is built: a floor. */
export function buildCabin(): Cabin {
  const group = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(12, 3), new THREE.MeshStandardMaterial({ color: 0x1a2238, roughness: 0.9 }));
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = -0.8;
  floor.receiveShadow = true;
  group.add(floor);
  group.add(new THREE.HemisphereLight(0xbcc6e0, 0x1a1c22, 1));
  const anchors: Record<string, THREE.Object3D> = {};
  let light: LightState = 'boarding';
  return {
    group, anchors,
    get light() { return light; },
    setLight(s) { light = s; },
    setRecline() {}, setTray() {}, setDoor() {}, setBin() {}, setCall() {}, setScreen() {}, update() {}, applyTier() {}, reset() {},
  };
}
