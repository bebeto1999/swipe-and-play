import { readFileSync } from 'node:fs';
import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

// Step 42: the live smoke test (`npm run e2e:live`), NOT part of `npm test`: the deployed sites of
// infra/deploy.json on the reference phone (Pixel 7), over the network, the Supabase dev project included.
// No dev server is started. One worker: it is a handful of checks against real hosts, not a load test.
const ROOT = path.resolve(__dirname, '../..');

interface DeployConfig {
  web: { origin: string };
  games: { origin: string };
}

const deploy = JSON.parse(readFileSync(path.join(ROOT, 'infra', 'deploy.json'), 'utf8')) as DeployConfig;
export const LIVE_WEB_ORIGIN = deploy.web.origin;
export const LIVE_GAMES_ORIGIN = deploy.games.origin;

/**
 * Step 28: the media bucket's public base the deploy built in (`VITE_MEDIA_BASE` of apps/web/.env.local,
 * the file `npm run deploy` reads; a public address, but kept out of committed files like the rest of
 * that env). Empty when unset: the media checks then fail and say so.
 */
function mediaBase(): string {
  try {
    const line = readFileSync(path.join(ROOT, 'apps', 'web', '.env.local'), 'utf8')
      .split(/\r?\n/)
      .find((l) => /^\s*(export\s+)?VITE_MEDIA_BASE\s*=/.test(l));
    return (line?.slice(line.indexOf('=') + 1).trim().replace(/^(['"])(.*)\1$/, '$2') ?? '').replace(/\/+$/, '');
  } catch {
    return '';
  }
}
export const LIVE_MEDIA_BASE = mediaBase();

export default defineConfig({
  testDir: path.join(__dirname, 'live'),
  testMatch: /.*\.live\.ts$/,
  timeout: 120_000,
  expect: { timeout: 15_000 },
  workers: 1,
  retries: 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: path.join(ROOT, 'playwright-report', 'live') }]],
  outputDir: path.join(ROOT, 'test-results', 'live'),
  use: {
    baseURL: LIVE_WEB_ORIGIN,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [{ name: 'phone', use: { ...devices['Pixel 7'] } }],
});
