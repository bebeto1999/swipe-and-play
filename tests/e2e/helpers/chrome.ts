import type { Locator, Page } from '@playwright/test';

/**
 * The shell's chrome since v1.1 step 1 (`socnobar`, apps/web/src/shell/): no top bar where a game owns
 * the screen (the feed, a game opened over a list); there Saved and Profile are small overlay icons over
 * the card's top right (`[data-testid=overlay-icons]`) and an opened game's Back one over its top left
 * (`[data-testid=player-overlay]`). The icons fade (and are inert) while the game plays. Every other
 * screen keeps its 56px top bar (`header.topbar`, the banner).
 */
export const OFFLINE_TOLD_KEY = 'sap:offline-told';

/** Saved or Profile wherever the screen shows it: the top bar's entry, or the feed's overlay icon. */
export function entry(page: Page, name: 'Saved' | 'Profile'): Locator {
  return page.locator('header.topbar, [data-testid="overlay-icons"]').getByRole('link', { name, exact: true });
}

/** The feed's overlay icons (Saved, Profile). */
export const overlayIcons = (page: Page): Locator => page.getByTestId('overlay-icons');

/**
 * "Offline ready" is a one-time note (`shell/OfflineToast.tsx`), shown a few seconds into a fresh
 * browser's first visit when the dev service worker installs: over the top of whatever a spec is doing.
 * `offlineTold(page)` seeds the device's "told" mark before any page script runs (every frame, every
 * navigation; harmless on the game origin), so the older specs never meet it. `swipeArm` and
 * `skipTaste` call it (so every spec using a helper does); `chrome.spec.ts` meets the note on purpose.
 */
export async function offlineTold(page: Page) {
  await page.addInitScript((key) => {
    try {
      window.localStorage.setItem(key, '1');
    } catch {
      // A sandboxed frame without storage: nothing to seed there.
    }
  }, OFFLINE_TOLD_KEY);
}
