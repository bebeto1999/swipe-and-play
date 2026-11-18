import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import { HISTORY_KEY_PREFIX, appHistory } from '../profile/history';
import { CHALLENGES_KEY_PREFIX, appChallenges } from '../social/challenges';

// Unmount every rendered tree between tests (globals are off, so Testing Library can't do it itself).
afterEach(() => {
  cleanup();
  // Step 30: every card records its runs in the app's play history (localStorage, per guest), and
  // jsdom keeps localStorage across the tests of a file: each test starts with none, so a best kept
  // by one test is never "beaten" by the next.
  try {
    for (const key of Object.keys(window.localStorage)) if (key.startsWith(HISTORY_KEY_PREFIX) || key.startsWith(CHALLENGES_KEY_PREFIX)) window.localStorage.removeItem(key);
  } catch {
    // No storage: the history lived in memory, and the reload below forgets it.
  }
  appHistory().reload();
  // Step 31: the challenges the cards keep, the same way.
  appChallenges().reload();
});
