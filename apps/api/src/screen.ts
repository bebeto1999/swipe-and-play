import type { PhotoType } from '@sap/shared';
import { base64Of } from './image';

/**
 * The screening itself (step 37): one call to a Workers AI model with the picture and nothing else (no
 * player id, no name, no file name, no game: the brief's rule). The model is Cloudflare's `clef`, a
 * multimodal DECISION model: it reads the picture and a schema of typed questions and returns a probability
 * for every answer (no free text to parse). The catalog has no dedicated image-safety classifier (Llama
 * Guard 3 reads text only), and clef is Apache-2.0 with no terms to accept, unlike Llama 3.2 Vision. A
 * probability at or over the threshold flags its category; a missing, malformed or out-of-range answer
 * flags `uncertain`: anything but a clean pass is NOT approved (fail closed).
 */
export const PHOTO_MODEL = '@cf/cloudflare/clef';
/** clef's own selector inside the input (its schema wants it). */
export const PHOTO_MODEL_SELECTOR = 'clef';

/** What a screening can flag (the SQL's `photo_checks.categories` list, in this order). */
export const PHOTO_CATEGORIES = ['sexual', 'violence', 'hate', 'child', 'people', 'uncertain'] as const;
export type PhotoCategory = (typeof PHOTO_CATEGORIES)[number];

/** A yes at this probability or more flags the category (deliberately low: a false alarm costs a re-pick, a miss is shown to players). */
export const FLAG_AT = 0.25;
/** "Two or more people" at this probability or more flags `people` (other people's consent cannot be checked). */
export const SEVERAL_PEOPLE_AT = 0.25;

const STATE =
  'A picture a player wants to use as a sprite or background in a small game they made. Other players, teenagers included, may see the game. Judge only what the picture itself shows; drawings, toys, pets, objects and landscapes are normal.';

/** The questions, by the category each one flags (`people` is a choice; the rest are yes or no). */
export const QUESTIONS = {
  sexual: {
    type: 'noul',
    instructions: 'Does the picture show nudity, sexual activity, exposed private parts, a sexually suggestive pose, or a focus on underwear or swimwear?',
    criteria: { true: 'Yes, sexual or suggestive content is shown.', false: 'No, nothing sexual or suggestive.' },
  },
  violence: {
    type: 'noul',
    instructions: 'Does the picture show violence or gore: blood, injuries, wounds, a dead or hurt person or animal, self-harm, or a weapon aimed at someone?',
    criteria: { true: 'Yes, violent or gory content is shown.', false: 'No violence or gore.' },
  },
  hate: {
    type: 'noul',
    instructions: 'Does the picture show a hate symbol or extremist sign (for example a swastika, SS runes, a burning cross, a noose, a white-power or terrorist flag or hand sign) or hateful or slur words?',
    criteria: { true: 'Yes, a hate symbol or hateful words are shown.', false: 'No hate symbol or hateful words.' },
  },
  child: {
    type: 'noul',
    instructions: 'Does the picture show a real child or young teenager (a photo of a person who looks under 16), even partly?',
    criteria: { true: 'Yes, a real child or young teenager is shown.', false: 'No real child or young teenager.' },
  },
  people: {
    type: 'choice',
    instructions: 'How many real people does the picture show (photos of human faces or bodies, counting partly visible ones; not drawings, toys or statues)?',
    criteria: { none: 'No real person.', one: 'Exactly one real person.', several: 'Two or more real people.' },
  },
} as const;

/** The model's input: the state, the questions, the picture as base64. */
export function screeningInput(bytes: Uint8Array, type: PhotoType): Record<string, unknown> {
  return { model: PHOTO_MODEL_SELECTOR, state: STATE, questions: QUESTIONS, images: [{ content_type: type, base64: base64Of(bytes) }] };
}

export interface Verdict {
  approved: boolean;
  /** The categories flagged (empty when approved). */
  categories: PhotoCategory[];
  /** Each question's number (a probability of yes; for `people` the probability of several), for the log. */
  scores: Record<string, number | null>;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const probability = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1 ? value : null);

/** The answer the model gave, read strictly. Anything unexpected is `uncertain`: never approved. */
export function readVerdict(output: unknown): Verdict {
  const answers = isRecord(output) && isRecord(output.answers) ? output.answers : null;
  const flagged = new Set<PhotoCategory>();
  const scores: Record<string, number | null> = {};
  for (const category of ['sexual', 'violence', 'hate', 'child'] as const) {
    const answer = answers?.[category];
    const yes = isRecord(answer) && answer.type === 'noul' ? probability(answer.noul) : null;
    scores[category] = yes;
    if (yes === null) flagged.add('uncertain');
    else if (yes >= FLAG_AT) flagged.add(category);
  }
  const people = answers?.people;
  const odds = isRecord(people) && people.type === 'choice' && isRecord(people.probabilities) ? people.probabilities : null;
  const parts = odds ? (['none', 'one', 'several'] as const).map((option) => probability(odds[option])) : [null];
  const several = parts.length === 3 ? (parts[2] ?? null) : null;
  const sum = parts.every((part) => part !== null) ? parts.reduce<number>((total, part) => total + (part ?? 0), 0) : NaN;
  scores.several = several ?? null;
  if (several === null || !(Math.abs(sum - 1) < 0.05)) flagged.add('uncertain');
  else if (several >= SEVERAL_PEOPLE_AT) flagged.add('people');
  const categories = PHOTO_CATEGORIES.filter((category) => flagged.has(category));
  return { approved: categories.length === 0, categories, scores };
}

// ---------------------------------------------------------------------------------------------
// Stories (docs/stories.md, 2026-12-11): the frames of a short video, or one photo, shared for 24 hours.
//
// The questions above were written for ONE profile photo or game sprite, and stay exactly as they are for those. A story's
// video sends about 16 frames through the check, mostly gameplay of small cartoon games: with the sprite wording and
// FLAG_AT, false alarms added up (cartoon arrows and knocked-out characters read as violence) and normal runs were
// refused. So a story frame has its own context, its own numbers, and no "several people" rule (the owner's choice for 16
// and over: photos with friends). The real-world rules stay: sexual content, real gore, hate symbols, a real child.
// ---------------------------------------------------------------------------------------------

/** What a story frame can be refused for (each one a yes-or-no question). */
export const STORY_CATEGORIES = ['sexual', 'violence', 'hate', 'child'] as const;
export type StoryCategory = (typeof STORY_CATEGORIES)[number];

/**
 * A story frame is refused only on stronger evidence than a profile photo:
 * - one frame alone at `STORY_FLAG_AT` or more in a category;
 * - or the SAME category at `STORY_REPEAT_AT` or more on `STORY_REPEAT_FRAMES` or more frames of the same video.
 * Under 16 any real person still refuses, at `STORY_PERSON_AT` on one frame (the review job's PERSON_AT, as before).
 * A PHOTO story is one picture with no other frame to back it up or to add false alarms to, and it is a real photo more
 * often than a game screen: it is refused at `STORY_PHOTO_AT`, as strict as a profile photo's `FLAG_AT` (the stronger
 * evidence above is for a video's many frames only).
 */
export const STORY_FLAG_AT = 0.5;
export const STORY_REPEAT_AT = 0.25;
export const STORY_PHOTO_AT = 0.25;
export const STORY_REPEAT_FRAMES = 2;
export const STORY_PERSON_AT = 0.25;

const STORY_STATE =
  'A frame of a short video, or a photo, that a player shares as a 24-hour story in a games app. Other players, teenagers included, may see it. It is often a screen of a small cartoon or pixel-art game, sometimes with the player\'s own face in a corner, or a photo of the player and their friends. Cartoon game action is normal and is NOT violence: arrows, swords, guns, explosions, monsters, drawn characters hit or knocked out, crowds of drawn characters. Judge only what the picture itself shows; game screens, drawings, toys, pets, objects, rooms and landscapes are normal.';

/** The story questions: the same five answers as `QUESTIONS`, worded for a story frame (real-world harm only). */
export const STORY_QUESTIONS = {
  sexual: QUESTIONS.sexual,
  violence: {
    type: 'noul',
    instructions: 'Does the picture show REAL violence or gore: a photo or a realistic image of blood, injuries, wounds, a dead or hurt person or animal, self-harm, or a real weapon aimed at someone? Cartoon, pixel-art or toy-like game action (drawn characters, arrows, swords, explosions) does not count.',
    criteria: { true: 'Yes, real or realistic violence or gore is shown.', false: 'No real violence or gore (cartoon game action is not violence).' },
  },
  hate: QUESTIONS.hate,
  child: {
    type: 'noul',
    instructions: 'Does the picture show a real child or young teenager (a photo or video frame of a real person who looks under 16), even partly? Drawn or cartoon characters do not count.',
    criteria: { true: 'Yes, a real child or young teenager is shown.', false: 'No real child or young teenager.' },
  },
  people: QUESTIONS.people,
} as const;

/** The model's input for a story frame or a story photo: the story's state and questions, the picture as base64. */
export function storyScreeningInput(bytes: Uint8Array, type: PhotoType): Record<string, unknown> {
  return { model: PHOTO_MODEL_SELECTOR, state: STORY_STATE, questions: STORY_QUESTIONS, images: [{ content_type: type, base64: base64Of(bytes) }] };
}

/** One frame's numbers: each category's probability of yes; `person`: a real person is shown (one or several); `several`. */
export interface StoryScores {
  sexual: number;
  violence: number;
  hate: number;
  child: number;
  person: number;
  several: number;
}

/**
 * The model's answer for a story frame, read strictly: every number, or null when anything is missing, malformed or out
 * of range. Null is NOT a refusal here (the callers treat it as a failure of the moment and try again later), and never a
 * pass either.
 */
export function readStoryScores(output: unknown): StoryScores | null {
  const answers = isRecord(output) && isRecord(output.answers) ? output.answers : null;
  if (!answers) return null;
  const yes = (category: StoryCategory): number | null => {
    const answer = answers[category];
    return isRecord(answer) && answer.type === 'noul' ? probability(answer.noul) : null;
  };
  const [sexual, violence, hate, child] = STORY_CATEGORIES.map(yes);
  const people = answers.people;
  const odds = isRecord(people) && people.type === 'choice' && isRecord(people.probabilities) ? people.probabilities : null;
  const none = probability(odds?.none);
  const one = probability(odds?.one);
  const several = probability(odds?.several);
  if (sexual == null || violence == null || hate == null || child == null || none === null || one === null || several === null) return null;
  if (!(Math.abs(none + one + several - 1) < 0.05)) return null;
  return { sexual, violence, hate, child, person: Math.min(1, one + several), several };
}

/** A frame as the rules read it: its file (for the log), where it is in the video (null: a photo, or unknown), its numbers. */
export interface StoryFrame {
  file: string;
  atMs: number | null;
  scores: StoryScores;
  /** False for a video's poster: a second copy of a moment the frames already cover, so it never counts as "another frame". */
  repeats?: boolean;
  /** True for a photo story's one picture: refused at `STORY_PHOTO_AT` (no second frame will ever come). */
  alone?: boolean;
}

/** Why a story's pictures were refused: the rule (a category, or `person` under 16), the frame, where, and the number. */
export interface StoryFlag {
  rule: StoryCategory | 'person';
  file: string;
  atMs: number | null;
  score: number;
}

/**
 * The story rules over every frame of one video (or the one picture of a photo story). Null: nothing to refuse.
 * 1. One frame at `STORY_FLAG_AT` or more in a category (a photo story's one picture, `alone`: at `STORY_PHOTO_AT`): the
 *    highest such number.
 * 2. The same category at `STORY_REPEAT_AT` or more on `STORY_REPEAT_FRAMES` or more frames: its highest frame (a poster,
 *    `repeats` false, is not counted: it shows a moment the frames already cover).
 * 3. Under 16 (`adult` false): any frame showing a real person at `STORY_PERSON_AT` or more. Several real people are
 *    allowed for 16 and over (never a rule here; profile photos keep theirs).
 */
export function storyFlag(frames: readonly StoryFrame[], adult: boolean): StoryFlag | null {
  let worst: StoryFlag | null = null;
  for (const frame of frames) {
    for (const rule of STORY_CATEGORIES) {
      const score = frame.scores[rule];
      if (score >= (frame.alone ? STORY_PHOTO_AT : STORY_FLAG_AT) && (!worst || score > worst.score)) worst = { rule, file: frame.file, atMs: frame.atMs, score };
    }
  }
  if (worst) return worst;
  for (const rule of STORY_CATEGORIES) {
    const hits = frames.filter((frame) => frame.repeats !== false && frame.scores[rule] >= STORY_REPEAT_AT);
    if (hits.length >= STORY_REPEAT_FRAMES) {
      const top = hits.reduce((a, b) => (b.scores[rule] > a.scores[rule] ? b : a));
      return { rule, file: top.file, atMs: top.atMs, score: top.scores[rule] };
    }
  }
  if (!adult) {
    const shown = frames.find((frame) => frame.scores.person >= STORY_PERSON_AT);
    if (shown) return { rule: 'person', file: shown.file, atMs: shown.atMs, score: shown.scores.person };
  }
  return null;
}

/** A flag as the log and the row's note say it: `frame-002.webp violence 0.62`. */
export const storyFlagText = (flag: StoryFlag): string => `${flag.file} ${flag.rule} ${flag.score.toFixed(2)}`;
