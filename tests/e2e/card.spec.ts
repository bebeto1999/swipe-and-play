import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Frame, type Page } from '@playwright/test';
import { swipe } from './helpers/gestures';
import { cardTap, tapToPlay, tapToReplay } from './helpers/card';
import { GAMES_ORIGIN } from './playwright.config';
import { handOrder } from './helpers/order';
import { skipWelcome } from './helpers/welcome';
import { livePreviews } from './helpers/clips';

// The full-screen game card on `/`, on a phone: the active card of the feed (feed.spec has the
// paging) fills the viewport under the top bar with no page scroll either way, the game runs behind
// it in preview, no Play pill (v2.0 step 10+: one tap on the screen plays, the preview has the room), a
// finger tap on the screen switches the embedded game to play mode in place (the chrome fades and goes
// inert), the result comes back when the game ends on its own (tap-timing loses its lives without input:
// nothing here asserts "still playing" in play mode) with no Play again or Next on screen, a tap on it
// plays again, Enter on the focused (quiet) Play plays and focus shows it, and a vertical swipe over the
// card is left to the browser (the input rule).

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
const first = (JSON.parse(readFileSync(CATALOG, 'utf8')) as { games: { id: string; title: string; creator: string; tags: string[]; length: 'short' | 'medium' }[] }).games[0];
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
/** The first game's frame (the next card's held frame shares the page since step 11). */
const gameFrame = (page: Page) => page.frames().find((f) => f.url().startsWith(`${GAMES_ORIGIN}/play/`) && f.url().includes(encodeURIComponent(`/catalog/${first.id}.json`)));
/** The card on screen: the feed keeps a window of cards in the DOM, one of them active. */
const activeCard = (page: Page) => page.locator('[data-testid="game-card"][data-active="true"]');
const activeHost = (page: Page) => page.locator('[data-active="true"] [data-testid="game-host"]');

async function previewing(page: Page) {
  const host = activeHost(page);
  await expect(host).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  const frame = gameFrame(page);
  if (!frame) throw new Error('the game frame is missing');
  await expect.poll(() => messagesOf(frame)).toContainEqual(expect.objectContaining({ type: 'sap:mode', mode: 'preview' }));
  return frame;
}

// A returning visitor: `/` opens on the feed, not on the welcome (step 15, welcome.spec.ts).
// The catalog in hand order (step 17): these proofs name cards by their place in it.
// Step 22: every game has a clip, so a card in preview holds its frame; these proofs are about the live
// preview (the fallback of every clip game), so every card previews live (`livePreviews`, helpers/clips.ts).
test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
  await handOrder(page);
  await livePreviews(page);
});

test('one card fills the phone screen from its top edge (v1.1 step 1: no top bar on the feed): the first game behind it, no Play pill (v2.0 step 10+)', async ({ page }) => {
  await page.goto('/');
  const card = activeCard(page);
  await expect(card).toBeVisible();
  await expect(card).toHaveCount(1);
  const viewport = page.viewportSize();
  const box = await card.boundingBox();
  if (!viewport || !box) throw new Error('no viewport or boxes');
  await expect(page.getByRole('banner')).toHaveCount(0);
  expect(Math.round(box.x)).toBe(0);
  expect(Math.round(box.width)).toBe(viewport.width);
  expect(Math.round(box.y)).toBe(0);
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
  // v1.1 step 3: the creator line in place of "by <creator>": the house account, its mark, a link to its page.
  await expect(card.getByTestId('creator-link')).toHaveText(first.creator);
  await expect(card.getByTestId('creator-link')).toHaveAttribute('href', '/?creator=swipeandplay');
  // Step 20: the tags are moods, named in `data-tag`; v1.1 step 4: the sticker shows the first one only,
  // and the length as a small tag (v2.0 step 24: at the end of the title row in the game's sticker).
  await expect(card.locator('[data-tag]')).toHaveCount(1);
  await expect(card.getByTestId('card-mood')).toHaveAttribute('data-tag', first.tags[0] ?? '');
  await expect(card.getByTestId('card-sticker').getByTestId('card-length')).toHaveText(first.length === 'short' ? 'Short game' : 'Medium game');

  // v2.0 step 10+: no Play pill. The card's Play is the keyboard's and a screen reader's (announced, in the
  // Tab order), out of sight; the screen itself is the way in for a finger (its tap layer covers the card).
  const play = card.getByRole('button', { name: 'Play', exact: true });
  await expect(play).toHaveCount(1);
  const pbox = await play.boundingBox();
  expect(pbox === null || (pbox.width < 2 && pbox.height < 2), 'the quiet Play takes no room').toBe(true);
  const layer = await cardTap(card).boundingBox();
  expect(layer && Math.round(layer.width) === Math.round(box.width) && Math.round(layer.height) === Math.round(box.height), 'the whole screen takes the tap').toBe(true);
  // No pink fill on screen in preview (the tab bar's small + is its own sticker).
  const pinkOnScreen = await page.evaluate(() =>
    [...document.querySelectorAll('.btn--primary')].filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 1 && r.bottom > 0 && r.top < window.innerHeight && r.right > 0 && r.left < window.innerWidth;
    }).length,
  );
  expect(pinkOnScreen).toBe(0);

  // The rail: four labelled, icon-only stickers, present and focusable (v2.0 step 24, TikTok's order); Like and Save are
  // toggles and Challenge a friend acts (step 29, social.spec); More opens Report, which opens the report sheet (step 32,
  // safety.spec): two taps.
  const rail = card.getByRole('list', { name: 'Actions' });
  for (const name of ['Like', 'Save', 'Challenge a friend', 'More']) {
    const button = rail.getByRole('button', { name, exact: true });
    await expect(button).toBeVisible();
    await expect(button).not.toHaveAttribute('aria-disabled', 'true');
  }
  await rail.getByRole('button', { name: 'More', exact: true }).click();
  await expect(rail.getByRole('button', { name: 'Report', exact: true })).toHaveAttribute('aria-haspopup', 'dialog');
  await rail.getByRole('button', { name: 'More', exact: true }).click();
  await expect(rail.getByRole('button', { name: 'Report', exact: true })).toHaveCount(0);
  await expect(rail.getByRole('button', { name: 'Like', exact: true })).toHaveAttribute('aria-pressed', 'false');

  // The game runs behind the chrome, in preview.
  await expect(activeHost(page)).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  await expect(card).toHaveAttribute('data-phase', 'preview');
  await expect(card.locator('iframe')).toHaveAttribute('loading', 'eager');
});

test('a finger tap on the screen plays the game in place; the chrome fades; the result comes back when the game ends, with no Play again or Next on screen; a tap on it plays again', async ({ page }) => {
  await record(page);
  await page.goto('/?debug=1');
  const card = activeCard(page);
  const frame = await previewing(page);
  expect((await messagesOf(page)).filter((m) => m.type === 'sap:score' || m.type === 'sap:over')).toHaveLength(0);

  await tapToPlay(page, card);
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
  // v2.0 step 10+: no Play again and no Next on screen (the keyboard's quiet pair takes no room).
  await expect(over.getByRole('button', { name: 'Next' })).not.toHaveAttribute('aria-disabled', 'true'); // live since the feed (feed.spec pages with it)
  for (const name of ['Play again', 'Next']) {
    const quiet = await over.getByRole('button', { name, exact: true }).boundingBox();
    expect(quiet === null || quiet.width < 2, `${name} is out of sight`).toBe(true);
  }
  await expect(card.getByRole('button', { name: 'Play', exact: true })).toHaveCount(0);

  // A tap on the end state plays again through the bridge.
  await tapToReplay(page, card);
  await expect.poll(() => messagesOf(frame)).toContainEqual(expect.objectContaining({ type: 'sap:restart' }));
  await expect(card).toHaveAttribute('data-phase', 'playing');
});

test('Enter on the focused Play plays; Play (seen once the keyboard focuses it) and the rail show their focus', async ({ page }) => {
  await record(page);
  await page.goto('/?debug=1');
  const frame = await previewing(page);
  const focused = () =>
    page.evaluate(() => {
      const el = document.activeElement;
      if (!(el instanceof HTMLElement)) return null;
      const style = getComputedStyle(el);
      // v2.0 step 24: the rail is icon-only, its word the button's accessible name.
      return { text: el.getAttribute('aria-label') ?? el.textContent?.trim() ?? '', visible: el.matches(':focus-visible'), outline: style.outlineStyle, width: parseFloat(style.outlineWidth) };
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
  // v2.0 step 10+: the quiet Play is the pill again while the keyboard focuses it.
  const shown = await activeCard(page).getByRole('button', { name: 'Play', exact: true }).boundingBox();
  expect(shown?.height ?? 0).toBeGreaterThanOrEqual(48);

  await page.keyboard.press('Tab');
  const like = await focused();
  expect(like?.text).toBe('Like');
  expect(like?.visible).toBe(true);
  expect(like?.width ?? 0).toBeGreaterThan(0);

  await page.keyboard.press('Shift+Tab');
  expect((await focused())?.text).toBe('Play');
  await page.keyboard.press('Enter');
  await expect.poll(() => messagesOf(frame)).toContainEqual(expect.objectContaining({ type: 'sap:mode', mode: 'play' }));
  await expect(activeCard(page)).toHaveAttribute('data-phase', 'playing');
});

test('a vertical swipe over the card is left to the browser and tells the game nothing', async ({ page }) => {
  await record(page);
  await page.goto('/?debug=1');
  const frame = await previewing(page);
  const box = await activeCard(page).boundingBox();
  if (!box) throw new Error('the card has no box');
  // Swipes down at the first card: the feed has nowhere to go, so the card and its frame stay to be
  // read (a swipe up pages on; feed.spec proves that one, unprevented too).
  const from = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height * 0.4) };
  await swipe(page, 'down', { from });
  await swipe(page, 'down', { from, durationMs: 500 });

  const touches = [...(await page.evaluate(() => window.__cardTouches)), ...(await frame.evaluate(() => window.__cardTouches))];
  expect(touches.filter((t) => t.type === 'touchstart').length, 'the swipes landed').toBeGreaterThanOrEqual(2);
  expect(touches.every((t) => !t.defaultPrevented), 'no touch event was prevented').toBe(true);
  expect(await frame.evaluate(() => window.__sapInputs ?? [])).toEqual([]);
  await expect(activeHost(page)).toHaveAttribute('data-state', 'playing'); // preview keeps playing
  await expect(activeCard(page)).toHaveAttribute('data-phase', 'preview');
});
