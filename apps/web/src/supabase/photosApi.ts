/**
 * Step 37: the web origin's own server functions for a creator's pictures (Cloudflare Pages Functions of
 * this project, `apps/api`, docs/deploy.md "The server function"), reached on the SAME origin: no CORS,
 * nothing new in the CSP (`connect-src 'self'`). Each call carries the player's Supabase access token.
 * - `POST /api/photos/check`: the picture is screened; approved, it is stored in the media bucket at
 *   `photos/<user>/<sha256>.<ext>` (the Create chunk's `create/photoCheck.ts` calls it).
 * - `DELETE /api/photos`: the player's stored pictures go (Delete my data calls it first).
 * In dev (Vite) there is no function: the check answers 404 and the picture stays on the device.
 */
export const PHOTO_CHECK_PATH = '/api/photos/check';
export const PHOTOS_PATH = '/api/photos';
/** Delete my data waits this long for the pictures to go, then goes on (the owner can clean up by prefix). */
export const DELETE_PHOTOS_TIMEOUT_MS = 8000;

/** `{signal}` that aborts after `ms`, where the browser has `AbortSignal.timeout` (else no signal). */
export const timeoutSignal = (ms: number): { signal?: AbortSignal } => (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function' ? { signal: AbortSignal.timeout(ms) } : {});

/** Deletes the player's checked pictures from the bucket; true when the function said it did. Never rejects. */
export async function deleteServerPhotos(token: string, fetchImpl: typeof fetch = (input, init) => fetch(input, init)): Promise<boolean> {
  try {
    const response = await fetchImpl(PHOTOS_PATH, { method: 'DELETE', headers: { authorization: `Bearer ${token}` }, ...timeoutSignal(DELETE_PHOTOS_TIMEOUT_MS) });
    return response.ok;
  } catch {
    return false;
  }
}
