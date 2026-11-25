/**
 * One line of a deck's words with where it sits (`cards[2].pages[0].text`), whether it is a title (the deck's, a
 * brick's) and whether it is a sentence (2026-11-25: an Ask card's questions and answers, a Tell card's pages and
 * choices, a `say` line: the names check skips it, the text filter reads it); the rest are names (things', counts'
 * labels, cards', Dress labels).
 */
export interface DeckText {
  path: string;
  text: string;
  title: boolean;
  sentence: boolean;
}

/**
 * Every line of words a deck (or, v2.0 step 9, a brick) carries, with its path, untrimmed, in a stable order: the
 * title, the things' names, the counts' labels, the things' touch rules' `say` lines, then card by card its name,
 * an Ask card's questions each followed by its answers, a Tell card's pages each followed by its choices, a Dress
 * card's option labels and its moments' `say` lines; a brick's own moments' `say` lines; last the bricks' credited
 * titles (step 15). Nothing else (no ids, no art refs, no handles: those are the account's). Takes any value (raw
 * JSON before validation), never throws.
 */
export function deckTextPaths(deck: unknown): DeckText[] {
  const out: DeckText[] = [];
  const push = (path: string, value: unknown, title = false) => {
    if (typeof value === 'string') out.push({ path, text: value, title, sentence: false });
  };
  const sentence = (path: string, value: unknown) => {
    if (typeof value === 'string') out.push({ path, text: value, title: false, sentence: true });
  };
  const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
  const record = (value: unknown): Record<string, unknown> => (typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
  const effectLine = (path: string, effect: unknown) => {
    const e = record(effect);
    if (e.do === 'say') sentence(`${path}.line`, e.line);
  };

  const d = record(deck);
  push('title', d.title, true);
  list(d.things).forEach((thing, i) => push(`things[${i}].name`, record(thing).name));
  list(d.counts).forEach((count, i) => push(`counts[${i}].label`, record(count).label));
  list(d.things).forEach((thing, i) => list(record(thing).touch).forEach((rule, j) => effectLine(`things[${i}].touch[${j}].then`, record(rule).then)));
  list(d.cards).forEach((card, i) => {
    const c = record(card);
    const at = `cards[${i}]`;
    push(`${at}.name`, c.name);
    list(c.questions).forEach((q, j) => {
      sentence(`${at}.questions[${j}].text`, record(q).text);
      list(record(q).answers).forEach((a, k) => sentence(`${at}.questions[${j}].answers[${k}]`, a));
    });
    list(c.pages).forEach((page, j) => {
      sentence(`${at}.pages[${j}].text`, record(page).text);
      list(record(page).choices).forEach((choice, k) => sentence(`${at}.pages[${j}].choices[${k}].text`, record(choice).text));
    });
    list(c.options).forEach((option, j) => push(`${at}.options[${j}].label`, record(option).label));
    // v2.0 step 10b: a Dress card with rows: its first row's heading, each row's heading and options, its confirm pill.
    push(`${at}.label`, c.label);
    list(c.more).forEach((row, r) => {
      push(`${at}.more[${r}].label`, record(row).label);
      list(record(row).options).forEach((option, j) => push(`${at}.more[${r}].options[${j}].label`, record(option).label));
    });
    push(`${at}.confirm`, c.confirm);
    list(c.moments).forEach((moment, j) => effectLine(`${at}.moments[${j}].then`, record(moment).then));
  });
  list(d.moments).forEach((moment, j) => effectLine(`moments[${j}].then`, record(moment).then));
  list(d.bricks).forEach((brick, i) => push(`bricks[${i}].title`, record(brick).title, true));
  return out;
}

/**
 * Every word of a deck the publish filter must see (the server's `gameText.ts` reads these as it reads v1's
 * `contentTexts`): `deckTextPaths`'s lines, trimmed, each once, empty ones left out, in that stable order.
 * Takes any value (raw JSON before validation), never throws.
 */
export function deckTexts(deck: unknown): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const { text } of deckTextPaths(deck)) {
    const line = text.trim();
    if (!line || seen.has(line)) continue;
    seen.add(line);
    out.push(line);
  }
  return out;
}
