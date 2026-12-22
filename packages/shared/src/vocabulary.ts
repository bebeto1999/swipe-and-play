/**
 * The game vocabulary (step 20, `k7tucep` "Simple rules: tags, categories, session length"): the
 * closed lists every game, the catalog form, the feed order and the mood-and-session screen share.
 * Plain TS (the web bundle imports it; the zod schemas over these lists live in `@sap/templates`
 * `vocabulary.ts`). It stays behind the scenes: the feed uses it to deal the first cards, the card
 * shows a game's moods as chips, and nothing browses by it.
 *
 * - Moods (`MOODS`): what a game feels like, in players' words. A game's `tags` are moods only (up to
 *   `GAME_MOODS_MAX`, no repeats); an unknown tag fails validation. Append new moods at the end: the
 *   feed's `taste` code numbers them by place (`tasteCode`).
 * - Categories (`CATEGORIES`): what kind of game it is. Never typed per game: each template declares
 *   its category in its manifest, and a game's category is its template's.
 * - Length (`GAME_LENGTHS`): `short` or `medium`, declared per game and checked against the
 *   template's pacing (`@sap/templates` `checkLength`).
 * - Taste (`Taste`): what a player picked on the mood-and-session screen, up to `TASTE_MOODS_MAX`
 *   moods and how long they have (`TASTE_TIMES`).
 */

import { t } from './i18n';

export const MOODS = ['chill', 'quick-reflex', 'aim', 'rhythm', 'brainy', 'silly'] as const;
export type MoodId = (typeof MOODS)[number];

/** How a mood reads on a chip: sentence case, a player's word. */
export const MOOD_LABELS: Readonly<Record<MoodId, string>> = {
  chill: t('Chill'),
  'quick-reflex': t('Quick reflexes'),
  aim: t('Aim'),
  rhythm: t('Rhythm'),
  brainy: t('Brainy'),
  silly: t('Silly'),
};

/** A game names at most this many moods: a game that is everything matches nothing. */
export const GAME_MOODS_MAX = 3;

export const isMood = (value: unknown): value is MoodId => typeof value === 'string' && (MOODS as readonly string[]).includes(value);

/** The chip text of a tag: its mood label, or the tag itself when it is not a mood (an older catalog). */
export const moodLabel = (tag: string): string => (isMood(tag) ? MOOD_LABELS[tag] : tag);

/**
 * What kind of game a template makes; one per template, declared in its manifest. v1.2 step 2 appended
 * `quiz` and `story` (the text-driven templates); append only, never rename.
 */
export const CATEGORIES = ['timing', 'runner', 'physics', 'quiz', 'story'] as const;
export type CategoryId = (typeof CATEGORIES)[number];
export const CATEGORY_LABELS: Readonly<Record<CategoryId, string>> = { timing: t('Timing'), runner: t('Runner'), physics: t('Physics'), quiz: t('Quiz'), story: t('Story') };
export const isCategory = (value: unknown): value is CategoryId => typeof value === 'string' && (CATEGORIES as readonly string[]).includes(value);

/** A game's session length. */
export const GAME_LENGTHS = ['short', 'medium'] as const;
export type GameLength = (typeof GAME_LENGTHS)[number];

/** How many moods a player may pick on the mood-and-session screen. */
export const TASTE_MOODS_MAX = 3;
/** How long the player has: a couple of minutes, about ten minutes, longer. Append only (the taste code numbers them). */
export const TASTE_TIMES = ['couple', 'ten', 'longer'] as const;
export type TasteTime = (typeof TASTE_TIMES)[number];
export const TASTE_TIME_LABELS: Readonly<Record<TasteTime, string>> = {
  couple: t('A couple of minutes'),
  ten: t('About ten minutes'),
  longer: t('Longer'),
};
export const isTasteTime = (value: unknown): value is TasteTime => typeof value === 'string' && (TASTE_TIMES as readonly string[]).includes(value);

/** A player's picks: the moods (in the order picked) and, when they said, the time they have. */
export interface Taste {
  moods: readonly MoodId[];
  time?: TasteTime;
}

/** The time that asks the feed for short games. */
export const SHORT_TIME: TasteTime = 'couple';

/** Whether a taste changes the feed: some mood picked, or only a couple of minutes to play. */
export const tasteSteers = (taste: Taste | null | undefined): taste is Taste => !!taste && (taste.moods.length > 0 || taste.time === SHORT_TIME);

/**
 * The compact form of a taste that `feed-order` carries (the event's byte budget has no room for the
 * words): the moods as a bit mask in `MOODS` order, times four, plus the time's place in `TASTE_TIMES`
 * plus one (0 when the player did not say). 0 is no taste; `TASTE_CODE_MAX` (255) is every mood and
 * `longer`. `tasteOfCode` reads it back, so the server can recompute the order.
 */
export const TASTE_CODE_MAX = (2 ** MOODS.length - 1) * (TASTE_TIMES.length + 1) + TASTE_TIMES.length;

export function tasteCode(taste: Taste | null | undefined): number {
  if (!taste) return 0;
  let mask = 0;
  for (const mood of taste.moods) {
    const at = MOODS.indexOf(mood);
    if (at >= 0) mask |= 1 << at;
  }
  const time = taste.time === undefined ? 0 : TASTE_TIMES.indexOf(taste.time) + 1;
  return mask * (TASTE_TIMES.length + 1) + Math.max(0, time);
}

/** The taste a code stands for (moods in `MOODS` order), or null for 0 and anything out of range. */
export function tasteOfCode(code: number): Taste | null {
  if (!Number.isInteger(code) || code <= 0 || code > TASTE_CODE_MAX) return null;
  const mask = Math.floor(code / (TASTE_TIMES.length + 1));
  const time = TASTE_TIMES[(code % (TASTE_TIMES.length + 1)) - 1];
  const moods = MOODS.filter((_, i) => (mask & (1 << i)) !== 0);
  return time === undefined ? { moods } : { moods, time };
}
