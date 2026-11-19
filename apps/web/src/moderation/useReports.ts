import { createContext, useMemo, useSyncExternalStore } from 'react';
import type { CatalogEntry } from '../catalog/catalog';
import { creatorReportTarget, type ReportsStore } from './reports';

/** Re-renders the component whenever the reports change (a report, an unhide, another tab); returns the store. */
export function useReports(store: ReportsStore): ReportsStore {
  useSyncExternalStore(store.subscribe, store.version, store.version);
  return store;
}

/** `games` without the hidden ones; the very same array when none of them is hidden (lists keep their identity). */
export function withoutHidden<T extends { id: string; creatorHandle?: string }>(games: readonly T[], hidden: ReadonlySet<string>): T[] {
  // v1.1 step 3: a creator reported here (`@<handle>` in the hidden set) takes every game of theirs with it.
  const out = (game: T) => hidden.has(game.id) || (game.creatorHandle !== undefined && hidden.has(creatorReportTarget(game.creatorHandle)));
  if (hidden.size === 0 || !games.some(out)) return games as T[];
  return games.filter((game) => !out(game));
}

/**
 * The games this device shows (step 32): a game reported here is left out of every list (the feed,
 * the grid, Saved, the profile) until it is unhidden in Settings. Follows the store.
 */
export function useVisibleGames<T extends { id: string }>(games: readonly T[], store: ReportsStore): T[];
export function useVisibleGames<T extends { id: string }>(games: readonly T[] | null | undefined, store: ReportsStore): T[] | null | undefined;
export function useVisibleGames<T extends { id: string }>(games: readonly T[] | null | undefined, store: ReportsStore): T[] | null | undefined {
  useReports(store);
  const hidden = store.hiddenIds();
  return useMemo(() => (games ? withoutHidden(games, hidden) : (games as null | undefined)), [games, hidden]);
}

/**
 * Opens the report sheet for a card's game (step 32). The app provides it (it owns the sheet: modal
 * over everything, the game under it held still); a card without one (outside the app) keeps Report
 * as the "Coming soon" placeholder.
 */
export type ReportOpener = (entry: CatalogEntry) => void;
export const ReportContext = createContext<ReportOpener | null>(null);
