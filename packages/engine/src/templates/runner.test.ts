import { describe, expect, it } from 'vitest';
import { hold, run, tap } from '../test/harness';
import { runner } from './runner';

// The runner with synthetic taps and holds. `inspect().nextHazardIn` tells a test how far the
// next crate or hole is (in seconds), so a scripted player can jump at the right moment without
// the test knowing the seeded track.
const track = (pattern: string, extra: Record<string, number | boolean | string> = {}) => ({
  params: { speed: 6, gravity: 1, coins: true, theme: 'day', ...extra },
  levels: [{ pattern, seed: 11 }],
});

/** Plays `seconds` of the game, jumping (and holding when the hazard wants it) just before each hazard. */
function playWell(h: ReturnType<typeof run>, seconds: number) {
  let holdingUntil = -1;
  while (h.t < seconds && !h.over) {
    const s = h.inspect();
    const next = Number(s.nextHazardIn);
    if (s.grounded && next > 0 && next < 0.3) {
      if (s.nextHazardHold) {
        h.input(hold('start'));
        holdingUntil = h.t + 0.45;
      } else h.input(tap());
    }
    if (holdingUntil > 0 && h.t >= holdingUntil) {
      h.input(hold('end', 450));
      holdingUntil = -1;
    }
    h.frames(1);
  }
}

describe('runner template', () => {
  it('runs 600 frames in play and in preview without throwing, and the preview loops', () => {
    for (const mode of ['play', 'preview'] as const) {
      const h = run(runner, mode);
      expect(() => h.frames(600)).not.toThrow();
      if (mode === 'preview') expect(h.over).toBe(false);
    }
  });

  it('scores distance from the start and crashes into the first crate when nobody jumps', () => {
    const h = run(runner, 'play', { overrides: track('flat') });
    h.frames(600);
    expect(h.scores.length).toBeGreaterThan(0);
    expect(h.over).toBe(true);
    expect(h.inspect().ending).toBe('crash');
    expect(h.overs[0]).toBeGreaterThan(10);
    // The first hazard is well over a second away so a player has time to see it coming.
    expect(h.t).toBeGreaterThan(1.5);
  });

  it('survives the flat track when the player taps before each crate', () => {
    const h = run(runner, 'play', { overrides: track('flat') });
    playWell(h, 12);
    expect(h.over).toBe(false);
    expect(h.score).toBeGreaterThan(100);
  });

  it('falls into a hole on the gaps track without a jump and clears them with jumps and holds', () => {
    const fallen = run(runner, 'play', { overrides: track('gaps') });
    fallen.frames(900);
    expect(fallen.over).toBe(true);
    expect(['fall', 'crash']).toContain(fallen.inspect().ending);

    const h = run(runner, 'play', { overrides: track('gaps') });
    playWell(h, 12);
    expect(h.over).toBe(false);
  });

  it('runs the hills with crates on the slopes and finishes after the last level', () => {
    const h = run(runner, 'play', { overrides: { ...track('hills'), levels: [{ pattern: 'hills', seed: 2, speed: 2 }, { pattern: 'flat', seed: 3, speed: 2 }] } });
    // 30 s / 2 + 20 s / 2 = 25 s of track.
    playWell(h, 30);
    expect(h.over).toBe(true);
    expect(h.inspect().ending).toBe('won');
  });

  it('jumps higher on a hold than on a tap', () => {
    const peak = (useHold: boolean) => {
      const h = run(runner, 'play', { overrides: track('flat', { coins: false }) });
      h.frames(10);
      h.input(useHold ? hold('start') : tap());
      let best = 0;
      for (let i = 0; i < 60; i += 1) {
        h.frames(1);
        best = Math.max(best, Number(h.inspect().height));
      }
      return best;
    };
    expect(peak(true)).toBeGreaterThan(peak(false) * 1.4);
  });

  it('speeds up with the level speed and through the level', () => {
    const slow = run(runner, 'play', { overrides: { ...track('flat'), levels: [{ pattern: 'flat', seed: 1, speed: 0.5 }] } });
    const fast = run(runner, 'play', { overrides: { ...track('flat'), levels: [{ pattern: 'flat', seed: 1, speed: 2 }] } });
    slow.frames(1);
    fast.frames(1);
    expect(Number(fast.inspect().speed)).toBeGreaterThan(Number(slow.inspect().speed) * 3.5);
    const start = Number(slow.inspect().speed);
    playWell(slow, 20);
    expect(Number(slow.inspect().speed)).toBeGreaterThan(start * 1.1);
  });

  it('draws every theme with the slot pictures when they load', async () => {
    const img = { width: 96, height: 96 } as HTMLImageElement;
    for (const theme of ['day', 'dusk', 'night']) {
      const h = run(runner, 'preview', { overrides: track('flat', { theme }), images: { runner: img, obstacle: img, coin: img, ground: img } });
      await Promise.resolve();
      expect(() => h.frames(200)).not.toThrow();
    }
  });

  it('asks for its sounds (step 19): jump on take-off (not in the air), pickup for coins, crash at the end', () => {
    const h = run(runner, 'play', { overrides: track('flat') });
    h.frames(2);
    h.input(tap());
    h.input(tap());
    expect(h.sounds).toEqual(['jump']);
    const played = run(runner, 'play', { overrides: track('flat') });
    playWell(played, 12);
    expect(played.sounds.filter((s) => s === 'jump').length).toBeGreaterThan(3);
    expect(played.sounds).toContain('pickup');
    expect(played.sounds).not.toContain('crash');
    const crashed = run(runner, 'play', { overrides: track('flat') });
    crashed.frames(600);
    expect(crashed.sounds.at(-1)).toBe('crash');
  });

  it('takes a rewarded continue after a crash (step 34): an extra life where it ended, score kept, through the crate, until the next one', () => {
    expect(runner.rewards).toEqual(['continue']);
    const h = run(runner, 'play', { overrides: track('flat') });
    expect(h.instance.rewards?.(), 'nothing to continue mid-run').toEqual([]);
    h.frames(600);
    expect(h.over).toBe(true);
    expect(h.inspect().ending).toBe('crash');
    expect(h.instance.rewards?.()).toEqual(['continue']);
    const score = h.score;
    const t = h.t;
    expect(h.reward('continue')).toBe(true);
    expect(h.inspect()).toMatchObject({ ending: 'none', continues: 1, grounded: true });
    expect(Number(h.inspect().shield)).toBeGreaterThan(0);
    // It passes through the crate it hit (the shield), keeps its score and clock, and runs on.
    h.frames(30);
    expect(h.over).toBe(false);
    expect(h.score).toBeGreaterThanOrEqual(score);
    expect(h.t).toBeGreaterThan(t);
    // Nobody jumps: the next crate ends it again, a second game over.
    h.frames(1200);
    expect(h.over).toBe(true);
    expect(h.overs).toHaveLength(2);
    expect(h.inspect().continues).toBe(1);
  });

  it('continues out of a hole onto the ground past it (step 34), and refuses after a finish', () => {
    const fallen = run(runner, 'play', { overrides: track('gaps') });
    fallen.frames(900);
    expect(fallen.over).toBe(true);
    expect(fallen.reward('continue')).toBe(true);
    expect(fallen.inspect().ending).toBe('none');
    fallen.frames(5);
    expect(fallen.over).toBe(false);
    expect(fallen.inspect().grounded).toBe(true);

    const won = run(runner, 'play', { overrides: { ...track('hills'), levels: [{ pattern: 'flat', seed: 3, speed: 2 }] } });
    playWell(won, 20);
    expect(won.inspect().ending).toBe('won');
    expect(won.instance.rewards?.()).toEqual([]);
    expect(won.reward('continue')).toBe(false);
    expect(won.over).toBe(true);
  });

  it('tiles a ground strip at its own aspect (step 19): a 720x160 library strip repeats every 720 px, not every 160', async () => {
    const strip = { width: 720, height: 160 } as HTMLImageElement;
    const calls: Array<{ name: string; args: unknown[] }> = [];
    const h = run(runner, 'preview', { overrides: track('flat'), images: { ground: strip }, calls });
    await Promise.resolve();
    h.frames(2);
    const slices = calls.filter((c) => c.name === 'drawImage' && c.args[0] === strip && c.args.length === 9);
    expect(slices.length).toBeGreaterThan(10);
    // Each 16 px column takes 16 px of the strip (720 px of picture over 720 px of track) at the full 160 px height.
    for (const { args } of slices) {
      expect(Number(args[3])).toBeLessThanOrEqual(16 + 1e-9);
      expect(args[4]).toBe(160);
      expect(args[8]).toBe(160);
    }
    expect(slices.some(({ args }) => Number(args[3]) > 15.9)).toBe(true);
  });
});
