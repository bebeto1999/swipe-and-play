/**
 * Part 2 of docs/home-b-and-teasers.md: the review job makes and screens a creator's teaser, with the network faked and
 * ffmpeg real (the repo's ffmpeg-static): a 15 s render with a face and a track (480x854, the bubble, the music under the
 * voice), a render with the game and music only (a teen), flagged frames and words, a temporary failure, the dropped and
 * never-closed endings, our track missing on the server; the daily sweep; and the queue's order (reviews, previews,
 * teasers, moments).
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TEASER_OUTPUT, TEASER_SWEEP_BATCH, teaserPieceKey } from '@sap/shared/teasers';
import { newSealKey, sealPiece } from '@sap/shared/preview';
import { ffmpegAt, probe } from './previewMedia';
import type { PhotoScreen } from './review';
import { TeaserGone, readTeaserJob, supabaseTeaserJobs, type ExpiredTeaser, type MadeTeaser, type TeaserJob } from './services';
import { TEASER_FILE_CACHE_CONTROL, TEASER_MIX, teaserEdit, teaserOne, teaserSweep, type TeaserDeps } from './teaser';
import { TemporaryError } from './temporary';
import { run, sweepTurn, teaserTurn, TEASER_SWEEP_EVERY_MS, TEASER_SWEEP_RETRY_MS, type WorkerDeps } from './worker';
import { readPreviewSettings } from './main';

const ffmpeg = ffmpegAt(createRequire(import.meta.url)('ffmpeg-static') as string);
const MUSIC_DIR = path.resolve(__dirname, '..', '..', '..', 'apps', 'studio', 'public', 'preview-music');
const TEASER = '7c6d5e4f-3a2b-4c1d-8e9f-0a1b2c3d4e5f';
const USER = '0b6c3f0e-1d2a-4c5b-9e8f-7a6b5c4d3e2f';
let dir = '';
const raw: Record<string, Uint8Array> = {};

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'sap-teaser-job-'));
  const at = (name: string) => path.join(dir, name);
  const make = (args: string[]) => ffmpeg(['-hide_banner', '-nostdin', '-y', ...args]);
  // A 17 s run (landscape) with the game's sound, and a 12 s selfie with a voice.
  await make(['-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=30:duration=17', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=17', '-c:v', 'libvpx', '-b:v', '250k', '-c:a', 'libopus', at('clip.webm')]);
  await make(['-f', 'lavfi', '-i', 'testsrc=size=240x320:rate=30:duration=12', '-f', 'lavfi', '-i', 'sine=frequency=660:duration=12', '-c:v', 'libvpx', '-b:v', '150k', '-c:a', 'libopus', at('face.webm')]);
  raw.clip = new Uint8Array(readFileSync(at('clip.webm')));
  raw.face = new Uint8Array(readFileSync(at('face.webm')));
}, 120_000);
afterAll(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});

interface Finished { id: string; verdict: string; reason: string | null; media: MadeTeaser | null }

async function fakes(
  over: Partial<TeaserJob> = {},
  options: { screen?: (n: number) => PhotoScreen | Promise<PhotoScreen>; said?: string | Error; finishAs?: { status: string; reason?: string }; gone?: boolean; withFace?: boolean; musicDir?: string; retryAs?: 'waiting' | 'error' } = {},
) {
  const seal = newSealKey();
  const names = options.withFace === false ? ['clip'] : ['clip', 'face'];
  const objects = new Map<string, Uint8Array>();
  const pieces: TeaserJob['pieces'] = [];
  for (const name of names) {
    const key = teaserPieceKey(USER, TEASER, name);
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
  const deps: TeaserDeps = {
    jobs: {
      async claim() {
        if (claimed) return null;
        claimed = true;
        return {
          id: TEASER, user: USER, game: 'paintgrab', band: 'adult', accountOk: true, hasFace: names.includes('face'), music: 'chill',
          corner: names.includes('face') ? 'bottom-left' : null, mirror: true, pieces, seal, consentAt: names.includes('face') ? '2026-12-10T08:00:00Z' : null, ending: null,
          source: 'run', clipSound: true, ...over,
        };
      },
      async finish(id, verdict, reason, media) {
        finished.push({ id, verdict, reason, media });
        if (options.gone) throw new TeaserGone('finish_teaser: the teaser is gone');
        if (verdict === 'retry') return options.retryAs === 'error' ? { status: 'error', reason: 'time' } : { status: 'waiting', next: '2026-12-11T00:05:00Z' };
        if (verdict === 'live' && options.finishAs) return { status: options.finishAs.status, reason: options.finishAs.reason ?? null };
        return verdict === 'live' ? { status: 'live', until: '2026-12-11T12:00:00Z' } : { status: verdict, reason };
      },
      async expired() { return []; },
      async swept() { return 0; },
    },
    bucket: {
      async get(key) { return objects.get(key) ?? null; },
      async put(key, bytes, type, cache) { objects.set(key, bytes); puts.push({ key, type, cache, bytes: bytes.length }); },
      async delete(keys) { for (const key of keys) { objects.delete(key); deleted.push(key); } },
    },
    screen: async (photo) => {
      screened.push(photo.file);
      expect(photo.mime).toBe('image/webp');
      return options.screen?.(screened.length) ?? { approved: true, person: false };
    },
    transcribe: async (wav) => {
      heard.push(wav);
      if (options.said instanceof Error) throw options.said;
      return options.said ?? 'Try my new level, it is hard!';
    },
    ffmpeg,
    musicDir: options.musicDir ?? MUSIC_DIR,
    log: (line) => logs.push(line),
  };
  return { deps, finished, puts, deleted, logs, screened, heard, objects, pieceKeys: pieces.map((p) => p.key) };
}

describe('a teaser as an edit list', () => {
  it('takes the last 15 s of the run, full frame; the face from 0 in its corner; the track under the voice', () => {
    const edit = teaserEdit(17_000, { ms: 12_000, mirror: true, corner: 'bottom-left' }, 'chill');
    expect(edit).toMatchObject({ layout: 'bubble', durationMs: 15_000, game: { media: 'clip', inMs: 2_000, outMs: 17_000, atMs: 0, fit: 'cover', volume: TEASER_MIX.gameWithFace }, bubble: { corner: 'bottom-left' }, voiceOver: null });
    expect(edit.face).toEqual([{ media: 'face', inMs: 0, outMs: 12_000, atMs: 0, volume: 1, mirror: true }]);
    expect(edit.music).toEqual({ id: 'chill', volume: TEASER_MIX.musicWithFace, offsetMs: 0 });
    // The music is under the voice; louder alone; the game lower under a track.
    expect(TEASER_MIX.musicWithFace).toBeLessThan(TEASER_MIX.musicAlone);
    expect(teaserEdit(9_000, null, 'retro')).toMatchObject({ layout: 'before-after', durationMs: 9_000, game: { inMs: 0, outMs: 9_000, volume: TEASER_MIX.gameWithMusic }, face: [], music: { id: 'retro', volume: TEASER_MIX.musicAlone } });
    expect(teaserEdit(20_500, null, null)).toMatchObject({ durationMs: 15_000, game: { inMs: 5_500, volume: TEASER_MIX.gameAlone }, music: null });
  });

  it('Part 3: an imported video from its start; its own sound like a voice (the music under it) when kept, stripped when not', () => {
    const kept = { source: 'import', sound: true } as const;
    const stripped = { source: 'import', sound: false } as const;
    expect(teaserEdit(7_000, null, 'chill', kept)).toMatchObject({ durationMs: 7_000, game: { inMs: 0, outMs: 7_000, volume: TEASER_MIX.importAlone }, music: { id: 'chill', volume: TEASER_MIX.musicWithFace } });
    expect(teaserEdit(15_300, { ms: 9_000, mirror: false, corner: 'top-right' }, 'chill', kept)).toMatchObject({ durationMs: 15_000, game: { inMs: 0, outMs: 15_000, volume: TEASER_MIX.importWithFace }, music: { volume: TEASER_MIX.musicWithFace } });
    expect(teaserEdit(7_000, null, 'retro', stripped)).toMatchObject({ game: { inMs: 0, volume: 0 }, music: { id: 'retro', volume: TEASER_MIX.musicAlone } });
    expect(TEASER_MIX.importWithFace).toBeLessThan(TEASER_MIX.importAlone);
    expect(TEASER_MIX.musicWithFace).toBeLessThan(TEASER_MIX.importAlone);
    // A run is as before, whatever it says.
    expect(teaserEdit(20_500, null, null, { source: 'run', sound: true })).toEqual(teaserEdit(20_500, null, null));
  });
});

describe('the review job makes a teaser (Part 2)', () => {
  it('a pass with a face and a track: a real 480x854 render of the last 15 s, screened, up under teasers/<user>/, live; the pieces deleted', async () => {
    const f = await fakes();
    expect(await teaserOne(f.deps)).toEqual({ idle: false, id: TEASER, verdict: 'live', reason: null });
    const made = f.finished[0]!;
    expect(made.verdict).toBe('live');
    expect(made.media).toEqual({
      video: expect.stringMatching(new RegExp(`^teasers/${USER}/${TEASER}\\.[0-9a-f]{8}\\.mp4$`)),
      poster: expect.stringMatching(new RegExp(`^teasers/${USER}/${TEASER}\\.[0-9a-f]{8}\\.webp$`)),
      videoBytes: expect.any(Number), posterBytes: expect.any(Number), durationMs: 15_000,
    });
    expect(made.media!.videoBytes).toBeLessThanOrEqual(TEASER_OUTPUT.maxBytes);
    expect(made.media!.posterBytes).toBeLessThanOrEqual(TEASER_OUTPUT.posterMaxBytes);
    expect(f.puts.map((p) => [p.key, p.type, p.cache])).toEqual([[made.media!.poster, 'image/webp', TEASER_FILE_CACHE_CONTROL], [made.media!.video, 'video/mp4', TEASER_FILE_CACHE_CONTROL]]);
    // The poster, one frame a second (15) and two more in the face part: 18 pictures; the voice heard once (not the music).
    expect(f.screened).toHaveLength(18);
    expect(f.screened[0]).toBe('poster.webp');
    expect(f.heard).toHaveLength(1);
    expect(f.deleted.sort()).toEqual([...f.pieceKeys].sort());
    const out = path.join(dir, 'made-face.mp4');
    writeFileSync(out, f.objects.get(made.media!.video)!);
    const info = await ffmpeg(['-hide_banner', '-nostdin', '-i', out, '-f', 'null', '-']);
    expect(info).toMatch(/Video: h264[^\n]*480x854/);
    expect(info).toMatch(/Audio: aac/);
    const read = await probe(ffmpeg, out);
    expect(read.ms).toBeGreaterThanOrEqual(14_900);
    expect(read.ms).toBeLessThanOrEqual(15_100);
    expect(f.logs.at(-1)).toMatch(/live until 2026-12-11T12:00:00Z .*with a face, chill/);
  }, 240_000);

  it('a teen’s teaser: the game and music only, nothing to hear; a person in a frame refuses', async () => {
    const f = await fakes({ band: 'teen', music: 'retro' }, { withFace: false });
    expect(await teaserOne(f.deps)).toMatchObject({ verdict: 'live' });
    expect(f.heard).toEqual([]);
    expect(f.screened).toHaveLength(16);
    const person = await fakes({ band: 'teen' }, { withFace: false, screen: (n) => ({ approved: true, person: n === 3 }) });
    expect(await teaserOne(person.deps)).toEqual({ idle: false, id: TEASER, verdict: 'refused', reason: 'picture' });
    expect(person.puts).toEqual([]);
  }, 240_000);

  it('Part 3: an imported video with its sound (16 and over): its first 15 s, its sound in the mix and heard by Whisper; with a face, one call for both', async () => {
    const f = await fakes({ source: 'import', clipSound: true, hasFace: false, corner: null, consentAt: null }, { withFace: false });
    expect(await teaserOne(f.deps)).toMatchObject({ verdict: 'live' });
    expect(f.heard).toHaveLength(1);
    expect(f.logs.at(-1)).toMatch(/imported with its sound, chill/);
    const out = path.join(dir, 'made-import.mp4');
    writeFileSync(out, f.objects.get(f.finished[0]!.media!.video)!);
    const loud = await ffmpeg(['-hide_banner', '-nostdin', '-i', out, '-af', 'volumedetect', '-vn', '-f', 'null', '-']);
    expect(Number(/max_volume: (-?[\d.]+) dB/.exec(loud)?.[1] ?? '-999')).toBeGreaterThan(-30);
    const both = await fakes({ source: 'import', clipSound: true });
    expect(await teaserOne(both.deps)).toMatchObject({ verdict: 'live' });
    expect(both.heard).toHaveLength(1);
    // Flagged words in it refuse it as a voice's would.
    const words = await fakes({ source: 'import', clipSound: true, hasFace: false, corner: null, consentAt: null }, { withFace: false, said: 'you are an idiot, fuck off' });
    expect(await teaserOne(words.deps)).toEqual({ idle: false, id: TEASER, verdict: 'refused', reason: 'words' });
  }, 240_000);

  it('Part 3: under 16 an imported video’s sound is stripped (the video and the music only, nothing to hear); claiming it refuses (age)', async () => {
    const f = await fakes({ band: 'teen', source: 'import', clipSound: false, music: null, hasFace: false, corner: null, consentAt: null }, { withFace: false });
    expect(await teaserOne(f.deps)).toMatchObject({ verdict: 'live' });
    expect(f.heard).toEqual([]);
    expect(f.logs.at(-1)).toMatch(/imported without its sound/);
    const out = path.join(dir, 'made-import-teen.mp4');
    writeFileSync(out, f.objects.get(f.finished[0]!.media!.video)!);
    const quiet = await ffmpeg(['-hide_banner', '-nostdin', '-i', out, '-af', 'volumedetect', '-vn', '-f', 'null', '-']);
    const max = /max_volume: (-?[\d.]+|-inf) dB/.exec(quiet)?.[1] ?? '0';
    expect(max === '-inf' || Number(max) < -80).toBe(true);
    const claimed = await fakes({ band: 'teen', source: 'import', clipSound: true, hasFace: false, corner: null, consentAt: null }, { withFace: false });
    expect(await teaserOne(claimed.deps)).toEqual({ idle: false, id: TEASER, verdict: 'refused', reason: 'age' });
    expect(claimed.puts).toEqual([]);
    expect(claimed.deleted.sort()).toEqual([...claimed.pieceKeys].sort());
  }, 240_000);

  it('a flagged frame (picture) or a flagged voice (words): refused, nothing goes up, the pieces deleted', async () => {
    const picture = await fakes({}, { screen: (n) => ({ approved: n !== 5, person: false }) });
    expect(await teaserOne(picture.deps)).toEqual({ idle: false, id: TEASER, verdict: 'refused', reason: 'picture' });
    expect(picture.puts).toEqual([]);
    expect(picture.deleted.sort()).toEqual([...picture.pieceKeys].sort());
    const words = await fakes({}, { said: 'you are an idiot, fuck off' });
    expect(await teaserOne(words.deps)).toEqual({ idle: false, id: TEASER, verdict: 'refused', reason: 'words' });
    expect(words.puts).toEqual([]);
  }, 240_000);

  it('a temporary failure waits with its pieces kept; past 48 hours the retry ends it (time)', async () => {
    const f = await fakes({}, { said: new TemporaryError('Workers AI (speech): you have used up your daily free allocation of 10,000 neurons') });
    expect(await teaserOne(f.deps)).toEqual({ idle: false, id: TEASER, verdict: 'waiting', reason: null });
    expect(f.finished.map((x) => x.verdict)).toEqual(['retry']);
    expect(f.deleted).toEqual([]);
    const late = await fakes({}, { said: new TemporaryError('Workers AI: capacity'), retryAs: 'error' });
    expect(await teaserOne(late.deps)).toEqual({ idle: false, id: TEASER, verdict: 'error', reason: 'time' });
    expect(late.deleted.sort()).toEqual([...late.pieceKeys].sort());
  }, 240_000);

  it('our track missing on this server: the teaser waits (the server’s fault), nothing is made', async () => {
    const empty = mkdtempSync(path.join(tmpdir(), 'sap-teaser-nomusic-'));
    try {
      const f = await fakes({}, { musicDir: empty });
      expect(await teaserOne(f.deps)).toMatchObject({ verdict: 'waiting' });
      expect(f.screened).toEqual([]);
      expect(f.deleted).toEqual([]);
    } finally {
      rmSync(empty, { recursive: true, force: true });
    }
  });

  it('ends without being made: dropped past 48 hours (time), lost or never closed (check), a face no longer allowed (age), a track not ours (media)', async () => {
    for (const [over, verdict, reason] of [
      [{ ending: 'time' }, 'error', 'time'], [{ ending: 'check' }, 'error', 'check'], [{ band: 'teen' }, 'refused', 'age'], [{ consentAt: null }, 'refused', 'age'],
      [{ accountOk: false }, 'refused', 'age'], [{ music: 'my-song' }, 'refused', 'media'], [{ seal: newSealKey() }, 'refused', 'media'],
    ] as Array<[Partial<TeaserJob>, string, string]>) {
      const f = await fakes(over);
      expect(await teaserOne(f.deps), JSON.stringify(over)).toMatchObject({ verdict, reason });
      expect(f.finished.map((x) => [x.verdict, x.reason])).toEqual([[verdict, reason]]);
      expect(f.puts).toEqual([]);
      expect(f.deleted.sort()).toEqual([...f.pieceKeys].sort());
    }
  });

  it('read again at the end (a game unpublished meanwhile): its files are taken back; deleted while made: nothing left', async () => {
    const f = await fakes({}, { withFace: false, finishAs: { status: 'refused', reason: 'game' } });
    expect(await teaserOne(f.deps)).toEqual({ idle: false, id: TEASER, verdict: 'refused', reason: 'game' });
    expect(f.deleted.filter((k) => k.startsWith('teasers/'))).toHaveLength(2);
    expect([...f.objects.keys()]).toEqual([]);
    const gone = await fakes({}, { withFace: false, gone: true });
    expect(await teaserOne(gone.deps)).toEqual({ idle: false, id: TEASER, verdict: 'gone', reason: null });
    expect([...gone.objects.keys()]).toEqual([]);
  }, 240_000);
});

describe('the teasers’ daily sweep (Part 2)', () => {
  const OTHER = '1c7d4e5f-2a3b-4c6d-8e9f-0a1b2c3d4e5f';
  it('deletes the files of the listed teasers, only under their own user and id, then marks them; batches until the list is short', async () => {
    const lists: ExpiredTeaser[][] = [
      Array.from({ length: TEASER_SWEEP_BATCH }, (_, i) => {
        const id = `00000000-0000-4000-8000-${String(i).padStart(12, '0')}`;
        return { id, user: USER, video: `teasers/${USER}/${id}.0a1b2c3d.mp4`, poster: `teasers/${USER}/${id}.0a1b2c3d.webp` };
      }),
      [{ id: TEASER, user: USER, video: `teasers/${OTHER}/${TEASER}.0a1b2c3d.mp4`, poster: `teasers/${USER}/${TEASER}.0a1b2c3d.webp` }],
    ];
    const deleted: string[] = [];
    const marked: string[][] = [];
    const logs: string[] = [];
    const n = await teaserSweep({
      jobs: {
        async claim() { return null; },
        async finish() { return { status: 'live' }; },
        async expired(limit) { expect(limit).toBe(TEASER_SWEEP_BATCH); return lists.shift() ?? []; },
        async swept(ids) { marked.push([...ids]); return ids.length; },
      },
      bucket: { async get() { return null; }, async put() { /* never */ }, async delete(keys) { deleted.push(...keys); } },
      log: (line) => logs.push(line),
    });
    expect(n).toBe(TEASER_SWEEP_BATCH + 1);
    expect(marked.map((ids) => ids.length)).toEqual([TEASER_SWEEP_BATCH, 1]);
    // Another creator's folder named by a row is never touched.
    expect(deleted).not.toContain(`teasers/${OTHER}/${TEASER}.0a1b2c3d.mp4`);
    expect(deleted).toContain(`teasers/${USER}/${TEASER}.0a1b2c3d.webp`);
    expect(deleted).toHaveLength(TEASER_SWEEP_BATCH * 2 + 1);
    expect(logs.at(-1)).toContain(`${TEASER_SWEEP_BATCH + 1}`);
  });

  it('runs when every queue is empty, once a day; a failure tries again an hour later', async () => {
    let calls = 0;
    const deps = {
      log: () => undefined,
      teasers: { jobs: { async expired() { calls += 1; if (calls === 1) throw new Error('no teasers table yet'); return []; }, async swept() { return 0; } }, bucket: { async delete() { /* none */ } }, log: () => undefined },
    } as unknown as WorkerDeps;
    expect(await sweepTurn(deps, 1_000)).toBe(1_000 + TEASER_SWEEP_RETRY_MS);
    expect(await sweepTurn(deps, 2_000)).toBe(2_000 + TEASER_SWEEP_EVERY_MS);
    expect(await sweepTurn({ ...deps, teasers: undefined }, 3_000)).toBe(Number.POSITIVE_INFINITY);
  });
});

describe('the teasers queue (Part 2)', () => {
  it('reads claim_teaser strictly and sends finish_teaser and the sweep what the SQL wants; P0002 is TeaserGone', async () => {
    expect(readTeaserJob([])).toBeNull();
    expect(() => readTeaserJob([{ id: TEASER }])).toThrow(/claim_teaser/);
    const row = { id: TEASER, user_id: USER, game: 'paintgrab', band: 'adult', account_ok: true, has_face: true, corner: 'top-left', mirror: true, music: 'epic', pieces: [{ name: 'clip', type: 'video/webm', bytes: 10, key: 'k' }], seal: 'a'.repeat(64), consent_at: '2026-12-10T08:00:00Z', ending: 'time' };
    expect(readTeaserJob([row])).toMatchObject({ id: TEASER, user: USER, hasFace: true, corner: 'top-left', music: 'epic', ending: 'time' });
    expect(readTeaserJob([{ ...row, ending: 'whatever', music: null }])).toMatchObject({ ending: null, music: null });
    // Part 3: before 20261210120000_teasers_more.sql a run with its sound; an import's sound only when said so.
    expect(readTeaserJob([row])).toMatchObject({ source: 'run', clipSound: true });
    expect(readTeaserJob([{ ...row, source: 'import', clip_sound: true }])).toMatchObject({ source: 'import', clipSound: true });
    expect(readTeaserJob([{ ...row, source: 'import', clip_sound: false }])).toMatchObject({ source: 'import', clipSound: false });
    expect(readTeaserJob([{ ...row, source: 'import' }])).toMatchObject({ source: 'import', clipSound: false });
    expect(readTeaserJob([{ ...row, source: 'run', clip_sound: false }])).toMatchObject({ source: 'run', clipSound: true });
    const sent: Array<{ url: string; body: Record<string, unknown> }> = [];
    let gone = false;
    const jobs = supabaseTeaserJobs({
      url: 'https://ref.supabase.test/', key: 'publishable', secret: 'job-secret',
      fetch: (async (url: string, init: RequestInit) => {
        sent.push({ url, body: JSON.parse(String(init.body)) as Record<string, unknown> });
        if (gone) return new Response(JSON.stringify({ code: 'P0002', message: 'finish_teaser: no teaser' }), { status: 404 });
        if (url.endsWith('claim_teaser')) return new Response(JSON.stringify([row]), { status: 200 });
        if (url.endsWith('expired_teasers')) return new Response(JSON.stringify([{ id: TEASER, user_id: USER, video: 'v', poster: null }, { nope: true }]), { status: 200 });
        if (url.endsWith('swept_teasers')) return new Response('1', { status: 200 });
        return new Response(JSON.stringify({ id: TEASER, status: 'live', until: '2026-12-11T12:00:00Z' }), { status: 200 });
      }) as unknown as typeof fetch,
    });
    expect((await jobs.claim())?.id).toBe(TEASER);
    const media = { video: 'v', poster: 'p', videoBytes: 1, posterBytes: 1, durationMs: 15_000 };
    expect(await jobs.finish(TEASER, 'live', 'ignored', media)).toEqual({ status: 'live', reason: null, next: null, until: '2026-12-11T12:00:00Z' });
    await jobs.finish(TEASER, 'error', 'time', media);
    expect(await jobs.expired(100)).toEqual([{ id: TEASER, user: USER, video: 'v', poster: null }]);
    expect(await jobs.swept([TEASER])).toBe(1);
    expect(sent.map((s) => [s.url.replace('https://ref.supabase.test', ''), s.body.p_verdict ?? null, s.body.p_reason ?? null, s.body.p_media ?? null])).toEqual([
      ['/rest/v1/rpc/claim_teaser', null, null, null],
      ['/rest/v1/rpc/finish_teaser', 'live', null, media],
      ['/rest/v1/rpc/finish_teaser', 'error', 'time', null],
      ['/rest/v1/rpc/expired_teasers', null, null, null],
      ['/rest/v1/rpc/swept_teasers', null, null, null],
    ]);
    expect(sent[3]!.body).toEqual({ p_secret: 'job-secret', p_limit: 100 });
    expect(sent[4]!.body).toEqual({ p_secret: 'job-secret', p_ids: [TEASER] });
    gone = true;
    await expect(jobs.finish(TEASER, 'live', null, media)).rejects.toBeInstanceOf(TeaserGone);
  });

  it('reviews, previews, teasers, moments: a teaser only when the reviews’ and previews’ queues are empty, a moment after it; the sweep when all are empty', async () => {
    const order: string[] = [];
    const stop = new AbortController();
    let teasers = 1;
    let rounds = 0;
    const deps = {
      jobs: { async claim() { order.push('review?'); return null; }, async finish() { return 'published'; } },
      log: () => undefined,
      previews: { jobs: { async claim() { order.push('preview?'); return null; } } },
      teasers: {
        jobs: {
          async claim() { order.push('teaser?'); if (teasers > 0) { teasers -= 1; throw new Error('no teasers table yet'); } return null; },
          async expired() { order.push('sweep'); return []; },
          async swept() { return 0; },
        },
        bucket: { async delete() { /* none */ } },
        log: () => undefined,
      },
      moments: { jobs: { async claim() { order.push('moment?'); rounds += 1; if (rounds >= 3) stop.abort(); return null; } } },
    } as unknown as WorkerDeps;
    let clock = 0;
    await run(deps, { pollSeconds: 1, signal: stop.signal, sleep: async () => { clock += 1000; }, now: () => clock });
    // An unreadable teasers' queue never holds the moments; the sweep once, not again within the day.
    expect(order).toEqual(['review?', 'preview?', 'teaser?', 'moment?', 'sweep', 'review?', 'preview?', 'teaser?', 'moment?', 'review?', 'preview?', 'teaser?', 'moment?']);
    expect(await teaserTurn({ ...deps, teasers: undefined })).toBe(true);
  });

  it('REVIEW_TEASERS=off makes none; on by default', () => {
    expect(readPreviewSettings({}).teasers).toBe(true);
    expect(readPreviewSettings({ REVIEW_TEASERS: 'off' }).teasers).toBe(false);
    expect(readPreviewSettings({ REVIEW_TEASERS: '0' }).teasers).toBe(false);
  });
});
