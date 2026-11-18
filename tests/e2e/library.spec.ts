import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Frame, type Page } from '@playwright/test';
import { tap } from './helpers/gestures';
import { handOrder } from './helpers/order';
import { skipWelcome } from './helpers/welcome';
import { livePreviews } from './helpers/clips';
import { GAMES_ORIGIN, WEB_ORIGIN } from './playwright.config';

// The built-in asset library (step 19): served by the feed origin under /library/ like the catalog
// (CORS for the game origin, cacheable), loaded by the player from another origin with no 404, heard
// only after Play (never in a preview), and listed by the dev gallery on /?library=1. Nothing here
// waits on a game's pacing: the sound proof reads the player's request log after the game ends on
// its own (every game does), and the preview proof only asks that nothing was requested at all.

interface Entry {
  id: string;
  template: string;
  slot: string;
  kind: 'image' | 'sound';
  url: string;
  bytes: number;
}
interface LibraryJson {
  templates: Record<string, Record<string, Entry[]>>;
}
interface SoundDebug {
  log: Array<{ slot: string; played: boolean }>;
  state(): string;
  /** Step 32: the sound setting is off (safety.spec reads it). */
  muted?(): boolean;
  context(): string | null;
  ready(): number;
}
declare global {
  interface Window {
    __sapSound?: SoundDebug;
  }
}

const PUBLIC = path.resolve(__dirname, '../../apps/web/public');
const library = JSON.parse(readFileSync(path.join(PUBLIC, 'library', 'library.json'), 'utf8')) as LibraryJson;
const entries = Object.values(library.templates).flatMap((slots) => Object.values(slots).flat());
const gameJson = (id: string) => JSON.parse(readFileSync(path.join(PUBLIC, 'catalog', `${id}.json`), 'utf8')) as { template: string; assets: Record<string, string> };
const playUrl = (id: string, extra: string) => `${GAMES_ORIGIN}/play/?game=${encodeURIComponent(`${WEB_ORIGIN}/catalog/${id}.json`)}${extra}`;

const soundOf = (frame: Frame | Page) =>
  frame.evaluate(() => {
    const s = window.__sapSound;
    return s ? { state: s.state(), context: s.context(), ready: s.ready(), log: [...s.log] } : null;
  });

test('the feed origin serves library.json and every library file to the game origin: CORS, cacheable, the bytes the manifest says', async ({ request }) => {
  const manifest = await request.get(`${WEB_ORIGIN}/library/library.json`, { headers: { Origin: GAMES_ORIGIN } });
  expect(manifest.ok()).toBe(true);
  expect(manifest.headers()['access-control-allow-origin']).toBe('*');
  expect(manifest.headers()['cross-origin-resource-policy']).toBe('cross-origin');
  expect(manifest.headers()['cache-control']).toContain('max-age=');
  expect(entries.length).toBeGreaterThanOrEqual(100);
  for (const entry of entries) {
    const response = await request.get(`${WEB_ORIGIN}${entry.url}`, { headers: { Origin: GAMES_ORIGIN } });
    expect(response.status(), entry.url).toBe(200);
    expect(response.headers()['access-control-allow-origin'], entry.url).toBe('*');
    expect((await response.body()).length, entry.url).toBe(entry.bytes);
  }
});

test('a catalog game loads its library pictures and sounds cross-origin with no 404 and no failed request', async ({ page }) => {
  const id = 'dune-dash';
  const game = gameJson(id);
  const bad: string[] = [];
  page.on('response', (response) => {
    if (response.status() >= 400) bad.push(`${response.status()} ${response.url()}`);
  });
  page.on('requestfailed', (request) => bad.push(`failed ${request.url()} ${request.failure()?.errorText ?? ''}`));
  await page.goto(playUrl(id, '&mode=play&debug=1'));
  await expect(page.getByTestId('status')).not.toHaveText('loading');
  await expect(page.getByRole('alert')).toBeHidden();
  const soundSlots = Object.keys(game.assets).filter((slot) => game.assets[slot]!.endsWith('.wav'));
  // Play mode unlocks the sound (step 19): every sound file is fetched and decoded.
  await expect.poll(async () => (await soundOf(page))?.ready, { message: 'every sound decoded' }).toBe(soundSlots.length);
  const loaded = await page.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name));
  for (const [slot, url] of Object.entries(game.assets)) {
    expect(url.startsWith('/library/'), `${slot} is a library file`).toBe(true);
    expect(loaded.some((name) => name === `${WEB_ORIGIN}${url}`), `${slot}: ${url} was loaded from the feed origin`).toBe(true);
  }
  expect(bad).toEqual([]);
});

test.describe('sound in the feed', () => {
  test.beforeEach(async ({ page }) => {
    await skipWelcome(page);
    await handOrder(page);
    // Step 22: the proof needs a running preview (a clip card holds its frame): the live preview, every clip game's fallback.
    await livePreviews(page);
  });

  test('a preview is silent; the Play tap turns the sound on and the game is heard to its game-over sting', async ({ page }) => {
    await page.goto('/?g=neon-metronome&debug=1');
    const host = page.locator('[data-active="true"] [data-testid="game-host"]');
    await expect(host).toHaveAttribute('data-state', 'playing', { timeout: 10_000 });
    const frame = page.frames().find((f) => f.url().startsWith(GAMES_ORIGIN) && f.url().includes(encodeURIComponent('/catalog/neon-metronome.json')));
    if (!frame) throw new Error('no frame for neon-metronome');
    await page.waitForTimeout(1500);
    // The preview's demo player hits and misses notes, yet nothing reaches the sound bank: no context, no request.
    expect(await soundOf(frame)).toEqual({ state: 'locked', context: null, ready: 0, log: [] });

    const play = await page.locator('[data-active="true"] .card__play').boundingBox();
    if (!play) throw new Error('no Play pill');
    await tap(page, { x: Math.round(play.x + play.width / 2), y: Math.round(play.y + play.height / 2) });
    await expect.poll(async () => (await soundOf(frame))?.state).toBe('on');
    // The game ends on its own (three passed notes); its last request is the sting the player adds.
    await expect.poll(() => frame.evaluate(() => document.body.dataset.state), { timeout: 15_000 }).toBe('over');
    const sound = await soundOf(frame);
    expect(sound?.log.map((e) => e.slot).at(-1)).toBe('over');
    expect(sound?.log.some((e) => e.played), 'at least one sound was decoded in time to start').toBe(true);
    test.info().annotations.push({ type: 'audio-context-after-play', description: String(sound?.context) });
  });
});

test('the dev gallery on /?library=1 lists every library entry by template and slot, with a Play button per sound', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('/?library=1');
  await expect(page.getByTestId('library-page')).toBeVisible();
  await expect(page.getByTestId('library-entry')).toHaveCount(entries.length);
  await expect(page.getByTestId('library-template')).toHaveCount(Object.keys(library.templates).length);
  await expect(page.getByTestId('library-play')).toHaveCount(entries.filter((e) => e.kind === 'sound').length);
  await expect(page.getByTestId('welcome')).toHaveCount(0);
  // The first picture on the page is shown and drawn (an SVG from /library/), with room on screen.
  const first = page.locator('[data-testid="library-entry"] img').first();
  await expect(first).toBeVisible();
  await expect.poll(() => first.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
  expect((await first.boundingBox())?.height ?? 0).toBeGreaterThan(64);
  await expect(page.getByTestId('library-play').first()).toBeVisible();
});
