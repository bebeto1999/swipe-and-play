import { canRemix, isDeckJson, remixBrick, remixDeck, remixLine, validateDeckForPlay, type Brick, type Deck } from '@sap/deck';
import { convertGame } from '@sap/deck/convert';
import { loadCatalogIndex } from '../catalog/catalog';
import { remixRequestOf, type RemixRequest } from '../create/remixStart';

/**
 * v2.0 step 22 (`e2remix`), Studio's side of a remix: a public game handed over by its card (`create/remixStart.ts`) becomes
 * the remixer's OWN Studio game, a copy under a new id credited to the game it opened (`@sap/deck` `remixDeck`: the chain of
 * credit, the parent's own pictures swapped for the pack's, its preview and "no remix" left behind). A deck plays as it is
 * (a catalog deck, a creator's published Studio game); a v1 game is opened by step 13's converter first, as a Lite game
 * opened in Studio is. A game whose maker said no remix does not open (its card already says so). Every check runs again
 * when the remix is published: it goes through Studio's Publish like any Studio game.
 */
export const REMIX_COPY = {
  making: 'Making your remix…',
  no: 'Its maker keeps this game as it is: it can’t be remixed.',
  failed: 'This game couldn’t be opened for a remix. Check your connection and try again from its card.',
  cannot: 'This game can’t open in Studio yet.',
  missing: 'That game isn’t in the feed any more, so it can’t be remixed from here.',
  /** The world's line under a remix's credit. */
  yours: 'Your own copy: change anything, then Publish. Their name stays on its card.',
  /** The note a remix's draft carries when someone's own pictures stayed theirs. */
  swapped: (n: number) => `${n === 1 ? 'One picture was' : `${n} pictures were`} drawn by its maker and stay${n === 1 ? 's' : ''} theirs: the pack’s pictures stand in. Draw your own in a thing’s tray.`,
  /** The home's tag on a remix never published. */
  tag: 'Remix',
  // The "no remix" flag, under This game.
  flag: 'Remixes',
  flagOpen: 'Others may remix it',
  flagNo: 'No remix',
  flagOpenLine: 'Anyone can open it in Studio and make their own version, with your name on its card.',
  flagNoLine: 'No one can remix it. Its card says so; they can still play it.',
} as const;

export type RemixMade = { ok: true; deck: Deck; notes: string[] } | { ok: false; message: string };

/** The game a request names: the card's own JSON, else fetched from its URL (null: it could not be read). */
async function sourceGame(request: RemixRequest, fetcher: typeof fetch): Promise<unknown> {
  if (request.game) return structuredClone(request.game);
  if (!request.url) return null;
  try {
    const response = await fetcher(request.url);
    return response.ok ? ((await response.json()) as unknown) : null;
  } catch {
    return null;
  }
}

/** The remixer's copy of a request's game under `into` (above), or why it could not be made. */
export async function makeRemix(request: RemixRequest, into: { id: string; creator: string }, fetcher: typeof fetch = fetch): Promise<RemixMade> {
  const game = await sourceGame(request, fetcher);
  if (game === null) return { ok: false, message: REMIX_COPY.failed };
  let deck: Deck;
  const notes: string[] = [];
  if (isDeckJson(game)) {
    const checked = validateDeckForPlay({ ...(game as Record<string, unknown>), id: request.id }, { tier: 'studio' });
    if (!checked.ok) return { ok: false, message: REMIX_COPY.cannot };
    deck = checked.deck;
  } else {
    const converted = convertGame(game);
    if (!converted.ok) return { ok: false, message: REMIX_COPY.cannot };
    deck = { ...converted.deck, id: request.id };
    notes.push(...converted.notes.map((n) => n.text));
  }
  if (!canRemix(deck)) return { ok: false, message: REMIX_COPY.no };
  const made = remixDeck(deck, { id: request.id, creator: request.creator, title: request.title, remix: deck.remix }, into);
  if (made.swapped) notes.unshift(REMIX_COPY.swapped(made.swapped));
  return { ok: true, deck: made.deck, notes };
}

/** A request for a game the app's catalog knows by id (Studio opened at `&remix=<id>` in a new tab), or null. */
export async function remixRequestFor(id: string, load: () => Promise<{ games: Array<Parameters<typeof remixRequestOf>[0] & { source?: string; noRemix?: boolean }> }> = loadCatalogIndex): Promise<RemixRequest | null> {
  try {
    const entry = (await load()).games.find((g) => g.id === id);
    if (!entry || entry.source === 'submitted' || entry.source === 'licensed') return null;
    return remixRequestOf(entry);
  } catch {
    return null;
  }
}

/** The credit's words for a deck that is a remix ("Remix of Puff Flyer by Swipe And Play"), or null. */
export const remixWordsOf = (deck: Pick<Deck, 'remix'>): string | null => (deck.remix ? remixLine(deck.remix) : null);

/** "No remix" on or off: one edit of the deck (Undo walks it back). */
export function withNoRemix(deck: Deck, no: boolean): Deck {
  const { noRemix: _was, ...rest } = deck;
  return no ? { ...rest, noRemix: true } : rest;
}

// ---------------------------------------------------------------------------------------------
// A brick from the shelf, remixed (v2.0 step 22, part 22b): opened on a bench game, put back on the shelf as a remix.
// ---------------------------------------------------------------------------------------------

/** A remixed brick's credit for what it came from, kept on the bench game's draft until the brick is made. */
export interface BrickRemixSource {
  readonly id: string;
  readonly title: string;
  readonly creator: string;
  readonly remix?: { readonly of: string; readonly chain: ReadonlyArray<{ readonly id: string; readonly creator: string; readonly title?: string }> } | undefined;
}

/** The brick Brick Maker makes on a bench game: credited to the brick it remixes. */
export const asBrickRemix = (brick: Brick, source: BrickRemixSource): Brick => remixBrick(brick, { id: source.id, title: source.title, creator: source.creator, remix: source.remix as Brick['remix'] }, { id: brick.brick, creator: brick.creator });
