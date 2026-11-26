import { INPUT_KINDS, type InputKind } from '@sap/shared';
import { cardHeroOf } from './deck';
import type { Card, Control, Count, Deck, Effect, Thing } from './schema';
import {
  AIM_SHOTS_DEFAULT,
  ART_KINDS,
  BACKDROP_WORDS,
  BEGIN_WORDS,
  BODY_KINDS,
  CAMERA_WORDS,
  CARD_KIND_LABELS,
  CONTROL_VERBS,
  COUNT_ROLES,
  DRIFT_WORDS,
  EFFECT_KINDS,
  FACE_WORDS,
  FADE_WORDS,
  GAP_WORDS,
  LIGHT_KINDS,
  MOVE_KINDS,
  OTHER_FATES,
  PACE_WORDS,
  PATH_PLAYS,
  SHAPE_WORDS,
  SIZE_WORDS,
  SPIN_WORDS,
  WEIGHT_WORDS,
  artKind,
  type ArtKind,
  type BackdropWord,
  type BeginWord,
  type BodyKind,
  type CameraWord,
  type CardKind,
  type ControlVerb,
  type CountRole,
  type DarknessWord,
  type DriftWord,
  type EffectKind,
  type FaceWord,
  type FadeWord,
  type GapWord,
  type LightKind,
  type LightSet,
  type MoveKind,
  type OtherFate,
  type PaceWord,
  type PathPlay,
  type ShapeWord,
  type SizeWord,
  type SpinWord,
  type Tray,
  type WeightWord,
} from './vocabulary';

/**
 * The six sticker trays as the creator's CLOSED vocabulary (v2.0 step 11, `crvarnt`): every word of Look, Body, Moves,
 * Control, Touch and Counts with its FEEL words (the pill a 13-year-old taps, and how it reads in a sentence), the rules of
 * which words fit together, the reading of a thing (`thingSentence`, the canvas's screen A "Reads as"), and the one
 * editing rule a Control swap follows (`swapControl`: change a runner's Tap → Jump to Drag sideways → Aim and its card
 * becomes an Aim card, a slingshot, without a new template). Plain TS like `vocabulary.ts` (the zod-free door
 * `@sap/deck/trays`): the main bundle and Studio's chunk may carry it; the schema's types come in as types only.
 *
 * The words themselves stay in `vocabulary.ts` (append-only lists the runtime and the converter read); this file says how
 * each one FEELS and what it fits. Numbers never show: a value is a feel word (Small, Light, Slow), a count's `+1` the
 * one exception the canvas draws. `validateDeck` refuses a combination these fits do not allow, in these words.
 */

/** A word as the creator meets it. */
export interface Feel {
  /** The pill: one to three plain words, capitalised ("Bounces", "Stays with you", "Drag sideways"). */
  label: string;
  /** How it reads in a thing's sentence, lower case; '' when it goes without saying (a default: Medium, Normal). */
  reads: string;
}
const feel = (label: string, reads: string = label.toLowerCase()): Feel => ({ label, reads });

// ---------------------------------------------------------------------------------------------
// Look
// ---------------------------------------------------------------------------------------------
/** Where the picture comes from. A drawing and a photo travel under the same key (`photos/...`), so both read "made by you". */
export const ART_FEEL: Readonly<Record<ArtKind, Feel>> = {
  pack: feel('From the pack'),
  screened: feel('Made by you'),
  local: feel('Made by you'),
  url: feel('From the library'),
};
export const SIZE_FEEL: Readonly<Record<SizeWord, Feel>> = { tiny: feel('Tiny'), small: feel('Small'), medium: feel('Medium', ''), big: feel('Big'), huge: feel('Huge') };
export const SPIN_FEEL: Readonly<Record<SpinWord, Feel>> = { air: feel('Flips in the air') };
/** The Look tray's stickers that are a switch or a second picture, not a word. */
export const LOOK_STICKERS = {
  flip: feel('Mirrored', 'facing the other way'),
  /** A snake's segment picture: its body already reads "slithers". */
  segment: feel('Segments', ''),
  lit: feel('Lit picture', 'changes when lit'),
} as const satisfies Record<string, Feel>;

// ---------------------------------------------------------------------------------------------
// Body
// ---------------------------------------------------------------------------------------------
export const BODY_FEEL: Readonly<Record<BodyKind, Feel>> = {
  still: feel('Stays put'),
  falls: feel('Falls'),
  floats: feel('Floats'),
  bounces: feel('Bounces'),
  slides: feel('Slides'),
  spins: feel('Spins'),
  rolls: feel('Rolls'),
  ghost: feel('Ghost', 'lets things pass'),
  slithers: feel('Slithers'),
};
export const WEIGHT_FEEL: Readonly<Record<WeightWord, Feel>> = { feather: feel('Light'), normal: feel('Normal', ''), heavy: feel('Heavy') };
export const SHAPE_FEEL: Readonly<Record<ShapeWord, Feel>> = { box: feel('Square', ''), ball: feel('Round') };
export const BODY_STICKERS = {
  breaks: feel('Breaks', 'breaks when hit hard'),
  /** `{thing}`: what it leaves, many of them ("glow berries"). */
  drops: feel('Drops', 'leaves {thing} behind'),
  outline: feel('Traced ground', 'traced as the ground'),
} as const satisfies Record<string, Feel>;

// ---------------------------------------------------------------------------------------------
// Moves
// ---------------------------------------------------------------------------------------------
export const MOVE_FEEL: Readonly<Record<MoveKind, Feel>> = {
  none: feel('None', ''),
  patrols: feel('Walks a path', 'walks its path'),
  follows: feel('Follows you'),
  flees: feel('Runs away', 'runs from you'),
  wanders: feel('Wanders'),
  'with-you': feel('Stays with you'),
  forages: feel('Finds food', 'looks for food'),
  hops: feel('Hops', 'hops on its own'),
};
export const PLAY_FEEL: Readonly<Record<PathPlay, Feel>> = { repeat: feel('On repeat', 'again and again'), once: feel('Once'), near: feel('When near', 'when you come near') };
export const PACE_FEEL: Readonly<Record<PaceWord, Feel>> = { slow: feel('Slow', 'slowly'), normal: feel('Normal', ''), fast: feel('Fast') };
export const MOVE_STICKERS = {
  /** The drawn path a patrol walks: "walks its path" says it. */
  path: feel('Your path', ''),
} as const satisfies Record<string, Feel>;

// ---------------------------------------------------------------------------------------------
// Control: a gesture of the input rule → a verb (the canvas's "Tap → Jump")
// ---------------------------------------------------------------------------------------------
export const GESTURE_FEEL: Readonly<Record<InputKind, Feel>> = { tap: feel('Tap'), hold: feel('Hold'), hdrag: feel('Drag sideways'), tilt: feel('Tilt') };
export const VERB_FEEL: Readonly<Record<ControlVerb, Feel>> = {
  jump: feel('Jump'),
  float: feel('Float'),
  dash: feel('Dash'),
  duck: feel('Duck'),
  flap: feel('Flap'),
  steer: feel('Steer'),
  aim: feel('Aim'),
  shoot: feel('Shoot'),
  grab: feel('Grab'),
  flip: feel('Flip gravity'),
  drive: feel('Drive'),
  shine: feel('Shine'),
};
/** A Control sticker's pill: "Tap → Jump". */
export const controlLabel = (c: Control): string => `${GESTURE_FEEL[c.on].label} → ${VERB_FEEL[c.does].label}`;

// ---------------------------------------------------------------------------------------------
// Touch: "when this thing touches that one, then that"
// ---------------------------------------------------------------------------------------------
/** The effects a touch rule may run: every effect but `spawner` (a spawner lives on a card: only a moment there switches one). */
export const TOUCH_EFFECTS = EFFECT_KINDS.filter((k): k is Exclude<EffectKind, 'spawner'> => k !== 'spawner');
/**
 * Every effect's pill (the canvas's screen B: "+1 homework, Ouch, Bounce, Carry it, Open a door, Say a line, Go to a card,
 * Win") and its reading for a plural subject ("Coins give +1"), with `{value}` slots filled from the rule.
 */
export const EFFECT_FEEL: Readonly<Record<EffectKind, Feel>> = {
  count: feel('Count', 'give {n}{count}'),
  ouch: feel('Ouch', 'hurt'),
  bounce: feel('Bounce', 'bounce you off'),
  carry: feel('Carry it', 'get carried'),
  open: feel('Open a door', 'open {thing}'),
  say: feel('Say a line', 'say “{line}”'),
  go: feel('Go to a card', 'go to {card}'),
  win: feel('Win', 'win'),
  lose: feel('Lose', 'end the run'),
  solid: feel('Solid', 'hold you up{while}'),
  light: feel('Light', 'turn {light} {set}'),
  speed: feel('Speed', 'make it {to}'),
  sky: feel('Sky', 'turn the sky to {to}'),
  music: feel('Music', 'change the music to {to}'),
  slowmo: feel('Slow motion', 'slow time for {seconds} s'),
  spawn: feel('Spawn', 'bring {count} more {thing}'),
  spawner: feel('Spawner', 'turn {spawner} {set}'),
  mode: feel('Mode', '{switch}'),
  darkness: feel('Darkness', 'make it {to}'),
};

/**
 * v2.0 step 14d: a mode's name is one of eight fixed words (Studio's Modes, step 14c), and "normal" is the thing as it is
 * (a mode that swaps nothing, written when a rule switches back to it). Here, so a switch reads as plain English: as the
 * THEN of a rule card after the thing ("the frog gets angry", "the frog puts on a hat") and after a touch's plural subject
 * ("mushrooms make the frog angry", "hats put a hat on the frog"). Any other mode id (a hand-written deck's) reads as "the
 * frog switches to its boost mode".
 */
export const NORMAL_MODE = 'normal';
export const MODE_WORDS = ['angry', 'happy', 'sleepy', 'fast', 'giant', 'tiny', 'ghost', 'hat'] as const;
export type ModeWord = (typeof MODE_WORDS)[number];
const MODE_SWITCH_READS: Readonly<Record<ModeWord | typeof NORMAL_MODE, { readonly then: string; readonly touch: string }>> = {
  angry: { then: 'gets angry', touch: 'make {thing} angry' },
  happy: { then: 'gets happy', touch: 'make {thing} happy' },
  sleepy: { then: 'gets sleepy', touch: 'make {thing} sleepy' },
  fast: { then: 'speeds up', touch: 'speed {thing} up' },
  giant: { then: 'grows giant', touch: 'make {thing} giant' },
  tiny: { then: 'shrinks to tiny', touch: 'shrink {thing} to tiny' },
  ghost: { then: 'turns into a ghost', touch: 'turn {thing} into a ghost' },
  hat: { then: 'puts on a hat', touch: 'put a hat on {thing}' },
  normal: { then: 'goes back to normal', touch: 'turn {thing} back to normal' },
};
const switchOf = (mode: string) => (Object.prototype.hasOwnProperty.call(MODE_SWITCH_READS, mode) ? MODE_SWITCH_READS[mode as ModeWord] : { then: `switches to its ${mode.replace(/-/g, ' ')} mode`, touch: `switch {thing} to its ${mode.replace(/-/g, ' ')} mode` });
/** A mode switch after the thing it switches: "the frog" + "gets angry" (`thing` is already the reading's "the frog"). */
export const modeThenReads = (thing: string, mode: string): string => `${thing} ${switchOf(mode).then}`;
/** A mode switch after a touch's plural subject: "make the frog angry", "put a hat on the frog". */
export const modeTouchReads = (thing: string, mode: string): string => fillReads(switchOf(mode).touch, { thing });
/** The values a `light` and a `darkness` effect name, as they read. */
const LIGHT_SET_READS: Readonly<Record<LightSet, string>> = { on: 'on', off: 'off', toggle: 'on or off' };
const DARKNESS_READS: Readonly<Record<DarknessWord, string>> = { none: 'bright', dim: 'dim', dark: 'dark', black: 'pitch black' };
export const FATE_FEEL: Readonly<Record<OtherFate, Feel>> = { vanishes: feel('Disappears', 'and vanish'), stays: feel('Stays', ''), returns: feel('Comes back', 'and come back'), follows: feel('Follows you', 'and follow you') };
export const FACE_FEEL: Readonly<Record<FaceWord, Feel>> = { top: feel('On top', 'from on top'), side: feel('From the side'), bottom: feel('From below') };
export const TOUCH_STICKERS = {
  /** The other thing of the pair: its name says it. */
  with: feel('Touches', ''),
} as const satisfies Record<string, Feel>;

// ---------------------------------------------------------------------------------------------
// Counts
// ---------------------------------------------------------------------------------------------
export const COUNT_ROLE_FEEL: Readonly<Record<CountRole, Feel>> = {
  score: feel('Score'),
  lives: feel('Lives'),
  timer: feel('Clock', 'a clock'),
  own: feel('Your count', 'its own count'),
  progress: feel('How far'),
  distance: feel('Metres'),
  battery: feel('Battery'),
};

// ---------------------------------------------------------------------------------------------
// Beside the trays: the card, spawner and light words the five loops and Glow Road added (step 12 reads the rest)
// ---------------------------------------------------------------------------------------------
export const LIGHT_KIND_FEEL: Readonly<Record<LightKind, Feel>> = { glow: feel('Glows'), beam: feel('Beam', 'shines a beam'), 'light-up': feel('Lights up') };
export const FADE_FEEL: Readonly<Record<FadeWord, Feel>> = { quick: feel('Fades fast'), slow: feel('Fades slowly') };
export const DRIFT_FEEL: Readonly<Record<DriftWord, Feel>> = { gentle: feel('Drifts gently'), steep: feel('Drifts steeply') };
export const GAP_FEEL: Readonly<Record<GapWord, Feel>> = { tight: feel('Tight gap'), normal: feel('Normal gap'), wide: feel('Wide gap') };
export const BEGIN_FEEL: Readonly<Record<BeginWord, Feel>> = { now: feel('Starts at once'), tap: feel('Tap to start') };
export const CAMERA_FEEL: Readonly<Record<CameraWord, Feel>> = { scroll: feel('Scrolls past'), follow: feel('Follows you'), frame: feel('Framed') };
export const BACKDROP_FEEL: Readonly<Record<BackdropWord, Feel>> = { clear: feel('Clear'), hazy: feel('Hazy'), none: feel('Sky only') };

// ---------------------------------------------------------------------------------------------
// The trays as one table (what Studio's tray, the harness and the table tests read)
// ---------------------------------------------------------------------------------------------
/** One closed list of a tray: the field it fills, its words in the vocabulary's order, and each word's feel. */
export interface TrayPart {
  readonly part: string;
  readonly words: ReadonlyArray<string>;
  readonly feel: Readonly<Record<string, Feel>>;
}
export const TRAY_WORDS: Readonly<Record<Tray, ReadonlyArray<TrayPart>>> = {
  look: [
    { part: 'art', words: ART_KINDS, feel: ART_FEEL },
    { part: 'size', words: SIZE_WORDS, feel: SIZE_FEEL },
    { part: 'spin', words: SPIN_WORDS, feel: SPIN_FEEL },
  ],
  body: [
    { part: 'is', words: BODY_KINDS, feel: BODY_FEEL },
    { part: 'weight', words: WEIGHT_WORDS, feel: WEIGHT_FEEL },
    { part: 'shape', words: SHAPE_WORDS, feel: SHAPE_FEEL },
  ],
  moves: [
    { part: 'does', words: MOVE_KINDS, feel: MOVE_FEEL },
    { part: 'play', words: PATH_PLAYS, feel: PLAY_FEEL },
    { part: 'pace', words: PACE_WORDS, feel: PACE_FEEL },
  ],
  control: [
    { part: 'on', words: INPUT_KINDS, feel: GESTURE_FEEL },
    { part: 'does', words: CONTROL_VERBS, feel: VERB_FEEL },
  ],
  touch: [
    { part: 'then', words: TOUCH_EFFECTS, feel: EFFECT_FEEL },
    { part: 'other', words: OTHER_FATES, feel: FATE_FEEL },
    { part: 'face', words: FACE_WORDS, feel: FACE_FEEL },
  ],
  counts: [{ part: 'role', words: COUNT_ROLES, feel: COUNT_ROLE_FEEL }],
};
/** Each tray's stickers that are a switch or a reference (a second picture, a thing, a path), not a word from a list. */
export const TRAY_STICKERS: Readonly<Record<Tray, Readonly<Record<string, Feel>>>> = { look: LOOK_STICKERS, body: BODY_STICKERS, moves: MOVE_STICKERS, control: {}, touch: TOUCH_STICKERS, counts: {} };
/** The words beside the trays that the loops and Glow Road added, with where they sit. */
export const BESIDE_WORDS: ReadonlyArray<TrayPart & { readonly where: string }> = [
  { part: 'light', where: 'card.lights[].kind', words: LIGHT_KINDS, feel: LIGHT_KIND_FEEL },
  { part: 'fade', where: 'card.lights[].fade', words: FADE_WORDS, feel: FADE_FEEL },
  { part: 'drift', where: 'card.spawners[].drift', words: DRIFT_WORDS, feel: DRIFT_FEEL },
  { part: 'gap', where: 'card.spawners[].gap', words: GAP_WORDS, feel: GAP_FEEL },
  { part: 'begin', where: 'card.begin', words: BEGIN_WORDS, feel: BEGIN_FEEL },
  { part: 'camera', where: 'card.camera', words: CAMERA_WORDS, feel: CAMERA_FEEL },
  { part: 'backdrop', where: 'card.backdrop', words: BACKDROP_WORDS, feel: BACKDROP_FEEL },
];

// ---------------------------------------------------------------------------------------------
// What fits what (`validateDeck` refuses the rest; the harness draws only these)
// ---------------------------------------------------------------------------------------------
/** Bodies that move by forces (the physics integrates them). */
const MOVING: readonly BodyKind[] = ['falls', 'floats', 'bounces', 'slides', 'rolls'];
/** Bodies gravity pulls (a jump lands, a fall can float, gravity can flip). */
const WEIGHED: readonly BodyKind[] = ['falls', 'bounces', 'slides', 'rolls'];
const NOT_SNAKE: readonly BodyKind[] = BODY_KINDS.filter((b) => b !== 'slithers');

/**
 * Control ↔ Body: the bodies a verb can move. A wall that stays put cannot jump, a floating thing has no fall to slow or
 * gravity to flip, a snake steers and boosts (its own tick) but never jumps; any thing can shine its beams.
 */
export const VERB_BODIES: Readonly<Record<ControlVerb, readonly BodyKind[]>> = {
  jump: MOVING,
  float: WEIGHED,
  dash: [...MOVING, 'slithers'],
  duck: MOVING,
  flap: MOVING,
  steer: [...MOVING, 'slithers'],
  aim: MOVING,
  shoot: MOVING,
  grab: MOVING,
  flip: WEIGHED,
  drive: MOVING,
  shine: BODY_KINDS,
};
/**
 * Moves ↔ Body: the bodies a move can carry. A path and riding with you place the thing themselves (any body but a snake,
 * which steers its own head); following, fleeing and wandering push it (a body that moves); a hop needs gravity; a snake
 * forages by turning.
 */
export const MOVE_BODIES: Readonly<Record<MoveKind, readonly BodyKind[]>> = {
  none: BODY_KINDS,
  patrols: NOT_SNAKE,
  follows: MOVING,
  flees: MOVING,
  wanders: MOVING,
  'with-you': NOT_SNAKE,
  forages: [...MOVING, 'slithers'],
  hops: WEIGHED,
};
/** Look ↔ Body: a picture that flips in the air needs a body that leaves the ground; segments are a snake's. */
export const SPIN_BODIES: readonly BodyKind[] = WEIGHED;
export const SEGMENT_BODIES: readonly BodyKind[] = ['slithers'];
/** Body ↔ Body: a traced ground stays put; a ghost is never hit, so it never breaks. */
export const OUTLINE_BODIES: readonly BodyKind[] = ['still'];
export const BREAK_BODIES: readonly BodyKind[] = BODY_KINDS.filter((b) => b !== 'ghost');

/** The card kinds whose hero plays its own verbs (the others read the finger themselves: notes, pills, pages, picks). */
export const HERO_CARDS = ['run', 'arena', 'aim'] as const satisfies ReadonlyArray<CardKind>;
export type HeroCardKind = (typeof HERO_CARDS)[number];
/**
 * Control ↔ Card: the verbs a card's hero plays there (null: the card reads every input itself). A Run card drives its
 * hero along (a sideways push is lost to the scroll: no shoot, no aim); an arena takes everything but the pull; an Aim
 * card's hero is the shot, pulled back and let go (aim) or fired (shoot). A card's hero needs one of its verbs.
 */
export const CARD_VERBS: Readonly<Record<CardKind, readonly ControlVerb[] | null>> = {
  run: ['jump', 'float', 'dash', 'duck', 'flap', 'steer', 'grab', 'flip', 'drive', 'shine'],
  arena: ['jump', 'float', 'dash', 'duck', 'flap', 'steer', 'shoot', 'grab', 'flip', 'drive', 'shine'],
  aim: ['aim', 'shoot'],
  beat: null,
  ask: null,
  tell: null,
  dress: null,
};
/** The card a verb is at home on: the first of Run, Arena, Aim that plays it (aim → Aim, shoot → Arena, the rest → Run). */
export const VERB_HOME: Readonly<Record<ControlVerb, HeroCardKind>> = Object.fromEntries(
  CONTROL_VERBS.map((verb) => [verb, HERO_CARDS.find((kind) => CARD_VERBS[kind]?.includes(verb)) ?? 'run']),
) as Record<ControlVerb, HeroCardKind>;

export const verbFits = (verb: ControlVerb, body: BodyKind): boolean => VERB_BODIES[verb].includes(body);
export const moveFits = (move: MoveKind, body: BodyKind): boolean => MOVE_BODIES[move].includes(body);
/** Whether a card's hero with these verbs has something to do there. */
export function cardPlays(kind: CardKind, verbs: ReadonlyArray<ControlVerb>): boolean {
  const plays = CARD_VERBS[kind];
  return plays === null || verbs.some((v) => plays.includes(v));
}
/** "a body that falls, floats or rolls": the feel words of the bodies a sticker fits. */
export const bodiesWords = (bodies: ReadonlyArray<BodyKind>): string => `a body that ${orList(bodies.map((b) => BODY_FEEL[b].reads))}`;

// ---------------------------------------------------------------------------------------------
// The one editing rule: a Control swap, and the card that follows it
// ---------------------------------------------------------------------------------------------
/** A card's own words beyond its kind's: what every kind shares, so a card keeps them when its kind changes. */
const CARD_BASE = ['name', 'put', 'moments', 'spawners', 'joints', 'lights', 'dials', 'reset', 'goal', 'limit', 'next', 'begin', 'retry', 'backdrop'] as const;

/**
 * The card as another hero kind: the same id, things, moments, spawners, joints, lights, dials, goal and clock; the old
 * kind's own words (a Run card's scroll, screens and camera; an Aim card's shots, power and frame) go with it, and the new
 * kind starts on its defaults (an Aim card's `AIM_SHOTS_DEFAULT` shots).
 */
export function cardAs(card: Card, kind: HeroCardKind): Card {
  if (card.kind === kind) return card;
  const out: Record<string, unknown> = { id: card.id, kind };
  for (const [key, value] of Object.entries(card)) if ((CARD_BASE as readonly string[]).includes(key)) out[key] = value;
  if (kind === 'aim') out.shots = AIM_SHOTS_DEFAULT;
  return out as Card;
}

/**
 * Swaps the Control a thing wears on one gesture for another (`to`; a control already on `to`'s gesture goes, one per
 * gesture), in a copy of the deck. The card follows by rule: on every card where this thing is the hero, when the swapped
 * verb played there and the new one does not, the card becomes the new verb's home kind (`VERB_HOME`, `cardAs`). So a
 * runner's Tap → Jump swapped for Drag sideways → Aim makes its Run card an Aim card (a slingshot), and back. Nothing
 * outside the vocabulary changes; the result validates when the deck did.
 */
export function swapControl(deck: Deck, thingId: string, from: InputKind, to: Control): Deck {
  const next: Deck = structuredClone(deck);
  const thing = next.things.find((t) => t.id === thingId);
  if (!thing) throw new Error(`no thing "${thingId}" in this deck`);
  const before = thing.control ?? [];
  const old = before.find((c) => c.on === from);
  const at = old ? before.indexOf(old) : before.length;
  const keep = (c: Control) => c.on !== from && c.on !== to.on;
  thing.control = [...before.slice(0, at).filter(keep), { on: to.on, does: to.does }, ...before.slice(at).filter(keep)];
  if (!old) return next;
  next.cards = next.cards.map((card) => {
    if (cardHeroOf(next, card)?.id !== thingId) return card;
    const plays = CARD_VERBS[card.kind];
    if (plays === null || !plays.includes(old.does) || plays.includes(to.does)) return card;
    return cardAs(card, VERB_HOME[to.does]);
  });
  return next;
}

// ---------------------------------------------------------------------------------------------
// Reading a thing (the canvas's screen A: "Reads as")
// ---------------------------------------------------------------------------------------------
/** What a reading needs from the deck around the thing: the other things' names, the counts' labels, the cards' names. */
export type ReadingDeck = Partial<Pick<Deck, 'things' | 'counts' | 'cards'>>;

/** A sentence's first letter in capitals (v2.0 step 12 reads cards and moments with it too). */
export const capital = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
/** A name inside a sentence: each Capitalised word in lower case ("Golden Feather" → "golden feather"; "UFO" stays). */
export function lowerName(name: string): string {
  return name
    .split(' ')
    .map((w) => (/^[A-Z][a-z'’-]*$/.test(w) ? w.toLowerCase() : w))
    .join(' ');
}
/** Many of a named thing, in lower case: "Glow Berry" → "glow berries", "Fuel can" → "fuel cans". */
export function pluralName(name: string): string {
  const words = lowerName(name).split(' ');
  const last = words.pop() ?? '';
  const many = /[^aeiou]y$/i.test(last) ? `${last.slice(0, -1)}ies` : /(s|x|z|ch|sh)$/i.test(last) ? `${last}es` : `${last}s`;
  return [...words, many].join(' ');
}
/** "a, b and c" / "a, b or c". */
const joinList = (items: ReadonlyArray<string>, last: string) => (items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} ${last} ${items[items.length - 1]}`);
export const andList = (items: ReadonlyArray<string>) => joinList(items, 'and');
export const orList = (items: ReadonlyArray<string>) => joinList(items, 'or');
/** A feel word's reading with its `{slots}` filled. */
export const fillReads = (template: string, values: Readonly<Record<string, string>>) => template.replace(/\{(\w+)\}/g, (_, key: string) => values[key] ?? '');
const fill = fillReads;

/** What a reading names from the deck around it: a thing (one, the, many), a count, a card (v2.0 step 12: `cards.ts` reads with it too). */
export function readerOf(deck: ReadingDeck | undefined) {
  const thing = (id: string) => deck?.things?.find((t) => t.id === id);
  const name = (id: string) => thing(id)?.name ?? id;
  const count = (id: string): Count | undefined => deck?.counts?.find((c) => c.id === id);
  return {
    single: (id: string) => lowerName(name(id)),
    one: (id: string) => `the ${lowerName(name(id))}`,
    many: (id: string) => pluralName(name(id)),
    count,
    card: (id: string) => {
      const card = deck?.cards?.find((c) => c.id === id);
      return card?.name ? lowerName(card.name) : `the ${card ? CARD_KIND_LABELS[card.kind] : id} card`;
    },
  };
}
type Reading = ReturnType<typeof readerOf>;
const reading = readerOf;

/** How an effect reads after a plural subject: "give +1", "end the run", "hold you up while lit". */
export function effectReads(effect: Effect, deck?: ReadingDeck): string {
  return effectWords(effect, reading(deck));
}
function effectWords(e: Effect, at: Reading): string {
  const t = EFFECT_FEEL[e.do].reads;
  switch (e.do) {
    case 'count': {
      const c = at.count(e.count);
      return fill(t, { n: e.by >= 0 ? `+${e.by}` : `${e.by}`, count: c && c.role !== 'score' ? ` ${lowerName(c.label)}` : '' });
    }
    case 'open':
      return fill(t, { thing: at.one(e.thing) });
    case 'say':
      return fill(t, { line: e.line });
    case 'go':
      return fill(t, { card: at.card(e.card) });
    case 'solid':
      return fill(t, { while: e.while ? ` while ${e.while}` : '' });
    case 'light':
      return fill(t, { light: e.thing ? `${at.one(e.thing)}’s light` : 'the light', set: LIGHT_SET_READS[e.set] });
    case 'speed':
    case 'sky':
    case 'music':
      return fill(t, { to: e.to });
    case 'darkness':
      return fill(t, { to: DARKNESS_READS[e.to] });
    case 'slowmo':
      return fill(t, { seconds: String(e.seconds) });
    case 'spawn': {
      const n = e.count ?? 1;
      return fill(t, { count: n === 1 ? 'one' : String(n), thing: n === 1 ? at.single(e.thing) : at.many(e.thing) });
    }
    case 'spawner':
      return fill(t, { spawner: `the ${e.spawner}`, set: e.set });
    case 'mode':
      return fill(t, { switch: modeTouchReads(at.one(e.thing), e.mode) });
    default:
      return t;
  }
}
/** A touch effect's pill: "+1" (a score), "+12 Fuel", or the effect's own label ("Ouch"). */
function effectLabel(e: Effect, at: Reading): string {
  if (e.do !== 'count') return EFFECT_FEEL[e.do].label;
  const c = at.count(e.count);
  const n = e.by >= 0 ? `+${e.by}` : `${e.by}`;
  return c && c.role !== 'score' ? `${n} ${c.label}` : n;
}

/**
 * A thing's stickers in plain words, one sentence a tray group (the canvas's "Reads as"): "Frog is made by you, bounces,
 * stays with you. Tap to jump, hold to float. Coins give +1 and vanish, blocks hurt. Carries coins and lives." Built
 * from the feel words only (no numbers but a count's `+n`); the deck, when given, names the other things, the counts and
 * the cards (else their ids).
 */
export function thingSentence(thing: Thing, deck?: ReadingDeck): string {
  const at = reading(deck);
  const { look, body } = thing;
  const is: string[] = [];
  const add = (words: string) => {
    if (words) is.push(words);
  };
  add(SIZE_FEEL[look.size ?? 'medium'].reads);
  add(WEIGHT_FEEL[body.weight ?? 'normal'].reads);
  if (body.shape) add(SHAPE_FEEL[body.shape].reads);
  const art = artKind(look.art);
  if (art) add(ART_FEEL[art].reads);
  if (look.flip) add(LOOK_STICKERS.flip.reads);
  add(BODY_FEEL[body.is].reads);
  if (look.spin) add(SPIN_FEEL[look.spin].reads);
  if (look.segment) add(LOOK_STICKERS.segment.reads);
  if (look.lit) add(LOOK_STICKERS.lit.reads);
  if (body.breaks) add(BODY_STICKERS.breaks.reads);
  if (body.drops) add(fill(BODY_STICKERS.drops.reads, { thing: at.many(body.drops) }));
  if (body.outline) add(BODY_STICKERS.outline.reads);
  if (thing.moves) {
    const m = thing.moves;
    add([MOVE_FEEL[m.does].reads, PACE_FEEL[m.pace ?? 'normal'].reads, m.does === 'patrols' ? PLAY_FEEL[m.play ?? 'repeat'].reads : ''].filter(Boolean).join(' '));
  }
  const sentences = [`${thing.name} is ${is.join(', ')}.`];

  // Control: the gestures that do the same verb read together ("Tap or hold to jump").
  const byVerb = new Map<ControlVerb, InputKind[]>();
  for (const c of thing.control ?? []) byVerb.set(c.does, [...(byVerb.get(c.does) ?? []), c.on]);
  if (byVerb.size) sentences.push(`${capital([...byVerb].map(([verb, ons]) => `${orList(ons.map((o) => GESTURE_FEEL[o].reads))} to ${VERB_FEEL[verb].reads}`).join(', '))}.`);

  // Touch: the things that do the same read together ("Plank towers and island floors end the run").
  const byTail = new Map<string, string[]>();
  for (const rule of thing.touch ?? []) {
    const tail = [effectWords(rule.then, at), rule.face ? FACE_FEEL[rule.face].reads : '', rule.other ? FATE_FEEL[rule.other].reads : ''].filter(Boolean).join(' ');
    byTail.set(tail, [...(byTail.get(tail) ?? []), at.many(rule.with)]);
  }
  if (byTail.size) sentences.push(`${capital([...byTail].map(([tail, who]) => `${andList(who)} ${tail}`).join(', '))}.`);

  // Counts: what it carries, by the labels the creator typed.
  if (thing.counts?.length) sentences.push(`Carries ${andList(thing.counts.map((id) => lowerName(at.count(id)?.label ?? id)))}.`);
  return sentences.join(' ');
}

/**
 * A thing's stickers as its tray's pills (the canvas's screen A): Look "From the pack", "Small"; Body "Falls", "Light";
 * Moves "Hops"; Control "Tap → Jump"; Touch "Coin → +1", "Block → Ouch"; Counts "Coins", "Lives: 3". Defaults show
 * where the tray has a row for them (the size), never as numbers.
 */
export function thingStickers(thing: Thing, deck?: ReadingDeck): Record<Tray, string[]> {
  const at = reading(deck);
  const { look, body, moves } = thing;
  const art = artKind(look.art);
  const name = (id: string) => deck?.things?.find((t) => t.id === id)?.name ?? id;
  return {
    look: [
      ...(art ? [ART_FEEL[art].label] : []),
      SIZE_FEEL[look.size ?? 'medium'].label,
      ...(look.flip ? [LOOK_STICKERS.flip.label] : []),
      ...(look.spin ? [SPIN_FEEL[look.spin].label] : []),
      ...(look.segment ? [LOOK_STICKERS.segment.label] : []),
      ...(look.lit ? [LOOK_STICKERS.lit.label] : []),
    ],
    body: [
      BODY_FEEL[body.is].label,
      ...(body.weight ? [WEIGHT_FEEL[body.weight].label] : []),
      ...(body.shape ? [SHAPE_FEEL[body.shape].label] : []),
      ...(body.breaks ? [BODY_STICKERS.breaks.label] : []),
      ...(body.drops ? [`${BODY_STICKERS.drops.label} ${name(body.drops)}`] : []),
      ...(body.outline ? [BODY_STICKERS.outline.label] : []),
    ],
    moves: moves && moves.does !== 'none' ? [MOVE_FEEL[moves.does].label, ...(moves.pace ? [PACE_FEEL[moves.pace].label] : []), ...(moves.play ? [PLAY_FEEL[moves.play].label] : [])] : [],
    control: (thing.control ?? []).map(controlLabel),
    touch: (thing.touch ?? []).map((rule) => `${name(rule.with)} → ${effectLabel(rule.then, at)}`),
    counts: (thing.counts ?? []).map((id) => {
      const c = at.count(id);
      if (!c) return id;
      return c.role === 'lives' ? `${c.label}: ${c.start}` : c.label;
    }),
  };
}
