import { cardHeroOf } from './deck';
import type { Count, Deck, Progress, Thing, Unlock } from './schema';
import { capital, lowerName, type Feel } from './trays';
import { UNLOCKS_MAX, type ProgressSticker } from './vocabulary';

/**
 * The progression stickers (v2.0 step 21, `e2progr`; `docs/engine-v2/README.md` "What step 21 built"): what they are called,
 * how they read, which things may wait for an unlock, and the deck's pure edits that Studio's Progress sheet makes. Plain TS;
 * the runtime keeps the player's progress (`@sap/runtime` `progress.ts`), the schema is `ProgressSchema` plus the header's
 * `daily`.
 *
 * - Best run (`progress.best`): the count whose best run the player's device keeps; the game shows it under the score and the
 *   game over says "New best!". The `best` trigger ("score beats your best") fires against it (and against the best of any
 *   count a `best` rule card names).
 * - Levels (`progress.levels`): every card is a level, "Level 2 of 4" under the score; a run goes on from the level the last run
 *   reached, and a game won from the start of its last level begins again at level 1.
 * - Unlocks (`progress.unlocks`): a thing that is not in the game until the best reaches a number or a level is reached.
 * - A new game every day (`daily`, step 19's seam): the day's seed, the same game for everyone that day; the best is that day's.
 */

export const PROGRESS_FEEL: Readonly<Record<ProgressSticker, Feel>> = {
  best: { label: 'Best run', reads: 'keeps your best {count}' },
  levels: { label: 'Levels', reads: 'every card is a level, and you go on from the one you reached' },
  unlocks: { label: 'Unlocks', reads: 'some things come later' },
  daily: { label: 'A new game every day', reads: 'a new game every day, the same for everyone' },
};

/** The roles a best run may be kept of (a number that grows as you play well). */
export const BEST_ROLES: ReadonlyArray<Count['role']> = ['score', 'progress', 'distance', 'own'];

/** The count a game keeps the best run of: `progress.best` when it names a count of the deck, else none. */
export function keptCountOf(deck: Pick<Deck, 'progress' | 'counts'>): Count | undefined {
  const id = deck.progress?.best;
  return id ? (deck.counts ?? []).find((c) => c.id === id) : undefined;
}

/** Every count whose best the player's device keeps: the kept count and any count a `best` rule card names. */
export function bestCountsOf(deck: Pick<Deck, 'progress' | 'counts' | 'cards'>): string[] {
  const ids = new Set<string>();
  const kept = keptCountOf(deck);
  if (kept) ids.add(kept.id);
  for (const card of deck.cards) for (const m of card.moments ?? []) if (m.when.on === 'best') ids.add(m.when.count);
  return [...ids].filter((id) => (deck.counts ?? []).some((c) => c.id === id));
}

/** The deck wears a progression sticker (or a `best` rule card): the player keeps progress for it. */
export function isProgressive(deck: Pick<Deck, 'progress' | 'counts' | 'cards' | 'daily'>): boolean {
  return Boolean(deck.daily || deck.progress?.levels || deck.progress?.unlocks?.length || bestCountsOf(deck).length);
}

/** The counts a best run may be kept of, in the deck's order. */
export function bestChoices(deck: Pick<Deck, 'counts'>): Count[] {
  return (deck.counts ?? []).filter((c) => BEST_ROLES.includes(c.role));
}

/**
 * The things that may wait for an unlock: never a card's player, a goal's thing (the card could not be won), a Dress card's
 * thing or a row's (the garage would be empty), or a thing a joint ties (a car's wheel). A thing already waiting is still one.
 */
export function unlockableThings(deck: Pick<Deck, 'things' | 'cards'>): Thing[] {
  const fixed = fixedThings(deck);
  return deck.things.filter((t) => !fixed.has(t.id));
}

/** The things a deck needs from its start (the reasons of `unlockableThings`), with why. */
export function fixedThings(deck: Pick<Deck, 'things' | 'cards'>): Map<string, string> {
  const fixed = new Map<string, string>();
  for (const card of deck.cards) {
    const hero = cardHeroOf(deck, card);
    if (hero) fixed.set(hero.id, 'it is the player on a card');
    const goal = 'goal' in card ? card.goal : undefined;
    if (goal && (goal.kind === 'reach' || goal.kind === 'clear')) fixed.set(goal.thing, 'a card is won with it');
    if (card.kind === 'dress') {
      fixed.set(card.thing, 'a Dress card dresses it');
      for (const row of card.more ?? []) fixed.set(row.thing, 'a Dress card dresses it');
    }
    for (const j of ('joints' in card ? card.joints : undefined) ?? []) {
      fixed.set(j.a, 'a joint ties it');
      fixed.set(j.b, 'a joint ties it');
    }
  }
  return fixed;
}

const nameOf = (deck: Pick<Deck, 'things'>, id: string) => lowerName(deck.things.find((t) => t.id === id)?.name ?? id);
const countName = (deck: Pick<Deck, 'counts'>, id: string | undefined) => lowerName((deck.counts ?? []).find((c) => c.id === id)?.label ?? 'score');
/** A count's label reads as many ("coins", "right answers") or one ("score", "progress"). */
const many = (label: string) => /[^s]s$/i.test(label.trim().split(' ').pop() ?? '');
/** "your best score" / "your best run of coins". */
const bestOf = (label: string) => (many(label) ? `your best run of ${label}` : `your best ${label}`);

/** One unlock in a sentence: "The hat comes when your best score reaches 20." / "… when your best run reaches 5 coins." / "The hat comes at level 3." */
export function unlockReads(deck: Pick<Deck, 'things' | 'counts' | 'progress'>, unlock: Unlock): string {
  const thing = `the ${nameOf(deck, unlock.thing)}`;
  if (unlock.level !== undefined) return `${capital(thing)} comes at level ${unlock.level}.`;
  const label = countName(deck, deck.progress?.best);
  return many(label) ? `${capital(thing)} comes when your best run reaches ${unlock.best} ${label}.` : `${capital(thing)} comes when your best ${label} reaches ${unlock.best}.`;
}

/** The deck's progression in sentences, one a sticker it wears (empty without any). */
export function progressReading(deck: Pick<Deck, 'things' | 'counts' | 'cards' | 'progress' | 'daily'>): string[] {
  const lines: string[] = [];
  const kept = keptCountOf(deck);
  if (kept) lines.push(`Keeps ${bestOf(lowerName(kept.label))}${deck.daily ? ' of the day' : ''}.`);
  if (deck.progress?.levels) lines.push(`Every card is a level (${deck.cards.length} in all), and you go on from the one you reached.`);
  for (const u of deck.progress?.unlocks ?? []) lines.push(unlockReads(deck, u));
  if (deck.daily) lines.push('A new game every day, the same for everyone.');
  return lines;
}

/** "Level 2 of 4" (`index` the card's place from 0). */
export const levelWords = (index: number, of: number) => `Level ${index + 1} of ${of}`;

// ---------------------------------------------------------------------------------------------
// The edits (Studio's Progress sheet; pure copies, the deck still validates)
// ---------------------------------------------------------------------------------------------
function withProgress(deck: Deck, change: (p: Progress) => Progress): Deck {
  const next = change({ ...(deck.progress ?? {}) });
  const clean: Progress = {};
  if (next.best) clean.best = next.best;
  if (next.levels) clean.levels = true;
  if (next.unlocks?.length) clean.unlocks = next.unlocks;
  const { progress: _old, ...rest } = deck;
  return Object.keys(clean).length ? { ...rest, progress: clean } : rest;
}

/**
 * Best run on a count, or off (null). Off takes the unlocks that wait for a best with it (they could never come); a `best` rule
 * card keeps its own count's best whatever this says.
 */
export function withBest(deck: Deck, count: string | null): Deck {
  return withProgress(deck, (p) => ({ ...p, best: count ?? undefined, unlocks: count ? p.unlocks : p.unlocks?.filter((u) => u.best === undefined) }));
}

/** Levels on or off. Off takes the unlocks that wait for a level with it. */
export function withLevels(deck: Deck, on: boolean): Deck {
  return withProgress(deck, (p) => ({ ...p, levels: on || undefined, unlocks: on ? p.unlocks : p.unlocks?.filter((u) => u.level === undefined) }));
}

/** A new game every day, on or off (the header's `daily`). */
export function withDaily(deck: Deck, on: boolean): Deck {
  const { daily: _old, ...rest } = deck;
  return on ? { ...rest, daily: true } : rest;
}

/** An unlock added, or put in place of the one for the same thing; refused (null) past `UNLOCKS_MAX` or for a thing that cannot wait. */
export function withUnlock(deck: Deck, unlock: Unlock): Deck | null {
  if (fixedThings(deck).has(unlock.thing)) return null;
  const list = deck.progress?.unlocks ?? [];
  const others = list.filter((u) => u.thing !== unlock.thing);
  if (others.length >= UNLOCKS_MAX) return null;
  const at = list.findIndex((u) => u.thing === unlock.thing);
  const next = at < 0 ? [...others, unlock] : list.map((u, i) => (i === at ? unlock : u));
  return withProgress(deck, (p) => ({ ...p, unlocks: next }));
}

/** The unlock of `thing` taken off (the thing is in the game from the start again). */
export function withoutUnlock(deck: Deck, thing: string): Deck {
  return withProgress(deck, (p) => ({ ...p, unlocks: p.unlocks?.filter((u) => u.thing !== thing) }));
}

/** The progression's issues (`validateDeck`): a kept count of the deck, unlocks on things that may wait, a level within the deck. */
export function progressProblems(deck: Pick<Deck, 'things' | 'counts' | 'cards' | 'progress'>): Array<{ path: string; message: string }> {
  const out: Array<{ path: string; message: string }> = [];
  const p = deck.progress;
  if (!p) return out;
  const counts = new Map((deck.counts ?? []).map((c) => [c.id, c]));
  if (p.best !== undefined) {
    const c = counts.get(p.best);
    if (!c) out.push({ path: 'progress.best', message: `no count "${p.best}" in this game to keep the best of` });
    else if (!BEST_ROLES.includes(c.role)) out.push({ path: 'progress.best', message: `a best run is kept of a score, progress, distance or own count, not ${c.role}` });
  }
  const fixed = fixedThings(deck);
  const seen = new Set<string>();
  (p.unlocks ?? []).forEach((u, i) => {
    const at = `progress.unlocks[${i}]`;
    if (!deck.things.some((t) => t.id === u.thing)) out.push({ path: `${at}.thing`, message: `no thing "${u.thing}" in this game to unlock` });
    else if (fixed.has(u.thing)) out.push({ path: `${at}.thing`, message: `${capital(`the ${nameOf(deck, u.thing)}`)} is in the game from the start: ${fixed.get(u.thing)}` });
    if (seen.has(u.thing)) out.push({ path: `${at}.thing`, message: `a second unlock for "${u.thing}"` });
    seen.add(u.thing);
    if (u.best !== undefined && !p.best) out.push({ path: `${at}.best`, message: 'an unlock by your best needs Best run on' });
    if (u.level !== undefined) {
      if (!p.levels) out.push({ path: `${at}.level`, message: 'an unlock by level needs Levels on' });
      else if (u.level > deck.cards.length) out.push({ path: `${at}.level`, message: `this game has ${deck.cards.length} levels, not ${u.level}` });
    }
  });
  return out;
}

/** The card index a level number names (1-based), clamped to the deck. */
export const levelIndex = (deck: Pick<Deck, 'cards'>, level: number): number => Math.max(0, Math.min(deck.cards.length - 1, Math.floor(level) - 1));
