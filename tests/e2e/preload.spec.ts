import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Frame, type Page } from '@playwright/test';
import { swipe, tap } from './helpers/gestures';
import { GAMES_ORIGIN } from './playwright.config';
import { handOrder } from './helpers/order';
import { skipWelcome } from './helpers/welcome';
import { livePreviews } from './helpers/clips';

// Fast load with a preloaded next game (step 11), on a phone: while the first card's game runs,
// the second card's frame is already loaded and ready (told nothing, never ticking); a swipe up
// starts that same frame with one `sap:mode preview` (no reload) within the warm budget; Play
// reaches its first frame within a second; a swipe back lands on a cold host whose files are in
// the HTTP cache. At every moment exactly one game-origin frame ticks. The numbers come from the
// app's own ring (`window.__sapPerf`, fed by the engine's `first-frame` event) and are annotated
// on the report. Nothing here asserts "still playing" in play mode.

type PreloadSeen = { type: string; [key: string]: unknown };
type PlayExit = { reason: string; secondsPlayed: number; exitSecond: number; score?: number; swipeOutUnder5s: boolean; heldPast20s: boolean; replayed: boolean };
type PerfSample = { metric: string; gameId: string; ms: number; warm: boolean; at: number; who: string; exit?: PlayExit };
declare global {
  interface Window {
    __preloadMessages: PreloadSeen[];
    __sapTicks?: number;
    __sapPerf?: { samples(): PerfSample[]; last(metric: string): PerfSample | undefined };
  }
}

const READY_BUDGET_MS = 10_000;
// The budgets hold under the full suite (4 workers on this PC, dev servers); the numbers alone are
// far lower and are annotated on every run. Measured 2026-11-18: warm settle-to-first-frame 67 to
// 107 ms alone, 150 to 330 ms under the parallel suite (the aim is 300 ms alone); cold (a swipe
// back, hot cache) 240 ms alone, 390 to 730 ms under load; Play to its first frame 60 to 120 ms.
/** Settle to the first preview frame when the card was held. */
const WARM_PREVIEW_BUDGET_MS = 500;
/** Settle to the first preview frame for a cold host on a hot cache (dev server: modules revalidated). */
const COLD_PREVIEW_BUDGET_MS = 1_000;
/** The Play tap to the first play frame. */
const PLAY_BUDGET_MS = 1_000;

const CATALOG = path.resolve(__dirname, '../../apps/web/public/catalog/index.json');
const games = (JSON.parse(readFileSync(CATALOG, 'utf8')) as { games: { id: string; title: string }[] }).games;
if (games.length < 3) throw new Error('the preload proofs need at least three catalog games');
const game = (i: number) => {
  const entry = games[i];
  if (!entry) throw new Error(`no catalog game at ${i}`);
  return entry;
};
const jsonOf = (i: number) => encodeURIComponent(`/catalog/${game(i).id}.json`);
/** The asset URLs a game names (root-relative: the built-in library since step 19). */
const assetsOf = (i: number) => Object.values((JSON.parse(readFileSync(path.resolve(__dirname, `../../apps/web/public/catalog/${game(i).id}.json`), 'utf8')) as { assets: Record<string, string> }).assets);

const active = (page: Page) => page.locator('[data-testid="game-card"][data-active="true"]');
const activeTitle = (page: Page) => active(page).getByRole('heading', { level: 2 });
const activeHost = (page: Page) => page.locator('[data-active="true"] [data-testid="game-host"]');
const hostAt = (page: Page, i: number) => page.locator(`[data-index="${i}"] [data-testid="game-host"]`);
const playFrames = (page: Page) => page.frames().filter((f) => f.url().startsWith(`${GAMES_ORIGIN}/play/`));
const frameOf = (page: Page, i: number) => playFrames(page).find((f) => f.url().includes(jsonOf(i)));
const annotate = (type: string, value: number | boolean | string | undefined) => test.info().annotations.push({ type, description: String(value) });

/** In every frame: the bridge messages that arrive there (a game frame receives only what its host sends). */
async function record(page: Page) {
  await page.addInitScript(() => {
    window.__preloadMessages = [];
    window.addEventListener('message', (event) => {
      const data = event.data as { type?: unknown };
      if (typeof data?.type === 'string' && data.type.startsWith('sap:')) window.__preloadMessages.push({ ...(event.data as Record<string, unknown>), type: data.type });
    });
  });
}

const modesSentTo = (frame: Frame) => frame.evaluate(() => window.__preloadMessages.filter((m) => m.type === 'sap:mode'));
const stateOf = (frame: Frame) => frame.evaluate(() => ({ state: document.body.dataset.state ?? '', ticks: window.__sapTicks ?? 0 }));
const lastSample = (page: Page, metric: string) => page.evaluate((m) => window.__sapPerf?.last(m), metric);

/** Every game frame's state and whether its loop ran during a short watch. */
async function census(page: Page, watchMs = 250) {
  const frames = playFrames(page);
  const before = await Promise.all(frames.map(stateOf));
  await page.waitForTimeout(watchMs);
  const after = await Promise.all(frames.map(stateOf));
  return frames.map((frame, i) => ({ game: games.findIndex((g) => frame.url().includes(encodeURIComponent(`/catalog/${g.id}.json`))), state: after[i]?.state, ticking: (after[i]?.ticks ?? 0) > (before[i]?.ticks ?? 0) })).sort((a, b) => a.game - b.game);
}

/** A thumb swipe over the feed (feed.spec's), far enough past the snap's halfway mark. */
async function swipeFeed(page: Page, direction: 'up' | 'down') {
  const box = await page.getByTestId('feed').boundingBox();
  if (!box) throw new Error('the feed has no box');
  const from = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height * (direction === 'up' ? 0.65 : 0.2)) };
  await swipe(page, direction, { from, distance: Math.round(box.height * 0.6), steps: 16, durationMs: 240 });
}

/** The first card running in preview and the second card held and ready. */
async function firstCardWithWarmNext(page: Page) {
  await page.goto('/?debug=1');
  await expect(activeTitle(page)).toHaveText(game(0).title);
  await expect(activeHost(page)).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  await expect(hostAt(page, 1)).toHaveAttribute('data-held', 'true');
  await expect(hostAt(page, 1)).toHaveAttribute('data-state', 'ready', { timeout: READY_BUDGET_MS });
  const warm = frameOf(page, 1);
  if (!warm) throw new Error('the warm frame is missing');
  return warm;
}

// A returning visitor: `/` opens on the feed, not on the welcome (step 15, welcome.spec.ts).
// The catalog in hand order (step 17): these proofs name cards by their place in it.
// Step 22: every game has a clip, so a card in preview holds its frame; these proofs are about the live
// preview (the fallback of every clip game), so every card previews live (`livePreviews`, helpers/clips.ts).
test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
  await handOrder(page);
  await livePreviews(page);
});

test('while the first game runs, the next card is warm: its frame is loaded and ready, told nothing, never ticking; one game runs', async ({ page }) => {
  await record(page);
  const warm = await firstCardWithWarmNext(page);
  await expect(page.locator('iframe'), 'the running frame and the held one').toHaveCount(2);
  await expect(page.locator('[data-index="1"] [data-testid="game-card"]')).toHaveAttribute('data-warm', 'true');
  await expect(page.locator('[data-index="1"] iframe')).toHaveAttribute('loading', 'eager');
  expect(frameOf(page, 2), 'only the next card is warm').toBeUndefined();

  await expect.poll(() => stateOf(warm).then((s) => s.state)).toBe('ready');
  expect(await modesSentTo(warm), 'the held frame is told nothing').toEqual([]);
  const seen = await census(page, 400);
  expect(seen).toEqual([
    { game: 0, state: 'playing', ticking: true },
    { game: 1, state: 'ready', ticking: false },
  ]);
  expect((await stateOf(warm)).ticks, 'a held frame never ran a frame').toBe(0);

  // The feed prefetched the next game's JSON and assets, and the held frame's own fetch of the
  // JSON was answered from the HTTP cache (Timing-Allow-Origin lets the frame see it: no bytes moved).
  const prefetched = await page.evaluate((id) => performance.getEntriesByType('resource').filter((e) => e.name.includes(`/catalog/${id}.json`)).map((e) => ({ name: e.name.split('/catalog/')[1], initiator: (e as PerformanceResourceTiming).initiatorType })), game(1).id);
  expect(prefetched.some((e) => e.name === `${game(1).id}.json` && e.initiator === 'fetch'), 'the feed prefetched the next JSON').toBe(true);
  // Its assets live in the built-in library (step 19): the feed fetched each of them too.
  const assets = await page.evaluate((urls) => performance.getEntriesByType('resource').filter((e) => (e as PerformanceResourceTiming).initiatorType === 'fetch' && urls.some((u) => e.name.endsWith(u))).map((e) => e.name), assetsOf(1));
  expect(assets.length, 'and its assets').toBeGreaterThan(0);
  const inFrame = await warm.evaluate((id) => performance.getEntriesByType('resource').filter((e) => e.name.includes(`/catalog/${id}.json`)).map((e) => ({ transferSize: (e as PerformanceResourceTiming).transferSize, encodedBodySize: (e as PerformanceResourceTiming).encodedBodySize })), game(1).id);
  annotate('warm-json-transfer-bytes', inFrame[0]?.transferSize);
  expect(inFrame).toHaveLength(1);
  expect(inFrame[0]?.encodedBodySize ?? 0).toBeGreaterThan(0);
  expect(inFrame[0]?.transferSize, 'the player’s JSON came from the cache').toBe(0);

  const warmReady = await lastSample(page, 'warm-ready');
  annotate('warm-ready-ms', warmReady?.ms);
  expect(warmReady).toMatchObject({ gameId: game(1).id, warm: true });
});

test('a swipe up starts the held frame in place: one sap:mode preview, the first preview frame within the warm budget, Play within a second', async ({ page }) => {
  await record(page);
  const warm = await firstCardWithWarmNext(page);

  await swipeFeed(page, 'up');
  await expect(activeTitle(page)).toHaveText(game(1).title);
  await expect(activeHost(page)).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  expect(warm.isDetached(), 'the held frame is the one that runs').toBe(false);
  expect(frameOf(page, 1)).toBe(warm);
  await expect.poll(() => modesSentTo(warm)).toEqual([{ type: 'sap:mode', mode: 'preview' }]);
  expect(frameOf(page, 0), 'the card that left has no frame').toBeUndefined();

  await expect.poll(() => lastSample(page, 'preview-ready').then((s) => s?.gameId)).toBe(game(1).id);
  const preview = await lastSample(page, 'preview-ready');
  annotate('preview-ready-warm-ms', preview?.ms);
  expect(preview?.warm).toBe(true);
  expect(preview?.ms ?? Infinity).toBeLessThan(WARM_PREVIEW_BUDGET_MS);

  // The one after is warm now, and only it; still one game running.
  await expect(hostAt(page, 2)).toHaveAttribute('data-held', 'true');
  await expect(hostAt(page, 2)).toHaveAttribute('data-state', 'ready', { timeout: READY_BUDGET_MS });
  await expect(page.locator('iframe')).toHaveCount(2);
  expect(await census(page)).toEqual([
    { game: 1, state: 'playing', ticking: true },
    { game: 2, state: 'ready', ticking: false },
  ]);

  // Play: the first play frame within the budget (the game then ends on its own; not asserted).
  const play = await page.locator('[data-active="true"] .card__play').boundingBox();
  if (!play) throw new Error('Play has no box');
  await tap(page, { x: Math.round(play.x + play.width / 2), y: Math.round(play.y + play.height / 2) });
  await expect(active(page)).toHaveAttribute('data-phase', 'playing');
  await expect.poll(() => lastSample(page, 'time-to-play').then((s) => s?.gameId)).toBe(game(1).id);
  const ttp = await lastSample(page, 'time-to-play');
  annotate('time-to-play-ms', ttp?.ms);
  expect(ttp?.ms ?? Infinity).toBeLessThan(PLAY_BUDGET_MS);
  await expect.poll(() => modesSentTo(warm)).toEqual([
    { type: 'sap:mode', mode: 'preview' },
    { type: 'sap:mode', mode: 'play' },
  ]);
  expect((await stateOf(frameOf(page, 2) as Frame)).ticks, 'the warm frame still never ran').toBe(0);
});

test('a swipe back lands on a cold host with a hot cache within the cold budget; the first card’s own cold load is recorded', async ({ page }) => {
  test.setTimeout(60_000); // three settles, each waiting for a held frame to load under the parallel suite's load
  await record(page);
  await firstCardWithWarmNext(page);
  const firstLoad = await lastSample(page, 'preview-ready');
  annotate('preview-ready-first-card-ms', firstLoad?.ms);
  expect(firstLoad).toMatchObject({ gameId: game(0).id, warm: false });

  await swipeFeed(page, 'up');
  await expect(activeTitle(page)).toHaveText(game(1).title);
  await expect(activeHost(page)).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  await expect(hostAt(page, 2)).toHaveAttribute('data-state', 'ready', { timeout: READY_BUDGET_MS });

  await swipeFeed(page, 'down');
  await expect(activeTitle(page)).toHaveText(game(0).title);
  await expect(activeHost(page)).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  await expect.poll(() => lastSample(page, 'preview-ready').then((s) => `${s?.gameId}:${s?.warm}`)).toBe(`${game(0).id}:false`);
  const cold = await lastSample(page, 'preview-ready');
  annotate('preview-ready-cold-ms', cold?.ms);
  expect(cold?.ms ?? Infinity).toBeLessThan(COLD_PREVIEW_BUDGET_MS);

  // Behind it the card that left is held again (a fresh frame), the one after it is gone.
  await expect(hostAt(page, 1)).toHaveAttribute('data-held', 'true');
  await expect(hostAt(page, 1)).toHaveAttribute('data-state', 'ready', { timeout: READY_BUDGET_MS });
  expect(frameOf(page, 2)).toBeUndefined();
  await expect(page.locator('iframe')).toHaveCount(2);
  expect(await census(page)).toEqual([
    { game: 0, state: 'playing', ticking: true },
    { game: 1, state: 'ready', ticking: false },
  ]);
  const samples = await page.evaluate(() => window.__sapPerf?.samples() ?? []);
  annotate('perf-samples', samples.map((s) => `${s.metric} ${s.gameId} ${s.ms}ms${s.warm ? ' warm' : ''}`).join('; '));
});
