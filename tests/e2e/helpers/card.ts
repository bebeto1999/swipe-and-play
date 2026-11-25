import { expect, type Locator, type Page } from '@playwright/test';
import { tap, type Point } from './gestures';

/**
 * v2.0 step 10+ (the owner's note "tap to play"): the feed card has no Play pill and its end state no Play
 * again and no Next. One tap on the card's screen plays (its tap layer, `[data-testid=card-tap]`, with
 * `data-on="preview"` while the card shows its preview); on the end state (`data-on="over"`) one tap plays
 * again once the layer takes taps (`data-armed="true"`, `REPLAY_GUARD_MS` after the run ended); a vertical
 * swipe pages on; a double tap likes. A single tap acts once the double-tap window (`DOUBLE_TAP_MS`) passed.
 * The card's quiet Play (`.card__play`), Play again and Next are the keyboard's and a screen reader's: in
 * the Tab order, out of sight until the keyboard focuses one (a finger cannot hit them).
 */
export const DOUBLE_TAP_MS = 280;
export const REPLAY_GUARD_MS = 600;

/** The card's tap layer (the card: its `article`, or the feed item holding it). */
export const cardTap = (card: Locator): Locator => card.getByTestId('card-tap');

/** Where a finger taps the card's screen: across the middle, 42% of the way down (clear of the sticker, the rail, the result and a tip). */
export async function screenSpot(card: Locator): Promise<Point> {
  const box = await cardTap(card).boundingBox();
  if (!box) throw new Error('the card shows no tap layer');
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height * 0.42) };
}

/** One tap on the card's screen in preview (loading counts): it plays once the double-tap window passed. */
export async function tapToPlay(page: Page, card: Locator) {
  await expect(cardTap(card)).toHaveAttribute('data-on', 'preview');
  await tap(page, await screenSpot(card));
}

/** One tap on the end state, once it takes taps: it plays again. */
export async function tapToReplay(page: Page, card: Locator) {
  await expect(cardTap(card)).toHaveAttribute('data-on', 'over');
  await expect(cardTap(card)).toHaveAttribute('data-armed', 'true');
  await tap(page, await screenSpot(card));
}

/** Two quick taps on one spot: a double tap (a like on a preview or an end state). */
export async function doubleTap(page: Page, at: Point) {
  await tap(page, at);
  await page.waitForTimeout(60);
  await tap(page, at);
}

/**
 * The first-games tips (`apps/web/src/feed/tutorial.ts`): a fresh browser meets "Tap to play" on its first
 * cards, "Tap to play again..." on its first end and "Double tap to like" on game 3's. `tipsDone(page)` seeds
 * the device's tutorial as finished before any page script runs (every frame, every navigation; harmless on
 * the game origin), so the older specs never meet a tip. `swipeArm` and `skipTaste` call it; `tutorial.spec.ts`
 * meets the tips on purpose.
 */
export const TUTORIAL_KEY = 'sap:tutorial';
export async function tipsDone(page: Page) {
  await page.addInitScript((key) => {
    try {
      window.localStorage.setItem(key, JSON.stringify({ v: 1, games: 3, done: ['play', 'again', 'like'] }));
    } catch {
      // A sandboxed frame without storage: nothing to seed there.
    }
  }, TUTORIAL_KEY);
}
