import { expect, test } from '@playwright/test';
import { watchErrors } from './helpers';

/** The Figurenlabor and the two developer viewers come up without errors. */
test('Figurenlabor: every character and a clip of each', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./?lab&q=low');
  await page.waitForFunction(() => (window as unknown as { __ready?: boolean }).__ready === true, null, { timeout: 90_000 });
  const who = page.locator('.lab select').nth(0);
  const clips = page.locator('.lab select').nth(1);
  for (const id of ['r3mi', 'vtgm', 'ich', 'troll']) {
    await who.selectOption(id);
    const options = await clips.locator('option').allTextContents();
    expect(options.length, id).toBeGreaterThan(0);
    expect(options, id).toContain('idle');
    // play the last clip in the list for a moment, then scrub it
    await clips.selectOption(options[options.length - 1]);
    await page.waitForTimeout(400);
    await page.locator('.lab input[type=range]').first().fill('0.2');
    await page.waitForTimeout(200);
  }
  await expect(page).toHaveURL(/lab&c=troll/);
  expect(errors).toEqual([]);
});

test('model viewer and cabin viewer render a deterministic frame', async ({ page }) => {
  const errors = watchErrors(page);
  for (const q of ['?dev=model&c=r3mi&clip=sleep&t=1&q=low', '?dev=set&light=night&q=low']) {
    await page.goto(`./${q}`);
    await page.waitForFunction(() => (window as unknown as { __ready?: boolean }).__ready === true, null, { timeout: 90_000 });
  }
  expect(errors).toEqual([]);
});

test('the start page', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('./?q=low');
  // the title screen of the game (not a redirect to the prototype)
  await expect(page.locator('.title img.logo')).toBeVisible({ timeout: 90_000 });
  await expect(page).not.toHaveURL(/classic/);
  expect(errors).toEqual([]);
});
