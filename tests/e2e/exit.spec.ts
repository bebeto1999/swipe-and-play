import { expect, test, type Frame, type Page } from '@playwright/test';
import { swipe, tap } from './helpers/gestures';
import { tapToPlay, tapToReplay } from './helpers/card';
import { HANDLE_GAME, catalog, catalogGame, frameOf, gameAt } from './helpers/games';
import { handOrder } from './helpers/order';
import { skipWelcome } from './helpers/welcome';
import { livePreviews } from './helpers/clips';

// Leaving a game (step 13), on a phone. The vertical swipe is the feed's in every state, but during
// play leaving is deliberate: the snap is off, a drag peeks the next card and holds the game still,
// and where the scroller rests decides: short of half a screen the feed glides back and the game
// resumes; past it the feed glides on, the next card becomes active and the card that left keeps
// its game paused for a grace of five seconds (a cue says so), so a swipe back within it resumes
// the same frame where it was; after the grace the host is gone. Escape leaves a game in place
// (paused, Resume on the chrome). Drag mode (2026-12-22; "handle mode" before): a game that declares
// `handleMode` (Word Wheel) keeps the whole play area (the scroller is locked, a vertical swipe over the
// game reaches its document and the card stays), and the Skip tab on the right edge moves on to the next
// card in one tap (the run left keeps its grace, and closes as the handle's). Nothing here asserts
// "still playing" after a wait: the proofs read message and state histories.
//
// The landing rule and the signals (step 14): the long swipe lands on the next card and, once the
// grace has run out, writes `play-exit {reason: 'swipe'}` with the strong-no flag when quick; Escape
// stops in place under the Paused sticker (Resume, Play again, Next) and a second Escape pages on
// (`reason: 'next'`, no grace); a swipe on from the result lands on the next card (v2.0 step 10+: no
// Next there), the run having closed as `over` with the score; a tap on the result plays again and
// writes `replay` (no Play again there). One `play-exit` per run, read from the perf ring
// (`window.__sapPerf`, exposed with `?debug=1`).

type ExitSeen = { type: string; [key: string]: unknown };
type ExitTouch = { type: string; defaultPrevented: boolean };
declare global {
  interface Window {
    __exitMessages: ExitSeen[];
    __exitStates: string[];
    __exitTouches: ExitTouch[];
  }
}

const READY_BUDGET_MS = 10_000;
/** Mirrors `GRACE_MS` in apps/web/src/feed/GameCard.tsx. */
const GRACE_MS = 5_000;
const games = catalog;
const game = gameAt;
/** The merge with mMiner (2026-12-08): the last catalog game declares handle mode (Yolk Battle), so Next pages on to the closing card. */
const handleGame = HANDLE_GAME;
if (game(0).handleMode) throw new Error('the exit proofs need a plain first game');

const active = (page: Page) => page.locator('[data-testid="game-card"][data-active="true"]');
const activeTitle = (page: Page) => active(page).getByRole('heading', { level: 2 });
const activeHost = (page: Page) => page.locator('[data-active="true"] [data-testid="game-host"]');
const cardAt = (page: Page, i: number) => page.locator(`[data-index="${i}"] [data-testid="game-card"]`);
const feed = (page: Page) => page.getByTestId('feed');
const gameParam = (page: Page) => new URL(page.url()).searchParams.get('g');
/** Where the scroller sits, in items (1 = the second card exactly). */
const position = (page: Page) => feed(page).evaluate((el) => Math.round((el.scrollTop / el.clientHeight) * 100) / 100);
const messagesOf = (where: Page | Frame) => where.evaluate(() => window.__exitMessages);
const statesOf = (frame: Frame) => frame.evaluate(() => window.__exitStates.join('>'));
const touchesOf = (frame: Frame) => frame.evaluate(() => window.__exitTouches);
/** The newest sample of `metric` in the app's perf ring (`preload.spec` declares `__sapPerf`). */
const lastSample = (page: Page, metric: string) => page.evaluate((m) => window.__sapPerf?.last(m), metric);
const samplesOf = (page: Page, metric: string) => page.evaluate((m) => window.__sapPerf?.samples().filter((s) => s.metric === m) ?? [], metric);

/** In every frame: the bridge messages that arrive, the player page's state list and the touch events. */
async function record(page: Page) {
  await page.addInitScript(() => {
    window.__exitMessages = [];
    window.__exitStates = [];
    window.__exitTouches = [];
    window.addEventListener('message', (event) => {
      const data = event.data as { type?: unknown };
      if (typeof data?.type === 'string' && data.type.startsWith('sap:')) window.__exitMessages.push({ ...(event.data as Record<string, unknown>), type: data.type });
    });
    for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) {
      window.addEventListener(type, (event) => window.__exitTouches.push({ type: event.type, defaultPrevented: event.defaultPrevented }), { passive: true });
    }
    const watch = () => {
      const body = document.body;
      if (!body) return;
      const push = () => {
        const state = body.dataset.state ?? '';
        if (state && window.__exitStates[window.__exitStates.length - 1] !== state) window.__exitStates.push(state);
      };
      push();
      new MutationObserver(push).observe(body, { attributes: true, attributeFilter: ['data-state'] });
    };
    if (document.body) watch();
    else document.addEventListener('DOMContentLoaded', watch, { once: true });
  });
}

/**
 * A thumb swipe over the feed: `fraction` of its height, from a spot that keeps the finger on the
 * glass. A quick one (the default) flings; a slow one rests about where the finger lifts.
 */
async function swipeFeed(page: Page, direction: 'up' | 'down', fraction = 0.6, pace: { steps: number; durationMs: number } = { steps: 16, durationMs: 240 }) {
  const box = await feed(page).boundingBox();
  if (!box) throw new Error('the feed has no box');
  const start = direction === 'up' ? 0.05 + fraction : 0.95 - fraction;
  const from = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height * start) };
  await swipe(page, direction, { from, distance: Math.round(box.height * fraction), ...pace });
}

/**
 * A hard fling over the feed (the owner's 2026-12-09 report: "I swipe up with force, I move quick, skip some games").
 * The headless shell leaves no momentum after a touch flick (measured 2026-12-09: with the snap off the scroller stops
 * where the finger lifts), so the finger plays the fling's travel itself: a quick drag that carries on past the edge of
 * the glass, `screens` of the feed's height, as far as a hard fling carries the scroller on a phone. Before the fix it
 * ran the scroller 2.2 screens on and the settle glided it back to the neighbour, the owner's "skip, then return".
 */
async function flingFeed(page: Page, direction: 'up' | 'down', screens = 2.2) {
  const box = await feed(page).boundingBox();
  if (!box) throw new Error('the feed has no box');
  const steps = 12;
  const from = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height * (direction === 'up' ? 0.9 : 0.1)) };
  await swipe(page, direction, { from, distance: Math.round(box.height * screens), steps, durationMs: steps * 16, restMs: 100 });
}

/**
 * From now on, every place the scroller passes through, in items (1 = the second card exactly): read on every scroll
 * event in the capture phase, before the feed's own listener can put it back.
 */
async function watchTravel(page: Page) {
  await feed(page).evaluate((el) => {
    const travel: number[] = [Math.round((el.scrollTop / el.clientHeight) * 100) / 100];
    (window as unknown as { __feedTravel: number[] }).__feedTravel = travel;
    window.addEventListener('scroll', (event) => {
      if (event.target === el) travel.push(Math.round((el.scrollTop / el.clientHeight) * 100) / 100);
    }, { capture: true, passive: true });
  });
}
const travelOf = (page: Page) => page.evaluate(() => (window as unknown as { __feedTravel: number[] }).__feedTravel);

/** A wheel (or trackpad) fling over the feed: `screens` of its height in one scroll, up (back) or down (on). */
async function wheelFeed(page: Page, direction: 'up' | 'down', screens = 2.5) {
  const box = await feed(page).boundingBox();
  if (!box) throw new Error('the feed has no box');
  await page.mouse.move(Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2));
  await page.mouse.wheel(0, Math.round(box.height * screens) * (direction === 'up' ? -1 : 1));
}

/** The first card's game ready and in preview; returns its frame. */
async function firstCard(page: Page) {
  await page.goto('/?debug=1');
  await expect(activeTitle(page)).toHaveText(game(0).title);
  await expect(activeHost(page)).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  const frame = frameOf(page, game(0).id);
  if (!frame) throw new Error('the first game has no frame');
  return frame;
}

/** Play on the active card, through a finger tap on its screen (v2.0 step 10+); the card is in play once the host says so. */
async function play(page: Page) {
  await tapToPlay(page, active(page));
  await expect(active(page)).toHaveAttribute('data-phase', 'playing');
  await expect(feed(page), 'the snap is off while the game plays').toHaveAttribute('data-play', 'true');
}

// A returning visitor: `/` opens on the feed, not on the welcome (step 15, welcome.spec.ts).
// The catalog in hand order (step 17): these proofs name cards by their place in it.
// Step 22: every game has a clip, so a card in preview holds its frame; these proofs are about the live
// preview (the fallback of every clip game), so every card previews live (`livePreviews`, helpers/clips.ts).
test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
  await handOrder(page);
  await livePreviews(page);
});

test('during play a short swipe peeks and glides back: the card stays active, the game held still for the peek goes on', async ({ page }) => {
  await record(page);
  const frame = await firstCard(page);
  await play(page);
  expect(await feed(page).evaluate((el) => getComputedStyle(el).scrollSnapType)).toBe('none');

  // A slow drag of a sixth of the screen, lifted: the next card peeked in, the game paused for it.
  await swipeFeed(page, 'up', 0.16, { steps: 8, durationMs: 320 });
  await expect.poll(() => messagesOf(frame), { message: 'the peek pauses the game' }).toContainEqual({ type: 'sap:pause' });
  await expect.poll(() => position(page), { message: 'glided back' }).toBe(0);
  await expect(activeTitle(page)).toHaveText(game(0).title);
  expect(gameParam(page)).toBe(game(0).id);
  await expect.poll(() => messagesOf(frame), { message: 'back on the card: the game resumes' }).toContainEqual({ type: 'sap:resume' });
  await expect.poll(() => statesOf(frame)).toMatch(/playing>paused>playing/);
  expect(frame.isDetached()).toBe(false);
  await expect(page.locator('iframe'), 'the running frame and the warm next one, nothing else').toHaveCount(2);
  // The snap follows the phase: off while the game plays, back once it is over (Pop Parade ends on
  // its own in about five seconds, sooner than a loaded suite may get here: never assert "still playing").
  const after = await page.evaluate(() => ({ phase: document.querySelector('[data-testid="game-card"][data-active="true"]')?.getAttribute('data-phase'), snap: getComputedStyle(document.querySelector('[data-testid="feed"]')!).scrollSnapType }));
  expect(['playing', 'over']).toContain(after.phase);
  expect(after.snap, 'the snap is off exactly while the game plays').toBe(after.phase === 'playing' ? 'none' : 'y mandatory');
});

test('a long swipe during play leaves: the next card is active, the card that left keeps its game paused with the cue, and a swipe back within the grace resumes the same frame', async ({ page }) => {
  await record(page);
  const frame = await firstCard(page);
  await play(page);
  await expect.poll(() => lastSample(page, 'play-start').then((s) => s?.gameId)).toBe(game(0).id);

  await swipeFeed(page, 'up', 0.8);
  await expect(activeTitle(page)).toHaveText(game(1).title);
  const left = cardAt(page, 0);
  await expect(left).toHaveAttribute('data-grace', 'true');
  expect(frame.isDetached(), 'the host of the card that left stays').toBe(false);
  expect(await lastSample(page, 'play-exit'), 'the run may still be resumed: no exit yet').toBeUndefined();

  // Back within the grace, at once: the grace is five seconds of wall-clock time and a loaded suite
  // pays for every touch step, so the rest of what the grace shows is proven by the next test. The
  // same frame, resumed where it was, no restart.
  await swipeFeed(page, 'down', 0.6, { steps: 8, durationMs: 160 });
  await expect(activeTitle(page)).toHaveText(game(0).title);
  await expect.poll(() => gameParam(page)).toBe(game(0).id);
  await expect.poll(() => position(page)).toBe(0);
  expect(frameOf(page, game(0).id), 'the same host instance').toBe(frame);
  expect(frame.isDetached()).toBe(false);
  await expect.poll(() => messagesOf(frame)).toContainEqual({ type: 'sap:resume' });
  await expect(left).not.toHaveAttribute('data-grace', 'true');
  await expect.poll(() => statesOf(frame)).toMatch(/playing>paused>playing/);
  const modes = (await messagesOf(frame)).filter((m) => m.type === 'sap:mode');
  expect(modes, 'the run that began on Play went on: no new mode').toEqual([
    { type: 'sap:mode', mode: 'preview' },
    { type: 'sap:mode', mode: 'play' },
  ]);
  await expect(page.locator('iframe'), 'the resumed frame and a fresh warm one').toHaveCount(2);
  expect(await page.locator('[data-testid="game-host"][data-state="playing"]').count()).toBeLessThanOrEqual(1);
  // The swipe was forgiven: no exit for it. The resumed run may since have ended on its own (the
  // game's pacing: Pop Parade ends in about 5 s of play), so an `over` is not a failure.
  expect((await lastSample(page, 'play-exit'))?.exit?.reason, 'the swipe was forgiven: the same session goes on').not.toBe('swipe');
  expect(await samplesOf(page, 'play-start'), 'and no new one opened').toHaveLength(1);
});

test('a hard fling during play moves exactly one card, either way: the scroller never runs on past the neighbour and back (the owner’s 2026-12-09 report)', async ({ page }) => {
  // Follow Me and Five Letters above it, two plain games (no drag mode, which locks the scroller) and light builds (a heavy one makes every touch event of a long drag wait on a busy
  // renderer in the headless shell), deep enough in the list that both ways have cards beyond the neighbour. Still
  // slow under the parallel suite (47 s measured 2026-12-09), hence the long budget.
  test.setTimeout(90_000);
  const at = games.indexOf(catalogGame('followme'));
  if (game(at).handleMode || game(at - 1).handleMode) throw new Error('the fling proof needs two plain games in a row');
  await page.goto(`/?g=${game(at).id}&debug=1`);
  await expect(activeTitle(page)).toHaveText(game(at).title);
  await expect.poll(() => position(page)).toBe(at);
  await expect(activeHost(page)).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  await play(page);

  // Back, hard: the card above, never more. The way up has no end to run into: the feed puts the scroller back on the
  // card the moment it ran past (the fence), and it rests there; nothing glides back over the cards it passed. (The
  // wheel plays the fling here: over a playing frame the headless shell acks a long touch drag so slowly that the
  // finger outlasts the fence's rest cap, which no thumb on glass does.) Before the fix: 2.5 screens back, then a glide
  // over a screen and a half to the card above.
  await watchTravel(page);
  await wheelFeed(page, 'up');
  await expect(activeTitle(page)).toHaveText(game(at - 1).title);
  await expect.poll(() => position(page)).toBe(at - 1);
  await expect.poll(() => gameParam(page)).toBe(game(at - 1).id);
  const back = await travelOf(page);
  expect(back.filter((p) => p < at - 1 - 0.01).length, `put back at once, no glide from past the card (${back.join(' ')})`).toBeLessThanOrEqual(1);
  await expect(feed(page), 'the fence lets go').not.toHaveAttribute('data-fence', 'true');

  // On, hard, a thumb's fling during play on that card: the next card, and the scroller never went past it (feed.css
  // ends the scroller there during play), so it never showed the cards after it nor glided back over them. Before the
  // fix: 2.2 screens on, past two cards, then back. (The headless shell gives a touch flick no momentum: the finger plays the
  // fling's travel, dragged on past the edge of the glass.)
  await play(page);
  await watchTravel(page);
  await flingFeed(page, 'up');
  await expect(activeTitle(page)).toHaveText(game(at).title);
  await expect.poll(() => position(page)).toBe(at);
  await expect.poll(() => gameParam(page)).toBe(game(at).id);
  const on = await travelOf(page);
  expect(Math.max(...on), `never past the next card (${on.join(' ')})`).toBeLessThanOrEqual(at + 0.01);
  await expect(feed(page)).not.toHaveAttribute('data-fence', 'true');
});

test('after the grace the host of the card that left is gone and the card is back in preview', async ({ page }) => {
  await record(page);
  const frame = await firstCard(page);
  await play(page);
  await swipeFeed(page, 'up', 0.8);
  await expect(activeTitle(page)).toHaveText(game(1).title);
  await expect.poll(() => position(page)).toBe(1);
  await expect.poll(() => gameParam(page)).toBe(game(1).id);
  await expect(feed(page), 'the new card is in preview: the snap is back').not.toHaveAttribute('data-play', 'true');
  const left = cardAt(page, 0);
  await expect(left).toHaveAttribute('data-phase', 'paused');
  await expect(left).toHaveAttribute('data-grace', 'true');
  await expect(left.locator('.card__paused')).toHaveText('Paused, swipe back to resume');
  expect(frame.isDetached()).toBe(false);
  await expect.poll(() => messagesOf(frame)).toContainEqual({ type: 'sap:pause' });
  await expect.poll(() => frame.evaluate(() => document.body.dataset.state)).toBe('paused');
  await expect(page.locator('iframe'), 'the paused one, the active one and the warm one').toHaveCount(3);
  expect(await lastSample(page, 'play-exit'), 'deferred until the grace is over').toBeUndefined();
  // The next card's game runs while the left one is paused (or already gone): exactly one host plays.
  await expect(activeHost(page)).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  expect(await page.locator('[data-testid="game-host"][data-state="playing"]').count(), 'one game runs: a paused game is not running').toBe(1);

  await expect.poll(() => frame.isDetached(), { timeout: GRACE_MS + 5_000, message: 'the grace ran out' }).toBe(true);
  await expect(left).toHaveAttribute('data-phase', 'preview');
  await expect(left).not.toHaveAttribute('data-grace', 'true');
  await expect(page.locator('iframe'), 'the active frame and the warm one').toHaveCount(2);
  expect(frameOf(page, game(0).id)).toBeUndefined();

  // The signal: a swipe-out under five seconds of play, the board's strong no, with the second it happened at.
  await expect.poll(() => lastSample(page, 'play-exit').then((s) => s?.gameId)).toBe(game(0).id);
  const exit = await lastSample(page, 'play-exit');
  expect(exit?.exit).toMatchObject({ reason: 'swipe', swipeOutUnder5s: true, heldPast20s: false, replayed: false });
  expect(exit?.exit?.secondsPlayed).toBeGreaterThan(0);
  expect(exit?.exit?.secondsPlayed).toBeLessThan(5);
  // The whole second is floored from the raw time played (`ms`); `secondsPlayed` is rounded to tenths, so
  // 950 to 999 ms read 1.0 there and 0 here: compare with the raw time, not the rounded one.
  expect(exit?.exit?.exitSecond).toBe(Math.floor((exit?.ms ?? -1000) / 1000));
  expect(exit?.ms, 'the time played, pauses excluded').toBeLessThan(5000);
  expect(await samplesOf(page, 'play-exit'), 'one exit per run').toHaveLength(1);
});

test('Escape stops a game in place: paused under the dim, the Paused sticker with Resume, Play again and Next; Resume goes on with the same run; a second Escape pages on and closes the run as next', async ({ page }) => {
  await record(page);
  const frame = await firstCard(page);
  await play(page);
  await page.keyboard.press('Escape');
  const card = active(page);
  await expect(card).toHaveAttribute('data-phase', 'paused');
  await expect.poll(() => messagesOf(frame)).toContainEqual({ type: 'sap:pause' });
  await expect(feed(page)).not.toHaveAttribute('data-play', 'true');
  await expect(card.locator('.card__chrome')).not.toHaveAttribute('inert', '');
  await expect(card.getByTestId('dim')).toBeVisible();
  const sticker = card.getByTestId('paused');
  await expect(sticker).toBeVisible();
  await expect(sticker.getByRole('heading', { level: 3 })).toHaveText('Paused');
  const resume = sticker.getByRole('button', { name: 'Resume' });
  await expect(resume).toBeVisible();
  await expect(sticker.getByRole('button', { name: 'Play again' })).toBeVisible();
  await expect(sticker.getByRole('button', { name: 'Next' })).not.toHaveAttribute('aria-disabled', 'true');
  await expect(card.locator('.btn--primary'), 'one pink fill').toHaveCount(1);
  expect(await lastSample(page, 'play-exit'), 'stopped, not left').toBeUndefined();
  await resume.click();
  await expect(card).toHaveAttribute('data-phase', 'playing');
  await expect.poll(() => messagesOf(frame)).toContainEqual({ type: 'sap:resume' });
  await expect.poll(() => statesOf(frame)).toMatch(/playing>paused>playing/);
  expect(await lastSample(page, 'play-exit'), 'the same session goes on').toBeUndefined();

  // Escape, Escape: the player stopped, then chose to move on. No grace: the choice was explicit.
  await page.keyboard.press('Escape');
  await expect(card).toHaveAttribute('data-phase', 'paused');
  await page.keyboard.press('Escape');
  await expect(activeTitle(page)).toHaveText(game(1).title);
  await expect.poll(() => position(page)).toBe(1);
  await expect.poll(() => gameParam(page)).toBe(game(1).id);
  await expect(feed(page)).not.toHaveAttribute('data-play', 'true');
  await expect(active(page)).toHaveAttribute('data-phase', 'preview');
  await expect.poll(() => frame.isDetached(), { message: 'the stopped run is dropped at once' }).toBe(true);
  await expect(page.locator('iframe'), 'the active frame and the warm one').toHaveCount(2);
  await expect.poll(() => lastSample(page, 'play-exit').then((s) => s?.gameId)).toBe(game(0).id);
  const exit = await lastSample(page, 'play-exit');
  expect(exit?.exit).toMatchObject({ reason: 'next', replayed: false, heldPast20s: false });
  expect(exit?.exit?.swipeOutUnder5s).toBe((exit?.exit?.secondsPlayed ?? 99) < 5);
  expect(await samplesOf(page, 'play-exit')).toHaveLength(1);
  expect(await samplesOf(page, 'play-start')).toHaveLength(1);
});

test('a swipe on from the result (v2.0 step 10+: no Next) lands on the next card in preview; the run closed as over with its score, once; a tap on the result plays again: replay and a new run', async ({ page }) => {
  await record(page);
  const frame = await firstCard(page);
  await play(page);
  const card = active(page);

  // The first game (Pop Parade) ends on its own: the run closes with the score it reported.
  const over = card.getByTestId('over');
  await expect(over).toBeVisible({ timeout: 20_000 });
  const reported = (await messagesOf(page)).find((m) => m.type === 'sap:over');
  await expect.poll(() => lastSample(page, 'play-exit').then((s) => s?.gameId)).toBe(game(0).id);
  const first = await lastSample(page, 'play-exit');
  expect(first?.exit).toMatchObject({ reason: 'over', score: reported?.score, swipeOutUnder5s: false, replayed: false });
  expect(first?.exit?.secondsPlayed).toBeGreaterThan(0);
  expect(await samplesOf(page, 'play-exit')).toHaveLength(1);

  // A tap on the end state plays again: the yes signal, a new session, the same frame restarted.
  await tapToReplay(page, card);
  await expect(card).toHaveAttribute('data-phase', 'playing');
  await expect.poll(() => messagesOf(frame)).toContainEqual({ type: 'sap:restart' });
  await expect.poll(() => lastSample(page, 'replay').then((s) => s?.gameId)).toBe(game(0).id);
  expect(await samplesOf(page, 'play-start')).toHaveLength(2);
  expect(await samplesOf(page, 'play-exit'), 'the new run is open').toHaveLength(1);
  await expect(over).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => samplesOf(page, 'play-exit').then((s) => s.length), { message: 'the second run closed on its own' }).toBe(2);

  // The swipe on: the next card, and no further exit (leaving the result is navigation).
  await swipeFeed(page, 'up');
  await expect(activeTitle(page)).toHaveText(game(1).title);
  await expect.poll(() => position(page)).toBe(1);
  await expect.poll(() => gameParam(page)).toBe(game(1).id);
  await expect(feed(page)).not.toHaveAttribute('data-play', 'true');
  await expect(active(page)).toHaveAttribute('data-phase', 'preview');
  await expect.poll(() => frame.isDetached()).toBe(true);
  await expect(page.locator('iframe')).toHaveCount(2);
  await expect(activeHost(page)).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  expect(await page.locator('[data-testid="game-host"][data-state="playing"]').count(), 'one game runs').toBe(1);
  expect(await samplesOf(page, 'play-exit')).toHaveLength(2);
  expect((await samplesOf(page, 'play-exit')).every((s) => s.exit?.reason === 'over')).toBe(true);
});

// 2026-12-22 (the owner: drags up and down moved the feed in drag games): the slim edge handle became a Skip button in the
// top band, then, the same day, a small tab on the right edge at thumb height (a tap moves on at once, no drag, no stop on the way), and 36 more games play in this mode.
// NOT RUN where it was written (no Playwright browser on that machine): the unit tests in GameCard.test.tsx and
// Feed.test.tsx pin the same behaviour.
test('drag mode: the game keeps every drag (the scroller is locked, the card stays, the touch reaches the game), the hint shows once, Escape stops in place, and one tap on Skip moves on with the run kept for its grace', async ({ page }) => {
  test.setTimeout(90_000); // the drag-mode builds are heavy in the headless shell: every step answers slowly while one plays
  await record(page);
  await page.goto(`/?g=${handleGame.id}&debug=1`);
  const card = active(page);
  await expect(card.getByRole('heading', { level: 2 })).toHaveText(handleGame.title);
  await expect(card).toHaveAttribute('data-handle', 'true');
  await expect(activeHost(page)).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  const frame = frameOf(page, handleGame.id);
  if (!frame) throw new Error('the drag-mode game has no frame');
  await expect.poll(() => messagesOf(page)).toContainEqual(expect.objectContaining({ type: 'sap:ready', needsVerticalInput: true }));
  await expect(feed(page), 'not locked in preview').not.toHaveAttribute('data-lock', 'true');
  await expect(card.getByTestId('handle'), 'no Skip button in preview').toHaveCount(0);
  const before = await position(page);

  // The hint shows for HINT_MS (4 s) from the start of play; the mMiner drag-mode builds are heavy in the headless shell
  // (10 to 25 frames a second, measured 2026-12-08), so the steps up to here can outlast it: the page itself watches for it
  // from before the tap and returns its words the moment it appears.
  const hintSeen = page.waitForFunction(() => document.querySelector('[data-testid="game-card"][data-active="true"] [data-testid="handle-hint"]')?.textContent ?? null, null, { polling: 'raf', timeout: 20_000 });
  await play(page);
  expect(await (await hintSeen).jsonValue()).toBe('Your drags play this game. Tap Skip to move on.');
  await expect(feed(page)).toHaveAttribute('data-lock', 'true');
  expect(await feed(page).evaluate((el) => getComputedStyle(el).overflowY)).toBe('hidden');
  const skip = card.getByTestId('handle');
  await expect(skip).toBeVisible();
  await expect(skip).toHaveText('Skip');
  await expect(skip).toHaveAccessibleName('Skip this game');
  const viewport = page.viewportSize();
  const sbox = await skip.boundingBox();
  if (!viewport || !sbox) throw new Error('no viewport or Skip box');
  expect(Math.round(sbox.x + sbox.width), 'on the right edge').toBeGreaterThanOrEqual(viewport.width - 1);
  const middle = (sbox.y + sbox.height / 2) / viewport.height;
  expect(middle, 'a little below the middle, where the thumb rests (never the top band: "too high to reach")').toBeGreaterThan(0.5);
  expect(middle).toBeLessThan(0.75);
  expect(sbox.width).toBeGreaterThanOrEqual(44);
  expect(sbox.height).toBeGreaterThanOrEqual(44);

  // Vertical swipes over the play area, up and down: the game's document sees them, the feed does not move.
  const box = await card.boundingBox();
  if (!box) throw new Error('the card has no box');
  const from = { x: Math.round(box.x + box.width * 0.4), y: Math.round(box.y + box.height * 0.5) };
  await swipe(page, 'up', { from, distance: Math.round(box.height * 0.6), steps: 16, durationMs: 240 });
  await swipe(page, 'down', { from, distance: Math.round(box.height * 0.6), steps: 16, durationMs: 240 });
  await page.waitForTimeout(300);
  expect(await position(page), 'the card did not move').toBe(before);
  await expect(card).toHaveAttribute('data-active', 'true');
  expect(gameParam(page)).toBe(handleGame.id);
  const touches = await touchesOf(frame);
  expect(touches.filter((t) => t.type === 'touchstart').length, 'the swipes reached the game').toBeGreaterThanOrEqual(2);
  expect(touches.some((t) => t.type === 'touchmove')).toBe(true);
  expect(touches.every((t) => !t.defaultPrevented), 'nothing was prevented').toBe(true);
  expect((await messagesOf(frame)).filter((m) => m.type === 'sap:pause'), 'the swipes did not leave the game').toHaveLength(0);

  // Escape (a keyboard) still stops the game in place: paused, unlocked, the Paused sticker up, nothing written yet.
  await page.keyboard.press('Escape');
  await expect(card).toHaveAttribute('data-phase', 'paused');
  await expect(feed(page)).not.toHaveAttribute('data-lock', 'true');
  expect(await feed(page).evaluate((el) => getComputedStyle(el).overflowY)).toBe('auto');
  await expect.poll(() => messagesOf(frame)).toContainEqual({ type: 'sap:pause' });
  await expect(card.getByTestId('handle')).toHaveCount(0);
  await expect(card.getByTestId('paused')).toBeVisible();
  expect(await lastSample(page, 'play-exit')).toBeUndefined();
  const resume = card.getByRole('button', { name: 'Resume' });
  await expect(resume).toBeVisible();

  // Resume: locked again, Skip back, the hint not (once per session).
  await resume.click();
  await expect(card).toHaveAttribute('data-phase', 'playing');
  await expect(feed(page)).toHaveAttribute('data-lock', 'true');
  await expect.poll(() => messagesOf(frame)).toContainEqual({ type: 'sap:resume' });
  await expect(card.getByTestId('handle-hint')).toHaveCount(0);
  const again = await card.getByTestId('handle').boundingBox();
  if (!again) throw new Error('the Skip button is missing after Resume');

  // One tap on Skip moves on (the drag-mode game is the last one: to the closing card). No stop on the way: the lock is
  // released, the game that left is paused and keeps its run for the grace, then the run closes once, as the handle's.
  await tap(page, { x: Math.round(again.x + again.width / 2), y: Math.round(again.y + again.height / 2) });
  await expect(page.getByTestId('feed-end').locator('..')).toHaveAttribute('data-active', 'true');
  await expect(cardAt(page, games.indexOf(handleGame))).toHaveAttribute('data-active', 'false');
  await expect(feed(page)).not.toHaveAttribute('data-lock', 'true');
  await expect(feed(page)).not.toHaveAttribute('data-play', 'true');
  await expect.poll(() => messagesOf(frame).then((m) => m.filter((x) => x.type === 'sap:pause' || x.type === 'sap:resume').map((x) => x.type))).toEqual(['sap:pause', 'sap:resume', 'sap:pause']);
  await expect.poll(() => lastSample(page, 'play-exit').then((s) => s?.gameId), { timeout: GRACE_MS + 8_000 }).toBe(handleGame.id);
  expect((await lastSample(page, 'play-exit'))?.exit).toMatchObject({ reason: 'handle' });
  expect(await samplesOf(page, 'play-exit')).toHaveLength(1);
});

// The owner's feedback, 2026-12-11 ("on pause the user can swipe to another game"): a stopped drag-mode game's frame kept the
// swipe (its canvas takes vertical touches), so the only way on was the sticker's Next. The Paused dim is the app's own
// layer over the frame and lets the browser pan vertically, so a swipe on a stopped game is the feed's. Since 2026-12-22 a
// phone no longer stops a drag-mode game in place (Skip moves on); a keyboard's Escape does, and so does the pause corner
// of a game opened on its own.
test('drag mode: once stopped in place (Escape), a swipe over the stopped game pages on (the dim takes the finger, the scroller is unlocked), and the run closes once, after its grace, by the route that stopped it', async ({ page }) => {
  test.setTimeout(90_000);
  await record(page);
  await page.goto(`/?g=${handleGame.id}&debug=1`);
  const card = active(page);
  await expect(card).toHaveAttribute('data-handle', 'true');
  await expect(activeHost(page)).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  await play(page);
  await expect(feed(page)).toHaveAttribute('data-lock', 'true');
  await page.keyboard.press('Escape');
  await expect(card).toHaveAttribute('data-phase', 'paused');
  await expect(feed(page)).not.toHaveAttribute('data-lock', 'true');
  const dim = card.getByTestId('dim');
  expect(await dim.evaluate((el) => [getComputedStyle(el).pointerEvents, getComputedStyle(el).touchAction])).toEqual(['auto', 'pan-y pinch-zoom']);

  // A finger beside the Paused sticker, over the game: it lands on the dim (the app's document), not on the frame.
  const box = await card.boundingBox();
  if (!box) throw new Error('the card has no box');
  const from = { x: Math.round(box.x + 24), y: Math.round(box.y + box.height * 0.85) };
  expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.getAttribute('data-testid'), from)).toBe('dim');
  // A drag that rests before the lift (`restMs`): the headless shell leaves a flick's fling hanging over a still page (the
  // game is stopped, nothing draws; `helpers/gestures.ts`), and the snap that ends the swipe then never runs. A phone flings.
  await swipe(page, 'up', { from, distance: Math.round(box.height * 0.6), steps: 16, durationMs: 240, restMs: 200 });
  // The drag-mode game is the last one: the swipe lands on the closing card, and the paused run closes (once).
  await expect(page.getByTestId('feed-end').locator('..')).toHaveAttribute('data-active', 'true');
  await expect(cardAt(page, games.indexOf(handleGame))).toHaveAttribute('data-active', 'false');
  await expect(feed(page)).not.toHaveAttribute('data-lock', 'true');
  // The card that left keeps its stopped run for the grace (a swipe back would find it paused still); then the run closes
  // once, by the route that stopped it: Escape.
  await expect.poll(() => lastSample(page, 'play-exit').then((sample) => sample?.gameId), { timeout: GRACE_MS + 8_000 }).toBe(handleGame.id);
  expect((await lastSample(page, 'play-exit'))?.exit).toMatchObject({ reason: 'escape' });
  expect(await samplesOf(page, 'play-exit')).toHaveLength(1);
});
