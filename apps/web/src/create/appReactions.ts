import { appCloud } from '../supabase/cloud';
import { cloudError } from '../supabase/session';
import { createRpcReactionsSource, seedReactionsSource, type ReactionsRpc, type ReactionsSource } from './reactions';

declare global {
  interface Window {
    /** Dev builds only (the e2e): stands in for `my_games_reactions` as PostgREST would answer it. */
    __sapReactionsRpc?: ReactionsRpc;
  }
}

/**
 * The app's source of the creator's numbers (`create/reactions.ts`): the server's `my_games_reactions` through the cloud
 * session whenever Supabase is configured; else, in dev builds, the e2e's stand-in `window.__sapReactionsRpc` when one is
 * set; else the seed in dev and lint builds; else none (the Create tab leaves the section out).
 */
export function appReactionsSource({ seedAllowed = false }: { seedAllowed?: boolean } = {}): ReactionsSource | null {
  const cloud = appCloud();
  if (cloud) {
    return createRpcReactionsSource(async (fn) => {
      await cloud.session.ready();
      const client = await cloud.client();
      const { data, error, status } = await client.rpc(fn);
      if (error) throw cloudError(error, status);
      return data as unknown;
    });
  }
  if (import.meta.env.DEV && typeof window !== 'undefined' && typeof window.__sapReactionsRpc === 'function') {
    const rpc = window.__sapReactionsRpc;
    return createRpcReactionsSource((fn) => Promise.resolve(rpc(fn)));
  }
  return seedAllowed ? seedReactionsSource() : null;
}
