import { COUNTS_MIN, HOUSE_AVATAR, HOUSE_HANDLE, HOUSE_NAME, isHandle, parseRecordLadder, readCreatorMedia, type CreatorMedia, type HandleProblem, type RecordLadder } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import { appCloud } from '../supabase/cloud';

/**
 * v1.1 step 3 (`soccrtr`): creators are people. What the app reads about a creator from the server
 * (`supabase/migrations/20261119040000_creators.sql`) and the one seam it goes through (`SocialSource`):
 * a creator's page, real counts, how many players beat a score, published creator games, and picking a
 * handle. Main bundle, no zod: the shapes are checked by hand.
 *
 * `appSocial()`: the cloud's source when Supabase is configured; in dev builds the stand-in
 * `window.__sapSocial` the e2e seeds by init script (the stats' and photo check's pattern); else null
 * (tests, the lint, production without Supabase): then a creator page is the house account's from the
 * catalog alone, with no counts, and nothing else is asked.
 */
export interface CreatorPageGame {
  id: string;
  title: string;
  source?: string;
  template?: string;
}

export interface CreatorPageData {
  handle: string;
  /** The house account's name, else the handle. */
  name: string;
  avatar: string;
  house: boolean;
  /** The published games, newest first (the house account's: the catalog). */
  games: CreatorPageGame[];
  /** Total plays and followers, or null: under `COUNTS_MIN`, a teen creator, or nothing known. */
  plays: number | null;
  followers: number | null;
  /**
   * v2.0 step 30: the published games that remix one of theirs (anywhere in the chain of credit), or null: the creator's
   * plays under `COUNTS_MIN`, a teen creator, or an older server (`20261127040000_creator_activity.sql` not applied).
   */
  remixes: number | null;
  /** Whether the viewer follows (the server's word; the device's follows store is what the pill shows). */
  following: boolean;
}

/** A game's real counts (the server sends them only from `COUNTS_MIN` plays). */
export interface GameCounts {
  plays: number;
  likes: number;
  saves: number;
}

/** How many other players beat a score (the server answers only from `COUNTS_MIN` players). */
export interface ScoreRank {
  players: number;
  beaten: number;
  /** v2.0 step 23: the same leaderboard's rungs under the game's verified record (absent: no record, or an older server). */
  ladder?: RecordLadder;
}

/** A published creator game as `public.creator_games` returns it. */
export interface CreatorGameRow {
  id: string;
  template: string;
  category: string | null;
  title: string;
  creator: string;
  creator_handle: string | null;
  avatar: string | null;
  moods: string[];
  length: string;
  definition: Record<string, unknown>;
  /** v1.2 step 1: its media in the bucket (the poster from publish, the clips once recorded), checked; absent when none. */
  preview?: CreatorMedia;
  /** v2.0 step 26: when it went live (`creator_games` has returned it since v1.1 step 3: `coalesce(published_at, updated_at)`), ISO. */
  published_at?: string;
}

/**
 * v2.0 step 30 (`kq0kpj0`): what happened to the signed-in creator's own published games, as `public.my_creator_activity`
 * tells it (the migration `20261127040000_creator_activity.sql`): a published remix of one of them (the remixer as the
 * remix's own card names them: a handle, else the name on the card) or a record taken on one of them by someone else (the
 * holder's handle only with a public creator page, else null, "a player"; a teen's game keeps no record, so none comes).
 */
export type CreatorActivityRow =
  | { kind: 'remix'; game: string; title: string; remix: string; remixTitle: string; byHandle: string | null; byName: string; at: number }
  | { kind: 'record'; game: string; title: string; byHandle: string | null; score: number; at: number };

export type HandleCheck = HandleProblem | 'taken' | null;

export type IdentityResult = { ok: true; handle: string; avatar: string } | { ok: false; problem: HandleProblem | 'taken' | 'account' | 'failed' };

export interface SocialSource {
  creatorPage(handle: string): Promise<CreatorPageData | null>;
  counts(ids: readonly string[]): Promise<Map<string, GameCounts>>;
  scoreRank(game: string, score: number): Promise<ScoreRank | null>;
  creatorGames(ids?: readonly string[]): Promise<CreatorGameRow[]>;
  checkHandle(handle: string): Promise<HandleCheck>;
  setIdentity(handle: string, avatar: string): Promise<IdentityResult>;
  /** The signed-in account's handle and avatar as the server keeps them (null: none picked yet). */
  myIdentity(): Promise<{ handle: string; avatar: string } | null>;
  /** v2.0 step 30: the caller's creator activity (remixes of and records on their games), newest first; absent on an older stand-in. */
  creatorActivity?(): Promise<CreatorActivityRow[]>;
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const count = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) && value >= COUNTS_MIN ? Math.floor(value) : null);

/** `public.creator_page`'s answer, or null when it does not read (a count under the threshold reads as none). */
export function parseCreatorPage(json: unknown): CreatorPageData | null {
  if (!isRecord(json) || !isHandle(json.handle) || typeof json.avatar !== 'string' || !Array.isArray(json.games)) return null;
  const games = json.games.flatMap((game): CreatorPageGame[] =>
    isRecord(game) && typeof game.id === 'string' && typeof game.title === 'string'
      ? [{ id: game.id, title: game.title, ...(typeof game.source === 'string' ? { source: game.source } : {}), ...(typeof game.template === 'string' ? { template: game.template } : {}) }]
      : [],
  );
  return {
    handle: json.handle,
    name: typeof json.name === 'string' && json.name ? json.name : json.handle,
    avatar: json.avatar,
    house: json.house === true,
    games,
    plays: count(json.plays),
    followers: count(json.followers),
    // v2.0 step 30: the server gates it (the plays gate, never a teen); here any whole number reads, none for an older server.
    remixes: typeof json.remixes === 'number' && Number.isFinite(json.remixes) && json.remixes >= 0 ? Math.floor(json.remixes) : null,
    following: json.following === true,
  };
}

/** v2.0 step 30: `public.my_creator_activity`'s rows, the ones that read (a row of another shape is left out), newest first. */
export function parseCreatorActivity(json: unknown): CreatorActivityRow[] {
  if (!Array.isArray(json)) return [];
  const when = (value: unknown): number | null => {
    if (typeof value !== 'string') return null;
    const at = Date.parse(value);
    return Number.isFinite(at) ? at : null;
  };
  const handle = (value: unknown): string | null => (isHandle(value) ? value : null);
  return json
    .flatMap((row): CreatorActivityRow[] => {
      if (!isRecord(row) || typeof row.game !== 'string' || typeof row.title !== 'string') return [];
      const at = when(row.at);
      if (at === null) return [];
      if (row.kind === 'remix' && typeof row.remix === 'string') {
        const byName = typeof row.by_name === 'string' && row.by_name.trim() ? row.by_name : handle(row.by_handle);
        if (!byName) return [];
        return [{ kind: 'remix', game: row.game, title: row.title, remix: row.remix, remixTitle: typeof row.remix_title === 'string' ? row.remix_title : row.title, byHandle: handle(row.by_handle), byName, at }];
      }
      if (row.kind === 'record' && typeof row.score === 'number' && Number.isFinite(row.score)) {
        return [{ kind: 'record', game: row.game, title: row.title, byHandle: handle(row.by_handle), score: row.score, at }];
      }
      return [];
    })
    .sort((a, b) => b.at - a.at);
}

/** Counts rows, kept only from the threshold (the server's rule, held on the device too). */
export function parseCounts(rows: unknown): Map<string, GameCounts> {
  const out = new Map<string, GameCounts>();
  if (!Array.isArray(rows)) return out;
  for (const row of rows) {
    if (!isRecord(row) || typeof row.game !== 'string') continue;
    const plays = count(row.plays);
    if (plays === null) continue;
    const n = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0);
    out.set(row.game, { plays, likes: n(row.likes), saves: n(row.saves) });
  }
  return out;
}

export function parseScoreRank(json: unknown): ScoreRank | null {
  if (!isRecord(json)) return null;
  const players = count(json.players);
  const beaten = typeof json.beaten === 'number' && Number.isFinite(json.beaten) && json.beaten >= 0 ? Math.floor(json.beaten) : null;
  if (players === null || beaten === null || beaten > players) return null;
  const ladder = parseRecordLadder(json);
  return ladder && Object.keys(ladder).length ? { players, beaten, ladder } : { players, beaten };
}

/** Published creator game rows that read (the definition is checked against its template later, in the lazy chunk). */
export function parseCreatorGames(rows: unknown): CreatorGameRow[] {
  if (!Array.isArray(rows)) return [];
  return rows.flatMap((row): CreatorGameRow[] => {
    if (!isRecord(row) || typeof row.id !== 'string' || typeof row.template !== 'string' || typeof row.title !== 'string' || !isRecord(row.definition)) return [];
    return [
      {
        id: row.id,
        template: row.template,
        category: typeof row.category === 'string' ? row.category : null,
        title: row.title,
        creator: typeof row.creator === 'string' && row.creator ? row.creator : 'a guest',
        creator_handle: isHandle(row.creator_handle) ? row.creator_handle : null,
        avatar: typeof row.avatar === 'string' ? row.avatar : null,
        moods: Array.isArray(row.moods) ? row.moods.filter((mood): mood is string => typeof mood === 'string') : [],
        length: row.length === 'medium' ? 'medium' : 'short',
        definition: row.definition,
        ...((media) => (media ? { preview: media } : {}))(readCreatorMedia(row.preview, row.id)),
        ...(typeof row.published_at === 'string' && Number.isFinite(Date.parse(row.published_at)) ? { published_at: row.published_at } : {}),
      },
    ];
  });
}

/** The house account's page from the catalog alone (no server: no counts, nobody known to follow). */
export function houseCreatorPage(games: readonly CatalogEntry[]): CreatorPageData {
  return {
    handle: HOUSE_HANDLE,
    name: HOUSE_NAME,
    avatar: HOUSE_AVATAR,
    house: true,
    games: games.filter((game) => game.creatorHandle === HOUSE_HANDLE).map((game) => ({ id: game.id, title: game.title, ...(game.source ? { source: game.source } : {}), template: game.template })),
    plays: null,
    followers: null,
    remixes: null,
    following: false,
  };
}

/** A creator's page from the device alone: the house account's from the catalog, else a creator whose games this device has (no counts). */
export function localCreatorPage(handle: string, games: readonly CatalogEntry[]): CreatorPageData | null {
  if (handle === HOUSE_HANDLE) return houseCreatorPage(games);
  const theirs = games.filter((game) => game.creatorHandle === handle);
  const first = theirs[0];
  if (!first) return null;
  return {
    handle,
    name: handle,
    avatar: first.creatorAvatar ?? '',
    house: false,
    games: theirs.map((game) => ({ id: game.id, title: game.title, template: game.template })),
    plays: null,
    followers: null,
    remixes: null,
    following: false,
  };
}

declare global {
  interface Window {
    /** Dev builds only: the e2e's stand-in for the server's social calls (v1.1 step 3). */
    __sapSocial?: SocialSource;
  }
}

/** The app's social source: the cloud's, else the dev stand-in (dev builds), else null. */
export function appSocial(): SocialSource | null {
  const cloud = appCloud();
  if (cloud) return cloud.social;
  if (import.meta.env.DEV && typeof window !== 'undefined' && window.__sapSocial) return window.__sapSocial;
  return null;
}

/** "1,240", "12.5K", "3.4M": a count short enough for the rail (en-US grouping, like the scores). */
export function formatCount(n: number): string {
  if (n < 10_000) return n.toLocaleString('en-US');
  if (n < 1_000_000) return `${(Math.floor(n / 100) / 10).toLocaleString('en-US')}K`;
  return `${(Math.floor(n / 100_000) / 10).toLocaleString('en-US')}M`;
}
