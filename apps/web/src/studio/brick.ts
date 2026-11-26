import { BRICKS_MAX, SIZE_UNITS, WORLD, andList, describeIssues, lowerName, validateBrickForPlay, validateDeckForPlay, type Brick, type Card, type Count, type Deck, type Moment, type Placement, type Thing, type TouchRule } from '@sap/deck';
import { freeId, noRefs, refsOf, renamed, type Maps } from './deckrow';
import { timelineRows } from './moments';

/**
 * Brick Maker and the brick shelf (v2.0 step 15, `e2brick`; the box: "group things, stickers and moments into a Brick, name
 * it, publish it to a shelf with credit; bricks are JSON fragments and pass the same checks as games; drop a brick into any
 * deck"). Pure, on `@sap/deck`'s `Brick` (step 3's `BrickSchema`, with step 15's `put`), in Copy to another game's model
 * (`copy.ts`, `deckrow.ts` `newCard`'s renaming helpers):
 *
 * - `brickChoices`: what a brick can take from the card the world shows: every thing of the game, and the card's rule cards
 *   (a rule card that goes to a card or starts a spawner needs a card of its own, so it stays in the game and says so);
 * - `makeBrick`: the things picked with everything they wear (their six trays, their touch rules, their modes), what their
 *   rules and the rule cards picked name (another thing, a count, a path, a beat) brought along, and where they stood on
 *   the card (`put`); held to the brick's own check (`validateBrickForPlay`: names wait for the shelf's publish);
 * - `dropBrick`: a brick into any deck on the card the world shows, as ONE edit: every thing a new thing (its id renamed
 *   where the deck has one: `coin` → `coin-2`), a count of the same role the deck's own (its score, its lives), paths and
 *   beats renamed, its rule cards on that card, its things where they stood; a brick from the shelf credited on the deck
 *   (`bricks`: `{id, title, creator}`, once a brick); held to the player's check (`validateDeckForPlay`), else refused in
 *   its words and nothing changed.
 */

/** A deck's credit for a brick it took parts from (`DeckSchema`'s `bricks`). */
export type BrickCredit = NonNullable<Deck['bricks']>[number];

export interface BrickMomentChoice {
  readonly index: number;
  /** Where it sits on the card's timeline ("0:15", "Start", "Any time"). */
  readonly at: string;
  readonly sentence: string;
  /** Whether it can go in a brick (false: it needs a card of its own). */
  readonly fits: boolean;
}

/** An effect that needs a card of its own (another card to go to, a spawner on the card): it stays in the game. */
const needsCard = (effect: { do: string }) => effect.do === 'go' || effect.do === 'spawner';

/** What the maker offers on `card`: the game's things and the card's rule cards. */
export function brickChoices(deck: Deck, card: Card): { things: Array<{ id: string; name: string }>; moments: BrickMomentChoice[] } {
  const rows = timelineRows(deck, card);
  return {
    things: deck.things.map((t) => ({ id: t.id, name: t.name })),
    moments: rows.map((row) => ({ index: row.index, at: row.at, sentence: row.sentence, fits: !needsCard((card.moments?.[row.index] as Moment).then) })),
  };
}

export interface BrickPick {
  readonly things: ReadonlyArray<string>;
  /** Indexes of the card's rule cards. */
  readonly moments: ReadonlyArray<number>;
}

export type MadeBrick = { ok: true; brick: Brick; along: string[]; left: number } | { ok: false; message: string };

export const BRICK_WORDS = {
  pickOne: 'Pick at least one thing to make a brick of.',
  refused: (why: string) => `That can’t be a brick like this: ${why}.`,
  full: `This game credits ${BRICKS_MAX} bricks already.`,
  noCard: 'This game has no card to drop it on.',
  cantTake: (title: string, why: string) => `This game can’t take ${title} like this: ${why}.`,
} as const;

/** The rules a thing keeps in a brick: none that needs a card of its own. */
function touchKept(thing: Thing): { thing: Thing; left: number } {
  const all = thing.touch ?? [];
  const kept: TouchRule[] = all.filter((rule) => !needsCard(rule.then));
  const out: Thing = structuredClone(thing);
  if (kept.length) out.touch = structuredClone(kept);
  else delete out.touch;
  return { thing: out, left: all.length - kept.length };
}

/** A default name for a brick of these things: "Frog and Coin". */
export function brickTitleOf(deck: Deck, things: ReadonlyArray<string>): string {
  const names = things.map((id) => deck.things.find((t) => t.id === id)?.name ?? id);
  return andList(names).slice(0, 60) || 'My brick';
}

/**
 * The brick of `pick` on `card`: the things picked, the rule cards picked, and what they name brought along. `id`, `title`
 * and `creator` are the brick's own (the shelf's server puts the account's name in `creator` anyway).
 */
export function makeBrick(deck: Deck, card: Card, pick: BrickPick, meta: { id: string; title: string; creator: string }): MadeBrick {
  const picked = pick.things.filter((id) => deck.things.some((t) => t.id === id));
  if (!picked.length) return { ok: false, message: BRICK_WORDS.pickOne };
  const moments: Moment[] = pick.moments.flatMap((i) => {
    const m = card.moments?.[i];
    return m && !needsCard(m.then) ? [structuredClone(m)] : [];
  });

  // The things: the picks, then whatever their rules and the rule cards name, until none is new.
  const included = new Map<string, Thing>();
  let left = 0;
  const queue = [...picked, ...refsOf(moments, noRefs()).things];
  while (queue.length) {
    const id = queue.shift() as string;
    if (included.has(id)) continue;
    const theirs = deck.things.find((t) => t.id === id);
    if (!theirs) continue;
    const kept = touchKept(theirs);
    left += kept.left;
    included.set(id, kept.thing);
    for (const next of refsOf(kept.thing, noRefs()).things) queue.push(next);
  }
  const things = [...included.values()];
  const refs = refsOf(moments, noRefs());
  for (const t of things) refsOf(t, refs);
  const counts: Count[] = (deck.counts ?? []).filter((c) => refs.counts.has(c.id)).map((c) => structuredClone(c));
  const paths = (deck.paths ?? []).filter((p) => refs.paths.has(p.id)).map((p) => structuredClone(p));
  const beats = (deck.beats ?? []).filter((b) => refs.beats.has(b.id)).map((b) => structuredClone(b));

  // Where they stood: their placements on this card, else a thing's first placement on another card.
  const put: Placement[] = [];
  for (const t of things) {
    const here = card.put.filter((p) => p.of === t.id);
    const there = here.length ? here : deck.cards.flatMap((c) => c.put).filter((p) => p.of === t.id).slice(0, 1);
    put.push(...there.map((p) => structuredClone(p)));
  }

  const brick: Brick = {
    v: 2,
    brick: meta.id,
    title: meta.title.trim().slice(0, 60) || brickTitleOf(deck, picked),
    creator: meta.creator.slice(0, 40) || 'a guest',
    things,
    ...(counts.length ? { counts } : {}),
    ...(paths.length ? { paths } : {}),
    ...(beats.length ? { beats } : {}),
    ...(moments.length ? { moments } : {}),
    ...(put.length ? { put: put.slice(0, 60) } : {}),
  };
  const checked = validateBrickForPlay(brick);
  if (!checked.ok) return { ok: false, message: BRICK_WORDS.refused(describeIssues(checked.issues.slice(0, 1))) };
  const along = things.filter((t) => !picked.includes(t.id)).map((t) => t.name).concat(counts.map((c) => c.label));
  return { ok: true, brick, along, left: left + pick.moments.length - moments.length };
}

/** "Frog and coin, with 1 rule card": a brick in plain words (its shelf row's line). */
export function brickSentence(brick: Brick): string {
  const names = andList(brick.things.map((t, i) => (i === 0 ? t.name : lowerName(t.name))));
  const n = brick.moments?.length ?? 0;
  return n ? `${names}, with ${n} rule ${n === 1 ? 'card' : 'cards'}` : names;
}

export type DropResult = { ok: true; deck: Deck; ids: string[] } | { ok: false; message: string };

/**
 * `brick` dropped into `deck` on the card `cardId` (above). `credit`: a brick from the shelf (someone's on the server) is
 * credited on the deck; a brick of the creator's own (made on this device) is not.
 */
export function dropBrick(deck: Deck, brick: Brick, cardId: string, credit: BrickCredit | null = null): DropResult {
  const at = deck.cards.findIndex((c) => c.id === cardId);
  const card = deck.cards[at];
  if (!card) return { ok: false, message: BRICK_WORDS.noCard };
  const maps: Maps = { things: new Map(), counts: new Map(), paths: new Map(), beats: new Map() };
  const takenThings = new Set(deck.things.map((t) => t.id));
  for (const t of brick.things) {
    const fresh = freeId(t.id, takenThings);
    takenThings.add(fresh);
    maps.things.set(t.id, fresh);
  }
  const counts: Count[] = [];
  const takenCounts = new Set((deck.counts ?? []).map((c) => c.id));
  for (const c of brick.counts ?? []) {
    const ours = (c.role !== 'own' ? deck.counts?.find((d) => d.role === c.role) : undefined) ?? deck.counts?.find((d) => d.id === c.id && d.role === c.role);
    if (ours) {
      maps.counts.set(c.id, ours.id);
      continue;
    }
    const fresh = freeId(c.id, takenCounts);
    takenCounts.add(fresh);
    maps.counts.set(c.id, fresh);
    counts.push({ ...structuredClone(c), id: fresh });
  }
  const paths: NonNullable<Deck['paths']> = [];
  const takenPaths = new Set((deck.paths ?? []).map((p) => p.id));
  for (const p of brick.paths ?? []) {
    const fresh = freeId(p.id, takenPaths);
    takenPaths.add(fresh);
    maps.paths.set(p.id, fresh);
    paths.push({ ...structuredClone(p), id: fresh });
  }
  const beats: NonNullable<Deck['beats']> = [];
  const takenBeats = new Set((deck.beats ?? []).map((b) => b.id));
  for (const b of brick.beats ?? []) {
    const fresh = freeId(b.id, takenBeats);
    takenBeats.add(fresh);
    maps.beats.set(b.id, fresh);
    beats.push({ ...structuredClone(b), id: fresh });
  }
  const things = brick.things.map((t) => ({ ...renamed(structuredClone(t), maps), id: maps.things.get(t.id) as string }));
  // Where they stood. On a card that does not scroll (one screen) the group is laid inside the world as it stood, moved
  // sideways as a whole (or pressed together when it was wider than a screen), so a thing from a Run card's track shows.
  const scrolls = card.kind === 'run' || ((card as { screens?: number }).screens ?? 1) > 1;
  const sizeOf = (id: string) => SIZE_UNITS[brick.things.find((t) => t.id === id)?.look.size ?? 'medium'];
  const placed = (brick.put ?? []).map((p) => ({ ...renamed(structuredClone(p), maps), size: sizeOf(p.of) }));
  const left = Math.min(...placed.map((p) => p.x));
  const right = Math.max(...placed.map((p) => p.x + p.size));
  const wide = right - left;
  const put: Placement[] = placed.map(({ size, ...p }) => {
    if (scrolls) return p;
    const x = wide <= WORLD.w ? p.x - left + Math.max(0, Math.min(left, WORLD.w - wide)) : ((p.x - left) / Math.max(1, wide - size)) * (WORLD.w - size);
    return { ...p, x: Math.round(Math.max(0, Math.min(WORLD.w - size, x))), y: Math.round(Math.max(0, Math.min(WORLD.h - size, p.y))) };
  });
  const moments = (brick.moments ?? []).map((m) => renamed(structuredClone(m), maps));

  let bricks = deck.bricks;
  if (credit) {
    const others = (deck.bricks ?? []).filter((b) => b.id !== credit.id);
    if (others.length >= BRICKS_MAX) return { ok: false, message: BRICK_WORDS.full };
    bricks = [...others, { id: credit.id, title: credit.title.slice(0, 60), creator: credit.creator.slice(0, 40) }];
  }

  const next: Deck = {
    ...deck,
    things: [...deck.things, ...things],
    ...(counts.length ? { counts: [...(deck.counts ?? []), ...counts] } : {}),
    ...(paths.length ? { paths: [...(deck.paths ?? []), ...paths] } : {}),
    ...(beats.length ? { beats: [...(deck.beats ?? []), ...beats] } : {}),
    cards: deck.cards.map((c, i) => (i === at ? ({ ...c, put: [...c.put, ...put], ...(moments.length ? { moments: [...(c.moments ?? []), ...moments] } : {}) } as Card) : c)),
    ...(bricks ? { bricks } : {}),
  };
  const checked = validateDeckForPlay(next);
  if (!checked.ok) return { ok: false, message: BRICK_WORDS.cantTake(brick.title, describeIssues(checked.issues.slice(0, 1))) };
  return { ok: true, deck: next, ids: things.map((t) => t.id) };
}

/** The deck's credits in plain words: "Coin run by kofi and Spring by ada". */
export const creditLine = (deck: Deck): string | null => (deck.bricks?.length ? andList(deck.bricks.map((b) => `${b.title} by ${b.creator}`)) : null);
