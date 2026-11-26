import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Deck } from '@sap/deck';
import { convertGame } from '@sap/deck/convert';
import { getTemplate, type GameInput } from '@sap/engine';
import { harness, type Harness } from '@sap/engine/testing';
import { Sim, type SimInput } from '@sap/runtime';
import { getManifest, validateGame, type Game } from '@sap/templates';

/**
 * The dual-runtime diff (v2.0 step 13): a v1 game played on the v1 engine (its harness, 360 by 640, 1/60 s frames) and its
 * converted deck on the v2 runtime (the simulation, 60 ticks a second), by the SAME intent ("idle": never touches;
 * "player": plays it right; a quiz's "right", "wrong" and "alternate" answers; a story's "first" and "last" choices),
 * each runtime's thumb reading its own state; the outcomes compared. A raw input log cannot cross: v1's flick aims
 * sideways and times a meter, v2's pulls back; v1's track and v2's are laid by different physics. What crosses is the
 * intent, and what is compared is what a player would notice: whether the run ends, won or lost, when, how far it got
 * (the notes hit, the right answers, the ending, the goals), and the score on each one's own scale.
 */

export const CATALOG = join(__dirname, '../../../apps/web/public/catalog');

/** Every engine game of the catalog (the clip fields left out), as the golden replay reads them. */
export function catalogGames(): Game[] {
  const index = JSON.parse(readFileSync(join(CATALOG, 'index.json'), 'utf8')) as { games: Array<{ id: string; source?: string }> };
  return index.games
    .filter((entry) => entry.source === undefined || entry.source === 'engine')
    .map((entry) => JSON.parse(readFileSync(join(CATALOG, `${entry.id}.json`), 'utf8')) as Game);
}

export type Intent = 'idle' | 'player' | 'right' | 'wrong' | 'alternate' | 'first' | 'last';
export const INTENTS: Readonly<Record<string, readonly Intent[]>> = {
  runner: ['idle', 'player'],
  'tap-timing': ['idle', 'player'],
  flick: ['idle', 'player'],
  quiz: ['right', 'wrong', 'alternate'],
  story: ['first', 'last'],
};

/** What a run came to, on either runtime. */
export interface Outcome {
  over: boolean;
  won: boolean;
  /** Seconds of play when it ended (or the cap). */
  seconds: number;
  score: number;
  /** How far it got, in the template's own unit: runner seconds alive, notes hit, goals scored, right answers, the ending's scene id. */
  progress: number | string;
  /** The level (v1) or card (v2) it ended on, 1 the first. */
  stage: number;
}

const MAX_SECONDS = 400;

// ---------------------------------------------------------------------------------------------
// v1
// ---------------------------------------------------------------------------------------------
/** The game with its manifest's defaults (the engine plays that). */
export function filled(game: Game): Game {
  const manifest = getManifest(game.template);
  if (!manifest) throw new Error(`no manifest ${game.template}`);
  const v = validateGame(manifest, game);
  if (!v.ok) throw new Error(`${game.id}: ${JSON.stringify(v.issues)}`);
  return v.value;
}

const tap = (x: number, y: number): GameInput => ({ kind: 'tap', x, y });

/**
 * A v1 game played by `intent`. The runner's player is the better of two scripted players (a tap on each hazard at the demo
 * player's leads, holding only where v1 marks a hold; and one that holds every jump): v1's thumb sees only the next hazard,
 * and a crate right before a gap wants the held jump, a quick run of crates the tap.
 */
export function playV1(game: Game, intent: Intent): Outcome {
  if (game.template !== 'runner' || intent !== 'player') return playV1With(game, intent, false);
  const tapper = playV1With(game, intent, false);
  if (tapper.won) return tapper;
  const holder = playV1With(game, intent, true);
  return holder.won || holder.seconds > tapper.seconds ? holder : tapper;
}

function playV1With(game: Game, intent: Intent, holdAll: boolean): Outcome {
  const template = getTemplate(game.template);
  if (!template) throw new Error(`no template ${game.template}`);
  const full = filled(game);
  const h = harness(template, { overrides: { ...full, rules: full.rules, content: full.content, preview: undefined }, size: { w: 360, h: 640 } });
  h.start('play');
  const counter = { hits: 0, goals: 0, answered: -1 };
  const thumb: RunnerThumb = { holdUntil: -1, holdY: 200, double: false, lastHeight: 0, holdEnd: -1 };
  const gravity = Math.min(3, Math.max(0.3, Number(full.params.gravity ?? 1) || 1)) * 1500;
  const jumpAir = 2 * Math.sqrt((2 * 105) / gravity);
  let aim: { at: number; total: number; release: number } | null = null;
  while (!h.over && h.t < MAX_SECONDS) {
    const before = h.sounds.length;
    const s = h.inspect();
    if (game.template === 'runner' && intent === 'player') runnerV1(h, s, jumpAir, thumb, holdAll);
    else if (game.template === 'tap-timing' && intent === 'player') tapV1(h, s, thumb);
    else if (game.template === 'flick' && intent === 'player') aim = flickV1(h, s, full, aim);
    else if (game.template === 'quiz') quizV1(h, s, intent, counter);
    else if (game.template === 'story') storyV1(h, s, intent);
    h.frames(1);
    for (const slot of h.sounds.slice(before)) {
      if (slot === 'hit') counter.hits += 1;
      if (slot === 'score') counter.goals += 1;
    }
  }
  const s = h.inspect();
  const ending = String(s.ending ?? '');
  const won = game.template === 'quiz' ? h.over && !(Number(s.lives) <= 0 && Number(full.params.lives) > 0) : game.template === 'story' ? ending === 'good' : ending === 'won';
  const progress =
    game.template === 'runner' ? Math.round(h.t * 10) / 10 : game.template === 'tap-timing' ? counter.hits : game.template === 'flick' ? counter.goals : game.template === 'quiz' ? Number(s.right ?? 0) : String(s.scene ?? '');
  return { over: h.over, won, seconds: Math.round(h.t * 100) / 100, score: h.score, progress, stage: Number(s.level ?? 0) + 1 };
}

interface RunnerThumb {
  holdUntil: number;
  holdY: number;
  double: boolean;
  lastHeight: number;
  /** A long note's end (tap-timing). */
  holdEnd: number;
}

/** The runner's player on v1: the demo player's leads (`runner.ts` `bot`), never skipping a hazard. */
function runnerV1(h: Harness, s: Record<string, unknown>, jumpAir: number, thumb: RunnerThumb, holdAll: boolean): void {
  const next = Number(s.nextHazardIn);
  const height = Number(s.height ?? 0);
  if (thumb.holdUntil > 0 && h.t >= thumb.holdUntil) {
    h.input({ kind: 'hold', phase: 'end', x: 180, y: thumb.holdY, ms: 500 });
    thumb.holdUntil = -1;
  }
  // The second jump near the top of the first, over a wide hole.
  if (thumb.double && !s.grounded && height <= thumb.lastHeight) {
    thumb.double = false;
    h.input(tap(180, 200));
  }
  thumb.lastHeight = height;
  if (!s.grounded || !(next > -1) || next < 0) return;
  const v = Number(s.speed);
  if (s.nextHazardDuck) {
    if (next < 0.32 && thumb.holdUntil < 0) {
      h.input({ kind: 'hold', phase: 'start', x: 180, y: 600, ms: 0 });
      thumb.holdY = 600;
      thumb.holdUntil = h.t + 82 / v + 0.32;
    }
    return;
  }
  const crate = Number(s.nextHazardWidth ?? 0) > 0;
  const lead = s.nextHazardDouble ? jumpAir * 0.12 : crate ? jumpAir * 0.45 : jumpAir * 0.32;
  if (next < lead) {
    if (s.nextHazardHold || holdAll) {
      h.input({ kind: 'hold', phase: 'start', x: 180, y: 200, ms: 0 });
      thumb.holdY = 200;
      thumb.holdUntil = h.t + 0.45;
    } else h.input(tap(180, 200));
    if (s.nextHazardDouble) thumb.double = true;
  }
}

/** The beat's player on v1: each note tapped on its frame, a long note held from its press (reported 0.35 s late) to its end. */
function tapV1(h: Harness, s: Record<string, unknown>, thumb: RunnerThumb): void {
  if (thumb.holdEnd > 0) {
    if (h.t >= thumb.holdEnd) {
      h.input({ kind: 'hold', phase: 'end', x: 180, y: thumb.holdY, ms: 900 });
      thumb.holdEnd = -1;
    }
    return;
  }
  const note = Number(s.nextNoteAt);
  if (!(note > 0)) return;
  const lanes = Number(s.lanes ?? 1);
  const y = lanes > 1 ? Number(s[`lane${Number(s.nextNoteLane ?? 0)}y`] ?? 384) : 384;
  const hold = Number(s.nextNoteHold ?? 0);
  if (hold > 0) {
    if (Math.abs(h.t - (note + 0.35)) < 0.009) {
      h.input({ kind: 'hold', phase: 'start', x: 180, y, ms: 350 });
      thumb.holdY = y;
      thumb.holdEnd = note + hold + 0.01;
    }
    return;
  }
  if (Math.abs(h.t - note) < 0.009) h.input(tap(180, y));
}

function flickV1(h: Harness, s: Record<string, unknown>, game: Game, aim: { at: number; total: number; release: number } | null) {
  const meterPeriod = 1.2;
  if (s.phase === 'ready' && aim === null) {
    const target = { x: Number(s.targetX), y: Number(s.targetY) + 6 };
    const from = { x: Number(s.launchX), y: Number(s.launchY) };
    const power = typeof game.params.power === 'number' ? game.params.power : 3;
    for (const meter of [1, 0.9, 0.8, 0.7, 0.6]) {
      const speed = (420 + 160 * power) * (0.55 + 0.45 * meter);
      const angle = solveV1(speed, from, target);
      if (angle === null) continue;
      const total = Math.max(-1, Math.min(1, angle / ((75 * Math.PI) / 180))) * 360 * 0.4;
      h.input({ kind: 'hdrag', phase: 'start', x: 180, y: 560, dx: 0, total: 0 });
      return { at: h.t, total, release: (meterPeriod / 2) * meter };
    }
    return null;
  }
  if (aim && s.phase === 'aiming') {
    if (h.t - aim.at >= aim.release - 1e-6) {
      h.input({ kind: 'hdrag', phase: 'end', x: 180 + aim.total, y: 560, dx: 0, total: aim.total });
      return null;
    }
    h.input({ kind: 'hdrag', phase: 'move', x: 180 + aim.total, y: 560, dx: 0, total: aim.total });
    return aim;
  }
  return s.phase === 'ready' ? null : aim;
}

/** The angle that drops a v1 puck through the target on its way down (`flick.ts` `solveAngle`, gravity 900). */
function solveV1(speed: number, from: { x: number; y: number }, to: { x: number; y: number }): number | null {
  let best: number | null = null;
  let err = Infinity;
  for (let deg = -75; deg <= 75; deg += 0.5) {
    const a = (deg * Math.PI) / 180;
    const vy = -speed * Math.cos(a);
    const disc = vy * vy - 2 * 900 * (from.y - to.y);
    if (disc < 0) continue;
    const t = (-vy + Math.sqrt(disc)) / 900;
    const e = Math.abs(from.x + speed * Math.sin(a) * t - to.x);
    if (e < err) {
      err = e;
      best = a;
    }
  }
  return err < 20 ? best : null;
}

function quizV1(h: Harness, s: Record<string, unknown>, intent: Intent, counter: { answered: number }): void {
  const at = Number(s.question ?? -1);
  if (s.phase !== 'ask' || at === counter.answered) return;
  const n = Number(s.answers ?? 0);
  const right = Number(s.correct ?? 0);
  const pick = intent === 'right' || (intent === 'alternate' && at % 2 === 0) ? right : (right + 1) % Math.max(1, n);
  counter.answered = at;
  h.input(tap(Number(s[`answer${pick}x`]), Number(s[`answer${pick}y`])));
}

function storyV1(h: Harness, s: Record<string, unknown>, intent: Intent): void {
  if (s.phase === 'scene' && !s.typed) {
    h.input(tap(180, 300));
    return;
  }
  const n = Number(s.choices ?? 0);
  if (s.phase !== 'scene' || n <= 0) return;
  const pick = intent === 'first' ? 0 : n - 1;
  h.input(tap(Number(s[`choice${pick}x`]), Number(s[`choice${pick}y`])));
}

// ---------------------------------------------------------------------------------------------
// v2
// ---------------------------------------------------------------------------------------------
export function deckOf(game: Game): Deck {
  const r = convertGame(game);
  if (!r.ok) throw new Error(`${game.id}: ${JSON.stringify(r.issues)}`);
  return r.deck;
}

export interface V2Run extends Outcome {
  /** The run's input log (a replay: the seed is the deck's). */
  log: Array<{ tick: number; input: SimInput }>;
  ticks: number;
}

export function playV2(deck: Deck, template: string, intent: Intent): V2Run {
  const sim = new Sim(deck);
  sim.start();
  const log: V2Run['log'] = [];
  const queue = (input: SimInput) => {
    log.push({ tick: sim.tick + 1, input });
    sim.input(input);
  };
  let answered = -1;
  let page = '';
  let card = '';
  let aim: { shots: number } | null = null;
  const plan = template === 'runner' ? runnerPlan(deck) : template === 'tap-timing' ? beatPlan(deck) : null;
  let goals = 0;
  for (let tick = 0; tick < MAX_SECONDS * 60 && sim.state === 'playing'; tick += 1) {
    const s = sim.inspect();
    if (s.card !== card) {
      card = String(s.card);
      aim = null;
    }
    const now = Math.round(Number(s.cardTime) * 60);
    if (plan && intent === 'player') for (const input of plan.get(`${card}@${now}`) ?? []) queue(input);
    if (template === 'flick' && intent === 'player') aim = flickV2(sim, queue, aim);
    if (template === 'quiz') {
      const snap = sim.snapshot().ask;
      const q = Number(s.question);
      if (snap && q !== answered) {
        const askCard = deck.cards.find((c) => c.id === card);
        const right = askCard?.kind === 'ask' ? (askCard.questions[q]?.right ?? 0) : 0;
        const n = snap.answers.length;
        const pick = intent === 'right' || (intent === 'alternate' && q % 2 === 0) ? right : (right + 1) % Math.max(1, n);
        const box = snap.answers[pick]?.box;
        if (box) {
          queue({ kind: 'tap', x: box.x + box.w / 2, y: box.y + box.h / 2 });
          answered = q;
        }
      }
    }
    if (template === 'story') {
      const snap = sim.snapshot().tell;
      if (snap && String(s.page) !== page && snap.choices.length) {
        const pick = intent === 'first' ? 0 : snap.choices.length - 1;
        const box = snap.choices[pick]?.box;
        if (box) {
          queue({ kind: 'tap', x: box.x + box.w / 2, y: box.y + box.h / 2 });
          page = String(s.page);
        }
      }
    }
    sim.step();
    for (const e of sim.drain()) if (e.kind === 'touch' && (e.a === 'goal' || e.b === 'goal') && (e.a === 'puck' || e.b === 'puck')) goals += 1;
  }
  const s = sim.inspect();
  const cardIndex = deck.cards.findIndex((c) => c.id === s.card) + 1;
  const scoreOf = sim.score;
  const progress =
    template === 'runner' ? Math.round((sim.tick / 60) * 10) / 10 : template === 'tap-timing' ? scoreOf : template === 'flick' ? goals : template === 'quiz' ? scoreOf : String(s.page ?? '');
  return { over: sim.state === 'over', won: sim.won, seconds: Math.round((sim.tick / 60) * 100) / 100, score: scoreOf, progress, stage: cardIndex, log, ticks: sim.tick };
}

/** The runner's player on v2: a jump on each laid hazard's tap (the beat IS the moment to jump), a duck held over each bar. */
function runnerPlan(deck: Deck): Map<string, SimInput[]> {
  const out = new Map<string, SimInput[]>();
  const add = (key: string, input: SimInput) => out.set(key, [...(out.get(key) ?? []), input]);
  for (const card of deck.cards) {
    for (const s of card.spawners ?? []) {
      if (!s.beat || !['crate', 'block', 'gap', 'wide-gap', 'boss', 'bar'].includes(s.thing)) continue;
      const beat = deck.beats?.find((b) => b.id === s.beat);
      for (const tap of beat?.taps ?? []) {
        if ((tap.lane ?? 0) !== (s.lane ?? 0)) continue;
        const tick = Math.round((tap.t / 1000) * 60);
        if (s.thing === 'bar') {
          add(`${card.id}@${Math.max(0, tick - 6)}`, { kind: 'hold', phase: 'start', x: 180, y: 400, ms: 0 });
          add(`${card.id}@${tick + 54}`, { kind: 'hold', phase: 'end', x: 180, y: 400, ms: 900 });
        } else add(`${card.id}@${tick}`, { kind: 'tap', x: 180, y: 400 });
      }
    }
  }
  return out;
}

/** The beat's player on v2: each note tapped (or held) on its time, in its lane, after the runtime's 2 s lead. */
function beatPlan(deck: Deck): Map<string, SimInput[]> {
  const out = new Map<string, SimInput[]>();
  for (const card of deck.cards) {
    if (card.kind !== 'beat') continue;
    const beat = deck.beats?.find((b) => b.id === card.beat);
    const lanes = card.lanes ?? 1;
    for (const tap of beat?.taps ?? []) {
      const tick = Math.round((tap.t / 1000 + 2) * 60);
      const x = ((tap.lane ?? 0) + 0.5) * (360 / lanes);
      const input: SimInput = tap.hold ? { kind: 'hold', phase: 'start', x, y: 400, ms: 0 } : { kind: 'tap', x, y: 400 };
      out.set(`${card.id}@${tick}`, [...(out.get(`${card.id}@${tick}`) ?? []), input]);
    }
  }
  return out;
}

/** The flick's player on v2: a full pull aimed at the first goal left (a ballistic solve at floaty gravity, walls ignored), once a shot. */
function flickV2(sim: Sim, queue: (input: SimInput) => void, aim: { shots: number } | null): { shots: number } | null {
  const shots = Number(sim.inspect().shots);
  const hero = sim.hero();
  // One shot a load: the next once the runtime has counted the last one off.
  if (!hero || shots <= 0 || (aim && shots >= aim.shots)) return aim;
  const target = sim.bodies.find((b) => b.thing === 'goal' && !b.removed);
  if (!target) return aim;
  const g = 620;
  let best: { vx: number; vy: number; err: number } | null = null;
  for (const speed of [720, 680, 640, 600, 560, 520, 480]) {
    for (let deg = -80; deg <= 80; deg += 1) {
      const a = (deg * Math.PI) / 180;
      const vx = speed * Math.sin(a);
      const vy = -speed * Math.cos(a);
      let err = Infinity;
      for (let t = 0; t < 3; t += 1 / 60) err = Math.min(err, Math.hypot(hero.x + vx * t - target.x, hero.y + vy * t + 0.5 * g * t * t - target.y));
      if (!best || err < best.err) best = { vx, vy, err };
    }
  }
  if (!best) return aim;
  const x0 = 180;
  const y0 = 300;
  queue({ kind: 'hdrag', phase: 'start', x: x0, y: y0, dx: 0, total: 0 });
  queue({ kind: 'hdrag', phase: 'move', x: x0 - best.vx / 6, y: y0 - best.vy / 6, dx: 0, total: -best.vx / 6 });
  queue({ kind: 'hdrag', phase: 'end', x: x0 - best.vx / 6, y: y0 - best.vy / 6, dx: 0, total: -best.vx / 6 });
  return { shots };
}
