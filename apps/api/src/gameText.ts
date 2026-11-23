import type { CommentFlag } from '@sap/shared';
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

/**
 * A game's words by group: the title (the game's `title`, and a text slot that says the same), then every
 * other text slot's words, each once, empty ones left out.
 */
export function gameTexts(game: { title?: unknown; texts?: unknown }): Record<GameTextField, string[]> {
  const title = typeof game.title === 'string' ? game.title.trim() : '';
  const texts = typeof game.texts === 'object' && game.texts !== null && !Array.isArray(game.texts) ? Object.values(game.texts as Record<string, unknown>) : [];
  const words: string[] = [];
  for (const value of texts) {
    if (typeof value !== 'string') continue;
    const line = value.trim();
    if (!line || line === title || words.includes(line)) continue;
    words.push(line);
  }
  return { title: title ? [title] : [], words };
}

export type GameTextVerdict = { passed: true; calls: number } | { passed: false; field: GameTextField; flags: CommentFlag[]; model: string; calls: number };

/** The model could not be asked (network, the free allowance used up): nothing is decided. */
export class TextModelUnavailable extends Error {}

/**
 * The filter over a game's words: first the word list and the patterns on every line (no model call for
 * what they refuse), then one model call per non-empty group, the title first. `log` gets numbers only.
 */
export async function screenGameText(ai: AiBinding, game: { title?: unknown; texts?: unknown }, log: (line: string) => void = () => undefined): Promise<GameTextVerdict> {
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
    const lines = groups[field];
    if (!lines.length) continue;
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
  return { passed: true, calls };
}
