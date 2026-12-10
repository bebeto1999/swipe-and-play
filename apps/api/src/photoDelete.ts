import { CREATOR_MEDIA_PREFIX, SCREENED_PHOTO_PREFIX, isScreenedPhotoPath } from '@sap/shared';
import { MOMENTS_PREFIX } from '@sap/shared/moments';
import { TEASERS_PREFIX } from '@sap/shared/teasers';
import type { Deps, Env, MediaBucket } from './env';
import { bearer, json, problem } from './http';
import { rpcAs, verifyCaller, type Caller, type SupabaseTarget } from './supabase';

/**
 * `DELETE /api/photos` (step 37): every checked picture of the calling player goes from the R2 bucket
 * (`photos/<user>/`, nothing else). Any signed-in player, whatever its band (Delete my data clears the
 * band): the app calls it right before `delete_my_data()`, which deletes the screenings' rows. v1.2 step 1:
 * also the posters and clips of the caller's own creator games (`creator/<game id>/`, the games
 * `my_games()` lists for the caller's token: a poster may show the creator's picture), before
 * `delete_my_data()` deletes the games. Part 6: also the caller's made moments (`moments/<user>/`, the videos and
 * posters with their face and voice), before `delete_my_data()` deletes their rows. Part 2 of home-b-and-teasers: also
 * the caller's made teasers (`teasers/<user>/`), the same way.
 * Answers 200 `{deleted: n}`; 401 `session`, 405 `method`, 503 `unavailable` or `not-configured`.
 */
export const DELETE_PAGE_SIZE = 1000;
/** 50 pages: far more than a player can have (20 checks a day). */
export const DELETE_MAX_PAGES = 50;

export async function handlePhotoDelete(request: Request, env: Env, deps: Deps = {}): Promise<Response> {
  if (request.method !== 'DELETE') return problem(405, 'method', { allow: 'DELETE' });
  const { MEDIA, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = env;
  if (!MEDIA || !SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) return problem(503, 'not-configured');
  const token = bearer(request);
  if (!token) return problem(401, 'session');
  const target: SupabaseTarget = { url: SUPABASE_URL.replace(/\/+$/, ''), key: SUPABASE_PUBLISHABLE_KEY, fetch: deps.fetch ?? ((input, init) => fetch(input, init)) };
  try {
    const caller = await verifyCaller(target, token);
    if (!caller) return problem(401, 'session');
    let deleted = await deleteUnder(MEDIA, `${SCREENED_PHOTO_PREFIX}${caller.id}/`);
    // v1.2 step 1: the caller's own creator games' posters and clips.
    for (const game of await ownGames(target, caller)) deleted += await deleteUnder(MEDIA, `${CREATOR_MEDIA_PREFIX}${game}/`);
    // Part 6: the caller's moments (their sealed pieces are under reviews/<user>/, which DELETE /api/reviews empties).
    deleted += await deleteUnder(MEDIA, `${MOMENTS_PREFIX}${caller.id}/`);
    // Part 2 (teasers): the caller's teasers (their sealed pieces too are under reviews/<user>/).
    deleted += await deleteUnder(MEDIA, `${TEASERS_PREFIX}${caller.id}/`);
    return json(200, { deleted });
  } catch {
    // Supabase out of reach (`Unavailable`) or the bucket failing: nothing is promised, try again later.
    return problem(503, 'unavailable');
  }
}

/**
 * `DELETE /api/photos/<sha256>.<webp|png>` (2026-12-09, the Instagram-style profile): ONE picture of the caller's
 * (`photos/<caller>/<name>`, never another player's: the caller's id makes the key) leaves the bucket, once the database
 * says it is not in use (`photo_in_use`: not the caller's profile photo, not in one of its games). The app calls it with
 * the key `clear_profile_photo` or `set_profile_photo` answered as replaced (`was`).
 * Answers 200 `{deleted: 0 | 1}`; 400 `key`, 401 `session`, 405 `method`, 409 `in-use`, 503 `unavailable` or
 * `not-configured`.
 */
export async function handlePhotoDeleteOne(request: Request, env: Env, deps: Deps = {}, name: string): Promise<Response> {
  if (request.method !== 'DELETE') return problem(405, 'method', { allow: 'DELETE' });
  const { MEDIA, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = env;
  if (!MEDIA || !SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) return problem(503, 'not-configured');
  const token = bearer(request);
  if (!token) return problem(401, 'session');
  const target: SupabaseTarget = { url: SUPABASE_URL.replace(/\/+$/, ''), key: SUPABASE_PUBLISHABLE_KEY, fetch: deps.fetch ?? ((input, init) => fetch(input, init)) };
  try {
    const caller = await verifyCaller(target, token);
    if (!caller) return problem(401, 'session');
    const key = `${SCREENED_PHOTO_PREFIX}${caller.id}/${name}`;
    if (!isScreenedPhotoPath(key)) return problem(400, 'key');
    const used = await rpcAs(target, caller, 'photo_in_use', { p_key: key });
    if ('refused' in used) return used.code === '42501' ? problem(401, 'session') : problem(400, 'key');
    // Anything but a plain false keeps the picture.
    if (used.body !== false) return problem(409, 'in-use');
    const there = await MEDIA.head(key);
    if (there) await MEDIA.delete(key);
    return json(200, { deleted: there ? 1 : 0 });
  } catch {
    // Supabase out of reach (an older database without photo_in_use too) or the bucket failing: the picture stays.
    return problem(503, 'unavailable');
  }
}

/**
 * Deletes every object under `prefix`. Each page is deleted before the next listing, which therefore starts
 * from the top again (no cursor into a listing that changed under it); capped so a runaway listing cannot
 * loop for ever.
 */
async function deleteUnder(media: MediaBucket, prefix: string): Promise<number> {
  let deleted = 0;
  for (let round = 0; round < DELETE_MAX_PAGES; round += 1) {
    const page = await media.list({ prefix, limit: DELETE_PAGE_SIZE });
    const keys = page.objects.map((object) => object.key).filter((key) => key.startsWith(prefix));
    if (keys.length) await media.delete(keys);
    deleted += keys.length;
    if (!page.truncated || keys.length === 0) break;
  }
  return deleted;
}

/** v1.2 step 1: the ids of the caller's own creator games (`my_games()` with its own token); none when it cannot read them. */
async function ownGames(target: SupabaseTarget, caller: Caller): Promise<string[]> {
  const answer = await rpcAs(target, caller, 'my_games', {});
  if ('refused' in answer || !Array.isArray(answer.body)) return [];
  return answer.body.flatMap((row: unknown) => {
    const id = (row as { id?: unknown } | null)?.id;
    return typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9_.:-]{0,63}$/.test(id) ? [id] : [];
  });
}
