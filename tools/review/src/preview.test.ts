/**
 * Part 5b: the review job makes and screens a preview, with the network faked and ffmpeg real (the repo's ffmpeg-static):
 * a passing preview goes up and onto its game; a flagged frame and a flagged transcript leave the game without one; a
 * teen's face, a review not published, a piece that does not unseal and a wrong music copy are refused or end in error;
 * the raw pieces are deleted every time; the services send what Supabase and Workers AI expect.
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PREVIEW_CANVAS, PREVIEW_OUTPUT, newSealKey, previewPieceKey, sealPiece, type PreviewEdit } from '@sap/shared/preview';
import { checkPreviewTools, readPreviewSettings } from './main';
import { PREVIEW_FILE_CACHE_CONTROL, previewOne, type PreviewDeps } from './preview';
import { ffmpegAt } from './previewMedia';
import { TemporaryError, aiSaysLater, isTemporary } from './temporary';
import type { StoryScores } from '@sap/api/src/screen';
import { SPEECH_MODEL, r2Bucket, readPreviewJob, supabasePreviewJobs, workersAiScreen, workersAiTranscribe, type MadePreview, type PreviewJob } from './services';
import { previewTurn, run, type WorkerDeps } from './worker';

const ffmpeg = ffmpegAt(createRequire(import.meta.url)('ffmpeg-static') as string);
const MUSIC_DIR = path.resolve(__dirname, '..', '..', '..', 'apps', 'studio', 'public', 'preview-music');
const JOB = '5a4b3c2d-1e0f-4a9b-8c7d-6e5f4a3b2c1d';
const REVIEW = '8f1e2d3c-4b5a-4978-8695-a4b3c2d1e0f9';
const USER = '0b6c3f0e-1d2a-4c5b-9e8f-7a6b5c4d3e2f';
const GAME = 'u-8f1e2d3c4b5a';
let dir = '';
const raw: Record<string, Uint8Array> = {};

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'sap-preview-job-'));
  const at = (name: string) => path.join(dir, name);
  const make = (args: string[]) => ffmpeg(['-hide_banner', '-nostdin', '-y', ...args]);
  await make(['-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=30:duration=7', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=7', '-c:v', 'libvpx', '-b:v', '300k', '-c:a', 'libopus', at('game.webm')]);
  await make(['-f', 'lavfi', '-i', 'testsrc=size=240x320:rate=30:duration=3', '-f', 'lavfi', '-i', 'sine=frequency=660:duration=3', '-c:v', 'libvpx', '-b:v', '150k', '-c:a', 'libopus', at('face-0.webm')]);
  await make(['-f', 'lavfi', '-i', 'sine=frequency=330:duration=3', '-c:a', 'libopus', at('voice.ogg')]);
  raw.game = new Uint8Array(readFileSync(at('game.webm')));
  raw['face-0'] = new Uint8Array(readFileSync(at('face-0.webm')));
  raw.voice = new Uint8Array(readFileSync(at('voice.ogg')));
}, 120_000);
afterAll(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});

/** 2 s of face, a 5 s band, a 2 s voice-over over the band, our music: 7 s. */
function edit(): PreviewEdit {
  return {
    version: 1, layout: 'before-after', canvas: { ...PREVIEW_CANVAS }, durationMs: 7_000,
    game: { media: 'game', inMs: 1_000, outMs: 6_000, atMs: 2_000, fit: 'cover', volume: 0.5 },
    face: [{ media: 'face-0', inMs: 500, outMs: 2_500, atMs: 0, volume: 1, mirror: true }],
    bubble: null, voiceOver: { media: 'voice', inMs: 0, outMs: 2_000, atMs: 3_000, volume: 1 },
    music: { id: 'calm', volume: 0.5, offsetMs: 1_000 },
  };
}

interface Finished { id: string; verdict: string; reason: string | null; media: MadePreview | null }

/** A clean frame's numbers (nothing flagged, nobody in it); a test overrides the ones it is about. */
const CLEAN: StoryScores = { sexual: 0.01, violence: 0.02, hate: 0.01, child: 0.03, person: 0.03, several: 0.01 };

async function fakes(over: Partial<PreviewJob> = {}, options: { screen?: (n: number) => Partial<StoryScores> | Promise<Partial<StoryScores>>; said?: string | Error; finishAs?: string; retryAs?: 'waiting' | 'error'; musicDir?: string } = {}) {
  const seal = newSealKey();
  const names = ['game', 'face-0', 'voice'];
  const types: Record<string, string> = { game: 'video/webm', 'face-0': 'video/webm', voice: 'audio/ogg' };
  const objects = new Map<string, Uint8Array>();
  const pieces: PreviewJob['pieces'] = [];
  for (const name of names) {
    const key = previewPieceKey(USER, JOB, name);
    objects.set(key, await sealPiece(seal, key, raw[name]!));
    pieces.push({ name, type: types[name]!, bytes: raw[name]!.length, key });
  }
  const finished: Finished[] = [];
  const puts: Array<{ key: string; type: string; cache: string; bytes: number }> = [];
  const deleted: string[] = [];
  const logs: string[] = [];
  const screened: string[] = [];
  const heard: Uint8Array[] = [];
  let claimed = false;
  const deps: PreviewDeps = {
    jobs: {
      async claim() {
        if (claimed) return null;
        claimed = true;
        return { id: JOB, review: REVIEW, user: USER, game: GAME, reviewStatus: 'published', band: 'adult', accountOk: true, edit: edit(), pieces, seal, consentAt: '2026-12-09T10:00:00Z', ending: null, ...over };
      },
      async finish(id, verdict, reason, media) {
        finished.push({ id, verdict, reason, media });
        // retry: waiting (its next try), or error time when finish_preview finds the next try too late.
        if (verdict === 'retry') return options.retryAs === 'error' ? { status: 'error', reason: 'time', was: { video: null, poster: null } } : { status: 'waiting', next: '2026-12-10T00:05:00Z', was: { video: null, poster: null } };
        return { status: options.finishAs ?? verdict, was: { video: `creator/${GAME}/preview.00000000.mp4`, poster: null } };
      },
    },
    bucket: {
      async get(key) { return objects.get(key) ?? null; },
      async put(key, bytes, type, cache) { objects.set(key, bytes); puts.push({ key, type, cache, bytes: bytes.length }); },
      async delete(keys) { for (const key of keys) { objects.delete(key); deleted.push(key); } },
    },
    screen: async (photo) => {
      screened.push(photo.file);
      expect(photo.mime).toBe('image/webp');
      return { ...CLEAN, ...(await options.screen?.(screened.length)) };
    },
    transcribe: async (wav) => {
      heard.push(wav);
      if (options.said instanceof Error) throw options.said;
      // 2026-12-11: "add me on Snapchat" or an "@name" heard in a video refuses nothing (Whisper invents them over silence).
      return options.said ?? 'Hi! Watch me beat level three. Add me on Snapchat @maker';
    },
    ffmpeg,
    musicDir: options.musicDir ?? MUSIC_DIR,
    log: (line) => logs.push(line),
  };
  const pieceKeys = pieces.map((p) => p.key);
  return { deps, finished, puts, deleted, logs, screened, heard, objects, pieceKeys };
}

describe('the review job makes a preview (part 5b)', () => {
  it('a pass: made, every frame and the poster screened, the speech heard, up under creator/<game>/, onto the game; the pieces deleted', async () => {
    const f = await fakes();
    expect(await previewOne(f.deps)).toEqual({ idle: false, id: JOB, verdict: 'ready', reason: null });
    expect(f.finished).toHaveLength(1);
    const made = f.finished[0]!;
    expect(made.verdict).toBe('ready');
    expect(made.media).toEqual({ video: expect.stringMatching(new RegExp(`^creator/${GAME}/preview\\.[0-9a-f]{8}\\.mp4$`)), poster: expect.stringMatching(new RegExp(`^creator/${GAME}/poster\\.[0-9a-f]{8}\\.webp$`)), videoBytes: expect.any(Number), posterBytes: expect.any(Number), durationMs: 7_000 });
    expect(made.media!.videoBytes).toBeLessThanOrEqual(PREVIEW_OUTPUT.maxBytes);
    // The poster first, then a frame each second (7) and two inside the face piece.
    expect(f.screened[0]).toBe('poster.webp');
    expect(f.screened).toHaveLength(1 + 7 + 2);
    // The speech: the face's sound and the voice-over, as 16 kHz WAV.
    expect(f.heard).toHaveLength(1);
    expect(Buffer.from(f.heard[0]!.subarray(0, 4)).toString()).toBe('RIFF');
    expect(f.puts.map((p) => [p.key, p.type, p.cache])).toEqual([[made.media!.poster, 'image/webp', PREVIEW_FILE_CACHE_CONTROL], [made.media!.video, 'video/mp4', PREVIEW_FILE_CACHE_CONTROL]]);
    // The raw pieces are gone; the replaced preview's old video too.
    for (const key of f.pieceKeys) expect(f.objects.has(key)).toBe(false);
    expect(f.deleted).toContain(`creator/${GAME}/preview.00000000.mp4`);
    expect(await previewOne(f.deps)).toEqual({ idle: true });
  }, 120_000);

  it('a flagged frame: no preview (picture), nothing left under creator/, the pieces deleted, the speech never sent', async () => {
    // 16 and over: people in every frame are fine (the creator's face is the point); the fourth picture is flagged.
    const f = await fakes({}, { screen: (n) => (n === 4 ? { violence: 0.62, person: 0.9, several: 0.8 } : { person: 0.9, several: 0.8 }) });
    expect(await previewOne(f.deps)).toEqual({ idle: false, id: JOB, verdict: 'refused', reason: 'picture' });
    expect(f.finished.map((x) => [x.verdict, x.reason, x.media])).toEqual([['refused', 'picture', null]]);
    // 2026-12-11: the log names the rule and the number.
    expect(f.logs.at(-1)).toMatch(new RegExp(`^preview ${JOB}: refused \\(picture: frame-003\\.webp violence 0\\.62\\)$`));
    expect(f.screened).toHaveLength(4);
    expect(f.heard).toHaveLength(0);
    expect(f.puts).toEqual([]);
    for (const key of f.pieceKeys) expect(f.objects.has(key)).toBe(false);
  }, 120_000);

  it('a flagged transcript: no preview (words), final; a speech check that refuses the request for good: no preview (error, check)', async () => {
    const flagged = await fakes({}, { said: 'this game is shit, write to someone@example.com' });
    expect(await previewOne(flagged.deps)).toEqual({ idle: false, id: JOB, verdict: 'refused', reason: 'words' });
    expect(flagged.logs.at(-1)).toBe(`preview ${JOB}: refused (words: word, email)`);
    expect(flagged.finished.map((x) => x.verdict)).toEqual(['refused']);
    expect(flagged.puts).toEqual([]);
    expect(flagged.logs.join('\n')).toMatch(/refused \(words: /);
    const broken = await fakes({}, { said: new Error('Workers AI (speech) answered 400') });
    expect(await previewOne(broken.deps)).toEqual({ idle: false, id: JOB, verdict: 'error', reason: 'check' });
    expect(broken.finished.map((x) => [x.verdict, x.reason])).toEqual([['error', 'check']]);
    for (const key of broken.pieceKeys) expect(broken.objects.has(key)).toBe(false);
  }, 120_000);

  it('a check of the moment that fails (the daily allowance, no answer, 5xx) is not an end: the preview waits with its pieces; nothing left under creator/', async () => {
    // Workers AI's daily allowance runs out half-way through the frames.
    const spent = await fakes({}, { screen: (n) => (n < 3 ? {} : Promise.reject(new TemporaryError('Workers AI answered 429: you have used up your daily free allocation of 10,000 neurons'))) });
    expect(await previewOne(spent.deps)).toEqual({ idle: false, id: JOB, verdict: 'waiting', reason: null });
    expect(spent.finished.map((x) => [x.verdict, x.reason, x.media])).toEqual([['retry', null, null]]);
    for (const key of spent.pieceKeys) expect(spent.objects.has(key)).toBe(true);
    expect(spent.puts).toEqual([]);
    expect(spent.logs.join('\n')).toMatch(/waiting \(Workers AI answered 429: .*next try 2026-12-10T00:05:00Z\)/);
    // The speech model does not answer.
    const silent = await fakes({}, { said: new TemporaryError('Workers AI (speech) did not answer: fetch failed') });
    expect(await previewOne(silent.deps)).toMatchObject({ verdict: 'waiting' });
    for (const key of silent.pieceKeys) expect(silent.objects.has(key)).toBe(true);
    // The bucket answers 503 when a piece is read.
    const bucketDown = await fakes();
    bucketDown.deps.bucket.get = async (key) => { throw new TemporaryError(`R2 GET ${key} answered 503`); };
    expect(await previewOne(bucketDown.deps)).toMatchObject({ verdict: 'waiting' });
    // The 2nd video upload fails: the poster already up is taken back, the preview waits.
    const halfUp = await fakes();
    const put = halfUp.deps.bucket.put;
    halfUp.deps.bucket.put = async (key, bytes, type, cache) => { if (key.endsWith('.mp4')) throw new TemporaryError(`R2 PUT ${key} answered 500`); await put(key, bytes, type, cache); };
    expect(await previewOne(halfUp.deps)).toMatchObject({ verdict: 'waiting' });
    expect(halfUp.puts).toHaveLength(1);
    expect(halfUp.objects.has(halfUp.puts[0]!.key)).toBe(false);
    for (const key of halfUp.pieceKeys) expect(halfUp.objects.has(key)).toBe(true);
  }, 120_000);

  it('a try that would come too late ends it (error, time): then the pieces are deleted; a job lost 3 times is only cleared', async () => {
    const late = await fakes({}, { said: new TemporaryError('Workers AI (speech) answered 429: Capacity temporarily exceeded'), retryAs: 'error' });
    expect(await previewOne(late.deps)).toEqual({ idle: false, id: JOB, verdict: 'error', reason: 'time' });
    expect(late.finished.map((x) => x.verdict)).toEqual(['retry']);
    for (const key of late.pieceKeys) expect(late.objects.has(key)).toBe(false);
    expect(late.puts).toEqual([]);
    const lost = await fakes({ ending: 'check' });
    expect(await previewOne(lost.deps)).toEqual({ idle: false, id: JOB, verdict: 'error', reason: 'check' });
    expect(lost.screened).toEqual([]);
    expect(lost.finished.map((x) => [x.verdict, x.reason])).toEqual([['error', 'check']]);
    expect(lost.deleted.sort()).toEqual([...lost.pieceKeys].sort());
  }, 120_000);

  it('under 16 at the claim, a face or a voice is refused (age) before anything is read; a person in a teen’s frames is refused', async () => {
    const teen = await fakes({ band: 'teen' });
    expect(await previewOne(teen.deps)).toEqual({ idle: false, id: JOB, verdict: 'refused', reason: 'age' });
    expect(teen.screened).toEqual([]);
    const noConsent = await fakes({ consentAt: null });
    expect(await previewOne(noConsent.deps)).toEqual({ idle: false, id: JOB, verdict: 'refused', reason: 'age' });
    const gameOnly = await fakes({ band: 'teen', edit: { ...edit(), durationMs: 5_000, game: { ...edit().game, atMs: 0 }, face: [], voiceOver: null } }, { screen: () => ({ person: 0.9 }) });
    const claim = gameOnly.deps.jobs.claim;
    gameOnly.deps.jobs.claim = async () => {
      const job = await claim();
      return job ? { ...job, pieces: job.pieces.filter((p) => p.name === 'game') } : null;
    };
    expect(await previewOne(gameOnly.deps)).toEqual({ idle: false, id: JOB, verdict: 'refused', reason: 'picture' });
  }, 120_000);

  it('a review not published only clears its pieces; a piece that does not unseal or is not what it says is refused (media)', async () => {
    const refused = await fakes({ reviewStatus: 'refused', game: null });
    expect(await previewOne(refused.deps)).toEqual({ idle: false, id: JOB, verdict: 'refused', reason: 'game' });
    expect(refused.deleted.sort()).toEqual([...refused.pieceKeys].sort());
    const wrongKey = await fakes({ seal: newSealKey() });
    expect(await previewOne(wrongKey.deps)).toEqual({ idle: false, id: JOB, verdict: 'refused', reason: 'media' });
    const swapped = await fakes();
    const claim = swapped.deps.jobs.claim;
    swapped.deps.jobs.claim = async () => {
      const job = await claim();
      return job ? { ...job, pieces: job.pieces.map((p) => (p.name === 'voice' ? { ...p, type: 'video/mp4' } : p)) } : null;
    };
    expect(await previewOne(swapped.deps)).toEqual({ idle: false, id: JOB, verdict: 'refused', reason: 'media' });
    // An edit list the decoded lengths break (the band runs past the take).
    const long = await fakes({ edit: { ...edit(), durationMs: 12_000, game: { ...edit().game, inMs: 0, outMs: 10_000 } } });
    expect(await previewOne(long.deps)).toEqual({ idle: false, id: JOB, verdict: 'refused', reason: 'edit' });
  }, 120_000);

  it('our music must be the listed copy (else the preview waits for the next deploy); a game that left published meanwhile takes its files back', async () => {
    const empty = mkdtempSync(path.join(tmpdir(), 'sap-no-music-'));
    try {
      const noMusic = await fakes({}, { musicDir: empty });
      expect(await previewOne(noMusic.deps)).toEqual({ idle: false, id: JOB, verdict: 'waiting', reason: null });
      expect(noMusic.screened).toEqual([]);
      for (const key of noMusic.pieceKeys) expect(noMusic.objects.has(key)).toBe(true);
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
    const pulled = await fakes({}, { finishAs: 'refused' });
    expect(await previewOne(pulled.deps)).toEqual({ idle: false, id: JOB, verdict: 'refused', reason: 'game' });
    expect(pulled.puts).toHaveLength(2);
    for (const put of pulled.puts) expect(pulled.objects.has(put.key)).toBe(false);
  }, 120_000);

  it('2026-12-28, the last finish\'s ANSWER is lost: the preview is on its game, the database refuses the second end, and its files stay; refused for good or gone, they go; a wait takes them back only once it is taken', async () => {
    // ffmpeg played (the lengths read for real, each file it is asked for a few bytes): only the end of the job is looked at.
    const played: PreviewDeps['ffmpeg'] = async (args) => {
      const out = args.at(-1)!;
      if (out === '-') return ffmpeg(args);
      writeFileSync(out.replace('%03d', '001'), 'made');
      return '';
    };
    const up = (f: Awaited<ReturnType<typeof fakes>>) => [...f.objects.keys()].filter((key) => key.startsWith('creator/'));
    for (const how of ['lost', 'refused', 'gone'] as const) {
      const f = await fakes();
      f.deps.ffmpeg = played;
      // finish_preview as the SQL is: it closes a preview once, and refuses any other end.
      let row = 'making';
      f.deps.jobs.finish = async (id, verdict, reason, media) => {
        f.finished.push({ id, verdict, reason, media });
        if (how === 'gone') throw new Error(`finish_preview answered 404: {"code":"P0002","message":"finish_preview: no preview ${id}"}`);
        if (row !== 'making') throw new Error(`finish_preview answered 400: {"code":"22023","message":"finish_preview: ${id} is ${row}, not making"}`);
        if (verdict === 'ready' && how === 'refused') throw new Error('finish_preview answered 400: {"code":"22023","message":"finish_preview: media"}');
        row = verdict;
        if (verdict === 'ready') throw new TypeError('fetch failed');
        return { status: verdict, reason, was: { video: null, poster: null } };
      };
      expect(await previewOne(f.deps), how).toEqual({ idle: false, id: JOB, verdict: 'error', reason: 'check' });
      expect(f.finished.map((x) => x.verdict), how).toEqual(['ready', 'error']);
      expect(up(f), how).toHaveLength(how === 'lost' ? 2 : 0);
    }
    for (const taken of [true, false]) {
      const f = await fakes();
      f.deps.ffmpeg = played;
      const put = f.deps.bucket.put;
      f.deps.bucket.put = async (...args) => { await put(...args); throw new TemporaryError('R2 PUT did not answer'); };
      if (!taken) f.deps.jobs.finish = async () => { throw new TypeError('fetch failed'); };
      expect(await previewOne(f.deps)).toMatchObject({ verdict: 'waiting' });
      expect(up(f)).toHaveLength(taken ? 0 : 1);
    }
  }, 60_000);

  it('the loop makes previews only once the review queue is empty, and a previews queue it cannot read never stops the reviews', async () => {
    const order: string[] = [];
    const stop = new AbortController();
    let reviews = 2;
    const deps = {
      jobs: { claim: async () => { order.push('review'); if (reviews-- > 0) throw new Error('down'); return null; }, finish: async () => 'error' },
      bucket: { get: async () => null, put: async () => undefined, delete: async () => undefined },
      inputs: async () => { throw new Error('unused'); },
      screen: async () => ({ approved: true, person: false }),
      log: () => undefined,
      previews: { jobs: { claim: async () => { order.push('preview'); throw new Error('claim_preview answered 404'); }, finish: async () => ({ status: 'error', was: { video: null, poster: null } }) } } as unknown as PreviewDeps,
    } as unknown as WorkerDeps;
    let sleeps = 0;
    await run(deps, { pollSeconds: 1, signal: stop.signal, sleep: async () => { sleeps += 1; if (sleeps >= 3) stop.abort(); } });
    expect(order).toEqual(['review', 'review', 'review', 'preview']);
    expect(await previewTurn({ ...deps, previews: undefined })).toBe(true);
  });
});

describe('the previews’ services (part 5b)', () => {
  const answer = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  it('reads a claim strictly, and an empty queue as null', () => {
    expect(readPreviewJob([])).toBeNull();
    expect(readPreviewJob(null)).toBeNull();
    const row = { id: JOB, review_id: REVIEW, user_id: USER, game: GAME, review_status: 'published', band: 'adult', account_ok: true, edit: edit(), pieces: [{ name: 'game', type: 'video/webm', bytes: 10, key: 'k' }], seal: 'ab'.repeat(32), consent_at: null };
    expect(readPreviewJob([row])).toEqual({ id: JOB, review: REVIEW, user: USER, game: GAME, reviewStatus: 'published', band: 'adult', accountOk: true, edit: edit(), pieces: row.pieces, seal: 'ab'.repeat(32), consentAt: null, ending: null });
    expect(readPreviewJob([{ ...row, ending: 'check' }])?.ending).toBe('check');
    expect(() => readPreviewJob([{ ...row, pieces: [{ name: 'game' }] }])).toThrow('a piece without');
    expect(() => readPreviewJob([{ ...row, review_id: undefined }])).toThrow('without id');
  });

  it('calls claim_preview and finish_preview with the job secret and the publishable key', async () => {
    const sent: Array<{ url: string; body: unknown; auth: string | null }> = [];
    const jobs = supabasePreviewJobs({ url: 'https://ref.supabase.test/', key: 'publishable', secret: 'job-secret', fetch: async (url, init) => {
      sent.push({ url: String(url), body: JSON.parse(String(init?.body)), auth: new Headers(init?.headers).get('authorization') });
      if (String(url).endsWith('claim_preview')) return answer([]);
      const verdict = (JSON.parse(String(init?.body)) as { p_verdict: string }).p_verdict;
      return verdict === 'retry' ? answer({ id: JOB, status: 'waiting', next: '2026-12-09T12:10:00+00:00', attempts: 1 }) : answer({ id: JOB, status: verdict, was: { video: 'creator/u-1/preview.00000000.mp4', poster: null } });
    } });
    expect(await jobs.claim()).toBeNull();
    const media = { video: 'v', poster: 'p', videoBytes: 1, posterBytes: 1, durationMs: 1 };
    expect(await jobs.finish(JOB, 'ready', 'words', media)).toEqual({ status: 'ready', reason: null, next: null, was: { video: 'creator/u-1/preview.00000000.mp4', poster: null } });
    await jobs.finish(JOB, 'refused', 'words', media);
    expect(await jobs.finish(JOB, 'retry', 'words', media)).toEqual({ status: 'waiting', reason: null, next: '2026-12-09T12:10:00+00:00', was: { video: null, poster: null } });
    expect(sent.map((s) => [s.url, s.body, s.auth])).toEqual([
      ['https://ref.supabase.test/rest/v1/rpc/claim_preview', { p_secret: 'job-secret' }, 'Bearer publishable'],
      ['https://ref.supabase.test/rest/v1/rpc/finish_preview', { p_secret: 'job-secret', p_id: JOB, p_verdict: 'ready', p_reason: null, p_media: media }, 'Bearer publishable'],
      ['https://ref.supabase.test/rest/v1/rpc/finish_preview', { p_secret: 'job-secret', p_id: JOB, p_verdict: 'refused', p_reason: 'words', p_media: null }, 'Bearer publishable'],
      ['https://ref.supabase.test/rest/v1/rpc/finish_preview', { p_secret: 'job-secret', p_id: JOB, p_verdict: 'retry', p_reason: null, p_media: null }, 'Bearer publishable'],
    ]);
  });

  it('sends the speech to Whisper (large v3 turbo) as base64 with the voice filter, and fails without text', async () => {
    const sent: Array<{ url: string; body: Record<string, unknown> }> = [];
    let n = 0;
    const transcribe = workersAiTranscribe({ account: 'acc', token: 'tok', fetch: async (url, init) => {
      sent.push({ url: String(url), body: JSON.parse(String(init?.body)) as Record<string, unknown> });
      n += 1;
      return n === 1 ? answer({ success: true, result: { text: ' hello there', word_count: 2 } }) : n === 2 ? answer({ success: true, result: {} }) : answer({ success: false }, 500);
    } });
    expect(SPEECH_MODEL).toBe('@cf/openai/whisper-large-v3-turbo');
    expect(await transcribe(new Uint8Array([1, 2, 3]))).toBe(' hello there');
    expect(sent[0]).toEqual({ url: 'https://api.cloudflare.com/client/v4/accounts/acc/ai/run/@cf/openai/whisper-large-v3-turbo', body: { audio: 'AQID', vad_filter: true } });
    await expect(transcribe(new Uint8Array([1]))).rejects.toThrow('without text');
    await expect(transcribe(new Uint8Array([1]))).rejects.toThrow('answered 500');
  });

  it('tells a failure of the moment (no answer, a timeout, 429, 5xx, the daily allowance) from a real answer', async () => {
    const said = async (respond: () => Promise<Response>): Promise<unknown> => {
      const screen = workersAiScreen({ account: 'acc', token: 'tok', fetch: respond });
      return screen({ file: 'f.webp', sha256: 'x', mime: 'image/webp', bytes: new Uint8Array([1]), use: 'image' }).then(() => 'ok', (error: unknown) => error);
    };
    const allowance = { success: false, errors: [{ code: 4006, message: 'AiError: you have used up your daily free allocation of 10,000 neurons, please upgrade to Cloudflare\'s Workers Paid plan' }] };
    const temporary = [
      await said(async () => { throw new TypeError('fetch failed'); }),
      await said(async () => { throw new DOMException('The operation was aborted due to timeout', 'TimeoutError'); }),
      await said(async () => answer({ success: false }, 429)),
      await said(async () => answer({ success: false }, 502)),
      await said(async () => answer(allowance, 400)),
      await said(async () => answer(allowance, 200)),
      await said(async () => answer({ success: false, errors: [{ code: 3040, message: 'Capacity temporarily exceeded, please try again.' }] }, 400)),
    ];
    for (const error of temporary) expect(isTemporary(error), String(error)).toBe(true);
    const final = [await said(async () => answer({ success: false, errors: [{ code: 5006, message: 'bad input' }] }, 400)), await said(async () => answer({ success: false, result: {} }))];
    for (const error of final) expect(error instanceof Error && !isTemporary(error), String(error)).toBe(true);
    expect(aiSaysLater('{"errors":[{"code":3036,"message":"Account limited"}]}')).toBe(true);
    expect(aiSaysLater('{"errors":[{"code":5006,"message":"Invalid image"}]}')).toBe(false);
    // The bucket: 503 and no answer are of the moment; 403 is not.
    const bucket = (status: number | 'none') => r2Bucket({ endpoint: 'https://acc.r2.cloudflarestorage.com', bucket: 'b', accessKeyId: 'id', secretAccessKey: 'secret', fetch: async () => { if (status === 'none') throw new TypeError('fetch failed'); return new Response('', { status }); } });
    for (const [status, temporaryOne] of [[503, true], ['none', true], [429, true], [403, false]] as const) {
      const error = await bucket(status).get('k').then(() => null, (e: unknown) => e);
      expect(isTemporary(error), `R2 ${status}`).toBe(temporaryOne);
    }
    // ffmpeg that does not start, or runs past its time, is this machine's moment; a file it refuses is not.
    const missing = await ffmpegAt(path.join(tmpdir(), 'no-such-ffmpeg-here'))(['-version']).then(() => null, (e: unknown) => e);
    expect(isTemporary(missing)).toBe(true);
    const slow = await ffmpeg(['-hide_banner', '-nostdin', '-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30', '-t', '600', '-f', 'null', '-'], { timeoutMs: 300 }).then(() => null, (e: unknown) => e);
    expect(isTemporary(slow), String(slow)).toBe(true);
    const bad = await ffmpeg(['-hide_banner', '-nostdin', '-i', path.join(tmpdir(), 'no-such-input.webm'), '-f', 'null', '-']).then(() => null, (e: unknown) => e);
    expect(bad instanceof Error && !isTemporary(bad)).toBe(true);
  });

  it('--check finds ffmpeg’s encoders and the six tracks as listed; previews are on unless switched off', async () => {
    expect(await checkPreviewTools(ffmpeg, MUSIC_DIR)).toEqual([]);
    const empty = mkdtempSync(path.join(tmpdir(), 'sap-no-music-'));
    try {
      expect(await checkPreviewTools(ffmpeg, empty)).toHaveLength(6);
      expect(await checkPreviewTools(ffmpegAt(path.join(empty, 'no-ffmpeg')), MUSIC_DIR)).toEqual([expect.stringContaining('ffmpeg does not run')]);
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
    expect(readPreviewSettings({}).on).toBe(true);
    expect(readPreviewSettings({ REVIEW_PREVIEWS: 'off', PREVIEW_FFMPEG: '/usr/bin/ffmpeg', PREVIEW_MUSIC_DIR: '/app/preview-music' })).toEqual({ on: false, ffmpeg: '/usr/bin/ffmpeg', musicDir: '/app/preview-music', moments: true, teasers: true });
  });
});
