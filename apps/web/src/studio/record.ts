import {
  BEAT_LANES_MAX,
  BEAT_TAPS,
  OUTLINE_BODIES,
  PATH_MS_MAX,
  PATH_POINTS,
  POSITION,
  SPAWNERS_PER_CARD_MAX,
  andList,
  beatFromTaps,
  cardHeroOf,
  moveFits,
  type Beat,
  type Card,
  type CardKind,
  type Deck,
  type Path,
  type RecordedTap,
  type SpawnFrom,
  type Spawner,
  type Thing,
} from '@sap/deck';

/**
 * v2.0 step 17 (`e2react`), Record a reaction, and the one recorder under every finger lesson of screen C (step 14b's
 * teach by doing). A finger on the world is recorded as STROKES (where it went down, where it went, when it lifted; CSS
 * pixels of the world's frame, milliseconds since the recording began), and each lesson reads the strokes its own way:
 * Draw a path and Trace the ground keep one drag, Tap a beat every press, and Record a reaction every tap, hold and drag
 * made while the game PLAYS, turned into one of three things the deck already has, each a short list of timestamps:
 *
 * - a Moves pattern (`movesFromRecording`): a deck `path` (Moves → Walks a path): a drag is followed, a tap is a spot the
 *   thing reaches by the tap's time, a hold a spot it stays on while the finger did;
 * - a beat track (`tapsOf` into teach's `withBeat`): every press a note, a press held a hold note, the lane where it landed;
 * - a spawn rhythm (`rhythmFromRecording`, `withSpawnRhythm`): every press a copy of the thing coming in at that moment of
 *   the card (a deck `beats` entry its spawner plays: `spawner.beat`), a held press a short row on a Run card's track.
 *
 * Pure. Every bound is the deck's own cap or a smaller one here: a recording is at most `REACTION_MS_MAX` and
 * `STROKES_MAX` strokes, a stroke at most `STROKE_SAMPLES_MAX` samples; what comes out passes the schema (a path's points,
 * a beat's taps) and the editor holds it to the player's check (`tryEdit`) as one undo step. Nothing leaves the device.
 */

/** A finger's sample: milliseconds (since it went down, or since the recording began), and where it was (CSS pixels of the world's frame). */
export interface Sample {
  t: number;
  x: number;
  y: number;
}

/** One finger's stroke: when it went down (ms since the recording began), its samples (the same clock), when it lifted (null while down). */
export interface Stroke {
  pointer: number;
  t: number;
  samples: Sample[];
  up: number | null;
}

export interface Recording {
  strokes: Stroke[];
  /** The recording reached its cap (time or strokes): nothing more is taken. */
  full: boolean;
}

export interface RecordOptions {
  /** One stroke at a time, and a new one replaces the last (Draw a path, Trace the ground: "drag again"). */
  single?: boolean;
  /** The recording's length cap, milliseconds since it began. */
  maxMs?: number;
}

/** Record a reaction: the longest recording (the game plays this long at most). */
export const REACTION_MS_MAX = 30_000;
/** The most strokes in one recording (taps, holds and drags). */
export const STROKES_MAX = 64;
/** The most samples one stroke keeps (a sample every 16 ms at most: about half a minute of dragging). */
export const STROKE_SAMPLES_MAX = 2048;
/** Moves of one finger closer than this in time are one sample. */
export const SLIDE_MS = 16;
/** Samples closer than this in time are one in a path (a path keeps at most `PATH_POINTS.max` points). */
export const SAMPLE_MS = 40;
/** A stroke that travels less than this (stage units) is a tap or a hold; a path that travels less taught nothing. */
export const MIN_TRAVEL = 12;
/** A spawn rhythm snaps to this grid (a sixteenth of the packs' 120-a-minute loops), keeping the thumb's own lag. */
export const SPAWN_GRID_MS = 125;
/** The most copies a spawn rhythm brings in before it starts again. */
export const SPAWN_TAPS_MAX = 64;
/** A held press brings a row on a Run card's track: at most this long. */
export const SPAWN_HOLD_MAX_MS = 1000;
/** A press held this long is a hold, not a tap (a finger's tap on a phone runs to a tenth of a second and more). */
export const HOLD_GESTURE_MS = 250;
/** A new spawner's most live copies at once. */
export const SPAWN_CAP_DEFAULT = 4;

export const emptyRecording = (): Recording => ({ strokes: [], full: false });

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const active = (rec: Recording, pointer: number) => rec.strokes.findIndex((s) => s.pointer === pointer && s.up === null);
const withStroke = (rec: Recording, at: number, stroke: Stroke): Recording => ({ ...rec, strokes: rec.strokes.map((s, i) => (i === at ? stroke : s)) });

/** A finger goes down at `t`. A copy (the same object when nothing changed). */
export function press(rec: Recording, pointer: number, t: number, x: number, y: number, options: RecordOptions = {}): Recording {
  if (rec.full) return rec;
  const at = Math.max(0, Math.round(t));
  if (options.maxMs !== undefined && at > options.maxMs) return { ...rec, full: true };
  const stroke: Stroke = { pointer, t: at, samples: [{ t: at, x, y }], up: null };
  if (options.single) {
    if (rec.strokes.some((s) => s.up === null)) return rec;
    return { strokes: [stroke], full: false };
  }
  if (active(rec, pointer) >= 0) return rec;
  if (rec.strokes.length >= STROKES_MAX) return { ...rec, full: true };
  return { ...rec, strokes: [...rec.strokes, stroke] };
}

/** The finger moves (a sample every `SLIDE_MS` at most). A copy (the same object when nothing changed). */
export function slide(rec: Recording, pointer: number, t: number, x: number, y: number, options: RecordOptions = {}): Recording {
  const at = active(rec, pointer);
  const stroke = rec.strokes[at];
  if (!stroke) return rec;
  const time = Math.max(stroke.t, Math.round(t));
  if (options.maxMs !== undefined && time > options.maxMs) return { ...lift(rec, pointer, options.maxMs, x, y), full: true };
  const last = stroke.samples[stroke.samples.length - 1];
  if ((last && time - last.t < SLIDE_MS) || stroke.samples.length >= STROKE_SAMPLES_MAX) return rec;
  return withStroke(rec, at, { ...stroke, samples: [...stroke.samples, { t: time, x, y }] });
}

/** The finger lifts (where it lifted is kept). A copy (the same object when that finger was not recorded). */
export function lift(rec: Recording, pointer: number, t: number, x: number, y: number, options: RecordOptions = {}): Recording {
  const at = active(rec, pointer);
  const stroke = rec.strokes[at];
  if (!stroke) return rec;
  const last = stroke.samples[stroke.samples.length - 1];
  const time = Math.max(last?.t ?? stroke.t, Math.min(options.maxMs ?? Number.POSITIVE_INFINITY, Math.round(t)));
  const samples = last && last.t === time ? stroke.samples : [...stroke.samples, { t: time, x, y }];
  return withStroke(rec, at, { ...stroke, samples, up: time });
}

/** Every finger still down lifts where it was (the recording stops). */
export function liftAll(rec: Recording, t: number): Recording {
  let next = rec;
  for (const s of rec.strokes) {
    if (s.up !== null) continue;
    const last = s.samples[s.samples.length - 1] ?? { x: 0, y: 0 };
    next = lift(next, s.pointer, t, last.x, last.y);
  }
  return next;
}

/** When a stroke ended (its lift, else its last sample). */
export const strokeEnd = (s: Stroke) => s.up ?? s.samples[s.samples.length - 1]?.t ?? s.t;

export type Gesture = 'tap' | 'hold' | 'drag';

/** A stroke as the finger meant it: a drag when it travelled `MIN_TRAVEL` stage units (`scale`: CSS pixels per unit), else a hold when it stayed down `HOLD_GESTURE_MS`, else a tap. */
export function gestureOf(stroke: Stroke, scale: number): Gesture {
  const first = stroke.samples[0];
  let travel = 0;
  if (first) for (const s of stroke.samples) travel = Math.max(travel, Math.hypot(s.x - first.x, s.y - first.y));
  if (travel / Math.max(0.01, scale) >= MIN_TRAVEL) return 'drag';
  return strokeEnd(stroke) - stroke.t >= HOLD_GESTURE_MS ? 'hold' : 'tap';
}

export interface RecordingSummary {
  taps: number;
  holds: number;
  drags: number;
  /** From the first press to the last lift, whole seconds (at least one once anything was recorded). */
  seconds: number;
}
export function recordingSummary(rec: Recording, scale: number): RecordingSummary {
  const out: RecordingSummary = { taps: 0, holds: 0, drags: 0, seconds: 0 };
  for (const s of rec.strokes) out[`${gestureOf(s, scale)}s` as 'taps' | 'holds' | 'drags'] += 1;
  if (!rec.strokes.length) return out;
  const from = Math.min(...rec.strokes.map((s) => s.t));
  const to = Math.max(...rec.strokes.map(strokeEnd));
  out.seconds = Math.max(1, Math.round((to - from) / 1000));
  return out;
}

/** The summary in words: "3 taps, a hold and a drag in 4 s" (empty when nothing was recorded). */
export function summaryWords(summary: RecordingSummary): string {
  const word = (n: number, one: string) => (n === 1 ? `a ${one}` : `${n} ${one}s`);
  const parts = [summary.taps ? word(summary.taps, 'tap') : '', summary.holds ? word(summary.holds, 'hold') : '', summary.drags ? word(summary.drags, 'drag') : ''].filter(Boolean);
  if (!parts.length) return '';
  const text = andList(parts);
  return `${text.charAt(0).toUpperCase()}${text.slice(1)} in ${summary.seconds} s`;
}

/** Thins items to at most `max`, keeping the first and the last. */
export function thin<T>(items: readonly T[], max: number): T[] {
  if (items.length <= max) return [...items];
  const out: T[] = [];
  for (let i = 0; i < max; i += 1) out.push(items[Math.round((i * (items.length - 1)) / (max - 1))] as T);
  return out;
}

/**
 * A dragged path as the deck keeps it: offsets from where the finger went down, in stage units (`scale`: CSS pixels per
 * unit), at whole milliseconds going forward, at most `PATH_POINTS.max` points and `PATH_MS_MAX` long. Null when the
 * finger hardly moved. (Step 14b's Draw a path; since step 17 the recorder's.)
 */
export function pathFromDrag(id: string, samples: readonly Sample[], scale: number): Path | null {
  const first = samples[0];
  if (!first || samples.length < 2 || scale <= 0) return null;
  const points: Array<{ t: number; dx: number; dy: number }> = [{ t: 0, dx: 0, dy: 0 }];
  let travel = 0;
  const rest = samples.slice(1);
  rest.forEach((s, i) => {
    const t = Math.round(s.t - first.t);
    if (t > PATH_MS_MAX) return;
    const last = points[points.length - 1] as { t: number; dx: number; dy: number };
    // (Where the finger lifted is kept, however soon after the sample before.)
    const final = i === rest.length - 1;
    if (t - last.t < (final ? 1 : SAMPLE_MS)) return;
    const dx = Math.round(clamp((s.x - first.x) / scale, -POSITION.xMax, POSITION.xMax));
    const dy = Math.round(clamp((s.y - first.y) / scale, -POSITION.yMax, POSITION.yMax));
    travel = Math.max(travel, Math.hypot(dx, dy));
    points.push({ t, dx, dy });
  });
  if (points.length < PATH_POINTS.min || travel < MIN_TRAVEL) return null;
  return { id, points: thin(points, PATH_POINTS.max) };
}

/** The last stroke's samples (a one-drag lesson's drag), or none. */
export const lastDrag = (rec: Recording): Sample[] => rec.strokes[rec.strokes.length - 1]?.samples ?? [];

/**
 * A Moves pattern from a recording: the strokes in time order as one walk: a drag followed sample by sample, a tap a spot
 * reached by the tap's time (the thing goes there in a straight line from where it was), a hold a spot kept while the
 * finger stayed down; offsets from where the finger first went down (Draw a path's rule). A single drag is exactly Draw a
 * path's. Null when nothing moved (taps all on one spot).
 */
export function movesFromRecording(id: string, rec: Recording, scale: number): Path | null {
  const samples: Sample[] = [];
  const add = (s: Sample) => {
    const last = samples[samples.length - 1];
    if (!last || s.t > last.t) samples.push(s);
  };
  for (const stroke of [...rec.strokes].sort((a, b) => a.t - b.t)) {
    const first = stroke.samples[0];
    if (!first) continue;
    const gesture = gestureOf(stroke, scale);
    if (gesture === 'drag') {
      for (const s of stroke.samples) add(s);
      continue;
    }
    add({ t: stroke.t, x: first.x, y: first.y });
    if (gesture === 'hold') add({ t: strokeEnd(stroke), x: first.x, y: first.y });
  }
  return pathFromDrag(id, samples, scale);
}

/** Which lane a tap at `x` of a frame `w` wide lands in, for a card of `lanes` lanes. */
export const laneAt = (x: number, w: number, lanes: number) => clamp(Math.floor((x / Math.max(1, w)) * lanes), 0, Math.min(lanes, BEAT_LANES_MAX) - 1);

/** Every press as a tap of a beat: when it went down, how long it stayed down, and (with `lanes`) the lane where it landed in a frame `w` wide. */
export function tapsOf(rec: Recording, lanes?: { w: number; lanes: number }): RecordedTap[] {
  return [...rec.strokes]
    .sort((a, b) => a.t - b.t)
    .map((s) => {
      const tap: RecordedTap = { t: s.t };
      const lane = lanes ? laneAt(s.samples[0]?.x ?? 0, lanes.w, lanes.lanes) : 0;
      if (lane > 0) tap.lane = lane;
      if (s.up !== null) tap.hold = s.up - s.t;
      return tap;
    });
}

/**
 * A spawn rhythm from a recording: every press a copy coming in at that moment of the card (milliseconds from the card's
 * start: the recording begins with the world's first frame), snapped to `SPAWN_GRID_MS` keeping the thumb's lag
 * (`beatFromTaps`: presses in one step are one), a press held at least `HOLD_GESTURE_MS` a hold of at most `SPAWN_HOLD_MAX_MS`
 * (a row on a Run card's track), one lane, at most `SPAWN_TAPS_MAX` copies. Null when nothing was pressed.
 */
export function rhythmFromRecording(id: string, rec: Recording): Beat | null {
  const taps = tapsOf(rec).map((t): RecordedTap => (t.hold === undefined || t.hold < HOLD_GESTURE_MS ? { t: t.t } : { t: t.t, hold: Math.min(SPAWN_HOLD_MAX_MS, t.hold) }));
  if (!taps.length) return null;
  const beat = beatFromTaps(id, taps, { grid: SPAWN_GRID_MS });
  const kept = beat.taps.slice(0, Math.min(SPAWN_TAPS_MAX, BEAT_TAPS.max)).map((t) => (t.hold ? { t: t.t, hold: Math.min(SPAWN_HOLD_MAX_MS, t.hold) } : { t: t.t }));
  return kept.length ? { id, taps: kept } : null;
}

// ---------------------------------------------------------------------------------------------
// What a recording can become, and the spawn rhythm in the deck
// ---------------------------------------------------------------------------------------------

/** What Record a reaction turns the recording into: the thing's moves, the game's beat, or when copies of the thing come. */
export type Becomes = 'moves' | 'beat' | 'spawn';
export const BECOMES: readonly Becomes[] = ['moves', 'beat', 'spawn'];

/** The cards whose world a spawner brings copies into (Ask, Tell and Dress read the finger themselves). */
export const SPAWN_CARDS: readonly CardKind[] = ['run', 'arena', 'aim', 'beat'];

const isGround = (t: Thing) => OUTLINE_BODIES.includes(t.body.is) && (t.body.outline !== undefined || t.look.size === 'huge');
const cardFor = (deck: Deck, thingId: string, cardId?: string | null): Card | undefined =>
  (cardId ? deck.cards.find((c) => c.id === cardId) : undefined) ?? deck.cards.find((c) => c.put.some((p) => p.of === thingId)) ?? deck.cards[0];

/**
 * What a recording can become for `thing` on card `cardId`: its moves when its body can walk a path; the beat when the game
 * has a Beat card; a spawn rhythm when the card brings copies in and the thing is not the player's (the card's hero or a
 * thing with a Control tray) nor a ground.
 */
export function reactionResults(deck: Deck, thingId: string, cardId?: string | null): Becomes[] {
  const thing = deck.things.find((t) => t.id === thingId);
  if (!thing) return [];
  const card = cardFor(deck, thingId, cardId);
  return BECOMES.filter((b) => {
    if (b === 'moves') return moveFits('patrols', thing.body.is);
    if (b === 'beat') return deck.cards.some((c) => c.kind === 'beat');
    return !!card && SPAWN_CARDS.includes(card.kind) && cardHeroOf(deck, card)?.id !== thing.id && !thing.control?.length && !isGround(thing);
  });
}

/** Whether beat `id` is played anywhere but by spawner `except` of card `card` (a Beat card's own, or another spawner's). */
function beatPlayed(deck: Deck, id: string, except?: { card: string; index: number }): boolean {
  return deck.cards.some((c) => (c.kind === 'beat' && c.beat === id) || (c.spawners ?? []).some((s, i) => s.beat === id && !(except && c.id === except.card && i === except.index)));
}

function freeId(taken: ReadonlySet<string>, base: string): string {
  const root = base.slice(0, 24);
  let id = root;
  for (let i = 2; taken.has(id); i += 1) id = `${root.slice(0, 21)}-${i}`;
  return id;
}

/** Where a new spawner's copies come in from on a card: a Run card's side ahead, an Arena anywhere, else from above. */
export function spawnSideOf(card: Card): SpawnFrom {
  if (card.kind === 'run') return ({ right: 'right', left: 'left', up: 'top', down: 'bottom' } as const)[card.scroll ?? 'right'];
  if (card.kind === 'arena') return 'anywhere';
  return 'top';
}

/**
 * The spawn rhythm in the deck: the card's spawner of the thing plays `beat` (its rhythm word replaced; one lane no more),
 * else a new spawner brings it in from the card's side (on a sideways Run card at the height the thing first stands
 * there), at most `SPAWN_CAP_DEFAULT` copies at once. The beat goes in under the spawner's own id when nothing else plays
 * it, else under a free `rhythm-<thing>`; a beat nothing plays any more goes. A copy.
 */
export function withSpawnRhythm(deck: Deck, thingId: string, beat: Beat, cardId?: string | null): Deck {
  const next = structuredClone(deck);
  const card = cardFor(next, thingId, cardId);
  if (!card || !next.things.some((t) => t.id === thingId)) return next;
  const spawners = [...(card.spawners ?? [])];
  const index = spawners.findIndex((s) => s.thing === thingId);
  const old = index >= 0 ? (spawners[index] as Spawner) : undefined;
  const beats = new Set((next.beats ?? []).map((b) => b.id));
  const own = old?.beat && !beatPlayed(next, old.beat, { card: card.id, index }) ? old.beat : undefined;
  const id = own ?? freeId(beats, `rhythm-${thingId}`);
  next.beats = [...(next.beats ?? []).filter((b) => b.id !== id), { ...beat, id }];
  if (old) {
    const { rhythm: _rhythm, lane: _lane, ...rest } = old;
    spawners[index] = { ...rest, beat: id };
  } else {
    if (spawners.length >= SPAWNERS_PER_CARD_MAX) throw new Error(`A card brings in at most ${SPAWNERS_PER_CARD_MAX} kinds of things: this one has ${spawners.length}.`);
    const from = spawnSideOf(card);
    const first = card.put.find((p) => p.of === thingId);
    const sideways = card.kind === 'run' && (from === 'right' || from === 'left');
    spawners.push({
      id: freeId(new Set(spawners.map((s) => s.id)), `${thingId}-come`),
      thing: thingId,
      from,
      ...(sideways && first ? { at: { x: 0, y: Math.round(clamp(first.y, POSITION.yMin, POSITION.yMax)) } } : {}),
      beat: id,
      cap: SPAWN_CAP_DEFAULT,
    });
  }
  card.spawners = spawners;
  if (old?.beat && old.beat !== id && !beatPlayed(next, old.beat)) next.beats = next.beats.filter((b) => b.id !== old.beat);
  return next;
}
