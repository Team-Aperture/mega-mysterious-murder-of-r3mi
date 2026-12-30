import { expect, type Page } from '@playwright/test';

export const PROGRESS_KEY = 'todesfall-r3mi.progress.v1';
export const SETTINGS_KEY = 'todesfall-r3mi.settings.v1';

export interface GameState {
  control: boolean; scene: boolean; talk: boolean; choices: boolean; busy: boolean; overlay: boolean;
  x: number; phase: string; findings: number; oddities: number; skip: boolean;
}

/** Collects page errors and console errors; assert on it at the end of a test. */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`console: ${m.text()}`); });
  return errors;
}

/** Opens the game with a clean save and returns once the title screen shows. */
export async function openGame(page: Page, query = 'q=low&speed=5&every=3', save: unknown = null): Promise<void> {
  await page.goto(`./?next&${query}`);
  await page.evaluate(([pk, sk, s]) => {
    localStorage.removeItem(pk as string);
    localStorage.removeItem(sk as string);
    if (s) localStorage.setItem(pk as string, JSON.stringify(s));
  }, [PROGRESS_KEY, SETTINGS_KEY, save] as const);
  await page.reload();
  await expect(page.locator('.title .menu .btn').first()).toBeVisible({ timeout: 90_000 });
}

export async function state(page: Page): Promise<GameState> {
  return page.evaluate(() => {
    const g = (window as unknown as { __game: any }).__game;
    return {
      control: g.control, scene: g.inScene, talk: g.dialogue.busy, choices: g.dialogue.choosing, busy: g.busy,
      overlay: !!document.querySelector('.overlay'), x: Math.round(g.cast.ich.x * 100) / 100, phase: g.progress.phase,
      findings: g.progress.findings.length, oddities: g.progress.oddities.length, skip: !!document.querySelector('.skip.on'),
    };
  });
}

/** Taps or clicks (touch-aware). */
export async function tap(page: Page, x: number, y: number): Promise<void> {
  const touch = await page.evaluate(() => matchMedia('(pointer: coarse)').matches);
  if (touch) await page.touchscreen.tap(x, y); else await page.mouse.click(x, y);
}

/**
 * Plays until `done` holds: continues dialogue, answers choices with `pick` (or skips scenes
 * when asked). Waits on game state, not on fixed timings, so it also works on slow rendering.
 */
export async function until(page: Page, label: string, done: (s: GameState) => boolean, o: { skip?: boolean; pick?: number; limit?: number } = {}): Promise<GameState> {
  const vp = page.viewportSize()!;
  const end = Date.now() + (o.limit ?? 300_000);
  let last: GameState | null = null;
  while (Date.now() < end) {
    const s = last = await state(page);
    if (done(s)) return s;
    if (o.skip && s.scene && s.skip) await page.locator('.skip.on').click().catch(() => {});
    else if (s.choices) await page.locator('.choices .choice').nth(o.pick ?? 0).click().catch(() => {});
    else if (s.talk) await tap(page, vp.width / 2, vp.height * 0.3);
    await page.waitForTimeout(120);
  }
  throw new Error(`timed out waiting for: ${label}; last state ${JSON.stringify(last)}`);
}

/** Uses a hotspot by its label and plays through what it says. */
export async function use(page: Page, label: string): Promise<void> {
  await until(page, `control before ${label}`, (s) => s.control && !s.busy);
  const spot = page.locator('.spot', { has: page.locator(`.lbl:text-is("${label}")`) });
  await expect(spot, label).toBeVisible({ timeout: 20_000 });
  await spot.click({ force: true });
  await page.waitForTimeout(200);
  await until(page, `after ${label}`, (s) => (s.control && !s.busy) || s.scene || s.phase === 'case');
}
