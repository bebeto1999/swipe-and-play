import { CREATOR_MEDIA_PREFIX, REVIEW_PREFIX, STUDIO_GAME_ID_PATTERN, STUDIO_GAME_PREFIX } from '@sap/shared';
import { MOMENTS_PREFIX } from '@sap/shared/moments';
import type { Deps, Env, MediaBucket } from './env';
import { bearer, json, problem } from './http';
import { rpcAs, verifyCaller, type SupabaseTarget } from './supabase';

/**
 * `DELETE /api/games/<game id>` (2026-12-16, a creator deletes one of their own games; the owner asked whether a creator
 * can remove one game): Create's "Your games" calls it with the creator's Supabase session when they confirm Delete.
 *
 * 1. The session is verified by Supabase Auth (401 `session`); the id must be a Studio game's (`u-<12 hex>`, else 404).
 * 2. `delete_my_game` (20261216010000_creator_hide_delete.sql) runs with the caller's OWN token: the database alone
 *    decides that the game is theirs (P0002 for any other: 404 `not-found`) and removes the row and every row that names
 *    it, in one transaction. It answers what the media bucket still holds.
 * 3. Then the files go: every build of the game (`games/<build id>/`: its first build and each update's), its preview
 *    (`creator/<game id>/`), and the media keys it answered, each checked here before it is deleted (a moment's video
 *    or poster under `moments/<player>/`, a zip of the caller's own under `reviews/<caller>/`). Nothing else.
 * The game is gone once step 2 answers, so a bucket that fails in step 3 does not undo it: the answer is still 200,
 * with `files: null` (what is left is unreachable from the app; the owner can clean up by prefix).
 * Answers 200 `{deleted: true, files: n | null}`; `{error}` 401 `session`, 404 `not-found`, 405 `method`, 503
 * `unavailable` (Supabase out of reach: nothing was deleted) or `not-configured`.
 */
export const DELETE_PAGE_SIZE = 1000;
export const DELETE_MAX_PAGES = 10;

/** A moment's video or poster (`moments/<player>/<moment>.<8 hex>.mp4|webp`), as the moments table holds them. */
const MOMENT_KEY = /^moments\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.[0-9a-f]{8}\.(mp4|webp)$/;
/** A review's zip (`reviews/<user>/<sha256>.zip`). */
const ZIP_KEY = /^reviews\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{64}\.zip$/;

/** What `delete_my_game` answered, kept to what may be deleted: build ids, and keys under the two prefixes it may name. */
export function filesToDelete(answer: unknown, game: string, caller: string): { builds: string[]; keys: string[] } {
  const record = typeof answer === 'object' && answer !== null && !Array.isArray(answer) ? (answer as Record<string, unknown>) : {};
  const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []);
  const builds = new Set(strings(record.builds).filter((build) => STUDIO_GAME_ID_PATTERN.test(build)));
  builds.add(game);
  const keys = strings(record.media).filter(
    (key) => (key.startsWith(MOMENTS_PREFIX) && MOMENT_KEY.test(key)) || (key.startsWith(`${REVIEW_PREFIX}${caller}/`) && ZIP_KEY.test(key)),
  );
  return { builds: [...builds].sort(), keys: [...new Set(keys)].sort() };
}

export async function handleGameDelete(request: Request, env: Env, deps: Deps = {}, game = ''): Promise<Response> {
  if (request.method !== 'DELETE') return problem(405, 'method', { allow: 'DELETE' });
  const { MEDIA, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = env;
  if (!MEDIA || !SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) return problem(503, 'not-configured');
  const token = bearer(request);
  if (!token) return problem(401, 'session');
  if (!STUDIO_GAME_ID_PATTERN.test(game)) return problem(404, 'not-found');
  const target: SupabaseTarget = { url: SUPABASE_URL.replace(/\/+$/, ''), key: SUPABASE_PUBLISHABLE_KEY, fetch: deps.fetch ?? ((input, init) => fetch(input, init)) };
  let files: { builds: string[]; keys: string[] };
  try {
    const caller = await verifyCaller(target, token);
    if (!caller) return problem(401, 'session');
    const answer = await rpcAs(target, caller, 'delete_my_game', { p_game: game });
    if ('refused' in answer) return answer.code === '42501' ? problem(401, 'session') : problem(404, 'not-found');
    files = filesToDelete(answer.body, game, caller.id);
  } catch {
    // Supabase out of reach (an older database without delete_my_game too): nothing was deleted.
    return problem(503, 'unavailable');
  }
  try {
    let deleted = 0;
    for (const build of files.builds) deleted += await deleteUnder(MEDIA, `${STUDIO_GAME_PREFIX}${build}/`);
    deleted += await deleteUnder(MEDIA, `${CREATOR_MEDIA_PREFIX}${game}/`);
    if (files.keys.length) {
      await MEDIA.delete(files.keys);
      deleted += files.keys.length;
    }
    return json(200, { deleted: true, files: deleted });
  } catch {
    // The rows are gone already; the files left are reachable from no screen of the app.
    return json(200, { deleted: true, files: null });
  }
}

/** Deletes every object under `prefix`, page by page (each listing starts from the top again), capped. */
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
