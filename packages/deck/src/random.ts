import { GAME_LENGTHS, GAME_MOODS_MAX, MOODS, type InputKind } from '@sap/shared';
import type { AskQuestion, Card, Control, Count, Deck, Effect, Light, Look, Moment, Mode, Spawner, TellPage, Thing, TouchRule, Trigger } from './schema';
import { MOMENT_PAIRS, effectFitsTrigger, triggerFits } from './cards';
import { BREAK_BODIES, HERO_CARDS, MOVE_BODIES, SEGMENT_BODIES, SPIN_BODIES, TOUCH_EFFECTS, VERB_BODIES, cardPlays, moveFits, verbFits, type HeroCardKind } from './trays';
import {
  ART_KINDS,
  ASK_STYLES,
  BACKDROP_WORDS,
  BEAT_MISSES_DEFAULT,
  BEGIN_WORDS,
  GAP_WORDS,
  GOAL_KINDS,
  MISS_CARDS,
  BODY_KINDS,
  BOUNCE_WORDS,
  CONTROL_VERBS,
  COUNT_ROLES,
  COUNTS_PER_THING_MAX,
  DRIFT_WORDS,
  FACE_WORDS,
  FADE_WORDS,
  MOVE_KINDS,
  OTHER_FATES,
  SHAPE_WORDS,
  SPIN_WORDS,
  type ArtKind,
  type BodyKind,
  type ControlVerb,
  type MoveKind,
  RUN_CAMERAS,
  CAPS,
  CARD_KINDS,
  CHAOS_WORDS,
  CONTROL_FITS,
  DARKNESS_WORDS,
  EDGE_WORDS,
  GRAVITY_WORDS,
  INPUT_KINDS,
  JOINT_KINDS,
  LENGTH_WORDS,
  LIGHT_AIMS,
  LIGHT_COLOURS,
  LIGHT_KINDS,
  MUSIC_WORDS,
  PACE_WORDS,
  PATH_PLAYS,
  POWER_WORDS,
  REACH_WORDS,
  RHYTHM_WORDS,
  SCROLLS,
  SIZE_UNITS,
  SIZE_WORDS,
  SPAWN_FROM,
  SPEED_CHANGES,
  SPEED_WORDS,
  TIME_OF_DAY_WORDS,
  TIMER_WORDS,
  WEIGHT_WORDS,
  WINDOW_WORDS,
  WORLD,
  type CardKind,
  type Tier,
} from './vocabulary';

/** mulberry32 (the same as `@sap/templates` `random.ts`): tiny, seedable, plenty for test data. Numbers in [0, 1). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const WORDS = ['dash', 'pop', 'zoom', 'nap', 'moon', 'taco', 'wobble', 'pixel', 'comet', 'mango', 'robot', 'bubble', 'disco', 'snack'];
const CREATORS = ['harness', 'ada', 'kofi', 'mina'];
const PACK_SLOTS = ['hero', 'enemy-1', 'enemy-2', 'enemy-3', 'tile', 'prop-1', 'prop-2', 'fx-spark'];

export interface RandomDeckOptions {
  /** The cards' kinds in order (absent: one to four at random; a Studio deck may have ten). */
  kinds?: ReadonlyArray<CardKind>;
  /** The deck's tier (absent: free, Studio one time in seven). */
  tier?: Tier;
}

type R = () => number;
const pick = <T>(r: R, list: ReadonlyArray<T>): T => {
  const item = list[Math.floor(r() * list.length)];
  if (item === undefined) throw new Error('pick() needs a non-empty list');
  return item;
};
const int = (r: R, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));
const chance = (r: R, p: number) => r() < p;
const maybe = <T>(r: R, p: number, make: () => T): T | undefined => (chance(r, p) ? make() : undefined);
/** An object without its undefined fields (so the JSON is what a creator would save). */
const tidy = <T extends object>(value: T): T => Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as T;

function words(r: R, max: number): string {
  let out = pick(r, WORDS);
  while (chance(r, 0.6)) {
    const next = `${out} ${pick(r, WORDS)}`;
    if (next.length > max) break;
    out = next;
  }
  return out.slice(0, max);
}

/** The cast the generator draws from: a name, and the stickers that make it that thing. */
interface Role {
  id: string;
  name: string;
  body: Thing['body'];
  moves?: Thing['moves'];
}
const ROLES: ReadonlyArray<Role> = [
  { id: 'coin', name: 'Coin', body: { is: 'ghost' } },
  { id: 'block', name: 'Block', body: { is: 'still', shape: 'box' } },
  { id: 'chaser', name: 'Chaser', body: { is: 'floats' }, moves: { does: 'follows', pace: 'slow' } },
  { id: 'spring', name: 'Spring', body: { is: 'still' } },
  { id: 'platform', name: 'Platform', body: { is: 'still', shape: 'box' } },
  { id: 'boss', name: 'Boss', body: { is: 'falls', weight: 'heavy' }, moves: { does: 'follows' } },
  { id: 'firefly', name: 'Firefly', body: { is: 'floats', weight: 'feather' }, moves: { does: 'wanders' } },
  { id: 'target', name: 'Target', body: { is: 'falls', shape: 'box', breaks: true } },
  { id: 'ball', name: 'Ball', body: { is: 'bounces', shape: 'ball' } },
  { id: 'wheel', name: 'Wheel', body: { is: 'rolls', shape: 'ball' } },
  { id: 'sign', name: 'Sign', body: { is: 'ghost' } },
  { id: 'bird', name: 'Bird', body: { is: 'floats' }, moves: { does: 'flees', pace: 'fast' } },
];

/**
 * A valid deck for `seed`: the same one for the same seed, another for the next. Every card kind, the six
 * trays, moments with every trigger and effect, spawners, joints, lights, paths, beats, modes, dials, a remix
 * chain, bricks' credit and the Lite seam all come up over the seeds; references are drawn from what exists,
 * so `validateDeck` passes by construction (the property test keeps it so). Small on purpose (a few things, a
 * few placements): the harness and the runtime's replay tests run hundreds of them.
 */
export function randomDeck(seed: number, options: RandomDeckOptions = {}): Deck {
  const r = rng(seed);
  const tier: Tier = options.tier ?? (chance(r, 1 / 7) ? 'studio' : 'free');
  const caps = CAPS[tier];
  const kinds: CardKind[] = options.kinds?.length ? [...options.kinds] : Array.from({ length: int(r, 1, tier === 'studio' ? 10 : 4) }, () => pick(r, CARD_KINDS));
  const pack = maybe(r, 0.7, () => `pack-${pick(r, WORDS)}`);
  const art = (slot: string): string => {
    if (pack && chance(r, 0.8)) return `pack:${slot}`;
    if (chance(r, 0.15)) return `photos/0f3c2b1a-5d6e-4f70-8a9b-0c1d2e3f4a5b/${'ab12cd34'.repeat(8)}.png`;
    return chance(r, 0.5) ? `library/${pick(r, WORDS)}.svg` : `/catalog/assets/${pick(r, WORDS)}/${slot}.svg`;
  };
  const look = (slot: string): Look => tidy({ art: art(slot), size: maybe(r, 0.5, () => pick(r, SIZE_WORDS)), flip: maybe(r, 0.1, () => true) });

  // Counts: a score always, lives often, one of the creator's own sometimes.
  const counts: Deck['counts'] = [{ id: 'score', label: 'Score', start: 0, role: 'score' }];
  if (chance(r, 0.7)) counts.push({ id: 'lives', label: 'Lives', start: int(r, 1, 5), role: 'lives', max: 5 });
  if (chance(r, 0.4)) counts.push(tidy({ id: 'homework', label: words(r, 20), start: 0, role: 'own' as const, show: maybe(r, 0.5, () => true) }));
  if (chance(r, 0.2)) counts.push({ id: 'clock', label: 'Time left', start: int(r, 10, 90), role: 'timer' });
  const countIds = counts.map((c) => c.id);

  // Paths and beats.
  const paths: Deck['paths'] = Array.from({ length: int(r, 0, 2) }, (_, i) => {
    let t = 0;
    const points = [{ t: 0, dx: 0, dy: 0 }];
    for (let k = int(r, 1, 7); k > 0; k -= 1) {
      t += int(r, 50, 1500);
      points.push({ t, dx: int(r, -200, 200), dy: int(r, -200, 200) });
    }
    return { id: `path-${i + 1}`, points };
  });
  const beats: Deck['beats'] = Array.from({ length: Math.max(kinds.includes('beat') ? 1 : 0, int(r, 0, 1)) }, (_, i) => {
    let t = int(r, 0, 500);
    const lanes = int(r, 1, 3);
    const taps = Array.from({ length: int(r, 4, 16) }, () => {
      const tap = tidy({ t, lane: lanes > 1 ? int(r, 0, lanes - 1) : undefined, hold: maybe(r, 0.15, () => int(r, 200, 1000)) });
      t += int(r, 200, 900);
      return tap;
    });
    return { id: `beat-${i + 1}`, taps };
  });
  const pathIds = paths.map((p) => p.id);
  const beatIds = beats.map((b) => b.id);

  // The hero: a thing the thumb drives; one control per gesture, each verb one its gesture can do.
  const gestures = [...INPUT_KINDS].filter(() => chance(r, 0.5)) as InputKind[];
  if (gestures.length === 0) gestures.push(pick(r, INPUT_KINDS));
  const control: Control[] = gestures.map((on) => ({ on, does: pick(r, CONTROL_FITS[on]) }));
  const hero: Thing = tidy({
    id: 'hero',
    name: pick(r, ['Frog', 'Fox', 'Robot', 'Comet']),
    look: look('hero'),
    body: tidy({ is: pick(r, ['falls', 'floats', 'rolls'] as const), weight: maybe(r, 0.4, () => pick(r, WEIGHT_WORDS)) }),
    moves: maybe(r, 0.3, () => ({ does: 'none' as const })),
    control,
    counts: countIds.slice(0, int(r, 0, Math.min(2, countIds.length))),
  });
  // The rest of the cast, each role once.
  const roles = [...ROLES].sort(() => r() - 0.5).slice(0, int(r, 2, Math.min(6, caps.things - 1)));
  const things: Thing[] = [hero, ...roles.map((role, i): Thing => {
    const moves = role.moves && chance(r, 0.8) ? role.moves : pathIds.length && chance(r, 0.3) ? tidy({ does: 'patrols' as const, path: pick(r, pathIds), play: maybe(r, 0.6, () => pick(r, PATH_PLAYS)), pace: maybe(r, 0.5, () => pick(r, PACE_WORDS)) }) : undefined;
    const body = role.id === 'platform' && pathIds.length && chance(r, 0.3) ? { ...role.body, outline: pick(r, pathIds) } : role.body;
    return tidy({ id: role.id, name: role.name, look: look(PACK_SLOTS[(i + 1) % PACK_SLOTS.length] ?? 'prop-1'), body, moves });
  })];
  const thingIds = things.map((t) => t.id);
  // Modes (step 14's seam) on one thing now and then.
  if (chance(r, 0.25)) {
    const who = pick(r, things.slice(1));
    who.modes = [{ id: 'angry', moves: { does: 'follows', pace: 'fast' }, look: look('enemy-3') }];
  }
  const modesOf = (id: string) => things.find((t) => t.id === id)?.modes?.map((m) => m.id) ?? [];
  const cardIds = kinds.map((_, i) => `card-${i + 1}`);

  const effect = (spawners: ReadonlyArray<string>): Effect => {
    const options: Array<() => Effect> = [
      () => ({ do: 'count', count: pick(r, countIds), by: pick(r, [1, 1, 5, -1, 10]) }),
      () => ({ do: 'ouch' }),
      () => ({ do: 'bounce' }),
      () => ({ do: 'carry' }),
      () => ({ do: 'open', thing: pick(r, thingIds) }),
      () => ({ do: 'say', line: words(r, 40) }),
      () => ({ do: 'win' }),
      () => ({ do: 'lose' }),
      () => tidy({ do: 'solid' as const, while: maybe(r, 0.5, () => pick(r, ['lit', 'dark'] as const)) }),
      () => tidy({ do: 'light' as const, thing: maybe(r, 0.6, () => pick(r, thingIds)), set: pick(r, ['on', 'off', 'toggle'] as const) }),
      () => ({ do: 'speed', to: pick(r, SPEED_CHANGES) }),
      () => ({ do: 'sky', to: pick(r, TIME_OF_DAY_WORDS) }),
      () => ({ do: 'music', to: pick(r, MUSIC_WORDS) }),
      () => ({ do: 'slowmo', seconds: int(r, 1, 5) }),
      () => tidy({ do: 'spawn' as const, thing: pick(r, thingIds), count: maybe(r, 0.5, () => int(r, 1, 5)) }),
      () => ({ do: 'darkness', to: pick(r, DARKNESS_WORDS) }),
    ];
    if (cardIds.length > 1) options.push(() => ({ do: 'go', card: pick(r, cardIds) }));
    if (spawners.length) options.push(() => ({ do: 'spawner', spawner: pick(r, spawners), set: pick(r, ['on', 'off'] as const) }));
    const withModes = thingIds.filter((id) => modesOf(id).length);
    if (withModes.length) {
      options.push(() => {
        const thing = pick(r, withModes);
        return { do: 'mode', thing, mode: pick(r, modesOf(thing)) };
      });
    }
    return pick(r, options)();
  };
  const trigger = (kind: CardKind): Trigger => {
    const options: Array<() => Trigger> = [
      () => ({ on: 'start' }),
      () => ({ on: 'time', seconds: int(r, 1, 60) }),
      () => ({ on: 'count', count: pick(r, countIds), reaches: int(r, 1, 20) }),
      () => ({ on: 'touch', a: 'hero', b: pick(r, thingIds.slice(1)) }),
      () => ({ on: 'light', thing: pick(r, thingIds), is: pick(r, ['lit', 'dark'] as const) }),
      () => ({ on: 'best', count: 'score' }),
      // v2.0 step 10b: a thing breaking (the target role breaks).
      () => ({ on: 'break', thing: pick(r, thingIds.slice(1)) }),
    ];
    // v2.0 step 12: a miss, on the cards a player can miss on (its number fitted to the card below).
    if (triggerFits('miss', kind)) options.push(() => ({ on: 'miss', times: int(r, 1, 3) }));
    return pick(r, options)();
  };

  // Touch rules, once every id is known.
  for (const thing of things) {
    if (!chance(r, 0.6)) continue;
    const others = thingIds.filter((id) => id !== thing.id);
    thing.touch = Array.from({ length: int(r, 1, 3) }, () => tidy({ with: pick(r, others), then: effect([]), other: maybe(r, 0.6, () => pick(r, ['vanishes', 'stays', 'returns', 'follows'] as const)) }));
  }

  const position = (screens: number) => ({ x: int(r, 0, WORLD.w * screens - 1), y: int(r, 0, WORLD.h - 1) });
  const cards: Card[] = kinds.map((kind, i): Card => {
    const id = cardIds[i] ?? `card-${i + 1}`;
    const screens = kind === 'run' ? int(r, 1, 8) : 1;
    const put: Card['put'] = kind === 'tell' && chance(r, 0.5) ? [] : [{ of: 'hero', ...position(1) }];
    for (let k = int(r, 0, Math.min(9, caps.onScreen - 1)); k > 0; k -= 1) put.push(tidy({ of: pick(r, thingIds.slice(1)), ...position(screens), flip: maybe(r, 0.1, () => true) }));
    const placed = [...new Set(put.map((p) => p.of))];
    const copies = (thing: string) => put.filter((p) => p.of === thing).length;
    const spawners: Spawner[] = Array.from({ length: int(r, 0, 2) }, (_, k) => {
      const from = pick(r, SPAWN_FROM);
      const byBeat = beatIds.length > 0 && chance(r, 0.4);
      return tidy({
        id: `spawner-${k + 1}`,
        thing: pick(r, thingIds.slice(1)),
        from,
        at: from === 'here' ? position(1) : undefined,
        rhythm: byBeat ? undefined : pick(r, RHYTHM_WORDS),
        beat: byBeat ? pick(r, beatIds) : undefined,
        cap: int(r, 1, 10),
        on: maybe(r, 0.3, () => false),
      });
    });
    const spawnerIds = spawners.map((s) => s.id);
    const moments: Moment[] = Array.from({ length: int(r, 0, 4) }, () => {
      const when = trigger(kind);
      return tidy({ when, then: effect(spawnerIds), every: when.on === 'start' || when.on === 'time' ? undefined : maybe(r, 0.3, () => true) });
    });
    const joints: Card['joints'] = placed.length >= 2 && chance(r, 0.3) ? [tidy({ kind: pick(r, JOINT_KINDS), a: placed[0] ?? 'hero', b: placed[1] ?? 'hero', length: maybe(r, 0.5, () => pick(r, LENGTH_WORDS)) })] : undefined;
    const lights: Light[] = [];
    let lit = 0;
    for (const thing of [...placed].sort(() => r() - 0.5).slice(0, int(r, 0, 2))) {
      if (lit + copies(thing) > caps.lights) continue;
      lit += copies(thing);
      lights.push(tidy({ thing, kind: pick(r, LIGHT_KINDS), colour: maybe(r, 0.6, () => pick(r, LIGHT_COLOURS)), reach: maybe(r, 0.5, () => pick(r, REACH_WORDS)), aim: maybe(r, 0.3, () => pick(r, LIGHT_AIMS)), lit: maybe(r, 0.2, () => false) }));
    }
    const goal = maybe(r, 0.5, (): Card['goal'] => {
      const options: Array<() => NonNullable<Card['goal']>> = [
        () => ({ kind: 'survive', seconds: int(r, 5, 60) }),
        () => ({ kind: 'collect', count: pick(r, countIds), to: int(r, 1, 20) }),
      ];
      if (placed.length) options.push(() => ({ kind: 'reach', thing: pick(r, placed) }), () => ({ kind: 'clear', thing: pick(r, placed) }));
      return pick(r, options)();
    });
    const base = tidy({
      id,
      name: maybe(r, 0.5, () => words(r, 20)),
      put,
      moments: moments.length ? moments : undefined,
      spawners: spawners.length ? spawners : undefined,
      joints,
      lights: lights.length ? lights : undefined,
      dials: maybe(r, 0.3, () => dials(r)),
      reset: maybe(r, 0.2, () => ['score']),
      goal,
      limit: maybe(r, 0.3, () => int(r, 10, 120)),
      next: cardIds.length > 1 ? maybe(r, 0.2, () => pick(r, cardIds.filter((c) => c !== id))) : undefined,
    });
    switch (kind) {
      case 'run':
        return tidy({ ...base, kind, scroll: maybe(r, 0.6, () => pick(r, SCROLLS)), screens: maybe(r, 0.8, () => screens), camera: maybe(r, 0.2, () => pick(r, RUN_CAMERAS)) });
      case 'arena':
        return tidy({ ...base, kind, edges: maybe(r, 0.5, () => pick(r, EDGE_WORDS)) });
      case 'aim':
        return tidy({ ...base, kind, shots: int(r, 1, 5), power: maybe(r, 0.5, () => pick(r, POWER_WORDS)) });
      case 'beat':
        return tidy({ ...base, kind, beat: pick(r, beatIds), lanes: maybe(r, 0.5, () => int(r, 1, 3)), window: maybe(r, 0.5, () => pick(r, WINDOW_WORDS)), misses: maybe(r, 0.4, () => int(r, 1, 5)) });
      case 'ask': {
        const questions: AskQuestion[] = Array.from({ length: int(r, 1, 5) }, () => {
          const n = int(r, 2, 4);
          return { text: `${words(r, 60)}?`, answers: Array.from({ length: n }, (_, k) => `${words(r, 20)} ${k + 1}`), right: int(r, 0, n - 1) };
        });
        return tidy({ ...base, kind, questions, style: maybe(r, 0.5, () => pick(r, ASK_STYLES)), timer: maybe(r, 0.5, () => pick(r, TIMER_WORDS)), pass: maybe(r, 0.5, () => int(r, 1, questions.length)), asker: placed.includes('hero') && chance(r, 0.5) ? 'hero' : undefined });
      }
      case 'tell':
        return { ...base, kind, pages: randomPages(r, thingIds) };
      case 'dress':
      {
        const options = Array.from({ length: int(r, 2, 4) }, (_, k) => ({ label: `${words(r, 16)} ${k + 1}`, look: look(`hero-${k + 1}`) }));
        // v2.0 step 10b: now and then a second row (another thing of the cast) and a confirm pill.
        const other = things[1]?.id;
        const more = other && chance(r, 0.25) ? [{ thing: other, label: 'Hat', options: [{ label: 'Plain', look: look('prop-1') }, { label: 'Fancy', look: look('prop-2') }] }] : undefined;
        return tidy({ ...base, kind, thing: 'hero', options, label: more ? 'Look' : undefined, more, confirm: more ? maybe(r, 0.5, () => 'Go') : undefined });
      }
      default:
        return kind satisfies never;
    }
  });

  // v2.0 step 11: the trays' fits, with no draw of their own (every other part of a seed's deck is as before): the hero
  // gets a verb each card it is placed on plays (Tap → Jump on a Run or Arena card, Drag sideways → Aim on an Aim card),
  // a floating hero that wears a verb only a falling body takes falls, and a mode that follows gives a still thing a body
  // that moves.
  const needs = (kinds: ReadonlyArray<CardKind>) => cards.some((c) => kinds.includes(c.kind) && c.put.some((p) => p.of === 'hero') && !cardPlays(c.kind, control.map((x) => x.does)));
  const wear = (on: InputKind, does: Control['does']) => {
    const at = control.findIndex((x) => x.on === on);
    if (at >= 0) control[at] = { on, does };
    else control.push({ on, does });
  };
  // Twice: Drag sideways → Aim may take the drag a Run card's steer was on, and Tap → Jump the tap an Aim card's shot was on.
  for (let pass = 0; pass < 2; pass += 1) {
    if (needs(['aim'])) wear('hdrag', 'aim');
    if (needs(['run', 'arena'])) wear('tap', 'jump');
  }
  if (control.some((x) => !verbFits(x.does, hero.body.is))) hero.body = { ...hero.body, is: 'falls' };
  for (const thing of things) {
    for (const mode of thing.modes ?? []) if (mode.moves && !mode.body && !moveFits(mode.moves.does, thing.body.is)) mode.body = { is: 'floats' };
  }
  // v2.0 step 12: the rule cards' fits, with no draw of their own: a floor or a lift (solid, carry) comes on the hero's touch
  // of the next thing; a miss asks no more misses than the card has (a Beat card's, an Ask card's questions).
  for (const card of cards) {
    for (const m of card.moments ?? []) {
      if (!effectFitsTrigger(m.then.do, m.when.on)) m.when = { on: 'touch', a: 'hero', b: thingIds[1] ?? 'hero' };
      if (m.when.on === 'miss') m.when = { on: 'miss', times: Math.min(m.when.times, card.kind === 'beat' ? (card.misses ?? BEAT_MISSES_DEFAULT) : card.kind === 'ask' ? card.questions.length : 1) };
    }
  }

  const title = words(r, 24).replace(/\b\w/g, (c) => c.toUpperCase());
  const deck: Deck = tidy({
    v: 2,
    id: `deck-${seed}`,
    source: maybe(r, 0.5, () => 'engine' as const),
    title,
    creator: pick(r, CREATORS),
    tags: [...new Set(Array.from({ length: int(r, 1, GAME_MOODS_MAX) }, () => pick(r, MOODS)))],
    length: pick(r, GAME_LENGTHS),
    preview: maybe(r, 0.3, () => ({ poster: 'poster.webp' })),
    pack,
    tier: tier === 'studio' || chance(r, 0.3) ? tier : undefined,
    seed: maybe(r, 0.6, () => int(r, 0, 99999)),
    daily: maybe(r, 0.15, () => true),
    remix: maybe(r, 0.2, () => ({ of: `deck-${int(r, 0, seed + 1000)}-orig`, chain: Array.from({ length: int(r, 0, 2) }, (_, k) => ({ id: `deck-${k}-older`, creator: pick(r, CREATORS) })) })),
    noRemix: maybe(r, 0.1, () => true),
    lite: maybe(r, 0.2, () => ({ template: pick(r, ['runner', 'tap-timing', 'flick', 'quiz', 'story']), version: '1.1.0' })),
    dials: maybe(r, 0.5, () => dials(r)),
    counts,
    things,
    paths: paths.length ? paths : undefined,
    beats: beats.length ? beats : undefined,
    cards,
    bricks: maybe(r, 0.15, () => [{ id: `brick-${pick(r, WORDS)}`, title: words(r, 30), creator: pick(r, CREATORS) }]),
  });
  return deck;
}

function dials(r: R): Deck['dials'] {
  return tidy({
    gravity: maybe(r, 0.5, () => pick(r, GRAVITY_WORDS)),
    speed: maybe(r, 0.5, () => pick(r, SPEED_WORDS)),
    timeOfDay: maybe(r, 0.5, () => pick(r, TIME_OF_DAY_WORDS)),
    bounce: maybe(r, 0.5, () => pick(r, BOUNCE_WORDS)),
    chaos: maybe(r, 0.5, () => pick(r, CHAOS_WORDS)),
    darkness: maybe(r, 0.5, () => pick(r, DARKNESS_WORDS)),
  });
}

/** A story graph every page of which is reached and reaches an ending (the first page is the start; endings last). */
export function randomPages(r: R, thingIds: ReadonlyArray<string>): TellPage[] {
  const n = int(r, 2, 8);
  const id = (i: number) => `page-${i + 1}`;
  const endings = int(r, 1, Math.max(1, Math.min(3, n - 1)));
  const firstEnding = n - endings;
  const pages: TellPage[] = Array.from({ length: n }, (_, i) => {
    const page: TellPage = { id: id(i), text: words(r, 120) };
    if (chance(r, 0.4)) page.who = pick(r, thingIds);
    if (i >= firstEnding) page.ending = i === firstEnding || chance(r, 0.5) ? 'good' : 'other';
    else {
      const count = int(r, 1, 3);
      // The first choice carries the chain on (so every page is reached); the others go anywhere ahead.
      page.choices = Array.from({ length: count }, (_, c) => ({ text: words(r, 30), to: id(c === 0 ? i + 1 : int(r, i + 1, n - 1)) }));
    }
    return page;
  });
  // Every ending after the first gets a way in from a spare choice, when there is one.
  const spare: Array<[number, number]> = [];
  for (let i = 0; i < firstEnding; i += 1) for (let c = 1; c < (pages[i]?.choices?.length ?? 0); c += 1) spare.push([i, c]);
  for (let k = 1; k < endings; k += 1) {
    const slot = spare[k - 1];
    const choice = slot ? pages[slot[0]]?.choices?.[slot[1]] : undefined;
    if (choice) choice.to = id(firstEnding + k);
    else {
      // No spare choice: the ending is dropped so nothing stays unreachable.
      pages.splice(firstEnding + k, pages.length - (firstEnding + k));
      break;
    }
  }
  return pages;
}

// ---------------------------------------------------------------------------------------------
// v2.0 step 11: one thing drawn from the six trays, and a deck around it (the trays' harness)
// ---------------------------------------------------------------------------------------------
/** What a drawn thing may name: the cast around it, and the pairwise schedule's words when it is given them. */
export interface ThingCast {
  id: string;
  name: string;
  /** A thing the thumb drives: one to four Controls (the first from `verb` when given), never a move that needs a hero. */
  hero: boolean;
  /** The other things' ids (touch partners, what it drops, what an effect names). */
  others: ReadonlyArray<string>;
  counts: ReadonlyArray<string>;
  paths: ReadonlyArray<string>;
  cards: ReadonlyArray<string>;
  /** The things with modes, and their mode ids (a `mode` effect names one). */
  modes: ReadonlyMap<string, ReadonlyArray<string>>;
  /** This thing wears a mode (its id: `calm`). */
  mode?: boolean;
  body?: BodyKind;
  verb?: ControlVerb;
  move?: MoveKind;
  /** Its first touch rule's effect. */
  effect?: (typeof TOUCH_EFFECTS)[number];
}

/** Moves that need the hero to be another thing: a hero that follows itself stands still. */
const HERO_IDLE: ReadonlyArray<MoveKind> = ['follows', 'flees', 'with-you'];
const THING_NAMES = ['Frog', 'Fox', 'Comet', 'Robot', 'Moth', 'Pebble', 'Bean', 'Crate', 'Lamp', 'Kite'];
const ART_OF: Readonly<Record<ArtKind, (slot: string) => string>> = {
  pack: (slot) => `pack:${slot}`,
  screened: () => `photos/0f3c2b1a-5d6e-4f70-8a9b-0c1d2e3f4a5b/${'cd34ab12'.repeat(8)}.png`,
  local: () => 'photo:p-abcdefghij',
  url: (slot) => `library/${slot}.svg`,
};

/**
 * A thing drawn from the six trays' closed lists, every sticker fitting the others (`trays.ts`): a body, then only the
 * verbs, the move, the flip in the air, the segments, the break and the traced ground that body takes; touch rules with
 * any effect a touch may run, fates and faces; the counts it carries; now and then a mode whose body still fits its
 * controls. `validateDeck` passes it by construction in a deck that has its cast (`randomThingDeck`).
 */
export function randomThing(r: R, cast: ThingCast): Thing {
  const is: BodyKind = cast.body ?? pick(r, BODY_KINDS);
  const fitting = (verbs: ReadonlyArray<ControlVerb>) => verbs.filter((v) => VERB_BODIES[v].includes(is));
  let control: Control[] | undefined;
  if (cast.hero) {
    control = [];
    const first = cast.verb && verbFits(cast.verb, is) ? cast.verb : undefined;
    if (first) control.push({ on: pick(r, INPUT_KINDS.filter((on) => CONTROL_FITS[on].includes(first))), does: first });
    for (const on of INPUT_KINDS) {
      if (control.some((c) => c.on === on) || !chance(r, 0.45)) continue;
      const verbs = fitting(CONTROL_FITS[on]);
      if (verbs.length) control.push({ on, does: pick(r, verbs) });
    }
    if (!control.length) control.push({ on: 'tap', does: 'shine' });
  }
  const moveChoices = MOVE_KINDS.filter((m) => MOVE_BODIES[m].includes(is) && !(cast.hero && HERO_IDLE.includes(m)) && (m !== 'patrols' || cast.paths.length > 0));
  const does = cast.move && moveChoices.includes(cast.move) ? cast.move : chance(r, 0.6) ? pick(r, moveChoices) : undefined;
  const moves: Thing['moves'] = does
    ? tidy({ does, path: does === 'patrols' ? pick(r, cast.paths) : undefined, play: does === 'patrols' ? maybe(r, 0.7, () => pick(r, PATH_PLAYS)) : undefined, pace: maybe(r, 0.5, () => pick(r, PACE_WORDS)) })
    : undefined;
  const breaks = BREAK_BODIES.includes(is) && chance(r, 0.25) ? true : undefined;
  const leaves = cast.others.filter((id) => id !== 'ground' && id !== 'hero');
  const body: Thing['body'] = tidy({
    is,
    weight: maybe(r, 0.5, () => pick(r, WEIGHT_WORDS)),
    shape: maybe(r, 0.35, () => pick(r, SHAPE_WORDS)),
    breaks,
    drops: breaks && leaves.length && chance(r, 0.6) ? pick(r, leaves) : undefined,
    outline: is === 'still' && cast.paths.length && chance(r, 0.2) ? pick(r, cast.paths) : undefined,
  });
  const slot = cast.hero ? 'hero' : pick(r, ['enemy-1', 'enemy-2', 'prop-1', 'prop-2', 'tile']);
  const look: Look = tidy({
    art: ART_OF[pick(r, ART_KINDS)](slot),
    size: maybe(r, 0.6, () => pick(r, cast.hero ? SIZE_WORDS.filter((s) => s !== 'huge') : SIZE_WORDS)),
    flip: maybe(r, 0.15, () => true),
    spin: SPIN_BODIES.includes(is) ? maybe(r, 0.3, () => pick(r, SPIN_WORDS)) : undefined,
    segment: SEGMENT_BODIES.includes(is) && chance(r, 0.7) ? 'pack:prop-2' : undefined,
    lit: maybe(r, 0.2, () => 'pack:prop-3'),
  });
  const touch: TouchRule[] = [];
  const partners = cast.others.filter((id) => id !== cast.id);
  for (let k = int(r, cast.hero ? 1 : 0, 3); k > 0 && partners.length; k -= 1) {
    const kind = k === 1 && cast.effect ? cast.effect : pick(r, TOUCH_EFFECTS);
    touch.push(tidy({ with: pick(r, partners), then: drawEffect(r, kind, cast), other: maybe(r, 0.6, () => pick(r, OTHER_FATES)), face: maybe(r, 0.3, () => pick(r, FACE_WORDS)) }));
  }
  const carried = cast.counts.filter(() => chance(r, 0.4)).slice(0, COUNTS_PER_THING_MAX);
  let modes: Mode[] | undefined;
  if (cast.mode && is !== 'slithers') {
    // A mode's body must still take every verb the thing wears and the move it keeps (never a snake: a snake is laid when it is made).
    const verbs = (control ?? []).map((c) => c.does);
    const bodies = BODY_KINDS.filter((b) => b !== 'slithers' && verbs.every((v) => VERB_BODIES[v].includes(b)) && (!moves || MOVE_BODIES[moves.does].includes(b)) && (!look.spin || SPIN_BODIES.includes(b)));
    const modeBody = bodies.length && chance(r, 0.6) ? { is: pick(r, bodies) } : undefined;
    const under = modeBody?.is ?? is;
    const modeMoves = MOVE_KINDS.filter((m) => MOVE_BODIES[m].includes(under) && m !== 'patrols' && !(cast.hero && HERO_IDLE.includes(m)));
    modes = [tidy({ id: 'calm', body: modeBody, moves: maybe(r, 0.6, () => ({ does: pick(r, modeMoves) })), look: maybe(r, 0.3, () => ({ art: ART_OF.pack('enemy-3') })) })];
  }
  return tidy({
    id: cast.id,
    name: cast.name,
    look,
    body,
    moves,
    control,
    touch: touch.length ? touch : undefined,
    counts: carried.length ? carried : undefined,
    modes,
  });
}

/** One effect a touch rule may run, its values drawn from what the cast has (a `mode` without a moded thing is an ouch). */
function drawEffect(r: R, kind: (typeof TOUCH_EFFECTS)[number], cast: ThingCast): Effect {
  const moded = [...cast.modes.keys()];
  switch (kind) {
    case 'count':
      return cast.counts.length ? { do: 'count', count: pick(r, cast.counts), by: pick(r, [1, 1, 5, -1, 15]) } : { do: 'ouch' };
    case 'open':
      return cast.others.length ? { do: 'open', thing: pick(r, cast.others) } : { do: 'ouch' };
    case 'say':
      return { do: 'say', line: words(r, 40) };
    case 'go':
      return cast.cards.length ? { do: 'go', card: pick(r, cast.cards) } : { do: 'win' };
    case 'solid':
      return tidy({ do: 'solid' as const, while: maybe(r, 0.5, () => pick(r, ['lit', 'dark'] as const)) });
    case 'light':
      return tidy({ do: 'light' as const, thing: cast.others.length ? maybe(r, 0.5, () => pick(r, cast.others)) : undefined, set: pick(r, ['on', 'off', 'toggle'] as const) });
    case 'speed':
      return { do: 'speed', to: pick(r, SPEED_CHANGES) };
    case 'sky':
      return { do: 'sky', to: pick(r, TIME_OF_DAY_WORDS) };
    case 'music':
      return { do: 'music', to: pick(r, MUSIC_WORDS) };
    case 'slowmo':
      return { do: 'slowmo', seconds: int(r, 1, 3) };
    case 'spawn':
      return tidy({ do: 'spawn' as const, thing: pick(r, cast.others.length ? cast.others : [cast.id]), count: maybe(r, 0.5, () => int(r, 1, 3)) });
    case 'mode': {
      if (!moded.length) return { do: 'ouch' };
      const thing = pick(r, moded);
      return { do: 'mode', thing, mode: pick(r, cast.modes.get(thing) ?? ['calm']) };
    }
    case 'darkness':
      return { do: 'darkness', to: pick(r, DARKNESS_WORDS) };
    default:
      return { do: kind };
  }
}

/** Every (verb, body) and (move, body) pair the trays allow, in the vocabulary's order: the pairwise schedule. */
export const VERB_BODY_PAIRS: ReadonlyArray<readonly [ControlVerb, BodyKind]> = CONTROL_VERBS.flatMap((v) => VERB_BODIES[v].map((b) => [v, b] as const));
export const MOVE_BODY_PAIRS: ReadonlyArray<readonly [MoveKind, BodyKind]> = MOVE_KINDS.flatMap((m) => MOVE_BODIES[m].map((b) => [m, b] as const));

/**
 * A deck around one drawn hero (v2.0 step 11, the trays' harness): the hero's body and first verb, the first other thing's
 * body and move, and the hero's first touch effect come from a pairwise schedule over the seed (every pair the trays
 * allow comes up by seed `VERB_BODY_PAIRS.length`, every touch effect by `TOUCH_EFFECTS.length`), everything else from the
 * seed's stream: two to four more things, a ground, the counts (a score, lives and one more role in turn), a path for a
 * patrol and a traced ground, a card of a kind the hero's verbs play on (`CARD_VERBS`) twice (each the other's `next`, both
 * `retry`: no drawn effect ends the run), placements above the hero, now and then a light, a spawner, dials and a get-ready
 * start. Valid by construction; the runtime's property test plays every one.
 */
export function randomThingDeck(seed: number): Deck {
  const r = rng(seed * 7919 + 13);
  const pair = VERB_BODY_PAIRS[seed % VERB_BODY_PAIRS.length] ?? (['shine', 'still'] as const);
  const movePair = MOVE_BODY_PAIRS[seed % MOVE_BODY_PAIRS.length] ?? (['none', 'still'] as const);
  const effect = TOUCH_EFFECTS[seed % TOUCH_EFFECTS.length];
  const extra = COUNT_ROLES[seed % COUNT_ROLES.length] ?? 'own';
  const counts: Count[] = [
    { id: 'score', label: 'Score', start: 0, role: 'score' },
    { id: 'lives', label: 'Lives', start: 3, role: 'lives', max: 5 },
  ];
  if (extra !== 'score' && extra !== 'lives') counts.push(tidy({ id: extra, label: `My ${extra}`, start: extra === 'battery' ? 100 : extra === 'timer' ? 30 : 0, role: extra, max: extra === 'battery' ? 100 : undefined }));
  const paths: NonNullable<Deck['paths']> = [
    { id: 'loop', points: [{ t: 0, dx: 0, dy: 0 }, { t: 600, dx: 60, dy: -40 }, { t: 1200, dx: 0, dy: 0 }] },
    { id: 'hill', points: [{ t: 0, dx: 0, dy: 0 }, { t: 1000, dx: 360, dy: -40 }, { t: 2000, dx: 720, dy: 0 }] },
  ];
  const n = 2 + (seed % 3);
  const otherIds = Array.from({ length: n }, (_, i) => `thing-${i + 1}`);
  // The first other thing wears a mode (`calm`) unless the schedule makes it a snake (a snake wears none).
  const modes = new Map<string, string[]>(movePair[1] === 'slithers' ? [] : [['thing-1', ['calm']]]);
  const castOf = (id: string, hero: boolean): ThingCast => ({
    id,
    name: hero ? pick(r, THING_NAMES) : `${pick(r, THING_NAMES)} ${id.slice(6)}`,
    hero,
    others: ['hero', ...otherIds, 'ground'].filter((x) => x !== id),
    counts: counts.map((c) => c.id),
    paths: paths.map((p) => p.id),
    cards: ['card-1'],
    modes,
  });
  const hero = randomThing(r, { ...castOf('hero', true), body: pair[1], verb: pair[0], effect });
  const others = otherIds.map((id, i) => randomThing(r, i === 0 ? { ...castOf(id, false), body: movePair[1], move: movePair[0], mode: true } : castOf(id, false)));
  const ground: Thing = { id: 'ground', name: 'Ground', look: { art: 'pack:tile', size: 'huge' }, body: { is: 'still', shape: 'box' } };
  const things = [hero, ...others, ground];

  const verbs = (hero.control ?? []).map((c) => c.does);
  const kind: HeroCardKind = pick(r, HERO_CARDS.filter((k) => cardPlays(k, verbs)));
  const put: Card['put'] = [{ of: 'hero', x: kind === 'aim' ? 60 : 148, y: 380 }, { of: 'ground', x: 0, y: 600 }];
  if (kind === 'run') put.push({ of: 'ground', x: 720, y: 600 });
  // The others start above the hero and the ground (nothing touches at the first tick), anywhere across the screen.
  const tall = (t: Thing) => (t.body.is === 'still' && t.look.size === 'huge' && t.body.shape !== 'ball' ? 40 : SIZE_UNITS[t.look.size ?? 'medium']);
  others.forEach((t) => {
    for (let k = int(r, 1, 2); k > 0; k -= 1) put.push(tidy({ of: t.id, x: int(r, 0, WORLD.w - 40), y: int(r, 40, 300 - tall(t)), flip: maybe(r, 0.1, () => true) }));
  });
  const placed = [...new Set(put.map((p) => p.of))];
  const copies = (id: string) => put.filter((p) => p.of === id).length;
  const lights: Light[] = [];
  let lit = 0;
  for (const thing of placed.filter((id) => id !== 'ground' && chance(r, 0.25))) {
    if (lit + copies(thing) > CAPS.free.lights) continue;
    lit += copies(thing);
    const kindOf = pick(r, LIGHT_KINDS);
    lights.push(tidy({ thing, kind: kindOf, colour: maybe(r, 0.5, () => pick(r, LIGHT_COLOURS)), reach: maybe(r, 0.5, () => pick(r, REACH_WORDS)), aim: kindOf === 'beam' ? maybe(r, 0.6, () => pick(r, LIGHT_AIMS)) : undefined, fade: kindOf === 'light-up' ? maybe(r, 0.5, () => pick(r, FADE_WORDS)) : undefined }));
  }
  const side = pick(r, ['right', 'left'] as const);
  const spawners: Spawner[] | undefined = chance(r, 0.3)
    ? [tidy({ id: 'more', thing: pick(r, otherIds), from: side, at: { x: 0, y: int(r, 200, 500) }, rhythm: pick(r, RHYTHM_WORDS), cap: int(r, 1, 4), drift: maybe(r, 0.5, () => pick(r, DRIFT_WORDS)) })]
    : undefined;
  const base = tidy({
    id: 'card-1',
    put,
    lights: lights.length ? lights : undefined,
    spawners,
    dials: maybe(r, 0.4, () => tidy({ gravity: maybe(r, 0.5, () => pick(r, GRAVITY_WORDS)), speed: maybe(r, 0.5, () => pick(r, SPEED_WORDS)), darkness: maybe(r, 0.5, () => pick(r, DARKNESS_WORDS)) })),
    goal: { kind: 'survive' as const, seconds: 60 },
    begin: maybe(r, 0.15, () => 'tap' as const),
  });
  const card: Card =
    kind === 'run'
      ? tidy({ ...base, kind, screens: int(r, 1, 3), scroll: maybe(r, 0.3, () => pick(r, SCROLLS)), camera: maybe(r, 0.15, () => 'follow' as const) })
      : kind === 'arena'
        ? tidy({ ...base, kind, edges: maybe(r, 0.4, () => pick(r, EDGE_WORDS)) })
        : tidy({ ...base, kind, shots: int(r, 1, 4), power: maybe(r, 0.5, () => pick(r, POWER_WORDS)), camera: maybe(r, 0.2, () => 'frame' as const) });
  // Two copies of the card that follow each other and start again on a loss (`retry`): a drawn `win`, `lose` or `go` never
  // ends the run, so every deck plays as long as the harness thumbs it.
  const cards: Card[] = [{ ...card, retry: true, next: 'card-2' }, { ...card, id: 'card-2', retry: true, next: 'card-1' }];
  return tidy({
    v: 2 as const,
    id: `things-${seed}`,
    title: `Things ${seed}`,
    creator: 'harness',
    tags: ['chill' as const],
    length: 'short' as const,
    pack: 'test',
    seed: seed % 9999,
    counts,
    things,
    paths,
    cards,
  });
}

// ---------------------------------------------------------------------------------------------
// v2.0 step 12: a deck of cards and their moments (the cards' harness)
// ---------------------------------------------------------------------------------------------
/** Every (card kind, next card kind) pair: the row's pairwise schedule (seeds 0 to 48 lay each of them in a deck of eight). */
export const CARD_KIND_PAIRS: ReadonlyArray<readonly [CardKind, CardKind]> = CARD_KINDS.flatMap((a) => CARD_KINDS.map((b) => [a, b] as const));
/** The moments' three schedules: a miss on a Beat or an Ask card, a loss on the deck's last card, every other pair anywhere. */
export const MISS_PAIRS = MOMENT_PAIRS.filter(([t, e]) => t === 'miss' && e !== 'lose');
export const LOSE_PAIRS = MOMENT_PAIRS.filter(([, e]) => e === 'lose');
export const OTHER_PAIRS = MOMENT_PAIRS.filter(([t, e]) => t !== 'miss' && e !== 'lose');
/** A harness card's exit: at this many seconds it goes on (a Beat card's notes reach the line after the runtime's 2 s lead). */
export const CARD_EXIT_SECONDS = 1.5;
export const BEAT_EXIT_SECONDS = 3;

/** The kinds of seed's deck: eight cards stepping through the kinds by a stride (so seeds 0 to 48 lay every pair), then one to eight. */
export function cardKindsOf(seed: number): CardKind[] {
  const n = seed < CARD_KIND_PAIRS.length ? 8 : 1 + (seed % 8);
  const start = seed % CARD_KINDS.length;
  const stride = 1 + (Math.floor(seed / CARD_KINDS.length) % CARD_KINDS.length);
  return Array.from({ length: n }, (_, i) => CARD_KINDS[(start + i * stride) % CARD_KINDS.length] ?? 'run');
}
type Slot = 'miss' | 'lose' | 'other';
/** The scheduled moments of a card: two each, the first a miss on a Beat or an Ask card, the second a loss on the last card. */
function slotsOf(kinds: ReadonlyArray<CardKind>): Slot[][] {
  return kinds.map((kind, i): Slot[] => [(MISS_CARDS as readonly string[]).includes(kind) ? 'miss' : 'other', i === kinds.length - 1 ? 'lose' : 'other']);
}
/** Where seed's deck starts in each schedule: the slots every earlier seed's deck took, so the schedules are walked without a gap. */
function cursorsOf(seed: number): Record<Slot, number> {
  const at: Record<Slot, number> = { miss: 0, lose: 0, other: 0 };
  for (let s = 0; s < seed; s += 1) for (const slot of slotsOf(cardKindsOf(s)).flat()) at[slot] += 1;
  return at;
}

const CARD_CAST: ReadonlyArray<Thing> = [
  {
    id: 'hero',
    name: 'Frog',
    look: { art: 'pack:hero' },
    body: { is: 'falls' },
    control: [{ on: 'tap', does: 'jump' }, { on: 'hdrag', does: 'aim' }],
    touch: [{ with: 'coin', then: { do: 'count', count: 'coins', by: 1 }, other: 'vanishes' }],
    counts: ['score', 'coins', 'lives'],
  },
  { id: 'ground', name: 'Ground', look: { art: 'pack:tile', size: 'huge' }, body: { is: 'still', shape: 'box' } },
  { id: 'coin', name: 'Coin', look: { art: 'pack:prop-1', size: 'small' }, body: { is: 'ghost' } },
  { id: 'spring', name: 'Spring', look: { art: 'pack:prop-2', size: 'small' }, body: { is: 'ghost' } },
  { id: 'crate', name: 'Crate', look: { art: 'pack:prop-3', size: 'small' }, body: { is: 'falls', weight: 'feather', breaks: true } },
  { id: 'lamp', name: 'Lamp', look: { art: 'pack:prop-1', size: 'small' }, body: { is: 'ghost' } },
  { id: 'boss', name: 'Boss', look: { art: 'pack:enemy-1', size: 'big' }, body: { is: 'floats' }, modes: [{ id: 'angry', moves: { does: 'follows', pace: 'fast' } }] },
  { id: 'gate', name: 'Gate', look: { art: 'pack:tile' }, body: { is: 'still', shape: 'box' } },
];

/** A scheduled trigger with the values that make it come quickly on a harness card. */
function harnessTrigger(kind: Trigger['on'], k: number): Trigger {
  switch (kind) {
    case 'start':
      return { on: 'start' };
    case 'time':
      return { on: 'time', seconds: 0.25 * (1 + (k % 4)) };
    case 'count':
      return { on: 'count', count: 'coins', reaches: 1 };
    case 'touch':
      return { on: 'touch', a: 'hero', b: 'spring' };
    case 'light':
      return { on: 'light', thing: 'lamp', is: k % 2 ? 'lit' : 'dark' };
    case 'best':
      return { on: 'best', count: 'score' };
    case 'break':
      return { on: 'break', thing: 'crate' };
    case 'miss':
      return { on: 'miss', times: 1 + (k % 2) };
    default:
      return kind satisfies never;
  }
}
/** A scheduled effect with values from the harness's cast (a switch goes on to the next card, never back). */
function harnessEffect(r: R, kind: Effect['do'], next: string): Effect {
  switch (kind) {
    case 'count':
      return { do: 'count', count: pick(r, ['score', 'coins']), by: pick(r, [1, 5, -1]) };
    case 'open':
      return { do: 'open', thing: 'gate' };
    case 'say':
      return { do: 'say', line: words(r, 40) };
    case 'go':
      return { do: 'go', card: next };
    case 'solid':
      return tidy({ do: 'solid' as const, while: maybe(r, 0.4, () => pick(r, ['lit', 'dark'] as const)) });
    case 'light':
      return { do: 'light', thing: 'lamp', set: pick(r, ['on', 'off', 'toggle'] as const) };
    case 'speed':
      return { do: 'speed', to: pick(r, SPEED_CHANGES) };
    case 'sky':
      return { do: 'sky', to: pick(r, TIME_OF_DAY_WORDS) };
    case 'music':
      return { do: 'music', to: pick(r, MUSIC_WORDS) };
    case 'slowmo':
      return { do: 'slowmo', seconds: int(r, 1, 2) };
    case 'spawn':
      return tidy({ do: 'spawn' as const, thing: pick(r, ['coin', 'boss']), count: maybe(r, 0.4, () => 2) });
    case 'spawner':
      return { do: 'spawner', spawner: 'drops', set: pick(r, ['on', 'off'] as const) };
    case 'mode':
      return { do: 'mode', thing: 'boss', mode: 'angry' };
    case 'darkness':
      return { do: 'darkness', to: pick(r, DARKNESS_WORDS) };
    default:
      return { do: kind };
  }
}

/**
 * A deck of one to eight cards of the seven kinds, each with its rule cards (v2.0 step 12, the cards' harness, as
 * `randomThingDeck` is the trays'): one cast (a frog that jumps and aims, a coin and a spring under it, a crate that breaks, a
 * lamp that glows, a boss with an angry mode, a gate, the ground) placed on every card, so the things and their rules travel;
 * three counts in one store (the score never starts afresh, lives on every card, coins on a card that watches them); per
 * card two scheduled rule cards from the pairwise schedules over every (trigger, effect) pair that fits (`MOMENT_PAIRS`: a
 * miss only on a Beat or an Ask card, a loss only on the last card, a floor or a lift only on a touch) with the values that
 * make them come quickly (the frog meets its coin and spring at the first tick, the crate breaks on the ground, the lamp is
 * switched at the start, the notes pass the line), and an exit: at `CARD_EXIT_SECONDS` (a Beat card's `BEAT_EXIT_SECONDS`)
 * it goes on to the next card, and the last card wins. The row's kinds walk every (kind, next kind) pair by seed 48; every
 * card word, dial word and spawner word comes up. Valid by construction; the runtime's harness plays every one.
 */
export function randomCardDeck(seed: number): Deck {
  const r = rng(seed * 104729 + 7);
  const kinds = cardKindsOf(seed);
  const slots = slotsOf(kinds);
  const cursor = cursorsOf(seed);
  const ids = kinds.map((_, i) => `card-${i + 1}`);
  const counts: Count[] = [
    { id: 'score', label: 'Score', start: 0, role: 'score' },
    { id: 'lives', label: 'Lives', start: 5, role: 'lives', max: 9 },
    { id: 'coins', label: 'Coins', start: 0, role: 'own', show: true },
  ];
  let k = 0;
  const cards: Card[] = kinds.map((kind, i): Card => {
    const id = ids[i] ?? `card-${i + 1}`;
    const last = i === kinds.length - 1;
    const next = ids[Math.min(i + 1, ids.length - 1)] ?? id;
    const moments: Moment[] = [];
    const reset = new Set<string>(['lives']);
    let switched = false;
    let lampOff = false;
    for (const slot of slots[i] ?? []) {
      const list = slot === 'miss' ? MISS_PAIRS : slot === 'lose' ? LOSE_PAIRS : OTHER_PAIRS;
      // A loss's trigger must fire on this card (a miss only on a Beat or an Ask card): the schedule walks on to one that does.
      let at = cursor[slot];
      let pair = list[at % list.length];
      for (let tries = 0; pair && !triggerFits(pair[0], kind) && tries < list.length; tries += 1) pair = list[++at % list.length];
      cursor[slot] = at + 1;
      if (!pair) continue;
      const [on, does] = pair;
      const when = harnessTrigger(on, k);
      k += 1;
      if (on === 'count') reset.add('coins');
      if (when.on === 'light') {
        // The lamp is switched at the start, so its light trigger comes (put out for "goes dark"; on, from off, for "lights up").
        moments.push({ when: { on: 'start' }, then: { do: 'light', thing: 'lamp', set: when.is === 'lit' ? 'on' : 'off' } });
        if (when.is === 'lit') lampOff = true;
      }
      if (does === 'spawner') switched = true;
      moments.push(tidy({ when, then: harnessEffect(r, does, next), every: on !== 'start' && on !== 'time' && k % 3 === 0 ? true : undefined }));
    }
    moments.push({ when: { on: 'time', seconds: kind === 'beat' ? BEAT_EXIT_SECONDS : CARD_EXIT_SECONDS }, then: last ? { do: 'win' } : { do: 'go', card: next } });
    const put: Card['put'] = [
      { of: 'hero', x: 148, y: 380 },
      { of: 'coin', x: 150, y: 385 },
      { of: 'spring', x: 156, y: 390 },
      { of: 'ground', x: 0, y: 600 },
      ...(kind === 'run' ? [{ of: 'ground', x: 720, y: 600 }] : []),
      { of: 'lamp', x: 40, y: 200 },
      { of: 'crate', x: 240, y: 0 },
      { of: 'boss', x: 280, y: 240 },
      { of: 'gate', x: 20, y: 80 },
    ];
    const from = pick(r, SPAWN_FROM);
    const side = from === 'right' || from === 'left';
    const spawners: Spawner[] | undefined =
      switched || chance(r, 0.3)
        ? [
            tidy({
              id: 'drops',
              thing: 'coin',
              from,
              at: from === 'here' || side ? { x: 180, y: int(r, 120, 300) } : undefined,
              rhythm: pick(r, RHYTHM_WORDS),
              cap: int(r, 1, 3),
              on: switched ? false : maybe(r, 0.3, () => false),
              gap: side && chance(r, 0.3) ? pick(r, GAP_WORDS) : undefined,
            }),
          ]
        : undefined;
    const drops = spawners?.[0];
    if (drops && side && drops.gap === undefined && chance(r, 0.5)) drops.drift = pick(r, DRIFT_WORDS);
    const goal = maybe(r, 0.4, (): Card['goal'] => {
      const g = pick(r, GOAL_KINDS);
      return g === 'survive' ? { kind: g, seconds: 60 } : g === 'collect' ? { kind: g, count: 'score', to: 500 } : { kind: g, thing: 'gate' };
    });
    const base = tidy({
      id,
      name: maybe(r, 0.4, () => words(r, 20)),
      put,
      moments,
      spawners,
      lights: [tidy({ thing: 'lamp', kind: 'glow' as const, lit: lampOff ? false : undefined })],
      dials: maybe(r, 0.6, () => dials(r)),
      reset: [...reset],
      goal,
      limit: maybe(r, 0.2, () => int(r, 20, 60)),
      next: !last && chance(r, 0.2) ? next : undefined,
      begin: maybe(r, 0.3, () => pick(r, BEGIN_WORDS)),
      retry: !last && chance(r, 0.25) ? true : undefined,
      backdrop: maybe(r, 0.3, () => pick(r, BACKDROP_WORDS)),
    });
    switch (kind) {
      case 'run':
        return tidy({ ...base, kind, scroll: maybe(r, 0.6, () => pick(r, SCROLLS)), screens: maybe(r, 0.7, () => int(r, 1, 3)), camera: maybe(r, 0.3, () => pick(r, RUN_CAMERAS)) });
      case 'arena': {
        const follow = chance(r, 0.3);
        return tidy({ ...base, kind, edges: maybe(r, 0.7, () => pick(r, EDGE_WORDS)), camera: follow ? ('follow' as const) : undefined, screens: follow ? 2 : undefined });
      }
      case 'aim': {
        // (v2.0 step 18: `reload` from the shots drawn, no draw of its own: every seed's deck stays as it was.)
        const shots = int(r, 1, 4);
        return tidy({ ...base, kind, shots, power: maybe(r, 0.7, () => pick(r, POWER_WORDS)), camera: maybe(r, 0.4, () => pick(r, ['scroll', 'frame'] as const)), reload: shots === 4 ? ('rest' as const) : shots === 1 ? ('start' as const) : undefined });
      }
      case 'beat': {
        // (v2.0 step 18: the notes' things from the lanes drawn, no draw of their own.)
        const lanes = maybe(r, 0.7, () => int(r, 1, 3));
        return tidy({ ...base, kind, beat: 'beat-1', lanes, window: maybe(r, 0.7, () => pick(r, WINDOW_WORDS)), misses: 10, notes: lanes === 2 ? ['hero', 'boss'] : undefined });
      }
      case 'ask': {
        const questions: AskQuestion[] = Array.from({ length: int(r, 2, 4) }, (_, q) => ({ text: `${words(r, 50)}?`, answers: [`${words(r, 16)} a`, `${words(r, 16)} b`, `${words(r, 16)} c`].slice(0, 2 + (q % 2)), right: q % 2 }));
        const style = maybe(r, 0.7, () => pick(r, ASK_STYLES));
        const timer = maybe(r, 0.7, () => pick(r, TIMER_WORDS));
        const pass = maybe(r, 0.5, () => int(r, 1, questions.length));
        // (v2.0 step 18: the platforms from what was drawn, no draw of their own.)
        const platforms = style === 'jump' ? (timer === 'quick' ? ('through' as const) : timer === 'calm' ? ('solid' as const) : undefined) : undefined;
        return tidy({ ...base, kind, questions, style, timer, pass, asker: maybe(r, 0.4, () => 'hero'), platforms });
      }
      case 'tell':
        return { ...base, kind, pages: randomPages(r, ['hero', 'boss']) };
      case 'dress': {
        const rows = chance(r, 0.4);
        return tidy({
          ...base,
          kind,
          thing: 'hero',
          options: [{ label: 'Green', look: { art: 'pack:hero' } }, { label: 'Hat', look: { art: 'pack:hero-2' } }],
          label: rows ? 'Frog' : undefined,
          more: rows ? [{ thing: 'boss', label: 'Boss', options: [{ label: 'Plain', look: { art: 'pack:enemy-1', size: 'big' as const } }, { label: 'Spiky', look: { art: 'pack:enemy-2', size: 'big' as const } }] }] : undefined,
          confirm: rows ? maybe(r, 0.5, () => 'Go') : undefined,
        });
      }
      default:
        return kind satisfies never;
    }
  });
  return tidy({
    v: 2 as const,
    id: `cards-${seed}`,
    title: `Cards ${seed}`,
    creator: 'harness',
    tags: ['chill' as const],
    length: 'short' as const,
    pack: 'test',
    seed: seed % 9999,
    counts,
    things: structuredClone([...CARD_CAST]),
    beats: [{ id: 'beat-1', taps: [{ t: 0 }, { t: 150, lane: 1 }, { t: 300, lane: 2 }, { t: 450 }] }],
    cards,
  });
}
