import { describe, expect, it } from 'vitest';
import { HOLD_MIN_MS, TAP_GAP_MIN_MS, beatFromTaps, gridLag } from './beats';
import { BeatSchema } from './schema';
import { BEAT_TAPS } from './vocabulary';

describe('a recorded beat (beatFromTaps, the reaction recorder’s shape)', () => {
  it('sorts the taps, keeps whole milliseconds, drops a bounce of the thumb and makes a short press a tap', () => {
    const beat = beatFromTaps('b', [{ t: 900.4 }, 100, { t: 130 }, { t: 500, hold: HOLD_MIN_MS - 1 }, { t: 700, hold: 640.6, lane: 1 }, { t: -5 }]);
    expect(beat).toEqual({ id: 'b', taps: [{ t: 100 }, { t: 500 }, { t: 700, lane: 1, hold: 641 }, { t: 900 }] });
    expect(130 - 100).toBeLessThan(TAP_GAP_MIN_MS);
    expect(BeatSchema.safeParse(beat).success).toBe(true);
  });

  it('clamps the lane and caps the taps at the schema’s', () => {
    expect(beatFromTaps('b', [{ t: 10, lane: 7 }]).taps).toEqual([{ t: 10, lane: 2 }]);
    const many = Array.from({ length: BEAT_TAPS.max + 40 }, (_, i) => i * 100);
    expect(beatFromTaps('b', many).taps).toHaveLength(BEAT_TAPS.max);
  });

  it('snaps to a grid keeping the recording’s median lag (a thumb lands after the music, steadily)', () => {
    expect(gridLag([1052, 2047, 3061, 4040], 250)).toBe(50);
    expect(gridLag([990, 2010], 250)).toBe(0);
    const beat = beatFromTaps('b', [{ t: 1052 }, { t: 2047 }, { t: 3061 }, { t: 3302, hold: 480, lane: 1 }], { grid: 250 });
    expect(beat.taps).toEqual([{ t: 1052 }, { t: 2052 }, { t: 3052 }, { t: 3302, lane: 1, hold: 500 }]);
  });
});
