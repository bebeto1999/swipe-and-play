import { describe, expect, it } from 'vitest';
import { CREATOR_GAME_MAX_BYTES, fieldIssues, gameBytes, starterGame, validateCreatorGame } from './editor';
import { validateGame, type Game } from './game';
import { MANIFESTS, flick, quiz, runner, tapTiming } from './manifests/index';
import { PAINT_KINDS, hasPaintedLevels, laneCount, paintIssues, paintRange, paintSpots, playablePieces, type PaintPiece } from './paint';
import {
  HISTORY_MAX,
  changePiece,
  clearPainting,
  historyOf,
  historyPush,
  historyRedo,
  historyUndo,
  levelStart,
  paintRules,
  paintTimeline,
  paintWarnings,
  pieceAt,
  placePiece,
  removePiece,
} from './paintEdit';
import { randomGame } from './random';
import { describeIssues } from './validation';

// v1.2 step 4 (`crlevel`): the painted level's format, its checks and limits, the painter's editing model and
// its calm warnings.

const game = (manifest = runner, extra: Partial<Game> = {}): Game => ({ ...starterGame(manifest, { id: 'g', creator: 'a guest' }), ...extra });
const painted = (pieces: PaintPiece[], params: Game['params'] = {}): Game => {
  const base = game();
  return { ...base, params: { ...base.params, ...params }, levels: [{ pattern: 'flat', seed: 1, pieces }] };
};

describe('the format: pieces on a level, checked against the manifest', () => {
  it('takes a painted level and leaves a built one as it was', () => {
    expect(validateGame(runner, painted([{ at: 2, kind: 'crate' }, { at: 4.5, kind: 'gap' }])).ok).toBe(true);
    expect(validateGame(runner, painted([])).ok).toBe(true);
    expect(hasPaintedLevels(game())).toBe(false);
    expect(hasPaintedLevels(painted([]))).toBe(true);
  });

  it('refuses a kind the template lacks, a spot off the grid or off the level, a lane on a laneless template, two on one spot', () => {
    const check = (pieces: PaintPiece[]) => paintIssues(runner, painted(pieces)).map((i) => `${i.path}: ${i.message}`);
    expect(check([{ at: 2, kind: 'note' }])).toEqual(['levels[0].pieces[0].kind: "note" is not a thing this template\'s levels hold']);
    expect(check([{ at: 2.25, kind: 'crate' }])[0]).toMatch(/whole number of 0.5 s steps/);
    expect(check([{ at: 1.5, kind: 'crate' }])[0]).toMatch(/between 2 s and 19.5 s/);
    expect(check([{ at: 19.5, kind: 'crate' }])).toEqual([]);
    expect(check([{ at: 20, kind: 'crate' }])[0]).toMatch(/between 2 s and 19.5 s/);
    expect(check([{ at: 3, kind: 'crate', lane: 1 }])[0]).toMatch(/no lanes/);
    expect(check([{ at: 3, kind: 'crate' }, { at: 3, kind: 'gap' }])[0]).toMatch(/two things on one spot/);
    // Lanes: two notes on one second in two lanes are fine.
    const notes = { ...game(tapTiming), params: { ...game(tapTiming).params, lanes: 'three' }, levels: [{ pattern: 'steady', seed: 1, pieces: [{ at: 2, kind: 'note' as const, lane: 0 }, { at: 2, kind: 'note' as const, lane: 2 }] }] };
    expect(validateGame(tapTiming, notes).ok).toBe(true);
  });

  it('refuses unknown keys and a kind outside the closed list at the schema', () => {
    const odd = painted([{ at: 2, kind: 'crate' }]);
    const bad = { ...odd, levels: [{ pattern: 'flat', pieces: [{ at: 2, kind: 'laser' }] }] };
    const v = validateGame(runner, bad);
    expect(v.ok).toBe(false);
    if (!v.ok) expect(describeIssues(v.issues)).toMatch(/not a thing a level can hold/);
    expect(validateGame(runner, { ...odd, levels: [{ pattern: 'flat', pieces: [{ at: 2, kind: 'crate', size: 9 }] }] }).ok).toBe(false);
  });

  it('a template without a painter refuses pieces; quiz and story have none', () => {
    const f = { ...game(flick), levels: [{ pattern: 'open', seed: 1, pieces: [] }] };
    expect(paintIssues(flick, f)).toEqual([{ path: 'levels[0].pieces', message: 'this template has no painted levels' }]);
    expect([quiz.paint, flick.paint]).toEqual([undefined, undefined]);
  });

  it('limits a level to its per-level count and a game to its total', () => {
    const spots = paintSpots(runner.paint!, 20);
    expect(spots[0]).toBe(2);
    expect(spots.at(-1)).toBe(19.5);
    const full = spots.slice(0, 35).map((at) => ({ at, kind: 'coins' as const }));
    expect(validateGame(runner, painted(full)).ok).toBe(true);
    const over = paintSpots(runner.paint!, 30).slice(0, 41).map((at) => ({ at, kind: 'coins' as const }));
    const v = validateGame(runner, { ...game(), levels: [{ pattern: 'hills', seed: 1, pieces: over }] });
    expect(v.ok).toBe(false);
    if (!v.ok) expect(v.issues.map((i) => i.path)).toContain('levels[0].pieces');
    const many = Array.from({ length: 5 }, (_, i) => ({ pattern: 'hills', seed: i, pieces: paintSpots(runner.paint!, 30).slice(0, 40).map((at) => ({ at, kind: 'coins' as const })) }));
    const total = paintIssues(runner, { levels: many });
    expect(total).toEqual([{ path: 'levels.pieces', message: 'at most 160 painted things in a game, has 200' }]);
    expect(fieldIssues(runner, total).paint).toEqual(['A game holds at most 160 painted things: remove some.']);
  });

  it('a level at speed 2 is half as long, so its last spot comes sooner', () => {
    expect(paintRange(runner.paint!, 20 / 2)).toEqual({ first: 2, last: 9.5 });
  });

  it('the biggest painted game a creator can make fits the publish cap (64 KB) with room to spare', () => {
    const levels = Array.from({ length: runner.levels.max }, (_, i) => ({ pattern: 'hills', seed: 1000 + i, pieces: [] as PaintPiece[] }));
    let left = runner.paint!.max;
    for (const level of levels) {
      const take = Math.min(left, runner.paint!.perLevel);
      level.pieces = paintSpots(runner.paint!, 30).slice(0, take).map((at, j) => ({ at, kind: PAINT_KINDS[j % 6] as PaintPiece['kind'] }));
      left -= take;
    }
    const rules = Array.from({ length: 8 }, (_, i) => ({ when: 'time' as const, value: 10 + i, effect: 'power' as const, to: 'magnet', cooldown: 120 }));
    const big = { ...game(), params: { ...game().params, move: 'double-jump' }, levels: levels.slice(0, 5), rules, length: 'medium' as const };
    const v = validateCreatorGame(runner, big);
    expect(v.ok, v.ok ? '' : describeIssues(v.issues)).toBe(true);
    expect(gameBytes(big)).toBeLessThan(CREATOR_GAME_MAX_BYTES / 4);
  });

  it('plays the pieces its variants allow, by time then lane; a built level plays none', () => {
    const level = [{ at: 5, kind: 'crate' as const }, { at: 3, kind: 'bar' as const }, { at: 4, kind: 'wide-gap' as const }];
    expect(playablePieces(runner, painted(level), 0)?.map((p) => p.kind)).toEqual(['crate']);
    expect(playablePieces(runner, painted(level, { move: 'duck' }), 0)?.map((p) => p.kind)).toEqual(['bar', 'crate']);
    expect(playablePieces(runner, game(), 0)).toBeNull();
    const notes = { ...game(tapTiming), params: { ...game(tapTiming).params, lanes: 'two', holds: false }, levels: [{ pattern: 'steady', seed: 1, pieces: [{ at: 2, kind: 'long' as const, lane: 0 }, { at: 3, kind: 'note' as const, lane: 2 }, { at: 3, kind: 'note' as const, lane: 1 }] }] };
    expect(playablePieces(tapTiming, notes, 0)).toEqual([{ at: 3, kind: 'note', lane: 1 }]);
    expect(laneCount(tapTiming, notes.params)).toBe(2);
  });
});

describe('the painter: place, change, remove, clear, undo and redo', () => {
  it('places a piece on a free spot of the grid and refuses the rest', () => {
    const start = game();
    const one = placePiece(runner, start, 0, { at: 4, kind: 'crate' });
    expect(one?.[0]?.pieces).toEqual([{ at: 4, kind: 'crate' }]);
    const two = placePiece(runner, { ...start, levels: one! }, 0, { at: 2.5, kind: 'coins' });
    expect(two?.[0]?.pieces?.map((p) => p.at)).toEqual([2.5, 4]);
    expect(placePiece(runner, { ...start, levels: two! }, 0, { at: 4, kind: 'gap' })).toBeNull();
    expect(placePiece(runner, start, 0, { at: 4.25, kind: 'crate' })).toBeNull();
    expect(placePiece(runner, start, 0, { at: 30, kind: 'crate' })).toBeNull();
    expect(placePiece(runner, start, 0, { at: 4, kind: 'note' })).toBeNull();
    expect(placePiece(runner, start, 3, { at: 4, kind: 'crate' })).toBeNull();
    expect(placePiece(flick, game(flick), 0, { at: 4, kind: 'crate' })).toBeNull();
  });

  it('places notes in the lanes the game has', () => {
    const t = { ...game(tapTiming), params: { ...game(tapTiming).params, lanes: 'two' } };
    expect(placePiece(tapTiming, t, 0, { at: 2, kind: 'note', lane: 1 })?.[0]?.pieces).toEqual([{ at: 2, kind: 'note', lane: 1 }]);
    expect(placePiece(tapTiming, t, 0, { at: 2, kind: 'note', lane: 2 })).toBeNull();
    expect(placePiece(tapTiming, t, 0, { at: 2, kind: 'note' })?.[0]?.pieces).toEqual([{ at: 2, kind: 'note', lane: 0 }]);
  });

  it('stops at the level’s and the game’s limits', () => {
    let g = game();
    for (const at of paintSpots(runner.paint!, 20)) {
      const next = placePiece(runner, g, 0, { at, kind: 'coins' });
      if (!next) break;
      g = { ...g, levels: next };
    }
    // A 20 s level has 36 spots (2 s to 19.5 s), all under the 40 a level holds.
    expect(g.levels[0]?.pieces).toHaveLength(36);
    expect(paintRules(runner, g, 0)).toMatchObject({ count: 36, total: 36, canPlace: true });
  });

  it('changes and removes the piece on a spot; clearing builds the level from its pattern again', () => {
    const g = painted([{ at: 2, kind: 'crate' }, { at: 4, kind: 'gap' }]);
    const changed = changePiece(runner, g, 0, 4, 0, 'tower');
    expect(pieceAt(changed?.[0], 4)?.kind).toBe('tower');
    expect(changePiece(runner, g, 0, 4, 0, 'gap')).toBeNull();
    const removed = removePiece(g, 0, 2);
    expect(removed?.[0]?.pieces).toEqual([{ at: 4, kind: 'gap' }]);
    expect(removePiece(g, 0, 3)).toBeNull();
    const emptied = removePiece({ ...g, levels: removed! }, 0, 4);
    expect(emptied?.[0]?.pieces).toEqual([]);
    expect(clearPainting(g, 0)?.[0]).toEqual({ pattern: 'flat', seed: 1 });
    expect(clearPainting(game(), 0)).toBeNull();
  });

  it('undoes and redoes, a new change dropping what could be redone, capped', () => {
    let h = historyOf('a');
    h = historyPush(h, 'b');
    h = historyPush(h, 'c');
    h = historyUndo(h);
    expect(h.present).toBe('b');
    h = historyUndo(h);
    expect(h.present).toBe('a');
    expect(historyUndo(h)).toBe(h);
    h = historyRedo(h);
    expect(h.present).toBe('b');
    h = historyPush(h, 'd');
    expect(h.future).toEqual([]);
    expect(historyRedo(h)).toBe(h);
    let long = historyOf(0);
    for (let i = 1; i <= HISTORY_MAX + 10; i += 1) long = historyPush(long, i);
    expect(long.past).toHaveLength(HISTORY_MAX);
  });

  it('draws a level’s timeline: its spots, lanes and where it starts in the run', () => {
    const g = { ...game(), levels: [{ pattern: 'flat', seed: 1 }, { pattern: 'hills', seed: 2, speed: 1.5, pieces: [{ at: 3, kind: 'crate' as const }] }] };
    const t = paintTimeline(runner, g, 1);
    expect(t).toMatchObject({ index: 1, seconds: 20, step: 0.5, lanes: 1, painted: true });
    expect(t?.spots.at(-1)).toBe(19.5);
    expect(levelStart(runner, g, 1)).toBe(20);
    expect(paintTimeline(quiz, game(quiz), 0)).toBeNull();
  });
});

describe('calm warnings before publish', () => {
  it('says what a variant leaves out: a bar without duck, a wide gap too wide for the jump', () => {
    const w = paintWarnings(runner, painted([{ at: 3, kind: 'bar' }, { at: 8, kind: 'wide-gap' }]));
    expect(w.map((x) => [x.kind, x.at])).toEqual([['needs', 3], ['needs', 8]]);
    expect(w[0]?.message).toBe('At 3 s: bar needs “Jump and duck” in How it plays. Left out until then.');
    expect(w[1]?.message).toBe('At 8 s: wide gap needs “Double jump” in How it plays. Left out until then.');
    expect(paintWarnings(runner, painted([{ at: 3, kind: 'bar' }], { move: 'duck' }))).toEqual([]);
  });

  it('says where two hazards are too close to land in between (coins and power-ups never count)', () => {
    const w = paintWarnings(runner, painted([{ at: 3, kind: 'crate' }, { at: 3.5, kind: 'crate' }, { at: 4, kind: 'coins' }, { at: 6, kind: 'crate' }]));
    expect(w).toEqual([{ level: 0, at: 3.5, kind: 'close', message: 'At 3.5 s: too close to the crate at 3 s to land in between.' }]);
    // Lighter gravity: a longer jump, so 1 s apart is too close too.
    expect(paintWarnings(runner, painted([{ at: 3, kind: 'crate' }, { at: 4, kind: 'crate' }], { gravity: 0.5 }))).toHaveLength(1);
    expect(paintWarnings(runner, painted([{ at: 3, kind: 'crate' }, { at: 4, kind: 'crate' }]))).toEqual([]);
  });

  it('says where notes are too close to tap both, land while a long note is held, or ride a lane the game lacks', () => {
    const base = game(tapTiming);
    const t = (pieces: PaintPiece[], params: Game['params']) => ({ ...base, params: { ...base.params, ...params }, levels: [{ pattern: 'steady', seed: 1, pieces }] });
    const w = paintWarnings(tapTiming, t([{ at: 2, kind: 'note', lane: 0 }, { at: 2, kind: 'note', lane: 1 }, { at: 3, kind: 'long', lane: 0 }, { at: 3.5, kind: 'note', lane: 1 }, { at: 5, kind: 'note', lane: 2 }], { lanes: 'two', holds: true }));
    expect(w.map((x) => [x.kind, x.at, x.lane])).toEqual([['lane', 5, 2], ['close', 2, 1], ['close', 3.5, 1]]);
    expect(w.find((x) => x.at === 3.5)?.message).toBe('At 3.5 s: lands while the long note of 3 s is held.');
  });
});

describe('randomGame paints and draws cards only when asked, always valid', () => {
  it('leaves every seed as before without `advanced`', () => {
    for (const m of MANIFESTS) for (const seed of [1, 2, 3, 40]) {
      const g = randomGame(m, seed);
      expect(hasPaintedLevels(g)).toBe(false);
      expect(g.rules).toBeUndefined();
    }
  });

  it('covers painted levels and cards across seeds, every game valid for the creator rules too', () => {
    let paintedSeen = 0;
    let cardsSeen = 0;
    for (const m of MANIFESTS) for (let seed = 1; seed <= 40; seed += 1) {
      const g = randomGame(m, seed, { advanced: true });
      const v = validateGame(m, g);
      expect(v.ok, v.ok ? '' : `${m.id} ${seed}: ${describeIssues(v.issues)}`).toBe(true);
      if (hasPaintedLevels(g)) paintedSeen += 1;
      if (g.rules?.length) cardsSeen += 1;
      if (!m.paint) expect(hasPaintedLevels(g)).toBe(false);
      if (!m.rules) expect(g.rules).toBeUndefined();
    }
    expect(paintedSeen).toBeGreaterThan(40);
    expect(cardsSeen).toBeGreaterThan(60);
  });

  it('draws the same advanced game for the same seed', () => {
    expect(randomGame(runner, 9, { advanced: true })).toEqual(randomGame(runner, 9, { advanced: true }));
  });
});
