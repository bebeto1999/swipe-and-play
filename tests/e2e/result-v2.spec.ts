import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Locator, type Page, type Route } from '@playwright/test';
import { convertGame } from '@sap/deck/convert';
import { validateDeckForPlay } from '@sap/deck';
import { verifyRun } from '@sap/runtime/verify';
import { tap } from './helpers/gestures';
import { doubleTap, tapToPlay } from './helpers/card';
import { skipWelcome } from './helpers/welcome';

// v2.0 step 25 (`myfrh3b`), the result sticker v2 on a 375px phone, the box's two states. The record STANDS: "Game over", the
// score as the one figure, "New best" only for the player's own best, "Next rung: top 10 at 980." then "@sam’s 1,300 still
// stands." and the holder's tappable tag. The record is BEATEN: "You did it!" in the engine's win green with "New record",
// "You beat @sam’s 30.", the tag "Best · you · 38". "Remix this" under Challenge a friend opens step 22's door into Studio
// (behind the catalog gate, `?catalog=v2`), dimmed with its reason on a game whose maker said no. Tap to play again, the
// double-tap like and the swipe on are unchanged; no Play again or Next on screen. Candy Limbo, untouched, ends in about
// three seconds at 38 points on the v2 runtime (records.spec's game); the record reads are the dev stand-in
// `window.__sapRecords`, a claim is answered by a route that REPLAYS the frame's recording with the server's own code. With
// `STEP25_SHOTS=<dir>` the screens are saved (`step25-*`).

const READY_MS = 20_000;
const OVER_MS = 25_000;
const GAME = 'candy-limbo';
const shots = process.env.STEP25_SHOTS;
const shot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
};
const CATALOG = path.resolve(__dirname, '../../apps/web/public/catalog');
const CATALOG_V2 = path.resolve(__dirname, '../../apps/web/catalog-v2');
const definition = JSON.parse(readFileSync(path.join(CATALOG, `${GAME}.json`), 'utf8')) as unknown;
const glow = JSON.parse(readFileSync(path.join(CATALOG_V2, 'glow-road.json'), 'utf8')) as Record<string, unknown>;

/** A published Studio game whose maker said no remix (`creator_games`' shape: its definition, the server's name). */
const NORA = {
  id: 's-nora000001',
  template: 'deck-run',
  category: 'runner',
  title: 'Nora’s Night Walk',
  creator: 'nora_n',
  creator_handle: 'nora_n',
  avatar: 'leaf-lime',
  moods: ['chill'],
  length: 'short',
  definition: { ...glow, id: 's-nora000001', title: 'Nora’s Night Walk', creator: 'nora_n', noRemix: true },
};

type Rank = { players: number; beaten: number; ladder: { top10: number | null; top3: number | null; record: number | null } };
/** A run of 38 under sam's 1,300 (most of 25 players beat it; the rungs under the record). */
const UNDER_SAM: Rank = { players: 25, beaten: 21, ladder: { top10: 980, top3: 1200, record: 1300 } };
/** A run of 38 over a record of 30. */
const OVER_30: Rank = { players: 25, beaten: 0, ladder: { top10: 12, top3: 24, record: 30 } };
type Row = { game: string; score: number | null; holder: { handle: string | null; house: boolean } | null; mine: boolean };
const SAM_1300: Row = { game: GAME, score: 1300, holder: { handle: 'sam', house: false }, mine: false };

const GUEST_ID = 'e2e-guest-result';

/** The stand-in server; optionally an account, and a best already kept on this device (the guest's history). */
async function setUp(page: Page, records: Row[], options: { account?: boolean; rank?: Rank; best?: number } = {}) {
  await skipWelcome(page);
  await page.addInitScript(
    ({ rows, account, rank, best, guest, game, creatorRows }) => {
      const w = window as unknown as Record<string, unknown>;
      const at = '2026-11-27T10:00:00.000Z';
      localStorage.setItem('sap:guest', JSON.stringify({ id: guest, createdAt: at }));
      if (account) {
        localStorage.setItem('sap:account', JSON.stringify({ id: 'e2e-result-account', createdAt: at, upgradedAt: at, formerGuestId: guest, name: 'Robin', band: 'adult', handle: 'robin_r', avatar: 'star-pink' }));
        w.__sapRecordToken = 'e2e-record-token';
      }
      if (best !== null && !localStorage.getItem(`sap:history:${guest}`)) {
        const then = Date.parse(at) - 86_400_000;
        localStorage.setItem(`sap:history:${guest}`, JSON.stringify({ v: 1, games: { [game]: { first: then, last: then, plays: 1, seconds: 3, best: { score: best, at: then }, scored: true } } }));
      }
      w.__sapRecords = { records: async (ids: string[]) => new Map((rows as Row[]).filter((r) => ids.includes(r.game)).map((r) => [r.game, r])) };
      w.__sapSocial = {
        creatorPage: async (handle: string) => (handle === 'sam' ? { handle: 'sam', name: 'sam', avatar: 'bolt-lime', house: false, games: [{ id: 'dune-dash', title: 'Dune Dash' }], plays: null, followers: null, following: false } : null),
        counts: async () => new Map(),
        scoreRank: async () => rank,
        creatorGames: async () => creatorRows,
        checkHandle: async () => null,
        setIdentity: async (handle: string, avatar: string) => ({ ok: true, handle, avatar }),
        myIdentity: async () => null,
      };
    },
    { rows: records, account: options.account === true, rank: options.rank ?? UNDER_SAM, best: options.best ?? null, guest: GUEST_ID, game: GAME, creatorRows: [NORA] },
  );
}

/** The records function, answered by the server's own replay of the frame's recording. */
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
const box = async (locator: Locator) => {
  const b = await locator.boundingBox();
  if (!b) throw new Error('no box');
  return b;
};
const centreOf = async (locator: Locator) => {
  const b = await box(locator);
  return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
};
const tapOn = async (page: Page, locator: Locator) => tap(page, await centreOf(locator));
const openCard = async (page: Page, id = GAME) => {
  await page.goto(`/?catalog=v2&g=${id}&variant=swipe`);
  await expect(page.locator('li[data-active="true"]')).toHaveAttribute('data-game', id, { timeout: READY_MS });
  const card = activeCard(page);
  // (A cold dev server compiles the player for the first frames: the first cards may load slowly.)
  await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_MS * 2 });
  return card;
};
/** Plays the card once to its result (a tap to play; Candy Limbo ends on its own). */
async function playToResult(page: Page, card: Locator) {
  await tapToPlay(page, card);
  await expect(card).toHaveAttribute('data-phase', 'playing', { timeout: READY_MS });
  await expect(card.getByTestId('over')).toBeVisible({ timeout: OVER_MS });
}
/** A spot on the game's picture a quarter of the way down, clear of the card's sticker, the creator pill, the rail and the result. */
async function upperSpot(card: Locator) {
  const b = await box(card);
  return { x: Math.round(b.x + b.width * 0.4), y: Math.round(b.y + b.height * 0.25) };
}
const overlap = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
const inset = (b: { x: number; y: number; width: number; height: number }, by = 4) => ({ x: b.x + by, y: b.y + by, width: b.width - 2 * by, height: b.height - 2 * by });

/** The result sticker lies wholly on screen, clear of the game's sticker, the creator pill and the rail; no sideways scroll. */
async function resultLaidOut(page: Page, card: Locator) {
  const view = page.viewportSize();
  if (!view) throw new Error('no viewport');
  const result = await box(card.getByTestId('over'));
  expect(result.x).toBeGreaterThanOrEqual(0);
  expect(result.y).toBeGreaterThanOrEqual(0);
  expect(result.x + result.width).toBeLessThanOrEqual(view.width);
  expect(result.y + result.height).toBeLessThanOrEqual(view.height);
  for (const [name, other] of [
    ['the game’s sticker', card.getByTestId('card-sticker')],
    ['the creator pill', card.getByTestId('card-creator')],
    ['the rail', card.locator('.card__rail')],
  ] as const) {
    const b = await other.boundingBox();
    if (b) expect(overlap(inset(result), inset(b)), `the result lies on ${name}`).toBe(false);
  }
  // Every pill on the sticker is whole inside it (nothing cut by its edge).
  const pills = card.locator('[data-testid="over"] .btn:not(.card__quiet), [data-testid="over"] .record-tag__tag');
  for (let i = 0; i < (await pills.count()); i += 1) {
    const b = await pills.nth(i).boundingBox();
    if (!b) continue;
    expect(b.x + 2).toBeGreaterThanOrEqual(result.x);
    expect(b.x + b.width - 2).toBeLessThanOrEqual(result.x + result.width);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}
/** The lines of the record under the score, in order. */
const recordLines = (card: Locator) => card.locator('[data-testid="record-result"] .card__record-line').allTextContents();
/** No Play again or Next on screen: the keyboard's quiet pair is out of sight (a 1px clip) until focused. */
async function noEndButtons(card: Locator) {
  for (const name of ['Play again', 'Next']) {
    const button = card.locator('[data-testid="over"]').getByRole('button', { name, exact: true });
    if ((await button.count()) === 0) continue;
    expect((await box(button)).width, `${name} is not on screen`).toBeLessThan(2);
  }
}

test.use({ viewport: { width: 375, height: 812 } });

test('the record stands, a guest: Game over, the score, the next rung and the record that stands, the holder’s tag; Remix this under Challenge a friend', async ({ page }) => {
  test.setTimeout(120_000);
  await setUp(page, [SAM_1300]);
  const card = await openCard(page);
  await expect(card.getByTestId('record-tag-button')).toHaveText('Best · @sam · 1,300');
  await playToResult(page, card);
  await expect(card.getByTestId('result-title')).toHaveText('Game over');
  await expect(card.getByTestId('result-title')).not.toHaveAttribute('data-win', 'true');
  await expect(card.getByTestId('record-result')).toHaveAttribute('data-outcome', 'stands');
  await expect.poll(() => recordLines(card)).toEqual(['Next rung: top 10 at 980.', '@sam’s 1,300 still stands.']);
  await expect(card.getByTestId('result-record-tag-button')).toHaveText('Best · @sam · 1,300');
  await expect(card.getByTestId('score-rank')).toHaveCount(0);
  await expect(card.getByTestId('new-best')).toHaveCount(0);
  await expect(card.getByTestId('new-record')).toHaveCount(0);
  await expect(card.getByTestId('challenge-send')).toHaveText('Challenge a friend');
  const remix = card.getByTestId('remix-this');
  await expect(remix).toHaveText('Remix this');
  await expect(remix).toHaveAttribute('data-remix', 'yes');
  const challengeBox = await box(card.getByTestId('challenge-send'));
  expect((await box(remix)).y, 'Remix this sits under Challenge a friend').toBeGreaterThan(challengeBox.y + challengeBox.height - 2);
  await noEndButtons(card);
  await resultLaidOut(page, card);
  await shot(page, 'step25-stands-guest');

  // The holder's tag on the result: its pills open under it (the holder's page, Beat 1,300), on the sticker.
  await tapOn(page, card.getByTestId('result-record-tag-button'));
  await expect(card.getByTestId('result-record-tag-menu')).toBeVisible();
  await expect(card.getByTestId('result-record-tag-holder')).toHaveText('@sam’s page');
  await expect(card.getByTestId('result-record-tag-arm')).toHaveText('Beat 1,300');
  await resultLaidOut(page, card);
  await shot(page, 'step25-stands-tag-open');
  await tapOn(page, card.getByTestId('result-record-tag-holder'));
  await expect(page.getByTestId('creator-page')).toHaveAttribute('data-handle', 'sam');
});

test('the record stands, an account: the same lines and tag; tap to play again is unchanged', async ({ page }) => {
  test.setTimeout(120_000);
  await setUp(page, [SAM_1300], { account: true });
  const card = await openCard(page);
  await playToResult(page, card);
  await expect(card.getByTestId('result-title')).toHaveText('Game over');
  await expect.poll(() => recordLines(card)).toEqual(['Next rung: top 10 at 980.', '@sam’s 1,300 still stands.']);
  await expect(card.getByTestId('result-record-tag-button')).toHaveText('Best · @sam · 1,300');
  await expect(card.getByTestId('remix-this')).toBeVisible();
  await noEndButtons(card);
  await resultLaidOut(page, card);
  await shot(page, 'step25-stands-account');
  // A tap on the screen (the sticker's words let it through) plays again.
  await expect(card.getByTestId('card-tap')).toHaveAttribute('data-armed', 'true');
  await tap(page, await upperSpot(card));
  await expect(card).toHaveAttribute('data-phase', 'playing', { timeout: READY_MS });
});

test('the record falls: You did it! in the win green with New record, You beat @sam’s 30, the tag Best · you; no leaderboard count', async ({ page }) => {
  test.setTimeout(120_000);
  const claims = await routeClaims(page);
  await setUp(page, [{ ...SAM_1300, score: 30 }], { account: true, rank: OVER_30 });
  const card = await openCard(page);
  await playToResult(page, card);
  await expect.poll(() => claims.length, { timeout: 10_000 }).toBe(1);
  expect(claims[0]?.verified).toBe(true);
  const title = card.getByTestId('result-title');
  await expect(title).toHaveText('You did it!');
  await expect(title).toHaveAttribute('data-win', 'true');
  // The engine's win green (the runtime's own "You did it!" colour, #2a6a1a: the token `--color-win`).
  const colour = await title.evaluate((el) => getComputedStyle(el).color);
  const token = await title.evaluate((el) => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--color-win)';
    el.appendChild(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  });
  expect(colour).toBe(token);
  await expect(card.getByTestId('new-record')).toHaveText('New record');
  await expect(card.getByTestId('new-best')).toHaveCount(0);
  await expect.poll(() => recordLines(card)).toEqual(['You beat @sam’s 30.']);
  await expect(card.getByTestId('result-record-tag-button')).toHaveText(`Best · you · ${claims[0]?.score}`);
  await page.waitForTimeout(400);
  await expect(card.getByTestId('score-rank')).toHaveCount(0);
  await expect(card.getByTestId('remix-this')).toBeVisible();
  await noEndButtons(card);
  await resultLaidOut(page, card);
  await shot(page, 'step25-falls');
});

test('the player’s own new best while the record stands: New best beside Game over, the rung and the record', async ({ page }) => {
  test.setTimeout(120_000);
  await setUp(page, [SAM_1300], { best: 10 });
  const card = await openCard(page);
  await playToResult(page, card);
  await expect(card.getByTestId('result-title')).toHaveText('Game over');
  await expect(card.getByTestId('new-best')).toHaveText('New best');
  await expect(card.getByTestId('new-record')).toHaveCount(0);
  await expect.poll(() => recordLines(card)).toEqual(['Next rung: top 10 at 980.', '@sam’s 1,300 still stands.']);
  await resultLaidOut(page, card);
  await shot(page, 'step25-new-best');
});

test('a game with no record (under 20 plays): the plain result, no record lines; Remix this still there', async ({ page }) => {
  test.setTimeout(120_000);
  await setUp(page, []);
  const card = await openCard(page);
  await playToResult(page, card);
  await expect(card.getByTestId('result-title')).toHaveText('Game over');
  await expect(card.getByTestId('record-result')).toHaveCount(0);
  await expect(card.getByTestId('remix-this')).toBeVisible();
  await resultLaidOut(page, card);
  await shot(page, 'step25-no-record');
});

test('Remix this opens Studio on the remixer’s own credited copy (step 22’s door)', async ({ page }) => {
  test.setTimeout(150_000);
  await setUp(page, [SAM_1300]);
  const card = await openCard(page);
  await playToResult(page, card);
  await shot(page, 'step25-remix-live');
  await tapOn(page, card.getByTestId('remix-this'));
  await expect(page.getByTestId('studio-world')).toBeVisible({ timeout: READY_MS });
  await expect(page.getByTestId('studio-remix-credit')).toContainText('Remix of Candy Limbo');
  expect(new URL(page.url()).searchParams.get('deck') ?? '').toMatch(/^s-[a-z0-9]{10}$/);
});

test('Remix this on a game whose maker said no: dimmed, a tap says why and opens nothing', async ({ page }) => {
  test.setTimeout(150_000);
  await setUp(page, []);
  const card = await openCard(page, NORA.id);
  await tapToPlay(page, card);
  await expect(card).toHaveAttribute('data-phase', 'playing', { timeout: READY_MS });
  // Glow Road waits for the finger: one tap starts the moth hopping; unlit, it falls on the first dark stone.
  await page.waitForTimeout(700);
  await tap(page, await upperSpot(card));
  await expect(card.getByTestId('over')).toBeVisible({ timeout: 40_000 });
  const remix = card.getByTestId('remix-this');
  await expect(remix).toHaveAttribute('data-remix', 'no');
  await expect(remix).toHaveAttribute('aria-disabled', 'true');
  await tapOn(page, remix);
  await expect(card.getByTestId('share-note')).toContainText('can’t be remixed');
  await expect(card).toHaveAttribute('data-phase', 'over');
  await resultLaidOut(page, card);
  await shot(page, 'step25-remix-dimmed');
  expect(new URL(page.url()).searchParams.get('create')).toBeNull();
});

test('a double tap on the result likes the game (the heart) and plays nothing', async ({ page }) => {
  test.setTimeout(120_000);
  await setUp(page, [SAM_1300]);
  const card = await openCard(page);
  await playToResult(page, card);
  await expect(card.getByTestId('card-tap')).toHaveAttribute('data-armed', 'true');
  const like = card.getByRole('button', { name: /^Like/ });
  await expect(like).toHaveAttribute('aria-pressed', 'false');
  await doubleTap(page, await upperSpot(card));
  await expect(like).toHaveAttribute('aria-pressed', 'true');
  await expect(card.getByTestId('heart-burst')).toHaveCount(1);
  await shot(page, 'step25-double-tap-like');
  await page.waitForTimeout(500);
  await expect(card).toHaveAttribute('data-phase', 'over');
  await expect(card.getByTestId('over')).toBeVisible();
});
