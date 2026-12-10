import type { Page } from '@playwright/test';
import { adsOff } from './ads';
import { tipsDone } from './card';
import { offlineTold } from './chrome';

/**
 * The specs written for a feed at `/`. Since part 4a (2026-12-09) every player lands on the Instagram-style Home (the
 * step 18 swipe-versus-grid test that chose between the feed and the grid ended with it), so `swipeArm(page)` (its name
 * kept from that test) puts the page's landing on the Feed again: a dev-build hook (`window.__sapLanding = 'feed'`,
 * `apps/web/src/shell/tabs.ts` `landingTab`, set before any page script runs, in every frame and on every navigation).
 * Home is then `/?home=1`. The welcome and order helpers (`skipWelcome`, `handOrder`, `feedSeed`) call it, so every spec
 * written for the feed stays on the feed; a spec about Home (`home.spec.ts`) does not call it.
 * Step 34: it also turns the placeholder ads off (`adsOff`), so the older specs meet no break; v1.1
 * step 1: and seeds the offline note as told (`offlineTold`, helpers/chrome.ts); v2.0 step 10+: and the
 * first-games tips as done (`tipsDone`, helpers/card.ts).
 */
export async function swipeArm(page: Page) {
  await quietApp(page);
  await feedLanding(page);
}

/** No placeholder ads, the offline note told, the first-games tips done: what `swipeArm` sets, the landing left on Home. */
export async function quietApp(page: Page) {
  await adsOff(page);
  await offlineTold(page);
  await tipsDone(page);
}

/** The landing on the Feed alone (no ads, tips or notes changed). */
export async function feedLanding(page: Page) {
  await page.addInitScript(() => {
    window.__sapLanding = 'feed';
  });
}

declare global {
  interface Window {
    __sapLanding?: string;
  }
}
