import { devices, expect, test, type Browser, type Page } from '@playwright/test';
import { catalog } from './helpers/games';
import { feedSeed } from './helpers/order';
import { skipTaste } from './helpers/taste';
import { swipeArm } from './helpers/variant';
import { skipWelcome } from './helpers/welcome';
import { WEB_ORIGIN } from './playwright.config';

// The recommendation feed v0.1 (step 17) on a phone: a logged shuffle of the hand-made catalog. The order is seeded
// per tab session (kept across a reload, reshuffled by a new session) and logged once per app open as `feed-order`
// (seed, rule, mode, catalog hash, opening), each `impression` carrying the card's place in it. A deep link puts its
// game first and keeps the rest in the session's order; `?order=hand` keeps the hand order (the switch the other
// specs use through `handOrder`). Random seeds are never relied on: two sessions get two fixed seeds through the dev
// hook (`feedSeed`). The merge with mMiner (2026-12-08): every catalog game is a third-party build, so all share one
// order key (`html5`) and the template-variety proofs (every template within the first cards, never two of a
// template in a row) have nothing left to vary; what the variety opening still does for a new player is deal a game
// without handle mode first (the swipe before its exception).

type SeenEvent = { name: string; game?: string; session: string; data: Record<string, unknown> };

const games = catalog;
const HAND = games.map((g) => g.id);
const handleMode = new Set(games.filter((g) => g.handleMode).map((g) => g.id));
if (handleMode.size === 0 || handleMode.size === games.length) throw new Error('the opening proof needs games with and without handle mode');
/** A new player's first card has no handle mode (`varietyOpening` in apps/web/src/feed/order.ts). */
const expectOpening = (order: string[]) => {
  expect(handleMode.has(order[0] ?? ''), `the first card (${order[0]}) is not a handle-mode game`).toBe(false);
};

/** The feed's games in the order it deals them (every item carries its game id). */
const dealt = (page: Page) => page.locator('li[data-game]').evaluateAll((items) => items.map((li) => li.getAttribute('data-game') ?? ''));
const activeId = (page: Page) => page.locator('li[data-active="true"]').getAttribute('data-game');
const tracked = (page: Page) => page.evaluate(() => (window as unknown as { __sapEvents?: { recent(): SeenEvent[] } }).__sapEvents?.recent() ?? []);
const feedOrders = (page: Page) => tracked(page).then((all) => all.filter((e) => e.name === 'feed-order'));

async function feedReady(page: Page) {
  await expect(page.getByTestId('feed')).toBeVisible();
  await expect(page.locator('li[data-game]')).toHaveCount(games.length);
}

/** Opens the feed in a fresh browser context (a new tab session, empty storage) with `seed`, and reads what it dealt. */
async function dealIn(browser: Browser, seed: number, url = '/') {
  const context = await browser.newContext({ ...devices['Pixel 7'], baseURL: WEB_ORIGIN });
  try {
    const page = await context.newPage();
    await skipWelcome(page);
    await feedSeed(page, seed);
    await page.goto(url);
    await feedReady(page);
    await expect.poll(() => feedOrders(page).then((all) => all.length)).toBe(1);
    return { order: await dealt(page), logged: (await feedOrders(page))[0]?.data, active: await activeId(page) };
  } finally {
    await context.close();
  }
}

test('a fresh visitor: every game once, shuffled, no handle-mode game first, the order logged before the first impression and each impression at its place', async ({ page }) => {
  await swipeArm(page); // the feed arm of step 18's test (a fresh guest may draw the grid)
  await skipTaste(page); // step 20: answered (skipped): the opening is step 17's
  await page.goto('/');
  await page.getByRole('button', { name: 'Play as guest' }).click();
  await feedReady(page);
  const order = await dealt(page);
  expect([...order].sort(), 'every game exactly once').toEqual([...HAND].sort());
  expect(order, 'not the hand order').not.toEqual(HAND);
  expectOpening(order);

  // The first three cards, paged with the keyboard: the impressions name them at positions 0, 1, 2.
  expect(await activeId(page)).toBe(order[0]);
  for (const i of [1, 2]) {
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('li[data-active="true"]')).toHaveAttribute('data-game', order[i] ?? '');
  }
  await expect.poll(() => tracked(page).then((all) => all.filter((e) => e.name === 'impression').length)).toBe(3);
  const events = await tracked(page);
  expect(events.map((e) => e.name).slice(0, 5)).toEqual(['app-open', 'variant', 'welcome-play', 'feed-order', 'impression']);
  expect(events.filter((e) => e.name === 'impression').map((e) => [e.game, e.data.position])).toEqual([
    [order[0], 0],
    [order[1], 1],
    [order[2], 2],
  ]);
  const logged = events.find((e) => e.name === 'feed-order');
  expect(logged?.game, 'an app-level event').toBeUndefined();
  expect(logged?.data).toEqual({ algo: 'shuffle-v1', mode: 'personalized', seed: expect.any(Number), catalog: expect.stringMatching(/^[0-9a-f]{8}$/), opening: 'variety' });
  expect(Buffer.byteLength(JSON.stringify(logged))).toBeLessThanOrEqual(300);
});

test('two sessions with different seeds deal different orders; the same seed deals the same order again', async ({ browser }) => {
  test.setTimeout(60_000);
  const one = await dealIn(browser, 1);
  const two = await dealIn(browser, 2);
  const again = await dealIn(browser, 1);
  expect(one.order).not.toEqual(two.order);
  expect(again.order, 'the order is a function of the seed and the catalog').toEqual(one.order);
  for (const run of [one, two]) {
    expectOpening(run.order);
    expect(run.active).toBe(run.order[0]);
  }
  expect(one.logged).toMatchObject({ algo: 'shuffle-v1', seed: 1, opening: 'variety' });
  expect(two.logged).toMatchObject({ seed: 2, catalog: one.logged?.catalog });
});

test('a reload keeps the session’s order and card; a link opened in the tab puts its game first and keeps the rest in that order', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('/');
  await feedReady(page);
  const order = await dealt(page);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  await expect(page.locator('li[data-active="true"]')).toHaveAttribute('data-game', order[2] ?? '');
  await expect.poll(() => new URL(page.url()).searchParams.get('g')).toBe(order[2]);
  const [first] = await feedOrders(page);

  await page.reload();
  await feedReady(page);
  expect(await dealt(page), 'the tab session keeps its seed').toEqual(order);
  await expect(page.locator('li[data-active="true"]'), 'back on the same card').toHaveAttribute('data-game', order[2] ?? '');
  const [reloaded] = await feedOrders(page);
  expect(reloaded?.data, 'logged again for the new app open, the same order').toEqual(first?.data);
  expect(reloaded?.session).not.toBe(first?.session);

  const linked = order[order.length - 1] ?? '';
  await page.goto(`/?g=${linked}`);
  await feedReady(page);
  expect(await dealt(page)).toEqual([linked, ...order.filter((id) => id !== linked)]);
  expect(await activeId(page)).toBe(linked);
  expect((await feedOrders(page))[0]?.data).toMatchObject({ seed: first?.data.seed, linked: true });
});

test('a returning player (five games seen in earlier sessions) gets the returning order: the seen games last, never removed', async ({ page }) => {
  const seen = HAND.slice(0, 6);
  await skipWelcome(page);
  await page.addInitScript((ids) => {
    if (window.location.port !== '5173' || window.localStorage.getItem('sap:seen')) return;
    window.localStorage.setItem('sap:seen', JSON.stringify(Object.fromEntries(ids.map((id, i) => [id, [1_700_000_000_000 + i, 0]]))));
  }, seen);
  await page.goto('/');
  await feedReady(page);
  const order = await dealt(page);
  expect(new Set(order.slice(-seen.length)), 'the seen games come last').toEqual(new Set(seen));
  expect([...order].sort()).toEqual([...HAND].sort());
  await expect.poll(() => feedOrders(page).then((all) => all[0]?.data)).toMatchObject({ algo: 'shuffle-v1', opening: 'returning', seen: seen.length });
});

test('?order=hand keeps the catalog’s hand order (logged as hand), a link included', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('/?order=hand');
  await feedReady(page);
  expect(await dealt(page)).toEqual(HAND);
  expect(await activeId(page)).toBe(HAND[0]);
  await expect.poll(() => feedOrders(page).then((all) => all[0]?.data)).toMatchObject({ algo: 'hand', mode: 'non-personalized' });

  await page.goto(`/?g=${HAND[2]}&order=hand`);
  await feedReady(page);
  expect(await dealt(page)).toEqual(HAND);
  expect(await activeId(page), 'the link opens in place, as before step 17').toBe(HAND[2]);
  await expect(page.getByTestId('feed')).toHaveAttribute('data-active-index', '2');
});
