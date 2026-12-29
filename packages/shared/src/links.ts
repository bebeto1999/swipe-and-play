import { decodeChallenge, encodeChallenge, isChallengeGame, type Challenge } from './challenge';
import { isHandle } from './creators';
import { isLanguage, type Language } from './i18n';

/**
 * The links people share from the app (2026-12-29), written and read in one place: the web app makes them, the server
 * reads them to say in the page what a chat's or a post's preview shows (`apps/server/src/linkPage.ts`).
 *
 *   /?g=<id>&s=share                    a game: Share, a shared run, a story's game, a milestone of plays
 *   /?g=<id>&c=<token>&s=challenge      a friend's challenge (`challenge.ts`)
 *   /?creator=<handle>                  a player's page: Share profile, a milestone of followers
 *   &l=fr                               the sharer's app is in French
 *
 * What reads a link for its preview says no language, so the link carries the sharer's, only when it is not English. It
 * says the language of the preview and nothing else: the app of whoever opens the link stays in their own language, and
 * takes `l` out of the address bar with the other arrival marks.
 */
export const LINK_GAME_PARAM = 'g';
export const LINK_ARRIVAL_PARAM = 's';
export const LINK_CHALLENGE_PARAM = 'c';
export const LINK_CREATOR_PARAM = 'creator';
export const LINK_LANGUAGE_PARAM = 'l';

export type AppLink = { kind: 'app' } | { kind: 'game'; game: string } | { kind: 'challenge'; challenge: Challenge } | { kind: 'creator'; handle: string };

/** The address of a link as the app shares it: absolute, on `origin`, nothing in it but the parameters above. */
export function linkAddress(link: AppLink, origin: string, language: Language = 'en'): string {
  const url = new URL('/', origin);
  const set = (name: string, value: string) => url.searchParams.set(name, value);
  if (link.kind === 'game') {
    set(LINK_GAME_PARAM, link.game);
    set(LINK_ARRIVAL_PARAM, 'share');
  } else if (link.kind === 'challenge') {
    set(LINK_GAME_PARAM, link.challenge.game);
    set(LINK_CHALLENGE_PARAM, encodeChallenge(link.challenge));
    set(LINK_ARRIVAL_PARAM, 'challenge');
  } else if (link.kind === 'creator') set(LINK_CREATOR_PARAM, link.handle);
  if (language !== 'en') set(LINK_LANGUAGE_PARAM, language);
  return url.toString();
}

/**
 * What an address of the app opens, as the app itself decides it: a player's page lies over everything else, a game's link
 * is that game (copied from the address bar too, `/?feed=1&g=<id>`), a challenge only when its token reads and is for that
 * game (else the game alone, as the app does). Any other address is the app. The ids are only well formed here: whether
 * there is such a game or player is for whoever asks.
 */
export function readLink(query: URLSearchParams): { link: AppLink; language: Language } {
  const said = query.get(LINK_LANGUAGE_PARAM);
  const language = isLanguage(said) ? said : 'en';
  const handle = query.get(LINK_CREATOR_PARAM);
  if (isHandle(handle)) return { link: { kind: 'creator', handle }, language };
  const game = query.get(LINK_GAME_PARAM);
  if (!isChallengeGame(game)) return { link: { kind: 'app' }, language };
  const token = query.get(LINK_CHALLENGE_PARAM);
  const read = token === null ? null : decodeChallenge(token, game);
  return { link: read?.ok ? { kind: 'challenge', challenge: read.challenge } : { kind: 'game', game }, language };
}
