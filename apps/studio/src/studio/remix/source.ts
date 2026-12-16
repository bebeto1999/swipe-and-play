/**
 * Remix, rethought (the owner, 2026-12-16): where a remix comes from. The app's Remix button opens the studio at
 * #/remix/<game id>. The studio reads that game's row as any player does (published, not held: row level security),
 * finds the ORIGINAL it credits (the game itself, or for a remix of a remix the original that remix credits), fetches the
 * published build's game.js from the game origin (every build carries its whole project) and the build's own files, and
 * opens a copy (packages/mminer/src/remix/remix.ts remixCopy) as a draft: the player's own remix.
 *
 * Nothing here is sent anywhere: the copy lives on this device until the player publishes it (the review, as any game).
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { CATEGORIES, GAME_LENGTHS, MOODS } from '@sap/shared';
import { remixTitle, remixTitleBase, type RemixCredit } from '@sap/shared/remix';
import type { Project } from '@sap/mminer/core/schema';
import { readProject } from '@sap/mminer/export/sap-verify';
import { buildFiles, remixCopy } from '@sap/mminer/remix/remix';

/** A game id as the feed has them (a Studio game's u-…, or a house game's). */
export const REMIX_GAME_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/;
/** Where a remixable build lives on the game origin: a house build or a Studio build. */
export const REMIX_BUILD_URL = /^\/(?:builds|u)\/[A-Za-z0-9_.-]{1,64}\/$/;

/** The game a remix is made from, as the feed has it, and the original it credits. */
export interface RemixSource {
  id: string;
  title: string;
  buildUrl: string;
  /** The listing to fall back on when the build's project has none (an older house build). */
  listing: { category: string | null; moods: string[]; length: string | null };
  credit: RemixCredit;
}

interface GameRow {
  id: string;
  title: string;
  creator: string | null;
  creator_handle: string | null;
  build_url: string | null;
  category?: string | null;
  moods?: string[] | null;
  length?: string | null;
  remix_root?: string | null;
  remix?: unknown;
}

const COLUMNS = 'id, title, creator, creator_handle, build_url, category, moods, length';
/** Postgres' undefined_column: the database has no remix columns yet (20261216020000_remix.sql). */
const UNDEFINED_COLUMN = '42703';

type Db = Pick<SupabaseClient, 'from'>;

async function readRow(db: Db, id: string, columns: string): Promise<{ row: GameRow | null; missing: boolean }> {
  const { data, error } = await db.from('games').select(columns).eq('id', id).maybeSingle();
  if (error) {
    if ((error as { code?: string }).code === UNDEFINED_COLUMN) return { row: null, missing: true };
    throw new Error(error.message);
  }
  return { row: (data as unknown as GameRow | null) ?? null, missing: false };
}

/**
 * The game to remix, as a player reads it: 'gone' when it is not in the feed (hidden, held, deleted, or an id that is
 * none) or cannot be remixed (no build of ours). The credit names the original: the game itself, or the original a
 * remix credits (null once that one is gone: "Remix of a game no longer on Swipe And Play").
 */
export async function readRemixSource(db: Db, id: string): Promise<RemixSource | 'gone'> {
  if (!REMIX_GAME_ID.test(id)) return 'gone';
  let read = await readRow(db, id, `${COLUMNS}, remix_root, remix`);
  if (read.missing) read = await readRow(db, id, COLUMNS);
  const row = read.row;
  if (!row || typeof row.build_url !== 'string' || !REMIX_BUILD_URL.test(row.build_url)) return 'gone';
  let root: GameRow | null = row;
  if (row.remix !== null && row.remix !== undefined) {
    root = row.remix_root ? (await readRow(db, row.remix_root, COLUMNS)).row : null;
  }
  return {
    id: row.id,
    title: row.title,
    buildUrl: row.build_url,
    listing: { category: row.category ?? null, moods: Array.isArray(row.moods) ? row.moods : [], length: row.length ?? null },
    credit: { root: root ? { id: root.id, title: root.title, handle: root.creator_handle, creator: root.creator ?? '' } : null },
  };
}

/**
 * The studio on its own (no accounts: local development, the standalone studio): a HOUSE game read from its build's own
 * listing (`/builds/<id>/swipeandplay.json` on the game origin), credited to the house. Never a Studio game (those are read
 * from the database only). 'gone' when the build has no listing.
 */
export async function readHouseSource(id: string, deps: { origin: string; fetch: (url: string) => Promise<Response> }): Promise<RemixSource | 'gone'> {
  if (!REMIX_GAME_ID.test(id) || id.startsWith('u-')) return 'gone';
  const buildUrl = `/builds/${id}/`;
  if (!REMIX_BUILD_URL.test(buildUrl)) return 'gone';
  try {
    const res = await deps.fetch(`${deps.origin}${buildUrl}swipeandplay.json`);
    if (!res.ok) return 'gone';
    const listing = (await res.json()) as Record<string, unknown>;
    const title = typeof listing.title === 'string' && listing.title.trim() ? listing.title.trim() : null;
    if (!title) return 'gone';
    return {
      id,
      title,
      buildUrl,
      listing: { category: typeof listing.category === 'string' ? listing.category : null, moods: Array.isArray(listing.moods) ? listing.moods.filter((m): m is string => typeof m === 'string') : [], length: typeof listing.length === 'string' ? listing.length : null },
      credit: { root: { id, title, handle: 'swipeandplay', creator: 'Swipe And Play' } },
    };
  } catch {
    return 'gone';
  }
}

/** The signed-in player's handle (for the remix's name, "<Title> with @handle"), or null. */
export async function readHandle(db: Db, userId: string): Promise<string | null> {
  const { data } = await db.from('profiles').select('handle').eq('id', userId).maybeSingle();
  const handle = (data as { handle?: unknown } | null)?.handle;
  return typeof handle === 'string' && handle ? handle : null;
}

/** The build's own map of its files (game.js's `window.__MMINER_OPTIONS__` blobs: asset id → assets/…). */
export function blobPathsOf(js: string): Record<string, string> {
  const line = /^window\.__MMINER_OPTIONS__ = (.*);$/m.exec(js)?.[1];
  if (!line) return {};
  try {
    const blobs = (JSON.parse(line) as { blobs?: unknown }).blobs;
    if (!blobs || typeof blobs !== 'object') return {};
    return Object.fromEntries(Object.entries(blobs as Record<string, unknown>).filter((e): e is [string, string] => typeof e[1] === 'string' && /^assets\/[A-Za-z0-9_.-]+$/.test(e[1])));
  } catch {
    return {};
  }
}

export interface LoadRemixDeps {
  /** The game origin, without a trailing slash. */
  origin: string;
  fetch: (url: string) => Promise<Response>;
  /** Keeps a file on this device under a key (the studio's putBlob). */
  put: (key: string, blob: Blob) => Promise<void>;
}

/**
 * The player's remix of a game: its build's project, copied (remixCopy: a new project, named "<Original> with @handle",
 * with the original's credit), its own files kept on this device under the copy's keys. 'unreadable' when the build
 * has no project (a game uploaded from elsewhere) or a file does not come.
 */
export async function loadRemixProject(src: RemixSource, handle: string | null, deps: LoadRemixDeps): Promise<Project | 'unreadable'> {
  const base = `${deps.origin}${src.buildUrl}`;
  const res = await deps.fetch(`${base}game.js`);
  if (!res.ok) return 'unreadable';
  const js = await res.text();
  const read = readProject(js);
  if (!read) return 'unreadable';
  const title = remixTitle(remixTitleBase(src.credit.root?.title ?? src.title), handle);
  const p = remixCopy(read.project, { of: src.id, title });
  // An older build whose project has no listing: the feed's own.
  const feed = { ...(p.settings.feed ?? {}) };
  if (!feed.category && src.listing.category && (CATEGORIES as readonly string[]).includes(src.listing.category)) feed.category = src.listing.category as NonNullable<typeof feed.category>;
  if (!feed.moods?.length) feed.moods = src.listing.moods.filter((m) => (MOODS as readonly string[]).includes(m)).slice(0, 3) as NonNullable<typeof feed.moods>;
  if (!feed.length && src.listing.length && (GAME_LENGTHS as readonly string[]).includes(src.listing.length)) feed.length = src.listing.length as NonNullable<typeof feed.length>;
  p.settings.feed = feed;
  const paths = blobPathsOf(js);
  for (const { asset, path } of buildFiles(p)) {
    const file = await deps.fetch(new URL(paths[asset.id] ?? path, base).href);
    if (!file.ok) return 'unreadable';
    const key = `${p.id}/${asset.id}`;
    await deps.put(key, await file.blob());
    asset.blobKey = key;
  }
  return p;
}
