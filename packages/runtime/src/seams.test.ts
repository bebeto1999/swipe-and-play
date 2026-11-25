// @vitest-environment jsdom
import type { Card } from '@sap/deck';
import { describe, expect, it, vi } from 'vitest';
import { deckUsesLight } from './lightpass';
import { RETRY_GUARD_MS, RuntimePlayer, type RuntimeMessage } from './player';
import { AIR_TURN_SECONDS, Renderer, poseOf } from './render';
import { FACE_SLOP, beatCycle, faceOf, Sim } from './sim';
import { Sounds } from './sounds';
import { GAP_HEROES, RETRY_SECONDS } from './stickers';
import { deck, heroOf, run, started, tap, hold } from './test/decks';
import { loop } from './test/loops';
import type { Body, SimEvent } from './types';

/**
 * The runtime seams of v2.0 step 10a (`e2five0`), each on a small deck of its own: `begin: tap`, the `darkness` effect,
 * a `retry` card, the `progress` count, a side spawner's `at`, a beat spawner's `lane`, a laid beat's cycle, a pair
 * spawner and its gate, a touch rule's `face`, a held jump; on the display side the flier's pose, the air spin and the
 * column; the player's play-again tap and the loop that follows the card's clock.
 */
const arena = (card: Partial<Card>): Card => ({ id: 'arena', kind: 'arena', put: [{ of: 'hero', x: 148, y: 400 }, { of: 'ground', x: 0, y: 600 }], goal: { kind: 'survive', seconds: 300 }, ...card }) as Card;
const drain = (sim: Sim): SimEvent[] => sim.drain();

describe('step 10 seams in the simulation', () => {
  it('begin: tap holds the card still until the first input, which is played', () => {
    const d = deck({ card: arena({ begin: 'tap', spawners: [{ id: 's', thing: 'coin', from: 'top', rhythm: 'nonstop', cap: 5 }] }), things: [{ id: 'coin', name: 'Coin', look: { art: 'pack:prop-1' }, body: { is: 'ghost' } }] });
    const sim = started(d);
    const y = heroOf(sim).y;
    run(sim, 120);
    expect(sim.cardTime).toBe(0);
    expect(heroOf(sim).y).toBe(y);
    expect(sim.inspect().spawned).toBe(0);
    expect(sim.snapshot().waiting).toBe(true);
    // Not during the wait: the hash moves with the tick only.
    run(sim, 1, { [sim.tick + 1]: tap() });
    expect(sim.inspect()).toMatchObject({ waiting: false, jumps: 0 });
    expect(sim.cardTime).toBeGreaterThan(0);
    // A card without `begin` starts at once, as before.
    const now = started(deck());
    run(now, 2);
    expect(now.cardTime).toBeGreaterThan(0);
  });

  it('a darkness effect sets the Darkness dial for the rest of the visit, and the light pass knows the deck needs it', () => {
    const d = deck({ card: arena({ moments: [{ when: { on: 'time', seconds: 0.5 }, then: { do: 'darkness', to: 'dark' } }] }) });
    const sim = started(d);
    expect(sim.darkness()).toBe('none');
    run(sim, 40);
    expect(sim.darkness()).toBe('dark');
    expect(sim.snapshot().darkness).toBe('dark');
    expect(deckUsesLight(d)).toBe(true);
    expect(deckUsesLight(deck())).toBe(false);
  });

  it('a retry card crashes for RETRY_SECONDS and starts again: counts as the card began, its moments ready again', () => {
    const d = deck({
      counts: [
        { id: 'score', label: 'Score', start: 0, role: 'score' },
        { id: 'tries', label: 'Tries', start: 0, role: 'own' },
      ],
      card: arena({
        retry: true,
        moments: [
          { when: { on: 'start' }, then: { do: 'count', count: 'score', by: 5 } },
          { when: { on: 'time', seconds: 1 }, then: { do: 'lose' } },
        ],
      }),
    });
    const sim = started(d);
    expect(sim.score).toBe(5);
    run(sim, 61);
    const events = drain(sim);
    expect(events.some((e) => e.kind === 'retry' && e.attempt === 1)).toBe(true);
    expect(sim.state).toBe('playing');
    expect(sim.snapshot().crash).toBeCloseTo(RETRY_SECONDS - 1 / 60, 6);
    run(sim, Math.round(RETRY_SECONDS * 60));
    expect(sim.attempt).toBe(2);
    expect(sim.cardTime).toBeLessThan(1 / 30);
    // The start moment fired again on attempt two: the score is 5 again, not 10.
    expect(sim.score).toBe(5);
    // Without retry a loss ends the game.
    const plain = started(deck({ card: arena({ moments: [{ when: { on: 'time', seconds: 1 }, then: { do: 'lose' } }] }) }));
    run(plain, 70);
    expect(plain.state).toBe('over');
  });

  it('a progress count is the percent of the survive goal done; without a score count it is the score', () => {
    const d = deck({ counts: [{ id: 'p', label: 'Progress', start: 0, role: 'progress' }], card: arena({ goal: { kind: 'survive', seconds: 10 } }) });
    const sim = started(d);
    run(sim, 300);
    expect(sim.counts.get('p')).toBe(50);
    expect(sim.score).toBe(50);
    expect(drain(sim).filter((e) => e.kind === 'score').at(-1)).toEqual({ kind: 'score', score: 50 });
    // Beside a score count, progress sends no score.
    const both = started(deck({ counts: [{ id: 'score', label: 'Score', start: 0, role: 'score' }, { id: 'p', label: 'Progress', start: 0, role: 'progress' }], card: arena({ limit: 20, goal: undefined }) }));
    run(both, 120);
    expect(both.counts.get('p')).toBe(10);
    expect(drain(both).some((e) => e.kind === 'score')).toBe(false);
  });

  it('a side spawner with an `at` comes in at that height; a beat spawner with a lane takes that lane only', () => {
    const things = [{ id: 'coin', name: 'Coin', look: { art: 'pack:prop-1' }, body: { is: 'ghost' as const } }];
    const side = started(deck({ things, card: arena({ spawners: [{ id: 's', thing: 'coin', from: 'right', at: { x: 0, y: 100 }, rhythm: 'often', cap: 3 }] }) }));
    run(side, 70);
    const coin = side.bodies.find((b) => b.thing === 'coin');
    expect(coin && coin.y - coin.h / 2).toBe(100);
    const beats = [{ id: 'b', taps: [{ t: 100 }, { t: 200, lane: 1 }, { t: 300 }, { t: 400, lane: 1 }, { t: 500, lane: 2 }] }];
    const laned = started(deck({ things, beats, card: arena({ spawners: [{ id: 's', thing: 'coin', from: 'top', beat: 'b', lane: 1, cap: 10 }] }) }));
    run(laned, 40);
    expect(laned.bodies.filter((b) => b.thing === 'coin')).toHaveLength(2);
    // A laid beat starts again after its last tap and one mean step (at least an eighth of the loop, 0.25 s).
    expect(beatCycle(beats[0]!.taps)).toBeCloseTo(0.5 + 0.25, 9);
    expect(beatCycle([{ t: 1000 }, { t: 3000 }])).toBeCloseTo(3 + 2, 9);
  });

  it('a pair spawner brings two columns with one gap GAP_HEROES high and its gate standing in it', () => {
    const things = [
      { id: 'tower', name: 'Tower', look: { art: 'pack:tile' }, body: { is: 'still' as const } },
      { id: 'gate', name: 'Gate', look: { art: 'pack:prop-1', size: 'small' as const }, body: { is: 'ghost' as const } },
    ];
    const d = deck({ hero: { look: { art: 'pack:hero', size: 'small' }, body: { is: 'floats' } }, things, card: arena({ spawners: [{ id: 'p', thing: 'tower', from: 'right', rhythm: 'often', gap: 'tight', gate: 'gate', cap: 4 }] }) });
    const sim = started(d);
    run(sim, 61);
    const top = sim.bodies.find((b) => b.pair === 'top');
    const bottom = sim.bodies.find((b) => b.pair === 'bottom');
    const gate = sim.bodies.find((b) => b.thing === 'gate');
    if (!top || !bottom || !gate) throw new Error('no pair');
    const gapTop = top.y + top.h / 2;
    const gapBottom = bottom.y - bottom.h / 2;
    expect(gapBottom - gapTop).toBeCloseTo(GAP_HEROES.tight * 40, 9);
    expect(top.x).toBe(bottom.x);
    expect(top.y - top.h / 2).toBe(-640);
    expect(bottom.y + bottom.h / 2).toBe(640);
    expect(gate.h).toBeCloseTo(gapBottom - gapTop, 9);
    expect(gate.y).toBeCloseTo((gapTop + gapBottom) / 2, 9);
    // The cap counts the columns: four is two pairs.
    run(sim, 300);
    expect(sim.bodies.filter((b) => b.pair && !b.removed)).toHaveLength(4);
  });

  it('a touch rule with a face counts only on that face: the top is a floor, the side a wall', () => {
    const box = (x: number, y: number, px = x, py = y): Body => ({ x, y, px, py, w: 40, h: 40 }) as Body;
    // Resting on a block (sunk by the contacts' slop) meets its top, even at the next block's corner.
    expect(faceOf(box(100, 560 - 40 + 0.5), box(118, 560))).toBe('top');
    expect(faceOf(box(60, 580), box(98, 560))).toBe('side');
    expect(faceOf(box(100, 600, 100, 600.5 + FACE_SLOP), box(100, 560))).toBe('bottom');
    const things = [{ id: 'block', name: 'Block', look: { art: 'pack:tile', size: 'small' as const }, body: { is: 'still' as const } }];
    const hero = { body: { is: 'falls' as const }, look: { art: 'pack:hero', size: 'small' as const }, touch: [{ with: 'block', face: 'side' as const, then: { do: 'lose' as const } }] };
    const onTop = started(deck({ hero, things, card: arena({ put: [{ of: 'hero', x: 100, y: 470 }, { of: 'block', x: 100, y: 560 }, { of: 'ground', x: 0, y: 600 }] }) }));
    run(onTop, 60);
    expect(onTop.state).toBe('playing');
    expect(heroOf(onTop).grounded).toBe(true);
  });

  it('a held jump jumps at once and again on every landing until the hold ends', () => {
    const d = deck({ hero: { control: [{ on: 'hold', does: 'jump' }] } });
    const sim = started(d);
    run(sim, 40);
    run(sim, 1, { [sim.tick + 1]: hold('start') });
    expect(sim.inspect().jumps).toBe(1);
    run(sim, 120);
    expect(Number(sim.inspect().jumps)).toBeGreaterThanOrEqual(2);
    run(sim, 1, { [sim.tick + 1]: hold('end') });
    const jumps = sim.inspect().jumps;
    run(sim, 120);
    expect(sim.inspect().jumps).toBe(jumps);
  });
});

describe('step 10 seams on the display side', () => {
  const g = () => {
    const c = document.createElement('canvas');
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('no context');
    return ctx;
  };
  const body = (o: Partial<Body>): Body => ({ safe: 0, gravity: true, grounded: false, kind: 'falls', vx: 0, vy: 0, driven: false, ...o }) as Body;

  it('a flier wears jump going up and move coming down, and flaps while it waits', () => {
    expect(poseOf(body({ vy: -200 }), 0, true)).toBe('jump');
    expect(poseOf(body({ vy: 200 }), 0, true)).toBe('move');
    expect([poseOf(body({}), 0, true, true), poseOf(body({}), 8, true, true)].sort()).toEqual(['jump', 'move']);
    expect(poseOf(body({ vy: 200 }), 0, false)).toBe('jump');
    expect(poseOf(body({ safe: 1 }), 0, true)).toBe('hurt');
  });

  it('draws the flyer (columns, gates, the hover) and the runner (the spin, the bar, the attempt) without a throw', () => {
    for (const name of ['puff-flyer', 'neon-rhythm-run'] as const) {
      const sim = new Sim(loop(name), { seed: 1 });
      sim.start();
      const r = new Renderer({ deck: sim.deck, loadImage: () => Promise.resolve(null) });
      r.draw(g(), sim.snapshot(), 0, 390, 844);
      for (let i = 0; i < 400; i += 1) {
        if (i === 1) sim.input(tap());
        if (i % 40 === 20) sim.input(tap());
        sim.step();
        r.draw(g(), sim.snapshot(), 0.5, 390, 844);
      }
      expect(r.all().some((p) => p.target.kind === 'part' && p.target.id === (name === 'puff-flyer' ? 'tower' : 'spike')), name).toBe(true);
    }
    expect(AIR_TURN_SECONDS).toBeGreaterThan(0.4);
  });
});

describe('step 10 seams in the player', () => {
  function make(retryOnTap: boolean) {
    const canvas = document.createElement('canvas');
    Object.defineProperty(canvas, 'clientWidth', { value: 390 });
    Object.defineProperty(canvas, 'clientHeight', { value: 844 });
    document.body.appendChild(canvas);
    const sent: RuntimeMessage[] = [];
    let callback: ((t: number) => void) | null = null;
    let now = 0;
    const player = new RuntimePlayer({ canvas, deck: loop('puff-flyer'), send: (m) => sent.push(m), raf: (cb) => ((callback = cb), 1), caf: () => (callback = null), loadImage: () => Promise.resolve(null), audio: { createContext: () => null }, retryOnTap });
    const frame = (ms: number) => {
      now += ms;
      const cb = callback;
      callback = null;
      cb?.(now);
    };
    const press = () => {
      canvas.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, isPrimary: true, clientX: 195, clientY: 422 }));
      canvas.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1, isPrimary: true, clientX: 195, clientY: 422 }));
    };
    return { player, sent, frame, press };
  }

  it('on a page of its own a tap on a lost game plays it again, after the guard; in a host it does not', () => {
    const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
    const { player, frame, press } = make(true);
    player.start('play');
    frame(0);
    press();
    for (let i = 0; i < 200 && player.state === 'playing'; i += 1) frame(1000 / 60);
    expect(player.state).toBe('over');
    press();
    expect(player.state).toBe('over');
    clock.mockReturnValue(1000 + RETRY_GUARD_MS);
    press();
    expect(player.state).toBe('playing');
    expect(player.inspect()).toMatchObject({ retries: 1, waiting: true });
    const hosted = make(false);
    hosted.player.start('play');
    hosted.frame(0);
    hosted.press();
    for (let i = 0; i < 200 && hosted.player.state === 'playing'; i += 1) hosted.frame(1000 / 60);
    clock.mockReturnValue(9000);
    hosted.press();
    expect(hosted.player.state).toBe('over');
    clock.mockRestore();
  });

  it('the loop starts at the card clock’s point of itself; a new card or attempt starts it again', () => {
    let t = 7.5;
    const sounds = new Sounds({ musicClock: () => t, createContext: () => null });
    expect(sounds.loopOffset(4)).toBeCloseTo(3.5, 9);
    t = 0;
    expect(sounds.loopOffset(4)).toBe(0);
    expect(new Sounds({ createContext: () => null }).loopOffset(4)).toBe(0);
    // A retried attempt is a new card for the player: the loop starts again (heard when a context and bank exist).
    expect(() => sounds.restartMusic()).not.toThrow();
  });
});
