import { readFileSync } from 'node:fs';
import path from 'node:path';
import { devices, expect, test, type Locator, type Page } from '@playwright/test';
import { entry as chromeEntry, profileGridTab } from './helpers/chrome';
import { swipe, tap } from './helpers/gestures';
import { tapToPlay } from './helpers/card';
import { handOrder } from './helpers/order';
import { swipeArm } from './helpers/variant';
import { skipWelcome } from './helpers/welcome';
import { WEB_ORIGIN } from './playwright.config';

// Like, save and share (step 29), on a phone. Like and Save on the card's rail are toggles kept on the
// device per guest (`sap:reactions:<guest id>`): they survive a swipe away and back and a reload, and
// the top bar's Saved entry lists the saved game and plays it in the same card and GameHost. Share uses
// the Web Share API where the browser has it; Playwright's headless shell has none, so the link is
// copied (clipboard permission granted here) and the copied link opens that game first for a new
// visitor, skipping the welcome, with `app-open` saying it came from a share. Nothing here waits on a
// game's pacing: the rail works in preview, and a run is proved by the card leaving preview.

type SeenEvent = { name: string; game?: string; data: Record<string, unknown> };
const READY_BUDGET_MS = 10_000;
const CATALOG = path.resolve(__dirname, '../../apps/web/public/catalog/index.json');
const games = (JSON.parse(readFileSync(CATALOG, 'utf8')) as { games: { id: string; title: string }[] }).games;
const first = games[0];
const third = games[2];
if (!first || !third) throw new Error('the catalog has too few games');

const tracked = (page: Page) => page.evaluate(() => (window as unknown as { __sapEvents?: { recent(): SeenEvent[] } }).__sapEvents?.recent() ?? []);
const named = async (page: Page, name: string) => (await tracked(page)).filter((e) => e.name === name);
const activeCard = (page: Page) => page.locator('li[data-active="true"] [data-testid="game-card"]');
const railButton = (scope: Locator, action: string) => scope.locator(`.card__rail [data-action="${action}"]`);

/** A thumb swipe of 60% of the feed's height (the feed spec's swipe), then the scroller settles on the next or previous card. */
async function swipeFeed(page: Page, direction: 'up' | 'down') {
  const box = await page.getByTestId('feed').boundingBox();
  if (!box) throw new Error('the feed has no box');
  const from = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height * (direction === 'up' ? 0.65 : 0.2)) };
  await swipe(page, direction, { from, distance: Math.round(box.height * 0.6), steps: 16, durationMs: 240 });
}

async function centreOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('no box');
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}

test.describe('like and save', () => {
  // A returning visitor on the feed, in the catalog's hand order: the first card is the catalog's first game.
  test.beforeEach(async ({ page }) => {
    await skipWelcome(page);
    await handOrder(page);
  });

  test('Like and Save toggle on the rail (finger and keyboard), survive a swipe away and back and a reload; Saved lists the game and plays it', async ({ page }) => {
    await page.goto('/');
    const feed = page.getByTestId('feed');
    await expect(feed).toHaveAttribute('data-active-index', '0');
    const card = activeCard(page);
    await expect(card.getByRole('heading', { level: 2 })).toHaveText(first.title);
    const like = railButton(card, 'like');
    const save = railButton(card, 'save');
    await expect(like).toHaveAttribute('aria-pressed', 'false');
    await expect(save).toHaveAttribute('aria-pressed', 'false');

    // A finger on Like, the keyboard on Save (Enter, then Space takes it back, Enter again).
    await tap(page, await centreOf(like));
    await expect(like).toHaveAttribute('aria-pressed', 'true');
    await save.focus();
    await page.keyboard.press('Enter');
    await expect(save).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press(' ');
    await expect(save).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('Enter');
    await expect(save).toHaveAttribute('aria-pressed', 'true');
    await expect(feed, 'the rail’s keys never page the feed').toHaveAttribute('data-active-index', '0');
    await expect(card.locator('.card__rail')).not.toContainText(/\d/);
    await expect
      .poll(async () => (await tracked(page)).filter((e) => (e.name === 'like' || e.name === 'save') && e.game === first.id).map((e) => `${e.name}${e.data.undo ? ':undo' : ''}`))
      .toEqual(['like', 'save', 'save:undo', 'save']);

    // Away and back: the card re-mounts its rail from the device's store.
    await swipeFeed(page, 'up');
    await expect(feed).toHaveAttribute('data-active-index', '1');
    await expect(railButton(activeCard(page), 'like')).toHaveAttribute('aria-pressed', 'false');
    await swipeFeed(page, 'down');
    await expect(feed).toHaveAttribute('data-active-index', '0');
    await expect(railButton(activeCard(page), 'like')).toHaveAttribute('aria-pressed', 'true');
    await expect(railButton(activeCard(page), 'save')).toHaveAttribute('aria-pressed', 'true');

    // A reload keeps them (the URL keeps the card).
    await page.reload();
    await expect(activeCard(page).getByRole('heading', { level: 2 })).toHaveText(first.title);
    await expect(railButton(activeCard(page), 'like')).toHaveAttribute('aria-pressed', 'true');
    await expect(railButton(activeCard(page), 'save')).toHaveAttribute('aria-pressed', 'true');
    const kept = await page.evaluate(() => Object.keys(window.localStorage).filter((key) => key.startsWith('sap:reactions:')));
    expect(kept, 'one record, keyed by the guest id').toHaveLength(1);

    // Saved (2026-12-09: the profile's Saved grid tab, then See all saved): the list in place of the feed (no game frame behind it).
    await tap(page, await centreOf(chromeEntry(page, 'Profile')));
    await tap(page, await centreOf(profileGridTab(page, 'Saved')));
    await expect(page.getByTestId('profile-grid').locator(`li[data-game="${first.id}"]`), 'the profile’s Saved tab lists it').toBeVisible();
    await tap(page, await centreOf(chromeEntry(page, 'Saved')));
    const saved = page.getByTestId('saved');
    await expect(saved).toBeVisible();
    await expect(page.getByTestId('sub-back')).toHaveAttribute('aria-label', 'Back to your profile');
    await expect(page.getByTestId('feed')).toHaveCount(0);
    await expect(page.locator('iframe')).toHaveCount(0);
    await expect(saved.locator('li[data-game]')).toHaveCount(1);
    await expect(saved.locator(`li[data-game="${first.id}"] [data-testid="tile"]`)).toContainText(first.title);
    await tap(page, await centreOf(saved.getByRole('button', { name: 'Liked' })));
    await expect(saved.locator(`li[data-game="${first.id}"]`)).toBeVisible();
    await tap(page, await centreOf(saved.getByRole('button', { name: 'Saved' })));

    // A tap plays it in the same card and GameHost, one frame; the phone's back returns to the list.
    await tap(page, await centreOf(saved.getByTestId('tile').first()));
    const player = page.getByTestId('saved-player');
    await expect(player).toBeVisible();
    const playerCard = player.getByTestId('game-card');
    await expect(playerCard.getByRole('heading', { level: 2 })).toHaveText(first.title);
    await expect(railButton(playerCard, 'save')).toHaveAttribute('aria-pressed', 'true');
    await expect(playerCard).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
    await expect(page.locator('iframe')).toHaveCount(1);
    await tapToPlay(page, playerCard);
    await expect(playerCard).toHaveAttribute('data-phase', /^(playing|over)$/);
    await expect.poll(async () => (await named(page, 'play-start')).filter((e) => e.game === first.id).length).toBe(1);
    // Mid-run the Back icon has faded with the chrome (v1.1 step 1): the phone's back returns to the list.
    await page.goBack();
    await expect(player).toHaveCount(0);
    await expect(saved).toBeVisible();
    await expect(page.locator('iframe')).toHaveCount(0);

    // The tab bar's Feed (the Back pill went in v1.1 step 2): the same card.
    await tap(page, await centreOf(page.getByTestId('tab-bar').getByRole('link', { name: 'Feed', exact: true })));
    await expect(page.getByTestId('feed')).toBeVisible();
    await expect(activeCard(page).getByRole('heading', { level: 2 })).toHaveText(first.title);
  });
});

test.describe('Home (part 4a)', () => {
  test('a post’s Save on Home is the card’s save: it is listed on Saved, and the phone’s back from Saved lands on Home (the landing)', async ({ page }) => {
    await skipWelcome(page);
    // The production landing (the feed specs' hook taken off).
    await page.addInitScript(() => {
      delete window.__sapLanding;
    });
    await page.goto('/');
    const post = page.getByTestId('post').first();
    await expect(post).toBeVisible();
    const id = (await post.getAttribute('data-game')) ?? '';
    const save = post.locator('.post__actions [data-action="save"]');
    // Home B (2026-12-10): the shelves come before the posts; the first post's Save is scrolled to.
    await save.scrollIntoViewIfNeeded();
    await tap(page, await centreOf(save));
    await expect(save).toHaveAttribute('aria-pressed', 'true');
    await tap(page, await centreOf(chromeEntry(page, 'Profile')));
    await tap(page, await centreOf(profileGridTab(page, 'Saved')));
    await tap(page, await centreOf(chromeEntry(page, 'Saved')));
    await expect(page.getByTestId('saved').locator(`li[data-game="${id}"]`)).toBeVisible();
    await page.goBack();
    await expect(page.getByTestId('home')).toBeVisible();
  });
});

test.describe('share', () => {
  test('Share (2026-12-09: the rail’s Share sheet) falls back to a copied link in the headless browser; the link opens that game first for a new visitor, skipping the welcome', async ({ page, context, browser }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: WEB_ORIGIN });
    await skipWelcome(page);
    await handOrder(page);
    await page.goto(`/?g=${third.id}`);
    const card = activeCard(page);
    await expect(card.getByRole('heading', { level: 2 })).toHaveText(third.title);
    expect(await page.evaluate(() => typeof navigator.share), 'no Web Share here: the copy is the route').toBe('undefined');

    // 2026-12-09: Share opens the app's Share sheet; with no score to beat yet it offers the link alone (no share menu here:
    // "Copy link").
    await tap(page, await centreOf(railButton(card, 'share')));
    const sheet = page.getByRole('dialog', { name: 'Share' });
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('button', { name: 'Challenge a friend' })).toHaveCount(0);
    await tap(page, await centreOf(sheet.getByRole('button', { name: 'Copy link' })));
    await expect(page.getByTestId('share-sheet')).toHaveCount(0);
    await expect(card.getByTestId('share-note')).toHaveText('Link copied');
    const link = await page.evaluate(() => navigator.clipboard.readText());
    expect(link).toBe(`${WEB_ORIGIN}/?g=${third.id}&s=share`);
    await expect.poll(async () => (await named(page, 'share')).map((e) => ({ game: e.game, data: e.data }))).toEqual([{ game: third.id, data: { via: 'link' } }]);
    await expect(card.getByTestId('share-note'), 'the note goes after a moment').toHaveText('', { timeout: 6_000 });

    // A friend opens it: a new browser, nothing stored, the feed arm of the test.
    const friendContext = await browser.newContext({ ...devices['Pixel 7'] });
    try {
      const friend = await friendContext.newPage();
      await swipeArm(friend);
      await friend.goto(link);
      await expect(friend.getByTestId('feed')).toBeVisible();
      await expect(friend.getByTestId('welcome')).toHaveCount(0);
      await expect(activeCard(friend).getByRole('heading', { level: 2 })).toHaveText(third.title);
      await expect(friend.locator('li[data-active="true"]')).toHaveAttribute('data-game', third.id);
      await expect.poll(async () => (await named(friend, 'app-open'))[0]?.data).toMatchObject({ visit: 'first', from: 'share' });
      await expect.poll(() => new URL(friend.url()).searchParams.has('s'), 'the share mark leaves the address bar').toBe(false);
      expect(new URL(friend.url()).searchParams.get('g')).toBe(third.id);
    } finally {
      await friendContext.close();
    }
  });
});
