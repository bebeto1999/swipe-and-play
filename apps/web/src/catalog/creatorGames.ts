import { appSocial, type CreatorGameRow, type SocialSource } from '../social/creators';
import type { CatalogEntry } from './catalog';

/**
 * v1.1 step 3: published creator games in every player's app. The owner's review publishes a creator game
 * (`private.publish_game`); from then on `public.creator_games` hands its definition to anyone, and the app
 * adds it to the catalog it loaded (`loadCatalogIndex`), so the feed (the server's ranked deal names it),
 * the grid, Saved, the profile and the creator pages know it. Each definition is checked against its
 * template's schema and the creator rules in a LAZY chunk (`checkCreatorGame.ts`: zod stays out of the
 * main bundle) before it can play; it plays inline (`CatalogEntry.game`: GameHost hands it to the player
 * over the bridge, the same sandbox, the player's own check and media resolver), with no URL to prefetch.
 * One request per page load (the newest `CREATOR_GAMES_MAX`), never longer than `CREATOR_GAMES_WAIT_MS`
 * for the catalog (late, they join the next screen that loads it); without a server, none.
 */
export const CREATOR_GAMES_MAX = 50;
export const CREATOR_GAMES_WAIT_MS = 2500;

/** Rows checked in the lazy chunk; a row that does not pass its template's schema is dropped. */
export async function checkCreatorRows(rows: readonly CreatorGameRow[]): Promise<CatalogEntry[]> {
  if (!rows.length) return [];
  const { checkCreatorGame } = await import('./checkCreatorGame');
  return rows.flatMap((row) => {
    const entry = checkCreatorGame(row);
    return entry ? [entry] : [];
  });
}

let loaded: Promise<CatalogEntry[]> | null = null;
let loadedFrom: SocialSource | null = null;

/** The published creator games, once per page load (a failure reads as none). */
export function creatorEntries(source: SocialSource | null = appSocial()): Promise<CatalogEntry[]> {
  if (!source) return Promise.resolve([]);
  if (!loaded || loadedFrom !== source) {
    loadedFrom = source;
    loaded = source
      .creatorGames()
      .then((rows) => checkCreatorRows(rows.slice(0, CREATOR_GAMES_MAX)))
      .catch(() => []);
  }
  return loaded;
}

/** The same, but never waiting longer than `waitMs` (none yet then). */
export function creatorEntriesWithin(waitMs = CREATOR_GAMES_WAIT_MS, source: SocialSource | null = appSocial()): Promise<CatalogEntry[]> {
  if (!source) return Promise.resolve([]);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<CatalogEntry[]>((resolve) => {
    timer = setTimeout(() => resolve([]), waitMs);
  });
  return Promise.race([creatorEntries(source), late]).finally(() => clearTimeout(timer));
}

/** The catalog with the published creator games after it (an id the catalog has keeps the catalog's). */
export function withCreatorGames(games: readonly CatalogEntry[], creators: readonly CatalogEntry[]): CatalogEntry[] {
  if (!creators.length) return games as CatalogEntry[];
  const ids = new Set(games.map((game) => game.id));
  return [...games, ...creators.filter((game) => !ids.has(game.id))];
}

/** Tests only: forget the page's load. */
export function resetCreatorEntries(): void {
  loaded = null;
  loadedFrom = null;
}
