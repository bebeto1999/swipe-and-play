import { readFileSync } from 'node:fs';
import path from 'node:path';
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
// Home B (2026-12-10): the search bar went: Search and a crown are round buttons in the wordmark row; under the circles the
// seed's shelves, the crowns first (the game of the day with Kofi's best, Crowns up for grabs as big cards side by side (five crowns,
// without the game of the day's), Trending this week with its See all), then the Player of the week, then the posts under their headings.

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

test('lands on Home: the wordmark row with Search and the crown, the circles with their ring, posts with pictures and no game running; the column inside the phone', async ({ page }) => {
  await page.goto(HOME);
  await expect(home(page)).toBeVisible();
  const banner = page.getByRole('banner');
  await expect(banner).toBeVisible();
  await expect(tabBar(page).locator('[aria-current="page"]')).toHaveText('Home');
  // Home B: two round 44px buttons in the wordmark row, no search bar.
  for (const [id, name] of [['home-search-open', 'Search games and players'], ['home-crowns-open', 'This week’s crowns']] as const) {
    const button = banner.getByTestId(id);
    await expect(button).toHaveAttribute('aria-label', name);
    const box = await button.boundingBox();
    expect(box && box.width >= 44 && box.height >= 44, 'a 44px round button').toBe(true);
  }
  await expect(home(page).locator('.home__search')).toHaveCount(0);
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
  // Home B: the shelves come first; the post is scrolled to.
  await post.getByTestId('post-media').scrollIntoViewIfNeeded();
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

test('Rising creators after the 4th post; the Player of the week above the posts (Home B); more posts come as the end nears', async ({ page }) => {
  await page.goto(HOME);
  const rising = page.getByTestId('rising-card');
  await rising.scrollIntoViewIfNeeded();
  await expect(rising.getByTestId('rising-person').first()).toContainText('+120 followers this week');
  await expect(rising.getByTestId('rising-person').filter({ hasText: 'awa_games' }), 'a teen: no figure').toContainText('Rising this week');
  const week = page.getByTestId('week-card');
  await week.scrollIntoViewIfNeeded();
  await expect(week).toContainText('kofi_makes');
  await expect(week).toContainText('4 crowns this week');
  const weekBox = await week.boundingBox();
  const firstPost = await posts(page).first().boundingBox();
  expect(weekBox && firstPost && weekBox.y < firstPost.y, 'above the first post').toBe(true);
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

test('Home B: the game of the day (its best, Play opens the Feed at it), Trending (ranks, plays, a teen’s game without its number) and its See all', async ({ page }) => {
  await page.goto(HOME);
  const day = page.getByTestId('day-card');
  await expect(day).toBeVisible();
  await expect(day.getByRole('heading', { name: 'Game of the day' })).toBeVisible();
  await expect(day.getByTestId('day-best')).toContainText('Best · @kofi_makes · 1,110');
  const card = await day.getByTestId('day-media').boundingBox();
  expect(card && Math.abs(card.height - card.width) <= 1, 'a square card').toBe(true);
  const dayGame = await day.getAttribute('data-game');
  await tap(page, await centreOf(day.getByTestId('day-play')));
  await expect(page.getByTestId('feed')).toBeVisible({ timeout: READY_BUDGET_MS });
  await expect.poll(() => activeGame(page)).toBe(dayGame);
  await page.goBack();
  await expect(home(page)).toBeVisible();

  const shelf = page.getByTestId('trending-shelf');
  await shelf.scrollIntoViewIfNeeded();
  const tiles = shelf.getByTestId('trending-tile');
  expect(await tiles.count()).toBeLessThanOrEqual(10);
  await expect(shelf.getByTestId('trending-rank')).toHaveText(['#1', '#2', '#3']);
  await expect(tiles.first()).toContainText('640 plays');
  await expect(tiles.nth(3), 'a teen’s game: no number').not.toHaveText(/\d plays?$/);
  // The shelf scrolls sideways inside itself; the page does not.
  const sideways = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth }));
  expect(sideways.scroll).toBeLessThanOrEqual(sideways.inner);
  await tap(page, await centreOf(shelf.getByTestId('trending-all')));
  const list = page.getByTestId('trending-screen');
  await expect(list).toBeVisible();
  await expect(list.getByRole('heading', { name: 'Trending this week' })).toBeVisible();
  await expect(list.getByTestId('trending-rows').getByRole('listitem')).toHaveCount(12);
  await expect(list.getByTestId('trending-screen-back')).toBeFocused();
  // The phone's back closes it.
  await page.goBack();
  await expect(list).toHaveCount(0);
  await expect(home(page)).toBeVisible();
});

test('Home B: Crowns up for grabs (big cards over the game of the day, Beat it opens the Feed); the crown opens This week’s crowns, every one; the phone’s back closes it', async ({ page }) => {
  await page.goto(HOME);
  const shelf = page.getByTestId('crowns-shelf');
  await shelf.scrollIntoViewIfNeeded();
  const cards = shelf.getByTestId('crown-card');
  await expect(cards.first()).toBeVisible();
  // The seed's five crowns, without the game of the day's (it turns with the date: some days it holds none of them).
  const day = await page.getByTestId('day-card').getAttribute('data-game');
  const games = await cards.evaluateAll((list) => list.map((card) => card.getAttribute('data-game')));
  expect(games).not.toContain(day);
  expect([4, 5]).toContain(games.length);
  await expect(shelf.getByTestId('crown-line').first()).toHaveText(/^Best \d[\d,]* · .*@[a-z_]+/);
  const [above, box0, below] = await Promise.all([page.getByTestId('day-card').boundingBox(), shelf.boundingBox(), page.getByTestId('trending-shelf').boundingBox()]);
  expect(above && box0 && below && box0.y < above.y && above.y < below.y, 'over the game of the day, then Trending').toBe(true);
  for (const button of await shelf.getByTestId('crown-beat').all()) {
    const box = await button.boundingBox();
    expect(box && box.height >= 44, 'a 44px target').toBe(true);
  }
  const game = games[0]!;
  await tap(page, await centreOf(cards.first().getByTestId('crown-beat')));
  await expect(page.getByTestId('feed')).toBeVisible({ timeout: READY_BUDGET_MS });
  await expect.poll(() => activeGame(page)).toBe(game);
  await page.goBack();
  await expect(home(page)).toBeVisible();

  const crown = page.getByRole('banner').getByTestId('home-crowns-open');
  await tap(page, await centreOf(crown));
  const screen = page.getByTestId('crowns-screen');
  await expect(screen).toBeVisible();
  await expect(screen.getByRole('heading', { name: 'This week’s crowns' })).toBeVisible();
  await expect(screen.getByTestId('crown-row')).toHaveCount(5);
  await expect(page.getByTestId('home-scroll')).toHaveAttribute('inert', '');
  await page.goBack();
  await expect(screen).toHaveCount(0);
  await expect(crown).toBeFocused();
});

test('Home B: the posts under “From people you follow”, then “More for you”', async ({ page }) => {
  await page.goto(HOME);
  const following = home(page).getByTestId('posts-following');
  const forYou = home(page).getByTestId('posts-for-you');
  await expect(following).toHaveText('From people you follow');
  await expect(forYou).toHaveText('More for you');
  const [a, first, b, fourth] = await Promise.all([following.boundingBox(), posts(page).first().boundingBox(), forYou.boundingBox(), posts(page).nth(3).boundingBox()]);
  expect(a && first && a.y < first.y, 'over the first post').toBe(true);
  // The seed's first three posts are followed creators'.
  expect(b && fourth && first && b.y > first.y && b.y < fourth.y, 'over the fourth').toBe(true);
});

test('Part 2: the stories’ circles first in the row (Your story, then a creator with a live story); a tap opens the viewer, and its ring goes quiet', async ({ page }) => {
  // A signed-in player (as a sign-in leaves it) and the stories' stand-in (dev builds only): one creator with a story.
  await page.addInitScript(() => {
    if (window.top !== window) return;
    const at = '2026-12-10T08:00:00.000Z';
    localStorage.setItem('sap:guest', JSON.stringify({ id: 'e2e-guest-home-teasers', createdAt: at }));
    localStorage.setItem('sap:account', JSON.stringify({ id: 'e2e-home-teasers', createdAt: at, upgradedAt: at, formerGuestId: 'e2e-guest-home-teasers', name: 'Moussa', band: 'adult', handle: 'moussa', avatar: 'star-pink' }));
    const user = '11111111-2222-4333-8444-555555555555';
    const id = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000001';
    (window as unknown as { __sapTeasers: unknown }).__sapTeasers = {
      home: async () => ({
        mine: [],
        creators: [
          {
            person: { handle: 'fatima', avatar: 'bolt-lime', adult: true },
            followed: true,
            rising: false,
            teasers: [{ id, game: 'meldrop', title: 'Meldrop', sticker: 'new-game', best: null, video: `teasers/${user}/${id}.0123abcd.mp4`, poster: `teasers/${user}/${id}.0123abcd.webp`, face: false, at: new Date(Date.now() - 3_600_000).toISOString(), until: new Date(Date.now() + 3_600_000).toISOString() }],
          },
        ],
      }),
      status: async () => ({ can: true, adult: true, today: 0, limit: 5, opens: 0, opens_limit: 15, games: [{ id: 'meldrop', title: 'Meldrop' }], recent: [] }),
      post: async () => ({ ok: false, error: 'unavailable' }),
      remove: async () => false,
    };
  });
  await page.route((url) => url.pathname.startsWith('/teasers/'), (route) => route.fulfill({ status: 404, body: '' }));
  await page.goto(HOME);
  const row = page.getByTestId('circles');
  await expect(row.getByTestId('your-teaser')).toBeVisible({ timeout: READY_BUDGET_MS });
  // The order: Your story, the creator with a story, then today's circles (unchanged).
  const items = row.locator('.circles__item > :first-child');
  await expect(items).toHaveCount(5);
  expect(await items.evaluateAll((els) => els.map((el) => el.getAttribute('data-testid')))).toEqual(['your-teaser', 'teaser-circle', 'circle', 'circle', 'circle']);
  await expect(row.getByTestId('your-teaser')).toHaveAttribute('aria-label', 'New story');
  await expect(row.getByTestId('your-teaser')).toContainText('Your story');
  const fatima = row.getByTestId('teaser-circle');
  await expect(fatima).toHaveAttribute('aria-label', 'fatima: 1 story, new');
  await expect(fatima).not.toHaveAttribute('data-seen', 'true');
  if (process.env.TEASER_SHOTS) await page.screenshot({ path: `${process.env.TEASER_SHOTS}/teaser-home-circles.png` });

  await tap(page, await centreOf(fatima));
  const viewer = page.getByTestId('teaser-viewer');
  await expect(viewer).toBeVisible({ timeout: READY_BUDGET_MS });
  await expect(viewer).toHaveAttribute('data-creator', 'fatima');
  await viewer.getByTestId('teaser-close').click();
  await expect(viewer).toHaveCount(0);
  await expect(fatima).toHaveAttribute('data-seen', 'true');

  // Your story: the maker, with no game needed (stories, 2026-12-11): the camera is asked for from a tap, the gallery is there.
  await tap(page, await centreOf(row.getByTestId('your-teaser')));
  const maker = page.getByTestId('story-maker');
  await expect(maker).toBeVisible({ timeout: READY_BUDGET_MS });
  await expect(maker.getByRole('heading', { name: 'New story' })).toBeVisible();
  await expect(maker.getByTestId('story-gallery')).toBeVisible();
  await maker.getByTestId('story-close').click();
  await expect(maker).toHaveCount(0);
});

test('Part 3: a new player (a guest, following nobody) gets suggested creators’ circles after the Rising one; the viewer says “Suggested”, with Follow', async ({ page }) => {
  // A guest (no account) and the stories' stand-in (dev builds only), as home_teasers answers a new player: a Rising
  // creator, then two suggested ones (16 and over).
  await page.addInitScript(() => {
    if (window.top !== window) return;
    const user = '11111111-2222-4333-8444-555555555555';
    const row = (n: number, hoursAgo: number) => {
      const id = `aaaaaaaa-bbbb-4ccc-8ddd-00000000000${n}`;
      return { id, game: 'meldrop', title: 'Meldrop', sticker: n === 2 ? 'beat-my-score' : 'new-game', best: n === 2 ? 1535 : null, video: `teasers/${user}/${id}.0123abcd.mp4`, poster: `teasers/${user}/${id}.0123abcd.webp`, face: false, at: new Date(Date.now() - hoursAgo * 3_600_000).toISOString(), until: new Date(Date.now() + (24 - hoursAgo) * 3_600_000).toISOString(), mine: false };
    };
    (window as unknown as { __sapTeasers: unknown }).__sapTeasers = {
      home: async () => ({
        mine: [],
        creators: [
          { person: { handle: 'rio_rises', avatar: 'moon-paper', adult: true }, followed: false, rising: true, suggested: false, teasers: [row(1, 4)] },
          { person: { handle: 'ada_makes', avatar: 'bolt-lime', adult: true }, followed: false, rising: false, suggested: true, teasers: [row(2, 2)] },
          { person: { handle: 'eli_builds', avatar: 'note-ink', adult: true }, followed: false, rising: false, suggested: true, teasers: [row(3, 1)] },
        ],
      }),
      status: async () => null,
      post: async () => ({ ok: false, error: 'session' }),
      remove: async () => false,
    };
  });
  const root = path.resolve(__dirname, '../..');
  const video = readFileSync(path.join(root, 'apps/web/public/catalog/assets/meldrop/preview.mp4'));
  const poster = readFileSync(path.join(__dirname, 'fixtures', 'photo.png'));
  await page.route((url) => url.pathname.startsWith('/teasers/'), (route) => (route.request().url().endsWith('.webp') ? route.fulfill({ status: 200, contentType: 'image/png', body: poster }) : route.fulfill({ status: 200, contentType: 'video/mp4', body: video })));
  // No people seed: nobody followed, so the row is the stories' alone. The phone of the stories' screenshots.
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/');
  const row = page.getByTestId('circles');
  const circles = row.getByTestId('teaser-circle');
  await expect(circles).toHaveCount(3, { timeout: READY_BUDGET_MS });
  await expect(row.getByTestId('your-teaser'), 'a guest posts no story').toHaveCount(0);
  expect(await circles.evaluateAll((els) => els.map((el) => [el.getAttribute('data-creator'), el.getAttribute('data-suggested')]))).toEqual([
    ['rio_rises', null],
    ['ada_makes', 'true'],
    ['eli_builds', 'true'],
  ]);
  // A suggested circle looks like the others: its ring, and its name.
  const ada = row.locator('[data-creator="ada_makes"]');
  await expect(ada).toHaveAttribute('aria-label', 'ada_makes: 1 story, new');
  expect(await ada.locator('.circle__ring').evaluate((el) => getComputedStyle(el).backgroundImage)).toContain('linear-gradient');
  if (process.env.TEASER_SHOTS) await page.screenshot({ path: `${process.env.TEASER_SHOTS}/teaser-home-suggested.png` });

  await tap(page, await centreOf(ada));
  const viewer = page.getByTestId('teaser-viewer');
  await expect(viewer).toBeVisible({ timeout: READY_BUDGET_MS });
  await expect(viewer).toHaveAttribute('data-creator', 'ada_makes');
  await expect(viewer.getByTestId('teaser-suggested')).toHaveText('Suggested');
  await expect(viewer.getByText('Rising', { exact: true })).toHaveCount(0);
  await expect(viewer.getByRole('button', { name: /Follow/ })).toBeVisible();
  await expect.poll(() => viewer.getByTestId('teaser-video').evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThanOrEqual(2);
  if (process.env.TEASER_SHOTS) await page.screenshot({ path: `${process.env.TEASER_SHOTS}/teaser-viewer-suggested.png` });
  // Back a creator: the Rising one reads "Rising", not "Suggested".
  await page.keyboard.press('ArrowLeft');
  await expect(viewer).toHaveAttribute('data-creator', 'rio_rises');
  await expect(viewer.getByText('Rising', { exact: true })).toBeVisible();
  await expect(viewer.getByTestId('teaser-suggested')).toHaveCount(0);
});
