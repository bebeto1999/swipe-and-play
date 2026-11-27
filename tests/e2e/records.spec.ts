import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Locator, type Page, type Route } from '@playwright/test';
import { convertGame } from '@sap/deck/convert';
import { validateDeckForPlay } from '@sap/deck';
import { verifyRun } from '@sap/runtime/verify';
import { tap } from './helpers/gestures';
import { tapToPlay } from './helpers/card';
import { skipWelcome } from './helpers/welcome';

// v2.0 step 23 (`srp0dt9`): the game's replay-verified record, on a phone. Behind the catalog gate (`?catalog=v2`) a v1
// catalog game plays converted on the v2 runtime in the card's frame, so its finished run comes to the app as a recording
// (`sap:event run`) before its over. Candy Limbo, untouched, ends in about three seconds at 38 points, the same every time.
// The record reads are the dev-only stand-in `window.__sapRecords`; a claim goes to the (routed) records function with the
// stand-in token `window.__sapRecordToken`, and the route REPLAYS the run the real frame sent with the server's own code
// (`@sap/runtime/verify` on the game converted by `@sap/deck/convert`) before it answers. With `STEP23_SHOTS=<dir>` the
// screens are saved.

const READY_MS = 20_000;
const OVER_MS = 20_000;
const GAME = 'candy-limbo';
const shots = process.env.STEP23_SHOTS;
const shots24 = process.env.STEP24_SHOTS;
const shot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
};
const CATALOG = path.resolve(__dirname, '../../apps/web/public/catalog');
const definition = JSON.parse(readFileSync(path.join(CATALOG, `${GAME}.json`), 'utf8')) as unknown;

/** The leaderboard's answer for a run (`score_rank`): the players and how many beat it, and the rungs under the verified record. */
type Rank = { players: number; beaten: number; ladder: { top10: number | null; top3: number | null; record: number | null } };
/** A run of 38 under sam's 1,300: most of 25 players beat it, the rungs under the record. */
const UNDER_SAM: Rank = { players: 25, beaten: 21, ladder: { top10: 980, top3: 1200, record: 1300 } };
/** A run of 38 over a record of 30 (the record falls): no verified best above it, so none of the 25 beat it on the board. */
const OVER_30: Rank = { players: 25, beaten: 0, ladder: { top10: 12, top3: 24, record: 30 } };

type Row = { game: string; score: number | null; holder: { handle: string | null; house: boolean } | null; mine: boolean };

/** The stand-in server: the records (by game), sam's creator page, the leaderboard's rungs; optionally an account's token. */
async function setUp(page: Page, records: Row[], options: { account?: boolean; rank?: Rank } = {}) {
  await skipWelcome(page);
  await page.addInitScript(
    ({ rows, account, rank }) => {
      const w = window as unknown as Record<string, unknown>;
      const at = '2026-11-27T10:00:00.000Z';
      if (account) {
        localStorage.setItem('sap:guest', JSON.stringify({ id: 'e2e-guest-record', createdAt: at }));
        localStorage.setItem('sap:account', JSON.stringify({ id: 'e2e-record-account', createdAt: at, upgradedAt: at, formerGuestId: 'e2e-guest-record', name: 'Robin', band: 'adult', handle: 'robin_r', avatar: 'star-pink' }));
        w.__sapRecordToken = 'e2e-record-token';
      }
      const asked: string[][] = [];
      w.__recordsAsked = asked;
      w.__sapRecords = {
        records: async (ids: string[]) => {
          asked.push([...ids]);
          return new Map((rows as Row[]).filter((r) => ids.includes(r.game)).map((r) => [r.game, r]));
        },
      };
      w.__sapSocial = {
        creatorPage: async (handle: string) => (handle === 'sam' ? { handle: 'sam', name: 'sam', avatar: 'bolt-lime', house: false, games: [{ id: 'dune-dash', title: 'Dune Dash' }], plays: null, followers: null, following: false } : null),
        counts: async () => new Map(),
        scoreRank: async () => rank,
        creatorGames: async () => [],
        checkHandle: async () => null,
        setIdentity: async (handle: string, avatar: string) => ({ ok: true, handle, avatar }),
        myIdentity: async () => null,
      };
    },
    { rows: records, account: options.account === true, rank: options.rank ?? UNDER_SAM },
  );
}

const activeCard = (page: Page) => page.locator('[data-active="true"] [data-testid="game-card"]');
const centreOf = async (locator: Locator) => {
  const box = await locator.boundingBox();
  if (!box) throw new Error('no box');
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
};
/** A finger tap on a control (a tap fires on release). */
const tapOn = async (page: Page, locator: Locator) => tap(page, await centreOf(locator));
const openCard = async (page: Page, id = GAME) => {
  await page.goto(`/?catalog=v2&g=${id}&variant=swipe`);
  await expect(page.locator('li[data-active="true"]')).toHaveAttribute('data-game', id, { timeout: READY_MS });
  const card = activeCard(page);
  await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_MS });
  return card;
};
const noSideways = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
/** Nothing of the tag sits on another sticker: the tag's box is clear of the panel and the rail. */
async function clearOf(tag: Locator, ...others: Locator[]) {
  const a = await tag.boundingBox();
  if (!a) throw new Error('no tag box');
  for (const other of others) {
    const b = await other.boundingBox();
    if (!b) continue;
    const overlap = a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    expect(overlap, 'the tag overlaps another sticker').toBe(false);
  }
}

const SAM_1300: Row = { game: GAME, score: 1300, holder: { handle: 'sam', house: false }, mine: false };

test('the lime tag on the card opens the holder’s page; Beat arms a challenge, the run plays against it, the result shows the next rung', async ({ page }) => {
  test.setTimeout(120_000);
  await setUp(page, [SAM_1300]);
  const card = await openCard(page);
  const tag = card.getByTestId('record-tag-button');
  await expect(tag).toHaveText('Best · @sam · 1,300');
  await clearOf(tag, card.getByTestId('card-sticker'), card.locator('.card__rail'), card.getByTestId('card-creator'));
  expect(await noSideways(page)).toBe(true);
  await shot(page, 'step23-tag-card');

  await tapOn(page, tag);
  await expect(card.getByTestId('record-tag-menu')).toBeVisible();
  await expect(card.getByTestId('record-tag-holder')).toHaveText('@sam’s page');
  await expect(card.getByTestId('record-tag-arm')).toHaveText('Beat 1,300');
  await shot(page, 'step23-tag-menu');
  await tapOn(page, card.getByTestId('record-tag-holder'));
  const creatorPage = page.getByTestId('creator-page');
  await expect(creatorPage).toBeVisible();
  await expect(creatorPage).toHaveAttribute('data-handle', 'sam');
  await shot(page, 'step23-holder-page');
  await page.goBack();
  await expect(creatorPage).toHaveCount(0);

  const again = activeCard(page);
  await expect(again).toHaveAttribute('data-phase', 'preview', { timeout: READY_MS });
  await tapOn(page, again.getByTestId('record-tag-button'));
  await tapOn(page, again.getByTestId('record-tag-arm'));
  await expect(again).toHaveAttribute('data-phase', 'playing', { timeout: READY_MS });
  await expect(again.getByTestId('record-goal')).toHaveText('Beat the best · 1,300');
  await shot(page, 'step23-challenge-armed');

  const over = again.getByTestId('over');
  await expect(over).toBeVisible({ timeout: OVER_MS });
  await expect(again.getByTestId('result-title')).toHaveText('Game over');
  const lines = again.getByTestId('record-result');
  await expect(lines).toHaveAttribute('data-outcome', 'stands');
  await expect(lines).toContainText('Next rung: top 10 at 980.');
  await expect(lines).toContainText('@sam’s 1,300 still stands.');
  // v2.0 step 25: where the record stands, its next rung (from the same leaderboard) is the line: no "21 of 25" beside it.
  await expect(again.getByTestId('score-rank')).toHaveCount(0);
  await expect(again.getByTestId('result-record-tag-button')).toHaveText('Best · @sam · 1,300');
  await expect(again.getByTestId('record-tag')).toHaveCount(0);
  expect(await noSideways(page)).toBe(true);
  await shot(page, 'step23-result-stands');
});

test('an account’s run over the record: the frame’s recording replays on the server’s code, "You did it!", the tag reads Best · you', async ({ page }) => {
  test.setTimeout(120_000);
  const claims: Array<{ game: string; score: number; run: unknown; verified: boolean }> = [];
  await page.route('**/api/records', async (route: Route) => {
    const body = route.request().postDataJSON() as { game: string; score: number; run: unknown };
    expect(route.request().headers().authorization).toBe('Bearer e2e-record-token');
    const converted = convertGame(definition, { play: true });
    if (!converted.ok) throw new Error('the game did not convert');
    const deck = validateDeckForPlay(converted.deck);
    if (!deck.ok) throw new Error('the converted deck did not check');
    const check = verifyRun(deck.deck, body.run, body.score);
    claims.push({ ...body, verified: check.ok });
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(check.ok ? { verdict: 'record', record: { game: body.game, score: check.score, handle: 'robin_r', house: false, mine: true } } : { verdict: 'refused', reason: check.problem }),
    });
  });
  await setUp(page, [{ ...SAM_1300, score: 30 }], { account: true, rank: OVER_30 });
  const card = await openCard(page);
  await expect(card.getByTestId('record-tag-button')).toHaveText('Best · @sam · 30');
  await tapToPlay(page, card);
  await expect(card).toHaveAttribute('data-phase', 'playing', { timeout: READY_MS });
  await expect(card.getByTestId('over')).toBeVisible({ timeout: OVER_MS });
  await expect.poll(() => claims.length, { timeout: 10_000 }).toBe(1);
  expect(claims[0]).toMatchObject({ game: GAME, verified: true });
  expect(claims[0]?.score).toBeGreaterThan(30);
  await expect(card.getByTestId('result-title')).toHaveText('You did it!');
  await expect(card.getByTestId('new-record')).toHaveText('New record');
  await expect(card.getByTestId('record-result')).toHaveAttribute('data-outcome', 'fell');
  await expect(card.getByTestId('record-result')).toContainText('You beat @sam’s 30.');
  await expect(card.getByTestId('result-record-tag-button')).toHaveText(`Best · you · ${claims[0]?.score}`);
  // The record fell: the leaderboard's "N of M players beat this score" line is left out (it would contradict "New record").
  await page.waitForTimeout(500);
  await expect(card.getByTestId('score-rank')).toHaveCount(0);
  expect(await noSideways(page)).toBe(true);
  await shot(page, 'step23-result-falls');
  if (shots24) await page.screenshot({ path: `${shots24}/step24-fix1-result-falls.png` });

  // An edited score is refused by the same replay.
  const run = claims[0]?.run;
  const converted = convertGame(definition, { play: true });
  if (!converted.ok) throw new Error('the game did not convert');
  const deck = validateDeckForPlay(converted.deck);
  if (!deck.ok) throw new Error('no deck');
  expect(verifyRun(deck.deck, run, (claims[0]?.score ?? 0) + 500)).toMatchObject({ ok: false, problem: 'replay' });
});

test('a game under 20 plays (not in the server’s answer) shows no tag, and its result says nothing of a record', async ({ page }) => {
  test.setTimeout(90_000);
  await setUp(page, []);
  const card = await openCard(page);
  await expect.poll(() => page.evaluate(() => ((window as unknown as { __recordsAsked?: string[][] }).__recordsAsked ?? []).flat())).toContain(GAME);
  await expect(card.getByTestId('record-tag')).toHaveCount(0);
  await shot(page, 'step23-no-tag');
  await tapToPlay(page, card);
  await expect(card.getByTestId('over')).toBeVisible({ timeout: OVER_MS });
  await expect(card.getByTestId('result-title')).toHaveText('Game over');
  await expect(card.getByTestId('record-result')).toHaveCount(0);
});
