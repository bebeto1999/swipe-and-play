import type { Page } from '@playwright/test';
import { skipTaste } from './taste';
import { swipeArm } from './variant';

/**
 * The flag the app writes when a visitor chooses Play as guest (`WELCOME_KEY` in
 * apps/web/src/welcome/Welcome.tsx, step 15). Each Playwright test starts with empty storage, so
 * `/` opens on the welcome unless the flag is there.
 */
export const WELCOME_KEY = 'sap:welcomed';
/** The guest identity's storage key (`GUEST_KEY` in apps/web/src/identity/guest.ts). */
export const GUEST_KEY = 'sap:guest';

/**
 * A returning visitor: seeds the welcome flag before any page script runs (in every frame and on
 * every navigation, harmless on the game origin), so `/` opens on the feed (`swipeArm`: since part 4a the landing
 * is Home, `/?home=1` then), and a skipped mood question (step 20:
 * `skipTaste`; since v1.1 step 5 it keeps the mood card out of the feed). Call it before `goto`.
 */
export async function skipWelcome(page: Page) {
  await swipeArm(page);
  await welcomed(page);
}

/** The welcome flag and the skipped mood question alone (the landing left on Home, part 4a): what a Home spec seeds. */
export async function welcomed(page: Page) {
  await skipTaste(page);
  await page.addInitScript((key) => {
    try {
      window.localStorage.setItem(key, '1');
    } catch {
      // A sandboxed frame without storage: nothing to seed there.
    }
  }, WELCOME_KEY);
}
