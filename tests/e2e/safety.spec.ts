import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { tap } from './helpers/gestures';
import { handOrder } from './helpers/order';
import { skipTaste } from './helpers/taste';
import { swipeArm } from './helpers/variant';
import { GUEST_KEY, skipWelcome } from './helpers/welcome';
import { GAMES_ORIGIN } from './playwright.config';

// Moderation and minors (step 32), on a phone. Settings' Sound off reaches the engine player (the dev
// hook `window.__sapSound` on the game's own page, `?debug=1`): a game started after it is muted. The
// rail's Report hides the game on this device at once (the card after it takes its place), logs the
// reason only, and Settings' Unhide brings it back. Clear everything (asked first) empties the device
// and the app starts over on the welcome as a new guest. The offline tag never shows while a game is in
// play. Pacing-independent: nothing waits on a game's own clock (a run is proved by the card's phase;
// the offline tag is watched by a recorder for the whole run, however short).

type SeenEvent = { name: string; game?: string; data: Record<string, unknown> };
const READY_BUDGET_MS = 10_000;
const CATALOG = path.resolve(__dirname, '../../apps/web/public/catalog/index.json');
const games = (JSON.parse(readFileSync(CATALOG, 'utf8')) as { games: { id: string; title: string }[] }).games;
const first = games[0];
const second = games[1];
if (!first || !second) throw new Error('the catalog has too few games');

const tracked = (page: Page) => page.evaluate(() => (window as unknown as { __sapEvents?: { recent(): SeenEvent[] } }).__sapEvents?.recent() ?? []);
const activeItem = (page: Page) => page.locator('li[data-active="true"]');
const activeCard = (page: Page) => page.locator('li[data-active="true"] [data-testid="game-card"]');
const playFrame = (page: Page, id: string) => page.frames().find((f) => f.url().startsWith(`${GAMES_ORIGIN}/play/`) && f.url().includes(encodeURIComponent(`/catalog/${id}.json`)));
const guestId = (page: Page) => page.evaluate((key) => (JSON.parse(window.localStorage.getItem(key) ?? '{}') as { id?: string }).id ?? null, GUEST_KEY);

async function centreOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('no box');
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}

/** From the feed to Settings the way a player goes: the top bar's Profile, then the profile's Settings pill. */
async function openSettings(page: Page) {
  await page.locator('.topbar__profile').click();
  await expect(page.getByTestId('profile-home')).toBeVisible();
  await page.getByTestId('profile-settings').click();
  await expect(page.getByTestId('settings')).toBeVisible();
}

declare global {
  interface Window {
    /** Step 32's recorder: every moment the active card was in play, and whether the offline tag was on screen then. */
    __safetyOffline?: { playing: number; tagWhilePlaying: number; tagSeen: number };
  }
}

test.describe('settings and reports', () => {
  test.beforeEach(async ({ page }) => {
    await skipWelcome(page);
    await handOrder(page);
    // Nothing flushes on its own: every event stays readable through the hook.
    await page.addInitScript(() => {
      (window as unknown as { __sapEventsHold?: boolean }).__sapEventsHold = true;
    });
  });

  test('Sound off in Settings: the next game starts muted (the player says so through its debug hook), and the change is logged as settings', async ({ page }) => {
    await page.goto('/?debug=1');
    await expect(activeCard(page).getByRole('heading', { level: 2 })).toHaveText(first.title);
    await openSettings(page);
    const sound = page.getByRole('switch', { name: 'Game sound' });
    await expect(sound).toHaveAttribute('aria-checked', 'true');
    await sound.click();
    await expect(sound).toHaveAttribute('aria-checked', 'false');
    const logged = (await tracked(page)).filter((e) => e.name === 'settings');
    expect(logged.map((e) => e.data)).toEqual([{ key: 'sound', value: 'off' }]);

    // A new app open: the setting is kept on the device and the game frame is told before it plays.
    await page.goto(`/?g=${first.id}&debug=1`);
    const card = activeCard(page);
    await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
    await expect.poll(() => playFrame(page, first.id)?.evaluate(() => window.__sapSound?.muted?.() ?? null) ?? null, { timeout: READY_BUDGET_MS }).toBe(true);
    await tap(page, await centreOf(card.locator('.card__play')));
    await expect(card).not.toHaveAttribute('data-phase', 'preview');
    // Unlocked by the Play tap, and silent: no audio context was ever made.
    await expect.poll(() => playFrame(page, first.id)?.evaluate(() => window.__sapSound?.state() ?? null) ?? null).toBe('muted');
    expect(await playFrame(page, first.id)?.evaluate(() => window.__sapSound?.context() ?? null)).toBeNull();
  });

  test('Report on the card: the game leaves the feed at once with the next card active, report carries the reason only; Unhide in Settings brings it back', async ({ page }) => {
    await page.goto('/');
    const feed = page.getByTestId('feed');
    await expect(activeItem(page)).toHaveAttribute('data-game', first.id);
    await activeCard(page).locator('.card__rail [data-action="report"]').click();
    const sheet = page.getByRole('dialog', { name: 'Report this game' });
    await expect(sheet).toBeVisible();
    await sheet.getByLabel('What’s wrong?').selectOption('broken');
    await sheet.getByLabel('Anything else? (optional)').fill('the screen stays black');
    await sheet.getByRole('button', { name: 'Report and hide' }).click();

    await expect(sheet).toHaveCount(0);
    await expect(feed.locator(`li[data-game="${first.id}"]`)).toHaveCount(0);
    await expect(activeItem(page)).toHaveAttribute('data-game', second.id);
    await expect(feed).toHaveAttribute('data-active-index', '0');
    await expect(activeCard(page).getByRole('heading', { level: 2 })).toHaveText(second.title);
    await expect(page.getByTestId('report-note')).toHaveText(`${first.title} is hidden on this device. Thanks, your report is saved here to send later.`);
    const reports = (await tracked(page)).filter((e) => e.name === 'report');
    expect(reports.map((e) => [e.game, e.data])).toEqual([[first.id, { reason: 'broken' }]]);
    expect(JSON.stringify(await tracked(page)), 'the note is never in an event').not.toContain('stays black');

    // Settings lists it; Unhide brings it back to this device's feed.
    await openSettings(page);
    const row = page.getByTestId('hidden-game');
    await expect(row).toHaveCount(1);
    await expect(row).toHaveAttribute('data-game', first.id);
    await row.getByRole('button', { name: `Unhide ${first.title}` }).click();
    await expect(page.getByTestId('hidden-game')).toHaveCount(0);
    await page.getByRole('button', { name: 'Back to your profile' }).click();
    await page.getByRole('button', { name: 'Back to the feed' }).click();
    await expect(page.getByTestId('feed')).toBeVisible();
    await expect(page.getByTestId('feed').locator(`li[data-game="${first.id}"]`)).toHaveCount(1);
  });

  test('the offline tag is never on screen while a game is in play', async ({ page }) => {
    await page.goto(`/?g=${first.id}`);
    const card = activeCard(page);
    await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
    // The service worker reports in (the tag the idle shell shows).
    await expect(page.getByTestId('offline-tag')).toBeVisible({ timeout: 20_000 });
    await page.evaluate(() => {
      const record = { playing: 0, tagWhilePlaying: 0, tagSeen: 0 };
      window.__safetyOffline = record;
      const check = () => {
        const tag = document.querySelector('[data-testid="offline-tag"]');
        if (tag) record.tagSeen += 1;
        if (document.querySelector('[data-active="true"] [data-testid="game-card"][data-phase="playing"]')) {
          record.playing += 1;
          if (tag) record.tagWhilePlaying += 1;
        }
      };
      new MutationObserver(check).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-phase'] });
    });
    await tap(page, await centreOf(card.locator('.card__play')));
    await expect.poll(() => page.evaluate(() => window.__safetyOffline?.playing ?? 0)).toBeGreaterThan(0);
    const record = await page.evaluate(() => window.__safetyOffline);
    expect(record?.tagWhilePlaying, 'the tag stepped aside during play').toBe(0);
  });
});

test('Clear everything (asked first) empties the device: the app starts over on the welcome as a new guest', async ({ page }) => {
  // A first visitor (no welcome flag seeded): the welcome, then the feed.
  await swipeArm(page);
  await skipTaste(page);
  await page.goto('/');
  await expect(page.getByTestId('welcome')).toBeVisible();
  await page.getByRole('button', { name: 'Play as guest' }).click();
  await expect(page.getByTestId('feed')).toBeVisible();
  const before = await guestId(page);
  expect(before).toBeTruthy();
  await activeCard(page).locator('.card__rail [data-action="like"]').click();

  await openSettings(page);
  await page.getByRole('button', { name: 'Clear everything on this device' }).click();
  await expect(page.getByTestId('settings-confirm')).toBeVisible();
  await page.getByRole('button', { name: 'Clear everything', exact: true }).click();

  await expect(page.getByTestId('welcome')).toBeVisible({ timeout: READY_BUDGET_MS });
  await expect(page).toHaveURL(/\/$/);
  await expect.poll(() => guestId(page)).not.toBeNull();
  const after = await guestId(page);
  expect(after).not.toBe(before);
  const left = await page.evaluate(() => Object.keys(window.localStorage).filter((key) => key.startsWith('sap:reactions:') || key.startsWith('sap:history:') || key === 'sap:welcomed'));
  expect(left).toEqual([]);
  const opened = (await tracked(page)).filter((e) => e.name === 'app-open');
  expect(opened[0]?.data.visit, 'a first visit').toBe('first');
});
