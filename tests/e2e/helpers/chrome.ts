import type { Locator, Page } from '@playwright/test';

/**
 * The shell's chrome (apps/web/src/shell/). v1.1 step 1 (`socnobar`): no top bar where a game owns the
 * screen (the feed, a game opened over a list); an opened game's Back is a small round over its top left
 * (`[data-testid=player-corner]`), fading in play. v1.1 step 2 (`soctabs`): a bottom tab bar
 * (`[data-testid=tab-bar]`, the navigation "Main": since part 4a Home, Feed, Create, Activity, Profile) on every
 * screen after onboarding, translucent over a game card and faded (inert) while a game plays; Saved is a tab of
 * the profile's grid (`[data-testid=profile-grid-tabs]`, 2026-12-09: Games, Liked, Saved) whose "See all saved"
 * (`[data-testid=profile-saved-all]`) swaps in the Saved screen, Settings an entry on the profile; mid-run an opened
 * game has a faint pause corner (`[data-testid=pause-corner]`). The screens that are not a game keep the
 * 56px wordmark bar (`header.topbar`, the banner).
 */
export const OFFLINE_TOLD_KEY = 'sap:offline-told';

export type TabName = 'Home' | 'Feed' | 'Create' | 'Activity' | 'Profile';

/** The bottom tab bar. */
export const tabBar = (page: Page): Locator => page.getByTestId('tab-bar');

/** A tab of the bar, by its word. */
export function tab(page: Page, name: TabName): Locator {
  return tabBar(page).getByRole('link', { name, exact: true });
}

/** A tab of the profile's grid (2026-12-09): Games, Liked, Saved. */
export function profileGridTab(page: Page, name: 'Games' | 'Liked' | 'Saved'): Locator {
  return page.getByTestId('profile-grid-tabs').getByRole('tab', { name, exact: true });
}

/**
 * Saved or Profile, as the specs before v1.1 step 2 named them: the Profile tab, or the Saved grid tab's "See all saved" on
 * the profile (open the profile and its Saved tab first: `openSaved`).
 */
export function entry(page: Page, name: 'Saved' | 'Profile'): Locator {
  return name === 'Profile' ? tab(page, 'Profile') : page.getByTestId('profile-saved-all');
}

/** The Saved list from anywhere with the tab bar: the Profile tab, its Saved grid tab, then See all saved. */
export async function openSaved(page: Page, click: (target: Locator) => Promise<void> = (target) => target.click()) {
  await click(tab(page, 'Profile'));
  await page.getByTestId('profile').waitFor();
  await click(profileGridTab(page, 'Saved'));
  await click(entry(page, 'Saved'));
  await page.getByTestId('saved').waitFor();
}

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
  // What's new (2026-12-22): nor the update notice, a sheet over a returning visitor's first open after an update.
  await updatesSeen(page);
}

/** Where a device keeps the newest update note it has seen (`UPDATES_SEEN_KEY` in apps/web/src/updates/updates.ts). */
export const UPDATES_SEEN_KEY = 'sap:updates-seen';
/** A day after every update: ids sort by date, so nothing is ever newer (`updatesSince`). */
export const UPDATES_ALL_SEEN = '9999-12-31';

/**
 * The update notice ("What's new", `apps/web/src/updates/`) comes up as a sheet over the app at a returning visitor's
 * first open after an update, and the app under it is inert until it is closed. `updatesSeen(page)` seeds the device's
 * "seen" mark before any page script runs, so the specs never meet it; `offlineTold` calls it (so `swipeArm` and
 * `skipTaste` do, and every spec using a helper). Only where nothing is kept yet: a spec that meets the notice on
 * purpose removes the key first and keeps what the app writes.
 */
export async function updatesSeen(page: Page) {
  await page.addInitScript(
    ({ key, value }) => {
      try {
        if (window.localStorage.getItem(key) === null) window.localStorage.setItem(key, value);
      } catch {
        // A sandboxed frame without storage: nothing to seed there.
      }
    },
    { key: UPDATES_SEEN_KEY, value: UPDATES_ALL_SEEN },
  );
}
