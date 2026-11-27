import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Frame, type Locator, type Page } from '@playwright/test';
import { adsOff } from './helpers/ads';
import { OFFLINE_TOLD_KEY, tab, tabBar } from './helpers/chrome';
import { tap } from './helpers/gestures';
import { cardTap, tapToPlay } from './helpers/card';
import { handOrder } from './helpers/order';
import { skipWelcome } from './helpers/welcome';
import { GAMES_ORIGIN } from './playwright.config';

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
/**
 * v1.1 step 3's sticker on the first card (Neon Metronome, its title on two lines, two mood tags and the
 * length), measured before v1.1 step 4: its box on screen (tilted) and its own height. The lighter sticker
 * must stay within half of each.
 */
const OLD_STICKER: Record<number, { box: number; layout: number }> = { 412: { box: 240, layout: 232 }, 375: { box: 239, layout: 232 } };
/** The lighter sticker with the mood tag on its top edge (124px measured at both widths): about half the old box. */
const STICKER_WITH_MOOD_PX = 128;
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
      // v2.0 step 24 (card v2, the owner's box): the game's own sticker and its tags sit at the card's top on purpose; nothing
      // else of the app may (no top bar, no pill).
      if (el.closest('.card__top')) continue;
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
      expect(await coverOfTopBand(page, TOP_BAND_PX), `nothing of the app but the game's sticker over the card's top ${TOP_BAND_PX}px`).toEqual([]);
      const top = await card.locator('.card__top').boundingBox();
      expect(top && top.y < TOP_BAND_PX, 'v2.0 step 24: the game’s sticker is what sits at the top').toBe(true);
      // The tab bar: five tabs at the foot, each at least 48px, the feed's marked; the sticker sits above it (v2.0 step 10+: no Play pill).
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
      const sticker = await card.getByTestId('card-sticker').boundingBox();
      expect(sticker && sticker.y + sticker.height <= barBox.y, 'the sticker clear of the bar').toBe(true);
    });

    test('v1.1 step 4: the lighter sticker is at most half the old one: a one-line title ending in the length (v2.0 step 24: the creator in its own pill at the foot), one mood on its edge', async ({ page }) => {
      await page.goto('/');
      const card = activeCard(page);
      await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
      await page.evaluate(() => Promise.all([document.fonts.ready, document.fonts.load('16px "Bowlby One SC"'), document.fonts.load('700 16px "Sofia Sans"')]));
      const sticker = card.getByTestId('card-sticker');
      const box = await sticker.boundingBox();
      const layout = await sticker.evaluate((el) => (el as HTMLElement).offsetHeight);
      if (!box) throw new Error('no sticker');
      const old = OLD_STICKER[viewport.width];
      if (!old) throw new Error('no measure for this width');
      expect(Math.round(box.height), `the sticker on screen: at most half of v1.1 step 3's ${old.box}px`).toBeLessThanOrEqual(Math.floor(old.box / 2));
      expect(layout, `its own height: at most half of ${old.layout}px`).toBeLessThanOrEqual(Math.floor(old.layout / 2));
      // The mood tag rides on the top edge: with it the facts still take about half the old height.
      const mood = await card.getByTestId('card-mood').boundingBox();
      if (!mood) throw new Error('no mood tag');
      expect(Math.round(box.y + box.height - Math.min(box.y, mood.y)), 'the sticker with its mood tag').toBeLessThanOrEqual(STICKER_WITH_MOOD_PX);
      expect(mood.y + mood.height / 2 <= box.y + 16, 'the tag on the top edge, not a row of its own').toBe(true);

      // The title: one line in the small display size (its own height: the sticker is tilted), ending in the length tag;
      // v2.0 step 24: the creator line is one row in the creator pill at the foot, its Follow last.
      const title = card.getByRole('heading', { level: 2 });
      const lines = await title.evaluate((el) => ({ height: (el as HTMLElement).offsetHeight, size: parseFloat(getComputedStyle(el).fontSize), wrap: getComputedStyle(el).whiteSpace, end: getComputedStyle(el).textOverflow }));
      expect(lines.height, 'one line').toBeLessThanOrEqual(lines.size * 1.3);
      expect([lines.wrap, lines.end]).toEqual(['nowrap', 'ellipsis']);
      const line = card.getByTestId('card-creator').getByTestId('creator-line');
      const row = await line.boundingBox();
      const length = await sticker.getByTestId('card-length').boundingBox();
      const titleBox = await title.boundingBox();
      const follow = await line.getByTestId('follow').boundingBox();
      if (!row || !length || !follow || !titleBox) throw new Error('no creator line');
      expect(await line.evaluate((el) => (el as HTMLElement).offsetHeight), 'one row').toBeLessThanOrEqual(44);
      expect(row.y, 'the creator pill at the foot, under the sticker').toBeGreaterThan(box.y + box.height);
      expect(length.x, 'the length after the title').toBeGreaterThan(titleBox.x + titleBox.width - 1);
      expect(length.x + length.width <= box.x + box.width && length.height < follow.height, 'a small tag inside the sticker').toBe(true);

      // A title too long for the line ends in an ellipsis on screen; the card's name is still the whole title.
      const long = 'The Extremely Long Midnight Rooftop Runner Championship';
      const shown = await title.evaluate((el, text) => {
        el.textContent = text;
        return { clipped: el.scrollWidth > el.clientWidth, height: (el as HTMLElement).offsetHeight };
      }, long);
      expect(shown.clipped, 'ellipsized').toBe(true);
      expect(shown.height, 'still one line').toBeLessThanOrEqual(lines.size * 1.3);
      await expect(page.getByRole('article', { name: long })).toHaveCount(1);
    });

    test('v1.1 step 4: a tap on the preview plays the game (v2.0 step 10+: the only way for a finger); a tap on the sticker does not; in play the taps are the game’s', async ({ page }) => {
      // Every frame counts the touches that start in its own document (a touch belongs to the document it starts in).
      await page.addInitScript(() => {
        const seen = { starts: 0 };
        (window as unknown as { __chromeStarts: typeof seen }).__chromeStarts = seen;
        window.addEventListener('touchstart', () => void (seen.starts += 1), { passive: true, capture: true });
      });
      await page.goto('/?debug=1');
      const card = activeCard(page);
      await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
      await expect(cardTap(card)).toHaveCount(1);
      // The sticker's own spot (its title): nothing starts (a settle past v1.1 step 6's double-tap wait: a tap that would play does so by then).
      await tap(page, await centreOf(card.getByRole('heading', { level: 2 })));
      await page.waitForTimeout(300);
      await expect(card).toHaveAttribute('data-phase', 'preview');

      // The preview itself, clear of the sticker, the rail and the bar: the game starts.
      const spot = { x: Math.round(viewport.width * 0.35), y: Math.round(viewport.height * 0.3) };
      await tap(page, spot);
      await expect(card).toHaveAttribute('data-phase', 'playing');
      await expect(cardTap(card), 'no layer once the game runs (v2.0 step 10+: it comes back on the end state)').toHaveCount(0);
      const frame = page.frames().find((f) => f.url().startsWith(`${GAMES_ORIGIN}/play/`) && f.url().includes(encodeURIComponent(`/catalog/${first.id}.json`)));
      if (!frame) throw new Error('the first game has no frame');
      // The same spot again is the game's own: the touch starts in the game's document, not the app's (pacing-free:
      // the run may have ended on its own meanwhile, the frame is still what lies there).
      const starts = (where: Page | Frame) => where.evaluate(() => (window as unknown as { __chromeStarts: { starts: number } }).__chromeStarts.starts);
      const [inPage, inFrame] = [await starts(page), await starts(frame)];
      await tap(page, spot);
      await expect.poll(() => starts(frame), 'the tap went to the game').toBe(inFrame + 1);
      expect(await starts(page), 'not to the app').toBe(inPage);
      await expect(card).toHaveAttribute('data-phase', /^(playing|over)$/);
    });

    test('the tab bar fades with the chrome during play (inert: taps reach the game) and comes back when it stops', async ({ page }) => {
      await page.goto('/');
      const card = activeCard(page);
      await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
      const overlay = tabBar(page);
      await expect(overlay).toHaveCSS('opacity', '1');
      await tapToPlay(page, card);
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
    // NOT `skipWelcome`, `swipeArm` or `skipTaste`: they seed the note as told. A game link skips the welcome itself.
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
    await tapToPlay(page, card);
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

  test('welcome, Saved, the profile, Settings, Create, Activity, Discover and the results page; a solid tab bar on the tabs, none on the welcome or a tool page (v1.1 step 5: the mood question is a feed card, mood.spec)', async ({ page }) => {
    test.setTimeout(60_000);
    await skipWelcome(page);
    for (const [url, screen] of [
      ['/?welcome=1', 'welcome'],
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
      const tabbed = !['welcome', 'results'].includes(screen);
      await expect(tabBar(page), `${url}: the tab bar`).toHaveCount(tabbed ? 1 : 0);
      if (tabbed) {
        await expect(tabBar(page)).toHaveAttribute('data-variant', 'solid');
        const t = await tabBar(page).boundingBox();
        expect(t && Math.round(t.y + t.height) === 667, `${url}: at the foot`).toBe(true);
      }
    }
  });
});
