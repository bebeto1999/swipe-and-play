import { describe, expect, it, vi } from 'vitest';
import { TEASER_OPENS_PER_DAY, TEASER_PHOTO_RULES, TEASERS_PER_DAY, teaserPieceKey } from '@sap/shared/teasers';
import { unsealPiece } from '@sap/shared/preview';
import { COMMENT_MODEL } from './commentFilter';
import { handleTeaser, handleTeasers } from './teasers';
import { handlePhotoDelete } from './photoDelete';
import { PREVIEW_PIECE_TYPE } from './previews';
import { REVIEW_CACHE_CONTROL } from './reviews';
import { OTHER, SECRET, USER, cleanCommentAnswer, envWith, fakeAi, fakeBucket, fakeSupabase, pngBytes, webpBytes, type FakeUser } from './testing';

// Part 2 of docs/home-b-and-teasers.md: POST /api/teasers and DELETE /api/teasers/<id> with R2 and Supabase faked. The
// fake follows open_teaser as 20261211010000_stories.sql left it (the account and the game are the DATABASE's: any
// published game, or none for a video from the phone or a photo; 5 stories a day that were not refused and 15 uploads
// whatever became of them), close_teaser, refuse_teaser_caption and delete_teaser; auth and the profile are testing.ts's.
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
/** The games each creator published (the database's facts). Stories: a story may tag any of them, whoever made it. */
const OWN: Record<string, string[]> = { [USER]: ['paintgrab', 'meldrop'], [OTHER]: ['tidepool'] };
const PUBLISHED = Object.values(OWN).flat();
function form(parts: Part[], fields: Record<string, string> = {}): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries({ game: 'paintgrab', sticker: 'new-game', music: 'chill', clipMs: '15000', ...fields })) data.append(name, value);
  for (const [name, bytes, type] of parts) data.append(name, new Blob([bytes as Uint8Array<ArrayBuffer>], { type }), `${name}.bin`);
  return data;
}
const withFace = (extra: Record<string, string> = {}) => form([CLIP, FACE], { consent: 'yes', corner: 'top-right', mirror: 'yes', faceMs: '9800', ...extra });
const post = (body: FormData, token: string | null = `token-${USER}`, headers: Record<string, string> = {}) =>
  new Request(URL_, { method: 'POST', body, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers } });

interface Teaser { id: string; user: string; game: string | null; status: string; seal: string; upload: Record<string, unknown>; video: string | null; poster: string | null }

function setup(users: FakeUser[] = [ADULT], options: { handle?: boolean; ai?: unknown } = {}) {
  const base = fakeSupabase(users);
  const teasers: Teaser[] = [];
  /** private.teaser_opens: one row an upload, `counted` false once it was refused (a refused caption here). */
  const opens: Array<{ user: string; teaser: string; counted: boolean }> = [];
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
      const source = 'source' in upload ? upload.source : 'run';
      if ((source !== 'run' && source !== 'import' && source !== 'photo') || ('sound' in upload && typeof upload.sound !== 'boolean')) return answer(400, { code: '22023', message: 'open_teaser: source or sound' });
      if (source === 'import' && upload.sound === true && user.band !== 'adult') return answer(403, { code: '42501', message: 'open_teaser: age', hint: 'age' });
      // Stories (20261211010000_stories.sql): a caption only from 16; a run and a score sticker need a game; a photo is
      // its one picture; the game, when there is one, is any published game.
      if ('caption' in upload && (typeof upload.caption !== 'string' || upload.caption.length < 1 || upload.caption.length > 80)) return answer(400, { code: '22023', message: 'open_teaser: caption' });
      if ('caption' in upload && user.band !== 'adult') return answer(403, { code: '42501', message: 'open_teaser: age', hint: 'age' });
      if (upload.game === null && (source === 'run' || upload.sticker === 'beat-my-score')) return answer(400, { code: '22023', message: 'open_teaser: a game is needed' });
      if ((source === 'photo') !== pieces.some((p) => p.name === 'photo') || (source === 'photo' && pieces.length !== 1)) return answer(400, { code: '22023', message: 'open_teaser: pieces' });
      if (upload.game !== null && !PUBLISHED.includes(String(upload.game))) return answer(404, { code: 'P0002', message: 'open_teaser: not a published game' });
      const mine = opens.filter((o) => o.user === user.id);
      if (mine.length >= TEASER_OPENS_PER_DAY) return answer(400, { code: '23514', message: 'teaser tries: at most 15 uploads a day', hint: 'tries' });
      if (mine.filter((o) => o.counted).length >= TEASERS_PER_DAY) return answer(400, { code: '23514', message: 'teaser limit: at most 5 stories a day' });
      n += 1;
      const id = `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
      teasers.push({ id, user: user.id, game: upload.game === null ? null : String(upload.game), status: 'uploading', seal: String(upload.seal), upload, video: null, poster: null });
      opens.push({ user: user.id, teaser: id, counted: true });
      return answer(200, { id, status: 'uploading', pieces: pieces.map((p) => ({ ...p, key: teaserPieceKey(user.id, id, p.name) })) });
    }
    if (url.pathname === '/rest/v1/rpc/refuse_teaser_caption' && user) {
      if (body.p_secret !== SECRET) return answer(403, { code: '42501', message: 'refuse_teaser_caption: only the upload function' });
      const teaser = teasers.find((m) => m.id === body.p_id && m.user === user.id && m.status === 'uploading');
      if (!teaser) return answer(404, { code: 'P0002', message: 'refuse_teaser_caption: none' });
      // The story goes; its open stays for the 15 a day, and no longer counts toward the 5.
      teasers.splice(teasers.indexOf(teaser), 1);
      for (const open of opens) if (open.teaser === teaser.id) open.counted = false;
      return answer(200, { id: body.p_id, status: 'gone' });
    }
    if (url.pathname === '/rest/v1/rpc/close_teaser' && user) {
      const teaser = teasers.find((m) => m.id === body.p_id && m.user === user.id);
      if (!body.p_stored) {
        if (teaser?.status === 'uploading') {
          teasers.splice(teasers.indexOf(teaser), 1);
          opens.splice(opens.findIndex((o) => o.teaser === teaser.id), 1);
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
  // Stories: the comments' model, for a caption (a clean pass unless a test says otherwise).
  const ai = fakeAi(options.ai ?? cleanCommentAnswer());
  const env = envWith({ MEDIA: bucket, AI: ai });
  const logs: string[] = [];
  const deps = { fetch: fetchImpl as unknown as typeof fetch, log: (line: string) => logs.push(line) };
  const call = (request: Request) => handleTeasers(request, env, deps);
  const del = (id: string, token: string | null = `token-${USER}`) =>
    handleTeaser(new Request(`${URL_}/${id}`, { method: 'DELETE', headers: token ? { authorization: `Bearer ${token}` } : {} }), env, deps, id);
  const rpcCalls = () => fetchImpl.mock.calls.map(([input]) => new URL(String(input)).pathname).filter((p) => p.startsWith('/rest/v1/rpc/'));
  return { teasers, bucket, env, call, del, fetchImpl, rpcCalls, ai, logs, opens };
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

  it('stories: about any published game, the caller’s or another creator’s; a game that is not published is 404', async () => {
    const { call, bucket, teasers } = setup([ADULT, TEEN]);
    // Before stories another creator's game was 404: a run of ANY published game is a story now.
    expect((await call(post(form([CLIP], { game: 'tidepool' })))).status).toBe(202);
    expect(teasers[0]!.game).toBe('tidepool');
    const none = await call(post(form([CLIP], { game: 'unpublished' })));
    expect([none.status, await none.json()]).toEqual([404, { error: 'not-found' }]);
    expect(bucket.objects.size).toBe(1);
    expect((await call(post(form([CLIP], { game: 'meldrop' })))).status).toBe(202);
  });

  it('no free text but the caption: a sticker or track not ours, a field not ours, a game that is not an id, a piece twice', async () => {
    const { call, rpcCalls } = setup();
    const answer = async (body: FormData) => {
      const response = await call(post(body));
      return [response.status, ((await response.json()) as { error: string }).error];
    };
    expect(await answer(form([]))).toEqual([400, 'media-missing']);
    expect(await answer(form([CLIP], { sticker: 'Play my game!' }))).toEqual([400, 'shape']);
    expect(await answer(form([CLIP], { music: 'my-song' }))).toEqual([400, 'shape']);
    expect(await answer(form([CLIP], { title: 'free text' }))).toEqual([400, 'shape']);
    expect(await answer(form([CLIP], { game: '../etc' }))).toEqual([400, 'shape']);
    // A run is of a game: none is a shape error (a video from the phone or a photo may have none, below).
    expect(await answer(form([CLIP], { game: '' }))).toEqual([400, 'shape']);
    expect(await answer(form([CLIP], { clipMs: 'long' }))).toEqual([400, 'shape']);
    expect(await answer(form([CLIP], { clipMs: '900' }))).toEqual([400, 'media-length']);
    expect(await answer(form([CLIP], { clipMs: '62000' }))).toEqual([400, 'media-length']);
    expect(await answer(withFace({ faceMs: '31000' }))).toEqual([400, 'media-length']);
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

  it('enforces 5 a day in the database before storing (429); a store that fails drops the upload, which does not count', async () => {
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

describe('POST /api/teasers: stories (2026-12-11, docs/stories.md)', () => {
  const PNG = pngBytes(1080, 1920, 400);
  const PHOTO: Part = ['photo', PNG, 'image/png'];
  /** A photo story's fields: no track, no lengths; the game optional. */
  const photoForm = (parts: Part[] = [PHOTO], fields: Record<string, string> = {}) => form(parts, { source: 'photo', game: '', sticker: '', music: '', clipMs: '', ...fields });
  const answerOf = async (response: Response) => [response.status, await response.json()];
  const REFUSING = cleanCommentAnswer({ insult: { type: 'noul', noul: 0.91 } });

  it('what the app sent before stories goes to open_teaser exactly as before (a run: no source, no sound, no caption), and no model is called', async () => {
    const { call, teasers, ai } = setup();
    expect((await call(post(form([CLIP])))).status).toBe(202);
    expect(Object.keys(teasers[0]!.upload).sort()).toEqual(['bytes', 'consent', 'corner', 'game', 'mirror', 'music', 'pieces', 'seal', 'sticker']);
    expect(teasers[0]!.upload).toMatchObject({ game: 'paintgrab', sticker: 'new-game', music: 'chill' });
    expect(ai.run).not.toHaveBeenCalled();
  });

  it('a photo story: one picture, its type read from its bytes, sealed and stored like a clip; about no game or about any published one; from a teen too', async () => {
    const { call, teasers, bucket, ai } = setup([ADULT, TEEN]);
    const response = await call(post(photoForm()));
    expect(response.status).toBe(202);
    const story = teasers[0]!;
    expect(await response.json()).toEqual({ teaser: { id: story.id, status: 'queued' } });
    expect(story.upload).toMatchObject({ source: 'photo', sound: false, game: null, sticker: null, music: null, corner: null, consent: false, pieces: [{ name: 'photo', type: 'image/png', bytes: PNG.length }], bytes: PNG.length });
    const key = `reviews/${USER}/teasers/${story.id}/photo.sealed`;
    expect([...bucket.objects.keys()]).toEqual([key]);
    expect([...await unsealPiece(story.seal, key, bucket.objects.get(key)!.bytes)]).toEqual([...PNG]);
    expect(bucket.objects.get(key)!.options).toEqual({ httpMetadata: { contentType: PREVIEW_PIECE_TYPE, cacheControl: REVIEW_CACHE_CONTROL, contentDisposition: 'attachment' } });
    expect(ai.run).not.toHaveBeenCalled();
    // A tagged game (another creator's), a sticker; a WebP whose declared type is left empty; a teen's photo.
    expect((await call(post(photoForm([['photo', webpBytes(720, 1280), '']], { game: 'tidepool', sticker: 'devlog' })))).status).toBe(202);
    expect(teasers[1]!.upload).toMatchObject({ source: 'photo', game: 'tidepool', sticker: 'devlog', pieces: [{ name: 'photo', type: 'image/webp' }] });
    expect((await call(post(photoForm([PHOTO], { sticker: 'behind-the-scenes' }), `token-${OTHER}`))).status).toBe(202);
    expect(teasers[2]!.user).toBe(OTHER);
  });

  it('never trusts a photo: not a picture, a declared type the bytes do not match, sides outside 64 to 1920, over 1.5 MB (413); nothing is opened', async () => {
    const { call, rpcCalls } = setup();
    const refusals: Array<[Part[], Record<string, string>, number, string]> = [
      [[['photo', WEBM, 'image/jpeg']], {}, 400, 'media-type'],
      [[['photo', PNG, 'image/jpeg']], {}, 400, 'media-type'],
      [[['photo', PNG, 'text/html']], {}, 400, 'media-type'],
      [[['photo', pngBytes(4000, 3000), 'image/png']], {}, 400, 'media-type'],
      [[['photo', pngBytes(40, 40), 'image/png']], {}, 400, 'media-type'],
      [[['photo', pngBytes(1080, 1920, TEASER_PHOTO_RULES.maxBytes), 'image/png']], {}, 413, 'too-big'],
      [[['photo', new Uint8Array(), 'image/png']], {}, 400, 'media-missing'],
      // A photo story is its picture and nothing else; a picture is never part of a video story.
      [[], {}, 400, 'media-missing'],
      [[PHOTO, CLIP], {}, 400, 'shape'],
      [[CLIP], {}, 400, 'shape'],
      [[PHOTO, PHOTO], {}, 400, 'shape'],
      [[PHOTO], { music: 'chill' }, 400, 'shape'],
      [[PHOTO], { clipMs: '5000' }, 400, 'shape'],
      [[PHOTO], { sound: 'yes' }, 400, 'shape'],
      [[PHOTO], { consent: 'yes', corner: 'top-left' }, 400, 'shape'],
      [[PHOTO], { source: 'run', game: 'paintgrab' }, 400, 'shape'],
      [[PHOTO], { source: 'import' }, 400, 'shape'],
      [[PHOTO], { sticker: 'beat-my-score' }, 400, 'shape'],
    ];
    for (const [parts, fields, status, error] of refusals) {
      expect(await answerOf(await call(post(photoForm(parts, fields)))), JSON.stringify([parts.map((p) => [p[0], p[2]]), fields])).toEqual([status, { error }]);
    }
    expect(rpcCalls()).toEqual([]);
  });

  it('a video from the phone about no game; the score sticker needs one; the two new stickers', async () => {
    const { call, teasers, rpcCalls } = setup();
    expect((await call(post(form([CLIP], { source: 'import', game: '', sticker: 'devlog' })))).status).toBe(202);
    expect(teasers[0]!.upload).toMatchObject({ source: 'import', game: null, sticker: 'devlog' });
    expect((await call(post(form([CLIP], { source: 'import', sticker: 'behind-the-scenes' })))).status).toBe(202);
    expect(teasers[1]!.upload).toMatchObject({ game: 'paintgrab', sticker: 'behind-the-scenes' });
    expect(await answerOf(await call(post(form([CLIP], { source: 'import', game: '', sticker: 'beat-my-score' }))))).toEqual([400, { error: 'shape' }]);
    expect(rpcCalls().filter((path) => path.endsWith('open_teaser'))).toHaveLength(2);
  });

  it('a caption (16 and over): normalized, sent to open_teaser, then ALONE through the comments’ model before any piece is stored', async () => {
    const { call, teasers, ai, rpcCalls, logs, bucket } = setup();
    expect((await call(post(form([CLIP], { caption: '  Level 3   is done!\u200b ' })))).status).toBe(202);
    expect(teasers[0]!.upload).toMatchObject({ caption: 'Level 3 is done!' });
    expect(ai.run).toHaveBeenCalledTimes(1);
    const [model, input] = ai.run.mock.calls[0] as [string, { state: Record<string, unknown> }];
    expect(model).toBe(COMMENT_MODEL);
    expect(input.state.comment).toBe('Level 3 is done!');
    expect(JSON.stringify(input)).not.toContain(USER);
    expect(rpcCalls()).toEqual(['/rest/v1/rpc/open_teaser', '/rest/v1/rpc/close_teaser']);
    expect(bucket.objects.size).toBe(1);
    // The log: numbers only, never the words or the player.
    expect(logs).toHaveLength(1);
    expect(JSON.parse(logs[0]!)).toMatchObject({ caption: COMMENT_MODEL, passed: true, flagged: [] });
    expect(logs[0]).not.toContain('Level 3');
    // On a photo too; an empty caption is no caption (no model call, nothing said to the database).
    expect((await call(post(photoForm([PHOTO], { caption: 'New boss sketch' })))).status).toBe(202);
    expect(teasers[1]!.upload).toMatchObject({ source: 'photo', caption: 'New boss sketch' });
    expect((await call(post(form([CLIP], { caption: '   ' })))).status).toBe(202);
    expect(teasers[2]!.upload).not.toHaveProperty('caption');
    expect(ai.run).toHaveBeenCalledTimes(2);
  });

  it('a caption the word list refuses is refused before anything is opened or any model is called (422, saying what to change); too long is 400; under 16 is 403', async () => {
    const { call, rpcCalls, ai, bucket } = setup([ADULT, TEEN]);
    expect(await answerOf(await call(post(form([CLIP], { caption: 'follow me @someone' }))))).toEqual([422, { error: 'caption', why: 'contact' }]);
    expect(await answerOf(await call(post(form([CLIP], { caption: 'more at www.example.com' }))))).toEqual([422, { error: 'caption', why: 'contact' }]);
    expect(await answerOf(await call(post(form([CLIP], { caption: 'this game is shit' }))))).toEqual([422, { error: 'caption', why: 'words' }]);
    expect(await answerOf(await call(post(form([CLIP], { caption: 'shit, mail someone@example.com' }))))).toEqual([422, { error: 'caption', why: 'words' }]);
    expect(await answerOf(await call(post(form([CLIP], { caption: 'x'.repeat(81) }))))).toEqual([400, { error: 'caption-long' }]);
    expect((await call(post(form([CLIP], { caption: 'x'.repeat(80) })))).status).toBe(202);
    // Under 16: no caption at all, as comments are (the band is the database's).
    expect(await answerOf(await call(post(form([CLIP], { game: 'tidepool', caption: 'hello' }), `token-${OTHER}`)))).toEqual([403, { error: 'age' }]);
    expect(rpcCalls()).toEqual(['/rest/v1/rpc/open_teaser', '/rest/v1/rpc/close_teaser']);
    expect(ai.run).toHaveBeenCalledTimes(1);
    expect(bucket.objects.size).toBe(1);
  });

  it('a caption the model refuses: 422, the opened story dropped, nothing stored; it does not count toward the 5 a day but does toward the 15 uploads', async () => {
    const { call, teasers, ai, rpcCalls, bucket, opens } = setup([ADULT], { ai: REFUSING });
    expect(await answerOf(await call(post(form([CLIP], { caption: 'you are all so bad at this' }))))).toEqual([422, { error: 'caption', why: 'words' }]);
    expect(rpcCalls()).toEqual(['/rest/v1/rpc/open_teaser', '/rest/v1/rpc/refuse_teaser_caption']);
    expect(teasers).toEqual([]);
    expect(bucket.objects.size).toBe(0);
    expect(opens).toEqual([{ user: USER, teaser: expect.any(String), counted: false }]);
    // An answer the model gives that cannot be read is not a pass either.
    ai.run.mockResolvedValueOnce({ answers: null });
    expect((await call(post(form([CLIP], { caption: 'second try' })))).status).toBe(422);
    // 5 stories still fit (the two refused ones did not count)...
    for (let i = 0; i < TEASERS_PER_DAY; i += 1) expect((await call(post(form([CLIP])))).status).toBe(202);
    expect(await answerOf(await call(post(form([CLIP]))))).toEqual([429, { error: 'limit' }]);
    // ...but every upload counts toward the 15, whatever became of it.
    const tries = setup([ADULT], { ai: REFUSING });
    for (let i = 0; i < TEASER_OPENS_PER_DAY; i += 1) expect((await tries.call(post(form([CLIP], { caption: `try ${i}` })))).status).toBe(422);
    expect(await answerOf(await tries.call(post(form([CLIP], { caption: 'one more' }))))).toEqual([429, { error: 'tries' }]);
    expect(await answerOf(await tries.call(post(form([CLIP]))))).toEqual([429, { error: 'tries' }]);
    expect(tries.ai.run).toHaveBeenCalledTimes(TEASER_OPENS_PER_DAY);
  });

  it('the model not answering is our failure (503): the upload is dropped and counts for nothing; a caption needs the AI binding, a story without one does not', async () => {
    const down = setup([ADULT], { ai: new Error('Workers AI: capacity') });
    expect(await answerOf(await down.call(post(form([CLIP], { caption: 'hello there' }))))).toEqual([503, { error: 'unavailable' }]);
    expect(down.rpcCalls()).toEqual(['/rest/v1/rpc/open_teaser', '/rest/v1/rpc/close_teaser']);
    expect(down.teasers).toEqual([]);
    expect(down.opens).toEqual([]);
    expect(down.bucket.objects.size).toBe(0);
    const { fetchImpl } = setup();
    const env = envWith({ MEDIA: fakeBucket(), AI: undefined });
    const deps = { fetch: fetchImpl as unknown as typeof fetch };
    expect(await answerOf(await handleTeasers(post(form([CLIP], { caption: 'hello there' })), env, deps))).toEqual([503, { error: 'not-configured' }]);
    expect((await handleTeasers(post(form([CLIP])), env, deps)).status).toBe(202);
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
    // (Asked before the file below is there: since 2026-12-28 a caller's try also clears what is under the caller's OWN id.)
    expect((await del(teaser.id, `token-${OTHER}`)).status).toBe(404);
    teaser.video = `teasers/${OTHER}/${teaser.id}.0a1b2c3d.mp4`;
    bucket.objects.set(teaser.video, { bytes: new Uint8Array(1), options: {} });
    expect((await del(teaser.id)).status).toBe(200);
    expect(bucket.objects.has(`teasers/${OTHER}/${teaser.id}.0a1b2c3d.mp4`)).toBe(true);
    expect((await del('not-a-uuid')).status).toBe(404);
    expect((await del(teaser.id, null)).status).toBe(401);
    expect((await handleTeaser(new Request(`${URL_}/${teaser.id}`, { method: 'GET' }), envWith(), {}, teaser.id)).status).toBe(405);
  });

  it('2026-12-28, the bucket away for the first try (503, the row is gone): the second try deletes the files (200), a third finds none (404); another creator’s id deletes nothing', async () => {
    const { call, del, bucket, teasers } = setup([ADULT, TEEN]);
    expect((await call(post(withFace()))).status).toBe(202);
    const teaser = teasers[0]!;
    teaser.video = `teasers/${USER}/${teaser.id}.0a1b2c3d.mp4`;
    teaser.poster = `teasers/${USER}/${teaser.id}.0a1b2c3d.webp`;
    bucket.objects.set(teaser.video, { bytes: new Uint8Array(1), options: {} });
    bucket.objects.set(teaser.poster, { bytes: new Uint8Array(1), options: {} });
    vi.mocked(bucket.delete).mockRejectedValueOnce(new Error('R2 is away'));
    expect((await del(teaser.id)).status).toBe(503);
    expect(teasers).toEqual([]);
    expect(bucket.objects.size).toBe(4);
    expect((await del(teaser.id, `token-${OTHER}`)).status).toBe(404);
    expect(bucket.objects.size).toBe(4);
    const again = await del(teaser.id);
    expect([again.status, await again.json()]).toEqual([200, { deleted: 4 }]);
    expect([...bucket.objects.keys()]).toEqual([]);
    expect((await del(teaser.id)).status).toBe(404);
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
