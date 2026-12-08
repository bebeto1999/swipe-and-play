import { expect, test, type Page } from '@playwright/test';
import { CATALOG_PATH, buildUrl, catalog, catalogGame, type CatalogEntry } from './helpers/games';
import { GAMES_ORIGIN, WEB_ORIGIN } from './playwright.config';

// The catalog, end to end: the index and every game's entry JSON are served by the feed origin with CORS, and every
// game's build page on the game origin loads, says `sap:ready` through the SDK and starts a run when its page asks
// for one (`?mode=play`). The merge with mMiner (2026-12-08): every catalog game is a third-party build (Pop Parade,
// Meldrop and the mMiner example games); the engine player (`/play/`), its templates and its asset lists went with
// the engine. A build owes the SDK's messages, not our pages' `body[data-state]` (Pop Parade, our own reference build,
// sets it; a developer's build need not), so nothing here depends on a game's pacing.

type Seen = { type: string; at: number; [key: string]: unknown };
declare global {
  interface Window {
    __sap: Seen[];
  }
}

/** The heavy 3D builds (several MB of models: Cliff Dash, Rail Rush, Kart Clash) need more than the default wait under the parallel suite. */
const BUILD_READY_BUDGET_MS = 20_000;
const gameUrl = (entry: CatalogEntry) => `${WEB_ORIGIN}${entry.url}`;
/** A build's own page; it takes `mode` when opened on its own (the SDK starts that mode by itself). */
const playUrl = (entry: CatalogEntry, mode: 'play' | 'preview' = 'play') => `${buildUrl(entry)}?mode=${mode}`;

async function record(page: Page) {
  await page.addInitScript(() => {
    window.__sap = [];
    window.addEventListener('message', (event) => {
      const data = event.data as { type?: unknown };
      if (typeof data?.type === 'string' && data.type.startsWith('sap:')) {
        window.__sap.push({ ...(event.data as Record<string, unknown>), type: data.type, at: performance.now() });
      }
    });
  });
}

test('the catalog index is served by the feed origin with CORS and names 12 or more games, every one a build on the game origin', async ({ request }) => {
  const response = await request.get(`${WEB_ORIGIN}/catalog/index.json`, { headers: { Origin: GAMES_ORIGIN } });
  expect(response.ok()).toBe(true);
  expect(response.headers()['access-control-allow-origin']).toBe('*');
  const body = (await response.json()) as { games: CatalogEntry[] };
  expect(body.games.map((g) => g.id).sort()).toEqual(catalog.map((g) => g.id).sort());
  expect(body.games.length).toBeGreaterThanOrEqual(12);
  // The merge with mMiner: no engine templates any more; every game is a third-party build with its page at /builds/<id>/.
  for (const game of body.games) {
    expect(game.source, game.id).toBe('submitted');
    expect(game.template, game.id).toBe('html5');
    expect(game.build, game.id).toBe(`/builds/${game.id}/`);
  }
  test.info().annotations.push({ type: 'catalog-index', description: CATALOG_PATH });
});

for (const entry of catalog) {
  test(`${entry.id} (${entry.template}) loads from the feed origin and plays`, async ({ page, request }) => {
    // A heavy build keeps the headless renderer so busy under the parallel suite that each evaluate takes seconds
    // (Rail Rush, 2026-12-08: ready at 13 s, then 30 s gone on reading it back): the ready budget stands, the test's grows.
    test.setTimeout(60_000);
    await record(page);
    const started = Date.now();
    await page.goto(playUrl(entry));
    await expect.poll(() => page.evaluate(() => window.__sap.some((m) => m.type === 'sap:ready')), { message: `${entry.id} sends sap:ready`, timeout: BUILD_READY_BUDGET_MS }).toBe(true);
    const seen = await page.evaluate(() => window.__sap);
    const ready = seen.find((m) => m.type === 'sap:ready');
    expect(ready, `${entry.id} sends sap:ready`).toBeDefined();
    // A build that needs vertical swipes says so on ready, and its catalog entry declares handle mode (step 13).
    const declared = (await (await request.get(gameUrl(entry), { headers: { Origin: GAMES_ORIGIN } })).json()) as { handleMode?: boolean };
    expect(ready?.needsVerticalInput).toBe(declared.handleMode === true);
    test.info().annotations.push({ type: `time-to-ready-ms-${entry.id}`, description: String(Math.round(ready?.at ?? -1)) });
    test.info().annotations.push({ type: `time-to-playing-ms-${entry.id}`, description: String(Date.now() - started) });
    // A third-party build (step 21): its own page, its own title (the developer's <title>, which names the game; Meldrop's
    // adds its tagline).
    await expect(page).toHaveTitle(new RegExp(`^${entry.title.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
  });
}

test('a catalog game previews itself on its own page without scoring or ending', async ({ page }) => {
  const entry = catalogGame('runner');
  await record(page);
  await page.goto(playUrl(entry, 'preview'));
  await expect.poll(() => page.evaluate(() => window.__sap.some((m) => m.type === 'sap:event' && m.name === 'first-frame')), { timeout: BUILD_READY_BUDGET_MS }).toBe(true);
  const start = await page.evaluate(() => window.__sap.length);
  await page.waitForTimeout(2000);
  const after = (await page.evaluate(() => window.__sap)).slice(start);
  expect(after.filter((m) => m.type === 'sap:over' || m.type === 'sap:score'), 'a preview never scores and never ends').toHaveLength(0);
});

test('every catalog game has a clip recorded from real play, within budget, served with its type: MP4 and WebM, and its still (step 22)', async ({ request }) => {
  type ClipFile = { type: string; url: string; bytes: number };
  type Clip = { id: string; files: ClipFile[]; still: ClipFile; seconds: number; window: { from: number; to: number }; liveliness: number; from: string };
  const response = await request.get(`${WEB_ORIGIN}/catalog/clips.json`);
  expect(response.ok()).toBe(true);
  const manifest = (await response.json()) as { version: number; budgetBytes: number; clips: Clip[] };
  expect(manifest.budgetBytes).toBe(600 * 1024);
  expect(manifest.clips.map((c) => c.id), 'one clip per game, in hand order').toEqual(catalog.map((g) => g.id));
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
