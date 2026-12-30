import type { CharacterDef } from './actor';
import { R3MI } from './r3mi';

/** Everybody who can be put on stage, by id. */
export const CAST: Record<string, CharacterDef> = {
  r3mi: R3MI,
};
