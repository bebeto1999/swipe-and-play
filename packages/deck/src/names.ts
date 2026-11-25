import { nameProblems } from '@sap/shared/names';
import { deckTextPaths } from './texts';
import type { Issue } from './validation';

/**
 * Other games' names in a deck or a brick (v2.0 step 9, `e2names`; `@sap/shared` `nameProblems`, `docs/safety.md`
 * "Other games' names"): every line of words (`deckTextPaths`: the title, the things' names, the counts' labels, the
 * Ask and Tell words, the Dress labels, the `say` lines, the bricks' titles), the deck's and the bricks' titles
 * checked as titles too. An issue per line and name, at the line's path, worded for the creator ("Flappy Bird is the
 * name of a game by .GEARS: pick your own name."). `validateDeck` and `validateBrick` add these; the player's
 * `validateDeckForPlay` does not (a game already out never stops playing when the list grows). Never throws.
 */
export function deckNameIssues(deck: unknown): Issue[] {
  const issues: Issue[] = [];
  for (const line of deckTextPaths(deck)) {
    for (const problem of nameProblems([{ text: line.text, title: line.title }])) issues.push({ path: line.path, message: problem.message });
  }
  return issues;
}
