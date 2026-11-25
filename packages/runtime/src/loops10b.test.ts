import { describe, expect, it } from 'vitest';
import { loadDeck } from './load';
import { record, replay } from './replay';
import { Sim } from './sim';
import { VERB_RULES } from './stickers';
import { Demo } from './demo';
import { checked } from './test/decks';
import { driverThumb, loop, loopJson, slingThumb } from './test/loops';
import type { SimEvent } from './types';

/**
 * The five proven loops, part 2 (v2.0 step 10b, `e2five0`): the hill driver ("Hilltop Buggy") and the slingshot wrecker
 * ("Owlet Sling"), played by scripted thumbs (`driverThumb`, `slingThumb` in `src/test/loops.ts`). The feel numbers the
 * owner's ten-second check judges are the ones asserted here.
 */
const one = (name: 'owlet-sling', card: string) => {
  const json = loopJson(name) as { cards: Array<{ id: string }> };
  return checked({ ...json, cards: [json.cards.find((c) => c.id === card)] });
};

describe('the hill driver (Hilltop Buggy)', () => {
  const buggy = () => loop('hilltop-buggy');
  const metres = (sim: Sim) => Number(sim.inspect()['count:distance']);

  it('validates with its names, loads for play, wears Buggy Hills, and opens in the garage: paint, wheels, hat, Drive!', () => {
    const deck = buggy();
    expect(deck).toMatchObject({ title: 'Hilltop Buggy', pack: 'buggy-hills', id: 'loop-hilltop-buggy' });
    expect(loadDeck(loopJson('hilltop-buggy')).id).toBe('loop-hilltop-buggy');
    const sim = new Sim(deck);
    sim.start();
    sim.step();
    const dress = sim.snapshot().dress;
    expect(dress?.rows?.map((r) => r.label)).toEqual(['Paint', 'Wheels', 'Hat']);
    expect(dress?.confirm?.text).toBe('Drive!');
  });

  it('the twist: the style picked in the garage is the buggy’s on the hill', () => {
    const sim = new Sim(buggy());
    sim.start();
    const thumb = driverThumb(1);
    for (let t = 1; t <= 120; t += 1) {
      thumb(sim, t, (i) => sim.input(i));
      sim.step();
    }
    expect(sim.inspect().card).toBe('drive');
    expect(sim.snapshot().looks?.buggy?.art).toBe('pack:hero-cherry');
    expect(sim.snapshot().looks?.wheel?.art).toBe('pack:prop-5');
  });

  it('waits for the pedal; the gas takes it to its top speed on the flat start; fuel drains a second a second; metres count', () => {
    const sim = new Sim(buggy());
    sim.start();
    let t = 0;
    while (sim.inspect().card !== 'drive' && t < 200) {
      t += 1;
      const box = sim.snapshot().dress?.confirm?.box;
      if (box && t % 10 === 0) sim.input({ kind: 'tap', x: box.x + box.w / 2, y: box.y + box.h / 2 });
      sim.step();
    }
    for (let i = 0; i < 60; i += 1) sim.step();
    expect(sim.inspect()).toMatchObject({ waiting: true, cardTime: 0 });
    sim.input({ kind: 'hold', phase: 'start', x: 270, y: 480, ms: 0 });
    for (let i = 0; i < 61; i += 1) sim.step();
    expect(sim.hero()!.vx).toBeGreaterThan(VERB_RULES.drive.speed - 20);
    expect(Number(sim.inspect()['count:fuel'])).toBe(11);
    expect(metres(sim)).toBe(Math.floor((sim.hero()!.x - 160) / 20));
    expect(sim.score).toBe(metres(sim));
  });

  it('gas alone, no hand in the air, lands on the roof: the driver’s head meets the hills and the run is over, its metres the score', () => {
    const { result } = record(buggy(), 3, 60 * 60, (sim, tick, queue) => {
      const s = sim.inspect();
      if (s.cardKind === 'dress') {
        const box = sim.snapshot().dress?.confirm?.box;
        if (box && tick % 10 === 0) queue({ kind: 'tap', x: box.x + box.w / 2, y: box.y + box.h / 2 });
      } else if (s.waiting) queue({ kind: 'hold', phase: 'start', x: 270, y: 480, ms: 0 });
    });
    expect(result.state).toBe('over');
    expect(result.won).toBe(false);
    const touches = result.events.filter((e): e is Extract<SimEvent, { kind: 'touch' }> => e.kind === 'touch' && e.a === 'driver');
    expect(touches.at(-1)?.b).toMatch(/^hills-/);
    expect(result.score).toBeGreaterThan(100);
    expect(result.events.at(-1)).toMatchObject({ kind: 'over', won: false });
  });

  it('a steady hand in the air drives on past the last can of the lap and runs dry: the tank, not a flip, ends it', () => {
    const { result } = record(buggy(), 3, 60 * 120, driverThumb(0));
    expect(result.state).toBe('over');
    const fuel = result.events.filter((e): e is Extract<SimEvent, { kind: 'count' }> => e.kind === 'count' && e.id === 'fuel');
    expect(fuel.at(-1)?.value).toBe(0);
    // Every can on the lap picked up (each fills the tank to 12) and the lap's 864 metres driven.
    expect(fuel.filter((e) => e.value === 12).length).toBeGreaterThanOrEqual(6);
    expect(result.score).toBeGreaterThan(860);
    expect(result.events.some((e) => e.kind === 'touch' && e.a === 'driver' && /^hills-/.test(e.b))).toBe(false);
  });

  it('replays to the tick', () => {
    const deck = buggy();
    const first = record(deck, 3, 60 * 20, driverThumb(2));
    expect(replay(deck, first.replay).hashes).toEqual(first.result.hashes);
  });
});

describe('the slingshot wrecker (Owlet Sling)', () => {
  const sling = () => loop('owlet-sling');

  it('validates with its names, loads for play, wears Owlet Keep: three keeps of three, four and five shots, the owlet in its sling', () => {
    const deck = sling();
    expect(deck).toMatchObject({ title: 'Owlet Sling', pack: 'owlet-keep', id: 'loop-owlet-sling' });
    expect(loadDeck(loopJson('owlet-sling')).id).toBe('loop-owlet-sling');
    expect(deck.cards.map((c) => (c.kind === 'aim' ? c.shots : 0))).toEqual([3, 4, 5]);
    const sim = new Sim(deck);
    sim.start();
    for (let i = 0; i < 120; i += 1) sim.step();
    const owlet = sim.hero()!;
    expect(owlet.y).toBe(owlet.homeY);
    expect(sim.snapshot().sling?.shot).not.toBeNull();
    // The stacks stand still until hit.
    const spots = () => sim.bodies.filter((b) => !b.removed && b.thing !== 'owlet' && b.invMass > 0).map((b) => [b.x, b.y]);
    const before = spots();
    for (let i = 0; i < 300; i += 1) sim.step();
    expect(spots()).toEqual(before);
  });

  it('one good pull clears the gate: blocks break, both goblins pop, the score counts them, the next keep comes', () => {
    const { result } = record(sling(), 5, 60 * 6, slingThumb([{ x: -100, y: 20 }]));
    const next = result.events.findIndex((e) => e.kind === 'card' && e.id === 'swing');
    expect(next).toBeGreaterThan(0);
    const breaks = result.events.slice(0, next).filter((e): e is Extract<SimEvent, { kind: 'break' }> => e.kind === 'break');
    expect(breaks.filter((e) => e.thing === 'goblin')).toHaveLength(2);
    expect(breaks.length).toBeGreaterThan(2);
    const points: Record<string, number> = { goblin: 10, plank: 1, ice: 1, stone: 2 };
    const scoreThen = result.events.slice(0, next).filter((e): e is Extract<SimEvent, { kind: 'score' }> => e.kind === 'score').at(-1)?.score;
    expect(scoreThen).toBe(breaks.reduce((n, e) => n + (points[e.thing] ?? 0), 0));
    expect(result.events.filter((e): e is Extract<SimEvent, { kind: 'card' }> => e.kind === 'card').map((e) => e.id)).toEqual(['gate', 'swing']);
  });

  it('the twist: on the swing a shot through the rope cuts it, and the barrel falls on the goblin', () => {
    const { result } = record(one('owlet-sling', 'swing'), 5, 60 * 5, slingThumb([{ x: -70, y: 120 }]));
    const cut = result.events.findIndex((e) => e.kind === 'cut');
    expect(result.events[cut]).toEqual({ kind: 'cut', a: 'hook', b: 'barrel' });
    expect(result.events.slice(cut).some((e) => e.kind === 'break' && e.thing === 'goblin')).toBe(true);
  });

  it('the owlet rolls on after it lands (the owner’s 2026-11-24 word), and every shot missed loses the keep and the game', () => {
    const sim = new Sim(one('owlet-sling', 'gate'), { seed: 5 });
    sim.start();
    const thumb = slingThumb([{ x: -40, y: 0 }]);
    let landed = -1;
    let rolling = 0;
    for (let t = 1; t <= 60 * 30 && sim.state === 'playing'; t += 1) {
      thumb(sim, t, (i) => sim.input(i));
      sim.step();
      const owlet = sim.hero()!;
      if (sim.inspect().inFlight && owlet.grounded && landed < 0) landed = t;
      if (landed > 0 && t > landed && t <= landed + 20 && owlet.vx > 40) rolling += 1;
    }
    expect(landed).toBeGreaterThan(0);
    expect(rolling).toBe(20);
    expect(sim.state).toBe('over');
    expect(sim.won).toBe(false);
    expect(sim.inspect().shots).toBe(0);
  });

  it('replays to the tick, breaks and cuts included', () => {
    const deck = sling();
    const first = record(deck, 5, 60 * 16, slingThumb([{ x: -100, y: 20 }, { x: -70, y: 120 }, { x: -110, y: 55 }]));
    expect(first.result.events.some((e) => e.kind === 'break')).toBe(true);
    expect(replay(deck, first.replay).hashes).toEqual(first.result.hashes);
  });
});

describe('the previews (v2.0 step 10b)', () => {
  it('the preview’s thumb drives the buggy out of the garage and up the hill, and pulls and lets the owlet go', () => {
    const buggy = record(loop('hilltop-buggy'), 3, 60 * 12, (() => {
      const demo = new Demo(3);
      return (sim, tick, queue) => demo.tick(sim, tick, queue);
    })());
    expect(buggy.result.events.some((e) => e.kind === 'card' && e.id === 'drive')).toBe(true);
    expect(buggy.result.score).toBeGreaterThan(20);
    const sling = record(loop('owlet-sling'), 5, 60 * 6, (() => {
      const demo = new Demo(5);
      return (sim, tick, queue) => demo.tick(sim, tick, queue);
    })());
    expect(sling.result.events.some((e) => e.kind === 'verb' && e.does === 'aim')).toBe(true);
  });
});
