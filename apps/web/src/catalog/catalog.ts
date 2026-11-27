/**
 * The first-party catalog as the feed reads it: `/catalog/index.json` on the feed origin, written
 * by `tools/catalog-form` (`buildCatalog`). One entry per game, in hand order; `url` is the game
 * JSON, root-relative to the feed origin. The game origin's player fetches it cross-origin, so the
 * feed always hands it over as an absolute URL (see `GameHost`).
 */
import { ENGINE_SOURCE, isThirdPartySource, type GameSource } from '@sap/shared';
import { loadAppMedia, mediaUrl } from '../media/media';
import { creatorEntriesWithin, withCreatorGames } from './creatorGames';
import { CATALOG_V2_ALLOWED, catalogV2Page } from './gate';
/**
 * The card's preview (step 12), as the game JSON and the index carry it: a short muted clip
 * (MP4 or WebM) and a poster, URLs relative to the game JSON like its assets, and the clip's length.
 * Step 22: `clips` lists every encoding of the clip (MP4 and WebM, recorded from real play; `clip` is
 * one of them, the WebM) and `still` is the clip's first frame, the video's own poster.
 */
export interface CatalogPreview {
  clip?: string;
  clips?: string[];
  poster?: string;
  still?: string;
  seconds?: number;
}

export interface CatalogEntry {
  id: string;
  /**
   * Where the game comes from (step 21): absent or `engine` for a game made in the built-in engine
   * (`url` is its game JSON, run by the engine player); `submitted` or `licensed` for a third-party
   * HTML5 build (`build` is its page on the game origin; `url` is its entry JSON, which nothing at
   * runtime needs). The card, the grid, the order and the events treat both alike.
   */
  source?: GameSource;
  /** A third-party game's template is `THIRD_PARTY_TEMPLATE` (`html5`): the form writes it, the order groups by it. */
  template: string;
  /** The template's category (step 20: `timing`, `runner`, `physics`), written by the form from the manifest. */
  category?: string;
  /**
   * v1.2 step 3: the game's variant (`@sap/templates` `variantOf`: the variant params off their defaults, `double-jump+shield`),
   * written by the form only when there is one; the feed's spread counts template plus variant (`feed/order.ts`).
   */
  variant?: string;
  title: string;
  creator: string;
  /**
   * v1.1 step 3: the creator's handle (the card's creator line links to its page; every first-party game is
   * the house account's) and avatar (a library avatar id, or the house mark; the house account's need not be
   * written). Absent for a game by a guest, who has no handle.
   */
  creatorHandle?: string;
  creatorAvatar?: string;
  /** Moods from the vocabulary (step 20, `@sap/shared` `MOODS`); the card shows them by their labels. */
  tags: string[];
  length: 'short' | 'medium';
  url: string;
  preview?: CatalogPreview;
  /**
   * Handle mode (step 13): the game needs vertical input of its own, so during play the feed
   * leaves the swipe to it and shows an edge handle to leave. The game also says so in `sap:ready`;
   * the index copy lets the card know before the game has loaded.
   */
  handleMode?: boolean;
  /**
   * A third-party build's page (step 21): a root-relative path on the game origin (`/builds/<id>/`),
   * framed by GameHost with `sandbox="allow-scripts"` alone. Absent for engine games.
   */
  build?: string;
  /**
   * Step 35: the game JSON itself, for an engine game with no URL the game origin could fetch: a creation
   * published on this device (`create/creations.ts`) or the editor's draft. GameHost hands it to the player
   * over the bridge (the inline route, `sap:game`); `url` is then unused and nothing is prefetched.
   */
  game?: Record<string, unknown>;
  /**
   * v2.0 step 20, set only while the catalog gate is on (`gate.ts`; never in the live feed until the owner's switch): a
   * first-party deck new to the catalog, dealt into the feed's exploration slots (`trial`); a v1 game the player page plays
   * converted on the v2 runtime under its own id (`converted`); a game of the first three templates, on Discover's Classic
   * shelf (`classic`); a game whose sunset by hold rate has come, out of the feed's deal (`retired`). A deck's cards' kinds,
   * its shelf (a kind or `mixed`) and its Lite template's knobs (`lite`: the dials Lite shows).
   */
  trial?: boolean;
  converted?: boolean;
  classic?: boolean;
  retired?: boolean;
  kinds?: string[];
  shelf?: string;
  lite?: string[];
  /**
   * v2.0 step 22 (`e2remix`): a remix's credit (the game it opened and the chain of credit, oldest first, ending with that
   * game; each credit's name and title as the server reads them today), shown on the card under the creator line; and the
   * maker's "no remix" (the card's Remix door says so). Set from a published deck's JSON (`checkCreatorGame`).
   */
  remix?: { of: string; chain: Array<{ id: string; creator: string; title?: string }> };
  noRemix?: boolean;
  /**
   * v2.0 step 26 (`jcj28me`, Discover's shelves): the UTC day the game came in (`YYYY-MM-DD`): a gated deck's `entered`, a
   * published creator game's publish day (`creator_games.published_at`), a creation's publish day on this device. Absent for
   * the published v1 catalog (never "new this week"). And whether it is a published Studio game (a deck made in Studio by a
   * player: "Made in Studio" and the lime Studio tag on its tile).
   */
  added?: string;
  studio?: boolean;
}

/** Step 35: a game handed to the player as JSON (a creation on this device), not fetched from a URL. */
export function isInline(entry: Pick<CatalogEntry, 'game'>): boolean {
  return entry.game !== undefined;
}

/** A submitted or licensed build (step 21), not an engine game. */
export function isThirdParty(entry: Pick<CatalogEntry, 'source'>): boolean {
  return isThirdPartySource(entry.source);
}

/** Where a game comes from: `engine` when the index says nothing. */
export function sourceOf(entry: Pick<CatalogEntry, 'source'>): GameSource {
  return entry.source ?? ENGINE_SOURCE;
}

export interface CatalogIndex {
  games: CatalogEntry[];
}

export const CATALOG_INDEX_URL = '/catalog/index.json';

/**
 * Fetches the catalog index from the feed origin. Throws on a network or HTTP failure. Step 28: with a
 * media base it also reads the media manifest, in parallel, and returns once both are in, so the cards
 * and tiles render with their R2 URLs from the start (a manifest that cannot be read leaves them local).
 */
export async function loadCatalogIndex(signal?: AbortSignal): Promise<CatalogIndex> {
  const media = loadAppMedia();
  // v1.1 step 3: the published creator games join the catalog (`creatorGames.ts`; none without a server).
  const creators = creatorEntriesWithin();
  // The deck media fix: never a stale index from the HTTP cache (`no-cache` revalidates: a 304 when it has not changed).
  const response = await fetch(new URL(CATALOG_INDEX_URL, window.location.href).toString(), { signal, cache: 'no-cache' });
  if (!response.ok) throw new Error(`The catalog index answered ${response.status}`);
  let index = (await response.json()) as CatalogIndex;
  // v2.0 step 20: the gated catalog over the published one, on a page whose gate is on (folded away in production).
  if (CATALOG_V2_ALLOWED && catalogV2Page()) index = await (await import('./v2')).withCatalogV2(index, signal);
  await media;
  const published = await creators;
  return published.length ? { games: withCreatorGames(index.games, published) } : index;
}

/** The absolute URL of a catalog game's JSON, the form the game origin needs. */
export function absoluteGameUrl(entry: Pick<CatalogEntry, 'url'>): string {
  return new URL(entry.url, window.location.href).toString();
}

/**
 * The absolute URL of a preview file (clip, still or poster) named by an entry: relative to its game
 * JSON, like the game's assets. Step 28: through the media resolver, so a file the media manifest lists
 * comes from the R2 bucket when the build has a media base (`mediaUrl`), else from the feed origin.
 */
export function previewUrl(entry: Pick<CatalogEntry, 'url'>, href: string | undefined): string | undefined {
  if (!href) return undefined;
  try {
    return mediaUrl(new URL(href, absoluteGameUrl(entry)).toString());
  } catch {
    return undefined;
  }
}
