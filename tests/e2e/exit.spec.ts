import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Frame, type Page } from '@playwright/test';
import { swipe, tap } from './helpers/gestures';
import { GAMES_ORIGIN } from './playwright.config';

// Leaving a game (step 13), on a phone. The vertical swipe is the feed's in every state, but during
// play leaving is deliberate: the snap is off, a drag peeks the next card and holds the game still,
// and where the scroller rests decides: short of half a screen the feed glides back and the game
// resumes; past it the feed glides on, the next card becomes active and the card that left keeps
// its game paused for a grace of five seconds (a cue says so), so a swipe back within it resumes
// the same frame where it was; after the grace the host is gone. Escape leaves a game in place
// (paused, Resume on the chrome). Handle mode: the stand-in game that declares `handleMode` keeps
// the whole play area (the scroller is locked, a vertical swipe over the game reaches its document
// and the card stays), and the slim edge handle, tapped or dragged, leaves. Nothing here asserts
// "still playing" after a wait: the proofs read message and state histories.

type ExitSeen = { type: string; [key: string]: unknown };
type ExitTouch = { type: string; defaultPrevented: boolean };
declare global {
  interface Window {
    __exitMessages: ExitSeen[];
    __exitStates: string[];
    __exitTouches: ExitTouch[];
  }
}

const READY_BUDGET_MS = 10_000;
/** Mirrors `GRACE_MS` in apps/web/src/feed/GameCard.tsx. */
const GRACE_MS = 5_000;
const CATALOG = path.resolve(__dirname, '../../apps/web/public/catalog/index.json');
type Entry = { id: string; title: string; handleMode?: boolean };
const games = (JSON.parse(readFileSync(CATALOG, 'utf8')) as { games: Entry[] }).games;
const game = (i: number) => {
  const entry = games[i];
  if (!entry) throw new Error(`no catalog game at ${i}`);
  return entry;
};
const handleGame = games.find((g) => g.handleMode);
if (!handleGame || game(0).handleMode) throw new Error('the exit proofs need a handle-mode game in the catalog and a plain first game');

const active = (page: Page) => page.locator('[data-testid="game-card"][data-active="true"]');
const activeTitle = (page: Page) => active(page).getByRole('heading', { level: 2 });
const activeHost = (page: Page) => page.locator('[data-active="true"] [data-testid="game-host"]');
const cardAt = (page: Page, i: number) => page.locator(`[data-index="${i}"] [data-testid="game-card"]`);
const feed = (page: Page) => page.getByTestId('feed');
const gameParam = (page: Page) => new URL(page.url()).searchParams.get('g');
const playFrames = (page: Page) => page.frames().filter((f) => f.url().startsWith(`${GAMES_ORIGIN}/play/`));
const frameOf = (page: Page, id: string) => playFrames(page).find((f) => f.url().includes(encodeURIComponent(`/catalog/${id}.json`)));
/** Where the scroller sits, in items (1 = the second card exactly). */
const position = (page: Page) => feed(page).evaluate((el) => Math.round((el.scrollTop / el.clientHeight) * 100) / 100);
const messagesOf = (where: Page | Frame) => where.evaluate(() => window.__exitMessages);
const statesOf = (frame: Frame) => frame.evaluate(() => window.__exitStates.join('>'));
const touchesOf = (frame: Frame) => frame.evaluate(() => window.__exitTouches);

/** In every frame: the bridge messages that arrive, the player page's state list and the touch events. */
async function record(page: Page) {
  await page.addInitScript(() => {
    window.__exitMessages = [];
    window.__exitStates = [];
    window.__exitTouches = [];
    window.addEventListener('message', (event) => {
      const data = event.data as { type?: unknown };
      if (typeof data?.type === 'string' && data.type.startsWith('sap:')) window.__exitMessages.push({ ...(event.data as Record<string, unknown>), type: data.type });
    });
    for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) {
      window.addEventListener(type, (event) => window.__exitTouches.push({ type: event.type, defaultPrevented: event.defaultPrevented }), { passive: true });
    }
    const watch = () => {
      const body = document.body;
      if (!body) return;
      const push = () => {
        const state = body.dataset.state ?? '';
        if (state && window.__exitStates[window.__exitStates.length - 1] !== state) window.__exitStates.push(state);
      };
      push();
      new MutationObserver(push).observe(body, { attributes: true, attributeFilter: ['data-state'] });
    };
    if (document.body) watch();
    else document.addEventListener('DOMContentLoaded', watch, { once: true });
  });
}

async function centreOf(page: Page, selector: string) {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`${selector} has no box`);
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}

/**
 * A thumb swipe over the feed: `fraction` of its height, from a spot that keeps the finger on the
 * glass. A quick one (the default) flings; a slow one rests about where the finger lifts.
 */
async function swipeFeed(page: Page, direction: 'up' | 'down', fraction = 0.6, pace: { steps: number; durationMs: number } = { steps: 16, durationMs: 240 }) {
  const box = await feed(page).boundingBox();
  if (!box) throw new Error('the feed has no box');
  const start = direction === 'up' ? 0.05 + fraction : 0.95 - fraction;
  const from = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height * start) };
  await swipe(page, direction, { from, distance: Math.round(box.height * fraction), ...pace });
}

/** The first card's game ready and in preview; returns its frame. */
async function firstCard(page: Page) {
  await page.goto('/?debug=1');
  await expect(activeTitle(page)).toHaveText(game(0).title);
  await expect(activeHost(page)).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  const frame = frameOf(page, game(0).id);
  if (!frame) throw new Error('the first game has no frame');
  return frame;
}

/** Play on the active card, through a finger tap; the card is in play once the host says so. */
async function play(page: Page) {
  await tap(page, await centreOf(page, '[data-active="true"] .card__play'));
  await expect(active(page)).toHaveAttribute('data-phase', 'playing');
  await expect(feed(page), 'the snap is off while the game plays').toHaveAttribute('data-play', 'true');
}

test('during play a short swipe peeks and glides back: the card stays active, the game held still for the peek goes on', async ({ page }) => {
  await record(page);
  const frame = await firstCard(page);
  await play(page);
  expect(await feed(page).evaluate((el) => getComputedStyle(el).scrollSnapType)).toBe('none');

  // A slow drag of a sixth of the screen, lifted: the next card peeked in, the game paused for it.
  await swipeFeed(page, 'up', 0.16, { steps: 8, durationMs: 320 });
  await expect.poll(() => messagesOf(frame), { message: 'the peek pauses the game' }).toContainEqual({ type: 'sap:pause' });
  await expect.poll(() => position(page), { message: 'glided back' }).toBe(0);
  await expect(activeTitle(page)).toHaveText(game(0).title);
  expect(gameParam(page)).toBe(game(0).id);
  await expect.poll(() => messagesOf(frame), { message: 'back on the card: the game resumes' }).toContainEqual({ type: 'sap:resume' });
  await expect.poll(() => statesOf(frame)).toMatch(/playing>paused>playing/);
  expect(frame.isDetached()).toBe(false);
  await expect(page.locator('iframe'), 'the running frame and the warm next one, nothing else').toHaveCount(2);
  expect(await feed(page).evaluate((el) => getComputedStyle(el).scrollSnapType), 'the snap stays off while the game plays').toBe('none');
});

test('a long swipe during play leaves: the next card is active, the card that left keeps its game paused with the cue, and a swipe back within the grace resumes the same frame', async ({ page }) => {
  await record(page);
  const frame = await firstCard(page);
  await play(page);

  await swipeFeed(page, 'up', 0.8);
  await expect(activeTitle(page)).toHaveText(game(1).title);
  await expect.poll(() => position(page)).toBe(1);
  await expect.poll(() => gameParam(page)).toBe(game(1).id);
  await expect(feed(page), 'the new card is in preview: the snap is back').not.toHaveAttribute('data-play', 'true');
  const left = cardAt(page, 0);
  await expect(left).toHaveAttribute('data-phase', 'paused');
  await expect(left).toHaveAttribute('data-grace', 'true');
  await expect(left.locator('.card__paused')).toHaveText('Paused, swipe back to resume');
  expect(frame.isDetached(), 'the host of the card that left stays').toBe(false);
  await expect.poll(() => messagesOf(frame)).toContainEqual({ type: 'sap:pause' });
  await expect.poll(() => frame.evaluate(() => document.body.dataset.state)).toBe('paused');
  await expect(page.locator('iframe'), 'the paused one, the active one and the warm one').toHaveCount(3);
  await expect(activeHost(page)).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  expect(await page.locator('[data-testid="game-host"][data-state="playing"]').count(), 'one game runs: a paused game is not running').toBe(1);

  // Back within the grace: the same frame, resumed where it was, no restart.
  await swipeFeed(page, 'down');
  await expect(activeTitle(page)).toHaveText(game(0).title);
  await expect.poll(() => position(page)).toBe(0);
  expect(frameOf(page, game(0).id), 'the same host instance').toBe(frame);
  expect(frame.isDetached()).toBe(false);
  await expect.poll(() => messagesOf(frame)).toContainEqual({ type: 'sap:resume' });
  await expect(left).not.toHaveAttribute('data-grace', 'true');
  await expect.poll(() => statesOf(frame)).toMatch(/playing>paused>playing/);
  const modes = (await messagesOf(frame)).filter((m) => m.type === 'sap:mode');
  expect(modes, 'the run that began on Play went on: no new mode').toEqual([
    { type: 'sap:mode', mode: 'preview' },
    { type: 'sap:mode', mode: 'play' },
  ]);
  await expect(page.locator('iframe'), 'the resumed frame and a fresh warm one').toHaveCount(2);
  expect(await page.locator('[data-testid="game-host"][data-state="playing"]').count()).toBeLessThanOrEqual(1);
});

test('after the grace the host of the card that left is gone and the card is back in preview', async ({ page }) => {
  await record(page);
  const frame = await firstCard(page);
  await play(page);
  await swipeFeed(page, 'up', 0.8);
  await expect(activeTitle(page)).toHaveText(game(1).title);
  await expect(cardAt(page, 0)).toHaveAttribute('data-grace', 'true');
  expect(frame.isDetached()).toBe(false);

  await expect.poll(() => frame.isDetached(), { timeout: GRACE_MS + 5_000, message: 'the grace ran out' }).toBe(true);
  const left = cardAt(page, 0);
  await expect(left).toHaveAttribute('data-phase', 'preview');
  await expect(left).not.toHaveAttribute('data-grace', 'true');
  await expect(page.locator('iframe'), 'the active frame and the warm one').toHaveCount(2);
  expect(frameOf(page, game(0).id)).toBeUndefined();
});

test('Escape leaves a game in place: paused under the dim, the chrome back with Resume, which goes on with the same run', async ({ page }) => {
  await record(page);
  const frame = await firstCard(page);
  await play(page);
  await page.keyboard.press('Escape');
  const card = active(page);
  await expect(card).toHaveAttribute('data-phase', 'paused');
  await expect.poll(() => messagesOf(frame)).toContainEqual({ type: 'sap:pause' });
  await expect(feed(page)).not.toHaveAttribute('data-play', 'true');
  await expect(card.locator('.card__chrome')).not.toHaveAttribute('inert', '');
  await expect(card.getByTestId('dim')).toBeVisible();
  const resume = card.getByRole('button', { name: 'Resume' });
  await expect(resume).toBeVisible();
  await resume.click();
  await expect(card).toHaveAttribute('data-phase', 'playing');
  await expect.poll(() => messagesOf(frame)).toContainEqual({ type: 'sap:resume' });
  await expect.poll(() => statesOf(frame)).toMatch(/playing>paused>playing/);
});

test('handle mode: the game keeps vertical swipes (the scroller is locked, the card stays, the touch reaches the game), the hint shows once, the edge handle leaves by tap and by drag', async ({ page }) => {
  await record(page);
  await page.goto(`/?g=${handleGame.id}&debug=1`);
  const card = active(page);
  await expect(card.getByRole('heading', { level: 2 })).toHaveText(handleGame.title);
  await expect(card).toHaveAttribute('data-handle', 'true');
  await expect(activeHost(page)).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  const frame = frameOf(page, handleGame.id);
  if (!frame) throw new Error('the handle-mode game has no frame');
  await expect.poll(() => messagesOf(page)).toContainEqual(expect.objectContaining({ type: 'sap:ready', needsVerticalInput: true }));
  await expect(feed(page), 'not locked in preview').not.toHaveAttribute('data-lock', 'true');
  await expect(card.getByTestId('handle'), 'no handle in preview').toHaveCount(0);
  const before = await position(page);

  await play(page);
  await expect(feed(page)).toHaveAttribute('data-lock', 'true');
  expect(await feed(page).evaluate((el) => getComputedStyle(el).overflowY)).toBe('hidden');
  const hint = card.getByTestId('handle-hint');
  await expect(hint).toBeVisible();
  await expect(hint).toHaveText('Vertical swipes belong to this game. Use the edge handle to leave.');
  const handle = card.getByTestId('handle');
  await expect(handle).toBeVisible();
  const viewport = page.viewportSize();
  const hbox = await handle.boundingBox();
  if (!viewport || !hbox) throw new Error('no viewport or handle box');
  expect(Math.round(hbox.x + hbox.width), 'on the right edge').toBeGreaterThanOrEqual(viewport.width - 1);
  expect(hbox.width).toBeGreaterThanOrEqual(44);
  expect(hbox.height).toBeGreaterThanOrEqual(44);
  expect(hbox.height).toBeLessThanOrEqual(52);

  // Vertical swipes over the play area, up and down: the game's document sees them, the feed does not move.
  const box = await card.boundingBox();
  if (!box) throw new Error('the card has no box');
  const from = { x: Math.round(box.x + box.width * 0.4), y: Math.round(box.y + box.height * 0.5) };
  await swipe(page, 'up', { from, distance: Math.round(box.height * 0.6), steps: 16, durationMs: 240 });
  await swipe(page, 'down', { from, distance: Math.round(box.height * 0.6), steps: 16, durationMs: 240 });
  await page.waitForTimeout(300);
  expect(await position(page), 'the card did not move').toBe(before);
  await expect(card).toHaveAttribute('data-active', 'true');
  expect(gameParam(page)).toBe(handleGame.id);
  const touches = await touchesOf(frame);
  expect(touches.filter((t) => t.type === 'touchstart').length, 'the swipes reached the game').toBeGreaterThanOrEqual(2);
  expect(touches.some((t) => t.type === 'touchmove')).toBe(true);
  expect(touches.every((t) => !t.defaultPrevented), 'nothing was prevented').toBe(true);
  expect((await messagesOf(frame)).filter((m) => m.type === 'sap:pause'), 'the swipes did not leave the game').toHaveLength(0);

  // A tap on the handle leaves: paused, unlocked, Resume on the chrome.
  await tap(page, { x: Math.round(hbox.x + hbox.width / 2), y: Math.round(hbox.y + hbox.height / 2) });
  await expect(card).toHaveAttribute('data-phase', 'paused');
  await expect(feed(page)).not.toHaveAttribute('data-lock', 'true');
  expect(await feed(page).evaluate((el) => getComputedStyle(el).overflowY)).toBe('auto');
  await expect.poll(() => messagesOf(frame)).toContainEqual({ type: 'sap:pause' });
  await expect(card.getByTestId('handle')).toHaveCount(0);
  const resume = card.getByRole('button', { name: 'Resume' });
  await expect(resume).toBeVisible();

  // Resume: locked again, the handle back, the hint not (once per session); a drag on the handle leaves too.
  await resume.click();
  await expect(card).toHaveAttribute('data-phase', 'playing');
  await expect(feed(page)).toHaveAttribute('data-lock', 'true');
  await expect.poll(() => messagesOf(frame)).toContainEqual({ type: 'sap:resume' });
  await expect(card.getByTestId('handle-hint')).toHaveCount(0);
  const again = await card.getByTestId('handle').boundingBox();
  if (!again) throw new Error('the handle is missing after Resume');
  await swipe(page, 'down', { from: { x: Math.round(again.x + again.width / 2), y: Math.round(again.y + again.height / 2) }, distance: 96, steps: 8, durationMs: 200 });
  await expect(card).toHaveAttribute('data-phase', 'paused');
  await expect.poll(() => messagesOf(frame).then((m) => m.filter((x) => x.type === 'sap:pause').length)).toBe(2);
  await expect(feed(page)).not.toHaveAttribute('data-lock', 'true');
  await expect.poll(() => statesOf(frame)).toMatch(/playing>paused>playing>paused/);
});
