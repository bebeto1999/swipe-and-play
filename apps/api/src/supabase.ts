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

const headers = (target: SupabaseTarget, token: string | null, json = false): Record<string, string> => ({
  apikey: target.key,
  ...(token === null ? {} : { authorization: `Bearer ${token}` }),
  ...(json ? { 'content-type': 'application/json' } : {}),
});

/**
 * How long a call waits (2026-12-28; there was no limit): the database ends a slow statement of a player's by itself long
 * before this, so past it the network has lost the call. The function then answers "try again" instead of holding the page.
 */
export const SUPABASE_WAIT_MS = 20_000;

async function call(target: SupabaseTarget, path: string, init: RequestInit): Promise<Response> {
  try {
    return await target.fetch(`${target.url}${path}`, { ...init, signal: AbortSignal.timeout(SUPABASE_WAIT_MS) });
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
  /** v1.2 step 6: the function read the bytes as a drawing (`@sap/shared` `isDrawing`): a teen may check it. Sent only when true. */
  drawing?: boolean;
}

/**
 * `public.record_photo_check` as the caller, with the service's secret: opens a screening (`pending`: the
 * daily limit is checked there, an earlier verdict on the same bytes stands) or closes it.
 */
export async function recordCheck(target: SupabaseTarget, caller: Caller, args: RecordArgs): Promise<Recorded | RecordRefusal> {
  const body = { p_secret: args.secret, p_sha256: args.sha256, p_type: args.type, p_verdict: args.verdict, p_categories: args.categories ?? [], p_model: args.model ?? null, ...(args.drawing ? { p_drawing: true } : {}) };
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

/** Step 41: what `open_submission` takes beside the secret (the fields the developer gave, the zip's facts). */
export interface SubmissionBuild {
  sha256: string;
  bytes: number;
  files: number;
  entry: string;
  title: string;
  moods: string[];
  length: string;
  category: string;
  note: string | null;
  rights: true;
  rules: true;
}

export type OpenedSubmission = { id: number; key: string; status: string; reused: boolean };
export type SubmissionRefusal = { refused: 'limit' | 'not-allowed' | 'fields' };

/** A PostgREST error's SQLSTATE (a refusal) or Unavailable (anything else). */
async function rpcAnswer(response: Response, what: string): Promise<{ ok: true; body: unknown } | { ok: false; code: string }> {
  const body = (await response.json().catch(() => null)) as unknown;
  if (response.ok) return { ok: true, body };
  const code = typeof (body as { code?: unknown } | null)?.code === 'string' ? String((body as { code: string }).code) : '';
  if (code === '23514' || code === '42501' || code === '22023' || code === 'P0002' || response.status === 401 || response.status === 403) return { ok: false, code: code || '42501' };
  throw new Unavailable(`${what} ${response.status} ${code}`);
}

const refusalOf = (code: string): SubmissionRefusal => ({ refused: code === '23514' ? 'limit' : code === '22023' ? 'fields' : 'not-allowed' });

/**
 * `public.open_submission` as the caller, with the service's secret: an account of 16 and over (not
 * anonymous), the fields checked, the daily limit (3) BEFORE anything is stored; the same zip again answers
 * its submission (`reused`).
 */
export async function openSubmission(target: SupabaseTarget, caller: Caller, secret: string, build: SubmissionBuild): Promise<OpenedSubmission | SubmissionRefusal> {
  const response = await call(target, '/rest/v1/rpc/open_submission', { method: 'POST', headers: headers(target, caller.token, true), body: JSON.stringify({ p_secret: secret, p_build: build }) });
  const answer = await rpcAnswer(response, 'open_submission');
  if (!answer.ok) return refusalOf(answer.code);
  const body = answer.body as Record<string, unknown> | null;
  if (typeof body?.id !== 'number' || typeof body.key !== 'string' || typeof body.status !== 'string') throw new Unavailable('open_submission: an unexpected answer');
  return { id: body.id, key: body.key, status: body.status, reused: body.reused === true };
}

/** `public.close_submission`: stored, the submission goes into review; not stored, it is dropped. */
export async function closeSubmission(target: SupabaseTarget, caller: Caller, secret: string, id: number, stored: boolean): Promise<{ id: number; status: string } | SubmissionRefusal> {
  const response = await call(target, '/rest/v1/rpc/close_submission', { method: 'POST', headers: headers(target, caller.token, true), body: JSON.stringify({ p_secret: secret, p_id: id, p_stored: stored }) });
  const answer = await rpcAnswer(response, 'close_submission');
  if (!answer.ok) return refusalOf(answer.code);
  const body = answer.body as Record<string, unknown> | null;
  if (typeof body?.status !== 'string') throw new Unavailable('close_submission: an unexpected answer');
  return { id, status: body.status };
}

/** One row of the caller's list (`public.my_submissions`): an uploaded build or a creator game. */
export interface SubmissionRow {
  kind: 'build' | 'game';
  id: string;
  title: string;
  status: string;
  reason: string | null;
  verdict: string | null;
  game: string | null;
  created_at: string;
  updated_at: string;
}

/** `public.my_submissions()` with the caller's own token: its builds and creator games, nothing else. */
export async function mySubmissions(target: SupabaseTarget, caller: Caller): Promise<SubmissionRow[] | SubmissionRefusal> {
  const response = await call(target, '/rest/v1/rpc/my_submissions', { method: 'POST', headers: headers(target, caller.token, true), body: '{}' });
  const answer = await rpcAnswer(response, 'my_submissions');
  if (!answer.ok) return refusalOf(answer.code);
  if (!Array.isArray(answer.body)) throw new Unavailable('my_submissions: an unexpected answer');
  return answer.body as SubmissionRow[];
}

/**
 * The merge, step 7: what `open_review` takes beside the secret (the zip's facts; the review job reads the rest from the zip).
 * Game updates (2026-12-14): `replaces`, the caller's published studio game this build updates (left out for a new game).
 */
export interface ReviewBuild {
  sha256: string;
  bytes: number;
  replaces?: string;
}

export type OpenedReview = { id: string; key: string; status: string; reused: boolean };
/** A refused review call: 23514 the daily limit, 22023 the build's facts, anything else not allowed (as a submission's). */
export type ReviewCallRefusal = SubmissionRefusal;
/**
 * Game updates (2026-12-14): why `open_review` did not take the game a build names (the SQL's hints): `gone` no such
 * game of the caller (P0002), `held` it is not in the feed now (55000), `older` this exact zip was that game's build
 * before a newer one replaced it (55000); `not-ready` a database without 20261214010000_game_updates.sql yet.
 */
export type ReviewUpdateRefusal = { refused: 'update'; why: 'gone' | 'held' | 'older' | 'not-ready' };

/**
 * The merge, step 7: `public.open_review` as the caller, with the service's secret: an account of 13 and over (not
 * anonymous), the daily limit (5) BEFORE anything is stored; the same zip again answers its review (`reused`; one the job
 * could not finish comes back `uploading`, to be stored and queued again). Game updates (2026-12-14): a build that names
 * the game it replaces is refused as an `update` when that game cannot take it; never opened as a new game instead.
 */
export async function openReview(target: SupabaseTarget, caller: Caller, secret: string, build: ReviewBuild): Promise<OpenedReview | ReviewCallRefusal | ReviewUpdateRefusal> {
  const answer = await rpcAs(target, caller, 'open_review', { p_secret: secret, p_build: build });
  if ('refused' in answer) {
    if (build.replaces !== undefined) {
      if (answer.hint === 'gone' || answer.hint === 'held' || answer.hint === 'older') return { refused: 'update', why: answer.hint };
      // The open_review before the migration takes {sha256, bytes} alone: it must not become a second game by a retry.
      if (answer.code === '22023' && /\{sha256, bytes\}/.test(answer.message)) return { refused: 'update', why: 'not-ready' };
    }
    // 55000 is only ever an update's refusal; without its hint it reads as not allowed.
    return refusalOf(answer.code);
  }
  const body = answer.body as Record<string, unknown> | null;
  if (typeof body?.id !== 'string' || !UUID.test(body.id) || typeof body.key !== 'string' || typeof body.status !== 'string') throw new Unavailable('open_review: an unexpected answer');
  return { id: body.id, key: body.key, status: body.status, reused: body.reused === true };
}

/** The merge, step 7: `public.close_review`: stored, the review joins the queue; not stored, it is dropped. */
export async function closeReview(target: SupabaseTarget, caller: Caller, secret: string, id: string, stored: boolean): Promise<{ id: string; status: string } | ReviewCallRefusal> {
  const response = await call(target, '/rest/v1/rpc/close_review', { method: 'POST', headers: headers(target, caller.token, true), body: JSON.stringify({ p_secret: secret, p_id: id, p_stored: stored }) });
  const answer = await rpcAnswer(response, 'close_review');
  if (!answer.ok) return refusalOf(answer.code);
  const body = answer.body as Record<string, unknown> | null;
  if (typeof body?.status !== 'string') throw new Unavailable('close_review: an unexpected answer');
  return { id, status: body.status };
}

/** One row of the caller's list (`public.my_reviews`): a build sent for review and where it stands. */
export interface ReviewRow {
  id: string;
  title: string | null;
  status: string;
  reasons: Array<{ reason: string; text?: string }>;
  game: string | null;
  created_at: string;
  /** Game updates (2026-12-14): the game this build was sent to update, or null (absent from a database before the migration). */
  replaces?: string | null;
}

/** The merge, step 7: `public.my_reviews()` with the caller's own token: its reviews (never one still uploading), newest first. */
export async function myReviews(target: SupabaseTarget, caller: Caller): Promise<ReviewRow[] | ReviewCallRefusal> {
  const response = await call(target, '/rest/v1/rpc/my_reviews', { method: 'POST', headers: headers(target, caller.token, true), body: '{}' });
  const answer = await rpcAnswer(response, 'my_reviews');
  if (!answer.ok) return refusalOf(answer.code);
  if (!Array.isArray(answer.body)) throw new Unavailable('my_reviews: an unexpected answer');
  return answer.body as ReviewRow[];
}

/** v1.1 step 6: a refused call's SQLSTATE and message (a refusal), or Unavailable (anything else). */
export type RpcRefusal = { refused: true; code: string; message: string; hint?: string };

/**
 * An RPC as the caller (its own token beside the publishable key): the answer's body, or the refusal's
 * SQLSTATE and message (23514, 42501, 22023, P0002, or a 401/403 read as 42501); anything else is
 * Unavailable.
 */
export async function rpcAs(target: SupabaseTarget, caller: Caller, fn: string, args: Record<string, unknown>): Promise<{ body: unknown } | RpcRefusal> {
  return rpc(target, caller.token, fn, args);
}

/**
 * The merge (2026-12-08): an RPC with the publishable key alone (the database's `anon` role), for a call the service's
 * secret guards that must not hang on a player's session (`settle_ai_tokens`: a long answer can outlive the token).
 * Answers and refusals as `rpcAs`.
 */
export async function rpcService(target: SupabaseTarget, fn: string, args: Record<string, unknown>): Promise<{ body: unknown } | RpcRefusal> {
  return rpc(target, null, fn, args);
}

async function rpc(target: SupabaseTarget, token: string | null, fn: string, args: Record<string, unknown>): Promise<{ body: unknown } | RpcRefusal> {
  const response = await call(target, `/rest/v1/rpc/${fn}`, { method: 'POST', headers: headers(target, token, true), body: JSON.stringify(args) });
  const body = (await response.json().catch(() => null)) as unknown;
  if (response.ok) return { body };
  const said = (body ?? {}) as { code?: unknown; message?: unknown; hint?: unknown };
  const code = typeof said.code === 'string' ? said.code : '';
  const message = typeof said.message === 'string' ? said.message : '';
  // Part 5b: 55000 (object_not_in_prerequisite_state: a review decided too long ago for a preview) is a refusal too, and
  // a refusal's hint ('age', 'consent', 'decided') travels with it.
  const hint = typeof said.hint === 'string' ? said.hint : undefined;
  if (code === '23514' || code === '42501' || code === '22023' || code === 'P0002' || code === '55000') return hint ? { refused: true, code, message, hint } : { refused: true, code, message };
  if (response.status === 401 || response.status === 403) return { refused: true, code: '42501', message };
  throw new Unavailable(`${fn} ${response.status} ${code}`);
}
