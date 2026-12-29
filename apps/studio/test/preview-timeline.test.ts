/**
 * The preview editor's timeline (part 5a): every edit the editor can make stays inside the owner's limits (at most
 * 20 s; the game band at least 5 s and at least half), and teens never get a face or a voice.
 */
import { describe, expect, it } from 'vitest';
import { checkPreviewEdit, PREVIEW_LIMITS, previewTrack, type PreviewEdit } from '@sap/shared/preview';
import {
  addFace, bandMs, dropMedia, faceRoom, flipFace, maxBand, maxMusicOffset, minBand, moveBand, moveBubbleFace, nearestCorner, newEdit,
  normalize, pieceAt, removeFace, resizeBand, setCorner, setLayout, setLevel, setMusic, setMusicOffset, setVoiceOver, span, trimFace, uploadEdit,
  useTake, withoutFaceAndVoice,
} from '@/studio/preview/timeline';
import { bandFor, faceAndVoiceShown, previewAccess } from '@/studio/preview/access';

const L = PREVIEW_LIMITS;
const TAKE = { id: 'take-a', ms: 41_000, sound: true };
const clip = (id: string, ms: number) => ({ id, ms });
const valid = (e: PreviewEdit | null) => {
  expect(e).not.toBeNull();
  const r = checkPreviewEdit(e, { band: 'adult' });
  expect(r.ok ? [] : r.problems).toEqual([]);
  return e!;
};

describe('a new edit', () => {
  it('starts with a 10 s band from 2 s in, the game sound and a song, and passes the contract', () => {
    const e = valid(newEdit(TAKE));
    expect(e.game).toMatchObject({ media: 'take-a', inMs: 2_000, outMs: 12_000, atMs: 0, fit: 'cover', volume: 0.5 });
    expect(e.durationMs).toBe(10_000);
    expect(e.music).toEqual({ id: 'upbeat', volume: 0.6, offsetMs: 0 });
    expect(e.layout).toBe('before-after');
  });

  it('shows all of a short take, silent when it has no sound, and refuses one under 5 s', () => {
    expect(valid(newEdit({ id: 't', ms: 6_400, sound: false })).game).toMatchObject({ inMs: 0, outMs: 6_400, volume: 0 });
    expect(newEdit({ id: 't', ms: 4_999, sound: true })).toBeNull();
  });

  it('puts no second song over a game that has its own, and hears it at its full level', () => {
    const own = valid(newEdit(TAKE, true));
    expect(own.music).toBeNull();
    expect(own.game.volume).toBe(1);
    // Recorded without sound, the take has no song in it: one of ours, as for every other game.
    const silent = valid(newEdit({ ...TAKE, sound: false }, true));
    expect(silent.music).toMatchObject({ id: 'upbeat' });
    expect(silent.game.volume).toBe(0);
  });
});

describe('the game band', () => {
  it('moves along the take and never past either end', () => {
    const e = newEdit(TAKE)!;
    expect(moveBand(e, 30_000, TAKE.ms).game).toMatchObject({ inMs: 30_000, outMs: 40_000 });
    expect(moveBand(e, 39_000, TAKE.ms).game).toMatchObject({ inMs: 31_000, outMs: 41_000 });
    expect(moveBand(e, -5_000, TAKE.ms).game).toMatchObject({ inMs: 0, outMs: 10_000 });
  });

  it('stretches between 5 s and 20 s and never past the take', () => {
    const e = newEdit(TAKE)!;
    expect(bandMs(resizeBand(e, 'out', 2_500, TAKE.ms))).toBe(L.gameMinMs);
    expect(bandMs(resizeBand(e, 'in', 11_000, TAKE.ms))).toBe(L.gameMinMs);
    expect(bandMs(resizeBand(e, 'out', 40_000, TAKE.ms))).toBe(L.totalMaxMs);
    expect(resizeBand(e, 'in', -1_000, TAKE.ms).game.inMs).toBe(0);
    const late = moveBand(e, 31_000, TAKE.ms);
    expect(resizeBand(late, 'out', 60_000, TAKE.ms).game.outMs).toBe(TAKE.ms);
    for (const ms of [-9e3, 0, 3e3, 7e3, 2e4, 5e4]) { valid(resizeBand(e, 'in', ms, TAKE.ms)); valid(resizeBand(e, 'out', ms, TAKE.ms)); }
  });

  it('with face clips, stays at least as long as them, and the whole stays under 20 s', () => {
    let e = newEdit(TAKE)!; // 10 s band
    e = addFace(e, clip('f1', 4_000), 'before')!;
    e = addFace(e, clip('f2', 3_000), 'after')!;
    valid(e);
    expect(minBand(e)).toBe(7_000);
    expect(maxBand(e, TAKE.ms)).toBe(13_000);
    expect(bandMs(resizeBand(e, 'out', 0, TAKE.ms))).toBe(7_000);
    const long = resizeBand(e, 'out', 60_000, TAKE.ms);
    expect(bandMs(long)).toBe(13_000);
    expect(valid(long).durationMs).toBe(20_000);
  });

  it('follows a new take, keeping its length where it fits', () => {
    const e = moveBand(newEdit(TAKE)!, 30_000, TAKE.ms);
    expect(useTake(e, { id: 'take-b', ms: 12_000, sound: false }).game).toMatchObject({ media: 'take-b', inMs: 2_000, outMs: 12_000, volume: 0 });
    expect(useTake(e, { id: 'take-c', ms: 7_000, sound: true }).game).toMatchObject({ media: 'take-c', inMs: 0, outMs: 7_000 });
  });
});

describe('face clips', () => {
  it('go before or after the band, end to end, and are trimmed to the room left', () => {
    let e = newEdit(TAKE)!;
    e = valid(addFace(e, clip('f1', 6_000), 'before'));
    expect(e.face[0]).toMatchObject({ media: 'f1', atMs: 0, inMs: 0, outMs: 6_000, mirror: true });
    expect(e.game.atMs).toBe(6_000);
    expect(faceRoom(e)).toBe(4_000);
    e = valid(addFace(e, clip('f2', 9_000), 'after'));
    expect(span(e.face[1]!)).toBe(4_000);
    expect(e.durationMs).toBe(20_000);
    expect(addFace(e, clip('f3', 2_000), 'after')).toBeNull();
  });

  it('never take more than half: a 6 s band leaves 6 s of face at most', () => {
    const e = resizeBand(newEdit(TAKE)!, 'out', 8_000, TAKE.ms); // 6 s
    const withFace = valid(addFace(e, clip('f1', 10_000), 'before'));
    expect(span(withFace.face[0]!)).toBe(6_000);
    expect(withFace.durationMs).toBe(12_000);
  });

  it('stop at 4 pieces and refuse a sliver', () => {
    let e = resizeBand(newEdit(TAKE)!, 'out', 30_000, TAKE.ms); // a 20 s band: no room for faces
    expect(addFace(e, clip('f', 2_000), 'before')).toBeNull();
    e = setLayout(e, 'bubble');
    for (let i = 0; i < 4; i++) e = valid(addFace(e, clip(`f${i}`, 1_000), { atMs: i * 3_000 }));
    expect(addFace(e, clip('f9', 1_000), { atMs: 15_000 })).toBeNull();
  });

  it('flip sides, trim inside their clip and go away', () => {
    let e = addFace(addFace(newEdit(TAKE)!, clip('f1', 3_000), 'before')!, clip('f2', 2_000), 'before')!;
    expect(e.face.map((f) => f.media)).toEqual(['f1', 'f2']);
    e = valid(flipFace(e, 0));
    expect(e.face.map((f) => [f.media, f.atMs])).toEqual([['f2', 0], ['f1', 12_000]]);
    const trimmed = valid(trimFace(e, 1, 500, 2_500, 3_000));
    expect(trimmed.face[1]).toMatchObject({ inMs: 500, outMs: 2_500 });
    expect(valid(trimFace(e, 1, 2_900, 2_950, 3_000)).face[1]).toMatchObject({ inMs: 2_500, outMs: 3_000 });
    expect(valid(removeFace(e, 0)).face.map((f) => f.media)).toEqual(['f1']);
    expect(valid(dropMedia(e, 'f1')).game.atMs).toBe(2_000);
  });

  it('in the bubble sit inside the band, in order, and slide only up to their neighbours', () => {
    let e = setLayout(newEdit(TAKE)!, 'bubble');
    expect(e.bubble).toEqual({ corner: 'top-right' });
    e = valid(addFace(e, clip('f1', 3_000), { atMs: 1_000 }));
    e = valid(addFace(e, clip('f2', 3_000), { atMs: 2_000 })); // the playhead is inside f1: it goes after it
    expect(e.face.map((f) => [f.atMs, span(f)])).toEqual([[1_000, 3_000], [4_000, 3_000]]);
    expect(valid(moveBubbleFace(e, 0, 9_000)).face[0]!.atMs).toBe(1_000);
    expect(valid(moveBubbleFace(e, 1, 9_000)).face[1]!.atMs).toBe(7_000);
    expect(valid(moveBubbleFace(e, 0, -400)).face[0]!.atMs).toBe(0);
    expect(minBand(e)).toBe(7_000);
    expect(bandMs(resizeBand(e, 'out', 3_000, TAKE.ms))).toBe(7_000);
  });

  it('keep their clips when the layout switches, trimmed to fit', () => {
    let e = addFace(addFace(newEdit(TAKE)!, clip('f1', 4_000), 'before')!, clip('f2', 4_000), 'after')!;
    const bubble = valid(setLayout(e, 'bubble'));
    expect(bubble.face.map((f) => [f.media, f.atMs])).toEqual([['f1', 0], ['f2', 4_000]]);
    expect(bubble.durationMs).toBe(10_000);
    const back = valid(setLayout(bubble, 'before-after'));
    expect(back.face.map((f) => f.atMs < back.game.atMs)).toEqual([true, false]);
    e = setLayout(resizeBand(newEdit(TAKE)!, 'out', 30_000, TAKE.ms), 'bubble'); // 20 s band
    e = addFace(addFace(e, clip('a', 8_000), { atMs: 0 })!, clip('b', 8_000), { atMs: 8_000 })!;
    expect(valid(setLayout(e, 'before-after')).durationMs).toBeLessThanOrEqual(L.totalMaxMs);
  });

  it('the bubble goes to the nearest corner', () => {
    expect([nearestCorner(0.1, 0.1), nearestCorner(0.9, 0.2), nearestCorner(0.2, 0.8), nearestCorner(0.7, 0.9)]).toEqual(['top-left', 'top-right', 'bottom-left', 'bottom-right']);
    const e = setLayout(newEdit(TAKE)!, 'bubble');
    expect(setCorner(e, 'bottom-left').bubble).toEqual({ corner: 'bottom-left' });
    expect(setCorner(newEdit(TAKE)!, 'bottom-left').bubble).toBeNull();
  });

  it('say which piece shows when', () => {
    const e = addFace(newEdit(TAKE)!, clip('f1', 3_000), 'before')!;
    expect(pieceAt(e, 1_000)).toMatchObject({ screen: 'face', face: { media: 'f1' } });
    expect(pieceAt(e, 3_000)).toEqual({ screen: 'game', face: null });
    const b = addFace(setLayout(newEdit(TAKE)!, 'bubble'), clip('f1', 3_000), { atMs: 2_000 })!;
    expect(pieceAt(b, 2_500)).toMatchObject({ screen: 'game', face: { media: 'f1' } });
  });
});

describe('sound', () => {
  it('keeps the song from running out, and the start within the track', () => {
    let e = setMusic(newEdit(TAKE)!, 'chill');
    const chill = previewTrack('chill')!;
    expect(maxMusicOffset(e)).toBe(chill.durationMs - 10_000);
    e = valid(setMusicOffset(e, 999_000));
    expect(e.music!.offsetMs).toBe(chill.durationMs - 10_000);
    // A longer preview pulls the song's start back.
    e = valid(resizeBand(e, 'out', 30_000, TAKE.ms));
    expect(e.music!.offsetMs).toBe(chill.durationMs - 20_000);
    expect(setMusic(e, 'not-ours')).toBe(e);
    expect(setMusic(e, null).music).toBeNull();
  });

  it('holds levels between 0 and 1', () => {
    const e = addFace(newEdit(TAKE)!, clip('f1', 2_000), 'before')!;
    expect(setLevel(e, 'music', 3).music!.volume).toBe(1);
    expect(setLevel(e, 'game', -1).game.volume).toBe(0);
    expect(setLevel(e, 'face', 0.333).face[0]!.volume).toBe(0.33);
  });

  it('places the voice-over where it was recorded, inside the preview', () => {
    const e = newEdit(TAKE)!;
    expect(valid(setVoiceOver(e, { id: 'v1', ms: 30_000 }, 4_000)).voiceOver).toMatchObject({ media: 'v1', atMs: 4_000, inMs: 0, outMs: 6_000 });
    expect(setVoiceOver(e, { id: 'v1', ms: 300 }, 0).voiceOver).toBeNull();
    const shorter = valid(resizeBand(setVoiceOver(e, { id: 'v1', ms: 8_000 }, 2_000), 'out', 0, TAKE.ms));
    expect(shorter.voiceOver!.atMs + span(shorter.voiceOver!)).toBeLessThanOrEqual(shorter.durationMs);
  });
});

describe('teens never get a face or a voice', () => {
  it('only an account of 16 and over gets the controls; on its own the studio asks', () => {
    expect(previewAccess({ kind: 'account', id: 'a', band: 'adult' })).toBe('full');
    expect(previewAccess({ kind: 'account', id: 'a', band: 'teen' })).toBe('game-only');
    expect(previewAccess({ kind: 'account', id: 'a', band: null })).toBe('game-only');
    expect(previewAccess({ kind: 'guest' })).toBe('game-only');
    expect(previewAccess({ kind: 'off' })).toBe('ask');
    expect(faceAndVoiceShown('game-only', true)).toBe(false);
    expect(faceAndVoiceShown('ask', false)).toBe(false);
    expect(faceAndVoiceShown('ask', true)).toBe(true);
    expect(bandFor({ kind: 'account', id: 'a', band: 'teen' }, true)).toBe('teen');
    expect(bandFor({ kind: 'off' }, false)).toBeNull();
  });

  it('a teen\'s edit loses every face and voice, and passes as a teen\'s', () => {
    let e = addFace(newEdit(TAKE)!, clip('f1', 3_000), 'before')!;
    e = setVoiceOver(setLayout(e, 'bubble'), { id: 'v1', ms: 5_000 }, 0);
    expect(checkPreviewEdit(e, { band: 'teen' }).ok).toBe(false);
    const teen = withoutFaceAndVoice(e);
    expect(teen).toMatchObject({ face: [], voiceOver: null, layout: 'before-after', bubble: null });
    expect(checkPreviewEdit(teen, { band: 'teen' }).ok).toBe(true);
  });
});

describe('the upload\'s names', () => {
  it('renames local ids to game, face-n and voice, one name per clip', () => {
    let e = addFace(newEdit(TAKE)!, clip('face-x', 2_000), 'before')!;
    e = addFace(e, clip('face-y', 2_000), 'after')!;
    e = setVoiceOver(e, { id: 'voice-z', ms: 3_000 }, 0);
    const { edit, names } = uploadEdit(e);
    expect([...names]).toEqual([['take-a', 'game'], ['face-x', 'face-0'], ['face-y', 'face-1'], ['voice-z', 'voice']]);
    expect(edit.game.media).toBe('game');
    expect(edit.face.map((f) => f.media)).toEqual(['face-0', 'face-1']);
    expect(edit.voiceOver!.media).toBe('voice');
    expect(e.game.media).toBe('take-a');
    expect(normalize(edit)).toEqual(edit);
  });
});
