/**
 * The allow list of the trademark-name check (v2.0 step 9, `e2names`; `docs/safety.md` "Other games' names"): everyday
 * phrases that contain a listed name and are NOT the name. PLAIN DATA the owner edits when a creator's ordinary
 * words are refused (the review path: the refusal names the word, the creator writes in or the owner reads the
 * publish function's `names` log lines, the owner adds the phrase here, `npm run test:unit -- --project shared`,
 * then a deploy). A phrase is folded and matched as the list is (`names.ts`): any listed name found wholly inside an
 * allowed phrase is let through. Keep each one as narrow as the false alarm: the phrase, never the name alone.
 */
export const ALLOWED_NAMES: readonly string[] = [
  // "Mario" is also a first name; these are the everyday forms seen in testing, never the character.
  'Mario Andretti',
  // "Zelda" as a first name in a family story.
  'Aunt Zelda',
  'Grandma Zelda',
  // Doodle Jump stays listed; a doodle that jumps is not the game.
  'doodle jumps',
  // "Flappy" stays listed (the 2014 clones were "Flappy" this and that); a rabbit's ears are not the game.
  'flappy ears',
];
