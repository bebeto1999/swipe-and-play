import { hasCreatorClip, photoPathsOf, readCreatorMedia, type CreatorMedia } from '@sap/shared';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { CreationsSync, GameJson, ServerGameState, SubmitAnswer } from '../create/creations';
import { isPermanentError } from './rows';
import { cloudError, type CloudUser } from './session';

/**
 * Creator games to the server (step 35): `CreationsSync` on Supabase. A published game goes to
 * `public.submit_game(p_game jsonb)` (security definer, any signed-in user, anonymous included): the
 * server checks the game's shape as far as SQL can (its template's slots, texts, params and levels,
 * library paths only, no clip, no handle mode, at most 64 KB), stores it in `games` with status
 * `review` and the session's user as its owner (`submitted_by`), writes the creator's name itself (an
 * account's first name, else "a guest") and refuses more than `submits_per_day` a day. Published for
 * everyone is the owner's manual step (`private.publish_game`, docs/safety.md). `my_games()` lists the
 * caller's submissions with their status; `withdraw_game(id)` takes one back while it is in review.
 */
export const SUBMIT_GAME_RPC = 'submit_game';
export const MY_GAMES_RPC = 'my_games';
export const WITHDRAW_GAME_RPC = 'withdraw_game';
/** The constraint name the daily limit raises with (SQLSTATE 23514). */
export const SUBMIT_LIMIT_CONSTRAINT = 'games_daily_limit';

export const SUBMIT_REFUSALS = {
  limit: 'You’ve sent as many games as a day allows. It goes again tomorrow if you publish it then.',
  owner: 'This game was sent from another account, so it can’t be sent from here.',
  removed: 'This game was taken down by the review, so it can’t be sent again.',
  shape: 'The server could not take this game',
  /** Step 36: a game with a picture from the device (`photo:`) is never sent; step 37: a CHECKED picture (its bucket key) is. */
  photo: 'A game with a picture that wasn’t checked stays on this device.',
} as const;

/** A submitted game as `my_games()` lists it. */
export interface MyGame {
  id: string;
  status: 'review' | 'published' | 'hidden';
  title: string;
  updatedAt: string;
  /** v1.2 step 1: when the publish checks last published it (absent: never, or the manual review did). */
  publishedAt?: string;
  /** v1.2 step 1: the owner's recorder made its clip. */
  clipReady?: boolean;
  /** v1.2 step 1: its media in the bucket (poster, clips, still), checked. */
  media?: CreatorMedia;
}

/** v1.2 step 1: `my_games()` rows as the creations store reconciles them. */
export const serverStates = (games: readonly MyGame[]): ServerGameState[] => games.map((game) => ({ id: game.id, status: game.status, clipReady: game.clipReady === true, media: game.media ?? null }));

export interface SupabaseGamesSync extends CreationsSync {
  mine(): Promise<MyGame[]>;
  withdraw(id: string): Promise<boolean>;
}

export interface SupabaseGamesSyncOptions {
  client: () => Promise<SupabaseClient>;
  ready: () => Promise<CloudUser>;
}

/**
 * A refusal for good, in plain words (the server's checks, the daily limit, another owner, a removed
 * game), or null when the request should go again later (offline, a server failure, a session to renew).
 */
export function submitRefusal(error: { code?: string; message?: string }): string | null {
  const code = error.code ?? '';
  const message = error.message ?? '';
  if (code === '23514' && message.includes('a day')) return SUBMIT_REFUSALS.limit;
  if (code === '42501' && message.includes('another')) return SUBMIT_REFUSALS.owner;
  if (code === '42501' && message.includes('removed')) return SUBMIT_REFUSALS.removed;
  if (isPermanentError({ code })) return `${SUBMIT_REFUSALS.shape}: ${message || code}.`;
  return null;
}

export function createSupabaseGamesSync(options: SupabaseGamesSyncOptions): SupabaseGamesSync {
  return {
    async submit(game: GameJson): Promise<SubmitAnswer> {
      // Step 36: a picture from this device (a `photo:` path) never leaves it: refused before anything is
      // sent (the server's `submit_game` refuses it too: library paths only).
      if (photoPathsOf(game.assets).length) return { ok: false, message: SUBMIT_REFUSALS.photo };
      await options.ready();
      const client = await options.client();
      const { data, error, status } = await client.rpc(SUBMIT_GAME_RPC, { p_game: game });
      if (error) {
        const refusal = submitRefusal(error);
        if (refusal) return { ok: false, message: refusal };
        throw cloudError(error, status);
      }
      const answer = data as { status?: unknown } | null;
      return { ok: true, state: answer?.status === 'published' ? 'published' : 'review' };
    },
    async mine(): Promise<MyGame[]> {
      await options.ready();
      const client = await options.client();
      const { data, error, status } = await client.rpc(MY_GAMES_RPC);
      if (error) throw cloudError(error, status);
      const rows = (Array.isArray(data) ? data : []) as Array<{ id?: unknown; status?: unknown; title?: unknown; updated_at?: unknown; published_at?: unknown; clip_ready?: unknown; preview?: unknown }>;
      return rows.flatMap((row): MyGame[] => {
        if (typeof row.id !== 'string' || (row.status !== 'review' && row.status !== 'published' && row.status !== 'hidden')) return [];
        const media = readCreatorMedia(row.preview, row.id);
        return [
          {
            id: row.id,
            status: row.status,
            title: typeof row.title === 'string' ? row.title : '',
            updatedAt: typeof row.updated_at === 'string' ? row.updated_at : '',
            ...(typeof row.published_at === 'string' ? { publishedAt: row.published_at } : {}),
            ...(row.clip_ready === true && hasCreatorClip(media) ? { clipReady: true } : {}),
            ...(media ? { media } : {}),
          },
        ];
      });
    },
    async withdraw(id: string): Promise<boolean> {
      await options.ready();
      const client = await options.client();
      const { data, error, status } = await client.rpc(WITHDRAW_GAME_RPC, { p_id: id });
      if (error) throw cloudError(error, status);
      return data === true || data === 1;
    },
  };
}
