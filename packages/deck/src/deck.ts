import type { Card, Deck, Thing } from './schema';
import { DECK_ORDER_PREFIX, DIALS, DIAL_DEFAULTS, clampDial, dialCustomOf, dialWordFor, type CardKind, type Dial } from './vocabulary';

/**
 * Small readers of a deck that every later step shares (the feed's index, Studio, the converter, the harness).
 * Plain functions over the parsed types; nothing here validates.
 */

/** Whether a JSON value is a deck by its version field (how the player page picks the runtime: `v: 2`, else v1's `template`). */
export function isDeckJson(value: unknown): boolean {
  return typeof value === 'object' && value !== null && !Array.isArray(value) && (value as { v?: unknown }).v === 2;
}

/** The kinds of a deck's cards, in order. */
export const deckKinds = (deck: Pick<Deck, 'cards'>): CardKind[] => deck.cards.map((c) => c.kind);

/**
 * The key the feed orders a deck under (what the catalog index writes as its `template`): the Lite template it
 * came from (a converted or Lite-made game keeps its v1 key, so the feed's grouping never changes), else
 * `deck-<kind of its first card>`.
 */
export function deckTemplateKey(deck: Pick<Deck, 'cards' | 'lite'>): string {
  if (deck.lite) return deck.lite.template;
  return `${DECK_ORDER_PREFIX}${deck.cards[0]?.kind ?? 'run'}`;
}

/**
 * v2.0 step 29: one dial's reading on a card: the word and, when a custom number is in play, that number held to its cap.
 * Per dial, a card's layer that says anything about it (its word or its number) hides the deck's; on a layer the number
 * wins over the word, and the word read is then the number's nearest (so "at dusk" and the sky's stars follow the hour).
 */
export interface DialReading {
  readonly word: string;
  readonly custom: number | null;
}
export function dialReadingsOf(deck: Pick<Deck, 'dials'>, card?: Pick<Card, 'dials'>): Readonly<Record<Dial, DialReading>> {
  const out = {} as Record<Dial, DialReading>;
  for (const dial of DIALS) {
    const own = card?.dials as Readonly<Record<string, unknown>> | undefined;
    const base = deck.dials as Readonly<Record<string, unknown>> | undefined;
    const layer = own && (own[dial] !== undefined || dialCustomOf(own, dial) !== null) ? own : base;
    const raw = layer ? dialCustomOf(layer, dial) : null;
    const custom = raw === null ? null : clampDial(dial, raw);
    const word = custom !== null ? dialWordFor(dial, custom) : ((layer?.[dial] as string | undefined) ?? DIAL_DEFAULTS[dial]);
    out[dial] = { word, custom };
  }
  return out;
}

/** A card's dials over the deck's over the defaults, as words: what the runtime reads for that card (a custom number reads as its nearest word). */
export function dialsOf(deck: Pick<Deck, 'dials'>, card?: Pick<Card, 'dials'>): Readonly<Record<Dial, string>> {
  const readings = dialReadingsOf(deck, card);
  const out = {} as Record<Dial, string>;
  for (const dial of DIALS) out[dial] = readings[dial].word;
  return out;
}

/** The things a thumb drives (a Control sticker): the first is the camera's hero on a Run card. */
export const heroesOf = (deck: Pick<Deck, 'things'>): Thing[] => deck.things.filter((t) => (t.control?.length ?? 0) > 0);

/**
 * v2.0 step 11: a card's hero, as the runtime picks it: the thing of the first placement that wears a Control sticker
 * (undefined when no placed thing does: a card with nothing to drive).
 */
export function cardHeroOf(deck: { readonly things: ReadonlyArray<Thing> }, card: Pick<Card, 'put'>): Thing | undefined {
  for (const p of card.put) {
    const thing = deck.things.find((t) => t.id === p.of);
    if ((thing?.control?.length ?? 0) > 0) return thing;
  }
  return undefined;
}

/** A thing by id, or undefined. */
export const thingOf = (deck: Pick<Deck, 'things'>, id: string): Thing | undefined => deck.things.find((t) => t.id === id);

/** The card that follows `card` when it is won: its `next`, else the one after it; null after the last (the game is won). */
export function nextCardOf(deck: Pick<Deck, 'cards'>, card: Card): Card | null {
  if (card.next !== undefined) return deck.cards.find((c) => c.id === card.next) ?? null;
  const at = deck.cards.indexOf(card);
  return deck.cards[at + 1] ?? null;
}

/**
 * v2.0 step 14d's rule, here since step 20 (the gated catalog's index): a deck's category for the games table and the feed,
 * from its first card that is not a Dress card (run and arena runner, aim physics, beat timing, ask quiz, tell story; a deck
 * of Dress cards alone story), as `private.deck_category` of `20261126010000_studio_decks.sql` says it.
 */
export function deckCategory(deck: Pick<Deck, 'cards'>): 'runner' | 'physics' | 'timing' | 'quiz' | 'story' {
  const kind = deck.cards.find((c) => c.kind !== 'dress')?.kind;
  if (kind === 'run' || kind === 'arena') return 'runner';
  if (kind === 'aim') return 'physics';
  if (kind === 'beat') return 'timing';
  if (kind === 'ask') return 'quiz';
  return 'story';
}
