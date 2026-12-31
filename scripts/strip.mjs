// A filmstrip: one character playing a list of clips, one picture every few steps.
//   node scripts/strip.mjs r3mi "sitTin:0.4,tabletUp:1.33:0.25" out-dir [turn] [seated 0|1] [every n steps] [extra query]
// Needs the dev server (npm run dev). CHROME_PATH: a Chromium to use.
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
const [, , who, seq, out, turn = '-25', seat = '1', every = '6', extra = ''] = process.argv;
mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 300, height: 380 } });
p.on('pageerror', (e) => console.log('ERR', e.message));
await p.goto(`http://localhost:5173/?dev=model&c=${who}&q=mid&t=0&turn=${turn}&dof=0&fov=24&bg=light&dist=4.2&ty=1.05${seat === '1' ? '&seat=1' : ''}${extra}`);
await p.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
let n = 0;
for (const part of seq.split(',')) {
  const [clip, dur, fade] = part.split(':');
  await p.evaluate(({ clip, fade }) => { void window.__viewer.actors[0].play(clip, { fade: fade === undefined ? 0 : +fade }); }, { clip, fade });
  const steps = Math.round(+dur * 60);
  for (let i = 0; i < steps; i++) {
    await p.evaluate(() => { const v = window.__viewer; v.actors[0].update(1 / 60); });
    if (i % +every === 0) { await p.evaluate(() => window.__viewer.stage.render(1 / 60)); await p.screenshot({ path: `${out}/f${String(n++).padStart(3, '0')}.png` }); }
  }
}
console.log('frames', n);
await b.close();
