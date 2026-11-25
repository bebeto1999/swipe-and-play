import { describe, expect, it } from 'vitest';
import { Demo } from './demo';
import { loadDeck } from './load';
import { record, replay } from './replay';
import { Sim } from './sim';
import { BOOST, SLITHER_SPEED_SHARE, SPEED_PACE } from './stickers';
import { loop, loopJson, snakeThumb } from './test/loops';
import type { SimEvent } from './types';
import { CAPS } from './words';

/**
 * The five proven loops, part 3 (v2.0 step 10c, `e2five0`): the snake arena ("Glow Snake Arena"), played by a scripted
 * thumb (`snakeThumb` in `src/test/loops.ts`: one drag held, moved to the steer a forager would take for the hero). The
 * feel numbers the README's "Decisions of step 10c" records are asserted here on the deck itself.
 */
describe('the snake arena (Glow Snake Arena)', () => {
  const arena = () => loop('glow-snake-arena');

  it('validates with its names, loads for play, wears Glow Coils: a dark followed arena two screens across, the hero ten long', () => {
    const deck = arena();
    expect(deck).toMatchObject({ title: 'Glow Snake Arena', pack: 'glow-coils', id: 'loop-glow-snake-arena' });
    expect(loadDeck(loopJson('glow-snake-arena')).id).toBe('loop-glow-snake-arena');
    const sim = new Sim(deck, { seed: 7 });
    sim.start();
    const snap = sim.snapshot();
    expect(snap.card.kind).toBe('arena');
    expect(snap.arena).toEqual({ w: 720, h: 1280 });
    expect(snap.darkness).toBe('dark');
    expect(sim.hero()?.segs).toBe(10);
    expect(sim.score).toBe(10);
    // It waits for the first touch (the drag that steers it), nothing moving and no bot coming.
    for (let i = 0; i < 60; i += 1) sim.step();
    expect(sim.inspect()).toMatchObject({ waiting: true, cardTime: 0, snakes: 1 });
    expect(sim.hero()?.x).toBe(360);
    sim.input({ kind: 'hdrag', phase: 'start', x: 180, y: 500, dx: 0, total: 0 });
    // The hero's speed: three quarters of the normal pace (135 a second).
    for (let i = 0; i < 60; i += 1) sim.step();
    expect(sim.inspect().waiting).toBe(false);
    expect(Math.hypot(sim.hero()?.vx ?? 0, sim.hero()?.vy ?? 0)).toBeCloseTo(SPEED_PACE.normal * SLITHER_SPEED_SHARE, 6);
  });

  it('the bots come in out of view, eight of them (four and four), forage and grow; the card never holds more than sixty things or eight lights', () => {
    const sim = new Sim(arena(), { seed: 7 });
    sim.start();
    const thumb = snakeThumb();
    let most = 0;
    for (let t = 1; t <= 60 * 20 && sim.state === 'playing'; t += 1) {
      thumb(sim, t, (i) => sim.input(i));
      sim.step();
      const live = sim.bodies.filter((b) => !b.removed);
      most = Math.max(most, live.filter((b) => b.kind === 'slithers' && !b.hero).length);
      expect(live.length).toBeLessThanOrEqual(CAPS.free.onScreen);
      expect(sim.litLights().length).toBeLessThanOrEqual(8);
    }
    expect(most).toBe(8);
    const lengths = sim.bodies.filter((b) => !b.removed && b.kind === 'slithers' && !b.hero).map((b) => b.segs ?? 0);
    expect(Math.max(...lengths)).toBeGreaterThan(10);
  });

  it('steered by a drag it eats and grows (the score is its length); a held boost runs at 1.8 and sheds; it ends when its head meets a body or the wall', () => {
    const { result } = record(arena(), 7, 60 * 90, snakeThumb(60 * 6, 40));
    expect(result.events.some((e) => e.kind === 'verb' && e.does === 'steer')).toBe(true);
    const scores = result.events.filter((e): e is Extract<SimEvent, { kind: 'score' }> => e.kind === 'score').map((e) => e.score);
    expect(Math.max(...scores)).toBeGreaterThan(12);
    // The boost shed a length or more (the score went down while it was held).
    expect(scores.some((s, i) => i > 0 && s < (scores[i - 1] ?? 0))).toBe(true);
    expect(result.events.some((e) => e.kind === 'verb' && e.does === 'dash')).toBe(true);
    expect(result.state).toBe('over');
    expect(result.won).toBe(false);
    expect(result.events).toContainEqual({ kind: 'break', thing: 'snake' });
    expect(result.score).toBe(scores.at(-1));
    expect(BOOST).toBe(1.8);
  });

  it('replays to the tick, bots, berries, breaks and the boost included', () => {
    const deck = arena();
    const first = record(deck, 7, 60 * 30, snakeThumb(60 * 4, 30));
    expect(replay(deck, first.replay).hashes).toEqual(first.result.hashes);
  });

  it('the preview’s thumb steers the snake (a held drag, a forager’s turn) and it eats', () => {
    const preview = record(arena(), 7, 60 * 10, (() => {
      const demo = new Demo(7);
      return (sim, tick, queue) => demo.tick(sim, tick, queue);
    })());
    expect(preview.result.events.some((e) => e.kind === 'verb' && e.does === 'steer')).toBe(true);
    expect(preview.result.events.some((e) => e.kind === 'touch' && e.a === 'snake' && e.b === 'berry')).toBe(true);
  });
});
