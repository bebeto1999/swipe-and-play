import type { SupabaseClient } from '@supabase/supabase-js';
import { normalizeComment } from '@sap/shared';
import { COMMENTS_PAGE, parseCommentCounts, parseCommentRows, parseThreadRows, type CommentLike, type CommentsSource, type PostProblem, type PostResult } from '../social/comments';
import { timeoutSignal } from './photosApi';
import { cloudError, type CloudUser } from './session';

/**
 * v1.1 step 6: comments on Supabase and the web origin's function (`apps/api`, docs/deploy.md "The server
 * functions"), through the session the rest of the app uses. Reads go to Supabase (`comment_counts`, the
 * comments table under its row level security, `report_comment`); posting and deleting go to the SAME
 * origin's `POST /api/comments` and `DELETE /api/comments/<id>` with the session's access token (the
 * function filters a comment before it is stored; no client can record one by itself). In dev (Vite) there
 * is no function: a post answers `unavailable`.
 *
 * 2026-12-09 (comments like Instagram): the thread is `public.comment_thread` (likes, the caller's likes, the creator's
 * like, the pin, replies); a reply posts with `parent`; likes and pins are RPCs (`like_comment`, `unlike_comment`,
 * `pin_comment`, `unpin_comment`). Until that migration is applied the thread falls back to the table read (no hearts,
 * replies or pin: `social: false`), so the app works on either database.
 */
export const COMMENTS_PATH = '/api/comments';
/** How long a post may take (the filter calls a model): then it is said to be unavailable. */
export const COMMENT_POST_TIMEOUT_MS = 15_000;

export interface SupabaseCommentsOptions {
  client: () => Promise<SupabaseClient>;
  ready: () => Promise<CloudUser>;
  fetch?: typeof fetch;
}

/** The function's answer to a post, in the app's words. */
export async function readPostAnswer(response: Response): Promise<PostResult> {
  const body = (await response.json().catch(() => null)) as { verdict?: unknown; comment?: { id?: unknown; body?: unknown; at?: unknown; parent?: unknown }; error?: unknown } | null;
  if (response.ok && body?.verdict === 'posted' && typeof body.comment?.id === 'number' && typeof body.comment.body === 'string') {
    const parent = typeof body.comment.parent === 'number' ? body.comment.parent : null;
    return { ok: true, id: body.comment.id, body: body.comment.body, at: typeof body.comment.at === 'string' ? body.comment.at : new Date().toISOString(), parent };
  }
  if (response.ok && body?.verdict === 'refused') return { ok: false, problem: 'refused' };
  const problems: Record<string, PostProblem> = { limit: 'limit', handle: 'handle', game: 'closed', parent: 'parent', session: 'session', fields: 'fields', 'too-big': 'fields', 'not-allowed': 'refused' };
  return { ok: false, problem: (typeof body?.error === 'string' && problems[body.error]) || 'unavailable' };
}

/** `like_comment` / `unlike_comment`'s answer: `{id, liked, likes}`. */
function readLike(data: unknown): CommentLike | null {
  const answer = data as { liked?: unknown; likes?: unknown } | null;
  return answer && typeof answer.liked === 'boolean' && typeof answer.likes === 'number' && answer.likes >= 0 ? { liked: answer.liked, likes: Math.floor(answer.likes) } : null;
}

export function createSupabaseComments(options: SupabaseCommentsOptions): CommentsSource {
  const fetchImpl = options.fetch ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));
  const token = async (): Promise<string | null> => {
    await options.ready();
    const client = await options.client();
    const { data } = await client.auth.getSession();
    return data.session?.access_token ?? null;
  };
  return {
    async counts(ids) {
      if (!ids.length) return new Map();
      await options.ready();
      const client = await options.client();
      const { data, error, status } = await client.rpc('comment_counts', { p_games: [...ids] });
      if (error) throw cloudError(error, status);
      return parseCommentCounts(data);
    },
    async list(game) {
      await options.ready();
      const client = await options.client();
      const thread = await client.rpc('comment_thread', { p_game: game });
      if (!thread.error) return { rows: parseThreadRows(thread.data), social: true };
      // A database without the 2026-12-09 migration has no comment_thread (PostgREST: PGRST202, 404): the table read.
      if (thread.error.code !== 'PGRST202' && thread.status !== 404) throw cloudError(thread.error, thread.status);
      const { data, error, status } = await client
        .from('comments')
        .select('id, author_handle, author_avatar, body, created_at')
        .eq('game_id', game)
        .order('created_at', { ascending: false })
        .limit(COMMENTS_PAGE);
      if (error) throw cloudError(error, status);
      return { rows: parseCommentRows(data), social: false };
    },
    async post(game, text, parent) {
      try {
        const bearer = await token();
        if (!bearer) return { ok: false, problem: 'session' };
        const response = await fetchImpl(COMMENTS_PATH, {
          method: 'POST',
          headers: { authorization: `Bearer ${bearer}`, 'content-type': 'application/json' },
          body: JSON.stringify({ game, body: normalizeComment(text), ...(parent != null ? { parent } : {}) }),
          ...timeoutSignal(COMMENT_POST_TIMEOUT_MS),
        });
        return await readPostAnswer(response);
      } catch {
        return { ok: false, problem: 'unavailable' };
      }
    },
    async remove(id) {
      try {
        const bearer = await token();
        if (!bearer) return false;
        const response = await fetchImpl(`${COMMENTS_PATH}/${id}`, { method: 'DELETE', headers: { authorization: `Bearer ${bearer}` }, ...timeoutSignal(COMMENT_POST_TIMEOUT_MS) });
        return response.ok;
      } catch {
        return false;
      }
    },
    async report(id) {
      try {
        await options.ready();
        const client = await options.client();
        const { error } = await client.rpc('report_comment', { p_id: id });
        return !error;
      } catch {
        return false;
      }
    },
    async like(id, on) {
      try {
        await options.ready();
        const client = await options.client();
        const { data, error } = await client.rpc(on ? 'like_comment' : 'unlike_comment', { p_id: id });
        return error ? null : readLike(data);
      } catch {
        return null;
      }
    },
    async pin(id, on) {
      try {
        await options.ready();
        const client = await options.client();
        const { error } = await client.rpc(on ? 'pin_comment' : 'unpin_comment', { p_id: id });
        return !error;
      } catch {
        return false;
      }
    },
  };
}
