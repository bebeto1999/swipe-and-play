import { FORBIDDEN_INPUTS, GAME_LENGTHS, GAME_MOODS_MAX, INPUT_KINDS, INPUT_LABELS, MOODS } from '@sap/shared';
import { z } from 'zod';
import {
  AIM_SHOTS_MAX,
  ARENA_SCREENS_MAX,
  ASK_ANSWERS,
  ASK_ANSWER_MAX_CHARS,
  ASK_QUESTIONS_MAX,
  ASK_QUESTION_MAX_CHARS,
  ASK_STYLES,
  ART_REF_RULE,
  BEAT_LANES_MAX,
  BEAT_MISSES_MAX,
  BEAT_MS_MAX,
  BEAT_TAPS,
  BEATS_MAX,
  BACKDROP_WORDS,
  BEGIN_WORDS,
  BODY_KINDS,
  BOUNCE_WORDS,
  BRICKS_MAX,
  CAMERA_WORDS,
  UNLOCK_BEST_MAX,
  UNLOCKS_MAX,
  CAPS_MAX,
  CARD_SECONDS,
  CHAOS_WORDS,
  CONTROL_VERBS,
  CONTROLS_MAX,
  COUNT_BY,
  COUNT_ROLES,
  COUNT_START,
  COUNTS_MAX,
  COUNTS_PER_THING_MAX,
  CREATOR_MAX_CHARS,
  DARKNESS_WORDS,
  DECK_ID_PATTERN,
  DECK_ID_RULE,
  DECK_VERSION,
  DRESS_OPTIONS,
  DRESS_ROWS_MAX,
  EDGE_WORDS,
  ENDINGS,
  FACE_WORDS,
  DRIFT_WORDS,
  FADE_WORDS,
  GAP_WORDS,
  GRAVITY_WORDS,
  HOLD_MS_MAX,
  JOINT_KINDS,
  JOINTS_PER_CARD_MAX,
  LENGTH_WORDS,
  LIGHT_AIMS,
  LIGHT_COLOURS,
  LIGHT_KINDS,
  LIGHT_SETS,
  LIT_STATES,
  LOCAL_ID_PATTERN,
  LOCAL_ID_RULE,
  MISS_TIMES,
  MODES_MAX,
  MOVE_KINDS,
  MUSIC_WORDS,
  NAME_MAX_CHARS,
  OTHER_FATES,
  PACE_WORDS,
  PATH_MS_MAX,
  PATH_PLAYS,
  PATH_POINTS,
  PATHS_MAX,
  POSITION,
  PLATFORM_WORDS,
  POWER_WORDS,
  RELOAD_WORDS,
  REACH_WORDS,
  REACHES,
  REMIX_CHAIN_MAX,
  RHYTHM_WORDS,
  RUN_SCREENS_MAX,
  SAY_MAX_CHARS,
  SCROLLS,
  SHAPE_WORDS,
  SIZE_WORDS,
  SLOWMO_SECONDS,
  SPAWN_COUNT_MAX,
  SPAWN_FROM,
  SPAWNERS_PER_CARD_MAX,
  SPEED_CHANGES,
  SPEED_WORDS,
  SPIN_WORDS,
  SWITCHES,
  TELL_CHOICE_MAX_CHARS,
  TELL_CHOICES,
  TELL_PAGE_MAX_CHARS,
  TELL_PAGES_MAX,
  TIERS,
  TIME_OF_DAY_WORDS,
  TIMER_WORDS,
  TITLE_MAX_CHARS,
  TOUCH_RULES_MAX,
  TRIGGER_SECONDS,
  WEIGHT_WORDS,
  WINDOW_WORDS,
  isArtRef,
} from './vocabulary';

/**
 * Game JSON v2 as zod 4 schemas (v2.0 step 3, `e2onert`). The shapes only: what is inside a deck and the
 * words it may use. Everything that crosses objects (a touch rule's pair, a moment's thing, a card's light on
 * a thing that is placed there, the tier's caps, the input rule by name) is checked in plain code by
 * `validateDeck` (`validate.ts`), with the same readable paths. The schema's own bounds are the largest any
 * tier allows (`CAPS_MAX`); the tier's own numbers are applied by `validateDeck`.
 */

/** A schema bound's message (the tier's exact count comes from `validateDeck`). */
const atMost = (what: string, n: number) => `at most ${n} ${what}`;
const quote = (input: unknown) => (typeof input === 'string' ? `"${input}"` : 'that');
/** A closed list with an error that names the list. */
const oneOf = <const T extends readonly [string, ...string[]]>(list: T, what: string) =>
  z.enum(list, { error: (issue) => `${quote(issue.input)} is not ${what} (${list.join(', ')})` });

export const DeckIdSchema = z.string().regex(DECK_ID_PATTERN, DECK_ID_RULE);
export const LocalIdSchema = z.string().regex(LOCAL_ID_PATTERN, LOCAL_ID_RULE);
const Name = z.string().min(1).max(NAME_MAX_CHARS);
const Int = z.number().int();

/** Control: the input rule is law. The list comes from `@sap/shared`; the message says what the two missing gestures are. */
export const InputKindSchema = z.enum(INPUT_KINDS, {
  error: (issue) =>
    `${quote(issue.input)} is not a gesture a game may use; ${FORBIDDEN_INPUTS.map((f) => INPUT_LABELS[f]).join(' and ')} are the feed's ` +
    `(allowed: ${INPUT_KINDS.join(', ')})`,
});

// ---------------------------------------------------------------------------------------------
// The six trays
// ---------------------------------------------------------------------------------------------
export const ArtRefSchema = z.string().min(1).max(200).refine(isArtRef, { message: ART_REF_RULE });

export const LookSchema = z.strictObject({
  art: ArtRefSchema,
  size: oneOf(SIZE_WORDS, 'a size').optional(),
  flip: z.boolean().optional(),
  /** v2.0 step 10: how the picture turns on the display (`air`: a full turn in the air); the body never turns. */
  spin: oneOf(SPIN_WORDS, 'a spin').optional(),
  /** v2.0 step 10c: a snake's body: the picture of each segment (absent: discs in the thing's colour). */
  segment: ArtRefSchema.optional(),
  /** v2.0 step 19: the picture while the thing's light-up is lit (a stone gold in the beam), back to `art` as it fades (display only). */
  lit: ArtRefSchema.optional(),
});

export const BodySchema = z.strictObject({
  is: oneOf(BODY_KINDS, 'a body'),
  weight: oneOf(WEIGHT_WORDS, 'a weight').optional(),
  shape: oneOf(SHAPE_WORDS, 'a shape').optional(),
  /** A traced ground (the canvas's "Trace the ground"): the path that is this thing's outline. */
  outline: LocalIdSchema.optional(),
  /**
   * v2.0 step 10b: the thing breaks when it is hit harder than its weight can take (feather the least, heavy the most):
   * it bursts and is gone, and the card's `break` moments fire (the slingshot's planks and critters).
   */
  breaks: z.boolean().optional(),
  /**
   * v2.0 step 10c: what a broken thing leaves behind: a copy of this thing where it broke (a snake: one along every second
   * segment of its body, its length back as pellets).
   */
  drops: LocalIdSchema.optional(),
});

export const MovesSchema = z.strictObject({
  does: oneOf(MOVE_KINDS, 'a move'),
  /** `patrols`: the path it repeats. */
  path: LocalIdSchema.optional(),
  play: oneOf(PATH_PLAYS, 'a way to play a path').optional(),
  pace: oneOf(PACE_WORDS, 'a pace').optional(),
});

export const ControlSchema = z.strictObject({
  on: InputKindSchema,
  does: oneOf(CONTROL_VERBS, 'something a gesture can do'),
});

const Effects = {
  count: z.strictObject({ do: z.literal('count'), count: LocalIdSchema, by: Int.min(COUNT_BY.min).max(COUNT_BY.max) }),
  ouch: z.strictObject({ do: z.literal('ouch') }),
  bounce: z.strictObject({ do: z.literal('bounce') }),
  carry: z.strictObject({ do: z.literal('carry') }),
  open: z.strictObject({ do: z.literal('open'), thing: LocalIdSchema }),
  say: z.strictObject({ do: z.literal('say'), line: z.string().min(1).max(SAY_MAX_CHARS) }),
  go: z.strictObject({ do: z.literal('go'), card: LocalIdSchema }),
  win: z.strictObject({ do: z.literal('win') }),
  lose: z.strictObject({ do: z.literal('lose') }),
  solid: z.strictObject({ do: z.literal('solid'), while: oneOf(LIT_STATES, 'lit or dark').optional() }),
  light: z.strictObject({ do: z.literal('light'), thing: LocalIdSchema.optional(), set: oneOf(LIGHT_SETS, 'on, off or toggle') }),
  speed: z.strictObject({ do: z.literal('speed'), to: oneOf(SPEED_CHANGES, 'slower or faster') }),
  sky: z.strictObject({ do: z.literal('sky'), to: oneOf(TIME_OF_DAY_WORDS, 'a time of day') }),
  music: z.strictObject({ do: z.literal('music'), to: oneOf(MUSIC_WORDS, 'a music') }),
  slowmo: z.strictObject({ do: z.literal('slowmo'), seconds: Int.min(SLOWMO_SECONDS.min).max(SLOWMO_SECONDS.max) }),
  spawn: z.strictObject({ do: z.literal('spawn'), thing: LocalIdSchema, count: Int.min(1).max(SPAWN_COUNT_MAX).optional() }),
  spawner: z.strictObject({ do: z.literal('spawner'), spawner: LocalIdSchema, set: oneOf(SWITCHES, 'on or off') }),
  mode: z.strictObject({ do: z.literal('mode'), thing: LocalIdSchema, mode: LocalIdSchema }),
  /** v2.0 step 10: the card's Darkness dial from now on (for the rest of this visit of the card). */
  darkness: z.strictObject({ do: z.literal('darkness'), to: oneOf(DARKNESS_WORDS, 'a darkness') }),
};
/** "Then that": one effect from the closed list (`EFFECT_KINDS`), with its one or two values. */
export const EffectSchema = z.discriminatedUnion('do', [
  Effects.count,
  Effects.ouch,
  Effects.bounce,
  Effects.carry,
  Effects.open,
  Effects.say,
  Effects.go,
  Effects.win,
  Effects.lose,
  Effects.solid,
  Effects.light,
  Effects.speed,
  Effects.sky,
  Effects.music,
  Effects.slowmo,
  Effects.spawn,
  Effects.spawner,
  Effects.mode,
  Effects.darkness,
]);

export const TouchRuleSchema = z.strictObject({
  /** The other thing of the pair. */
  with: LocalIdSchema,
  then: EffectSchema,
  /** What becomes of the other thing (absent: it stays). */
  other: oneOf(OTHER_FATES, 'a fate').optional(),
  /** v2.0 step 10: the rule counts only when this thing meets that face of the other (absent: any face). */
  face: oneOf(FACE_WORDS, 'a face (top, side or bottom)').optional(),
});

/** A thing's other state (step 14's Modes): the trays it swaps when a `mode` effect names it. */
export const ModeSchema = z.strictObject({
  id: LocalIdSchema,
  look: LookSchema.optional(),
  body: BodySchema.optional(),
  moves: MovesSchema.optional(),
});

export const ThingSchema = z
  .strictObject({
    id: LocalIdSchema,
    name: Name,
    look: LookSchema,
    body: BodySchema,
    moves: MovesSchema.optional(),
    control: z.array(ControlSchema).max(CONTROLS_MAX, { message: atMost('controls on a thing (one per gesture)', CONTROLS_MAX) }).optional(),
    touch: z.array(TouchRuleSchema).max(TOUCH_RULES_MAX, { message: atMost('touch rules on a thing', TOUCH_RULES_MAX) }).optional(),
    /** The counts this thing carries (its Counts tray): ids of `deck.counts`. */
    counts: z.array(LocalIdSchema).max(COUNTS_PER_THING_MAX).optional(),
    modes: z.array(ModeSchema).max(MODES_MAX).optional(),
  })
  .superRefine((thing, ctx) => {
    const seen = new Set<string>();
    thing.control?.forEach((c, i) => {
      if (seen.has(c.on)) ctx.addIssue({ code: 'custom', message: `a second ${INPUT_LABELS[c.on]} control: one per gesture`, path: ['control', i, 'on'] });
      seen.add(c.on);
    });
  });

// ---------------------------------------------------------------------------------------------
// Counts, paths, beats
// ---------------------------------------------------------------------------------------------
export const CountSchema = z.strictObject({
  id: LocalIdSchema,
  label: Name,
  start: Int.min(COUNT_START.min).max(COUNT_START.max),
  role: oneOf(COUNT_ROLES, 'a count role'),
  /** A ceiling (lives that cannot go above three). */
  max: Int.min(COUNT_START.min).max(COUNT_START.max).optional(),
  /** Shown on the card's top (absent: `score`, `lives` and `timer` are, `own` is not). */
  show: z.boolean().optional(),
});

export const PathPointSchema = z.strictObject({ t: Int.min(0).max(PATH_MS_MAX), dx: Int.min(-POSITION.xMax).max(POSITION.xMax), dy: Int.min(-POSITION.yMax).max(POSITION.yMax) });
export const PathSchema = z
  .strictObject({ id: LocalIdSchema, points: z.array(PathPointSchema).min(PATH_POINTS.min).max(PATH_POINTS.max) })
  .superRefine((path, ctx) => {
    const first = path.points[0];
    if (first && (first.t !== 0 || first.dx !== 0 || first.dy !== 0)) ctx.addIssue({ code: 'custom', message: 'a path starts at 0, 0 at time 0', path: ['points', 0] });
    path.points.forEach((p, i) => {
      const before = path.points[i - 1];
      if (before && p.t <= before.t) ctx.addIssue({ code: 'custom', message: 'path points go forward in time', path: ['points', i, 't'] });
    });
  });

export const BeatTapSchema = z.strictObject({ t: Int.min(0).max(BEAT_MS_MAX), lane: Int.min(0).max(BEAT_LANES_MAX - 1).optional(), hold: Int.min(1).max(HOLD_MS_MAX).optional() });
export const BeatSchema = z
  .strictObject({ id: LocalIdSchema, taps: z.array(BeatTapSchema).min(BEAT_TAPS.min).max(BEAT_TAPS.max) })
  .superRefine((beat, ctx) => {
    beat.taps.forEach((tap, i) => {
      const before = beat.taps[i - 1];
      if (before && tap.t <= before.t) ctx.addIssue({ code: 'custom', message: 'taps go forward in time', path: ['taps', i, 't'] });
    });
  });

// ---------------------------------------------------------------------------------------------
// On a card: placements, moments, spawners, joints, lights, dials, goals
// ---------------------------------------------------------------------------------------------
export const PositionSchema = z.strictObject({ x: z.number().min(POSITION.xMin).max(POSITION.xMax), y: z.number().min(POSITION.yMin).max(POSITION.yMax) });

export const PlacementSchema = z.strictObject({
  of: LocalIdSchema,
  x: z.number().min(POSITION.xMin).max(POSITION.xMax),
  y: z.number().min(POSITION.yMin).max(POSITION.yMax),
  flip: z.boolean().optional(),
});

const Triggers = {
  start: z.strictObject({ on: z.literal('start') }),
  time: z.strictObject({ on: z.literal('time'), seconds: z.number().min(TRIGGER_SECONDS.min).max(TRIGGER_SECONDS.max) }),
  count: z.strictObject({ on: z.literal('count'), count: LocalIdSchema, reaches: Int.min(REACHES.min).max(REACHES.max) }),
  touch: z.strictObject({ on: z.literal('touch'), a: LocalIdSchema, b: LocalIdSchema }),
  light: z.strictObject({ on: z.literal('light'), thing: LocalIdSchema, is: oneOf(LIT_STATES, 'lit or dark') }),
  best: z.strictObject({ on: z.literal('best'), count: LocalIdSchema }),
  /** v2.0 step 10b: a copy of the thing breaks (its body `breaks`, hit too hard). */
  break: z.strictObject({ on: z.literal('break'), thing: LocalIdSchema }),
  /** v2.0 step 12: the player has missed this many times on the card (a Beat card's notes, an Ask card's answers). */
  miss: z.strictObject({ on: z.literal('miss'), times: Int.min(MISS_TIMES.min).max(MISS_TIMES.max) }),
};
/** "When this": one trigger from the closed list (`TRIGGER_KINDS`). */
export const TriggerSchema = z.discriminatedUnion('on', [Triggers.start, Triggers.time, Triggers.count, Triggers.touch, Triggers.light, Triggers.best, Triggers.break, Triggers.miss]);

/** A rule card on the card's timeline: when this, then that; once per run unless `every`. */
export const MomentSchema = z.strictObject({
  when: TriggerSchema,
  then: EffectSchema,
  /** Fires every time its `when` comes true again (a count reached twice, a touch each time); absent: once per run. */
  every: z.boolean().optional(),
});

export const SpawnerSchema = z
  .strictObject({
    id: LocalIdSchema,
    thing: LocalIdSchema,
    from: oneOf(SPAWN_FROM, 'a side to come in from'),
    /** `from: here`: the spot. */
    at: PositionSchema.optional(),
    /** How often: a rhythm word, or a recorded beat (one of the two). */
    rhythm: oneOf(RHYTHM_WORDS, 'a rhythm').optional(),
    beat: LocalIdSchema.optional(),
    /** The most live copies at once (within the card's on-screen cap). */
    cap: Int.min(1).max(CAPS_MAX.onScreen),
    /** Running from the card's start (absent: yes). */
    on: z.boolean().optional(),
    /**
     * v2.0 step 10: the beat's lane this spawner takes (absent: every tap), so one recording lays two things (a tap on
     * the left for a spike, on the right for a block).
     */
    lane: Int.min(0).max(BEAT_LANES_MAX - 1).optional(),
    /** v2.0 step 10: a PAIR spawner: its thing comes as two columns with a gap this many heroes high between them. */
    gap: oneOf(GAP_WORDS, 'a gap').optional(),
    /** v2.0 step 10: a thing that stands in a pair's gap (a gate the hero passes through for a point). */
    gate: LocalIdSchema.optional(),
    /** v2.0 step 19: copies from a side drift: each at the last one's height plus a step from the run's stream, near `at` (a road). */
    drift: oneOf(DRIFT_WORDS, 'a drift (gentle or steep)').optional(),
  })
  .superRefine((s, ctx) => {
    if ((s.rhythm === undefined) === (s.beat === undefined)) ctx.addIssue({ code: 'custom', message: 'a spawner has a rhythm word or a beat, one of the two', path: ['rhythm'] });
    if (s.from === 'here' && !s.at) ctx.addIssue({ code: 'custom', message: '`from: here` needs an `at`', path: ['at'] });
    if (s.lane !== undefined && s.beat === undefined) ctx.addIssue({ code: 'custom', message: 'a lane is a lane of a beat: this spawner has no beat', path: ['lane'] });
    if (s.gap !== undefined && s.from !== 'right' && s.from !== 'left') ctx.addIssue({ code: 'custom', message: 'a pair comes in from a side (right or left)', path: ['gap'] });
    if (s.gate !== undefined && s.gap === undefined) ctx.addIssue({ code: 'custom', message: 'a gate stands in a pair’s gap: this spawner has no gap', path: ['gate'] });
    if (s.drift !== undefined && (s.from !== 'right' && s.from !== 'left')) ctx.addIssue({ code: 'custom', message: 'a drift comes in from a side (right or left)', path: ['drift'] });
    if (s.drift !== undefined && !s.at) ctx.addIssue({ code: 'custom', message: 'a drift starts at the spawner’s `at` height: this spawner has no `at`', path: ['drift'] });
    if (s.drift !== undefined && s.gap !== undefined) ctx.addIssue({ code: 'custom', message: 'a pair has its own gap: a drift is for single copies', path: ['drift'] });
  });

export const JointSchema = z.strictObject({
  kind: oneOf(JOINT_KINDS, 'a joint'),
  a: LocalIdSchema,
  b: LocalIdSchema,
  length: oneOf(LENGTH_WORDS, 'a length').optional(),
});

export const LightSchema = z.strictObject({
  /** The placed thing the light is on (every copy of it on this card carries one). */
  thing: LocalIdSchema,
  kind: oneOf(LIGHT_KINDS, 'a light'),
  colour: oneOf(LIGHT_COLOURS, 'a light colour').optional(),
  reach: oneOf(REACH_WORDS, 'a reach').optional(),
  /** A beam's aim. */
  aim: oneOf(LIGHT_AIMS, 'an aim').optional(),
  /** Lit from the start (absent: yes). */
  lit: z.boolean().optional(),
  /** v2.0 step 19: a light-up stays lit this long after the light that lit it goes, dimming (absent: dark at once). */
  fade: oneOf(FADE_WORDS, 'a fade (quick or slow)').optional(),
}).superRefine((l, ctx) => {
  if (l.fade !== undefined && l.kind !== 'light-up') ctx.addIssue({ code: 'custom', message: 'only a light-up fades (a glow or a beam is on or off)', path: ['fade'] });
});

/** The dials, every one optional (`DIAL_DEFAULTS` when absent); a card's dials override the deck's. */
export const DialsSchema = z.strictObject({
  gravity: oneOf(GRAVITY_WORDS, 'a gravity').optional(),
  speed: oneOf(SPEED_WORDS, 'a speed').optional(),
  timeOfDay: oneOf(TIME_OF_DAY_WORDS, 'a time of day').optional(),
  bounce: oneOf(BOUNCE_WORDS, 'a bounce').optional(),
  chaos: oneOf(CHAOS_WORDS, 'a chaos').optional(),
  darkness: oneOf(DARKNESS_WORDS, 'a darkness').optional(),
  // v2.0 step 29: one optional number per dial beside its word ("Your own · 1.6x"), any finite number here: the runtime
  // clamps it to `DIAL_RANGES` and `validateDeck` names one past the cap (`dialRangeIssues`), so a game always plays.
  gravityX: z.number().optional(),
  speedX: z.number().optional(),
  hour: z.number().optional(),
  bounceX: z.number().optional(),
  chaosPct: z.number().optional(),
  darknessPct: z.number().optional(),
});

export const GoalSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('survive'), seconds: Int.min(CARD_SECONDS.min).max(CARD_SECONDS.max) }),
  z.strictObject({ kind: z.literal('collect'), count: LocalIdSchema, to: Int.min(1).max(COUNT_START.max) }),
  z.strictObject({ kind: z.literal('reach'), thing: LocalIdSchema }),
  z.strictObject({ kind: z.literal('clear'), thing: LocalIdSchema }),
]);

// ---------------------------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------------------------
const CardBase = {
  id: LocalIdSchema,
  name: Name.optional(),
  /** The things on this card, where they start. */
  put: z.array(PlacementSchema).max(CAPS_MAX.onScreen, { message: atMost('things on a card', CAPS_MAX.onScreen) }),
  moments: z.array(MomentSchema).max(CAPS_MAX.moments, { message: atMost('rule cards on a card', CAPS_MAX.moments) }).optional(),
  spawners: z.array(SpawnerSchema).max(SPAWNERS_PER_CARD_MAX).optional(),
  joints: z.array(JointSchema).max(JOINTS_PER_CARD_MAX).optional(),
  lights: z.array(LightSchema).max(CAPS_MAX.lights, { message: atMost('lights on a card', CAPS_MAX.lights) }).optional(),
  dials: DialsSchema.optional(),
  /** Counts set back to their start when this card begins (the others travel). */
  reset: z.array(LocalIdSchema).max(COUNTS_MAX).optional(),
  /** How the card is won (absent: a moment's `go` or `win` ends it, or its `limit`). */
  goal: GoalSchema.optional(),
  /** Seconds before the card is lost (absent: no clock). */
  limit: Int.min(CARD_SECONDS.min).max(CARD_SECONDS.max).optional(),
  /** The card that follows when this one is won (absent: the next in the deck; after the last, the game is won). */
  next: LocalIdSchema.optional(),
  /** v2.0 step 10: when the card's clock starts: at once (absent), or on the player's first tap (a get-ready pause). */
  begin: oneOf(BEGIN_WORDS, 'now or tap').optional(),
  /**
   * v2.0 step 10: a loss starts this card again from its start after a short crash (an attempt: the rhythm runner's
   * instant restart) instead of ending the game; the counts go back to what they were when the card began.
   */
  retry: z.boolean().optional(),
  /** v2.0 step 10c: the pack's parallax layers as painted (absent: `clear`) or pushed back behind the play (`hazy`). */
  backdrop: oneOf(BACKDROP_WORDS, 'clear, hazy or none').optional(),
};

export const RunCardSchema = z.strictObject({
  ...CardBase,
  kind: z.literal('run'),
  scroll: oneOf(SCROLLS, 'a scroll direction').optional(),
  /** How many screens long the world is. */
  screens: Int.min(1).max(RUN_SCREENS_MAX).optional(),
  /** v2.0 step 10b: `follow`: no pace, the camera follows the hero both ways (absent: `scroll`, the world goes past at the Speed dial). */
  camera: oneOf(CAMERA_WORDS, 'scroll or follow').optional(),
});
export const ArenaCardSchema = z.strictObject({
  ...CardBase,
  kind: z.literal('arena'),
  edges: oneOf(EDGE_WORDS, 'what edges do').optional(),
  /** v2.0 step 10c: `follow`: the arena is `screens` screens across and down, the camera keeps the hero in the middle (absent: one screen, still). */
  camera: oneOf(CAMERA_WORDS, 'scroll or follow').optional(),
  screens: Int.min(1).max(ARENA_SCREENS_MAX).optional(),
});
export const AimCardSchema = z.strictObject({
  ...CardBase,
  kind: z.literal('aim'),
  shots: Int.min(1).max(AIM_SHOTS_MAX),
  power: oneOf(POWER_WORDS, 'a pull').optional(),
  /** v2.0 step 18: where the next shot waits: at the start (absent) or where the last one came to rest (play it where it lies). */
  reload: oneOf(RELOAD_WORDS, 'start or rest').optional(),
  /** v2.0 step 10c: `frame`: the view fits the card's placed things, zoomed in with the ground at the foot (absent: the whole screen). */
  camera: oneOf(CAMERA_WORDS, 'scroll or frame').optional(),
});
export const BeatCardSchema = z.strictObject({
  ...CardBase,
  kind: z.literal('beat'),
  /** The recorded rhythm (`deck.beats`). */
  beat: LocalIdSchema,
  lanes: Int.min(1).max(BEAT_LANES_MAX).optional(),
  window: oneOf(WINDOW_WORDS, 'a timing window').optional(),
  /** Misses before the card is lost (absent: 3). */
  misses: Int.min(1).max(BEAT_MISSES_MAX).optional(),
  /** v2.0 step 18: the things the notes wear, one a lane (the last for the lanes after it; absent: plain discs). */
  notes: z.array(LocalIdSchema).min(1).max(BEAT_LANES_MAX).optional(),
});
export const AskQuestionSchema = z.strictObject({
  text: z.string().min(1).max(ASK_QUESTION_MAX_CHARS),
  answers: z.array(z.string().min(1).max(ASK_ANSWER_MAX_CHARS)).min(ASK_ANSWERS.min).max(ASK_ANSWERS.max),
  /** The right answer's index. */
  right: Int.min(0).max(ASK_ANSWERS.max - 1),
  /** v2.0 step 18: the thing each answer shows (its picture on the pill or the platform), one an answer. */
  shows: z.array(LocalIdSchema).min(ASK_ANSWERS.min).max(ASK_ANSWERS.max).optional(),
});
export const AskCardSchema = z.strictObject({
  ...CardBase,
  kind: z.literal('ask'),
  questions: z.array(AskQuestionSchema).min(1).max(ASK_QUESTIONS_MAX),
  style: oneOf(ASK_STYLES, 'tap or jump').optional(),
  /** v2.0 step 18: a jump style's platforms: solid (absent) or jumped up through and landed on. */
  platforms: oneOf(PLATFORM_WORDS, 'solid or through').optional(),
  timer: oneOf(TIMER_WORDS, 'a question clock').optional(),
  /** Right answers needed to win the card (absent: all of them; v2.0 step 13: 0, every question is played and the card is won at its end, a v1 quiz). */
  pass: Int.min(0).max(ASK_QUESTIONS_MAX).optional(),
  /** The thing that says the questions (the frog). */
  asker: LocalIdSchema.optional(),
});
export const TellChoiceSchema = z.strictObject({ text: z.string().min(1).max(TELL_CHOICE_MAX_CHARS), to: LocalIdSchema });
export const TellPageSchema = z.strictObject({
  id: LocalIdSchema,
  text: z.string().min(1).max(TELL_PAGE_MAX_CHARS),
  /** The thing that says it. */
  who: LocalIdSchema.optional(),
  choices: z.array(TellChoiceSchema).min(TELL_CHOICES.min).max(TELL_CHOICES.max).optional(),
  ending: oneOf(ENDINGS, 'an ending').optional(),
  /** v2.0 step 18: the story goes into play: this page leads to that card (the Tell card is won), in place of choices or an ending. */
  go: LocalIdSchema.optional(),
});
export const TellCardSchema = z.strictObject({ ...CardBase, kind: z.literal('tell'), pages: z.array(TellPageSchema).min(1).max(TELL_PAGES_MAX) });
export const DressOptionSchema = z.strictObject({ label: Name, look: LookSchema });
/** v2.0 step 10b: one more row of a Dress card: another thing and its looks. */
export const DressRowSchema = z.strictObject({ thing: LocalIdSchema, label: Name.optional(), options: z.array(DressOptionSchema).min(DRESS_OPTIONS.min).max(DRESS_OPTIONS.max) });
export const DressCardSchema = z.strictObject({
  ...CardBase,
  kind: z.literal('dress'),
  /** The thing the player dresses; the pick is its look for the rest of the deck. */
  thing: LocalIdSchema,
  options: z.array(DressOptionSchema).min(DRESS_OPTIONS.min).max(DRESS_OPTIONS.max),
  /** v2.0 step 10b: the first row's heading (a card with rows: "Body"). */
  label: Name.optional(),
  /** v2.0 step 10b: more things dressed on this card, a row each; the card starts on every row's first option and ends on its confirm pill. */
  more: z.array(DressRowSchema).max(DRESS_ROWS_MAX - 1).optional(),
  /** v2.0 step 10b: the words of a card with rows' confirm pill (absent: "Ready"). */
  confirm: Name.optional(),
});

export const CardSchema = z.discriminatedUnion('kind', [RunCardSchema, ArenaCardSchema, AimCardSchema, BeatCardSchema, AskCardSchema, TellCardSchema, DressCardSchema]);

// ---------------------------------------------------------------------------------------------
// The deck
// ---------------------------------------------------------------------------------------------
export const MoodSchema = z.enum(MOODS, { error: (issue) => `${quote(issue.input)} is not a mood of the vocabulary (${MOODS.join(', ')})` });
export const DeckTagsSchema = z
  .array(MoodSchema)
  .max(GAME_MOODS_MAX, { message: `at most ${GAME_MOODS_MAX} moods` })
  .refine((tags) => new Set(tags).size === tags.length, { message: 'a mood is listed twice' });

/** The card's preview as v1 carries it (`@sap/templates` `GamePreviewSchema`'s fields; URLs relative to the deck JSON). */
export const DeckPreviewSchema = z.strictObject({
  clip: z.string().min(1).optional(),
  clips: z.array(z.string().min(1)).min(1).max(2).optional(),
  poster: z.string().min(1).optional(),
  still: z.string().min(1).optional(),
  seconds: z.number().min(1).max(30).optional(),
});

/**
 * One game (or brick) in a remix's chain of credit: its id, its creator's name as its card shows it, and since v2.0 step 22
 * its title (optional: step 3's chains carried none).
 */
export const RemixCreditSchema = z.strictObject({
  id: DeckIdSchema,
  creator: z.string().min(1).max(CREATOR_MAX_CHARS),
  title: z.string().min(1).max(TITLE_MAX_CHARS).optional(),
});

/** Where a remix came from: the deck it opened, and the chain of credit (oldest first, ending with the one it opened). */
export const RemixSchema = z.strictObject({
  of: DeckIdSchema,
  chain: z.array(RemixCreditSchema).max(REMIX_CHAIN_MAX),
});

/** A brick the deck took parts from (step 15): credit on the card. */
export const BrickCreditSchema = z.strictObject({ id: DeckIdSchema, title: z.string().min(1).max(TITLE_MAX_CHARS), creator: z.string().min(1).max(CREATOR_MAX_CHARS) });

/**
 * v2.0 step 21 (`e2progr`): an unlock: a thing that is not in the game until the player's best run reaches `best` (of the kept
 * count, `progress.best`) or the player has reached level `level` (a card's number, with `progress.levels`). Exactly one of the
 * two; `validateDeck` says which things may wait (never a card's player, a goal's thing, a Dress card's thing or a joint's).
 */
export const UnlockSchema = z
  .strictObject({ thing: LocalIdSchema, best: Int.min(1).max(UNLOCK_BEST_MAX).optional(), level: Int.min(2).max(CAPS_MAX.cards).optional() })
  .refine((u) => (u.best === undefined) !== (u.level === undefined), { message: 'an unlock waits for a best or a level, one of the two' });

/**
 * v2.0 step 21: the progression stickers (`PROGRESS_STICKERS`; the fourth, a new game every day, is the header's `daily`): the
 * count whose best run the player's device keeps and shows (`best`), every card a level (`levels`: a run goes on from the level
 * the last one reached), and the things that come later (`unlocks`). The player's progress is kept on the device that plays
 * (the runtime's `ProgressStore`); a deck without these plays exactly as before.
 */
export const ProgressSchema = z.strictObject({
  best: LocalIdSchema.optional(),
  levels: z.boolean().optional(),
  unlocks: z.array(UnlockSchema).max(UNLOCKS_MAX, { message: atMost('unlocks in a game', UNLOCKS_MAX) }).optional(),
});

export const DeckSchema = z.strictObject({
  v: z.literal(DECK_VERSION, { error: () => `a deck says v: ${DECK_VERSION}` }),
  /** The same id as the v1 game it replaces, else a new one (`DECK_ID_RULE`). */
  id: DeckIdSchema,
  /** The entry format's seam (`@sap/shared` `GAME_SOURCES`): a deck is an engine game; the catalog form writes it. */
  source: z.literal('engine').optional(),
  title: z.string().min(1).max(TITLE_MAX_CHARS),
  creator: z.string().min(1).max(CREATOR_MAX_CHARS),
  tags: DeckTagsSchema,
  length: z.enum(GAME_LENGTHS),
  preview: DeckPreviewSchema.optional(),
  /** The asset pack (step 7) the `pack:` art refers to. */
  pack: DeckIdSchema.optional(),
  /** The caps the deck is held to (absent: free). */
  tier: oneOf(TIERS, 'a tier').optional(),
  /** The run's seed (absent: 0); `daily` swaps it for the day's, shared by everyone (Glow Road). */
  seed: Int.min(0).max(2 ** 31 - 1).optional(),
  daily: z.boolean().optional(),
  remix: RemixSchema.optional(),
  /** "Let others remix this" off. */
  noRemix: z.boolean().optional(),
  /** The Lite template this deck started from, so Lite opens it with that template's knobs (absent: a Studio deck). */
  lite: z.strictObject({ template: DeckIdSchema, version: z.string().regex(/^\d+\.\d+\.\d+$/, 'a version looks like 1.0.0') }).optional(),
  dials: DialsSchema.optional(),
  counts: z.array(CountSchema).max(COUNTS_MAX, { message: atMost('counts in a game', COUNTS_MAX) }).optional(),
  things: z.array(ThingSchema).max(CAPS_MAX.things, { message: atMost('things in a game', CAPS_MAX.things) }),
  paths: z.array(PathSchema).max(PATHS_MAX).optional(),
  beats: z.array(BeatSchema).max(BEATS_MAX).optional(),
  cards: z.array(CardSchema).min(1, { message: 'a game has at least one card' }).max(CAPS_MAX.cards, { message: atMost('cards in a game', CAPS_MAX.cards) }),
  bricks: z.array(BrickCreditSchema).max(BRICKS_MAX).optional(),
  /** v2.0 step 21: the progression stickers (best run, levels, unlocks; `daily` above is the fourth). */
  progress: ProgressSchema.optional(),
});

/** A brick (step 15): a fragment that drops into any deck, with its own credit. Its things, counts, paths and beats join the deck's; its moments join the card it lands on. */
export const BrickSchema = z.strictObject({
  v: z.literal(DECK_VERSION, { error: () => `a brick says v: ${DECK_VERSION}` }),
  brick: DeckIdSchema,
  title: z.string().min(1).max(TITLE_MAX_CHARS),
  creator: z.string().min(1).max(CREATOR_MAX_CHARS),
  things: z.array(ThingSchema).min(1).max(CAPS_MAX.things),
  counts: z.array(CountSchema).max(COUNTS_MAX).optional(),
  paths: z.array(PathSchema).max(PATHS_MAX).optional(),
  beats: z.array(BeatSchema).max(BEATS_MAX).optional(),
  moments: z.array(MomentSchema).max(CAPS_MAX.moments).optional(),
  /** v2.0 step 15: where its things stood on the card it was made from (a placement of one of its own things), so a brick dropped into a deck lands as it was. */
  put: z.array(PlacementSchema).max(CAPS_MAX.onScreen).optional(),
  /** v2.0 step 22: a brick remixed from a brick on the shelf (`of`, and the chain of bricks it came through). */
  remix: RemixSchema.optional(),
  /** v2.0 step 22: "Let others remix this" off. */
  noRemix: z.boolean().optional(),
});

export type Look = z.infer<typeof LookSchema>;
export type Body = z.infer<typeof BodySchema>;
export type Moves = z.infer<typeof MovesSchema>;
export type Control = z.infer<typeof ControlSchema>;
export type Effect = z.infer<typeof EffectSchema>;
export type TouchRule = z.infer<typeof TouchRuleSchema>;
export type Mode = z.infer<typeof ModeSchema>;
export type Thing = z.infer<typeof ThingSchema>;
export type Count = z.infer<typeof CountSchema>;
export type Path = z.infer<typeof PathSchema>;
export type PathPoint = z.infer<typeof PathPointSchema>;
export type Beat = z.infer<typeof BeatSchema>;
export type BeatTap = z.infer<typeof BeatTapSchema>;
export type Placement = z.infer<typeof PlacementSchema>;
export type Trigger = z.infer<typeof TriggerSchema>;
export type Moment = z.infer<typeof MomentSchema>;
export type Spawner = z.infer<typeof SpawnerSchema>;
export type Joint = z.infer<typeof JointSchema>;
export type Light = z.infer<typeof LightSchema>;
export type Dials = z.infer<typeof DialsSchema>;
export type Goal = z.infer<typeof GoalSchema>;
export type Card = z.infer<typeof CardSchema>;
export type RunCard = z.infer<typeof RunCardSchema>;
export type ArenaCard = z.infer<typeof ArenaCardSchema>;
export type AimCard = z.infer<typeof AimCardSchema>;
export type BeatCard = z.infer<typeof BeatCardSchema>;
export type AskCard = z.infer<typeof AskCardSchema>;
export type AskQuestion = z.infer<typeof AskQuestionSchema>;
export type TellCard = z.infer<typeof TellCardSchema>;
export type TellPage = z.infer<typeof TellPageSchema>;
export type DressCard = z.infer<typeof DressCardSchema>;
export type DressRow = z.infer<typeof DressRowSchema>;
export type Deck = z.infer<typeof DeckSchema>;
export type DeckPreview = z.infer<typeof DeckPreviewSchema>;
export type Brick = z.infer<typeof BrickSchema>;
export type Remix = z.infer<typeof RemixSchema>;
export type RemixCredit = z.infer<typeof RemixCreditSchema>;
/** v2.0 step 21: the progression stickers and one unlock. */
export type Progress = z.infer<typeof ProgressSchema>;
export type Unlock = z.infer<typeof UnlockSchema>;

