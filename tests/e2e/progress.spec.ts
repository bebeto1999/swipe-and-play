import { expect, test, type Page } from '@playwright/test';
import { tap, type Point } from './helpers/gestures';
import { GAMES_ORIGIN, WEB_ORIGIN } from './playwright.config';

// v2.0 step 21 (`e2progr`): the progression stickers on the game origin's player. A deck that wears them keeps the player's
// progress on that origin's storage (`sap:progress:<deck id>`): a run of play starts from it (Levels: on the level reached;
// Unlocks: the things whose best or level was reached; Best run: under the score) and its game over writes it. The test deck
// `fixtures/progress/coin-levels.json` wins card one at once (its coin lies under the frog) and loses card two idle.
// `STEP21_SHOTS=<dir>` saves the screens (`step21-<name>.png`). Proofs read `__sapRuntime()` and the storage, never a clock.

type Snapshot = Record<string, number | boolean | string>;
declare global {
  interface Window {
    __sapRuntime?: () => Snapshot;
  }
}

const runtime = (page: Page): Promise<Snapshot> => page.evaluate(() => window.__sapRuntime?.() ?? {});
const SHOTS = process.env.STEP21_SHOTS;
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/step21-${name}.png` });
};
const KEY = 'sap:progress:progress-coin-levels';

async function centre(page: Page): Promise<Point> {
  const b = await page.getByTestId('stage').boundingBox();
  if (!b) throw new Error('the stage has no box');
  return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
}

test('levels, unlocks and a best run: a run goes on from the level reached, with what it unlocked', async ({ page }) => {
  await page.goto(`${GAMES_ORIGIN}/play/?game=${encodeURIComponent('/dev/decks/progress/coin-levels.json')}&mode=play&debug=1`);
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  await page.evaluate((key) => localStorage.removeItem(key), KEY);
  await page.reload();
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  // The first run: level 1, nothing kept yet, the star and the gem still waiting.
  expect(await runtime(page)).toMatchObject({ progress: true, progressRuns: 0, best: -1, locked: 'star,gem' });
  await expect.poll(async () => (await runtime(page)).cardIndex).toBe(1);
  await expect(page.locator('body')).toHaveAttribute('data-state', 'over', { timeout: 10_000 });
  const kept = await page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? 'null') as Record<string, unknown> | null, KEY);
  expect(kept).toMatchObject({ v: 1, bests: { coins: 1 }, top: 1, furthest: 1, level: 1, runs: 1 });
  await page.waitForTimeout(400);
  await shot(page, 'progress-unlock');
  // A tap on the result plays again (the page has no host): from level 2, with the star and the gem in.
  await tap(page, await centre(page));
  await expect.poll(async () => (await runtime(page)).progressRuns).toBe(1);
  expect(await runtime(page)).toMatchObject({ level: 1, best: 1, locked: '', cardIndex: 1, card: 'two' });
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  await page.waitForTimeout(300);
  await shot(page, 'progress-level');
});

test('a daily game: the day on its start and the day’s best under the score', async ({ page }) => {
  // The gated catalog's Glow Road (best run on its metres) from the dev web server, on a fixed day.
  const url = `${GAMES_ORIGIN}/play/?game=${encodeURIComponent(`${WEB_ORIGIN}/catalog/v2/glow-road.json`)}&mode=play&debug=1&day=2026-11-27`;
  await page.goto(url);
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  await page.evaluate(() => localStorage.setItem('sap:progress:glow-road', JSON.stringify({ v: 1, bests: { metres: 42 }, top: 42, furthest: 0, level: 0, runs: 3, day: '2026-11-27' })));
  await page.reload();
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  await expect.poll(async () => (await runtime(page)).packArt).toBe('ready');
  expect(await runtime(page)).toMatchObject({ day: '2026-11-27', best: 42, progressRuns: 3 });
  await shot(page, 'progress-daily');
  // Another day: the day's best starts again.
  await page.goto(url.replace('2026-11-27', '2026-11-28'));
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  expect(await runtime(page)).toMatchObject({ day: '2026-11-28', best: -1 });
});

test('a deck without a progression sticker keeps nothing', async ({ page }) => {
  await page.goto(`${GAMES_ORIGIN}/play/?game=${encodeURIComponent('/dev/decks/run-hop.json')}&mode=play&debug=1`);
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  expect((await runtime(page)).progress).toBe(false);
  expect(await page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('sap:progress:')))).toEqual([]);
});
