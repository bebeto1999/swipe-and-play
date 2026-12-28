import { DELETE_MY_FILES_TIMEOUT_MS, timeoutSignal } from './photosApi';

/**
 * The web origin's reviews function (`apps/api/src/reviews.ts`), reached on the SAME origin with the player's Supabase access
 * token. The studio sends games to it and lists them; the app only calls its `DELETE` (2026-12-28: it never did, so a
 * creator's published games stayed online after Delete my data): everything under `reviews/<user>/` (the zips sent, and the
 * pieces of previews, moments and stories on their way) and the public files of every game the player published
 * (`games/<build id>/`, what `/u/<id>/` serves). Asked before `delete_my_data()`: the reviews' rows say which games these are.
 */
export const REVIEWS_PATH = '/api/reviews';

/** Deletes the player's published games and what they sent for review from the bucket; true when the function said it did. Never rejects. */
export async function deleteServerReviews(token: string, fetchImpl: typeof fetch = (input, init) => fetch(input, init)): Promise<boolean> {
  try {
    const response = await fetchImpl(REVIEWS_PATH, { method: 'DELETE', headers: { authorization: `Bearer ${token}` }, ...timeoutSignal(DELETE_MY_FILES_TIMEOUT_MS) });
    return response.ok;
  } catch {
    return false;
  }
}
