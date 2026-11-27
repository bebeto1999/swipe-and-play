import { CARD_KIND_FEEL, DRESS_OPTIONS, type CardKind, type Deck } from '@sap/deck';
import { isPhotoPath, isScreenedPhotoPath } from '@sap/shared';
import { convertGame } from '@sap/deck/convert';
import aimKnock from '@sap/deck/fixtures/aim-knock.json';
import arenaSwarm from '@sap/deck/fixtures/arena-swarm.json';
import askJump from '@sap/deck/fixtures/ask-jump.json';
import beatTap from '@sap/deck/fixtures/beat-tap.json';
import dressFrog from '@sap/deck/fixtures/dress-frog.json';
import mixedFrog from '@sap/deck/fixtures/mixed-frog.json';
import runHop from '@sap/deck/fixtures/run-hop.json';
import tellFork from '@sap/deck/fixtures/tell-fork.json';

/**
 * Where a Studio game starts (v2.0 step 14): a starter deck, one small game per card kind and the canvas's mixed one
 * (step 3's fixtures: every one valid, playing, wearing a pack), or a Lite game the creator made, converted by step 13's
 * converter into the same kind of deck (its notes say what did not carry across). Either way the result is a COPY under
 * a new id: the starter and the Lite game stay as they are.
 */
export interface Starter {
  /** The starter's name (a URL's seed: `seed-<name>`). */
  readonly name: string;
  /** The kind it shows off: its first card's (the mixed one reads "Mixed"). */
  readonly kind: CardKind | 'mixed';
  readonly deck: Deck;
}

const deckOf = (json: unknown) => json as Deck;
export const STARTERS: readonly Starter[] = [
  { name: 'run-hop', kind: 'run', deck: deckOf(runHop) },
  { name: 'arena-swarm', kind: 'arena', deck: deckOf(arenaSwarm) },
  { name: 'aim-knock', kind: 'aim', deck: deckOf(aimKnock) },
  { name: 'beat-tap', kind: 'beat', deck: deckOf(beatTap) },
  { name: 'ask-jump', kind: 'ask', deck: deckOf(askJump) },
  { name: 'tell-fork', kind: 'tell', deck: deckOf(tellFork) },
  { name: 'dress-frog', kind: 'dress', deck: deckOf(dressFrog) },
  { name: 'mixed-frog', kind: 'mixed', deck: deckOf(mixedFrog) },
];

export const starterNamed = (name: string): Starter | undefined => STARTERS.find((s) => s.name === name);

/** The starter's line on Studio's home (under its kind): "The world scrolls, you keep up." */
export function starterLine(starter: Starter): string {
  if (starter.kind === 'mixed') return 'A run, a quiz, an arena and a story, one after another.';
  const feel = CARD_KIND_FEEL[starter.kind];
  return `${feel.reads.charAt(0).toUpperCase()}${feel.reads.slice(1)}.`;
}

/** A starter as the creator's own game: a copy under `id`, by `creator`, its seed kept (the same world every time). */
/**
 * v2.0 step 30 (`kq0kpj0`): a NEW game's defaults from Settings' Creator group: with "Let others remix my new games" off,
 * the deck starts with `noRemix` (Studio's This game and Lite's publish screen still change it per game). A remix's copy and
 * a starter's seed are not touched here: only a game a creator makes from a starter.
 */
export function withNewGameDefaults(deck: Deck, settings: { readonly remixOpen: boolean }): Deck {
  return settings.remixOpen ? deck : { ...deck, noRemix: true };
}

export function deckFromStarter(starter: Starter, id: string, creator: string): Deck {
  const deck = structuredClone(starter.deck);
  // v2.0 step 14d: what a starter shows off but is not the creator's stays behind, so the game can be published: a sample
  // picture of someone's own (the Dress starter's "Drawn by you", a checked key that is not this creator's; a Dress card
  // keeps at least two looks), a remix chain (the mixed starter's credit to a made-up original), a preview.
  const own = (art: string) => isScreenedPhotoPath(art) || isPhotoPath(art);
  const cards = deck.cards.map((card) => {
    if (card.kind !== 'dress') return card;
    const options = card.options.filter((o) => !own(o.look.art));
    return options.length >= DRESS_OPTIONS.min ? { ...card, options } : card;
  });
  const { preview: _preview, remix: _remix, bricks: _bricks, ...rest } = deck;
  return { ...rest, id, creator, cards };
}

export type LiteOpen = { ok: true; deck: Deck; notes: string[] } | { ok: false; message: string };

/**
 * A Lite game opened in Studio (the canvas: "any Lite game opens in Studio"): the converter's deck under the new `id`
 * (the `lite` field says where it came from), with its notes. A game the converter refuses says why in one line.
 */
export function deckFromLite(game: Record<string, unknown>, id: string, creator: string): LiteOpen {
  const converted = convertGame(game);
  if (!converted.ok) return { ok: false, message: 'This game can’t open in Studio yet: fix it in Lite first.' };
  return { ok: true, deck: { ...converted.deck, id, creator }, notes: converted.notes.map((n) => n.text) };
}
