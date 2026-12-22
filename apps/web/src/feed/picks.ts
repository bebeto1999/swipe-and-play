import { t } from '@sap/shared/i18n';
import type { CatalogEntry } from '../catalog/catalog';
import { priorOf, type GameStats } from './thompson';
import { TRIAL_SHOWN } from './trial';

/**
 * Point 5 of the owner's polish plan (2026-12-09): quality is rewarded where players and creators see it. A game a player
 * made (`studio`) that players keep playing is a "Players' pick": a chip on its card (Discover's Players' picks shelf went
 * with the grid, part 4a). Judged on the session's records (`game_stats`, `thompson.ts`): past its trial (at least `TRIAL_SHOWN` decayed
 * showings, so a pick is never also "New") and a hold rate (kept playing past 20 seconds) at least `PICK_LIFT` times the
 * catalog's mean. Nothing is stored or sent: every device reads the same records the same way.
 */
export const PICK_LIFT = 1.5;
/** The chip's word and what it says to a screen reader. */
export const PICK_TAG = t('Players’ pick');
export const PICK_TAG_LABEL = t(': players keep playing this game');

/** The card's mark: a player's game in its trial (`trial.ts`) or a players' pick. */
export type CardMark = 'new' | 'pick';

/** The hold rate a game must reach to be a pick: `PICK_LIFT` times the catalog's mean (the Thompson prior's), at most 0.95. */
export function pickBar(stats: GameStats): number {
  const { a, b } = priorOf(stats);
  return Math.min(0.95, (a / (a + b)) * PICK_LIFT);
}

/** The game's hold rate when it is a players' pick, else null. */
export function pickRate(entry: Pick<CatalogEntry, 'id' | 'studio'>, stats: GameStats | null | undefined, bar: number = stats ? pickBar(stats) : 1): number | null {
  if (!entry.studio || !stats) return null;
  const record = stats.games[entry.id];
  if (!record || record[0] < TRIAL_SHOWN) return null;
  const rate = record[1] / record[0];
  return rate >= bar ? rate : null;
}

/** The players' picks among `games`, the highest hold rate first (ties keep their order). */
export function playersPicks<T extends Pick<CatalogEntry, 'id' | 'studio'>>(games: readonly T[], stats: GameStats | null | undefined): T[] {
  if (!stats) return [];
  const bar = pickBar(stats);
  return games
    .map((game, index) => ({ game, index, rate: pickRate(game, stats, bar) }))
    .filter((row): row is { game: T; index: number; rate: number } => row.rate !== null)
    .sort((x, y) => y.rate - x.rate || x.index - y.index)
    .map((row) => row.game);
}
