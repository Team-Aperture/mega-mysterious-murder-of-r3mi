import type { QualitySetting } from '../three/stage';

/**
 * Chapter progress and settings, saved in localStorage (nothing leaves the browser).
 * Every read is defensive: a missing, corrupt or old save falls back to defaults.
 */
export type Phase = 'board' | 'meet' | 'secret' | 'report' | 'investigate' | 'case' | 'done';
export const PHASES: Phase[] = ['board', 'meet', 'secret', 'report', 'investigate', 'case', 'done'];

export interface Progress {
  v: 1;
  phase: Phase;
  /** Things examined in row 14 (page 1 of the case file). */
  findings: string[];
  /** Things that do not fit (page 2). */
  oddities: string[];
  /** Things looked at on the way in (no case value). */
  seen: string[];
  /** Answers given, by question id. */
  choices: Record<string, number>;
}

export interface Settings {
  v: 1;
  music: number;
  sfx: number;
  voice: number;
  textSpeed: number;
  reducedMotion: boolean;
  quality: QualitySetting;
  muted: boolean;
}

/** How many things ICH has to examine before V-TGM accepts the report. */
export const FINDINGS_NEEDED = 3;

const PK = 'todesfall-r3mi.progress.v1';
const SK = 'todesfall-r3mi.settings.v1';

export function defaultProgress(): Progress {
  return { v: 1, phase: 'board', findings: [], oddities: [], seen: [], choices: {} };
}

export function defaultSettings(): Settings {
  const reduced = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  return { v: 1, music: 0.55, sfx: 0.8, voice: 0.6, textSpeed: 1, reducedMotion: reduced, quality: 'auto', muted: false };
}

function read(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
function write(key: string, v: unknown): void {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage unavailable: play without saving */ }
}

/** Normalises anything into a valid Progress (exported for tests). */
export function normaliseProgress(x: unknown): Progress {
  const d = defaultProgress();
  if (!x || typeof x !== 'object') return d;
  const o = x as Record<string, unknown>;
  const strs = (v: unknown): string[] => (Array.isArray(v) ? Array.from(new Set(v.filter((s): s is string => typeof s === 'string'))).slice(0, 32) : []);
  const choices: Record<string, number> = {};
  if (o.choices && typeof o.choices === 'object') {
    for (const [k, v] of Object.entries(o.choices as Record<string, unknown>)) {
      if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 3 && k.length <= 24) choices[k] = v;
    }
  }
  return {
    v: 1,
    phase: PHASES.includes(o.phase as Phase) ? (o.phase as Phase) : d.phase,
    findings: strs(o.findings),
    oddities: strs(o.oddities),
    seen: strs(o.seen),
    choices,
  };
}

export function normaliseSettings(x: unknown): Settings {
  const d = defaultSettings();
  if (!x || typeof x !== 'object') return d;
  const o = x as Record<string, unknown>;
  const num = (v: unknown, lo: number, hi: number, f: number): number => (typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : f);
  const q = o.quality;
  return {
    v: 1,
    music: num(o.music, 0, 1, d.music),
    sfx: num(o.sfx, 0, 1, d.sfx),
    voice: num(o.voice, 0, 1, d.voice),
    textSpeed: num(o.textSpeed, 0.5, 2.5, d.textSpeed),
    reducedMotion: typeof o.reducedMotion === 'boolean' ? o.reducedMotion : d.reducedMotion,
    quality: q === 'low' || q === 'mid' || q === 'high' ? q : 'auto',
    muted: o.muted === true,
  };
}

export const loadProgress = (): Progress | null => {
  const raw = read(PK);
  return raw ? normaliseProgress(raw) : null;
};
export const saveProgress = (p: Progress): void => write(PK, p);
export const clearProgress = (): void => { try { localStorage.removeItem(PK); } catch { /* ignore */ } };
export const loadSettings = (): Settings => normaliseSettings(read(SK));
export const saveSettings = (s: Settings): void => write(SK, s);
