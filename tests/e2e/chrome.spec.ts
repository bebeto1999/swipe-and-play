import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { adsOff } from './helpers/ads';
import { OFFLINE_TOLD_KEY, tab, tabBar } from './helpers/chrome';
import { tap } from './helpers/gestures';
import { handOrder } from './helpers/order';
import { skipWelcome } from './helpers/welcome';

// v1.1 step 1 (`socnobar`): the feed chrome, on a phone at the board's 412x915 and a small 375x667.
// No top bar on the feed: the card's top edge is the screen's and the game frame covers the screen;
// nothing of the app sits over the top of the card at rest. v1.1 step 2 (`soctabs`): the tab bar lies
// over the card's foot (translucent), fades (opacity, inert) while the game plays and comes back with
// the chrome. A game opened from the grid owns the screen the same way, its Back a small round at the
// top left. "Offline ready" is a one-time note on a fresh install, never
// during play, not again after a reload, and a line in Settings. The screens that are not a game keep
// their wordmark bar. Pacing-independent: a run is proved by the card's phase, never a game's clock.

const READY_BUDGET_MS = 10_000;
/** The band the board measured: the top bar and the Offline ready pill covered it on the live site. */
const TOP_BAND_PX = 130;
const CATALOG = path.resolve(__dirname, '../../apps/web/public/catalog/index.json');
const games = (JSON.parse(readFileSync(CATALOG, 'utf8')) as { games: { id: string; title: string }[] }).games;
const first = games[0];
if (!first) throw new Error('the catalog is empty');

const activeCard = (page: Page) => page.locator('[data-active="true"] [data-testid="game-card"]');
const activeFrame = (page: Page) => page.locator('[data-active="true"] [data-testid="game-host"] iframe');

async function centreOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('no box');
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}

/**
 * Everything of the app's own document that paints inside the top band and is not the game: an element
 * with a fill, a border, an image or text of its own, seen (not faded out), outside the card's screen
 * (the poster, the clip and the game frame are the game's picture).
 * The card itself and the wrappers it sits in are the game's backdrop, not cover.
 */
function coverOfTopBand(page: Page, band: number) {
  return page.evaluate((band) => {
    const card = document.querySelector('[data-active="true"] [data-testid="game-card"]');
    const found: string[] = [];
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.width * r.height <= 1 || r.bottom <= 0 || r.top >= band || r.right <= 0 || r.left >= window.innerWidth) continue;
      if (card && (el === card || el.contains(card) || el.closest('.card__screen'))) continue;
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const style = getComputedStyle(el);
      const fill = style.backgroundColor !== 'rgba(0, 0, 0, 0)' && style.backgroundColor !== 'transparent';
      const border = ['Top', 'Right', 'Bottom', 'Left'].some((side) => parseFloat(style.getPropertyValue(`border-${side.toLowerCase()}-width`)) > 0);
      const text = [...el.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && (node.textContent ?? '').trim() !== '');
      const media = ['IMG', 'VIDEO', 'IFRAME', 'svg', 'CANVAS'].includes(el.tagName);
      if (fill || border || text || media || style.backgroundImage !== 'none' || style.boxShadow !== 'none') found.push(`${el.tagName.toLowerCase()}.${String(el.className).replace(/\s+/g, '.')}`);
    }
    return found;
  }, band);
}

for (const viewport of [
  { width: 412, height: 915 },
  { width: 375, height: 667 },
]) {
  test.describe(`the feed at ${viewport.width}x${viewport.height}`, () => {
    test.use({ viewport });

    test.beforeEach(async ({ page }) => {
      await skipWelcome(page);
      await handOrder(page);
    });

    test('no top bar: the card starts at the top of the screen, the game frame covers it, nothing sits over its top; the tab bar lies over its foot', async ({ page }) => {
      await page.goto('/');
      const card = activeCard(page);
      await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
      await expect(page.getByRole('banner'), 'no top bar on the feed').toHaveCount(0);
      await expect(page.getByTestId('offline-tag'), 'no Offline ready pill').toHaveCount(0);

      const box = await card.boundingBox();
      const frame = await activeFrame(page).boundingBox();
      if (!box || !frame) throw new Error('no card or frame box');
      expect([box.x, box.y, box.width, box.height].map(Math.round), 'the card is the screen').toEqual([0, 0, viewport.width, viewport.height]);
      expect([frame.x, frame.y, frame.width, frame.height].map(Math.round), 'the game frame is full-bleed').toEqual([0, 0, viewport.width, viewport.height]);
      const metrics = await page.evaluate(() => ({ scrollHeight: document.documentElement.scrollHeight, innerHeight: window.innerHeight, scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth }));
      expect(metrics.scrollHeight, 'no page scroll').toBeLessThanOrEqual(metrics.innerHeight);
      expect(metrics.scrollWidth, 'nothing sideways').toBeLessThanOrEqual(metrics.innerWidth);

      await expect(page.getByTestId('overlay-icons'), 'step 1’s icons went into the tab bar').toHaveCount(0);
      expect(await coverOfTopBand(page, TOP_BAND_PX), `nothing of the app over the card's top ${TOP_BAND_PX}px`).toEqual([]);
      // The tab bar: five tabs at the foot, each at least 48px, the feed's marked; the Play pill sits above it.
      const bar = tabBar(page);
      await expect(bar).toHaveAttribute('data-variant', 'overlay');
      const barBox = await bar.boundingBox();
      if (!barBox) throw new Error('no tab bar');
      expect(Math.round(barBox.y + barBox.height), 'at the screen’s foot').toBe(viewport.height);
      const tabs = bar.getByRole('link');
      await expect(tabs).toHaveText(['Feed', 'Discover', 'Create', 'Activity', 'Profile']);
      for (const link of await tabs.all()) {
        const r = await link.boundingBox();
        if (!r) throw new Error('a tab has no box');
        expect(Math.round(r.width), 'a 48px target').toBeGreaterThanOrEqual(48);
        expect(Math.round(r.height), 'a 48px target').toBeGreaterThanOrEqual(48);
      }
      await expect(tab(page, 'Feed')).toHaveAttribute('aria-current', 'page');
      const create = await tab(page, 'Create').boundingBox();
      expect(create && Math.abs(create.x + create.width / 2 - viewport.width / 2) <= 2, 'Create dead centre').toBe(true);
      const play = await card.locator('.card__play').boundingBox();
      expect(play && play.y + play.height <= barBox.y, 'the Play pill clear of the bar').toBe(true);
    });

    test('the tab bar fades with the chrome during play (inert: taps reach the game) and comes back when it stops', async ({ page }) => {
      await page.goto('/');
      const card = activeCard(page);
      await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
      const overlay = tabBar(page);
      await expect(overlay).toHaveCSS('opacity', '1');
      await tap(page, await centreOf(card.locator('.card__play')));
      await expect(card).toHaveAttribute('data-phase', /^(playing|over)$/);
      if ((await card.getAttribute('data-phase')) === 'playing') {
        await expect(overlay).toHaveAttribute('data-hidden', 'true');
        await expect(overlay).toHaveAttribute('inert', '');
        await expect(overlay).toHaveCSS('opacity', '0');
        // Escape stops the run in place: the Paused sticker, and the bar with it (or the run ended first).
        await page.keyboard.press('Escape');
      }
      await expect(card).toHaveAttribute('data-phase', /^(paused|over)$/);
      await expect(overlay).not.toHaveAttribute('data-hidden', 'true');
      await expect(overlay).toHaveCSS('opacity', '1');
      await tap(page, await centreOf(tab(page, 'Profile')));
      await expect(page.getByTestId('profile')).toBeVisible();
    });
  });
}

test.describe('a game opened from the grid at 412x915', () => {
  test.use({ viewport: { width: 412, height: 915 } });

  test('owns the screen like a feed card: no top bar, the frame full-bleed, one Back round, the tab bar over its foot; the top bar returns with the grid', async ({ page }) => {
    await skipWelcome(page);
    await handOrder(page);
    await page.goto('/?variant=grid');
    await expect(page.getByRole('banner'), 'the grid itself keeps its bar').toBeVisible();
    await tap(page, await centreOf(page.getByTestId('grid').getByTestId('tile').first()));
    const player = page.getByTestId('grid-player');
    const card = player.getByTestId('game-card');
    await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
    await expect(page.getByRole('banner')).toHaveCount(0);
    const box = await card.boundingBox();
    const frame = await card.locator('iframe').boundingBox();
    if (!box || !frame) throw new Error('no card or frame box');
    expect([box.x, box.y, box.width, box.height].map(Math.round)).toEqual([0, 0, 412, 915]);
    expect([frame.x, frame.y, frame.width, frame.height].map(Math.round)).toEqual([0, 0, 412, 915]);
    await expect(tabBar(page)).toHaveAttribute('data-variant', 'overlay');
    await expect(tab(page, 'Discover')).toHaveAttribute('aria-current', 'page');
    const back = player.getByTestId('player-corner').getByRole('button', { name: 'Back to the grid' });
    await expect(back).toBeVisible();
    const r = await back.boundingBox();
    expect(r && r.x < 206 && r.y + r.height <= 60, 'the top left corner').toBe(true);
    await tap(page, await centreOf(back));
    await expect(player).toHaveCount(0);
    await expect(page.getByRole('banner')).toBeVisible();
  });
});

test.describe('Offline ready, once', () => {
  test.use({ viewport: { width: 412, height: 915 } });

  test('a fresh install gets one note (never during play), remembered: a reload says nothing; Settings says ready', async ({ page }) => {
    test.setTimeout(60_000);
    await adsOff(page);
    // NOT `skipWelcome`, `swipeArm` or `skipTaste`: they seed the note as told. A game link skips the welcome (and the mood screen) itself.
    await page.addInitScript((key) => {
      // The note's appearances for this page load, and whether one ever showed while a game was in play.
      const seen = { shown: 0, whilePlaying: 0, told: window.localStorage.getItem(key) };
      (window as unknown as { __chromeToast: typeof seen }).__chromeToast = seen;
      const check = () => {
        const toast = document.querySelector('[data-testid="offline-toast"]');
        if (!toast) return;
        seen.shown += 1;
        if (document.querySelector('[data-active="true"] [data-testid="game-card"][data-phase="playing"]')) seen.whilePlaying += 1;
      };
      new MutationObserver(check).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-phase'] });
    }, OFFLINE_TOLD_KEY);
    await page.goto(`/?g=${first.id}&order=hand&variant=swipe`);
    const card = activeCard(page);
    await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
    const toast = page.getByTestId('offline-toast');
    // The dev service worker installs a few seconds in (the plugin's first-install report).
    await expect(toast, 'the note on a fresh install').toBeVisible({ timeout: 30_000 });
    await expect(toast).toHaveText('Swipe And Play now works offline.');
    await expect(toast.getByRole('button', { name: 'Dismiss' })).toBeVisible();
    const box = await toast.boundingBox();
    expect(box && box.y >= 52, 'under the corner row').toBe(true);
    expect(await page.evaluate((key) => window.localStorage.getItem(key), OFFLINE_TOLD_KEY), 'remembered at once').toBe('1');

    // A game that starts takes it away: never during play.
    await tap(page, await centreOf(card.locator('.card__play')));
    await expect(card).toHaveAttribute('data-phase', /^(playing|over)$/);
    await expect(toast).toHaveCount(0);
    const firstLoad = await page.evaluate(() => (window as unknown as { __chromeToast: { shown: number; whilePlaying: number } }).__chromeToast);
    expect(firstLoad.shown).toBeGreaterThan(0);
    expect(firstLoad.whilePlaying, 'never on screen with a game in play').toBe(0);

    // A reload: the worker is active and the app knows it (Settings says ready), and the note stays unsaid.
    await page.reload();
    await expect(activeCard(page)).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
    await expect.poll(() => page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration())?.active)), { timeout: 20_000 }).toBe(true);
    await tap(page, await centreOf(tab(page, 'Profile')));
    await tap(page, await centreOf(page.getByTestId('profile-settings')));
    await expect(page.getByTestId('offline-status')).toHaveText('Works offline: ready');
    const reloaded = await page.evaluate(() => (window as unknown as { __chromeToast: { shown: number; told: string | null } }).__chromeToast);
    expect(reloaded.told, 'the device was told before this load').toBe('1');
    expect(reloaded.shown, 'once per install: nothing after the reload').toBe(0);
  });
});

test.describe('the screens that are not a game keep the wordmark bar', () => {
  test.use({ viewport: { width: 375, height: 667 } });

  test('welcome, mood and session, Saved, the profile, Settings, Create, Activity, Discover and the results page; a solid tab bar on the tabs, none during onboarding or on a tool page', async ({ page }) => {
    test.setTimeout(60_000);
    await skipWelcome(page);
    for (const [url, screen] of [
      ['/?welcome=1', 'welcome'],
      ['/?taste=1', 'taste'],
      ['/?saved=1', 'saved'],
      ['/?profile=1', 'profile'],
      ['/?settings=1', 'settings'],
      ['/?create=1', 'create-home'],
      ['/?activity=1', 'activity'],
      ['/?discover=1', 'grid'],
      ['/?results=1', 'results'],
    ] as const) {
      await page.goto(url);
      await expect(page.getByTestId(screen), url).toBeVisible({ timeout: READY_BUDGET_MS });
      const bar = page.getByRole('banner');
      await expect(bar, `${url}: the top bar`).toBeVisible();
      await expect(bar.getByRole('link', { name: 'Swipe And Play' }), `${url}: the wordmark`).toBeVisible();
      const r = await bar.boundingBox();
      expect(r && Math.round(r.y) === 0 && r.height <= 57, `${url}: 56px at the top`).toBe(true);
      await expect(page.getByTestId('overlay-icons'), `${url}: no overlay icons`).toHaveCount(0);
      const tabbed = !['welcome', 'taste', 'results'].includes(screen);
      await expect(tabBar(page), `${url}: the tab bar`).toHaveCount(tabbed ? 1 : 0);
      if (tabbed) {
        await expect(tabBar(page)).toHaveAttribute('data-variant', 'solid');
        const t = await tabBar(page).boundingBox();
        expect(t && Math.round(t.y + t.height) === 667, `${url}: at the foot`).toBe(true);
      }
    }
  });
});
