import { describe, expect, it } from 'vitest';
import { run, tap } from '../test/harness';
import { LEAD_IN, tapTiming } from './tap-timing';

// Tap Timing with synthetic taps: one level on the steady pattern so every note lands at
// LEAD_IN + k * (60 / bpm) and the test knows when to tap.
const steady = (extra: Record<string, number | boolean | string> = {}) => ({
  params: { bpm: 120, 'hit-window': 120, lives: 3, mirror: false, beat: 'pulse', ...extra },
  levels: [{ pattern: 'steady', seed: 7 }],
});

describe('tap-timing template', () => {
  it('runs 600 frames in play and in preview without throwing, and a preview loops', () => {
    for (const mode of ['play', 'preview'] as const) {
      const h = run(tapTiming, mode);
      expect(() => h.frames(600)).not.toThrow();
      if (mode === 'preview') {
        expect(h.over).toBe(false);
        // The demo player taps along: the preview scores on its own.
        expect(h.scores.length).toBeGreaterThan(0);
      }
    }
  });

  it('scores on taps that land on the beat, with a streak multiplier', () => {
    const h = run(tapTiming, 'play', { overrides: steady() });
    const period = 60 / 120;
    const dt = 1 / 60;
    let tapped = -1;
    for (let frame = 0; frame < 600 && !h.over; frame += 1) {
      h.frames(1);
      const k = Math.round((h.t - LEAD_IN) / period);
      if (k >= 0 && k !== tapped && Math.abs(h.t - LEAD_IN - k * period) < dt / 2 + 1e-9) {
        tapped = k;
        h.input(tap());
      }
    }
    expect(h.over).toBe(false);
    expect(h.inspect().lives).toBe(3);
    expect(h.scores.length).toBeGreaterThanOrEqual(15);
    // Perfect hits are worth 15, and from the fifth hit on the multiplier doubles them.
    expect(h.scores[0]).toBe(15);
    expect(h.scores[5]! - h.scores[4]!).toBe(30);
    expect(h.inspect().streak).toBe(h.scores.length);
  });

  it('loses a life on a stray tap or a passed note and ends when the lives are gone', () => {
    const h = run(tapTiming, 'play', { overrides: steady() });
    h.frames(6);
    h.input(tap());
    expect(h.inspect().lives).toBe(2);
    // No more taps: notes pass by and each costs a life.
    h.frames(600);
    expect(h.over).toBe(true);
    expect(h.overs).toEqual([0]);
    expect(h.inspect().ending).toBe('lost');
    expect(h.t).toBeLessThan(LEAD_IN + 3 * (60 / 120));
  });

  it('clears the game when every level is survived', () => {
    const h = run(tapTiming, 'play', { overrides: { ...steady({ bpm: 180, lives: 5 }), levels: [{ pattern: 'steady', seed: 1, speed: 2 }] } });
    // 20 s pattern at speed 2 = 10 s; a perfect player taps every note.
    const period = 60 / 180 / 2;
    let tapped = -1;
    while (!h.over && h.t < 12) {
      h.frames(1);
      const k = Math.round((h.t - LEAD_IN) / period);
      if (k >= 0 && k !== tapped && Math.abs(h.t - LEAD_IN - k * period) < 1 / 120 + 1e-9) {
        tapped = k;
        h.input(tap());
      }
    }
    expect(h.over).toBe(true);
    expect(h.inspect().ending).toBe('won');
    expect(h.overs[0]).toBeGreaterThan(0);
  });

  it('plays a syncopated bar with rests and an accelerating level that tightens the beat', () => {
    const h = run(tapTiming, 'play', {
      overrides: { params: { bpm: 100, 'hit-window': 120, lives: 5, mirror: true, beat: 'ring' }, levels: [{ pattern: 'accelerating', seed: 3 }, { pattern: 'syncopated', seed: 4 }] },
    });
    h.frames(30);
    const early = Number(h.inspect().period);
    h.until(20);
    const late = Number(h.inspect().period);
    expect(late).toBeLessThan(early);
    const bounce = run(tapTiming, 'preview', { overrides: { params: { beat: 'bounce' }, levels: [{ pattern: 'syncopated', seed: 9 }] } });
    expect(() => bounce.frames(300)).not.toThrow();
  });

  it('draws with the slot pictures when they load', async () => {
    const img = { width: 128, height: 128 } as HTMLImageElement;
    const h = run(tapTiming, 'play', { images: { hero: img, target: img, backdrop: img } });
    await Promise.resolve();
    expect(() => h.frames(120)).not.toThrow();
  });

  it('asks for its sounds (step 19): hit on a hit, miss on a stray tap and on a passed note', () => {
    const h = run(tapTiming, 'play', { overrides: steady() });
    h.frames(6);
    h.input(tap());
    expect(h.sounds).toEqual(['miss']);
    while (h.t < LEAD_IN - 1 / 120) h.frames(1);
    h.frames(1);
    h.input(tap());
    expect(h.sounds).toEqual(['miss', 'hit']);
    h.frames(600);
    expect(h.sounds.slice(2).every((s) => s === 'miss')).toBe(true);
    expect(h.sounds.length).toBe(4);
  });
});
