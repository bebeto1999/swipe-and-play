import { SCREENED_PHOTO_PREFIX } from '@sap/shared';
import type { Deps, Env } from './env';
import { bearer, json, problem } from './http';
import { verifyCaller, type SupabaseTarget } from './supabase';

/**
 * `DELETE /api/photos` (step 37): every checked picture of the calling player goes from the R2 bucket
 * (`photos/<user>/`, nothing else). Any signed-in player, whatever its band (Delete my data clears the
 * band): the app calls it right before `delete_my_data()`, which deletes the screenings' rows.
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
    const prefix = `${SCREENED_PHOTO_PREFIX}${caller.id}/`;
    // Each page is deleted before the next listing, which therefore starts from the top again (no cursor
    // into a listing that changed under it); capped so a runaway listing cannot loop for ever.
    let deleted = 0;
    for (let round = 0; round < DELETE_MAX_PAGES; round += 1) {
      const page = await MEDIA.list({ prefix, limit: DELETE_PAGE_SIZE });
      const keys = page.objects.map((object) => object.key).filter((key) => key.startsWith(prefix));
      if (keys.length) await MEDIA.delete(keys);
      deleted += keys.length;
      if (!page.truncated || keys.length === 0) break;
    }
    return json(200, { deleted });
  } catch {
    // Supabase out of reach (`Unavailable`) or the bucket failing: nothing is promised, try again later.
    return problem(503, 'unavailable');
  }
}
