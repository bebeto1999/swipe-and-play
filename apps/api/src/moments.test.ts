import { describe, expect, it, vi } from 'vitest';
import { MOMENTS_PER_DAY, momentPieceKey } from '@sap/shared/moments';
import { unsealPiece } from '@sap/shared/preview';
import { handleMoment, handleMoments } from './moments';
import { handlePhotoDelete } from './photoDelete';
import { PREVIEW_PIECE_TYPE } from './previews';
import { REVIEW_CACHE_CONTROL } from './reviews';
import { OTHER, SECRET, USER, envWith, fakeBucket, fakeSupabase, type FakeUser } from './testing';

// Part 6: POST /api/moments and DELETE /api/moments/<id> with R2 and Supabase faked. The fake follows
// 20261210090000_moments.sql's open_moment (the claim is the DATABASE's: a fresh best, record or top-3 place matching
// the score), close_moment and delete_moment; auth and the profile are testing.ts's.
const ADULT: FakeUser = { id: USER, band: 'adult' };
const TEEN: FakeUser = { id: OTHER, band: 'teen' };
const URL_ = 'https://swipeandplay.pages.dev/api/moments';

const pad = (head: number[], size = 256) => {
  const out = new Uint8Array(size);
  out.set(head);
  for (let i = head.length; i < size; i += 1) out[i] = (i * 7) & 0xff;
  return out;
};
const WEBM = pad([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d]);
const MP4 = pad([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);

type Part = [name: string, bytes: Uint8Array, type: string];
const CLIP: Part = ['clip', WEBM, 'video/webm;codecs=vp9,opus'];
const FACE: Part = ['face', WEBM, 'video/webm'];
function form(parts: Part[], fields: Record<string, string> = {}): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries({ game: 'paintgrab', score: '4210', kind: 'record', clipMs: '15000', ...fields })) data.append(name, value);
  for (const [name, bytes, type] of parts) data.append(name, new Blob([bytes as Uint8Array<ArrayBuffer>], { type }), `${name}.bin`);
  return data;
}
const withFace = (extra: Record<string, string> = {}) => form([CLIP, FACE], { consent: 'yes', corner: 'top-right', mirror: 'yes', faceMs: '9800', ...extra });
const post = (body: FormData, token: string | null = `token-${USER}`, headers: Record<string, string> = {}) =>
  new Request(URL_, { method: 'POST', body, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers } });

interface Moment { id: string; user: string; game: string; score: number; status: string; seal: string; upload: Record<string, unknown>; video: string | null; poster: string | null }

/** The database's facts: the fresh claims each player holds (game -> score -> kind and caption). */
const CLAIMS: Record<string, Record<string, Record<number, { kind: string; caption: string }>>> = {
  [USER]: { paintgrab: { 4210: { kind: 'record', caption: "beat @awa's record on Paint Grab" } } },
  [OTHER]: { paintgrab: { 900: { kind: 'best', caption: 'new best on Paint Grab: 900' } } },
};

function setup(users: FakeUser[] = [ADULT], options: { handle?: boolean } = {}) {
  const base = fakeSupabase(users);
  const moments: Moment[] = [];
  const opens: string[] = [];
  const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  let n = 0;
  const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    const token = new Headers(init?.headers).get('authorization')?.replace(/^Bearer /, '') ?? '';
    const user = users.find((u) => `token-${u.id}` === token);
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {};
    if (url.pathname === '/rest/v1/rpc/open_moment' && user) {
      if (body.p_secret !== SECRET) return answer(403, { code: '42501', message: 'open_moment: only the upload function opens a moment' });
      if (options.handle === false) return answer(403, { code: '42501', message: 'open_moment: moments are for signed-in players of 13 and over with a handle' });
      const upload = body.p_upload as Record<string, unknown>;
      const pieces = upload.pieces as Array<{ name: string; type: string; bytes: number }>;
      if (typeof upload.score !== 'number') return answer(400, { code: '22023', message: 'open_moment: score' });
      if (pieces.some((p) => p.name === 'face') && user.band !== 'adult') return answer(403, { code: '42501', message: 'open_moment: age', hint: 'age' });
      if (upload.game !== 'paintgrab') return answer(404, { code: 'P0002', message: 'open_moment: no published game' });
      const claim = CLAIMS[user.id]?.[String(upload.game)]?.[upload.score];
      if (!claim) return answer(400, { code: '55000', message: 'open_moment: claim', hint: 'claim' });
      if (moments.some((m) => m.user === user.id && m.score === upload.score && m.status !== 'gone')) return answer(400, { code: '55000', message: 'open_moment: posted', hint: 'posted' });
      if (opens.filter((o) => o === user.id).length >= MOMENTS_PER_DAY) return answer(400, { code: '23514', message: 'moment limit: at most 3 moments a day per player' });
      n += 1;
      const id = `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
      moments.push({ id, user: user.id, game: String(upload.game), score: upload.score, status: 'uploading', seal: String(upload.seal), upload, video: null, poster: null });
      opens.push(user.id);
      return answer(200, { id, status: 'uploading', kind: claim.kind, caption: claim.caption, pieces: pieces.map((p) => ({ ...p, key: momentPieceKey(user.id, id, p.name) })) });
    }
    if (url.pathname === '/rest/v1/rpc/close_moment' && user) {
      const moment = moments.find((m) => m.id === body.p_id && m.user === user.id);
      if (!body.p_stored) {
        if (moment?.status === 'uploading') {
          moments.splice(moments.indexOf(moment), 1);
          opens.splice(opens.lastIndexOf(user.id), 1);
        }
        return answer(200, { id: body.p_id, status: 'gone' });
      }
      if (!moment) return answer(404, { code: 'P0002', message: 'close_moment: none' });
      moment.status = 'queued';
      return answer(200, { id: moment.id, status: 'queued' });
    }
    if (url.pathname === '/rest/v1/rpc/delete_moment' && user) {
      if (body.p_secret !== SECRET) return answer(403, { code: '42501', message: 'delete_moment: only the upload function deletes a moment' });
      const moment = moments.find((m) => m.id === body.p_id && m.user === user.id);
      if (!moment) return answer(404, { code: 'P0002', message: 'delete_moment: no moment of this player' });
      moments.splice(moments.indexOf(moment), 1);
      return answer(200, { id: moment.id, user: user.id, video: moment.video, poster: moment.poster });
    }
    return base.fetch(input, init);
  });
  const bucket = fakeBucket();
  const env = envWith({ MEDIA: bucket });
  const deps = { fetch: fetchImpl as unknown as typeof fetch };
  const call = (request: Request) => handleMoments(request, env, deps);
  const del = (id: string, token: string | null = `token-${USER}`) =>
    handleMoment(new Request(`${URL_}/${id}`, { method: 'DELETE', headers: token ? { authorization: `Bearer ${token}` } : {} }), env, deps, id);
  const rpcCalls = () => fetchImpl.mock.calls.map(([input]) => new URL(String(input)).pathname).filter((p) => p.startsWith('/rest/v1/rpc/'));
  return { moments, bucket, env, call, del, fetchImpl, rpcCalls };
}

describe('POST /api/moments (part 6)', () => {
  it('seals the clip with the upload’s own key, stores it privately and queues it; the caption is the database’s (202)', async () => {
    const { call, bucket, moments } = setup();
    // The app's hint says crown: the database decides (record) and writes the words.
    const response = await call(post(form([CLIP], { kind: 'crown' })));
    expect(response.status).toBe(202);
    const moment = moments[0]!;
    expect(await response.json()).toEqual({ moment: { id: moment.id, status: 'queued', kind: 'record', caption: "beat @awa's record on Paint Grab" } });
    const key = `reviews/${USER}/moments/${moment.id}/clip.sealed`;
    expect([...bucket.objects.keys()]).toEqual([key]);
    const stored = bucket.objects.get(key)!;
    expect(Buffer.from(stored.bytes).includes(Buffer.from(WEBM.subarray(0, 64)))).toBe(false);
    expect([...await unsealPiece(moment.seal, key, stored.bytes)]).toEqual([...WEBM]);
    expect(stored.options).toEqual({ httpMetadata: { contentType: PREVIEW_PIECE_TYPE, cacheControl: REVIEW_CACHE_CONTROL, contentDisposition: 'attachment' } });
    // The score as a number, the hint passed as a hint, no face: no corner, no mirror, no consent.
    expect(moment.upload).toMatchObject({ game: 'paintgrab', score: 4210, kind: 'crown', corner: null, mirror: false, consent: false, pieces: [{ name: 'clip', type: 'video/webm', bytes: WEBM.length }], bytes: WEBM.length });
    expect(moment.status).toBe('queued');
  });

  it('takes a face from 16 and over with consent and a corner; a teen sends the gameplay only', async () => {
    const adult = setup();
    const response = await adult.call(post(withFace()));
    expect(response.status).toBe(202);
    expect(adult.moments[0]!.upload).toMatchObject({ corner: 'top-right', mirror: true, consent: true });
    expect([...adult.bucket.objects.keys()].sort()).toEqual(['clip', 'face'].map((name) => `reviews/${USER}/moments/${adult.moments[0]!.id}/${name}.sealed`));

    const teen = setup([TEEN]);
    const asTeen = (body: FormData) => teen.call(post(body, `token-${OTHER}`));
    // A face file from a teen is refused before anything is recorded, consent or not.
    expect(await (await asTeen(withFace({ score: '900' }))).json()).toEqual({ error: 'age' });
    expect(teen.rpcCalls()).toEqual([]);
    expect(teen.bucket.objects.size).toBe(0);
    const ok = await asTeen(form([CLIP], { score: '900', kind: 'best' }));
    expect(ok.status).toBe(202);
    expect(teen.moments[0]!.upload).toMatchObject({ consent: false, corner: null });
  });

  it('refuses a face without consent (403 age) or without a corner (400), the band being the database’s', async () => {
    const { call, rpcCalls } = setup();
    expect(await (await call(post(withFace({ consent: 'no' })))).json()).toEqual({ error: 'age' });
    expect((await call(post(withFace({ corner: 'middle' })))).status).toBe(400);
    expect(rpcCalls()).toEqual([]);
    // No band (never answered), a deleted account, a guest: not allowed at all.
    for (const user of [{ id: USER, band: null }, { id: USER, band: 'adult', deleted: true }, { id: USER, anonymous: true }] as FakeUser[]) {
      const other = setup([user]);
      expect((await other.call(post(form([CLIP])))).status).toBe(403);
    }
  });

  it('never trusts the claim: a score that is not the player’s fresh best, record or top-3 place is 409 claim, the same run twice 409 posted', async () => {
    const { call, bucket } = setup();
    const wrong = await call(post(form([CLIP], { score: '4211' })));
    expect([wrong.status, await wrong.json()]).toEqual([409, { error: 'claim' }]);
    expect(bucket.objects.size).toBe(0);
    expect((await call(post(form([CLIP])))).status).toBe(202);
    const again = await call(post(form([CLIP])));
    expect([again.status, await again.json()]).toEqual([409, { error: 'posted' }]);
    const gone = await call(post(form([CLIP], { game: 'unpublished' })));
    expect([gone.status, await gone.json()]).toEqual([404, { error: 'not-found' }]);
  });

  it('reads each piece’s real container: a declared type the bytes do not match is refused', async () => {
    const { call, rpcCalls } = setup();
    for (const parts of [[['clip', MP4, 'video/webm']], [['clip', WEBM, 'video/mp4']], [['clip', pad([0x89, 0x50, 0x4e, 0x47]), 'video/webm']], [['clip', WEBM, 'text/html']]] as Part[][]) {
      const response = await call(post(form(parts)));
      expect([response.status, await response.json()]).toEqual([400, { error: 'media-type' }]);
    }
    expect(rpcCalls()).toEqual([]);
    // An MP4 clip (Safari) is taken.
    expect((await call(post(form([['clip', MP4, 'video/mp4']])))).status).toBe(202);
  });

  it('checks the fields: the clip always, only known names, a score that reads, the device’s lengths', async () => {
    const { call, rpcCalls } = setup();
    const answer = async (body: FormData) => {
      const response = await call(post(body));
      return [response.status, ((await response.json()) as { error: string }).error];
    };
    expect(await answer(form([]))).toEqual([400, 'media-missing']);
    expect(await answer(form([CLIP], { score: 'lots' }))).toEqual([400, 'shape']);
    expect(await answer(form([CLIP], { game: '../etc' }))).toEqual([400, 'shape']);
    expect(await answer(form([CLIP], { caption: 'free text' }))).toEqual([400, 'shape']);
    expect(await answer(form([CLIP], { clipMs: '900' }))).toEqual([400, 'media-length']);
    expect(await answer(form([CLIP], { clipMs: '62000' }))).toEqual([400, 'media-length']);
    expect(await answer(withFace({ faceMs: '30000' }))).toEqual([400, 'media-length']);
    const twice = form([CLIP, CLIP]);
    expect(await answer(twice)).toEqual([400, 'shape']);
    expect(rpcCalls()).toEqual([]);
  });

  it('caps the request and each piece (413), before the session for a declared size', async () => {
    const { call, fetchImpl } = setup();
    const huge = await call(post(form([CLIP]), `token-${USER}`, { 'content-length': String(30 * 1024 * 1024) }));
    expect(huge.status).toBe(413);
    expect(fetchImpl).not.toHaveBeenCalled();
    const big = pad([...WEBM.subarray(0, 16)], 18 * 1024 * 1024 + 1);
    expect(await (await call(post(form([['clip', big, 'video/webm']])))).json()).toEqual({ error: 'too-big' });
  });

  it('answers 401 without a session, 403 without a handle, 405 for other methods', async () => {
    const { call } = setup();
    expect((await call(post(form([CLIP]), null))).status).toBe(401);
    expect((await call(post(form([CLIP]), 'token-nobody'))).status).toBe(401);
    expect((await call(new Request(URL_, { method: 'PUT' }))).status).toBe(405);
    const nameless = setup([ADULT], { handle: false });
    expect(await (await nameless.call(post(form([CLIP])))).json()).toEqual({ error: 'not-allowed' });
  });

  it('enforces 3 a day in the database before storing (429); a store that fails drops the upload, which does not count', async () => {
    const { call, bucket, moments, rpcCalls } = setup();
    let puts = 0;
    bucket.put.mockImplementation(async (key: string, value: Uint8Array) => {
      puts += 1;
      if (puts === 2) throw new Error('r2 down');
      bucket.objects.set(key, { bytes: new Uint8Array(value), options: {} });
      return { key };
    });
    const failed = await call(post(withFace()));
    expect(failed.status).toBe(503);
    expect(bucket.objects.size).toBe(0);
    expect(moments).toEqual([]);
    expect(rpcCalls()).toEqual(['/rest/v1/rpc/open_moment', '/rest/v1/rpc/close_moment']);
    // Three different runs a day (the fake holds one claim per score: add two more).
    CLAIMS[USER]!.paintgrab![4300] = { kind: 'best', caption: 'new best on Paint Grab: 4,300' };
    CLAIMS[USER]!.paintgrab![4400] = { kind: 'best', caption: 'new best on Paint Grab: 4,400' };
    CLAIMS[USER]!.paintgrab![4500] = { kind: 'best', caption: 'new best on Paint Grab: 4,500' };
    for (const score of ['4210', '4300', '4400']) expect((await call(post(form([CLIP], { score })))).status).toBe(202);
    const limited = await call(post(form([CLIP], { score: '4500' })));
    expect([limited.status, await limited.json()]).toEqual([429, { error: 'limit' }]);
  });
});

describe('DELETE /api/moments/<id> (part 6)', () => {
  it('deletes the caller’s own moment: its made video and poster and any sealed pieces left', async () => {
    const { call, del, bucket, moments } = setup();
    expect((await call(post(withFace()))).status).toBe(202);
    const moment = moments[0]!;
    // The job made it.
    moment.video = `moments/${USER}/${moment.id}.0a1b2c3d.mp4`;
    moment.poster = `moments/${USER}/${moment.id}.0a1b2c3d.webp`;
    bucket.objects.set(moment.video, { bytes: new Uint8Array(1), options: {} });
    bucket.objects.set(moment.poster, { bytes: new Uint8Array(1), options: {} });
    bucket.objects.set(`moments/${USER}/00000000-0000-4000-8000-00000000ffff.0a1b2c3d.mp4`, { bytes: new Uint8Array(1), options: {} });
    const response = await del(moment.id);
    expect([response.status, await response.json()]).toEqual([200, { deleted: 4 }]);
    expect([...bucket.objects.keys()]).toEqual([`moments/${USER}/00000000-0000-4000-8000-00000000ffff.0a1b2c3d.mp4`]);
    expect(moments).toEqual([]);
  });

  it('never deletes a file the answer names outside the caller’s own folder; another player’s moment is 404', async () => {
    const { call, del, bucket, moments } = setup([ADULT, TEEN]);
    expect((await call(post(form([CLIP])))).status).toBe(202);
    const moment = moments[0]!;
    // (Asked before the file below is there: since 2026-12-28 a caller's try also clears what is under the caller's OWN id.)
    expect((await del(moment.id, `token-${OTHER}`)).status).toBe(404);
    moment.video = `moments/${OTHER}/${moment.id}.0a1b2c3d.mp4`;
    bucket.objects.set(moment.video, { bytes: new Uint8Array(1), options: {} });
    expect((await del(moment.id)).status).toBe(200);
    expect(bucket.objects.has(`moments/${OTHER}/${moment.id}.0a1b2c3d.mp4`)).toBe(true);
    expect((await del('not-a-uuid')).status).toBe(404);
    expect((await del(moment.id, null)).status).toBe(401);
    expect((await handleMoment(new Request(`${URL_}/${moment.id}`, { method: 'GET' }), envWith(), {}, moment.id)).status).toBe(405);
  });

  it('2026-12-28, the bucket away for the first try (503, the row is gone): the second try deletes the files (200), a third finds none (404); another player’s id deletes nothing', async () => {
    const { call, del, bucket, moments } = setup([ADULT, TEEN]);
    expect((await call(post(withFace()))).status).toBe(202);
    const moment = moments[0]!;
    moment.video = `moments/${USER}/${moment.id}.0a1b2c3d.mp4`;
    moment.poster = `moments/${USER}/${moment.id}.0a1b2c3d.webp`;
    bucket.objects.set(moment.video, { bytes: new Uint8Array(1), options: {} });
    bucket.objects.set(moment.poster, { bytes: new Uint8Array(1), options: {} });
    vi.mocked(bucket.delete).mockRejectedValueOnce(new Error('R2 is away'));
    expect((await del(moment.id)).status).toBe(503);
    expect(moments).toEqual([]);
    expect(bucket.objects.size).toBe(4);
    expect((await del(moment.id, `token-${OTHER}`)).status).toBe(404);
    expect(bucket.objects.size).toBe(4);
    const again = await del(moment.id);
    expect([again.status, await again.json()]).toEqual([200, { deleted: 4 }]);
    expect([...bucket.objects.keys()]).toEqual([]);
    expect((await del(moment.id)).status).toBe(404);
  });
});

describe('Delete my data covers moments (part 6)', () => {
  it('DELETE /api/photos deletes moments/<caller>/ whole, never another player’s', async () => {
    const bucket = fakeBucket();
    const put = (key: string) => bucket.objects.set(key, { bytes: new Uint8Array(), options: {} });
    put(`moments/${USER}/00000000-0000-4000-8000-000000000001.0a1b2c3d.mp4`);
    put(`moments/${USER}/00000000-0000-4000-8000-000000000001.0a1b2c3d.webp`);
    put(`moments/${OTHER}/00000000-0000-4000-8000-000000000002.0a1b2c3d.mp4`);
    const supabase = fakeSupabase([ADULT]);
    const response = await handlePhotoDelete(new Request('https://swipeandplay.pages.dev/api/photos', { method: 'DELETE', headers: { authorization: `Bearer token-${USER}` } }), envWith({ MEDIA: bucket }), { fetch: supabase.fetch });
    expect(await response.json()).toEqual({ deleted: 2 });
    expect([...bucket.objects.keys()]).toEqual([`moments/${OTHER}/00000000-0000-4000-8000-000000000002.0a1b2c3d.mp4`]);
  });
});
