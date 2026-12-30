/**
 * Flight 303: where everything is. One place for every measurement that the cabin, the
 * characters' seated poses, the camera and the story share.
 *
 * World space: metres, Y up, the floor is y = 0.
 *   X runs along the cabin: the cockpit is toward -X, the tail toward +X. Seats face -X.
 *   Z runs across it: the aisle is centred on z = 0, the seats and windows are on the far side
 *   (-Z), and the near side (+Z) is cut away. The camera looks from +Z.
 */
export const PITCH = 0.95;

/** X of the middle of the seat pan in row `n`. Row 14 (R-3MI) is the origin. */
export const rowX = (n: number): number => (n - 14) * PITCH;

export const ROWS = { first: 10, last: 18, vtgm: 13, r3mi: 14, ich: 15 } as const;

export const AISLE = {
  /** Where characters walk. */
  z: 0,
  /** Far edge of the aisle (the aisle-side armrests start here). */
  far: -0.32,
  /** Near edge: the floor is cut off here. */
  near: 0.4,
  /** How far the player can walk. */
  minX: -5.15,
  maxX: 4.25,
} as const;

export const SEAT = {
  /** Z of the seat centres: C is the aisle seat, A the window seat. */
  zC: -0.56,
  zB: -1.04,
  zA: -1.52,
  width: 0.44,
  /** The pan runs from rowX - depth/2 (front edge) to rowX + depth/2. */
  depth: 0.46,
  /** Top of the cushion where one sits. */
  panY: 0.46,
  /** Hinge of the backrest: x offset behind the row centre, and its height. */
  hingeX: 0.25,
  hingeY: 0.42,
  /** Backrest: length from the hinge to the top of the headrest, lean when upright (degrees from vertical), thickness. */
  backLen: 0.78,
  backLean: 12,
  backThick: 0.1,
  /** How far a backrest reclines. */
  recline: 16,
  /** Top of the armrests, and their length forward of the hinge. */
  armY: 0.64,
  armLen: 0.4,
  /** Tray table (folds out of the backrest in front): height of its surface when down. */
  trayY: 0.7,
} as const;

export const CABIN = {
  /** Front wall (cockpit door) and rear wall (curtain). */
  frontX: -6.0,
  rearX: 4.95,
  /** Boarding door, in the far wall. */
  doorX: -5.2,
  doorW: 0.86,
  /** Galley unit with the coffee machine (far side), and T-R0LL1's parking place in the aisle. */
  galleyX0: -4.6,
  galleyX1: -3.75,
  trolleyX: -4.3,
  /** Lavatory (far side, at the tail). */
  lavX0: 3.75,
  lavX1: 4.75,
  /** Far wall at seat height, ceiling above the aisle, underside of the overhead bins. */
  wallZ: -1.84,
  ceilY: 2.32,
  binY: 1.74,
  /** Face of the overhead bins (they hang over the A and B seats). */
  binZ: -0.82,
  /** Windows: centre height, size; one per row, slightly ahead of the row centre. */
  winY: 1.12,
  winW: 0.26,
  winH: 0.36,
  winDX: -0.16,
} as const;

/** Where the three sit (actor ground position; heading -90° = facing the front). */
export const PLACES = {
  vtgm: { x: rowX(13), z: SEAT.zC },
  r3mi: { x: rowX(14), z: SEAT.zC },
  ich: { x: rowX(15), z: SEAT.zC },
} as const;

/**
 * As built (appended by the set, see cabin.ts). Rows 10 and 18 reach into the ranges given
 * for the galley and the lavatory above (the cushion of row 10 starts at x = -4.03, the
 * backrest of row 18 ends at x = 4.31), so the two monuments are narrower than those ranges:
 * the galley tower stands between `CABIN.galleyX0` and `BUILT.galleyX1`, the lavatory between
 * `BUILT.lavX0` and the rear wall. Its door is `lavDoorX` wide around `lavDoorX`.
 */
export const BUILT = {
  galleyX1: -4.09,
  /** Front face of the galley (flush with the overhead bins). */
  galleyZ: -0.8,
  lavX0: 4.33,
  /** Aisle-side wall of the lavatory. */
  lavZ: -0.34,
  lavDoorX: 4.575,
  lavDoorW: 0.42,
  /** Info screens hang at these x (the first one is the anchor `screen`). */
  screenX: [rowX(12) + 0.45, rowX(16) + 0.45],
} as const;
