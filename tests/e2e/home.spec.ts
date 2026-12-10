import { expect, test, type Locator, type Page } from '@playwright/test';
import { doubleTap } from './helpers/card';
import { tabBar } from './helpers/chrome';
import { tap } from './helpers/gestures';
import { quietApp } from './helpers/variant';
import { welcomed } from './helpers/welcome';

// Part 4a (2026-12-09): the Instagram-style Home, every player's landing, on a phone (it took the place of step 18's grid,
// `grid.spec.ts`, whose swipe-versus-grid test ended). The dev seed (`?people=seed`, `home/homeSource.ts` `seedHome`) stands
// in for the server: the catalog in its own order, the first three posts new games by people "you follow" (the circles),
// every 4th a game in its trial, the rest the house's; Rising creators and a Player of the week. Hermetic (no Supabase).
// Nothing runs on Home: a post is a picture or a title tile; a tap opens the full-screen Feed at its game.

const READY_BUDGET_MS = 10_000;
const HOME = '/?people=seed';

type SeenEvent = { name: string; game?: string; data: Record<string, unknown> };
const tracked = (page: Page) => page.evaluate(() => (window as unknown as { __sapEvents?: { recent(): SeenEvent[] } }).__sapEvents?.recent() ?? []);
const home = (page: Page) => page.getByTestId('home');
const posts = (page: Page) => home(page).getByTestId('post');
const centreOf = async (locator: Locator) => {
  const box = await locator.boundingBox();
  if (!box) throw new Error('no box');
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
};
const activeGame = (page: Page) => page.locator('li[data-active="true"]').getAttribute('data-game');

test.beforeEach(async ({ page }) => {
  await quietApp(page);
  await welcomed(page);
});

test('lands on Home: the wordmark row, the search bar, the circles with their ring, posts with pictures and no game running; the column inside the phone', async ({ page }) => {
  await page.goto(HOME);
  await expect(home(page)).toBeVisible();
  await expect(page.getByRole('banner')).toBeVisible();
  await expect(tabBar(page).locator('[aria-current="page"]')).toHaveText('Home');
  await expect(page.getByTestId('home-search-open')).toHaveText('Search games and players');
  const circles = page.getByTestId('circles').getByTestId('circle');
  await expect(circles).toHaveCount(3);
  await expect(circles).toHaveText(['mia_plays', 'kofi_makes', 'awa_games']);
  const ring = await circles.first().locator('.circle__ring').evaluate((el) => getComputedStyle(el).backgroundImage);
  expect(ring, 'the coral-to-cyan ring').toContain('linear-gradient');
  await expect(posts(page).first()).toBeVisible();
  expect(await posts(page).count()).toBeGreaterThanOrEqual(3);
  await expect(page.locator('iframe'), 'no game runs on Home').toHaveCount(0);
  const media = await posts(page).first().getByTestId('post-media').boundingBox();
  const width = page.viewportSize()?.width ?? 0;
  expect(media && Math.abs(media.width - width) <= 1, 'edge to edge on a phone').toBe(true);
  expect(media && Math.abs(media.height / media.width - 5 / 4) < 0.02, '4:5').toBe(true);
  // 44px targets under the media.
  for (const button of await posts(page).first().locator('.post__actions button').all()) {
    const box = await button.boundingBox();
    expect(box && box.width >= 44 && box.height >= 44, 'a 44px target').toBe(true);
  }
  const sideways = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
  expect(sideways.scroll).toBeLessThanOrEqual(sideways.inner);
  // The followed creators' posts carry no Follow; their time ago is said.
  await expect(posts(page).first().getByRole('button', { name: /^Follow/ })).toHaveCount(0);
  await expect(posts(page).first().locator('.post__time')).toHaveText(/^\d+ h/);
});

test('a tap on a post opens the full-screen Feed at its game; the back returns to Home where it was', async ({ page }) => {
  await page.goto(HOME);
  const third = posts(page).nth(2);
  await third.scrollIntoViewIfNeeded();
  const game = await third.getAttribute('data-game');
  const scroll = await page.getByTestId('home-scroll').evaluate((el) => el.scrollTop);
  await tap(page, await centreOf(third.getByTestId('post-media')));
  await expect(page.getByTestId('feed')).toBeVisible({ timeout: READY_BUDGET_MS });
  await expect.poll(() => activeGame(page)).toBe(game);
  await expect(page.getByRole('banner'), 'the game owns the screen').toHaveCount(0);
  expect(new URL(page.url()).searchParams.get('g')).toBe(game);
  await page.goBack();
  await expect(home(page)).toBeVisible();
  await expect.poll(() => page.getByTestId('home-scroll').evaluate((el) => el.scrollTop), 'the same place').toBeGreaterThan(scroll - 40);
  await expect(posts(page).nth(2)).toHaveAttribute('data-game', game ?? '');
});

test('a double tap on a post likes it (the heart) and opens nothing', async ({ page }) => {
  await page.goto(HOME);
  const post = posts(page).first();
  await expect(post).toBeVisible();
  await doubleTap(page, await centreOf(post.getByTestId('post-media')));
  await expect(post.getByRole('button', { name: 'Like' })).toHaveAttribute('aria-pressed', 'true');
  await page.waitForTimeout(500);
  await expect(page.getByTestId('feed')).toHaveCount(0);
  const likes = (await tracked(page)).filter((e) => e.name === 'like');
  expect(likes.map((e) => e.game)).toEqual([await post.getAttribute('data-game')]);
});

test('a circle opens its creator’s new game in the Feed; back on Home its ring goes quiet and it moves to the end', async ({ page }) => {
  await page.goto(HOME);
  const circles = page.getByTestId('circles').getByTestId('circle');
  await expect(circles).toHaveCount(3);
  const firstGame = await posts(page).first().getAttribute('data-game');
  await tap(page, await centreOf(circles.first()));
  await expect(page.getByTestId('feed')).toBeVisible({ timeout: READY_BUDGET_MS });
  await expect.poll(() => activeGame(page)).toBe(firstGame);
  await page.goBack();
  await expect(home(page)).toBeVisible();
  await expect(circles).toHaveText(['kofi_makes', 'awa_games', 'mia_plays']);
  await expect(circles.last()).toHaveAttribute('data-seen', 'true');
});

test('Rising creators after the 4th post and the Player of the week after the 9th; more posts come as the end nears', async ({ page }) => {
  await page.goto(HOME);
  const rising = page.getByTestId('rising-card');
  await rising.scrollIntoViewIfNeeded();
  await expect(rising.getByTestId('rising-person').first()).toContainText('+120 followers this week');
  await expect(rising.getByTestId('rising-person').filter({ hasText: 'awa_games' }), 'a teen: no figure').toContainText('Rising this week');
  const week = page.getByTestId('week-card');
  await week.scrollIntoViewIfNeeded();
  await expect(week).toContainText('kofi_makes');
  await expect(week).toContainText('4 crowns this week');
  const before = await posts(page).count();
  await page.getByTestId('home-scroll').evaluate((el) => el.scrollTo(0, el.scrollHeight));
  await expect.poll(() => posts(page).count(), 'the next page').toBeGreaterThan(before);
});

test('the search: results as the player types (Games and Players), a game plays in the Feed, recent searches stay on the device', async ({ page }) => {
  await page.goto(HOME);
  await tap(page, await centreOf(page.getByTestId('home-search-open')));
  const search = page.getByTestId('home-search');
  await expect(search).toBeVisible();
  const field = search.getByRole('searchbox', { name: 'Search games and players' });
  await expect(field).toBeFocused();
  await expect(page.getByTestId('home-search-trending')).toBeVisible();
  await field.fill('mia');
  await search.getByTestId('home-search-tab-players').click();
  await expect(page.getByTestId('home-search-players').getByRole('link')).toHaveText(['mia_plays Verified Mia']);
  await search.getByTestId('home-search-tab-games').click();
  const title = await posts(page).first().locator('.post__title').textContent();
  await field.fill(title ?? '');
  const result = page.getByTestId('home-search-games').getByRole('button').first();
  await expect(result).toContainText(title ?? '');
  await tap(page, await centreOf(result));
  await expect(page.getByTestId('feed')).toBeVisible({ timeout: READY_BUDGET_MS });
  await page.goBack();
  await expect(home(page)).toBeVisible();
  await tap(page, await centreOf(page.getByTestId('home-search-open')));
  await expect(page.getByTestId('home-search-recent')).toContainText(title ?? '');
  // The phone's back closes the search.
  await page.goBack();
  await expect(page.getByTestId('home-search')).toHaveCount(0);
  await expect(home(page)).toBeVisible();
});
