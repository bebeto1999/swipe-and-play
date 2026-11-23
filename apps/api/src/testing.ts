import { vi } from 'vitest';
import type { AiBinding, Env, MediaBucket } from './env';

/**
 * Test doubles for the functions (step 37): pictures built byte by byte, the R2 bucket in memory, a
 * Workers AI binding with a scripted answer, and Supabase (Auth, the profiles table, record_photo_check)
 * as a tiny in-memory server behind `fetch`, following the SQL's rules (the secret, the adult band, the
 * daily limit, a verdict that stands). Used by the tests only.
 */
export const USER = '0f8c2d3e-1a2b-4c5d-8e9f-0123456789ab';
export const OTHER = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
export const SECRET = 'test-secret-0123456789abcdef0123456789abcdef';
export const SUPABASE = 'https://ref.supabase.test';

const u32be = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const u32le = (n: number) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, (n >>> 24) & 255];
const ascii = (text: string) => [...text].map((c) => c.charCodeAt(0));

/** A PNG's bytes: the signature, IHDR, one IDAT of `body` bytes, IEND (CRCs zero: nothing here reads them). */
export function pngBytes(width: number, height: number, body = 64): Uint8Array {
  const chunk = (type: string, data: number[]) => [...u32be(data.length), ...ascii(type), ...data, 0, 0, 0, 0];
  const ihdr = [...u32be(width), ...u32be(height), 8, 6, 0, 0, 0];
  return new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, ...chunk('IHDR', ihdr), ...chunk('IDAT', new Array<number>(body).fill(7)), ...chunk('IEND', [])]);
}

/** A WebP's bytes in one of its three forms. */
export function webpBytes(width: number, height: number, form: 'VP8 ' | 'VP8L' | 'VP8X' = 'VP8L', body = 64): Uint8Array {
  let data: number[];
  if (form === 'VP8 ') data = [0x10, 0x02, 0x00, 0x9d, 0x01, 0x2a, width & 255, (width >> 8) & 0x3f, height & 255, (height >> 8) & 0x3f];
  else if (form === 'VP8L') {
    const w = width - 1;
    const h = height - 1;
    data = [0x2f, w & 255, ((w >> 8) & 0x3f) | ((h & 3) << 6), (h >> 2) & 255, (h >> 10) & 0x0f];
  } else data = [0x10, 0, 0, 0, (width - 1) & 255, ((width - 1) >> 8) & 255, ((width - 1) >> 16) & 255, (height - 1) & 255, ((height - 1) >> 8) & 255, ((height - 1) >> 16) & 255];
  data = [...data, ...new Array<number>(body).fill(3)];
  const chunk = [...ascii(form), ...u32le(data.length), ...data];
  const riff = [...ascii('WEBP'), ...chunk];
  return new Uint8Array([...ascii('RIFF'), ...u32le(riff.length), ...riff]);
}

/** A clean answer from clef: nothing flagged, nobody in the picture. */
export function cleanAnswer(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const noul = (p: number) => ({ type: 'noul', noul: p });
  return {
    model: 'clef',
    answers: {
      sexual: noul(0.01),
      violence: noul(0.02),
      hate: noul(0.01),
      child: noul(0.03),
      people: { type: 'choice', choice: 'none', probabilities: { none: 0.97, one: 0.02, several: 0.01 }, confidence: 0.96 },
      ...overrides,
    },
    usage: { input_tokens: 900, output_tokens: 0 },
  };
}

export function fakeAi(answer: unknown = cleanAnswer()): AiBinding & { run: ReturnType<typeof vi.fn> } {
  return { run: vi.fn(async () => (answer instanceof Error ? Promise.reject(answer) : answer)) };
}

export function fakeBucket(): MediaBucket & { objects: Map<string, { bytes: Uint8Array; options: unknown }>; put: ReturnType<typeof vi.fn> } {
  const objects = new Map<string, { bytes: Uint8Array; options: unknown }>();
  return {
    objects,
    put: vi.fn(async (key: string, value: ArrayBuffer | Uint8Array, options?: unknown) => {
      objects.set(key, { bytes: new Uint8Array(value), options });
      return { key };
    }),
    head: vi.fn(async (key: string) => (objects.has(key) ? { key } : null)),
    list: vi.fn(async ({ prefix, cursor, limit = 1000 }: { prefix: string; cursor?: string; limit?: number }) => {
      const keys = [...objects.keys()].filter((key) => key.startsWith(prefix)).sort();
      const from = cursor ? Number(cursor) : 0;
      const page = keys.slice(from, from + limit);
      const truncated = from + limit < keys.length;
      return { objects: page.map((key) => ({ key })), truncated, ...(truncated ? { cursor: String(from + limit) } : {}) };
    }),
    delete: vi.fn(async (keys: string | string[]) => {
      for (const key of Array.isArray(keys) ? keys : [keys]) objects.delete(key);
    }),
  };
}

export interface FakeUser {
  id: string;
  anonymous?: boolean;
  band?: 'teen' | 'adult' | null;
  deleted?: boolean;
  /** v1.1 step 6: the account's handle (a comment needs one). */
  handle?: string | null;
}

/** v1.1 step 6: a comment row as the fake keeps it. */
export interface CommentFake {
  id: number;
  user: string;
  game: string;
  body: string | null;
  status: 'visible' | 'hidden' | 'deleted';
  verdict: 'pending' | 'passed' | 'refused' | 'error';
  flags: string[];
  model: string | null;
  deletedBy?: 'author' | 'creator';
}

export interface CheckRow {
  user: string;
  key: string;
  sha256: string;
  verdict: string;
  categories: string[];
}

/** Supabase as the functions see it, by token: `token-<user id>` is that user's live session. */
export function fakeSupabase(users: FakeUser[], options: { limit?: number; down?: boolean; buildLimit?: number; creatorGames?: Record<string, unknown[]>; commentLimit?: number; games?: Record<string, { open: boolean; creator?: string }> } = {}) {
  const rows: CheckRow[] = [];
  const comments: CommentFake[] = [];
  const submissions: SubmissionFake[] = [];
  const calls: Array<{ path: string; body?: unknown; authorization: string | null; apikey: string | null }> = [];
  const limit = options.limit ?? 20;
  const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (options.down) throw new TypeError('fetch failed');
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    const headers = new Headers(init?.headers);
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : undefined;
    calls.push({ path: url.pathname + url.search, body, authorization: headers.get('authorization'), apikey: headers.get('apikey') });
    const token = headers.get('authorization')?.replace(/^Bearer /, '') ?? '';
    const user = users.find((u) => `token-${u.id}` === token);
    if (url.origin !== SUPABASE || headers.get('apikey') !== 'publishable-key') return answer(401, { message: 'no api key' });
    if (url.pathname === '/auth/v1/user') return user ? answer(200, { id: user.id, is_anonymous: user.anonymous === true, email: 'someone@example.com' }) : answer(401, { message: 'invalid JWT' });
    if (!user) return answer(401, { code: 'PGRST301', message: 'JWT expired' });
    if (url.pathname === '/rest/v1/profiles') {
      return answer(200, url.searchParams.get('id') === `eq.${user.id}` ? [{ age_band: user.band ?? null, deleted_at: user.deleted ? '2026-11-18T00:00:00Z' : null }] : []);
    }
    if (url.pathname === '/rest/v1/rpc/record_photo_check' && body) {
      if (body.p_secret !== SECRET) return answer(403, { code: '42501', message: 'record_photo_check: only the photo check service records a screening' });
      if (user.band !== 'adult' || user.deleted) return answer(403, { code: '42501', message: 'own pictures are for players of 16 and over' });
      const key = `photos/${user.id}/${String(body.p_sha256)}.${body.p_type === 'image/png' ? 'png' : 'webp'}`;
      const mine = rows.filter((row) => row.user === user.id);
      if (body.p_verdict === 'pending') {
        const final = [...mine].reverse().find((row) => row.key === key && (row.verdict === 'approved' || row.verdict === 'refused'));
        if (final) return answer(200, { check: rows.indexOf(final) + 1, key, verdict: final.verdict, reused: true });
        if (mine.length >= limit) return answer(400, { code: '23514', message: `photo check limit: at most ${limit} pictures a day per player` });
        rows.push({ user: user.id, key, sha256: String(body.p_sha256), verdict: 'pending', categories: [] });
        return answer(200, { check: rows.length, key, verdict: 'pending', reused: false });
      }
      const open = [...mine].reverse().find((row) => row.key === key && row.verdict === 'pending');
      if (!open) return answer(404, { code: 'P0002', message: 'no screening of this picture is open' });
      open.verdict = String(body.p_verdict);
      open.categories = (body.p_categories as string[]) ?? [];
      return answer(200, { check: rows.indexOf(open) + 1, key, verdict: open.verdict, reused: false });
    }
    // Step 41: the submissions' functions, under the SQL's rules (the secret, an adult ACCOUNT, the daily limit, one submission per zip).
    if (url.pathname === '/rest/v1/rpc/open_submission' && body) {
      if (body.p_secret !== SECRET) return answer(403, { code: '42501', message: 'open_submission: only the upload function opens a submission' });
      if (user.anonymous || user.band !== 'adult' || user.deleted) return answer(403, { code: '42501', message: 'uploading games is for signed-in players of 16 and over' });
      const build = body.p_build as Record<string, unknown>;
      if (typeof build?.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(build.sha256) || build.rights !== true || build.rules !== true) return answer(400, { code: '22023', message: 'open_submission: a field' });
      const mine = submissions.filter((s) => s.user === user.id);
      const same = mine.find((s) => s.sha256 === build.sha256);
      if (same) return answer(200, { id: same.id, key: same.key, status: same.status, reused: true });
      if (mine.length >= (options.buildLimit ?? 3)) return answer(400, { code: '23514', message: 'upload limit: at most 3 builds a day per player' });
      const row: SubmissionFake = { id: submissions.length + 1, user: user.id, key: `submissions/${user.id}/${build.sha256}.zip`, sha256: build.sha256, status: 'uploading', title: String(build.title), build };
      submissions.push(row);
      return answer(200, { id: row.id, key: row.key, status: 'uploading', reused: false });
    }
    if (url.pathname === '/rest/v1/rpc/close_submission' && body) {
      if (body.p_secret !== SECRET) return answer(403, { code: '42501', message: 'close_submission: only the upload function closes a submission' });
      const row = submissions.find((s) => s.id === body.p_id && s.user === user.id);
      if (!row) return answer(404, { code: 'P0002', message: 'no submission' });
      if (!body.p_stored) {
        if (row.status === 'uploading') submissions.splice(submissions.indexOf(row), 1);
        return answer(200, { id: row.id, status: 'gone' });
      }
      if (row.status === 'uploading') row.status = 'review';
      return answer(200, { id: row.id, status: row.status });
    }
    if (url.pathname === '/rest/v1/rpc/my_submissions') {
      const own = submissions.filter((s) => s.user === user.id && s.status !== 'uploading').map((s) => ({ kind: 'build', id: String(s.id), title: s.title, status: s.status, reason: null, verdict: null, game: null, created_at: '2026-11-19T00:00:00Z', updated_at: '2026-11-19T00:00:00Z' }));
      return answer(200, [...own, ...(options.creatorGames?.[user.id] ?? [])]);
    }
    // v1.1 step 6: the comment functions, under the SQL's rules (the secret, an adult ACCOUNT with a handle, open games, the daily limit).
    const games = options.games ?? { 'neon-metronome': { open: true } };
    if (url.pathname === '/rest/v1/rpc/open_comment' && body) {
      if (body.p_secret !== SECRET) return answer(403, { code: '42501', message: 'open_comment: only the comment function opens a comment' });
      if (user.anonymous || user.band !== 'adult' || user.deleted) return answer(403, { code: '42501', message: 'open_comment: comments are for signed-in players of 16 and over' });
      if (!user.handle) return answer(400, { code: '22023', message: 'open_comment: handle (pick a handle first)' });
      const text = body.p_body;
      if (typeof text !== 'string' || text !== text.trim() || [...text].length < 1 || [...text].length > 300) return answer(400, { code: '22023', message: 'open_comment: body' });
      if (!games[String(body.p_game)]?.open) return answer(404, { code: 'P0002', message: 'open_comment: no game with comments' });
      if (comments.filter((c) => c.user === user.id).length >= (options.commentLimit ?? 30)) return answer(400, { code: '23514', message: 'comment limit: at most 30 comments a day per player' });
      const row: CommentFake = { id: comments.length + 1, user: user.id, game: String(body.p_game), body: null, status: 'hidden', verdict: 'pending', flags: [], model: null };
      comments.push(row);
      return answer(200, { id: row.id });
    }
    if (url.pathname === '/rest/v1/rpc/close_comment' && body) {
      if (body.p_secret !== SECRET) return answer(403, { code: '42501', message: 'close_comment: only the comment function closes a comment' });
      const row = comments.find((c) => c.id === body.p_id && c.user === user.id && c.verdict === 'pending');
      if (!row) return answer(404, { code: 'P0002', message: 'close_comment: no open comment' });
      const flags = (body.p_flags as string[]) ?? [];
      if ((body.p_verdict === 'refused') !== flags.length > 0) return answer(400, { code: '22023', message: 'close_comment: flags' });
      row.verdict = body.p_verdict as CommentFake['verdict'];
      row.flags = flags;
      row.model = typeof body.p_model === 'string' ? body.p_model : null;
      if (row.verdict === 'passed') {
        row.body = String(body.p_body);
        row.status = 'visible';
      }
      return answer(200, { id: row.id, status: row.status, verdict: row.verdict, created_at: '2026-11-23T10:00:00+00:00' });
    }
    if (url.pathname === '/rest/v1/rpc/delete_comment' && body) {
      if (body.p_secret !== SECRET) return answer(403, { code: '42501', message: 'delete_comment: only the comment function deletes a comment' });
      const row = comments.find((c) => c.id === body.p_id && c.status !== 'deleted');
      const creator = row ? games[row.game]?.creator : undefined;
      if (!row || (row.user !== user.id && creator !== user.id)) return answer(404, { code: 'P0002', message: 'delete_comment: no comment of yours or on your game' });
      row.status = 'deleted';
      row.deletedBy = row.user === user.id ? 'author' : 'creator';
      return answer(200, { id: row.id, status: 'deleted', by: row.deletedBy });
    }
    return answer(404, { message: 'not found' });
  });
  return { fetch: fetchImpl as unknown as typeof fetch, rows, calls, submissions, comments };
}

export interface SubmissionFake {
  id: number;
  user: string;
  key: string;
  sha256: string;
  status: string;
  title: string;
  build: Record<string, unknown>;
}

export function envWith(parts: Partial<Env> = {}): Env {
  return { AI: fakeAi(), MEDIA: fakeBucket(), SUPABASE_URL: SUPABASE, SUPABASE_PUBLISHABLE_KEY: 'publishable-key', PHOTO_CHECK_SECRET: SECRET, ...parts };
}

/** v1.1 step 6: a clean answer from clef for a comment: nothing flagged. */
export function cleanCommentAnswer(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const noul = (p: number) => ({ type: 'noul', noul: p });
  return {
    model: 'clef',
    answers: { insult: noul(0.02), hate: noul(0.01), sexual: noul(0.01), contact: noul(0.03), selfharm: noul(0.01), threat: noul(0.01), ...overrides },
    usage: { input_tokens: 420, output_tokens: 0 },
  };
}

/** v1.1 step 6: the request the app sends to post a comment. */
export function commentRequest(fields: unknown, options: { token?: string | null; method?: string; raw?: string } = {}): Request {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (options.token !== null) headers.authorization = `Bearer ${options.token ?? `token-${USER}`}`;
  const method = options.method ?? 'POST';
  return new Request('https://swipeandplay.pages.dev/api/comments', { method, headers, ...(method === 'GET' || method === 'HEAD' ? {} : { body: options.raw ?? JSON.stringify(fields) }) });
}

/** The request the app sends: the picture, its type, the player's token. */
export function checkRequest(bytes: Uint8Array, options: { type?: string; token?: string | null; method?: string; length?: string } = {}): Request {
  const headers: Record<string, string> = { 'content-type': options.type ?? 'image/png' };
  if (options.token !== null) headers.authorization = `Bearer ${options.token ?? `token-${USER}`}`;
  if (options.length) headers['content-length'] = options.length;
  const method = options.method ?? 'POST';
  return new Request('https://swipeandplay.pages.dev/api/photos/check', { method, headers, ...(method === 'GET' || method === 'HEAD' ? {} : { body: bytes as Uint8Array<ArrayBuffer> }) });
}
