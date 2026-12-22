import { previewTrack } from '@sap/shared/preview';
import { GAME_MOODS_MAX, STUDIO_GAME_ID_PATTERN, THIRD_PARTY_TEMPLATE, creatorMediaParts, descriptionOf, isCategory, isHandle, isMood, isScreenedPhotoPath, studioBuildOf, studioGameBuildUrl } from '@sap/shared';
import { GAMES_ORIGIN } from '../game/origin';
import type { CatalogEntry } from './catalog';
import { entryRemixOf } from './remix';

/**
 * The merge with mMiner (2026-12-08): published Studio games in every player's app. A game made in mMiner Studio
 * (`apps/studio`, `/studio/` on the web origin) that passed the automated review is a `public.games` row written by
 * `finish_review` (supabase/migrations/20261208030000_reviews.sql): the id `u-` and 12 hex digits, `submitted`, `html5`,
 * its build at `/u/<id>/` on the game origin (served from the media bucket), no clip and no poster (a card without a clip
 * previews the game live). The app reads the newest `STUDIO_GAMES_MAX` of them through the players' own read of
 * `public.games` (`supabase/studioGamesSource.ts`; the policy "games: read published" already leaves out a held
 * creator's games) and adds them after the first-party catalog wherever the catalog is loaded (`loadCatalogIndex`): the
 * feed and the grid (one card in `STUDIO_EVERY` after the opening, `feed/order.ts`), Discover's "Made in Studio" and "New
 * this week" shelves (`studio`, `added`), Saved, the profile, Settings, Activity and the creator pages. A deep link to one
 * (`/?g=u-...`), a creator page and Activity fetch a game that is not among the newest by its id.
 *
 * Every row is checked here and one that does not read is dropped: never a card that cannot play. The build is never
 * the row's text: it is made from a studio build id read out of `build_url` (`/u/<build id>/`, `studioBuildOf`), and a row
 * whose `build_url` says anything else is dropped. A new game's build id is its own id; a game its creator UPDATED
 * (2026-12-14, supabase/migrations/20261214010000_game_updates.sql) keeps its id, with its likes, comments and best
 * scores, and plays its latest update's build (`/u/<that update's build id>/`: a published file is cached for a year, so
 * a new version gets a new address).
 * Without Supabase (unit tests, the e2e, the lint, `VITE_SUPABASE_OFF`) there are none; a read that fails or is slow never
 * breaks the catalog nor holds it up longer than `STUDIO_GAMES_WAIT_MS` (a late read joins the next screen that loads it).
 */
export const STUDIO_GAMES_MAX = 50;
/** How long a screen waits for the studio games before it shows the catalog without them. */
export const STUDIO_GAMES_WAIT_MS = 2500;
/** How long a read is reused (the newest, and each game asked for by id) before it is asked again. */
export const STUDIO_GAMES_TTL_MS = 5 * 60_000;
/**
 * The columns read: only ones granted to players (supabase/migrations/20261119040000_creators.sql), never
 * `submitted_by`. `published_at` is not granted: `created_at` stands for it (`finish_review` writes both the same).
 */
export const STUDIO_GAMES_COLUMNS = 'id, source, template, title, creator, creator_handle, category, moods, length, build_url, handle_mode, status, created_at, readiness, description';
/**
 * The same without `description` (supabase/migrations/20261210040000_game_descriptions.sql): read instead while a database
 * does not have the column yet, so the Studio games never go missing for it.
 */
export const STUDIO_GAMES_COLUMNS_BEFORE_DESCRIPTION = STUDIO_GAMES_COLUMNS.replace(/, description$/, '');
/**
 * The same without `readiness` either (supabase/migrations/20261209030000_readiness.sql): read instead while a database
 * does not have that column yet.
 */
export const STUDIO_GAMES_COLUMNS_BEFORE_READINESS = STUDIO_GAMES_COLUMNS_BEFORE_DESCRIPTION.replace(/, readiness$/, '');
/**
 * Part 5b (2026-12-09): the same with the creator's preview video and its poster (`preview_video`, `preview_poster`: bucket
 * keys, `creator/<id>/preview.<hash8>.mp4` and `creator/<id>/poster.<hash8>.webp`, either may be null). Asked first; a
 * database without them yet (42703) is asked again with `STUDIO_GAMES_COLUMNS`, and so on down the steps.
 */
export const STUDIO_GAMES_COLUMNS_WITH_PREVIEW = `${STUDIO_GAMES_COLUMNS}, preview_video, preview_poster`;
/**
 * Remix, rethought (2026-12-16, supabase/migrations/20261216020000_remix.sql): the same with what a remix carries (`remix_of`,
 * `remix_root`: the game it was made from and the original it credits; `remix`: the player's line, look and sounds;
 * `remix_in_feed`: somebody other than its maker liked it). Asked first; a database without them is asked again one step older.
 */
export const STUDIO_GAMES_COLUMNS_WITH_REMIX = `${STUDIO_GAMES_COLUMNS_WITH_PREVIEW}, remix_of, remix_root, remix, remix_in_feed`;
/**
 * 2026-12-22 (supabase/migrations/20261222010000_game_looks.sql): the same with the creator's own screenshot (`cover`, a key
 * under `photos/`) and the song under the card (`preview_song`, one of our six). Asked first, as above.
 */
export const STUDIO_GAMES_COLUMNS_WITH_LOOKS = `${STUDIO_GAMES_COLUMNS_WITH_REMIX}, cover, preview_song`;
/** The columns to read, newest first: a database that lacks a column is asked again with the next. */
export const STUDIO_GAMES_COLUMN_STEPS = [STUDIO_GAMES_COLUMNS_WITH_LOOKS, STUDIO_GAMES_COLUMNS_WITH_REMIX, STUDIO_GAMES_COLUMNS_WITH_PREVIEW, STUDIO_GAMES_COLUMNS, STUDIO_GAMES_COLUMNS_BEFORE_DESCRIPTION, STUDIO_GAMES_COLUMNS_BEFORE_READINESS] as const;
/** Every studio game's id starts so (the server's read narrows to them; `STUDIO_GAME_ID_PATTERN` decides on the device). */
export const STUDIO_ID_PREFIX = 'u-';
/** The deep link's parameter: `/?g=<id>` (the feed's `GAME_PARAM`, `feed/session.ts`; kept apart so the catalog needs no feed module). */
export const STUDIO_LINK_PARAM = 'g';
/** The longest title and creator name a row may carry (the column's check). */
export const STUDIO_TEXT_MAX = 80;

/** A published studio game's id (`u-` and 12 lowercase hex digits). */
export const isStudioGameId = (value: unknown): value is string => typeof value === 'string' && STUDIO_GAME_ID_PATTERN.test(value);

/** The studio game a page's query names (`?g=u-...`), or null (none, or another kind of game). */
export function linkedStudioGame(search: string): string | null {
  const id = new URLSearchParams(search).get(STUDIO_LINK_PARAM);
  return isStudioGameId(id) ? id : null;
}

const CONTROL = /[\u0000-\u001f\u007f-\u009f]/;

/** A text field: a string with 1 to `max` characters once trimmed and no control characters, else null. */
function textOf(value: unknown, max: number): string | null {
  if (typeof value !== 'string') return null;
  const text = value.trim();
  return text.length >= 1 && text.length <= max && !CONTROL.test(text) ? text : null;
}

/** The UTC day (`YYYY-MM-DD`) of a timestamp as Postgres writes it (microseconds cut to milliseconds, `+00` read as `+00:00`), else null. */
export function utcDayOf(value: unknown): string | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(value)) return null;
  const iso = value
    .replace(' ', 'T')
    .replace(/(\.\d{3})\d+/, '$1')
    .replace(/([+-]\d{2})(\d{2})?$/, (_, hours: string, minutes: string | undefined) => `${hours}:${minutes ?? '00'}`);
  const time = Date.parse(iso);
  return Number.isFinite(time) ? new Date(time).toISOString().slice(0, 10) : null;
}

/**
 * One `public.games` row as a catalog entry, or null when any field does not read: the id a studio game's, `submitted`,
 * `html5` and `published`, the build exactly `/u/<a studio build id>/` (its own id, or an update's: `studioBuildOf`), a
 * title and a creator, a handle or none, a known category and length, moods as a list (the ones this app knows are kept,
 * each once, at most `GAME_MOODS_MAX`), handle mode a boolean, a publish time. The entry's `build` is made from that build
 * id; its `url` (which nothing at runtime reads for a build) is the same page, absolute on the game origin. `ready` when its readiness passed (`isReadyRecord`). Its
 * `description` when the row's reads (`descriptionOf`: a bad one is dropped, the game kept). Part 5b: its `previewVideo`
 * and `poster` when the row's keys read as this game's own (`studioMediaKey`: a bad one is dropped, the game kept).
 */
export function studioEntryOf(row: unknown, gamesOrigin: string = GAMES_ORIGIN): CatalogEntry | null {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return null;
  const r = row as Record<string, unknown>;
  const id = r.id;
  if (!isStudioGameId(id)) return null;
  if (r.source !== 'submitted' || r.template !== THIRD_PARTY_TEMPLATE || r.status !== 'published') return null;
  // Game updates (2026-12-14): an updated game plays its latest update's build; the id read out, never the row's text.
  const buildId = studioBuildOf(r.build_url);
  if (!buildId) return null;
  const build = studioGameBuildUrl(buildId);
  const title = textOf(r.title, STUDIO_TEXT_MAX);
  const creator = textOf(r.creator, STUDIO_TEXT_MAX);
  if (!title || !creator) return null;
  const handle = r.creator_handle;
  if (handle !== null && handle !== undefined && !isHandle(handle)) return null;
  const category = r.category;
  if (!isCategory(category)) return null;
  const length = r.length;
  if (length !== 'short' && length !== 'medium') return null;
  if (!Array.isArray(r.moods)) return null;
  const tags = [...new Set(r.moods.filter(isMood))].slice(0, GAME_MOODS_MAX);
  if (typeof r.handle_mode !== 'boolean') return null;
  const added = utcDayOf(r.created_at);
  if (!added) return null;
  const ready = isReadyRecord(r.readiness);
  const description = descriptionOf(r.description);
  const previewVideo = studioMediaKey(r.preview_video, id, 'preview');
  const poster = studioMediaKey(r.preview_poster, id, 'poster');
  const remix = entryRemixOf(r);
  const cover = isScreenedPhotoPath(r.cover) ? r.cover : null;
  const song = typeof r.preview_song === 'string' ? previewTrack(r.preview_song)?.id : undefined;
  return {
    id,
    source: 'submitted',
    template: THIRD_PARTY_TEMPLATE,
    category,
    title,
    creator,
    ...(isHandle(handle) ? { creatorHandle: handle } : {}),
    tags,
    length,
    url: `${gamesOrigin.replace(/\/+$/, '')}${build}`,
    build,
    ...(r.handle_mode ? { handleMode: true } : {}),
    added,
    studio: true,
    ...(ready ? { ready: true as const } : {}),
    ...(description ? { description } : {}),
    ...(previewVideo ? { previewVideo } : {}),
    ...(poster ? { poster } : {}),
    ...(remix ? { remix } : {}),
    ...(cover ? { cover } : {}),
    ...(song ? { song } : {}),
  };
}

/** The extensions each kind of creator preview key may carry on a card (the worker writes MP4 and WebP; a PNG poster reads too). */
const STUDIO_MEDIA_EXTENSIONS: Readonly<Record<'preview' | 'poster', readonly string[]>> = { preview: ['mp4'], poster: ['webp', 'png'] };

/**
 * Part 5b: a row's preview key (`preview_video`, `preview_poster`) when it is this game's own of that kind
 * (`creator/<id>/<kind>.<hash8>.<ext>`, `@sap/shared` `creatorMediaParts`), else null: another game's, another kind,
 * another extension, a path with anything around it, or not a string.
 */
export function studioMediaKey(value: unknown, id: string, kind: 'preview' | 'poster'): string | null {
  const parts = creatorMediaParts(value, id);
  return parts && parts.name === kind && STUDIO_MEDIA_EXTENSIONS[kind].includes(parts.ext) ? (value as string) : null;
}

/**
 * The polish plan, point 3 (2026-12-09): whether a row's `readiness` (`{score, passed, checks}`, written by
 * `finish_review` from the review's "Ready to publish?") passed. Anything else (null, an older row, a shape that does not
 * read) is not ready, and the game is listed all the same.
 */
export function isReadyRecord(readiness: unknown): boolean {
  return !!readiness && typeof readiness === 'object' && !Array.isArray(readiness) && (readiness as Record<string, unknown>).passed === true;
}

/** The rows that read, in the order given, each id once, at most `max`; anything but a list reads as none. */
export function studioEntries(rows: unknown, max: number = STUDIO_GAMES_MAX, gamesOrigin: string = GAMES_ORIGIN): CatalogEntry[] {
  if (!Array.isArray(rows)) return [];
  const out: CatalogEntry[] = [];
  const ids = new Set<string>();
  for (const row of rows) {
    if (out.length >= max) break;
    const entry = studioEntryOf(row, gamesOrigin);
    if (!entry || ids.has(entry.id)) continue;
    ids.add(entry.id);
    out.push(entry);
  }
  return out;
}

/** The catalog with the studio games after it, in their order: an id the catalog (or an earlier studio game) has keeps that one. The same list when none is new. */
export function withStudioGames(catalog: readonly CatalogEntry[], studio: readonly CatalogEntry[]): CatalogEntry[] {
  const ids = new Set(catalog.map((game) => game.id));
  const added = studio.filter((game) => (ids.has(game.id) ? false : (ids.add(game.id), true)));
  return added.length ? [...catalog, ...added] : (catalog as CatalogEntry[]);
}

/** Where the studio games come from (Supabase in the app, a fake in tests). Both reads reject when they fail. */
export interface StudioGamesSource {
  /** The newest published studio games, newest first, at most `limit`, each checked (`studioEntries`). */
  newest(limit: number): Promise<CatalogEntry[]>;
  /** The published studio games among `ids` (studio ids only, at most `STUDIO_GAMES_MAX`), each checked. */
  byIds(ids: readonly string[]): Promise<CatalogEntry[]>;
}

/** The app's studio games for its screens: never rejects, never waits longer than its wait (none yet then). */
export interface StudioCatalog {
  /** The newest (`STUDIO_GAMES_MAX`), read once per `STUDIO_GAMES_TTL_MS`. */
  newest(): Promise<CatalogEntry[]>;
  /** The published studio games among `ids` (other ids are ignored), each read once per `STUDIO_GAMES_TTL_MS`. */
  byIds(ids: readonly string[]): Promise<CatalogEntry[]>;
}

export interface StudioCatalogOptions {
  waitMs?: number;
  ttlMs?: number;
  now?: () => number;
}

/** `promise`, or `fallback` once `ms` have passed (the promise goes on: a later call may find it settled). */
export function within<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<T>((resolve) => {
    timer = setTimeout(() => resolve(fallback), ms);
  });
  return Promise.race([promise, late]).finally(() => clearTimeout(timer));
}

/**
 * The reads a page shares: the newest once per TTL (every screen that loads the catalog gets the same games, so the feed
 * and the grid deal the same order), each id once per TTL. A failed read is forgotten at once (the next screen asks
 * again) and reads as none; a slow one is waited for `waitMs` at most and keeps going for the next screen. An id the
 * newest list (read, and fresh) already has is answered from it: the ranked feed asks for every Studio game it is dealt.
 */
export function createStudioCatalog(source: StudioGamesSource, options: StudioCatalogOptions = {}): StudioCatalog {
  const waitMs = options.waitMs ?? STUDIO_GAMES_WAIT_MS;
  const ttlMs = options.ttlMs ?? STUDIO_GAMES_TTL_MS;
  const now = options.now ?? Date.now;
  const fresh = (at: number) => now() - at < ttlMs;
  let newest: { at: number; games: Promise<CatalogEntry[]>; read: CatalogEntry[] | null } | null = null;
  const byId = new Map<string, { at: number; game: Promise<CatalogEntry | null> }>();

  const readNewest = (): Promise<CatalogEntry[]> => {
    if (newest && fresh(newest.at)) return newest.games;
    const held: { at: number; games: Promise<CatalogEntry[]>; read: CatalogEntry[] | null } = { at: now(), games: Promise.resolve([]), read: null };
    held.games = Promise.resolve()
      .then(() => source.newest(STUDIO_GAMES_MAX))
      .then(
        (games) => (held.read = games.slice(0, STUDIO_GAMES_MAX)),
        () => {
          if (newest === held) newest = null;
          return [];
        },
      );
    newest = held;
    return held.games;
  };

  const readIds = (ids: readonly string[]): Promise<CatalogEntry[]> => {
    const wanted = [...new Set(ids.filter(isStudioGameId))].slice(0, STUDIO_GAMES_MAX);
    if (!wanted.length) return Promise.resolve([]);
    const listed = new Map((newest?.read && fresh(newest.at) ? newest.read : []).map((game) => [game.id, game] as const));
    const missing = wanted.filter((id) => {
      if (listed.has(id)) return false;
      const known = byId.get(id);
      return !known || !fresh(known.at);
    });
    if (missing.length) {
      const batch = Promise.resolve().then(() => source.byIds(missing));
      const at = now();
      for (const id of missing) {
        const held: { at: number; game: Promise<CatalogEntry | null> } = { at, game: Promise.resolve(null) };
        held.game = batch.then(
          (games) => games.find((game) => game.id === id) ?? null,
          () => {
            if (byId.get(id) === held) byId.delete(id);
            return null;
          },
        );
        byId.set(id, held);
      }
    }
    return Promise.all(wanted.map((id) => listed.get(id) ?? byId.get(id)?.game ?? Promise.resolve(null))).then((games) => games.filter((game): game is CatalogEntry => game !== null));
  };

  return {
    newest: () => within(readNewest(), waitMs, []),
    byIds: (ids) => within(readIds(ids), waitMs, []),
  };
}
