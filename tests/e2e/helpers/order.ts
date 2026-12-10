import type { Page } from '@playwright/test';
import { swipeArm } from './variant';

/**
 * The feed's order (step 17): a fresh session deals the catalog in a seeded shuffle with a variety
 * opening (`apps/web/src/feed/order.ts`, `session.ts`). Specs that name cards by their place in the
 * catalog (`games[0]`, the clip games at indexes 3, 4 and 8, `rope-drop` last) call `handOrder` before
 * `goto`; a spec that only needs "the card in view" can read its id instead and keep the shuffle.
 * Both helpers are dev-build hooks (the e2e runs on the dev servers), set before any page script
 * runs, in every frame and on every navigation (harmless on the game origin).
 */

/** The catalog's hand order, as `?order=hand` gives it: sets `window.__sapFeedOrder = 'hand'`. */
export async function handOrder(page: Page) {
  await swipeArm(page); // the feed's specs: the feed at `/` (part 4a's dev hook)
  await page.addInitScript(() => {
    window.__sapFeedOrder = 'hand';
  });
}

/** A fixed seed for the session's shuffle (it wins over a seed the tab session stored): sets `window.__sapFeedSeed`. */
export async function feedSeed(page: Page, seed: number) {
  await swipeArm(page);
  await page.addInitScript((value) => {
    window.__sapFeedSeed = value;
  }, seed);
}

declare global {
  interface Window {
    __sapFeedOrder?: string;
    __sapFeedSeed?: number;
  }
}
