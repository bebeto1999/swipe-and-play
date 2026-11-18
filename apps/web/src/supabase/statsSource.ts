import type { SupabaseClient } from '@supabase/supabase-js';
import { createRpcStatsSource, type StatsSource } from '../create/gameStats';
import { cloudError, type CloudUser } from './session';

/**
 * Creator stats from the server (step 39): `public.my_game_stats(p_id)` and `public.my_games_stats()`
 * (security definer, signed-in users, anonymous creators included; rows only for the caller's own games,
 * `supabase/migrations/20261119010000_creator_stats.sql`), through the session the rest of the app uses.
 * A failure rejects (offline, a server problem): the screen says so and offers to try again.
 */
export interface SupabaseStatsSourceOptions {
  client: () => Promise<SupabaseClient>;
  ready: () => Promise<CloudUser>;
}

export function createSupabaseStatsSource(options: SupabaseStatsSourceOptions): StatsSource {
  return createRpcStatsSource(async (fn, args) => {
    await options.ready();
    const client = await options.client();
    const { data, error, status } = await client.rpc(fn, args);
    if (error) throw cloudError(error, status);
    return data;
  });
}
