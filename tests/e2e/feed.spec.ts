import { expect, test, type Page } from '@playwright/test';
import { swipe } from './helpers/gestures';
import { tapToPlay } from './helpers/card';
import { buildFrames, buildUrl, catalog, frameOf as buildFrameOf, gameAt, gameIdOf } from './helpers/games';
import { handOrder } from './helpers/order';
import { skipWelcome } from './helpers/welcome';
import { livePreviews } from './helpers/clips';

// The vertical swipe feed on a phone: `/` is a snap scroller of full-screen cards over the catalog,
// one card per screen, the first game active. A finger swipe up (over the game, the way a thumb
// does it) moves to the second card: its title is the active one, the URL names it, the first
// card's game frame is gone and the second's runs. A swipe down comes back. The keyboard pages too.
// Swiping through every game reaches the closing card, where nothing runs. A swipe is never
// prevented, over the game or over the chrome, and nothing overflows sideways at 375 px. Nothing
// here asserts "still playing" in play mode: the games end on their own. Since step 11 the next
// card's frame is held beside the running one (preload.spec proves it): two frames in the DOM
// wherever a next card exists, one game running; the host in view is the active card's.

type FeedTouch = { type: string; defaultPrevented: boolean };
declare global {
  interface Window {
    __feedTouches: FeedTouch[];
  }
}

const READY_BUDGET_MS = 10_000;
const games = catalog;
if (games.length < 6) throw new Error('the feed proofs need at least six catalog games');
const game = gameAt;

const active = (page: Page) => page.locator('[data-testid="game-card"][data-active="true"]');
const activeTitle = (page: Page) => active(page).getByRole('heading', { level: 2 });
const activeHost = (page: Page) => page.locator('[data-active="true"] [data-testid="game-host"]');
const gameParam = (page: Page) => new URL(page.url()).searchParams.get('g');
const frameOf = (page: Page, i: number) => buildFrameOf(page, game(i).id);
/** The catalog ids of the game frames on the page, sorted. */
const frameIds = (page: Page) => buildFrames(page).map(gameIdOf).sort();
/** The frames in the DOM at card `i`: the active one and the warm next one, when a next exists. */
const framesAt = (i: number) => (i + 1 < games.length ? 2 : 1);
/** Where the scroller sits, in items (1 = the second card exactly). */
const position = (page: Page) => page.getByTestId('feed').evaluate((el) => Math.round((el.scrollTop / el.clientHeight) * 100) / 100);

async function recordTouches(page: Page) {
  await page.addInitScript(() => {
    window.__feedTouches = [];
    for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) {
      window.addEventListener(type, (event) => window.__feedTouches.push({ type: event.type, defaultPrevented: event.defaultPrevented }), { passive: true });
    }
  });
}

/** A thumb swipe over the feed (its middle is the active game's frame), far enough past the snap's halfway mark. */
async function swipeFeed(page: Page, direction: 'up' | 'down') {
  const box = await page.getByTestId('feed').boundingBox();
  if (!box) throw new Error('the feed has no box');
  const from = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height * (direction === 'up' ? 0.65 : 0.2)) };
  await swipe(page, direction, { from, distance: Math.round(box.height * 0.6), steps: 16, durationMs: 240 });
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

test('/ is a snap feed of full-screen cards over the catalog, the first game active, one game running', async ({ page }) => {
  await page.goto('/');
  const feed = page.getByTestId('feed');
  await expect(activeTitle(page)).toHaveText(game(0).title);
  await expect(active(page)).toHaveCount(1);
  await expect(feed.locator(':scope > li')).toHaveCount(games.length + 1); // every game and the closing card
  const cards = await page.getByTestId('game-card').count();
  expect(cards, 'a window of about ten cards in the DOM').toBeGreaterThanOrEqual(Math.min(games.length, 9));
  expect(cards).toBeLessThanOrEqual(10);
  await expect(page.locator('iframe'), 'the active frame and the warm next one').toHaveCount(2);
  await expect.poll(() => gameParam(page)).toBe(game(0).id);
  await expect(feed.locator(':scope > li[inert]')).toHaveCount(games.length);
  await expect(feed.locator(':scope > li[aria-current="true"]')).toHaveAttribute('aria-label', game(0).title);
  await expect(page.getByTestId('feed-live')).toHaveText(`${game(0).title}, 1 of ${games.length}`);

  const metrics = await feed.evaluate((el) => {
    const style = getComputedStyle(el);
    return {
      snap: style.scrollSnapType,
      overflowY: style.overflowY,
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
      items: [...el.children].map((li) => Math.round(li.getBoundingClientRect().height)),
      docScroll: document.documentElement.scrollHeight <= window.innerHeight,
    };
  });
  expect(metrics.snap).toMatch(/^y mandatory/);
  expect(metrics.overflowY).toBe('auto');
  expect(metrics.scrollWidth, 'no horizontal scroll in the feed').toBeLessThanOrEqual(metrics.clientWidth);
  expect(metrics.scrollHeight).toBeGreaterThanOrEqual(metrics.clientHeight * (games.length + 1) - 2);
  for (const height of metrics.items) expect(Math.abs(height - metrics.clientHeight), 'one card per screen').toBeLessThanOrEqual(1);
  expect(metrics.docScroll, 'the document itself does not scroll').toBe(true);
  await expect(activeHost(page)).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
});

test('a finger swipe up moves to the second card, whose game is the one running; a swipe down comes back', async ({ page }) => {
  await page.goto('/?debug=1');
  await expect(activeTitle(page)).toHaveText(game(0).title);
  await expect(activeHost(page)).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  const firstFrame = frameOf(page, 0);
  expect(firstFrame).toBeDefined();

  await swipeFeed(page, 'up');
  await expect(activeTitle(page)).toHaveText(game(1).title);
  await expect(active(page)).toHaveCount(1);
  await expect.poll(() => gameParam(page)).toBe(game(1).id);
  await expect(page.locator('iframe'), 'the running frame and the warm next one').toHaveCount(2);
  await expect.poll(() => frameIds(page)).toEqual([game(1).id, game(2).id].sort());
  expect(firstFrame?.isDetached(), 'the first card’s host is unmounted').toBe(true);
  await expect.poll(() => position(page)).toBe(1);
  await expect(activeHost(page)).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  await expect(page.locator('[data-active="true"] [data-testid="game-host"][data-state="playing"]'), 'one game runs').toHaveCount(1);
  await expect(page.locator('[data-testid="game-host"][data-state="playing"]')).toHaveCount(1);
  await expect(active(page)).toHaveAttribute('data-phase', 'preview');
  await expect(page.getByTestId('feed-live')).toHaveText(`${game(1).title}, 2 of ${games.length}`);

  await swipeFeed(page, 'down');
  await expect(activeTitle(page)).toHaveText(game(0).title);
  await expect.poll(() => gameParam(page)).toBe(game(0).id);
  await expect.poll(() => position(page)).toBe(0);
  await expect(page.locator('iframe')).toHaveCount(2);
  await expect.poll(() => frameIds(page)).toEqual([game(0).id, game(1).id].sort());
  await expect(activeHost(page)).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  await expect(page.locator('[data-testid="game-host"][data-state="playing"]')).toHaveCount(1);
});

test('the keyboard pages: ArrowDown / j / PageDown on, ArrowUp / k back, Home first, End to the closing card; focus follows', async ({ page }) => {
  // Reduced motion: each key's move is at once (base.css). The merge with mMiner (2026-12-08): with the heavy builds
  // previewing live the headless shell draws few frames, and a smooth key move sometimes stalled part-way under the
  // parallel suite (the card never settled); the keys and their order are what this proves, not the glide.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/');
  await expect(activeTitle(page)).toHaveText(game(0).title);

  await page.keyboard.press('ArrowDown');
  await expect(activeTitle(page)).toHaveText(game(1).title);
  await expect.poll(() => gameParam(page)).toBe(game(1).id);
  await expect.poll(() => position(page)).toBe(1);
  const focused = await page.evaluate(() => {
    const el = document.activeElement;
    return { text: el?.textContent?.trim(), active: el?.closest('[data-testid="game-card"]')?.getAttribute('data-active') };
  });
  expect(focused).toEqual({ text: 'Play', active: 'true' });

  await page.keyboard.press('j');
  await expect(activeTitle(page)).toHaveText(game(2).title);
  await page.keyboard.press('k');
  await expect(activeTitle(page)).toHaveText(game(1).title);
  await page.keyboard.press('PageDown');
  await expect(activeTitle(page)).toHaveText(game(2).title);
  await page.keyboard.press('ArrowUp');
  await expect(activeTitle(page)).toHaveText(game(1).title);
  await page.keyboard.press('Home');
  await expect(activeTitle(page)).toHaveText(game(0).title);
  await expect.poll(() => position(page)).toBe(0);

  await page.keyboard.press('End');
  const end = page.getByTestId('feed-end');
  await expect(end.locator('..')).toHaveAttribute('data-active', 'true');
  await expect(active(page)).toHaveCount(0);
  await expect(page.locator('iframe'), 'no game runs on the closing card').toHaveCount(0);
  await expect.poll(() => gameParam(page)).toBeNull();
  await expect.poll(() => position(page)).toBe(games.length);
  await expect(page.getByTestId('feed-live')).toHaveText(/played them all/);

  await page.keyboard.press('Home');
  await expect(activeTitle(page)).toHaveText(game(0).title);
  await expect(page.locator('iframe')).toHaveCount(2);
});

test('swiping on through the last cards reaches the closing card; its button goes back to the first game', async ({ page }) => {
  // The merge with mMiner (2026-12-08): 81 games are too many swipes for one test (each loads the next warm frame from the
  // dev server while other workers do the same): the feed opens on a link a few cards before the end (the hand order
  // opens a link in place) and swipes on from there, each card in turn. The last cards preview heavy builds live (Yolk
  // Battle, last, is 3D): in the headless shell every touch event of a swipe waits on a busy renderer, so the few swipes
  // take a minute or more under the parallel suite (measured 2026-12-08), hence the long budget.
  test.setTimeout(240_000);
  // Reduced motion: the closing card's way back to the first game is at once (base.css), not a glide over 81 screens.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const from = games.length - 4;
  await page.goto(`/?g=${game(from).id}`);
  await expect(activeTitle(page)).toHaveText(game(from).title);
  await expect.poll(() => position(page)).toBe(from);
  for (let i = from + 1; i < games.length; i += 1) {
    await swipeFeed(page, 'up');
    await expect(activeTitle(page)).toHaveText(game(i).title);
    await expect(page.locator('iframe')).toHaveCount(framesAt(i));
    expect(await page.getByTestId('game-card').count()).toBeLessThanOrEqual(10);
  }
  await swipeFeed(page, 'up');
  const end = page.getByTestId('feed-end');
  await expect(end.locator('..')).toHaveAttribute('data-active', 'true');
  await expect(end.getByRole('heading', { level: 2 })).toHaveText(/played them all/i);
  await expect(page.locator('iframe')).toHaveCount(0);
  await expect.poll(() => gameParam(page)).toBeNull();
  await expect.poll(() => position(page)).toBe(games.length);

  // One more swipe up goes nowhere; the way back is the button (or a swipe down).
  await swipeFeed(page, 'up');
  await expect.poll(() => position(page)).toBe(games.length);
  // That swipe's fling lives on for a moment although the scroller stands at its end; no finger reaches the button before it is over.
  await page.waitForTimeout(400);
  await end.getByRole('button', { name: 'Back to the first game' }).click();
  await expect(activeTitle(page)).toHaveText(game(0).title);
  await expect.poll(() => gameParam(page)).toBe(game(0).id);
  await expect.poll(() => position(page)).toBe(0);
});

test('/?g=<id> opens on that game, a reload returns to the card in view, and /?host= still works', async ({ page }) => {
  await page.goto(`/?g=${game(2).id}`);
  await expect(activeTitle(page)).toHaveText(game(2).title);
  await expect.poll(() => position(page)).toBe(2);
  await expect(page.locator('iframe')).toHaveCount(framesAt(2));
  await expect.poll(() => buildFrames(page).map(gameIdOf)).toContainEqual(game(2).id);
  await expect(activeHost(page).locator('iframe')).toHaveAttribute('src', buildUrl(game(2)));

  await page.keyboard.press('ArrowDown');
  await expect(activeTitle(page)).toHaveText(game(3).title);
  await expect.poll(() => gameParam(page)).toBe(game(3).id);
  await page.reload();
  await expect(activeTitle(page)).toHaveText(game(3).title);
  await expect.poll(() => position(page)).toBe(3);

  await page.goto(`/?host=${game(0).id}`);
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(game(0).title);
  await expect(page.getByTestId('game-card')).toHaveCount(0);
  await expect(page.getByTestId('game-host')).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
});

test('a swipe is never prevented, over the game or over the chrome, and nothing overflows sideways at 375 px', async ({ page }) => {
  await recordTouches(page);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/?debug=1');
  await expect(activeTitle(page)).toHaveText(game(0).title);
  await expect(activeHost(page)).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  const frame = frameOf(page, 0);
  if (!frame) throw new Error('the game frame is missing');
  const feed = await page.getByTestId('feed').boundingBox();
  if (!feed) throw new Error('the feed has no box');

  // Over the game's preview at the first card: a swipe down has nowhere to go. Since v1.1 step 4 the
  // preview is the card's tap layer (a tap there plays), in the feed's own document: the touch reaches
  // it unprevented, the game is told nothing, and a swipe is not a tap (the card stays in preview).
  // During play there is no layer: exit.spec and input-rule.spec prove the frame's side.
  await expect(page.locator('[data-active="true"] [data-testid="card-tap"]')).toHaveCount(1);
  const before = (await page.evaluate(() => window.__feedTouches)).length;
  await swipe(page, 'down', { from: { x: Math.round(feed.x + feed.width / 2), y: Math.round(feed.y + feed.height * 0.4) } });
  const overPreview = (await page.evaluate(() => window.__feedTouches)).slice(before);
  expect(overPreview.filter((t) => t.type === 'touchstart').length, 'the swipe went over the preview').toBeGreaterThanOrEqual(1);
  expect(overPreview.every((t) => !t.defaultPrevented), 'no touch event was prevented over the preview').toBe(true);
  await expect(activeTitle(page)).toHaveText(game(0).title);
  await expect.poll(() => position(page)).toBe(0);
  await expect(active(page), 'a swipe is not a tap: no game started').toHaveAttribute('data-phase', 'preview');

  // Over the chrome (the panel sticker, the feed's own document): a swipe up pages on, unprevented.
  const panel = await page.locator('[data-active="true"] .card__panel').boundingBox();
  if (!panel) throw new Error('the panel has no box');
  await swipe(page, 'up', { from: { x: Math.round(panel.x + panel.width / 2), y: Math.round(panel.y + panel.height / 2) }, distance: Math.round(feed.height * 0.6), steps: 16, durationMs: 240 });
  await expect(activeTitle(page)).toHaveText(game(1).title);
  const pageTouches = await page.evaluate(() => window.__feedTouches);
  expect(pageTouches.filter((t) => t.type === 'touchstart').length, 'the swipe went over the chrome').toBeGreaterThanOrEqual(1);
  expect(pageTouches.every((t) => !t.defaultPrevented), 'no touch event was prevented in the feed').toBe(true);

  const widths = await page.evaluate(() => {
    const scroller = document.querySelector('[data-testid="feed"]');
    if (!scroller) throw new Error('no feed');
    return {
      document: document.documentElement.scrollWidth,
      inner: window.innerWidth,
      feed: scroller.scrollWidth,
      feedClient: scroller.clientWidth,
      rights: [...document.querySelectorAll('[data-testid="game-card"], .card__panel, .card__creator, .card__rail, .card__play')].map((el) => Math.round(el.getBoundingClientRect().right)),
    };
  });
  expect(widths.document, 'no horizontal overflow of the page').toBeLessThanOrEqual(widths.inner);
  expect(widths.feed, 'no horizontal overflow of the feed').toBeLessThanOrEqual(widths.feedClient);
  for (const right of widths.rights) expect(right).toBeLessThanOrEqual(375 + 1);
});

test('the result’s quiet Next (v2.0 step 10+: the keyboard’s, out of sight) pages to the next card on Enter', async ({ page }) => {
  await page.goto('/');
  await expect(activeTitle(page)).toHaveText(game(0).title);
  await expect(activeHost(page)).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  await tapToPlay(page, active(page));
  await expect(active(page)).toHaveAttribute('data-phase', 'playing');

  // The first game (Pop Parade) ends on its own: the result sticker, its quiet Next live.
  const over = active(page).getByTestId('over');
  await expect(over).toBeVisible({ timeout: 20_000 });
  const next = over.getByRole('button', { name: 'Next' });
  await expect(next).not.toHaveAttribute('aria-disabled', 'true');
  await next.focus();
  await page.keyboard.press('Enter');
  await expect(activeTitle(page)).toHaveText(game(1).title);
  await expect.poll(() => gameParam(page)).toBe(game(1).id);
  await expect.poll(() => position(page)).toBe(1);
  await expect(page.locator('iframe')).toHaveCount(2);
  await expect(activeHost(page)).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  await expect(active(page)).toHaveAttribute('data-phase', 'preview');
});
