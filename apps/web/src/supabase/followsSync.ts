import type { SupabaseClient } from '@supabase/supabase-js';
import type { FollowChange, FollowsSync } from '../social/follows';
import { cloudError, type CloudUser } from './session';

/**
 * v1.1 step 3: an account's follows in `public.follows` (RLS: its own rows only; the owner column is the
 * session's). A follow is an insert that ignores one already stored, an unfollow a delete of that handle:
 * a resent change is harmless. `pull` reads the handles the account follows. Accounts only: a guest's
 * device follows nobody (the app asks it to sign in first).
 */
export const FOLLOWS_TABLE = 'follows';

export interface SupabaseFollowsSyncOptions {
  client: () => Promise<SupabaseClient>;
  ready: () => Promise<CloudUser>;
  /** The device's account id while signed in, else null. */
  account: () => string | null;
}

export function createSupabaseFollowsSync(options: SupabaseFollowsSyncOptions): Required<FollowsSync> {
  return {
    async push(owner: string, changes: readonly FollowChange[]) {
      if (!changes.length || options.account() !== owner) return;
      await options.ready();
      const client = await options.client();
      const on = changes.filter((c) => c.on).map((c) => ({ creator: c.creator }));
      const off = changes.filter((c) => !c.on).map((c) => c.creator);
      if (on.length) {
        const { error, status } = await client.from(FOLLOWS_TABLE).upsert(on, { onConflict: 'user_id,creator', ignoreDuplicates: true });
        if (error) throw cloudError(error, status);
      }
      if (off.length) {
        const { error, status } = await client.from(FOLLOWS_TABLE).delete().in('creator', off);
        if (error) throw cloudError(error, status);
      }
    },
    async pull(owner: string) {
      if (options.account() !== owner) return [];
      await options.ready();
      const client = await options.client();
      const { data, error, status } = await client.from(FOLLOWS_TABLE).select('creator');
      if (error) throw cloudError(error, status);
      return ((data ?? []) as { creator?: unknown }[]).flatMap((row) => (typeof row.creator === 'string' ? [row.creator] : []));
    },
  };
}
