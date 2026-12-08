import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { entry } from './helpers/chrome';
import { handOrder } from './helpers/order';
import { skipTaste } from './helpers/taste';
import { swipeArm } from './helpers/variant';
import { GUEST_KEY, skipWelcome } from './helpers/welcome';

// Moderation and minors (step 32), on a phone. Settings' Sound off is kept on the device. The
// rail's Report hides the game on this device at once (the card after it takes its place), logs the
// reason only, and Settings' Unhide brings it back. Clear everything (asked first) empties the device
// and the app starts over on the welcome as a new guest. (Step 32's offline-tag proof went with the tag
// in v1.1 step 1: chrome.spec.ts proves the one-time note.) Pacing-independent: nothing waits on a
// game's own clock (a run is proved by the card's phase).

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
const guestId = (page: Page) => page.evaluate((key) => (JSON.parse(window.localStorage.getItem(key) ?? '{}') as { id?: string }).id ?? null, GUEST_KEY);

/** From the feed to Settings the way a player goes: the tab bar's Profile (v1.1 step 2), then the profile's Settings pill. */
async function openSettings(page: Page) {
  await entry(page, 'Profile').click();
  await expect(page.getByTestId('profile-home')).toBeVisible();
  await page.getByTestId('profile-settings').click();
  await expect(page.getByTestId('settings')).toBeVisible();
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

  test('Sound off in Settings: kept on the device, and the change is logged as settings', async ({ page }) => {
    await page.goto('/?debug=1');
    await expect(activeCard(page).getByRole('heading', { level: 2 })).toHaveText(first.title);
    await openSettings(page);
    const sound = page.getByRole('switch', { name: 'Game sound' });
    await expect(sound).toHaveAttribute('aria-checked', 'true');
    await sound.click();
    await expect(sound).toHaveAttribute('aria-checked', 'false');
    const logged = (await tracked(page)).filter((e) => e.name === 'settings');
    expect(logged.map((e) => e.data)).toEqual([{ key: 'sound', value: 'off' }]);

    // A new app open: the setting is kept on the device. (Branch app-without-engine, 2026-12-07: the proof that the
    // engine player started muted read its debug hook, `window.__sapSound`, and went with the engine.)
    await page.goto('/?debug=1');
    await openSettings(page);
    await expect(page.getByRole('switch', { name: 'Game sound' })).toHaveAttribute('aria-checked', 'false');
  });

  test('Report on the card: the game leaves the feed at once with the next card active, report carries the reason only; Unhide in Settings brings it back', async ({ page }) => {
    await page.goto('/');
    const feed = page.getByTestId('feed');
    await expect(activeItem(page)).toHaveAttribute('data-game', first.id);
    // v2.0 step 24: Report waits under the rail's More (two taps).
    await activeCard(page).locator('.card__rail [data-action="more"]').click();
    await activeCard(page).locator('.card__rail [data-action="report"]').click();
    const sheet = page.getByRole('dialog', { name: 'Report this game' });
    await expect(sheet).toBeVisible();
    // Afterglow: the reasons are radio chips in a group named "What’s wrong?"; a tap on a chip picks it.
    const reasons = sheet.getByRole('radiogroup', { name: 'What’s wrong?' });
    await reasons.locator('[data-reason="broken"]').click();
    await expect(reasons.getByRole('radio', { name: 'Broken or won’t load' })).toBeChecked();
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
    // v1.1 step 2: no Back pill on the profile: the tab bar's Feed.
    await page.getByTestId('tab-bar').getByRole('link', { name: 'Feed', exact: true }).click();
    await expect(page.getByTestId('feed')).toBeVisible();
    await expect(page.getByTestId('feed').locator(`li[data-game="${first.id}"]`)).toHaveCount(1);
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
