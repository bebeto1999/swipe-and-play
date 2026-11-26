import { nameProblems, type NameProblem } from '@sap/shared/names';
import { deckTextPaths } from './texts';
import type { Issue } from './validation';

/**
 * Other games' names in a deck or a brick (v2.0 step 9, `e2names`; `@sap/shared` `nameProblems`, `docs/safety.md`
 * "Other games' names"): every NAME of `deckTextPaths` (the title, the things' names, the counts' labels, the cards'
 * names, the Dress labels, the bricks' titles), the deck's and the bricks' titles checked as titles too; never its
 * sentences (2026-11-25: the Ask and Tell words and the `say` lines may mention a game; the text filter reads them).
 * An issue per line and name, at the line's path, worded for the creator ("Flappy Bird is the name of a game by
 * .GEARS: pick your own name."). `validateDeck` and `validateBrick` add these; the player's `validateDeckForPlay`
 * does not (a game already out never stops playing when the list grows). Never throws.
 */
export function deckNameIssues(deck: unknown): Issue[] {
  const issues: Issue[] = [];
  for (const line of deckTextPaths(deck)) {
    for (const problem of nameProblems([{ text: line.text, title: line.title, sentence: line.sentence }])) issues.push({ path: line.path, message: problem.message });
  }
  return issues;
}

/**
 * v2.0 step 14d: the same names as the publish function answers them (v1's `gameNameProblems`): each problem with the field
 * a refusal names, `title` for the deck's title and `words` for every other name (a thing's, a label, a card's), and the
 * line's path. Sentences are skipped, as above.
 */
export function deckNameProblems(deck: unknown): Array<NameProblem & { field: 'title' | 'words'; path: string }> {
  const out: Array<NameProblem & { field: 'title' | 'words'; path: string }> = [];
  for (const line of deckTextPaths(deck)) {
    for (const problem of nameProblems([{ text: line.text, title: line.title, sentence: line.sentence }])) out.push({ ...problem, field: line.path === 'title' ? 'title' : 'words', path: line.path });
  }
  return out;
}
