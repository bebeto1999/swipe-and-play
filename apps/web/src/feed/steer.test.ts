import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { SapEvent } from '@sap/shared';
import { OPENING_SIZE, type OrderEntry } from './order';
import { STEER_AHEAD, STEER_MAX, STEER_MIN, addSignal, parseSteps, signalOf, steerFactor, steerTail, useSteering, type SteeringNow, type SteerStep } from './steer';

const TEMPLATES = ['runner', 'stacker', 'catcher', 'merge'];
const GAMES: OrderEntry[] = Array.from({ length: 24 }, (_, i) => ({ id: `g${String(i).padStart(2, '0')}`, template: TEMPLATES[i % 4] as string, tags: [i % 2 ? 'brainy' : 'fast'] }));
const byId = new Map(GAMES.map((game) => [game.id, game]));
const flat = new Map(GAMES.map((game) => [game.id, 0.5]));
const event = (name: string, data: unknown, game = 'g01') => ({ name, data, game }) as unknown as SapEvent;

describe('learning from the visit (2026-12-09)', () => {
  it('reads a flick past, a fast exit, a hold and a replay; nothing else', () => {
    expect(signalOf(event('skip', { seconds: 0.4, under1s: true }))).toBe(-1);
    expect(signalOf(event('skip', { seconds: 1.5 }))).toBe(-1);
    expect(signalOf(event('skip', { seconds: 6 })), 'a long look is not a no').toBe(0);
    expect(signalOf(event('play-exit', { reason: 'swipe', secondsPlayed: 3, exitSecond: 3, swipeOutUnder5s: true }))).toBe(-1);
    expect(signalOf(event('play-exit', { reason: 'over', secondsPlayed: 40, exitSecond: 40 }))).toBe(0);
    expect(signalOf(event('hold-20s', {}))).toBe(1);
    expect(signalOf(event('replay', {}))).toBe(2);
    expect(signalOf(event('impression', { position: 3 }))).toBe(0);
  });

  it('a signal moves the games that share its kind, moods and length, within bounds; older ones fade', () => {
    const held = addSignal(new Map(), byId.get('g01'), 1); // a stacker, brainy
    expect(steerFactor(byId.get('g05') as OrderEntry, held), 'same kind and mood').toBeGreaterThan(1);
    expect(steerFactor(byId.get('g02') as OrderEntry, held), 'nothing shared').toBe(1);
    let many = new Map<string, number>();
    for (let i = 0; i < 20; i += 1) many = addSignal(many, byId.get('g00'), -1);
    expect(steerFactor(byId.get('g04') as OrderEntry, many)).toBe(STEER_MIN);
    let up = new Map<string, number>();
    for (let i = 0; i < 20; i += 1) up = addSignal(up, byId.get('g00'), 2);
    expect(steerFactor(byId.get('g04') as OrderEntry, up)).toBe(STEER_MAX);
    const faded = addSignal(addSignal(new Map(), byId.get('g01'), 1), byId.get('g02'), 1);
    expect(faded.get('k:stacker')).toBeCloseTo(0.85);
  });

  it('re-ranks only the cards after the lock: more of what was held, less of what was flicked past, every game once', () => {
    const lock = 6;
    const liked = addSignal(new Map(), byId.get('g01'), 2); // stacker
    const steered = steerTail(GAMES, lock, liked, flat, new Set());
    expect(steered.slice(0, lock)).toEqual(GAMES.slice(0, lock));
    expect(new Set(steered.map((game) => game.id)).size).toBe(GAMES.length);
    const stackersAt = (order: OrderEntry[]) => order.map((game, i) => (game.template === 'stacker' ? i : -1)).filter((i) => i >= lock);
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(mean(stackersAt(steered))).toBeLessThan(mean(stackersAt(GAMES)));
    for (let i = lock + 1; i < steered.length; i += 1) expect(steered[i]?.template, `card ${i}`).not.toBe(steered[i - 1]?.template);
    const disliked = steerTail(GAMES, lock, addSignal(new Map(), byId.get('g01'), -1), flat, new Set());
    expect(mean(stackersAt(disliked))).toBeGreaterThan(mean(stackersAt(steered)));
  });

  it('keeps the seen games after the unseen ones, and the order as it was without signals', () => {
    const seen = new Set(['g09', 'g13']);
    const steered = steerTail(GAMES, 6, addSignal(new Map(), byId.get('g09'), 2), flat, seen);
    expect(steered.slice(-2).map((game) => game.id).sort()).toEqual(['g09', 'g13']);
    expect(steerTail(GAMES.slice(0, 3), 2, new Map(), flat, new Set()), 'nothing left to move').toEqual(GAMES.slice(0, 3));
  });

  it('reads the steps a session kept, dropping bad ones', () => {
    expect(parseSteps([{ at: 6, game: 'g1', s: 1 }, { at: 7, game: 'g2', s: -1, t: 1 }, { at: -1, game: 'x', s: 1 }, { at: 3, game: '', s: 1 }, { at: 3, game: 'y', s: 0 }, 'no'])).toEqual([
      { at: 6, game: 'g1', s: 1 },
      { at: 7, game: 'g2', s: -1, t: 1 },
    ]);
    expect(parseSteps(null)).toEqual([]);
  });

  it('records a step per signal on the feed, locking the card in view and the next ones (never the opening); not off the feed or when off', () => {
    let emit: (event: SapEvent) => void = () => undefined;
    const tracker = { subscribe: (listener: (event: SapEvent) => void) => ((emit = listener), () => undefined) };
    const now: SteeringNow = { enabled: true, onFeed: true, tasteApplied: false };
    const save = vi.fn();
    const { result } = renderHook(() => useSteering(tracker, { initial: [], now: () => now, save }));
    act(() => emit(event('impression', { position: 1 })));
    act(() => emit(event('skip', { seconds: 0.5, under1s: true }, 'g01')));
    expect(result.current).toEqual([{ at: OPENING_SIZE, game: 'g01', s: -1 }]);
    act(() => emit(event('impression', { position: 9 })));
    now.tasteApplied = true;
    act(() => emit(event('hold-20s', {}, 'g09')));
    expect(result.current[1]).toEqual({ at: 9 + 1 + STEER_AHEAD, game: 'g09', s: 1, t: 1 });
    expect(save).toHaveBeenLastCalledWith(result.current);
    now.onFeed = false;
    act(() => emit(event('hold-20s', {}, 'g10')));
    now.onFeed = true;
    now.enabled = false;
    act(() => emit(event('hold-20s', {}, 'g11')));
    expect(result.current).toHaveLength(2);
    const reloaded = renderHook(() => useSteering(null, { initial: result.current as SteerStep[], now: () => now, save }));
    expect(reloaded.result.current).toEqual(result.current);
  });
});
