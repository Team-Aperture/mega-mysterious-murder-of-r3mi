// Writes docs/SCRIPT_KAPITEL0.md from the lines the game actually plays (src/tale/k0/lines.ts).
// Run: npm run script   (node --experimental-strip-types scripts/script-doc.mjs)
import { writeFileSync } from 'node:fs';
import { SCREENPLAY, SEATS_NOTE } from '../src/tale/k0/lines.ts';

const NAMES = { ich: 'ICH', r3mi: 'R-3MI', vtgm: 'V-TGM', troll: 'T-R0LL1', note: 'Erzählung' };
const de = (s) => `„${s.replace(/„/g, '‚').replace(/“/g, '‘')}“`;
const en = (s) => `"${s}"`;

function say(l, indent = '') {
  if (l.who === 'pa') return `${indent}**${l.label === 'T-R0LL1' ? 'T-R0LL1' : 'Kapitän'} (Durchsage):** ${de(l.de)}`;
  if (l.who === 'vtgm') return `${indent}**V-TGM:** ${en(l.en)}\n${indent}*${de(l.de)}*`;
  return `${indent}**${NAMES[l.who]}:** ${de(l.de)}`;
}

function items(list, out, indent = '') {
  for (const it of list) {
    if ('who' in it) out.push(say(it, indent), '');
    else if ('dir' in it) out.push(`${indent}*${it.dir}*`, '');
    else if ('card' in it) out.push(`> **${it.card}**`, '');
    else if ('options' in it) {
      out.push(`${indent}**Auswahl:**`, '');
      it.options.forEach((o, i) => {
        out.push(`${i + 1}. ${say(o.pick)}`);
        for (const t of o.then) out.push('who' in t ? say(t, '   ') : `   *${t.dir}*`);
      });
      out.push('');
    } else if ('part' in it) {
      out.push(`### ${it.part}`, '');
      items(it.items, out);
    }
  }
}

const out = [
  '# ⚠ Drehbuch · Kapitel 0 · Boarding abgeschlossen (team only, spoilers)',
  '',
  'Generated from `src/tale/k0/lines.ts`, the lines the game plays: change them there and run `npm run script`.',
  "V-TGM's lines are English with the German subtitle underneath, exactly as shown in the game. *Italics* are",
  'stage directions. **Erzählung** is ICH looking back, shown as a caption. The story as a whole is in',
  '[STORY.md](STORY.md).',
  '',
  SEATS_NOTE,
  '',
  '---',
  '',
];
for (const scene of SCREENPLAY) {
  out.push(`## ${scene.title}`, '');
  items(scene.items, out);
}
writeFileSync(new URL('../docs/SCRIPT_KAPITEL0.md', import.meta.url), out.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd() + '\n');
console.log(`docs/SCRIPT_KAPITEL0.md written (${SCREENPLAY.length} scenes)`);
