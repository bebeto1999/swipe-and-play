import type { SupabaseClient } from '@supabase/supabase-js';
import { HANDLE_PROBLEMS, type HandleProblem } from '@sap/shared';
import { parseCounts, parseCreatorActivity, parseCreatorGames, parseCreatorPage, parseScoreRank, type HandleCheck, type IdentityResult, type SocialSource } from '../social/creators';
import { cloudError, type CloudUser } from './session';

/**
 * v1.1 step 3: the social calls on Supabase (`supabase/migrations/20261119040000_creators.sql`), through
 * the session the rest of the app uses: `creator_page`, `game_counts`, `score_rank`, `creator_games`,
 * `check_handle`, `set_creator_identity`, and the account's own profile row for its handle. Reads that fail
 * reject (the screens fall back to what the device knows); picking a handle answers in plain problems.
 */
export interface SupabaseSocialOptions {
  client: () => Promise<SupabaseClient>;
  ready: () => Promise<CloudUser>;
}

const isProblem = (value: unknown): value is HandleProblem => typeof value === 'string' && (HANDLE_PROBLEMS as readonly string[]).includes(value);

/** A refusal of `set_creator_identity` in the app's words. */
export function identityRefusal(error: { code?: string; message?: string }): Exclude<IdentityResult, { ok: true }> {
  if (error.code === '23505') return { ok: false, problem: 'taken' };
  if (error.code === '42501') return { ok: false, problem: 'account' };
  const said = /handle: ([a-z]+)/.exec(error.message ?? '')?.[1];
  if (said === 'taken') return { ok: false, problem: 'taken' };
  if (isProblem(said)) return { ok: false, problem: said };
  return { ok: false, problem: 'failed' };
}

export function createSupabaseSocial(options: SupabaseSocialOptions): SocialSource {
  const rpc = async (fn: string, args?: Record<string, unknown>) => {
    await options.ready();
    const client = await options.client();
    const { data, error, status } = await client.rpc(fn, args);
    if (error) throw cloudError(error, status);
    return data as unknown;
  };
  return {
    async creatorPage(handle) {
      return parseCreatorPage(await rpc('creator_page', { p_handle: handle }));
    },
    async counts(ids) {
      if (!ids.length) return new Map();
      return parseCounts(await rpc('game_counts', { p_games: [...ids] }));
    },
    async scoreRank(game, score) {
      return parseScoreRank(await rpc('score_rank', { p_game: game, p_score: score }));
    },
    async creatorGames(ids) {
      return parseCreatorGames(await rpc('creator_games', ids ? { p_ids: [...ids] } : {}));
    },
    async checkHandle(handle): Promise<HandleCheck> {
      const said = await rpc('check_handle', { p_handle: handle });
      return said === 'taken' ? 'taken' : isProblem(said) ? said : null;
    },
    async setIdentity(handle, avatar) {
      try {
        await options.ready();
        const client = await options.client();
        const { data, error } = await client.rpc('set_creator_identity', { p_handle: handle, p_avatar: avatar });
        if (error) return identityRefusal(error);
        const answer = data as { handle?: unknown; avatar?: unknown } | null;
        return { ok: true, handle: typeof answer?.handle === 'string' ? answer.handle : handle, avatar: typeof answer?.avatar === 'string' ? answer.avatar : avatar };
      } catch {
        return { ok: false, problem: 'failed' };
      }
    },
    // v2.0 step 30: the caller's creator activity (a server without the migration answers with an error: the screen shows no rows).
    async creatorActivity() {
      return parseCreatorActivity(await rpc('my_creator_activity', { p_limit: 50 }));
    },
    async myIdentity() {
      const user = await options.ready();
      const client = await options.client();
      const { data, error, status } = await client.from('profiles').select('handle, avatar').eq('id', user.id).maybeSingle();
      if (error) throw cloudError(error, status);
      const row = data as { handle?: unknown; avatar?: unknown } | null;
      return typeof row?.handle === 'string' && typeof row.avatar === 'string' ? { handle: row.handle, avatar: row.avatar } : null;
    },
  };
}
