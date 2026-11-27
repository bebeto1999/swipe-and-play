import { CAPS, creatorPictureRefs, dialsOf, type Deck } from '@sap/deck';

/**
 * The Studio tier (v2.0 step 21, `e2progr`; the caps are `@sap/deck` `CAPS`): every Studio game is made at it, FREE for
 * everyone during the beta (no payment, no price, no store: a field of the deck, `tier: 'studio'`). What it lifts over a free
 * (Lite) game: 50 cards (8), 200 things (60), the creator's own art on any thing (drawings, step 16; uploaded pack-sized art
 * waits for the uploads to open, the owner's step), soft shadows under the lights (step 5). What every game keeps: 60 things on
 * screen, 12 rule cards a card, 8 lights, a 6 MB game. The tier sheet shows each with what this game uses.
 */
export const TIER_COPY = {
  open: 'Studio tier',
  title: 'Studio tier',
  free: 'Free for everyone during the beta.',
  line: 'Every Studio game is made at the Studio tier: room for bigger games, your own art and soft shadows.',
  cards: 'Cards',
  things: 'Things',
  art: 'Your own art',
  shadows: 'Soft shadows',
  of: (n: number, max: number) => `${n} of ${max}`,
  lite: (max: number) => `A Lite game has room for ${max}.`,
  artSome: (n: number) => `${n === 1 ? 'One drawing' : `${n} drawings`} in this game.`,
  artNone: 'Draw any thing or mode: tap it, then its picture.',
  artWords: 'Drawn by you',
  shadowsOn: 'On',
  shadowsShow: 'Lights cast soft shadows on this game’s dark cards.',
  shadowsDark: 'They show on a dark card with a light: set Feel’s Darkness, then give a thing a glow.',
  same: 'The same in every game: 60 things on screen at once, 12 rule cards a card, 8 lights, 6 MB a game.',
  home: 'Studio tier: free during the beta.',
  done: 'Done',
  close: 'Close',
} as const;

/** A deck at the Studio tier (a new Studio game, and every draft as it opens). */
export const atStudioTier = (deck: Deck): Deck => (deck.tier === 'studio' ? deck : { ...deck, tier: 'studio' });

export interface TierRow {
  key: 'cards' | 'things' | 'art' | 'shadows';
  label: string;
  /** What this game uses ("4 of 50"), or the word ("On"). */
  value: string;
  /** The line under it. */
  line: string;
  /** How full it is (0 to 1), for the two that have a cap. */
  share?: number;
}

/** The deck's cards with a light in the dark (where soft shadows show). */
export const shadowCards = (deck: Deck) => deck.cards.filter((c) => dialsOf(deck, c).darkness !== 'none' && (c.lights?.length ?? 0) > 0);

/** The tier's four rows with what this game uses. */
export function tierRows(deck: Deck): TierRow[] {
  const caps = CAPS.studio;
  const free = CAPS.free;
  const art = creatorPictureRefs(deck).length;
  return [
    { key: 'cards', label: TIER_COPY.cards, value: TIER_COPY.of(deck.cards.length, caps.cards), line: TIER_COPY.lite(free.cards), share: deck.cards.length / caps.cards },
    { key: 'things', label: TIER_COPY.things, value: TIER_COPY.of(deck.things.length, caps.things), line: TIER_COPY.lite(free.things), share: deck.things.length / caps.things },
    { key: 'art', label: TIER_COPY.art, value: TIER_COPY.artWords, line: art ? TIER_COPY.artSome(art) : TIER_COPY.artNone },
    { key: 'shadows', label: TIER_COPY.shadows, value: TIER_COPY.shadowsOn, line: shadowCards(deck).length ? TIER_COPY.shadowsShow : TIER_COPY.shadowsDark },
  ];
}
