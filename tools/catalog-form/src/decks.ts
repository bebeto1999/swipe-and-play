import type { CardKind, Progress } from '@sap/deck';

/**
 * v2.0 step 20 (`e2catlg`): the first-party decks of the rebuilt catalog, BEHIND THE GATE (`docs/engine-v2/README.md`
 * "What step 20 built"). Each line is one game, one starter deck and one Lite template at once: a hand-made JSON v2 deck
 * from `packages/deck/fixtures/` (the loops, Glow Road, step 18's card-kind decks, the starters that fit, and the decks
 * made for the catalog in `fixtures/catalog/`) written under its catalog id, credited to the house account, into
 * `apps/web/catalog-v2/` by `npm run catalog`. Nothing here reaches the live feed: the files are served only by the dev
 * server and by a build with `VITE_SAP_V2_CATALOG=1` (the owner's switch, after the five-teen Studio test, `e2scope`).
 *
 * The shelves: three decks a card kind (Run, Arena, Aim, Beat, Ask, Tell, Dress) plus the mixed ones, a deck counted on
 * its first card's kind (a Dress deck is a Dress card and the cards its pick is worn on), `mixed` for a deck the catalog
 * shows as several kinds in one. No pack twice among a kind.
 */
export type DeckShelf = CardKind | 'mixed';

export interface DeckDefinition {
  /** The catalog id (the game's id everywhere: the feed, events, the games mirror); never a v1 game's. */
  id: string;
  /** The fixture it is made from, under `packages/deck/fixtures/` without `.json`. */
  from: string;
  shelf: DeckShelf;
  /** The UTC day it entered the catalog: its trial in the exploration slot starts here. */
  entered: string;
  /** A catalog title in place of the fixture's (a starter's harness name). */
  title?: string;
  /**
   * v2.0 step 21 (`e2progr`): the progression stickers the catalog's copy wears (best run, levels, unlocks), laid over the
   * fixture's: the fixtures, their tests and the goldens stay as they were, and the progression is only in the gated catalog.
   */
  progress?: Progress;
}

/** The day step 20 built the catalog; every first deck enters on it. */
export const CATALOG_V2_DAY = '2026-11-27';

const deck = (id: string, from: string, shelf: DeckShelf, title?: string): DeckDefinition => ({ id, from, shelf, entered: CATALOG_V2_DAY, ...(title ? { title } : {}) });
/** v2.0 step 21: a deck with its progression stickers (PROVISIONAL: which decks wear which is the owner's to change). */
const kept = (d: DeckDefinition, progress: Progress): DeckDefinition => ({ ...d, progress });

export const DECK_DEFINITIONS: readonly DeckDefinition[] = [
  // Run: the one-tap flyer, the rhythm runner, the lighting showcase.
  // (v2.0 step 21: a best run on the endless ones; Glow Road's is the day's, its road a new one every day.)
  kept(deck('puff-flyer', 'loops/puff-flyer', 'run'), { best: 'feathers' }),
  kept(deck('neon-rhythm-run', 'loops/neon-rhythm-run', 'run'), { best: 'progress' }),
  kept(deck('glow-road', 'loops/glow-road', 'run'), { best: 'metres' }),
  // Arena: the snake arena, and two starters that already play as games.
  kept(deck('glow-snake-arena', 'loops/glow-snake-arena', 'arena'), { best: 'length' }),
  deck('bee-swarm', 'arena-swarm', 'arena'),
  deck('night-lantern', 'glow-night', 'arena'),
  // Aim: step 18a's three and the slingshot loop (v2.0 step 21: their three rooms, keeps and craters are levels; the
  // starfish, a bonus, comes once a best reaches 10).
  kept(deck('pearl-ricochet', 'cards/pearl-ricochet', 'aim'), { best: 'score', levels: true, unlocks: [{ thing: 'star', best: 10 }] }),
  kept(deck('ghost-knock', 'cards/ghost-knock', 'aim'), { best: 'score', levels: true }),
  kept(deck('moon-putt', 'cards/moon-putt', 'aim'), { best: 'score', levels: true }),
  kept(deck('owlet-sling', 'loops/owlet-sling', 'aim'), { best: 'score', levels: true }),
  // Beat: step 18a's three.
  deck('dumpling-drums', 'cards/dumpling-drums', 'beat'),
  deck('keep-the-fire', 'cards/keep-the-fire', 'beat'),
  deck('rooftop-records', 'cards/rooftop-records', 'beat'),
  // Ask and Tell: step 18b's six.
  deck('dino-hop-quiz', 'cards/dino-hop-quiz', 'ask'),
  deck('sun-riddles', 'cards/sun-riddles', 'ask'),
  deck('ice-quiz-slide', 'cards/ice-quiz-slide', 'ask'),
  deck('candy-clock', 'cards/candy-clock', 'tell'),
  deck('lantern-path', 'cards/lantern-path', 'tell'),
  deck('lost-kite', 'cards/lost-kite', 'tell'),
  // Dress: step 18c's three.
  deck('pollen-bug', 'cards/pollen-bug', 'dress'),
  deck('show-day', 'cards/show-day', 'dress'),
  deck('beach-ball', 'cards/beach-ball', 'dress'),
  // Mixed: several kinds in one game.
  kept(deck('hilltop-buggy', 'loops/hilltop-buggy', 'mixed'), { best: 'distance' }),
  deck('frog-goes-to-school', 'mixed-frog', 'mixed'),
  // v2.0 step 20c: the hand-made mixed decks (`fixtures/catalog/`), a pack each no other mixed deck wears.
  deck('driving-test', 'catalog/driving-test', 'mixed'),
  deck('pearl-dive', 'catalog/pearl-dive', 'mixed'),
  deck('snack-shack', 'catalog/snack-shack', 'mixed'),
  deck('candy-parade', 'catalog/candy-parade', 'mixed'),
  deck('moon-base', 'catalog/moon-base', 'mixed'),
  deck('ogre-gate', 'catalog/ogre-gate', 'mixed'),
  deck('hatchling-hike', 'catalog/hatchling-hike', 'mixed'),
  deck('two-pots', 'catalog/two-pots', 'mixed'),
];
