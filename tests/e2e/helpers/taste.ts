import type { Page } from '@playwright/test';
import { adsOff } from './ads';
import { offlineTold } from './chrome';

/**
 * The mood-and-session screen (step 20, apps/web/src/taste/): a new player meets it once, right after
 * Play as guest, until it is answered (Start playing or Skip), and the answer is kept in `TASTE_KEY`.
 * Each Playwright test starts with empty storage, so a spec that goes from the welcome to the feed
 * calls `skipTaste(page)` before `goto`: it seeds a skipped answer (no moods, nothing steers the
 * feed), so Play as guest lands on the feed as before. `skipWelcome` calls it too (a returning
 * visitor answered long ago). `taste.spec.ts` is the one spec that meets the screen.
 */
export const TASTE_KEY = 'sap:taste';
/** What a Skip leaves on the device. */
export const SKIPPED_TASTE = JSON.stringify({ moods: [], skipped: true });

export async function skipTaste(page: Page) {
  await adsOff(page); // step 34: the older specs meet no ads (helpers/ads.ts)
  await offlineTold(page); // v1.1 step 1: nor the one-time offline note (helpers/chrome.ts)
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
