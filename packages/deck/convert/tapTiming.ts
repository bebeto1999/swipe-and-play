import { LONG_NOTE_SECONDS, createRuleRunner, playablePieces, type RuleCard } from '@sap/templates';
import type { Card, Count, Effect, Moment, Thing } from '../src/schema';
import type { WindowWord } from '../src/vocabulary';
import { SOUND_MUSIC, beatOf, cardsOfLevels, header, levelClocks, levelRandom, packOf, ruleMoments, artOf, type ConvertInput, type ConvertNote, type Converted, type LevelClock } from './common';

/**
 * Tap-timing (v2.0 step 13): a Beat card per level whose beat is the level's notes, scheduled here exactly as the
 * engine schedules them in play (`v1Notes`: the bpm, the pattern's rhythm and its rests, the accelerating beat, lanes
 * and long notes from the level's random stream, painted notes at their seconds, and the time and level rule cards'
 * tempo and boss notes as they fire). The lives travel: a `lives` count with "you miss 1 → lives down by 1, every
 * time" on each card (the card's own misses set to the most, 10, so the lives decide); the hit window is the nearest
 * window word.
 */

/** v1's numbers (`@sap/engine` `tap-timing.ts`). */
const V1 = { leadIn: 1.2, travelBeats: 2, holdBeats: 2, holdMinSeconds: 0.75, cardFaster: 1.15, cardSlower: 0.87 } as const;

export interface V1Note {
  /** The second of the run it lands. */
  at: number;
  lane: number;
  /** A long note's end (seconds of the run). */
  end?: number;
  boss?: boolean;
}

/** The notes of a v1 tap-timing game in play, on the run's clock, and the second the run ends (the last level's end). */
export function v1Notes(input: ConvertInput): { notes: V1Note[]; end: number; levels: LevelClock[] } {
  const { game, manifest } = input;
  const levels = levelClocks(input);
  const num = (id: string, fallback: number) => (typeof game.params[id] === 'number' ? (game.params[id] as number) : fallback);
  const bpm = Math.min(300, Math.max(30, num('bpm', 100) || 100));
  const laneCount = ({ one: 1, two: 2, three: 3 } as Record<string, number>)[String(game.params.lanes ?? 'one')] ?? 1;
  const holdsOn = game.params.holds === true;
  const painted = game.levels.map((_, i) => playablePieces(manifest, game, i));
  const anyPainted = painted.some((p) => p !== null);
  const bpmSpec = manifest.params.find((p) => p.id === 'bpm');
  const tempoRange = bpmSpec?.type === 'number' ? { min: bpmSpec.min / bpm, max: bpmSpec.max / bpm } : { min: 0.5, max: 2 };
  // Only the cards whose firing does not hang on the player (time and level) change the notes.
  const cards = createRuleRunner((game.rules ?? []).filter((r) => (r.when === 'time' || r.when === 'level') && (r.effect === 'speed' || r.effect === 'boss')));
  const end = levels.reduce((s, l) => s + l.seconds, 0);
  const paintNotes = painted
    .flatMap((pieces, i) => (pieces ?? []).map((piece) => ({ time: (levels[i]?.start ?? 0) + piece.at, lane: piece.lane ?? 0, long: piece.kind === 'long' && holdsOn })))
    .sort((a, b) => a.time - b.time || a.lane - b.lane);

  const notes: V1Note[] = [];
  let t = 0;
  let level = levels[0] as LevelClock;
  let random = levelRandom(level);
  let rhythm: boolean[] = [];
  let nextBeatAt = V1.leadIn;
  let beatCount = 0;
  let restUntil = 0;
  let tempo = 1;
  let bossPending = 0;
  let paintCursor = 0;
  const progress = () => Math.min(1, Math.max(0, (t - level.start) / level.seconds));
  const period = () => {
    const base = 60 / (tempo === 1 ? bpm : bpm * tempo) / level.speed;
    return level.pattern === 'accelerating' ? base / (1 + 0.5 * progress()) : base;
  };
  const enter = (index: number) => {
    level = levels[index] as LevelClock;
    random = levelRandom(level);
    if (anyPainted && painted[index] === null && nextBeatAt < t) nextBeatAt = t + 1;
    rhythm = Array.from({ length: 8 }, () => true);
    if (level.pattern === 'syncopated') {
      let rests = 0;
      for (let i = 1; i < 8 && rests < 3; i += 1) {
        if (rhythm[i - 1] && random() < 0.45) {
          rhythm[i] = false;
          rests += 1;
        }
      }
    }
  };
  const nextPaintedStart = (at: number) => {
    for (const l of levels) if (painted[l.index] !== null && l.start > at) return l.start;
    return Infinity;
  };
  const schedule = () => {
    let horizon = t + V1.travelBeats * period() + 0.2;
    if (anyPainted) {
      for (let next = paintNotes[paintCursor]; next && next.time < horizon; next = paintNotes[paintCursor]) {
        paintCursor += 1;
        const note: V1Note = { at: next.time, lane: laneCount > 1 ? next.lane : 0, ...(next.long ? { end: next.time + LONG_NOTE_SECONDS } : {}) };
        if (bossPending > 0) {
          bossPending -= 1;
          note.boss = true;
        }
        notes.push(note);
      }
      if (painted[level.index] !== null) return;
      horizon = Math.min(horizon, nextPaintedStart(t) - 0.3);
    }
    while (nextBeatAt < horizon) {
      const at = nextBeatAt;
      const plays = rhythm[beatCount % rhythm.length] ?? true;
      if (plays && !(holdsOn && at < restUntil - 1e-6)) {
        const note: V1Note = { at, lane: 0 };
        if (laneCount > 1) note.lane = Math.floor(random() * laneCount);
        if (bossPending > 0) {
          bossPending -= 1;
          note.boss = true;
        }
        if (holdsOn && beatCount > 0 && random() < 0.3) {
          const p = period();
          const beats = Math.max(V1.holdBeats, Math.ceil(V1.holdMinSeconds / p));
          note.end = at + beats * p;
          restUntil = note.end + p;
        }
        notes.push(note);
      }
      nextBeatAt = at + period();
      beatCount += 1;
    }
  };
  enter(0);
  // The engine's frames: 1/60 s each, the notes scheduled ahead, then the level's end, then the rule cards.
  for (let frame = 1; frame < 60 * 60 * 30; frame += 1) {
    t = frame / 60;
    schedule();
    if (t >= level.start + level.seconds) {
      if (level.index + 1 >= levels.length) break;
      enter(level.index + 1);
    }
    for (const card of cards.check({ time: t, score: -1, coins: 0, level: level.index + 1 })) {
      if (card.effect === 'speed') tempo = Math.min(tempoRange.max, Math.max(tempoRange.min, tempo * (card.to === 'slower' ? V1.cardSlower : V1.cardFaster)));
      else if (card.effect === 'boss') bossPending += 1;
    }
  }
  return { notes: notes.filter((n) => n.at < end).sort((a, b) => a.at - b.at || a.lane - b.lane), end, levels };
}

/** v1's hit window (the whole window in ms, judged half each side) as the nearest v2 window word (0.07, 0.12, 0.18 s each side). */
export function windowWord(windowMs: number): WindowWord {
  const half = windowMs / 2000;
  return half <= 0.095 ? 'strict' : half <= 0.15 ? 'normal' : 'forgiving';
}

export function tapTiming(input: ConvertInput): Converted {
  const { game } = input;
  const notes: ConvertNote[] = [];
  const { notes: v1, levels } = v1Notes(input);
  const lives = Math.max(1, Math.round(typeof game.params.lives === 'number' ? game.params.lives : 3));
  const laneCount = ({ one: 1, two: 2, three: 3 } as Record<string, number>)[String(game.params.lanes ?? 'one')] ?? 1;
  const windowMs = typeof game.params['hit-window'] === 'number' ? game.params['hit-window'] : 120;
  const counts: Count[] = [
    { id: 'score', label: 'Score', start: 0, role: 'score' },
    { id: 'lives', label: 'Lives', start: lives, role: 'lives', max: lives },
  ];
  const things: Thing[] = [{ id: 'hero', name: 'Hero', look: { art: artOf(game, 'hero', 'pack:hero'), size: 'big' }, body: { is: 'ghost' } }];

  // One card per level: its notes from its start (the v2 runtime adds its own 2 s lead before the first).
  const clocks = cardsOfLevels(levels.map((l) => [l]));
  const handled = (r: RuleCard) => (r.when === 'time' || r.when === 'level') && (r.effect === 'speed' || r.effect === 'boss');
  const left = (game.rules ?? []).filter((r) => !handled(r));
  for (const r of left) if (r.effect === 'speed' || r.effect === 'boss') notes.push({ key: `rules.${r.effect}-score`, text: `A score rule card's ${r.effect === 'speed' ? 'tempo change' : 'boss note'} is left out: the notes are laid before the run.` });
  if ((game.rules ?? []).some((r) => handled(r) && r.effect === 'boss')) notes.push({ key: 'tap-timing.boss', text: 'A boss note is an ordinary note (v1: 40 more points).' });
  const effectOf = (r: RuleCard): Effect | null => (r.effect === 'sky' ? { do: 'sky', to: r.to === 'night' ? 'night' : r.to === 'dusk' ? 'dusk' : 'day' } : r.effect === 'sounds' ? { do: 'music', to: SOUND_MUSIC[r.to ?? ''] ?? 'party' } : null);
  const missRule: Moment = { when: { on: 'miss', times: 1 }, then: { do: 'count', count: 'lives', by: -1 }, every: true };
  // A time rule card's second is the v1 run's: the card's clock starts 2 s (the runtime's lead) before its first note's level time.
  const moments = ruleMoments({ rules: left.filter((r) => r.effect !== 'speed' && r.effect !== 'boss'), cards: clocks, effectOf, counts: { score: 'score' }, notes, own: clocks.map(() => [missRule]) });

  const beats: NonNullable<ReturnType<typeof beatOf>>[] = [];
  const cards: Card[] = [];
  levels.forEach((level, i) => {
    const mine = v1.filter((n) => n.at >= level.start && n.at < level.start + level.seconds);
    const beat = beatOf(`level-${i + 1}`, mine.map((n) => ({ t: n.at - level.start, lane: n.lane, ...(n.end !== undefined ? { hold: n.end - n.at } : {}) })));
    if (!beat) {
      notes.push({ key: 'tap-timing.empty', text: `Level ${i + 1} has no notes and is left out.` });
      return;
    }
    if (mine.length > 256) notes.push({ key: 'tap-timing.long', text: `Level ${i + 1} keeps its first 256 notes.` });
    beats.push(beat);
    cards.push({
      id: `level-${i + 1}`,
      kind: 'beat',
      name: `Level ${i + 1}`,
      beat: beat.id,
      ...(laneCount > 1 ? { lanes: laneCount } : {}),
      window: windowWord(windowMs),
      misses: 10,
      put: [{ of: 'hero', x: 132, y: 120 }],
      moments: (moments[i] ?? []).map((m) => (m.when.on === 'time' ? { ...m, when: { on: 'time', seconds: Math.min(300, m.when.seconds + 2) } } : m)),
    });
  });
  notes.push({ key: 'tap-timing.score', text: 'A note hit scores 1 (v1: 10 or 15, times the streak).' });
  if (laneCount > 1) notes.push({ key: 'tap-timing.lanes', text: 'The lanes are side by side (v1: stacked): a tap picks its lane by where it lands across.' });
  if (lives > 10) notes.push({ key: 'tap-timing.lives', text: 'A card is lost at 10 misses.' });
  return {
    deck: {
      ...header(game, { pack: packOf(game, ['hero', 'target', 'backdrop']) }),
      counts,
      things,
      beats,
      cards: cards.length ? cards : [{ id: 'level-1', kind: 'beat', beat: 'level-1', put: [] }],
    },
    notes,
  };
}
