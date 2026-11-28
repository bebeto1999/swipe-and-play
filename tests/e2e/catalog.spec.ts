import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { GAMES_ORIGIN, WEB_ORIGIN } from './playwright.config';

// The first-party catalog, end to end: every game JSON under apps/web/public/catalog is served
// by the feed origin with CORS, loads in the player page on the game origin (a cross-origin
// fetch), says `sap:ready`, and reaches `playing`. The state list is recorded from the first
// paint, so a game that ends quickly without input (tap-timing loses its lives, the runner
// crashes) still proves it was playing; nothing here depends on a game's pacing.

interface IndexEntry {
  id: string;
  template: string;
  title: string;
  url: string;
  /** Step 21: a third-party build names its source and its page on the game origin. */
  source?: string;
  build?: string;
}
type Seen = { type: string; at: number; [key: string]: unknown };
declare global {
  interface Window {
    __sap: Seen[];
    __sapStates: string[];
  }
}

const CATALOG_DIR = path.resolve(__dirname, '../../apps/web/public/catalog');
const index = JSON.parse(readFileSync(path.join(CATALOG_DIR, 'index.json'), 'utf8')) as { games: IndexEntry[] };
const gameUrl = (entry: IndexEntry) => `${WEB_ORIGIN}${entry.url}`;
/** The page that runs a game: the engine player with its JSON, or (step 21) a build's own page; both take `mode`. */
const playUrl = (entry: IndexEntry, extra = '&mode=play') =>
  entry.build ? `${GAMES_ORIGIN}${entry.build}?${extra.slice(1)}` : `${GAMES_ORIGIN}/play/?game=${encodeURIComponent(gameUrl(entry))}${extra}`;

async function record(page: Page) {
  await page.addInitScript(() => {
    window.__sap = [];
    window.__sapStates = [];
    window.addEventListener('message', (event) => {
      const data = event.data as { type?: unknown };
      if (typeof data?.type === 'string' && data.type.startsWith('sap:')) {
        window.__sap.push({ ...(event.data as Record<string, unknown>), type: data.type, at: performance.now() });
      }
    });
    const watch = () => {
      const body = document.body;
      if (!body) return;
      const push = () => {
        const state = body.dataset.state ?? '';
        if (state && window.__sapStates[window.__sapStates.length - 1] !== state) window.__sapStates.push(state);
      };
      push();
      new MutationObserver(push).observe(body, { attributes: true, attributeFilter: ['data-state'] });
    };
    if (document.body) watch();
    else document.addEventListener('DOMContentLoaded', watch, { once: true });
  });
}

test('the catalog index is served by the feed origin with CORS and names 12 or more games, 3 or more per template', async ({ request }) => {
  const response = await request.get(`${WEB_ORIGIN}/catalog/index.json`, { headers: { Origin: GAMES_ORIGIN } });
  expect(response.ok()).toBe(true);
  expect(response.headers()['access-control-allow-origin']).toBe('*');
  const body = (await response.json()) as { games: IndexEntry[] };
  expect(body.games.map((g) => g.id).sort()).toEqual(index.games.map((g) => g.id).sort());
  expect(body.games.length).toBeGreaterThanOrEqual(12);
  for (const template of ['tap-timing', 'runner', 'flick']) {
    expect(body.games.filter((g) => g.template === template).length, template).toBeGreaterThanOrEqual(3);
  }
});

for (const entry of index.games) {
  test(`${entry.id} (${entry.template}) loads from the feed origin and plays`, async ({ page, request }) => {
    await record(page);
    const started = Date.now();
    await page.goto(playUrl(entry));
    if (entry.build) {
      // A third-party build owes the SDK's messages, not our pages' `body[data-state]` (Pop Parade, our own reference
      // build, sets it; a developer's build such as Meldrop need not): it plays once it said sap:ready.
      await expect.poll(() => page.evaluate(() => window.__sap.some((m) => m.type === 'sap:ready')), { message: `${entry.id} sends sap:ready` }).toBe(true);
    } else {
      await expect.poll(() => page.evaluate(() => window.__sapStates), { message: `${entry.id} reaches playing` }).toContain('playing');
    }
    const seen = await page.evaluate(() => window.__sap);
    const ready = seen.find((m) => m.type === 'sap:ready');
    expect(ready, `${entry.id} sends sap:ready`).toBeDefined();
    // Engine games never need vertical input; the one stand-in that declares `handleMode` says so (step 13).
    const declared = (await (await request.get(gameUrl(entry))).json()) as { handleMode?: boolean };
    expect(ready?.needsVerticalInput).toBe(declared.handleMode === true);
    test.info().annotations.push({ type: `time-to-ready-ms-${entry.id}`, description: String(Math.round(ready?.at ?? -1)) });
    test.info().annotations.push({ type: `time-to-playing-ms-${entry.id}`, description: String(Date.now() - started) });
    if (entry.build) {
      // A third-party build (step 21): its own page, its own title, no assets of the catalog's.
      // The developer's own <title>, which names the game (Meldrop's adds its tagline).
      await expect(page).toHaveTitle(new RegExp(`^${entry.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
      return;
    }
    await expect(page).toHaveTitle(`${entry.title} · Swipe And Play`);
    await expect(page.getByRole('alert')).toBeHidden();

    // Every asset the game names is reachable on the feed origin, cross-origin.
    const game = (await (await request.get(gameUrl(entry))).json()) as { assets: Record<string, string> };
    for (const [slot, url] of Object.entries(game.assets)) {
      const asset = await request.get(`${WEB_ORIGIN}${url}`, { headers: { Origin: GAMES_ORIGIN } });
      expect(asset.ok(), `${entry.id}.${slot} ${url}`).toBe(true);
      expect(asset.headers()['access-control-allow-origin'], `${entry.id}.${slot} CORS`).toBe('*');
    }
  });
}

test('a catalog game previews itself from the feed origin without ending', async ({ page }) => {
  const entry = index.games.find((g) => g.template === 'runner') ?? index.games[0];
  if (!entry) throw new Error('empty catalog');
  await record(page);
  await page.goto(playUrl(entry, '&mode=preview'));
  await expect(page.getByTestId('status')).toHaveText('playing');
  await page.waitForTimeout(2000);
  await expect(page.getByTestId('status')).toHaveText('playing');
  const seen = await page.evaluate(() => window.__sap);
  expect(seen.filter((m) => m.type === 'sap:over' || m.type === 'sap:score')).toHaveLength(0);
});

test('every catalog game has a clip recorded from real play, within budget, served with its type: MP4 and WebM, and its still (step 22)', async ({ request }) => {
  type ClipFile = { type: string; url: string; bytes: number };
  type Clip = { id: string; files: ClipFile[]; still: ClipFile; seconds: number; window: { from: number; to: number }; liveliness: number; from: string };
  const response = await request.get(`${WEB_ORIGIN}/catalog/clips.json`);
  expect(response.ok()).toBe(true);
  const manifest = (await response.json()) as { version: number; budgetBytes: number; clips: Clip[] };
  expect(manifest.budgetBytes).toBe(600 * 1024);
  expect(manifest.clips.map((c) => c.id), 'one clip per game, in hand order').toEqual(index.games.map((g) => g.id));
  for (const clip of manifest.clips) {
    expect(clip.from, `${clip.id} comes from real play`).toBe('real-play');
    expect(clip.window.from, `${clip.id}: never before the first drawn frame`).toBeGreaterThanOrEqual(0);
    expect(clip.window.to - clip.window.from).toBeCloseTo(clip.seconds, 1);
    expect(clip.files.map((f) => f.type)).toEqual(['video/mp4; codecs="avc1.4D401F"', 'video/webm; codecs="vp9"']);
    for (const file of [...clip.files, clip.still]) {
      const served = await request.get(`${WEB_ORIGIN}${file.url}`);
      expect(served.ok(), file.url).toBe(true);
      expect(served.headers()['content-type'], file.url).toContain(file.type.split(';')[0]!);
      const body = await served.body();
      expect(body.length, `${file.url}: the bytes clips.json says`).toBe(file.bytes);
      expect(body.length, `${file.url} within the budget`).toBeLessThanOrEqual(manifest.budgetBytes);
    }
    test.info().annotations.push({ type: `clip-${clip.id}`, description: `${clip.files.map((f) => `${f.url.split('.').pop()} ${Math.round(f.bytes / 1024)} KB`).join(', ')}; window ${clip.window.from}-${clip.window.to} s; liveliness ${clip.liveliness}` });
  }
});
