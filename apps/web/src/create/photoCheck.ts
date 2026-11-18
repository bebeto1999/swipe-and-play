import { screenedPhotoParts, type PhotoType } from '@sap/shared';
import { appCloud } from '../supabase/cloud';
import { PHOTO_CHECK_PATH, timeoutSignal } from '../supabase/photosApi';

/**
 * Step 37 (`engpimg`): the photo tool's check before a picture can be shared. "Use this picture" (after the
 * consent box) sends the encoded picture to the web origin's own function, `POST /api/photos/check`
 * (`apps/api`), with the player's Supabase access token; the function screens it with a Workers AI model
 * and, approved, stores it in the media bucket. The answer:
 * - `approved`: the picture's key, `photos/<user>/<sha256>.<ext>` (checked here: its shape, its type, and
 *   its hash against the bytes sent), which the draft names in place of the local `photo:` path, so
 *   Publish can send the game (`submit_game` checks the approval again);
 * - `refused`: one calm line in the sheet, never the reason;
 * - `unavailable`: offline, no session, a server or model failure, the daily limit: the picture is placed
 *   on this device only, exactly as in step 36 (`held`).
 */
export type PhotoCheckResult = { verdict: 'approved'; key: string } | { verdict: 'refused' } | { verdict: 'unavailable'; why: string };

export interface PhotoToCheck {
  type: PhotoType;
  /** The PNG or WebP data URL the photo tool encoded. */
  data: string;
}

export type PhotoCheck = (picture: PhotoToCheck) => Promise<PhotoCheckResult>;

/** The check gives up after this long (the model takes a few seconds). */
export const PHOTO_CHECK_TIMEOUT_MS = 30_000;

export interface PhotoCheckOptions {
  /** The player's current access token, or null (no session). */
  token: () => Promise<string | null>;
  fetch?: typeof fetch;
  endpoint?: string;
  timeoutMs?: number;
}

/** The bytes of a base64 data URL (null when it is not one). */
export function dataUrlBytes(data: string): Uint8Array | null {
  const comma = data.indexOf(',');
  if (!data.startsWith('data:') || comma < 0 || !data.slice(0, comma).endsWith(';base64')) return null;
  try {
    const text = atob(data.slice(comma + 1));
    const bytes = new Uint8Array(text.length);
    for (let i = 0; i < text.length; i += 1) bytes[i] = text.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

async function sha256Hex(bytes: Uint8Array): Promise<string | null> {
  // `crypto.subtle` is missing on plain http (a LAN address): the shape check then has to do.
  if (typeof crypto === 'undefined' || !crypto.subtle) return null;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

const unavailable = (why: string): PhotoCheckResult => ({ verdict: 'unavailable', why });

/** The check, on the given token and network. Never rejects. */
export function createPhotoCheck(options: PhotoCheckOptions): PhotoCheck {
  const fetchImpl = options.fetch ?? ((input, init) => fetch(input, init));
  return async (picture) => {
    const bytes = dataUrlBytes(picture.data);
    if (!bytes) return unavailable('not a data URL');
    let token: string | null;
    try {
      token = await options.token();
    } catch {
      token = null;
    }
    if (!token) return unavailable('no session');
    let response: Response;
    try {
      response = await fetchImpl(options.endpoint ?? PHOTO_CHECK_PATH, {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': picture.type },
        body: bytes as Uint8Array<ArrayBuffer>,
        credentials: 'omit',
        ...timeoutSignal(options.timeoutMs ?? PHOTO_CHECK_TIMEOUT_MS),
      });
    } catch {
      return unavailable('offline');
    }
    if (!response.ok) return unavailable(`HTTP ${response.status}`);
    const answer = (await response.json().catch(() => null)) as { verdict?: unknown; key?: unknown } | null;
    if (answer?.verdict === 'refused') return { verdict: 'refused' };
    if (answer?.verdict !== 'approved') return unavailable('an unexpected answer');
    const parts = screenedPhotoParts(answer.key);
    if (!parts || parts.type !== picture.type) return unavailable('an unexpected key');
    const sha = await sha256Hex(bytes).catch(() => null);
    if (sha !== null && sha !== parts.sha256) return unavailable('a key for other bytes');
    return { verdict: 'approved', key: String(answer.key) };
  };
}

declare global {
  interface Window {
    /** Dev builds only (the e2e): a stand-in access token, so the photo tool calls the (routed) check without Supabase. */
    __sapPhotoCheckToken?: string;
  }
}

/**
 * The app's check: with Supabase configured, the cloud session's access token; in a dev build, the e2e's
 * stand-in token (`window.__sapPhotoCheckToken`, read under `import.meta.env.DEV` only); else null (the
 * unit tests, the design lint, a build without Supabase: pictures stay on the device, as in step 36).
 */
export function appPhotoCheck(): PhotoCheck | null {
  const cloud = appCloud();
  if (cloud) {
    return createPhotoCheck({
      token: async () => {
        await cloud.session.ready();
        const client = await cloud.client();
        const { data } = await client.auth.getSession();
        return data.session?.access_token ?? null;
      },
    });
  }
  if (import.meta.env.DEV && typeof window !== 'undefined' && typeof window.__sapPhotoCheckToken === 'string') {
    const stand = window.__sapPhotoCheckToken;
    return createPhotoCheck({ token: async () => stand });
  }
  return null;
}
