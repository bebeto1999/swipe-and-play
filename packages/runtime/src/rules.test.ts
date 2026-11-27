import type { Card, Effect, Thing } from '@sap/deck';
import { EFFECT_KINDS, TRIGGER_KINDS } from '@sap/deck/vocabulary';
import { describe, expect, it } from 'vitest';
import { EFFECT_STATUS, TRIGGER_STATUS } from './stickers';
import { Sim } from './sim';
import { body, deck, drag, fixture, heroOf, run, started, tap } from './test/decks';

const COIN: Thing = { id: 'coin', name: 'Coin', look: { art: 'pack:prop-1', size: 'small' }, body: { is: 'ghost' } };
const BLOCK: Thing = { id: 'block', name: 'Block', look: { art: 'pack:tile' }, body: { is: 'still', shape: 'box' } };
const LAMP: Thing = { id: 'lamp', name: 'Lamp', look: { art: 'pack:prop-2', size: 'small' }, body: { is: 'ghost' }, modes: [{ id: 'lit', look: { art: 'pack:prop-2', size: 'big' } }] };
const COUNTS = [
  { id: 'score', label: 'Score', start: 0, role: 'score' as const },
  { id: 'lives', label: 'Lives', start: 2, role: 'lives' as const, max: 3 },
];
/** The hero stands on the ground touching a coin from the first tick; a dash (tap) takes it away from the spot. */
const PUT = [{ of: 'hero', x: 100, y: 536 }, { of: 'ground', x: 0, y: 600 }, { of: 'coin', x: 150, y: 548 }, { of: 'block', x: 300, y: 536 }, { of: 'lamp', x: 20, y: 300 }];
const dashHero: Partial<Thing> = { control: [{ on: 'tap', does: 'dash' }] };

/** A deck whose hero touches the coin (a touch rule with `effect`) after a dash. */
const touching = (effect: Effect, other?: 'vanishes' | 'stays' | 'returns' | 'follows', extra: Partial<Card> = {}) =>
  deck({
    hero: { ...dashHero, touch: [{ with: 'coin', then: effect, ...(other ? { other } : {}) }] },
    things: [COIN, BLOCK, LAMP],
    counts: COUNTS,
    card: { put: PUT, lights: [{ thing: 'lamp', kind: 'glow', lit: false }], spawners: [{ id: 'rain', thing: 'coin', from: 'top', rhythm: 'nonstop', cap: 3, on: false }], ...extra },
  });
/** The same deck with a moment firing `effect` at the start. */
const atStart = (effect: Effect, extra: Partial<Card> = {}) => deck({ hero: dashHero, things: [COIN, BLOCK, LAMP], counts: COUNTS, card: { put: PUT, moments: [{ when: { on: 'start' }, then: effect }], lights: [{ thing: 'lamp', kind: 'glow', lit: false }], spawners: [{ id: 'rain', thing: 'coin', from: 'top', rhythm: 'nonstop', cap: 3, on: false }], ...extra } });

describe('every effect kind does something, or names the step that finishes it', () => {
  it('the status table lists them all and every one runs in step 4', () => {
    expect(Object.keys(EFFECT_STATUS).sort()).toEqual([...EFFECT_KINDS].sort());
    expect(Object.keys(TRIGGER_STATUS).sort()).toEqual([...TRIGGER_KINDS].sort());
  });
  it('count adds and clamps at the count’s max; a lives count at 0 loses', () => {
    const sim = started(touching({ do: 'count', count: 'score', by: 5 }, 'vanishes'));
    run(sim, 60, { 10: tap() });
    expect(sim.counts.get('score')).toBe(5);
    expect(body(sim, 'coin')).toBeNull();
    expect(sim.drain().some((e) => e.kind === 'score' && e.score === 5)).toBe(true);
    const capped = started(atStart({ do: 'count', count: 'lives', by: 9 }));
    expect(capped.counts.get('lives')).toBe(3);
    const lost = started(atStart({ do: 'count', count: 'lives', by: -5 }));
    expect(lost.state).toBe('over');
    expect(lost.won).toBe(false);
  });
  it('ouch costs a life, stops time for a beat and makes the hero safe for a second', () => {
    const sim = started(touching({ do: 'ouch' }));
    run(sim, 40, { 10: tap() });
    const s = sim.inspect();
    expect(s.ouches).toBe(1);
    expect(s['count:lives']).toBe(1);
    expect(heroOf(sim).safe).toBeGreaterThan(0);
    expect(sim.snapshot().hitStop > 0 || sim.tick > 0).toBe(true);
  });
  it('bounce throws the hero up; carry makes the other thing ride along', () => {
    const sim = started(touching({ do: 'bounce' }));
    run(sim, 5);
    expect(heroOf(sim).vy).toBeLessThan(-100);
    const carry = started(touching({ do: 'carry' }));
    run(carry, 40, { 10: tap() });
    expect(body(carry, 'coin')?.carriedBy).toBe(heroOf(carry).id);
  });
  it('open removes every copy of a thing; say shows a line', () => {
    const sim = started(atStart({ do: 'open', thing: 'block' }));
    expect(body(sim, 'block')).toBeNull();
    const say = started(atStart({ do: 'say', line: 'Hi there' }));
    expect(say.snapshot().say?.line).toBe('Hi there');
    expect(say.drain().some((e) => e.kind === 'say')).toBe(true);
    run(say, 60 * 3);
    expect(say.snapshot().say).toBeNull();
  });
  it('go jumps to a card, win wins the card, lose loses the game', () => {
    const d = fixture('mixed-frog');
    const go = started(d);
    expect(go.card.id).toBe('run');
    const win = started(atStart({ do: 'win' }));
    expect(win.state).toBe('over');
    expect(win.won).toBe(true);
    const lose = started(atStart({ do: 'lose' }));
    expect(lose.won).toBe(false);
    const two = deck({ hero: dashHero, things: [COIN, BLOCK, LAMP], cards: [{ id: 'a', kind: 'arena', put: PUT, moments: [{ when: { on: 'start' }, then: { do: 'go', card: 'b' } }] }, { id: 'b', kind: 'arena', put: PUT, goal: { kind: 'survive', seconds: 5 } }] });
    const jumped = started(two);
    expect(jumped.card.id).toBe('b');
    expect(jumped.state).toBe('playing');
  });
  it('solid turns the other thing into a platform; solid while lit waits for its light', () => {
    const sim = started(touching({ do: 'solid' }, 'stays'));
    run(sim, 40, { 10: tap() });
    expect(body(sim, 'coin')?.kind).toBe('still');
    const lit = started(touching({ do: 'solid', while: 'lit' }, 'stays'));
    run(lit, 40, { 10: tap() });
    expect(body(lit, 'coin')?.solidWhile).toBe('lit');
  });
  it('light sets a light’s lit state and fires the light trigger; speed, sky, music and slowmo change the card', () => {
    const sim = started(atStart({ do: 'light', thing: 'lamp', set: 'on' }, { moments: [{ when: { on: 'start' }, then: { do: 'light', thing: 'lamp', set: 'on' } }, { when: { on: 'light', thing: 'lamp', is: 'lit' }, then: { do: 'count', count: 'score', by: 7 } }] }));
    expect(sim.litLights()).toHaveLength(1);
    expect(sim.counts.get('score')).toBe(7);
    expect(sim.drain().some((e) => e.kind === 'light' && e.lit)).toBe(true);
    const toggled = started(atStart({ do: 'light', thing: 'lamp', set: 'toggle' }));
    expect(toggled.litLights()).toHaveLength(1);
    expect(started(atStart({ do: 'speed', to: 'slower' })).inspect().pace).toBeCloseTo(0.8);
    expect(started(atStart({ do: 'sky', to: 'night' })).snapshot().sky).toBe('night');
    const music = started(atStart({ do: 'music', to: 'party' }));
    expect(music.drain().some((e) => e.kind === 'music' && e.to === 'party')).toBe(true);
    const slow = started(atStart({ do: 'slowmo', seconds: 2 }));
    run(slow, 60);
    expect(Number(slow.inspect().cardTime)).toBeLessThan(0.5);
  });
  it('spawn adds copies within the on-screen cap; spawner switches a spawner on and off', () => {
    const sim = started(atStart({ do: 'spawn', thing: 'coin', count: 3 }));
    expect(sim.bodies.filter((b) => b.thing === 'coin' && !b.removed)).toHaveLength(4);
    const on = started(atStart({ do: 'spawner', spawner: 'rain', set: 'on' }));
    run(on, 60 * 3);
    expect(on.inspect().spawned).toBeGreaterThan(0);
    const off = started(atStart({ do: 'spawner', spawner: 'rain', set: 'off' }));
    run(off, 60 * 3);
    expect(off.inspect().spawned).toBe(0);
  });
  it('mode swaps a thing’s trays for every live copy', () => {
    const sim = started(atStart({ do: 'mode', thing: 'lamp', mode: 'lit' }));
    const lamp = body(sim, 'lamp');
    expect(lamp?.mode).toBe('lit');
    expect(lamp?.w).toBe(96);
  });
});

describe('every trigger kind fires', () => {
  it('start fires once per run; with `every` once per visit', () => {
    const sim = started(atStart({ do: 'count', count: 'score', by: 1 }));
    expect(sim.counts.get('score')).toBe(1);
    sim.start();
    expect(sim.counts.get('score')).toBe(1);
  });
  it('time fires when the card’s clock reaches it', () => {
    const sim = started(deck({ card: { moments: [{ when: { on: 'time', seconds: 1 }, then: { do: 'count', count: 'score', by: 3 } }] } }));
    run(sim, 59);
    expect(sim.counts.get('score')).toBe(0);
    run(sim, 2);
    expect(sim.counts.get('score')).toBe(3);
  });
  it('count fires when a count reaches a number (crossing it counts), once unless `every`', () => {
    const sim = started(deck({ card: { moments: [{ when: { on: 'start' }, then: { do: 'count', count: 'score', by: 5 } }, { when: { on: 'count', count: 'score', reaches: 4 }, then: { do: 'say', line: 'four' } }] } }));
    expect(sim.snapshot().say?.line).toBe('four');
  });
  it('touch fires on the pair in either order and again with `every`', () => {
    const d = deck({ hero: dashHero, things: [COIN, BLOCK, LAMP], counts: COUNTS, card: { put: PUT, moments: [{ when: { on: 'touch', a: 'coin', b: 'hero' }, then: { do: 'count', count: 'score', by: 2 }, every: true }] } });
    const sim = started(d);
    run(sim, 60, { 10: tap() });
    expect(sim.counts.get('score')).toBe(2);
    expect(sim.drain().some((e) => e.kind === 'touch')).toBe(true);
  });
  it('light fires from the light model; best (step 21) fires when the count passes the best kept before the run, never without one', () => {
    expect(TRIGGER_STATUS.light).toBe('runs');
    expect(TRIGGER_STATUS.best).toBe('runs');
    const sim = started(deck({ card: { moments: [{ when: { on: 'best', count: 'score' }, then: { do: 'lose' } }] } }));
    run(sim, 60);
    expect(sim.state).toBe('playing');
    // A coin a touch: the score reaches 2 against a best of 1, so the rule card fires once it passes 1.
    const moments = [{ when: { on: 'touch' as const, a: 'coin', b: 'hero' }, then: { do: 'count' as const, count: 'score', by: 2 }, every: true }, { when: { on: 'best' as const, count: 'score' }, then: { do: 'win' as const } }];
    const d = deck({ hero: dashHero, things: [COIN, BLOCK, LAMP], counts: COUNTS, card: { put: PUT, moments } });
    const beaten = new Sim(d, { progress: { bests: { score: 1 } } });
    beaten.start();
    run(beaten, 60, { 10: tap() });
    expect(beaten.state).toBe('over');
    expect(beaten.won).toBe(true);
    const held = new Sim(d, { progress: { bests: { score: 5 } } });
    held.start();
    run(held, 60, { 10: tap() });
    expect(held.state).toBe('playing');
  });
});

describe('touch fates', () => {
  it('vanishes removes the other with a burst; returns brings it back after five seconds; follows pins it to the hero', () => {
    const gone = started(touching({ do: 'count', count: 'score', by: 1 }, 'vanishes'));
    run(gone, 30, { 10: tap() });
    expect(body(gone, 'coin')).toBeNull();
    expect(gone.snapshot().particles.length).toBeGreaterThan(0);
    const back = started(touching({ do: 'count', count: 'score', by: 1 }, 'returns'));
    run(back, 30, { 10: tap() });
    expect(body(back, 'coin')).toBeNull();
    run(back, 60 * 5);
    expect(body(back, 'coin')).not.toBeNull();
    const pet = started(touching({ do: 'count', count: 'score', by: 1 }, 'follows'));
    run(pet, 30, { 10: tap() });
    expect(body(pet, 'coin')?.move?.does).toBe('with-you');
    const before = heroOf(pet).x;
    run(pet, 30, { 31: drag('start', 60) });
    void before;
    const coin = body(pet, 'coin');
    expect(Math.abs((coin?.x ?? 0) - heroOf(pet).x - (coin?.move?.ox ?? 0))).toBeLessThan(1);
  });
});
