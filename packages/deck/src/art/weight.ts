import type { Deck } from '../schema';
import type { Issue } from '../validation';
import { GAME_MAX_BYTES, PACK_ART_PREFIX, artKind } from '../vocabulary';
import { overWords } from './spec';

/**
 * A game's weight (v2.0 step 6, `e2artsp`): what a player's phone loads to play it, at most `GAME_MAX_BYTES` (6 MB;
 * Poki's numbers: a 6 MB game turned 72 percent of its visitors into players, a 40 MB one 50). It is the deck's JSON,
 * its pack (the manifest, the atlases and the sounds: the pack loads whole) and the creator's own pictures (each named
 * once, however many things show it). The preview's clip and poster are the feed's, not the game's. Plain TS: the
 * caller weighs the files it can see (the server from the bucket, node from the disk, the device from its store).
 */

export interface DeckWeights {
  /** The deck's JSON in bytes (absent: measured from the deck, as UTF-8). */
  deckBytes?: number;
  /** The deck's pack in bytes (`packWeight` of its manifest); null or absent with a `pack`: unknown. */
  packBytes?: number | null;
  /** One own picture's bytes (a checked `photos/...` key, a `photo:` id or a relative URL), null when unknown. */
  pictureBytes?: (ref: string) => number | null;
}

export interface DeckWeight {
  /** Every part known, in bytes. */
  bytes: number;
  deck: number;
  pack: number;
  pictures: number;
  /** The parts that could not be weighed (the pack's id or the picture's ref). */
  unknown: string[];
  issues: Issue[];
}

/** Every picture a deck names: things' looks, their modes' looks and Dress options (since v2.0 step 14d its extra rows' too), each once, in order. */
export function deckArtRefs(deck: Deck): string[] {
  const refs: string[] = [];
  const add = (art: string | undefined) => {
    if (art !== undefined && !refs.includes(art)) refs.push(art);
  };
  // (v2.0 step 19: a snake's segment and a light-up's lit picture are pictures too; since v2.0 step 14d on every look.)
  const look = (l: { art: string; segment?: string; lit?: string } | undefined) => {
    add(l?.art);
    add(l?.segment);
    add(l?.lit);
  };
  for (const thing of deck.things) {
    look(thing.look);
    for (const mode of thing.modes ?? []) look(mode.look);
  }
  for (const card of deck.cards) {
    if (card.kind !== 'dress') continue;
    for (const option of card.options) look(option.look);
    // v2.0 step 14d: a Dress card's extra rows (step 10b's garage) are pictures too: publish weighs and checks every one.
    for (const row of card.more ?? []) for (const option of row.options) look(option.look);
  }
  return refs;
}

/** The own pictures a deck names (not its pack's slots). */
export const deckPictureRefs = (deck: Deck): string[] => deckArtRefs(deck).filter((ref) => artKind(ref) !== null && !ref.startsWith(PACK_ART_PREFIX));

const utf8Bytes = (text: string): number => new TextEncoder().encode(text).length;

/** Weighs a deck against the game cap; a part that cannot be weighed is an issue too (a check that cannot weigh does not pass). */
export function checkDeckWeight(deck: Deck, weights: DeckWeights = {}): DeckWeight {
  const issues: Issue[] = [];
  const unknown: string[] = [];
  const deckBytes = weights.deckBytes ?? utf8Bytes(JSON.stringify(deck));
  let pack = 0;
  if (deck.pack !== undefined) {
    if (typeof weights.packBytes === 'number') pack = weights.packBytes;
    else unknown.push(deck.pack);
  }
  let pictures = 0;
  for (const ref of deckPictureRefs(deck)) {
    const bytes = weights.pictureBytes?.(ref) ?? null;
    if (bytes === null) unknown.push(ref);
    else pictures += bytes;
  }
  const bytes = deckBytes + pack + pictures;
  if (bytes > GAME_MAX_BYTES) {
    const [cap, have] = overWords(GAME_MAX_BYTES, bytes);
    issues.push({ path: '', message: `a game (its JSON, its pack and its own pictures) weighs at most ${cap}, this one weighs ${have}` });
  }
  for (const part of unknown) issues.push({ path: part === deck.pack ? 'pack' : '', message: `"${part}" could not be weighed` });
  return { bytes, deck: deckBytes, pack, pictures, unknown, issues };
}
