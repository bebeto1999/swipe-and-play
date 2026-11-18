/**
 * The way back from Google (step 24). Sign-in leaves the app for Google and comes back to
 * `authRedirectUrl(origin)`: the app's own root on the origin it runs on (`http://localhost:5173/` in
 * dev, `https://swipeandplay.pages.dev/` live; both are on the Supabase project's Redirect URLs,
 * `docs/deploy.md`). Supabase adds what happened to that URL: a one-time `code` (the PKCE flow, the
 * client's `flowType`), or tokens in the hash (the implicit flow, accepted too), or an error
 * (`error`, `error_code`, `error_description`, in the query and repeated in the hash).
 *
 * `main.tsx` reads it BEFORE the first render (`readAuthReturn`) and puts the page back where the
 * player was (`returnUrl`: the address kept when they left, else the same address without the
 * sign-in parameters), so every screen and deep link (`/?g=<id>`, `/?profile=1`) opens as usual and
 * no secret stays in the address bar or the history. The account code then finishes the sign-in.
 */

/** The parameters Supabase may add on the way back (query or hash). */
export const AUTH_RETURN_PARAMS = ['code', 'sb_flow_id', 'error', 'error_code', 'error_description', 'access_token', 'refresh_token', 'expires_in', 'expires_at', 'token_type', 'type', 'provider_token', 'provider_refresh_token'] as const;

/** Supabase's error code when the Google identity already belongs to another user (another device's account). */
export const IDENTITY_TAKEN = 'identity_already_exists';

export type AuthReturn =
  | { kind: 'code'; code: string }
  | { kind: 'tokens'; accessToken: string; refreshToken: string }
  | { kind: 'error'; error: string; code: string; description: string };

/** Where Google sends the player back: the app's root on this origin. */
export const authRedirectUrl = (origin: string): string => `${origin.replace(/\/+$/, '')}/`;

function paramsOf(href: string): Map<string, string> {
  const out = new Map<string, string>();
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return out;
  }
  if (url.hash.length > 1) {
    try {
      new URLSearchParams(url.hash.slice(1)).forEach((value, key) => out.set(key, value));
    } catch {
      // A hash that is not a query string: nothing of ours.
    }
  }
  // The query wins over the hash (Supabase repeats an error in both).
  url.searchParams.forEach((value, key) => out.set(key, value));
  return out;
}

/** What came back from the sign-in, or null when the address carries none of it. */
export function readAuthReturn(href: string): AuthReturn | null {
  const params = paramsOf(href);
  const error = params.get('error') ?? '';
  const code = params.get('error_code') ?? '';
  const description = params.get('error_description') ?? '';
  if (error || code || description) return { kind: 'error', error: error || 'unknown', code, description };
  const authCode = params.get('code');
  if (authCode) return { kind: 'code', code: authCode };
  const accessToken = params.get('access_token');
  const refreshToken = params.get('refresh_token');
  if (accessToken && refreshToken) return { kind: 'tokens', accessToken, refreshToken };
  return null;
}

/** The Google identity is another account's already (the player signed up on another device). */
export const identityTaken = (ret: AuthReturn): boolean => ret.kind === 'error' && (ret.code === IDENTITY_TAKEN || /already linked/i.test(ret.description));

/** The player said no at Google (or closed its page). */
export const signInCancelled = (ret: AuthReturn): boolean => ret.kind === 'error' && ret.error === 'access_denied';

/**
 * The address to show once the return is read: `back` (where the player was, kept on the device when
 * they left, a same-origin path) when it is one, else `href` without the sign-in parameters and with
 * no hash of ours. Never throws.
 */
export function returnUrl(href: string, back?: string | null): string {
  let url: URL;
  try {
    url = new URL(href);
  } catch {
    return href;
  }
  if (back && back.startsWith('/') && !back.startsWith('//')) {
    try {
      const target = new URL(back, url.origin);
      if (target.origin === url.origin) return `${target.pathname}${target.search}`;
    } catch {
      // Not a path: fall through to the cleaned address.
    }
  }
  for (const name of AUTH_RETURN_PARAMS) url.searchParams.delete(name);
  const hash = url.hash.length > 1 ? new URLSearchParams(url.hash.slice(1)) : null;
  const ours = hash ? AUTH_RETURN_PARAMS.some((name) => hash.has(name)) : false;
  return `${url.pathname}${url.search}${ours ? '' : url.hash}`;
}
