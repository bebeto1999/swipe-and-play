import { t, tn } from '@sap/shared/i18n';
import { HOUSE_HANDLE, holderName, recordScore, type GameRecord } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import type { HomeShelves } from './homeSource';
import { postSourcesOf } from './PostMedia';

/**
 * Home B's shelves (2026-12-10, the owner's pick "B with Teasers"; `docs/home-b-and-teasers.md` "Part 1: Home B"), pure:
 * the game of the day, Trending this week and Crowns up for grabs, over the games the app can show.
 *
 * The server answers all three (`home_shelves`, `homeSource.ts`); its games are matched to the app's entries here, a game
 * the app cannot show is left out. Without the server (tests, the seeded dev build, an outage, before the migration) the
 * device fills them from the catalog it has (`localShelves`): a house game of the day turned by the UTC date (the device
 * knows no numbers: "too little data, a house game"), the session's order as what trends (no plays: the device has no
 * counts), and no crowns (no best is known without the server).
 */

/** A shelf's game and what the shelf says about it. */
export interface ShelfDay {
  entry: CatalogEntry;
  /** Its shown best ("Best · @sam · 1,300"), or null. */
  best: GameRecord | null;
}

export interface ShelfTrend {
  entry: CatalogEntry;
  /** Plays in the last 7 days; null where the counts may not show (or the device has none). */
  plays: number | null;
}

export interface ShelfCrown {
  entry: CatalogEntry;
  best: GameRecord;
}

export interface ShelvesView {
  day: ShelfDay | null;
  trending: ShelfTrend[];
  crowns: ShelfCrown[];
  /** Whose they are: the server's answer, or the device's own fill. */
  from: 'server' | 'device';
}

/** The shelf shows this many trending games ("See all" lists every one), the first three ranked "#1" to "#3". */
export const TRENDING_SHELF = 10;
export const RANKED = 3;
/** The device's own trending list, at most. */
export const TRENDING_LOCAL = 30;
/** Crowns up for grabs shows this many big cards (This week's crowns lists every one). */
export const CROWNS_SHELF = 10;

const DAY_MS = 24 * 60 * 60 * 1000;
/** A Monday the turns count from (the server's `private.home_day_pick` counts from the same day). */
const TURN_FROM = Date.UTC(2000, 0, 3);

/** The days since 2000-01-03 of a UTC day (`YYYY-MM-DD`): the game of the day's turn. */
export function dayTurn(today: string): number {
  const at = Date.parse(`${today}T00:00:00Z`);
  return Number.isFinite(at) ? Math.floor((at - TURN_FROM) / DAY_MS) : 0;
}

const hasArt = (entry: CatalogEntry): boolean => {
  const sources = postSourcesOf(entry);
  return sources.pictures.length > 0 || sources.videos.length > 0;
};

/**
 * The device's game of the day: a house game, one with a picture or a clip first (any game when the house has none, again
 * one with art first), the same on every device with this catalog for one UTC day, turning with the date.
 */
export function localDayGame(games: readonly CatalogEntry[], today: string): CatalogEntry | null {
  const byId = [...games].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const house = byId.filter((entry) => entry.creatorHandle === HOUSE_HANDLE);
  const pools = [house.filter(hasArt), house, byId.filter(hasArt), byId];
  const pool = pools.find((list) => list.length > 0);
  if (!pool) return null;
  const turn = dayTurn(today);
  return pool[((turn % pool.length) + pool.length) % pool.length] ?? null;
}

/** The device's shelves over `games` (already in the session's order). */
export function localShelves(games: readonly CatalogEntry[], today: string): ShelvesView {
  const day = localDayGame(games, today);
  return {
    day: day ? { entry: day, best: null } : null,
    trending: games.slice(0, TRENDING_LOCAL).map((entry) => ({ entry, plays: null })),
    crowns: [],
    from: 'device',
  };
}

/** The games an answer names (the ones the app may still have to read: a Studio game the catalog lacks). */
export function shelfGameIds(answer: HomeShelves): string[] {
  const ids = [...(answer.dayGame ? [answer.dayGame.game] : []), ...answer.trending.map((item) => item.game), ...answer.crowns.map((item) => item.game)];
  return ids.filter((id, i) => ids.indexOf(id) === i);
}

/** The server's answer over the games the app has (a game it cannot show is left out). */
export function shelvesFrom(answer: HomeShelves, byId: ReadonlyMap<string, CatalogEntry>): ShelvesView {
  const dayEntry = answer.dayGame ? byId.get(answer.dayGame.game) : undefined;
  return {
    day: dayEntry && answer.dayGame ? { entry: dayEntry, best: answer.dayGame.best } : null,
    trending: answer.trending.flatMap((item) => {
      const entry = byId.get(item.game);
      return entry ? [{ entry, plays: item.plays }] : [];
    }),
    crowns: answer.crowns.flatMap((item) => {
      const entry = byId.get(item.game);
      return entry ? [{ entry, best: item.best }] : [];
    }),
    from: 'server',
  };
}

/** The shelves without the games (or creators) reported on this device: they leave at once, as the posts do. */
export function visibleShelves(view: ShelvesView, hidden: (entry: CatalogEntry) => boolean): ShelvesView {
  return {
    day: view.day && !hidden(view.day.entry) ? view.day : null,
    trending: view.trending.filter((item) => !hidden(item.entry)),
    crowns: view.crowns.filter((item) => !hidden(item.entry)),
    from: view.from,
  };
}

/**
 * The crowns shown as big cards: at most `CROWNS_SHELF`, without the game of the day (its own big card is right below, the
 * same clip twice in a row would look like a mistake) unless it is the only one. The full list keeps it.
 */
export function crownCards(view: Pick<ShelvesView, 'day' | 'crowns'>): ShelfCrown[] {
  const others = view.crowns.filter((item) => item.entry.id !== view.day?.entry.id);
  return (others.length > 0 ? others : view.crowns).slice(0, CROWNS_SHELF);
}

/** "640 plays" (a tile's line). */
export const playsLine = (n: number): string => tn(n, '{n} play', '{n} plays');

/** A crown's line: "Best 66 · @yacinee" ("a player" without a handle). */
export const crownLine = (best: Pick<GameRecord, 'score' | 'holder' | 'mine'>): string => t`Best ${recordScore(best.score ?? 0)} · ${holderName(best)}`;
