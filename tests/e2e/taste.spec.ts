import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { tap } from './helpers/gestures';
import { feedSeed } from './helpers/order';
import { TASTE_KEY } from './helpers/taste';
import { swipeArm } from './helpers/variant';
import { WELCOME_KEY } from './helpers/welcome';
import { entry } from './helpers/chrome';

// The mood-and-session screen (step 20) on a phone. A new player meets it right after Play as guest:
// up to three moods as chips and how long they have, Start playing or Skip. It fits one screen with
// nothing to scroll, Skip lands on the feed in one tap, picks seed the feed's first card (a pick where
// the catalog allows it, short when the player has a couple of minutes), the answer is logged as
// `taste` and coded on `feed-order`, kept on the device (a reload goes straight to the feed) and
// reachable again from the welcome. Nothing here waits on a game: only the cards' order and the
// screen's controls are read. Every other spec skips the screen (`skipTaste`, through `skipWelcome`).

type Entry = { id: string; template: string; tags: string[]; length: 'short' | 'medium'; handleMode?: boolean };
type SeenEvent = { name: string; game?: string; data: Record<string, unknown> };

const CATALOG = path.resolve(__dirname, '../../apps/web/public/catalog/index.json');
const games = (JSON.parse(readFileSync(CATALOG, 'utf8')) as { games: Entry[] }).games;
const byId = new Map(games.map((g) => [g.id, g]));
const TEMPLATES = new Set(games.map((g) => g.template));
/** The feed-order code of a taste of `aim` with a couple of minutes (`tasteCode` in @sap/shared: mask 4 × 4 + 1). */
const AIM_COUPLE_CODE = 17;

const taste = (page: Page) => page.getByTestId('taste');
const feed = (page: Page) => page.getByTestId('feed');
const playAsGuest = (page: Page) => page.getByRole('button', { name: 'Play as guest' });
const chip = (page: Page, label: string) => taste(page).getByRole('button', { name: label, exact: true });
const activeId = (page: Page) => page.locator('li[data-active="true"]').getAttribute('data-game');
const dealt = (page: Page) => page.locator('li[data-game]').evaluateAll((items) => items.map((li) => li.getAttribute('data-game') ?? ''));
const tracked = (page: Page) => page.evaluate(() => (window as unknown as { __sapEvents?: { recent(): SeenEvent[] } }).__sapEvents?.recent() ?? []);
const named = (page: Page, name: string) => tracked(page).then((all) => all.filter((e) => e.name === name));
const stored = (page: Page, key: string) => page.evaluate((k) => window.localStorage.getItem(k), key);
const centreOf = async (page: Page, selector: string) => {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`${selector} has no box`);
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
};

/** Nothing flushes on its own: the pipeline's recent events stay readable (as events.spec does). */
async function holdEvents(page: Page) {
  await page.addInitScript(() => {
    (window as unknown as { __sapEventsHold?: boolean }).__sapEventsHold = true;
  });
}

/** The screen fits the viewport: the head at the top, Skip above the bottom, no scroll either way, about 80 words at most. */
async function expectOneScreen(page: Page) {
  const seen = await page.evaluate(() => ({
    height: window.innerHeight,
    width: window.innerWidth,
    scrollHeight: document.documentElement.scrollHeight,
    scrollWidth: document.documentElement.scrollWidth,
    top: document.querySelector('.taste__title')?.getBoundingClientRect().top ?? -1,
    bottom: document.querySelector('.taste__skip')?.getBoundingClientRect().bottom ?? Infinity,
    words: document.body.innerText.trim().split(/\s+/).length,
  }));
  expect(seen.top).toBeGreaterThanOrEqual(0);
  expect(seen.bottom, `Skip inside a ${seen.width}×${seen.height} screen`).toBeLessThanOrEqual(seen.height);
  expect(seen.scrollHeight, 'nothing to scroll').toBeLessThanOrEqual(seen.height);
  expect(seen.scrollWidth, 'no horizontal overflow').toBeLessThanOrEqual(seen.width);
  expect(seen.words, 'the welcome’s 80-word rule').toBeLessThanOrEqual(80);
}

test.beforeEach(async ({ page }) => {
  await swipeArm(page); // the feed arm of step 18's test (the grid takes the same order)
  await holdEvents(page);
});

test('a new player meets the screen after Play as guest, on one screen; Skip lands on the feed in one tap; a reload goes straight to the feed', async ({ page }) => {
  await page.goto('/');
  await playAsGuest(page).click();
  await expect(taste(page)).toBeVisible();
  await expect(taste(page).getByRole('heading', { level: 2 })).toHaveText('What’s your mood?');
  await expect(feed(page), 'the feed waits for the answer').toHaveCount(0);
  await expect(page.locator('iframe'), 'no game runs behind the screen').toHaveCount(0);
  await expect(taste(page).getByRole('group').getByRole('button')).toHaveCount(6);
  await expect(page.getByRole('banner').getByRole('button', { name: 'Sign in' }), 'onboarding: no Sign in in the bar').toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  await expectOneScreen(page);
  await page.setViewportSize({ width: 375, height: 667 });
  await expectOneScreen(page);
  await page.setViewportSize({ width: 412, height: 915 });

  await tap(page, await centreOf(page, '.taste__skip'));
  await expect(feed(page)).toBeVisible();
  await expect(taste(page)).toHaveCount(0);
  await expect(page.locator('li[data-game]')).toHaveCount(games.length);
  expect(JSON.parse((await stored(page, TASTE_KEY)) ?? 'null')).toEqual({ moods: [], skipped: true });
  expect(await stored(page, WELCOME_KEY)).toBe('1');
  await expect.poll(() => tracked(page).then((all) => all.map((e) => e.name).filter((n) => n !== 'impression'))).toEqual(['app-open', 'variant', 'welcome-play', 'taste', 'feed-order']);
  expect((await named(page, 'taste'))[0]?.data).toEqual({ moods: [], skipped: true });
  expect((await named(page, 'feed-order'))[0]?.data.taste, 'a skip steers nothing').toBeUndefined();

  await page.reload();
  await expect(feed(page)).toBeVisible();
  await expect(taste(page)).toHaveCount(0);
  await expect(page.getByTestId('welcome')).toHaveCount(0);
});

test('picks and a time, then Start: the first card matches a pick and is short, the order keeps every template up front, the taste is logged and coded', async ({ page }) => {
  await feedSeed(page, 20_201);
  await page.goto('/');
  await playAsGuest(page).click();
  await chip(page, 'Aim').click();
  await expect(chip(page, 'Aim')).toHaveAttribute('aria-pressed', 'true');
  await taste(page).getByLabel('How long have you got?').selectOption('couple');
  await taste(page).getByRole('button', { name: 'Start playing' }).click();
  await expect(feed(page)).toBeVisible();
  await expect(page.locator('li[data-game]')).toHaveCount(games.length);

  const order = await dealt(page);
  const first = byId.get(order[0] ?? '');
  expect(first?.tags, `${first?.id} first`).toContain('aim');
  expect(first?.length, 'a couple of minutes: a short game').toBe('short');
  expect(first?.handleMode, 'the handle-mode stand-in stays out of the opening').toBeUndefined();
  expect(await activeId(page)).toBe(order[0]);
  // The variety rule still holds: every order key (the engine templates and the builds' html5, step 21) in the first cards.
  expect(new Set(order.slice(0, TEMPLATES.size).map((id) => byId.get(id)?.template)), 'the variety rule still holds').toEqual(TEMPLATES);
  expect(new Set(order.slice(0, 3).map((id) => byId.get(id)?.template)).size).toBe(3);
  const opening = order.slice(0, 5).map((id) => byId.get(id)!);
  for (const card of opening.slice(0, 3)) {
    const sameTemplate = games.filter((g) => g.template === card.template && !g.handleMode);
    // Each template's first card is its best fit: aim when the template has an aim game, else short.
    if (sameTemplate.some((g) => g.tags.includes('aim'))) expect(card.tags, card.id).toContain('aim');
    else expect(card.length, card.id).toBe('short');
  }

  await expect.poll(() => named(page, 'taste').then((all) => all.map((e) => e.data))).toEqual([{ moods: ['aim'], time: 'couple' }]);
  expect((await named(page, 'feed-order')).map((e) => e.data.taste)).toEqual([AIM_COUPLE_CODE]);
  expect(JSON.parse((await stored(page, TASTE_KEY)) ?? 'null')).toEqual({ moods: ['aim'], time: 'couple' });

  await page.reload();
  await expect(feed(page)).toBeVisible();
  await expect(taste(page)).toHaveCount(0);
  await expect(page.locator('li[data-game]')).toHaveCount(games.length);
  expect(await dealt(page), 'the same deal after a reload').toEqual(order);
  await expect.poll(() => named(page, 'feed-order').then((all) => all.map((e) => e.data.taste)), 'the taste is still on the plan').toEqual([AIM_COUPLE_CODE]);
});

test('three moods at most; the welcome (About) leads back to the screen with the picks kept, and Skip there clears them', async ({ page }) => {
  await page.goto('/');
  await playAsGuest(page).click();
  for (const label of ['Chill', 'Silly', 'Brainy']) await chip(page, label).click();
  await expect(chip(page, 'Rhythm')).toHaveAttribute('aria-disabled', 'true');
  await chip(page, 'Rhythm').click({ force: true }); // aria-disabled: Playwright would wait for it to be enabled; a finger just taps
  await expect(chip(page, 'Rhythm'), 'a fourth is refused').toHaveAttribute('aria-pressed', 'false');
  await chip(page, 'Chill').click();
  await expect(chip(page, 'Rhythm')).not.toHaveAttribute('aria-disabled', 'true');
  await chip(page, 'Chill').click();
  await taste(page).getByRole('button', { name: 'Start playing' }).click();
  await expect(feed(page)).toBeVisible();
  expect(JSON.parse((await stored(page, TASTE_KEY)) ?? 'null')).toEqual({ moods: ['silly', 'brainy', 'chill'] });

  // v1.1 step 1: no top bar over the feed; the wordmark (About) is on the profile's bar.
  await entry(page, 'Profile').click();
  await expect(page.getByTestId('profile')).toBeVisible();
  await page.getByRole('link', { name: 'Swipe And Play' }).click();
  await expect(page.getByTestId('welcome')).toBeVisible();
  await page.getByRole('link', { name: 'Change your moods' }).click();
  await expect(taste(page)).toBeVisible();
  expect(new URL(page.url()).searchParams.get('taste')).toBe('1');
  for (const label of ['Chill', 'Silly', 'Brainy']) await expect(chip(page, label)).toHaveAttribute('aria-pressed', 'true');
  await taste(page).getByRole('button', { name: 'Skip' }).click();
  await expect(feed(page)).toBeVisible();
  expect(new URL(page.url()).searchParams.get('taste')).toBeNull();
  expect(JSON.parse((await stored(page, TASTE_KEY)) ?? 'null')).toEqual({ moods: [], skipped: true });
  expect((await named(page, 'taste')).map((e) => e.data)).toEqual([{ moods: ['silly', 'brainy', 'chill'] }, { moods: [], skipped: true }]);
});
