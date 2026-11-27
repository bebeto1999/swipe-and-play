import {
  CARD_KINDS,
  CARD_KIND_FEEL,
  CARD_KIND_LABELS,
  CARD_VERBS,
  addCard,
  capital,
  cardExits,
  cardHeroOf,
  cardRoom,
  moveCard,
  nextCardOf,
  removeCard,
  type Card,
  type CardKind,
  type ControlVerb,
  type Count,
  type Deck,
  type DeckEdit,
  type Thing,
} from '@sap/deck';
import { STARTERS, deckFromStarter } from './starters';

/**
 * Screen D, "A game is a deck of cards" (v2.0 step 14c): the deck as a row of small cards ("1 Run → 2 Ask → 3 Arena →
 * 4 Tell") with the words of the rule that moves the game on between them ("coins reach 10 →"), a card picked to show
 * in the world, a card added ("six kinds, any order", and Dress), moved and taken out under the caps (`@sap/deck/cards`'s
 * `addCard`, `moveCard`, `removeCard`). Pure: the editor holds every result to the player's check (`tryEdit`).
 */

/** The kinds a card can be added as, in the canvas's order (its six, then the boxes' Dress). */
export const ADD_KINDS: readonly CardKind[] = CARD_KINDS;

/** The card a deck shows in the world: the picked one, else the first (a card taken out or undone away falls back). */
export const pickedCardOf = (deck: Deck, id: string | null): Card => deck.cards.find((c) => c.id === id) ?? (deck.cards[0] as Card);

/**
 * The deck the world plays to show card `id`: the inline route plays a deck from its first card, so the picked card is
 * brought to the front with the cards after it, the ones before it behind (the row rotated: its next card stays its next).
 * The same deck when the first card is picked. A copy; never saved (the creator's deck keeps its order).
 */
export function worldDeck(deck: Deck, id: string | null): Deck {
  const at = deck.cards.findIndex((c) => c.id === id);
  if (at <= 0) return deck;
  return { ...deck, cards: [...deck.cards.slice(at), ...deck.cards.slice(0, at)] };
}

/** One small card of the row: its number and kind, and the words on the arrow to the card after it (null: the last). */
export interface RowCard {
  readonly id: string;
  readonly n: number;
  readonly kind: CardKind;
  readonly label: string;
  /** The card's own name, when it has one ("The test"). */
  readonly name: string | null;
  /** The arrow's words to the next card in the row ("coins reach 10"), '' when nothing says how; null after the last card. */
  readonly exit: string | null;
}

/** The row as screen D draws it: each card, and between each pair the first way the earlier one moves on to the next. */
export function deckRow(deck: Deck): RowCard[] {
  return deck.cards.map((card, i) => {
    const after = deck.cards[i + 1];
    let exit: string | null = null;
    if (after) {
      const exits = cardExits(card, deck);
      const following = nextCardOf(deck, card)?.id ?? null;
      // A rule card that names the next card first, then any way on to the card that follows by the deck's order.
      exit = (exits.find((e) => e.to === after.id) ?? (following === after.id ? exits.find((e) => e.to === following) : undefined))?.when ?? '';
    }
    return { id: card.id, n: i + 1, kind: card.kind, label: CARD_KIND_LABELS[card.kind], name: card.name ?? null, exit };
  });
}

/** "Card 2 of 4": the picked card's place in the row (the kind follows it on screen). */
export const cardPlace = (deck: Deck, id: string) => `Card ${deck.cards.findIndex((c) => c.id === id) + 1} of ${deck.cards.length}`;

// ---------------------------------------------------------------------------------------------
// A new card: the starter card of its kind, with the deck's own things where they fit
// ---------------------------------------------------------------------------------------------
/** The keys of a card or a thing that name a thing, a count, a path or a beat (what a card brought in from a starter renames). */
const THING_KEYS = new Set(['of', 'with', 'a', 'b', 'thing', 'gate', 'asker', 'who']);
const COUNT_KEYS = new Set(['count']);
const COUNT_LISTS = new Set(['counts', 'reset']);
/** v2.0 step 18: the lists of thing ids (a Beat card's `notes`, an Ask question's `shows`). */
const THING_LISTS = new Set(['notes', 'shows']);
const PATH_KEYS = new Set(['path', 'outline']);
const BEAT_KEYS = new Set(['beat']);
/** (v2.0 step 14d: `copy.ts` renames a copied thing's ids with these too.) */
export type Maps = { things: Map<string, string>; counts: Map<string, string>; paths: Map<string, string>; beats: Map<string, string> };
export type Refs = { things: Set<string>; counts: Set<string>; paths: Set<string>; beats: Set<string> };

/** Every id a value names, by kind (walked through objects and arrays). */
export function refsOf(value: unknown, refs: Refs): Refs {
  if (Array.isArray(value)) for (const v of value) refsOf(v, refs);
  else if (value && typeof value === 'object') {
    for (const [key, v] of Object.entries(value)) {
      if (typeof v === 'string') {
        if (THING_KEYS.has(key)) refs.things.add(v);
        else if (COUNT_KEYS.has(key)) refs.counts.add(v);
        else if (PATH_KEYS.has(key)) refs.paths.add(v);
        else if (BEAT_KEYS.has(key)) refs.beats.add(v);
      } else if (COUNT_LISTS.has(key) && Array.isArray(v)) {
        for (const id of v) if (typeof id === 'string') refs.counts.add(id);
      } else if (THING_LISTS.has(key) && Array.isArray(v)) {
        for (const id of v) if (typeof id === 'string') refs.things.add(id);
      } else refsOf(v, refs);
    }
  }
  return refs;
}
export const noRefs = (): Refs => ({ things: new Set(), counts: new Set(), paths: new Set(), beats: new Set() });

/** A copy of `value` with every id it names renamed through `maps` (an id with no entry stays). */
export function renamed<T>(value: T, maps: Maps): T {
  const walk = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(walk);
    if (!v || typeof v !== 'object') return v;
    const out: Record<string, unknown> = {};
    for (const [key, x] of Object.entries(v)) {
      if (typeof x === 'string') {
        const map = THING_KEYS.has(key) ? maps.things : COUNT_KEYS.has(key) ? maps.counts : PATH_KEYS.has(key) ? maps.paths : BEAT_KEYS.has(key) ? maps.beats : null;
        out[key] = map?.get(x) ?? x;
      } else if (COUNT_LISTS.has(key) && Array.isArray(x)) out[key] = x.map((id) => (typeof id === 'string' ? (maps.counts.get(id) ?? id) : id));
      else if (THING_LISTS.has(key) && Array.isArray(x)) out[key] = x.map((id) => (typeof id === 'string' ? (maps.things.get(id) ?? id) : id));
      else out[key] = walk(x);
    }
    return out;
  };
  return walk(value) as T;
}

/** A free id from `base` among `taken` (`run`, else `run-2`…), kept to a local id's 24 characters. */
export function freeId(base: string, taken: ReadonlySet<string>): string {
  const root = base.slice(0, 20);
  if (!taken.has(root)) return root;
  for (let i = 2; ; i += 1) if (!taken.has(`${root}-${i}`)) return `${root}-${i}`;
}

/** The deck's player on a card: the card's hero, else the first thing with a Control. */
export const playerOf = (deck: Deck, card?: Card): Thing | undefined => (card ? cardHeroOf(deck, card) : undefined) ?? deck.things.find((t) => (t.control?.length ?? 0) > 0);

/** Whether `thing` can be the hero of a card of `kind` that the starter's `hero` plays: it shares a verb that plays there. */
function playsAs(thing: Thing | undefined, kind: CardKind, hero: Thing): boolean {
  if (!thing?.control?.length) return false;
  const plays: readonly ControlVerb[] = CARD_VERBS[kind] ?? (hero.control ?? []).map((c) => c.does);
  return thing.control.some((c) => plays.includes(c.does));
}

/** The starter deck whose card of `kind` a new card is made from (step 3's fixtures: every one plays). */
function starterOf(kind: CardKind): { deck: Deck; card: Card } | null {
  for (const s of STARTERS) {
    // v2.0 step 14d: the starter as a creator's copy (`deckFromStarter`: no sample picture of someone's own, so the game stays publishable).
    const deck = deckFromStarter(s, s.deck.id, s.deck.creator);
    const card = deck.cards.find((c) => c.kind === kind);
    if (card) return { deck, card };
  }
  return null;
}

/**
 * A new card of `kind` for `deck`: the starter card of that kind (one that already plays), with the deck's own things in
 * it where they fit, so they travel ("your frog, your coins and your rules travel with you from card to card"): the
 * starter's hero becomes the deck's player when the player has a verb that plays there, else it comes with the card; a
 * thing of the same id is the deck's own; a count of the same role (the score, the lives) is the deck's own; whatever
 * else the card needs (a lily, a drum and its beat) comes with it under a free id. Its rule cards that switch to the
 * starter's other cards and its `next` are left behind. Not yet in the deck: `addCard` puts it there.
 */
export function newCard(deck: Deck, kind: CardKind, from?: Card): { card: Card; things: Thing[]; counts: Count[]; paths: NonNullable<Deck['paths']>; beats: NonNullable<Deck['beats']> } | null {
  const starter = starterOf(kind);
  if (!starter) return null;
  const { deck: s, card: sCard } = starter;
  const sHero = cardHeroOf(s, sCard);
  const player = playerOf(deck, from);
  const takenThings = new Set(deck.things.map((t) => t.id));
  const maps: Maps = { things: new Map(), counts: new Map(), paths: new Map(), beats: new Map() };
  const imported: Thing[] = [];

  // The things: the card's, then whatever the things brought in name (a touch rule's other thing), until none is new.
  const queue = [...refsOf(sCard, noRefs()).things];
  const seen = new Set<string>();
  while (queue.length) {
    const id = queue.shift() as string;
    if (seen.has(id)) continue;
    seen.add(id);
    const theirs = s.things.find((t) => t.id === id);
    if (!theirs) continue;
    const ours = deck.things.find((t) => t.id === id);
    if (sHero && id === sHero.id) {
      if (player && playsAs(player, kind, sHero)) {
        maps.things.set(id, player.id);
        continue;
      }
      if (ours && ours.id !== player?.id && playsAs(ours, kind, sHero)) {
        maps.things.set(id, ours.id);
        continue;
      }
    } else if (ours) {
      maps.things.set(id, ours.id);
      continue;
    }
    const fresh = freeId(id, takenThings);
    takenThings.add(fresh);
    maps.things.set(id, fresh);
    imported.push(theirs);
    for (const next of refsOf(theirs, noRefs()).things) queue.push(next);
  }

  // The counts, paths and beats the card and the things brought in name.
  const refs = refsOf(sCard, noRefs());
  for (const t of imported) refsOf(t, refs);
  const counts: Count[] = [];
  const takenCounts = new Set((deck.counts ?? []).map((c) => c.id));
  for (const id of refs.counts) {
    const theirs = s.counts?.find((c) => c.id === id);
    if (!theirs) continue;
    const ours = (theirs.role !== 'own' ? deck.counts?.find((c) => c.role === theirs.role) : undefined) ?? deck.counts?.find((c) => c.id === id && c.role === theirs.role);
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
  const takenPaths = new Set((deck.paths ?? []).map((p) => p.id));
  for (const id of refs.paths) {
    const theirs = s.paths?.find((p) => p.id === id);
    if (!theirs) continue;
    const fresh = freeId(id, takenPaths);
    takenPaths.add(fresh);
    maps.paths.set(id, fresh);
    paths.push({ ...structuredClone(theirs), id: fresh });
  }
  const beats: NonNullable<Deck['beats']> = [];
  const takenBeats = new Set((deck.beats ?? []).map((b) => b.id));
  for (const id of refs.beats) {
    const theirs = s.beats?.find((b) => b.id === id);
    if (!theirs) continue;
    const fresh = freeId(id, takenBeats);
    takenBeats.add(fresh);
    maps.beats.set(id, fresh);
    beats.push({ ...structuredClone(theirs), id: fresh });
  }

  const card = renamed(structuredClone(sCard), maps) as Card & { name?: string; next?: string };
  card.id = freeId(kind, new Set(deck.cards.map((c) => c.id)));
  delete card.name;
  delete card.next;
  if (card.moments) {
    const kept = card.moments.filter((m) => m.then.do !== 'go');
    if (kept.length) card.moments = kept;
    else delete card.moments;
  }
  const things = imported.map((t) => ({ ...renamed(structuredClone(t), maps), id: maps.things.get(t.id) as string }));
  return { card, things, counts, paths, beats };
}

/** Adds a card of `kind` after the card `after` (absent: at the end), with what it brings. Refused at the cap in plain words. */
export function addCardOf(deck: Deck, kind: CardKind, after?: string): DeckEdit {
  const room = cardRoom(deck);
  const at = after ? deck.cards.findIndex((c) => c.id === after) + 1 : deck.cards.length;
  const made = newCard(deck, kind, deck.cards[Math.max(0, at - 1)]);
  if (!made) return { ok: false, message: `no ${CARD_KIND_LABELS[kind]} card to start from` };
  if (room.full) return addCard(deck, made.card, at);
  const next = structuredClone(deck);
  next.things = [...next.things, ...made.things];
  if (made.counts.length) next.counts = [...(next.counts ?? []), ...made.counts];
  if (made.paths.length) next.paths = [...(next.paths ?? []), ...made.paths];
  if (made.beats.length) next.beats = [...(next.beats ?? []), ...made.beats];
  return addCard(next, made.card, at);
}

/** The card `id` one place earlier (`-1`) or later (`1`) in the row. */
export function moveCardBy(deck: Deck, id: string, by: -1 | 1): DeckEdit {
  const at = deck.cards.findIndex((c) => c.id === id);
  if (at < 0) return { ok: false, message: `no card "${id}" in this game` };
  const to = at + by;
  if (to < 0 || to >= deck.cards.length) return { ok: false, message: by < 0 ? 'it is the first card already' : 'it is the last card already' };
  return moveCard(deck, id, to);
}

/**
 * A card taken out (`removeCard`: the rule cards that switched to it go, a `next` that named it follows the row), and the
 * things, counts, paths and beats only it used go with it, so a card added and taken out leaves the deck as it was.
 */
export function takeOutCard(deck: Deck, id: string): DeckEdit {
  const removed = removeCard(deck, id);
  if (!removed.ok) return removed;
  return { ok: true, deck: unusedDropped(removed.deck, deck) };
}

/** Everything the cards name, and what the things they name name in turn (a touch rule's other thing, a mode's path). */
function reachable(deck: Deck): Refs {
  const refs = noRefs();
  for (const card of deck.cards) refsOf(card, refs);
  for (let grew = true; grew; ) {
    grew = false;
    const before = refs.things.size + refs.counts.size + refs.paths.size + refs.beats.size;
    for (const t of deck.things) if (refs.things.has(t.id)) refsOf(t, refs);
    grew = refs.things.size + refs.counts.size + refs.paths.size + refs.beats.size > before;
  }
  return refs;
}

/** `next` without what `before`'s cards used and `next`'s no longer do (a thing never placed, a path not yet worn, the score and lives stay). */
function unusedDropped(next: Deck, before: Deck): Deck {
  const out = structuredClone(next);
  const was = reachable(before);
  const is = reachable(out);
  const gone = (kind: keyof Refs, id: string) => was[kind].has(id) && !is[kind].has(id);
  out.things = out.things.filter((t) => !gone('things', t.id));
  if (out.counts) {
    const kept = out.counts.filter((c) => c.role === 'score' || c.role === 'lives' || !gone('counts', c.id));
    if (kept.length) out.counts = kept;
    else delete out.counts;
  }
  if (out.paths) {
    const kept = out.paths.filter((p) => !gone('paths', p.id));
    if (kept.length) out.paths = kept;
    else delete out.paths;
  }
  if (out.beats) {
    const kept = out.beats.filter((b) => !gone('beats', b.id));
    if (kept.length) out.beats = kept;
    else delete out.beats;
  }
  return out;
}

/** The add sheet's line for a kind: "The world scrolls, you keep up." */
export const kindLine = (kind: CardKind) => `${capital(CARD_KIND_FEEL[kind].reads)}.`;
