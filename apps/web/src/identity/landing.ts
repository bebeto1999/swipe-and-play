import { CREATE_PARAMS } from '../create/route';
import { GAME_PARAM } from '../feed/session';
import { FEED_PARAM } from '../shell/tabs';

/**
 * Where a sign-in lands. `back` is the path and query kept on the device when the player left for Google (`Accounts.backFor`).
 * Part 4a (2026-12-09, the owner: the Instagram-style Home "becomes the landing page"): Home, as every other way in, with
 * two exceptions kept from the owner's earlier rule ("the first time a user arrives after log in, he lands on the feed"):
 *
 * - On a game (`back` names one: `?g=<id>`, a feed card's sign-in prompt): the Feed at that game (`/?feed=1&g=<id>`), so the
 *   player goes on with what they were doing.
 * - Create stays Create: the player signed in to make a game, and the studio is where they were going.
 * - Anything else, no `back`, or one that is not a same-origin path: Home (`/`).
 *
 * `main.tsx` puts this address in the bar before the first render (`returnUrl`), and marks the welcome as seen.
 */
export function landingAfterSignIn(back: string | null | undefined): string {
  if (!back || !back.startsWith('/') || back.startsWith('//')) return '/';
  let query: URLSearchParams;
  try {
    query = new URL(back, 'https://app.invalid').searchParams;
  } catch {
    return '/';
  }
  if (CREATE_PARAMS.some((name) => query.has(name))) return back;
  const game = query.get(GAME_PARAM);
  if (!game) return '/';
  return `/?${new URLSearchParams({ [FEED_PARAM]: '1', [GAME_PARAM]: game })}`;
}
