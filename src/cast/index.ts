import type { CharacterDef } from './actor';
import { ICH } from './ich';
import { R3MI } from './r3mi';
import { TROLL } from './troll';
import { VTGM } from './vtgm';

/** Everybody who can be put on stage, by id. */
export const CAST: Record<string, CharacterDef> = {
  r3mi: R3MI,
  vtgm: VTGM,
  ich: ICH,
  troll: TROLL,
};
