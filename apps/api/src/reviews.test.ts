import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NEW_CREATOR_DAYS, REVIEW_MAX_BYTES, REVIEW_REASONS, REVIEW_REASONS_MAX, REVIEW_REASON_TEXT_MAX, REVIEW_STALE_MINUTES, REVIEW_STATUSES, REVIEWS_PER_DAY, REVIEWS_PER_DAY_NEW, storedZip } from '@sap/shared';
import { sha256Hex } from './image';
import { REVIEW_CACHE_CONTROL, handleReviews } from './reviews';
import { OTHER, SECRET, USER, envWith, fakeBucket, fakeSupabase, type FakeUser } from './testing';

// The merge, step 7: /api/reviews with R2 and Supabase faked (testing.ts follows the SQL's rules).
const ADULT: FakeUser = { id: USER, band: 'adult' };
const TEEN: FakeUser = { id: OTHER, band: 'teen' };
const BUILD = storedZip([
  ['index.html', '<!doctype html><title>Lantern Leap</title><script src="sap-sdk.js"></script><script src="game.js"></script>'],
  ['game.js', 'SAP.ready()'],
  ['swipeandplay.json', '{"id":"lantern-leap","title":"Lantern Leap","length":"short","moods":["silly"]}'],
]);
const URL_ = 'https://swipeandplay.pages.dev/api/reviews';

function form(over: Record<string, string | null> = {}, file: Uint8Array | null = BUILD): FormData {
  const data = new FormData();
  const fields: Record<string, string | null> = { rules: 'yes', ...over };
  for (const [name, value] of Object.entries(fields)) if (value !== null) data.append(name, value);
  if (file) data.append('build', new Blob([file as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), 'lantern-leap.zip');
  return data;
}

const post = (body: FormData | string, token: string | null = `token-${USER}`, headers: Record<string, string> = {}) =>
  new Request(URL_, { method: 'POST', body, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers } });

function setup(users: FakeUser[] = [ADULT], options: Parameters<typeof fakeSupabase>[1] = {}) {
  const supabase = fakeSupabase(users, options);
  const bucket = fakeBucket();
  const env = envWith({ MEDIA: bucket });
  const call = (request: Request) => handleReviews(request, env, { fetch: supabase.fetch });
  return { supabase, bucket, env, call };
}

describe('POST /api/reviews (the merge, step 7)', () => {
  it('stores a valid build privately at reviews/<user>/<sha256>.zip and queues it (202)', async () => {
    const { call, bucket, supabase } = setup();
    const response = await call(post(form()));
    expect(response.status).toBe(202);
    const sha = await sha256Hex(BUILD);
    const id = supabase.reviews[0]?.id;
    expect(await response.json()).toEqual({ review: { id, status: 'queued', reused: false } });
    const key = `reviews/${USER}/${sha}.zip`;
    expect([...bucket.objects.keys()]).toEqual([key]);
    expect(bucket.objects.get(key)?.options).toEqual({ httpMetadata: { contentType: 'application/zip', cacheControl: REVIEW_CACHE_CONTROL, contentDisposition: 'attachment' }, customMetadata: { sha256: sha }, sha256: sha });
    expect(Buffer.from(bucket.objects.get(key)?.bytes ?? []).equals(Buffer.from(BUILD))).toBe(true);
    // Recorded with the caller's own token and the service secret: the zip's hash and size, nothing else.
    const open = supabase.calls.find((c) => c.path === '/rest/v1/rpc/open_review');
    expect(open?.authorization).toBe(`Bearer token-${USER}`);
    expect(open?.body).toEqual({ p_secret: SECRET, p_build: { sha256: sha, bytes: BUILD.length } });
    expect(supabase.reviews[0]?.status).toBe('queued');
    // Recorded BEFORE it was stored, closed after.
    const order = supabase.calls.map((c) => c.path).filter((p) => p.includes('review'));
    expect(order).toEqual(['/rest/v1/rpc/open_review', '/rest/v1/rpc/close_review']);
    expect(supabase.calls.find((c) => c.path === '/rest/v1/rpc/close_review')?.body).toEqual({ p_secret: SECRET, p_id: id, p_stored: true });
  });

  it('takes a teen account (13 to 15): the age rule on pictures is the review job’s', async () => {
    const { call, bucket } = setup([TEEN]);
    const response = await call(post(form(), `token-${OTHER}`));
    expect(response.status).toBe(202);
    expect([...bucket.objects.keys()]).toEqual([`reviews/${OTHER}/${await sha256Hex(BUILD)}.zip`]);
  });

  it('the same zip again is the same review: stored once, nothing counted', async () => {
    const { call, bucket, supabase } = setup();
    await call(post(form()));
    const again = await call(post(form()));
    expect(again.status).toBe(202);
    expect(await again.json()).toEqual({ review: { id: supabase.reviews[0]?.id, status: 'queued', reused: true } });
    expect(bucket.put).toHaveBeenCalledTimes(1);
    expect(supabase.reviews).toHaveLength(1);
  });

  it('a review the job could not finish (error), sent again, is stored again and queued, not counted twice', async () => {
    const { call, bucket, supabase } = setup([ADULT], { reviewLimit: 1 });
    await call(post(form()));
    const row = supabase.reviews[0];
    if (!row) throw new Error('no review');
    row.status = 'error';
    const again = await call(post(form()));
    expect(again.status).toBe(202);
    expect(await again.json()).toEqual({ review: { id: row.id, status: 'queued', reused: true } });
    expect(bucket.put).toHaveBeenCalledTimes(2);
    expect(supabase.reviews).toHaveLength(1);
  });

  it('game updates (2026-12-14): `replaces` names the caller’s own game in the feed and goes to open_review with the zip’s facts; the review is queued as any build', async () => {
    const { call, supabase, bucket } = setup([ADULT], { published: { 'u-0123456789ab': { owner: USER } } });
    const response = await call(post(form({ replaces: 'u-0123456789ab' })));
    expect(response.status).toBe(202);
    const sha = await sha256Hex(BUILD);
    expect(await response.json()).toEqual({ review: { id: supabase.reviews[0]?.id, status: 'queued', reused: false } });
    expect(supabase.calls.find((c) => c.path === '/rest/v1/rpc/open_review')?.body).toEqual({ p_secret: SECRET, p_build: { sha256: sha, bytes: BUILD.length, replaces: 'u-0123456789ab' } });
    expect(supabase.reviews[0]?.replaces).toBe('u-0123456789ab');
    expect([...bucket.objects.keys()]).toEqual([`reviews/${USER}/${sha}.zip`]);
    // The list says what the review replaces.
    const mine = await call(new Request(URL_, { headers: { authorization: `Bearer token-${USER}` } }));
    expect(await mine.json()).toEqual({ reviews: [{ id: supabase.reviews[0]?.id, title: null, status: 'queued', reasons: [], game: null, created_at: '2026-12-08T10:00:00+00:00', replaces: 'u-0123456789ab' }] });
  });

  it('game updates: an update its game cannot take is said so (409), nothing stored, and never sent as a new game instead', async () => {
    const published = { 'u-0123456789ab': { owner: USER, status: 'review' as const }, 'u-ffffffffffff': { owner: OTHER } };
    const cases: Array<[string, string]> = [
      ['u-000000000001', 'update-gone'], // no such game
      ['u-ffffffffffff', 'update-gone'], // somebody else's
      ['u-0123456789ab', 'update-held'], // the caller's, held by a report
    ];
    for (const [replaces, error] of cases) {
      const { call, supabase, bucket } = setup([ADULT], { published });
      const response = await call(post(form({ replaces })));
      expect(response.status, replaces).toBe(409);
      expect(await response.json()).toEqual({ error });
      expect(supabase.reviews).toHaveLength(0);
      expect(bucket.put).not.toHaveBeenCalled();
      expect(supabase.calls.filter((c) => c.path === '/rest/v1/rpc/open_review')).toHaveLength(1);
    }
    // Not a game id at all: a field problem, before anything is asked.
    for (const replaces of ['lantern-leap', 'u-0123456789AB', '']) {
      const { call, supabase } = setup([ADULT], { published });
      const response = await call(post(form({ replaces })));
      expect(response.status, replaces).toBe(422);
      expect(await response.json()).toEqual({ error: 'fields', fields: ['replaces'] });
      expect(supabase.calls.some((c) => c.path === '/rest/v1/rpc/open_review')).toBe(false);
    }
  });

  it('game updates: the exact build a game played before a newer one replaced it is refused as an update (409 update-same); the live build answers its review', async () => {
    const { call, supabase, bucket } = setup([ADULT], { published: { 'u-0123456789ab': { owner: USER, build: 'u-aaaaaaaaaaaa' } } });
    await call(post(form()));
    const row = supabase.reviews[0];
    if (!row) throw new Error('no review');
    Object.assign(row, { status: 'published', game: 'u-0123456789ab' });
    const older = await call(post(form({ replaces: 'u-0123456789ab' })));
    expect(older.status).toBe(409);
    expect(await older.json()).toEqual({ error: 'update-same' });
    // The same zip when it IS the build the game plays: its review, as before.
    supabase.published['u-0123456789ab'] = { owner: USER, build: 'u-000000000000' };
    const live = await call(post(form({ replaces: 'u-0123456789ab' })));
    expect(live.status).toBe(202);
    expect(await live.json()).toEqual({ review: { id: row.id, status: 'published', reused: true } });
    expect(bucket.put).toHaveBeenCalledTimes(1);
    expect(supabase.reviews).toHaveLength(1);
  });

  it('game updates: a database without the migration yet refuses the field; the upload answers 503, never a second game', async () => {
    const { call, supabase, bucket } = setup([ADULT], { published: { 'u-0123456789ab': { owner: USER } }, beforeGameUpdates: true });
    const response = await call(post(form({ replaces: 'u-0123456789ab' })));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'unavailable' });
    expect(supabase.reviews).toHaveLength(0);
    expect(bucket.put).not.toHaveBeenCalled();
    // A new game goes through as before.
    expect((await call(post(form()))).status).toBe(202);
  });

  it('refuses a request without a session, or with one that is not a live session (401)', async () => {
    const { call, bucket } = setup();
    for (const token of [null, 'not.a.session']) {
      const response = await call(post(form(), token));
      expect(response.status, String(token)).toBe(401);
      expect(await response.json()).toEqual({ error: 'session' });
    }
    expect(bucket.put).not.toHaveBeenCalled();
  });

  it('is for signed-in accounts of 13 and over: an anonymous session (even an adult’s), no band, a deleted account are refused (403) before the body is read', async () => {
    const users: FakeUser[] = [
      { id: USER, band: 'adult', anonymous: true },
      { id: OTHER, band: 'teen', anonymous: true },
      { id: '11111111-2222-4333-8444-555555555555', band: null },
      { id: '66666666-7777-4888-8999-aaaaaaaaaaaa', band: 'adult', deleted: true },
    ];
    const { call, bucket, supabase } = setup(users);
    for (const user of users) {
      const response = await call(post(form(), `token-${user.id}`));
      expect(response.status, user.id).toBe(403);
      expect(await response.json()).toEqual({ error: 'not-allowed' });
    }
    expect(bucket.put).not.toHaveBeenCalled();
    expect(supabase.calls.some((c) => c.path.includes('open_review'))).toBe(false);
  });

  it('refuses a body over the cap by its declared length (413) and a zip over 15 MB by its size (413)', async () => {
    const { call, bucket, supabase } = setup();
    expect((await call(post('x', `token-${USER}`, { 'content-length': String(REVIEW_MAX_BYTES + 70 * 1024) }))).status).toBe(413);
    const big = new Uint8Array(REVIEW_MAX_BYTES + 1);
    big.set(BUILD.subarray(0, 4));
    const response = await call(post(form({}, big)));
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: 'too-big' });
    expect(bucket.put).not.toHaveBeenCalled();
    expect(supabase.calls.some((c) => c.path.includes('open_review'))).toBe(false);
  });

  it('names the fields that are missing (422 fields): the build and the rules tick, nothing recorded', async () => {
    const { call, supabase } = setup();
    const response = await call(post(form({ rules: null }, null)));
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error: 'fields', fields: ['rules', 'build'] });
    const notTicked = await call(post(form({ rules: 'no' })));
    expect(await notTicked.json()).toEqual({ error: 'fields', fields: ['rules'] });
    const notAForm = await call(post('just text', `token-${USER}`, { 'content-type': 'multipart/form-data; boundary=x' }));
    expect(notAForm.status).toBe(422);
    expect(supabase.calls.some((c) => c.path.includes('open_review'))).toBe(false);
  });

  it('checks the zip before anything is recorded: not a zip, a path that climbs out, no index.html, a native app (422 zip)', async () => {
    const { call, supabase, bucket } = setup();
    const cases: Array<[Uint8Array, string]> = [
      [new TextEncoder().encode('not a zip at all, a page'), 'not-a-zip'],
      [storedZip([['../escape.js', 'x'], ['index.html', 'x']]), 'unsafe-path'],
      [storedZip([['game.html', 'x']]), 'no-index'],
      [storedZip([['Lantern.exe', 'MZ']]), 'native'],
    ];
    for (const [bytes, problem] of cases) {
      const response = await call(post(form({}, bytes)));
      expect(response.status, problem).toBe(422);
      expect(await response.json()).toEqual({ error: 'zip', problem });
    }
    expect(supabase.calls.some((c) => c.path.includes('open_review'))).toBe(false);
    expect(bucket.put).not.toHaveBeenCalled();
  });

  it(`holds the daily limit from SQL: the ${REVIEWS_PER_DAY + 1}th build of a day is refused (429) and not stored`, async () => {
    const { call, bucket } = setup();
    for (let i = 0; i < REVIEWS_PER_DAY; i += 1) expect((await call(post(form({}, storedZip([['index.html', `game ${i}`]]))))).status).toBe(202);
    const over = await call(post(form({}, storedZip([['index.html', 'one too many']]))));
    expect(over.status).toBe(429);
    expect(await over.json()).toEqual({ error: 'limit' });
    expect(bucket.objects.size).toBe(REVIEWS_PER_DAY);
    // A zip already sent still answers past the limit.
    expect((await call(post(form({}, storedZip([['index.html', 'game 0']]))))).status).toBe(202);
  });

  it('a bucket that fails drops the review and answers 503; Supabase out of reach is 503 too', async () => {
    const { call, bucket, supabase } = setup();
    bucket.put.mockRejectedValueOnce(new Error('R2 down'));
    const response = await call(post(form()));
    expect(response.status).toBe(503);
    expect(await response.json()).toEqual({ error: 'unavailable' });
    expect(supabase.reviews).toHaveLength(0);
    expect(supabase.calls.find((c) => c.path === '/rest/v1/rpc/close_review')?.body).toMatchObject({ p_stored: false });
    const down = setup([ADULT], { down: true });
    expect((await down.call(post(form()))).status).toBe(503);
  });

  it('answers not-configured without its bindings and secrets, and 405 to other methods', async () => {
    const supabase = fakeSupabase([ADULT]);
    for (const missing of ['MEDIA', 'PHOTO_CHECK_SECRET', 'SUPABASE_URL', 'SUPABASE_PUBLISHABLE_KEY'] as const) {
      const response = await handleReviews(post(form()), envWith({ [missing]: undefined }), { fetch: supabase.fetch });
      expect(response.status, missing).toBe(503);
      expect(await response.json()).toEqual({ error: 'not-configured' });
    }
    const put = await handleReviews(new Request(URL_, { method: 'PUT' }), envWith(), { fetch: supabase.fetch });
    expect(put.status).toBe(405);
    expect(put.headers.get('allow')).toBe('GET, POST, DELETE');
  });
});

describe('GET /api/reviews (the merge, step 7)', () => {
  it('lists the caller’s own reviews (never one still uploading), nobody else’s; any signed-in player', async () => {
    const guest: FakeUser = { id: '22222222-3333-4444-8555-666666666666', anonymous: true };
    const { call, supabase } = setup([ADULT, TEEN, guest]);
    await call(post(form()));
    await call(post(form({}, storedZip([['index.html', 'second']]))));
    const [first, second] = supabase.reviews;
    if (!first || !second) throw new Error('no reviews');
    Object.assign(first, { status: 'refused', title: 'Lantern Leap', reasons: [{ reason: 'words' }] });
    second.status = 'uploading';
    const mine = await call(new Request(URL_, { headers: { authorization: `Bearer token-${USER}` } }));
    expect(mine.status).toBe(200);
    expect(await mine.json()).toEqual({ reviews: [{ id: first.id, title: 'Lantern Leap', status: 'refused', reasons: [{ reason: 'words' }], game: null, created_at: '2026-12-08T10:00:00+00:00', replaces: null }] });
    for (const other of [TEEN, guest]) {
      const theirs = await call(new Request(URL_, { headers: { authorization: `Bearer token-${other.id}` } }));
      expect(await theirs.json()).toEqual({ reviews: [] });
    }
    expect((await call(new Request(URL_))).status).toBe(401);
    expect((await call(new Request(URL_, { headers: { authorization: 'Bearer not.a.session' } }))).status).toBe(401);
  });
});

describe('DELETE /api/reviews (the merge, step 7: Delete my data)', () => {
  it('deletes the caller’s zips under reviews/<user>/ and nothing else', async () => {
    const { call, bucket } = setup();
    await call(post(form()));
    bucket.objects.set(`reviews/${OTHER}/${'a'.repeat(64)}.zip`, { bytes: new Uint8Array(1), options: {} });
    bucket.objects.set(`submissions/${USER}/${'b'.repeat(64)}.zip`, { bytes: new Uint8Array(1), options: {} });
    bucket.objects.set(`games/u-0123456789ab/index.html`, { bytes: new Uint8Array(1), options: {} });
    const response = await call(new Request(URL_, { method: 'DELETE', headers: { authorization: `Bearer token-${USER}` } }));
    expect(await response.json()).toEqual({ deleted: 1 });
    expect([...bucket.objects.keys()].sort()).toEqual(['games/u-0123456789ab/index.html', `reviews/${OTHER}/${'a'.repeat(64)}.zip`, `submissions/${USER}/${'b'.repeat(64)}.zip`]);
    expect((await call(new Request(URL_, { method: 'DELETE' }))).status).toBe(401);
  });

  it('also deletes the files of the caller’s published studio games, and no one else’s', async () => {
    const { call, bucket, supabase } = setup();
    await call(post(form()));
    const [mine] = supabase.reviews;
    if (!mine) throw new Error('no review');
    Object.assign(mine, { status: 'published', game: 'u-0123456789ab' });
    for (const key of ['games/u-0123456789ab/index.html', 'games/u-0123456789ab/game.js', 'games/u-ffffffffffff/index.html']) bucket.objects.set(key, { bytes: new Uint8Array(1), options: {} });
    const response = await call(new Request(URL_, { method: 'DELETE', headers: { authorization: `Bearer token-${USER}` } }));
    expect(await response.json()).toEqual({ deleted: 3 });
    expect([...bucket.objects.keys()]).toEqual(['games/u-ffffffffffff/index.html']);
  });

  it('game updates: an updated game’s files go too: every published review’s own build, the one the game plays and the earlier ones', async () => {
    const { call, bucket, supabase } = setup([ADULT], { published: { 'u-0123456789ab': { owner: USER } } });
    await call(post(form()));
    await call(post(form({ replaces: 'u-0123456789ab' }, storedZip([['index.html', 'second']]))));
    await call(post(form({}, storedZip([['index.html', 'third']]))));
    const [first, update, refused] = supabase.reviews;
    if (!first || !update || !refused) throw new Error('no reviews');
    // The first review made the game; the update's build lives under its own review's id; a refused review has none.
    Object.assign(first, { id: '01234567-89ab-4000-8000-000000000001', status: 'published', game: 'u-0123456789ab' });
    Object.assign(update, { id: 'aaaaaaaa-aaaa-4000-8000-000000000002', status: 'published', game: 'u-0123456789ab' });
    Object.assign(refused, { id: 'bbbbbbbb-bbbb-4000-8000-000000000003', status: 'refused', reasons: [{ reason: 'title' }] });
    for (const key of ['games/u-0123456789ab/index.html', 'games/u-aaaaaaaaaaaa/index.html', 'games/u-aaaaaaaaaaaa/game.js', 'games/u-bbbbbbbbbbbb/index.html', 'games/u-ffffffffffff/index.html']) bucket.objects.set(key, { bytes: new Uint8Array(1), options: {} });
    const response = await call(new Request(URL_, { method: 'DELETE', headers: { authorization: `Bearer token-${USER}` } }));
    // 3 zips, the first build's page, the update's two files; a refused review's id and another player's game are left alone.
    expect(await response.json()).toEqual({ deleted: 6 });
    expect([...bucket.objects.keys()].sort()).toEqual(['games/u-bbbbbbbbbbbb/index.html', 'games/u-ffffffffffff/index.html']);
  });

  it('deletes page by page', async () => {
    const { call, bucket } = setup();
    for (let i = 0; i < 1500; i += 1) bucket.objects.set(`reviews/${USER}/${i.toString(16).padStart(64, '0')}.zip`, { bytes: new Uint8Array(1), options: {} });
    const response = await call(new Request(URL_, { method: 'DELETE', headers: { authorization: `Bearer token-${USER}` } }));
    expect(await response.json()).toEqual({ deleted: 1500 });
    expect(bucket.delete).toHaveBeenCalledTimes(2);
    expect(bucket.objects.size).toBe(0);
  });
});

describe('the reviews migration spells the shared names (packages/shared/src/reviews.ts)', () => {
  const sql = readFileSync(join(__dirname, '..', '..', '..', 'supabase', 'migrations', '20261208030000_reviews.sql'), 'utf8');
  const list = (marker: RegExp): string[] => [...(marker.exec(sql)?.[1] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1] ?? '');

  it('the statuses, the reasons, their limits, the daily limit, the stale time, the size and the key', () => {
    expect(list(/status text not null default 'uploading' check \(status in \(([^)]*)\)\)/)).toEqual([...REVIEW_STATUSES]);
    // Remix, rethought (2026-12-16): 'voice' and 'remix' joined in 20261216020000_remix.sql, whose list is the one in force.
    expect(list(/v_known constant text\[\] := array\[([^\]]*)\]/)).toEqual(REVIEW_REASONS.slice(0, 8));
    const remixSql = readFileSync(join(__dirname, '..', '..', '..', 'supabase', 'migrations', '20261216020000_remix.sql'), 'utf8');
    expect([...(/v_known constant text\[\] := array\[([^\]]*)\]/.exec(remixSql)?.[1] ?? '').matchAll(/'([^']+)'/g)].map((m) => m[1])).toEqual([...REVIEW_REASONS]);
    expect(sql).toContain(`jsonb_array_length(reasons) <= ${REVIEW_REASONS_MAX})`);
    expect(sql).toContain(`continue when jsonb_array_length(v_out) >= ${REVIEW_REASONS_MAX};`);
    expect(sql).toContain(`, ${REVIEW_REASON_TEXT_MAX})), '')`);
    expect(sql).toMatch(new RegExp(`when 'reviews_per_day' then ${REVIEWS_PER_DAY} `));
    // 2026-12-09: the new creator's limit, in the migration that redefines the knobs and open_review.
    const newCreators = readFileSync(join(__dirname, '..', '..', '..', 'supabase', 'migrations', '20261209040000_new_creators.sql'), 'utf8');
    expect(newCreators).toMatch(new RegExp(`when 'reviews_per_day' then ${REVIEWS_PER_DAY} `));
    expect(newCreators).toMatch(new RegExp(`when 'reviews_per_day_new' then ${REVIEWS_PER_DAY_NEW} `));
    expect(newCreators).toMatch(new RegExp(`when 'new_creator_days' then ${NEW_CREATOR_DAYS} `));
    expect(sql).toContain(`v_stale constant interval := interval '${REVIEW_STALE_MINUTES} minutes';`);
    expect(sql).toContain(`bytes integer not null check (bytes between 22 and ${REVIEW_MAX_BYTES})`);
    expect(sql).toContain(`v_bytes not between 22 and ${REVIEW_MAX_BYTES} then`);
    expect(sql).toContain("constraint reviews_key check (key = 'reviews/' || user_id::text || '/' || sha256 || '.zip')");
    expect(sql).toContain("constraint = 'reviews_daily_limit'");
  });

  it('the upload calls are the service secret’s and the caller’s; the job’s calls are the job secret’s alone', () => {
    for (const fn of ['public.open_review(text, jsonb)', 'public.close_review(text, uuid, boolean)', 'public.my_reviews()']) {
      expect(sql).toContain(`revoke all on function ${fn} from public, anon;`);
      expect(sql).toContain(`grant execute on function ${fn} to authenticated;`);
    }
    for (const fn of ['public.claim_review(text)', 'public.finish_review(text, uuid, text, jsonb, jsonb)']) {
      expect(sql).toContain(`revoke all on function ${fn} from public;`);
      expect(sql).toContain(`grant execute on function ${fn} to anon, authenticated;`);
    }
    expect(sql.match(/private\.photo_check_secret_ok\(p_secret\)/g)).toHaveLength(2);
    expect(sql.match(/private\.review_job_secret_ok\(p_secret\)/g)).toHaveLength(2);
    expect(sql).toContain('revoke all on table public.reviews from public, anon, authenticated;');
    expect(sql).toContain('alter table public.reviews enable row level security;');
    expect(sql).toContain('for update of r skip locked;');
    // The last delete_my_data takes the reviews.
    expect(sql.slice(sql.lastIndexOf('create or replace function public.delete_my_data()'))).toContain('delete from public.reviews where user_id = v_user;');
  });
});
