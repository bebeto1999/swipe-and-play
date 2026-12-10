import { PLAYER_TROPHIES_RPC, isHandle, parsePlayerTrophies, type PlayerTrophies } from '@sap/shared';
import { appCloud } from '../supabase/cloud';

/**
 * Weekly crowns (2026-12-10): a player's trophies by handle, read for the profile part that comes later (no screen shows
 * them yet). `public.player_trophies(p_handle)`, any caller: crowns and all-time bests held now, weekly top-3 finishes, and
 * the daily play streak; a teen's (or an unknown band's) carries the handle, the library avatar and the trophies, never the
 * streak (`@sap/shared` `PlayerTrophies`).
 */
export type TrophiesRpc = (fn: string, args: Record<string, unknown>) => Promise<unknown>;

/** The trophies of `handle`; null when nobody visible holds it (or it is no handle). Rejects when the call failed or the answer does not read. */
export async function readTrophies(rpc: TrophiesRpc, handle: string): Promise<PlayerTrophies | null> {
  if (!isHandle(handle)) return null;
  const answer = await rpc(PLAYER_TROPHIES_RPC, { p_handle: handle });
  if (answer === null || answer === undefined) return null;
  const trophies = parsePlayerTrophies(answer);
  if (!trophies) throw new Error('player_trophies answered something else');
  return trophies;
}

/** The reader on Supabase with the cloud's client; null without a cloud (tests, production without Supabase). */
export function appTrophies(cloud: ReturnType<typeof appCloud> = appCloud()): ((handle: string) => Promise<PlayerTrophies | null>) | null {
  if (!cloud) return null;
  const rpc: TrophiesRpc = async (fn, args) => {
    await cloud.session.ready();
    const client = await cloud.client();
    const { data, error } = await client.rpc(fn, args);
    if (error) throw new Error(error.message);
    return data as unknown;
  };
  return (handle) => readTrophies(rpc, handle);
}
