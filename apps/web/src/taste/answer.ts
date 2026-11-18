import { TASTE_MOODS_MAX, isMood, isTasteTime, type MoodId, type SapEvent, type Taste, type TasteTime } from '@sap/shared';
import type { Tracker } from '../events/track';
import { safeLocalStorage, type KeyValueStore } from '../identity/guest';

/**
 * The mood-and-session screen's memory (step 20, `k7tucep`): what the player picked, kept on the
 * device beside the guest id (`TASTE_KEY`, `{moods, time?, skipped?}` JSON in `localStorage`, nothing
 * else), read by the app to seed the feed's opening (`taste` on the plan) and to decide whether the
 * screen shows after Play as guest (it shows until it was answered once, Start or Skip).
 *
 * `?taste=1` opens the screen again (the welcome links there once it was answered: the About entry);
 * an answer is logged as `taste` (`trackTaste`).
 */
export const TASTE_KEY = 'sap:taste';
/** `?taste=1` opens the mood-and-session screen. */
export const TASTE_PARAM = 'taste';

/** An answer: the picks, or a skip (no moods, no time). */
export interface TasteAnswer {
  moods: MoodId[];
  time?: TasteTime;
  skipped?: true;
}

/** The answer kept on this device, or null when there is none (or it cannot be read). Unknown moods are dropped. */
export function readTaste(storage: KeyValueStore | null = safeLocalStorage()): TasteAnswer | null {
  try {
    const raw = storage?.getItem(TASTE_KEY);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<Record<keyof TasteAnswer, unknown>> | null;
    if (!value || typeof value !== 'object' || !Array.isArray(value.moods)) return null;
    const moods = [...new Set(value.moods.filter(isMood))].slice(0, TASTE_MOODS_MAX);
    if (value.skipped === true) return { moods: [], skipped: true };
    return isTasteTime(value.time) ? { moods, time: value.time } : { moods };
  } catch {
    return null;
  }
}

/** Keeps the answer on the device. Returns false when nothing could be stored. */
export function saveTaste(answer: TasteAnswer, storage: KeyValueStore | null = safeLocalStorage()): boolean {
  if (!storage) return false;
  try {
    storage.setItem(TASTE_KEY, JSON.stringify(answer.skipped ? { moods: [], skipped: true } : answer.time ? { moods: answer.moods, time: answer.time } : { moods: answer.moods }));
    return true;
  } catch {
    return false;
  }
}

/** Whether a page opened at `search` asks for the screen (`?taste=1`). */
export const tasteWanted = (search: string): boolean => new URLSearchParams(search).get(TASTE_PARAM) === '1';

/** The taste an answer gives the feed's plan: none for a skip, else the picks as said (the order decides whether they steer). */
export function tasteOf(answer: TasteAnswer | null | undefined): Taste | undefined {
  if (!answer || answer.skipped) return undefined;
  return answer.time ? { moods: answer.moods, time: answer.time } : { moods: answer.moods };
}

/** The picks after a tap on `mood`: off when it was on, on when there is room (`max`), else unchanged. */
export function toggleMood(moods: readonly MoodId[], mood: MoodId, max: number = TASTE_MOODS_MAX): MoodId[] {
  if (moods.includes(mood)) return moods.filter((m) => m !== mood);
  return moods.length < max ? [...moods, mood] : moods.slice();
}

/** Logs an answer as `taste` (step 20): the picks and the time, or the skip. */
export function trackTaste(tracker: Pick<Tracker, 'track'>, answer: TasteAnswer): SapEvent | null {
  return tracker.track('taste', answer.skipped ? { moods: [], skipped: true } : { moods: answer.moods, time: answer.time });
}
