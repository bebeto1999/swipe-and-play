import type { Page } from '@playwright/test';
import { adsOff } from './ads';
import { tipsDone } from './card';
import { offlineTold } from './chrome';

/**
 * The swipe-versus-grid test (step 18): each guest's home after the welcome is the swipe feed or the
 * grid, drawn from the guest id (`apps/web/src/abtest/variant.ts`), so a fresh browser lands on either.
 * `swipeArm(page)` puts the page on the feed: a dev-build hook (`window.__sapVariant = 'swipe'`, set
 * before any page script runs, in every frame and on every navigation) that stands in for the split.
 * A `?variant=grid` or `?variant=swipe` in the URL, and an override stored by one, still win. The
 * welcome and order helpers (`skipWelcome`, `handOrder`, `feedSeed`) call it, so every spec written for
 * the feed stays on the feed; a spec about the test itself names its arm with `?variant=`.
 * Step 34: it also turns the placeholder ads off (`adsOff`), so the older specs meet no break; v1.1
 * step 1: and seeds the offline note as told (`offlineTold`, helpers/chrome.ts); v2.0 step 10+: and the
 * first-games tips as done (`tipsDone`, helpers/card.ts).
 */
export const VARIANT_KEY = 'sap:variant';

export async function swipeArm(page: Page) {
  await adsOff(page);
  await offlineTold(page);
  await tipsDone(page);
  await page.addInitScript(() => {
    window.__sapVariant = 'swipe';
  });
}

declare global {
  interface Window {
    __sapVariant?: string;
  }
}
