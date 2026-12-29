/**
 * The first-party catalog as the feed reads it: `/catalog/index.json` on the feed origin, written
 * by `tools/catalog-form` (`buildCatalog`). One entry per game, in hand order; `url` is the entry's
 * JSON, root-relative to the feed origin (its previews' URLs are relative to it); `build` is the page
 * GameHost frames on the game origin.
 */
import { language, t } from '@sap/shared/i18n';
import { ENGINE_SOURCE, isThirdPartySource, type GameSource } from '@sap/shared';
import { loadAppMedia, mediaKeyUrl, mediaUrl } from '../media/media';
import { appStudioCatalog } from '../supabase/studioGamesSource';
import { earlyFetch } from './early';
import { keepIndex, keptIndex } from './keptIndex';
import { linkedStudioGame, withStudioGames, type StudioCatalog } from './studioGames';
import type { EntryRemix } from './remix';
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
   * Where the game comes from (step 21): `submitted` or `licensed` for an HTML5 build (`build` is its page on the
   * game origin; `url` is its entry JSON, which nothing at runtime needs). Branch app-without-engine (2026-12-08): the
   * old engine's games (`engine`, or no source) are gone; GameHost frames an entry without a known source exactly
   * like a submitted build, or not at all. The card, the grid, the order and the events treat every game alike.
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
   * Handle mode, the drag games (step 13; a normal choice since 2026-12-22): the game is played with drags in any
   * direction, so during play the feed holds still and shows a Skip button to move on. The game also says so in `sap:ready`;
   * the index copy lets the card know before the game has loaded.
   */
  handleMode?: boolean;
  /**
   * The game's build page (step 21): a root-relative path on the game origin (`/builds/<id>/`, a studio game's
   * `/u/<id>/`), framed by GameHost with `sandbox="allow-scripts"` alone. Without it the game is not framed.
   */
  build?: string;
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
   * v2.0 step 26 (`jcj28me`, Discover's shelves): the UTC day the game came in (`YYYY-MM-DD`): a gated deck's `entered`, a
   * published creator game's publish day (`creator_games.published_at`), a creation's publish day on this device. Absent for
   * the published v1 catalog (never "new this week"). And whether it is a published Studio game (a deck made in Studio by a
   * player: "Made in Studio" and the lime Studio tag on its tile).
   * The merge with mMiner (2026-12-08): a game made in mMiner Studio and published by the review (`studioGames.ts`) has
   * `studio` and, as `added`, the day it was published; the feed deals it one card in five after the opening (`feed/order.ts`).
   */
  added?: string;
  /**
   * 2026-12-22: the song under the game's preview when that has no sound of its own (a `PREVIEW_MUSIC` id: the creator's
   * pick in Studio before publishing, `public.games.preview_song`; a house game's, its definition's). Absent: the app picks
   * one by the kind of game (`media/previewSong.ts`).
   */
  song?: string;
  /** 2026-12-25 (the owner: "i want the gameplay sound to be played"): the clip carries the game's own sound: it plays, no song. */
  clipSound?: boolean;
  /** 2026-12-22: the creator's own screenshot (a Studio game's `cover`, a key in the media bucket): the first picture of every small view (`pictureUrls`). */
  cover?: string;
  studio?: boolean;
  /**
   * The polish plan, point 3 (2026-12-09): a published Studio game whose "Ready to publish?" passed when the review
   * worked it out (`public.games.readiness`, `studioGames.ts`). Absent otherwise: advice, never a reason to leave a game out.
   */
  ready?: true;
  /**
   * Game descriptions (2026-12-09): one or two lines under the title on the feed card, like an Instagram caption (at
   * most 120 characters, no link, email or phone number: `@sap/shared` descriptions.ts). A house game's comes from the
   * catalog form (tools/catalog-form); a Studio game's from `public.games.description`. Absent when the game has none.
   */
  description?: string;
  /**
   * Part 5b (2026-12-09): a Studio game's preview video, the bucket key the creator's preview editor uploaded and the
   * worker checked (`public.games.preview_video`: `creator/<id>/preview.<hash8>.mp4`, H.264 and AAC, 720x1280 (480x854 until 2026-12-15), at most
   * 7 MB (~2.5 MB until 2026-12-15)). Kept only when it reads as this game's own (`studioGames.ts` `studioMediaKey`). The card plays it before
   * Tap to play (`media/PreviewMedia.tsx`); its URL is made when drawn (`media/media.ts` `mediaKeyUrl`: on the media origin).
   */
  previewVideo?: string;
  /** Part 5b: that preview's poster, the bucket key (`public.games.preview_poster`: `creator/<id>/poster.<hash8>.webp`, 720x1280). */
  poster?: string;
  /**
   * Remix, rethought (2026-12-16): a published remix's own additions and its credit (`catalog/remix.ts`): the original game
   * it credits, the player's end line, look and recorded sounds, and whether it may reach the main feed yet.
   */
  remix?: EntryRemix;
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

export interface CatalogLoadOptions {
  /** Where the published Studio games come from; the app's (Supabase, when configured) by default, null: none (tests pass a fake). */
  studio?: StudioCatalog | null;
  /** The page's query string (the page's own by default): a deep link's Studio game (`?g=u-...`) joins even when it is not among the newest. */
  search?: string;
}

/**
 * Fetches the catalog index from the feed origin. Throws on a network or HTTP failure. Step 28: with a
 * media base it also reads the media manifest, in parallel, and returns once both are in, so the cards
 * and tiles render with their R2 URLs from the start (a manifest that cannot be read leaves them local).
 * The merge with mMiner (2026-12-08): the published Studio games join after the catalog's own (`studioGames.ts`: the
 * newest `STUDIO_GAMES_MAX`, and the one a deep link names when it is not among them), read in parallel with the index
 * and never waited for longer than `STUDIO_GAMES_WAIT_MS`; without Supabase, or when that read fails, the index alone.
 */
/** 2026-12-22: the house games' lines in the player's language (the search reads them too); their names stay. A creator's own line is never touched. */
function inPlayersLanguage(index: CatalogIndex): CatalogIndex {
  if (language() === 'en' || !Array.isArray(index?.games)) return index;
  return { ...index, games: index.games.map((game) => (game.description ? { ...game, description: t(game.description) } : game)) };
}

export async function loadCatalogIndex(signal?: AbortSignal, options: CatalogLoadOptions = {}): Promise<CatalogIndex> {
  const media = loadAppMedia();
  const studio = options.studio === undefined ? appStudioCatalog() : options.studio;
  const link = studio ? linkedStudioGame(options.search ?? window.location.search) : null;
  // Both never reject (none on a failure) and settle within the wait.
  const joining = studio ? Promise.all([studio.newest(), link ? studio.byIds([link]) : Promise.resolve([])]).then(([newest, linked]) => [...newest, ...linked]) : null;
  // The deck media fix: never a stale index from the HTTP cache (`no-cache` revalidates: a 304 when it has not changed).
  // Branch app-without-engine (2026-12-07): the published creator games (v1.1 step 3) and the gated v2 catalog (v2.0
  // step 20) no longer join the index: they were engine games.
  // 2026-12-28: asked for once in a few minutes, not by every screen that opens (`keptIndex.ts`).
  let read = keptIndex();
  if (!read) {
    const response = await earlyFetch(new URL(CATALOG_INDEX_URL, window.location.href).toString(), { signal, cache: 'no-cache' });
    if (!response.ok) throw new Error(`The catalog index answered ${response.status}`);
    read = (await response.json()) as CatalogIndex;
    keepIndex(read);
  }
  const index = inPlayersLanguage(read);
  await media;
  if (!joining || !Array.isArray(index?.games)) return index;
  const games = withStudioGames(index.games, await joining);
  return games === index.games ? index : { ...index, games };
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

/**
 * The pictures a small view of a game shows (Discover's tiles, the profile's rows, the welcome fan), best first: the
 * still (a real frame of the game, the clip's first) and then the poster (for a submitted build, a drawing made from its
 * palette: the same balloons for every game, 2026-12-09 owner: "the game preview should be shown"). A view moves to the
 * next one when a picture fails to load; none left is its empty block. 2026-12-16 (the owner: "the game created don't show
 * picture in the profile"): then a Studio game's own poster (its creator's preview, `preview_poster` in the bucket), which
 * the card, Activity and search already showed but the grids did not.
 */
export function pictureUrls(entry: Pick<CatalogEntry, 'url' | 'preview' | 'poster' | 'cover'>): string[] {
  // 2026-12-22: the creator's own screenshot before everything else.
  const urls = [entry.cover ? mediaKeyUrl(entry.cover) : undefined, previewUrl(entry, entry.preview?.still), previewUrl(entry, entry.preview?.poster), entry.poster ? mediaKeyUrl(entry.poster) : undefined];
  return urls.filter((url, i): url is string => Boolean(url) && urls.indexOf(url) === i);
}
