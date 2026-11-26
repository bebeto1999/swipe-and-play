import { describe, expect, it } from 'vitest';
import { BEAT_TAPS, BeatSchema, PATH_POINTS, PathSchema, SPAWNERS_PER_CARD_MAX, spawnerSentence, thingSentence, validateDeckForPlay, type Deck } from '@sap/deck';
import neonRun from '@sap/deck/fixtures/loops/neon-rhythm-run.json';
import { STARTERS, deckFromStarter } from './starters';
import {
  HOLD_GESTURE_MS,
  MIN_TRAVEL,
  REACTION_MS_MAX,
  SPAWN_CAP_DEFAULT,
  SPAWN_GRID_MS,
  SPAWN_HOLD_MAX_MS,
  SPAWN_TAPS_MAX,
  STROKES_MAX,
  STROKE_SAMPLES_MAX,
  emptyRecording,
  gestureOf,
  lastDrag,
  lift,
  liftAll,
  movesFromRecording,
  pathFromDrag,
  press,
  reactionResults,
  recordingSummary,
  rhythmFromRecording,
  slide,
  spawnSideOf,
  summaryWords,
  tapsOf,
  withSpawnRhythm,
  type Recording,
} from './record';
import { lessonsFor, withBeat, withPath } from './teach';
import { tryEdit } from './tray';

// v2.0 step 17 (`e2react`): Record a reaction, and the one recorder under every finger lesson. A finger's strokes become a
// Moves pattern (a deck path), a beat track (the Beat card's beat) or a spawn rhythm (a beat a spawner plays): each a short
// list of timestamps inside the deck's caps and a smaller set of the recorder's own, each keeping the deck playable.

const starter = (name: string) => deckFromStarter(STARTERS.find((s) => s.name === name)!, 's-test', 'a guest');
const SCALE = 1;

/** A tap at `t` (ms) on (x, y), down for `ms`. */
function tapAt(rec: Recording, pointer: number, t: number, x: number, y: number, ms = 60): Recording {
  return lift(press(rec, pointer, t, x, y), pointer, t + ms, x, y);
}
/** A drag from (x, y) by (dx, dy) starting at `t` over `ms`, a move every 16 ms. */
function dragAt(rec: Recording, pointer: number, t: number, x: number, y: number, dx: number, dy: number, ms: number): Recording {
  let next = press(rec, pointer, t, x, y);
  for (let k = 16; k < ms; k += 16) next = slide(next, pointer, t + k, x + (dx * k) / ms, y + (dy * k) / ms);
  return lift(next, pointer, t + ms, x + dx, y + dy);
}
const taps = (times: number[], at = { x: 100, y: 100 }) => times.reduce((rec, t, i) => tapAt(rec, i + 1, t, at.x, at.y), emptyRecording());

describe('the recorder', () => {
  it('records strokes: a press, its moves (one every 16 ms at most), its lift; a stroke at a time when single', () => {
    let rec = press(emptyRecording(), 1, 100, 10, 10);
    expect(rec.strokes).toEqual([{ pointer: 1, t: 100, samples: [{ t: 100, x: 10, y: 10 }], up: null }]);
    const same = slide(rec, 1, 110, 12, 10);
    expect(same).toBe(rec);
    rec = slide(rec, 1, 120, 14, 10);
    expect(rec.strokes[0]!.samples).toHaveLength(2);
    // Another finger is a stroke of its own; the same finger twice is not.
    expect(press(rec, 1, 130, 0, 0)).toBe(rec);
    const two = press(rec, 2, 130, 50, 50);
    expect(two.strokes).toHaveLength(2);
    rec = lift(two, 1, 200, 20, 10);
    expect(rec.strokes[0]!.up).toBe(200);
    expect(rec.strokes[0]!.samples.at(-1)).toEqual({ t: 200, x: 20, y: 10 });
    // A lift of a finger never recorded changes nothing; liftAll lifts the rest where they were.
    expect(lift(rec, 9, 300, 0, 0)).toBe(rec);
    expect(liftAll(rec, 400).strokes.every((s) => s.up !== null)).toBe(true);
    // Single (Draw a path, Trace the ground): a new drag replaces the last, never while one is down.
    let one = press(emptyRecording(), 1, 0, 0, 0, { single: true });
    expect(press(one, 2, 10, 5, 5, { single: true })).toBe(one);
    one = lift(one, 1, 50, 30, 0);
    one = press(one, 3, 400, 7, 7, { single: true });
    expect(one.strokes).toHaveLength(1);
    expect(lastDrag(one)).toEqual([{ t: 400, x: 7, y: 7 }]);
  });

  it('stops at its caps: the time, the strokes, a stroke’s samples', () => {
    const late = press(emptyRecording(), 1, REACTION_MS_MAX + 1, 0, 0, { maxMs: REACTION_MS_MAX });
    expect(late).toEqual({ strokes: [], full: true });
    expect(press(late, 2, 10, 0, 0)).toBe(late);
    // A drag that runs past the cap is lifted at the cap.
    let held = press(emptyRecording(), 1, REACTION_MS_MAX - 100, 0, 0, { maxMs: REACTION_MS_MAX });
    held = slide(held, 1, REACTION_MS_MAX + 500, 40, 0, { maxMs: REACTION_MS_MAX });
    expect(held.full).toBe(true);
    expect(held.strokes[0]!.up).toBe(REACTION_MS_MAX);
    // At most STROKES_MAX strokes.
    let many = emptyRecording();
    for (let i = 0; i < STROKES_MAX + 5; i += 1) many = tapAt(many, i + 1, i * 100, 10, 10);
    expect(many.strokes).toHaveLength(STROKES_MAX);
    expect(many.full).toBe(true);
    // At most STROKE_SAMPLES_MAX samples a stroke (the lift is still kept).
    let long = press(emptyRecording(), 1, 0, 0, 0);
    for (let t = 16; t < (STROKE_SAMPLES_MAX + 100) * 16; t += 16) long = slide(long, 1, t, t / 100, 0);
    expect(long.strokes[0]!.samples).toHaveLength(STROKE_SAMPLES_MAX);
    long = lift(long, 1, 999_999, 1, 1);
    expect(long.strokes[0]!.samples).toHaveLength(STROKE_SAMPLES_MAX + 1);
  });

  it('tells a tap, a hold and a drag apart, and says what it heard', () => {
    let rec = tapAt(emptyRecording(), 1, 0, 50, 50, 60);
    rec = tapAt(rec, 2, 500, 50, 50, 400);
    rec = dragAt(rec, 3, 1200, 50, 50, 80, 0, 600);
    const [tap, hold, drag] = rec.strokes;
    expect(gestureOf(tap!, SCALE)).toBe('tap');
    expect(gestureOf(hold!, SCALE)).toBe('hold');
    expect(gestureOf(drag!, SCALE)).toBe('drag');
    // The travel is read in stage units: the same 80 px is not a drag on a frame four times the stage.
    expect(gestureOf(drag!, 80 / (MIN_TRAVEL - 1))).toBe('hold');
    // A finger's tap runs to a tenth of a second and more: a hold starts at HOLD_GESTURE_MS.
    expect(gestureOf(tapAt(emptyRecording(), 1, 0, 5, 5, 150).strokes[0]!, SCALE)).toBe('tap');
    expect(gestureOf(tapAt(emptyRecording(), 1, 0, 5, 5, HOLD_GESTURE_MS).strokes[0]!, SCALE)).toBe('hold');
    expect(recordingSummary(rec, SCALE)).toEqual({ taps: 1, holds: 1, drags: 1, seconds: 2 });
    expect(summaryWords(recordingSummary(rec, SCALE))).toBe('A tap, a hold and a drag in 2 s');
    expect(summaryWords(recordingSummary(taps([0, 300, 600]), SCALE))).toBe('3 taps in 1 s');
    expect(summaryWords(recordingSummary(emptyRecording(), SCALE))).toBe('');
  });
});

describe('a recording becomes a Moves pattern', () => {
  it('a single drag is exactly Draw a path’s', () => {
    const rec = dragAt(emptyRecording(), 1, 2000, 100, 100, 200, -60, 1500);
    const samples = rec.strokes[0]!.samples;
    expect(movesFromRecording('p', rec, 2)).toEqual(pathFromDrag('p', samples, 2));
  });

  it('taps are spots reached by their time, a hold a spot kept, a drag followed; offsets from the first touch', () => {
    let rec = tapAt(emptyRecording(), 1, 1000, 100, 100);
    rec = tapAt(rec, 2, 2000, 160, 100, 500);
    rec = dragAt(rec, 3, 3500, 160, 140, -60, 0, 400);
    const path = movesFromRecording('path-coin', rec, 2)!;
    expect(PathSchema.safeParse(path).success).toBe(true);
    expect(path.points[0]).toEqual({ t: 0, dx: 0, dy: 0 });
    // The second tap's spot at its time, kept while it was held.
    expect(path.points).toContainEqual({ t: 1000, dx: 30, dy: 0 });
    expect(path.points).toContainEqual({ t: 1500, dx: 30, dy: 0 });
    // The drag ends where the finger lifted.
    expect(path.points.at(-1)).toEqual({ t: 2900, dx: 0, dy: 20 });
    // Taps all on one spot move nothing.
    expect(movesFromRecording('p', taps([0, 500, 900]), 1)).toBeNull();
    // Two fingers at once: the walk goes forward in time all the same.
    const both = dragAt(dragAt(emptyRecording(), 1, 0, 0, 0, 100, 0, 800), 2, 200, 0, 50, 100, 0, 800);
    expect(PathSchema.safeParse(movesFromRecording('p', both, 1)).success).toBe(true);
  });

  it('stays inside the path’s caps and keeps the deck playable', () => {
    let rec = emptyRecording();
    for (let i = 0; i < STROKES_MAX; i += 1) rec = tapAt(rec, i + 1, i * 450, 50 + (i % 5) * 30, 80 + (i % 3) * 40, i % 2 ? 300 : 60);
    const path = movesFromRecording('path-coin', rec, 1)!;
    expect(path.points.length).toBeLessThanOrEqual(PATH_POINTS.max);
    expect(PathSchema.safeParse(path).success).toBe(true);
    const deck = starter('run-hop');
    const edited = tryEdit(deck, (d) => withPath(d, 'coin', path, 'repeat'));
    expect(edited.ok).toBe(true);
    if (edited.ok) expect(thingSentence(edited.deck.things.find((t) => t.id === 'coin')!, edited.deck)).toMatch(/path/i);
  });
});

describe('a recording becomes a beat track', () => {
  it('every press a note, a held one a hold note, the lane where it landed, through Tap a beat’s rule', () => {
    let rec = tapAt(emptyRecording(), 1, 300, 20, 100);
    rec = tapAt(rec, 2, 800, 150, 100, 400);
    rec = dragAt(rec, 3, 1300, 280, 100, 0, 30, 300);
    const lanes = tapsOf(rec, { w: 300, lanes: 3 });
    expect(lanes).toEqual([{ t: 300, hold: 60 }, { t: 800, lane: 1, hold: 400 }, { t: 1300, lane: 2, hold: 300 }]);
    expect(tapsOf(rec).every((t) => t.lane === undefined)).toBe(true);
    const deck = starter('beat-tap');
    const edited = tryEdit(deck, (d) => withBeat(d, tapsOf(rec, { w: 300, lanes: 1 })) ?? d);
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    const beat = edited.deck.beats?.find((b) => b.id === 'intro')!;
    expect(BeatSchema.safeParse(beat).success).toBe(true);
    expect(beat.taps).toHaveLength(3);
    expect(beat.taps[1]!.hold).toBeGreaterThan(0);
  });
});

describe('a recording becomes a spawn rhythm', () => {
  it('every press at its moment of the card, snapped to the grid keeping the lag, holds capped, presses in one step one', () => {
    let rec = taps([1040, 1530, 2045, 2060]);
    rec = tapAt(rec, 9, 3040, 0, 0, 5000);
    const beat = rhythmFromRecording('rhythm', rec)!;
    expect(BeatSchema.safeParse(beat).success).toBe(true);
    // The lag (40 ms past the grid) kept, every tap on the grid moved by it.
    expect(beat.taps.map((t) => t.t)).toEqual([1040, 1540, 2040, 3040]);
    expect(beat.taps.every((t) => (t.t - 40) % SPAWN_GRID_MS === 0)).toBe(true);
    expect(beat.taps.at(-1)!.hold).toBe(SPAWN_HOLD_MAX_MS);
    expect(beat.taps.every((t) => t.lane === undefined)).toBe(true);
    expect(rhythmFromRecording('r', emptyRecording())).toBeNull();
    // At most SPAWN_TAPS_MAX copies before it starts again.
    const lots = taps(Array.from({ length: STROKES_MAX }, (_, i) => i * 300));
    expect(rhythmFromRecording('r', lots)!.taps.length).toBe(Math.min(SPAWN_TAPS_MAX, BEAT_TAPS.max, STROKES_MAX));
  });

  it('gives the card’s spawner of the thing the rhythm in place of its word', () => {
    const deck = starter('arena-swarm');
    const beat = rhythmFromRecording('rhythm', taps([500, 1500, 2500]))!;
    const edited = tryEdit(deck, (d) => withSpawnRhythm(d, 'honey', beat, 'arena'));
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    const spawner = edited.deck.cards[0]!.spawners!.find((s) => s.thing === 'honey')!;
    expect(spawner).toEqual({ id: 'honey', thing: 'honey', from: 'anywhere', beat: 'rhythm-honey', cap: 4 });
    expect(edited.deck.beats).toEqual([{ id: 'rhythm-honey', taps: [{ t: 500 }, { t: 1500 }, { t: 2500 }] }]);
    expect(spawnerSentence(spawner, edited.deck)).toBe('Honeys turn up anywhere on your beat, at most 4 at once.');
    // Recorded again: the same beat is replaced, never a second one.
    const again = withSpawnRhythm(edited.deck, 'honey', rhythmFromRecording('rhythm', taps([800]))!, 'arena');
    expect(again.beats).toEqual([{ id: 'rhythm-honey', taps: [{ t: 800 }] }]);
    expect(validateDeckForPlay(again).ok).toBe(true);
  });

  it('adds a spawner from the card’s side when the card has none for the thing (a Run card: at its height, ahead)', () => {
    const deck = starter('run-hop');
    const beat = rhythmFromRecording('rhythm', taps([1000, 2000]))!;
    const edited = tryEdit(deck, (d) => withSpawnRhythm(d, 'coin', beat, 'run'));
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    expect(edited.deck.cards[0]!.spawners).toEqual([{ id: 'coin-come', thing: 'coin', from: 'right', at: { x: 0, y: 440 }, beat: 'rhythm-coin', cap: SPAWN_CAP_DEFAULT }]);
    expect(spawnSideOf({ ...deck.cards[0]!, scroll: 'up' } as Deck['cards'][number])).toBe('top');
    expect(spawnSideOf(starter('aim-knock').cards[0]!)).toBe('top');
  });

  it('never overwrites a beat something else plays, and drops one nothing plays any more', () => {
    const deck = structuredClone(neonRun) as unknown as Deck;
    const card = deck.cards.find((c) => (c.spawners ?? []).some((s) => s.beat))!;
    const shared = card.spawners!.find((s) => s.beat)!;
    const beat = rhythmFromRecording('rhythm', taps([1000, 2000]))!;
    const edited = tryEdit(deck, (d) => withSpawnRhythm(d, shared.thing, beat, card.id));
    expect(edited.ok).toBe(true);
    if (!edited.ok) return;
    const after = edited.deck.cards.find((c) => c.id === card.id)!.spawners!.find((s) => s.thing === shared.thing)!;
    const played = (deck.cards.flatMap((c) => c.spawners ?? []).filter((s) => s.beat === shared.beat).length > 1);
    if (played) {
      expect(after.beat).not.toBe(shared.beat);
      expect(edited.deck.beats?.some((b) => b.id === shared.beat)).toBe(true);
    }
    expect(after.lane).toBeUndefined();
    // Recording another thing's own rhythm leaves the arena's old beat-less spawners alone; a spawner moved off its own
    // beat leaves no beat behind that nothing plays.
    const arena = tryEdit(starter('arena-swarm'), (d) => withSpawnRhythm(d, 'bee', beat, 'arena'));
    expect(arena.ok).toBe(true);
    if (!arena.ok) return;
    const moved = structuredClone(arena.deck);
    moved.cards[0]!.spawners!.find((s) => s.thing === 'honey')!.beat = 'rhythm-bee';
    delete moved.cards[0]!.spawners!.find((s) => s.thing === 'honey')!.rhythm;
    const split = withSpawnRhythm(moved, 'bee', beat, 'arena');
    expect(split.cards[0]!.spawners!.find((s) => s.thing === 'bee')!.beat).toBe('rhythm-bee-2');
    expect(split.beats?.map((b) => b.id).sort()).toEqual(['rhythm-bee', 'rhythm-bee-2']);
  });

  it('a card with every spawner it can hold refuses a new one in words', () => {
    const deck = starter('arena-swarm');
    deck.things.push(...Array.from({ length: SPAWNERS_PER_CARD_MAX }, (_, i) => ({ id: `pip-${i}`, name: `Pip ${i}`, look: { art: 'pack:prop-1' }, body: { is: 'ghost' as const } })));
    deck.cards[0]!.spawners = Array.from({ length: SPAWNERS_PER_CARD_MAX }, (_, i) => ({ id: `pips-${i}`, thing: `pip-${i}`, from: 'top' as const, rhythm: 'rarely' as const, cap: 1 }));
    const refused = tryEdit(deck, (d) => withSpawnRhythm(d, 'honey', rhythmFromRecording('r', taps([500]))!, 'arena'));
    expect(refused).toEqual({ ok: false, message: `A card brings in at most ${SPAWNERS_PER_CARD_MAX} kinds of things: this one has ${SPAWNERS_PER_CARD_MAX}.` });
  });
});

describe('what a recording can become for a thing', () => {
  it('its moves where it can walk a path, the beat with a Beat card, a spawn rhythm for what is not the player’s or a ground', () => {
    const run = starter('run-hop');
    expect(reactionResults(run, 'coin')).toEqual(['moves', 'spawn']);
    expect(reactionResults(run, 'frog')).not.toContain('spawn');
    expect(reactionResults(run, 'ground')).not.toContain('spawn');
    expect(reactionResults(starter('beat-tap'), 'drum')).toEqual(expect.arrayContaining(['beat', 'spawn']));
    // An Ask card reads the finger itself: nothing comes in there.
    expect(reactionResults(starter('ask-jump'), 'lily')).not.toContain('spawn');
    // On the mixed game, the card the world shows decides.
    const mixed = starter('mixed-frog');
    expect(reactionResults(mixed, 'bird', 'arena')).toContain('spawn');
    expect(reactionResults(mixed, 'bird', 'ask')).not.toContain('spawn');
    expect(reactionResults(run, 'nobody')).toEqual([]);
    // The lesson is offered where the recording can become something.
    expect(lessonsFor(run, 'coin')).toContain('react');
  });
});
