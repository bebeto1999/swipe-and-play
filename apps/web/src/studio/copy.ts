import { SIZE_UNITS, WORLD, describeIssues, lowerName, validateDeckForPlay, type Count, type Deck, type Thing } from '@sap/deck';
import { freeId, noRefs, refsOf, renamed, type Maps } from './deckrow';

/**
 * "Copy to another game" (v2.0 step 14d; the design canvas's screen A button): a thing of one Studio game copied into
 * another of the creator's Studio games on this device, as one edit of that game (`deckrow.ts` `newCard`'s model):
 *
 * - the thing itself with everything it wears: its six trays, its touch rules, its modes, the counts it carries and the
 *   path it walks; its id renamed when the other game already has one (`frog` → `frog-2`), its name kept;
 * - what its rules name comes with it where the other game lacks it: a thing of the same id is that game's own (its
 *   coin), else the thing is brought in under a free id (not placed: the rule waits for it); a count of the same role is
 *   that game's own (its score, its lives), else it is brought in; a path comes renamed;
 * - a touch rule that sends the player to a card (`go`) stays behind (the cards are the other game's own), and says so;
 * - the copy is placed on that game's first card where it stood on its own card (inside the world), so it shows;
 * - the result is held to the player's check (`validateDeckForPlay`), else refused in its words, nothing changed.
 *
 * Pure: the caller saves the deck it answers to that game's draft.
 */
export type CopyResult = { ok: true; deck: Deck; id: string; left: string[] } | { ok: false; message: string };

export const COPY_COPY = {
  title: (name: string) => `Copy ${name} to another game`,
  line: 'It takes its stickers, its rules, its modes and what it carries. This game stays as it is.',
  none: 'Make another Studio game first: start one from a card on Studio’s home.',
  copied: (name: string, game: string) => `${name} is in ${game} now, on its first card.`,
  left: (n: number) => `${n === 1 ? 'One rule that goes to a card' : `${n} rules that go to a card`} stayed behind.`,
  open: 'Open it',
  button: 'Copy to another game',
  full: (game: string) => `${game} has no room for one more thing on its first card.`,
} as const;

export function copyThingInto(from: Deck, thingId: string, to: Deck): CopyResult {
  const source = from.things.find((t) => t.id === thingId);
  if (!source) return { ok: false, message: 'There is nothing to copy.' };
  const first = to.cards[0];
  if (!first) return { ok: false, message: 'That game has no card to put it on.' };
  const takenThings = new Set(to.things.map((t) => t.id));
  const maps: Maps = { things: new Map(), counts: new Map(), paths: new Map(), beats: new Map() };

  // The copy itself: always a new thing in the other game.
  const copyId = freeId(source.id, takenThings);
  takenThings.add(copyId);
  maps.things.set(source.id, copyId);
  // The rules that go to a card stay behind.
  const touch = (source.touch ?? []).filter((rule) => rule.then.do !== 'go');
  const leftBehind = (source.touch ?? []).length - touch.length;
  const own: Thing = { ...structuredClone(source), ...(touch.length ? { touch: structuredClone(touch) } : {}) };
  if (!touch.length) delete own.touch;

  // What it names: the other game's own thing of the same id, else brought in (and what that one names, in turn).
  const brought: Thing[] = [];
  const queue = [...refsOf(own, noRefs()).things].filter((id) => id !== source.id);
  const seen = new Set<string>([source.id]);
  while (queue.length) {
    const id = queue.shift() as string;
    if (seen.has(id)) continue;
    seen.add(id);
    if (to.things.some((t) => t.id === id)) continue;
    const theirs = from.things.find((t) => t.id === id);
    if (!theirs) continue;
    const fresh = freeId(id, takenThings);
    takenThings.add(fresh);
    maps.things.set(id, fresh);
    const kept: Thing = structuredClone(theirs);
    // A thing brought along keeps no rule that goes to a card either.
    if (kept.touch) kept.touch = kept.touch.filter((r) => r.then.do !== 'go');
    if (kept.touch && !kept.touch.length) delete kept.touch;
    brought.push(kept);
    for (const next of refsOf(kept, noRefs()).things) queue.push(next);
  }

  // The counts, the paths and the beats they name.
  const refs = refsOf(own, noRefs());
  for (const t of brought) refsOf(t, refs);
  const counts: Count[] = [];
  const takenCounts = new Set((to.counts ?? []).map((c) => c.id));
  for (const id of refs.counts) {
    const theirs = from.counts?.find((c) => c.id === id);
    if (!theirs) continue;
    const ours = (theirs.role !== 'own' ? to.counts?.find((c) => c.role === theirs.role) : undefined) ?? to.counts?.find((c) => c.id === id && c.role === theirs.role);
    if (ours) {
      maps.counts.set(id, ours.id);
      continue;
    }
    const fresh = freeId(id, takenCounts);
    takenCounts.add(fresh);
    maps.counts.set(id, fresh);
    counts.push({ ...structuredClone(theirs), id: fresh });
  }
  const paths: NonNullable<Deck['paths']> = [];
  const takenPaths = new Set((to.paths ?? []).map((p) => p.id));
  for (const id of refs.paths) {
    const theirs = from.paths?.find((p) => p.id === id);
    if (!theirs) continue;
    const fresh = freeId(id, takenPaths);
    takenPaths.add(fresh);
    maps.paths.set(id, fresh);
    paths.push({ ...structuredClone(theirs), id: fresh });
  }
  const beats: NonNullable<Deck['beats']> = [];
  const takenBeats = new Set((to.beats ?? []).map((b) => b.id));
  for (const id of refs.beats) {
    const theirs = from.beats?.find((b) => b.id === id);
    if (!theirs) continue;
    const fresh = freeId(id, takenBeats);
    takenBeats.add(fresh);
    maps.beats.set(id, fresh);
    beats.push({ ...structuredClone(theirs), id: fresh });
  }

  // Where it stood on its own card (its first placement), kept inside the world; else the middle.
  const size = SIZE_UNITS[source.look.size ?? 'medium'];
  const at = from.cards.flatMap((c) => c.put).find((p) => p.of === source.id);
  const x = Math.max(0, Math.min(WORLD.w - size, at?.x ?? (WORLD.w - size) / 2));
  const y = Math.max(0, Math.min(WORLD.h - size, at?.y ?? (WORLD.h - size) / 2));
  const placed = { of: copyId, x: Math.round(x), y: Math.round(y), ...(at?.flip ? { flip: true } : {}) };

  const next: Deck = {
    ...to,
    things: [...to.things, { ...renamed(own, maps), id: copyId }, ...brought.map((t) => ({ ...renamed(t, maps), id: maps.things.get(t.id) ?? t.id }))],
    ...(counts.length ? { counts: [...(to.counts ?? []), ...counts] } : {}),
    ...(paths.length ? { paths: [...(to.paths ?? []), ...paths] } : {}),
    ...(beats.length ? { beats: [...(to.beats ?? []), ...beats] } : {}),
    cards: to.cards.map((c, i) => (i === 0 ? { ...c, put: [...c.put, placed] } : c)),
  };
  const checked = validateDeckForPlay(next);
  if (!checked.ok) return { ok: false, message: `That game can’t take ${lowerName(source.name)} like this: ${describeIssues(checked.issues.slice(0, 1))}.` };
  return { ok: true, deck: next, id: copyId, left: leftBehind ? [COPY_COPY.left(leftBehind)] : [] };
}
