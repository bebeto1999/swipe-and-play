import { describe, expect, it } from 'vitest';
import { SUBMISSION_MAX_BYTES, storedZip } from '@sap/shared';
import { sha256Hex } from './image';
import { SUBMISSION_CACHE_CONTROL, handleSubmissions } from './submissions';
import { OTHER, SECRET, USER, envWith, fakeBucket, fakeSupabase, type FakeUser } from './testing';

// Step 41: /api/submissions with R2 and Supabase faked (testing.ts follows the SQL's rules).
const ADULT: FakeUser = { id: USER, band: 'adult' };
const BUILD = storedZip([
  ['index.html', '<!doctype html><title>Lantern Leap</title><script src="sap-sdk.js"></script>'],
  ['game.js', 'SAP.ready()'],
]);
const URL_ = 'https://swipeandplay.pages.dev/api/submissions';

function form(over: Record<string, string | string[] | null> = {}, file: Uint8Array | null = BUILD): FormData {
  const data = new FormData();
  const fields: Record<string, string | string[] | null> = { title: 'Lantern Leap', moods: ['quick-reflex', 'silly'], length: 'short', category: 'runner', note: 'My first game', rights: 'yes', rules: 'yes', ...over };
  for (const [name, value] of Object.entries(fields)) {
    if (value === null) continue;
    for (const one of Array.isArray(value) ? value : [value]) data.append(name, one);
  }
  if (file) data.append('build', new Blob([file as Uint8Array<ArrayBuffer>], { type: 'application/zip' }), 'lantern-leap.zip');
  return data;
}

const post = (body: FormData | string, token: string | null = `token-${USER}`, headers: Record<string, string> = {}) =>
  new Request(URL_, { method: 'POST', body, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers } });

function setup(users: FakeUser[] = [ADULT], options: Parameters<typeof fakeSupabase>[1] = {}) {
  const supabase = fakeSupabase(users, options);
  const bucket = fakeBucket();
  const env = envWith({ MEDIA: bucket });
  const call = (request: Request) => handleSubmissions(request, env, { fetch: supabase.fetch });
  return { supabase, bucket, env, call };
}

describe('POST /api/submissions (step 41)', () => {
  it('stores a valid zip privately at submissions/<user>/<sha256>.zip and records it in review', async () => {
    const { call, bucket, supabase } = setup();
    const response = await call(post(form()));
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ submission: { id: 1, status: 'review', reused: false } });
    const key = `submissions/${USER}/${await sha256Hex(BUILD)}.zip`;
    expect([...bucket.objects.keys()]).toEqual([key]);
    expect(bucket.objects.get(key)?.options).toEqual({ httpMetadata: { contentType: 'application/zip', cacheControl: SUBMISSION_CACHE_CONTROL, contentDisposition: 'attachment' }, customMetadata: { sha256: await sha256Hex(BUILD) }, sha256: await sha256Hex(BUILD) });
    expect(Buffer.from(bucket.objects.get(key)?.bytes ?? []).equals(Buffer.from(BUILD))).toBe(true);
    // Recorded with the caller's own token and the service secret, the fields as the developer gave them.
    const open = supabase.calls.find((c) => c.path === '/rest/v1/rpc/open_submission');
    expect(open?.authorization).toBe(`Bearer token-${USER}`);
    expect(open?.body).toMatchObject({ p_secret: SECRET, p_build: { title: 'Lantern Leap', moods: ['quick-reflex', 'silly'], length: 'short', category: 'runner', note: 'My first game', files: 2, entry: 'index.html', bytes: BUILD.length, rights: true, rules: true } });
    expect(supabase.submissions[0]?.status).toBe('review');
    // Recorded BEFORE it was stored, closed after.
    const order = supabase.calls.map((c) => c.path).filter((p) => p.includes('submission'));
    expect(order).toEqual(['/rest/v1/rpc/open_submission', '/rest/v1/rpc/close_submission']);
  });

  it('the same zip again is the same submission: stored once, nothing counted', async () => {
    const { call, bucket, supabase } = setup();
    await call(post(form()));
    const again = await call(post(form({ title: 'Another name' })));
    expect(await again.json()).toEqual({ submission: { id: 1, status: 'review', reused: true } });
    expect(bucket.put).toHaveBeenCalledTimes(1);
    expect(supabase.submissions).toHaveLength(1);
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

  it('is for signed-in accounts of 16 and over: an anonymous adult, a teen, no band, a deleted account are refused (403) before the body is read', async () => {
    const users: FakeUser[] = [
      { id: USER, band: 'adult', anonymous: true },
      { id: OTHER, band: 'teen' },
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
    expect(supabase.calls.some((c) => c.path.includes('open_submission'))).toBe(false);
  });

  it('refuses a body over the cap by its declared length (413) and a zip over 15 MB by its size (413)', async () => {
    const { call, bucket } = setup();
    expect((await call(post('x', `token-${USER}`, { 'content-length': String(SUBMISSION_MAX_BYTES + 70 * 1024) }))).status).toBe(413);
    const big = new Uint8Array(SUBMISSION_MAX_BYTES + 1);
    big.set(BUILD.subarray(0, 4));
    const response = await call(post(form({}, big)));
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: 'too-big' });
    expect(bucket.put).not.toHaveBeenCalled();
  });

  it('names the fields that are missing or wrong (422 fields), nothing recorded', async () => {
    const { call, supabase } = setup();
    const response = await call(post(form({ title: '', moods: [], rights: null, category: 'shooter' }, null)));
    expect(response.status).toBe(422);
    const answer = (await response.json()) as { error: string; fields: string[] };
    expect(answer.error).toBe('fields');
    expect(answer.fields.sort()).toEqual(['build', 'category', 'moods', 'rights', 'title']);
    expect(supabase.calls.some((c) => c.path.includes('open_submission'))).toBe(false);
  });

  it('v2.0 step 9: refuses a title with another game’s name (422 fields: title) before anything is recorded', async () => {
    const { call, supabase } = setup();
    const response = await call(post(form({ title: 'Slither.io Night' })));
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error: 'fields', fields: ['title'] });
    expect(supabase.calls.some((c) => c.path.includes('open_submission'))).toBe(false);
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
    expect(supabase.calls.some((c) => c.path.includes('open_submission'))).toBe(false);
    expect(bucket.put).not.toHaveBeenCalled();
  });

  it('takes a zip of the build folder (index.html inside one folder)', async () => {
    const { call, supabase } = setup();
    const response = await call(post(form({}, storedZip([['lantern/index.html', 'x'], ['lantern/Build/game.wasm', 'w']]))));
    expect(response.status).toBe(200);
    expect(supabase.submissions[0]?.build).toMatchObject({ entry: 'lantern/index.html', files: 2 });
  });

  it('holds the daily limit from SQL: the 4th build of a day is refused (429) and not stored', async () => {
    const { call, bucket } = setup();
    for (let i = 0; i < 3; i += 1) expect((await call(post(form({}, storedZip([['index.html', `game ${i}`]]))))).status).toBe(200);
    const fourth = await call(post(form({}, storedZip([['index.html', 'game 4']]))));
    expect(fourth.status).toBe(429);
    expect(await fourth.json()).toEqual({ error: 'limit' });
    expect(bucket.objects.size).toBe(3);
  });

  it('a bucket that fails drops the submission and answers 503; Supabase out of reach is 503 too', async () => {
    const { call, bucket, supabase } = setup();
    bucket.put.mockRejectedValueOnce(new Error('R2 down'));
    const response = await call(post(form()));
    expect(response.status).toBe(503);
    expect(supabase.submissions).toHaveLength(0);
    const down = setup([ADULT], { down: true });
    expect((await down.call(post(form()))).status).toBe(503);
  });

  it('answers not-configured without its bindings and secrets, and 405 to other methods', async () => {
    const supabase = fakeSupabase([ADULT]);
    for (const missing of ['MEDIA', 'PHOTO_CHECK_SECRET', 'SUPABASE_URL'] as const) {
      const response = await handleSubmissions(post(form()), envWith({ [missing]: undefined }), { fetch: supabase.fetch });
      expect(response.status, missing).toBe(503);
    }
    const put = await handleSubmissions(new Request(URL_, { method: 'PUT' }), envWith(), { fetch: supabase.fetch });
    expect(put.status).toBe(405);
    expect(put.headers.get('allow')).toBe('GET, POST, DELETE');
  });
});

describe('GET /api/submissions (step 41: one list for builds and creator games)', () => {
  it('lists the caller’s own builds and creator games, nobody else’s; any signed-in player (a guest too)', async () => {
    const game = { kind: 'game', id: 'c-abc', title: 'Dune Dash', status: 'review', reason: null, verdict: null, game: 'c-abc', created_at: 'x', updated_at: 'x' };
    const { call } = setup([ADULT, { id: OTHER, anonymous: true }], { creatorGames: { [OTHER]: [game] } });
    await call(post(form()));
    const mine = await call(new Request(URL_, { headers: { authorization: `Bearer token-${USER}` } }));
    expect(mine.status).toBe(200);
    expect(((await mine.json()) as { submissions: Array<{ kind: string; title: string; status: string }> }).submissions).toEqual([expect.objectContaining({ kind: 'build', title: 'Lantern Leap', status: 'review' })]);
    const guest = await call(new Request(URL_, { headers: { authorization: `Bearer token-${OTHER}` } }));
    expect(await guest.json()).toEqual({ submissions: [game] });
    expect((await call(new Request(URL_))).status).toBe(401);
  });
});

describe('DELETE /api/submissions (step 41: Delete my data)', () => {
  it('deletes the caller’s zips under submissions/<user>/ and nothing else', async () => {
    const { call, bucket } = setup();
    await call(post(form()));
    bucket.objects.set(`submissions/${OTHER}/${'a'.repeat(64)}.zip`, { bytes: new Uint8Array(1), options: {} });
    bucket.objects.set(`photos/${USER}/${'b'.repeat(64)}.png`, { bytes: new Uint8Array(1), options: {} });
    const response = await call(new Request(URL_, { method: 'DELETE', headers: { authorization: `Bearer token-${USER}` } }));
    expect(await response.json()).toEqual({ deleted: 1 });
    expect([...bucket.objects.keys()].sort()).toEqual([`photos/${USER}/${'b'.repeat(64)}.png`, `submissions/${OTHER}/${'a'.repeat(64)}.zip`]);
    expect((await call(new Request(URL_, { method: 'DELETE' }))).status).toBe(401);
  });
});
