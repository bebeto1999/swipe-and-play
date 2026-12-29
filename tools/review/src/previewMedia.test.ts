import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PREVIEW_CANVAS, PREVIEW_OUTPUT, musicGain, previewTrack, type PreviewEdit } from '@sap/shared/preview';
import { BUBBLE_MARGIN_PX, BUBBLE_PX, bubbleAt, ffmpegAt, frameMoments, frameTimes, framesArgs, photoArgs, posterArgs, posterTime, probe, readProbe, renderArgs, speechArgs, type RenderFiles } from './previewMedia';

// Part 5b: the preview's video made for real with the repo's ffmpeg-static (6.1; the server's image has Debian's 5.1)
// from tiny inputs made here: a game take (WebM, VP8 + Opus, 640x360, 10 s, a tone), a face clip (WebM, 3 s, its own
// tone), a voice-over (Ogg Opus, 3 s) and our own music file (apps/studio/public/preview-music).
const FFMPEG = createRequire(import.meta.url)('ffmpeg-static') as string;
const ffmpeg = ffmpegAt(FFMPEG);
const MUSIC_DIR = path.resolve(__dirname, '..', '..', '..', 'apps', 'studio', 'public', 'preview-music');
let dir = '';
let files: RenderFiles;

const at = (name: string) => path.join(dir, name);

beforeAll(async () => {
  dir = mkdtempSync(path.join(tmpdir(), 'sap-preview-'));
  const make = (args: string[]) => ffmpeg(['-hide_banner', '-nostdin', '-y', ...args]);
  await make(['-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=10', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=10', '-c:v', 'libvpx', '-b:v', '400k', '-c:a', 'libopus', '-b:a', '48k', at('game.webm')]);
  await make(['-f', 'lavfi', '-i', 'testsrc=size=320x240:rate=30:duration=3', '-f', 'lavfi', '-i', 'sine=frequency=660:duration=3', '-c:v', 'libvpx', '-b:v', '200k', '-c:a', 'libopus', '-b:a', '32k', at('face-0.webm')]);
  await make(['-f', 'lavfi', '-i', 'sine=frequency=330:duration=3', '-c:a', 'libopus', '-b:a', '32k', at('voice.ogg')]);
  const track = previewTrack('upbeat')!;
  const [game, face, voice] = await Promise.all([probe(ffmpeg, at('game.webm')), probe(ffmpeg, at('face-0.webm')), probe(ffmpeg, at('voice.ogg'))]);
  files = {
    game: { file: at('game.webm'), probe: game },
    faces: { 'face-0': { file: at('face-0.webm'), probe: face } },
    voice: { file: at('voice.ogg'), probe: voice },
    music: { file: path.join(MUSIC_DIR, track.file), gain: musicGain(track, 0.5) },
  };
}, 120_000);
afterAll(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
});

/** 3 s of face, then 8 s of the band, the voice-over over the band, the music under it all: 11 s. */
function beforeAfter(): PreviewEdit {
  return {
    version: 1, layout: 'before-after', canvas: { ...PREVIEW_CANVAS }, durationMs: 11_000,
    game: { media: 'game', inMs: 1_000, outMs: 9_000, atMs: 3_000, fit: 'cover', volume: 0.6 },
    face: [{ media: 'face-0', inMs: 0, outMs: 3_000, atMs: 0, volume: 1, mirror: true }],
    bubble: null,
    voiceOver: { media: 'voice', inMs: 0, outMs: 3_000, atMs: 4_000, volume: 0.9 },
    music: { id: 'upbeat', volume: 0.5, offsetMs: 2_000 },
  };
}
/** The bubble: a 9 s band (contain) with the face in the bottom-left for 2.5 s. */
function bubble(): PreviewEdit {
  return {
    version: 1, layout: 'bubble', canvas: { ...PREVIEW_CANVAS }, durationMs: 9_000,
    game: { media: 'game', inMs: 0, outMs: 9_000, atMs: 0, fit: 'contain', volume: 0.5 },
    face: [{ media: 'face-0', inMs: 0, outMs: 2_500, atMs: 1_000, volume: 1, mirror: false }],
    bubble: { corner: 'bottom-left' }, voiceOver: null, music: { id: 'chill', volume: 0.4, offsetMs: 0 },
  };
}

/** One pixel of a frame, as RGB, read by ffmpeg into raw bytes. */
async function pixel(video: string, atMs: number, x: number, y: number): Promise<[number, number, number]> {
  const out = at(`px-${atMs}-${x}-${y}.rgb`);
  // 2x2 (4:2:0 cannot crop to one pixel), the first pixel read.
  await ffmpeg(['-hide_banner', '-nostdin', '-y', '-ss', (atMs / 1000).toFixed(3), '-i', video, '-frames:v', '1', '-vf', `crop=2:2:${x - (x % 2)}:${y - (y % 2)}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', out]);
  const bytes = readFileSync(out);
  return [bytes[0] ?? 0, bytes[1] ?? 0, bytes[2] ?? 0];
}

describe('the preview made with ffmpeg (part 5b)', () => {
  it('reads a piece’s real length and streams by decoding it', () => {
    expect(files.game.probe).toEqual({ ms: expect.closeTo(10_000, -2) as number, video: true, audio: true });
    expect(files.faces['face-0']!.probe.video).toBe(true);
    expect(files.voice!.probe).toEqual({ ms: expect.closeTo(3_000, -2) as number, video: false, audio: true });
    expect(() => readProbe('nothing here')).toThrow('no length');
  });

  it('before and after: 720x1280, 30 fps, H.264 main and AAC, faststart, the length of the edit, under the size cap', async () => {
    const out = at('before-after.mp4');
    await ffmpeg(renderArgs(beforeAfter(), files, out));
    const bytes = readFileSync(out);
    expect(bytes.length).toBeLessThan(PREVIEW_OUTPUT.maxBytes);
    // faststart: the index (moov) comes before the media (mdat).
    expect(bytes.indexOf('moov')).toBeGreaterThan(0);
    expect(bytes.indexOf('moov')).toBeLessThan(bytes.indexOf('mdat'));
    const log = await ffmpeg(['-hide_banner', '-nostdin', '-i', out, '-f', 'null', '-']);
    expect(log).toMatch(/Video: h264 \(Main\)[^\n]*yuv420p[^\n]*720x1280[^\n]*30 fps/);
    expect(log).toMatch(/Audio: aac \(LC\)[^\n]*48000 Hz, mono/);
    expect(readProbe(log).ms).toBeGreaterThanOrEqual(10_900);
    expect(readProbe(log).ms).toBeLessThanOrEqual(11_100);
    // The face (testsrc, mirrored) fills the first 3 s; the game (testsrc2) the rest: they differ at the same spot.
    const face = await pixel(out, 1_500, 360, 640);
    const game = await pixel(out, 6_000, 360, 640);
    expect(face).not.toEqual(game);
  });

  it('mixes the music at the edit’s level with the game, the face and the voice-over, and fades the end out', async () => {
    const out = at('mix.mp4');
    await ffmpeg(renderArgs(beforeAfter(), files, out));
    const level = async (fromMs: number, toMs: number) => {
      const log = await ffmpeg(['-hide_banner', '-nostdin', '-i', out, '-map', '0:a', '-af', `atrim=start=${fromMs / 1000}:end=${toMs / 1000},volumedetect`, '-f', 'null', '-']);
      return Number(/mean_volume: (-?[\d.]+) dB/.exec(log)?.[1]);
    };
    const middle = await level(5_000, 6_000);
    expect(middle).toBeGreaterThan(-40);
    // The last 400 ms fade to silence: the very end is far quieter.
    expect(await level(10_900, 11_000)).toBeLessThan(middle - 6);
    // Without any sound at all the video still carries a (silent) AAC track.
    const silent = at('silent.mp4');
    await ffmpeg(renderArgs({ ...beforeAfter(), face: [], voiceOver: null, music: null, durationMs: 8_000, game: { ...beforeAfter().game, atMs: 0, volume: 0 } }, files, silent));
    expect(await ffmpeg(['-hide_banner', '-nostdin', '-i', silent, '-f', 'null', '-'])).toMatch(/Audio: aac/);
  });

  it('the bubble: the face in a circle in the chosen corner while its piece runs, the game alone before and after', async () => {
    const out = at('bubble.mp4');
    await ffmpeg(renderArgs(bubble(), files, out));
    expect(statSync(out).size).toBeLessThan(PREVIEW_OUTPUT.maxBytes);
    const { x, y } = bubbleAt('bottom-left');
    expect([x, y]).toEqual([BUBBLE_MARGIN_PX, PREVIEW_CANVAS.height - BUBBLE_MARGIN_PX - BUBBLE_PX]);
    const centre = [x + BUBBLE_PX / 2, y + BUBBLE_PX / 2] as const;
    const ring = [x + BUBBLE_PX / 2, y + 2] as const;
    const corner = [x + 2, y + 2] as const;
    // The ring is white while the face shows; outside the circle (its square's corner) the game shows through.
    const [r, g, b] = await pixel(out, 2_000, ring[0], ring[1]);
    expect(Math.min(r, g, b)).toBeGreaterThan(200);
    expect(await pixel(out, 2_000, corner[0], corner[1])).toEqual(await pixel(out, 500, corner[0], corner[1]));
    // Before the face piece and after it, the bubble's place shows the game.
    expect(await pixel(out, 2_000, centre[0], centre[1])).not.toEqual(await pixel(out, 500, centre[0], centre[1]));
  });

  it('looks at a video over 20 seconds every 2 seconds, still twice inside each face piece', () => {
    const edit = { ...beforeAfter(), durationMs: 30_000 };
    const every2 = Array.from({ length: 15 }, (_, i) => 500 + 2000 * i);
    expect(frameTimes({ ...edit, face: [] })).toEqual(every2);
    const inFace = edit.face.flatMap((f) => [1, 2].map((k) => Math.round(f.atMs + (k * (f.outMs - f.inMs)) / 3)));
    expect(inFace.length).toBeGreaterThan(0);
    expect(frameTimes(edit)).toEqual([...new Set([...every2, ...inFace])].sort((x, y) => x - y));
    expect(frameTimes({ ...edit, face: [], durationMs: 20_000 })).toHaveLength(20);
    expect(frameTimes({ ...edit, face: [], durationMs: 20_001 })).toHaveLength(10);
  });

  it('takes the frames the picture check sees from the final video, and a WebP poster from the game band', async () => {
    const edit = beforeAfter();
    const out = at('frames.mp4');
    await ffmpeg(renderArgs(edit, files, out));
    const times = frameTimes(edit);
    // One a second (11) and two inside the face piece (1 s and 2 s).
    expect(times).toEqual([500, 1000, 1500, 2000, 2500, 3500, 4500, 5500, 6500, 7500, 8500, 9500, 10500]);
    await ffmpeg(framesArgs(out, times, at('frame-%03d.webp'), edit.durationMs));
    const frames = readdirSync(dir).filter((name) => /^frame-\d{3}\.webp$/.test(name));
    expect(frames).toHaveLength(times.length);
    // 2026-12-11: where each frame file is in the video, in the files' order (a refusal says "the frame at 0:02").
    expect(frameMoments(times, edit.durationMs)).toEqual(times);
    // Two times on the same frame are one file; a time past the end is the last frame (30 a second: 3 s ends at frame 89).
    expect(frameMoments([2500, 500, 510, 9000], 3_000)).toEqual([500, 2500, 2967]);
    const first = readFileSync(at(frames[0]!));
    expect(first.subarray(0, 4).toString()).toBe('RIFF');
    expect(first.subarray(8, 12).toString()).toBe('WEBP');
    expect(posterTime(edit)).toBe(7_000);
    expect(posterTime(bubble())).toBe(6_250);
    await ffmpeg(posterArgs(out, posterTime(edit), at('poster.webp')));
    const poster = readFileSync(at('poster.webp'));
    expect(poster.subarray(8, 12).toString()).toBe('WEBP');
    expect(poster.length).toBeLessThan(PREVIEW_OUTPUT.posterMaxBytes);
    expect(await ffmpeg(['-hide_banner', '-nostdin', '-i', at('poster.webp'), '-f', 'null', '-'])).toMatch(/720x1280/);
  });

  it('a story photo\u2019s command: the decoder named by the sniffed type only, no rotation by metadata, one frame, every metadata field and chapter dropped', () => {
    const args = photoArgs('in.jpg', 'image/jpeg', 'out.webp', { width: 720, height: 405 }, 70);
    const input = args.indexOf('-i');
    // Before the input: the format and the decoder are forced, so a file is never opened as anything else.
    expect(args.slice(0, input)).toEqual(expect.arrayContaining(['-noautorotate', '-f', 'image2', '-c:v', 'mjpeg']));
    expect(args.slice(input)).toEqual(expect.arrayContaining(['-frames:v', '1', '-an', '-map_metadata', '-1', '-map_chapters', '-1', '-bitexact', '-c:v', 'libwebp', '-quality', '70']));
    expect(args.join(' ')).toContain('scale=720:405');
    expect(photoArgs('in.png', 'image/png', 'out.webp', { width: 10, height: 10 }).slice(0, 12)).toContain('png');
    expect(photoArgs('in.webp', 'image/webp', 'out.webp', { width: 10, height: 10 }).slice(0, 12)).toContain('webp');
    expect(() => photoArgs('in.gif', 'image/gif', 'out.webp', { width: 10, height: 10 })).toThrow(/no decoder/);
  });

  it('gives the word check the face’s sound and the voice-over only, as 16 kHz mono WAV', async () => {
    const edit = beforeAfter();
    const args = speechArgs(edit, files, at('speech.wav'))!;
    expect(args.filter((a) => a === '-i')).toHaveLength(2);
    expect(args.join(' ')).not.toContain('preview-music');
    expect(args.join(' ')).not.toContain('game.webm');
    await ffmpeg(args);
    const wav = readFileSync(at('speech.wav'));
    expect(wav.subarray(0, 4).toString()).toBe('RIFF');
    expect(wav.readUInt16LE(22)).toBe(1);
    expect(wav.readUInt32LE(24)).toBe(16_000);
    expect(speechArgs({ ...edit, face: [], voiceOver: null }, files, at('none.wav'))).toBeNull();
  });
});
