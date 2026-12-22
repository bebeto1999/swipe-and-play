import { t } from '@sap/shared/i18n';
import type { ReactionStatus } from './reactions';

/**
 * A creator hides, shows again or deletes ONE of their own games from "Your games" (2026-12-16; the owner asked whether a
 * creator can make one game private or take it off the feed). The server's part is
 * `supabase/migrations/20261216010000_creator_hide_delete.sql`:
 * - Hide: `public.hide_my_game(p_game)`: published becomes private (off the feed, Discover, search, the profile and
 *   shares; only its creator sees it, here). Likes, comments, scores and the preview are kept.
 * - Show again: `public.show_my_game(p_game)`: back to published, or to review when enough players reported it while it
 *   was hidden.
 * - Delete: `DELETE /api/games/<id>` on the web origin (`apps/api/src/gameDelete.ts`): `delete_my_game` with the
 *   creator's own token, then the game's files. For good.
 * Plain TS, no React: what each answer means is tested on its own (`gameActions.test.ts`).
 */

export const HIDE_MY_GAME_RPC = 'hide_my_game';
export const SHOW_MY_GAME_RPC = 'show_my_game';
export const GAMES_PATH = '/api/games';
/** Delete waits this long for the function, then says it did not work (the game may still be there: Try again). */
export const DELETE_GAME_TIMEOUT_MS = 15_000;

/** Why an action did not happen: a report holds the game or the owner took it down (`held`), it is not there any more
 * (`gone`), or anything else (`failed`: the network, the server, a server without the functions yet). */
export type ActionProblem = 'held' | 'gone' | 'failed';
export type ActionResult = { ok: true; status: ReactionStatus | 'deleted' } | { ok: false; problem: ActionProblem };

export interface GameActions {
  hide(game: string): Promise<ActionResult>;
  show(game: string): Promise<ActionResult>;
  remove(game: string): Promise<ActionResult>;
}

/** An RPC call with arguments: resolves with the data, rejects with PostgREST's error (`code`, `status`). */
export type ActionsRpc = (fn: string, args: Record<string, unknown>) => Promise<unknown>;
/** `DELETE /api/games/<id>`: the HTTP status it answered (0: no answer). */
export type DeleteGame = (game: string) => Promise<number>;

/** The path of one game's delete; null for anything but a Studio game's id. */
export function gameDeletePath(game: string): string | null {
  return /^u-[0-9a-f]{12}$/.test(game) ? `${GAMES_PATH}/${game}` : null;
}

const problemOf = (error: unknown): ActionProblem => {
  const code = typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined;
  if (code === '55000') return 'held';
  if (code === 'P0002') return 'gone';
  return 'failed';
};

/** The status an answer of hide_my_game or show_my_game gives, for this game; null when it does not read. */
function statusOf(data: unknown, game: string): ReactionStatus | null {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return null;
  const answer = data as { game?: unknown; status?: unknown };
  if (answer.game !== game) return null;
  return answer.status === 'published' || answer.status === 'private' || answer.status === 'review' || answer.status === 'hidden' ? answer.status : null;
}

export function createGameActions(rpc: ActionsRpc, deleteGame: DeleteGame): GameActions {
  const call = async (fn: string, game: string): Promise<ActionResult> => {
    let data: unknown;
    try {
      data = await rpc(fn, { p_game: game });
    } catch (error) {
      return { ok: false, problem: problemOf(error) };
    }
    const status = statusOf(data, game);
    return status ? { ok: true, status } : { ok: false, problem: 'failed' };
  };
  return {
    hide: (game) => call(HIDE_MY_GAME_RPC, game),
    show: (game) => call(SHOW_MY_GAME_RPC, game),
    async remove(game) {
      if (!gameDeletePath(game)) return { ok: false, problem: 'gone' };
      let status = 0;
      try {
        status = await deleteGame(game);
      } catch {
        status = 0;
      }
      if (status === 200) return { ok: true, status: 'deleted' };
      if (status === 404) return { ok: false, problem: 'gone' };
      return { ok: false, problem: 'failed' };
    },
  };
}

/** The web origin's delete, with the player's access token; never rejects (0: no answer in time). */
export async function deleteGameOnServer(game: string, token: string, fetchImpl: typeof fetch = (input, init) => fetch(input, init)): Promise<number> {
  const path = gameDeletePath(game);
  if (!path) return 404;
  try {
    const signal = typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? { signal: AbortSignal.timeout(DELETE_GAME_TIMEOUT_MS) } : {};
    const response = await fetchImpl(path, { method: 'DELETE', headers: { authorization: `Bearer ${token}` }, ...signal });
    return response.status;
  } catch {
    return 0;
  }
}

/** Dev and design-lint builds without a server: every action works at once, nothing leaves the device. */
export function seedGameActions(): GameActions {
  return {
    hide: async () => ({ ok: true, status: 'private' }),
    show: async () => ({ ok: true, status: 'published' }),
    remove: async () => ({ ok: true, status: 'deleted' }),
  };
}

// ---------------------------------------------------------------------------------------------
// The words.
// ---------------------------------------------------------------------------------------------

export const GAME_ACTIONS_COPY = {
  hide: t('Hide'),
  hiding: t('Hiding…'),
  show: t('Show again'),
  showing: t('Showing…'),
  delete: t('Delete'),
  confirmTitle: (title: string) => t`Delete “${title}” for good?`,
  confirmLine: t('It leaves Swipe And Play for everyone, with its likes, comments and best scores. This can’t be undone. If you made it in the game maker, your project there stays.'),
  confirmYes: t('Delete for good'),
  confirmNo: t('Keep it'),
  deleting: t('Deleting…'),
  deleted: (title: string) => t`“${title}” was deleted.`,
  failed: t('That didn’t work. Check your connection and try again.'),
  held: t('This game is in review right now, so only the review can bring it back.'),
  gone: t('This game is no longer on Swipe And Play.'),
} as const;
