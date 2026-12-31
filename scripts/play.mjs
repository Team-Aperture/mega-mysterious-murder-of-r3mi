// Plays Kapitel 0 by itself in headless Chromium and saves pictures of chosen moments.
// Usage: node scripts/play.mjs <out-dir> [width] [height]
// Env: BASE (default http://localhost:5173/), CHROME_PATH, QUERY (default "q=high&speed=2"),
//      ALL=1 (a picture of every line, for reviewing the staging), PHASE (start at a phase),
//      MOTION=1 (measure every simulated frame and report where a joint jumps), NOSHOTS=1.
// The pictures in docs/screenshots are made with it:  node scripts/play.mjs docs/screenshots
import { mkdirSync } from 'node:fs';
import { chromium } from '@playwright/test';
import { installMotionProbe } from './motion-probe.mjs';

const [, , out = 'shots', w = '1280', h = '720'] = process.argv;
const base = process.env.BASE ?? 'http://localhost:5173/';
const query = process.env.QUERY ?? 'q=high&speed=2';
const all = !!process.env.ALL;
const motion = !!process.env.MOTION;
const noShots = !!process.env.NOSHOTS;
mkdirSync(out, { recursive: true });


/** Moments worth a picture: the start of a line (as shown on screen) -> file name. */
const MOMENTS = [
  ['Flug 303, Sitz 15C', '02-boarding'],
  ['ICH! Da bist du ja!', '04-reunion'],
  ['It rolled over a door sill.', '05-vtgm'],
  ['Dieser Sitz ist für jemanden gebaut', '06-seat-first'],
  ['V-TGM! Das waren meine Knie!', '07-seat-recline'],
  ['So. Meine Beine wohnen jetzt im Gang.', '08-seat-third'],
  ['Ich liebe Fliegen überhaupt nicht.', '09-secret'],
  ['Auf der Dose steht', '10-tin'],
  ['Acht Stunden Flug, acht Tabletten.', '11-tablets'],
  ['Die Dose wanderte in meine Manteltasche.', '12-asleep'],
  ['Ich wollte nur kurz die Augen zumachen.', '13-night'],
  ['Verzeihung. Ihre Beine befinden sich im Verkehrsweg.', '14-trolley'],
  ['His eye is off.', '15-standby'],
  ['This morning he said he would show me the sea.', '16-sea'],
  ['I am reporting a death.', '17-report'],
  ['Er hatte mich gewarnt', '18-fell'],
  ['Damit sind Sie die Bordermittlung.', '19-appointed'],
  ['Die Flüssigkeit in seinem Tank', '21-tank'],
  ['Sein Kaffee steht noch auf dem Klapptisch.', '22-coffee'],
  ['Es regnet immer noch.', '23-window'],
  ['Somebody on this plane put something into his tank.', '25-case'],
  ['In meiner Manteltasche lag eine leere Dose', '26-pocket'],
];

const browser = await chromium.launch({
  executablePath: process.env.CHROME_PATH || undefined,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const page = await browser.newPage({ viewport: { width: +w, height: +h } });
const problems = [];
page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));

const shot = async (name) => { if (noShots) return; await page.screenshot({ path: `${out}/${name}.jpg`, type: 'jpeg', quality: 86 }); console.log(`  ${name}.jpg`); };
const state = () => page.evaluate(() => {
  const g = window.__game;
  return {
    control: g.control, scene: g.inScene, talk: g.dialogue.busy, choosing: g.dialogue.choosing, busy: g.busy,
    phase: g.progress.phase, ready: !!document.querySelector('.dlg.ready:not(.out)'), moving: g.cam.moving,
    overlay: !!document.querySelector('.overlay'), text: document.querySelector('.dlg:not(.out) .txt')?.textContent ?? '',
  };
});
const settle = (ms) => page.waitForTimeout(ms);

await page.goto(`${base}?${process.env.PHASE ? `phase=${process.env.PHASE}&` : ''}${query}`, { waitUntil: 'load' });
await page.waitForFunction(() => window.__ready === true, null, { timeout: 180000 });
if (!process.env.PHASE) {
  await page.evaluate(() => { localStorage.removeItem('todesfall-r3mi.progress.v1'); });
  await page.reload();
  await page.locator('.title .menu .btn').first().waitFor({ timeout: 180000 });
  await settle(2500);
  await shot('01-title');
  if (motion) await page.evaluate(installMotionProbe);
  await page.locator('.title .menu .btn').first().click();
} else if (motion) await page.evaluate(installMotionProbe);

let last = '', n = 0;
const used = new Set();
/** Clicks through lines until `done`; takes the pictures on the way. */
async function until(done, pick = 0) {
  for (;;) {
    const s = await state();
    if (done(s)) return s;
    if (s.text && s.text !== last && s.ready && !s.moving) {
      last = s.text;
      n++;
      const m = MOMENTS.find(([start]) => s.text.startsWith(start));
      if (m && !used.has(m[1])) { used.add(m[1]); await settle(350); await shot(m[1]); } else if (all) await shot(`all-${String(n).padStart(3, '0')}`);
    }
    if (s.choosing) await page.keyboard.press(String(pick + 1));
    else if (s.talk && s.ready && !s.moving) await page.keyboard.press('Enter');
    await settle(110);
  }
}
const use = async (label) => {
  await until((s) => s.control && !s.busy);
  await page.locator('.spot', { has: page.locator(`.lbl:text-is("${label}")`) }).click({ force: true });
  await settle(300);
  await until((s) => (s.control && !s.busy) || s.scene || s.phase === 'case');
};

const start = process.env.PHASE ?? 'board';
if (start === 'board') {
  await until((s) => s.control && s.phase === 'board');
  await settle(1500);
  await shot('03-aisle');
  await page.keyboard.down('d');
  await until((s) => s.scene || s.phase !== 'board');
  await page.keyboard.up('d');
}
await until((s) => s.phase === 'investigate' && s.control, 1);
await settle(1800);
await shot('20-investigation');
for (const label of ['Tank', 'Kaffee', 'Fenster', 'R-3MI', 'Reisetasche', 'Anschnallzeichen', 'Bildschirm']) await use(label);
await page.locator('.hud button', { hasText: 'Fallakte' }).click();
await settle(500);
await shot('24-casefile');
await page.locator('.file footer .btn').click();
await use('V-TGM');
await until((s) => s.phase === 'done' && s.overlay);
await settle(600);
await shot('27-end');
if (motion) {
  const probe = await page.evaluate(() => window.__motion);
  // one line per place: the same pop on consecutive steps, or on every loop of a clip, counts once
  const groups = new Map();
  for (const h of probe.hits) {
    const key = `${h.who} ${h.what} | ${h.clip}${h.over ? ' + ' + h.over : ''} | ${h.phase} | ${h.line}`;
    const e = groups.get(key) ?? { n: 0, max: 0, at: h.at };
    e.n++;
    if (h.deg > e.max) { e.max = h.deg; e.at = h.at; }
    groups.set(key, e);
  }
  console.log(`motion: ${probe.steps} actor steps measured, ${probe.hits.length} jumps in ${groups.size} places`);
  for (const [key, e] of [...groups].sort((a, b) => b[1].max - a[1].max)) console.log(`  ${String(e.max).padStart(3)}° x${String(e.n).padEnd(3)} ${key} (clip time ${e.at})`);
}
console.log(problems.length ? `problems:\n${problems.join('\n')}` : 'no errors');
await browser.close();
