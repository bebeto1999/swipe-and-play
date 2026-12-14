import { REVIEW_FORM_OVERHEAD_BYTES, REVIEW_MAX_BYTES, REVIEW_PREFIX, REVIEW_REPLACES_FIELD, STUDIO_GAME_ID_PATTERN, STUDIO_GAME_PREFIX, SUBMISSION_ZIP_LIMITS, inspectZip, reviewKey, studioGameId } from '@sap/shared';
import type { Deps, Env } from './env';
import { bearer, json, problem } from './http';
import { sha256Hex } from './image';
import { Unavailable, closeReview, myReviews, openReview, readProfile, verifyCaller, type Caller, type SupabaseTarget } from './supabase';

/**
 * `/api/reviews` (the merge, step 7; docs/merge-mminer.md "Step 7, the review runs on the owner's server"): a game made in
 * mMiner Studio goes to the automated review on the web origin (Cloudflare Pages Functions of the `swipeandplay` project).
 * Every call carries the player's Supabase session as `Authorization: Bearer <access token>`. The names are
 * `@sap/shared` reviews.ts's.
 *
 * `POST` (multipart/form-data: `build` = the zip the studio's Swipe And Play export makes, `rules=yes`, and for an update
 * of a game already in the feed `replaces=<its game id>`; game updates, 2026-12-14):
 * 1. the session is verified by Supabase Auth; the caller must be a signed-in ACCOUNT (an anonymous session is refused:
 *    uploads are up to 15 MB) whose own profile says 13 to 15 or 16 and over, not deleted;
 * 2. the fields and the zip (`inspectZip`: a zip, at most `REVIEW_MAX_BYTES`, the checker's limits, no path that climbs
 *    out, an index.html) are checked BEFORE anything is recorded; the review job checks everything else on the owner's
 *    server (the build rebuilt byte for byte, the words, the pictures, the age rule);
 * 3. `open_review` (the caller's token and the service secret) checks again and enforces the daily limit
 *    (`REVIEWS_PER_DAY`) before the zip is stored; the same zip again answers its review (stored once);
 * 4. the zip goes to the media bucket at `reviews/<user>/<sha256>.zip` (never served by the app, no client key), then
 *    `close_review` puts it in the queue.
 * Answers 202 `{review: {id, status, reused}}` (queued, or where the same zip's review stands); `{error}` 401 `session`,
 * 403 `not-allowed`, 405 `method`, 413 `too-big`, 422 `fields` (with `fields`, the names) or `zip` (with `problem`, an
 * `inspectZip` code), 429 `limit`, 503 `unavailable` or `not-configured`. An update the named game cannot take is 409, and
 * NEVER opened as a new game instead: `update-gone` (no such game of this account: the Studio offers to publish it as a
 * new game), `update-held` (the game is not in the feed right now) or `update-same` (this exact build was that game's
 * before a newer one replaced it). When it passes the review, the game's row is updated (same id, likes, comments and
 * best scores; 20261214010000_game_updates.sql).
 *
 * `GET`: the caller's reviews (`my_reviews`: id, title, status, reasons, game, created_at, replaces; newest first), any
 * signed-in player. 200 `{reviews: [...]}`.
 *
 * `DELETE`: the caller's zips under `reviews/<user>/` and its published studio games' files: every published review's own
 * build under `games/<its build id>/` (an updated game plays its latest update's build, and earlier ones may still be
 * there) and `games/<game id>/` (Delete my data calls it first; `delete_my_data` then removes the rows). 200 `{deleted}`.
 */
export const REVIEW_CACHE_CONTROL = 'private, no-store';
export const DELETE_PAGE_SIZE = 1000;
export const DELETE_MAX_PAGES = 10;

const target = (env: Env, deps: Deps): SupabaseTarget | null =>
  env.SUPABASE_URL && env.SUPABASE_PUBLISHABLE_KEY ? { url: env.SUPABASE_URL.replace(/\/+$/, ''), key: env.SUPABASE_PUBLISHABLE_KEY, fetch: deps.fetch ?? ((input, init) => fetch(input, init)) } : null;

export async function handleReviews(request: Request, env: Env, deps: Deps = {}): Promise<Response> {
  if (request.method === 'POST') return upload(request, env, deps);
  if (request.method === 'GET') return list(request, env, deps);
  if (request.method === 'DELETE') return remove(request, env, deps);
  return problem(405, 'method', { allow: 'GET, POST, DELETE' });
}

/** The verified caller, or the answer that refuses it. */
async function callerOf(request: Request, supabase: SupabaseTarget): Promise<Caller | Response> {
  const token = bearer(request);
  if (!token) return problem(401, 'session');
  const caller = await verifyCaller(supabase, token);
  return caller ?? problem(401, 'session');
}

const yes = (value: FormDataEntryValue | null): boolean => value === 'yes' || value === 'true' || value === 'on';

async function upload(request: Request, env: Env, deps: Deps): Promise<Response> {
  const supabase = target(env, deps);
  if (!supabase || !env.MEDIA || !env.PHOTO_CHECK_SECRET) return problem(503, 'not-configured');
  const { MEDIA, PHOTO_CHECK_SECRET: secret } = env;
  if (!bearer(request)) return problem(401, 'session');
  const declared = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(declared) && declared > REVIEW_MAX_BYTES + REVIEW_FORM_OVERHEAD_BYTES) return problem(413, 'too-big');
  try {
    // 1. Who: a signed-in account of 13 and over (the body is read only after this).
    const caller = await callerOf(request, supabase);
    if (caller instanceof Response) return caller;
    if (caller.anonymous) return problem(403, 'not-allowed');
    const profile = await readProfile(supabase, caller);
    if (!profile || profile.deleted || (profile.band !== 'adult' && profile.band !== 'teen')) return problem(403, 'not-allowed');

    // 2. The fields and the zip, before anything is recorded.
    let form: FormData;
    try {
      form = await request.formData();
    } catch {
      return json(422, { error: 'fields', fields: ['build'] });
    }
    const issues: string[] = [];
    if (!yes(form.get('rules'))) issues.push('rules');
    const file = form.get('build');
    if (!file || typeof file === 'string') issues.push('build');
    // Game updates (2026-12-14): the game this build updates, when the Studio names one (open_review checks it is the caller's and live).
    const named = form.get(REVIEW_REPLACES_FIELD);
    const replaces = typeof named === 'string' && named !== '' ? named : null;
    if (named !== null && (replaces === null || !STUDIO_GAME_ID_PATTERN.test(replaces))) issues.push(REVIEW_REPLACES_FIELD);
    if (issues.length || !file || typeof file === 'string') return json(422, { error: 'fields', fields: issues });
    if (file.size > REVIEW_MAX_BYTES) return problem(413, 'too-big');
    const bytes = new Uint8Array(await file.arrayBuffer());
    const zip = inspectZip(bytes, SUBMISSION_ZIP_LIMITS, REVIEW_MAX_BYTES);
    if (!zip.ok) return zip.problem === 'too-big' ? problem(413, 'too-big') : json(422, { error: 'zip', problem: zip.problem });

    // 3. Recorded (the daily limit) before it is stored.
    const sha256 = await sha256Hex(bytes);
    const key = reviewKey(caller.id, sha256);
    const opened = await openReview(supabase, caller, secret, { sha256, bytes: bytes.length, ...(replaces ? { replaces } : {}) });
    if ('refused' in opened) {
      // An update its game cannot take is said so, never sent as a new game instead.
      if (opened.refused === 'update') return opened.why === 'not-ready' ? problem(503, 'unavailable') : problem(409, opened.why === 'older' ? 'update-same' : `update-${opened.why}`);
      return opened.refused === 'limit' ? problem(429, 'limit') : opened.refused === 'fields' ? json(422, { error: 'fields', fields: [] }) : problem(403, 'not-allowed');
    }
    if (opened.key !== key) throw new Unavailable('open_review named another key');
    if (opened.reused && opened.status !== 'uploading') return json(202, { review: { id: opened.id, status: opened.status, reused: true } });

    // 4. Stored, then queued (a store that fails drops the review: nothing half-made stays).
    try {
      await MEDIA.put(key, bytes, { httpMetadata: { contentType: 'application/zip', cacheControl: REVIEW_CACHE_CONTROL, contentDisposition: 'attachment' }, customMetadata: { sha256 }, sha256 });
    } catch {
      await closeReview(supabase, caller, secret, opened.id, false).catch(() => undefined);
      return problem(503, 'unavailable');
    }
    const closed = await closeReview(supabase, caller, secret, opened.id, true);
    if ('refused' in closed) return problem(503, 'unavailable');
    return json(202, { review: { id: opened.id, status: closed.status, reused: opened.reused } });
  } catch (error) {
    if (error instanceof Unavailable) return problem(503, 'unavailable');
    throw error;
  }
}

async function list(request: Request, env: Env, deps: Deps): Promise<Response> {
  const supabase = target(env, deps);
  if (!supabase) return problem(503, 'not-configured');
  try {
    const caller = await callerOf(request, supabase);
    if (caller instanceof Response) return caller;
    const rows = await myReviews(supabase, caller);
    if ('refused' in rows) return problem(401, 'session');
    return json(200, { reviews: rows });
  } catch (error) {
    if (error instanceof Unavailable) return problem(503, 'unavailable');
    throw error;
  }
}

async function remove(request: Request, env: Env, deps: Deps): Promise<Response> {
  const supabase = target(env, deps);
  if (!supabase || !env.MEDIA) return problem(503, 'not-configured');
  const { MEDIA } = env;
  try {
    const caller = await callerOf(request, supabase);
    if (caller instanceof Response) return caller;
    // Each page is deleted before the next listing (which starts from the top again); capped.
    const deletePrefix = async (prefix: string): Promise<number> => {
      let count = 0;
      for (let round = 0; round < DELETE_MAX_PAGES; round += 1) {
        const page = await MEDIA.list({ prefix, limit: DELETE_PAGE_SIZE });
        const keys = page.objects.map((object) => object.key).filter((key) => key.startsWith(prefix));
        if (keys.length) await MEDIA.delete(keys);
        count += keys.length;
        if (!page.truncated || keys.length === 0) break;
      }
      return count;
    };
    let deleted = await deletePrefix(`${REVIEW_PREFIX}${caller.id}/`);
    // The caller's published studio games' files too (delete_my_data then removes their rows), so no build of theirs
    // stays reachable by its URL: every published review's own build (games/<its build id>/: an updated game plays its
    // latest update's, 2026-12-14) and the game's own folder.
    const rows = await myReviews(supabase, caller);
    if ('refused' in rows) return problem(401, 'session');
    const builds = new Set<string>();
    for (const row of rows) {
      if (row.status !== 'published') continue;
      if (typeof row.game === 'string' && STUDIO_GAME_ID_PATTERN.test(row.game)) builds.add(row.game);
      try {
        builds.add(studioGameId(row.id));
      } catch {
        // Not a review id as the database makes them: nothing was stored under it.
      }
    }
    for (const build of builds) deleted += await deletePrefix(`${STUDIO_GAME_PREFIX}${build}/`);
    return json(200, { deleted });
  } catch {
    return problem(503, 'unavailable');
  }
}
