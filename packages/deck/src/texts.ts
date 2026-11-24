/**
 * Every word of a deck the publish filter must see (the server's `gameText.ts` reads these as it reads v1's
 * `contentTexts`): the title, the things' names, the counts' labels, then card by card its name, an Ask
 * card's questions each followed by its answers, a Tell card's pages each followed by its choices, a Dress
 * card's option labels, and every `say` line (a moment's or a touch rule's). Trimmed, each once, empty ones
 * left out, in that stable order; nothing else (no ids, no art refs, no handles: those are the account's).
 * Takes any value (raw JSON before validation), never throws.
 */
export function deckTexts(deck: unknown): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (value: unknown) => {
    if (typeof value !== 'string') return;
    const line = value.trim();
    if (!line || seen.has(line)) return;
    seen.add(line);
    out.push(line);
  };
  const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
  const record = (value: unknown): Record<string, unknown> => (typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {});
  const effectLine = (effect: unknown) => {
    const e = record(effect);
    if (e.do === 'say') push(e.line);
  };

  const d = record(deck);
  push(d.title);
  for (const thing of list(d.things)) push(record(thing).name);
  for (const count of list(d.counts)) push(record(count).label);
  for (const thing of list(d.things)) for (const rule of list(record(thing).touch)) effectLine(record(rule).then);
  for (const card of list(d.cards)) {
    const c = record(card);
    push(c.name);
    for (const q of list(c.questions)) {
      push(record(q).text);
      for (const a of list(record(q).answers)) push(a);
    }
    for (const page of list(c.pages)) {
      push(record(page).text);
      for (const choice of list(record(page).choices)) push(record(choice).text);
    }
    for (const option of list(c.options)) push(record(option).label);
    for (const moment of list(c.moments)) effectLine(record(moment).then);
  }
  return out;
}
