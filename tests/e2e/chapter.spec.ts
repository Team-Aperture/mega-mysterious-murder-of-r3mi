import { expect, test } from '@playwright/test';
import { installMotionProbe, type MotionHit } from '../../scripts/motion-probe.mjs';
import { openGame, state, until, use, watchErrors } from './helpers';

/**
 * Kapitel 0 from the title screen to the end screen, twice: once watching every scene (clicking
 * through every line and answering every choice), once skipping every scene. Both must arrive
 * at the same places.
 */
test.describe.configure({ timeout: 900_000 });

async function play(page: import('@playwright/test').Page, skip: boolean, pick: number): Promise<void> {
  await page.locator('.title .menu .btn').first().click();
  // boarding: the scene at the door, then walk to row 12
  await until(page, 'control at the door', (s) => s.control, { skip, pick });
  expect((await state(page)).phase).toBe('board');
  await use(page, 'Kaffeemaschine');
  await use(page, 'Fenster');
  // walk right until the reunion starts
  await page.keyboard.down('d');
  await until(page, 'reunion', (s) => s.scene || s.phase !== 'board', { limit: 120_000 });
  await page.keyboard.up('d');
  // reunion, seat, secret, lights out, report, appointment
  await until(page, 'investigation', (s) => s.phase === 'investigate' && s.control, { skip, pick });
  // too early for V-TGM
  await use(page, 'V-TGM');
  expect((await state(page)).phase).toBe('investigate');
  for (const label of ['Tank', 'Kaffee', 'Fenster', 'R-3MI', 'Reisetasche', 'Anschnallzeichen', 'Bildschirm', 'T-R0LL1']) await use(page, label);
  // the coat pocket
  await page.locator('.hud button', { hasText: 'Manteltasche' }).click();
  await until(page, 'pocket', (s) => s.control && !s.busy);
  let s = await state(page);
  expect(s.findings).toBe(4);
  expect(s.oddities).toBe(4);
  // the case file lists them
  await page.locator('.hud button', { hasText: 'Fallakte' }).click();
  await expect(page.locator('.file .entry')).toHaveCount(4);
  await page.locator('.file .tab').nth(1).click();
  await expect(page.locator('.file .entry')).toHaveCount(4);
  await page.locator('.file footer .btn').click();
  // report to V-TGM: the closing scene
  await use(page, 'V-TGM');
  await until(page, 'the end', (st) => st.phase === 'done' && st.overlay, { skip, pick });
  await expect(page.locator('.panel h2')).toHaveText('Ende von Kapitel 0');
  s = await state(page);
  expect(s.phase).toBe('done');
}

test('the chapter, every line watched', async ({ page }) => {
  const errors = watchErrors(page);
  await openGame(page);
  // every simulated step of every character is measured on the way: no joint may jump
  await page.evaluate(installMotionProbe);
  await play(page, false, 1);
  expect(errors).toEqual([]);
  const motion = await page.evaluate(() => (window as unknown as { __motion: { steps: number; hits: MotionHit[] } }).__motion);
  expect(motion.steps).toBeGreaterThan(20_000);
  // A quick gesture turns a limb by 20 to 30 degrees in a step. An elbow that flips, or a hand
  // whose goal changes its frame of reference in the middle of a fade, turns it by 60 to 150.
  const worst = motion.hits.filter((h) => h.what !== 'body turn').sort((p, q) => q.deg - p.deg).slice(0, 5);
  expect(worst.filter((h) => h.deg > 45), `joints that jumped: ${JSON.stringify(worst)}`).toEqual([]);
});

test('the chapter, every scene skipped', async ({ page }) => {
  const errors = watchErrors(page);
  await openGame(page);
  await play(page, true, 0);
  expect(errors).toEqual([]);
});
