// Usage: node scripts/shot.mjs <url-query> <out.png> [width] [height]
// Renders one page of the running dev/preview server in headless Chromium (software WebGL)
// and saves a PNG. Waits for window.__ready. Env: BASE, DPR, WAIT (ms after ready),
// CHROME_PATH (a Chromium to use instead of the one Playwright downloads).
import { chromium } from '@playwright/test';
const [, , query = '', out = 'shot.png', w = '1280', h = '720'] = process.argv;
const base = process.env.BASE ?? 'http://localhost:5173/';
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: Number(process.env.DPR ?? 1) });
const logs = [];
page.on('console', (m) => { if (m.type() !== 'debug' && !/\[vite\]/.test(m.text())) logs.push(`${m.type()}: ${m.text()}`); });
page.on('pageerror', (e) => logs.push(`pageerror: ${e.message}`));
await page.goto(base + query, { waitUntil: 'load' });
await page.waitForFunction(() => window.__ready === true, null, { timeout: Number(process.env.TIMEOUT ?? 90000) }).catch(() => logs.push('timeout waiting for __ready'));
await page.waitForTimeout(Number(process.env.WAIT ?? 150));
await page.screenshot({ path: out });
if (logs.length) console.log(logs.join('\n'));
await browser.close();
