import { expect, test, type Page } from '@playwright/test';
import { adsOff } from './helpers/ads';
import { DOUBLE_TAP_MS, REPLAY_GUARD_MS, TUTORIAL_KEY, cardTap, doubleTap, screenSpot, tapToPlay } from './helpers/card';
import { offlineTold } from './helpers/chrome';
import { livePreviews } from './helpers/clips';
import { POP_PARADE, SKY_RUNNER, frameOf, gameAt as game } from './helpers/games';
import { swipe, tap } from './helpers/gestures';
import { handOrder } from './helpers/order';
import { TASTE_KEY, SKIPPED_TASTE } from './helpers/taste';
import { WELCOME_KEY, skipWelcome } from './helpers/welcome';

// v2.0 step 10+ (the owner's note "tap to play"), on a phone: the feed card has no Play pill; one tap on
// the screen plays, the end state (win or loss) has no Play again and no Next: a tap plays again, a swipe
// goes on to the next card, a double tap likes (the heart burst); and a new player's first three games carry
// three tips ("Tap to play", "Tap to play again, swipe up for the next", "Double tap to like"), each shown
// until its moment passed and never again, skippable. The merge with mMiner (2026-12-08): the first card in the
// hand order is Pop Parade, which ends on its own without input; the second, Meldrop, never does, so the tips'
// games 2 and 3 are opened by deep link (`/?g=`, in place in the hand order): Sky Runner and Pop Parade, both
// ending on their own (nothing here asserts "still playing" after a wait).

type Seen = { type: string; [key: string]: unknown };
declare global {
  interface Window {
    __tapMessages: Seen[];
  }
}

const READY_BUDGET_MS = 10_000;
const OVER_BUDGET_MS = 30_000;

const activeCard = (page: Page) => page.locator('[data-testid="game-card"][data-active="true"]');
const activeTitle = (page: Page) => activeCard(page).getByRole('heading', { level: 2 });
const tutorialOf = (page: Page) => page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) ?? 'null') as { games: number; done: string[] } | null, TUTORIAL_KEY);
const exitsOf = (page: Page) =>
  page.evaluate(() => ((window as unknown as { __sapPerf?: { samples(): { metric: string; gameId: string | null; exit?: { reason: string } }[] } }).__sapPerf?.samples() ?? []).filter((s) => s.metric === 'play-exit').map((s) => `${s.gameId}:${s.exit?.reason}`));

/** Every `sap:*` message a window receives (the page: the game's; a game frame: the host's). */
async function record(page: Page) {
  await page.addInitScript(() => {
    window.__tapMessages = [];
    window.addEventListener('message', (event) => {
      const data = event.data as { type?: unknown };
      if (typeof data?.type === 'string' && data.type.startsWith('sap:')) window.__tapMessages.push({ ...(event.data as Record<string, unknown>), type: data.type });
    });
  });
}
const messagesOf = (where: Page | NonNullable<ReturnType<typeof frameOf>>) => where.evaluate(() => window.__tapMessages);

/** A thumb swipe up the feed (on to the next card), 60% of its height. */
async function swipeOn(page: Page) {
  const box = await page.getByTestId('feed').boundingBox();
  if (!box) throw new Error('the feed has no box');
  await swipe(page, 'up', { from: { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height * 0.65) }, distance: Math.round(box.height * 0.6), steps: 16, durationMs: 240 });
}

/** The card's game runs to its end on its own (Pop Parade's balloons escape; Sky Runner runs into a gap). */
async function untilOver(page: Page) {
  await expect(activeCard(page)).toHaveAttribute('data-phase', 'playing');
  await expect(activeCard(page).getByTestId('over')).toBeVisible({ timeout: OVER_BUDGET_MS });
}

test.describe('tap to play, tap to play again, swipe on, double tap to like', () => {
  test.beforeEach(async ({ page }) => {
    await skipWelcome(page);
    await handOrder(page);
    await livePreviews(page);
    await record(page);
  });

  test('one tap plays; the end state has no Play again or Next: a double tap likes, a tap plays again, a swipe goes on', async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto('/?debug=1');
    const card = activeCard(page);
    await expect(activeTitle(page)).toHaveText(game(0).title);
    await expect(card.locator('[data-testid="game-host"]')).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
    const frame = frameOf(page, game(0).id);
    if (!frame) throw new Error('the first game has no frame');

    // No pill: the screen takes the tap, which plays once the double-tap window passed.
    await expect(cardTap(card)).toHaveAttribute('data-on', 'preview');
    const spot = await screenSpot(card);
    await tap(page, spot);
    await page.waitForTimeout(DOUBLE_TAP_MS / 3);
    await expect.poll(() => messagesOf(frame)).toContainEqual(expect.objectContaining({ type: 'sap:mode', mode: 'play' }));
    await untilOver(page);

    // The end state: the score and the result, no Play again and no Next on screen (the keyboard's quiet pair).
    const over = card.getByTestId('over');
    await expect(over.locator('.card__figure')).toBeVisible();
    for (const name of ['Play again', 'Next']) {
      const quiet = await over.getByRole('button', { name, exact: true }).boundingBox();
      expect(quiet === null || quiet.width < 2, `${name} is out of sight`).toBe(true);
    }
    await expect(cardTap(card)).toHaveAttribute('data-on', 'over');
    await expect(cardTap(card)).toHaveAttribute('data-armed', 'true', { timeout: REPLAY_GUARD_MS * 4 });

    // A double tap on the end state likes the game (the heart where it landed) and does not play again.
    const like = card.getByRole('button', { name: /^Like/ });
    await expect(like).toHaveAttribute('aria-pressed', 'false');
    const restarts = async () => (await messagesOf(frame)).filter((m) => m.type === 'sap:restart').length;
    await doubleTap(page, spot);
    await expect(like).toHaveAttribute('aria-pressed', 'true');
    await expect(card.getByTestId('heart-burst')).toHaveCount(1);
    await page.waitForTimeout(DOUBLE_TAP_MS * 2);
    await expect(card).toHaveAttribute('data-phase', 'over');
    expect(await restarts(), 'a double tap is a like, never a replay').toBe(0);

    // A tap on the end state (a tap on the result sticker's words counts too) plays again.
    const words = await over.locator('.card__result-line').boundingBox();
    if (!words) throw new Error('no result line');
    await tap(page, { x: Math.round(words.x + 12), y: Math.round(words.y + words.height / 2) });
    await expect.poll(restarts).toBe(1);
    await expect(card).toHaveAttribute('data-phase', 'playing');
    await untilOver(page);
    await expect.poll(() => exitsOf(page)).toEqual([`${game(0).id}:over`, `${game(0).id}:over`]);

    // A swipe on from the end state: the next card, in preview, its own tap layer up.
    await swipeOn(page);
    await expect(activeTitle(page)).toHaveText(game(1).title);
    await expect(activeCard(page)).toHaveAttribute('data-phase', /preview|loading/);
    await expect(cardTap(activeCard(page))).toHaveAttribute('data-on', 'preview');
    expect(await exitsOf(page), 'leaving a result is navigation: no further exit').toHaveLength(2);
  });

  test('the keyboard keeps its controls: Tab finds the quiet Play, seen while focused; Enter plays', async ({ page }) => {
    await page.goto('/?debug=1');
    const card = activeCard(page);
    await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
    const play = card.getByRole('button', { name: 'Play', exact: true });
    for (let i = 0; i < 8; i += 1) {
      await page.keyboard.press('Tab');
      if (await play.evaluate((el) => el === document.activeElement)) break;
    }
    await expect(play).toBeFocused();
    const shown = await play.boundingBox();
    expect(shown?.height ?? 0, 'the pill again while the keyboard is on it').toBeGreaterThanOrEqual(48);
    await page.keyboard.press('Enter');
    await expect(card).toHaveAttribute('data-phase', 'playing');
  });
});

test.describe('the first-games tips', () => {
  // A new player on the feed: welcomed, the mood question skipped, the hand order, no ads, the offline note
  // told: everything a returning visitor has but the tips (no `tipsDone`).
  test.beforeEach(async ({ page }) => {
    await adsOff(page);
    await offlineTold(page);
    await livePreviews(page);
    await page.addInitScript(
      ({ welcome, taste, skipped }) => {
        (window as unknown as { __sapVariant?: string }).__sapVariant = 'swipe';
        (window as unknown as { __sapFeedOrder?: string }).__sapFeedOrder = 'hand';
        try {
          window.localStorage.setItem(welcome, '1');
          if (window.localStorage.getItem(taste) === null) window.localStorage.setItem(taste, skipped);
        } catch {
          // A sandboxed frame without storage.
        }
      },
      { welcome: WELCOME_KEY, taste: TASTE_KEY, skipped: SKIPPED_TASTE },
    );
  });

  test('game 1 says Tap to play, the first end Tap to play again, swipe up for the next, game 3 Double tap to like; each once, then never again', async ({ page }) => {
    test.setTimeout(180_000);
    await page.goto('/?debug=1');
    const card = activeCard(page);
    await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });

    // Game 1, in preview: the first tip, drawn for the eye (the card's quiet Play stays the keyboard's).
    const tip = page.locator('[data-active="true"] [data-testid="tip"]');
    await expect(tip).toHaveAttribute('data-tip', 'play');
    await expect(tip).toHaveText('Tap to play');
    await expect(tip).toHaveAttribute('aria-hidden', 'true');
    await tapToPlay(page, card);
    await expect(card).toHaveAttribute('data-phase', 'playing');
    await expect(tip, 'never during play').toHaveCount(0);
    expect(await tutorialOf(page)).toEqual({ v: 1, games: 1, done: ['play'] });
    await untilOver(page);

    // The first end: tap to play again, swipe for the next (once the end takes taps).
    await expect(tip).toHaveAttribute('data-tip', 'again');
    await expect(tip).toHaveText('Tap to play again, swipe up for the next');
    await swipeOn(page);
    await expect(activeTitle(page)).toHaveText(game(1).title);
    await expect.poll(() => tutorialOf(page)).toEqual({ v: 1, games: 1, done: ['play', 'again'] });
    // The next card's preview: no tip.
    await expect(activeCard(page)).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
    await page.waitForTimeout(1000);
    await expect(tip).toHaveCount(0);

    // Game 2 (Meldrop never ends without input: Sky Runner, opened in place, does): no tip on its preview or its end.
    await page.goto(`/?g=${SKY_RUNNER.id}&debug=1`);
    await expect(activeTitle(page)).toHaveText(SKY_RUNNER.title);
    await expect(activeCard(page)).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
    await page.waitForTimeout(1000);
    await expect(tip).toHaveCount(0);
    await tapToPlay(page, activeCard(page));
    await untilOver(page);
    await page.waitForTimeout(REPLAY_GUARD_MS + 200);
    await expect(tip).toHaveCount(0);
    expect(await tutorialOf(page)).toEqual({ v: 1, games: 2, done: ['play', 'again'] });

    // Game 3 (Pop Parade again, opened from its preview: a game, not a replay): its end teaches the double tap, which likes and ends the lesson.
    await page.goto(`/?g=${POP_PARADE.id}&debug=1`);
    await expect(activeTitle(page)).toHaveText(POP_PARADE.title);
    await expect(activeCard(page)).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
    await tapToPlay(page, activeCard(page));
    await untilOver(page);
    await expect(tip).toHaveAttribute('data-tip', 'like');
    await expect(tip).toHaveText('Double tap to like');
    await doubleTap(page, await screenSpot(activeCard(page)));
    await expect(activeCard(page).getByRole('button', { name: /^Like/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(tip).toHaveCount(0);
    await expect.poll(() => tutorialOf(page)).toEqual({ v: 1, games: 3, done: ['play', 'again', 'like'] });

    // Never again: a new app open shows the first card with no tip.
    await page.reload();
    await expect(activeCard(page)).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
    await page.waitForTimeout(1200);
    await expect(tip).toHaveCount(0);
  });

  test('Skip the tips ends them all for good, and plays nothing', async ({ page }) => {
    await page.goto('/?debug=1');
    const card = activeCard(page);
    await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
    const tip = card.getByTestId('tip');
    await expect(tip).toHaveAttribute('data-tip', 'play');
    const skip = await tip.getByTestId('tip-skip').boundingBox();
    if (!skip) throw new Error('no skip');
    await tap(page, { x: Math.round(skip.x + skip.width / 2), y: Math.round(skip.y + skip.height / 2) });
    await expect(tip).toHaveCount(0);
    await page.waitForTimeout(DOUBLE_TAP_MS * 2);
    await expect(card).toHaveAttribute('data-phase', 'preview');
    expect(await tutorialOf(page)).toEqual({ v: 1, games: 0, done: ['play', 'again', 'like'] });
  });
});
