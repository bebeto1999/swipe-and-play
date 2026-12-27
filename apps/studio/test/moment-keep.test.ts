/**
 * "Share my run" (Swipe And Play part 6): the game origin's rolling recorder (`@sap/mminer/play/keep-clip`, which has no
 * `@sap/shared`) keeps the numbers of the contract the feed, the upload function and the review job read
 * (`@sap/shared/moments`).
 */
import { describe, expect, it } from 'vitest';
import { CLIP_PROBLEMS, KEEP_SLOW_EVENT, MOMENT_KEEP, MOMENT_KEEP_PICTURES, MOMENT_MEDIA_RULES } from '@sap/shared/moments';
import { KEEP, KEEP_MIN_MS, KEEP_PICTURES, KEEP_SLOW_EVENT as KEEPER_SLOW_EVENT, keepPicture, type KeepProblem } from '@sap/mminer/play/keep-clip';

describe('the rolling recorder and the moments contract', () => {
  it('holds the same window, segment, rate and size', () => {
    expect({ ...KEEP }).toEqual({ ...MOMENT_KEEP });
    expect(KEEP_PICTURES).toEqual(MOMENT_KEEP_PICTURES);
    expect(KEEP_MIN_MS).toBe(MOMENT_MEDIA_RULES.clip.minMs);
    // A clip is at most one segment (and a tick or two): under the clip's longest and its cap at the highest rate.
    expect(KEEP.segmentMs + 500).toBeLessThanOrEqual(MOMENT_MEDIA_RULES.clip.maxMs);
    expect(((KEEP.videoBps + KEEP.audioBps) / 8) * ((KEEP.segmentMs + 1_000) / 1000)).toBeLessThan(MOMENT_MEDIA_RULES.clip.maxBytes);
  });

  it('takes the picture the phone can carry: the best on a strong one, the old light one on a weak one', () => {
    expect(keepPicture({ deviceMemory: 8, hardwareConcurrency: 8 })).toEqual({ fps: 30, maxWidth: 720, videoBps: 1_800_000, segmentMs: 60_000 });
    expect(keepPicture({ deviceMemory: 4, hardwareConcurrency: 8 })).toEqual({ fps: 30, maxWidth: 540, videoBps: 1_200_000, segmentMs: 60_000 });
    expect(keepPicture({ deviceMemory: 2, hardwareConcurrency: 8 })).toEqual({ fps: 24, maxWidth: 360, videoBps: 600_000, segmentMs: 20_000 });
    // No memory said (Safari, Firefox): the cores decide.
    expect(keepPicture({ hardwareConcurrency: 6 })).toBe(KEEP_PICTURES.full);
    expect(keepPicture({ hardwareConcurrency: 4 })).toBe(KEEP_PICTURES.mid);
    expect(keepPicture({ hardwareConcurrency: 2 })).toBe(KEEP_PICTURES.light);
    expect(keepPicture({})).toBe(KEEP_PICTURES.light);
    expect(keepPicture(null)).toBe(KEEP_PICTURES.light);
  });

  it('says the same problems', () => {
    const problems: KeepProblem[] = ['off', 'unsupported', 'no-game', 'tainted', 'short', 'failed', 'slow'];
    expect(problems).toEqual([...CLIP_PROBLEMS]);
    // The adaptive stop's notice (sap:event) is the name the feed listens for.
    expect(KEEPER_SLOW_EVENT).toBe(KEEP_SLOW_EVENT);
  });
});
