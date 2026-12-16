import { appCloud } from '../supabase/cloud';
import { cloudError } from '../supabase/session';
import { createGameActions, deleteGameOnServer, seedGameActions, type ActionsRpc, type DeleteGame, type GameActions } from './gameActions';

declare global {
  interface Window {
    /** Dev builds only (the e2e): stands in for hide_my_game and show_my_game as PostgREST would answer them. */
    __sapGameActionsRpc?: ActionsRpc;
    /** Dev builds only (the e2e): stands in for DELETE /api/games/<id> (the HTTP status it answers). */
    __sapDeleteGame?: DeleteGame;
  }
}

/**
 * The app's Hide, Show again and Delete for "Your games" (`create/gameActions.ts`): through the cloud session whenever
 * Supabase is configured (the two functions, and the web origin's delete with the session's token); else, in dev builds,
 * the e2e's stand-ins when they are set; else the seed in dev and lint builds (every action works, nothing leaves the
 * device); else none (the cards show no actions).
 */
export function appGameActions({ seedAllowed = false }: { seedAllowed?: boolean } = {}): GameActions | null {
  const cloud = appCloud();
  if (cloud) {
    const client = async () => {
      await cloud.session.ready();
      return cloud.client();
    };
    return createGameActions(
      async (fn, args) => {
        const { data, error, status } = await (await client()).rpc(fn, args);
        if (error) throw cloudError(error, status);
        return data as unknown;
      },
      async (game) => {
        const token = (await (await client()).auth.getSession().catch(() => null))?.data.session?.access_token;
        return token ? deleteGameOnServer(game, token) : 401;
      },
    );
  }
  if (import.meta.env.DEV && typeof window !== 'undefined' && typeof window.__sapGameActionsRpc === 'function' && typeof window.__sapDeleteGame === 'function') {
    const rpc = window.__sapGameActionsRpc;
    const remove = window.__sapDeleteGame;
    return createGameActions((fn, args) => Promise.resolve(rpc(fn, args)), (game) => Promise.resolve(remove(game)));
  }
  return seedAllowed ? seedGameActions() : null;
}
