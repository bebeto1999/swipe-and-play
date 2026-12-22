/**
 * Part 5b: where a sent preview stands, for the Publish panel (GET /api/reviews/<review id>/preview,
 * apps/api/src/previews.ts): being checked, waiting to be checked (the checks were busy or out of their daily allowance:
 * tried again later, for up to 2 days), live on the card, or not used with the calm reason why. The game is never
 * held up by its preview: a preview that is not used leaves the game live with its usual card.
 */
import { t } from '@sap/shared/i18n';
import { PREVIEW_STATUSES, previewRefusalText, previewUploadPath, type PreviewStatus } from '@sap/shared/preview';

export interface PreviewState {
  status: PreviewStatus;
  reason: string | null;
}

/** How often the panel looks again while the preview is waiting or being made. */
export const PREVIEW_POLL_MS = 15_000;

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

/** The review's preview now; null when it has none (or none could be read: the panel then shows nothing). */
export async function readPreview(reviewId: string, token: string, opts: { fetch?: Fetch } = {}): Promise<PreviewState | null> {
  try {
    const res = await (opts.fetch ?? ((input, init) => fetch(input, init)))(previewUploadPath(reviewId), { headers: { Authorization: `Bearer ${token}` } });
    if (!res.ok) return null;
    const body = (await res.json()) as { preview?: { status?: unknown; reason?: unknown } | null };
    const status = body.preview?.status;
    if (typeof status !== 'string' || !(PREVIEW_STATUSES as readonly string[]).includes(status)) return null;
    return { status: status as PreviewStatus, reason: typeof body.preview?.reason === 'string' ? body.preview.reason : null };
  } catch {
    return null;
  }
}

/** Queued, being made or waiting for its next try: the panel keeps looking. */
export const previewPending = (state: PreviewState | null): boolean => state?.status === 'queued' || state?.status === 'making' || state?.status === 'waiting';

/** A preview waiting for its next try: the checks were busy (@sap/shared PREVIEW_RETRY: for up to 48 hours). */
export const PREVIEW_WAITING_TEXT = t('Waiting to be checked. Our checks are busy, so it will be tried again later. Your game is live and does not wait for it.');

/** The panel's line for it. */
export function previewLine(state: PreviewState): { tone: 'ok' | 'warn' | 'bad'; text: string } {
  if (state.status === 'ready') return { tone: 'ok', text: t('Your preview is live on your game’s card.') };
  if (state.status === 'waiting') return { tone: 'warn', text: PREVIEW_WAITING_TEXT };
  if (previewPending(state)) return { tone: 'warn', text: t('Checking your preview… It shows on your card once it passes. Your game does not wait for it.') };
  return { tone: 'bad', text: previewRefusalText(state.reason) };
}
