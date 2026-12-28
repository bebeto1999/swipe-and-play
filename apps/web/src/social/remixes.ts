import { t } from '@sap/shared/i18n';
import type { SupabaseClient } from '@supabase/supabase-js';
import { isHandle, studioBuildOf, studioGameBuildUrl } from '@sap/shared';
import { parseRemixRow, type RemixRow } from '@sap/shared/remix';
import { isStudioGameId, utcDayOf } from '../catalog/studioGames';
import { appSupabase } from '../supabase/client';
import { cloudError } from '../supabase/session';
import { createBatchCache, useGameCounts, type CountsCache } from './counts';

/**
 * Remix, rethought (2026-12-16, `supabase/migrations/20261216020000_remix.sql`): how many people put themselves in a game
 * (`public.remix_counts`, for the card's "N remixes" pill) and who they are (`public.game_remixes`, the face wall: each
 * remix with its maker and its face, the picture in its own build). Both are the players' own reads (anon and signed in);
 * a database without them yet (42883, the function is not there) answers none, and nothing is shown.
 */

export type WallOrder = 'top' | 'new' | 'following';
export const WALL_ORDERS: readonly WallOrder[] = ['top', 'new', 'following'];
export const WALL_ORDER_WORDS: Readonly<Record<WallOrder, string>> = { top: t('Most played'), new: t('Newest'), following: t('People you follow') };
/** How many faces one page of the wall shows (the server's own limit is 60). */
export const WALL_PAGE = 30;

/** One remix on the wall. */
export interface WallRemix {
  id: string;
  title: string;
  creator: string;
  handle: string | null;
  /** Its build on the game origin (`/u/<build>/`). */
  build: string;
  /** What the player added (the face is a file of the build). */
  remix: RemixRow;
  /** The day it was published (UTC). */
  added: string | null;
}

export interface Wall {
  game: string;
  total: number;
  remixes: WallRemix[];
}

/** `public.game_remixes`'s answer, the rows that read (a Studio game's id and build, a title, a remix that reads). */
export function parseWall(json: unknown, game: string): Wall {
  const none: Wall = { game, total: 0, remixes: [] };
  if (!json || typeof json !== 'object') return none;
  const j = json as Record<string, unknown>;
  const total = typeof j.total === 'number' && Number.isFinite(j.total) && j.total > 0 ? Math.floor(j.total) : 0;
  const rows = Array.isArray(j.remixes) ? j.remixes : [];
  const remixes = rows.flatMap((row): WallRemix[] => {
    if (!row || typeof row !== 'object') return [];
    const r = row as Record<string, unknown>;
    if (!isStudioGameId(r.id)) return [];
    const buildId = studioBuildOf(r.build_url);
    const remix = parseRemixRow(r.remix);
    const title = typeof r.title === 'string' && r.title.trim() ? r.title.trim().slice(0, 80) : null;
    const creator = typeof r.creator === 'string' && r.creator.trim() ? r.creator.trim().slice(0, 80) : null;
    if (!buildId || !remix || !title || !creator) return [];
    return [{ id: r.id, title, creator, handle: isHandle(r.handle) ? r.handle : null, build: studioGameBuildUrl(buildId), remix, added: utcDayOf(r.created_at) }];
  });
  return { game, total: Math.max(total, remixes.length), remixes };
}

/** A remix's face on the wall: its picture in its build, on the game origin; null without one (a remix of words or voice). */
export const wallFaceUrl = (remix: Pick<WallRemix, 'build' | 'remix'>, gamesOrigin: string): string | null =>
  remix.remix.face ? `${gamesOrigin.replace(/\/+$/, '')}${remix.build}${remix.remix.face}` : null;

/** Postgres' undefined_function: the database does not have the remix functions yet. */
const UNDEFINED_FUNCTION = '42883';

export interface RemixSource {
  /** The wall of a game, one page; none (total 0) before the migration. Rejects when the read fails. */
  wall(game: string, order: WallOrder, offset?: number): Promise<Wall>;
  /** How many remixes each of up to 50 games has (games with none are answered 0). */
  counts(games: string[]): Promise<Map<string, number>>;
}

export function createSupabaseRemixes(client: () => Promise<SupabaseClient>): RemixSource {
  return {
    async wall(game, order, offset = 0) {
      const db = await client();
      const answer = await db.rpc('game_remixes', { p_game: game, p_order: order, p_limit: WALL_PAGE, p_offset: offset });
      if (answer.error) {
        const error = cloudError(answer.error, answer.status);
        if (error.code === UNDEFINED_FUNCTION) return { game, total: 0, remixes: [] };
        throw error;
      }
      return parseWall(answer.data, game);
    },
    async counts(games) {
      const out = new Map<string, number>(games.map((id) => [id, 0]));
      const ids = [...new Set(games)].slice(0, 50);
      if (!ids.length) return out;
      const db = await client();
      const answer = await db.rpc('remix_counts', { p_games: ids });
      if (answer.error) {
        const error = cloudError(answer.error, answer.status);
        if (error.code === UNDEFINED_FUNCTION) return out;
        throw error;
      }
      for (const row of Array.isArray(answer.data) ? (answer.data as unknown[]) : []) {
        if (!row || typeof row !== 'object') continue;
        const r = row as Record<string, unknown>;
        const n = typeof r.remixes === 'number' ? r.remixes : typeof r.remixes === 'string' ? Number(r.remixes) : NaN;
        if (typeof r.game === 'string' && Number.isFinite(n) && n > 0) out.set(r.game, Math.floor(n));
      }
      return out;
    },
  };
}

declare global {
  interface Window {
    /** Dev builds only (the e2e, Remix, rethought): stands in for `game_remixes` and `remix_counts` as PostgREST would answer them. */
    __sapRemixesRpc?: (fn: 'game_remixes' | 'remix_counts', args: Record<string, unknown>) => unknown;
  }
}

let app: RemixSource | null | undefined;
let appCountsCache: CountsCache<number> | null = null;

/** The app's remixes source; null without Supabase (tests, the lint), but the e2e's stand-in in dev builds. */
export function appRemixes(): RemixSource | null {
  if (app === undefined) {
    const client = appSupabase();
    const stand = import.meta.env.DEV && typeof window !== 'undefined' && typeof window.__sapRemixesRpc === 'function' ? window.__sapRemixesRpc : null;
    app = client
      ? createSupabaseRemixes(() => appSupabase()!)
      : stand
        ? createSupabaseRemixes(async () => ({ rpc: async (fn: 'game_remixes' | 'remix_counts', args: Record<string, unknown>) => ({ data: await stand(fn, args), error: null, status: 200 }) }) as unknown as SupabaseClient)
        : null;
  }
  return app;
}

/** Tests only: the app's source from now on (`undefined`: made again on next use). */
export function setAppRemixes(source: RemixSource | null | undefined): void {
  app = source;
  appCountsCache = null;
}

/** The cards' remix counts, asked in batches like the rail's counts. */
export function appRemixCounts(): CountsCache<number> {
  const source = appRemixes();
  appCountsCache ??= createBatchCache<number>({ fetch: source ? (ids) => source.counts(ids) : null });
  return appCountsCache;
}

/** A game's remix count (null: not known, or none to ask). */
export const useRemixCount = (id: string, cache: CountsCache<number> = appRemixCounts()): number | null => useGameCounts<number>(id, cache);
