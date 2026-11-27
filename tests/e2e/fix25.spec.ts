import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Frame, type Locator, type Page, type Route } from '@playwright/test';
import { convertGame } from '@sap/deck/convert';
import { validateDeckForPlay } from '@sap/deck';
import { verifyRun } from '@sap/runtime/verify';
import { tap } from './helpers/gestures';
import { tapToPlay } from './helpers/card';
import { livePreviews } from './helpers/clips';
import { skipWelcome } from './helpers/welcome';
import { GAMES_ORIGIN } from './playwright.config';

// The fix after v2.0 step 25: in the feed card the game draws no game-over paper of its own. The card frames the player page
// with `host=card`; the runtime then draws only its dim at game over and hands the paper's words (the game's own win, step 21's
// progress news) to the card, whose result sticker is the one verdict on the screen ("You did it!" only when the record falls,
// as the box says). The proof reads the frame's own flags (`body[data-host=card]`, `__sapRuntime()` `hostResult` and
// `overPapers`: the frames that drew the paper, 0 in the card) and the sticker's lines. The dev play page keeps its paper.
// Candy Limbo (records.spec's and result-v2.spec's game) ends on its own in about three seconds at 38 points on the v2 runtime.
// `FIX25_SHOTS=<dir>` saves the screens (`fix25-*`).

const READY_MS = 20_000;
const OVER_MS = 25_000;
const GAME = 'candy-limbo';
const shots = process.env.FIX25_SHOTS;
const shot = async (page: Page, name: string) => {
  if (!shots) return;
  // The player page's debug status word (`#status`, shown with `debug=1`, which the proof needs) is not the app's: hidden for the screen.
  for (const frame of page.frames()) await frame.evaluate(() => document.querySelector<HTMLElement>('#status')?.style.setProperty('visibility', 'hidden')).catch(() => undefined);
  await page.screenshot({ path: `${shots}/${name}.png` });
};
const CATALOG = path.resolve(__dirname, '../../apps/web/public/catalog');
const definition = JSON.parse(readFileSync(path.join(CATALOG, `${GAME}.json`), 'utf8')) as unknown;
const coinLevels = readFileSync(path.resolve(__dirname, '../../packages/deck/fixtures/progress/coin-levels.json'), 'utf8');

type Row = { game: string; score: number | null; holder: { handle: string | null; house: boolean } | null; mine: boolean };
type Rank = { players: number; beaten: number; ladder: { top10: number | null; top3: number | null; record: number | null } };
const UNDER_SAM: Rank = { players: 25, beaten: 21, ladder: { top10: 980, top3: 1200, record: 1300 } };
const OVER_30: Rank = { players: 25, beaten: 0, ladder: { top10: 12, top3: 24, record: 30 } };
const SAM_1300: Row = { game: GAME, score: 1300, holder: { handle: 'sam', house: false }, mine: false };

async function setUp(page: Page, records: Row[], options: { account?: boolean; rank?: Rank | null } = {}) {
  await skipWelcome(page);
  // The deck media step: the catalog decks now have recorded clips; these proofs are about a run's end, written against the
  // live preview (a deck stubbed to be won at once ends before a held frame's first play frame shows "playing").
  await livePreviews(page);
  await page.addInitScript(
    ({ rows, account, rank }) => {
      if (location.port !== '5173') return;
      const w = window as unknown as Record<string, unknown>;
      const at = '2026-11-27T10:00:00.000Z';
      localStorage.setItem('sap:guest', JSON.stringify({ id: 'e2e-guest-fix25', createdAt: at }));
      if (account) {
        localStorage.setItem('sap:account', JSON.stringify({ id: 'e2e-fix25-account', createdAt: at, upgradedAt: at, formerGuestId: 'e2e-guest-fix25', name: 'Robin', band: 'adult', handle: 'robin_r', avatar: 'star-pink' }));
        w.__sapRecordToken = 'e2e-record-token';
      }
      w.__sapRecords = { records: async (ids: string[]) => new Map((rows as Row[]).filter((r) => ids.includes(r.game)).map((r) => [r.game, r])) };
      w.__sapSocial = {
        creatorPage: async () => null,
        counts: async () => new Map(),
        scoreRank: async () => rank,
        creatorGames: async () => [],
        checkHandle: async () => null,
        setIdentity: async (handle: string, avatar: string) => ({ ok: true, handle, avatar }),
        myIdentity: async () => null,
      };
    },
    { rows: records, account: options.account === true, rank: options.rank === undefined ? UNDER_SAM : options.rank },
  );
}

/** The records function, answered by the server's own replay of the frame's recording (result-v2.spec's). */
async function routeClaims(page: Page) {
  const claims: Array<{ score: number; verified: boolean }> = [];
  await page.route('**/api/records', async (route: Route) => {
    const body = route.request().postDataJSON() as { game: string; score: number; run: unknown };
    const converted = convertGame(definition, { play: true });
    if (!converted.ok) throw new Error('the game did not convert');
    const deck = validateDeckForPlay(converted.deck);
    if (!deck.ok) throw new Error('the converted deck did not check');
    const check = verifyRun(deck.deck, body.run, body.score);
    claims.push({ score: body.score, verified: check.ok });
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(check.ok ? { verdict: 'record', record: { game: body.game, score: check.score, handle: 'robin_r', house: false, mine: true } } : { verdict: 'refused', reason: check.problem }),
    });
  });
  return claims;
}

const activeCard = (page: Page) => page.locator('[data-active="true"] [data-testid="game-card"]');
async function openCard(page: Page, id: string, query = '&catalog=v2') {
  await page.goto(`/?g=${id}&variant=swipe&debug=1${query}`);
  await expect(page.locator('li[data-active="true"]')).toHaveAttribute('data-game', id, { timeout: READY_MS });
  const card = activeCard(page);
  await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_MS * 2 });
  return card;
}
async function playToResult(page: Page, card: Locator) {
  await tapToPlay(page, card);
  await expect(card).toHaveAttribute('data-phase', 'playing', { timeout: READY_MS });
  await expect(card.getByTestId('over')).toBeVisible({ timeout: OVER_MS });
}
/** The card's game frame (the player page on the game origin). */
async function gameFrame(card: Locator): Promise<Frame> {
  const handle = await card.locator('iframe').first().elementHandle();
  const frame = await handle?.contentFrame();
  if (!frame) throw new Error('the card has no game frame');
  return frame;
}
type Snapshot = Record<string, number | boolean | string>;
const runtimeOf = (frame: Frame) => frame.evaluate(() => (window as unknown as { __sapRuntime?: () => Snapshot }).__sapRuntime?.() ?? null);

/** The card's game drew no paper: it knows its host is the card, and not one frame drew the over paper. */
async function noPaperDrawn(card: Locator) {
  const frame = await gameFrame(card);
  expect(new URL(frame.url()).searchParams.get('host')).toBe('card');
  await expect(frame.locator('body')).toHaveAttribute('data-host', 'card');
  await expect(frame.locator('body')).toHaveAttribute('data-state', 'over');
  const snap = await runtimeOf(frame);
  expect(snap).toMatchObject({ hostResult: true, overPapers: 0, playerState: 'over' });
}
/** A tap on the game's picture a quarter of the way down, clear of the stickers, the pill, the rail and the result: plays again. */
async function playAgain(page: Page, card: Locator) {
  await expect(card.getByTestId('card-tap')).toHaveAttribute('data-armed', 'true');
  const b = await card.boundingBox();
  if (!b) throw new Error('no box');
  await tap(page, { x: Math.round(b.x + b.width * 0.4), y: Math.round(b.y + b.height * 0.25) });
}
const newsLines = (card: Locator) => card.locator('[data-testid="over-news"] li').allTextContents();

test.use({ viewport: { width: 375, height: 812 } });

test('the record falls: the sticker alone says "You did it!"; the game drew no "Game over" paper under it', async ({ page }) => {
  test.setTimeout(120_000);
  const claims = await routeClaims(page);
  await setUp(page, [{ ...SAM_1300, score: 30 }], { account: true, rank: OVER_30 });
  const card = await openCard(page, GAME);
  await playToResult(page, card);
  await expect.poll(() => claims.length, { timeout: 10_000 }).toBe(1);
  await expect(card.getByTestId('result-title')).toHaveText('You did it!');
  await expect(card.getByTestId('new-record')).toHaveText('New record');
  await noPaperDrawn(card);
  await page.waitForTimeout(400);
  await shot(page, 'fix25-record-falls');
});

test('the record stands: "Game over" once, on the sticker; the game drew only its dim', async ({ page }) => {
  test.setTimeout(120_000);
  await setUp(page, [SAM_1300]);
  const card = await openCard(page, GAME);
  await playToResult(page, card);
  await expect(card.getByTestId('result-title')).toHaveText('Game over');
  await expect(card.locator('[data-testid="record-result"] .card__record-line').first()).toHaveText('Next rung: top 10 at 980.');
  await noPaperDrawn(card);
  // Tap to play again is unchanged: the next run's over draws no paper either.
  await playAgain(page, card);
  await expect(card).toHaveAttribute('data-phase', 'playing', { timeout: READY_MS });
  await expect(card.getByTestId('over')).toBeVisible({ timeout: OVER_MS });
  await noPaperDrawn(card);
  await page.waitForTimeout(400);
  await shot(page, 'fix25-record-stands');
});

test('the progress news moves to the sticker: what the run unlocked and the level next time, then the best that stands', async ({ page }) => {
  test.setTimeout(150_000);
  await setUp(page, [], { rank: null });
  // A deck with the progression stickers (step 21's test deck: card one won at once, card two lost idle) in a catalog deck's
  // place, under its own title on the card.
  await page.route('**/catalog/v2/moon-putt.json', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: coinLevels }));
  await page.route('**/catalog/v2/index.json', async (route) => {
    const response = await route.fetch();
    const index = (await response.json()) as { games?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>;
    const games = Array.isArray(index) ? index : (index.games ?? []);
    for (const g of games) if (g.id === 'moon-putt') g.title = 'Coin Steps';
    await route.fulfill({ response, json: index });
  });
  const card = await openCard(page, 'moon-putt');
  await playToResult(page, card);
  await expect(card.getByTestId('result-title')).toHaveText('Game over');
  await expect.poll(() => newsLines(card)).toEqual(['You unlocked the star and the gem!', 'Next time: level 2']);
  await noPaperDrawn(card);
  await page.waitForTimeout(400);
  await shot(page, 'fix25-progress-news');
  // The next run starts on level 2 and is lost there: the best kept now stands.
  await playAgain(page, card);
  await expect(card).toHaveAttribute('data-phase', 'playing', { timeout: READY_MS });
  await expect(card.getByTestId('over')).toBeVisible({ timeout: OVER_MS });
  await expect.poll(() => newsLines(card)).toEqual(['Your best: 1', 'Next time: level 2']);
  await noPaperDrawn(card);
  await page.waitForTimeout(400);
  await shot(page, 'fix25-progress-best');
});

/** The fix after step 27: the game's own win, a one-card deck won at once (step 21's first step alone, no progression). */
const wonAtOnce = (() => {
  const deck = JSON.parse(coinLevels) as { cards: unknown[]; progress?: unknown };
  const { progress: _progress, ...rest } = deck;
  return JSON.stringify({ ...rest, cards: deck.cards.slice(0, 1) });
})();

test('the fix after step 27: a game won with no record falling says "You finished it!" as the head, in plain ink, with no New record', async ({ page }) => {
  test.setTimeout(120_000);
  await setUp(page, [], { rank: null });
  await page.route('**/catalog/v2/moon-putt.json', (route) => route.fulfill({ status: 200, contentType: 'application/json', body: wonAtOnce }));
  await page.route('**/catalog/v2/index.json', async (route) => {
    const response = await route.fetch();
    const index = (await response.json()) as { games?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>;
    const games = Array.isArray(index) ? index : (index.games ?? []);
    for (const g of games) if (g.id === 'moon-putt') g.title = 'Coin Step';
    await route.fulfill({ response, json: index });
  });
  const card = await openCard(page, 'moon-putt');
  await playToResult(page, card);
  const title = card.getByTestId('result-title');
  await expect(title).toHaveText('You finished it!');
  await expect(title).toHaveAttribute('data-won', 'true');
  await expect(title).not.toHaveAttribute('data-win', 'true');
  await expect(card.getByTestId('new-record')).toHaveCount(0);
  // Plain ink: not the record's win green, not pink.
  const [colour, ink] = await title.evaluate((el) => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--color-ink)';
    el.appendChild(probe);
    const i = getComputedStyle(probe).color;
    probe.remove();
    return [getComputedStyle(el).color, i];
  });
  expect(colour).toBe(ink);
  await expect(card.getByTestId('over-news')).toHaveCount(0);
  await noPaperDrawn(card);
  await page.waitForTimeout(400);
  await shot(page, 'fix27-you-finished-it');
});

test('a v1 game in the feed (the v2 switch off): the card is its host too, and the result sticker shows', async ({ page }) => {
  test.setTimeout(120_000);
  await setUp(page, []);
  const card = await openCard(page, GAME, '');
  await playToResult(page, card);
  const frame = await gameFrame(card);
  await expect(frame.locator('body')).toHaveAttribute('data-runtime', 'v1');
  await expect(frame.locator('body')).toHaveAttribute('data-host', 'card');
  await expect(card.getByTestId('result-title')).toHaveText('Game over');
});

test('the dev play page (no card) keeps its paper', async ({ page }) => {
  await page.goto(`${GAMES_ORIGIN}/play/?game=${encodeURIComponent('/dev/decks/beat-tap.json')}&mode=play&debug=1`);
  await expect(page.locator('body')).toHaveAttribute('data-state', 'over', { timeout: 20_000 });
  expect(await page.locator('body').getAttribute('data-host')).toBeNull();
  await expect.poll(async () => Number((await page.evaluate(() => (window as unknown as { __sapRuntime: () => Snapshot }).__sapRuntime())).overPapers)).toBeGreaterThan(0);
});
