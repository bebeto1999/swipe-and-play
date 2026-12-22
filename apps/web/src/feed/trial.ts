import { t } from '@sap/shared/i18n';
import type { CatalogEntry } from '../catalog/catalog';
import type { GameStats } from './thompson';

/**
 * Point 1 of the owner's polish plan (2026-12-09): a game a player made that is still in its trial wears a "New" chip on its
 * card, so a rough edge reads as a newcomer's work, not the platform's. In its trial means: a Studio game (`studio`)
 * published within `TRIAL_DAYS` days (`added`) whose record (the session's `game_stats`, `thompson.ts`) has fewer than
 * `TRIAL_SHOWN` showings, or no record yet. Without records the publish day decides alone. The catalog's own games never
 * wear it.
 */
export const TRIAL_DAYS = 14;
/** Decayed showings after which a game's trial is over (players have had their say). */
export const TRIAL_SHOWN = 150;
/** The chip's word and what it says to a screen reader. */
export const NEW_TAG = t('New');
export const NEW_TAG_LABEL = t(': a player’s new game, still being tried out');

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole days from `from` to `to` (both `YYYY-MM-DD`, UTC), or null when either is not a day. */
export function daysBetween(from: string, to: string): number | null {
  const a = Date.parse(`${from}T00:00:00Z`);
  const b = Date.parse(`${to}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((b - a) / DAY_MS);
}

/** Today as a UTC day, `YYYY-MM-DD`. */
export const utcToday = (now: number = Date.now()): string => new Date(now).toISOString().slice(0, 10);

/** Whether the game wears the "New" chip: see the module comment. */
export function inTrial(entry: Pick<CatalogEntry, 'id' | 'studio' | 'added'>, stats: GameStats | null | undefined, today: string): boolean {
  if (!entry.studio || !entry.added) return false;
  const age = daysBetween(entry.added, today);
  if (age === null || age < 0 || age >= TRIAL_DAYS) return false;
  const record = stats?.games[entry.id];
  return !record || record[0] < TRIAL_SHOWN;
}
