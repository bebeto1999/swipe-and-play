import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

// End-to-end tests run on a phone viewport (Pixel 7, touch on) against the two dev origins.
// `npm run e2e` starts both servers itself; a server already running on its port is reused.
const ROOT = path.resolve(__dirname, '../..');
// Part 6 (2026-12-10): another pair of ports, for a second set of dev servers while the usual ones run elsewhere (an
// agent's, beside the owner's): `E2E_WEB_PORT` and `E2E_GAMES_PORT`. Start those servers first (the web one with
// VITE_GAMES_ORIGIN, the games one with VITE_HOST_ORIGINS naming the other, both with VITE_SUPABASE_OFF and VITE_MEDIA_OFF):
// a server already on its port is reused, and the commands below only ever start 5173 and 5174.
export const WEB_ORIGIN = `http://localhost:${process.env.E2E_WEB_PORT ?? '5173'}`;
export const GAMES_ORIGIN = `http://localhost:${process.env.E2E_GAMES_PORT ?? '5174'}`;

export default defineConfig({
  testDir: __dirname,
  testMatch: /.*\.spec\.ts$/,
  timeout: 30_000,
  expect: { timeout: 5_000 },
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 2 : 0,
  // Every page runs a canvas game at 60 fps on the CPU and, since step 11, holds a second frame:
  // more than four workers on this PC starve the finger gestures (a 40 ms tap arrives as a hold).
  workers: process.env.CI ? 2 : 4,
  reporter: [['list'], ['html', { open: 'never', outputFolder: path.join(ROOT, 'playwright-report') }]],
  outputDir: path.join(ROOT, 'test-results'),
  use: {
    baseURL: WEB_ORIGIN,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [{ name: 'phone', use: { ...devices['Pixel 7'] } }],
  webServer: [
    {
      command: 'npm run dev -w @sap/web',
      url: WEB_ORIGIN,
      cwd: ROOT,
      reuseExistingServer: !process.env.CI,
      // Step 23: hermetic, no Supabase; step 28: no media from R2 (a reused `npm run dev` server is kept off by navigator.webdriver).
      env: { VITE_SUPABASE_OFF: '1', VITE_MEDIA_OFF: '1' },
      timeout: 60_000,
    },
    {
      command: 'npm run dev -w @sap/games',
      url: GAMES_ORIGIN,
      cwd: ROOT,
      reuseExistingServer: !process.env.CI,
      // Step 23: hermetic, no Supabase; step 28: no media from R2 (a reused `npm run dev` server is kept off by navigator.webdriver).
      env: { VITE_SUPABASE_OFF: '1', VITE_MEDIA_OFF: '1' },
      timeout: 60_000,
    },
  ],
});
