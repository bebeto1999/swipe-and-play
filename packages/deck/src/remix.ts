import type { Brick, Deck, Look, Remix, RemixCredit } from './schema';
import { DRESS_OPTIONS, PACK_ART_PREFIX, REMIX_CHAIN_MAX, TITLE_MAX_CHARS, artKind } from './vocabulary';

/**
 * v2.0 step 22 (`e2remix`): remix across games. Any public game (a catalog deck, a v1 game the converter opens, a creator's
 * published deck) or a brick on the shelf opens in Studio as the remixer's OWN copy under a new id, credited: `remix.of` is
 * what it opened and `remix.chain` the chain of credit, oldest first, ending with the one it opened (step 3's shape; each
 * credit since this step with its title). A game or brick may say "no remix" (`noRemix`): it does not open as a remix, and
 * its publish never carries the flag into a remix's copy (the remixer decides for their own).
 *
 * The rules a remix's copy follows, the same on the phone and (in SQL) on the server:
 *
 * - the chain is the parent's chain, then the parent (`remixChainOf`); at most `REMIX_CHAIN_MAX`: past it the first (the
 *   original) is kept and the oldest after it go;
 * - a picture of someone's OWN (a checked `photos/` key, a `photo:` still on a device) stays with its account (step 15's
 *   rule for the shelf): each one is swapped for the pack's picture of the same part (`pack:hero` for a thing the player
 *   controls, `pack:prop-1` otherwise; a snake's segment and a lit picture dropped; a Dress option left out while two stay),
 *   and a deck without a pack takes `REMIX_FALLBACK_PACK` for them;
 * - the server's media (`preview`) and the parent's `noRemix` stay behind; everything else (cards, things, rules, counts,
 *   bricks' credits, progression stickers, the Lite template) comes along.
 *
 * Zod-free (types only): the feed card's credit line imports `remixLine` from the main bundle.
 */
export const REMIX_FALLBACK_PACK = 'jungle';

/** What a remix credits for the game or brick it opened: its id, its creator's name as its card shows it, its title. */
export interface RemixSource {
  readonly id: string;
  readonly creator: string;
  readonly title: string;
  /** The parent's own chain (it was a remix itself). */
  readonly remix?: Remix | undefined;
  readonly noRemix?: boolean | undefined;
}

/** Whether a game or brick may be remixed (its maker did not say no). */
export const canRemix = (source: { readonly noRemix?: boolean | undefined }): boolean => source.noRemix !== true;

const clip = (text: string, max: number): string => (text.length > max ? text.slice(0, max) : text);

/** The chain a remix of `source` carries: the parent's chain, then the parent; past the cap the original stays, the oldest after it go. */
export function remixChainOf(source: RemixSource): RemixCredit[] {
  const chain: RemixCredit[] = [...(source.remix?.chain ?? []), { id: source.id, creator: clip(source.creator, 40), title: clip(source.title, TITLE_MAX_CHARS) }];
  if (chain.length <= REMIX_CHAIN_MAX) return chain;
  return [chain[0] as RemixCredit, ...chain.slice(chain.length - (REMIX_CHAIN_MAX - 1))];
}

/** The `remix` field of a remix of `source`. */
export const remixOf = (source: RemixSource): Remix => ({ of: source.id, chain: remixChainOf(source) });

const ownPicture = (ref: string): boolean => {
  const kind = artKind(ref);
  return kind === 'screened' || kind === 'local';
};

/** A look with someone's own pictures swapped for the pack's (`stand` the slot that stands in). */
function standIn(look: Look, stand: string): { look: Look; swapped: number } {
  let swapped = 0;
  const next: Look = { ...look };
  if (ownPicture(look.art)) {
    next.art = `${PACK_ART_PREFIX}${stand}`;
    swapped += 1;
  }
  if (next.segment !== undefined && ownPicture(next.segment)) {
    delete next.segment;
    swapped += 1;
  }
  if (next.lit !== undefined && ownPicture(next.lit)) {
    delete next.lit;
    swapped += 1;
  }
  return { look: next, swapped };
}

export interface RemixedDeck {
  readonly deck: Deck;
  /** How many of someone's own pictures were swapped for the pack's (Studio says so once). */
  readonly swapped: number;
}

/**
 * The remixer's copy of a deck (above): under `into.id`, by `into.creator`, at the deck's own tier (Studio lifts it), with
 * the chain of credit; `source` names the parent as its card shows it (the server's name and title, not the JSON's).
 */
export function remixDeck(deck: Deck, source: RemixSource, into: { readonly id: string; readonly creator: string }): RemixedDeck {
  const copy = structuredClone(deck);
  let swapped = 0;
  const things = copy.things.map((thing) => {
    const stand = thing.control?.length ? 'hero' : 'prop-1';
    const own = standIn(thing.look, stand);
    swapped += own.swapped;
    const modes = thing.modes?.map((mode) => {
      if (!mode.look) return mode;
      const m = standIn(mode.look, stand);
      swapped += m.swapped;
      return { ...mode, look: m.look };
    });
    return { ...thing, look: own.look, ...(modes ? { modes } : {}) };
  });
  const cards = copy.cards.map((card) => {
    if (card.kind !== 'dress') return card;
    const keep = <T extends { look: Look }>(options: T[]): T[] => {
      // An option of someone's own picture is left out while two stay; else it wears the pack's prop in its place.
      const kept = options.filter((o) => !ownPicture(o.look.art));
      const out = kept.length >= DRESS_OPTIONS.min ? kept : options;
      swapped += options.length - kept.length;
      return out.map((o) => ({ ...o, look: standIn(o.look, 'prop-1').look }));
    };
    return { ...card, options: keep(card.options), ...(card.more ? { more: card.more.map((row) => ({ ...row, options: keep(row.options) })) } : {}) };
  });
  const { preview: _preview, noRemix: _noRemix, remix: _remix, ...rest } = copy;
  const made: Deck = { ...rest, id: into.id, creator: into.creator, things, cards, remix: remixOf(source) };
  if (swapped > 0 && made.pack === undefined) made.pack = REMIX_FALLBACK_PACK;
  return { deck: made, swapped };
}

/** The remixer's copy of a brick from the shelf: under `into.id`, by `into.creator`, credited (a shelf brick carries no own picture). */
export function remixBrick(brick: Brick, source: RemixSource, into: { readonly id: string; readonly creator: string }): Brick {
  const { noRemix: _noRemix, remix: _remix, ...rest } = structuredClone(brick);
  return { ...rest, brick: into.id, creator: into.creator, remix: remixOf(source) };
}

/**
 * What is wrong with a remix's credit as the publish function checks it (the server's SQL holds the chain to the parent's
 * own row): the chain ends with the one it opened, names neither the remix itself nor anyone twice in a row.
 */
export function remixProblems(remix: Remix | undefined, ownId: string): Array<{ path: string; message: string }> {
  if (!remix) return [];
  const out: Array<{ path: string; message: string }> = [];
  if (remix.of === ownId) out.push({ path: 'remix.of', message: 'a remix of itself' });
  const last = remix.chain.at(-1);
  if (!last || last.id !== remix.of) out.push({ path: 'remix.chain', message: 'the chain of credit ends with the game it remixed' });
  if (remix.chain.some((c) => c.id === ownId)) out.push({ path: 'remix.chain', message: 'the chain of credit names the remix itself' });
  return out;
}

// The credit as players read it lives in `remixWords.ts` (no imports: the feed card's main bundle reads it).
export * from './remixWords';
