import { commentBodyProblem, normalizeComment, replyMention, type CommentFlag } from '@sap/shared';
import { COMMENT_MODEL, commentScreeningInput, readCommentVerdict, screenWords } from './commentFilter';
import type { Deps, Env } from './env';
import { bearer, json, problem } from './http';
import { Unavailable, readProfile, rpcAs, verifyCaller, type Caller, type RpcRefusal, type SupabaseTarget } from './supabase';

/**
 * `/api/comments` (v1.1 step 6, `soctap`): real text comments, only between signed-in accounts of 16 and
 * over (docs/safety.md "Comments"). Every call carries the player's Supabase session as
 * `Authorization: Bearer <access token>`; the function calls Supabase with that token and the web
 * functions' service secret (step 37's `PHOTO_CHECK_SECRET`), so `auth.uid()` is the author and no client
 * can record a comment by itself.
 *
 * `POST /api/comments` with JSON `{game, body}`:
 * 1. the session is verified by Supabase Auth; an anonymous session is refused; the caller's own profile
 *    must say adult and not deleted (the SQL checks again: an ACCOUNT, a handle, a game whose comments are
 *    on);
 * 2. the body is normalized (`@sap/shared` `normalizeComment`) and must be 1 to 300 characters;
 * 3. `open_comment` opens the attempt: the daily limit (30) is enforced there, BEFORE any filter runs;
 * 4. the filter (`commentFilter.ts`): the word list and the patterns, then the Workers AI model; anything
 *    but a clean pass is not posted (fail closed). Refused: closed with what was flagged, the body never
 *    stored, and the answer never says why; the model unreachable, or not done `COMMENT_CHECK_MS` after the request came:
 *    closed `error`, 503;
 * 5. passed: `close_comment` stores the body and shows it.
 * Since 2026-12-09 (comments like Instagram) a REPLY sends `parent` too (the comment's id): the same path, the same
 * limit and the same filter. `open_comment` checks the comment is visible on that game (a reply to a reply answers its
 * comment) and names the reply's leading "@handle " when that handle is in the thread: the filter then screens the words
 * after it; any other @name is screened with the rest and refused as before.
 * Answers 200 `{verdict: 'posted', comment: {id, body, at, parent?}}` or `{verdict: 'refused'}`; `{error}` 401
 * `session`, 403 `not-allowed` or `handle` (no handle yet), 404 `game` (comments are off there) or `parent` (the
 * comment a reply answers is gone), 405 `method`, 413 `too-big`, 422 `fields`, 429 `limit`, 503 `unavailable` or
 * `not-configured`.
 *
 * `DELETE /api/comments/<id>`: the comment's author, or the creator of the game it is on. 200 `{deleted}`;
 * 401 `session`, 404 `not-found` (not there, or not the caller's to delete: nothing said about which).
 */
export const COMMENT_REQUEST_MAX_BYTES = 4096;
/** What `comments.model` says when the word list and the patterns refused a comment (no model call). */
export const WORDS_MODEL = 'words';
const GAME_ID = /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/;

const target = (env: Env, deps: Deps): SupabaseTarget | null =>
  env.SUPABASE_URL && env.SUPABASE_PUBLISHABLE_KEY ? { url: env.SUPABASE_URL.replace(/\/+$/, ''), key: env.SUPABASE_PUBLISHABLE_KEY, fetch: deps.fetch ?? ((input, init) => fetch(input, init)) } : null;

const isRefusal = (answer: { body: unknown } | RpcRefusal): answer is RpcRefusal => 'refused' in answer;

/** A refusal of `open_comment` as the app reads it. */
function openRefusal(refusal: RpcRefusal): Response {
  if (refusal.code === '23514') return problem(429, 'limit');
  // 2026-12-09: the comment a reply answers is not there (or not visible) any more.
  if (refusal.code === 'P0002') return /reply to/.test(refusal.message) ? problem(404, 'parent') : problem(404, 'game');
  if (refusal.code === '22023') return /handle/.test(refusal.message) ? problem(403, 'handle') : problem(422, 'fields');
  return problem(403, 'not-allowed');
}

export async function handleComments(request: Request, env: Env, deps: Deps = {}, id?: string): Promise<Response> {
  if (id !== undefined) {
    if (request.method !== 'DELETE') return problem(405, 'method', { allow: 'DELETE' });
    return remove(request, env, deps, id);
  }
  if (request.method !== 'POST') return problem(405, 'method', { allow: 'POST' });
  return post(request, env, deps);
}

/**
 * The check must be done this long after the request came (2026-12-28), or the comment is not posted. The app stops waiting
 * after 15 seconds and says the comment could not be posted; one posted after that showed twice, once the player tried again.
 */
export const COMMENT_CHECK_MS = 10_000;

async function post(request: Request, env: Env, deps: Deps): Promise<Response> {
  const until = Date.now() + COMMENT_CHECK_MS;
  const supabase = target(env, deps);
  if (!supabase || !env.AI || !env.PHOTO_CHECK_SECRET) return problem(503, 'not-configured');
  const { AI, PHOTO_CHECK_SECRET: secret } = env;
  const token = bearer(request);
  if (!token) return problem(401, 'session');
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > COMMENT_REQUEST_MAX_BYTES) return problem(413, 'too-big');
  const text = await request.text();
  if (new TextEncoder().encode(text).length > COMMENT_REQUEST_MAX_BYTES) return problem(413, 'too-big');
  let fields: { game?: unknown; body?: unknown; parent?: unknown };
  try {
    fields = JSON.parse(text) as { game?: unknown; body?: unknown; parent?: unknown };
  } catch {
    return problem(422, 'fields');
  }
  if (typeof fields !== 'object' || fields === null || typeof fields.game !== 'string' || !GAME_ID.test(fields.game) || typeof fields.body !== 'string' || commentBodyProblem(fields.body)) {
    return problem(422, 'fields');
  }
  // 2026-12-09: a reply names the comment it answers (a positive id); absent or null, a comment.
  const parent = fields.parent ?? null;
  if (parent !== null && !(typeof parent === 'number' && Number.isSafeInteger(parent) && parent > 0)) return problem(422, 'fields');
  const game = fields.game;
  const body = normalizeComment(fields.body);
  const log = deps.log ?? ((line: string) => console.log(line));

  try {
    // 1. Who: a signed-in account of 16 and over (the SQL checks the account, the handle and the game again).
    const caller = await verifyCaller(supabase, token);
    if (!caller) return problem(401, 'session');
    if (caller.anonymous) return problem(403, 'not-allowed');
    const profile = await readProfile(supabase, caller);
    if (!profile || profile.band !== 'adult' || profile.deleted) return problem(403, 'not-allowed');

    // 2. The attempt opens: the daily limit, before any filter runs.
    // A reply sends p_parent; a comment leaves it out (the call a database without replies still answers).
    const opened = await rpcAs(supabase, caller, 'open_comment', { p_secret: secret, p_game: game, p_body: body, ...(parent !== null ? { p_parent: parent } : {}) });
    if (isRefusal(opened)) return openRefusal(opened);
    const openedBody = opened.body as { id?: unknown; parent?: unknown; mention?: unknown } | null;
    const commentId = openedBody?.id;
    if (typeof commentId !== 'number') throw new Unavailable('open_comment: an unexpected answer');
    // The reply's comment as the database attached it (a reply to a reply answers its comment).
    const attached = parent !== null && typeof openedBody?.parent === 'number' ? openedBody.parent : null;
    // A reply's "@handle " that the database found in the thread is not an @name to refuse: the filter reads the words after
    // it. Anything else (no reply, a handle outside the thread) is screened whole, where an @name is refused.
    const mention = parent !== null ? replyMention(body) : null;
    const screened = mention && mention.handle === openedBody?.mention ? mention.rest : body;
    // `model` names what decided: the word list (`words`) or the Workers AI model.
    const close = (verdict: 'passed' | 'refused' | 'error', flags: readonly CommentFlag[] = [], model = COMMENT_MODEL) =>
      rpcAs(supabase, caller, 'close_comment', { p_secret: secret, p_id: commentId, p_verdict: verdict, p_body: verdict === 'passed' ? body : null, p_flags: flags, p_model: model });
    const refused = async (flags: readonly CommentFlag[], model?: string) => {
      const closed = await close('refused', flags, model);
      if (isRefusal(closed)) return problem(403, 'not-allowed');
      return json(200, { verdict: 'refused' });
    };

    // 3. The word list and the patterns: no model call for what they already refuse.
    const words = screenWords(screened);
    if (words.flags.length) {
      log(JSON.stringify({ comment: 'words', flagged: words.flags }));
      return await refused(words.flags, WORDS_MODEL);
    }

    // 4. The model: only the comment goes to it (a reply's words after its "@handle "). Anything but a clean pass is refused.
    let verdict;
    let tokens: unknown;
    let late: ReturnType<typeof setTimeout> | undefined;
    try {
      const output = await Promise.race([
        AI.run(COMMENT_MODEL, commentScreeningInput(screened)),
        new Promise<never>((_, reject) => (late = setTimeout(() => reject(new Error('the check took too long')), Math.max(0, until - Date.now())))),
      ]).finally(() => clearTimeout(late));
      verdict = readCommentVerdict(output);
      tokens = (output as { usage?: { input_tokens?: unknown } } | null)?.usage?.input_tokens;
    } catch {
      await close('error').catch(() => undefined);
      return problem(503, 'unavailable');
    }
    // Numbers only (what the owner tunes and pays by): no player, no game, no text.
    log(JSON.stringify({ comment: COMMENT_MODEL, passed: verdict.passed, flagged: verdict.flags, scores: verdict.scores, tokens: typeof tokens === 'number' ? tokens : null }));
    if (!verdict.passed) return await refused(verdict.flags);

    // 5. Passed: stored and shown.
    const closed = await close('passed');
    if (isRefusal(closed)) return closed.code === 'P0002' || closed.code === '42501' ? problem(403, 'not-allowed') : problem(422, 'fields');
    const at = (closed.body as { created_at?: unknown } | null)?.created_at;
    return json(200, { verdict: 'posted', comment: { id: commentId, body, at: typeof at === 'string' ? at : new Date().toISOString(), ...(attached !== null ? { parent: attached } : {}) } });
  } catch (error) {
    if (error instanceof Unavailable) return problem(503, 'unavailable');
    throw error;
  }
}

async function remove(request: Request, env: Env, deps: Deps, id: string): Promise<Response> {
  const supabase = target(env, deps);
  if (!supabase || !env.PHOTO_CHECK_SECRET) return problem(503, 'not-configured');
  const token = bearer(request);
  if (!token) return problem(401, 'session');
  if (!/^[1-9][0-9]{0,15}$/.test(id)) return problem(404, 'not-found');
  try {
    const caller: Caller | null = await verifyCaller(supabase, token);
    if (!caller) return problem(401, 'session');
    const answer = await rpcAs(supabase, caller, 'delete_comment', { p_secret: env.PHOTO_CHECK_SECRET, p_id: Number(id) });
    if (isRefusal(answer)) return answer.code === 'P0002' ? problem(404, 'not-found') : problem(403, 'not-allowed');
    return json(200, { deleted: Number(id) });
  } catch (error) {
    if (error instanceof Unavailable) return problem(503, 'unavailable');
    throw error;
  }
}
