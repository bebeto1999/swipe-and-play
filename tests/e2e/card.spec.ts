import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Frame, type Page } from '@playwright/test';
import { swipe, tap } from './helpers/gestures';
import { GAMES_ORIGIN } from './playwright.config';

// The full-screen game card on `/`, on a phone: one card fills the viewport under the top bar with
// no page scroll either way, the game runs behind it in preview, the single Play pill is in the
// thumb zone and 48px or taller, a finger tap on it switches the embedded game to play mode in
// place (the chrome fades and goes inert), the result comes back when the game ends on its own
// (tap-timing loses its lives without input: nothing here asserts "still playing" in play mode),
// Enter on the focused Play plays and focus is visible, and a vertical swipe over the card is left
// to the browser (the input rule).

type CardSeen = { type: string; [key: string]: unknown };
type CardTouch = { type: string; defaultPrevented: boolean };
declare global {
  interface Window {
    __cardMessages: CardSeen[];
    __cardStates: string[];
    __cardTouches: CardTouch[];
  }
}

const READY_BUDGET_MS = 10_000;
const CATALOG = path.resolve(__dirname, '../../apps/web/public/catalog/index.json');
const first = (JSON.parse(readFileSync(CATALOG, 'utf8')) as { games: { title: string; creator: string; tags: string[] }[] }).games[0];
if (!first) throw new Error('the catalog index has no games');

/** In every frame: bridge messages, the player page's state list and the touch events. */
async function record(page: Page) {
  await page.addInitScript(() => {
    window.__cardMessages = [];
    window.__cardStates = [];
    window.__cardTouches = [];
    window.addEventListener('message', (event) => {
      const data = event.data as { type?: unknown };
      if (typeof data?.type === 'string' && data.type.startsWith('sap:')) window.__cardMessages.push({ ...(event.data as Record<string, unknown>), type: data.type });
    });
    for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) {
      window.addEventListener(type, (event) => window.__cardTouches.push({ type: event.type, defaultPrevented: event.defaultPrevented }), { passive: true });
    }
    const watch = () => {
      const body = document.body;
      if (!body) return;
      const push = () => {
        const state = body.dataset.state ?? '';
        if (state && window.__cardStates[window.__cardStates.length - 1] !== state) window.__cardStates.push(state);
      };
      push();
      new MutationObserver(push).observe(body, { attributes: true, attributeFilter: ['data-state'] });
    };
    if (document.body) watch();
    else document.addEventListener('DOMContentLoaded', watch, { once: true });
  });
}

const messagesOf = (where: Page | Frame) => where.evaluate(() => window.__cardMessages);
const gameFrame = (page: Page) => page.frames().find((f) => f.url().startsWith(`${GAMES_ORIGIN}/play/`));

async function centreOf(page: Page, selector: string) {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`${selector} has no box`);
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}

async function previewing(page: Page) {
  const host = page.getByTestId('game-host');
  await expect(host).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  const frame = gameFrame(page);
  if (!frame) throw new Error('the game frame is missing');
  await expect.poll(() => messagesOf(frame)).toContainEqual(expect.objectContaining({ type: 'sap:mode', mode: 'preview' }));
  return frame;
}

test('one card fills the phone screen under the top bar: the first game behind it, Play in the thumb zone', async ({ page }) => {
  await page.goto('/');
  const card = page.getByTestId('game-card');
  await expect(card).toBeVisible();
  await expect(card).toHaveCount(1);
  const viewport = page.viewportSize();
  const box = await card.boundingBox();
  const topbar = await page.getByRole('banner').boundingBox();
  if (!viewport || !box || !topbar) throw new Error('no viewport or boxes');
  expect(Math.round(box.x)).toBe(0);
  expect(Math.round(box.width)).toBe(viewport.width);
  expect(Math.round(box.y)).toBe(Math.round(topbar.y + topbar.height));
  expect(Math.abs(box.y + box.height - viewport.height)).toBeLessThanOrEqual(1);
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    scrollHeight: document.documentElement.scrollHeight,
    innerHeight: window.innerHeight,
  }));
  expect(metrics.scrollWidth, 'no horizontal overflow').toBeLessThanOrEqual(metrics.innerWidth);
  expect(metrics.scrollHeight, 'no page scroll').toBeLessThanOrEqual(metrics.innerHeight);

  // The first catalog game's facts, on the card.
  await expect(card.getByRole('heading', { level: 2 })).toHaveText(first.title);
  await expect(card.getByText(`by ${first.creator}`)).toBeVisible();
  for (const tag of first.tags) await expect(card.getByRole('list', { name: 'Tags' }).getByText(tag, { exact: true })).toBeVisible();

  // One primary action, 48px or taller, inside the bottom 40% of the screen, nothing to scroll to.
  const play = card.getByRole('button', { name: 'Play', exact: true });
  await expect(play).toBeVisible();
  const pbox = await play.boundingBox();
  if (!pbox) throw new Error('Play has no box');
  expect(pbox.height).toBeGreaterThanOrEqual(48);
  expect(pbox.width).toBeGreaterThanOrEqual(48);
  expect(pbox.y).toBeGreaterThanOrEqual(viewport.height * 0.6);
  expect(pbox.y + pbox.height).toBeLessThanOrEqual(viewport.height);
  await expect(page.locator('.btn--primary')).toHaveCount(1);

  // The rail: four labelled placeholders, present and focusable.
  const rail = card.getByRole('list', { name: 'Actions' });
  for (const name of ['Like', 'Save', 'Share', 'Report']) {
    const button = rail.getByRole('button', { name, exact: true });
    await expect(button).toBeVisible();
    await expect(button).toHaveAttribute('aria-disabled', 'true');
  }

  // The game runs behind the chrome, in preview.
  await expect(page.getByTestId('game-host')).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  await expect(card).toHaveAttribute('data-phase', 'preview');
  await expect(card.locator('iframe')).toHaveAttribute('loading', 'eager');
});

test('a finger tap on Play plays the game in place; the chrome fades; the result comes back when the game ends', async ({ page }) => {
  await record(page);
  await page.goto('/?debug=1');
  const card = page.getByTestId('game-card');
  const frame = await previewing(page);
  expect((await messagesOf(page)).filter((m) => m.type === 'sap:score' || m.type === 'sap:over')).toHaveLength(0);

  await tap(page, await centreOf(page, '.card__play'));
  await expect(card).toHaveAttribute('data-phase', 'playing');
  await expect.poll(() => messagesOf(frame)).toContainEqual(expect.objectContaining({ type: 'sap:mode', mode: 'play' }));
  await expect.poll(() => frame.evaluate(() => window.__cardStates)).toContain('playing');
  const chrome = card.locator('.card__chrome');
  await expect(chrome).toHaveAttribute('inert', '');
  await expect.poll(() => chrome.evaluate((el) => getComputedStyle(el).opacity)).toBe('0');
  await expect(card.getByTestId('score')).toBeVisible();

  // Tap-timing loses its lives on its own: the result sticker, with the score the game reported.
  const over = card.getByTestId('over');
  await expect(over).toBeVisible({ timeout: 20_000 });
  await expect(card).toHaveAttribute('data-phase', 'over');
  const reported = (await messagesOf(page)).find((m) => m.type === 'sap:over');
  expect(reported).toMatchObject({ score: expect.any(Number), seconds: expect.any(Number) });
  await expect(over).toContainText(`${String(reported?.score)} points in ${String(reported?.seconds)} s`);
  await expect(chrome).not.toHaveAttribute('inert', '');
  await expect(over.getByRole('button', { name: 'Next' })).toHaveAttribute('aria-disabled', 'true');
  await expect(card.getByRole('button', { name: 'Play', exact: true })).toHaveCount(0);

  // Play again restarts through the bridge.
  await over.getByRole('button', { name: 'Play again' }).click();
  await expect.poll(() => messagesOf(frame)).toContainEqual(expect.objectContaining({ type: 'sap:restart' }));
  await expect(card).toHaveAttribute('data-phase', 'playing');
});

test('Enter on the focused Play plays; Play and the rail show their focus', async ({ page }) => {
  await record(page);
  await page.goto('/?debug=1');
  const frame = await previewing(page);
  const focused = () =>
    page.evaluate(() => {
      const el = document.activeElement;
      if (!(el instanceof HTMLElement)) return null;
      const style = getComputedStyle(el);
      return { text: el.textContent?.trim() ?? '', visible: el.matches(':focus-visible'), outline: style.outlineStyle, width: parseFloat(style.outlineWidth) };
    });
  let play: Awaited<ReturnType<typeof focused>> = null;
  for (let i = 0; i < 8 && play?.text !== 'Play'; i += 1) {
    await page.keyboard.press('Tab');
    play = await focused();
  }
  expect(play?.text).toBe('Play');
  expect(play?.visible).toBe(true);
  expect(play?.outline).not.toBe('none');
  expect(play?.width ?? 0).toBeGreaterThan(0);

  await page.keyboard.press('Tab');
  const like = await focused();
  expect(like?.text).toBe('Like');
  expect(like?.visible).toBe(true);
  expect(like?.width ?? 0).toBeGreaterThan(0);

  await page.keyboard.press('Shift+Tab');
  expect((await focused())?.text).toBe('Play');
  await page.keyboard.press('Enter');
  await expect.poll(() => messagesOf(frame)).toContainEqual(expect.objectContaining({ type: 'sap:mode', mode: 'play' }));
  await expect(page.getByTestId('game-card')).toHaveAttribute('data-phase', 'playing');
});

test('a vertical swipe over the card is left to the browser and tells the game nothing', async ({ page }) => {
  await record(page);
  await page.goto('/?debug=1');
  const frame = await previewing(page);
  const box = await page.getByTestId('game-card').boundingBox();
  if (!box) throw new Error('the card has no box');
  const from = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height * 0.4) };
  await swipe(page, 'up', { from });
  await swipe(page, 'down', { from });

  const touches = [...(await page.evaluate(() => window.__cardTouches)), ...(await frame.evaluate(() => window.__cardTouches))];
  expect(touches.filter((t) => t.type === 'touchstart').length, 'the swipes landed').toBeGreaterThanOrEqual(2);
  expect(touches.every((t) => !t.defaultPrevented), 'no touch event was prevented').toBe(true);
  expect(await frame.evaluate(() => window.__sapInputs ?? [])).toEqual([]);
  await expect(page.getByTestId('game-host')).toHaveAttribute('data-state', 'playing'); // preview keeps playing
  await expect(page.getByTestId('game-card')).toHaveAttribute('data-phase', 'preview');
});
