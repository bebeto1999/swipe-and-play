import type { PhotoType } from '@sap/shared';

/**
 * The functions' calls to Supabase (step 37), plain `fetch` (no supabase-js in the function). Every call
 * carries the PLAYER'S OWN token beside the publishable key, so the database's rules apply exactly as for
 * the app: the function reads only what the player may read and records only as the player
 * (`record_photo_check` takes `auth.uid()`, plus the service's secret). There is no service key.
 */
export interface SupabaseTarget {
  url: string;
  key: string;
  fetch: typeof fetch;
}

export interface Caller {
  id: string;
  anonymous: boolean;
  token: string;
}

/** Network or server trouble (the answer is "try later"), as opposed to a refusal. */
export class Unavailable extends Error {}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const headers = (target: SupabaseTarget, token: string, json = false): Record<string, string> => ({
  apikey: target.key,
  authorization: `Bearer ${token}`,
  ...(json ? { 'content-type': 'application/json' } : {}),
});

async function call(target: SupabaseTarget, path: string, init: RequestInit): Promise<Response> {
  try {
    return await target.fetch(`${target.url}${path}`, init);
  } catch (error) {
    throw new Unavailable(error instanceof Error ? error.message : 'network');
  }
}

/** The session's user, verified by Supabase Auth (`GET /auth/v1/user`); null when the token is not a live session. */
export async function verifyCaller(target: SupabaseTarget, token: string): Promise<Caller | null> {
  const response = await call(target, '/auth/v1/user', { headers: headers(target, token) });
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new Unavailable(`auth ${response.status}`);
  const user = (await response.json().catch(() => null)) as { id?: unknown; is_anonymous?: unknown } | null;
  if (typeof user?.id !== 'string' || !UUID.test(user.id)) return null;
  return { id: user.id, anonymous: user.is_anonymous === true, token };
}

export interface Profile {
  band: 'teen' | 'adult' | null;
  deleted: boolean;
}

/** The caller's own profile (row level security lets a player read its own row only); null when there is none. */
export async function readProfile(target: SupabaseTarget, caller: Caller): Promise<Profile | null> {
  const response = await call(target, `/rest/v1/profiles?select=age_band,deleted_at&id=eq.${caller.id}`, { headers: headers(target, caller.token) });
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new Unavailable(`profiles ${response.status}`);
  const rows = (await response.json().catch(() => null)) as Array<{ age_band?: unknown; deleted_at?: unknown }> | null;
  const row = Array.isArray(rows) ? rows[0] : undefined;
  if (!row) return null;
  return { band: row.age_band === 'adult' || row.age_band === 'teen' ? row.age_band : null, deleted: row.deleted_at !== null && row.deleted_at !== undefined };
}

export type Recorded = { check: number; key: string; verdict: 'pending' | 'approved' | 'refused' | 'error'; reused: boolean };
export type RecordRefusal = { refused: 'limit' | 'not-allowed' };

export interface RecordArgs {
  secret: string;
  sha256: string;
  type: PhotoType;
  verdict: 'pending' | 'approved' | 'refused' | 'error';
  categories?: readonly string[];
  model?: string;
}

/**
 * `public.record_photo_check` as the caller, with the service's secret: opens a screening (`pending`: the
 * daily limit is checked there, an earlier verdict on the same bytes stands) or closes it.
 */
export async function recordCheck(target: SupabaseTarget, caller: Caller, args: RecordArgs): Promise<Recorded | RecordRefusal> {
  const body = { p_secret: args.secret, p_sha256: args.sha256, p_type: args.type, p_verdict: args.verdict, p_categories: args.categories ?? [], p_model: args.model ?? null };
  const response = await call(target, '/rest/v1/rpc/record_photo_check', { method: 'POST', headers: headers(target, caller.token, true), body: JSON.stringify(body) });
  const answer = (await response.json().catch(() => null)) as Record<string, unknown> | null;
  if (!response.ok) {
    const code = typeof answer?.code === 'string' ? answer.code : '';
    if (code === '23514') return { refused: 'limit' };
    if (code === '42501' || response.status === 401 || response.status === 403) return { refused: 'not-allowed' };
    throw new Unavailable(`record_photo_check ${response.status} ${code}`);
  }
  const verdict = answer?.verdict;
  if (typeof answer?.check !== 'number' || typeof answer.key !== 'string' || (verdict !== 'pending' && verdict !== 'approved' && verdict !== 'refused' && verdict !== 'error')) {
    throw new Unavailable('record_photo_check: an unexpected answer');
  }
  return { check: answer.check, key: answer.key, verdict, reused: answer.reused === true };
}
