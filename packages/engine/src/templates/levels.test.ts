import { getManifest, randomGame, type Game, type PaintPiece, type RuleCard } from '@sap/templates';
import { describe, expect, it } from 'vitest';
import type { GameMessage } from '../bridge';
import { resolveGame, withRuleSounds } from '../loader';
import { Player } from '../player';
import { run, type Harness } from '../test/harness';
import type { GameInput } from '../template';
import { CARD_WIND, flick } from './flick';
import { getTemplate } from './index';
import { BOSS_W, CARD_FASTER, runner } from './runner';
import { BOSS_POINTS, tapTiming } from './tap-timing';

// v1.2 step 4 (`crlevel`): painted levels and rule cards as the engine plays them, through the harness (360 x 640,
// frames of 1/60 s) and the Player (seek). Older games are `golden.test.ts`'s: nothing here may touch them.

const runnerGame = (pieces: PaintPiece[] | undefined, extra: Record<string, string | number | boolean> = {}, rules?: RuleCard[]): Partial<Game> => ({
  params: { speed: 6, gravity: 1, coins: true, theme: 'day', ...extra },
  levels: [pieces ? { pattern: 'flat', seed: 7, pieces } : { pattern: 'flat', seed: 7 }],
  ...(rules ? { rules } : {}),
});

/**
 * Frames until `seconds` of game time, the first game over, or a frame budget: a preview that ends starts
 * again at 0 in the harness, so `until` alone would never return from a preview that stumbles.
 */
function upTo(h: Harness, seconds: number): void {
  const overs = h.overs.length;
  for (let i = 0; i < 60 * 400 && h.t < seconds && !h.over && h.overs.length === overs; i += 1) h.frames(1);
}

/** Every frame's inspect, a few keys, for a determinism check. */
function trace(h: Harness, seconds: number, keys: string[]): string[] {
  const out: string[] = [];
  while (h.t < seconds && !h.over) {
    h.frames(6);
    const s = h.inspect();
    out.push(keys.map((k) => `${k}=${String(s[k])}`).join(','));
  }
  return out;
}

describe('the runner plays a painted level', () => {
  const pieces: PaintPiece[] = [
    { at: 3, kind: 'crate' },
    { at: 5, kind: 'gap' },
    { at: 7, kind: 'coins' },
    { at: 9, kind: 'tower' },
    { at: 11.5, kind: 'row' },
    { at: 14, kind: 'shield' },
    { at: 16, kind: 'crate' },
  ];

  it('builds the painted pieces, no others, where the runner reaches them at their seconds', () => {
    const h = run(runner, 'preview', { overrides: runnerGame(pieces) });
    h.frames(90);
    // A second and a half in, the painted crate is a second and a half away (the level's own pace, within a frame or two).
    expect(Number(h.inspect().nextHazardIn)).toBeGreaterThan(1.35);
    expect(Number(h.inspect().nextHazardIn)).toBeLessThan(1.65);
    expect(h.inspect().painted).toBe(pieces.length);
  });

  it('is survived by the demo player in preview: every painted hazard is jumped, the coins taken', () => {
    const h = run(runner, 'preview', { overrides: runnerGame(pieces) });
    upTo(h, 19.5);
    expect(h.overs).toEqual([]);
    expect(Number(h.inspect().coinsTaken)).toBeGreaterThanOrEqual(3);
    expect(h.inspect().paintedBuilt).toBe(pieces.length);
  });

  it('crashes a still thumb at the first painted crate, at its seconds', () => {
    const h = run(runner, 'play', { overrides: runnerGame(pieces) });
    upTo(h, 10);
    expect(h.over).toBe(true);
    expect(h.t).toBeGreaterThan(2.7);
    expect(h.t).toBeLessThan(3.3);
  });

  it('plays the same run twice (same game, same frames)', () => {
    const keys = ['score', 'height', 'nextHazardIn', 'coinsTaken', 'paintedBuilt'];
    const a = trace(run(runner, 'preview', { overrides: runnerGame(pieces) }), 18, keys);
    const b = trace(run(runner, 'preview', { overrides: runnerGame(pieces) }), 18, keys);
    expect(a).toEqual(b);
  });

  it('leaves out a bar without "Jump and duck" and a wide gap without "Double jump", and plays them with them', () => {
    const level: PaintPiece[] = [{ at: 3, kind: 'bar' }, { at: 6, kind: 'wide-gap' }];
    expect(run(runner, 'preview', { overrides: runnerGame(level) }).inspect().painted).toBe(0);
    const ducking = run(runner, 'preview', { overrides: runnerGame([{ at: 3, kind: 'bar' }], { move: 'duck' }) });
    expect(ducking.inspect().painted).toBe(1);
    upTo(ducking, 8);
    expect(ducking.overs).toEqual([]);
    const twice = run(runner, 'preview', { overrides: runnerGame([{ at: 6, kind: 'wide-gap' }], { move: 'double-jump' }) });
    upTo(twice, 10);
    expect(twice.overs).toEqual([]);
  });

  it('keeps a built level before a painted one, and paints only the painted stretch', () => {
    const h = run(runner, 'preview', {
      overrides: { params: { speed: 6, gravity: 1, coins: true, theme: 'day' }, levels: [{ pattern: 'flat', seed: 7 }, { pattern: 'flat', seed: 8, pieces: [{ at: 4, kind: 'crate' }] }] },
    });
    upTo(h, 25);
    expect(h.inspect().paintedBuilt).toBe(1);
    expect(h.inspect().level).toBe(1);
  });
});

describe('the runner plays its rule cards', () => {
  it('turns to night at its second, once', () => {
    const h = run(runner, 'preview', { overrides: runnerGame(undefined, {}, [{ when: 'time', value: 4, effect: 'sky', to: 'night' }]) });
    upTo(h, 3.9);
    expect(h.inspect().sky).toBe('day');
    upTo(h, 4.2);
    expect(h.inspect().sky).toBe('night');
    upTo(h, 12);
    expect(h.inspect().cardsFired).toBe(1);
  });

  it('fires again after its cooldown while its measure stays reached, else once', () => {
    const h = run(runner, 'preview', { overrides: runnerGame(undefined, {}, [{ when: 'time', value: 2, effect: 'sounds', to: 'soft', cooldown: 5 }]) });
    upTo(h, 12.5);
    expect(h.inspect().cardsFired).toBe(3);
  });

  it('speeds the run up within the speed param’s range', () => {
    const h = run(runner, 'preview', { overrides: runnerGame(undefined, { speed: 6 }, [{ when: 'time', value: 1, effect: 'speed', to: 'faster' }]) });
    upTo(h, 1.2);
    expect(h.inspect().speedMul).toBeCloseTo(CARD_FASTER);
    const top = run(runner, 'preview', { overrides: runnerGame(undefined, { speed: 12 }, [{ when: 'time', value: 1, effect: 'speed', to: 'faster' }]) });
    upTo(top, 1.2);
    expect(top.inspect().speedMul).toBe(1);
  });

  it('counts the coins taken and builds a boss when they reach the card’s number; the demo player holds over it', () => {
    const h = run(runner, 'preview', { overrides: runnerGame([{ at: 3, kind: 'coins' }, { at: 9, kind: 'crate' }], {}, [{ when: 'coins', value: 2, effect: 'boss' }]) });
    upTo(h, 4);
    expect(Number(h.inspect().coinsTaken)).toBeGreaterThanOrEqual(2);
    expect(h.inspect().cardsFired).toBe(1);
    upTo(h, 5);
    expect(h.inspect().bosses).toBe(1);
    upTo(h, 15);
    expect(h.overs).toEqual([]);
    expect(BOSS_W).toBeGreaterThan(30);
  });

  it('grants a power-up and fires a level card when that level starts', () => {
    const h = run(runner, 'preview', {
      overrides: { params: { speed: 6, gravity: 1, coins: true, theme: 'day' }, levels: [{ pattern: 'flat', seed: 1, pieces: [] }, { pattern: 'flat', seed: 2, pieces: [] }], rules: [{ when: 'level', value: 2, effect: 'power', to: 'magnet' }] },
    });
    upTo(h, 19.5);
    expect(h.inspect().cardsFired).toBe(0);
    upTo(h, 20.3);
    expect(h.inspect().cardsFired).toBe(1);
    expect(Number(h.inspect().magnet)).toBeGreaterThan(0);
  });
});

describe('tap-timing plays painted notes and its cards', () => {
  const notes: PaintPiece[] = [
    { at: 2, kind: 'note', lane: 0 },
    { at: 3, kind: 'note', lane: 2 },
    { at: 4, kind: 'long', lane: 1 },
    { at: 6, kind: 'note', lane: 1 },
  ];
  const game = (pieces: PaintPiece[], extra: Record<string, string | number | boolean> = {}, rules?: RuleCard[]): Partial<Game> => ({
    params: { bpm: 100, 'hit-window': 120, lives: 3, lanes: 'three', holds: true, ...extra },
    levels: [{ pattern: 'steady', seed: 3, pieces }],
    ...(rules ? { rules } : {}),
  });

  it('lands each painted note at its second in its lane, and nothing else; the demo player hits them all', () => {
    const h = run(tapTiming, 'preview', { overrides: game(notes) });
    upTo(h, 1.9);
    expect(h.inspect().nextNoteAt).toBeCloseTo(2, 5);
    expect(h.inspect().nextNoteLane).toBe(0);
    upTo(h, 19);
    expect(h.inspect().lives).toBe(3);
    expect(h.inspect().heldDone).toBe(1);
    expect(h.inspect().paintedOut).toBe(notes.length);
  });

  it('leaves out the long note without hold notes and a lane the game lacks', () => {
    const h = run(tapTiming, 'preview', { overrides: game(notes, { lanes: 'two', holds: false }) });
    expect(h.inspect().painted).toBe(2);
  });

  it('costs a life per painted note a still thumb lets pass', () => {
    const h = run(tapTiming, 'play', { overrides: game(notes.slice(0, 2), { lanes: 'three', holds: false }) });
    upTo(h, 5);
    expect(h.inspect().lives).toBe(1);
  });

  it('a boss card makes the next note big and worth more; a speed card changes the tempo', () => {
    const h = run(tapTiming, 'play', { overrides: game([{ at: 3, kind: 'note', lane: 0 }], { lanes: 'one' }, [{ when: 'time', value: 1, effect: 'boss' }, { when: 'time', value: 1, effect: 'speed', to: 'slower' }]) });
    while (h.t < 2.999) h.frames(1);
    h.input({ kind: 'tap', x: 180, y: 380 } as GameInput);
    expect(h.score).toBe(15 + BOSS_POINTS);
    expect(Number(h.inspect().tempo)).toBeLessThan(1);
  });
});

describe('flick plays its cards', () => {
  it('a wind card blows the way it says, a boss card raises a wall, the sky tints', () => {
    const h = run(flick, 'preview', {
      overrides: {
        params: { friction: 0.05, power: 3, walls: 0, 'tilt-assist': false, table: 'felt', moving: false, wind: false },
        levels: [{ pattern: 'open', seed: 4 }],
        rules: [{ when: 'time', value: 1, effect: 'wind', to: 'left' }, { when: 'time', value: 2, effect: 'boss' }, { when: 'time', value: 2, effect: 'sky', to: 'dusk' }],
      },
    });
    const walls = Number(h.inspect().walls);
    upTo(h, 2.2);
    expect(Number(h.inspect().wind)).toBeLessThan(0);
    expect(Math.abs(Number(h.inspect().wind))).toBeLessThanOrEqual(CARD_WIND);
    expect(Number(h.inspect().walls)).toBe(walls + 1);
    expect(h.inspect().sky).toBe('dusk');
  });
});

describe('quiz and story take no painted level or card', () => {
  it('has no paint or rules in their manifests', () => {
    for (const id of ['quiz', 'story']) expect([getManifest(id)?.paint, getManifest(id)?.rules]).toEqual([undefined, undefined]);
  });
});

describe('Player.seek: the editor’s scrubbing preview and play from here', () => {
  function setup(game: Game) {
    const manifest = getManifest(game.template);
    const template = getTemplate(game.template);
    if (!manifest || !template) throw new Error(game.template);
    const queue = new Map<number, (t: number) => void>();
    let id = 0;
    let now = 0;
    const sent: GameMessage[] = [];
    const player = new Player({
      canvas: document.createElement('canvas'),
      game,
      manifest,
      template,
      send: (m) => sent.push(m),
      raf: (cb) => {
        id += 1;
        queue.set(id, cb);
        return id;
      },
      caf: (h) => void queue.delete(h),
    });
    const frames = (n: number) => {
      for (let i = 0; i < n; i += 1) {
        now += 16;
        const pending = [...queue.values()];
        queue.clear();
        for (const cb of pending) cb(now);
      }
    };
    return { player, sent, frames };
  }
  const manifest = getManifest('runner');
  if (!manifest) throw new Error('runner');
  const painted = randomGame(manifest, 5, { overrides: runnerGame([{ at: 3, kind: 'crate' }, { at: 8, kind: 'crate' }, { at: 12, kind: 'gap' }, { at: 15, kind: 'crate' }]) });
  const game = resolveGame(painted).game;

  it('fast-forwards to the second asked for, the same state every time, sending nothing on the way', () => {
    const a = setup(game);
    a.player.seek(10, 'preview');
    const b = setup(game);
    b.player.seek(10, 'preview');
    expect(a.player.seconds).toBeCloseTo(10, 6);
    expect(a.player.inspect()).toEqual(b.player.inspect());
    expect(a.player.state).toBe('playing');
    expect(a.sent.filter((m) => m.type === 'sap:score' || m.type === 'sap:over')).toEqual([]);
    a.frames(3);
    expect(a.player.seconds).toBeGreaterThan(10);
  });

  it('play from here: the player’s thumb from that second (a still one crashes at the next crate)', () => {
    const { player, sent, frames } = setup(game);
    player.seek(13.5, 'play');
    expect(player.mode).toBe('play');
    frames(200);
    expect(player.state).toBe('over');
    const over = sent.find((m) => m.type === 'sap:over');
    expect(over && over.type === 'sap:over' ? over.seconds : 0).toBeGreaterThan(14.5);
  });

  it('a scrubbed preview loops back to its second, not to the start', () => {
    const { player, frames } = setup(game);
    player.seek(17, 'preview');
    // The level ends at 20 s; the preview starts again at 17 s.
    frames(260);
    expect(player.seconds).toBeGreaterThanOrEqual(17);
    expect(player.seconds).toBeLessThan(20.5);
  });
});

describe('a sound style card', () => {
  it('adds the game’s library sounds in that look, keyed <slot>@<look>; nothing for a game without one', () => {
    const manifest = getManifest('runner');
    if (!manifest) throw new Error('runner');
    const base = randomGame(manifest, 2, { overrides: { assets: { runner: '/library/runner/runner/neon.svg', obstacle: '/library/runner/obstacle/neon.svg', jump: '/library/runner/jump/chip.wav', crash: '/library/runner/crash/chip.wav' } } });
    expect(withRuleSounds(manifest, base)).toBe(base);
    const carded = withRuleSounds(manifest, { ...base, rules: [{ when: 'time', value: 5, effect: 'sounds', to: 'soft' }] });
    expect(carded.assets['jump@soft']).toBe('/library/runner/jump/soft.wav');
    expect(carded.assets['crash@soft']).toBe('/library/runner/crash/soft.wav');
    expect(Object.keys(carded.assets).filter((k) => k.includes('@'))).toHaveLength(2);
  });
});

describe('the catalog’s painted game (midnight-boardwalk) plays itself', () => {
  const json = JSON.parse(require('node:fs').readFileSync(require('node:path').join(__dirname, '../../../../apps/web/public/catalog/midnight-boardwalk.json'), 'utf8')) as Game;
  const { preview: _preview, ...game } = json;

  it('clears its first painted level in preview, turning to dusk at 10 s', () => {
    const h = run(runner, 'preview', { overrides: game });
    upTo(h, 19.8);
    expect(h.overs).toEqual([]);
    expect(h.inspect().sky).toBe('dusk');
  });

  it('clears its last painted level from a seek into it, at night, past the boss', () => {
    const manifest = getManifest('runner');
    const template = getTemplate('runner');
    if (!manifest || !template) throw new Error('runner');
    const sent: GameMessage[] = [];
    const queue = new Map<number, (t: number) => void>();
    let id = 0;
    let now = 0;
    const player = new Player({ canvas: document.createElement('canvas'), game: resolveGame(json).game, manifest, template, send: (m) => sent.push(m), raf: (cb) => (queue.set((id += 1), cb), id), caf: (h) => void queue.delete(h) });
    player.seek(50.5, 'preview');
    for (let i = 0; i < 60 * 35 && player.seconds < 79.5; i += 1) {
      now += 16;
      const pending = [...queue.values()];
      queue.clear();
      for (const cb of pending) cb(now);
    }
    expect(player.seconds).toBeGreaterThanOrEqual(79.5);
    expect(player.inspect().sky).toBe('night');
    expect(Number(player.inspect().bosses)).toBe(1);
  });
});
