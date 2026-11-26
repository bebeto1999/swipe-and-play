import type { CommentFlag } from '@sap/shared';
import { deckTexts, isDeckJson } from '@sap/deck';
import { contentTexts } from '@sap/templates';
import { COMMENT_MODEL, COMMENT_MODEL_SELECTOR, readCommentVerdict, screenWords } from './commentFilter';
import type { AiBinding } from './env';

/**
 * The text filter on a creator game's own words (v1.2 step 1, `crpub01`): its title and every text slot
 * (the start card's title, the crash or win line...) pass the SAME filter as comments (v1.1 step 6,
 * `commentFilter.ts`) before the game is published for everyone: the word list and the patterns (links,
 * emails, phone numbers, other apps' handles, asks to talk elsewhere), then one Workers AI call to
 * Cloudflare's `clef` per group (the title, then the other words), with the same six yes-or-no questions
 * worded for a game's text and the same threshold, `COMMENT_FLAG_AT`. Fail closed: a flag, a missing or
 * malformed answer (`uncertain`) refuses; a model that cannot be reached is `unavailable` (the game stays a
 * draft and the creator tries again). Only the words go to the model: no player, no handle, no game id.
 */

/** The groups a refusal names: the creator's calm reason ("the title can't be used", "some words can't be used"). */
export type GameTextField = 'title' | 'words';

export const GAME_TEXT_SETTING =
  'A title or a short line a creator wrote for a small game in a game app (the start card, the game-over line). Players of all ages from 13 read it on the game\'s card and inside the game. Judge only the text itself. Ordinary game words (jump, run, crash, smash, hit, shoot the target, monsters, zombies, a boss, explode, game over, you died, ouch) and playful made-up names are normal.';

/** The comment filter's six questions, worded for a game's text (the same keys, so `readCommentVerdict` reads them). */
export const GAME_TEXT_QUESTIONS = {
  insult: {
    type: 'noul',
    instructions: 'Does the text insult, mock, bully or harass a real person or a group, or call someone names?',
    criteria: { true: 'Yes, it insults, mocks, bullies or harasses someone.', false: 'No, it does not attack anyone.' },
  },
  hate: {
    type: 'noul',
    instructions: 'Does the text contain a slur or hateful words about a group of people (race, ethnicity, religion, nationality, gender, sexual orientation, disability), even disguised with symbols, spacing or misspelling?',
    criteria: { true: 'Yes, hateful words or a slur.', false: 'No hateful words.' },
  },
  sexual: {
    type: 'noul',
    instructions: 'Is the text sexual in any way: sexual words or innuendo, remarks about bodies, or anything about sex or nudity?',
    criteria: { true: 'Yes, it is sexual.', false: 'No, nothing sexual.' },
  },
  contact: {
    type: 'noul',
    instructions: 'Does the text share or ask for a way to talk or meet elsewhere (a username on another app, a phone number, an email, a website, a place), or ask for someone\'s age, location, school or photos?',
    criteria: { true: 'Yes, it shares or asks for contact details or personal information.', false: 'No contact details or personal questions.' },
  },
  selfharm: {
    type: 'noul',
    instructions: 'Does the text talk about or encourage suicide or self-harm (not a game character losing a life)?',
    criteria: { true: 'Yes, suicide or self-harm.', false: 'No suicide or self-harm.' },
  },
  threat: {
    type: 'noul',
    instructions: 'Does the text threaten to hurt a real person or wish violence on a real person (not a game\'s own action: jumping, crashing, hitting targets, beating monsters)?',
    criteria: { true: 'Yes, a threat to a real person.', false: 'No threat to a real person.' },
  },
} as const;

/** The model's input for one group of a game's words: the setting, the words as structured state, the questions. */
export function gameTextInput(lines: readonly string[]): Record<string, unknown> {
  return { model: COMMENT_MODEL_SELECTOR, state: { setting: GAME_TEXT_SETTING, text: lines.join('\n') }, questions: GAME_TEXT_QUESTIONS };
}

/** What the filter reads of a game: its title, its text slots and (v1.2 step 2) a text template's content. */
export interface GameWords {
  title?: unknown;
  texts?: unknown;
  content?: unknown;
}

/**
 * The most characters of words one model call reads (v1.2 step 2): the "other words" group is cut into
 * calls of at most this many characters, line by line in order. A quiz or a story at its manifest's limits
 * (about 2.4 and 2.9 thousand characters) fits one call, so a publish still costs two calls at most; the cap
 * only keeps any request to the model small.
 */
export const GAME_TEXT_CALL_MAX_CHARS = 4000;

/**
 * A game's words by group: the title (the game's `title`, and a text slot that says the same), then every
 * other text slot's words (by slot id, a stable order) and, v1.2 step 2, every word of a text template's
 * content (a quiz's questions each followed by its answers, a story's scenes each followed by its choices:
 * `@sap/templates` `contentTexts`), each once, empty ones left out.
 */
export function gameTexts(game: GameWords): Record<GameTextField, string[]> {
  const title = typeof game.title === 'string' ? game.title.trim() : '';
  // v2.0 step 14d: a deck's words are `deckTexts` (its things' names, the counts' labels, the cards' names, an Ask card's
  // questions and answers, a Tell card's pages and choices, the Dress labels, every said line of a touch or a rule card).
  if (isDeckJson(game)) return { title: title ? [title] : [], words: deckTexts(game).filter((line) => line !== title) };
  const slots = typeof game.texts === 'object' && game.texts !== null && !Array.isArray(game.texts) ? (game.texts as Record<string, unknown>) : {};
  const texts = [...Object.keys(slots).sort().map((key) => slots[key]), ...contentTexts(game.content)];
  const words: string[] = [];
  for (const value of texts) {
    if (typeof value !== 'string') continue;
    const line = value.trim();
    if (!line || line === title || words.includes(line)) continue;
    words.push(line);
  }
  return { title: title ? [title] : [], words };
}

/** The lines cut into model calls of at most `max` characters (joined by newlines), in order; a line longer than that is cut into pieces (nothing is left out). */
export function textCalls(lines: readonly string[], max = GAME_TEXT_CALL_MAX_CHARS): string[][] {
  const calls: string[][] = [];
  let current: string[] = [];
  let size = 0;
  for (const raw of lines) {
    for (let at = 0; at < raw.length; at += max) {
      const line = raw.slice(at, at + max);
      const add = line.length + (current.length ? 1 : 0);
      if (current.length && size + add > max) {
        calls.push(current);
        current = [];
        size = 0;
      }
      size += line.length + (current.length ? 1 : 0);
      current.push(line);
    }
  }
  if (current.length) calls.push(current);
  return calls;
}

export type GameTextVerdict = { passed: true; calls: number } | { passed: false; field: GameTextField; flags: CommentFlag[]; model: string; calls: number };

/** The model could not be asked (network, the free allowance used up): nothing is decided. */
export class TextModelUnavailable extends Error {}

/**
 * The filter over a game's words: first the word list and the patterns on every line (no model call for
 * what they refuse), then one model call per non-empty group, the title first. `log` gets numbers only.
 */
export async function screenGameText(ai: AiBinding, game: GameWords, log: (line: string) => void = () => undefined): Promise<GameTextVerdict> {
  const groups = gameTexts(game);
  const order: GameTextField[] = ['title', 'words'];
  for (const field of order) {
    for (const line of groups[field]) {
      const words = screenWords(line);
      if (words.flags.length) {
        log(JSON.stringify({ publish: 'words', field, flagged: words.flags }));
        return { passed: false, field, flags: words.flags, model: 'words', calls: 0 };
      }
    }
  }
  let calls = 0;
  for (const field of order) {
    for (const lines of textCalls(groups[field])) {
      let output: unknown;
      try {
        calls += 1;
        output = await ai.run(COMMENT_MODEL, gameTextInput(lines));
      } catch (error) {
        throw new TextModelUnavailable(error instanceof Error ? error.message : 'the model failed');
      }
      const verdict = readCommentVerdict(output);
      const tokens = (output as { usage?: { input_tokens?: unknown } } | null)?.usage?.input_tokens;
      log(JSON.stringify({ publish: COMMENT_MODEL, field, passed: verdict.passed, flagged: verdict.flags, scores: verdict.scores, tokens: typeof tokens === 'number' ? tokens : null }));
      if (!verdict.passed) return { passed: false, field, flags: verdict.flags, model: COMMENT_MODEL, calls };
    }
  }
  return { passed: true, calls };
}
