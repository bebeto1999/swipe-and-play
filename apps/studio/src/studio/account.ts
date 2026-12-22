/**
 * The Swipe & Play account in the studio. Swipe & Play serves the studio on its web origin at /studio/,
 * so the studio shares the app's sign-in: one supabase-js client made with the app's own auth options
 * (Swipe & Play's apps/web/src/supabase/client.ts: the session in localStorage under 'sap:auth', PKCE,
 * no URL parsing) reads the session the app keeps and refreshes it; supabase-js's lock keeps the app's
 * tab and the studio's from refreshing at once.
 *
 * Off (no client, no request) unless VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY are both set,
 * as Swipe & Play's deploy does; off in tests and with VITE_SUPABASE_OFF. Off, the studio works as it
 * does on its own: no sign-in, the local AI pass-through, the camera behind its age question.
 *
 * Signed in means a real account. A guest's session (Supabase's anonymous user) counts as signed out:
 * /api/ai refuses it (401 session), and only accounts create games (the owner's decision 3).
 */
import { t } from '@sap/shared/i18n';
import type { SupabaseClient } from '@supabase/supabase-js';
import { setAiSession } from '@/ai/claude';

/** Where the app keeps its session (Swipe & Play's SUPABASE_AUTH_KEY). */
export const SUPABASE_AUTH_KEY = 'sap:auth';
/** Where a guest signs in: the app itself. */
export const SIGN_IN_URL = '/';
/** Where the back arrow on the studio's home and sign-in screen goes (the owner, 2026-12-09): the app's Create tab, a full page load. */
export const APP_CREATE_URL = '/?create=1';
/** The back arrow's name (the studio's word for the app: "Swipe & Play"). */
export const BACK_TO_APP = t('Back to Swipe & Play');

export interface AccountConfig { url: string; key: string }
export interface AccountEnv { VITE_SUPABASE_URL?: string; VITE_SUPABASE_PUBLISHABLE_KEY?: string; VITE_SUPABASE_OFF?: string; MODE?: string }

const truthy = (v: string | undefined) => /^(1|true|yes|on)$/i.test(v?.trim() ?? '');
const localHost = (h: string) => h === 'localhost' || h === '127.0.0.1' || h === '[::1]' || h.endsWith('.localhost');

/** The project to reach, or null: a value missing, not an https origin (http only on localhost), switched off, or a test build. */
export function accountConfig(env: AccountEnv): AccountConfig | null {
  if (truthy(env.VITE_SUPABASE_OFF) || env.MODE === 'test') return null;
  const raw = env.VITE_SUPABASE_URL?.trim() ?? '';
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';
  if (!raw || !key) return null;
  let url: URL;
  try { url = new URL(raw); } catch { return null; }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && localHost(url.hostname))) return null;
  return { url: url.origin, key };
}

/** A profile's age band (Swipe & Play's profiles.age_band): teen is 13 to 15, adult 16 and over. */
export type AgeBand = 'teen' | 'adult';
export type Account =
  | { kind: 'off' }
  | { kind: 'guest' }
  | { kind: 'account'; id: string; band: AgeBand | null };

interface SessionLike { access_token?: string; user?: { id?: string; is_anonymous?: boolean } | null }

/** The bearer for /api/ai: a real account's access token, never a guest's. */
export function tokenOf(session: SessionLike | null | undefined): string | null {
  if (!session?.access_token || !session.user?.id || session.user.is_anonymous === true) return null;
  return session.access_token;
}

/** The account's band from its profile (row level security lets an account read its own), or null. */
export async function readBand(client: Pick<SupabaseClient, 'from'>, id: string): Promise<AgeBand | null> {
  const { data, error } = await client.from('profiles').select('age_band').eq('id', id).maybeSingle();
  if (error) throw new Error(error.message);
  const band = (data as { age_band?: unknown } | null)?.age_band;
  return band === 'teen' || band === 'adult' ? band : null;
}

let client: Promise<SupabaseClient> | null | undefined;
function accountClient(): Promise<SupabaseClient> | null {
  if (client === undefined) {
    const config = accountConfig(import.meta.env as AccountEnv);
    client = config
      ? import('@supabase/supabase-js').then(({ createClient }) => createClient(config.url, config.key, {
        auth: { storageKey: SUPABASE_AUTH_KEY, persistSession: true, autoRefreshToken: true, flowType: 'pkce', detectSessionInUrl: false },
      }))
      : null;
  }
  return client;
}

/** Swipe & Play's database as the signed-in player reads it (row level security), or null without accounts (Remix, 2026-12-16). */
export const accountDb = (): Promise<SupabaseClient> | null => accountClient();

/** True inside Swipe & Play (the studio has accounts). */
export const accountsOn = (): boolean => accountClient() !== null;

/** The signed-in account's access token (refreshed when it ran out), or null: no accounts here, or a guest. */
export async function accessToken(): Promise<string | null> {
  const c = accountClient();
  if (!c) return null;
  const { data } = await (await c).auth.getSession();
  return tokenOf(data.session);
}

/**
 * The auth events after which the studio asks again who is here: a sign-in, a sign-out (here, in the
 * app's own tab, which supabase-js relays between tabs of one site, or a refresh that failed), and a
 * guest turned into an account.
 */
export const recheckOn = (event: string): boolean => event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED';

/** Calls back when the sign-in may have changed (recheckOn); returns the unsubscribe. Nothing without accounts. */
export function onAccountChange(cb: () => void): () => void {
  const c = accountClient();
  if (!c) return () => {};
  let off: (() => void) | null = null;
  let gone = false;
  void c.then((sb) => {
    if (gone) return;
    const { data } = sb.auth.onAuthStateChange((event) => { if (recheckOn(event)) cb(); });
    off = () => data.subscription.unsubscribe();
  });
  return () => { gone = true; off?.(); };
}

/** Who is using the studio. */
export async function currentAccount(): Promise<Account> {
  const c = accountClient();
  if (!c) return { kind: 'off' };
  const sb = await c;
  const { data } = await sb.auth.getSession();
  const s = data.session;
  if (!tokenOf(s) || !s) return { kind: 'guest' };
  let band: AgeBand | null = null;
  try { band = await readBand(sb, s.user.id); } catch { band = null; }
  return { kind: 'account', id: s.user.id, band };
}

/** Called once before the studio renders: inside Swipe & Play, /api/ai gets the account's session. */
export function installAccount(): void {
  if (accountsOn()) setAiSession(accessToken);
}

/**
 * Whether the face camera may open. On its own the studio asks the age question as before ('ask');
 * inside Swipe & Play photos are for accounts whose profile says 16 and over (the owner's rule), so a
 * guest is sent to sign in, a teen is refused, and an account whose band could not be read is refused too.
 */
export type CameraAccess = 'ask' | 'allowed' | 'guest' | 'teen' | 'unknown';
export function cameraAccess(a: Account): CameraAccess {
  if (a.kind === 'off') return 'ask';
  if (a.kind === 'guest') return 'guest';
  return a.band === 'adult' ? 'allowed' : a.band === 'teen' ? 'teen' : 'unknown';
}

/** What the studio says when the camera stays shut. */
export const CAMERA_REFUSALS: Record<'guest' | 'teen' | 'unknown', string> = {
  guest: t('Sign in on Swipe & Play to use the camera. Photos are for accounts of 16 and over.'),
  teen: t('Photos are for players 16 and over.'),
  unknown: t('Your account\'s age could not be checked, so the camera stays off. Try again in a moment.'),
};
