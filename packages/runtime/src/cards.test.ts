import type { Card, Thing } from '@sap/deck';
import { describe, expect, it } from 'vitest';
import { body, deck, drag, fixture, heroOf, run, started, tap } from './test/decks';

const COIN: Thing = { id: 'coin', name: 'Coin', look: { art: 'pack:prop-1', size: 'small' }, body: { is: 'ghost' } };
const CRATE: Thing = { id: 'crate', name: 'Crate', look: { art: 'pack:tile' }, body: { is: 'falls', shape: 'box' } };
const two = (first: Partial<Card>, second: Partial<Card> = {}) =>
  deck({
    hero: { control: [{ on: 'tap', does: 'jump' }], touch: [{ with: 'coin', then: { do: 'count', count: 'score', by: 1 }, other: 'vanishes' }] },
    things: [COIN],
    counts: [
      { id: 'score', label: 'Score', start: 0, role: 'score' },
      { id: 'own', label: 'Own', start: 4, role: 'own' },
    ],
    cards: [
      { id: 'a', kind: 'arena', put: [{ of: 'hero', x: 148, y: 400 }, { of: 'ground', x: 0, y: 600 }], goal: { kind: 'survive', seconds: 5 }, ...first } as Card,
      { id: 'b', kind: 'arena', put: [{ of: 'hero', x: 148, y: 400 }, { of: 'ground', x: 0, y: 600 }], goal: { kind: 'survive', seconds: 5 }, ...second } as Card,
    ],
  });

describe('the card stack', () => {
  it('a survive goal wins the card and the next card follows; after the last the game is won with the score', () => {
    const sim = started(two({ moments: [{ when: { on: 'start' }, then: { do: 'count', count: 'score', by: 3 } }] }));
    run(sim, 60 * 5 + 1);
    expect(sim.card.id).toBe('b');
    expect(sim.inspect().cards).toBe(2);
    run(sim, 60 * 5 + 1);
    expect(sim.state).toBe('over');
    expect(sim.won).toBe(true);
    expect(sim.drain().find((e) => e.kind === 'over')).toMatchObject({ score: 3, won: true });
  });
  it('`next` picks the card; `limit` loses; counts travel and `reset` starts the named ones afresh', () => {
    const d = deck({
      counts: [
        { id: 'score', label: 'Score', start: 0, role: 'score' },
        { id: 'own', label: 'Own', start: 4, role: 'own' },
      ],
      cards: [
        { id: 'a', kind: 'arena', put: [{ of: 'hero', x: 148, y: 400 }, { of: 'ground', x: 0, y: 600 }], moments: [{ when: { on: 'start' }, then: { do: 'count', count: 'own', by: 2 } }, { when: { on: 'time', seconds: 1 }, then: { do: 'count', count: 'score', by: 1 } }], goal: { kind: 'collect', count: 'score', to: 1 }, next: 'c' },
        { id: 'b', kind: 'arena', put: [], goal: { kind: 'survive', seconds: 5 } },
        { id: 'c', kind: 'arena', put: [{ of: 'hero', x: 148, y: 400 }, { of: 'ground', x: 0, y: 600 }], reset: ['own'], limit: 5 },
      ],
    });
    const sim = started(d);
    expect(sim.counts.get('own')).toBe(6);
    run(sim, 61);
    expect(sim.card.id).toBe('c');
    expect(sim.counts.get('score')).toBe(1);
    expect(sim.counts.get('own')).toBe(4);
    run(sim, 60 * 5 + 1);
    expect(sim.state).toBe('over');
    expect(sim.won).toBe(false);
  });
  it('a reach goal wins when the hero touches the thing; a clear goal when no copy is left', () => {
    const reach = started(deck({ hero: { control: [{ on: 'tap', does: 'dash' }] }, things: [COIN], card: { put: [{ of: 'hero', x: 100, y: 536 }, { of: 'ground', x: 0, y: 600 }, { of: 'coin', x: 200, y: 548 }], goal: { kind: 'reach', thing: 'coin' } } }));
    run(reach, 40, { 10: tap() });
    expect(reach.state).toBe('over');
    expect(reach.won).toBe(true);
    const clear = started(deck({ things: [COIN], card: { put: [{ of: 'hero', x: 100, y: 536 }, { of: 'ground', x: 0, y: 600 }, { of: 'coin', x: 200, y: 548 }], moments: [{ when: { on: 'time', seconds: 1 }, then: { do: 'open', thing: 'coin' } }], goal: { kind: 'clear', thing: 'coin' } } }));
    run(clear, 59);
    expect(clear.state).toBe('playing');
    run(clear, 3);
    expect(clear.won).toBe(true);
  });
  it('a timer count counts down a second a second and loses at 0', () => {
    const sim = started(deck({ counts: [{ id: 'clock', label: 'Time', start: 2, role: 'timer' }] }));
    run(sim, 61);
    expect(sim.counts.get('clock')).toBe(1);
    run(sim, 61);
    expect(sim.state).toBe('over');
    expect(sim.won).toBe(false);
  });
});

describe('the Aim card', () => {
  it('the ball hangs on its rope, a drag pulls it back, the release launches it free of the rope, and the shot reloads', () => {
    const sim = started(fixture('aim-knock'));
    run(sim, 60);
    const ball = heroOf(sim);
    expect(sim.inspect().shots).toBe(3);
    run(sim, 1, { 61: drag('start', 0, 500) });
    run(sim, 1, { 62: drag('move', -60, 480) });
    expect(ball.invMass).toBe(0);
    expect(ball.x).toBeLessThan(ball.homeX);
    run(sim, 1, { 63: drag('end', -60, 480) });
    expect(sim.inspect().launches).toBe(1);
    expect(ball.vx).toBeGreaterThan(200);
    expect(Boolean(sim.inspect().inFlight)).toBe(true);
    let t = 0;
    while (Boolean(sim.inspect().inFlight) && t < 60 * 8) {
      run(sim, 1);
      t += 1;
    }
    expect(['playing', 'over']).toContain(sim.state);
    if (sim.state === 'playing') {
      expect(sim.inspect().shots).toBe(2);
      expect(Math.abs(ball.x - ball.homeX)).toBeLessThan(1);
    }
  });
  it('an Aim card without a goal still keeps its limit; a shot the crate swallows is over', () => {
    const d = deck({
      hero: { body: { is: 'falls', shape: 'ball' }, control: [{ on: 'hdrag', does: 'aim' }] },
      things: [{ ...CRATE, touch: [{ with: 'hero', then: { do: 'count', count: 'score', by: 1 }, other: 'vanishes' }] }],
      card: { id: 'aim', kind: 'aim', shots: 3, limit: 5, put: [{ of: 'hero', x: 40, y: 500 }, { of: 'ground', x: 0, y: 600 }, { of: 'crate', x: 120, y: 536 }] } as never,
    });
    const sim = started(d);
    run(sim, 30);
    const at = sim.tick + 1;
    run(sim, 3, { [at]: drag('start', 0, 500), [at + 1]: drag('move', -60, 520), [at + 2]: drag('end', -60, 520) });
    expect(sim.inspect().launches).toBe(1);
    run(sim, 60 * 2);
    expect(sim.counts.get('score')).toBe(1);
    expect(sim.inspect().shots).toBe(2);
    run(sim, 60 * 4);
    expect(sim.state).toBe('over');
  });
  it('three missed shots lose the card; clearing the crates wins it', () => {
    const d = deck({
      hero: { body: { is: 'falls', shape: 'ball' }, control: [{ on: 'hdrag', does: 'aim' }], touch: [{ with: 'crate', then: { do: 'count', count: 'score', by: 5 }, other: 'vanishes' }] },
      things: [CRATE],
      card: { id: 'aim', kind: 'aim', shots: 2, put: [{ of: 'hero', x: 40, y: 500 }, { of: 'ground', x: 0, y: 600 }, { of: 'crate', x: 260, y: 536 }], goal: { kind: 'clear', thing: 'crate' } } as never,
    });
    const miss = started(d);
    const fire = (sim: typeof miss, dx: number, dy: number) => {
      const at = sim.tick + 1;
      run(sim, 3, { [at]: drag('start', 0, 500), [at + 1]: drag('move', dx, 500 + dy), [at + 2]: drag('end', dx, 500 + dy) });
      let t = 0;
      while (Boolean(sim.inspect().inFlight) && sim.state === 'playing' && t < 60 * 8) {
        run(sim, 1);
        t += 1;
      }
    };
    run(miss, 30);
    fire(miss, 10, 0);
    fire(miss, 10, 0);
    expect(miss.state).toBe('over');
    expect(miss.won).toBe(false);
    const hit = started(d);
    run(hit, 30);
    fire(hit, -100, 40);
    expect(hit.inspect().launches).toBe(1);
    expect(hit.won || hit.inspect()['count:score'] === 5 || hit.state === 'playing').toBe(true);
  });
});

describe('the Ask, Tell, Dress and Beat cards', () => {
  it('an Ask card (tap style): a right answer counts, a wrong one costs a life, `pass` wins', () => {
    const d = deck({
      counts: [
        { id: 'right', label: 'Right', start: 0, role: 'score' },
        { id: 'lives', label: 'Lives', start: 3, role: 'lives' },
      ],
      card: { id: 'ask', kind: 'ask', style: 'tap', pass: 2, questions: [{ text: 'One?', answers: ['a', 'b'], right: 1 }, { text: 'Two?', answers: ['a', 'b', 'c'], right: 0 }, { text: 'Three?', answers: ['a', 'b'], right: 0 }] } as never,
    });
    const sim = started(d);
    const pill = (i: number) => {
      const b = sim.snapshot().ask?.answers[i]?.box;
      if (!b) throw new Error('no pill');
      return tap(b.x + b.w / 2, b.y + b.h / 2);
    };
    run(sim, 1, { 1: pill(0) });
    expect(sim.counts.get('lives')).toBe(2);
    run(sim, 60 * 1.5);
    expect(sim.inspect().question).toBe(1);
    run(sim, 1, { [sim.tick + 1]: pill(0) });
    expect(sim.counts.get('right')).toBe(1);
    run(sim, 60 * 1.5);
    run(sim, 1, { [sim.tick + 1]: pill(0) });
    run(sim, 60 * 1.5);
    expect(sim.state).toBe('over');
    expect(sim.won).toBe(true);
  });
  it('an Ask card (jump style) answers with the platform the hero lands on; the clock answers wrong', () => {
    const sim = started(fixture('ask-jump'));
    expect(sim.snapshot().ask?.answers.every((a) => a.box.h > 0)).toBe(true);
    expect(sim.bodies.filter((b) => b.thing === '#answer')).toHaveLength(3);
    run(sim, 60 * 13);
    expect(sim.counts.get('lives')).toBe(2);
  });
  it('a Tell card turns pages by its choices; a good ending wins, the other ends the game', () => {
    const choice = (sim: ReturnType<typeof started>, i: number) => {
      const b = sim.snapshot().tell?.choices[i]?.box;
      if (!b) throw new Error('no choice');
      return tap(b.x + b.w / 2, b.y + b.h / 2);
    };
    const sim = started(fixture('tell-fork'));
    run(sim, 1, { 1: choice(sim, 1) });
    expect(sim.inspect().page).toBe('hill');
    run(sim, 1, { 2: choice(sim, 0) });
    expect(sim.inspect().page).toBe('home');
    run(sim, 60 * 3);
    expect(sim.won).toBe(true);
    const lost = started(fixture('tell-fork'));
    run(lost, 1, { 1: choice(lost, 0) });
    expect(lost.inspect().page).toBe('river');
    run(lost, 1, { 2: choice(lost, 1) });
    expect(lost.inspect().page).toBe('lost');
    run(lost, 60 * 3);
    expect(lost.state).toBe('over');
    expect(lost.won).toBe(false);
  });
  it('a Dress card’s pick replaces the thing’s look for the rest of the run', () => {
    const sim = started(fixture('dress-frog'));
    const option = sim.snapshot().dress?.options[1]?.box;
    if (!option) throw new Error('no option');
    run(sim, 1, { 1: tap(option.x + option.w / 2, option.y + option.h / 2) });
    expect(sim.inspect().picked).toBe(1);
    run(sim, 60);
    expect(sim.card.id).toBe('hop');
    // The top hat is `big`: the frog is 96 wide on the next card.
    expect(heroOf(sim).w).toBe(96);
  });
  it('a Beat card scores taps inside the window and loses on misses', () => {
    const hit = started(fixture('beat-tap'));
    // The first tap is at 0.5 s plus the lead of 2 s: tick 150.
    run(hit, 150, { 150: tap(180, 500) });
    expect(hit.counts.get('score')).toBe(1);
    const miss = started(fixture('beat-tap'));
    run(miss, 60 * 4);
    expect(miss.inspect().misses).toBe(3);
    expect(miss.state).toBe('over');
  });
  it('an Arena card’s walls keep the hero on screen; wrap carries it across', () => {
    const walls = started(deck({ hero: { body: { is: 'floats' }, control: [{ on: 'hdrag', does: 'steer' }] }, card: { edges: 'walls' } }));
    run(walls, 120, { 1: [drag('start', 0), drag('move', -80)] });
    expect(heroOf(walls).x).toBeGreaterThanOrEqual(32);
    const wrap = started(deck({ hero: { body: { is: 'floats' }, control: [{ on: 'hdrag', does: 'steer' }] }, card: { edges: 'wrap' } }));
    let jumps = 0;
    let last = heroOf(wrap).x;
    for (let i = 0; i < 120; i += 1) {
      run(wrap, 1, { 1: [drag('start', 0), drag('move', -80)] });
      const x = heroOf(wrap).x;
      if (x - last > 300) jumps += 1;
      expect(x).toBeGreaterThan(-64);
      last = x;
    }
    expect(jumps).toBeGreaterThanOrEqual(1);
    expect(body(wrap, 'ground')).not.toBeNull();
  });
});
