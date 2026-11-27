import { UNLOCK_BESTS, bestChoices, fixedThings, keptCountOf, progressReading, withBest, withDaily, withLevels, withUnlock, withoutUnlock, type Deck, type Unlock } from '@sap/deck';

/**
 * Studio's Progress sheet (v2.0 step 21, `e2progr`): the progression stickers as rows of feel-word pills, each pick one
 * edit held to the player's check (`tryEdit`), the reading under them. The stickers themselves are `@sap/deck`
 * `progress.ts`; the player keeps what a player reached on their own device (`@sap/runtime` `progress.ts`).
 */
export const PROGRESS_COPY = {
  open: 'Progress',
  title: 'Progress',
  line: 'What a player keeps from one game to the next, on their own device.',
  best: 'Best run',
  off: 'Off',
  levels: 'Levels',
  levelsOn: 'Every card a level',
  levelsOne: 'Add a second card to make levels.',
  daily: 'Daily game',
  dailyOn: 'A new one every day',
  unlocks: 'Unlocks',
  unlocksLine: 'Pick a thing, then when it comes.',
  unlocksNeed: 'Turn on Best run or Levels to make things come later.',
  unlocksNone: 'Every thing here is needed from the start.',
  when: (name: string) => `When the ${name} comes`,
  start: 'From the start',
  bestAt: (n: number) => `Best ${n}`,
  levelAt: (n: number) => `Level ${n}`,
  readsAs: 'Reads as:',
  nothing: 'Nothing is kept: every game starts the same.',
  done: 'Done',
  close: 'Close',
} as const;

export interface ProgressChoice {
  key: string;
  label: string;
  chosen: boolean;
  apply: (deck: Deck) => Deck;
}

export interface ProgressRow {
  key: 'best' | 'levels' | 'daily';
  label: string;
  choices: ProgressChoice[];
  /** A line instead of the pills (Levels on a one-card game). */
  line?: string;
}

/** The three rows of on-or-off stickers: Best run (off or a count), Levels, a new game every day. */
export function progressRows(deck: Deck): ProgressRow[] {
  const kept = keptCountOf(deck)?.id ?? null;
  const rows: ProgressRow[] = [
    {
      key: 'best',
      label: PROGRESS_COPY.best,
      choices: [{ key: 'off', label: PROGRESS_COPY.off, chosen: kept === null, apply: (d) => withBest(d, null) }, ...bestChoices(deck).map((c) => ({ key: c.id, label: c.label, chosen: kept === c.id, apply: (d: Deck) => withBest(d, c.id) }))],
    },
    deck.cards.length < 2 && !deck.progress?.levels
      ? { key: 'levels', label: PROGRESS_COPY.levels, choices: [], line: PROGRESS_COPY.levelsOne }
      : {
          key: 'levels',
          label: PROGRESS_COPY.levels,
          choices: [
            { key: 'off', label: PROGRESS_COPY.off, chosen: !deck.progress?.levels, apply: (d) => withLevels(d, false) },
            { key: 'on', label: PROGRESS_COPY.levelsOn, chosen: deck.progress?.levels === true, apply: (d) => withLevels(d, true) },
          ],
        },
    {
      key: 'daily',
      label: PROGRESS_COPY.daily,
      choices: [
        { key: 'off', label: PROGRESS_COPY.off, chosen: !deck.daily, apply: (d) => withDaily(d, false) },
        { key: 'on', label: PROGRESS_COPY.dailyOn, chosen: deck.daily === true, apply: (d) => withDaily(d, true) },
      ],
    },
  ];
  return rows;
}

/** The things a creator may make wait (with the one waiting now first-class: its chip shows it), in the deck's order. */
export function unlockThings(deck: Deck): Array<{ id: string; name: string; unlock: Unlock | null }> {
  const fixed = fixedThings(deck);
  return deck.things.filter((t) => !fixed.has(t.id)).map((t) => ({ id: t.id, name: t.name, unlock: deck.progress?.unlocks?.find((u) => u.thing === t.id) ?? null }));
}

/** When a thing may come: from the start, at a best (with Best run on), at a level (with Levels on, 2 to the deck's cards, at most 8 chips). */
export function unlockWhens(deck: Deck, thing: string): ProgressChoice[] {
  const now = deck.progress?.unlocks?.find((u) => u.thing === thing) ?? null;
  const out: ProgressChoice[] = [{ key: 'start', label: PROGRESS_COPY.start, chosen: now === null, apply: (d) => withoutUnlock(d, thing) }];
  const set = (u: Unlock) => (d: Deck) => {
    const next = withUnlock(d, u);
    if (!next) throw new Error(`The ${thing} can’t wait: it is needed from the start.`);
    return next;
  };
  if (deck.progress?.best) for (const n of UNLOCK_BESTS) out.push({ key: `best-${n}`, label: PROGRESS_COPY.bestAt(n), chosen: now?.best === n, apply: set({ thing, best: n }) });
  if (deck.progress?.levels) for (let n = 2; n <= Math.min(deck.cards.length, 9); n += 1) out.push({ key: `level-${n}`, label: PROGRESS_COPY.levelAt(n), chosen: now?.level === n, apply: set({ thing, level: n }) });
  return out;
}

/** The sheet's reading: the deck's progression in sentences, or that nothing is kept. */
export function progressLines(deck: Deck): string[] {
  const lines = progressReading(deck);
  return lines.length ? lines : [PROGRESS_COPY.nothing];
}

