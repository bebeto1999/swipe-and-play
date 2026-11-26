import {
  BEAT_LANES_MAX,
  OUTLINE_BODIES,
  PATH_MS_MAX,
  PATH_POINTS,
  POSITION,
  WORLD,
  beatFromTaps,
  cardHeroOf,
  moveFits,
  type Card,
  type Deck,
  type Path,
  type PathPlay,
  type RecordedTap,
  type Thing,
} from '@sap/deck';
import { cardOf } from './rule';

/**
 * Screen C, "Teach by doing" (v2.0 step 14b): the creator shows the game what to do and Studio writes it down as the
 * deck's own data. Draw a path (a finger dragged over the world: a deck `path` of offsets in milliseconds, worn as Moves →
 * Walks a path, played on repeat, once, or when you come near), Trace the ground (a sideways drag across the world: an
 * outline path on a still thing, Body → Traced ground, the floor), Tap a beat (taps on the world: a Beat card's beat by
 * `beatFromTaps`), Say a line (a typed `say` effect; the text filter reads it at Publish). Pure: the editor holds each
 * result to the player's check (`tryEdit`) and keeps it as one undo step.
 */
export type Lesson = 'path' | 'ground' | 'beat' | 'say';
export const LESSONS: readonly Lesson[] = ['path', 'ground', 'beat', 'say'];

/** A finger's sample: milliseconds since it went down, and where it was (CSS pixels of the world's frame). */
export interface Sample {
  t: number;
  x: number;
  y: number;
}

/** The deck's first Beat card (the one a tapped beat goes to). */
export const beatCardOf = (deck: Deck, prefer?: string | null): Extract<Card, { kind: 'beat' }> | undefined =>
  deck.cards.find((c): c is Extract<Card, { kind: 'beat' }> => c.kind === 'beat' && c.id === prefer) ?? deck.cards.find((c): c is Extract<Card, { kind: 'beat' }> => c.kind === 'beat');

/** The thing a traced ground goes on: `thing` itself if it is already a ground (a still strip or a traced line), else the deck's ground (else none: a new one is made). */
export function groundOf(deck: Deck, thingId: string): Thing | undefined {
  const isGround = (t: Thing) => OUTLINE_BODIES.includes(t.body.is) && (t.body.outline !== undefined || t.look.size === 'huge');
  const own = deck.things.find((t) => t.id === thingId);
  if (own && isGround(own)) return own;
  return deck.things.find(isGround);
}

/** What `thing` can be taught here: a path when its body can walk one, the ground always (its own or the deck's), a beat with a Beat card, a line always. */
export function lessonsFor(deck: Deck, thingId: string): Lesson[] {
  const thing = deck.things.find((t) => t.id === thingId);
  if (!thing) return [];
  return LESSONS.filter((l) => {
    if (l === 'path') return moveFits('patrols', thing.body.is);
    if (l === 'beat') return !!beatCardOf(deck);
    return true;
  });
}

/** The letterbox's scale of a frame `w` by `h` CSS pixels (the runtime's `stageTransform`: the world fitted, centred). */
export const stageScale = (w: number, h: number) => Math.max(0.01, Math.min(w / WORLD.w, h / WORLD.h));

/** Samples closer than this in time are one (a path keeps at most `PATH_POINTS.max` points). */
export const SAMPLE_MS = 40;
/** A drag shorter than this (stage units) taught nothing. */
export const MIN_TRAVEL = 12;

/** Thins samples to at most `max`, keeping the first and the last. */
function thin<T>(items: readonly T[], max: number): T[] {
  if (items.length <= max) return [...items];
  const out: T[] = [];
  for (let i = 0; i < max; i += 1) out.push(items[Math.round((i * (items.length - 1)) / (max - 1))] as T);
  return out;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * A dragged path as the deck keeps it: offsets from where the finger went down, in stage units (`scale`: CSS pixels per
 * unit), at whole milliseconds going forward, at most `PATH_POINTS.max` points and `PATH_MS_MAX` long. Null when the
 * finger hardly moved.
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

/** A path's length in whole seconds (at least one): "Repeat it, every 4 s". */
export const pathSeconds = (path: Path) => Math.max(1, Math.round((path.points[path.points.length - 1]?.t ?? 0) / 1000));

/** A free path id for `thing` (`path-<thing>`, the thing's own kept when it has one). */
export function pathIdFor(deck: Deck, thing: Thing, kind: 'path' | 'ground'): string {
  const own = kind === 'path' ? thing.moves?.path : thing.body.outline;
  if (own) return own;
  const taken = new Set((deck.paths ?? []).map((p) => p.id));
  const base = `${kind}-${thing.id}`.slice(0, 22);
  let id = base;
  for (let i = 2; taken.has(id); i += 1) id = `${base.slice(0, 20)}-${i}`;
  return id;
}

/** The deck with `path` put in (replacing one of the same id). A copy. */
function withPathEntry(deck: Deck, path: Path): Deck {
  const next = structuredClone(deck);
  next.paths = [...(next.paths ?? []).filter((p) => p.id !== path.id), path];
  return next;
}

/** Draw a path: the thing walks the dragged path (Moves → Walks a path), played as `play`; its pace kept. A copy. */
export function withPath(deck: Deck, thingId: string, path: Path, play: PathPlay): Deck {
  const next = withPathEntry(deck, path);
  const thing = next.things.find((t) => t.id === thingId);
  if (!thing) return next;
  const pace = thing.moves?.pace;
  thing.moves = { does: 'patrols', path: path.id, ...(play !== 'repeat' ? { play } : {}), ...(pace ? { pace } : {}) };
  return next;
}

/**
 * How a finger on the world maps to the world's own units: from a thing whose start the deck knows and whose box the
 * frame drew (`parts`: the runtime's hit record, CSS pixels of the frame), the camera and the letterbox are taken off.
 * A still thing placed once is the surest; else the card's hero (it has moved at most a tick); else the stage itself.
 */
export interface PartBox {
  target: { kind: string; id?: string };
  box: { x: number; y: number; w: number; h: number };
}
export type WorldMap = (x: number, y: number) => { x: number; y: number };
export function worldMapOf(deck: Deck, card: Pick<Card, 'put'>, parts: readonly PartBox[] | null, frame: { w: number; h: number }): WorldMap {
  const scale = stageScale(frame.w, frame.h);
  const placed = new Map<string, Array<{ x: number; y: number }>>();
  for (const p of card.put) placed.set(p.of, [...(placed.get(p.of) ?? []), { x: p.x, y: p.y }]);
  const boxes = (parts ?? []).filter((p) => p.target.kind === 'part' && p.target.id && placed.has(p.target.id));
  const thingOf = (id: string) => deck.things.find((t) => t.id === id);
  const once = boxes.filter((p) => placed.get(p.target.id as string)?.length === 1 && !thingOf(p.target.id as string)?.body.outline);
  const hero = cardHeroOf(deck, card)?.id;
  const ref = once.find((p) => thingOf(p.target.id as string)?.body.is === 'still') ?? once.find((p) => p.target.id === hero) ?? once[0];
  if (ref) {
    const at = placed.get(ref.target.id as string)?.[0] as { x: number; y: number };
    const s = frameScale(once, placed, thingOf, scale);
    return (x, y) => ({ x: at.x + (x - ref.box.x) / s, y: at.y + (y - ref.box.y) / s });
  }
  const ox = (frame.w - WORLD.w * scale) / 2;
  const oy = (frame.h - WORLD.h * scale) / 2;
  return (x, y) => ({ x: (x - ox) / scale, y: (y - oy) / scale });
}

/**
 * v2.0 step 14c: the frame's own scale, from the two still things placed once that lie farthest apart (their boxes' distance
 * over their starts'): an Aim card's `camera: frame` zooms the stage past the letterbox's scale, which alone would put a
 * traced floor in the wrong place. The letterbox's scale when no two still things stand far enough apart (40 units).
 */
function frameScale(once: readonly PartBox[], placed: ReadonlyMap<string, Array<{ x: number; y: number }>>, thingOf: (id: string) => Thing | undefined, scale: number): number {
  const still = once.filter((p) => thingOf(p.target.id as string)?.body.is === 'still');
  let best = { d: 40, s: scale };
  for (let i = 0; i < still.length; i += 1) {
    for (let j = i + 1; j < still.length; j += 1) {
      const a = still[i] as PartBox;
      const b = still[j] as PartBox;
      const pa = placed.get(a.target.id as string)?.[0];
      const pb = placed.get(b.target.id as string)?.[0];
      if (!pa || !pb) continue;
      const d = Math.hypot(pb.x - pa.x, pb.y - pa.y);
      const box = Math.hypot(b.box.x - a.box.x, b.box.y - a.box.y);
      if (d > best.d && box > 0) best = { d, s: box / d };
    }
  }
  // A ratio far from the letterbox's (a thing drawn somewhere its start does not say) is not trusted.
  return best.s > scale * 0.5 && best.s < scale * 3 ? best.s : scale;
}

/**
 * Trace the ground: the traced line as an outline path (offsets from its first point, which becomes where the ground is
 * placed), in world units. Null when the finger hardly moved.
 */
export function traceFromDrag(id: string, samples: readonly Sample[], map: WorldMap): { path: Path; at: { x: number; y: number } } | null {
  const first = samples[0];
  if (!first || samples.length < 2) return null;
  const at = map(first.x, first.y);
  const scaled = samples.map((s) => {
    const w = map(s.x, s.y);
    return { t: s.t, x: w.x - at.x, y: w.y - at.y };
  });
  const path = pathFromDrag(id, scaled, 1);
  if (!path) return null;
  return { path, at: { x: Math.round(clamp(at.x, POSITION.xMin, POSITION.xMax)), y: Math.round(clamp(at.y, POSITION.yMin, POSITION.yMax)) } };
}

/** A new ground thing's id (`ground`, else `ground-2`…). */
function freeThingId(deck: Deck, base: string): string {
  const taken = new Set(deck.things.map((t) => t.id));
  let id = base;
  for (let i = 2; taken.has(id); i += 1) id = `${base}-${i}`;
  return id;
}

/**
 * Trace the ground: the deck's ground (`groundOf`; else a new still "Ground" in the pack's tile) wears the traced line
 * (Body → Traced ground); its placements on the card move together so the first starts where the line does. A copy.
 */
export function withGround(deck: Deck, thingId: string, trace: { path: Path; at: { x: number; y: number } }, cardId?: string | null): Deck {
  const ground = groundOf(deck, thingId);
  let next = structuredClone(deck);
  let id = ground?.id;
  if (!id) {
    id = freeThingId(next, 'ground');
    next.things.push({ id, name: 'Ground', look: { art: 'pack:tile', size: 'huge' }, body: { is: 'still', shape: 'box' } });
  }
  const thing = next.things.find((t) => t.id === id) as Thing;
  const path = { ...trace.path, id: pathIdFor(next, thing, 'ground') };
  next = withPathEntry(next, path);
  const worn = next.things.find((t) => t.id === id) as Thing;
  worn.body = { ...worn.body, outline: path.id };
  // (v2.0 step 14c: on the card picked in the deck row, the one the finger traced over, when it is given.)
  const card = (cardId ? next.cards.find((c) => c.id === cardId) : undefined) ?? next.cards.find((c) => c.put.some((p) => p.of === id)) ?? next.cards[0];
  if (!card) return next;
  const first = card.put.find((p) => p.of === id);
  if (!first) {
    card.put.push({ of: id, x: trace.at.x, y: trace.at.y });
    return next;
  }
  const dx = trace.at.x - first.x;
  const dy = trace.at.y - first.y;
  for (const p of card.put) {
    if (p.of !== id) continue;
    p.x = Math.round(clamp(p.x + dx, POSITION.xMin, POSITION.xMax));
    p.y = Math.round(clamp(p.y + dy, POSITION.yMin, POSITION.yMax));
  }
  return next;
}

/** A tapped beat starts a second in (the player's thumb gets ready), whatever the wait before the first tap. */
export const BEAT_START_MS = 1000;
/** The grid a tapped beat snaps to, keeping the thumb's own lag: an eighth of the packs' 120-a-minute loops. */
export const BEAT_GRID_MS = 250;

/** Which lane a tap at `x` of a frame `w` wide lands in, for a card of `lanes` lanes. */
export const laneAt = (x: number, w: number, lanes: number) => clamp(Math.floor((x / Math.max(1, w)) * lanes), 0, Math.min(lanes, BEAT_LANES_MAX) - 1);

/** Tap a beat: the first Beat card's beat from the taps (`beatFromTaps`, snapped to the grid), starting `BEAT_START_MS` in. A copy, or null without taps or a Beat card. */
export function withBeat(deck: Deck, taps: readonly RecordedTap[], cardId?: string | null): Deck | null {
  const card = beatCardOf(deck, cardId);
  const first = taps[0];
  if (!card || !first) return null;
  const from = Math.min(...taps.map((t) => t.t));
  const beat = beatFromTaps(card.beat, taps.map((t) => ({ ...t, t: t.t - from + BEAT_START_MS })), { grid: BEAT_GRID_MS });
  if (!beat.taps.length) return null;
  const next = structuredClone(deck);
  next.beats = [...(next.beats ?? []).filter((b) => b.id !== card.beat), beat];
  return next;
}

/**
 * Say a line: the card's hero says it as its card starts (a rule card: start → say); any other thing says it when the
 * hero touches it (a touch rule on the hero: that thing → say). An earlier line of the same kind is replaced. A copy.
 */
export function withLine(deck: Deck, thingId: string, line: string, cardId?: string | null): Deck {
  const text = line.trim();
  const next = structuredClone(deck);
  const card = cardOf(next, thingId, cardId);
  const hero = cardHeroOf(next, card);
  if (!hero || hero.id === thingId) {
    const moments = [...(card.moments ?? [])];
    const at = moments.findIndex((m) => m.when.on === 'start' && m.then.do === 'say');
    const moment = { when: { on: 'start' as const }, then: { do: 'say' as const, line: text } };
    if (at >= 0) moments[at] = moment;
    else moments.push(moment);
    card.moments = moments;
    return next;
  }
  const rules = [...(hero.touch ?? [])];
  const at = rules.findIndex((r) => r.with === thingId && r.then.do === 'say');
  const rule = { with: thingId, then: { do: 'say' as const, line: text } };
  if (at >= 0) rules[at] = rule;
  else rules.push(rule);
  hero.touch = rules;
  return next;
}

/** The line a thing says now (the one `withLine` wrote), for the field's start. */
export function lineOf(deck: Deck, thingId: string, cardId?: string | null): string {
  const card = cardOf(deck, thingId, cardId);
  const hero = cardHeroOf(deck, card);
  if (!hero || hero.id === thingId) {
    const said = card.moments?.find((m) => m.when.on === 'start' && m.then.do === 'say')?.then;
    return said?.do === 'say' ? said.line : '';
  }
  const said = hero.touch?.find((r) => r.with === thingId && r.then.do === 'say')?.then;
  return said?.do === 'say' ? said.line : '';
}
