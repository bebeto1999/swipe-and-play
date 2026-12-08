import { expect, test, type Locator, type Page } from '@playwright/test';
import { tab, tabBar } from './helpers/chrome';
import { tap } from './helpers/gestures';
import { tapToPlay } from './helpers/card';
import { handOrder } from './helpers/order';
import { skipWelcome } from './helpers/welcome';

// v1.1 step 2 (`soctabs`): the bottom tab bar on the phone. Feed, Discover, + Create (dead centre),
// Activity, Profile: on every tab (translucent over a game card, solid elsewhere), hidden while a game
// plays and back with the sticker; one history entry above the home, so the phone's back from any tab
// lands on the Feed (the swipe arm's home) or Discover (the grid arm's). A game opened from Discover has
// no feed swipe: its faint pause corner stops the run in place, and the bar takes the player back.
// Pacing-independent: a run is proved by the card's phase; the mid-run proof plays a flick game, which
// runs its level's clock (well over the seconds a tap needs) when nothing is thrown.

const READY_BUDGET_MS = 10_000;
/** A game that runs on while nothing is done (branch app-without-engine, 2026-12-07: Meldrop, an outside build, in place of
 * the engine's Backyard Hoops). */
const LONG_RUN = 'meldrop';

const centreOf = async (locator: Locator) => {
  const box = await locator.boundingBox();
  if (!box) throw new Error('no box');
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
};
const tapOn = async (page: Page, locator: Locator) => tap(page, await centreOf(locator));
const activeCard = (page: Page) => page.locator('[data-active="true"] [data-testid="game-card"]');
const current = (page: Page) => tabBar(page).locator('[aria-current="page"]');
type SeenEvent = { name: string; data: unknown };
const tracked = (page: Page) => page.evaluate(() => (window as unknown as { __sapEvents?: { recent(): SeenEvent[] } }).__sapEvents?.recent() ?? []);
const nav = async (page: Page) => (await tracked(page)).filter((e) => e.name === 'nav').map((e) => e.data);

test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
  await handOrder(page);
});

test('the tab bar on every tab: over the feed translucent, solid elsewhere; + Create opens its root with Make your own and Submit a game, Activity says it is empty, Profile holds Saved and Settings; the back from any tab lands on the feed', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/');
  await expect(activeCard(page)).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
  await expect(tabBar(page)).toHaveAttribute('data-variant', 'overlay');
  await expect(current(page)).toHaveText('Feed');

  // + Create: the create root, no way back on it (it is a tab's root). The merge with mMiner (2026-12-08): "Make your own" (the
  // Studio at /studio/; a guest is asked to sign in first) sits above "Made a game elsewhere?" and Submit a game.
  await tapOn(page, tab(page, 'Create'));
  await expect(page.getByTestId('create')).toBeVisible();
  await expect(page.getByTestId('create-new')).toHaveCount(0);
  const maker = page.getByTestId('create-maker-signin');
  await expect(maker, 'a guest: sign in to make games').toHaveText('Sign in to make games');
  await expect(page.getByTestId('create-maker')).toHaveCount(0);
  await expect(page.getByTestId('create-submit')).toBeVisible();
  const [makerBox, submitBox] = [await maker.boundingBox(), await page.getByTestId('create-submit').boundingBox()];
  expect(makerBox && submitBox && makerBox.y < submitBox.y, 'Make your own above Submit a game').toBe(true);
  await expect(page.getByTestId('sub-back')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Back to/ })).toHaveCount(0);
  await expect(tabBar(page)).toHaveAttribute('data-variant', 'solid');
  await expect(current(page)).toHaveText('Create');
  expect(new URL(page.url()).searchParams.get('create')).toBe('1');

  // Activity: a new guest's honest empty state.
  await tapOn(page, tab(page, 'Activity'));
  const empty = page.getByTestId('activity-empty');
  await expect(empty).toBeVisible();
  await expect(empty).toContainText('Nothing here yet');
  await expect(page.getByTestId('activity-likes-line'), 'the likes on your games went with the makers').toHaveCount(0);
  await expect(current(page)).toHaveText('Activity');

  // Profile: the profile, Saved beside it as a sub-tab, Settings an entry on it.
  await tapOn(page, tab(page, 'Profile'));
  await expect(page.getByTestId('profile')).toBeVisible();
  const subtabs = page.getByTestId('profile-tabs');
  await expect(subtabs.getByRole('link')).toHaveText(['Played', 'Saved']);
  await expect(page.getByTestId('profile-settings')).toBeVisible();
  await tapOn(page, subtabs.getByRole('link', { name: 'Saved' }));
  await expect(page.getByTestId('saved')).toBeVisible();
  await expect(current(page), 'Saved is in the Profile tab').toHaveText('Profile');
  await tapOn(page, subtabs.getByRole('link', { name: 'Played' }));
  await tapOn(page, page.getByTestId('profile-settings'));
  await expect(page.getByTestId('settings')).toBeVisible();
  await expect(page.getByTestId('sub-back')).toHaveAttribute('aria-label', 'Back to your profile');
  await page.goBack();
  await expect(page.getByTestId('profile')).toBeVisible();

  // Discover, then the phone's back: the feed (one entry above it, never out of the app).
  await tapOn(page, tab(page, 'Discover'));
  await expect(page.getByTestId('grid')).toBeVisible();
  await expect(current(page)).toHaveText('Discover');
  await page.goBack();
  await expect(activeCard(page)).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
  await expect(current(page)).toHaveText('Feed');
  expect(new URL(page.url()).searchParams.get('discover')).toBeNull();
  await expect.poll(() => nav(page)).toEqual([
    { tab: 'create', from: 'feed' },
    { tab: 'activity', from: 'create' },
    { tab: 'profile', from: 'activity' },
    { tab: 'discover', from: 'profile' },
    { tab: 'feed', from: 'discover' },
  ]);
});

test('the bar hides while a feed game plays (inert: the game gets the touches) and comes back with the sticker', async ({ page }) => {
  await page.goto('/');
  const card = activeCard(page);
  await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
  await tapToPlay(page, card);
  await expect(card).toHaveAttribute('data-phase', /^(playing|over)$/);
  if ((await card.getAttribute('data-phase')) === 'playing') {
    await expect(tabBar(page)).toHaveAttribute('data-hidden', 'true');
    await expect(tabBar(page)).toHaveAttribute('inert', '');
    await page.keyboard.press('Escape');
  }
  await expect(card).toHaveAttribute('data-phase', /^(paused|over)$/);
  await expect(tabBar(page)).not.toHaveAttribute('data-hidden', 'true');
  await expect(tabBar(page)).toHaveCSS('opacity', '1');
});

test('a game opened from Discover is left mid-run with the pause corner: the Paused sticker, the bar back, Discover goes back to the grid', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/?discover=1');
  const grid = page.getByTestId('grid');
  await expect(grid).toBeVisible();
  const tile = grid.locator(`li[data-game="${LONG_RUN}"] [data-testid="tile"]`);
  await tile.scrollIntoViewIfNeeded();
  await tapOn(page, tile);
  const player = page.getByTestId('grid-player');
  const card = player.getByTestId('game-card');
  await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
  await expect(tabBar(page)).toHaveAttribute('data-variant', 'overlay');
  await expect(player.getByTestId('pause-corner'), 'only in play').toHaveCount(0);
  await tapToPlay(page, card);
  await expect(card).toHaveAttribute('data-phase', 'playing');
  // In play: the bar and the Back are gone (inert), the pause corner is there, faint, at the top right.
  await expect(tabBar(page)).toHaveAttribute('data-hidden', 'true');
  await expect(player.getByTestId('player-corner')).toHaveAttribute('data-hidden', 'true');
  const pause = player.getByTestId('pause-corner');
  await expect(pause).toBeVisible();
  await expect(pause).toHaveAttribute('aria-label', 'Pause the game');
  const box = await pause.boundingBox();
  const viewport = page.viewportSize();
  expect(box && viewport && box.y < 60 && box.x > viewport.width / 2, 'the top right corner').toBe(true);
  expect(box && box.width >= 44 && box.height >= 44, 'a 44px target').toBe(true);
  expect(Number(await pause.evaluate((el) => getComputedStyle(el).opacity)), 'faint').toBeLessThan(1);
  await tapOn(page, pause);
  await expect(card).toHaveAttribute('data-phase', 'paused');
  await expect(card.getByTestId('paused')).toBeVisible();
  await expect(tabBar(page)).not.toHaveAttribute('data-hidden', 'true');
  await expect(player.getByTestId('player-corner')).not.toHaveAttribute('data-hidden', 'true');
  // The tab shown, tapped: back to its root (the grid), the run closed as the stop it was.
  await tapOn(page, tab(page, 'Discover'));
  await expect(player).toHaveCount(0);
  await expect(grid).toBeVisible();
  await expect(page.locator('iframe')).toHaveCount(0);
  const exits = (await tracked(page)).filter((e) => e.name === 'play-exit').map((e) => e.data as { reason: string });
  expect(exits.map((e) => e.reason)).toEqual(['handle']);
  // One entry above the feed still: the back lands on the feed.
  await page.goBack();
  await expect(activeCard(page)).toBeVisible();
});

test('the arms land on their own tab with the same bar: the grid arm on Discover, the swipe arm on the Feed', async ({ page }) => {
  await page.goto('/?variant=grid');
  await expect(page.getByTestId('grid')).toBeVisible();
  await expect(page.getByTestId('shell')).toHaveAttribute('data-arm', 'grid');
  await expect(current(page)).toHaveText('Discover');
  await expect(tabBar(page).getByRole('link')).toHaveText(['Feed', 'Discover', 'Create', 'Activity', 'Profile']);
  // The grid arm's Feed is a tab above its home: the back lands on Discover.
  await tapOn(page, tab(page, 'Feed'));
  await expect(activeCard(page)).toBeVisible();
  expect(new URL(page.url()).searchParams.get('feed')).toBe('1');
  await page.goBack();
  await expect(page.getByTestId('grid')).toBeVisible();

  await page.goto('/?variant=swipe');
  await expect(activeCard(page)).toBeVisible();
  await expect(page.getByTestId('shell')).toHaveAttribute('data-arm', 'swipe');
  await expect(current(page)).toHaveText('Feed');
  await expect(tabBar(page).getByRole('link')).toHaveText(['Feed', 'Discover', 'Create', 'Activity', 'Profile']);
});
