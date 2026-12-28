/**
 * Part 2 of docs/home-b-and-teasers.md: the review job makes and screens a creator's teaser, with the network faked and
 * ffmpeg real (the repo's ffmpeg-static): a 15 s render with a face and a track (720x1280, the bubble, the music under the
 * voice), a render with the game and music only (a teen), flagged frames and words, a temporary failure, the dropped and
 * never-closed endings, our track missing on the server; the daily sweep; and the queue's order (reviews, previews,
 * teasers, moments).
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { TEASER_OUTPUT, TEASER_PHOTO_OUTPUT, TEASER_SWEEP_BATCH, teaserPhotoInfo, teaserPieceKey } from '@sap/shared/teasers';
import { newSealKey, sealPiece } from '@sap/shared/preview';
import type { StoryScores } from '@sap/api/src/screen';
import { ffmpegAt, probe } from './previewMedia';
import { TeaserGone, readTeaserJob, supabaseTeaserJobs, type ExpiredTeaser, type MadeTeaser, type MadeTeaserPhoto, type TeaserJob } from './services';
import type { RefusalDetail } from './storyScreen';
import { TEASER_FILE_CACHE_CONTROL, TEASER_MIX, TEASER_RENDER_TIMEOUT_MS, teaserEdit, teaserOne, teaserSweep, webpChunks, type TeaserDeps } from './teaser';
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
  await make(['-f', 'lavfi', '-i', 'testsrc2=size=320x240:rate=30:duration=34', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=34', '-c:v', 'libvpx', '-b:v', '250k', '-c:a', 'libopus', at('clip.webm')]);
  await make(['-f', 'lavfi', '-i', 'testsrc=size=240x320:rate=30:duration=12', '-f', 'lavfi', '-i', 'sine=frequency=660:duration=12', '-c:v', 'libvpx', '-b:v', '150k', '-c:a', 'libopus', at('face.webm')]);
  raw.clip = new Uint8Array(readFileSync(at('clip.webm')));
  raw.face = new Uint8Array(readFileSync(at('face.webm')));
  // Stories: photos as a phone's gallery gives them. A landscape PNG with a text chunk spliced in after its header
  // (where it was taken), a portrait JPEG with an EXIF block spliced in after its first two bytes, and a small WebP.
  await make(['-f', 'lavfi', '-i', 'testsrc2=size=1600x900:rate=1', '-frames:v', '1', at('photo.png')]);
  await make(['-f', 'lavfi', '-i', 'testsrc2=size=1080x1920:rate=1', '-frames:v', '1', '-q:v', '4', at('photo.jpg')]);
  await make(['-f', 'lavfi', '-i', 'testsrc2=size=400x300:rate=1', '-frames:v', '1', at('photo.webp')]);
  const png = readFileSync(at('photo.png'));
  const text = Buffer.from('tEXtComment\0GPS-SECRET 14.6937N 17.4441W', 'latin1');
  const size = Buffer.alloc(4);
  size.writeUInt32BE(text.length - 4);
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc32(text));
  // 33 bytes: the PNG signature (8) and the IHDR chunk (4 + 4 + 13 + 4).
  raw.png = new Uint8Array(Buffer.concat([png.subarray(0, 33), size, text, sum, png.subarray(33)]));
  const jpeg = readFileSync(at('photo.jpg'));
  const tiff = Buffer.concat([Buffer.from('Exif\0\0II*\0\x08\0\0\0\0\0', 'latin1'), Buffer.from('GPS-SECRET 14.6937N 17.4441W', 'latin1')]);
  const app1 = Buffer.concat([Buffer.from([0xff, 0xe1, (tiff.length + 2) >> 8, (tiff.length + 2) & 255]), tiff]);
  raw.jpg = new Uint8Array(Buffer.concat([jpeg.subarray(0, 2), app1, jpeg.subarray(2)]));
  raw.webp = new Uint8Array(readFileSync(at('photo.webp')));
}, 120_000);
afterAll(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});

/** A PNG chunk's checksum (CRC-32 over its name and data), so the spliced text chunk is a valid one. */
function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let k = 0; k < 8; k += 1) crc = crc & 1 ? (crc >>> 1) ^ 0xedb88320 : crc >>> 1;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

interface Finished { id: string; verdict: string; reason: string | null; media: MadeTeaser | MadeTeaserPhoto | null; detail: RefusalDetail | null }

/** A clean frame's numbers (nothing flagged, nobody in it); a test overrides the ones it is about. */
const CLEAN: StoryScores = { sexual: 0.01, violence: 0.02, hate: 0.01, child: 0.03, person: 0.03, several: 0.01 };

async function fakes(
  over: Partial<TeaserJob> = {},
  options: {
    screen?: (n: number) => Partial<StoryScores> | Promise<Partial<StoryScores>>; said?: string | Error; finishAs?: { status: string; reason?: string }; gone?: boolean; withFace?: boolean; musicDir?: string;
    retryAs?: 'waiting' | 'error';
    /** Stories: a photo story's one piece (its bytes and the type the upload function sniffed). */
    photo?: { bytes: Uint8Array; type: string };
  } = {},
) {
  const seal = newSealKey();
  const names = options.photo ? ['photo'] : options.withFace === false ? ['clip'] : ['clip', 'face'];
  const objects = new Map<string, Uint8Array>();
  const pieces: TeaserJob['pieces'] = [];
  for (const name of names) {
    const key = teaserPieceKey(USER, TEASER, name);
    const bytes = options.photo ? options.photo.bytes : raw[name]!;
    objects.set(key, await sealPiece(seal, key, bytes));
    pieces.push({ name, type: options.photo ? options.photo.type : 'video/webm', bytes: bytes.length, key });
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
          source: 'run', clipSound: true,
          ...(options.photo ? { source: 'photo' as const, clipSound: false, music: null, hasFace: false, corner: null, consentAt: null } : {}),
          ...over,
        };
      },
      async finish(id, verdict, reason, media, detail) {
        finished.push({ id, verdict, reason, media, detail: detail ?? null });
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
      const seen = teaserPhotoInfo(photo.bytes);
      // 2026-12-15: the check sees a picture inside 720x1280, whatever size is stored.
      if (seen) expect(seen.width <= 720 && seen.height <= 1280, `${seen.width}x${seen.height}`).toBe(true);
      expect(photo.mime).toBe('image/webp');
      return { ...CLEAN, ...(await options.screen?.(screened.length)) };
    },
    transcribe: async (wav) => {
      heard.push(wav);
      if (options.said instanceof Error) throw options.said;
      // 2026-12-11: an "@name" and a link in what was heard (Whisper invents them over a silent track) refuse nothing.
      return options.said ?? 'Try my new level, it is hard! Thanks for watching @beatcube, more at www.example.com';
    },
    ffmpeg,
    musicDir: options.musicDir ?? MUSIC_DIR,
    log: (line) => logs.push(line),
  };
  return { deps, finished, puts, deleted, logs, screened, heard, objects, pieceKeys: pieces.map((p) => p.key) };
}

describe('a teaser as an edit list', () => {
  it('takes the last 30 s of the run, full frame; the face from 0 in its corner; the track under the voice', () => {
    const edit = teaserEdit(32_000, { ms: 12_000, mirror: true, corner: 'bottom-left' }, 'chill');
    expect(edit).toMatchObject({ layout: 'bubble', durationMs: 30_000, game: { media: 'clip', inMs: 2_000, outMs: 32_000, atMs: 0, fit: 'cover', volume: TEASER_MIX.gameWithFace }, bubble: { corner: 'bottom-left' }, voiceOver: null });
    expect(edit.face).toEqual([{ media: 'face', inMs: 0, outMs: 12_000, atMs: 0, volume: 1, mirror: true }]);
    expect(edit.music).toEqual({ id: 'chill', volume: TEASER_MIX.musicWithFace, offsetMs: 0 });
    // The music is under the voice; louder alone; the game lower under a track.
    expect(TEASER_MIX.musicWithFace).toBeLessThan(TEASER_MIX.musicAlone);
    expect(teaserEdit(9_000, null, 'retro')).toMatchObject({ layout: 'before-after', durationMs: 9_000, game: { inMs: 0, outMs: 9_000, volume: TEASER_MIX.gameWithMusic }, face: [], music: { id: 'retro', volume: TEASER_MIX.musicAlone } });
    expect(teaserEdit(35_500, null, null)).toMatchObject({ durationMs: 30_000, game: { inMs: 5_500, volume: TEASER_MIX.gameAlone }, music: null });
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
  it('a pass with a face and a track: a real 720x1280 render of the last 30 s, screened, up under teasers/<user>/, live; the pieces deleted', async () => {
    const f = await fakes();
    expect(await teaserOne(f.deps)).toEqual({ idle: false, id: TEASER, verdict: 'live', reason: null });
    const made = f.finished[0]!;
    expect(made.verdict).toBe('live');
    expect(made.media).toEqual({
      video: expect.stringMatching(new RegExp(`^teasers/${USER}/${TEASER}\\.[0-9a-f]{8}\\.mp4$`)),
      poster: expect.stringMatching(new RegExp(`^teasers/${USER}/${TEASER}\\.[0-9a-f]{8}\\.webp$`)),
      videoBytes: expect.any(Number), posterBytes: expect.any(Number), durationMs: 30_000,
    });
    const media = made.media as MadeTeaser;
    expect(media.videoBytes).toBeLessThanOrEqual(TEASER_OUTPUT.maxBytes);
    expect(media.posterBytes).toBeLessThanOrEqual(TEASER_OUTPUT.posterMaxBytes);
    expect(f.puts.map((p) => [p.key, p.type, p.cache])).toEqual([[media.poster, 'image/webp', TEASER_FILE_CACHE_CONTROL], [media.video, 'video/mp4', TEASER_FILE_CACHE_CONTROL]]);
    // The poster, a frame every 2 seconds of the 30 (15) and two more in the face part: 18 pictures; the voice heard once (not the music).
    expect(f.screened).toHaveLength(18);
    expect(f.screened[0]).toBe('poster.webp');
    expect(f.heard).toHaveLength(1);
    expect(f.deleted.sort()).toEqual([...f.pieceKeys].sort());
    const out = path.join(dir, 'made-face.mp4');
    writeFileSync(out, f.objects.get(media.video)!);
    const info = await ffmpeg(['-hide_banner', '-nostdin', '-i', out, '-f', 'null', '-']);
    expect(info).toMatch(/Video: h264[^\n]*720x1280/);
    expect(info).toMatch(/Audio: aac/);
    const read = await probe(ffmpeg, out);
    expect(read.ms).toBeGreaterThanOrEqual(14_900);
    expect(read.ms).toBeLessThanOrEqual(30_100);
    expect(f.logs.at(-1)).toMatch(/live until 2026-12-11T12:00:00Z .*with a face, chill/);
  }, 240_000);

  it('a teen’s teaser: the game and music only, nothing to hear; a person in a frame refuses', async () => {
    const f = await fakes({ band: 'teen', music: 'retro' }, { withFace: false });
    expect(await teaserOne(f.deps)).toMatchObject({ verdict: 'live' });
    expect(f.heard).toEqual([]);
    expect(f.screened).toHaveLength(16);
    // Under 16 any real person still refuses, on one frame at 0.25 (the third picture is frame-002, at 2.5 s).
    const person = await fakes({ band: 'teen' }, { withFace: false, screen: (n) => (n === 3 ? { person: 0.4 } : {}) });
    expect(await teaserOne(person.deps)).toEqual({ idle: false, id: TEASER, verdict: 'refused', reason: 'picture' });
    expect(person.puts).toEqual([]);
    expect(person.finished[0]!.detail).toEqual({ rule: 'person', atMs: 2500, score: 0.4 });
    expect(person.logs.at(-1)).toBe(`teaser ${TEASER}: refused (picture: frame-002.webp person 0.40)`);
    // It stopped at that frame: no call for the frames after it.
    expect(person.screened).toHaveLength(3);
  }, 240_000);

  it('Part 3: an imported video with its sound (16 and over): its first 15 s, its sound in the mix and heard by Whisper; with a face, one call for both', async () => {
    const f = await fakes({ source: 'import', clipSound: true, hasFace: false, corner: null, consentAt: null }, { withFace: false });
    expect(await teaserOne(f.deps)).toMatchObject({ verdict: 'live' });
    expect(f.heard).toHaveLength(1);
    expect(f.logs.at(-1)).toMatch(/imported with its sound, chill/);
    const out = path.join(dir, 'made-import.mp4');
    writeFileSync(out, f.objects.get((f.finished[0]!.media as MadeTeaser).video)!);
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
    writeFileSync(out, f.objects.get((f.finished[0]!.media as MadeTeaser).video)!);
    const quiet = await ffmpeg(['-hide_banner', '-nostdin', '-i', out, '-af', 'volumedetect', '-vn', '-f', 'null', '-']);
    const max = /max_volume: (-?[\d.]+|-inf) dB/.exec(quiet)?.[1] ?? '0';
    expect(max === '-inf' || Number(max) < -80).toBe(true);
    const claimed = await fakes({ band: 'teen', source: 'import', clipSound: true, hasFace: false, corner: null, consentAt: null }, { withFace: false });
    expect(await teaserOne(claimed.deps)).toEqual({ idle: false, id: TEASER, verdict: 'refused', reason: 'age' });
    expect(claimed.puts).toEqual([]);
    expect(claimed.deleted.sort()).toEqual([...claimed.pieceKeys].sort());
  }, 240_000);

  it('a flagged frame (picture) or a flagged voice (words): refused, nothing goes up, the pieces deleted; the log and the row say which rule and where', async () => {
    // The fifth picture is frame-004: 0.5 s, 2.5 s, one inside the face part, and this one.
    const picture = await fakes({}, { screen: (n) => (n === 5 ? { violence: 0.62 } : {}) });
    expect(await teaserOne(picture.deps)).toEqual({ idle: false, id: TEASER, verdict: 'refused', reason: 'picture' });
    expect(picture.puts).toEqual([]);
    expect(picture.deleted.sort()).toEqual([...picture.pieceKeys].sort());
    expect(picture.finished).toEqual([{ id: TEASER, verdict: 'refused', reason: 'picture', media: null, detail: { rule: 'violence', atMs: 4500, score: 0.62 } }]);
    expect(picture.logs.at(-1)).toBe(`teaser ${TEASER}: refused (picture: frame-004.webp violence 0.62)`);
    const words = await fakes({}, { said: 'you are an idiot, fuck off, write to me at someone@example.com' });
    expect(await teaserOne(words.deps)).toEqual({ idle: false, id: TEASER, verdict: 'refused', reason: 'words' });
    expect(words.puts).toEqual([]);
    expect(words.finished[0]!.detail).toEqual({ rule: 'word, email', atMs: null, score: null });
    expect(words.logs.at(-1)).toBe(`teaser ${TEASER}: refused (words: word, email)`);
  }, 240_000);

  it('2026-12-11, game frames are not refused as a profile photo would be: one frame at 0.3 passes, several real people pass from 16; the same category at 0.3 on two frames refuses', async () => {
    // What refused a Beat Cube teaser and an Arrow Hero moment: one frame a little over the photo check's 0.25.
    const once = await fakes({}, { withFace: false, screen: (n) => (n === 4 ? { violence: 0.3 } : n === 6 ? { sexual: 0.3 } : { person: 0.95, several: 0.9 }) });
    expect(await teaserOne(once.deps)).toMatchObject({ verdict: 'live' });
    expect(once.screened).toHaveLength(16);
    // The poster (picture 1) and one frame at 0.3: still one frame; a second frame makes two (frames 3 and 9: 4.5 s and 16.5 s).
    const twice = await fakes({}, { withFace: false, screen: (n) => (n === 1 || n === 4 ? { violence: 0.3 } : n === 10 ? { violence: 0.41 } : {}) });
    expect(await teaserOne(twice.deps)).toEqual({ idle: false, id: TEASER, verdict: 'refused', reason: 'picture' });
    expect(twice.finished[0]!.detail).toEqual({ rule: 'violence', atMs: 16_500, score: 0.41 });
    expect(twice.logs.at(-1)).toBe(`teaser ${TEASER}: refused (picture: frame-009.webp violence 0.41)`);
    expect(twice.screened).toHaveLength(10);
  }, 240_000);

  it('2026-12-11, an answer of the picture check that cannot be read is not a refusal: the teaser waits with its pieces kept, and the log says so', async () => {
    const f = await fakes({}, { withFace: false, screen: (n) => { if (n === 3) throw new TemporaryError('the picture check gave no readable answer for frame-002.webp (uncertain)'); return {}; } });
    expect(await teaserOne(f.deps)).toEqual({ idle: false, id: TEASER, verdict: 'waiting', reason: null });
    expect(f.finished.map((x) => [x.verdict, x.reason])).toEqual([['retry', null]]);
    expect(f.puts).toEqual([]);
    expect(f.deleted).toEqual([]);
    expect(f.logs.at(-1)).toBe(`teaser ${TEASER}: waiting (the picture check gave no readable answer for frame-002.webp (uncertain); next try 2026-12-11T00:05:00Z)`);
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
    expect(f.finished[0]!.detail).toBeNull();
    expect(f.deleted.filter((k) => k.startsWith('teasers/'))).toHaveLength(2);
    expect([...f.objects.keys()]).toEqual([]);
    const gone = await fakes({}, { withFace: false, gone: true });
    expect(await teaserOne(gone.deps)).toEqual({ idle: false, id: TEASER, verdict: 'gone', reason: null });
    expect([...gone.objects.keys()]).toEqual([]);
  }, 240_000);

  it('2026-12-28, 30 s with a face may take one slow core more than 3 minutes: the render, and only the render, may take 7', async () => {
    const f = await fakes();
    const runs: Array<{ render: boolean; timeoutMs: number | undefined }> = [];
    // ffmpeg played: a 40 s clip and a 30 s face, each file it is asked for a few bytes.
    f.deps.ffmpeg = async (args, options) => {
      runs.push({ render: args.includes('libx264'), timeoutMs: options?.timeoutMs });
      const out = args.at(-1)!;
      if (out === '-') return `Input #0\n  Stream #0:0: Video: vp8\n  Stream #0:1: Audio: opus\nStream mapping:\nframe=1 time=00:00:${args.some((a) => a.endsWith('face.webm')) ? '30' : '40'}.00 `;
      writeFileSync(out.replace('%03d', '001'), 'made');
      return '';
    };
    expect(await teaserOne(f.deps)).toMatchObject({ verdict: 'live' });
    expect(runs.filter((r) => r.render)).toEqual([{ render: true, timeoutMs: TEASER_RENDER_TIMEOUT_MS }]);
    expect(TEASER_RENDER_TIMEOUT_MS).toBeGreaterThanOrEqual(420_000);
    // The rest of the job keeps the 3 minutes: together still under the 15 minutes after which the claim counts as lost.
    expect(runs.filter((r) => !r.render).length).toBeGreaterThanOrEqual(4);
    expect(runs.filter((r) => !r.render && r.timeoutMs !== undefined)).toEqual([]);
  });
});

describe('the last finish\u2019s answer is lost (2026-12-28)', () => {
  /** A photo story whose `finish_teaser` is as the SQL is: it closes a teaser once and refuses any other end. */
  const story = async (first: 'lost' | 'refused') => {
    const f = await fakes({}, { photo: { bytes: raw.webp!, type: 'image/webp' } });
    let row = 'making';
    f.deps.jobs.finish = async (id, verdict, reason, media) => {
      f.finished.push({ id, verdict, reason, media, detail: null });
      if (row !== 'making') throw new Error(`finish_teaser answered 400: {"code":"22023","message":"finish_teaser: ${id} is ${row}, not making"}`);
      if (verdict === 'live' && first === 'refused') throw new Error('finish_teaser answered 400: {"code":"22023","message":"finish_teaser: media: a picture of at most 700 KB"}');
      row = verdict;
      if (verdict === 'live') throw new TypeError('fetch failed');
      return { status: verdict, reason };
    };
    return { f, row: () => row, up: () => [...f.objects.keys()].filter((key) => key.startsWith('teasers/')) };
  };

  it('the story is live, the database refuses the second end, and its picture stays', async () => {
    const { f, row, up } = await story('lost');
    expect(await teaserOne(f.deps)).toEqual({ idle: false, id: TEASER, verdict: 'error', reason: 'check' });
    expect(f.finished.map((x) => x.verdict)).toEqual(['live', 'error']);
    expect(row()).toBe('live');
    expect(up()).toEqual([(f.finished[0]!.media as MadeTeaserPhoto).poster]);
    expect(f.logs.at(-1)).toContain('its files stay under teasers/');
  });

  it('a finish the database did refuse: the second end is taken, and nothing of the story is left', async () => {
    const { f, row, up } = await story('refused');
    expect(await teaserOne(f.deps)).toMatchObject({ verdict: 'error' });
    expect(row()).toBe('error');
    expect(up()).toEqual([]);
    expect([...f.objects.keys()]).toEqual([]);
  });

  it('a wait: the files that were up are taken back only once the database took it', async () => {
    for (const taken of [true, false]) {
      const f = await fakes({}, { photo: { bytes: raw.webp!, type: 'image/webp' } });
      // The bucket took the picture, and its answer was lost.
      const put = f.deps.bucket.put;
      f.deps.bucket.put = async (...args) => { await put(...args); throw new TemporaryError('R2 PUT did not answer'); };
      const finish = f.deps.jobs.finish;
      if (!taken) f.deps.jobs.finish = async () => { throw new TypeError('fetch failed'); };
      else f.deps.jobs.finish = async (...args) => { expect(f.deleted, 'not before the answer').toEqual([]); return finish(...args); };
      expect(await teaserOne(f.deps)).toEqual({ idle: false, id: TEASER, verdict: 'waiting', reason: null });
      expect(f.deleted.filter((key) => key.startsWith('teasers/'))).toHaveLength(taken ? 1 : 0);
      expect([...f.objects.keys()].filter((key) => key.startsWith('reviews/'))).toEqual(f.pieceKeys);
    }
  });
});

describe('a photo story (stories, 2026-12-11)', () => {
  const stored = (f: Awaited<ReturnType<typeof fakes>>) => f.objects.get((f.finished[0]!.media as MadeTeaserPhoto).poster)!;

  it('a phone photo about no game: re-encoded as WebP inside 1080x1920 (no crop), ONE check (of a 720x1280 copy), stored at the poster\u2019s key, live; no video, nothing heard', async () => {
    const f = await fakes({ game: null }, { photo: { bytes: raw.jpg!, type: 'image/jpeg' } });
    expect(await teaserOne(f.deps)).toEqual({ idle: false, id: TEASER, verdict: 'live', reason: null });
    const made = f.finished[0]!;
    expect(made.media).toEqual({ poster: expect.stringMatching(new RegExp(`^teasers/${USER}/${TEASER}\\.[0-9a-f]{8}\\.webp$`)), posterBytes: expect.any(Number) });
    expect(f.puts.map((p) => [p.key, p.type, p.cache])).toEqual([[(made.media as MadeTeaserPhoto).poster, 'image/webp', TEASER_FILE_CACHE_CONTROL]]);
    expect(f.screened).toEqual(['photo.webp']);
    expect(f.heard).toEqual([]);
    expect(f.deleted).toEqual(f.pieceKeys);
    const picture = stored(f);
    // 1080x1920 is kept at its size (2026-12-15; it was made 720x1280); at most 700 KB.
    expect(teaserPhotoInfo(picture)).toEqual({ type: 'image/webp', width: 1080, height: 1920 });
    expect(picture.length).toBeLessThanOrEqual(TEASER_PHOTO_OUTPUT.maxBytes);
    expect((made.media as MadeTeaserPhoto).posterBytes).toBe(picture.length);
    expect(f.logs.at(-1)).toMatch(/live until 2026-12-11T12:00:00Z \(no game, a photo of 1080x1920, \d+ bytes\)/);
  }, 120_000);

  it('every metadata field is left behind: the place a photo was taken never reaches the stored picture (EXIF in a JPEG, text in a PNG)', async () => {
    for (const photo of [{ bytes: raw.jpg!, type: 'image/jpeg' }, { bytes: raw.png!, type: 'image/png' }]) {
      // The photo as sent does carry it.
      expect(Buffer.from(photo.bytes).includes('GPS-SECRET'), photo.type).toBe(true);
      const f = await fakes({ game: 'paintgrab' }, { photo });
      expect(await teaserOne(f.deps), photo.type).toMatchObject({ verdict: 'live' });
      const picture = stored(f);
      expect(Buffer.from(picture).includes('GPS-SECRET'), photo.type).toBe(false);
      expect(Buffer.from(picture).includes('Exif'), photo.type).toBe(false);
      const chunks = webpChunks(picture);
      expect(chunks.length).toBeGreaterThan(0);
      for (const chunk of ['EXIF', 'XMP ', 'ICCP']) expect(chunks, photo.type).not.toContain(chunk);
    }
    // A landscape photo keeps its shape (1600x900 -> 1080x608), a small one is never made bigger (400x300 stays).
    const wide = await fakes({}, { photo: { bytes: raw.png!, type: 'image/png' } });
    await teaserOne(wide.deps);
    expect(teaserPhotoInfo(stored(wide))).toEqual({ type: 'image/webp', width: 1080, height: 608 });
    const small = await fakes({}, { photo: { bytes: raw.webp!, type: 'image/webp' } });
    await teaserOne(small.deps);
    expect(teaserPhotoInfo(stored(small))).toEqual({ type: 'image/webp', width: 400, height: 300 });
    expect(wide.logs.at(-1)).toMatch(/paintgrab, a photo of 1080x608/);
  }, 120_000);

  it('one picture, as strict as a profile photo: a photo at 0.2 passes, at 0.25 and at 0.5 refuses (no "where": a photo); friends in a photo pass from 16; under 16 a real person refuses', async () => {
    const mild = await fakes({}, { photo: { bytes: raw.webp!, type: 'image/webp' }, screen: () => ({ violence: 0.2, person: 0.97, several: 0.9 }) });
    expect(await teaserOne(mild.deps)).toMatchObject({ verdict: 'live' });
    const edge = await fakes({}, { photo: { bytes: raw.webp!, type: 'image/webp' }, screen: () => ({ violence: 0.25 }) });
    expect(await teaserOne(edge.deps)).toEqual({ idle: false, id: TEASER, verdict: 'refused', reason: 'picture' });
    expect(edge.finished[0]!.detail).toEqual({ rule: 'violence', atMs: null, score: 0.25 });
    const flagged = await fakes({}, { photo: { bytes: raw.webp!, type: 'image/webp' }, screen: () => ({ sexual: 0.5 }) });
    expect(await teaserOne(flagged.deps)).toEqual({ idle: false, id: TEASER, verdict: 'refused', reason: 'picture' });
    expect(flagged.finished[0]!.detail).toEqual({ rule: 'sexual', atMs: null, score: 0.5 });
    expect(flagged.logs.at(-1)).toBe(`teaser ${TEASER}: refused (picture: photo.webp sexual 0.50)`);
    expect(flagged.puts).toEqual([]);
    expect(flagged.deleted).toEqual(flagged.pieceKeys);
    const teen = await fakes({ band: 'teen' }, { photo: { bytes: raw.webp!, type: 'image/webp' }, screen: () => ({ person: 0.9 }) });
    expect(await teaserOne(teen.deps)).toEqual({ idle: false, id: TEASER, verdict: 'refused', reason: 'picture' });
    expect(teen.finished[0]!.detail).toEqual({ rule: 'person', atMs: null, score: 0.9 });
    const drawing = await fakes({ band: 'teen' }, { photo: { bytes: raw.webp!, type: 'image/webp' } });
    expect(await teaserOne(drawing.deps)).toMatchObject({ verdict: 'live' });
    // An answer that cannot be read: it waits, the photo kept sealed.
    const unsure = await fakes({}, { photo: { bytes: raw.webp!, type: 'image/webp' }, screen: () => { throw new TemporaryError('the picture check gave no readable answer for photo.webp (uncertain)'); } });
    expect(await teaserOne(unsure.deps)).toMatchObject({ verdict: 'waiting' });
    expect(unsure.deleted).toEqual([]);
  }, 120_000);

  it('never trusts the upload: not a picture, a type that is not the one opened, a size over the rule read from the header, a face or a track with it: refused (media) before any decoding', async () => {
    const huge = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0x4e, 0x20, 0, 0, 0x4e, 0x20, 8, 6, 0, 0, 0, 0, 0, 0, 0]);
    const cases: Array<[Partial<TeaserJob>, { bytes: Uint8Array; type: string }]> = [
      [{}, { bytes: raw.clip!, type: 'image/jpeg' }],
      [{}, { bytes: raw.png!, type: 'image/jpeg' }],
      [{}, { bytes: huge, type: 'image/png' }],
      [{ music: 'chill' }, { bytes: raw.webp!, type: 'image/webp' }],
      [{ hasFace: true }, { bytes: raw.webp!, type: 'image/webp' }],
      [{ seal: newSealKey() }, { bytes: raw.webp!, type: 'image/webp' }],
    ];
    for (const [over, photo] of cases) {
      const f = await fakes(over, { photo });
      expect(await teaserOne(f.deps), JSON.stringify(over)).toEqual({ idle: false, id: TEASER, verdict: 'refused', reason: 'media' });
      expect(f.screened).toEqual([]);
      expect(f.puts).toEqual([]);
      expect(f.deleted).toEqual(f.pieceKeys);
    }
    // A header that reads as a picture but does not decode: refused the same way, after the decoder said no.
    const broken = new Uint8Array(raw.jpg!.subarray(0, 700));
    const f = await fakes({}, { photo: { bytes: broken, type: 'image/jpeg' } });
    expect(await teaserOne(f.deps)).toMatchObject({ verdict: 'refused', reason: 'media' });
    expect(f.screened).toEqual([]);
  }, 120_000);

  it('reads a WebP\u2019s chunks: a metadata chunk is seen', () => {
    const chunk = (name: string, data: number[]) => [...name].map((c) => c.charCodeAt(0)).concat([data.length & 255, (data.length >> 8) & 255, 0, 0], data, data.length % 2 ? [0] : []);
    const body = [...chunk('VP8X', new Array<number>(10).fill(0)), ...chunk('EXIF', [1, 2, 3]), ...chunk('VP8 ', [0, 0, 0, 0])];
    const file = new Uint8Array([...'RIFF'].map((c) => c.charCodeAt(0)).concat([(body.length + 4) & 255, ((body.length + 4) >> 8) & 255, 0, 0], [...'WEBP'].map((c) => c.charCodeAt(0)), body));
    expect(webpChunks(file)).toEqual(['VP8X', 'EXIF', 'VP8 ']);
    expect(webpChunks(new Uint8Array(40))).toEqual([]);
  });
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
    // Stories (20261211010000_stories.sql): a story about no game; a photo story (one piece, no sound of its own).
    expect(readTeaserJob([{ ...row, game: null, source: 'import', clip_sound: true }])).toMatchObject({ game: null, source: 'import' });
    expect(readTeaserJob([{ ...row, game: null, source: 'photo', clip_sound: true, pieces: [{ name: 'photo', type: 'image/jpeg', bytes: 10, key: 'k' }] }])).toMatchObject({ game: null, source: 'photo', clipSound: false, pieces: [{ name: 'photo', type: 'image/jpeg' }] });
    expect(() => readTeaserJob([{ ...row, game: 7 }])).toThrow(/claim_teaser/);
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
    // 2026-12-11: a refusal carries which rule fired and where (p_detail); nothing else does, and a photo's media is its picture.
    await jobs.finish(TEASER, 'refused', 'picture', null, { rule: 'violence', atMs: 3500, score: 0.62 });
    await jobs.finish(TEASER, 'refused', 'age', null, null);
    await jobs.finish(TEASER, 'error', 'check', null, { rule: 'violence', atMs: 1, score: 1 });
    await jobs.finish(TEASER, 'live', null, { poster: 'p', posterBytes: 9 });
    expect(sent.map((s) => [s.url.replace('https://ref.supabase.test', ''), s.body.p_verdict ?? null, s.body.p_reason ?? null, s.body.p_media ?? null])).toEqual([
      ['/rest/v1/rpc/claim_teaser', null, null, null],
      ['/rest/v1/rpc/finish_teaser', 'live', null, media],
      ['/rest/v1/rpc/finish_teaser', 'error', 'time', null],
      ['/rest/v1/rpc/expired_teasers', null, null, null],
      ['/rest/v1/rpc/swept_teasers', null, null, null],
      ['/rest/v1/rpc/finish_teaser', 'refused', 'picture', null],
      ['/rest/v1/rpc/finish_teaser', 'refused', 'age', null],
      ['/rest/v1/rpc/finish_teaser', 'error', 'check', null],
      ['/rest/v1/rpc/finish_teaser', 'live', null, { poster: 'p', posterBytes: 9 }],
    ]);
    expect(sent[3]!.body).toEqual({ p_secret: 'job-secret', p_limit: 100 });
    expect(sent[4]!.body).toEqual({ p_secret: 'job-secret', p_ids: [TEASER] });
    // The calls a database from before stories still answers: no p_detail key unless there is a detail to keep.
    expect(sent[1]!.body).toEqual({ p_secret: 'job-secret', p_id: TEASER, p_verdict: 'live', p_reason: null, p_media: media });
    expect(sent[2]!.body).not.toHaveProperty('p_detail');
    expect(sent[5]!.body.p_detail).toEqual({ rule: 'violence', at_ms: 3500, score: 0.62 });
    expect(sent[6]!.body).not.toHaveProperty('p_detail');
    expect(sent[7]!.body).not.toHaveProperty('p_detail');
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
