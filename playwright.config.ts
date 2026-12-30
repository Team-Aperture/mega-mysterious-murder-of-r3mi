import { defineConfig, devices } from '@playwright/test';

/**
 * End-to-end tests (headless Chromium with software WebGL). They drive the real game:
 *   npm run test:e2e                    all projects (desktop + phone landscape)
 *   npx playwright test --project=desktop
 * They run against a production build served by `vite preview` on :4173 (built first; an
 * already running preview is reused), not the dev server.
 * Software rendering is slow, so the tests ask for the low quality tier, a faster game clock
 * and fewer rendered frames (?q=low&speed=…&every=…); the simulation itself is the same.
 * CHROME_PATH: a Chromium to use instead of the one Playwright downloads.
 * The 2D prototype has its own suite: npm run test:e2e:classic
 */
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 90_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: process.env.BASE ?? 'http://localhost:4173/',
    launchOptions: {
      executablePath: process.env.CHROME_PATH || undefined,
      args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'],
    },
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1280, height: 720 } } },
    // dpr 1 keeps software rendering fast enough; layout and touch input are what this project checks
    { name: 'phone', use: { ...devices['Pixel 7 landscape'], deviceScaleFactor: 1 }, testIgnore: [/viewer\.spec/] },
  ],
  webServer: {
    command: 'npx vite build && npx vite preview --port 4173 --strictPort --host 127.0.0.1',
    url: 'http://localhost:4173/',
    reuseExistingServer: true,
    timeout: 240_000,
  },
});
