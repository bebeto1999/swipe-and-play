import { expect, test, type Page } from '@playwright/test';
import { GAMES_ORIGIN } from './playwright.config';

// The engine player page on the game origin: it loads a game JSON, says `sap:ready` over the
// bridge, obeys mode / pause / resume / restart, and reports a broken game with its issues.
// Opened top-level, the page is its own host (window.parent === window), so its messages
// arrive on the page itself and can be read back.

type Seen = { type: string; at: number; [key: string]: unknown };
declare global {
  interface Window {
    __sap: Seen[];
  }
}

async function recordMessages(page: Page) {
  await page.addInitScript(() => {
    window.__sap = [];
    window.addEventListener('message', (event) => {
      const data = event.data as { type?: unknown };
      if (typeof data?.type === 'string' && data.type.startsWith('sap:')) {
        window.__sap.push({ ...(event.data as Record<string, unknown>), type: data.type, at: performance.now() });
      }
    });
  });
}

const messages = (page: Page) => page.evaluate(() => window.__sap);
const playUrl = (game: string, extra = '') => `${GAMES_ORIGIN}/play/?game=${encodeURIComponent(game)}${extra}`;

test('the player says ready quickly for each dev game', async ({ page }) => {
  await recordMessages(page);
  // First visit warms the dev server's transforms; the measured visit is the second one.
  await page.goto(playUrl('/dev/tap-timing.json'));
  await expect(page.getByTestId('status')).toHaveText('ready');
  for (const id of ['tap-timing', 'runner', 'flick']) {
    await page.goto(playUrl(`/dev/${id}.json`));
    await expect(page.getByTestId('status')).toHaveText('ready');
    const seen = await messages(page);
    const ready = seen.find((m) => m.type === 'sap:ready');
    expect(ready, `${id} sends sap:ready`).toBeDefined();
    expect(ready?.needsVerticalInput).toBe(false);
    test.info().annotations.push({ type: `time-to-ready-ms-${id}`, description: String(Math.round(ready?.at ?? -1)) });
    expect(ready?.at ?? Infinity, `${id} ready in under 1 s warm`).toBeLessThan(1000);
    await expect(page).toHaveTitle(/Dev .* · Swipe And Play/);
  }
});

test('the bridge drives mode, pause, resume and restart', async ({ page }) => {
  await recordMessages(page);
  await page.goto(playUrl('/dev/runner.json'));
  await expect(page.getByTestId('status')).toHaveText('ready');
  const post = (message: Record<string, unknown>) => page.evaluate((m) => window.postMessage(m, window.location.origin), message);

  await post({ type: 'sap:mode', mode: 'play' });
  await expect(page.getByTestId('status')).toHaveText('playing');
  await post({ type: 'sap:pause' });
  await expect(page.getByTestId('status')).toHaveText('paused');
  await post({ type: 'sap:resume' });
  await expect(page.getByTestId('status')).toHaveText('playing');
  await post({ type: 'sap:restart' });
  await expect(page.getByTestId('status')).toHaveText('playing');

  // The runner keeps scoring distance; a score message shows up within a few seconds of play.
  await expect.poll(async () => (await messages(page)).some((m) => m.type === 'sap:score'), { timeout: 10_000 }).toBe(true);
  const stage = page.getByTestId('stage');
  await expect(stage).toHaveCSS('touch-action', 'pan-y pinch-zoom');
});

test('a preview plays itself without a host', async ({ page }) => {
  await recordMessages(page);
  await page.goto(playUrl('/dev/flick.json', '&mode=preview'));
  await expect(page.getByTestId('status')).toHaveText('playing');
  await page.waitForTimeout(1500);
  await expect(page.getByTestId('status')).toHaveText('playing');
  const seen = await messages(page);
  expect(seen.filter((m) => m.type === 'sap:over')).toHaveLength(0);
});

test('a broken game is refused with its issues named', async ({ page }) => {
  await recordMessages(page);
  await page.goto(playUrl('/dev/broken.json'));
  await expect(page.getByTestId('status')).toHaveText('error');
  const alert = page.getByRole('alert');
  await expect(alert).toContainText('assets.hero');
  await expect(alert).toContainText('params.bpm');
  const seen = await messages(page);
  const error = seen.find((m) => m.type === 'sap:event' && m.name === 'load-error');
  expect(error).toBeDefined();
  expect(seen.some((m) => m.type === 'sap:ready')).toBe(false);
});

test('a missing game URL explains itself', async ({ page }) => {
  await page.goto(`${GAMES_ORIGIN}/play/`);
  await expect(page.getByRole('alert')).toContainText('No game given');
});
