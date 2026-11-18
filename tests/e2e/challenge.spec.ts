import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { devices, expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { tap } from './helpers/gestures';
import { swipeArm } from './helpers/variant';
import { skipWelcome } from './helpers/welcome';
import { WEB_ORIGIN } from './playwright.config';

// Friend challenges via shareable links (step 31), on a phone. A finished run of a game that keeps
// score offers "Challenge a friend": the headless shell has no Web Share, so the link is copied
// (clipboard permission granted) and a new visitor in a fresh context opens it: the game first, no
// welcome, the target on its card; a run that scores higher says it beat the friend. A link whose token
// was edited opens the game all the same, without a target. Pacing-independent: the runs use the
// third-party fixture Pop Parade, which ends on its own at 0 without input and always has a balloon in
// reach of a tap at the start of a run (1 or more); it keeps score only once it sent `sap:score`, so its
// first, untouched run offers no challenge, and the challenge sent is the 0 of a later untouched run.

type SeenEvent = { name: string; game?: string; data: Record<string, unknown> };
const READY_BUDGET_MS = 10_000;
const OVER_BUDGET_MS = 20_000;
const CATALOG = path.resolve(__dirname, '../../apps/web/public/catalog/index.json');
const games = (JSON.parse(readFileSync(CATALOG, 'utf8')) as { games: { id: string; title: string; source?: string }[] }).games;
const build = games.find((g) => g.source === 'submitted' || g.source === 'licensed');
if (!build) throw new Error('the catalog has no third-party build');

const tracked = (page: Page) => page.evaluate(() => (window as unknown as { __sapEvents?: { recent(): SeenEvent[] } }).__sapEvents?.recent() ?? []);
const challengeEvents = async (page: Page) => (await tracked(page)).filter((e) => e.name === 'challenge').map((e) => ({ game: e.game, data: e.data }));
const activeCard = (page: Page) => page.locator('li[data-active="true"] [data-testid="game-card"]');

async function centreOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('no box');
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}

/** Nothing flushes on its own: every event stays readable through the hook. */
async function holdEvents(page: Page) {
  await page.addInitScript(() => {
    (window as unknown as { __sapEventsHold?: boolean }).__sapEventsHold = true;
  });
}

/** A tap on the running game until it pops a balloon (a tap sent before the run reached the game pops nothing). */
async function popOne(page: Page, card: Locator) {
  const score = card.getByTestId('score');
  for (let i = 0; i < 6; i += 1) {
    await tap(page, await centreOf(card.getByTestId('game-host')));
    try {
      await expect(score).toHaveText(/^[1-9]\d*$/, { timeout: 1500 });
      return;
    } catch {
      if ((await card.getAttribute('data-phase')) !== 'playing') break;
    }
  }
  throw new Error('no balloon was popped');
}

/** One run from the card's pill (Play or Play again): untouched (it ends at 0) or with a pop; resolves with the result sticker. */
async function run(page: Page, card: Locator, pill: Locator, pop: boolean) {
  await tap(page, await centreOf(pill));
  await expect(card).toHaveAttribute('data-phase', 'playing');
  if (pop) await popOne(page, card);
  const sticker = card.getByTestId('over');
  await expect(sticker).toBeVisible({ timeout: OVER_BUDGET_MS });
  return sticker;
}

/** A new visitor: a fresh phone context, nothing stored, the feed arm of the test, events held. */
async function friendOn(browser: Browser) {
  const context = await browser.newContext({ ...devices['Pixel 7'] });
  const page = await context.newPage();
  await swipeArm(page);
  await holdEvents(page);
  return { context, page };
}

test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
  await holdEvents(page);
});

test('Challenge a friend copies a link from a finished run; a new visitor opens it on that game with the target, and a higher run beats it', async ({ page, context, browser }) => {
  test.setTimeout(150_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: WEB_ORIGIN });
  await page.goto(`/?g=${build.id}`);
  const card = activeCard(page);
  await expect(card.getByRole('heading', { level: 2 })).toHaveText(build.title);
  await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
  expect(await page.evaluate(() => typeof navigator.share), 'no Web Share here: the copy is the route').toBe('undefined');

  // An untouched first run ends at 0 having sent only the bridge's over score: not yet a game that keeps score.
  let sticker = await run(page, card, card.locator('.card__play'), false);
  await expect(sticker.locator('.card__figure')).toHaveText('0');
  await expect(sticker.getByTestId('challenge-send')).toHaveCount(0);
  // A popped balloon is a live score: from now on its runs can be challenges.
  sticker = await run(page, card, sticker.getByRole('button', { name: 'Play again' }), true);
  await expect(sticker.getByRole('button', { name: 'Challenge a friend' })).toBeVisible();
  // The challenge: an untouched run's 0 (a score of 0 is a score).
  sticker = await run(page, card, sticker.getByRole('button', { name: 'Play again' }), false);
  await expect(sticker.locator('.card__figure')).toHaveText('0');
  await tap(page, await centreOf(sticker.getByRole('button', { name: 'Challenge a friend' })));
  await expect(card.getByTestId('share-note')).toHaveText('Link copied');
  const link = await page.evaluate(() => navigator.clipboard.readText());
  expect(link).toMatch(new RegExp(`^${WEB_ORIGIN}/\\?g=${build.id}&c=v1\\.${build.id}\\.0\\.[A-Za-z0-9_-]{6}\\.[0-9a-z]+\\.[A-Za-z0-9_-]{8}&s=challenge$`));
  await expect.poll(() => challengeEvents(page)).toEqual([{ game: build.id, data: { act: 'sent', target: 0, via: 'link' } }]);

  // A friend opens it: the game first, no welcome, the target on its card.
  const friend = await friendOn(browser);
  try {
    const { page: other } = friend;
    await other.goto(link);
    await expect(other.getByTestId('feed')).toBeVisible();
    await expect(other.getByTestId('welcome')).toHaveCount(0);
    await expect(other.locator('li[data-active="true"]')).toHaveAttribute('data-game', build.id);
    const theirs = activeCard(other);
    await expect(theirs.getByTestId('challenge-target')).toHaveText('Beat 0');
    await expect.poll(async () => (await tracked(other)).find((e) => e.name === 'app-open')?.data).toMatchObject({ visit: 'first', from: 'challenge' });
    await expect.poll(() => challengeEvents(other)).toEqual([{ game: build.id, data: { act: 'opened', target: 0 } }]);
    await expect.poll(() => [...new URL(other.url()).searchParams.keys()], 'the token and the mark leave the address bar').toEqual(['g']);

    // A run that scores higher beats it, and offers Challenge back.
    await expect(theirs).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
    const result = await run(other, theirs, theirs.locator('.card__play'), true);
    const score = Number(await result.locator('.card__figure').textContent());
    expect(score).toBeGreaterThan(0);
    await expect(result.getByTestId('challenge-result')).toHaveAttribute('data-outcome', 'beat');
    await expect(result.getByTestId('challenge-result')).toHaveText('You beat your friend’s 0.');
    await expect(result.getByRole('button', { name: 'Challenge back' })).toBeVisible();
    await expect.poll(async () => (await challengeEvents(other)).at(-1)).toEqual({ game: build.id, data: { act: 'beat', target: 0, score } });
    expect(await other.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'nothing sideways').toBe(true);
  } finally {
    await friend.context.close();
  }
});

test('a link made by the documented recipe opens with its target; the same link with its score edited opens the game without one', async ({ browser }) => {
  // v1.<game>.<target>.<id>.<issued, base 36 seconds>.<check: SHA-256 of the app salt and the body, 6 bytes, base64url>,
  // made here with Node's own crypto: the format is plain enough for the server to read (docs/challenges.md).
  const body = `v1.${build.id}.25.e2eE2E.${Math.floor(Date.now() / 1000).toString(36)}`;
  const check = createHash('sha256').update(`swipe-and-play:challenge:v1\n${body}`).digest().subarray(0, 6).toString('base64url');
  const sound = `/?g=${build.id}&c=${body}.${check}&s=challenge`;
  const edited = sound.replace(`.${build.id}.25.`, `.${build.id}.2.`);

  for (const [url, target] of [
    [sound, 'Beat 25'],
    [edited, null],
  ] as const) {
    const friend = await friendOn(browser);
    try {
      const { page } = friend;
      await page.goto(url);
      await expect(page.locator('li[data-active="true"]')).toHaveAttribute('data-game', build.id);
      const card = activeCard(page);
      await expect(card.getByRole('heading', { level: 2 })).toHaveText(build.title);
      if (target) {
        await expect(card.getByTestId('challenge-target')).toHaveText(target);
        await expect.poll(() => challengeEvents(page)).toEqual([{ game: build.id, data: { act: 'opened', target: 25 } }]);
      } else {
        await expect(card).toHaveAttribute('data-phase', /^(loading|preview)$/);
        await expect(card.getByTestId('challenge-target')).toHaveCount(0);
        await expect.poll(() => challengeEvents(page)).toEqual([{ game: undefined, data: { act: 'invalid' } }]);
        await expect.poll(() => new URL(page.url()).searchParams.has('c')).toBe(false);
      }
    } finally {
      await friend.context.close();
    }
  }
});
