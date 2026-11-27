// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { withDaily, type Deck } from '@sap/deck';
import { RuntimePlayer, type RuntimeMessage } from './player';
import { lockedThings, memoryProgress, parseProgress, progressAfter, progressKey, runProgressOf, storageProgress, unlockMet, type StoredProgress } from './progress';
import { overNews, progressLine } from './render';
import { replay } from './replay';
import { Sim } from './sim';
import { checked, run } from './test/decks';

const deck: Deck = checked(JSON.parse(readFileSync(join(__dirname, '..', '..', 'deck', 'fixtures', 'progress', 'coin-levels.json'), 'utf8')));
const live = (sim: Sim, thing: string) => sim.snapshot().bodies.some((b) => b.thing === thing && !b.removed);
const SECONDS = 60;

describe('progress kept by the player (v2.0 step 21)', () => {
  it('a first run: card one is won at once (its coin under the frog), card two is lost idle; the device keeps the best and the level', () => {
    const sim = new Sim(deck, { progress: runProgressOf(deck, null) });
    sim.start();
    expect(sim.cardIndex).toBe(0);
    // The star waits for level 2, the gem for a best of 1: neither is in the game yet.
    expect([...lockedThings(deck, {})].sort()).toEqual(['gem', 'star']);
    run(sim, 2);
    expect(sim.cardIndex).toBe(1);
    expect(live(sim, 'star')).toBe(false);
    expect(live(sim, 'gem')).toBe(false);
    run(sim, 6 * SECONDS);
    expect(sim.state).toBe('over');
    const end = sim.runEnd();
    expect(end).toEqual({ peaks: { coins: 1 }, furthest: 1, card: 1, won: false });
    // The game over names what this run unlocked.
    expect(sim.snapshot().progress?.unlocked.sort()).toEqual(['Gem', 'Star']);
    const kept = progressAfter(deck, null, end);
    expect(kept).toEqual({ v: 1, bests: { coins: 1 }, top: 1, furthest: 1, level: 1, runs: 1 });
  });

  it('the next run starts on the level reached, with the unlocked things in, and shows "Level 2 of 3 · Best 1"', () => {
    const stored: StoredProgress = { v: 1, bests: { coins: 1 }, top: 1, furthest: 1, level: 1, runs: 1 };
    const p = runProgressOf(deck, stored);
    expect(p).toEqual({ bests: { coins: 1 }, top: 1, furthest: 1, level: 1 });
    const sim = new Sim(deck, { progress: p });
    sim.start();
    expect(sim.cardIndex).toBe(1);
    expect(live(sim, 'star')).toBe(true);
    expect(live(sim, 'gem')).toBe(true);
    expect(sim.inspect()).toMatchObject({ best: 1, level: 1, locked: '' });
    const snap = sim.snapshot();
    expect(progressLine(snap)).toBe('Level 2 of 3 · Best 1');
    run(sim, 6 * SECONDS);
    expect(sim.state).toBe('over');
    expect(overNews(sim.snapshot())).toEqual([
      { kind: 'best', text: 'Your best: 1', loud: false },
      { kind: 'level', text: 'Next time: level 2', loud: false },
    ]);
  });

  it('a game won begins again at level 1; the bests and the top only grow; a new best is said', () => {
    const before: StoredProgress = { v: 1, bests: { coins: 4 }, top: 4, furthest: 2, level: 2, runs: 5 };
    expect(progressAfter(deck, before, { peaks: { coins: 9 }, furthest: 2, card: 2, won: true })).toEqual({ v: 1, bests: { coins: 9 }, top: 9, furthest: 2, level: 0, runs: 6 });
    expect(progressAfter(deck, before, { peaks: { coins: 2 }, furthest: 0, card: 0, won: false })).toEqual({ v: 1, bests: { coins: 4 }, top: 4, furthest: 2, level: 0, runs: 6 });
    const sim = new Sim(deck, { progress: { bests: { coins: 0 }, top: 0, furthest: 0, level: 0 } });
    sim.start();
    run(sim, 2);
    expect(sim.snapshot().progress?.newBest).toBe(true);
  });

  it('a daily game keeps the day: a new day starts the bests and the level again, never the unlocks', () => {
    const daily = withDaily(deck, true);
    const kept: StoredProgress = { v: 1, bests: { coins: 7 }, top: 7, furthest: 2, level: 2, runs: 3, day: '2026-11-26' };
    expect(runProgressOf(daily, kept, '2026-11-26')).toEqual({ bests: { coins: 7 }, top: 7, furthest: 2, level: 2 });
    const fresh = runProgressOf(daily, kept, '2026-11-27');
    expect(fresh).toEqual({ bests: {}, top: 7, furthest: 2, level: 0 });
    expect(lockedThings(daily, fresh).size).toBe(0);
    expect(progressAfter(daily, kept, { peaks: { coins: 2 }, furthest: 1, card: 1, won: false }, '2026-11-27')).toEqual({ v: 1, bests: { coins: 2 }, top: 7, furthest: 2, level: 1, runs: 4, day: '2026-11-27' });
    const sim = new Sim(daily, { progress: { bests: { coins: 3 } } });
    sim.start();
    expect(progressLine(sim.snapshot())).toBe("Level 1 of 3 · Today's best 3");
  });

  it('unlocks are met by the all-time top and the furthest card; a hand-edited store never breaks a game', () => {
    expect(unlockMet({ thing: 'gem', best: 5 }, { top: 5 })).toBe(true);
    expect(unlockMet({ thing: 'gem', best: 5 }, { top: 4 })).toBe(false);
    expect(unlockMet({ thing: 'star', level: 3 }, { furthest: 2 })).toBe(true);
    expect(unlockMet({ thing: 'star', level: 3 }, { furthest: 1 })).toBe(false);
    expect(parseProgress('not json')).toBeNull();
    expect(parseProgress({ v: 2 })).toBeNull();
    expect(parseProgress(JSON.stringify({ v: 1, bests: { coins: 3, bad: 'x' }, top: -1, furthest: 1.7, level: 'two' }))).toEqual({ v: 1, bests: { coins: 3 }, top: -1, furthest: 1, level: 0, runs: 0 });
    // A level past the deck (a deck edited since) is clamped.
    expect(runProgressOf(deck, { v: 1, bests: {}, top: 0, furthest: 9, level: 9, runs: 1 }).level).toBe(2);
  });

  it('a run with progress replays to the tick from its replay; without Levels a stored level is ignored', () => {
    const p = { bests: { coins: 1 }, top: 1, furthest: 1, level: 1 };
    const a = replay(deck, { seed: 3, ticks: 90, log: [], progress: p });
    const b = replay(deck, { seed: 3, ticks: 90, log: [], progress: p });
    expect(a.hashes).toEqual(b.hashes);
    expect(a.hashes).not.toEqual(replay(deck, { seed: 3, ticks: 90, log: [] }).hashes);
    const { progress: _p, ...plain } = deck;
    const flat = new Sim(plain as Deck, { progress: p });
    flat.start();
    expect(flat.cardIndex).toBe(0);
  });

  it('the page store: the key per game, memory when the storage throws', () => {
    expect(progressKey('glow-road')).toBe('sap:progress:glow-road');
    const broken = storageProgress('x', () => {
      throw new Error('SecurityError');
    });
    broken.write({ v: 1, bests: { coins: 2 }, top: 2, furthest: 0, level: 0, runs: 1 });
    expect(parseProgress(broken.read())?.bests).toEqual({ coins: 2 });
    window.localStorage.clear();
    const real = storageProgress('coin-steps', () => window.localStorage);
    real.write({ v: 1, bests: { coins: 5 }, top: 5, furthest: 1, level: 1, runs: 2 });
    expect(JSON.parse(window.localStorage.getItem('sap:progress:coin-steps') ?? '{}').top).toBe(5);
    expect(parseProgress(storageProgress('coin-steps', () => window.localStorage).read())?.level).toBe(1);
  });
});

describe('the player keeps progress for a run of play, never a preview (v2.0 step 21)', () => {
  function make(store: ReturnType<typeof memoryProgress> | null) {
    const canvas = document.createElement('canvas');
    Object.defineProperty(canvas, 'clientWidth', { value: 390 });
    Object.defineProperty(canvas, 'clientHeight', { value: 844 });
    document.body.appendChild(canvas);
    const sent: RuntimeMessage[] = [];
    let callback: ((t: number) => void) | null = null;
    let now = 0;
    const player = new RuntimePlayer({ canvas, deck, send: (m) => sent.push(m), raf: (cb) => ((callback = cb), 1), caf: () => (callback = null), devicePixelRatio: 1, loadImage: () => Promise.resolve(null), audio: { createContext: () => null }, progress: store });
    const frame = (ms: number) => {
      now += ms;
      const cb = callback;
      callback = null;
      cb?.(now);
    };
    return { player, sent, frame };
  }
  const playOut = (frame: (ms: number) => void) => {
    frame(0);
    for (let i = 0; i < 80; i += 1) frame(100);
  };

  it('writes at the game over and starts the next run from it; a preview leaves it alone', () => {
    const store = memoryProgress();
    const { player, sent, frame } = make(store);
    player.start('preview');
    playOut(frame);
    expect(store.value).toBeNull();
    player.start('play');
    playOut(frame);
    expect(player.state).toBe('over');
    expect(sent.some((m) => m.type === 'sap:over')).toBe(true);
    expect(parseProgress(store.value)).toMatchObject({ level: 1, top: 1, runs: 1 });
    player.restart();
    expect(player.simulation.cardIndex).toBe(1);
    expect(player.inspect()).toMatchObject({ progress: true, progressRuns: 1, level: 1, best: 1 });
    expect(player.replay().progress).toEqual({ bests: { coins: 1 }, top: 1, furthest: 1, level: 1 });
  });

  it('without a store the run plays as before step 21', () => {
    const { player, frame } = make(null);
    player.start('play');
    playOut(frame);
    player.restart();
    expect(player.simulation.cardIndex).toBe(0);
    expect(player.inspect().progress).toBe(false);
  });
});
