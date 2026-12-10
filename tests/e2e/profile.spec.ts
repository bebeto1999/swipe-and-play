import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { entry, profileGridTab, tab, tabBar } from './helpers/chrome';
import { tap } from './helpers/gestures';
import { tapToPlay, tapToReplay } from './helpers/card';
import { skipWelcome } from './helpers/welcome';

// Profiles with scores and play history (step 30), on a phone. Every run is recorded on the device per
// guest (`sap:history:<guest id>`): the result sticker says "New best" when a run beats the stored best
// (never on a game's first score), the top bar's Profile entry lists the game with its best and keeps
// it over a reload, a game opens from the profile in the same card, and Clear my history (asked first)
// empties it. Pacing-independent: the runs use the third-party fixture Pop Parade, which ends on its
// own about five seconds into a run without input (score 0) and always has a balloon in reach of a tap
// at the start of a run (score 1 or more), so the second run beats the first whatever the machine's speed.

type SeenEvent = { name: string; game?: string; data: Record<string, unknown> };
const READY_BUDGET_MS = 10_000;
const OVER_BUDGET_MS = 20_000;
const CATALOG = path.resolve(__dirname, '../../apps/web/public/catalog/index.json');
const games = (JSON.parse(readFileSync(CATALOG, 'utf8')) as { games: { id: string; title: string; source?: string }[] }).games;
const build = games.find((g) => g.source === 'submitted' || g.source === 'licensed');
if (!build) throw new Error('the catalog has no third-party build');
const first = games[0];
if (!first) throw new Error('the catalog is empty');

const tracked = (page: Page) => page.evaluate(() => (window as unknown as { __sapEvents?: { recent(): SeenEvent[] } }).__sapEvents?.recent() ?? []);
const of = async (page: Page, name: string) => (await tracked(page)).filter((e) => e.name === name && e.game === build.id);
const activeCard = (page: Page) => page.locator('[data-testid="game-card"][data-active="true"]');

async function centreOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('no box');
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}

/** A tap on the running game until it pops a balloon (a tap sent before the restart reached the game pops nothing). */
async function popOne(page: Page, card: Locator) {
  const score = card.getByTestId('score');
  for (let i = 0; i < 6; i += 1) {
    await tap(page, await centreOf(card.getByTestId('game-host')));
    try {
      await expect(score).toHaveText(/^[1-9]\d*$/, { timeout: 1500 });
      return;
    } catch {
      if ((await card.getAttribute('data-phase')) !== 'playing') break;
    }
  }
  throw new Error('no balloon was popped');
}

test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
  // Nothing flushes on its own: every event stays readable through the hook.
  await page.addInitScript(() => {
    (window as unknown as { __sapEventsHold?: boolean }).__sapEventsHold = true;
  });
});

test('a run that beats the stored best says New best (the first score does not); the profile lists the game with its best, keeps it over a reload, plays it, and Clear my history empties it', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto(`/?g=${build.id}`);
  const card = activeCard(page);
  await expect(card.getByRole('heading', { level: 2 })).toHaveText(build.title);
  await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });

  // The first run, no input: the balloons escape and the game ends on its own at 0. A first score is not a best beaten.
  await tapToPlay(page, card);
  await expect(card).toHaveAttribute('data-phase', 'playing');
  const sticker = card.getByTestId('over');
  await expect(sticker).toBeVisible({ timeout: OVER_BUDGET_MS });
  await expect(sticker.locator('.card__figure')).toHaveText('0');
  await expect(sticker.getByTestId('new-best')).toHaveCount(0);

  // The second run: a tap pops a balloon, so it ends above 0: New best, and the best event with the best it beat.
  await tapToReplay(page, card);
  await expect(card).toHaveAttribute('data-phase', 'playing');
  await popOne(page, card);
  await expect(sticker).toBeVisible({ timeout: OVER_BUDGET_MS });
  const best = Number(await sticker.locator('.card__figure').textContent());
  expect(best).toBeGreaterThan(0);
  await expect(sticker.getByTestId('new-best')).toHaveText('New best');
  await expect.poll(async () => (await of(page, 'best')).map((e) => e.data)).toEqual([{ score: best, prev: 0 }]);

  // The tab bar's Profile (v1.1 step 2): the game among the bests and the recent games; no game runs behind it.
  await tap(page, await centreOf(entry(page, 'Profile')));
  const profile = page.getByTestId('profile');
  await expect(profile).toBeVisible();
  await expect(page.locator('iframe')).toHaveCount(0);
  await expect(profile.getByTestId('profile-private')).toHaveText('Private, and kept on this device until you sign in.');
  const bestTile = profile.getByTestId('profile-bests').locator(`li[data-game="${build.id}"]`);
  await expect(bestTile.getByTestId('best-score')).toHaveText(`Best ${best}`);
  await expect(bestTile.locator('time')).toHaveText('Today');
  await expect(profile.getByTestId('profile-recent').locator(`li[data-game="${build.id}"]`)).toContainText('Played 2 times');
  await expect(profile.locator('[data-stat="games"] dd')).toHaveText('1');
  await expect(profile.locator('[data-stat="bests"] dd')).toHaveText('1');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'nothing sideways').toBe(true);

  // A reload keeps it: the history is the device's, per guest.
  await page.reload();
  await expect(bestTile.getByTestId('best-score')).toHaveText(`Best ${best}`);

  // A tap plays the game in the same card; Back returns to the profile.
  await bestTile.scrollIntoViewIfNeeded();
  await tap(page, await centreOf(bestTile.getByTestId('tile')));
  const player = page.getByTestId('profile-player');
  await expect(player).toBeVisible();
  await expect(player.getByRole('heading', { level: 2 })).toHaveText(build.title);
  await expect(page.locator('iframe'), 'one game at a time').toHaveCount(1);
  await tap(page, await centreOf(player.getByRole('button', { name: 'Back to your profile' })));
  await expect(player).toHaveCount(0);
  await expect(page.locator('iframe')).toHaveCount(0);

  // Clear my history, asked first: the empty state, and nothing of it left in storage.
  const ask = profile.getByRole('button', { name: 'Clear my history' });
  await ask.scrollIntoViewIfNeeded();
  await tap(page, await centreOf(ask));
  const confirm = profile.getByTestId('profile-confirm');
  await expect(confirm).toContainText('likes and saves');
  await expect(confirm.getByRole('button', { name: 'Keep it' })).toBeFocused();
  await expect(confirm.getByRole('button', { name: 'Clear it' }), 'the question comes into view').toBeInViewport();
  await tap(page, await centreOf(confirm.getByRole('button', { name: 'Clear it' })));
  await expect(profile.getByTestId('profile-empty')).toBeVisible();
  await expect(profile.getByTestId('profile-stats')).toHaveCount(0);
  expect(await page.evaluate(() => Object.keys(window.localStorage).filter((key) => key.startsWith('sap:history:')))).toEqual([]);
});

test('from 320px the top bar keeps one 56px row (the wordmark) and the tab bar its five 48px tabs on one row; Saved is a tab of the profile’s grid; Sign in sits on the profile', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto(`/?g=${first.id}`);
  await expect(activeCard(page)).toBeVisible();
  // v1.1 step 1: no top bar on the feed; v1.1 step 2: the tab bar leads to the screens that keep one.
  await expect(page.getByRole('banner')).toHaveCount(0);
  await tap(page, await centreOf(tab(page, 'Profile')));
  await expect(page.getByTestId('profile-empty'), 'a new guest').toBeVisible();
  await tap(page, await centreOf(profileGridTab(page, 'Saved')));
  await tap(page, await centreOf(entry(page, 'Saved')));
  await expect(page.getByTestId('saved')).toBeVisible();
  const bar = page.getByRole('banner');
  await expect(bar.getByRole('link')).toHaveText(['Swipe And Play']);
  expect((await bar.boundingBox())?.height).toBeLessThanOrEqual(57);
  await expect(bar.getByRole('button', { name: 'Sign in' })).toHaveCount(0);
  const tabs = tabBar(page).getByRole('link');
  await expect(tabs).toHaveText(['Home', 'Feed', 'Create', 'Activity', 'Profile']);
  const boxes = await Promise.all((await tabs.all()).map(async (l) => (await l.boundingBox()) ?? { x: -1, y: -1, width: 0, height: 0 }));
  expect(Math.max(...boxes.map((b) => b.y)) - Math.min(...boxes.map((b) => b.y)), 'one row').toBeLessThan(2);
  for (const b of boxes) expect(Math.min(b.width, b.height), 'a 48px target').toBeGreaterThanOrEqual(48);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await expect(tab(page, 'Profile')).toHaveAttribute('aria-current', 'page');
  await expect(page.getByTestId('sub-back')).toHaveAttribute('aria-label', 'Back to your profile');
  await tap(page, await centreOf(page.getByRole('button', { name: 'Back to your profile' })));
  await expect(page.getByTestId('profile').getByRole('button', { name: 'Sign in' })).toBeVisible();
});

