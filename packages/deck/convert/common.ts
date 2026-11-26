import { rng, type Game, type RuleCard, type TemplateManifest } from '@sap/templates';
import type { Beat, BeatTap, Card, Count, Deck, Effect, Moment, Thing } from '../src/schema';
import { CAPS, LOCAL_ID_PATTERN, SIZE_UNITS, WORLD, type MusicWord, type SizeWord } from '../src/vocabulary';

/**
 * The converter's shared parts (v2.0 step 13, `e2conv0`): what every template's conversion writes the same way (the
 * header, the art and the pack, the levels on the clock, the v1 rule cards as moments, the beats), the few numbers of
 * the v2 runtime a conversion lays its things by (`RUNTIME`, checked against `@sap/runtime` by `tools/convert`), and the
 * notes that say in plain words what did not carry across exactly.
 */

/** A thing the conversion could not carry across exactly, in plain words ("The hills are flat ground."). */
export interface ConvertNote {
  /** A stable key a test or a report can count on (`runner.hills`, `rules.wind`). */
  key: string;
  text: string;
}

/** What a template's conversion is handed: the game with its manifest's defaults filled in. */
export interface ConvertInput {
  game: Game;
  manifest: TemplateManifest;
}

export interface Converted {
  /** The deck, NOT yet through `validateDeck` (`convertGame` checks it). */
  deck: Deck;
  notes: ConvertNote[];
}

/**
 * The v2 runtime's numbers a conversion lays its things by (`@sap/runtime` `stickers.ts`: `SPEED_PACE`, `GRAVITY`,
 * `VERB_RULES.jump.speed`, `WEIGHT_VERB`, `GROUND_H`, `BEAT_LEAD_SECONDS`, `TIMER_SECONDS`, `POWER`, `AIM_PULL_MAX`).
 * The deck package may not import the runtime (runtime → deck), so they are mirrored here; `tools/convert`'s test
 * holds the two equal.
 */
export const RUNTIME = {
  pace: { chill: 120, normal: 180, hectic: 260 },
  gravity: { none: 0, floaty: 620, normal: 1400, heavy: 2200 },
  jumpSpeed: 560,
  weightVerb: { feather: 1.12, normal: 1, heavy: 0.88 },
  groundH: 40,
  beatLead: 2,
  askTimer: { none: 0, calm: 12, quick: 6 },
  power: { gentle: 3, normal: 4.5, mighty: 6 },
  pullMax: 120,
} as const;

/** The ground strip's top (a `still` `huge` box placed at the world's foot): where things stand. */
export const GROUND_TOP = WORLD.h - RUNTIME.groundH;

/** A thing's side in world units (things are square, but a `still` `huge` box: the ground strip). */
export const side = (size: SizeWord): number => SIZE_UNITS[size];

/** v1's library looks are packs of the same id (v2.0 step 7): the look a library URL is drawn in (`/library/runner/runner/desert.svg` → desert). */
export function lookOf(url: string | undefined): string | null {
  const m = url ? /^\/?library\/[a-z0-9-]+\/[a-z0-9-]+\/([a-z0-9-]+)\.(?:svg|png|webp)$/.exec(url) : null;
  return m?.[1] ?? null;
}

/** The packs built from the library's looks (`@sap/packs`, v2.0 step 7): a converted deck wears its hero's look's. */
export const LIBRARY_PACKS = ['beach', 'candy', 'desert', 'ember', 'ice', 'jungle', 'neon', 'night-city'] as const;

/** The deck's pack: the look of the first of `slots` (then of any slot) that names a library look with a pack, else `DEFAULT_PACK`. */
export function packOf(game: Game, slots: readonly string[]): string {
  for (const slot of [...slots, ...Object.keys(game.assets)]) {
    const look = lookOf(game.assets[slot]);
    if (look && (LIBRARY_PACKS as readonly string[]).includes(look)) return look;
  }
  // A game of the creator's own pictures alone: the first library look's pack for its scenery, sounds and stand-ins.
  return DEFAULT_PACK;
}
/** The pack of a game that names no library look. */
export const DEFAULT_PACK = 'jungle';

/** A v1 asset as a v2 picture: the same URL (relative to the game JSON, as in v1) or checked photo key; a fallback slot when the game has none. */
export function artOf(game: Game, slot: string, fallback: string): string {
  const url = game.assets[slot];
  return url && url.length <= 200 && !/^[a-z][a-z0-9+.-]*:/i.test(url) && !url.startsWith('//') ? url : fallback;
}

/** The deck's header from a v1 game: the SAME id, its words, moods, length, preview and the Lite template it came from. */
export function header(game: Game, extra: Partial<Deck> = {}): Omit<Deck, 'things' | 'cards'> {
  const preview = game.preview ? Object.fromEntries(Object.entries(game.preview).filter(([, v]) => v !== undefined)) : undefined;
  const seed = game.levels[0]?.seed;
  return {
    v: 2,
    id: game.id,
    source: 'engine',
    title: game.title,
    creator: game.creator,
    tags: [...game.tags],
    length: game.length,
    ...(preview && Object.keys(preview).length ? { preview } : {}),
    ...(seed !== undefined ? { seed } : {}),
    lite: { template: game.template, version: game.version },
    ...extra,
  };
}

// ---------------------------------------------------------------------------------------------
// Levels on the clock
// ---------------------------------------------------------------------------------------------
/** One v1 level with the pattern's pace applied (`@sap/engine` `levelInfo`'s numbers). */
export interface LevelClock {
  index: number;
  pattern: string;
  seconds: number;
  speed: number;
  seed: number;
  /** Seconds of the run when it starts. */
  start: number;
}

export function levelClocks(input: ConvertInput): LevelClock[] {
  const { game, manifest } = input;
  let start = 0;
  return game.levels.map((level, index) => {
    const pattern = manifest.levelPatterns.find((p) => p.id === level.pattern) ?? manifest.levelPatterns[0];
    const speed = level.speed ?? 1;
    const seconds = (pattern?.seconds ?? 20) / speed;
    const clock = { index, pattern: pattern?.id ?? '', seconds, speed, seed: level.seed ?? index + 1, start };
    start += seconds;
    return clock;
  });
}

/** A level's random stream, as the engine draws it (`levelRandom`: the same game plays the same way). */
export const levelRandom = (level: Pick<LevelClock, 'seed' | 'index'>, salt = 0): (() => number) => rng((level.seed * 7919 + level.index * 104729 + salt) >>> 0);

/**
 * Joins a timeline game's levels into cards on one clock (the README allows "one longer card"): consecutive levels
 * while the card stays within `maxSeconds` (a recorded beat runs at most 120 s; a Run card at most 300 s), never more
 * cards than the free tier's 8. Each group is a card; its start is its first level's.
 */
export function joinLevels(levels: readonly LevelClock[], maxSeconds: number): LevelClock[][] {
  const groups: LevelClock[][] = [];
  for (const level of levels) {
    const last = groups[groups.length - 1];
    const sum = last ? last.reduce((s, l) => s + l.seconds, 0) : Infinity;
    if (last && (sum + level.seconds <= maxSeconds + 1e-9 || groups.length >= CAPS.free.cards)) last.push(level);
    else groups.push([level]);
  }
  return groups;
}

// ---------------------------------------------------------------------------------------------
// Beats
// ---------------------------------------------------------------------------------------------
/** Taps (seconds from the card's start, with an optional hold in seconds and a lane) as a beat: whole ms, strictly rising, at most 256. */
export function beatOf(id: string, taps: ReadonlyArray<{ t: number; hold?: number; lane?: number }>): Beat | null {
  const out: BeatTap[] = [];
  let last = -1;
  for (const tap of [...taps].sort((a, b) => a.t - b.t)) {
    let t = Math.max(0, Math.round(tap.t * 1000));
    if (t <= last) t = last + 1;
    if (t > 120_000 || out.length >= 256) break;
    const hold = tap.hold !== undefined ? Math.min(4000, Math.max(0, Math.round(tap.hold * 1000))) : 0;
    out.push({ t, ...(tap.lane ? { lane: tap.lane } : {}), ...(hold >= 1 ? { hold } : {}) });
    last = t;
  }
  return out.length ? { id, taps: out } : null;
}

// ---------------------------------------------------------------------------------------------
// Rule cards → moments
// ---------------------------------------------------------------------------------------------
/** v1's sound styles as the music the runtime announces (v1 had no music: the style is the nearest mood). */
export const SOUND_MUSIC: Readonly<Record<string, MusicWord>> = { chip: 'party', soft: 'calm', bubble: 'party', buzz: 'driving' };

/** What a template does for one fired v1 rule card's effect: an effect, or null (then it is noted and left out). */
export type EffectOf = (card: RuleCard) => Effect | null;

/**
 * v1 rule cards as moments on a game's cards (the open questions of step 13, settled here):
 * - `time` N with a cooldown C (v1 fires again every C s): unrolled into N, N+C, N+2C... within the run and the 12 rule
 *   cards a card holds (a `time` moment cannot repeat: `every` is refused on one);
 * - `score` and `coins` N: a count moment on every card (it fires when the count crosses N, so once in the run); a cooldown
 *   on one is left out (a count reached stays reached; noted);
 * - `level` N ("a level starts"): a `start` moment on that level's own card when each level is a card, else a `time`
 *   moment at the level's start on the card that holds it;
 * - the effect is the template's (`effectOf`); an effect with no v2 word (flick's `wind`) is left out and noted.
 * The moments go on the card whose clock holds their time, in time order, the converter's own moments first; a card
 * past its 12 drops the latest repeats first (noted).
 */
export function ruleMoments(options: {
  rules: readonly RuleCard[] | undefined;
  cards: readonly CardClock[];
  effectOf: EffectOf;
  counts: { score?: string; coins?: string };
  notes: ConvertNote[];
  own?: ReadonlyArray<ReadonlyArray<Moment>>;
}): Moment[][] {
  const { cards, notes } = options;
  const end = cards.reduce((s, c) => Math.max(s, c.start + c.seconds), 0);
  const out: Array<Array<{ at: number; repeat: boolean; m: Moment }>> = cards.map((_, i) => (options.own?.[i] ?? []).map((m) => ({ at: -1, repeat: false, m })));
  const cardAt = (t: number) => {
    const i = cards.findIndex((c) => t >= c.start - 1e-9 && t < c.start + c.seconds - 1e-9);
    return i;
  };
  (options.rules ?? []).forEach((rule) => {
    const effect = options.effectOf(rule);
    if (!effect) {
      notes.push({ key: `rules.${rule.effect}`, text: rule.effect === 'wind' ? 'A wind rule card is left out: the v2 runtime has no wind yet.' : `A "${rule.effect}" rule card is left out: it has no v2 word.` });
      return;
    }
    if (rule.when === 'time') {
      const times = [rule.value];
      if (rule.cooldown) for (let t = rule.value + rule.cooldown; t < end - 1e-9; t += rule.cooldown) times.push(t);
      times.forEach((t, k) => {
        const i = cardAt(t);
        const card = cards[i];
        if (!card) return;
        const seconds = Math.round((t - card.start) * 1000) / 1000;
        out[i]?.push({ at: t, repeat: k > 0, m: { when: seconds <= 0 ? { on: 'start' } : { on: 'time', seconds }, then: effect } });
      });
      if (rule.cooldown) notes.push({ key: 'rules.repeat', text: `A rule card repeating every ${rule.cooldown} s is laid out as one rule card per time it fires.` });
    } else if (rule.when === 'level') {
      const i = cards.findIndex((c) => c.levels.includes(rule.value - 1));
      const card = cards[i];
      if (!card) return;
      const startOf = card.levelStarts[card.levels.indexOf(rule.value - 1)] ?? 0;
      out[i]?.push({ at: card.start + startOf, repeat: false, m: { when: startOf <= 0 ? { on: 'start' } : { on: 'time', seconds: Math.round(startOf * 1000) / 1000 }, then: effect } });
    } else {
      const count = rule.when === 'score' ? options.counts.score : options.counts.coins;
      if (!count) {
        notes.push({ key: `rules.${rule.when}`, text: `A "${rule.when}" rule card is left out: this game counts no ${rule.when}.` });
        return;
      }
      if (rule.cooldown) notes.push({ key: 'rules.count-repeat', text: `A ${rule.when} rule card fires once: a count reached stays reached (v1 fired it again every ${rule.cooldown} s).` });
      cards.forEach((_, i) => out[i]?.push({ at: Infinity, repeat: false, m: { when: { on: 'count', count, reaches: rule.value }, then: effect } }));
    }
  });
  return out.map((list) => {
    const sorted = [...list].sort((a, b) => a.at - b.at);
    if (sorted.length <= CAPS.free.moments) return sorted.map((x) => x.m);
    notes.push({ key: 'rules.cap', text: `A card keeps ${CAPS.free.moments} rule cards: the latest repeats are left out.` });
    const firsts = sorted.filter((x) => !x.repeat);
    const repeats = sorted.filter((x) => x.repeat);
    return [...firsts, ...repeats].slice(0, CAPS.free.moments).sort((a, b) => a.at - b.at).map((x) => x.m);
  });
}

/** A card's span on the run's clock: its start, its seconds, its level indexes and where each starts on the card's own clock. */
export interface CardClock {
  start: number;
  seconds: number;
  levels: number[];
  levelStarts: number[];
}

/** The cards of joined levels (one level a card when each group holds one). */
export function cardsOfLevels(groups: readonly LevelClock[][]): CardClock[] {
  return groups.map((group) => {
    const start = group[0]?.start ?? 0;
    return { start, seconds: group.reduce((s, l) => s + l.seconds, 0), levels: group.map((l) => l.index), levelStarts: group.map((l) => l.start - start) };
  });
}

/** A local id from a word (thing, card, count, beat ids follow `LOCAL_ID_PATTERN`). */
export function localId(word: string): string {
  const id = word.toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24);
  const out = /^[a-z]/.test(id) ? id : `x${id}`.slice(0, 24);
  if (!LOCAL_ID_PATTERN.test(out)) throw new Error(`not a local id: ${word}`);
  return out;
}

/** The ground strip and its thing (a `still` `huge` box is a strip two screens wide at the world's foot). */
export function groundThing(art: string, name = 'Ground'): Thing {
  return { id: 'ground', name, look: { art, size: 'huge' }, body: { is: 'still', shape: 'box' } };
}

/** A hidden count (`show: false`). */
export const hidden = (count: Count): Count => ({ ...count, show: false });

/** Whole seconds a card's clock may hold (`CARD_SECONDS`). */
export const cardSeconds = (seconds: number): number => Math.max(5, Math.min(300, Math.round(seconds)));

export type { Card, Deck, Moment, Thing };
