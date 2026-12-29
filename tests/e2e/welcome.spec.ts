import { expect, test, type Page } from '@playwright/test';
import { entry } from './helpers/chrome';
import { SKY_RUNNER, gameAt as game } from './helpers/games';
import { tap } from './helpers/gestures';
import { tapToPlay } from './helpers/card';
import { handOrder } from './helpers/order';
import { skipTaste } from './helpers/taste';
import { GUEST_KEY, WELCOME_KEY, skipWelcome } from './helpers/welcome';
import { livePreviews } from './helpers/clips';

// Guest play before signup (step 15), on a phone. A first open shows the welcome: the tagline, one
// line, Play as guest and Sign in, all above the fold, nothing sideways, no game loading yet. Play as
// guest lands on the feed with the first card running within the feed's ready budget, remembers the
// choice (a reload goes straight to the feed) and the guest id rides on every sample of the ring. A
// game link skips the welcome; `?welcome=1` and the wordmark (on the screens with a top bar: v1.1 step 1
// took it off the feed) bring it back. Sign in opens the
// Sign in screen (step 24; account.spec proves it) that closes again. The prototype's first test task closes the file. Nothing here
// waits on a game's pacing: the samples in the ring stay after the game has ended.

const READY_BUDGET_MS = 10_000;
const TAGLINE = 'Swipe. Play. No more choosing.';
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
/** The deep-link proof's game: one far down the hand order (any catalog game would do). */
const linked = SKY_RUNNER;

const welcome = (page: Page) => page.getByTestId('welcome');
const playAsGuest = (page: Page) => page.getByRole('button', { name: 'Play as guest' });
const active = (page: Page) => page.locator('[data-testid="game-card"][data-active="true"]');
const activeTitle = (page: Page) => active(page).getByRole('heading', { level: 2 });
const activeHost = (page: Page) => page.locator('[data-active="true"] [data-testid="game-host"]');
const sheet = (page: Page) => page.getByRole('dialog', { name: 'Keep your games' });
const stored = (page: Page, key: string) => page.evaluate((k) => window.localStorage.getItem(k), key);
const guestId = async (page: Page) => (JSON.parse((await stored(page, GUEST_KEY)) ?? '{}') as { id?: string }).id;
const samples = (page: Page) => page.evaluate(() => window.__sapPerf?.samples() ?? []);
const annotate = (type: string, value: number | string | undefined) => test.info().annotations.push({ type, description: String(value) });
const centreOf = async (page: Page, selector: string) => {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`${selector} has no box`);
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
};

/** The welcome's head, line and primary action sit inside the viewport (no scroll to reach them) and nothing overflows sideways. */
async function expectAboveTheFold(page: Page) {
  const seen = await page.evaluate(() => {
    const bottom = (selector: string) => document.querySelector(selector)?.getBoundingClientRect().bottom ?? Infinity;
    const top = (selector: string) => document.querySelector(selector)?.getBoundingClientRect().top ?? -Infinity;
    return {
      height: window.innerHeight,
      width: window.innerWidth,
      scrollWidth: document.documentElement.scrollWidth,
      tops: ['.welcome__title', '.welcome__line', '.welcome__play'].map(top),
      bottoms: ['.welcome__title', '.welcome__line', '.welcome__play'].map(bottom),
      words: document.body.innerText.trim().split(/\s+/).length,
    };
  });
  for (const t of seen.tops) expect(t).toBeGreaterThanOrEqual(0);
  for (const b of seen.bottoms) expect(b, `inside a ${seen.width}×${seen.height} screen`).toBeLessThanOrEqual(seen.height);
  expect(seen.scrollWidth, 'no horizontal overflow').toBeLessThanOrEqual(seen.width);
  expect(seen.words, 'about 80 words at most on the screen').toBeLessThanOrEqual(80);
}

// The catalog in hand order (step 17): the first card is the catalog's first (order.spec proves the shuffle).
test.beforeEach(async ({ page }) => {
  await handOrder(page);
  // These proofs go from the welcome to the feed and count its cards: the mood question counts as answered
  // (no mood card in the feed; since v1.1 step 5 Play as guest lands on the first game anyway, mood.spec).
  await skipTaste(page);
});

test('a first open shows the welcome: the promise, Play as guest and Sign in above the fold at phone and desktop sizes, no game loading', async ({ page }) => {
  await page.goto('/');
  await expect(welcome(page).getByRole('heading', { level: 2 })).toHaveText(TAGLINE);
  await expect(welcome(page).getByText(/One tiny game per screen/)).toBeVisible();
  await expect(playAsGuest(page)).toBeVisible();
  await expect(welcome(page).getByRole('button', { name: 'Sign in' })).toBeVisible();
  await expect(page.getByTestId('feed')).toHaveCount(0);
  await expect(page.locator('iframe'), 'no game runs behind the welcome').toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Swipe And Play' })).toHaveAttribute('aria-current', 'page');
  await page.evaluate(() => document.fonts.ready);
  await expectAboveTheFold(page);
  expect(await guestId(page), 'a random guest id from the first visit').toMatch(UUID_V4);
  expect(await stored(page, WELCOME_KEY)).toBeNull();

  await page.setViewportSize({ width: 1280, height: 800 });
  await expectAboveTheFold(page);
});

// Fixed 2026-12-08: the fan's `min-height` was a flat 300px (apps/web/src/styles/welcome.css), so at 375x667 Play as guest
// ended at 680px, below the fold; it now gives way to a third of the screen.
test('the welcome fits a small phone (375x667): the promise and Play as guest above the fold', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 });
  await page.goto('/');
  await expect(playAsGuest(page)).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  await expectAboveTheFold(page);
});

test('Play as guest reaches the feed with the first card running within the ready budget, stamps the guest id on the ring, and a reload goes straight to the feed', async ({ page }) => {
  await livePreviews(page); // step 22: the ready budget is the live preview's (a clip card holds its frame)
  await page.goto('/');
  await expect(playAsGuest(page)).toBeVisible();
  const id = await guestId(page);
  expect(id).toMatch(UUID_V4);
  // Behind the welcome the app reads the catalog (the feed mounts on the loaded list). (The merge with mMiner, 2026-12-08:
  // the first game's engine JSON prefetch went with the engine; a build has no entry JSON to warm, `prefetchEntry` in
  // apps/web/src/feed/prefetch.ts returns null for one.)
  await expect.poll(() => page.evaluate(() => performance.getEntriesByType('resource').some((e) => e.name.includes('/catalog/index.json')))).toBe(true);
  await expect(page.locator('iframe'), 'no game runs behind the welcome').toHaveCount(0);
  const started = Date.now();
  await playAsGuest(page).click();
  await expect(welcome(page)).toHaveCount(0);
  await expect(activeTitle(page)).toHaveText(game(0).title);
  await expect(activeHost(page)).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  annotate('play-as-guest-to-running-ms', Date.now() - started);
  await expect(page.locator('[data-active="true"] .card__play'), 'focus on the first card’s (quiet) Play').toBeFocused();
  expect(await stored(page, WELCOME_KEY)).toBe('1');

  await expect.poll(() => samples(page).then((all) => all.some((s) => s.metric === 'preview-ready'))).toBe(true);
  const ring = await samples(page);
  annotate('preview-ready-ms', ring.find((s) => s.metric === 'preview-ready')?.ms);
  expect(ring.length).toBeGreaterThan(0);
  for (const sample of ring) expect(sample.who, `${sample.metric} carries the guest id`).toBe(id);

  await page.reload();
  await expect(activeTitle(page)).toHaveText(game(0).title);
  await expect(welcome(page)).toHaveCount(0);
  expect(await guestId(page), 'the same guest after a reload').toBe(id);
});

test('a game link (/?g=<id>) skips the welcome and opens that game: the link is the invitation', async ({ page }) => {
  await page.goto(`/?g=${linked.id}`);
  await expect(activeTitle(page)).toHaveText(linked.title);
  await expect(welcome(page)).toHaveCount(0);
  // A clip game: its preview is the clip, the frame held ready behind it (step 12).
  await expect(active(page)).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
  expect(await stored(page, WELCOME_KEY), 'the visitor has not chosen yet').toBeNull();
});

test('?welcome=1 shows it again to a returning visitor; the wordmark (on the profile, v1.1 step 1: none over the feed) opens it and Back returns there, then to the feed', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('/?welcome=1');
  await expect(welcome(page)).toBeVisible();
  await playAsGuest(page).click();
  await expect(activeTitle(page)).toHaveText(game(0).title);
  await expect.poll(() => new URL(page.url()).searchParams.get('welcome')).toBeNull();
  await expect(page.getByRole('banner').getByRole('link', { name: 'Swipe And Play' }), 'no wordmark over the feed').toHaveCount(0);

  await entry(page, 'Profile').click();
  await expect(page.getByTestId('profile')).toBeVisible();
  await page.getByRole('banner').getByRole('link', { name: 'Swipe And Play' }).click();
  await expect(welcome(page)).toBeVisible();
  await expect(page.locator('iframe')).toHaveCount(0);
  expect(new URL(page.url()).searchParams.get('welcome')).toBe('1');
  await page.evaluate(() => window.history.back());
  await expect(welcome(page)).toHaveCount(0);
  await expect(page.getByTestId('profile')).toBeVisible();
  await page.getByTestId('tab-bar').getByRole('link', { name: 'Feed', exact: true }).click(); // v1.1 step 2: the tab bar, not a Back pill
  await expect(activeTitle(page)).toHaveText(game(0).title);
});

test('the Sign in screen (step 24) opens and closes, on the welcome and (step 30) on the profile, where the top bar’s Profile entry took Sign in’s place', async ({ page }) => {
  await livePreviews(page); // step 22: a running preview on the feed (a clip card holds its frame anyway)
  await page.goto('/');
  const signIn = welcome(page).getByRole('button', { name: 'Sign in' });
  await signIn.click();
  await expect(sheet(page)).toBeVisible();
  await expect(sheet(page)).toContainText('Your best scores and the games you played');
  await expect(sheet(page)).toContainText('guest id');
  await expect(page.getByRole('main')).toHaveAttribute('inert', '');
  await expect(sheet(page).getByRole('button', { name: 'Not now' })).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);
  await expect(signIn).toBeFocused();
  await signIn.click();
  await sheet(page).getByRole('button', { name: 'Not now' }).click();
  await expect(sheet(page)).toHaveCount(0);

  // Play as guest lies right under Not now: at once it would be the second half of a double tap, which goes nowhere (shell/ghostTap.ts, 400 ms).
  await page.waitForTimeout(500);
  await playAsGuest(page).click();
  await expect(activeHost(page)).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  await expect(page.getByRole('button', { name: 'Sign in' }), 'the feed carries Profile instead').toHaveCount(0);
  await entry(page, 'Profile').click();
  await expect(page.locator('iframe'), 'the profile replaces the feed: no game runs under the sheet').toHaveCount(0);
  const profileSignIn = page.getByTestId('profile').getByRole('button', { name: 'Sign in' });
  await profileSignIn.click();
  await expect(sheet(page)).toBeVisible();
  await expect(page.getByRole('main')).toHaveAttribute('inert', '');
  await sheet(page).getByRole('button', { name: 'Not now' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(profileSignIn).toBeFocused();
  await page.getByTestId('tab-bar').getByRole('link', { name: 'Feed', exact: true }).click(); // v1.1 step 2: the tab bar, not a Back pill
  await expect(activeHost(page)).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
});

test('the prototype’s first task: you just opened the app and want to play right now without an account; start playing', async ({ page }) => {
  await page.goto('/');
  await expect(playAsGuest(page)).toBeVisible();
  await tap(page, await centreOf(page, '.welcome__play'));
  await expect(activeTitle(page)).toHaveText(game(0).title);
  await expect(page.locator('input'), 'nothing asks for an account').toHaveCount(0);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  // v2.0 step 10+: one tap on the card's screen plays (no Play pill).
  await tapToPlay(page, page.locator('[data-testid="game-card"][data-active="true"]'));
  // Success = reaching play: the first frame in play mode, from the ring (it stays after the game ends).
  await expect.poll(() => samples(page).then((all) => all.find((s) => s.metric === 'time-to-play' && s.gameId === game(0).id)?.ms), { timeout: READY_BUDGET_MS }).toBeGreaterThan(0);
  annotate('time-to-play-ms', (await samples(page)).find((s) => s.metric === 'time-to-play')?.ms);
});
