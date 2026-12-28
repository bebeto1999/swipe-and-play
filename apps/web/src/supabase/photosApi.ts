import { screenedPhotoParts } from '@sap/shared';

/**
 * Step 37: the web origin's own server functions for a creator's pictures (Cloudflare Pages Functions of
 * this project, `apps/api`, docs/deploy.md "The server function"), reached on the SAME origin: no CORS,
 * nothing new in the CSP (`connect-src 'self'`). Each call carries the player's Supabase access token.
 * - `POST /api/photos/check`: the picture is screened; approved, it is stored in the media bucket at
 *   `photos/<user>/<sha256>.<ext>` (the Create chunk's `create/photoCheck.ts` calls it).
 * - `DELETE /api/photos`: the player's stored pictures go (Delete my data calls it first).
 * - `DELETE /api/photos/<sha256>.<ext>` (2026-12-09): one of them goes, a profile photo removed or replaced (the function
 *   keeps it while it is still in use).
 * In dev (Vite) there is no function: the check answers 404 and the picture stays on the device.
 */
export const PHOTO_CHECK_PATH = '/api/photos/check';
export const PHOTOS_PATH = '/api/photos';
/** How long one picture's deletion may take (a profile photo replaced). */
export const DELETE_PHOTO_TIMEOUT_MS = 8000;
/**
 * How long Delete my data waits for each of its three calls (the pictures, the zips, the games): a creator's files are many.
 * Past it the deletion says it did not work, and nothing else is deleted.
 */
export const DELETE_MY_FILES_TIMEOUT_MS = 30_000;

/** `{signal}` that aborts after `ms`, where the browser has `AbortSignal.timeout` (else no signal). */
export const timeoutSignal = (ms: number): { signal?: AbortSignal } => (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? { signal: AbortSignal.timeout(ms) } : {});

/** Deletes the player's checked pictures, stories and moments from the bucket; true when the function said it did. Never rejects. */
export async function deleteServerPhotos(token: string, fetchImpl: typeof fetch = (input, init) => fetch(input, init)): Promise<boolean> {
  try {
    const response = await fetchImpl(PHOTOS_PATH, { method: 'DELETE', headers: { authorization: `Bearer ${token}` }, ...timeoutSignal(DELETE_MY_FILES_TIMEOUT_MS) });
    return response.ok;
  } catch {
    return false;
  }
}

/** 2026-12-09: the one-picture path of a checked picture's key (`/api/photos/<sha256>.<ext>`), or null for anything else. */
export function photoDeletePath(key: unknown): string | null {
  const parts = screenedPhotoParts(key);
  return parts ? `${PHOTOS_PATH}/${parts.sha256}.${parts.type === 'image/png' ? 'png' : 'webp'}` : null;
}

/** 2026-12-09: deletes ONE of the player's checked pictures from the bucket; true when the function said it did. Never rejects. */
export async function deleteServerPhoto(token: string, key: string, fetchImpl: typeof fetch = (input, init) => fetch(input, init)): Promise<boolean> {
  const path = photoDeletePath(key);
  if (!path) return false;
  try {
    const response = await fetchImpl(path, { method: 'DELETE', headers: { authorization: `Bearer ${token}` }, ...timeoutSignal(DELETE_PHOTO_TIMEOUT_MS) });
    return response.ok;
  } catch {
    return false;
  }
}
