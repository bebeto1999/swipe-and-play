import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { tap } from './helpers/gestures';
import { tapToPlay } from './helpers/card';
import { handOrder } from './helpers/order';
import { skipTaste } from './helpers/taste';
import { VARIANT_KEY } from './helpers/variant';
import { skipWelcome } from './helpers/welcome';
import { livePreviews } from './helpers/clips';

// The swipe-versus-grid test (step 18), on a phone. `?variant=grid` puts the guest on the grid arm:
// after the welcome, a portal-style grid of posters over the same order as the feed; a tap opens the
// game full screen in the same card and GameHost; Back to the grid, Escape and the browser's Back
// return to the grid where it was. `?variant=swipe` puts the guest on the feed. The arm sticks for
// the guest and is logged once per app open. `/?results=1` reads the device's queue and shows a row
// per arm; Export gives the summary as JSON. Nothing waits on a game's pacing: a run is proved by its
// `play-start` event and the card's phase leaving preview (playing, or over when the game already
// ended), and its one exit may be `back` or `over`, whichever came first.

type SeenEvent = { name: string; game?: string; session: string; data: Record<string, unknown> };
type Hook = { recent(): SeenEvent[]; queued(): Promise<SeenEvent[]> };
const READY_BUDGET_MS = 10_000;
const CATALOG = path.resolve(__dirname, '../../apps/web/public/catalog/index.json');
const games = (JSON.parse(readFileSync(CATALOG, 'utf8')) as { games: { id: string; title: string }[] }).games;
const first = games[0];
if (!first) throw new Error('the catalog is empty');

const tracked = (page: Page) => page.evaluate(() => (window as unknown as { __sapEvents?: Hook }).__sapEvents?.recent() ?? []);
const named = async (page: Page, name: string) => (await tracked(page)).filter((e) => e.name === name);
/**
 * The events on the device's queue (IndexedDB), what `/?results=1` reads. `recent()` holds an event the
 * moment it is tracked; its write to the queue follows the writes before it, so a page left at once
 * (a `goto`) can unload before that write starts and the event never reaches the queue.
 */
const stored = async (page: Page, name: string) =>
  (await page.evaluate(() => (window as unknown as { __sapEvents?: Hook }).__sapEvents?.queued() ?? Promise.resolve([]))).filter((e) => e.name === name);
const grid = (page: Page) => page.getByTestId('grid');
const player = (page: Page) => page.getByTestId('grid-player');

/** Nothing flushes on its own: the queue keeps every event for the results page (dev only). */
async function holdEvents(page: Page) {
  await page.addInitScript(() => {
    (window as unknown as { __sapEventsHold?: boolean }).__sapEventsHold = true;
  });
}

async function centreOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('no box');
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}

/** Taps the tile at `index` with a finger and waits for its game to be ready in the player (in preview: the live game, or its clip with the frame held). */
async function openTile(page: Page, index: number) {
  const tile = grid(page).getByTestId('tile').nth(index);
  await tile.scrollIntoViewIfNeeded();
  await tap(page, await centreOf(tile));
  await expect(player(page)).toBeVisible();
  await expect(player(page).getByTestId('game-card')).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
}

/** Taps the open card's screen (v2.0 step 10+: no Play pill): the run starts (proved by its event and the card leaving preview). */
async function playOpen(page: Page, gameId: string) {
  await tapToPlay(page, player(page).getByTestId('game-card'));
  await expect(player(page).getByTestId('game-card')).toHaveAttribute('data-phase', /^(playing|over)$/);
  await expect.poll(async () => (await named(page, 'play-start')).filter((e) => e.game === gameId).length).toBe(1);
}

test('?variant=grid shows the grid after the welcome; a tile plays its game in the host; Back to the grid returns', async ({ page }) => {
  await handOrder(page); // the tiles in the catalog's hand order; the parameter decides the arm
  await skipTaste(page); // step 20: answered (skipped), so Play as guest lands on the home
  await page.goto('/?variant=grid');
  await expect(page.getByTestId('welcome')).toBeVisible();
  await page.getByRole('button', { name: 'Play as guest' }).click();
  await expect(grid(page)).toBeVisible();
  await expect(page.getByTestId('shell')).toHaveAttribute('data-arm', 'grid');
  await expect(page.getByTestId('feed')).toHaveCount(0);
  await expect(grid(page).getByTestId('tile')).toHaveCount(games.length);
  expect(await page.locator('li[data-game]').evaluateAll((items) => items.map((li) => (li as HTMLElement).dataset.game))).toEqual(games.map((g) => g.id));
  await expect(page.locator('iframe'), 'tiles are pictures: no game runs on the grid').toHaveCount(0);
  await expect.poll(async () => (await named(page, 'impression')).length, 'the tiles in view are impressions').toBeGreaterThanOrEqual(2);
  const impressions = await named(page, 'impression');
  expect(impressions[0]).toMatchObject({ game: first.id, data: { position: 0 } });

  await openTile(page, 0);
  await expect(page.locator('iframe'), 'one game at a time').toHaveCount(1);
  await expect(player(page).getByRole('heading', { level: 2 })).toHaveText(first.title);
  await playOpen(page, first.id);

  // v1.1 step 1: the opened game owns the screen (no top bar) and its Back icon fades with the chrome in
  // play: mid-run the phone's back returns to the grid; the bar comes back with it.
  await expect(page.getByRole('banner')).toHaveCount(0);
  await page.goBack();
  await expect(player(page)).toHaveCount(0);
  await expect(grid(page)).toBeVisible();
  await expect(page.getByRole('banner')).toBeVisible();
  await expect(page.locator('iframe')).toHaveCount(0);
  expect(new URL(page.url()).searchParams.get('variant'), 'still the app, on the grid’s page').toBe('grid');
  await expect.poll(async () => (await named(page, 'play-exit')).filter((e) => e.game === first.id).length, 'one exit for the run').toBe(1);
  const exit = (await named(page, 'play-exit'))[0];
  expect(['back', 'over'], 'left mid-run, or after the game ended on its own').toContain(exit?.data.reason);
  expect(await named(page, 'skip'), 'nothing is swiped past on the grid').toHaveLength(0);
});

test('Escape and the browser’s Back return to the grid where it was, focus on the tile', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('/?variant=grid');
  await expect(grid(page)).toBeVisible();
  const tile = grid(page).getByTestId('tile').nth(6);
  await tile.scrollIntoViewIfNeeded();
  const scrolled = await grid(page).evaluate((el) => el.scrollTop);
  expect(scrolled, 'the grid scrolled to the seventh tile').toBeGreaterThan(0);
  await openTile(page, 6);
  await page.keyboard.press('Escape');
  await expect(player(page)).toHaveCount(0);
  expect(await grid(page).evaluate((el) => el.scrollTop)).toBe(scrolled);
  await expect(tile).toBeFocused();

  await openTile(page, 6);
  const at = page.url();
  await page.goBack();
  await expect(player(page)).toHaveCount(0);
  await expect(grid(page)).toBeVisible();
  expect(page.url(), 'still the app').toBe(at);
});

test('?variant=swipe shows the feed; the arm is logged once per app open and sticks for the guest', async ({ page }) => {
  await skipTaste(page); // step 20: answered (skipped), so Play as guest lands on the home
  await holdEvents(page);
  await page.goto('/?variant=swipe');
  await page.getByRole('button', { name: 'Play as guest' }).click();
  await expect(page.getByTestId('feed')).toBeVisible();
  await expect(page.getByTestId('shell')).toHaveAttribute('data-arm', 'swipe');
  await expect(grid(page)).toHaveCount(0);
  const opened = await tracked(page);
  expect(opened.slice(0, 2).map((e) => e.name)).toEqual(['app-open', 'variant']);
  expect(opened[0]?.data).toMatchObject({ visit: 'first', arm: 'swipe' });
  expect(opened.filter((e) => e.name === 'variant').map((e) => e.data)).toEqual([{ arm: 'swipe', how: 'override' }]);
  expect(JSON.parse((await page.evaluate((key) => window.localStorage.getItem(key), VARIANT_KEY)) ?? '{}')).toEqual({ arm: 'swipe', how: 'override' });

  await page.goto('/?variant=grid');
  await expect(grid(page)).toBeVisible();
  await page.goto('/');
  await expect(grid(page), 'the override sticks without the parameter').toBeVisible();
  expect((await named(page, 'variant')).map((e) => e.data)).toEqual([{ arm: 'grid', how: 'override' }]);
});

test('the grid on a phone: two columns of tiles inside the screen, nothing sideways', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('/?variant=grid');
  const tiles = grid(page).getByTestId('tile');
  await expect(tiles.first()).toBeVisible();
  const a = await tiles.nth(0).boundingBox();
  const b = await tiles.nth(1).boundingBox();
  const c = await tiles.nth(2).boundingBox();
  const width = page.viewportSize()?.width ?? 0;
  expect(a && b && c).toBeTruthy();
  expect(Math.abs(a!.y - b!.y), 'the first two side by side').toBeLessThan(12);
  expect(c!.y, 'the third on the next row').toBeGreaterThan(a!.y + a!.height / 2);
  expect(a!.x).toBeGreaterThanOrEqual(0);
  expect(b!.x + b!.width).toBeLessThanOrEqual(width + 1);
  const sideways = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
  expect(sideways.scroll).toBeLessThanOrEqual(sideways.inner);
});

test('/?results=1 shows a row per arm after a short session in each; Export gives the summary as valid JSON', async ({ page }) => {
  test.setTimeout(60_000);
  await holdEvents(page);
  await handOrder(page);
  await skipWelcome(page);
  await livePreviews(page); // step 22: the feed's first card previews live, as the session below expects

  // A session on the feed: a tap plays the first card.
  await page.goto('/?variant=swipe');
  await expect(page.locator('[data-active="true"] [data-testid="game-host"]')).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  await tapToPlay(page, page.locator('[data-active="true"] [data-testid="game-card"]'));
  await expect.poll(async () => (await named(page, 'play-start')).length).toBe(1);
  await expect.poll(async () => (await stored(page, 'play-start')).length, 'the play on the queue before the page goes').toBe(1);

  // A session on the grid: the first tile, Play.
  await page.goto('/?variant=grid');
  await expect(grid(page)).toBeVisible();
  await openTile(page, 0);
  await playOpen(page, first.id);
  await expect.poll(async () => (await stored(page, 'play-start')).length, 'both plays on the queue before the page goes').toBe(2);

  await page.goto('/?results=1');
  const table = page.getByTestId('results-device');
  await expect(table.getByText('This phone: 2 sessions')).toBeVisible();
  for (const arm of ['swipe', 'grid']) {
    const row = table.locator(`tr[data-arm="${arm}"]`);
    await expect(row).toHaveAttribute('data-sessions', '1');
    await expect(row.locator('td').nth(1), 'with a play').toHaveText('1');
    await expect(row.locator('td').nth(2), 'a time to first play').toHaveText(/^\d+\.\d s$/);
  }

  await page.getByRole('button', { name: 'Export summary' }).click();
  const text = await page.getByTestId('results-export').inputValue();
  const summary = JSON.parse(text) as { kind: string; v: number; sessions: { arm: string; firstPlayS: number | null; games: number }[]; arms: { arm: string; sessions: number }[] };
  expect(summary).toMatchObject({ kind: 'swipe-and-play/swipe-vs-grid', v: 1 });
  expect(summary.sessions.map((s) => s.arm)).toEqual(['swipe', 'grid']);
  for (const session of summary.sessions) {
    expect(session.firstPlayS).toBeGreaterThanOrEqual(0);
    expect(session.games).toBe(1);
  }
  expect(summary.arms.map((a) => [a.arm, a.sessions])).toEqual([
    ['swipe', 1],
    ['grid', 1],
  ]);
  expect(text).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-4/); // no guest id
  await expect(page.locator('.results__note')).not.toHaveText('');

  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('results-download').click()]);
  expect(download.suggestedFilename()).toMatch(/^swipe-vs-grid-.*\.json$/);
  const saved = await download.path();
  expect(JSON.parse(readFileSync(saved, 'utf8'))).toEqual(summary);

  // The owner pastes the phones' summaries together (this one twice): each session counts once.
  await page.getByLabel('Summaries').fill(`${text}\n${text}`);
  await page.getByRole('button', { name: 'Combine' }).click();
  await expect(page.getByTestId('results-combined').getByText('All phones: 2 summaries, 2 sessions')).toBeVisible();
});
