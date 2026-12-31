// Steps one character through a list of clips (with their cross-fades) and prints, per clip, the
// fastest turn of each limb in one simulated step and the top speed of the hand or foot.
// Anything above about 15 degrees a step deserves a look; an IK flip shows as 40 and more.
//   node scripts/clips.mjs r3mi "sitTin:0.6,tabletUp:1.33:0.25,tablet:2:0.06" 1
//   arguments: character, "clip:seconds[:fade],…", 1 = seated
// Needs the dev server (npm run dev). CHROME_PATH: a Chromium to use.
import { chromium } from '@playwright/test';
const [, , who = 'r3mi', seq = 'idle:1', seat = '1'] = process.argv;
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 400, height: 300 } });
p.on('pageerror', (e) => console.log('ERR', e.message));
await p.goto(`http://localhost:5173/?dev=model&c=${who}&q=low&t=0${seat === '1' ? '&seat=1' : ''}`);
await p.waitForFunction(() => window.__ready === true, null, { timeout: 120000 });
const out = await p.evaluate(({ seq }) => {
  const a = window.__viewer.actors[0];
  const V3 = a.root.position.constructor;
  const DEG = 180 / Math.PI;
  const ang = (u, v) => Math.acos(Math.max(-1, Math.min(1, u.dot(v) / (u.length() * v.length())))) * DEG;
  const bones = (n) => (a.rig.has(n) ? a.rig.bone(n) : null);
  const limbs = ['armL', 'armR', 'legL', 'legR'].map((n) => { const s = n.slice(-1); const k = n.startsWith('arm') ? ['arm', 'fore', 'hand'] : ['leg', 'shin', 'foot']; return { n, up: bones(k[0] + s), lo: bones(k[1] + s), end: bones(k[2] + s) }; }).filter((l) => l.up && l.lo && l.end);
  const snap = () => { a.root.updateMatrixWorld(true); return limbs.map((l) => { const s = l.up.getWorldPosition(new V3()), e = l.lo.getWorldPosition(new V3()), w = l.end.getWorldPosition(new V3()); return { up: e.clone().sub(s), lo: w.clone().sub(e), hand: w }; }); };
  const rows = [];
  let prev = null, t = 0;
  for (const part of seq.split(',')) {
    const [clip, dur, fade] = part.split(':');
    void a.play(clip, { fade: fade === undefined ? 0 : +fade });
    const steps = Math.round(+dur * 60);
    const max = {};
    for (let i = 0; i < steps; i++) {
      a.update(1 / 60); t += 1 / 60;
      const cur = snap();
      if (prev) cur.forEach((c, j) => {
        const u = ang(c.up, prev[j].up), l = ang(c.lo, prev[j].lo), v = c.hand.distanceTo(prev[j].hand) * 60;
        const m = max[limbs[j].n] ??= { up: 0, lo: 0, v: 0, at: 0 };
        if (u > m.up) { m.up = u; m.at = +(i / 60).toFixed(2); } if (l > m.lo) m.lo = l; if (v > m.v) m.v = v;
      });
      prev = cur;
    }
    rows.push(`${clip.padEnd(10)} ` + Object.entries(max).map(([n, m]) => `${n}: upper ${m.up.toFixed(1)}° lower ${m.lo.toFixed(1)}° hand ${m.v.toFixed(1)} m/s (at ${m.at}s)`).join(' | '));
  }
  return rows;
}, { seq });
console.log(out.join('\n'));
await b.close();
