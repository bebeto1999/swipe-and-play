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
