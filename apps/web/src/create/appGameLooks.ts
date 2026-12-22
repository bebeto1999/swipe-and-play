import { appCloud } from '../supabase/cloud';
import { cloudError } from '../supabase/session';
import { createGameLooks, seedGameLooks, type GameLooks } from './gameLooks';

/**
 * The app's screenshots for "Your games" (`create/gameLooks.ts`): through the cloud session whenever Supabase is
 * configured; else the seed in dev and lint builds (nothing leaves the device); else none (the cards offer no screenshot).
 */
export function appGameLooks({ seedAllowed = false }: { seedAllowed?: boolean } = {}): GameLooks | null {
  const cloud = appCloud();
  if (!cloud) return seedAllowed ? seedGameLooks() : null;
  const client = async () => {
    await cloud.session.ready();
    return cloud.client();
  };
  return createGameLooks({
    rpc: async (fn, args) => {
      const { data, error, status } = await (await client()).rpc(fn, args);
      if (error) throw cloudError(error, status);
      return data as unknown;
    },
    token: async () => (await (await client()).auth.getSession()).data.session?.access_token ?? null,
  });
}
