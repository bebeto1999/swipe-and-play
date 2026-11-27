import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { vi } from 'vitest';
import type { AiBinding, AssetsBinding, Env, MediaBucket } from './env';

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
    // v2.0 step 14d: R2's head carries the object's size (a deck's checked pictures are weighed by it).
    head: vi.fn(async (key: string) => {
      const object = objects.get(key);
      return object ? { key, size: object.bytes.length } : null;
    }),
    // v1.2 step 6: the publish function reads a teen's drawings back from the bucket.
    get: vi.fn(async (key: string) => {
      const object = objects.get(key);
      return object ? { key, arrayBuffer: async () => object.bytes.slice().buffer as ArrayBuffer } : null;
    }),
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
  /** v1.2 step 6: the function said the picture is a drawing (a teen may check and publish only those). */
  drawing?: boolean;
}

/** Supabase as the functions see it, by token: `token-<user id>` is that user's live session. */
/** v1.2 step 1: a publish attempt as the fake keeps it. */
export interface PublishFake {
  id: number;
  user: string;
  game: string;
  definition: Record<string, unknown>;
  verdict: 'pending' | 'passed' | 'refused' | 'error';
  reason: string | null;
  poster: string | null;
}

/** v1.2 step 1: a game the fake server already has (its owner, status, an open report, its poster). */
export interface PublishedFake {
  owner: string | null;
  status?: 'published' | 'review' | 'hidden';
  reported?: boolean;
  poster?: string | null;
  /** v2.0 step 22: what a remix of it is checked against (the row's creator and title, and its stored definition). */
  creator?: string;
  title?: string;
  definition?: Record<string, unknown>;
}

/**
 * v2.0 step 22: the migration's `private.remix_issue`, as the fakes run it: the parent up (with its creator, title and
 * definition), not saying no remix, and the chain the parent's chain then the parent (a chain shorter than the cap).
 */
export function fakeRemixIssue(remix: unknown, own: string, parent: { status?: string; creator?: string; title?: string; definition?: Record<string, unknown> } | undefined, noun: 'game' | 'brick'): string | null {
  if (remix === undefined) return null;
  const r = remix as { of?: unknown; chain?: unknown };
  if (typeof r.of !== 'string' || r.of === own || !Array.isArray(r.chain) || r.chain.length < 1) return `remix.of: the ${noun} it remixes, by its id`;
  if (!parent || (parent.status ?? 'published') !== 'published' || !parent.definition || !parent.creator || !parent.title) return `remix: the ${noun} it remixes is not up any more`;
  if (parent.definition.noRemix === true) return `remix: the ${noun} it remixes says no remix`;
  const before = ((parent.definition.remix as { chain?: unknown[] } | undefined)?.chain ?? []) as unknown[];
  const expected = [...before, { id: r.of, creator: parent.creator, title: parent.title }];
  const same = (a: unknown, b: unknown) => JSON.stringify(Object.entries(a as object).sort()) === JSON.stringify(Object.entries(b as object).sort());
  if (expected.length !== r.chain.length || !expected.every((e, i) => same(e, (r.chain as unknown[])[i]))) return `remix: the chain of credit is not the remixed ${noun}'s`;
  return null;
}

/** v2.0 step 15: a brick the fake shelf already has (its owner and status; once published, its stored definition). */
export interface ShelfFake {
  owner: string;
  status: 'published' | 'hidden';
  creator?: string;
  definition?: Record<string, unknown>;
}

export function fakeSupabase(
  users: FakeUser[],
  options: { limit?: number; down?: boolean; buildLimit?: number; creatorGames?: Record<string, unknown[]>; commentLimit?: number; games?: Record<string, { open: boolean; creator?: string }>; published?: Record<string, PublishedFake>; publishLimit?: number; shelf?: Record<string, ShelfFake> } = {},
) {
  const rows: CheckRow[] = [];
  const comments: CommentFake[] = [];
  const submissions: SubmissionFake[] = [];
  const publishes: PublishFake[] = [];
  // v2.0 step 15: the shelf's bricks and the attempts to put one there.
  const shelf: Record<string, ShelfFake> = options.shelf ?? {};
  const brickPublishes: PublishFake[] = [];
  const published: Record<string, PublishedFake> = options.published ?? {};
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
      // v1.2 step 6: a teen may check a drawing (a PNG the function found to be one), never a photo.
      const drawing = body.p_drawing === true && body.p_type === 'image/png';
      if (user.deleted || !(user.band === 'adult' || (user.band === 'teen' && drawing))) return answer(403, { code: '42501', message: 'own pictures are for players of 16 and over (drawings for 13 and over)' });
      const key = `photos/${user.id}/${String(body.p_sha256)}.${body.p_type === 'image/png' ? 'png' : 'webp'}`;
      const mine = rows.filter((row) => row.user === user.id);
      if (body.p_verdict === 'pending') {
        const final = [...mine].reverse().find((row) => row.key === key && (row.verdict === 'approved' || row.verdict === 'refused'));
        if (final) return answer(200, { check: rows.indexOf(final) + 1, key, verdict: final.verdict, reused: true });
        if (mine.length >= limit) return answer(400, { code: '23514', message: `photo check limit: at most ${limit} pictures a day per player` });
        rows.push({ user: user.id, key, sha256: String(body.p_sha256), verdict: 'pending', categories: [], drawing });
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
    // v1.2 step 1: the publish calls, under the SQL's rules (the secret, an ACCOUNT, the pictures' approval, the owner, removed or paused, the daily limit).
    const publishIssue = (game: Record<string, unknown>): { code: string; message: string } | null => {
      if (user.anonymous || user.deleted) return { code: '42501', message: 'open_publish: account: publishing for everyone is for signed-in accounts' };
      // v2.0 step 14d: a deck's pictures are every look's (the migration's `private.deck_pictures`), a v1 game's its slots.
      const pictures: Array<[string, unknown]> = game.v === 2 ? deckLookArts(game).map((art, i) => [`look ${i}`, art]) : Object.entries((game.assets as Record<string, unknown>) ?? {});
      for (const [slot, path] of pictures) {
        if (typeof path !== 'string' || !path.startsWith('photos/')) continue;
        if (path.split('/')[1] !== user.id) return { code: '22023', message: `open_publish: picture: assets.${slot} is a picture checked for another player` };
        // v1.2 step 6: under 16 a picture must be an approved DRAWING; a photo needs 16 and over.
        if (user.band !== 'adult' && !(user.band === 'teen' && rows.some((row) => row.user === user.id && row.key === path && row.verdict === 'approved' && row.drawing))) {
          return { code: '22023', message: `open_publish: picture: assets.${slot}: own pictures are for players of 16 and over (drawings for 13 and over)` };
        }
        if (!rows.some((row) => row.user === user.id && row.key === path && row.verdict === 'approved')) return { code: '22023', message: `open_publish: picture: assets.${slot} has no approved check` };
      }
      // v2.0 step 22: a remix's credit (the migration's remix_issue over the games).
      if (game.v === 2 && game.remix !== undefined) {
        const remix = fakeRemixIssue(game.remix, String(game.id), published[String((game.remix as { of?: unknown }).of)], 'game');
        if (remix) return { code: '42501', message: `open_publish: ${remix.startsWith('remix:') ? remix : `remix: ${remix}`}` };
      }
      const known = published[String(game.id)];
      if (known && known.owner !== user.id) return { code: '42501', message: `open_publish: owner: the game ${String(game.id)} belongs to another player` };
      if (known?.status === 'hidden') return { code: '42501', message: `open_publish: removed: the game ${String(game.id)} was taken down by the review` };
      if (known?.status === 'review' && known.reported) return { code: '42501', message: `open_publish: paused: the game ${String(game.id)} waits for the review of a report` };
      return null;
    };
    if (url.pathname === '/rest/v1/rpc/open_publish' && body) {
      if (body.p_secret !== SECRET) return answer(403, { code: '42501', message: 'open_publish: only the publish function opens a publish' });
      const game = body.p_game as Record<string, unknown>;
      const issue = publishIssue(game);
      if (issue) return answer(issue.code === '22023' ? 400 : 403, issue);
      if (publishes.filter((p) => p.user === user.id).length >= (options.publishLimit ?? 10)) return answer(400, { code: '23514', message: 'publish limit: at most 10 publishes a day per player' });
      const row: PublishFake = { id: publishes.length + 1, user: user.id, game: String(game.id), definition: game, verdict: 'pending', reason: null, poster: null };
      publishes.push(row);
      return answer(200, { id: row.id, game: row.game });
    }
    if (url.pathname === '/rest/v1/rpc/close_publish' && body) {
      if (body.p_secret !== SECRET) return answer(403, { code: '42501', message: 'close_publish: only the publish function closes a publish' });
      const row = publishes.find((p) => p.id === body.p_id && p.user === user.id && p.verdict === 'pending');
      if (!row) return answer(404, { code: 'P0002', message: 'close_publish: no open publish of yours' });
      if (body.p_verdict === 'refused' && !['title', 'words', 'picture', 'game'].includes(String(body.p_reason))) return answer(400, { code: '22023', message: 'close_publish: a refusal needs its reason' });
      if (body.p_verdict !== 'passed') {
        row.verdict = body.p_verdict as PublishFake['verdict'];
        row.reason = typeof body.p_reason === 'string' ? body.p_reason : null;
        return answer(200, { id: row.id, verdict: row.verdict });
      }
      const issue = publishIssue(row.definition);
      if (issue) return answer(issue.code === '22023' ? 400 : 403, { ...issue, message: issue.message.replace('open_publish', 'close_publish') });
      const poster = typeof body.p_poster === 'string' ? body.p_poster : null;
      if (poster !== null && !poster.startsWith(`creator/${row.game}/poster.`)) return answer(400, { code: '22023', message: 'close_publish: poster: not a poster key of this game' });
      row.verdict = 'passed';
      row.poster = poster;
      published[row.game] = { owner: user.id, status: 'published', poster };
      return answer(200, { id: row.game, status: 'published', creator: user.handle ?? 'Robin', published_at: '2026-11-23T12:00:00+00:00', poster });
    }
    // v2.0 step 15: the brick shelf's calls, under the migration's rules (the secret, an ACCOUNT, the owner, removed, the limit).
    const brickIssue = (brick: Record<string, unknown>): { code: string; message: string } | null => {
      if (user.anonymous || user.deleted) return { code: '42501', message: 'open_brick_publish: account: the shelf is for signed-in accounts' };
      if (JSON.stringify(brick).includes('"photos/')) return { code: '22023', message: 'open_brick_publish: picture: a brick takes pack and library pictures only' };
      // v2.0 step 22: a remixed brick's credit (remix_issue over the shelf).
      if (brick.remix !== undefined) {
        const of = String((brick.remix as { of?: unknown }).of);
        const parent = shelf[of];
        const remix = fakeRemixIssue(brick.remix, String(brick.brick), parent ? { status: parent.status, ...(parent.creator ? { creator: parent.creator } : {}), ...(typeof parent.definition?.title === 'string' ? { title: parent.definition.title } : {}), ...(parent.definition ? { definition: parent.definition } : {}) } : undefined, 'brick');
        if (remix) return { code: '42501', message: `open_brick_publish: ${remix.startsWith('remix:') ? remix : `remix: ${remix}`}` };
      }
      const known = shelf[String(brick.brick)];
      if (known && known.owner !== user.id) return { code: '42501', message: `open_brick_publish: owner: the brick ${String(brick.brick)} belongs to another player` };
      if (known?.status === 'hidden') return { code: '42501', message: `open_brick_publish: removed: the brick ${String(brick.brick)} was taken off the shelf` };
      return null;
    };
    if (url.pathname === '/rest/v1/rpc/open_brick_publish' && body) {
      if (body.p_secret !== SECRET) return answer(403, { code: '42501', message: 'open_brick_publish: only the publish function opens a publish' });
      const brick = body.p_brick as Record<string, unknown>;
      const issue = brickIssue(brick);
      if (issue) return answer(issue.code === '22023' ? 400 : 403, issue);
      if (brickPublishes.filter((p) => p.user === user.id).length >= (options.publishLimit ?? 10)) return answer(400, { code: '23514', message: 'brick limit: at most 10 bricks a day per player' });
      const row: PublishFake = { id: brickPublishes.length + 1, user: user.id, game: String(brick.brick), definition: brick, verdict: 'pending', reason: null, poster: null };
      brickPublishes.push(row);
      return answer(200, { id: row.id, brick: row.game });
    }
    if (url.pathname === '/rest/v1/rpc/close_brick_publish' && body) {
      if (body.p_secret !== SECRET) return answer(403, { code: '42501', message: 'close_brick_publish: only the publish function closes a publish' });
      const row = brickPublishes.find((p) => p.id === body.p_id && p.user === user.id && p.verdict === 'pending');
      if (!row) return answer(404, { code: 'P0002', message: 'close_brick_publish: no open publish of yours' });
      if (body.p_verdict !== 'passed') {
        row.verdict = body.p_verdict as PublishFake['verdict'];
        row.reason = typeof body.p_reason === 'string' ? body.p_reason : null;
        return answer(200, { id: row.id, verdict: row.verdict });
      }
      const issue = brickIssue(row.definition);
      if (issue) return answer(issue.code === '22023' ? 400 : 403, { ...issue, message: issue.message.replace('open_brick_publish', 'close_brick_publish') });
      row.verdict = 'passed';
      const creator = user.handle ?? 'Robin';
      shelf[row.game] = { owner: user.id, status: 'published', creator, definition: { ...row.definition, creator } };
      return answer(200, { id: row.game, status: 'published', creator, published_at: '2026-11-26T12:00:00+00:00' });
    }
    if (url.pathname === '/rest/v1/rpc/my_games') {
      const own = Object.entries(published)
        .filter(([, g]) => g.owner === user.id)
        .map(([id, g]) => ({ id, status: g.status ?? 'published', title: id, updated_at: '2026-11-23T12:00:00+00:00', published_at: '2026-11-23T12:00:00+00:00', clip_ready: false, preview: g.poster ? { poster: g.poster } : null }));
      return answer(200, own);
    }
    return answer(404, { message: 'not found' });
  });
  return { fetch: fetchImpl as unknown as typeof fetch, rows, calls, submissions, comments, publishes, published, shelf, brickPublishes };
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
  return { AI: fakeAi(), MEDIA: fakeBucket(), SUPABASE_URL: SUPABASE, SUPABASE_PUBLISHABLE_KEY: 'publishable-key', PHOTO_CHECK_SECRET: SECRET, ASSETS: fakeAssets(), ...parts };
}

/** v2.0 step 14d: every `look` picture of a deck (things, their modes, Dress options and rows), as the SQL reads them. */
export function deckLookArts(deck: Record<string, unknown>): unknown[] {
  const out: unknown[] = [];
  const look = (l: unknown) => {
    if (typeof l !== 'object' || l === null) return;
    const { art, segment, lit } = l as Record<string, unknown>;
    for (const v of [art, segment, lit]) if (v !== undefined) out.push(v);
  };
  const list = (v: unknown): Array<Record<string, unknown>> => (Array.isArray(v) ? (v as Array<Record<string, unknown>>) : []);
  for (const t of list(deck.things)) {
    look(t.look);
    for (const m of list(t.modes)) look(m.look);
  }
  for (const c of list(deck.cards)) {
    for (const o of list(c.options)) look(o.look);
    for (const row of list(c.more)) for (const o of list(row.options)) look(o.look);
  }
  return out;
}

const WEB_PUBLIC = fileURLToPath(new URL('../../web/public/', import.meta.url));
/**
 * v2.0 step 14d: the Pages project's static files as `env.ASSETS` answers them: the committed `packs.json` and
 * `library.json` (the real indexes, so a pack's slots and weights are the shipped ones); `down` throws, `missing` 404s.
 */
export function fakeAssets(options: { down?: boolean; missing?: boolean } = {}): AssetsBinding & { fetch: ReturnType<typeof vi.fn> } {
  return {
    fetch: vi.fn(async (input: Request | string) => {
      if (options.down) throw new TypeError('fetch failed');
      const path = new URL(typeof input === 'string' ? input : input.url).pathname;
      const file = path === '/packs/packs.json' ? 'packs/packs.json' : path === '/library/library.json' ? 'library/library.json' : null;
      if (!file || options.missing) return new Response('not found', { status: 404 });
      return new Response(readFileSync(`${WEB_PUBLIC}${file}`, 'utf8'), { status: 200, headers: { 'content-type': 'application/json' } });
    }),
  };
}

/** v2.0 step 14d: a Studio game as Studio publishes it (the Run starter under a Studio id, no preview). */
export function studioDeck(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  const deck = JSON.parse(readFileSync(fileURLToPath(new URL('../../../packages/deck/fixtures/run-hop.json', import.meta.url)), 'utf8')) as Record<string, unknown>;
  delete deck.preview;
  return { ...deck, id: 's-abcdefghij', title: 'Pond Hop', creator: 'robin_r', ...overrides };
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

/** v1.2 step 1: a valid runner game as the editor makes it (library paths only). */
export function runnerGame(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    id: 'c-abcdefghij',
    template: 'runner',
    version: '1.1.0',
    title: 'Ice Dash',
    creator: 'robin_r',
    source: 'engine',
    tags: ['silly'],
    length: 'short',
    assets: { runner: '/library/runner/runner/neon.svg', obstacle: '/library/runner/obstacle/neon.svg', jump: '/library/runner/jump/chip.wav', crash: '/library/runner/crash/chip.wav' },
    params: { speed: 6, gravity: 1, coins: true, theme: 'day' },
    texts: { title: 'Ice Dash', gameover: 'Ouch!' },
    levels: [{ pattern: 'flat', seed: 1 }],
    ...overrides,
  };
}

/** v1.2 step 1: the request the app sends to publish (JSON `{game, poster?}`). */
export function publishRequest(fields: unknown, options: { token?: string | null; method?: string; raw?: string } = {}): Request {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (options.token !== null) headers.authorization = `Bearer ${options.token ?? `token-${USER}`}`;
  const method = options.method ?? 'POST';
  return new Request('https://swipeandplay.pages.dev/api/games/publish', { method, headers, ...(method === 'GET' || method === 'HEAD' ? {} : { body: options.raw ?? JSON.stringify(fields) }) });
}

/** The request the app sends: the picture, its type, the player's token. */
export function checkRequest(bytes: Uint8Array, options: { type?: string; token?: string | null; method?: string; length?: string } = {}): Request {
  const headers: Record<string, string> = { 'content-type': options.type ?? 'image/png' };
  if (options.token !== null) headers.authorization = `Bearer ${options.token ?? `token-${USER}`}`;
  if (options.length) headers['content-length'] = options.length;
  const method = options.method ?? 'POST';
  return new Request('https://swipeandplay.pages.dev/api/photos/check', { method, headers, ...(method === 'GET' || method === 'HEAD' ? {} : { body: bytes as Uint8Array<ArrayBuffer> }) });
}
