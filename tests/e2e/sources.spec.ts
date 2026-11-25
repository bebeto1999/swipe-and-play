import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Frame, type Locator, type Page } from '@playwright/test';
import { swipe, tap } from './helpers/gestures';
import { tapToPlay } from './helpers/card';
import { handOrder } from './helpers/order';
import { skipWelcome } from './helpers/welcome';
import { GAMES_ORIGIN } from './playwright.config';

// Three ways a game enters the feed (step 21, `eng3way`), on a phone. The catalog holds one
// third-party build beside the engine games: `pop-parade`, a `submitted` HTML5 game on the game origin
// (`apps/games/public/builds/pop-parade/`, on the SDK since step 40). The proofs play it in the feed and
// on the grid exactly like an engine game (the card, Play, a score through the bridge, the result
// sticker, the same events stamped the same way, `template: 'html5'`) and check each frame's sandbox
// by source: the engine player keeps the game origin (`allow-scripts allow-same-origin`), a build
// never does (`allow-scripts` alone: its document's origin is opaque, `'null'`). Nothing waits on the
// game's pacing beyond its own end: the build ends on its own about five seconds into a run. Step 22:
// the build's preview is its clip recorded from real play (like every catalog game's), its frame held
// until Play; the first play frame (`first-frame` through the opaque bridge) reveals the game.

type Entry = { id: string; title: string; template: string; source?: string; build?: string; handleMode?: boolean };
type SeenEvent = { name: string; game?: string; template?: string; data: Record<string, unknown> };
type Hook = { recent(): SeenEvent[] };

const READY_BUDGET_MS = 10_000;
const ENGINE_SANDBOX = 'allow-scripts allow-same-origin';
const THIRD_PARTY_SANDBOX = 'allow-scripts';
const CATALOG = path.resolve(__dirname, '../../apps/web/public/catalog/index.json');
const games = (JSON.parse(readFileSync(CATALOG, 'utf8')) as { games: Entry[] }).games;
const at = games.findIndex((g) => g.source === 'submitted' || g.source === 'licensed');
const build = games[at];
if (!build?.build) throw new Error('the catalog has no third-party build');
if (at < 3) throw new Error('the build must stay outside hand-order positions 0 to 2 (the frame census proofs)');
const next = games[at + 1];
if (!next || next.source) throw new Error('the proofs expect an engine game after the build (the warm card)');
const BUILD_URL = `${GAMES_ORIGIN}${build.build}`;

const tracked = (page: Page) => page.evaluate(() => (window as unknown as { __sapEvents?: Hook }).__sapEvents?.recent() ?? []);
const of = async (page: Page, name: string) => (await tracked(page)).filter((e) => e.name === name && e.game === build.id);

/** Nothing flushes on its own: every event stays readable through the hook. */
async function holdEvents(page: Page) {
  await page.addInitScript(() => {
    (window as unknown as { __sapEventsHold?: boolean }).__sapEventsHold = true;
  });
}

async function centreOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('no box');
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}

/** Every game frame on the page with its sandbox attribute, its URL and the origin its document runs with. */
async function frames(page: Page) {
  const iframes = await page.locator('iframe').all();
  return Promise.all(
    iframes.map(async (iframe) => {
      const frame = (await (await iframe.elementHandle())?.contentFrame()) as Frame | null;
      return {
        sandbox: await iframe.getAttribute('sandbox'),
        src: (await iframe.getAttribute('src')) ?? '',
        origin: frame ? await frame.evaluate(() => self.origin) : null,
        storage: frame ? await frame.evaluate(() => {
          try {
            return typeof window.localStorage.length === 'number' ? 'yes' : 'no';
          } catch {
            return 'blocked';
          }
        }) : null,
      };
    }),
  );
}

/** Plays the open card's run: its clip, a tap on its screen (v2.0 step 10+: no Play pill), a tap on the game (a pop through the opaque bridge), the result sticker. */
async function playThrough(page: Page, card: Locator) {
  await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
  await expect(card).toHaveAttribute('data-preview', 'clip');
  await expect(card).toHaveAttribute('data-clip', 'playing');
  await expect(card.getByTestId('game-host'), 'the build waits behind its clip, told nothing').toHaveAttribute('data-held', 'true');
  await expect(card).not.toHaveAttribute('data-revealed', 'true');
  await tapToPlay(page, card);
  await expect(card).toHaveAttribute('data-phase', 'playing');
  await expect(card, 'the build drew its first play frame (first-frame came through the bridge)').toHaveAttribute('data-revealed', 'true', { timeout: READY_BUDGET_MS });
  await expect.poll(async () => (await of(page, 'play-start')).length).toBe(1);
  // A balloon is always in the pop zone at the start of a run: a tap on the game pops it.
  await tap(page, await centreOf(card.getByTestId('game-host')));
  await expect(card.getByTestId('score'), 'the live score tag, fed by sap:score').toHaveText('1');
  const sticker = card.getByTestId('over');
  await expect(sticker, 'the game ends on its own; the card shows the result').toBeVisible({ timeout: 20_000 });
  await expect(sticker.locator('.card__figure')).toHaveText('1');
  await expect(sticker).toContainText(/points in [\d.]+ s/);
}

/** The run's events: the same names, data and stamps an engine game's run gets. */
async function expectRunEvents(page: Page) {
  await expect.poll(async () => (await of(page, 'play-exit')).length, 'one exit for the run').toBe(1);
  const exit = (await of(page, 'play-exit'))[0];
  expect(exit?.data).toMatchObject({ reason: 'over', score: 1 });
  await expect.poll(async () => (await of(page, 'score')).map((e) => e.data)).toEqual([{ score: 1 }]);
  for (const name of ['impression', 'play-start', 'score', 'play-exit']) {
    const events = await of(page, name);
    expect(events.length, name).toBeGreaterThan(0);
    for (const event of events) expect(event.template, `${name} is stamped like any game`).toBe('html5');
  }
}

test.beforeEach(async ({ page }) => {
  await handOrder(page); // the catalog's hand order: the build sits at its place in it
  await skipWelcome(page);
  await holdEvents(page);
});

test('the feed plays a submitted build like an engine game: preview, Play, a score, the result sticker, the same events; each frame sandboxed by its source', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto(`/?g=${build.id}`);
  const card = page.locator('[data-testid="game-card"][data-active="true"]');
  await expect(card.getByRole('heading', { level: 2 })).toHaveText(build.title);
  await expect(page.getByTestId('feed')).toHaveAttribute('data-active-index', String(at));
  const host = card.getByTestId('game-host');
  await expect(host).toHaveAttribute('data-source', 'submitted');
  await expect(host).toHaveAttribute('data-state', 'ready', { timeout: READY_BUDGET_MS });
  await expect(card).toHaveAttribute('data-preview', 'clip');

  // Two frames: the active build and the warm next card, an engine game, each with its own sandbox.
  await expect(page.locator('iframe')).toHaveCount(2);
  await expect.poll(async () => (await frames(page)).every((f) => f.origin !== null)).toBe(true);
  const seen = await frames(page);
  const third = seen.find((f) => f.src === BUILD_URL);
  const engine = seen.find((f) => f.src.startsWith(`${GAMES_ORIGIN}/play/`));
  expect(third, 'the build’s own page on the game origin').toMatchObject({ sandbox: THIRD_PARTY_SANDBOX, origin: 'null', storage: 'blocked' });
  expect(engine, 'the engine player keeps the game origin').toMatchObject({ sandbox: ENGINE_SANDBOX, origin: GAMES_ORIGIN, storage: 'yes' });
  expect(third?.sandbox).not.toContain('allow-same-origin');
  await expect(page.locator(`[data-testid="game-host"][data-source="engine"]`), 'the warm next card is an engine game').toHaveAttribute('data-held', 'true');

  await expect.poll(async () => (await of(page, 'impression')).map((e) => e.data.position)).toEqual([at]);
  await playThrough(page, card);
  await expectRunEvents(page);
  await expect.poll(async () => (await of(page, 'preview-watch')).map((e) => e.data)).toEqual([expect.objectContaining({ kind: 'clip', ended: 'play' })]);

  // A swipe on from the result (v2.0 step 10+: no Next) pages on to the engine game, which plays in its own (engine) sandbox.
  const feedBox = await page.getByTestId('feed').boundingBox();
  if (!feedBox) throw new Error('the feed has no box');
  await swipe(page, 'up', { from: { x: Math.round(feedBox.x + feedBox.width / 2), y: Math.round(feedBox.y + feedBox.height * 0.65) }, distance: Math.round(feedBox.height * 0.6), steps: 16, durationMs: 240 });
  const following = page.locator('[data-testid="game-card"][data-active="true"]');
  await expect(following.getByRole('heading', { level: 2 })).toHaveText(next.title);
  await expect(following.getByTestId('game-host')).toHaveAttribute('data-source', 'engine');
  await expect(following.locator('iframe')).toHaveAttribute('sandbox', ENGINE_SANDBOX);
});

test('the grid opens the build in the same card and plays it the same way, one frame at a time', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/?variant=grid');
  await expect(page.getByTestId('grid')).toBeVisible();
  const tile = page.getByTestId('grid').getByTestId('tile').nth(at);
  await expect(tile).toContainText(build.title);
  await expect(tile.locator('img.tile__poster'), 'the build’s poster, like every tile').toHaveCount(1);
  await tile.scrollIntoViewIfNeeded();
  await tap(page, await centreOf(tile));
  const player = page.getByTestId('grid-player');
  await expect(player).toBeVisible();
  await expect(page.locator('iframe'), 'one game at a time').toHaveCount(1);
  await expect(page.locator('iframe')).toHaveAttribute('sandbox', THIRD_PARTY_SANDBOX);
  await expect(page.locator('iframe')).toHaveAttribute('src', BUILD_URL);

  await playThrough(page, player.getByTestId('game-card'));
  await expectRunEvents(page);

  await tap(page, await centreOf(player.getByRole('button', { name: 'Back to the grid' })));
  await expect(player).toHaveCount(0);
  await expect(page.locator('iframe')).toHaveCount(0);
});

test('the build page alone: it says ready, waits for its mode, previews without scoring and plays to its end', async ({ page }) => {
  await page.addInitScript(() => {
    const seen: Array<{ type: string }> = [];
    (window as unknown as { __srcMessages: typeof seen }).__srcMessages = seen;
    window.addEventListener('message', (event) => {
      const data = event.data as { type?: unknown };
      if (typeof data?.type === 'string' && data.type.startsWith('sap:')) seen.push(event.data as { type: string });
    });
  });
  const messages = () => page.evaluate(() => (window as unknown as { __srcMessages: Array<{ type: string; name?: string; needsVerticalInput?: boolean }> }).__srcMessages);
  await page.goto(BUILD_URL);
  await expect(page.locator('body')).toHaveAttribute('data-state', 'ready');
  await expect.poll(messages).toEqual([{ type: 'sap:ready', needsVerticalInput: false }]);
  await page.waitForTimeout(300);
  await expect(page.locator('body'), 'no mode, no run').toHaveAttribute('data-state', 'ready');

  await page.goto(`${BUILD_URL}?mode=preview`);
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  await expect.poll(async () => (await messages()).some((m) => m.name === 'first-frame')).toBe(true);
  await page.waitForTimeout(6_000);
  await expect(page.locator('body'), 'a preview loops: it never ends').toHaveAttribute('data-state', 'playing');
  expect((await messages()).filter((m) => m.type === 'sap:score' || m.type === 'sap:over')).toEqual([]);

  await page.goto(`${BUILD_URL}?mode=play`);
  await expect(page.locator('body')).toHaveAttribute('data-state', 'over', { timeout: 15_000 });
  const over = (await messages()).find((m) => m.type === 'sap:over') as { score?: number; seconds?: number } | undefined;
  expect(over).toMatchObject({ score: 0, seconds: expect.any(Number) });
});
