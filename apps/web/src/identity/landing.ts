import { CREATE_PARAMS } from '../create/route';
import { GAME_PARAM } from '../feed/session';
import { FEED_PARAM } from '../shell/tabs';

/**
 * Where a sign-in lands (2026-12-09, the owner: "the first time a user arrives after log in, he lands on the feed").
 * `back` is the path and query kept on the device when the player left for Google (`Accounts.backFor`).
 *
 * - The feed (`/?feed=1`: the feed tab whatever the home test's arm), on the game the player was on when `back` names one
 *   (`?g=<id>`, a feed card's sign-in prompt), else from the top.
 * - Create stays Create: the player signed in to make a game, and the studio is where they were going.
 * - No `back`, or one that is not a same-origin path: the feed.
 *
 * `main.tsx` puts this address in the bar before the first render (`returnUrl`), and marks the welcome as seen.
 */
export function landingAfterSignIn(back: string | null | undefined): string {
  const feed = new URLSearchParams({ [FEED_PARAM]: '1' });
  if (!back || !back.startsWith('/') || back.startsWith('//')) return `/?${feed}`;
  let query: URLSearchParams;
  try {
    query = new URL(back, 'https://app.invalid').searchParams;
  } catch {
    return `/?${feed}`;
  }
  if (CREATE_PARAMS.some((name) => query.has(name))) return back;
  const game = query.get(GAME_PARAM);
  if (game) feed.set(GAME_PARAM, game);
  return `/?${feed}`;
}
