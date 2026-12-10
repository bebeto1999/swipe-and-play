/**
 * Part 5b in the Studio: the game take cut down to the band before it goes (the band moved to match; the whole take
 * when the cut cannot be made or saves nothing), and where the sent preview stands after Publish.
 */
import { describe, expect, it } from 'vitest';
import { checkPreviewEdit } from '@sap/shared/preview';
import { bandInCut, browserCutter, CUT_PAD_MS, cutBitrate, cutPlan, type Cutter } from '@/studio/preview/cut';
import { PREVIEW_POLL_MS, PREVIEW_WAITING_TEXT, previewLine, previewPending, readPreview } from '@/studio/preview/status';
import { buildPreviewUpload } from '@/studio/preview/upload';
import { emptyRecord, type MediaRef, type PreviewRecord, type TakeRef } from '@/studio/preview/keep';
import { newEdit } from '@/studio/preview/timeline';

const ref = (id: string, mime: string, ms: number): MediaRef => ({ id, key: `p/preview/${id}`, mime, ms, bytes: 10, at: 1 });
const takeRef: TakeRef = { ...ref('take-1', 'video/webm;codecs=vp9,opus', 30_000), width: 480, height: 1040, sound: true };
const take = new Blob([new Uint8Array(30_000)], { type: 'video/webm;codecs=vp9,opus' });
const read = async (m: MediaRef) => (m.id === 'take-1' ? take : undefined);

/** A game-only preview of the take, its band moved to 12 s - 20 s. */
function made(): PreviewRecord {
  const edit = newEdit(takeRef)!;
  edit.game = { ...edit.game, inMs: 12_000, outMs: 20_000 };
  edit.durationMs = 8_000;
  return { ...emptyRecord('p'), takes: [takeRef], edit };
}

describe('the cut (part 5b)', () => {
  it('keeps the band and half a second on each side, when that saves enough of the take', () => {
    expect(cutPlan({ inMs: 12_000, outMs: 20_000 }, 30_000)).toEqual({ fromMs: 12_000 - CUT_PAD_MS, toMs: 20_000 + CUT_PAD_MS, takeMs: 30_000 });
    expect(cutPlan({ inMs: 200, outMs: 8_000 }, 30_000)).toEqual({ fromMs: 0, toMs: 8_500, takeMs: 30_000 });
    expect(cutPlan({ inMs: 22_000, outMs: 29_900 }, 30_000)).toEqual({ fromMs: 21_500, toMs: 30_000, takeMs: 30_000 });
    // The cut keeps about the take's rate (a recorder's WebM does not say its length: the take's known one is used).
    expect(cutBitrate(2_360_656, 20_000)).toBe(944_262);
    expect(cutBitrate(500_000, 20_000)).toBe(600_000);
    expect(cutBitrate(6_000_000, 20_000)).toBe(2_400_000);
    expect(cutBitrate(12 * 1024 * 1024, 10_000)).toBe(4_000_000);
    // A take that is nearly all band: nothing worth cutting.
    expect(cutPlan({ inMs: 500, outMs: 9_000 }, 10_000)).toBeNull();
  });

  it('moves the band by where the cut really started, and refuses a cut that misses part of it', () => {
    const game = { media: 'game', inMs: 12_000, outMs: 20_000, atMs: 0, fit: 'cover' as const, volume: 1 };
    expect(bandInCut(game, { startMs: 11_480.4, endMs: 20_510 })).toEqual({ ...game, inMs: 520, outMs: 8_520 });
    expect(bandInCut(game, { startMs: 12_100, endMs: 20_510 })).toBeNull();
    expect(bandInCut(game, { startMs: 11_500, endMs: 19_900 })).toBeNull();
  });

  it('sends the cut take with the band moved into it; the contract still passes', async () => {
    const cutBlob = new Blob([new Uint8Array(9_000)], { type: 'video/webm;codecs=vp8,opus' });
    const asked: Array<{ fromMs: number; toMs: number }> = [];
    const cutter: Cutter = async (_blob, plan) => { asked.push(plan); return { blob: cutBlob, startMs: 11_500, endMs: 20_500 }; };
    const built = await buildPreviewUpload(made(), 'adult', read, cutter);
    if (!built.ok) throw new Error(JSON.stringify(built.problems));
    expect(asked).toEqual([{ fromMs: 11_500, toMs: 20_500, takeMs: 30_000 }]);
    expect(built.upload.files.map((f) => [f.name, f.blob.size])).toEqual([['game', 9_000]]);
    const edit = JSON.parse(built.upload.edit);
    expect([edit.game.inMs, edit.game.outMs]).toEqual([500, 8_500]);
    expect(checkPreviewEdit(edit, { band: 'adult', media: { game: { type: 'video/webm', bytes: 9_000, ms: 9_000 } } }).ok).toBe(true);
  });

  it('keeps the whole take when the cut fails, comes out bigger or starts late', async () => {
    for (const cutter of [
      async () => null,
      async () => { throw new Error('no MediaRecorder'); },
      async () => ({ blob: new Blob([new Uint8Array(40_000)], { type: 'video/webm' }), startMs: 11_500, endMs: 20_500 }),
      async () => ({ blob: new Blob([new Uint8Array(9_000)], { type: 'video/webm' }), startMs: 12_300, endMs: 20_500 }),
    ] as Cutter[]) {
      const built = await buildPreviewUpload(made(), 'adult', read, cutter);
      if (!built.ok) throw new Error(JSON.stringify(built.problems));
      expect(built.upload.files[0]!.blob.size).toBe(30_000);
      expect(JSON.parse(built.upload.edit).game.inMs).toBe(12_000);
    }
    // Outside a browser (these tests), the browser's cutter declines.
    expect(await browserCutter(take, { fromMs: 0, toMs: 1_000, takeMs: 30_000 })).toBeNull();
  });
});

describe('where the preview stands after Publish (part 5b)', () => {
  const answer = (status: number, body: unknown) => async () => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  it('reads GET /api/reviews/<id>/preview with the session', async () => {
    const calls: Array<{ url: string; auth: string | null }> = [];
    const state = await readPreview('r-1', 'tok', { fetch: async (url, init) => { calls.push({ url, auth: new Headers(init?.headers).get('authorization') }); return new Response(JSON.stringify({ preview: { status: 'refused', reason: 'words', video: null } }), { status: 200 }); } });
    expect(state).toEqual({ status: 'refused', reason: 'words' });
    expect(calls).toEqual([{ url: '/api/reviews/r-1/preview', auth: 'Bearer tok' }]);
    expect(await readPreview('r-1', 'tok', { fetch: answer(200, { preview: null }) })).toBeNull();
    expect(await readPreview('r-1', 'tok', { fetch: answer(503, { error: 'unavailable' }) })).toBeNull();
    expect(await readPreview('r-1', 'tok', { fetch: answer(200, { preview: { status: 'shown' } }) })).toBeNull();
  });

  it('says checking, live, or not used and why, calmly; the game never waits', () => {
    expect(previewPending({ status: 'queued', reason: null })).toBe(true);
    expect(previewPending({ status: 'making', reason: null })).toBe(true);
    expect(previewPending({ status: 'ready', reason: null })).toBe(false);
    // Part 5b follow-up: the checks were busy (Workers AI's daily allowance): it waits and is tried again.
    expect(previewPending({ status: 'waiting', reason: null })).toBe(true);
    expect(previewLine({ status: 'waiting', reason: null })).toEqual({ tone: 'warn', text: PREVIEW_WAITING_TEXT });
    expect(PREVIEW_WAITING_TEXT.startsWith('Waiting to be checked.')).toBe(true);
    expect(previewLine({ status: 'error', reason: 'time' }).text).toBe("Your preview couldn't be used: we couldn't check it in time. Your game is live without it.");
    expect(previewLine({ status: 'making', reason: null })).toEqual({ tone: 'warn', text: expect.stringContaining('Checking your preview') });
    expect(previewLine({ status: 'ready', reason: null })).toEqual({ tone: 'ok', text: 'Your preview is live on your game’s card.' });
    expect(previewLine({ status: 'refused', reason: 'picture' })).toEqual({ tone: 'bad', text: "Your preview couldn't be used: something in it did not pass the picture check. Your game is live without it." });
    expect(previewLine({ status: 'error', reason: 'check' }).text).toContain('Your game is live without it.');
    expect(PREVIEW_POLL_MS).toBe(15_000);
  });
});
