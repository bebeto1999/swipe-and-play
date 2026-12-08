import { expect, test, type Frame, type Page } from '@playwright/test';
import { swipe } from './helpers/gestures';
import { tapToPlay } from './helpers/card';
import { buildFrames, catalog, frameOf as buildFrameOf, gameAt as game, gameIdOf } from './helpers/games';
import { handOrder } from './helpers/order';
import { skipWelcome } from './helpers/welcome';
import { livePreviews } from './helpers/clips';

// Fast load with a preloaded next game (step 11), on a phone: while the first card's game runs,
// the second card's frame is already loaded and ready (held, told nothing); a swipe up starts that
// same frame with one `sap:mode preview` (no reload) within the warm budget; Play reaches its first
// frame within a second; a swipe back lands on a cold host whose files are in the HTTP cache. At every
// moment exactly one frame was told a mode. The numbers come from the app's own ring
// (`window.__sapPerf`, fed by the SDK's `first-frame` event) and are annotated on the report. Nothing
// here asserts "still playing" in play mode.
// The merge with mMiner (2026-12-08): every catalog game is a third-party build, so two halves of these
// proofs went with the engine: "a held frame never ticks" (the engine's `__sapTicks` hook is gone, and a
// build owns its loop: the mMiner builds draw while they wait for their mode) and the next game's JSON and
// asset prefetch (a build has no entry JSON; its held frame is its prefetch, apps/web/src/feed/prefetch.ts).

type PreloadSeen = { type: string; [key: string]: unknown };
type PlayExit = { reason: string; secondsPlayed: number; exitSecond: number; score?: number; swipeOutUnder5s: boolean; heldPast20s: boolean; replayed: boolean };
type PerfSample = { metric: string; gameId: string; ms: number; warm: boolean; at: number; who: string; exit?: PlayExit };
declare global {
  interface Window {
    __preloadMessages: PreloadSeen[];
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

if (catalog.length < 3) throw new Error('the preload proofs need at least three catalog games');

const active = (page: Page) => page.locator('[data-testid="game-card"][data-active="true"]');
const activeTitle = (page: Page) => active(page).getByRole('heading', { level: 2 });
const activeHost = (page: Page) => page.locator('[data-active="true"] [data-testid="game-host"]');
const hostAt = (page: Page, i: number) => page.locator(`[data-index="${i}"] [data-testid="game-host"]`);
const frameOf = (page: Page, i: number) => buildFrameOf(page, game(i).id);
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
const lastSample = (page: Page, metric: string) => page.evaluate((m) => window.__sapPerf?.last(m), metric);

/** Every game frame on the page: its card's place, its host's state, whether it is held, and the modes its host told it. */
async function census(page: Page) {
  const seen = await Promise.all(
    buildFrames(page).map(async (frame) => {
      const at = catalog.findIndex((g) => g.id === gameIdOf(frame));
      const host = hostAt(page, at);
      return { game: at, state: await host.getAttribute('data-state'), held: (await host.getAttribute('data-held')) === 'true', modes: (await modesSentTo(frame)).map((m) => m.mode) };
    }),
  );
  return seen.sort((a, b) => a.game - b.game);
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

test('while the first game runs, the next card is warm: its frame is loaded and ready, held and told nothing; one game runs', async ({ page }) => {
  await record(page);
  const warm = await firstCardWithWarmNext(page);
  await expect(page.locator('iframe'), 'the running frame and the held one').toHaveCount(2);
  await expect(page.locator('[data-index="1"] [data-testid="game-card"]')).toHaveAttribute('data-warm', 'true');
  await expect(page.locator('[data-index="1"] iframe')).toHaveAttribute('loading', 'eager');
  expect(frameOf(page, 2), 'only the next card is warm').toBeUndefined();

  expect(await modesSentTo(warm), 'the held frame is told nothing').toEqual([]);
  await page.waitForTimeout(400);
  expect(await census(page)).toEqual([
    { game: 0, state: 'playing', held: false, modes: ['preview'] },
    { game: 1, state: 'ready', held: true, modes: [] },
  ]);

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
    { game: 1, state: 'playing', held: false, modes: ['preview'] },
    { game: 2, state: 'ready', held: true, modes: [] },
  ]);

  // A tap on the screen plays (v2.0 step 10+; the play event is the tap's single, after the double-tap window):
  // the first play frame within the budget (the game then ends on its own; not asserted).
  await tapToPlay(page, active(page));
  await expect(active(page)).toHaveAttribute('data-phase', 'playing');
  await expect.poll(() => lastSample(page, 'time-to-play').then((s) => s?.gameId)).toBe(game(1).id);
  const ttp = await lastSample(page, 'time-to-play');
  annotate('time-to-play-ms', ttp?.ms);
  expect(ttp?.ms ?? Infinity).toBeLessThan(PLAY_BUDGET_MS);
  await expect.poll(() => modesSentTo(warm)).toEqual([
    { type: 'sap:mode', mode: 'preview' },
    { type: 'sap:mode', mode: 'play' },
  ]);
  expect(await modesSentTo(frameOf(page, 2) as Frame), 'the warm frame is still told nothing').toEqual([]);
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
    { game: 0, state: 'playing', held: false, modes: ['preview'] },
    { game: 1, state: 'ready', held: true, modes: [] },
  ]);
  const samples = await page.evaluate(() => window.__sapPerf?.samples() ?? []);
  annotate('perf-samples', samples.map((s) => `${s.metric} ${s.gameId} ${s.ms}ms${s.warm ? ' warm' : ''}`).join('; '));
});
