import { timeoutSignal } from './photosApi';

/**
 * Step 41: the web origin's submissions function (Cloudflare Pages Functions of this project, `apps/api`,
 * docs/submissions.md), reached on the SAME origin: no CORS, nothing new in the CSP (`connect-src 'self'`).
 * Each call carries the player's Supabase access token.
 * - `POST /api/submissions`: a developer's zipped build (the Create chunk's `create/submissions.ts`);
 * - `GET /api/submissions`: the caller's builds and creator games, where each stands;
 * - `DELETE /api/submissions`: the caller's zips go (Delete my data calls it first, with the pictures).
 * In dev (Vite) there is no function: the list says it cannot be reached.
 */
export const SUBMISSIONS_PATH = '/api/submissions';
/** Delete my data waits this long for the zips to go, then goes on (the owner can clean up by prefix). */
export const DELETE_SUBMISSIONS_TIMEOUT_MS = 8000;

/** Deletes the player's uploaded zips from the bucket; true when the function said it did. Never rejects. */
export async function deleteServerSubmissions(token: string, fetchImpl: typeof fetch = (input, init) => fetch(input, init)): Promise<boolean> {
  try {
    const response = await fetchImpl(SUBMISSIONS_PATH, { method: 'DELETE', headers: { authorization: `Bearer ${token}` }, ...timeoutSignal(DELETE_SUBMISSIONS_TIMEOUT_MS) });
    return response.ok;
  } catch {
    return false;
  }
}
