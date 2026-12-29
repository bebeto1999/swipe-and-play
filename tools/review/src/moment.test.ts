/**
 * Part 6: the review job makes and screens a player's moment, with the network faked and ffmpeg real (the repo's
 * ffmpeg-static): a render with and without a face (720x1280, the last 10 s, the bubble, the sound), a pass that goes up
 * under moments/<user>/ and live, a flagged frame, a flagged transcript, a temporary failure that waits with its pieces
 * kept, a teen's face, a moment deleted while it was made; and the queue's order (reviews, previews, moments).
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { MOMENT_OUTPUT, momentPieceKey } from '@sap/shared/moments';
import { newSealKey, sealPiece } from '@sap/shared/preview';
import { MOMENT_FILE_CACHE_CONTROL, momentEdit, momentOne, type MomentDeps } from './moment';
import { ffmpegAt, probe, renderArgs } from './previewMedia';
import type { StoryScores } from '@sap/api/src/screen';
import type { RefusalDetail } from './storyScreen';
import { MomentGone, readMomentJob, supabaseMomentJobs, type MadeMoment, type MomentJob } from './services';
import { TemporaryError } from './temporary';
import { momentTurn, run, type WorkerDeps } from './worker';
import { readPreviewSettings } from './main';

const ffmpeg = ffmpegAt(createRequire(import.meta.url)('ffmpeg-static') as string);
const MOMENT = '6b5c4d3e-2f1a-4b0c-9d8e-7f6a5b4c3d2e';
const USER = '0b6c3f0e-1d2a-4c5b-9e8f-7a6b5c4d3e2f';
let dir = '';
const raw: Record<string, Uint8Array> = {};

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'sap-moment-job-'));
  const at = (name: string) => path.join(dir, name);
  const make = (args: string[]) => ffmpeg(['-hide_banner', '-nostdin', '-y', ...args]);
  // A 14 s rolling clip (landscape, as a game canvas may be) with the game's sound, and a 9.5 s selfie with a voice.
  await make(['-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=30:duration=14', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=14', '-c:v', 'libvpx', '-b:v', '300k', '-c:a', 'libopus', at('clip.webm')]);
  await make(['-f', 'lavfi', '-i', 'testsrc=size=240x320:rate=30:duration=9.5', '-f', 'lavfi', '-i', 'sine=frequency=660:duration=9.5', '-c:v', 'libvpx', '-b:v', '150k', '-c:a', 'libopus', at('face.webm')]);
  raw.clip = new Uint8Array(readFileSync(at('clip.webm')));
  raw.face = new Uint8Array(readFileSync(at('face.webm')));
}, 120_000);
afterAll(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});

interface Finished { id: string; verdict: string; reason: string | null; media: MadeMoment | null; detail: RefusalDetail | null }

/** A clean frame's numbers (nothing flagged, nobody in it); a test overrides the ones it is about. */
const CLEAN: StoryScores = { sexual: 0.01, violence: 0.02, hate: 0.01, child: 0.03, person: 0.03, several: 0.01 };

async function fakes(over: Partial<MomentJob> = {}, options: { screen?: (n: number) => Partial<StoryScores> | Promise<Partial<StoryScores>>; said?: string | Error; finishAs?: { status: string; reason?: string }; gone?: boolean; withFace?: boolean } = {}) {
  const seal = newSealKey();
  const names = options.withFace === false ? ['clip'] : ['clip', 'face'];
  const objects = new Map<string, Uint8Array>();
  const pieces: MomentJob['pieces'] = [];
  for (const name of names) {
    const key = momentPieceKey(USER, MOMENT, name);
    objects.set(key, await sealPiece(seal, key, raw[name]!));
    pieces.push({ name, type: 'video/webm', bytes: raw[name]!.length, key });
  }
  const finished: Finished[] = [];
  const puts: Array<{ key: string; type: string; cache: string; bytes: number }> = [];
  const deleted: string[] = [];
  const logs: string[] = [];
  const screened: string[] = [];
  const heard: Uint8Array[] = [];
  let claimed = false;
  const deps: MomentDeps = {
    jobs: {
      async claim() {
        if (claimed) return null;
        claimed = true;
        return {
          id: MOMENT, user: USER, game: 'paintgrab', band: 'adult', accountOk: true, kind: 'record', hasFace: names.includes('face'),
          corner: names.includes('face') ? 'top-right' : null, mirror: true, pieces, seal, consentAt: names.includes('face') ? '2026-12-10T08:00:00Z' : null, ending: null, ...over,
        };
      },
      async finish(id, verdict, reason, media, detail) {
        finished.push({ id, verdict, reason, media, detail: detail ?? null });
        if (options.gone) throw new MomentGone('finish_moment: the moment is gone');
        if (verdict === 'retry') return { status: 'waiting', next: '2026-12-11T00:05:00Z' };
        if (verdict === 'live' && options.finishAs) return { status: options.finishAs.status, reason: options.finishAs.reason ?? null };
        return { status: verdict, reason };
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
      // 2026-12-11: an "@name" in what was heard (Whisper invents one over a silent track) refuses nothing.
      return options.said ?? 'No way, I beat it! @arrowhero';
    },
    ffmpeg,
    log: (line) => logs.push(line),
  };
  return { deps, finished, puts, deleted, logs, screened, heard, objects, pieceKeys: pieces.map((p) => p.key) };
}

describe('a moment as an edit list', () => {
  it('takes the last 10 s of the clip, full frame, with the face from 0 in its corner', () => {
    const edit = momentEdit(14_000, { ms: 9_500, mirror: true, corner: 'bottom-left' });
    expect(edit).toMatchObject({ layout: 'bubble', durationMs: 10_000, game: { media: 'clip', inMs: 4_000, outMs: 14_000, atMs: 0, fit: 'cover' }, bubble: { corner: 'bottom-left' }, voiceOver: null, music: null });
    expect(edit.face).toEqual([{ media: 'face', inMs: 0, outMs: 9_500, atMs: 0, volume: 1, mirror: true }]);
    // A short run: all of it; a face longer than the clip is cut to it.
    expect(momentEdit(6_000, { ms: 10_000, mirror: false, corner: 'top-left' })).toMatchObject({ durationMs: 6_000, game: { inMs: 0, outMs: 6_000 }, face: [{ outMs: 6_000 }] });
    expect(momentEdit(18_500, null)).toMatchObject({ layout: 'before-after', durationMs: 10_000, game: { inMs: 8_500, outMs: 18_500, volume: 1 }, face: [], bubble: null });
  });
});

describe('the review job makes a moment (part 6)', () => {
  it('a pass with a face: a real 720x1280 render of the last 10 s with the bubble and the sound, screened, up under moments/<user>/, live; the pieces deleted', async () => {
    const f = await fakes();
    expect(await momentOne(f.deps)).toEqual({ idle: false, id: MOMENT, verdict: 'live', reason: null });
    const made = f.finished[0]!;
    expect(made.verdict).toBe('live');
    expect(made.media).toEqual({
      video: expect.stringMatching(new RegExp(`^moments/${USER}/${MOMENT}\\.[0-9a-f]{8}\\.mp4$`)),
      poster: expect.stringMatching(new RegExp(`^moments/${USER}/${MOMENT}\\.[0-9a-f]{8}\\.webp$`)),
      videoBytes: expect.any(Number), posterBytes: expect.any(Number), durationMs: 10_000,
    });
    expect(made.media!.videoBytes).toBeLessThanOrEqual(MOMENT_OUTPUT.maxBytes);
    expect(made.media!.posterBytes).toBeLessThanOrEqual(MOMENT_OUTPUT.posterMaxBytes);
    expect(f.puts.map((p) => [p.key, p.type, p.cache])).toEqual([[made.media!.poster, 'image/webp', MOMENT_FILE_CACHE_CONTROL], [made.media!.video, 'video/mp4', MOMENT_FILE_CACHE_CONTROL]]);
    // The poster and one frame a second (10) and two more in the face part: 13 pictures; the voice heard once.
    expect(f.screened).toHaveLength(13);
    expect(f.screened[0]).toBe('poster.webp');
    expect(f.heard).toHaveLength(1);
    expect(f.deleted.sort()).toEqual([...f.pieceKeys].sort());
    // The made video read back: H.264 and AAC, 720x1280, 10 s.
    const out = path.join(dir, 'made-face.mp4');
    writeFileSync(out, f.objects.get(made.media!.video)!);
    const info = await ffmpeg(['-hide_banner', '-nostdin', '-i', out, '-f', 'null', '-']);
    expect(info).toMatch(/Video: h264[^\n]*720x1280/);
    expect(info).toMatch(/Audio: aac/);
    const read = await probe(ffmpeg, out);
    expect(read.ms).toBeGreaterThanOrEqual(9_900);
    expect(read.ms).toBeLessThanOrEqual(10_100);
    expect(f.logs.at(-1)).toContain('with a face');
  }, 180_000);

  it('a pass with gameplay only (a teen): no face, no voice to hear, the gameplay full frame; a different video from the face one', async () => {
    const f = await fakes({ band: 'teen' }, { withFace: false });
    expect(await momentOne(f.deps)).toMatchObject({ verdict: 'live' });
    expect(f.heard).toEqual([]);
    expect(f.screened).toHaveLength(11);
    const media = f.finished[0]!.media!;
    const out = path.join(dir, 'made-alone.mp4');
    writeFileSync(out, f.objects.get(media.video)!);
    expect(await ffmpeg(['-hide_banner', '-nostdin', '-i', out, '-f', 'null', '-'])).toMatch(/Video: h264[^\n]*720x1280/);
    // The bubble's corner differs between the two renders: one frame from each at the bubble's place.
    const face = path.join(dir, 'made-face.mp4');
    const crop = async (file: string) => {
      const png = `${file}.png`;
      await ffmpeg(['-hide_banner', '-nostdin', '-y', '-ss', '5', '-i', file, '-frames:v', '1', '-vf', 'crop=172:172:284:24', png]);
      return readFileSync(png);
    };
    expect((await crop(face)).equals(await crop(out))).toBe(false);
  }, 180_000);

  it('a flagged frame: refused (picture), nothing goes up, the pieces deleted; the log and the row say which rule and where', async () => {
    // The fourth picture is frame-003, at 2.5 s of the video.
    const f = await fakes({}, { screen: (n) => (n === 4 ? { violence: 0.62 } : {}) });
    expect(await momentOne(f.deps)).toEqual({ idle: false, id: MOMENT, verdict: 'refused', reason: 'picture' });
    expect(f.finished).toEqual([{ id: MOMENT, verdict: 'refused', reason: 'picture', media: null, detail: { rule: 'violence', atMs: 2500, score: 0.62 } }]);
    expect(f.logs.at(-1)).toBe(`moment ${MOMENT}: refused (picture: frame-003.webp violence 0.62)`);
    expect(f.puts).toEqual([]);
    expect(f.deleted.sort()).toEqual([...f.pieceKeys].sort());
  }, 180_000);

  it('2026-12-11, game frames by the story rules: one frame at 0.3 passes (what refused an Arrow Hero run); an unreadable answer waits instead of refusing', async () => {
    const once = await fakes({}, { withFace: false, screen: (n) => (n === 2 ? { violence: 0.3 } : {}) });
    expect(await momentOne(once.deps)).toMatchObject({ verdict: 'live' });
    const unsure = await fakes({}, { withFace: false, screen: (n) => { if (n === 2) throw new TemporaryError('the picture check gave no readable answer for frame-001.webp (uncertain)'); return {}; } });
    expect(await momentOne(unsure.deps)).toEqual({ idle: false, id: MOMENT, verdict: 'waiting', reason: null });
    expect(unsure.finished.map((x) => [x.verdict, x.reason])).toEqual([['retry', null]]);
    expect(unsure.deleted).toEqual([]);
    expect(unsure.logs.at(-1)).toBe(`moment ${MOMENT}: waiting (the picture check gave no readable answer for frame-001.webp (uncertain); next try 2026-12-11T00:05:00Z)`);
    // Under 16 a real person in a frame still refuses.
    const teen = await fakes({ band: 'teen' }, { withFace: false, screen: (n) => (n === 2 ? { person: 0.3 } : {}) });
    expect(await momentOne(teen.deps)).toEqual({ idle: false, id: MOMENT, verdict: 'refused', reason: 'picture' });
    expect(teen.finished[0]!.detail).toMatchObject({ rule: 'person', score: 0.3 });
  }, 180_000);

  it('a flagged transcript: refused (words) through the word filter', async () => {
    const f = await fakes({}, { said: 'you are an idiot, fuck off' });
    expect(await momentOne(f.deps)).toEqual({ idle: false, id: MOMENT, verdict: 'refused', reason: 'words' });
    expect(f.finished[0]!.detail).toEqual({ rule: 'word', atMs: null, score: null });
    expect(f.logs.at(-1)).toBe(`moment ${MOMENT}: refused (words: word)`);
    expect(f.puts).toEqual([]);
    expect(f.deleted.sort()).toEqual([...f.pieceKeys].sort());
  }, 180_000);

  it('a temporary failure (the allowance used up): waits, its sealed pieces kept, tried again later', async () => {
    const f = await fakes({}, { said: new TemporaryError('Workers AI (speech): you have used up your daily free allocation of 10,000 neurons') });
    expect(await momentOne(f.deps)).toEqual({ idle: false, id: MOMENT, verdict: 'waiting', reason: null });
    expect(f.finished.map((x) => x.verdict)).toEqual(['retry']);
    expect(f.deleted).toEqual([]);
    expect([...f.objects.keys()].sort()).toEqual([...f.pieceKeys].sort());
    expect(f.logs.at(-1)).toMatch(/waiting \(.*neurons; next try 2026-12-11T00:05:00Z\)/);
  }, 180_000);

  it('a face from a player no longer 16 and over, or without consent: refused (age) before anything is made', async () => {
    for (const over of [{ band: 'teen' }, { consentAt: null }] as Array<Partial<MomentJob>>) {
      const f = await fakes(over);
      expect(await momentOne(f.deps)).toMatchObject({ verdict: 'refused', reason: 'age' });
      expect(f.screened).toEqual([]);
      expect(f.deleted.sort()).toEqual([...f.pieceKeys].sort());
    }
  });

  it('a piece that does not unseal or is not where the upload put it: refused (media)', async () => {
    const f = await fakes({ seal: newSealKey() });
    expect(await momentOne(f.deps)).toMatchObject({ verdict: 'refused', reason: 'media' });
    const g = await fakes();
    const job = await g.deps.jobs.claim();
    const moved = await fakes({ pieces: job!.pieces.map((p) => ({ ...p, key: p.key.replace('/moments/', '/previews/') })) });
    expect(await momentOne(moved.deps)).toMatchObject({ verdict: 'refused', reason: 'media' });
  });

  it('read again at the end (a game unpublished meanwhile): its files are taken back', async () => {
    const f = await fakes({}, { finishAs: { status: 'refused', reason: 'game' } });
    expect(await momentOne(f.deps)).toEqual({ idle: false, id: MOMENT, verdict: 'refused', reason: 'game' });
    expect(f.deleted.filter((k) => k.startsWith('moments/'))).toHaveLength(2);
    expect([...f.objects.keys()]).toEqual([]);
  }, 180_000);

  it('deleted by its player while it was made (finish_moment P0002): nothing is left behind', async () => {
    const f = await fakes({}, { gone: true });
    expect(await momentOne(f.deps)).toEqual({ idle: false, id: MOMENT, verdict: 'gone', reason: null });
    expect([...f.objects.keys()]).toEqual([]);
  }, 180_000);

  it('2026-12-28, the last finish\'s ANSWER is lost: the moment is live, the database refuses the second end, and its files stay; refused for good, they go; a wait takes them back only once it is taken', async () => {
    // ffmpeg played (the lengths read for real, each file it is asked for a few bytes): only the end of the job is looked at.
    const played: MomentDeps['ffmpeg'] = async (args) => {
      const out = args.at(-1)!;
      if (out === '-') return ffmpeg(args);
      writeFileSync(out.replace('%03d', '001'), 'made');
      return '';
    };
    const up = (f: Awaited<ReturnType<typeof fakes>>) => [...f.objects.keys()].filter((key) => key.startsWith('moments/'));
    for (const lost of [true, false]) {
      const f = await fakes();
      f.deps.ffmpeg = played;
      // finish_moment as the SQL is: it closes a moment once, and refuses any other end.
      let row = 'making';
      f.deps.jobs.finish = async (id, verdict, reason, media) => {
        f.finished.push({ id, verdict, reason, media, detail: null });
        if (row !== 'making') throw new Error(`finish_moment answered 400: {"code":"22023","message":"finish_moment: ${id} is ${row}, not making"}`);
        if (verdict === 'live' && !lost) throw new Error('finish_moment answered 400: {"code":"22023","message":"finish_moment: media"}');
        row = verdict;
        if (verdict === 'live') throw new TypeError('fetch failed');
        return { status: verdict, reason };
      };
      expect(await momentOne(f.deps)).toEqual({ idle: false, id: MOMENT, verdict: 'error', reason: 'check' });
      expect(f.finished.map((x) => x.verdict)).toEqual(['live', 'error']);
      expect(row).toBe(lost ? 'live' : 'error');
      expect(up(f)).toHaveLength(lost ? 2 : 0);
    }
    for (const taken of [true, false]) {
      const f = await fakes();
      f.deps.ffmpeg = played;
      const put = f.deps.bucket.put;
      f.deps.bucket.put = async (...args) => { await put(...args); throw new TemporaryError('R2 PUT did not answer'); };
      if (!taken) f.deps.jobs.finish = async () => { throw new TypeError('fetch failed'); };
      expect(await momentOne(f.deps)).toMatchObject({ verdict: 'waiting' });
      expect(up(f)).toHaveLength(taken ? 0 : 1);
    }
  }, 60_000);

  it('a job claimed 3 times and lost only ends, its pieces cleared', async () => {
    const f = await fakes({ ending: 'check' });
    expect(await momentOne(f.deps)).toMatchObject({ verdict: 'error', reason: 'check' });
    expect(f.deleted.sort()).toEqual([...f.pieceKeys].sort());
  });
});

describe('the moments queue (part 6)', () => {
  it('reads claim_moment strictly and sends finish_moment what the SQL wants; P0002 is MomentGone', async () => {
    expect(readMomentJob([])).toBeNull();
    expect(() => readMomentJob([{ id: MOMENT }])).toThrow(/claim_moment/);
    const row = { id: MOMENT, user_id: USER, game: 'paintgrab', band: 'adult', account_ok: true, kind: 'record', has_face: true, corner: 'top-left', mirror: true, pieces: [{ name: 'clip', type: 'video/webm', bytes: 10, key: 'k' }], seal: 'a'.repeat(64), consent_at: '2026-12-10T08:00:00Z', ending: null };
    expect(readMomentJob([row])).toMatchObject({ id: MOMENT, user: USER, hasFace: true, corner: 'top-left', mirror: true, ending: null });
    const sent: Array<{ url: string; body: Record<string, unknown> }> = [];
    let gone = false;
    const jobs = supabaseMomentJobs({
      url: 'https://ref.supabase.test/', key: 'publishable', secret: 'job-secret',
      fetch: (async (url: string, init: RequestInit) => {
        sent.push({ url, body: JSON.parse(String(init.body)) as Record<string, unknown> });
        if (gone) return new Response(JSON.stringify({ code: 'P0002', message: 'finish_moment: no moment' }), { status: 404 });
        return new Response(JSON.stringify(url.endsWith('claim_moment') ? [row] : { id: MOMENT, status: 'live' }), { status: 200 });
      }) as unknown as typeof fetch,
    });
    expect((await jobs.claim())?.id).toBe(MOMENT);
    const media = { video: 'v', poster: 'p', videoBytes: 1, posterBytes: 1, durationMs: 10_000 };
    expect(await jobs.finish(MOMENT, 'live', 'ignored', media)).toEqual({ status: 'live', reason: null, next: null });
    await jobs.finish(MOMENT, 'refused', 'picture', media);
    // 2026-12-11: a refusal carries which rule fired and where (p_detail); a call without one is as before.
    await jobs.finish(MOMENT, 'refused', 'picture', null, { rule: 'violence', atMs: 2500, score: 0.62 });
    expect(sent.map((s) => [s.url.replace('https://ref.supabase.test', ''), s.body.p_verdict ?? null, s.body.p_reason ?? null, s.body.p_media ?? null])).toEqual([
      ['/rest/v1/rpc/claim_moment', null, null, null],
      ['/rest/v1/rpc/finish_moment', 'live', null, media],
      ['/rest/v1/rpc/finish_moment', 'refused', 'picture', null],
      ['/rest/v1/rpc/finish_moment', 'refused', 'picture', null],
    ]);
    expect(sent[2]!.body).toEqual({ p_secret: 'job-secret', p_id: MOMENT, p_verdict: 'refused', p_reason: 'picture', p_media: null });
    expect(sent[3]!.body.p_detail).toEqual({ rule: 'violence', at_ms: 2500, score: 0.62 });
    gone = true;
    await expect(jobs.finish(MOMENT, 'live', null, media)).rejects.toBeInstanceOf(MomentGone);
  });

  it('game reviews first, then previews, then moments: a moment only when both queues are empty; an unreadable queue never holds the others', async () => {
    const order: string[] = [];
    const stop = new AbortController();
    let reviews = 1;
    let previews = 1;
    let moments = 2;
    const deps = {
      jobs: { async claim() { order.push('review?'); if (reviews > 0) { reviews -= 1; return null; } return null; }, async finish() { return 'published'; } },
      log: () => undefined,
      previews: { jobs: { async claim() { order.push('preview?'); if (previews > 0) { previews -= 1; throw new Error('no previews table yet'); } return null; }, async finish() { return { status: 'ready', was: { video: null, poster: null } }; } } },
      moments: { jobs: { async claim() { order.push('moment?'); if (moments > 0) { moments -= 1; return null; } stop.abort(); return null; }, async finish() { return { status: 'live' }; } } },
    } as unknown as WorkerDeps;
    await run(deps, { pollSeconds: 1, signal: stop.signal, sleep: async () => undefined });
    expect(order.slice(0, 6)).toEqual(['review?', 'preview?', 'moment?', 'review?', 'preview?', 'moment?']);
    expect(await momentTurn({ ...deps, moments: undefined })).toBe(true);
    expect(await momentTurn({ ...deps, moments: { jobs: { async claim() { throw new Error('no moments table yet'); } } } } as unknown as WorkerDeps)).toBe(true);
  });

  it('REVIEW_MOMENTS=off makes none; on by default', () => {
    expect(readPreviewSettings({}).moments).toBe(true);
    expect(readPreviewSettings({ REVIEW_MOMENTS: 'off' }).moments).toBe(false);
  });

  it('the render is part 5b’s, with no music and no voice-over', () => {
    const args = renderArgs(momentEdit(12_000, null), { game: { file: 'clip.webm', probe: { ms: 12_000, video: true, audio: true } }, faces: {}, voice: null, music: null }, 'out.mp4');
    expect(args.filter((a) => a === '-i')).toHaveLength(1);
    expect(args.join(' ')).toContain('trim=start=2.000:end=12.000');
  });
});
