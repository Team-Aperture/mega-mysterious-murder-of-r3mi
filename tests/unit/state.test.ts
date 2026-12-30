import { describe, expect, it } from 'vitest';
import { counted } from '../../src/tale/k0/casefile';
import { normaliseProgress, normaliseSettings } from '../../src/play/state';

describe('saved state', () => {
  it('falls back to a fresh game for anything that is not a save', () => {
    for (const junk of [null, undefined, 7, 'x', [], { phase: 'nonsense' }]) {
      const p = normaliseProgress(junk);
      expect(p.phase).toBe('board');
      expect(p.findings).toEqual([]);
    }
  });

  it('keeps what is valid and drops what is not', () => {
    const p = normaliseProgress({ phase: 'investigate', findings: ['tank', 'tank', 3, 'bag'], oddities: 'coffee', choices: { reunion: 2, bad: 9, x: 'y' } });
    expect(p.phase).toBe('investigate');
    expect(p.findings).toEqual(['tank', 'bag']);
    expect(p.oddities).toEqual([]);
    expect(p.choices).toEqual({ reunion: 2 });
  });

  it('clamps settings', () => {
    const s = normaliseSettings({ music: 9, sfx: -1, textSpeed: 100, quality: 'ultra', muted: 1 });
    expect(s.music).toBe(1);
    expect(s.sfx).toBe(0);
    expect(s.textSpeed).toBe(2.5);
    expect(s.quality).toBe('auto');
    expect(s.muted).toBe(false);
  });

  it('V-TGM does not count the coat pocket', () => {
    expect(counted(['pocket', 'tank'], ['coffee'])).toBe(2);
  });
});
