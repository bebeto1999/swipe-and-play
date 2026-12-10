import type { SupabaseClient } from '@supabase/supabase-js';
import { PROFILE_TEXT_PATH, isScreenedPhotoPath } from '@sap/shared';
import { parseMyProfile, type PhotoProblem, type PhotoResult, type ProfileSource, type SaveTextProblem, type SaveTextResult } from '../profile/profileData';
import { PHOTO_CHECK_PATH, deleteServerPhoto, timeoutSignal } from './photosApi';
import { cloudError, type CloudUser } from './session';

/**
 * The Instagram-style profile's calls (2026-12-09; `supabase/migrations/20261210050000_profiles_social.sql`):
 * - `my_profile`: the player's own page (with the session the rest of the app uses); a server without it reads as none.
 * - `POST /api/profile` (the web origin's function, `apps/api` `profileText.ts`): the name and the bio through the word list
 *   and the model, with the session's access token.
 * - `POST /api/photos/check` then `set_profile_photo`: the picture screened (16 and over), stored, made the profile photo;
 *   `clear_profile_photo` removes it. Both answer the key they replaced (`was`): that picture then leaves the bucket
 *   (`DELETE /api/photos/<name>`, which keeps it while still in use). A failed delete changes nothing for the player.
 */
export const PROFILE_TEXT_TIMEOUT_MS = 20_000;
export const PHOTO_CHECK_TIMEOUT_MS = 30_000;

export interface SupabaseProfileOptions {
  client: () => Promise<SupabaseClient>;
  ready: () => Promise<CloudUser>;
  fetch?: typeof fetch;
}

/** The profile function's answer, in the app's words. */
export async function readTextAnswer(response: Response): Promise<SaveTextResult> {
  const body = (await response.json().catch(() => null)) as { verdict?: unknown; name?: unknown; bio?: unknown; field?: unknown; message?: unknown; error?: unknown } | null;
  if (response.ok && body?.verdict === 'saved') return { ok: true, name: typeof body.name === 'string' ? body.name : null, bio: typeof body.bio === 'string' ? body.bio : null };
  if (response.ok && body?.verdict === 'refused') {
    return { ok: false, problem: 'refused', ...(body.field === 'name' || body.field === 'bio' ? { field: body.field } : {}), ...(typeof body.message === 'string' ? { message: body.message } : {}) };
  }
  const problems: Record<string, SaveTextProblem> = { limit: 'limit', 'not-allowed': 'not-allowed', fields: 'fields', 'too-big': 'fields', session: 'session' };
  return { ok: false, problem: (typeof body?.error === 'string' && problems[body.error]) || 'unavailable' };
}

/** The photo check's answer, in the app's words. */
export async function readPhotoAnswer(response: Response): Promise<{ ok: true; key: string } | { ok: false; problem: PhotoProblem }> {
  const body = (await response.json().catch(() => null)) as { verdict?: unknown; key?: unknown; error?: unknown } | null;
  if (response.ok && body?.verdict === 'approved' && isScreenedPhotoPath(body.key)) return { ok: true, key: body.key };
  if (response.ok && body?.verdict === 'refused') return { ok: false, problem: 'refused' };
  const problems: Record<string, PhotoProblem> = { limit: 'limit', 'not-allowed': 'not-allowed', 'too-big': 'too-big', 'not-a-picture': 'not-a-picture', session: 'session' };
  return { ok: false, problem: (typeof body?.error === 'string' && problems[body.error]) || 'unavailable' };
}

export function createSupabaseProfile(options: SupabaseProfileOptions): ProfileSource {
  const fetchImpl = options.fetch ?? ((input: RequestInfo | URL, init?: RequestInit) => fetch(input, init));
  const token = async (): Promise<string | null> => {
    await options.ready();
    const client = await options.client();
    const { data } = await client.auth.getSession();
    return data.session?.access_token ?? null;
  };
  // The picture a photo replaced or removed leaves the bucket (never the one just set).
  const dropReplaced = async (answer: unknown, kept: string | null) => {
    const was = (answer as { was?: unknown } | null)?.was;
    if (!isScreenedPhotoPath(was) || was === kept) return;
    const bearer = await token().catch(() => null);
    if (bearer) await deleteServerPhoto(bearer, was, fetchImpl);
  };
  const rpc = async (fn: string, args?: Record<string, unknown>) => {
    await options.ready();
    const client = await options.client();
    const { data, error, status } = await client.rpc(fn, args);
    if (error) throw cloudError(error, status);
    return data as unknown;
  };
  return {
    async mine() {
      try {
        return parseMyProfile(await rpc('my_profile'));
      } catch {
        // An older server (no my_profile) or no connection: the device's profile, as before.
        return null;
      }
    },
    async saveText(name, bio) {
      try {
        const bearer = await token();
        if (!bearer) return { ok: false, problem: 'session' };
        const response = await fetchImpl(PROFILE_TEXT_PATH, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${bearer}` },
          body: JSON.stringify({ name, bio }),
          ...timeoutSignal(PROFILE_TEXT_TIMEOUT_MS),
        });
        return await readTextAnswer(response);
      } catch {
        return { ok: false, problem: 'offline' };
      }
    },
    async setPhoto(picture): Promise<PhotoResult> {
      try {
        const bearer = await token();
        if (!bearer) return { ok: false, problem: 'session' };
        const response = await fetchImpl(PHOTO_CHECK_PATH, {
          method: 'POST',
          headers: { 'content-type': picture.type, authorization: `Bearer ${bearer}` },
          body: picture,
          ...timeoutSignal(PHOTO_CHECK_TIMEOUT_MS),
        });
        const checked = await readPhotoAnswer(response);
        if (!checked.ok) return checked;
        let answer: unknown;
        try {
          answer = await rpc('set_profile_photo', { p_key: checked.key });
        } catch {
          // Screened and stored, but not made the photo (an older server, or the band changed): try again later.
          return { ok: false, problem: 'unavailable' };
        }
        await dropReplaced(answer, checked.key);
        return checked;
      } catch {
        return { ok: false, problem: 'offline' };
      }
    },
    async clearPhoto() {
      try {
        const answer = await rpc('clear_profile_photo');
        await dropReplaced(answer, null);
        return true;
      } catch {
        return false;
      }
    },
  };
}
