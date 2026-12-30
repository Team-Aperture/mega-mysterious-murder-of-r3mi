import { describe, expect, it } from 'vitest';
import { FINDINGS, ODDITIES } from '../../src/tale/k0/casefile';
import { K0, SCREENPLAY, type Item, type Say } from '../../src/tale/k0/lines';

/** Every line of the chapter, by name. */
const all: Array<[string, Say]> = Object.entries(K0).flatMap(([scene, lines]) => Object.entries(lines).map(([k, v]) => [`${scene}.${k}`, v as Say] as [string, Say]));

function linesOf(items: Item[], out: Say[] = []): Say[] {
  for (const it of items) {
    if ('who' in it) out.push(it);
    else if ('options' in it) for (const o of it.options) { out.push(o.pick); linesOf(o.then, out); }
    else if ('items' in it) linesOf(it.items, out);
  }
  return out;
}

describe('Kapitel 0: the script', () => {
  it('the screenplay contains every line exactly once', () => {
    const used = SCREENPLAY.flatMap((s) => linesOf(s.items));
    for (const [name, line] of all) expect(used.filter((l) => l === line).length, name).toBe(1);
    expect(used.length).toBe(all.length);
  });

  it('V-TGM always speaks English with a German subtitle; nobody else speaks English', () => {
    for (const [name, l] of all) {
      if (l.who === 'vtgm') {
        expect(l.en, name).toBeTruthy();
        expect(l.de, name).toBeTruthy();
      } else expect(l.en, name).toBeUndefined();
    }
  });

  it('every line is a complete sentence, not a fragment to be interpreted', () => {
    for (const [name, l] of all) {
      for (const text of [l.de, l.en].filter((t): t is string => !!t)) {
        expect(text.trim(), name).toBe(text);
        // ends like a sentence (closing quotes may follow)
        expect(/[.!?…][“”"’‘']?$/.test(text), `${name}: ${text}`).toBe(true);
        // at least two words, unless it is an answer that repeats its question („Keine." / „Versprochen.")
        const words = text.split(/\s+/).length;
        if (words < 2) expect(['board.none', 'secret.p1', 'secret.p3i', 'board.risk'], `${name}: ${text}`).toContain(name);
      }
    }
  });

  it('the two robots use designations only, and nobody uses a nickname', () => {
    for (const [name, l] of all) {
      const text = `${l.de} ${l.en ?? ''}`;
      expect(/\bAmy\b|\bRemi\b|\bRémi\b|\bVeetee\b/i.test(text), name).toBe(false);
      expect(/R3MI|VTGM|R-3M1|TROLLI\b/.test(text), name).toBe(false);
    }
  });

  it('nobody says where the plane is: not on the ground, and nobody official says it flies', () => {
    const ground = /\bam Boden\b|\bBoden\b.*\bFlugzeug\b|\bgelandet sind wir\b|\bRollfeld\b|\bParkposition\b|\bon the ground\b|\bparked\b|\bnever (left|took off)\b|\bnicht gestartet\b|\bnoch am Gate\b/i;
    for (const [name, l] of all) {
      expect(ground.test(`${l.de} ${l.en ?? ''}`), name).toBe(false);
    }
    // the crew never claims to be in the air
    const air = /\bReiseflughöhe\b|\bwir fliegen\b|\bin der Luft\b|\bcruising\b|\bLandeanflug\b|\bWarteschleife\b/i;
    for (const [name, l] of all) {
      if (l.who === 'pa' || l.who === 'troll') expect(air.test(l.de), name).toBe(false);
    }
    // every announcement of the captain after the first says "Warteposition"
    expect(K0.board.pa3.de).toContain('Warteposition');
    expect(K0.night.pa.de).toContain('Warteposition');
    expect(K0.report.pa2.de).toContain('Warteposition');
  });

  it('German lines use German quotation marks', () => {
    for (const [name, l] of all) {
      expect(/["']/.test(l.de), `${name}: ${l.de}`).toBe(false);
      const open = (l.de.match(/„/g) ?? []).length, close = (l.de.match(/“/g) ?? []).length;
      expect(open, name).toBe(close);
    }
  });

  it('case file entries exist for everything the investigation can note', () => {
    expect(Object.keys(FINDINGS).sort()).toEqual(['bag', 'pocket', 'r3mi', 'tank']);
    expect(Object.keys(ODDITIES).sort()).toEqual(['coffee', 'screen', 'sign', 'window']);
  });
});
