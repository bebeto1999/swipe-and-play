/**
 * Wall-clock time and offline progress, for idle and farming games: crops that grow in real time
 * and mines that keep digging while the game is closed.
 *
 * game.time stops when the game is closed; the wall clock does not. Every save stores the wall
 * clock next to the saved variables (under SAVED_AT_KEY); when a game opens, the time since that
 * save is how long the player was away. Script API (hooked up in game.ts):
 *
 *   game.now()          wall-clock seconds (Unix time, with fractions): keeps going while the game is closed
 *   game.savedAt        wall-clock seconds of the last save (0 = never saved on this device)
 *   game.secondsAway    seconds between the last save and the moment the game was opened (0 the first time)
 *   game.save()         saves the saved variables (and the time) right now, like the save rule
 */

/** Where a save keeps its wall-clock stamp (milliseconds); never a variable name (variables cannot start with "__"). */
export const SAVED_AT_KEY = '__savedAt';

/** The most "away" time reported (30 days): a broken clock cannot hand out a fortune. */
export const MAX_AWAY_SECONDS = 30 * 24 * 3600;

/** The save record with the wall-clock stamp added. */
export function stampSave<T extends Record<string, unknown>>(data: T, nowMs: number): T & { [SAVED_AT_KEY]: number } {
  return { ...data, [SAVED_AT_KEY]: Math.round(nowMs) };
}

/** Wall-clock seconds a save record was written at, or 0 for an old save without a stamp. */
export function savedAtOf(data: Record<string, unknown> | null | undefined): number {
  const ms = Number(data?.[SAVED_AT_KEY]);
  return Number.isFinite(ms) && ms > 0 ? ms / 1000 : 0;
}

/**
 * Seconds between a save (wall-clock seconds) and now: 0 when there was no save or the device clock
 * went backwards, at most `cap`.
 */
export function awaySeconds(savedAtSeconds: number, nowSeconds: number, cap = MAX_AWAY_SECONDS): number {
  if (!(savedAtSeconds > 0) || !Number.isFinite(nowSeconds)) return 0;
  return Math.max(0, Math.min(cap, nowSeconds - savedAtSeconds));
}

/** The wall clock in seconds. */
export function wallSeconds(): number {
  return Date.now() / 1000;
}
