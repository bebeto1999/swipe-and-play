import { describe, expect, it, vi } from 'vitest';
import { TEASERS_PER_DAY, teaserPieceKey } from '@sap/shared/teasers';
import { unsealPiece } from '@sap/shared/preview';
import { handleTeaser, handleTeasers } from './teasers';
import { handlePhotoDelete } from './photoDelete';
import { PREVIEW_PIECE_TYPE } from './previews';
import { REVIEW_CACHE_CONTROL } from './reviews';
import { OTHER, SECRET, USER, envWith, fakeBucket, fakeSupabase, type FakeUser } from './testing';

// Part 2 of docs/home-b-and-teasers.md: POST /api/teasers and DELETE /api/teasers/<id> with R2 and Supabase faked. The
// fake follows 20261210110000_teasers.sql's open_teaser (the account and the game are the DATABASE's: one of the caller's
// own published games), close_teaser and delete_teaser; auth and the profile are testing.ts's.
const ADULT: FakeUser = { id: USER, band: 'adult' };
const TEEN: FakeUser = { id: OTHER, band: 'teen' };
const URL_ = 'https://play.sholagames.com/api/teasers';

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
/** The games each creator published (the database's facts). */
const OWN: Record<string, string[]> = { [USER]: ['paintgrab', 'meldrop'], [OTHER]: ['tidepool'] };
function form(parts: Part[], fields: Record<string, string> = {}): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries({ game: 'paintgrab', sticker: 'new-game', music: 'chill', clipMs: '15000', ...fields })) data.append(name, value);
  for (const [name, bytes, type] of parts) data.append(name, new Blob([bytes as Uint8Array<ArrayBuffer>], { type }), `${name}.bin`);
  return data;
}
const withFace = (extra: Record<string, string> = {}) => form([CLIP, FACE], { consent: 'yes', corner: 'top-right', mirror: 'yes', faceMs: '9800', ...extra });
const post = (body: FormData, token: string | null = `token-${USER}`, headers: Record<string, string> = {}) =>
  new Request(URL_, { method: 'POST', body, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers } });

interface Teaser { id: string; user: string; game: string; status: string; seal: string; upload: Record<string, unknown>; video: string | null; poster: string | null }

function setup(users: FakeUser[] = [ADULT], options: { handle?: boolean } = {}) {
  const base = fakeSupabase(users);
  const teasers: Teaser[] = [];
  const opens: string[] = [];
  const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  let n = 0;
  const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    const token = new Headers(init?.headers).get('authorization')?.replace(/^Bearer /, '') ?? '';
    const user = users.find((u) => `token-${u.id}` === token);
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {};
    if (url.pathname === '/rest/v1/rpc/open_teaser' && user) {
      if (body.p_secret !== SECRET) return answer(403, { code: '42501', message: 'open_teaser: only the upload function opens a teaser' });
      if (options.handle === false) return answer(403, { code: '42501', message: 'open_teaser: teasers are for creators with a handle and a published game' });
      const upload = body.p_upload as Record<string, unknown>;
      const pieces = upload.pieces as Array<{ name: string; type: string; bytes: number }>;
      if (pieces.some((p) => p.name === 'face') && user.band !== 'adult') return answer(403, { code: '42501', message: 'open_teaser: age', hint: 'age' });
      // Part 3 (20261210120000_teasers_more.sql): the source and the sound; an imported video's sound under 16 refused.
      if (('source' in upload && upload.source !== 'run' && upload.source !== 'import') || ('sound' in upload && typeof upload.sound !== 'boolean')) return answer(400, { code: '22023', message: 'open_teaser: source or sound' });
      if (upload.source === 'import' && upload.sound === true && user.band !== 'adult') return answer(403, { code: '42501', message: 'open_teaser: age', hint: 'age' });
      if (!OWN[user.id]?.includes(String(upload.game))) return answer(404, { code: 'P0002', message: 'open_teaser: not one of your published games' });
      if (opens.filter((o) => o === user.id).length >= TEASERS_PER_DAY) return answer(400, { code: '23514', message: 'teaser limit: at most 3 teasers a day per creator' });
      n += 1;
      const id = `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
      teasers.push({ id, user: user.id, game: String(upload.game), status: 'uploading', seal: String(upload.seal), upload, video: null, poster: null });
      opens.push(user.id);
      return answer(200, { id, status: 'uploading', pieces: pieces.map((p) => ({ ...p, key: teaserPieceKey(user.id, id, p.name) })) });
    }
    if (url.pathname === '/rest/v1/rpc/close_teaser' && user) {
      const teaser = teasers.find((m) => m.id === body.p_id && m.user === user.id);
      if (!body.p_stored) {
        if (teaser?.status === 'uploading') {
          teasers.splice(teasers.indexOf(teaser), 1);
          opens.splice(opens.lastIndexOf(user.id), 1);
        }
        return answer(200, { id: body.p_id, status: 'gone' });
      }
      if (!teaser) return answer(404, { code: 'P0002', message: 'close_teaser: none' });
      teaser.status = 'queued';
      return answer(200, { id: teaser.id, status: 'queued' });
    }
    if (url.pathname === '/rest/v1/rpc/delete_teaser' && user) {
      if (body.p_secret !== SECRET) return answer(403, { code: '42501', message: 'delete_teaser: only the upload function deletes a teaser' });
      const teaser = teasers.find((m) => m.id === body.p_id && m.user === user.id);
      if (!teaser) return answer(404, { code: 'P0002', message: 'delete_teaser: no teaser of this creator' });
      teasers.splice(teasers.indexOf(teaser), 1);
      return answer(200, { id: teaser.id, user: user.id, video: teaser.video, poster: teaser.poster });
    }
    return base.fetch(input, init);
  });
  const bucket = fakeBucket();
  const env = envWith({ MEDIA: bucket });
  const deps = { fetch: fetchImpl as unknown as typeof fetch };
  const call = (request: Request) => handleTeasers(request, env, deps);
  const del = (id: string, token: string | null = `token-${USER}`) =>
    handleTeaser(new Request(`${URL_}/${id}`, { method: 'DELETE', headers: token ? { authorization: `Bearer ${token}` } : {} }), env, deps, id);
  const rpcCalls = () => fetchImpl.mock.calls.map(([input]) => new URL(String(input)).pathname).filter((p) => p.startsWith('/rest/v1/rpc/'));
  return { teasers, bucket, env, call, del, fetchImpl, rpcCalls };
}

describe('POST /api/teasers (Part 2)', () => {
  it('seals the clip with the upload’s own key, stores it privately and queues it (202); the sticker and track pass as chosen', async () => {
    const { call, bucket, teasers } = setup();
    const response = await call(post(form([CLIP], { sticker: 'beat-my-score', music: 'retro' })));
    expect(response.status).toBe(202);
    const teaser = teasers[0]!;
    expect(await response.json()).toEqual({ teaser: { id: teaser.id, status: 'queued' } });
    const key = `reviews/${USER}/teasers/${teaser.id}/clip.sealed`;
    expect([...bucket.objects.keys()]).toEqual([key]);
    const stored = bucket.objects.get(key)!;
    expect(Buffer.from(stored.bytes).includes(Buffer.from(WEBM.subarray(0, 64)))).toBe(false);
    expect([...await unsealPiece(teaser.seal, key, stored.bytes)]).toEqual([...WEBM]);
    expect(stored.options).toEqual({ httpMetadata: { contentType: PREVIEW_PIECE_TYPE, cacheControl: REVIEW_CACHE_CONTROL, contentDisposition: 'attachment' } });
    expect(teaser.upload).toMatchObject({ game: 'paintgrab', sticker: 'beat-my-score', music: 'retro', corner: null, mirror: false, consent: false, pieces: [{ name: 'clip', type: 'video/webm', bytes: WEBM.length }], bytes: WEBM.length });
    // No sticker and no track: none.
    expect((await call(post(form([CLIP], { sticker: '', music: '' })))).status).toBe(202);
    expect(teasers[1]!.upload).toMatchObject({ sticker: null, music: null });
  });

  it('takes a face from 16 and over with consent and a corner; a teen sends the game and music only', async () => {
    const adult = setup();
    const response = await adult.call(post(withFace()));
    expect(response.status).toBe(202);
    expect(adult.teasers[0]!.upload).toMatchObject({ corner: 'top-right', mirror: true, consent: true });
    expect([...adult.bucket.objects.keys()].sort()).toEqual(['clip', 'face'].map((name) => `reviews/${USER}/teasers/${adult.teasers[0]!.id}/${name}.sealed`));

    const teen = setup([TEEN]);
    const asTeen = (body: FormData) => teen.call(post(body, `token-${OTHER}`));
    expect(await (await asTeen(withFace({ game: 'tidepool' }))).json()).toEqual({ error: 'age' });
    expect(teen.rpcCalls()).toEqual([]);
    expect(teen.bucket.objects.size).toBe(0);
    const ok = await asTeen(form([CLIP], { game: 'tidepool' }));
    expect(ok.status).toBe(202);
    expect(teen.teasers[0]!.upload).toMatchObject({ consent: false, corner: null, music: 'chill' });
  });

  it('refuses a face without consent (403 age) or without a corner (400); a guest, a deleted account or no band is 403', async () => {
    const { call, rpcCalls } = setup();
    expect(await (await call(post(withFace({ consent: 'no' })))).json()).toEqual({ error: 'age' });
    expect((await call(post(withFace({ corner: '' })))).status).toBe(400);
    expect((await call(post(withFace({ corner: 'middle' })))).status).toBe(400);
    expect(rpcCalls()).toEqual([]);
    for (const user of [{ id: USER, band: null }, { id: USER, band: 'adult', deleted: true }, { id: USER, anonymous: true }] as FakeUser[]) {
      const other = setup([user]);
      expect((await other.call(post(form([CLIP])))).status).toBe(403);
    }
  });

  it('only on the caller’s own published game: another creator’s game or an unpublished one is 404', async () => {
    const { call, bucket } = setup([ADULT, TEEN]);
    const theirs = await call(post(form([CLIP], { game: 'tidepool' })));
    expect([theirs.status, await theirs.json()]).toEqual([404, { error: 'not-found' }]);
    const none = await call(post(form([CLIP], { game: 'unpublished' })));
    expect(none.status).toBe(404);
    expect(bucket.objects.size).toBe(0);
    expect((await call(post(form([CLIP], { game: 'meldrop' })))).status).toBe(202);
  });

  it('no free text: a sticker or track not ours, a caption, a game that is not an id, a piece twice', async () => {
    const { call, rpcCalls } = setup();
    const answer = async (body: FormData) => {
      const response = await call(post(body));
      return [response.status, ((await response.json()) as { error: string }).error];
    };
    expect(await answer(form([]))).toEqual([400, 'media-missing']);
    expect(await answer(form([CLIP], { sticker: 'Play my game!' }))).toEqual([400, 'shape']);
    expect(await answer(form([CLIP], { music: 'my-song' }))).toEqual([400, 'shape']);
    expect(await answer(form([CLIP], { caption: 'free text' }))).toEqual([400, 'shape']);
    expect(await answer(form([CLIP], { game: '../etc' }))).toEqual([400, 'shape']);
    expect(await answer(form([CLIP], { clipMs: 'long' }))).toEqual([400, 'shape']);
    expect(await answer(form([CLIP], { clipMs: '900' }))).toEqual([400, 'media-length']);
    expect(await answer(form([CLIP], { clipMs: '60000' }))).toEqual([400, 'media-length']);
    expect(await answer(withFace({ faceMs: '30000' }))).toEqual([400, 'media-length']);
    expect(await answer(form([CLIP, CLIP]))).toEqual([400, 'shape']);
    expect(rpcCalls()).toEqual([]);
  });

  it('reads each piece’s real container: a declared type the bytes do not match is refused; MP4 is taken', async () => {
    const { call, rpcCalls } = setup();
    for (const parts of [[['clip', MP4, 'video/webm']], [['clip', WEBM, 'video/mp4']], [['clip', pad([0x89, 0x50, 0x4e, 0x47]), 'video/webm']], [['clip', WEBM, 'text/html']]] as Part[][]) {
      const response = await call(post(form(parts)));
      expect([response.status, await response.json()]).toEqual([400, { error: 'media-type' }]);
    }
    expect(rpcCalls()).toEqual([]);
    expect((await call(post(form([['clip', MP4, 'video/mp4']])))).status).toBe(202);
  });

  it('caps the request and each piece (413), before the session for a declared size', async () => {
    const { call, fetchImpl } = setup();
    const huge = await call(post(form([CLIP]), `token-${USER}`, { 'content-length': String(20 * 1024 * 1024) }));
    expect(huge.status).toBe(413);
    expect(fetchImpl).not.toHaveBeenCalled();
    const big = pad([...WEBM.subarray(0, 16)], 6 * 1024 * 1024 + 1);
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
    const { call, bucket, teasers, rpcCalls } = setup();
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
    expect(teasers).toEqual([]);
    expect(rpcCalls()).toEqual(['/rest/v1/rpc/open_teaser', '/rest/v1/rpc/close_teaser']);
    for (let i = 0; i < TEASERS_PER_DAY; i += 1) expect((await call(post(form([CLIP])))).status).toBe(202);
    const limited = await call(post(form([CLIP])));
    expect([limited.status, await limited.json()]).toEqual([429, { error: 'limit' }]);
  });

  it('is not configured without the bucket, the secret or Supabase (503)', async () => {
    expect((await handleTeasers(post(form([CLIP])), envWith({ MEDIA: undefined }), {})).status).toBe(503);
    expect((await handleTeasers(post(form([CLIP])), envWith({ MEDIA: fakeBucket(), PHOTO_CHECK_SECRET: undefined }), {})).status).toBe(503);
  });
});

describe('POST /api/teasers: a video from the phone (Part 3)', () => {
  const MP4_CLIP: Part = ['clip', MP4, 'video/mp4'];

  it('an import says its source and its sound to open_teaser (16 and over: kept); a run says neither, as before', async () => {
    const { call, teasers } = setup();
    expect((await call(post(form([MP4_CLIP], { source: 'import', sound: 'yes', clipMs: '7000' })))).status).toBe(202);
    expect(teasers[0]!.upload).toMatchObject({ source: 'import', sound: true, pieces: [{ name: 'clip', type: 'video/mp4', bytes: MP4.length }] });
    expect((await call(post(form([CLIP], { source: 'import', sound: 'no' })))).status).toBe(202);
    expect(teasers[1]!.upload).toMatchObject({ source: 'import', sound: false });
    expect((await call(post(form([CLIP])))).status).toBe(202);
    expect(teasers[2]!.upload).not.toHaveProperty('source');
    expect(teasers[2]!.upload).not.toHaveProperty('sound');
  });

  it('a face on top of an import, from 16 and over as always', async () => {
    const { call, teasers } = setup();
    expect((await call(post(withFace({ source: 'import', sound: 'yes' })))).status).toBe(202);
    expect(teasers[0]!.upload).toMatchObject({ source: 'import', sound: true, consent: true, corner: 'top-right' });
  });

  it('under 16: an imported video’s own sound is refused (403 age) before anything is stored; without it, taken', async () => {
    const teen = setup([TEEN]);
    const asTeen = (body: FormData) => teen.call(post(body, `token-${OTHER}`));
    expect(await (await asTeen(form([CLIP], { game: 'tidepool', source: 'import', sound: 'yes' }))).json()).toEqual({ error: 'age' });
    expect(teen.rpcCalls()).toEqual([]);
    expect(teen.bucket.objects.size).toBe(0);
    expect((await asTeen(form([CLIP], { game: 'tidepool', source: 'import', sound: 'no' }))).status).toBe(202);
    expect(teen.teasers[0]!.upload).toMatchObject({ source: 'import', sound: false });
    // None said: an import's sound is taken out.
    expect((await asTeen(form([CLIP], { game: 'tidepool', source: 'import' }))).status).toBe(202);
    expect(teen.teasers[1]!.upload).toMatchObject({ source: 'import', sound: false });
  });

  it('a source not ours, a sound that does not read, or a run without its sound: 400 shape', async () => {
    const { call, rpcCalls } = setup();
    for (const extra of [{ source: 'camera' }, { source: 'import', sound: 'maybe' }, { source: 'run', sound: 'no' }, { sound: 'no' }] as Array<Record<string, string>>) {
      expect(await (await call(post(form([CLIP], extra)))).json(), JSON.stringify(extra)).toEqual({ error: 'shape' });
    }
    expect(rpcCalls()).toEqual([]);
  });
});

describe('DELETE /api/teasers/<id> (Part 2)', () => {
  it('deletes the caller’s own teaser: its made video and poster and any sealed pieces left', async () => {
    const { call, del, bucket, teasers } = setup();
    expect((await call(post(withFace()))).status).toBe(202);
    const teaser = teasers[0]!;
    teaser.video = `teasers/${USER}/${teaser.id}.0a1b2c3d.mp4`;
    teaser.poster = `teasers/${USER}/${teaser.id}.0a1b2c3d.webp`;
    bucket.objects.set(teaser.video, { bytes: new Uint8Array(1), options: {} });
    bucket.objects.set(teaser.poster, { bytes: new Uint8Array(1), options: {} });
    bucket.objects.set(`teasers/${USER}/00000000-0000-4000-8000-00000000ffff.0a1b2c3d.mp4`, { bytes: new Uint8Array(1), options: {} });
    const response = await del(teaser.id);
    expect([response.status, await response.json()]).toEqual([200, { deleted: 4 }]);
    expect([...bucket.objects.keys()]).toEqual([`teasers/${USER}/00000000-0000-4000-8000-00000000ffff.0a1b2c3d.mp4`]);
    expect(teasers).toEqual([]);
  });

  it('never deletes a file the answer names outside the caller’s own folder; another creator’s teaser is 404', async () => {
    const { call, del, bucket, teasers } = setup([ADULT, TEEN]);
    expect((await call(post(form([CLIP])))).status).toBe(202);
    const teaser = teasers[0]!;
    teaser.video = `teasers/${OTHER}/${teaser.id}.0a1b2c3d.mp4`;
    bucket.objects.set(teaser.video, { bytes: new Uint8Array(1), options: {} });
    expect((await del(teaser.id, `token-${OTHER}`)).status).toBe(404);
    expect((await del(teaser.id)).status).toBe(200);
    expect(bucket.objects.has(`teasers/${OTHER}/${teaser.id}.0a1b2c3d.mp4`)).toBe(true);
    expect((await del('not-a-uuid')).status).toBe(404);
    expect((await del(teaser.id, null)).status).toBe(401);
    expect((await handleTeaser(new Request(`${URL_}/${teaser.id}`, { method: 'GET' }), envWith(), {}, teaser.id)).status).toBe(405);
  });
});

describe('Delete my data covers teasers (Part 2)', () => {
  it('DELETE /api/photos deletes teasers/<caller>/ whole, never another creator’s', async () => {
    const bucket = fakeBucket();
    const put = (key: string) => bucket.objects.set(key, { bytes: new Uint8Array(), options: {} });
    put(`teasers/${USER}/00000000-0000-4000-8000-000000000001.0a1b2c3d.mp4`);
    put(`teasers/${USER}/00000000-0000-4000-8000-000000000001.0a1b2c3d.webp`);
    put(`teasers/${OTHER}/00000000-0000-4000-8000-000000000002.0a1b2c3d.mp4`);
    const supabase = fakeSupabase([ADULT]);
    const response = await handlePhotoDelete(new Request('https://play.sholagames.com/api/photos', { method: 'DELETE', headers: { authorization: `Bearer token-${USER}` } }), envWith({ MEDIA: bucket }), { fetch: supabase.fetch });
    expect(await response.json()).toEqual({ deleted: 2 });
    expect([...bucket.objects.keys()]).toEqual([`teasers/${OTHER}/00000000-0000-4000-8000-000000000002.0a1b2c3d.mp4`]);
  });
});
