import { COUNTS_MIN, HOUSE_AVATAR, HOUSE_HANDLE, HOUSE_NAME, bioOf, isAvatar, isHandle, isScreenedPhotoPath, parseMilestone, parsePlayerTrophies, parseRecordLadder, profileNameOf, readCreatorMedia, type CreatorMedia, type HandleProblem, type Milestone, type PlayerTrophies, type RecordLadder } from '@sap/shared';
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
  // (The merge's step 9: v2.0 step 30's `remixes` figure, which `public.creator_page` may still send, is not read: remixing
  // went with the old engine.)
  /** Whether the viewer follows (the server's word; the device's follows store is what the pill shows). */
  following: boolean;
  /**
   * 2026-12-09, the Instagram-style page (`20261210050000_profiles_social.sql`; absent from an older server or the device's
   * own page): the photo's key and the name (16 and over only), the bio, the owner's badge; the games count, the followers and
   * whom they follow (an adult's page: real numbers from 0; a teen's: null); the games whose all-time best they hold now; their
   * trophies.
   */
  photo?: string | null;
  displayName?: string | null;
  bio?: string | null;
  verified?: boolean;
  gamesCount?: number;
  followerCount?: number | null;
  followingCount?: number | null;
  records?: CreatorRecord[];
  trophies?: PlayerTrophies | null;
}

/** A game whose all-time best a creator holds now (`creator_page`'s `records`). */
export interface CreatorRecord {
  game: string;
  title: string;
  score: number;
}

/**
 * A game's real counts. Since the owner's request of 2026-12-09 the server sends them from the first event (no plays floor;
 * still never for a game by a creator under 16 or of an unknown band), and the rail shows a number only while it is above 0.
 */
export interface GameCounts {
  plays: number;
  likes: number;
  saves: number;
  /** Shares plus challenges sent (the rail's Share); absent from a server without the 2026-12-09 migration. */
  shares?: number;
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
 * tells it (the migration `20261127040000_creator_activity.sql`, re-made by `20261208040000_best_scores.sql`): a best score
 * taken on one of them by someone else (the holder's handle only with a public creator page, else null, "a player"; a teen's
 * game keeps none, so none comes). The merge's step 9: the server may still send a `remix` row (a published remix of an old
 * engine game, until the deploy's migration removes those games); remixing went with the old engine, so that kind, like
 * any other unknown kind, is left out quietly. Weekly crowns (2026-12-10, `20261210030000_weekly_crowns.sql`): a `crown` row
 * for any signed-in player, a crown they held taken by someone else (`crown`: this week's first place, the all-time best, or
 * both), the taker as the best names them (handle and library avatar, else "a player"); never for a held or hidden claim.
 */
export type CreatorActivityRow =
  | ({ kind: 'record'; game: string; title: string; byHandle: string | null; score: number; at: number } & ByFace)
  | ({ kind: 'crown'; game: string; title: string; crown: CrownLost; byHandle: string | null; at: number } & ByFace)
  | { kind: 'milestone'; milestone: Milestone; at: number }
  | RemixAlert;

/**
 * Remix, rethought (2026-12-16, `20261216020000_remix.sql`): somebody put themselves in one of the player's games. The
 * server names the ORIGINAL (`game`, `title`: a remix of a remix still credits it), the remix itself (`remix`, its title) and
 * who made it; the row opens the remix.
 */
export interface RemixAlert {
  kind: 'remix';
  game: string;
  title: string;
  remix: string;
  remixTitle: string;
  byHandle: string | null;
  at: number;
}

/**
 * Faces everywhere (part 4b, `20261210080000_milestones.sql`): who took a record or a crown, as `records_for` names them: the
 * library avatar, the screened photo (16 and over only) and the owner's badge, each only with a handle. Part 4b's milestones:
 * a `milestone` row (`@sap/shared` `parseMilestone`: 100, 1,000 or 10,000 plays of one of the player's games, or followers).
 */
export interface ByFace {
  byAvatar?: string;
  byPhoto?: string;
  byVerified?: boolean;
}

/** What changed hands in a crown alert. */
export type CrownLost = 'week' | 'best' | 'both';
const CROWNS_LOST: readonly string[] = ['week', 'best', 'both'];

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
  /** v2.0 step 30: the caller's creator activity (best scores on their games), newest first; absent on an older stand-in. */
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
    following: json.following === true,
    ...profileFields(json),
  };
}

const total = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : null);

/** The 2026-12-09 keys of `creator_page`, when the server sends them (an older one does not: none of them then). */
function profileFields(json: Record<string, unknown>): Partial<CreatorPageData> {
  if (!('verified' in json) && !('bio' in json) && !('games_count' in json)) return {};
  const records = Array.isArray(json.records)
    ? json.records.flatMap((row): CreatorRecord[] =>
        isRecord(row) && typeof row.game === 'string' && typeof row.title === 'string' && typeof row.score === 'number' && Number.isFinite(row.score) ? [{ game: row.game, title: row.title, score: row.score }] : [],
      )
    : [];
  const followerCount = total(json.follower_count);
  return {
    photo: isScreenedPhotoPath(json.photo) && followerCount !== null ? json.photo : null,
    displayName: followerCount !== null ? profileNameOf(json.display_name) : null,
    bio: bioOf(json.bio),
    verified: json.verified === true,
    ...(total(json.games_count) !== null ? { gamesCount: total(json.games_count) as number } : {}),
    followerCount,
    followingCount: total(json.following_count),
    records,
    trophies: parsePlayerTrophies(json.trophies),
  };
}

/** v2.0 step 30: `public.my_creator_activity`'s rows, the ones that read (a row of another shape or kind is left out), newest first. Since 2026-12-16 a `remix` row reads again (Remix, rethought). */
export function parseCreatorActivity(json: unknown): CreatorActivityRow[] {
  if (!Array.isArray(json)) return [];
  const when = (value: unknown): number | null => {
    if (typeof value !== 'string') return null;
    const at = Date.parse(value);
    return Number.isFinite(at) ? at : null;
  };
  const handle = (value: unknown): string | null => (isHandle(value) ? value : null);
  const face = (byHandle: string | null, row: Record<string, unknown>): ByFace =>
    byHandle
      ? {
          ...(isAvatar(row.by_avatar) ? { byAvatar: row.by_avatar } : {}),
          ...(isScreenedPhotoPath(row.by_photo) ? { byPhoto: row.by_photo } : {}),
          ...(row.by_verified === true ? { byVerified: true } : {}),
        }
      : {};
  return json
    .flatMap((row): CreatorActivityRow[] => {
      if (isRecord(row) && row.kind === 'milestone') {
        const milestone = parseMilestone(row);
        return milestone ? [{ kind: 'milestone', milestone, at: milestone.at }] : [];
      }
      if (!isRecord(row) || typeof row.game !== 'string' || typeof row.title !== 'string') return [];
      const at = when(row.at);
      if (at === null) return [];
      if (row.kind === 'record' && typeof row.score === 'number' && Number.isFinite(row.score)) {
        const byHandle = handle(row.by_handle);
        return [{ kind: 'record', game: row.game, title: row.title, byHandle, ...face(byHandle, row), score: row.score, at }];
      }
      if (row.kind === 'remix' && typeof row.remix === 'string' && typeof row.remix_title === 'string') {
        return [{ kind: 'remix', game: row.game, title: row.title, remix: row.remix, remixTitle: row.remix_title, byHandle: handle(row.by_handle), at }];
      }
      if (row.kind === 'crown' && typeof row.crown === 'string' && CROWNS_LOST.includes(row.crown)) {
        const byHandle = handle(row.by_handle);
        return [{ kind: 'crown', game: row.game, title: row.title, crown: row.crown as CrownLost, byHandle, ...face(byHandle, row), at }];
      }
      return [];
    })
    .sort((a, b) => b.at - a.at);
}

/**
 * `public.game_counts` rows. Since 2026-12-09 every row the server sends counts (the server keeps a teen's game out), from
 * the first event: no plays floor here either. A number that does not read is 0 (the rail then shows the icon alone).
 */
export function parseCounts(rows: unknown): Map<string, GameCounts> {
  const out = new Map<string, GameCounts>();
  if (!Array.isArray(rows)) return out;
  const n = (value: unknown) => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0);
  for (const row of rows) {
    if (!isRecord(row) || typeof row.game !== 'string') continue;
    out.set(row.game, { plays: n(row.plays), likes: n(row.likes), saves: n(row.saves), ...(row.shares === undefined ? {} : { shares: n(row.shares) }) });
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
  if ((import.meta.env.DEV || import.meta.env.MODE === 'lint') && typeof window !== 'undefined' && new URLSearchParams(window.location.search).get(COUNTS_SEED_PARAM) === 'seed') return seededCounts();
  return null;
}

/** The canvas parity step (dev and lint builds): `?counts=seed` gives every game A4's drawn counts (1,240 likes, 212 saves; 86 shares since 2026-12-09). */
export const COUNTS_SEED_PARAM = 'counts';

function seededCounts(): SocialSource {
  return {
    creatorPage: async () => null,
    counts: async (ids) => new Map(ids.map((id) => [id, { plays: 4820, likes: 1240, saves: 212, shares: 86 }])),
    scoreRank: async () => null,
    creatorGames: async () => [],
    checkHandle: async () => null,
    setIdentity: async () => ({ ok: false, problem: 'account' }),
    myIdentity: async () => null,
  };
}

/** "999", "1.2K", "12.5K", "1.2M": a count written Instagram's way (2026-12-09; `@sap/shared` `formatCount`, kept here for its callers). */
export { formatCount } from '@sap/shared';
