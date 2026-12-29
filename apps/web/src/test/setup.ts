import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import { forgetIndex } from '../catalog/keptIndex';
import { REPORTS_KEY_PREFIX, appReports } from '../moderation/reports';
import { HISTORY_KEY_PREFIX, appHistory } from '../profile/history';
import { REDUCE_MOTION_CLASS } from '../settings/motion';
import { SETTINGS_KEY, appSettings } from '../settings/prefs';
import { OFFLINE_TOLD_KEY } from '../shell/offline';
import { CHALLENGES_KEY_PREFIX, appChallenges } from '../social/challenges';
import { TUTORIAL_KEY, appTutorial } from '../feed/tutorial';
import { setAppUpdates } from '../updates/updates';

// v1.2 step 1: jsdom has no canvas (its getContext logs "Not implemented" and answers null). Publish draws the
// game's poster on one: answer null quietly, as jsdom would (a test that needs a canvas stubs its own).
if (typeof HTMLCanvasElement !== 'undefined') HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;

// What's new (2026-12-22): under Vitest the app has no update notes, so a returning visitor's tests open on the app as
// before; the notice's own tests pass theirs (the app's `updates` prop).
setAppUpdates([]);

// Unmount every rendered tree between tests (globals are off, so Testing Library can't do it itself).
afterEach(() => {
  cleanup();
  // Step 30: every card records its runs in the app's play history (localStorage, per guest), and
  // jsdom keeps localStorage across the tests of a file: each test starts with none, so a best kept
  // by one test is never "beaten" by the next. Step 32: the same for the hidden games and reports and
  // the settings (a game hidden or a sound turned off by one test never leaks into the next); v1.1 step 1:
  // the offline note's "told" mark.
  try {
    for (const key of Object.keys(window.localStorage)) if (key.startsWith(HISTORY_KEY_PREFIX) || key.startsWith(CHALLENGES_KEY_PREFIX) || key.startsWith(REPORTS_KEY_PREFIX) || key.startsWith('sap:waiting-runs:') || key === SETTINGS_KEY || key === OFFLINE_TOLD_KEY || key === TUTORIAL_KEY) window.localStorage.removeItem(key);
  } catch {
    // No storage: the history lived in memory, and the reload below forgets it.
  }
  appHistory().reload();
  // Step 31: the challenges the cards keep, the same way.
  appChallenges().reload();
  appReports().reload();
  appSettings().reload();
  // 2026-12-28: the game list one test's fetch answered is not the next one's.
  forgetIndex();
  // v2.0 step 10+: the first-games tips (a game played by one test is never the next one's first).
  appTutorial().reload();
  document.documentElement.classList.remove(REDUCE_MOTION_CLASS);
});
