import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Frame, type Locator, type Page } from '@playwright/test';
import { swipe, tap } from './helpers/gestures';
import { GAMES_ORIGIN } from './playwright.config';
import { handOrder } from './helpers/order';
import { skipWelcome } from './helpers/welcome';

// The preview before each game (steps 12 and 22), on a phone. Every catalog game has a clip recorded
// from real play (`npm run catalog:clips`), MP4 and WebM: an engine game and a third-party build each
// play theirs muted, looping and inline while active (the `<source>`s MP4 first, the clip's still as
// its poster) and keep their game frame held (ready, told nothing, never ticking) until Play, when the
// clip gives way to the running game on its first drawn frame; one game runs at a time; swiping away
// stops the clip and records how much of the preview was watched (`preview-watch` in
// `window.__sapPerf`); a warm next card never autoplays its clip; reduced motion and the data-saver
// hint keep a clip game still (the poster and the Play pill). The live engine preview stays the
// fallback: when no source of a clip can load, the card previews live, its poster first and the frame
// revealed only once drawn; when the MP4 cannot load, the WebM plays. Nothing here asserts "still
// playing" in play mode.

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
type Entry = { id: string; title: string; source?: string; build?: string; preview?: { clip?: string; clips?: string[]; still?: string; poster?: string; seconds?: number } };
const games = (JSON.parse(readFileSync(CATALOG, 'utf8')) as { games: Entry[] }).games;
const engineGame = games[0];
const afterFirst = games[1];
const buildAt = games.findIndex((g) => g.source === 'submitted' || g.source === 'licensed');
const buildGame = games[buildAt];
if (!engineGame || !afterFirst || !buildGame?.build) throw new Error('the preview proofs need two engine games first and a third-party build');
if (!games.every((g) => g.preview?.clips?.length === 2 && g.preview.still && g.preview.poster)) throw new Error('step 22: every catalog game has its clip (MP4 and WebM) and its still');

const active = (page: Page) => page.locator('[data-testid="game-card"][data-active="true"]');
const activeTitle = (page: Page) => active(page).getByRole('heading', { level: 2 });
const activeHost = (page: Page) => page.locator('[data-active="true"] [data-testid="game-host"]');
const cardAt = (page: Page, i: number) => page.locator(`[data-index="${i}"] [data-testid="game-card"]`);
const gameFrames = (page: Page) => page.frames().filter((f) => f.url().startsWith(`${GAMES_ORIGIN}/`));
const frameOf = (page: Page, entry: Entry) => gameFrames(page).find((f) => (entry.build ? f.url().startsWith(`${GAMES_ORIGIN}${entry.build}`) : f.url().includes(encodeURIComponent(`/catalog/${entry.id}.json`))));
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

const modesSentTo = (frame: Frame) => frame.evaluate(() => (window.__previewMessages ?? []).filter((m) => m.type === 'sap:mode'));
const ticksOf = (frame: Frame) => frame.evaluate(() => window.__sapTicks ?? 0);
const videoState = (video: Locator) =>
  video.evaluate((el: HTMLVideoElement) => ({ paused: el.paused, currentTime: el.currentTime, muted: el.muted, loop: el.loop, playsInline: el.playsInline, preload: el.preload, hidden: el.hidden, readyState: el.readyState, duration: el.duration, currentSrc: el.currentSrc }));
const lastWatch = (page: Page) => page.evaluate(() => window.__sapPerf?.last('preview-watch')) as Promise<WatchSample | undefined>;
/** What this browser can play: the clip's MP4 (H.264) is first where it can. */
const canPlayMp4 = (page: Page) => page.evaluate(() => document.createElement('video').canPlayType('video/mp4; codecs="avc1.4D401F"') !== '');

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

/** The game's card active with its clip playing. */
async function clipCardPlaying(page: Page, entry: Entry) {
  await page.goto(`/?g=${entry.id}&debug=1`);
  const card = active(page);
  await expect(card.getByRole('heading', { level: 2 })).toHaveText(entry.title);
  await expect(card).toHaveAttribute('data-preview', 'clip');
  const video = card.locator('video[data-testid="clip"]');
  await expect(card).toHaveAttribute('data-clip', 'playing');
  await expect.poll(() => videoState(video), { timeout: READY_BUDGET_MS }).toMatchObject({ muted: true, loop: true, playsInline: true, preload: 'metadata', hidden: false, paused: false });
  await expect.poll(() => videoState(video).then((s) => s.currentTime), { timeout: READY_BUDGET_MS }).toBeGreaterThan(0);
  return { card, video };
}

/** The clip's sources, MP4 first, its still as the poster, and the one the browser picked. */
async function expectRecordedClip(page: Page, entry: Entry, video: Locator) {
  const sources = await video.locator('source').evaluateAll((els) => els.map((el) => [el.getAttribute('src') ?? '', el.getAttribute('type') ?? '']));
  const mp4 = await canPlayMp4(page);
  const expected: Array<[RegExp, string]> = [
    [new RegExp(`/catalog/assets/${entry.id}/preview\\.mp4$`), 'video/mp4; codecs="avc1.4D401F"'],
    [new RegExp(`/catalog/assets/${entry.id}/preview\\.webm$`), 'video/webm; codecs="vp9"'],
  ];
  // MP4 first where the browser can play it; a browser without H.264 is offered the WebM alone.
  const wanted = mp4 ? expected : expected.slice(1);
  expect(sources.map(([, type]) => type)).toEqual(wanted.map(([, type]) => type));
  sources.forEach(([src], i) => expect(src).toMatch(wanted[i]![0]));
  await expect(video).toHaveAttribute('poster', new RegExp(`/catalog/assets/${entry.id}/preview\\.webp$`));
  const picked = (await videoState(video)).currentSrc;
  annotate(`clip-${entry.id}`, picked);
  expect(picked).toMatch(mp4 ? /preview\.mp4$/ : /preview\.webm$/);
}

// A returning visitor: `/` opens on the feed, not on the welcome (step 15, welcome.spec.ts).
// The catalog in hand order (step 17): these proofs name cards by their place in it.
test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
  await handOrder(page);
});

test('an engine game plays its recorded clip while active and keeps its frame held until Play; the first play frame swaps the clip for the game', async ({ page }) => {
  await record(page);
  const { card, video } = await clipCardPlaying(page, engineGame);
  await expectRecordedClip(page, engineGame, video);
  await expect(card.locator('img.card__poster')).toHaveAttribute('src', /poster\.svg$/);
  await expect(card.locator('video')).toHaveCount(1);

  // The host: loaded and ready behind the clip, told nothing, never ticking; the card is in preview.
  const host = activeHost(page);
  await expect(host).toHaveAttribute('data-held', 'true');
  await expect(host).toHaveAttribute('data-state', 'ready', { timeout: READY_BUDGET_MS });
  const frame = frameOf(page, engineGame);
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
  expect(watched).toMatchObject({ gameId: engineGame.id, watch: { kind: 'clip', ended: 'play' } });
  expect(watched?.watch?.seconds ?? 0).toBeGreaterThanOrEqual(5);
  expect(watched?.watch?.ratio ?? 0).toBeGreaterThan(0);
});

test('a third-party build plays its recorded clip while active, its sandboxed frame held; Play starts the build through the bridge', async ({ page }) => {
  await record(page);
  const { card, video } = await clipCardPlaying(page, buildGame);
  await expectRecordedClip(page, buildGame, video);
  const host = activeHost(page);
  await expect(host).toHaveAttribute('data-source', buildGame.source ?? '');
  await expect(host).toHaveAttribute('data-held', 'true');
  await expect(host).toHaveAttribute('data-state', 'ready', { timeout: READY_BUDGET_MS });
  await expect(card.locator('iframe')).toHaveAttribute('sandbox', 'allow-scripts');
  const frame = frameOf(page, buildGame);
  if (!frame) throw new Error('the build has no frame');
  expect(await frame.evaluate(() => document.body.dataset.state), 'the build waits, told nothing').toBe('ready');
  expect(await modesSentTo(frame)).toEqual([]);

  await tap(page, await centreOf(page, '[data-active="true"] .card__play'));
  await expect(card).toHaveAttribute('data-phase', 'playing');
  await expect.poll(() => modesSentTo(frame)).toEqual([{ type: 'sap:mode', mode: 'play' }]);
  await expect(card, 'its first play frame came through the opaque bridge').toHaveAttribute('data-revealed', 'true', { timeout: READY_BUDGET_MS });
  await expect.poll(() => videoState(video)).toMatchObject({ paused: true, hidden: true });
  expect(await lastWatch(page)).toMatchObject({ gameId: buildGame.id, watch: { kind: 'clip', ended: 'play' } });
});

test('with clips, one game runs at a time: in preview every frame is held, the active and the warm one; Play runs exactly one', async ({ page }) => {
  await record(page);
  await clipCardPlaying(page, engineGame);
  await expect(cardAt(page, 1)).toHaveAttribute('data-warm', 'true');
  await expect(page.locator('[data-testid="game-host"][data-state="ready"][data-held="true"]'), 'the active and the warm frame, both held').toHaveCount(2, { timeout: READY_BUDGET_MS });
  const first = frameOf(page, engineGame);
  const warm = frameOf(page, afterFirst);
  if (!first || !warm) throw new Error('two frames expected');
  const before = [await ticksOf(first), await ticksOf(warm)];
  await page.waitForTimeout(300);
  expect([await ticksOf(first), await ticksOf(warm)], 'no game loop runs in preview').toEqual(before);
  expect(before).toEqual([0, 0]);

  await tap(page, await centreOf(page, '[data-active="true"] .card__play'));
  await expect(active(page)).toHaveAttribute('data-revealed', 'true', { timeout: READY_BUDGET_MS });
  const playing = await ticksOf(first);
  await expect.poll(() => ticksOf(first), { message: 'the played game runs' }).toBeGreaterThan(playing);
  expect(await ticksOf(warm), 'the warm frame still never ran').toBe(0);
  expect(await page.locator('[data-testid="game-host"][data-held="true"]').count(), 'the warm one stays held').toBe(1);
});

test('swiping away stops the clip and records the watch ratio; a warm clip card never autoplays', async ({ page }) => {
  await record(page);
  await clipCardPlaying(page, engineGame);

  const next = cardAt(page, 1);
  await expect(next).toHaveAttribute('data-warm', 'true');
  const warmVideo = next.locator('video');
  await expect(warmVideo).toHaveCount(1);
  const warm = await videoState(warmVideo);
  expect(warm).toMatchObject({ paused: true, hidden: true });
  expect(warm.currentTime, 'at its first frame, never advanced').toBeLessThan(0.1);
  await expect(next).toHaveAttribute('data-clip', 'paused');
  await page.waitForTimeout(1200); // past the skip threshold: a watched visit, not a flick

  await swipeFeed(page, 'up');
  await expect(activeTitle(page)).toHaveText(afterFirst.title);
  // The card that left: its clip is paused (unmounted once it is neither active nor warm).
  const left = cardAt(page, 0);
  await expect.poll(async () => {
    const count = await left.locator('video').count();
    return count === 0 ? 'gone' : (await videoState(left.locator('video'))).paused ? 'paused' : 'playing';
  }).not.toBe('playing');
  const sample = await lastWatch(page);
  annotate('preview-watch-on-leave', JSON.stringify(sample));
  expect(sample).toMatchObject({ gameId: engineGame.id, watch: { kind: 'clip', ended: 'left', skipped: false } });
  expect(sample?.ms ?? 0).toBeGreaterThanOrEqual(1200);
  expect(sample?.watch?.ratio ?? 0).toBeGreaterThan(0);
  expect(sample?.watch?.ratio ?? 2).toBeLessThanOrEqual(1);
  expect(sample?.watch?.seconds ?? 0).toBeGreaterThanOrEqual(5);

  // The new active card plays its own clip; still no game runs.
  await expect.poll(() => videoState(active(page).locator('video')), { timeout: READY_BUDGET_MS }).toMatchObject({ paused: false, hidden: false });
  expect(await page.locator('[data-testid="game-host"][data-state="playing"]').count(), 'no game runs in preview').toBe(0);
});

test('under reduced motion a clip game shows its poster and the Play pill, no moving video; Play still starts the game', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await record(page);
  await page.goto(`/?g=${engineGame.id}&debug=1`);
  const card = active(page);
  await expect(card.getByRole('heading', { level: 2 })).toHaveText(engineGame.title);
  await expect(card).toHaveAttribute('data-preview', 'poster');
  await expect(card.locator('video')).toHaveCount(0);
  await expect(card.locator('img.card__poster')).toBeVisible();
  await expect(card.getByRole('button', { name: 'Play', exact: true })).toBeVisible();
  const host = activeHost(page);
  await expect(host).toHaveAttribute('data-held', 'true');
  await expect(host).toHaveAttribute('data-state', 'ready', { timeout: READY_BUDGET_MS });
  const frame = frameOf(page, engineGame);
  if (!frame) throw new Error('the clip game has no frame');
  expect(await modesSentTo(frame)).toEqual([]);

  await tap(page, await centreOf(page, '[data-active="true"] .card__play'));
  await expect.poll(() => modesSentTo(frame)).toEqual([{ type: 'sap:mode', mode: 'play' }]);
  await expect(card).toHaveAttribute('data-phase', 'playing');
  await expect(card).toHaveAttribute('data-revealed', 'true', { timeout: READY_BUDGET_MS });
});

test('the data-saver hint keeps every clip game still the same way: no video is fetched', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'connection', { value: { saveData: true }, configurable: true });
  });
  const clips: string[] = [];
  page.on('request', (request) => {
    if (/\/catalog\/assets\/.+\.(mp4|webm)$/.test(request.url())) clips.push(request.url());
  });
  await page.goto('/');
  const card = active(page);
  await expect(card).toHaveAttribute('data-preview', 'poster');
  await expect(card.locator('video')).toHaveCount(0);
  await expect(card.locator('img.card__poster')).toBeVisible();
  await expect(activeHost(page)).toHaveAttribute('data-held', 'true');
  await expect(cardAt(page, 1)).toHaveAttribute('data-preview', 'poster');
  await expect(page.locator('video')).toHaveCount(0);
  expect(clips, 'no clip downloaded under data saver').toEqual([]);
});

test.describe('when a clip cannot load', () => {
  // The routes below must see the clip requests: the service worker would answer them first.
  test.use({ serviceWorkers: 'block' });

  test('no source loads: the live engine preview takes over, its poster first and the frame revealed only once it has drawn', async ({ page }) => {
    await page.route(/\/catalog\/assets\/.+\.(mp4|webm)$/, (route) => route.abort());
    await record(page);
    await page.goto('/?debug=1');
    const card = active(page);
    await expect(card.getByRole('heading', { level: 2 })).toHaveText(engineGame.title);
    await expect(card).toHaveAttribute('data-poster', 'true');
    const poster = card.locator('img.card__poster');
    await expect(poster).toBeVisible();
    await expect.poll(() => poster.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    await expect(card, 'the live preview, every clip game’s fallback').toHaveAttribute('data-preview', 'live', { timeout: READY_BUDGET_MS });
    await expect(card.locator('video')).toHaveCount(0);
    await expect(card.getByText('Loading the game')).toHaveCount(0);

    const host = activeHost(page);
    await expect(host).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
    await expect(card).toHaveAttribute('data-revealed', 'true', { timeout: READY_BUDGET_MS });
    await expect.poll(() => host.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
    await expect(poster, 'the poster stays under the frame').toBeVisible();
    const steps = await page.evaluate(() => window.__previewReveals.map((s) => s.what));
    const started = steps.indexOf(`host-playing:${engineGame.title}`);
    const revealed = steps.indexOf(`revealed:${engineGame.title}`);
    expect(started, 'the host started').toBeGreaterThanOrEqual(0);
    expect(revealed, 'the reveal came after the start, on the first drawn frame').toBeGreaterThan(started);
    const firstFrames = (await page.evaluate(() => window.__previewMessages)).filter((m) => m.type === 'sap:event' && m.name === 'first-frame');
    expect(firstFrames.length).toBeGreaterThanOrEqual(1);
    expect(await page.locator('[data-testid="game-host"][data-state="playing"]').count(), 'one game runs').toBe(1);

    // The warm next card: its clip failed too; its poster is in place and its held frame hidden behind it.
    const next = cardAt(page, 1);
    await expect(next).toHaveAttribute('data-warm', 'true');
    await expect(next.locator('img.card__poster')).toHaveCount(1);
    await expect(next).not.toHaveAttribute('data-revealed', 'true');
    expect(await next.locator('.game-host').evaluate((el) => getComputedStyle(el).opacity)).toBe('0');
  });

  test('the MP4 cannot load: the WebM plays instead, the frame still held', async ({ page }) => {
    await page.route(/\/catalog\/assets\/.+\.mp4$/, (route) => route.abort());
    const { card, video } = await clipCardPlaying(page, engineGame);
    expect((await videoState(video)).currentSrc).toMatch(/preview\.webm$/);
    await expect(card).toHaveAttribute('data-preview', 'clip');
    await expect(activeHost(page)).toHaveAttribute('data-held', 'true');
  });
});
