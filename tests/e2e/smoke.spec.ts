import { expect, test } from '@playwright/test';
import { swipe } from './helpers/gestures';
import { skipWelcome } from './helpers/welcome';
import { GAMES_ORIGIN } from './playwright.config';

// Smoke: the two origins answer on a phone, the PWA pieces are wired, and the touch helper works.
// Feed, cards and games get their own specs from step 6 on; the welcome (the first open) has welcome.spec.

test('the shell loads on a phone: a first open shows the welcome', async ({ page }) => {
  const started = Date.now();
  await page.goto('/');
  await expect(page.getByTestId('shell')).toBeVisible();
  await expect(page.getByTestId('welcome').getByRole('heading', { level: 2 })).toHaveText('Swipe. Play. No more choosing.');
  test.info().annotations.push({ type: 'time-to-shell-ms', description: String(Date.now() - started) });
  await expect(page).toHaveTitle(/Swipe And Play/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Swipe And Play');
  await expect(page.getByRole('button', { name: 'Play as guest' })).toBeVisible();
});

test('the web manifest is served and a service worker takes over', async ({ page, request }) => {
  await page.goto('/');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  expect(href, 'index.html links a manifest').toBeTruthy();
  const manifest = await request.get(new URL(href ?? '', page.url()).toString());
  expect(manifest.ok()).toBe(true);
  const body = (await manifest.json()) as { name?: string; display?: string; icons?: unknown[] };
  expect(body.name).toBe('Swipe And Play');
  expect(body.display).toBe('standalone');
  expect(body.icons?.length ?? 0).toBeGreaterThan(0);

  const state = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return 'unsupported';
    const ready = navigator.serviceWorker.ready.then((reg) => (reg.active ? 'active' : 'registered'));
    const late = new Promise<string>((resolve) => setTimeout(() => resolve('timeout'), 15_000));
    return Promise.race([ready, late]);
  });
  expect(state).toBe('active');
});

test('the game origin answers and is not the feed origin', async ({ page, baseURL }) => {
  const response = await page.goto(GAMES_ORIGIN);
  expect(response?.ok()).toBe(true);
  await expect(page.getByText('game origin')).toBeVisible();
  expect(new URL(page.url()).origin).not.toBe(new URL(baseURL ?? '').origin);
});

declare global {
  interface Window {
    __touchTypes: string[];
  }
}

test('a vertical finger swipe reaches the page as touch events', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('/');
  // Install the listeners and wait for that before the first CDP touch event: the two travel
  // different paths and a touchstart can otherwise land before the listener exists.
  await page.evaluate(() => {
    window.__touchTypes = [];
    for (const type of ['touchstart', 'touchmove', 'touchend']) {
      window.addEventListener(type, (event) => window.__touchTypes.push(event.type), { passive: true });
    }
  });
  // Start on the feed's own chrome (the card's panel sticker; v1.1 step 1 took the top bar off the feed):
  // the screen's centre is the game's cross-origin frame since step 9, and touches that start there
  // belong to that document.
  const panel = await page.locator('[data-active="true"] .card__panel').boundingBox();
  if (!panel) throw new Error('the card panel has no box');
  await swipe(page, 'down', { from: { x: Math.round(panel.x + panel.width / 2), y: Math.round(panel.y + panel.height / 2) }, distance: 200 });
  await expect.poll(() => page.evaluate(() => window.__touchTypes)).toEqual(expect.arrayContaining(['touchstart', 'touchmove', 'touchend']));
  await expect(page.getByTestId('shell')).toBeVisible();
});
