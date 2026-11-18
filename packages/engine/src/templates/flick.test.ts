import { describe, expect, it } from 'vitest';
import { drag, run } from '../test/harness';
import { METER_PERIOD, angleFor, dragFor, flick, launchSpeed, meterAt, solveAngle } from './flick';

// Flick with synthetic drags. The meter is deterministic (0 to 1 over the first 0.6 s of a
// press), so a test can release at a known power; solveAngle gives the angle that drops the
// puck on a goal, and dragFor turns it into the horizontal drag that aims there.
type Level = { pattern: string; seed: number; speed?: number };
const open = (extra: Record<string, number | boolean | string> = {}, levels: Level[] = [{ pattern: 'open', seed: 5 }]) => ({
  params: { friction: 0.05, power: 3, walls: 0, 'tilt-assist': false, table: 'felt', ...extra },
  levels,
});

const SIZE = { w: 360, h: 640 };

/** Drags to aim at the first goal, holds until the meter reads `meter`, lets go. */
function shootAtGoal(h: ReturnType<typeof run>, meter = 0.8) {
  const s = h.inspect();
  const from = { x: Number(s.launchX), y: Number(s.launchY) };
  const to = { x: Number(s.targetX), y: Number(s.targetY) + 6 };
  const angle = solveAngle(launchSpeed(3, meter, SIZE.h), from, to);
  if (angle === null) throw new Error('no angle reaches the goal');
  const total = dragFor(angle, SIZE.w);
  h.input(drag('start', 0));
  h.frames(Math.round((METER_PERIOD / 2) * meter * 60));
  h.input(drag('move', total));
  h.input(drag('end', total));
}

describe('flick template', () => {
  it('runs 600 frames in play and in preview without throwing, and the preview shoots on its own', () => {
    for (const mode of ['play', 'preview'] as const) {
      const h = run(flick, mode);
      expect(() => h.frames(600)).not.toThrow();
      if (mode === 'preview') {
        expect(h.over).toBe(false);
        const after = run(flick, 'preview');
        after.frames(50);
        expect(['aiming', 'flying', 'settling']).toContain(after.inspect().phase);
      }
    }
  });

  it('maps a drag to an angle, a press to a meter value, and solves a reachable arc', () => {
    expect(angleFor(0, 360)).toBe(0);
    expect(angleFor(1000, 360)).toBeCloseTo((75 * Math.PI) / 180);
    expect(angleFor(-1000, 360)).toBeCloseTo((-75 * Math.PI) / 180);
    expect(dragFor(angleFor(60, 360), 360)).toBeCloseTo(60);
    expect(meterAt(0)).toBe(0);
    expect(meterAt(METER_PERIOD / 2)).toBeCloseTo(1);
    expect(meterAt(METER_PERIOD)).toBeCloseTo(0);
    expect(solveAngle(launchSpeed(3, 1, 640), { x: 180, y: 600 }, { x: 180, y: 300 })).toBeCloseTo(0, 1);
    expect(solveAngle(100, { x: 180, y: 600 }, { x: 180, y: 100 })).toBeNull();
  });

  it('launches on release, scores a goal from a solved shot and banks the shots left', () => {
    const h = run(flick, 'play', { overrides: open() });
    h.frames(5);
    expect(h.inspect()).toMatchObject({ shots: 3, targetsLeft: 1, phase: 'ready' });
    shootAtGoal(h);
    expect(h.inspect().phase).toBe('flying');
    expect(h.inspect().shots).toBe(2);
    h.frames(240);
    expect(h.scores[0]).toBe(10);
    // The level is cleared: the two unused shots are banked as 5 points each.
    expect(h.score).toBe(20);
    expect(h.over).toBe(true);
    expect(h.inspect().ending).toBe('won');
  });

  it('ends when the shots run out with goals left, and when the shot clock does', () => {
    const h = run(flick, 'play', { overrides: open() });
    // Three weak shots straight up (meter near 0) never reach the goal.
    for (let shot = 0; shot < 3; shot += 1) {
      h.input(drag('start', 0));
      h.frames(1);
      h.input(drag('end', 0));
      expect(h.inspect().phase).toBe('flying');
      let guard = 0;
      while (!h.over && h.inspect().phase !== 'ready' && guard < 600) {
        h.frames(1);
        guard += 1;
      }
    }
    expect(h.over).toBe(true);
    expect(h.inspect().ending).toBe('lost-shots');
    expect(h.overs).toEqual([0]);

    const idle = run(flick, 'play', { overrides: open({}, [{ pattern: 'open', seed: 5, speed: 2 }]) });
    idle.frames(600);
    expect(idle.over).toBe(true);
    expect(idle.inspect().ending).toBe('lost-time');
  });

  it('lays out corridors and mazes with walls and more goals, on every table', () => {
    for (const table of ['felt', 'ice', 'sand']) {
      const h = run(flick, 'preview', { overrides: open({ table, walls: 3, 'tilt-assist': true }, [{ pattern: 'corridor', seed: 2 }, { pattern: 'maze', seed: 3 }]) });
      h.frames(2);
      expect(h.inspect()).toMatchObject({ targetsLeft: 2, shots: 4 });
      expect(Number(h.inspect().walls)).toBeGreaterThanOrEqual(2);
      h.input({ kind: 'tilt', x: 0.5, y: 0 });
      expect(() => h.frames(400)).not.toThrow();
    }
    const maze = run(flick, 'play', { overrides: open({ walls: 6 }, [{ pattern: 'maze', seed: 8 }]) });
    maze.frames(1);
    expect(maze.inspect()).toMatchObject({ targetsLeft: 3, shots: 5 });
    expect(Number(maze.inspect().walls)).toBeGreaterThanOrEqual(3);
  });

  it('draws with the slot pictures when they load', async () => {
    const img = { width: 128, height: 128 } as HTMLImageElement;
    const h = run(flick, 'preview', { images: { puck: img, goal: img, wall: img } });
    await Promise.resolve();
    expect(() => h.frames(200)).not.toThrow();
  });

  it('asks for its sounds (step 19): launch on the flick, score per goal, miss when a shot scores nothing', () => {
    const h = run(flick, 'play', { overrides: open() });
    h.frames(5);
    h.input(drag('start', 0));
    h.frames(1);
    h.input(drag('end', 0));
    expect(h.sounds).toEqual(['launch']);
    let guard = 0;
    while (h.inspect().phase !== 'ready' && guard < 600) {
      h.frames(1);
      guard += 1;
    }
    expect(h.sounds.at(-1)).toBe('miss');
    const scored = run(flick, 'play', { overrides: open() });
    scored.frames(5);
    shootAtGoal(scored);
    scored.frames(240);
    expect(scored.sounds[0]).toBe('launch');
    expect(scored.sounds).toContain('score');
    expect(scored.sounds).not.toContain('miss');
  });

  it('lays an upright wall picture along a lying wall (step 19): turned a quarter, not squashed', async () => {
    const tile = { width: 64, height: 256 } as HTMLImageElement;
    const calls: Array<{ name: string; args: unknown[] }> = [];
    const h = run(flick, 'preview', { overrides: open({}, [{ pattern: 'maze', seed: 3 }]), images: { wall: tile }, calls });
    await Promise.resolve();
    h.frames(1);
    const walls = calls.filter((c) => c.name === 'drawImage' && c.args[0] === tile);
    expect(walls.length).toBeGreaterThanOrEqual(3);
    expect(calls.some((c) => c.name === 'rotate' && c.args[0] === Math.PI / 2)).toBe(true);
    // The maze's bars lie flat (wider than tall): drawn turned, the picture's long side along the bar.
    const turned = walls.filter(({ args }) => Number(args[4]) > Number(args[3]));
    expect(turned.length).toBeGreaterThanOrEqual(3);
  });
});
