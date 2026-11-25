import type { Page } from '@playwright/test';
import { adsOff } from './ads';
import { tipsDone } from './card';
import { offlineTold } from './chrome';

/**
 * The mood question (step 20's screen after Play as guest; since v1.1 step 5 `socmood` a card the feed
 * deals 4th to a player who has not answered, apps/web/src/taste/MoodCard.tsx). The answer (or a swipe
 * past the card) is kept in `TASTE_KEY`. Each Playwright test starts with empty storage, so a spec that
 * counts or names the feed's cards calls `skipTaste(page)` before `goto`: it seeds a skipped answer (no
 * moods, nothing steers the feed, no mood card), so the feed holds games only, as before. `skipWelcome`
 * calls it too (a returning visitor answered long ago). `mood.spec.ts` is the one spec that meets the card.
 */
export const TASTE_KEY = 'sap:taste';
/** What a Skip leaves on the device. */
export const SKIPPED_TASTE = JSON.stringify({ moods: [], skipped: true });

export async function skipTaste(page: Page) {
  await adsOff(page); // step 34: the older specs meet no ads (helpers/ads.ts)
  await offlineTold(page); // v1.1 step 1: nor the one-time offline note (helpers/chrome.ts)
  await tipsDone(page); // v2.0 step 10+: nor the first-games tips (helpers/card.ts)
  await page.addInitScript(
    ({ key, value }) => {
      try {
        // Only when nothing is kept yet: a spec that answers the screen keeps its answer across a reload.
        if (window.localStorage.getItem(key) === null) window.localStorage.setItem(key, value);
      } catch {
        // A sandboxed frame without storage: nothing to seed there.
      }
    },
    { key: TASTE_KEY, value: SKIPPED_TASTE },
  );
}
