import { describe, expect, it } from 'vitest';
import {
  checkPreviewEdit, containerOfType, derivedDuration, mediaKindOf, mimeBase, musicGain, newSealKey, PREVIEW_CANVAS, PREVIEW_LIMITS, PREVIEW_MEDIA_RULES, PREVIEW_MUSIC,
  PREVIEW_OUTPUT, PREVIEW_REFUSALS, PREVIEW_RETRY, PREVIEW_STATUSES, PREVIEW_UPLOADS_PER_DAY, previewPieceKey, previewRefusalText, sealPiece, sniffContainer, sniffedType, unsealPiece,
  PREVIEW_MUSIC_REF_LUFS, previewProblemText, previewTrack, previewUploadPath, type PreviewEdit, type PreviewMediaInfo, type PreviewProblemCode,
} from './preview';

/** Before and after: a 3 s face clip, an 8 s band, a 2 s face clip; 13 s in all. */
function beforeAfter(): PreviewEdit {
  return {
    version: 1,
    layout: 'before-after',
    canvas: { ...PREVIEW_CANVAS },
    durationMs: 13_000,
    game: { media: 'game', inMs: 4_000, outMs: 12_000, atMs: 3_000, fit: 'cover', volume: 0.6 },
    face: [
      { media: 'face-0', inMs: 0, outMs: 3_000, atMs: 0, volume: 1, mirror: true },
      { media: 'face-1', inMs: 500, outMs: 2_500, atMs: 11_000, volume: 1, mirror: true },
    ],
    bubble: null,
    voiceOver: { media: 'voice', inMs: 0, outMs: 6_000, atMs: 4_000, volume: 0.9 },
    music: { id: 'upbeat', volume: 0.5, offsetMs: 2_000 },
  };
}

/** The bubble: a 10 s band with the face in the top right twice. */
function bubble(): PreviewEdit {
  return {
    version: 1,
    layout: 'bubble',
    canvas: { ...PREVIEW_CANVAS },
    durationMs: 10_000,
    game: { media: 'game', inMs: 0, outMs: 10_000, atMs: 0, fit: 'contain', volume: 0 },
    face: [
      { media: 'face-0', inMs: 0, outMs: 3_000, atMs: 1_000, volume: 1, mirror: false },
      { media: 'face-1', inMs: 0, outMs: 4_000, atMs: 6_000, volume: 0.8, mirror: true },
    ],
    bubble: { corner: 'top-right' },
    voiceOver: null,
    music: null,
  };
}

const media = (over: Record<string, Partial<PreviewMediaInfo> | null> = {}): Record<string, PreviewMediaInfo> => {
  const base: Record<string, PreviewMediaInfo> = {
    game: { type: 'video/webm;codecs=vp9,opus', bytes: 3_000_000, ms: 41_000 },
    'face-0': { type: 'video/webm', bytes: 900_000, ms: 4_000 },
    'face-1': { type: 'video/mp4', bytes: 800_000, ms: 4_000 },
    voice: { type: 'audio/webm;codecs=opus', bytes: 60_000, ms: 6_500 },
  };
  for (const [k, v] of Object.entries(over)) { if (v === null) delete base[k]; else base[k] = { ...(base[k] ?? { type: '', bytes: 0 }), ...v }; }
  return base;
};

const codes = (r: ReturnType<typeof checkPreviewEdit>): PreviewProblemCode[] => (r.ok ? [] : r.problems.map((p) => p.code));

describe('the edit list check', () => {
  it('passes a good before-and-after edit and a good bubble edit for a creator of 16 and over', () => {
    expect(checkPreviewEdit(beforeAfter(), { band: 'adult' })).toEqual({ ok: true, edit: beforeAfter() });
    expect(checkPreviewEdit(bubble(), { band: 'adult' }).ok).toBe(true);
    expect(checkPreviewEdit(beforeAfter(), { band: 'adult', media: media() }).ok).toBe(true);
  });

  it('derives the length from the pieces', () => {
    expect(derivedDuration(beforeAfter())).toBe(13_000);
    expect(derivedDuration(bubble())).toBe(10_000);
  });

  it('refuses anything that is not an edit list', () => {
    for (const raw of [null, 'x', [], 3]) expect(codes(checkPreviewEdit(raw, { band: 'adult' }))).toEqual(['shape']);
    const e = beforeAfter() as unknown as Record<string, unknown>;
    expect(codes(checkPreviewEdit({ ...e, version: 2 }, { band: 'adult' }))).toContain('version');
    expect(codes(checkPreviewEdit({ ...e, layout: 'split' }, { band: 'adult' }))).toContain('layout');
    expect(codes(checkPreviewEdit({ ...e, canvas: { width: 1080, height: 1920, fps: 30 } }, { band: 'adult' }))).toContain('canvas');
    // A game maker page loaded before 2026-12-15 still writes the old canvas: read as today's (every place on it is a fraction).
    expect(codes(checkPreviewEdit({ ...e, canvas: { width: 480, height: 854, fps: 30 } }, { band: 'adult' }))).not.toContain('canvas');
    expect(codes(checkPreviewEdit({ ...e, game: { ...beforeAfter().game, inMs: 1.5 } }, { band: 'adult' }))).toContain('shape');
    expect(codes(checkPreviewEdit({ ...e, game: { ...beforeAfter().game, outMs: 3_000 } }, { band: 'adult' }))).toContain('shape');
    expect(codes(checkPreviewEdit({ ...e, music: { id: 'upbeat', volume: 2, offsetMs: 0 } }, { band: 'adult' }))).toContain('shape');
    expect(codes(checkPreviewEdit({ ...e, face: [{ ...beforeAfter().face[0], mirror: 'yes' }] }, { band: 'adult' }))).toContain('shape');
  });

  it('holds the whole preview to 20 seconds', () => {
    const e = beforeAfter();
    e.game.outMs = e.game.inMs + 12_000; // 3 + 12 + 2 = 17
    e.face[1]!.atMs = 15_000; e.durationMs = 17_000;
    expect(checkPreviewEdit(e, { band: 'adult' }).ok).toBe(true);
    e.face[0]!.outMs = 6_000; e.game.atMs = 6_000; e.face[1]!.atMs = 18_000; e.durationMs = 20_000;
    expect(checkPreviewEdit(e, { band: 'adult' }).ok).toBe(true);
    e.face[1]!.outMs = 3_000; e.durationMs = 20_500;
    expect(codes(checkPreviewEdit(e, { band: 'adult' }))).toContain('total-long');
  });

  it('wants a band of at least 5 seconds and at least half the preview', () => {
    const short = bubble();
    short.game.outMs = 4_999; short.durationMs = 4_999; short.face = [];
    expect(codes(checkPreviewEdit(short, { band: 'adult' }))).toContain('game-short');
    const half = beforeAfter();
    half.game.outMs = half.game.inMs + 5_000; // 3 + 5 + 2 = 10: exactly half passes
    half.face[1]!.atMs = 8_000; half.durationMs = 10_000; half.voiceOver = null;
    expect(checkPreviewEdit(half, { band: 'adult' }).ok).toBe(true);
    half.face[1]!.outMs = 3_000; half.durationMs = 10_500; // band 5 of 10.5
    expect(codes(checkPreviewEdit(half, { band: 'adult' }))).toEqual(['game-half']);
  });

  it('never lets a face or a voice in under 16, nor when the band is not known', () => {
    for (const band of ['teen', null] as const) {
      expect(codes(checkPreviewEdit(beforeAfter(), { band }))).toEqual(expect.arrayContaining(['face-age', 'voice-age']));
      const noFace = beforeAfter();
      noFace.face = []; noFace.game.atMs = 0; noFace.durationMs = 8_000; noFace.voiceOver!.atMs = 1_000;
      expect(codes(checkPreviewEdit(noFace, { band }))).toEqual(['voice-age']);
      noFace.voiceOver = null;
      expect(checkPreviewEdit(noFace, { band }).ok).toBe(true);
    }
  });

  it('keeps before-and-after pieces end to end, from 0, with no gap or overlap', () => {
    const gap = beforeAfter();
    gap.face[1]!.atMs = 11_500; gap.durationMs = 13_500;
    expect(codes(checkPreviewEdit(gap, { band: 'adult' }))).toContain('face-order');
    const overlap = beforeAfter();
    overlap.game.atMs = 2_000; overlap.face[1]!.atMs = 10_000; overlap.durationMs = 12_000;
    expect(codes(checkPreviewEdit(overlap, { band: 'adult' }))).toContain('face-order');
    const late = beforeAfter();
    late.face = [late.face[1]!, late.face[0]!];
    expect(codes(checkPreviewEdit(late, { band: 'adult' }))).toContain('face-order');
    const wrongLength = beforeAfter();
    wrongLength.durationMs = 12_000;
    expect(codes(checkPreviewEdit(wrongLength, { band: 'adult' }))).toEqual(['times']);
  });

  it('keeps bubble faces inside the band, in order, with a corner', () => {
    const out = bubble();
    out.face[1]!.atMs = 7_000;
    expect(codes(checkPreviewEdit(out, { band: 'adult' }))).toContain('face-outside');
    const crossing = bubble();
    crossing.face[1]!.atMs = 3_500;
    expect(codes(checkPreviewEdit(crossing, { band: 'adult' }))).toContain('face-order');
    expect(codes(checkPreviewEdit({ ...bubble(), bubble: null }, { band: 'adult' }))).toContain('bubble');
    expect(codes(checkPreviewEdit({ ...bubble(), bubble: { corner: 'middle' } }, { band: 'adult' }))).toContain('bubble');
    expect(codes(checkPreviewEdit({ ...beforeAfter(), bubble: { corner: 'top-left' } }, { band: 'adult' }))).toContain('bubble');
  });

  it('caps face pieces at 4, each from half a second to 10 seconds', () => {
    const many = bubble();
    many.face = [0, 2_000, 4_000, 6_000, 8_000].map((atMs, i) => ({ media: `face-${i % 4}`, inMs: 0, outMs: 1_000, atMs, volume: 1, mirror: true }));
    expect(codes(checkPreviewEdit(many, { band: 'adult' }))).toContain('face-many');
    const flash = bubble();
    flash.face[0]!.outMs = 400;
    expect(codes(checkPreviewEdit(flash, { band: 'adult' }))).toContain('face-short');
  });

  it('knows the music and keeps the song from running out', () => {
    expect(codes(checkPreviewEdit({ ...beforeAfter(), music: { id: 'my-song', volume: 0.5, offsetMs: 0 } }, { band: 'adult' }))).toEqual(['music-unknown']);
    const chill = previewTrack('chill')!;
    const end = { ...beforeAfter(), music: { id: 'chill', volume: 0.5, offsetMs: chill.durationMs - 13_000 } };
    expect(checkPreviewEdit(end, { band: 'adult' }).ok).toBe(true);
    expect(codes(checkPreviewEdit({ ...end, music: { ...end.music, offsetMs: end.music.offsetMs + 1 } }, { band: 'adult' }))).toEqual(['music-offset']);
  });

  it('keeps the voice-over inside the preview', () => {
    const e = beforeAfter();
    e.voiceOver!.atMs = 8_000;
    expect(codes(checkPreviewEdit(e, { band: 'adult' }))).toEqual(['voice-range']);
  });

  it('checks the pieces sent: each named one there, of its kind, type, size and length, and nothing more', () => {
    const e = beforeAfter();
    expect(codes(checkPreviewEdit(e, { band: 'adult', media: media({ voice: null }) }))).toEqual(['media-missing']);
    expect(codes(checkPreviewEdit(e, { band: 'adult', media: media({ 'face-3': { type: 'video/webm', bytes: 10, ms: 1_000 } }) }))).toEqual(['media-unused']);
    expect(codes(checkPreviewEdit(e, { band: 'adult', media: media({ game: { type: 'video/quicktime' } }) }))).toEqual(['media-type']);
    expect(codes(checkPreviewEdit(e, { band: 'adult', media: media({ voice: { type: 'video/webm' } }) }))).toEqual(['media-type']);
    expect(codes(checkPreviewEdit(e, { band: 'adult', media: media({ game: { bytes: PREVIEW_MEDIA_RULES.game.maxBytes + 1 } }) }))).toEqual(['media-size']);
    expect(codes(checkPreviewEdit(e, { band: 'adult', media: media({ 'face-0': { ms: 12_000 } }) }))).toEqual(['media-long']);
    expect(codes(checkPreviewEdit(e, { band: 'adult', media: media({ game: { ms: 11_000 } }) }))).toEqual(['game-range']);
    const wrongName = { ...e, voiceOver: { ...e.voiceOver!, media: 'face-2' } };
    expect(codes(checkPreviewEdit(wrongName, { band: 'adult', media: media({ voice: null, 'face-2': { type: 'audio/webm', bytes: 10, ms: 6_000 } }) }))).toEqual(['media-kind']);
  });

  it('every problem has plain words', () => {
    const all: PreviewProblemCode[] = ['shape', 'version', 'layout', 'canvas', 'times', 'total-long', 'game-short', 'game-half', 'game-range', 'face-age', 'voice-age', 'face-many', 'face-short', 'face-long', 'face-range', 'face-order', 'face-outside', 'bubble', 'voice-range', 'volume', 'music-unknown', 'music-offset', 'media-missing', 'media-kind', 'media-type', 'media-size', 'media-long', 'media-unused'];
    for (const c of all) expect(previewProblemText(c)).toMatch(/^[A-Z].*\.$/);
  });
});

describe('the music library and the media rules', () => {
  it('has six tracks, each long enough for a whole preview, with unique ids', () => {
    expect(PREVIEW_MUSIC.map((t) => t.id)).toEqual(['upbeat', 'chill', 'epic', 'funky', 'retro', 'calm']);
    for (const t of PREVIEW_MUSIC) {
      expect(t.durationMs).toBeGreaterThan(PREVIEW_LIMITS.totalMaxMs);
      expect(t.file).toBe(`${t.id}.mp3`);
      expect(t.sha256).toMatch(/^[0-9a-f]{64}$/);
    }
  });

  it('evens the tracks out to the same loudness before the volume', () => {
    const quiet = { loudnessLufs: PREVIEW_MUSIC_REF_LUFS - 6 };
    expect(musicGain({ loudnessLufs: PREVIEW_MUSIC_REF_LUFS }, 0.5)).toBeCloseTo(0.5);
    expect(musicGain(quiet, 1)).toBeCloseTo(1.995, 2);
    expect(musicGain(quiet, -1)).toBe(0);
  });

  it('names media and reads their types', () => {
    expect(['game', 'face-0', 'face-3', 'voice'].map(mediaKindOf)).toEqual(['game', 'face', 'face', 'voice']);
    expect(['face-4', 'voice-1', '', 'take'].map(mediaKindOf)).toEqual([null, null, null, null]);
    expect(mimeBase('Video/WebM; codecs="vp9,opus"')).toBe('video/webm');
    expect(previewUploadPath('a/b')).toBe('/api/reviews/a%2Fb/preview');
  });
});

describe('part 5b: the server side of the contract', () => {
  const webm = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x86, 0x81, 0x01, 0x42, 0x82, 0x84, 0x77, 0x65, 0x62, 0x6d, 0x42, 0x87, 0x81, 0x04]);
  const mkv = new Uint8Array([0x1a, 0x45, 0xdf, 0xa3, 0x9f, 0x42, 0x82, 0x88, ...[...'matroska'].map((c) => c.charCodeAt(0)), 0, 0, 0, 0]);
  const mp4 = new Uint8Array([0, 0, 0, 0x20, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 2, 0]);
  const ogg = new Uint8Array([0x4f, 0x67, 0x67, 0x53, 0, 2, 0, 0]);

  it('reads a piece’s real container from its first bytes, never from its name or declared type', () => {
    expect([webm, mp4, ogg].map(sniffContainer)).toEqual(['webm', 'mp4', 'ogg']);
    expect(sniffContainer(mkv)).toBeNull();
    expect(sniffContainer(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0]))).toBeNull();
    expect(sniffContainer(new Uint8Array(0))).toBeNull();
    expect(sniffedType('video/webm;codecs=vp9,opus', webm)).toBe('video/webm');
    expect(sniffedType('audio/webm', webm)).toBe('audio/webm');
    expect(sniffedType('video/mp4', mp4)).toBe('video/mp4');
    expect(sniffedType('audio/ogg', ogg)).toBe('audio/ogg');
    expect(sniffedType('video/webm', mp4)).toBeNull();
    expect(sniffedType('video/mp4', webm)).toBeNull();
    expect(sniffedType('image/png', mp4)).toBeNull();
    expect(containerOfType('text/html')).toBeNull();
  });

  it('seals a piece for one place with one key: the other key, place or a changed byte cannot open it', async () => {
    const key = newSealKey();
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(newSealKey()).not.toBe(key);
    const where = previewPieceKey('u1', 'j1', 'face-0');
    expect(where).toBe('reviews/u1/previews/j1/face-0.sealed');
    const bytes = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9]);
    const sealed = await sealPiece(key, where, bytes);
    expect(sealed.length).toBe(1 + 12 + bytes.length + 16);
    expect([...sealed.subarray(13, 13 + bytes.length)]).not.toEqual([...bytes]);
    expect([...await unsealPiece(key, where, sealed)]).toEqual([...bytes]);
    await expect(unsealPiece(newSealKey(), where, sealed)).rejects.toThrow();
    await expect(unsealPiece(key, previewPieceKey('u1', 'j1', 'face-1'), sealed)).rejects.toThrow();
    const changed = sealed.slice();
    changed[20] = (changed[20] ?? 0) ^ 1;
    await expect(unsealPiece(key, where, changed)).rejects.toThrow();
    await expect(unsealPiece(key, where, new Uint8Array(10))).rejects.toThrow('not a sealed preview piece');
    await expect(sealPiece('nope', where, bytes)).rejects.toThrow();
  });

  it('words every refusal calmly and says the game is live without it', () => {
    for (const reason of PREVIEW_REFUSALS) expect(previewRefusalText(reason)).toMatch(/^Your preview couldn't be used: /);
    expect(previewRefusalText('picture')).toBe("Your preview couldn't be used: something in it did not pass the picture check. Your game is live without it.");
    expect(previewRefusalText('game')).not.toContain('live without it');
    expect(previewRefusalText(null)).toContain('could not be checked right now');
    // A preview that waited its 48 hours for the checks (PREVIEW_RETRY).
    expect(previewRefusalText('time')).toBe("Your preview couldn't be used: we couldn't check it in time. Your game is live without it.");
    expect(PREVIEW_RETRY).toEqual({ firstMinutes: 10, secondMinutes: 60, dailyAtUtc: '00:05', windowHours: 48 });
    expect(PREVIEW_STATUSES).toContain('waiting');
    expect(PREVIEW_UPLOADS_PER_DAY).toBe(3);
    // The owner's word of 2026-12-15 ("the best quality even if that will impact storage"): at most 7 MB (it was 2.5 MB).
    expect(PREVIEW_OUTPUT.maxBytes).toBeLessThanOrEqual(7 * 1024 * 1024);
    expect(PREVIEW_CANVAS).toEqual({ width: 720, height: 1280, fps: 30 });
  });
});
