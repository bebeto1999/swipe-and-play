import { GAME_LENGTHS, GAME_MOODS_MAX, MOODS, type InputKind } from '@sap/shared';
import type { AskQuestion, Card, Control, Deck, Effect, Light, Look, Moment, Spawner, TellPage, Thing, Trigger } from './schema';
import {
  ASK_STYLES,
  BOUNCE_WORDS,
  CAMERA_WORDS,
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
  const trigger = (): Trigger => {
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
      const when = trigger();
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
        return tidy({ ...base, kind, scroll: maybe(r, 0.6, () => pick(r, SCROLLS)), screens: maybe(r, 0.8, () => screens), camera: maybe(r, 0.2, () => pick(r, CAMERA_WORDS)) });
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
