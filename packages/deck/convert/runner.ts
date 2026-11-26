import { playablePieces, type RuleCard } from '@sap/templates';
import type { Count, Effect, Spawner, Thing, TouchRule } from '../src/schema';
import {
  GROUND_TOP,
  RUNTIME,
  artOf,
  beatOf,
  cardSeconds,
  cardsOfLevels,
  groundThing,
  header,
  hidden,
  joinLevels,
  levelClocks,
  levelRandom,
  packOf,
  ruleMoments,
  SOUND_MUSIC,
  side,
  type Card,
  type ConvertInput,
  type ConvertNote,
  type Converted,
  type LevelClock,
} from './common';

/**
 * The runner (v2.0 step 13): ONE Run card on one clock for the whole game (its levels joined; a new card only past
 * the 120 s a recorded beat holds), so the score, the coins and the rule cards' clock run on as in v1. The hero `falls`
 * with Tap → Jump and Hold → Jump (v1's hold jumps when it starts too; `move: duck` makes the hold a duck), on a
 * ground strip that laps; everything on the track is LAID by beats on the hero's track (the rhythm runner's seam,
 * v2.0 step 10a): a beat's tap is the moment to jump, the runtime lays the copy where the jump's apex is, so every
 * crate, gap, coin and power-up comes at the second it came in v1. The v1 track is rebuilt here from the level's
 * pattern and seed exactly as the engine builds it ahead of the runner (`v1Track`: the same draws in the same order),
 * then read on the clock; a painted level's pieces come at their own seconds.
 */

/** v1's runner numbers (`@sap/engine` `runner.ts`): the track is built in these. */
const V1 = { runnerX: 0.22, groundY: 0.74, jumpHeight: 105, crateW: 30, barGap: 28, powerEvery: 7, w: 360, h: 640, ahead: 400 } as const;

/** What the v1 track holds, on the run's clock (seconds): when the runner's middle reaches its middle. */
export interface TrackPiece {
  t: number;
  kind: 'crate' | 'block' | 'bar' | 'gap' | 'coin' | 'shield' | 'magnet' | 'slow' | 'boss';
  /** A cluster's or a gap's length, in seconds of running. */
  seconds: number;
  /** A coin's height over the ground (v1 pixels, which are world units at 360 wide). */
  height: number;
  /** A wide gap (the double jump's) or a cluster v1's demo player held over. */
  wide?: boolean;
}

interface Track {
  pieces: TrackPiece[];
  /** Seconds the v1 run lasts (its levels' seconds). */
  end: number;
}

/** The v1 run's speed (px/s) at `t` and the distance run by then (the engine's `speed()` and its integral `reach`). */
function clockOf(levels: readonly LevelClock[], speedParam: number) {
  const base = speedParam * 62;
  const levelAt = (t: number) => levels.find((l) => t < l.start + l.seconds) ?? levels[levels.length - 1];
  const speedAt = (t: number) => {
    const l = levelAt(t);
    if (!l) return base;
    const p = Math.min(1, Math.max(0, (t - l.start) / l.seconds));
    return base * l.speed * (1 + 0.25 * p);
  };
  const reach = (l: LevelClock, a: number) => base * l.speed * (a + (0.125 * a * a) / Math.max(1e-6, l.seconds));
  const distAt = (t: number) => {
    let d = 0;
    for (const l of levels) {
      if (t <= l.start) break;
      d += reach(l, Math.min(t - l.start, l.seconds));
    }
    // Past the last level the pace stays at its end.
    const last = levels[levels.length - 1];
    if (last && t > last.start + last.seconds) d += (t - last.start - last.seconds) * base * last.speed * 1.25;
    return d;
  };
  /** When the runner has run `d` (0 before it starts). */
  const timeAt = (d: number) => {
    if (d <= 0) return 0;
    let lo = 0;
    let hi = 1;
    while (distAt(hi) < d && hi < 1e5) hi *= 2;
    for (let i = 0; i < 60; i += 1) {
      const mid = (lo + hi) / 2;
      if (distAt(mid) < d) lo = mid;
      else hi = mid;
    }
    return hi;
  };
  return { levelAt, speedAt, distAt, timeAt };
}

/**
 * The v1 track as the engine builds it (`runner.ts` `addPiece` and its helpers, at a 360 by 640 canvas: a v1 pixel is a
 * world unit): each piece is built when the runner is `w + 400` px before it, at the speed and with the level's random
 * stream of that moment. Heights are read only for coins (the v2 ground is flat). Rule cards are not run here (a speed
 * card changes v1's pace after the fact; the boss and the power-ups of time and level cards are added by `runner`).
 */
export function v1Track(input: ConvertInput): Track {
  const { game, manifest } = input;
  const levels = levelClocks(input);
  const end = levels.reduce((s, l) => s + l.seconds, 0);
  const num = (id: string, fallback: number) => (typeof game.params[id] === 'number' ? (game.params[id] as number) : fallback);
  const speedParam = Math.min(20, Math.max(1, num('speed', 6) || 6));
  const gravity = Math.min(3, Math.max(0.3, num('gravity', 1) || 1)) * 1500;
  const coinsOn = game.params.coins === true;
  const move = String(game.params.move ?? 'jump');
  const ducks = move === 'duck';
  const doubles = move === 'double-jump';
  const style = String(game.params.obstacles ?? 'crates');
  const powerChoice = String(game.params.powerup ?? 'none');
  const powerKind = powerChoice === 'shield' || powerChoice === 'magnet' || powerChoice === 'slow' ? powerChoice : null;
  const jumpAir = 2 * Math.sqrt((2 * V1.jumpHeight) / gravity);
  const painted = game.levels.map((_, i) => playablePieces(manifest, game, i));
  const clock = clockOf(levels, speedParam);
  const startX = V1.w * V1.runnerX;
  const xTime = (x: number) => clock.timeAt(x - startX);

  const pieces: TrackPiece[] = [];
  let genX = 0;
  let level = levels[0] as LevelClock;
  let random = levelRandom(level);
  let nextPowerX = 0;
  let lastH = 0;

  const addSegment = (length: number, h: number) => {
    genX += length;
    lastH = h;
  };
  const coinArc = (x: number, span: number, top: number) => {
    if (!coinsOn) return;
    const n = 3 + Math.floor(random() * 2);
    for (let i = 0; i < n; i += 1) {
      const k = n === 1 ? 0.5 : i / (n - 1);
      pieces.push({ t: xTime(x + k * span), kind: 'coin', seconds: 0, height: top + Math.sin(k * Math.PI) * 40 });
    }
  };
  const obstacles = (given: number, tall: boolean) => {
    const w = V1.crateW;
    const count = style === 'rows' ? Math.max(given, 3 + Math.floor(random() * 3)) : given;
    const stack = style === 'towers' ? 2 : 1;
    const x0 = genX + 20;
    random();
    random();
    const width = count * (w + 2) - 2;
    const t = xTime(x0 + width / 2);
    pieces.push({ t, kind: stack === 2 || tall ? 'block' : 'crate', seconds: width / clock.speedAt(t), height: 0, ...(count > 1 ? { wide: true } : {}) });
    return x0 + count * (w + 2);
  };
  const bar = () => {
    const x0 = genX + 20;
    random();
    pieces.push({ t: xTime(x0 + 17), kind: 'bar', seconds: 34 / clock.speedAt(xTime(x0)), height: 0 });
    return x0 + 34;
  };
  const power = (v: number) => {
    if (!powerKind || genX < nextPowerX) return;
    pieces.push({ t: xTime(genX + v * 0.6), kind: powerKind, seconds: 0, height: 44 });
    nextPowerX = genX + v * (V1.powerEvery * (0.8 + random() * 0.4));
  };
  const nextPaintedStart = (t: number) => {
    for (const l of levels) if (painted[l.index] && l.start > t + 1e-9) return l.start;
    return null;
  };

  const addPiece = (t: number) => {
    const v = clock.speedAt(t);
    const p = painted[level.index];
    if (p) {
      // A painted level is laid from its pieces (below); its stretch of track holds nothing else.
      addSegment(Math.max(40, v), 0);
      return;
    }
    const paintedNext = nextPaintedStart(t);
    if (paintedNext !== null && paintedNext - t < 2.6 + (V1.w + V1.ahead - startX) / v) {
      addSegment(Math.max(40, v), 0);
      return;
    }
    power(v);
    const run = v * (0.85 + random() * 0.75);
    if (ducks && level.pattern !== 'gaps' && random() < 0.34) {
      addSegment(run, lastH);
      const end = bar();
      addSegment(end - genX + 40, lastH);
      return;
    }
    if (level.pattern === 'hills') {
      const step = [-36, 0, 36][Math.floor(random() * 3)] ?? 0;
      const h = Math.min(72, Math.max(0, lastH + step));
      const length = v * (0.7 + random() * 0.6);
      addSegment(length, h);
      if (random() < 0.55) {
        const given = random() < 0.25 ? 2 : 1;
        const end = obstacles(given, random() < 0.3);
        const width = end - genX + 40;
        addSegment(width, h);
        coinArc(genX - width - 20, width + 40, 70);
      } else if (h > 0 && random() < 0.5) coinArc(genX - length * 0.6, length * 0.4, 50);
      return;
    }
    if (level.pattern === 'gaps') {
      addSegment(run, 0);
      if (random() < 0.25) {
        const end = obstacles(1, false);
        addSegment(end - genX + 40, 0);
      }
      const wide = doubles && random() < 0.5;
      const hole = wide ? v * jumpAir * (1.05 + random() * 0.25) : v * jumpAir * (0.3 + random() * 0.25);
      const tc = xTime(genX + hole / 2);
      pieces.push({ t: tc, kind: 'gap', seconds: hole / clock.speedAt(tc), height: 0, ...(wide ? { wide: true } : {}) });
      random();
      if (!wide) random();
      coinArc(genX - 20, hole + 40, 80);
      genX += hole;
      addSegment(v * 0.5, 0);
      return;
    }
    addSegment(run, 0);
    const count = random() < 0.3 ? 2 : random() < 0.08 && level.index > 0 ? 3 : 1;
    const tall = random() < 0.35;
    const end = obstacles(count, tall);
    const width = end - genX + 40;
    addSegment(width, 0);
    if (random() < 0.5) coinArc(genX - width - 30, width + 60, 95);
  };

  // The start: the runner on screen, the first hazard nearly two seconds away; the first power-up after four.
  addSegment(startX + clock.speedAt(0) * 1.8, 0);
  nextPowerX = clock.speedAt(0) * 4;
  for (let guard = 0; guard < 20_000; guard += 1) {
    const built = clock.timeAt(genX - (V1.w + V1.ahead));
    if (built >= end) break;
    const now = clock.levelAt(built) as LevelClock;
    if (now.index !== level.index) {
      level = now;
      random = levelRandom(level);
    }
    addPiece(built);
  }
  // A painted level's pieces, at their seconds (the runner meets each `at` seconds into the level: `reach`).
  painted.forEach((list, i) => {
    const l = levels[i];
    if (!list || !l) return;
    for (const piece of list) {
      const t = l.start + piece.at;
      const v = clock.speedAt(t);
      const kind = piece.kind;
      if (kind === 'crate') pieces.push({ t: t + 15 / v, kind: 'crate', seconds: 30 / v, height: 0 });
      else if (kind === 'row') pieces.push({ t: t + 63 / v, kind: 'crate', seconds: 126 / v, height: 0, wide: true });
      else if (kind === 'tower') pieces.push({ t: t + 15 / v, kind: 'block', seconds: 30 / v, height: 0 });
      else if (kind === 'bar') pieces.push({ t: t + 17 / v, kind: 'bar', seconds: 34 / v, height: 0 });
      else if (kind === 'gap' || kind === 'wide-gap') {
        const wide = kind === 'wide-gap';
        const air = jumpAir * (wide ? 1.15 : 0.42);
        pieces.push({ t: t + air / 2, kind: 'gap', seconds: air, height: 0, ...(wide ? { wide: true } : {}) });
      } else if (kind === 'coins') for (let k = 0; k < 4; k += 1) pieces.push({ t: t + (k * 36) / v, kind: 'coin', seconds: 0, height: 30 + Math.sin((k / 3) * Math.PI) * 24 });
      else if (kind === 'shield' || kind === 'magnet' || kind === 'slow') pieces.push({ t, kind, seconds: 0, height: 44 });
    }
  });
  pieces.sort((a, b) => a.t - b.t);
  return { pieces: pieces.filter((p) => p.t < end), end };
}

/** The hero's jump in the v2 runtime: the gravity dial stays normal (a jump about v1's 105 px high), a light game's hero is feather-weight. */
export function heroWeight(gravityParam: number): 'feather' | 'normal' {
  return gravityParam < 0.85 ? 'feather' : 'normal';
}
/** Seconds from a tap to the jump's apex (`@sap/runtime` `jumpApex`), where a laid copy's middle is put. */
export const apexOf = (weight: 'feather' | 'normal'): number => (RUNTIME.jumpSpeed * RUNTIME.weightVerb[weight]) / RUNTIME.gravity.normal;

const PACE = RUNTIME.pace.hectic;

/**
 * The lanes a Run card's track is laid on, a spawner each: its thing, where the copy's top edge sits, and the row. The
 * runtime lays a tap's FIRST copy at the jump's apex; a row of two is moved back half a copy (`at.x`) so the apex is over
 * its middle. A gap is ONE ghost pit as wide as the v1 hole (medium or big: a row would put the apex over its first tile
 * and the landing on its last).
 */
const LANES = {
  crate: { thing: 'crate', top: GROUND_TOP - side('small'), copies: 1, atX: 0 },
  crates: { thing: 'crate', top: GROUND_TOP - side('small'), copies: 2, atX: -side('small') / 2 },
  block: { thing: 'block', top: GROUND_TOP - side('medium'), copies: 1, atX: 0 },
  // A hanging bar: its foot `BAR_GAP` (28) over the ground, so a standing hero (40 high) hits it and a ducking one passes.
  bar: { thing: 'bar', top: GROUND_TOP - 28 - side('big'), copies: 1, atX: 0 },
  // A pit sunk into the ground strip, a few units over its top, so a runner on the ground touches it.
  gap: { thing: 'gap', top: GROUND_TOP - 3, copies: 1, atX: 0 },
  'wide-gap': { thing: 'wide-gap', top: GROUND_TOP - 3, copies: 1, atX: 0 },
  // Coins a runner on the ground takes (v1: under 54 px high), and the ones a jump takes.
  'coin-low': { thing: 'coin', top: GROUND_TOP - 45 - side('tiny') / 2, copies: 1, atX: 0 },
  'coin-high': { thing: 'coin', top: GROUND_TOP - 95 - side('tiny') / 2, copies: 1, atX: 0 },
  shield: { thing: 'shield', top: GROUND_TOP - 44 - side('small') / 2, copies: 1, atX: 0 },
  magnet: { thing: 'magnet', top: GROUND_TOP - 44 - side('small') / 2, copies: 1, atX: 0 },
  slow: { thing: 'slow', top: GROUND_TOP - 44 - side('small') / 2, copies: 1, atX: 0 },
  // v1's boss crate is 64 by 60: a tall crate's size.
  boss: { thing: 'boss', top: GROUND_TOP - side('medium'), copies: 1, atX: 0 },
} as const;
type LaneKey = keyof typeof LANES;
/** A card holds 8 spawners: past them, these lanes fold into the next (noted), in this order. */
const FOLDS: ReadonlyArray<[LaneKey, LaneKey]> = [
  ['coin-high', 'coin-low'],
  ['crates', 'crate'],
  ['wide-gap', 'gap'],
  ['magnet', 'shield'],
  ['slow', 'shield'],
];
/** A v1 hole wider than this (world units at the v2 pace) is a big pit, else a medium one. */
const WIDE_GAP = 80;

/** The lane a piece is laid on. */
function laneOf(p: TrackPiece): LaneKey {
  if (p.kind === 'coin') return p.height < 54 ? 'coin-low' : 'coin-high';
  if (p.kind === 'crate') return p.seconds * PACE >= side('small') * 1.5 ? 'crates' : 'crate';
  if (p.kind === 'gap') return p.seconds * PACE >= WIDE_GAP ? 'wide-gap' : 'gap';
  return p.kind;
}
/** Half a jump hazard's length plus half the hero's, in seconds at the v2 pace (null: not a hazard a jump clears). */
const JUMP_HALF: Partial<Record<LaneKey, number>> = {
  crate: (side('small') / 2 + 20) / PACE,
  crates: (side('small') + 20) / PACE,
  block: (side('medium') / 2 + 20) / PACE,
  gap: (side('medium') / 2 + 20) / PACE,
  'wide-gap': (side('big') / 2 + 20) / PACE,
  boss: (side('medium') / 2 + 20) / PACE,
};

/**
 * The v2 jump's fit (v2.0 step 13): v1's jump is longer and can be held higher, so two hazards v1 cleared with one jump,
 * or with a jump on each, can sit too close for the v2 hero, who jumps only from the ground: the second would come while
 * it is still in the air, or before it can jump again. Such a hazard moves to the nearer place that plays: inside the
 * same jump (over before 80% of the way down) or just after the landing. Returns the pieces in time order and how many moved.
 */
export function fitJumps(pieces: readonly TrackPiece[], apex: number): { pieces: TrackPiece[]; moved: number } {
  const out = pieces.map((p) => ({ ...p })).sort((a, b) => a.t - b.t);
  let jump: number | null = null;
  let moved = 0;
  for (const p of out) {
    const half = JUMP_HALF[laneOf(p)];
    if (half === undefined) continue;
    if (jump === null || p.t >= jump + 2 * apex + 0.05) {
      jump = p.t;
      continue;
    }
    const inside: number = jump + apex * 0.8 - half;
    if (p.t <= inside) continue;
    const later: number = jump + 2 * apex + 0.05;
    moved += 1;
    if (p.t - inside < later - p.t) p.t = inside;
    else {
      p.t = later;
      jump = later;
    }
  }
  return { pieces: out.sort((a, b) => a.t - b.t), moved };
}

export function runner(input: ConvertInput): Converted {
  const { game } = input;
  const notes: ConvertNote[] = [];
  const track = v1Track(input);
  const levels = levelClocks(input);
  const gravityParam = typeof game.params.gravity === 'number' ? game.params.gravity : 1;
  const weight = heroWeight(gravityParam);
  const apex = apexOf(weight);
  const move = String(game.params.move ?? 'jump');
  const rules = game.rules ?? [];

  // Bosses and power-ups that time and level cards ask for: on the track at the second they fire (a boss built into the
  // next stretch, about 1.8 s ahead, as v1 builds it).
  const pieces = [...track.pieces];
  const fireTimes = (rule: RuleCard): number[] => {
    if (rule.when === 'time') {
      const out = [rule.value];
      if (rule.cooldown) for (let t = rule.value + rule.cooldown; t < track.end; t += rule.cooldown) out.push(t);
      return out;
    }
    if (rule.when === 'level') return [levels[rule.value - 1]?.start ?? Infinity];
    return [];
  };
  for (const rule of rules) if (rule.effect === 'boss') for (const t of fireTimes(rule)) if (t + 1.8 < track.end) pieces.push({ t: t + 1.8, kind: 'boss', seconds: 64 / PACE, height: 0 });
  pieces.sort((a, b) => a.t - b.t);

  const kinds = new Set(pieces.map((p) => p.kind));
  const powers = (['shield', 'magnet', 'slow'] as const).filter((k) => kinds.has(k) || rules.some((r) => r.effect === 'power' && r.to === k));
  const coinsCounted = rules.some((r) => r.when === 'coins');
  const countBoss = rules.some((r) => r.effect === 'boss' && (r.when === 'score' || r.when === 'coins'));

  // The counts: the score is how far the runner got plus its coins (a `distance` count a touch adds to: v1's score is
  // the distance over 40 plus 5 a coin), a hidden life (a crash ends the run; a shield is one more), the coins taken
  // when a rule card counts them.
  const counts: Count[] = [
    { id: 'score', label: 'Score', start: 0, role: 'distance' },
    hidden({ id: 'lives', label: 'Lives', start: 1, role: 'lives', max: powers.includes('shield') ? 2 : 1 }),
    ...(coinsCounted ? [hidden({ id: 'coins', label: 'Coins', start: 0, role: 'own' })] : []),
  ];

  const crash: Effect = { do: 'count', count: 'lives', by: -1 };
  const heroTouch: TouchRule[] = [];
  if (kinds.has('coin')) {
    heroTouch.push({ with: 'coin', then: { do: 'count', count: 'score', by: 5 }, ...(coinsCounted ? {} : { other: 'vanishes' as const }) });
    if (coinsCounted) heroTouch.push({ with: 'coin', then: { do: 'count', count: 'coins', by: 1 }, other: 'vanishes' });
  }
  if (powers.includes('shield')) heroTouch.push({ with: 'shield', then: { do: 'count', count: 'lives', by: 1 }, other: 'vanishes' });
  if (powers.includes('magnet')) heroTouch.push({ with: 'magnet', then: { do: 'count', count: 'score', by: 10 }, other: 'vanishes' });
  if (powers.includes('slow')) heroTouch.push({ with: 'slow', then: { do: 'slowmo', seconds: 4 } }, { with: 'slow', then: { do: 'count', count: 'score', by: 10 }, other: 'vanishes' });

  const hero: Thing = {
    id: 'runner',
    name: 'Runner',
    look: { art: artOf(game, 'runner', 'pack:hero'), size: 'small' },
    body: { is: 'falls', ...(weight === 'feather' ? { weight } : {}) },
    control: [
      { on: 'tap', does: 'jump' },
      { on: 'hold', does: move === 'duck' ? 'duck' : 'jump' },
    ],
    ...(heroTouch.length ? { touch: heroTouch } : {}),
    counts: ['score'],
  };
  const obstacleArt = artOf(game, 'obstacle', 'pack:tile');
  const hazard = (id: string, name: string, size: 'small' | 'medium' | 'big', art: string, then: Effect = crash): Thing => ({
    id,
    name,
    look: { art, size },
    body: { is: 'ghost' },
    touch: [{ with: 'runner', then }],
  });
  const things: Thing[] = [hero, groundThing(artOf(game, 'ground', 'pack:tile-2'))];
  if (kinds.has('crate')) things.push(hazard('crate', 'Crate', 'small', obstacleArt));
  if (kinds.has('block')) things.push(hazard('block', 'Tall Crate', 'medium', obstacleArt));
  if (kinds.has('bar')) things.push(hazard('bar', 'Bar', 'big', obstacleArt));
  if (kinds.has('gap')) {
    things.push(hazard('gap', 'Gap', 'medium', 'pack:tile-2', { do: 'lose' }));
    if (pieces.some((p) => p.kind === 'gap' && p.seconds * PACE >= WIDE_GAP)) things.push(hazard('wide-gap', 'Wide Gap', 'big', 'pack:tile-2', { do: 'lose' }));
  }
  if (kinds.has('boss') || countBoss) things.push(hazard('boss', 'Boss Crate', 'medium', obstacleArt));
  if (kinds.has('coin')) things.push({ id: 'coin', name: 'Coin', look: { art: artOf(game, 'coin', 'pack:prop-1'), size: 'tiny' }, body: { is: 'ghost' } });
  const powerArt = { shield: 'pack:prop-2', magnet: 'pack:prop-3', slow: 'pack:ui-star' } as const;
  const powerName = { shield: 'Shield', magnet: 'Magnet', slow: 'Slow-mo' } as const;
  for (const k of powers) things.push({ id: k, name: powerName[k], look: { art: powerArt[k], size: 'small' }, body: { is: 'ghost' } });

  // The cards: the levels joined on one clock, a new card past 120 s (a beat's length).
  // (115 s: a beat holds 120 s, and each ends on a mark a second past its card, so it never starts again on the card.)
  const groups = joinLevels(levels, 115);
  const clocks = cardsOfLevels(groups);
  const effectOf = (rule: RuleCard): Effect | null => {
    switch (rule.effect) {
      case 'speed':
        return { do: 'speed', to: rule.to === 'slower' ? 'slower' : 'faster' };
      case 'sky':
        return { do: 'sky', to: rule.to === 'night' ? 'night' : rule.to === 'dusk' ? 'dusk' : 'day' };
      case 'sounds':
        return { do: 'music', to: SOUND_MUSIC[rule.to ?? ''] ?? 'party' };
      case 'boss':
        // A time or level card's boss is on the track (above); a count card's switches the boss spawner on.
        return rule.when === 'score' || rule.when === 'coins' ? { do: 'spawner', spawner: 'boss-c', set: 'on' } : null;
      case 'power':
        return rule.to === 'shield' ? { do: 'count', count: 'lives', by: 1 } : rule.to === 'magnet' ? { do: 'count', count: 'score', by: 10 } : rule.to === 'slow' ? { do: 'slowmo', seconds: 4 } : null;
      default:
        return null;
    }
  };
  const ruleList = rules.filter((r) => !(r.effect === 'boss' && (r.when === 'time' || r.when === 'level')));
  const moments = ruleMoments({ rules: ruleList, cards: clocks, effectOf, counts: { score: 'score', ...(coinsCounted ? { coins: 'coins' } : {}) }, notes });

  const beats: NonNullable<ReturnType<typeof beatOf>>[] = [];
  const cards: Card[] = clocks.map((clock, ci) => {
    const fitted = fitJumps(
      pieces.filter((p) => p.t >= clock.start && p.t < clock.start + clock.seconds),
      apex,
    );
    if (fitted.moved) notes.push({ key: 'runner.fit', text: `${fitted.moved} hazard${fitted.moved === 1 ? '' : 's'} moved a little so one v2 jump clears each (v1's jump is longer).` });
    const local = fitted.pieces.filter((p) => p.t < clock.start + clock.seconds);
    const lanes = new Map<LaneKey, Array<{ t: number; hold?: number }>>();
    // A lane's tap: the jump that clears it (its middle comes `apex` after: the runtime lays it there).
    const lay = (key: LaneKey, t: number) => {
      const lane = LANES[key];
      const list = lanes.get(key) ?? [];
      list.push({ t: t - clock.start - apex, ...(lane.copies > 1 ? { hold: ((lane.copies - 1) * side('small')) / PACE } : {}) });
      lanes.set(key, list);
    };
    for (const p of local) lay(laneOf(p), p.t);
    // Past 8 spawners (one kept for a count card's boss), lanes fold into another.
    const room = countBoss ? 7 : 8;
    for (const [from, to] of FOLDS) {
      if (lanes.size <= room) break;
      const moved = lanes.get(from);
      if (!moved) continue;
      lanes.delete(from);
      lanes.set(to, [...(lanes.get(to) ?? []), ...moved].sort((a, b) => a.t - b.t));
      notes.push({ key: 'runner.folds', text: `On card ${ci + 1}, ${from.replace('-', ' ')}s come as ${to.replace('-', ' ')}s: a card holds 8 spawners.` });
    }
    // The lanes share beats, three lanes a beat and at most 256 taps (a deck holds 16 beats).
    const spawners: Spawner[] = [];
    let group: Array<[LaneKey, Array<{ t: number; hold?: number }>]> = [];
    const flush = () => {
      if (!group.length) return;
      // The mark a second past the card's end: the beat's cycle (it starts again after its last tap) never comes on the card.
      const mark = { t: Math.ceil(clock.seconds) + 1, lane: 0 };
      const beat = beatOf(`c${ci + 1}-b${beats.filter((x) => x.id.startsWith(`c${ci + 1}-`)).length + 1}`, [...group.flatMap(([, taps], lane) => taps.map((x) => ({ ...x, lane }))), mark]);
      if (beat && beats.length < 16) {
        beats.push(beat);
        group.forEach(([key], lane) => {
          const l = LANES[key];
          spawners.push({ id: key, thing: l.thing, from: 'right', beat: beat.id, lane, at: { x: l.atX, y: Math.round(l.top) }, cap: l.thing === 'coin' ? 24 : 12 });
        });
      } else notes.push({ key: 'runner.beats', text: `Part of card ${ci + 1}'s track is left out: a game holds 16 beats.` });
      group = [];
    };
    for (const [key, raw] of lanes) {
      const taps = raw.filter((x) => x.t >= 0);
      if (!taps.length) continue;
      if (spawners.length + group.length >= room) {
        notes.push({ key: 'runner.spawners', text: `"${key}" is left out of card ${ci + 1}: a card holds 8 spawners.` });
        continue;
      }
      if (group.length >= 3 || group.reduce((n, [, t]) => n + t.length, 0) + taps.length > 256) flush();
      group.push([key, taps]);
    }
    flush();
    if (countBoss) spawners.push({ id: 'boss-c', thing: 'boss', from: 'right', rhythm: 'rarely', at: { x: 0, y: LANES.boss.top }, cap: 1, on: false });
    return {
      id: clocks.length > 1 ? `run-${ci + 1}` : 'run',
      kind: 'run',
      name: clocks.length > 1 ? `Part ${ci + 1}` : 'The run',
      scroll: 'right',
      screens: 2,
      put: [
        { of: 'runner', x: 60, y: GROUND_TOP - side('small') },
        { of: 'ground', x: 0, y: GROUND_TOP },
      ],
      ...(spawners.length ? { spawners } : {}),
      ...(moments[ci]?.length ? { moments: moments[ci] } : {}),
      goal: { kind: 'survive', seconds: cardSeconds(clock.seconds) },
    } satisfies Card;
  });

  if (levels.some((l) => l.pattern === 'hills')) notes.push({ key: 'runner.hills', text: 'The hills are flat ground: a Run card has no slopes; their crates and coins come as before.' });
  if (pieces.some((p) => p.kind === 'gap' && p.seconds * PACE > side('big'))) notes.push({ key: 'runner.wide-gaps', text: 'The widest gaps are narrowed to what one jump clears (no double jump in the v2 runtime).' });
  if (move === 'double-jump') notes.push({ key: 'runner.double-jump', text: 'The double jump is one jump: the v2 Jump has no second jump in the air.' });
  if (move === 'duck') notes.push({ key: 'runner.duck', text: 'Ducking is a hold (v1: a tap on the lower half); a bar can also be jumped.' });
  if (powers.includes('magnet')) notes.push({ key: 'runner.magnet', text: 'A magnet scores its points but pulls no coins in.' });
  if (powers.includes('shield')) notes.push({ key: 'runner.shield', text: 'A shield is one more life, kept until a crash (v1: a bubble for 12 s).' });
  if (track.pieces.some((p) => p.kind === 'crate' && p.seconds * PACE > side('small') * 2.5)) notes.push({ key: 'runner.rows', text: 'A row of crates is at most two crates long.' });
  notes.push({ key: 'runner.score', text: 'The score is the metres run plus 5 a coin (v1: 1 a 40 px plus 5 a coin).' });

  const theme = String(game.params.theme ?? 'day');
  return {
    deck: {
      ...header(game, { pack: packOf(game, ['runner', 'obstacle', 'coin']) }),
      dials: { gravity: 'normal', speed: 'hectic', timeOfDay: theme === 'night' ? 'night' : theme === 'dusk' ? 'dusk' : 'day' },
      counts,
      things,
      ...(beats.length ? { beats } : {}),
      cards,
    },
    notes,
  };
}

