import { expect, test, type Locator, type Page } from '@playwright/test';
import { profileGridTab, tab, tabBar } from './helpers/chrome';
import { tap } from './helpers/gestures';
import { tapToPlay } from './helpers/card';
import { handOrder } from './helpers/order';
import { skipWelcome } from './helpers/welcome';

// v1.1 step 2 (`soctabs`; part 4a): the bottom tab bar on the phone. Home, Feed, + Create (dead centre),
// Activity, Profile: on every tab (translucent over a game card, solid elsewhere), hidden while a game
// plays and back with the sticker; one history entry above the landing, so the phone's back from any tab
// lands on Home (every player's landing since part 4a; the feed specs' dev hook makes it the Feed). A game opened
// from a list (Saved here) has no feed swipe: its faint pause corner stops the run in place, and the bar takes the
// player back.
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

  // Profile: the profile, its grid's tabs (2026-12-09: Games, Liked, Saved; See all saved swaps in the Saved screen), Settings an entry on it.
  await tapOn(page, tab(page, 'Profile'));
  await expect(page.getByTestId('profile')).toBeVisible();
  await expect(page.getByTestId('profile-grid-tabs').getByRole('tab')).toHaveText(['Games', 'Liked', 'Saved']);
  await expect(page.getByTestId('profile-settings')).toBeVisible();
  await tapOn(page, profileGridTab(page, 'Saved'));
  await expect(profileGridTab(page, 'Saved')).toHaveAttribute('aria-selected', 'true');
  await tapOn(page, page.getByTestId('profile-saved-all'));
  await expect(page.getByTestId('saved')).toBeVisible();
  await expect(current(page), 'Saved is in the Profile tab').toHaveText('Profile');
  await tapOn(page, page.getByRole('button', { name: 'Back to your profile' }));
  await expect(page.getByTestId('profile')).toBeVisible();
  await tapOn(page, page.getByTestId('profile-settings'));
  await expect(page.getByTestId('settings')).toBeVisible();
  await expect(page.getByTestId('sub-back')).toHaveAttribute('aria-label', 'Back to your profile');
  await page.goBack();
  await expect(page.getByTestId('profile')).toBeVisible();

  // Home (a tab above the feed's landing here), then the phone's back: the feed (one entry above it, never out of the app).
  await tapOn(page, tab(page, 'Home'));
  await expect(page.getByTestId('home')).toBeVisible();
  await expect(current(page)).toHaveText('Home');
  expect(new URL(page.url()).searchParams.get('home')).toBe('1');
  await page.goBack();
  await expect(activeCard(page)).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
  await expect(current(page)).toHaveText('Feed');
  expect(new URL(page.url()).searchParams.get('home')).toBeNull();
  await expect.poll(() => nav(page)).toEqual([
    { tab: 'create', from: 'feed' },
    { tab: 'activity', from: 'create' },
    { tab: 'profile', from: 'activity' },
    { tab: 'home', from: 'profile' },
    { tab: 'feed', from: 'home' },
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

test('a game opened from Saved is left mid-run with the pause corner: the Paused sticker, the bar back, Profile goes back to its root', async ({ page }) => {
  test.setTimeout(60_000);
  // Dev builds: `?saved=1&seed=<id>` saves that game first (part 4a: the grid this spec opened games from went).
  await page.goto(`/?saved=1&seed=${LONG_RUN}`);
  const grid = page.getByTestId('saved');
  await expect(grid).toBeVisible();
  const tile = grid.locator(`li[data-game="${LONG_RUN}"] [data-testid="tile"]`);
  await tile.scrollIntoViewIfNeeded();
  await tapOn(page, tile);
  const player = page.getByTestId('saved-player');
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
  // The tab shown, tapped: back to its root (the profile), the run closed as the stop it was.
  await tapOn(page, tab(page, 'Profile'));
  await expect(player).toHaveCount(0);
  await expect(page.getByTestId('profile')).toBeVisible();
  await expect(page.locator('iframe')).toHaveCount(0);
  const exits = (await tracked(page)).filter((e) => e.name === 'play-exit').map((e) => e.data as { reason: string });
  expect(exits.map((e) => e.reason)).toEqual(['handle']);
  // One entry above the feed still: the back lands on the feed.
  await page.goBack();
  await expect(activeCard(page)).toBeVisible();
});

test('Home, the landing (part 4a): every player lands on it with the same bar; the Feed is a tab above it (its back lands on Home); a game link is the Feed with Home under it', async ({ page }) => {
  // The production landing: the feed specs' hook (set by the beforeEach) taken off again.
  await page.addInitScript(() => {
    delete window.__sapLanding;
  });
  await page.goto('/');
  await expect(page.getByTestId('home')).toBeVisible();
  await expect(page.getByTestId('shell')).not.toHaveAttribute('data-arm', /.*/);
  await expect(current(page)).toHaveText('Home');
  await expect(tabBar(page).getByRole('link')).toHaveText(['Home', 'Feed', 'Create', 'Activity', 'Profile']);
  await expect(tabBar(page)).toHaveAttribute('data-variant', 'solid');
  await tapOn(page, tab(page, 'Feed'));
  await expect(activeCard(page)).toBeVisible();
  expect(new URL(page.url()).searchParams.get('feed')).toBe('1');
  await page.goBack();
  await expect(page.getByTestId('home')).toBeVisible();
  expect(new URL(page.url()).search).toBe('');

  await page.goto(`/?g=${LONG_RUN}`);
  await expect(page.locator(`li[data-active="true"][data-game="${LONG_RUN}"]`)).toBeVisible({ timeout: READY_BUDGET_MS });
  await expect(current(page)).toHaveText('Feed');
  await page.goBack();
  await expect(page.getByTestId('home')).toBeVisible();
  await expect(current(page)).toHaveText('Home');
});
