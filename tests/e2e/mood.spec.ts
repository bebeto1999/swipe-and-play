import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { tabBar } from './helpers/chrome';
import { swipe } from './helpers/gestures';
import { feedSeed, handOrder } from './helpers/order';
import { TASTE_KEY } from './helpers/taste';
import { swipeArm } from './helpers/variant';
import { WELCOME_KEY } from './helpers/welcome';

// v1.1 step 5 (`socmood`): the mood question is a card in the feed, not a gate before the first game.
// Play as guest lands straight on a game card (timed: `time-to-first-card-ms`, against the step 20
// gate's number measured on this PC before the change); a new player meets the mood card as the 4th
// card (six mood chips, three length chips, Deal me these; no frame, no Play, no rail; the tab bar
// over its foot); picks and Deal me these re-deal the cards after it (they match where the catalog
// allows), the cards before it stay; a swipe past it logs `taste {skipped}` once and it is never dealt
// again. Every other spec answers the question beforehand (`skipTaste`, through `skipWelcome`).

type Entry = { id: string; template: string; tags: string[]; length: 'short' | 'medium'; handleMode?: boolean };
type SeenEvent = { name: string; game?: string; data: Record<string, unknown> };

const CATALOG = path.resolve(__dirname, '../../apps/web/public/catalog/index.json');
const games = (JSON.parse(readFileSync(CATALOG, 'utf8')) as { games: Entry[] }).games;
const byId = new Map(games.map((g) => [g.id, g]));
/** Games before the mood card (`MOOD_CARD_AFTER` in apps/web/src/taste/answer.ts). */
const AFTER = 3;
/**
 * The step 20 gate on this PC (2026-11-23, Pixel 7 in the headless shell, 1 worker, 5 runs): Play as
 * guest, the mood screen, Skip tapped the moment it showed, then the first card's Play pill on screen:
 * 122 to 135 ms, median 126 ms. A person reading the screen adds seconds on top; the card adds none.
 */
const GATE_TIME_TO_FIRST_CARD_MS = 126;

const feed = (page: Page) => page.getByTestId('feed');
const moodCard = (page: Page) => page.getByTestId('mood-card');
const activeItem = (page: Page) => page.locator('[data-testid="feed"] > li[data-active="true"]');
const dealt = (page: Page) => page.locator('li[data-game]').evaluateAll((items) => items.map((li) => li.getAttribute('data-game') ?? ''));
const tracked = (page: Page) => page.evaluate(() => (window as unknown as { __sapEvents?: { recent(): SeenEvent[] } }).__sapEvents?.recent() ?? []);
const named = (page: Page, name: string) => tracked(page).then((all) => all.filter((e) => e.name === name));
const stored = (page: Page) => page.evaluate((k) => window.localStorage.getItem(k), TASTE_KEY);

declare global {
  interface Window {
    __moodTtfc?: { t0?: number; t1?: number };
  }
}

/** A visitor past the welcome who never met the mood question (no `skipTaste`): the feed deals the card. */
async function welcomedNewPlayer(page: Page) {
  await swipeArm(page);
  await page.addInitScript((key) => {
    try {
      window.localStorage.setItem(key, '1');
    } catch {
      // A sandboxed frame without storage.
    }
  }, WELCOME_KEY);
}

/** Nothing flushes on its own: the pipeline's recent events stay readable (events.spec's hold). */
async function holdEvents(page: Page) {
  await page.addInitScript(() => {
    (window as unknown as { __sapEventsHold?: boolean }).__sapEventsHold = true;
  });
}

/**
 * A thumb drag on the feed: 70% of its height, resting a moment before the lift. (2026-12-08: a flick, feed.spec's 60%
 * swipe, sometimes left the headless shell's fling hanging, the scroller resting between two cards with no snap and no
 * `scrollend`, on these cards: helpers/gestures.ts `restMs`. A drag past half a screen that rests snaps on every time.)
 */
async function swipeFeed(page: Page, direction: 'up' | 'down') {
  const box = await feed(page).boundingBox();
  if (!box) throw new Error('the feed has no box');
  const from = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height * (direction === 'up' ? 0.8 : 0.15)) };
  await swipe(page, direction, { from, distance: Math.round(box.height * 0.7), steps: 16, durationMs: 240, restMs: 120 });
}

/** Swipes up until the item at `index` is the active one. */
async function swipeTo(page: Page, index: number) {
  for (let i = Number(await feed(page).getAttribute('data-active-index')); i < index; i += 1) {
    await swipeFeed(page, 'up');
    await expect(feed(page)).toHaveAttribute('data-active-index', String(i + 1));
  }
}

test.beforeEach(async ({ page }) => {
  await holdEvents(page);
});

test('Play as guest reaches a game card directly: no mood screen in between, the time to the first card annotated', async ({ page }) => {
  await swipeArm(page);
  await page.addInitScript(() => {
    if (window.top !== window) return;
    window.__moodTtfc = {};
    document.addEventListener(
      'click',
      (event) => {
        if ((event.target as Element | null)?.closest?.('.welcome__play')) window.__moodTtfc!.t0 = performance.now();
      },
      true,
    );
    const look = () => {
      const play = document.querySelector('[data-active="true"] [data-testid="game-card"] .card__panel');
      if (window.__moodTtfc!.t0 !== undefined && play && play.getBoundingClientRect().height > 0) {
        window.__moodTtfc!.t1 = performance.now();
        return;
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Play as guest' }).click();
  await expect(activeItem(page).getByTestId('game-card')).toBeVisible();
  await expect(page.getByTestId('taste'), 'no mood-and-session screen').toHaveCount(0);
  await expect(moodCard(page), 'the card waits in the feed, out of sight').toHaveCount(1);
  await expect(moodCard(page)).not.toBeInViewport();
  await expect.poll(() => page.evaluate(() => window.__moodTtfc?.t1 ?? null), { timeout: 15_000 }).not.toBeNull();
  const ms = await page.evaluate(() => Math.round((window.__moodTtfc!.t1 ?? 0) - (window.__moodTtfc!.t0 ?? 0)));
  test.info().annotations.push({ type: 'time-to-first-card-ms', description: String(ms) });
  test.info().annotations.push({ type: 'time-to-first-card-before-ms', description: `${GATE_TIME_TO_FIRST_CARD_MS} (the step 20 gate with an instant Skip, measured before the change)` });
  expect(ms, 'one tap to a game card').toBeLessThan(3_000);
  expect((await tracked(page)).map((e) => e.name).filter((n) => n !== 'impression' && n !== 'preview-watch')).toEqual(['app-open', 'variant', 'welcome-play', 'feed-order']);
  expect((await named(page, 'app-open'))[0]?.data.flow, 'the flow is on every app open').toBe('taste-card');
  expect(await stored(page), 'nothing answered yet').toBeNull();
});

test('the 4th card is the mood card: six moods, three lengths, Deal me these; no frame, no Play, no rail; the tab bar over its foot; one screen', async ({ page }) => {
  await welcomedNewPlayer(page);
  await handOrder(page);
  await page.goto('/');
  await expect(feed(page)).toBeVisible();
  const li = page.locator('li[data-mood="true"]');
  await expect(li).toHaveAttribute('data-index', String(AFTER));
  await swipeTo(page, AFTER);
  await expect(li).toHaveAttribute('data-active', 'true');
  const card = moodCard(page);
  await expect(card).toBeInViewport();
  await expect(card.getByRole('heading', { level: 2 })).toHaveText('What’s your mood?');
  await expect(card.getByTestId('mood-chips').getByRole('button')).toHaveCount(6);
  await expect(card.getByTestId('length-chips').getByRole('button')).toHaveCount(3);
  await expect(card.getByRole('button', { name: 'Deal me these' })).toBeVisible();
  await expect(li.locator('iframe, .card__play, .card__rail'), 'no frame, no Play, no rail').toHaveCount(0);
  await expect(page.getByTestId('feed-live')).toHaveText('What’s your mood?');
  await expect(tabBar(page)).toHaveAttribute('data-variant', 'overlay');
  await expect(tabBar(page)).not.toHaveAttribute('data-hidden', /.+/);
  for (const size of [
    { width: 412, height: 915 },
    { width: 375, height: 667 },
  ]) {
    await page.setViewportSize(size);
    await expect(li).toHaveAttribute('data-active', 'true');
    const deal = await card.getByRole('button', { name: 'Deal me these' }).boundingBox();
    const bar = await tabBar(page).boundingBox();
    const head = await card.getByRole('heading', { level: 2 }).boundingBox();
    if (!deal || !bar || !head) throw new Error('no boxes');
    expect(head.y, `${size.width}x${size.height}: the head on screen`).toBeGreaterThanOrEqual(0);
    expect(deal.y + deal.height, `${size.width}x${size.height}: Deal me these above the tab bar`).toBeLessThanOrEqual(bar.y);
    expect(deal.height, 'Afterglow (2026-12-07): the 56px primary button').toBeLessThanOrEqual(56);
  }
  expect(await named(page, 'impression').then((all) => all.map((e) => e.data.position)), 'the card is no impression').toEqual([0, 1, 2]);
});

test('picks and Deal me these: the cards before stay, the next cards match a pick where the catalog allows, the taste is logged once and coded on feed-order', async ({ page }) => {
  await welcomedNewPlayer(page);
  await feedSeed(page, 20_201);
  await page.goto('/');
  await expect(feed(page)).toBeVisible();
  await expect(page.locator('li[data-game]')).toHaveCount(games.length);
  const before = await dealt(page);
  await swipeTo(page, AFTER);
  const card = moodCard(page);
  await card.getByRole('button', { name: 'Aim', exact: true }).click();
  await expect(card.getByRole('button', { name: 'Aim', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await card.getByRole('button', { name: 'A couple of minutes' }).click();
  await card.getByRole('button', { name: 'Deal me these' }).click();
  await expect(page.locator('li[data-mood="true"]'), 'the card goes').toHaveCount(0);
  await expect(activeItem(page)).toHaveAttribute('data-game', /.+/);
  const after = await dealt(page);
  expect(after.slice(0, AFTER), 'the cards before it stay').toEqual(before.slice(0, AFTER));
  expect(new Set(after)).toEqual(new Set(before));
  const next = after.slice(AFTER, AFTER + 2).map((id) => byId.get(id)!);
  const aimLeft = after.slice(AFTER).some((id) => byId.get(id)?.tags.includes('aim') && !byId.get(id)?.handleMode);
  if (aimLeft) expect(next.some((g) => g.tags.includes('aim')), `the next two cards (${next.map((g) => g.id).join(', ')}) match the pick`).toBe(true);
  expect(await activeItem(page).getAttribute('data-game'), 'the first re-dealt card takes its place').toBe(after[AFTER]);
  await expect(feed(page)).toHaveAttribute('data-active-index', String(AFTER));
  await expect.poll(() => named(page, 'taste').then((all) => all.map((e) => e.data))).toEqual([{ moods: ['aim'], time: 'couple' }]);
  // aim (4 in the mask) x 4 + couple (place 0) + 1 = 17.
  await expect.poll(() => named(page, 'feed-order').then((all) => all.map((e) => [e.data.taste ?? null, e.data.tasteAt ?? null]))).toEqual([
    [null, null],
    [17, AFTER],
  ]);
  expect(JSON.parse((await stored(page)) ?? 'null')).toEqual({ moods: ['aim'], time: 'couple' });

  await page.reload();
  await expect(page.locator('li[data-game]')).toHaveCount(games.length);
  expect(await dealt(page), 'a reload deals the same').toEqual(after);
  await expect(page.locator('li[data-mood="true"]'), 'answered: never dealt again').toHaveCount(0);
});

test('swiping past the card is the skip: logged once, kept, the card goes; back and a reload deal it no more', async ({ page }) => {
  await welcomedNewPlayer(page);
  await handOrder(page);
  await page.goto('/');
  await swipeTo(page, AFTER);
  await expect(moodCard(page)).toBeInViewport();
  await swipeFeed(page, 'up');
  await expect(page.locator('li[data-mood="true"]')).toHaveCount(0);
  await expect(activeItem(page)).toHaveAttribute('data-game', games[AFTER]!.id);
  await expect(feed(page)).toHaveAttribute('data-active-index', String(AFTER));
  await expect.poll(() => named(page, 'taste').then((all) => all.map((e) => e.data))).toEqual([{ moods: [], skipped: true }]);
  await swipeFeed(page, 'down');
  await expect(activeItem(page)).toHaveAttribute('data-game', games[AFTER - 1]!.id);
  await swipeFeed(page, 'up');
  await expect(activeItem(page)).toHaveAttribute('data-game', games[AFTER]!.id);
  expect(await named(page, 'taste'), 'once').toHaveLength(1);
  expect(JSON.parse((await stored(page)) ?? 'null')).toEqual({ moods: [], skipped: true });
  await page.reload();
  await expect(feed(page)).toBeVisible();
  await expect(page.locator('li[data-mood="true"]'), 'shown once').toHaveCount(0);
});

test('?taste=1 puts the card first; the profile’s Change your moods leads there', async ({ page }) => {
  await welcomedNewPlayer(page);
  await handOrder(page);
  await page.goto('/?taste=1');
  await expect(page.locator('li[data-mood="true"]')).toHaveAttribute('data-index', '0');
  await expect(moodCard(page)).toBeInViewport();
  await moodCard(page).getByRole('button', { name: 'Silly' }).click();
  await moodCard(page).getByRole('button', { name: 'Deal me these' }).click();
  await expect(page.locator('li[data-mood="true"]')).toHaveCount(0);
  expect(new URL(page.url()).searchParams.get('taste')).toBeNull();
  expect(JSON.parse((await stored(page)) ?? 'null')).toEqual({ moods: ['silly'] });
  await tabBar(page).getByRole('link', { name: 'Profile' }).click();
  await page.getByTestId('profile-moods').click();
  await expect(moodCard(page)).toBeInViewport();
  await expect(moodCard(page).getByRole('button', { name: 'Silly' })).toHaveAttribute('aria-pressed', 'true');
  expect(new URL(page.url()).searchParams.get('taste')).toBe('1');
});
