import type { RuleCard } from '@sap/templates';
import type { BounceWord } from '../src/vocabulary';
import type { Card, Count, Effect, Path, Placement, Thing } from '../src/schema';
import { GROUND_TOP, RUNTIME, SOUND_MUSIC, artOf, cardSeconds, cardsOfLevels, groundThing, header, levelClocks, levelRandom, packOf, ruleMoments, side, type ConvertInput, type ConvertNote, type Converted, type LevelClock } from './common';

/**
 * Flick (v2.0 step 13): an Aim card per level (a table laid out at once, as v1 lays it: `v1Table`, the same draws in
 * the same order), the puck the shot (`falls`, a ball, Drag sideways → Aim), the goals ghost things a touch scores and
 * clears (the card is won when every goal is gone), the walls `still` blocks, the floor a ground strip, the shots
 * v1's (goals + 2), the level's seconds the card's limit. The v2 pull is a slingshot's (drag back, let go) where v1 aimed
 * sideways and timed a power meter, so the heights are fitted to what the v2 pull reaches: every rise from the launch
 * is scaled by the v2 shot's highest over v1's (gravity floaty, a mighty pull).
 */

const V1 = { w: 360, h: 640, puckR: 14, gravity: 900, goalW: 60 } as const;

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
export interface V1Table {
  goals: Array<{ x: number; y: number }>;
  walls: Rect[];
  shots: number;
  /** `moving`: each goal's swing (reach px, pace rad/s, phase). */
  swings: Array<{ home: number; reach: number; pace: number; phase: number }>;
  /** `wind`: px/s² sideways. */
  wind: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** One level's table as the engine lays it (`flick.ts` `layout`) at 360 by 640. */
export function v1Table(input: ConvertInput, level: LevelClock): V1Table {
  const { game } = input;
  const { w, h } = V1;
  const random = levelRandom(level);
  const launch = { x: w / 2, y: h * 0.86 - V1.puckR - 6 };
  const wallCount = clamp(Math.round(typeof game.params.walls === 'number' ? game.params.walls : 2), 0, 12);
  const farFrom = (x: number, y: number, points: ReadonlyArray<{ x: number; y: number }>, d: number) => points.every((p) => Math.hypot(p.x - x, p.y - y) >= d);
  const goals: Array<{ x: number; y: number }> = [];
  const walls: Rect[] = [];
  const goalCount = level.pattern === 'maze' ? 3 : level.pattern === 'corridor' ? 2 : 1;
  for (let i = 0; i < goalCount; i += 1) {
    for (let tries = 0; tries < 30; tries += 1) {
      const x = w * (0.18 + random() * 0.64);
      const y = h * (0.2 + random() * 0.3);
      if (farFrom(x, y, goals, 90)) {
        goals.push({ x, y });
        break;
      }
    }
  }
  if (level.pattern === 'corridor') for (const k of [0.33, 0.67]) walls.push({ x: w * k - 9, y: h * 0.4, w: 18, h: h * 0.3 });
  if (level.pattern === 'maze') for (let i = 0; i < 3; i += 1) walls.push({ x: w * (i % 2 === 0 ? 0.12 : 0.55) + i * 12, y: h * (0.34 + i * 0.12), w: w * 0.3, h: 14 });
  for (let i = 0; i < wallCount; i += 1) {
    for (let tries = 0; tries < 30; tries += 1) {
      const vertical = random() < 0.5;
      const ww = vertical ? 16 : 70 + random() * 50;
      const wh = vertical ? 80 + random() * 60 : 14;
      const x = w * 0.08 + random() * (w * 0.84 - ww);
      const y = h * 0.25 + random() * (h * 0.45 - wh);
      const cx = x + ww / 2;
      const cy = y + wh / 2;
      if (farFrom(cx, cy, goals, 60 + ww / 2) && Math.hypot(cx - launch.x, cy - launch.y) > 110 && walls.every((o) => cx < o.x - 20 || cx > o.x + o.w + 20 || cy < o.y - 20 || cy > o.y + o.h + 20)) {
        walls.push({ x, y, w: ww, h: wh });
        break;
      }
    }
  }
  const swings: V1Table['swings'] = [];
  if (game.params.moving === true) {
    for (const goal of goals) {
      const reach = w * (0.1 + random() * 0.1);
      swings.push({ home: clamp(goal.x, w * 0.12 + reach, w * 0.88 - reach), reach, pace: 0.8 + random() * 0.7, phase: random() * Math.PI * 2 });
    }
  }
  let wind = 0;
  if (game.params.wind === true) wind = (random() < 0.5 ? -1 : 1) * (110 + random() * 130);
  return { goals, walls, shots: goalCount + 2, swings, wind };
}

/** The highest a v1 puck rises (px) at the game's power, the meter full. */
export const v1Rise = (power: number): number => ((420 + 160 * power) ** 2) / (2 * V1.gravity);
/** The highest a v2 shot rises: a full pull, mighty, floaty gravity. */
export const V2_RISE = (RUNTIME.pullMax * RUNTIME.power.mighty) ** 2 / (2 * RUNTIME.gravity.floaty);
/** Where the puck rests on the v2 ground (its middle), and v1's launch spot's height. */
const V2_LAUNCH_Y = GROUND_TOP - side('small') / 2;
const V1_LAUNCH_Y = V1.h * 0.86 - V1.puckR - 6;

const TABLE_BOUNCE: Readonly<Record<string, BounceWord>> = { felt: 'some', ice: 'bouncy', sand: 'none' };
const BLOCK = side('small');

export function flick(input: ConvertInput): Converted {
  const { game } = input;
  const notes: ConvertNote[] = [];
  const levels = levelClocks(input);
  const power = typeof game.params.power === 'number' ? game.params.power : 3;
  const k = V2_RISE / v1Rise(Math.min(8, Math.max(0.5, power)));
  const y2 = (y: number) => V2_LAUNCH_Y - (V1_LAUNCH_Y - y) * k;
  const moving = game.params.moving === true;
  const counts: Count[] = [{ id: 'score', label: 'Score', start: 0, role: 'score' }];
  const things: Thing[] = [
    {
      id: 'puck',
      name: 'Puck',
      look: { art: artOf(game, 'puck', 'pack:hero'), size: 'small' },
      body: { is: 'falls', shape: 'ball' },
      control: [{ on: 'hdrag', does: 'aim' }],
      touch: [{ with: 'goal', then: { do: 'count', count: 'score', by: 10 }, other: 'vanishes' }],
      counts: ['score'],
    },
    { id: 'goal', name: 'Goal', look: { art: artOf(game, 'goal', 'pack:prop-1'), size: 'medium' }, body: { is: 'ghost' }, ...(moving ? { moves: { does: 'patrols', path: 'swing', play: 'repeat' } } : {}) },
    { id: 'wall', name: 'Wall', look: { art: artOf(game, 'wall', 'pack:tile'), size: 'small' }, body: { is: 'still', shape: 'box' } },
    groundThing('pack:tile-2', 'Floor'),
  ];
  const paths: Path[] = [];
  if (moving) {
    // One swing for every goal (a thing's path is the thing's, not a placement's): v1's mean reach and pace.
    const reach = V1.w * 0.15;
    const pace = 1.15;
    const period = (2 * Math.PI) / pace;
    const points = Array.from({ length: 24 }, (_, i) => {
      const t = (period * i) / 24;
      return { t: Math.round(t * 1000), dx: Math.round(reach * Math.sin(pace * t)), dy: 0 };
    });
    points.push({ t: Math.round(period * 1000), dx: 0, dy: 0 });
    paths.push({ id: 'swing', points });
    notes.push({ key: 'flick.moving', text: 'The goals all swing alike (v1: each its own reach and pace).' });
  }

  const clocks = cardsOfLevels(levels.map((l) => [l]));
  const effectOf = (r: RuleCard): Effect | null =>
    r.effect === 'sky' ? { do: 'sky', to: r.to === 'night' ? 'night' : r.to === 'dusk' ? 'dusk' : 'day' } : r.effect === 'sounds' ? { do: 'music', to: SOUND_MUSIC[r.to ?? ''] ?? 'party' } : null;
  for (const r of game.rules ?? []) if (r.effect === 'boss') notes.push({ key: 'rules.flick-boss', text: 'A boss wall rule card is left out (v1 raised a wall beside the next goal).' });
  const moments = ruleMoments({ rules: (game.rules ?? []).filter((r) => r.effect !== 'boss'), cards: clocks, effectOf, counts: { score: 'score' }, notes });

  let wide = false;
  const cards: Card[] = levels.map((level, i) => {
    const table = v1Table(input, level);
    const put: Placement[] = [
      { of: 'puck', x: V1.w / 2 - BLOCK / 2, y: GROUND_TOP - BLOCK },
      { of: 'ground', x: 0, y: GROUND_TOP },
    ];
    for (const goal of table.goals) put.push({ of: 'goal', x: Math.round(goal.x - side('medium') / 2), y: Math.round(y2(goal.y) - side('medium') / 2) });
    // A wall as a row or a column of blocks covering its rectangle (the walls' heights fitted like the goals').
    for (const wall of table.walls) {
      const top = y2(wall.y);
      const bottom = y2(wall.y + wall.h);
      const cols = Math.max(1, Math.round(wall.w / BLOCK));
      const rows = Math.max(1, Math.round((bottom - top) / BLOCK));
      const x0 = wall.x + wall.w / 2 - (cols * BLOCK) / 2;
      const y0 = (top + bottom) / 2 - (rows * BLOCK) / 2;
      for (let c = 0; c < cols; c += 1) for (let r = 0; r < rows; r += 1) if (put.length < 60) put.push({ of: 'wall', x: Math.round(x0 + c * BLOCK), y: Math.round(y0 + r * BLOCK) });
    }
    if (table.wind !== 0) wide = true;
    return {
      id: `level-${i + 1}`,
      kind: 'aim',
      name: `Level ${i + 1}`,
      shots: Math.min(10, table.shots),
      power: 'mighty',
      put,
      ...(moments[i]?.length ? { moments: moments[i] } : {}),
      goal: { kind: 'clear', thing: 'goal' },
      limit: cardSeconds(level.seconds),
    } satisfies Card;
  });
  if (wide) notes.push({ key: 'flick.wind', text: 'The wind is left out: the v2 runtime has no wind yet.' });
  if (game.params['tilt-assist'] === true) notes.push({ key: 'flick.tilt', text: 'Tilt steering is left out: the shot flies free.' });
  notes.push({ key: 'flick.pull', text: 'The puck is pulled back and let go like a slingshot (v1: aimed sideways, the power on a meter); a goal counts on any touch.' });
  notes.push({ key: 'flick.walls', text: 'The screen has no side walls or ceiling to bank off: a shot that leaves it is over.' });
  notes.push({ key: 'flick.score', text: 'A goal scores 10 (v1: 10 times the banks, and 5 a shot left).' });
  const studio = cards.length > 8;
  if (studio) notes.push({ key: 'flick.levels', text: `${cards.length} levels are ${cards.length} cards: the game keeps the Studio tier's room (a free game holds 8).` });
  return {
    deck: {
      ...header(game, { pack: packOf(game, ['puck', 'goal', 'wall']), ...(studio ? { tier: 'studio' as const } : {}) }),
      dials: { gravity: 'floaty', bounce: TABLE_BOUNCE[String(game.params.table ?? 'felt')] ?? 'some' },
      counts,
      things,
      ...(paths.length ? { paths } : {}),
      cards,
    },
    notes,
  };
}
