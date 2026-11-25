import { nameProblems, type NameProblem, type NameText } from '@sap/shared/names';
import { contentTexts } from './content';

/**
 * Other games' names in a v1 game (v2.0 step 9, `e2names`; `@sap/shared` `nameProblems`, `docs/safety.md` "Other
 * games' names"): the words the publish filter reads (the title, every text slot, a text template's content), each
 * marked with the field a refusal points to: `title` for the game's title, `words` for the rest. Names, not sentences
 * (2026-11-25): only the game's title and its `title` text slot (the start card's title) are names, checked as titles
 * (the risky forms: "Portal" alone, "Fallout 4"); every other text slot (the game-over, perfect, good-end lines) and a
 * quiz's questions and answers or a story's scenes and choices are `sentence` lines the check skips (a fan quiz may
 * ask "Who made Mario?"; the text filter still reads them). Run by Lite at Publish, before anything is sent, and by
 * the publish function before the text filter; never by `validateCreatorGame`, so a game already live keeps playing
 * and its editor keeps previewing when the list grows. Takes any value (raw JSON), never throws.
 */
export type GameNameField = 'title' | 'words';

export interface GameNameProblem extends NameProblem {
  field: GameNameField;
}

interface FieldText extends NameText {
  field: GameNameField;
}

export function gameNameTexts(game: unknown): FieldText[] {
  const g = typeof game === 'object' && game !== null && !Array.isArray(game) ? (game as Record<string, unknown>) : {};
  const out: FieldText[] = [];
  // Each line once, the first place it appears (the start card's title usually repeats the game's title).
  const seen = new Set<string>();
  const push = (value: unknown, item: Omit<FieldText, 'text'>) => {
    if (typeof value !== 'string' || !value.trim() || seen.has(value.trim())) return;
    seen.add(value.trim());
    out.push({ text: value, ...item });
  };
  push(g.title, { title: true, field: 'title' });
  const slots = typeof g.texts === 'object' && g.texts !== null && !Array.isArray(g.texts) ? (g.texts as Record<string, unknown>) : {};
  // The start card's title before the sentences, so a sentence repeating it never hides it from the check.
  push(slots.title, { title: true, field: 'words' });
  for (const key of Object.keys(slots).sort()) if (key !== 'title') push(slots[key], { sentence: true, field: 'words' });
  for (const line of contentTexts(g.content)) push(line, { sentence: true, field: 'words' });
  return out;
}

/** Every listed name the game's names carry (its sentences skipped), the title's first, each with its field. */
export function gameNameProblems(game: unknown): GameNameProblem[] {
  const out: GameNameProblem[] = [];
  for (const item of gameNameTexts(game)) {
    for (const problem of nameProblems([item])) out.push({ ...problem, field: item.field });
  }
  return out;
}
