import { HOUSE_HANDLE } from './creators';
import type { Say } from './i18n';
import { APP_NAME } from './index';

/**
 * What the preview of a shared link says in a chat or a post (2026-12-29): the server writes these into the page
 * (`apps/server/src/linkPage.ts`), in the language the link carries (`links.ts`). The app's own sentences where it has
 * them. A creator's game and a player's name are their own words, never translated; whoever writes them into a page
 * escapes them.
 */
export interface LinkCard {
  title: string;
  line: string;
  /** What the picture shows, for whoever cannot see it. */
  alt: string;
}

export interface LinkGame {
  title: string;
  /** Its line under the title in the feed; null: it has none. */
  line: string | null;
  /** A game of the house: its line is in the word list too. */
  house: boolean;
}

/** A game's best score as everybody sees it on its card; `handle` null: "a player". */
export interface LinkBest {
  score: number;
  handle: string | null;
}

/** The app itself: the bare address, and every link there is nothing (more) to say about. */
export function appCard({ t }: Say): LinkCard {
  return { title: APP_NAME, line: t('Swipe. Play. No more choosing.'), alt: t`A few of the games on ${APP_NAME}` };
}

/** The house's account goes by its name, as in the app. */
const nameOf = (handle: string): string => (handle === HOUSE_HANDLE ? APP_NAME : `@${handle}`);

const gameLine = ({ t }: Say, game: LinkGame): string => (game.line === null ? t`Play ${game.title} on ${APP_NAME}` : game.house ? t(game.line) : game.line);
const gameAlt = ({ t }: Say, game: LinkGame): string => t`A picture from the game ${game.title}`;

/** A game: its name, the best score to beat when it is known, its line. */
export function gameCard(say: Say, game: LinkGame, best: LinkBest | null = null): LinkCard {
  const { t, num } = say;
  const line = gameLine(say, game);
  const record = best ? t`Best score: ${num(Math.round(best.score))} by ${best.handle ? nameOf(best.handle) : t('a player')}.` : null;
  return { title: game.title, line: record ? `${record} ${line}` : line, alt: gameAlt(say, game) };
}

/** A friend's challenge: the score to beat, then what the game is. */
export function challengeCard(say: Say, game: LinkGame, target: number): LinkCard {
  const { t, num } = say;
  return { title: t`Beat ${num(target, { maximumFractionDigits: 0 })} on ${game.title}`, line: gameLine(say, game), alt: gameAlt(say, game) };
}

/** A player's page, in Share profile's words; the picture is the app's own (a face never leaves the app this way). */
export function creatorCard(say: Say, handle: string): LinkCard {
  const { t } = say;
  const who = nameOf(handle);
  return { title: handle === HOUSE_HANDLE ? APP_NAME : t`${who} on ${APP_NAME}`, line: t`See ${who}’s games on ${APP_NAME}`, alt: appCard(say).alt };
}
