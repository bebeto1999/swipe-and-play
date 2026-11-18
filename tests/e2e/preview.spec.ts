import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Frame, type Locator, type Page } from '@playwright/test';
import { swipe, tap } from './helpers/gestures';
import { GAMES_ORIGIN } from './playwright.config';
import { handOrder } from './helpers/order';
import { skipWelcome } from './helpers/welcome';

// The preview before each game (step 12), on a phone: a card with a recorded clip plays it muted,
// looping and inline as its background while it is active, and its game frame stays held (ready,
// told nothing, never ticking) until Play, when the clip gives way to the running game on its first
// drawn frame; a card without a clip shows its poster from the first paint and the live engine
// preview is revealed over it only once a frame has been drawn (no plain ink); swiping away stops
// the clip and records how much of the preview was watched (`preview-watch` in `window.__sapPerf`);
// a warm next card never autoplays its clip; reduced motion and the data-saver hint keep a clip
// game still (the poster and the Play pill). Nothing here asserts "still playing" in play mode.

type PreviewSeen = { type: string; [key: string]: unknown };
type RevealStep = { at: number; what: string };
type WatchSample = { metric: string; gameId: string; ms: number; watch?: { kind: string; seconds: number; ratio: number; skipped: boolean; ended: string } };
declare global {
  interface Window {
    __previewMessages: PreviewSeen[];
    __previewReveals: RevealStep[];
  }
}

const READY_BUDGET_MS = 10_000;
const CATALOG = path.resolve(__dirname, '../../apps/web/public/catalog/index.json');
type Entry = { id: string; title: string; preview?: { clip?: string; poster?: string; seconds?: number } };
const games = (JSON.parse(readFileSync(CATALOG, 'utf8')) as { games: Entry[] }).games;
const clipAt = games.findIndex((g) => g.preview?.clip);
const clipGame = games[clipAt];
const afterClip = games[clipAt + 1];
const liveGame = games[0];
if (!clipGame || !afterClip || !liveGame || liveGame.preview?.clip || !liveGame.preview?.poster) throw new Error('the preview proofs need a first game with a poster and no clip, and a clip game with a game after it');
const nextIsClip = Boolean(afterClip.preview?.clip);

const active = (page: Page) => page.locator('[data-testid="game-card"][data-active="true"]');
const activeTitle = (page: Page) => active(page).getByRole('heading', { level: 2 });
const activeHost = (page: Page) => page.locator('[data-active="true"] [data-testid="game-host"]');
const cardAt = (page: Page, i: number) => page.locator(`[data-index="${i}"] [data-testid="game-card"]`);
const playFrames = (page: Page) => page.frames().filter((f) => f.url().startsWith(`${GAMES_ORIGIN}/play/`));
const frameOf = (page: Page, id: string) => playFrames(page).find((f) => f.url().includes(encodeURIComponent(`/catalog/${id}.json`)));
const annotate = (type: string, value: unknown) => test.info().annotations.push({ type, description: String(value) });

/** In every frame: the bridge messages that arrive there; in the feed page: the order of host starts and reveals. */
async function record(page: Page) {
  await page.addInitScript(() => {
    window.__previewMessages = [];
    window.__previewReveals = [];
    window.addEventListener('message', (event) => {
      const data = event.data as { type?: unknown };
      if (typeof data?.type === 'string' && data.type.startsWith('sap:')) window.__previewMessages.push({ ...(event.data as Record<string, unknown>), type: data.type });
    });
    const watch = () => {
      new MutationObserver((records) => {
        for (const r of records) {
          const el = r.target as HTMLElement;
          if (r.attributeName === 'data-revealed' && el.getAttribute('data-revealed') === 'true') window.__previewReveals.push({ at: performance.now(), what: `revealed:${el.querySelector('h2')?.textContent ?? ''}` });
          if (r.attributeName === 'data-state' && el.getAttribute('data-state') === 'playing') window.__previewReveals.push({ at: performance.now(), what: `host-playing:${el.closest('[data-testid="game-card"]')?.querySelector('h2')?.textContent ?? ''}` });
        }
      }).observe(document.documentElement, { subtree: true, attributes: true, attributeFilter: ['data-revealed', 'data-state'] });
    };
    // At init-script time the document has no element yet; the feed renders after DOMContentLoaded anyway.
    if (document.documentElement) watch();
    else document.addEventListener('DOMContentLoaded', watch, { once: true });
  });
}

const modesSentTo = (frame: Frame) => frame.evaluate(() => window.__previewMessages.filter((m) => m.type === 'sap:mode'));
const ticksOf = (frame: Frame) => frame.evaluate(() => window.__sapTicks ?? 0);
const videoState = (video: Locator) =>
  video.evaluate((el: HTMLVideoElement) => ({ paused: el.paused, currentTime: el.currentTime, muted: el.muted, loop: el.loop, playsInline: el.playsInline, preload: el.preload, hidden: el.hidden, readyState: el.readyState, duration: el.duration }));
const lastWatch = (page: Page) => page.evaluate(() => window.__sapPerf?.last('preview-watch')) as Promise<WatchSample | undefined>;

async function centreOf(page: Page, selector: string) {
  const box = await page.locator(selector).boundingBox();
  if (!box) throw new Error(`${selector} has no box`);
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}

/** A thumb swipe over the feed (feed.spec's), far enough past the snap's halfway mark. */
async function swipeFeed(page: Page, direction: 'up' | 'down') {
  const box = await page.getByTestId('feed').boundingBox();
  if (!box) throw new Error('the feed has no box');
  const from = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height * (direction === 'up' ? 0.65 : 0.2)) };
  await swipe(page, direction, { from, distance: Math.round(box.height * 0.6), steps: 16, durationMs: 240 });
}

/** The clip game's card active with its clip playing. */
async function clipCardPlaying(page: Page) {
  await page.goto(`/?g=${clipGame!.id}&debug=1`);
  const card = active(page);
  await expect(card.getByRole('heading', { level: 2 })).toHaveText(clipGame!.title);
  await expect(card).toHaveAttribute('data-preview', 'clip');
  const video = card.locator('video[data-testid="clip"]');
  await expect(card).toHaveAttribute('data-clip', 'playing');
  await expect.poll(() => videoState(video), { timeout: READY_BUDGET_MS }).toMatchObject({ muted: true, loop: true, playsInline: true, preload: 'metadata', hidden: false, paused: false });
  await expect.poll(() => videoState(video).then((s) => s.currentTime), { timeout: READY_BUDGET_MS }).toBeGreaterThan(0);
  return { card, video };
}

// A returning visitor: `/` opens on the feed, not on the welcome (step 15, welcome.spec.ts).
// The catalog in hand order (step 17): these proofs name cards by their place in it.
test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
  await handOrder(page);
});

test('a clip game plays its clip while active and keeps the game frame held until Play; the first play frame swaps the clip for the game', async ({ page }) => {
  await record(page);
  const { card, video } = await clipCardPlaying(page);
  await expect(card.locator('img.card__poster')).toHaveAttribute('src', /poster\.svg$/);
  await expect(video).toHaveAttribute('src', /preview\.(webm|mp4)$/);
  await expect(card.locator('video')).toHaveCount(1);

  // The host: loaded and ready behind the clip, told nothing, never ticking; the card is in preview.
  const host = activeHost(page);
  await expect(host).toHaveAttribute('data-held', 'true');
  await expect(host).toHaveAttribute('data-state', 'ready', { timeout: READY_BUDGET_MS });
  const frame = frameOf(page, clipGame!.id);
  if (!frame) throw new Error('the clip game has no frame');
  expect(await modesSentTo(frame), 'a clip game is told nothing until Play').toEqual([]);
  const ticks = await ticksOf(frame);
  await page.waitForTimeout(300);
  expect(await ticksOf(frame), 'the held frame never runs a frame').toBe(ticks);
  expect(ticks).toBe(0);
  await expect(card).toHaveAttribute('data-phase', 'preview');
  await expect(card).not.toHaveAttribute('data-revealed', 'true');
  expect(await page.locator('[data-testid="game-host"][data-state="playing"]').count(), 'no game runs while a clip plays').toBe(0);

  // Play: the held frame gets `play` (its first mode), and on its first drawn frame the clip stops and hides.
  await tap(page, await centreOf(page, '[data-active="true"] .card__play'));
  await expect(card).toHaveAttribute('data-phase', 'playing');
  await expect.poll(() => modesSentTo(frame)).toEqual([{ type: 'sap:mode', mode: 'play' }]);
  await expect(card).toHaveAttribute('data-revealed', 'true', { timeout: READY_BUDGET_MS });
  await expect(card).toHaveAttribute('data-clip', 'paused');
  await expect.poll(() => videoState(video)).toMatchObject({ paused: true, hidden: true });
  const watched = await lastWatch(page);
  annotate('preview-watch-on-play', JSON.stringify(watched));
  expect(watched).toMatchObject({ gameId: clipGame!.id, watch: { kind: 'clip', ended: 'play' } });
  expect(watched?.watch?.seconds ?? 0).toBeGreaterThanOrEqual(5);
  expect(watched?.watch?.ratio ?? 0).toBeGreaterThan(0);
});

test('a game without a clip shows its poster from the first paint and the live preview is revealed over it once a frame is drawn', async ({ page }) => {
  await record(page);
  await page.goto('/?debug=1');
  const card = active(page);
  await expect(card.getByRole('heading', { level: 2 })).toHaveText(liveGame!.title);
  await expect(card).toHaveAttribute('data-preview', 'live');
  await expect(card).toHaveAttribute('data-poster', 'true');
  const poster = card.locator('img.card__poster');
  await expect(poster).toBeVisible();
  await expect.poll(() => poster.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  await expect(card.locator('video')).toHaveCount(0);
  await expect(card.getByText('Loading the game')).toHaveCount(0);

  // Before the reveal the frame is transparent (the poster shows); the reveal follows the host start, never precedes it.
  const early = await card.evaluate((el) => ({ revealed: el.getAttribute('data-revealed'), opacity: getComputedStyle(el.querySelector('.game-host') as Element).opacity }));
  if (early.revealed !== 'true') expect(early.opacity).toBe('0');
  const host = activeHost(page);
  await expect(host).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  await expect(card).toHaveAttribute('data-revealed', 'true', { timeout: READY_BUDGET_MS });
  await expect.poll(() => host.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
  await expect(poster, 'the poster stays under the frame').toBeVisible();
  const steps = await page.evaluate(() => window.__previewReveals.map((s) => s.what));
  const started = steps.indexOf(`host-playing:${liveGame!.title}`);
  const revealed = steps.indexOf(`revealed:${liveGame!.title}`);
  expect(started, 'the host started').toBeGreaterThanOrEqual(0);
  expect(revealed, 'the reveal came after the start, on the first drawn frame').toBeGreaterThan(started);
  const firstFrames = (await page.evaluate(() => window.__previewMessages)).filter((m) => m.type === 'sap:event' && m.name === 'first-frame');
  expect(firstFrames.length).toBeGreaterThanOrEqual(1);

  // The warm next card: its poster is in place and its held frame stays hidden behind it.
  const next = cardAt(page, 1);
  await expect(next).toHaveAttribute('data-warm', 'true');
  await expect(next.locator('img.card__poster')).toHaveCount(1);
  await expect(next).not.toHaveAttribute('data-revealed', 'true');
  expect(await next.locator('.game-host').evaluate((el) => getComputedStyle(el).opacity)).toBe('0');
});

test('swiping away stops the clip and records the watch ratio; a warm clip card never autoplays', async ({ page }) => {
  await record(page);
  await clipCardPlaying(page);

  const next = cardAt(page, clipAt + 1);
  await expect(next).toHaveAttribute('data-warm', 'true');
  if (nextIsClip) {
    const warmVideo = next.locator('video');
    await expect(warmVideo).toHaveCount(1);
    const warm = await videoState(warmVideo);
    expect(warm).toMatchObject({ paused: true, hidden: true });
    expect(warm.currentTime, 'at its first frame, never advanced').toBeLessThan(0.1);
    await expect(next).toHaveAttribute('data-clip', 'paused');
  }
  await page.waitForTimeout(1200); // past the skip threshold: a watched visit, not a flick

  await swipeFeed(page, 'up');
  await expect(activeTitle(page)).toHaveText(afterClip!.title);
  // The card that left: its clip is paused (unmounted once it is neither active nor warm).
  const left = cardAt(page, clipAt);
  await expect.poll(async () => {
    const count = await left.locator('video').count();
    return count === 0 ? 'gone' : (await videoState(left.locator('video'))).paused ? 'paused' : 'playing';
  }).not.toBe('playing');
  const sample = await lastWatch(page);
  annotate('preview-watch-on-leave', JSON.stringify(sample));
  expect(sample).toMatchObject({ gameId: clipGame!.id, watch: { kind: 'clip', ended: 'left', skipped: false } });
  expect(sample?.ms ?? 0).toBeGreaterThanOrEqual(1200);
  expect(sample?.watch?.ratio ?? 0).toBeGreaterThan(0);
  expect(sample?.watch?.ratio ?? 2).toBeLessThanOrEqual(1);
  expect(sample?.watch?.seconds ?? 0).toBeGreaterThanOrEqual(5);

  // The new active card plays its own preview: a clip of its own, or the live engine preview.
  const now = active(page);
  if (nextIsClip) await expect.poll(() => videoState(now.locator('video')), { timeout: READY_BUDGET_MS }).toMatchObject({ paused: false, hidden: false });
  else await expect(activeHost(page)).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  expect(await page.locator('[data-testid="game-host"][data-state="playing"]').count(), 'at most one game runs').toBeLessThanOrEqual(1);
});

test('under reduced motion a clip game shows its poster and the Play pill, no moving video; Play still starts the game', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await record(page);
  await page.goto(`/?g=${clipGame!.id}&debug=1`);
  const card = active(page);
  await expect(card.getByRole('heading', { level: 2 })).toHaveText(clipGame!.title);
  await expect(card).toHaveAttribute('data-preview', 'poster');
  await expect(card.locator('video')).toHaveCount(0);
  await expect(card.locator('img.card__poster')).toBeVisible();
  await expect(card.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  const host = activeHost(page);
  await expect(host).toHaveAttribute('data-held', 'true');
  await expect(host).toHaveAttribute('data-state', 'ready', { timeout: READY_BUDGET_MS });
  const frame = frameOf(page, clipGame!.id);
  if (!frame) throw new Error('the clip game has no frame');
  expect(await modesSentTo(frame)).toEqual([]);

  await tap(page, await centreOf(page, '[data-active="true"] .card__play'));
  await expect.poll(() => modesSentTo(frame)).toEqual([{ type: 'sap:mode', mode: 'play' }]);
  await expect(card).toHaveAttribute('data-phase', 'playing');
  await expect(card).toHaveAttribute('data-revealed', 'true', { timeout: READY_BUDGET_MS });
});

test('the data-saver hint keeps a clip game still the same way', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true });
  });
  await page.goto(`/?g=${clipGame!.id}`);
  const card = active(page);
  await expect(card).toHaveAttribute('data-preview', 'poster');
  await expect(card.locator('video')).toHaveCount(0);
  await expect(card.locator('img.card__poster')).toBeVisible();
  await expect(activeHost(page)).toHaveAttribute('data-held', 'true');
  // The first game (no clip) still gets its live preview under data saver: nothing extra to download.
  await page.goto('/');
  await expect(active(page)).toHaveAttribute('data-preview', 'live');
  await expect(activeHost(page)).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
});
