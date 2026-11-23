import { TASTE_MOODS_MAX, isMood, isTasteTime, type AppFlow, type MoodId, type SapEvent, type Taste, type TasteTime } from '@sap/shared';
import type { Tracker } from '../events/track';
import { safeLocalStorage, type KeyValueStore } from '../identity/guest';

/**
 * The mood question's memory (step 20, `k7tucep`; since v1.1 step 5 `socmood` a card in the feed, not a
 * screen before it): what the player picked, kept on the device beside the guest id (`TASTE_KEY`,
 * `{moods, time?, skipped?}` JSON in `localStorage`, nothing else), read by the app to steer the feed
 * (`taste` on the plan) and to decide whether the feed deals the mood card (until it was answered or
 * swiped past once).
 *
 * `?taste=1` opens the feed with the mood card at its top (the profile's "Change your moods" links
 * there; tests and the design lint too); an answer is logged as `taste` (`trackTaste`).
 */
export const TASTE_KEY = 'sap:taste';
/** `?taste=1` opens the feed with the mood card at its top (v1.1 step 5; the mood-and-session screen before). */
export const TASTE_PARAM = 'taste';
/**
 * v1.1 step 5: a new player's feed deals the mood card after this many games (the 4th card): three
 * kinds of game met first, and two of the variety opening's five slots left for the answer to steer
 * (the server's `feed_next` steers its picks below its `opening_size` only). See `retasteOrder`.
 */
export const MOOD_CARD_AFTER = 3;
/** v1.1 step 5: the onboarding flow this build runs, on every `app-open` (`APP_FLOWS`). */
export const TASTE_CARD_FLOW: AppFlow = 'taste-card';
/** What a swipe past the mood card keeps (and logs): nothing picked. */
export const SKIPPED_ANSWER: TasteAnswer = { moods: [], skipped: true };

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

/** v1.1 step 5: the length after a tap on `time`'s chip: off when it was the one picked, else that one (one at most). */
export const toggleTime = (current: TasteTime | undefined, time: TasteTime): TasteTime | undefined => (current === time ? undefined : time);

/** The picks after a tap on `mood`: off when it was on, on when there is room (`max`), else unchanged. */
export function toggleMood(moods: readonly MoodId[], mood: MoodId, max: number = TASTE_MOODS_MAX): MoodId[] {
  if (moods.includes(mood)) return moods.filter((m) => m !== mood);
  return moods.length < max ? [...moods, mood] : moods.slice();
}

/** Logs an answer as `taste` (step 20): the picks and the time, or the skip. */
export function trackTaste(tracker: Pick<Tracker, 'track'>, answer: TasteAnswer): SapEvent | null {
  return tracker.track('taste', answer.skipped ? { moods: [], skipped: true } : { moods: answer.moods, time: answer.time });
}
