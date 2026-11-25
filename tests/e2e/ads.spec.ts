import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { ADS_ON } from './helpers/ads';
import { swipe, tap } from './helpers/gestures';
import { tapToPlay, tapToReplay } from './helpers/card';
import { handOrder } from './helpers/order';
import { skipWelcome } from './helpers/welcome';
import { GAMES_ORIGIN } from './playwright.config';

// Ads between games (step 34), on a phone, with the placeholder provider (`?ads=placeholder` wins over
// the helpers' ads-off hook): the interstitial comes only at a natural break (a run that reached game
// over, then Next or a swipe on), never in the first games, never after a card left without play; it
// holds the swipe while it counts down, then skips to the next card. A rewarded Continue in the runner
// grants an extra life over the bridge. Pacing-independent: the finished runs use the third-party fixture
// Pop Parade, which ends on its own about five seconds into a run, and the runner, which crashes into its
// first crate on its own; every wait is on a state, never on a clock.

type SeenEvent = { name: string; game?: string; data: Record<string, unknown> };
const READY_BUDGET_MS = 10_000;
const OVER_BUDGET_MS = 20_000;
const COUNTDOWN_BUDGET_MS = 15_000;
const CATALOG = path.resolve(__dirname, '../../apps/web/public/catalog/index.json');
const games = (JSON.parse(readFileSync(CATALOG, 'utf8')) as { games: { id: string; title: string; template: string; source?: string }[] }).games;
const build = games.find((g) => g.source === 'submitted' || g.source === 'licensed');
const runner = games.find((g) => g.template === 'runner');
if (!build || !runner) throw new Error('the catalog has no third-party build or no runner game');

const adEvents = async (page: Page) => ((await page.evaluate(() => (window as unknown as { __sapEvents?: { recent(): SeenEvent[] } }).__sapEvents?.recent() ?? [])) as SeenEvent[]).filter((e) => e.name === 'ad');
const activeItem = (page: Page) => page.locator('[data-testid="feed"] > li[data-active="true"]');
const activeCard = (page: Page) => page.locator('[data-testid="game-card"][data-active="true"]');
const breaks = (page: Page) => page.locator('[data-testid="feed"] > li[data-ad="true"]');

async function centreOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('no box');
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}

/** Plays the card in view `runs` times to its game over (a tap on the preview, then a tap on the end state: v2.0 step 10+), touching nothing in the game. */
async function finishRuns(page: Page, runs: number, onEach?: (run: number) => Promise<void>) {
  const card = activeCard(page);
  const sticker = card.getByTestId('over');
  for (let run = 1; run <= runs; run += 1) {
    if (run === 1) await tapToPlay(page, card);
    else await tapToReplay(page, card);
    await expect(card).toHaveAttribute('data-phase', 'playing');
    await expect(sticker).toBeVisible({ timeout: OVER_BUDGET_MS });
    await onEach?.(run);
  }
  return sticker;
}

/** A thumb swipe of 60% of the feed's height from its middle (`up`: on to the next card). */
async function swipeFeed(page: Page, direction: 'up' | 'down') {
  const box = await page.getByTestId('feed').boundingBox();
  if (!box) throw new Error('the feed has no box');
  const from = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height * (direction === 'up' ? 0.65 : 0.2)) };
  await swipe(page, direction, { from, distance: Math.round(box.height * 0.6), steps: 16, durationMs: 240 });
}

test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
  await page.addInitScript(() => {
    (window as unknown as { __sapEventsHold?: boolean }).__sapEventsHold = true;
  });
});

test('after three finished runs, a swipe on from the result (v2.0 step 10+: no Next) lands on a placeholder break: labelled, locked while it counts down, then skipped to the next card', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto(`/?g=${build.id}&${ADS_ON}`);
  await expect(activeCard(page)).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
  const after = await page.locator(`[data-testid="feed"] > li[data-game="${build.id}"] + li`).getAttribute('data-game');
  expect(after).toBeTruthy();
  // Never in the first games: the first two runs arm nothing.
  await finishRuns(page, 3, async (run) => {
    if (run < 3) await expect(breaks(page), `after run ${run}`).toHaveCount(0);
  });
  // The third finished run: a break waits out of sight right after the card, which stays in view.
  await expect(breaks(page)).toHaveCount(1);
  await expect(activeItem(page)).toHaveAttribute('data-game', build.id);
  await swipeFeed(page, 'up');
  const ad = activeItem(page);
  await expect(ad).toHaveAttribute('data-ad', 'true');
  const house = ad.getByTestId('house-ad');
  await expect(house).toBeVisible();
  await expect(house.locator('.house__tag')).toHaveText('Ad');
  // While it counts down the swipe is held: the scroller is locked and the skip waits.
  const skip = ad.getByTestId('ad-skip');
  if ((await house.getAttribute('data-state')) === 'counting') {
    await expect(page.getByTestId('feed')).toHaveAttribute('data-lock', 'true');
    expect(await page.getByTestId('feed').evaluate((el) => getComputedStyle(el).overflowY)).toBe('hidden');
  }
  await expect(skip).toHaveText('Skip ad', { timeout: COUNTDOWN_BUDGET_MS });
  await expect(page.getByTestId('feed')).not.toHaveAttribute('data-lock', 'true');
  await tap(page, await centreOf(skip));
  await expect(breaks(page)).toHaveCount(0);
  await expect(activeItem(page)).toHaveAttribute('data-game', after ?? '');
  await expect(activeCard(page)).toHaveAttribute('data-phase', /preview|loading/);
  await expect.poll(async () => (await adEvents(page)).map((e) => `${e.data.kind}:${e.data.act}:${e.game}`)).toEqual([`interstitial:shown:${build.id}`, `interstitial:skipped:${build.id}`]);
});

test('swiping away from cards left without play never shows a break, even when one is due', async ({ page }) => {
  test.setTimeout(150_000);
  // The hand order: Pop Parade has a card before it (a link puts its game first in the shuffle).
  await handOrder(page);
  await page.goto(`/?g=${build.id}&${ADS_ON}`);
  await expect(activeCard(page)).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
  const before = await page.locator(`[data-testid="feed"] > li:has(+ li[data-game="${build.id}"])`).getAttribute('data-game');
  const after = await page.locator(`[data-testid="feed"] > li[data-game="${build.id}"] + li`).getAttribute('data-game');
  expect(before && after).toBeTruthy();
  await finishRuns(page, 3);
  await expect(breaks(page), 'three finished runs: a break is due').toHaveCount(1);
  // Back to the card before (never played): the natural break passed, the break goes unseen.
  await swipeFeed(page, 'down');
  await expect(activeItem(page)).toHaveAttribute('data-game', before ?? '');
  await expect(breaks(page)).toHaveCount(0);
  // On past the played card (now back in preview) and the one after: no break anywhere.
  await swipeFeed(page, 'up');
  await expect(activeItem(page)).toHaveAttribute('data-game', build.id);
  await expect(breaks(page)).toHaveCount(0);
  await swipeFeed(page, 'up');
  await expect(activeItem(page)).toHaveAttribute('data-game', after ?? '');
  await expect(breaks(page)).toHaveCount(0);
  expect(await adEvents(page)).toEqual([]);
});

test('a rewarded Continue in the runner: offered on the game over, watched to the end, grants an extra life over the bridge, once per run', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto(`/?g=${runner.id}&${ADS_ON}&debug=1`);
  const card = activeCard(page);
  await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
  const sticker = await finishRuns(page, 1);
  const offer = sticker.getByTestId('continue-offer');
  await expect(offer).toHaveText('Watch an ad to continue');
  expect(await adEvents(page), 'an offer is not an ad').toEqual([]);
  await tap(page, await centreOf(offer));
  const ad = card.getByTestId('ad-rewarded');
  await expect(ad.getByTestId('house-ad')).toHaveAttribute('data-kind', 'rewarded');
  const reward = ad.getByTestId('ad-reward');
  await expect(reward).toHaveText('Continue playing', { timeout: COUNTDOWN_BUDGET_MS });
  await tap(page, await centreOf(reward));
  // The game took the reward: the run goes on (an extra life), the runner says so in its own state.
  await expect(card.getByTestId('ad-rewarded')).toHaveCount(0);
  const frame = page.frames().find((f) => f.url().startsWith(`${GAMES_ORIGIN}/play/`) && f.url().includes(encodeURIComponent(`/catalog/${runner.id}.json`)));
  if (!frame) throw new Error('no runner frame');
  await expect.poll(() => frame.evaluate(() => (window as unknown as { __sapInspect?: () => Record<string, unknown> }).__sapInspect?.().continues)).toBe(1);
  await expect.poll(async () => (await adEvents(page)).map((e) => `${e.data.kind}:${e.data.act}:${e.game}`)).toEqual([`rewarded:shown:${runner.id}`, `rewarded:completed:${runner.id}`, `rewarded:granted:${runner.id}`]);
  // Nobody jumps: the next crate ends the continued run, and no second Continue is offered.
  await expect(sticker).toBeVisible({ timeout: OVER_BUDGET_MS });
  await expect(offer).toHaveCount(0);
});
