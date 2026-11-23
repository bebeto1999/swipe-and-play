import { CATEGORIES, GAME_LENGTHS, GAME_MOODS_MAX, MOODS, type CategoryId, type GameLength } from '@sap/shared';
import { z } from 'zod';
import { contentRunSeconds, type ContentGame } from './content';
import type { TemplateManifest } from './manifest';

/**
 * The game vocabulary as schemas (step 20, `k7tucep`; the lists are plain TS in `@sap/shared`
 * `vocabulary.ts` so the web bundle can read them without zod).
 *
 * - `tags` are moods (`MoodSchema`): closed, at most `GAME_MOODS_MAX`, no repeats; an unknown tag is
 *   an issue that names the vocabulary.
 * - The category is the template's (`TemplateManifest.category`); a game never types one:
 *   `categoryOf(manifest)` reads it, and the catalog index carries it as written by the form.
 * - `length` is declared per game and checked against the template's pacing (`checkLength`):
 *
 *     expected run (s) = sum over the game's levels of pattern.seconds / (level.speed ?? 1)
 *
 *   the engine's own level clock (`levelInfo` in `@sap/engine` templates/shared.ts): every level of
 *   all three templates ends when its time is up, so this is how long a player who clears every
 *   level plays (games end sooner on lives, misses or a crash, so it is a ceiling). Params do not
 *   change it: bpm, run speed and friction change what happens inside a level, not its length.
 *   `short` is a run of up to `SHORT_MAX_SECONDS` (60 s: a few games in a couple of minutes),
 *   `medium` above that up to `MEDIUM_MAX_SECONDS` (300 s). A declared length that misses its band by
 *   at most `LENGTH_MARGIN_SECONDS` (10 s) is a warning (`verdict: 'warn'`: the catalog form refuses
 *   none, its tests want none); further off it is rejected (`validateGame` names it at `length`).
 */
export const MoodSchema = z.enum(MOODS, {
  error: (issue) => `${typeof issue.input === 'string' ? `"${issue.input}"` : 'that'} is not a mood of the vocabulary (${MOODS.join(', ')})`,
});

/** A game's tags: moods only, at most three, each once. */
export const GameTagsSchema = z
  .array(MoodSchema)
  .max(GAME_MOODS_MAX, { message: `at most ${GAME_MOODS_MAX} moods` })
  .refine((tags) => new Set(tags).size === tags.length, { message: 'a mood is listed twice' });

export const CategorySchema = z.enum(CATEGORIES, {
  error: (issue) => `${typeof issue.input === 'string' ? `"${issue.input}"` : 'that'} is not a category (${CATEGORIES.join(', ')})`,
});

export const LengthSchema = z.enum(GAME_LENGTHS);

/** A short game's full run fits in this many seconds. */
export const SHORT_MAX_SECONDS = 60;
/** A medium game's full run fits in this many seconds; longer is not a length the feed offers. */
export const MEDIUM_MAX_SECONDS = 300;
/** How far a declared length may miss its band before it is rejected (inside it: a warning). */
export const LENGTH_MARGIN_SECONDS = 10;

/** The category of a template's games (step 20): declared once in the template's manifest. */
export function categoryOf(manifest: Pick<TemplateManifest, 'category'>): CategoryId {
  return manifest.category;
}

type Pacing = Pick<TemplateManifest, 'levelPatterns'> & Partial<Pick<TemplateManifest, 'content' | 'params'>>;
type LevelPace = { pattern: string; speed?: number };
/** v1.2 step 2: what a text template's pacing reads of the game besides its levels (the content and the timer param). */
type ContentPace = Partial<ContentGame>;

/**
 * The full run of `levels` in seconds, tenths: the sum of each level's pattern seconds over its speed
 * (the engine's level clock). A level on an unknown pattern counts the first pattern's seconds, as the
 * engine plays it. v1.2 step 2: a text template (a manifest with `content`) paces by its content instead
 * (`contentRunSeconds`: a quiz's questions times the timer and the reveal, a story's deepest ending times a
 * scene's seconds) when `game` carries content of its kind; its one level is a placeholder.
 */
export function expectedRunSeconds(manifest: Pacing, levels: ReadonlyArray<LevelPace>, game?: ContentPace): number {
  if (manifest.content && game?.content) {
    const seconds = contentRunSeconds({ content: manifest.content, params: manifest.params ?? [] }, { content: game.content, params: game.params ?? {} });
    if (seconds !== null) return seconds;
  }
  const fallback = manifest.levelPatterns[0]?.seconds ?? 0;
  let total = 0;
  for (const level of levels) {
    const pattern = manifest.levelPatterns.find((p) => p.id === level.pattern);
    total += (pattern?.seconds ?? fallback) / (level.speed ?? 1);
  }
  return Math.round(total * 10) / 10;
}

/** The length a run of `seconds` is: `short` up to 60 s, `medium` up to 300 s, null above (too long for either). */
export function lengthFor(seconds: number): GameLength | null {
  if (seconds <= SHORT_MAX_SECONDS) return 'short';
  if (seconds <= MEDIUM_MAX_SECONDS) return 'medium';
  return null;
}

export interface LengthCheck {
  declared: GameLength;
  /** The full run in seconds (`expectedRunSeconds`). */
  expected: number;
  /** The length the run is (null: longer than `medium`). */
  fits: GameLength | null;
  /** `ok`: inside the declared band; `warn`: outside by at most the margin; `reject`: further off. */
  verdict: 'ok' | 'warn' | 'reject';
  /** Says what disagrees (absent when `ok`). */
  message?: string;
}

const BANDS: Readonly<Record<GameLength, { min: number; max: number }>> = {
  short: { min: 0, max: SHORT_MAX_SECONDS },
  medium: { min: SHORT_MAX_SECONDS, max: MEDIUM_MAX_SECONDS },
};

const bandText = (length: GameLength) => (length === 'short' ? `up to ${SHORT_MAX_SECONDS} s` : `over ${SHORT_MAX_SECONDS} s and up to ${MEDIUM_MAX_SECONDS} s`);

/** Checks a game's declared length against its levels' pacing (see the module comment for the rule). */
export function checkLength(manifest: Pacing, game: { length: GameLength; levels: ReadonlyArray<LevelPace> } & ContentPace): LengthCheck {
  const expected = expectedRunSeconds(manifest, game.levels, game);
  const fits = lengthFor(expected);
  const band = BANDS[game.length];
  // Short's band includes 60 s, medium's starts above it.
  if (expected <= band.max && (game.length === 'short' || expected > band.min)) return { declared: game.length, expected, fits, verdict: 'ok' };
  const off = expected > band.max ? expected - band.max : band.min - expected;
  const verdict = off <= LENGTH_MARGIN_SECONDS ? 'warn' : 'reject';
  const paced = manifest.content && game.content ? `its ${manifest.content.label.toLowerCase()} run ${expected} s (the template's pacing)` : `its levels run ${expected} s (the sum of each level's seconds over its speed)`;
  const message = `declared ${game.length}, but ${paced}; ${game.length} is ${bandText(game.length)}${fits ? `, this is ${fits}` : ''}`;
  return { declared: game.length, expected, fits, verdict, message };
}
