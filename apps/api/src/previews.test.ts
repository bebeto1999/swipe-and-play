import { describe, expect, it, vi } from 'vitest';
import { PREVIEW_CANVAS, PREVIEW_UPLOADS_PER_DAY, previewPieceKey, unsealPiece, type PreviewEdit } from '@sap/shared/preview';
import { handlePhotoDelete } from './photoDelete';
import { PREVIEW_PIECE_TYPE, handlePreview } from './previews';
import { REVIEW_CACHE_CONTROL } from './reviews';
import { OTHER, SECRET, USER, envWith, fakeBucket, fakeSupabase, type FakeUser } from './testing';

// Part 5b: POST and GET /api/reviews/<id>/preview with R2 and Supabase faked. The fake below follows
// 20261210070000_previews.sql's open_preview, close_preview and my_preview; auth and the profile are testing.ts's.
const ADULT: FakeUser = { id: USER, band: 'adult' };
const TEEN: FakeUser = { id: OTHER, band: 'teen' };
const REVIEW = '0b0f3c52-9a1e-4c55-8f39-2f1d2c3b4a5e';
const THEIRS = '1c1f3c52-9a1e-4c55-8f39-2f1d2c3b4a5e';
const DECIDED = '2d2f3c52-9a1e-4c55-8f39-2f1d2c3b4a5e';
const URL_ = (id = REVIEW) => `https://swipeandplay.pages.dev/api/reviews/${id}/preview`;

const pad = (head: number[], size = 256) => {
  const out = new Uint8Array(size);
  out.set(head);
  for (let i = head.length; i < size; i += 1) out[i] = (i * 7) & 0xff;
  return out;
};
const WEBM = pad([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d]);
const MP4 = pad([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
const OGG = pad([0x4f, 0x67, 0x67, 0x53, 0, 2]);

function gameOnly(over: Partial<PreviewEdit> = {}): PreviewEdit {
  return {
    version: 1, layout: 'before-after', canvas: { ...PREVIEW_CANVAS }, durationMs: 8_000,
    game: { media: 'game', inMs: 1_000, outMs: 9_000, atMs: 0, fit: 'cover', volume: 0.6 },
    face: [], bubble: null, voiceOver: null, music: { id: 'upbeat', volume: 0.5, offsetMs: 0 }, ...over,
  };
}
/** A face clip of 3 s before an 8 s band, and a voice-over. */
function withFace(): PreviewEdit {
  return gameOnly({
    durationMs: 11_000,
    game: { media: 'game', inMs: 1_000, outMs: 9_000, atMs: 3_000, fit: 'cover', volume: 0.6 },
    face: [{ media: 'face-0', inMs: 0, outMs: 3_000, atMs: 0, volume: 1, mirror: true }],
    voiceOver: { media: 'voice', inMs: 0, outMs: 4_000, atMs: 4_000, volume: 0.9 },
  });
}

type Part = [name: string, bytes: Uint8Array, type: string];
function form(edit: unknown, parts: Part[], extra: Record<string, string> = {}): FormData {
  const data = new FormData();
  data.append('edit', typeof edit === 'string' ? edit : JSON.stringify(edit));
  for (const [name, bytes, type] of parts) data.append(name, new Blob([bytes as Uint8Array<ArrayBuffer>], { type }), `${name}.bin`);
  for (const [name, value] of Object.entries(extra)) data.append(name, value);
  return data;
}
const GAME: Part = ['game', WEBM, 'video/webm;codecs=vp9'];
const FACE: Part = ['face-0', WEBM, 'video/webm'];
const VOICE: Part = ['voice', OGG, 'audio/ogg'];

const post = (body: FormData, id = REVIEW, token: string | null = `token-${USER}`, headers: Record<string, string> = {}) =>
  new Request(URL_(id), { method: 'POST', body, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers } });

interface Job { id: string; user: string; review: string; status: string; seal: string; pieces: Array<{ name: string; type: string; bytes: number; key: string }>; upload: Record<string, unknown> }

function setup(users: FakeUser[] = [ADULT], options: { limit?: number; myPreview?: unknown } = {}) {
  const base = fakeSupabase(users);
  const jobs: Job[] = [];
  const reviews: Record<string, { user: string; open: boolean }> = { [REVIEW]: { user: USER, open: true }, [THEIRS]: { user: 'someone-else', open: true }, [DECIDED]: { user: USER, open: false } };
  const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  let n = 0;
  const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
    const token = new Headers(init?.headers).get('authorization')?.replace(/^Bearer /, '') ?? '';
    const user = users.find((u) => `token-${u.id}` === token);
    const body = typeof init?.body === 'string' ? (JSON.parse(init.body) as Record<string, unknown>) : {};
    if (url.pathname === '/rest/v1/rpc/open_preview' && user) {
      if (body.p_secret !== SECRET) return answer(403, { code: '42501', message: 'open_preview: only the upload function opens a preview' });
      const upload = body.p_upload as Record<string, unknown>;
      const pieces = upload.pieces as Array<{ name: string; type: string; bytes: number }>;
      if (pieces.some((p) => p.name !== 'game') && user.band !== 'adult') return answer(403, { code: '42501', message: 'open_preview: age', hint: 'age' });
      const review = reviews[String(body.p_review)];
      if (!review || review.user !== user.id) return answer(404, { code: 'P0002', message: 'open_preview: no review of this player' });
      if (!review.open) return answer(400, { code: '55000', message: 'open_preview: decided', hint: 'decided' });
      if (jobs.filter((j) => j.user === user.id).length >= (options.limit ?? PREVIEW_UPLOADS_PER_DAY)) return answer(400, { code: '23514', message: 'preview limit: at most 3 previews a day per creator' });
      const replaced = jobs.filter((j) => j.review === body.p_review && ['uploading', 'queued'].includes(j.status));
      for (const old of replaced) old.status = 'replaced';
      n += 1;
      const id = `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
      const job: Job = { id, user: user.id, review: String(body.p_review), status: 'uploading', seal: String(upload.seal), pieces: pieces.map((p) => ({ ...p, key: previewPieceKey(user.id, id, p.name) })), upload };
      jobs.push(job);
      return answer(200, { id, status: 'uploading', pieces: job.pieces, replaced: replaced.map((j) => j.id) });
    }
    if (url.pathname === '/rest/v1/rpc/close_preview' && user) {
      const job = jobs.find((j) => j.id === body.p_id && j.user === user.id);
      if (!body.p_stored) {
        if (job) jobs.splice(jobs.indexOf(job), 1);
        return answer(200, { id: body.p_id, status: 'gone' });
      }
      if (!job) return answer(404, { code: 'P0002', message: 'close_preview: none' });
      job.status = 'queued';
      return answer(200, { id: job.id, status: 'queued' });
    }
    if (url.pathname === '/rest/v1/rpc/my_preview' && user) return answer(200, options.myPreview ?? null);
    return base.fetch(input, init);
  });
  const bucket = fakeBucket();
  const env = envWith({ MEDIA: bucket });
  const call = (request: Request, id = REVIEW) => handlePreview(request, env, { fetch: fetchImpl as unknown as typeof fetch }, id);
  const rpcCalls = () => fetchImpl.mock.calls.map(([input]) => new URL(String(input)).pathname).filter((p) => p.startsWith('/rest/v1/rpc/'));
  return { jobs, bucket, env, call, fetchImpl, rpcCalls };
}

describe('POST /api/reviews/<id>/preview (part 5b)', () => {
  it('seals each piece with the upload’s own key and stores it privately beside the review’s zip, then queues it (202)', async () => {
    const { call, bucket, jobs } = setup();
    const response = await call(post(form(gameOnly(), [GAME])));
    expect(response.status).toBe(202);
    const job = jobs[0]!;
    expect(await response.json()).toEqual({ preview: { id: job.id, status: 'queued' } });
    const key = `reviews/${USER}/previews/${job.id}/game.sealed`;
    expect([...bucket.objects.keys()]).toEqual([key]);
    const stored = bucket.objects.get(key)!;
    // Never the bytes as they came: ciphertext the public address could serve but nobody can read without the database's key.
    expect(Buffer.from(stored.bytes).includes(Buffer.from(WEBM.subarray(0, 64)))).toBe(false);
    expect([...await unsealPiece(job.seal, key, stored.bytes)]).toEqual([...WEBM]);
    expect(stored.options).toEqual({ httpMetadata: { contentType: PREVIEW_PIECE_TYPE, cacheControl: REVIEW_CACHE_CONTROL, contentDisposition: 'attachment' } });
    // The database got the edit as checked, the sniffed types and sizes, consent false (no face, no voice).
    expect(job.upload).toMatchObject({ pieces: [{ name: 'game', type: 'video/webm', bytes: WEBM.length }], consent: false, edit: gameOnly() });
    expect(job.seal).toMatch(/^[0-9a-f]{64}$/);
    expect(job.status).toBe('queued');
  });

  it('takes a face and a voice from 16 and over with consent; a teen sends the game only', async () => {
    const adult = setup();
    const response = await adult.call(post(form(withFace(), [GAME, FACE, VOICE], { consent: 'yes' })));
    expect(response.status).toBe(202);
    expect(adult.jobs[0]!.upload.consent).toBe(true);
    expect([...adult.bucket.objects.keys()].sort()).toEqual(['face-0', 'game', 'voice'].map((name) => `reviews/${USER}/previews/${adult.jobs[0]!.id}/${name}.sealed`));

    const teen = setup([TEEN]);
    const asTeen = (body: FormData) => teen.call(post(body, REVIEW, `token-${OTHER}`));
    // A face file from a teen is refused before anything is recorded, even with an edit list stripped of faces.
    expect(await (await asTeen(form(gameOnly(), [GAME, FACE], { consent: 'yes' }))).json()).toEqual({ error: 'age' });
    expect(await (await asTeen(form(gameOnly(), [GAME, VOICE], { consent: 'yes' }))).json()).toEqual({ error: 'age' });
    expect(teen.rpcCalls()).toEqual([]);
    expect(teen.bucket.objects.size).toBe(0);
  });

  it('refuses a face or a voice without consent (403 age), the age band being the database’s', async () => {
    const { call, rpcCalls } = setup();
    const response = await call(post(form(withFace(), [GAME, FACE, VOICE])));
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: 'age' });
    expect(rpcCalls()).toEqual([]);
    // A profile with no band (never answered): not allowed at all.
    const unknown = setup([{ id: USER, band: null }]);
    expect((await unknown.call(post(form(gameOnly(), [GAME])))).status).toBe(403);
  });

  it('reads each piece’s real container: a declared type the bytes do not match is refused', async () => {
    const { call, rpcCalls } = setup();
    for (const parts of [[['game', MP4, 'video/webm']], [['game', WEBM, 'video/mp4']], [['game', pad([0x89, 0x50, 0x4e, 0x47]), 'video/webm']], [GAME, ['voice', WEBM, 'audio/ogg']]] as Part[][]) {
      const response = await call(post(form(parts.length > 1 ? withFace() : gameOnly(), parts, { consent: 'yes' })));
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ error: 'media-type' });
    }
    // An MP4 game band (Safari) is taken.
    expect((await call(post(form(gameOnly(), [['game', MP4, 'video/mp4']])))).status).toBe(202);
    expect(rpcCalls()).toEqual(['/rest/v1/rpc/open_preview', '/rest/v1/rpc/close_preview']);
  });

  it('checks the edit list as the contract does (the music, the band, pieces sent but unused), before anything is recorded', async () => {
    const { call, rpcCalls } = setup();
    const answer = async (edit: unknown, parts: Part[] = [GAME]) => {
      const response = await call(post(form(edit, parts)));
      return [response.status, ((await response.json()) as { error: string }).error];
    };
    expect(await answer(gameOnly({ music: { id: 'polka', volume: 0.5, offsetMs: 0 } }))).toEqual([400, 'music-unknown']);
    expect(await answer(gameOnly({ durationMs: 4_000, game: { media: 'game', inMs: 0, outMs: 4_000, atMs: 0, fit: 'cover', volume: 1 } }))).toEqual([400, 'game-short']);
    expect(await answer(gameOnly(), [GAME, ['face-1', WEBM, 'video/webm']])).toEqual([403, 'age']);
    expect(await answer('{not json')).toEqual([400, 'shape']);
    expect(await answer(gameOnly(), [])).toEqual([400, 'media-missing']);
    const other = form(gameOnly(), [GAME]);
    other.append('build', new Blob([WEBM as Uint8Array<ArrayBuffer>]), 'x.zip');
    expect((await (await call(post(other))).json())).toEqual({ error: 'media-unused' });
    expect(rpcCalls()).toEqual([]);
  });

  it('caps the request and each piece (413), before the session for a declared size', async () => {
    const { call, fetchImpl } = setup();
    const huge = await call(post(form(gameOnly(), [GAME]), REVIEW, `token-${USER}`, { 'content-length': String(40 * 1024 * 1024) }));
    expect(huge.status).toBe(413);
    expect(fetchImpl).not.toHaveBeenCalled();
    const bigFace = pad([...WEBM.subarray(0, 16)], 4 * 1024 * 1024 + 1);
    const response = await call(post(form(withFace(), [GAME, ['face-0', bigFace, 'video/webm'], VOICE], { consent: 'yes' })));
    expect(response.status).toBe(413);
    expect(await response.json()).toEqual({ error: 'too-big' });
  });

  it('answers 401 without a session, 403 for a guest, 404 for another player’s review or a bad id, 409 once decided, 405 for other methods', async () => {
    const { call } = setup([ADULT, { id: OTHER, anonymous: true }]);
    expect((await call(post(form(gameOnly(), [GAME]), REVIEW, null))).status).toBe(401);
    expect((await call(post(form(gameOnly(), [GAME]), REVIEW, `token-${OTHER}`))).status).toBe(403);
    const theirs = await call(post(form(gameOnly(), [GAME]), THEIRS), THEIRS);
    expect([theirs.status, await theirs.json()]).toEqual([404, { error: 'not-found' }]);
    const decided = await call(post(form(gameOnly(), [GAME]), DECIDED), DECIDED);
    expect([decided.status, await decided.json()]).toEqual([409, { error: 'decided' }]);
    expect((await call(post(form(gameOnly(), [GAME]), 'not-a-uuid'), 'not-a-uuid')).status).toBe(404);
    expect((await call(new Request(URL_(), { method: 'PUT' }))).status).toBe(405);
  });

  it('enforces the daily limit in the database before storing (429), and a newer preview of a review replaces the older one’s pieces', async () => {
    const { call, bucket, jobs } = setup();
    expect((await call(post(form(gameOnly(), [GAME])))).status).toBe(202);
    const first = jobs[0]!.id;
    expect([...bucket.objects.keys()]).toEqual([`reviews/${USER}/previews/${first}/game.sealed`]);
    expect((await call(post(form(gameOnly(), [GAME])))).status).toBe(202);
    expect(jobs[0]!.status).toBe('replaced');
    expect([...bucket.objects.keys()]).toEqual([`reviews/${USER}/previews/${jobs[1]!.id}/game.sealed`]);
    expect((await call(post(form(gameOnly(), [GAME])))).status).toBe(202);
    const limited = await call(post(form(gameOnly(), [GAME])));
    expect([limited.status, await limited.json()]).toEqual([429, { error: 'limit' }]);
    expect(bucket.objects.size).toBe(1);
  });

  it('drops the upload when a store fails (503): nothing half-made stays', async () => {
    const { call, bucket, jobs, rpcCalls } = setup();
    let puts = 0;
    bucket.put.mockImplementation(async (key: string, value: Uint8Array) => {
      puts += 1;
      if (puts === 2) throw new Error('r2 down');
      bucket.objects.set(key, { bytes: new Uint8Array(value), options: {} });
      return { key };
    });
    const response = await call(post(form(withFace(), [GAME, FACE, VOICE], { consent: 'yes' })));
    expect(response.status).toBe(503);
    expect(bucket.objects.size).toBe(0);
    expect(jobs).toEqual([]);
    expect(rpcCalls()).toEqual(['/rest/v1/rpc/open_preview', '/rest/v1/rpc/close_preview']);
  });
});

describe('GET /api/reviews/<id>/preview (part 5b)', () => {
  it('reads where the caller’s preview stands, or null', async () => {
    const ready = { status: 'ready', reason: null, video: 'creator/u-0b0f3c529a1e/preview.0a1b2c3d.mp4', poster: 'creator/u-0b0f3c529a1e/poster.0a1b2c3d.webp', at: '2026-12-09T12:00:00Z' };
    const some = setup([ADULT], { myPreview: ready });
    const response = await some.call(new Request(URL_(), { headers: { authorization: `Bearer token-${USER}` } }));
    expect(await response.json()).toEqual({ preview: ready });
    const none = setup();
    expect(await (await none.call(new Request(URL_(), { headers: { authorization: `Bearer token-${USER}` } }))).json()).toEqual({ preview: null });
    expect((await none.call(new Request(URL_()))).status).toBe(401);
  });
});

describe('Delete my data covers the made previews (part 5b)', () => {
  it('DELETE /api/photos deletes creator/<studio game>/preview.<hash>.mp4 and poster.<hash>.webp of the caller’s games', async () => {
    const bucket = fakeBucket();
    const put = (key: string) => bucket.objects.set(key, { bytes: new Uint8Array(), options: {} });
    put('creator/u-0b0f3c529a1e/preview.0a1b2c3d.mp4');
    put('creator/u-0b0f3c529a1e/poster.0a1b2c3d.webp');
    put('creator/u-1c1f3c529a1e/preview.0a1b2c3d.mp4');
    const supabase = fakeSupabase([ADULT], { published: { 'u-0b0f3c529a1e': { owner: USER }, 'u-1c1f3c529a1e': { owner: OTHER } } });
    const response = await handlePhotoDelete(new Request('https://swipeandplay.pages.dev/api/photos', { method: 'DELETE', headers: { authorization: `Bearer token-${USER}` } }), envWith({ MEDIA: bucket }), { fetch: supabase.fetch });
    expect(await response.json()).toEqual({ deleted: 2 });
    expect([...bucket.objects.keys()]).toEqual(['creator/u-1c1f3c529a1e/preview.0a1b2c3d.mp4']);
  });
});
