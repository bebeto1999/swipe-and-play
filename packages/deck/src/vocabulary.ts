import { DRAWING_MAX_SIDE_PX, INPUT_KINDS, PHOTO_PATH_PREFIX, SCREENED_PHOTO_PREFIX, type InputKind } from '@sap/shared';

/**
 * The vocabulary of Game JSON v2 (v2.0 step 3, `e2onert`): every closed list a deck is written in, the feel
 * words that stand in for numbers, and the caps. Plain TS with `@sap/shared` as its one import: the web
 * bundle may carry it (`@sap/deck/vocabulary`); zod and the schemas live next door in `schema.ts` and come
 * only with the full `@sap/deck`, which, like `@sap/templates`, only the lazy Create and Studio chunks load.
 *
 * The model (the design canvas, `docs/engine-v2/design-canvas.md`): everything on screen is a THING; a thing
 * wears stickers in six fixed TRAYS (Look, Body, Moves, Control, Touch, Counts); a game is a DECK of CARDS,
 * each of one of seven kinds; things and counts travel between cards; MOMENTS are rule cards on a card's
 * timeline ("when this, then that"); DIALS are feel words (never a number with a name). Every list here is
 * append-only: a word, once shipped, keeps its place and its meaning (the runtime and the converter read it).
 */

export const DECK_VERSION = 2 as const;

// ---------------------------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------------------------
/** The seven card kinds (the canvas's six plus Dress from the board's boxes), in the "Add a card" order. */
export const CARD_KINDS = ['run', 'arena', 'aim', 'beat', 'ask', 'tell', 'dress'] as const;
export type CardKind = (typeof CARD_KINDS)[number];
export const CARD_KIND_LABELS: Readonly<Record<CardKind, string>> = { run: 'Run', arena: 'Arena', aim: 'Aim', beat: 'Beat', ask: 'Ask', tell: 'Tell', dress: 'Dress' };
/** What each kind is, in the canvas's words (the "Add a card" sheet). */
export const CARD_KIND_HINTS: Readonly<Record<CardKind, string>> = {
  run: 'the world scrolls, you keep up',
  arena: 'one screen, things come at you',
  aim: 'drag back, let go, hit it',
  beat: 'tap on the rhythm you tapped',
  ask: 'a question, answers you can touch',
  tell: 'a page of story, two choices',
  dress: 'style a thing once, used across the other cards',
};
export const isCardKind = (value: unknown): value is CardKind => typeof value === 'string' && (CARD_KINDS as readonly string[]).includes(value);

/** Which way a Run card's world goes past the hero (the display's direction, never an input). */
export const SCROLLS = ['right', 'left', 'up', 'down'] as const;
export type Scroll = (typeof SCROLLS)[number];
/** The most screens long a Run card's world may be (`screens`). */
export const RUN_SCREENS_MAX = 64;
/**
 * v2.0 step 10b: how a Run card's camera moves. `scroll` (absent): the world goes past the hero at the Speed dial's pace.
 * `follow`: the hero moves by its own controls (no pace) and the camera follows it, sideways and up and down (the hill
 * driver over its traced hills).
 */
// v2.0 step 10c: `follow` on an Arena card too (an arena `screens` screens across, the hero kept in the middle); `frame` on
// an Aim card: the view fits the card's placed things (zoomed in, the ground kept at the foot: the slingshot's keeps).
export const CAMERA_WORDS = ['scroll', 'follow', 'frame'] as const;
export type CameraWord = (typeof CAMERA_WORDS)[number];
/** v2.0 step 10c: the camera words a Run card takes (`frame` is an Aim card's). */
export const RUN_CAMERAS = ['scroll', 'follow'] as const satisfies ReadonlyArray<CameraWord>;
/** v2.0 step 10c: an Aim card's frame zooms in at most this much (the play's width and height fit, with a margin). */
export const FRAME_ZOOM_MAX = 1.4;
/** v2.0 step 10b: world units to a metre (a `distance` count): a car is about three metres long. */
export const UNITS_PER_METRE = 20;
/**
 * v2.0 step 10c: an Arena card with `camera: follow` is `screens` screens across and as many down (the snake arena: the
 * camera keeps the hero in the middle, the arena's edge shows when it comes near); at most this many.
 */
export const ARENA_SCREENS_MAX = 4;
/**
 * v2.0 step 10c: how a card's backdrop (the pack's parallax layers) is drawn: `clear` (absent: as painted) or `hazy`
 * (pushed back, paler and lower in contrast, so the things in play read in front of it: the slingshot's keeps).
 */
// v2.0 step 19: `none` leaves the pack's scenery out: the sky alone (a world of floating things over nothing: Glow Road).
export const BACKDROP_WORDS = ['clear', 'hazy', 'none'] as const;
export type BackdropWord = (typeof BACKDROP_WORDS)[number];
/** What an Arena card's edges do. */
export const EDGE_WORDS = ['walls', 'wrap', 'open'] as const;
export type EdgeWord = (typeof EDGE_WORDS)[number];
/** An Aim card's pull: how hard a full drag throws. */
export const POWER_WORDS = ['gentle', 'normal', 'mighty'] as const;
export type PowerWord = (typeof POWER_WORDS)[number];
export const AIM_SHOTS_MAX = 10;
/**
 * v2.0 step 18: where an Aim card's next shot waits: back at the start (absent: `start`, the slingshot's) or where the last
 * one came to rest (`rest`: play it where it lies, a golf course's).
 */
export const RELOAD_WORDS = ['start', 'rest'] as const;
export type ReloadWord = (typeof RELOAD_WORDS)[number];
/** v2.0 step 11: the shots a card that turns into an Aim card starts with (`swapControl`: a runner becomes a slingshot). */
export const AIM_SHOTS_DEFAULT = 3;
/** A Beat card's timing window. */
export const WINDOW_WORDS = ['forgiving', 'normal', 'strict'] as const;
export type WindowWord = (typeof WINDOW_WORDS)[number];
export const BEAT_LANES_MAX = 3;
export const BEAT_MISSES_MAX = 10;
/** v2.0 step 12: the misses a Beat card is lost at when it names none (the runtime's `BEAT_MISSES_DEFAULT`). */
export const BEAT_MISSES_DEFAULT = 3;
/** An Ask card's clock per question. */
export const TIMER_WORDS = ['none', 'calm', 'quick'] as const;
export type TimerWord = (typeof TIMER_WORDS)[number];
/** An Ask card's answers: pills you tap, or platforms you jump onto (the canvas's screen F). */
export const ASK_STYLES = ['tap', 'jump'] as const;
/**
 * v2.0 step 18: an Ask card's answer platforms (jump style): `solid` (absent: step 4's, a jump from below meets their
 * underside) or `through` (jumped up through and landed on: the platforms stand closer than a hero is wide).
 */
export const PLATFORM_WORDS = ['solid', 'through'] as const;
export type PlatformWord = (typeof PLATFORM_WORDS)[number];
export type AskStyle = (typeof ASK_STYLES)[number];
export const ASK_QUESTIONS_MAX = 20;
export const ASK_ANSWERS = { min: 2, max: 4 } as const;
export const ASK_QUESTION_MAX_CHARS = 120;
export const ASK_ANSWER_MAX_CHARS = 40;
/** How a Tell card's page ends the story (one good ending at least). */
export const ENDINGS = ['good', 'other'] as const;
export type Ending = (typeof ENDINGS)[number];
export const TELL_PAGES_MAX = 24;
export const TELL_CHOICES = { min: 1, max: 3 } as const;
export const TELL_PAGE_MAX_CHARS = 300;
export const TELL_CHOICE_MAX_CHARS = 60;
export const DRESS_OPTIONS = { min: 2, max: 6 } as const;
/**
 * v2.0 step 10b: a Dress card may dress more than one thing, a row each (the hill driver's garage: the body, the wheels,
 * the driver's hat): its own thing first, then `more`. A card with rows starts on each row's first option and ends on its
 * confirm pill.
 */
export const DRESS_ROWS_MAX = 4;

/**
 * v2.0 step 10 (`e2five0`): when a card's clock starts: at once, or on the player's first tap (a get-ready pause in
 * which nothing moves: the one-tap flyer's hover before the first flap; that tap is also played).
 */
export const BEGIN_WORDS = ['now', 'tap'] as const;
export type BeginWord = (typeof BEGIN_WORDS)[number];

/** How a card is won: survive its seconds, bring a count to a number, reach a thing, or clear every copy of one. */
export const GOAL_KINDS = ['survive', 'collect', 'reach', 'clear'] as const;
export type GoalKind = (typeof GOAL_KINDS)[number];
/** A card's clock, in seconds: the shortest and the longest a card may run. */
export const CARD_SECONDS = { min: 5, max: 300 } as const;

// ---------------------------------------------------------------------------------------------
// Things and their six trays
// ---------------------------------------------------------------------------------------------
export const TRAYS = ['look', 'body', 'moves', 'control', 'touch', 'counts'] as const;
export type Tray = (typeof TRAYS)[number];
export const TRAY_LABELS: Readonly<Record<Tray, string>> = { look: 'Look', body: 'Body', moves: 'Moves', control: 'Control', touch: 'Touch', counts: 'Counts' };

/** Look: how big a thing draws (its longest side, in world units); the pack's art is scaled to it. */
export const SIZE_WORDS = ['tiny', 'small', 'medium', 'big', 'huge'] as const;
export type SizeWord = (typeof SIZE_WORDS)[number];
export const SIZE_UNITS: Readonly<Record<SizeWord, number>> = { tiny: 24, small: 40, medium: 64, big: 96, huge: 160 };
export const SIZE_DEFAULT: SizeWord = 'medium';

/**
 * Where a thing's picture comes from (`Look.art`), one string, four shapes:
 * - `pack:<slot>`: a slot of the deck's pack (`deck.pack`; step 7 names the slots);
 * - `photos/<user>/<sha256>.<png|webp>`: a creator's own picture or drawing once the picture check approved it
 *   (`@sap/shared` `SCREENED_PHOTO_PREFIX`: drawings travel exactly as v1's, a 64 by 64 PNG under the same key);
 * - `photo:<id>`: the same picture while it is still on the device (never in a deck loaded from a URL, as in v1);
 * - a relative URL (`library/...`, `assets/...`, `/catalog/...`): a file beside the deck JSON or on the game origin.
 */
export const PACK_ART_PREFIX = 'pack:';
/** v2.0 step 11: the four shapes as a closed list (the Look tray's first part; `trays.ts` gives each its feel words). */
export const ART_KINDS = ['pack', 'screened', 'local', 'url'] as const;
export type ArtKind = (typeof ART_KINDS)[number];
const PACK_SLOT = /^[a-z][a-z0-9-]{0,39}$/;
export function artKind(ref: string): ArtKind | null {
  if (ref.startsWith(PACK_ART_PREFIX)) return PACK_SLOT.test(ref.slice(PACK_ART_PREFIX.length)) ? 'pack' : null;
  if (ref.startsWith(SCREENED_PHOTO_PREFIX)) return 'screened';
  if (ref.startsWith(PHOTO_PATH_PREFIX)) return 'local';
  if (ref.length === 0 || ref.length > 200 || ref.startsWith('//') || /[\\\s\u0000-\u001f\u007f]/.test(ref)) return null;
  // No scheme: a colon before the first slash would name one (`https:`, `data:`, `javascript:`).
  const colon = ref.indexOf(':');
  if (colon >= 0 && (ref.indexOf('/') < 0 || colon < ref.indexOf('/'))) return null;
  return 'url';
}
export const isArtRef = (ref: unknown): ref is string => typeof ref === 'string' && artKind(ref) !== null;
export const ART_REF_RULE = 'a picture: pack:<slot>, a checked photos/... key, a photo:<id> on the device, or a relative URL without a scheme';

/** Body: what physics does to a thing. `rolls` is a wheel; `ghost` touches nothing (a backdrop, a sign); `still` never moves. */
// v2.0 step 10c: `slithers` is a snake: a head that never stops, turns, and trails a chain of segments as long as the
// first count it carries (the snake arena; its own copy of that count when it is not the hero).
export const BODY_KINDS = ['still', 'falls', 'floats', 'bounces', 'slides', 'spins', 'rolls', 'ghost', 'slithers'] as const;
export type BodyKind = (typeof BODY_KINDS)[number];
export const BODY_HINTS: Readonly<Record<BodyKind, string>> = {
  still: 'stays where it is; things land on it',
  falls: 'gravity pulls it; it lands on things',
  floats: 'no gravity; it bumps into things',
  bounces: 'falls and springs back up',
  slides: 'falls and slips along the ground',
  spins: 'turns in place',
  rolls: 'a wheel: it rolls along the ground',
  ghost: 'nothing touches it',
  slithers: 'a snake: always moving, it turns; its body trails behind it, as long as its count',
};
export const WEIGHT_WORDS = ['feather', 'normal', 'heavy'] as const;
export type WeightWord = (typeof WEIGHT_WORDS)[number];
export const SHAPE_WORDS = ['box', 'ball'] as const;
export type ShapeWord = (typeof SHAPE_WORDS)[number];
/**
 * v2.0 step 10: how a thing's PICTURE turns on the display (the simulation never turns it: its body stays a box).
 * `air`: one full turn while it is in the air, upright again when it lands (the rhythm runner's cube).
 */
export const SPIN_WORDS = ['air'] as const;
export type SpinWord = (typeof SPIN_WORDS)[number];

/** Moves: what a thing wants to do (physics still applies). `with-you` sticks to the hero; `patrols` repeats a drawn path. */
// v2.0 step 10c: `forages` roams, turns toward the nearest thing it eats (a thing its touch rules count up from) and away
// from other snakes and the arena's edge (the snake arena's bots).
// v2.0 step 19 (Glow Road): `hops` jumps again every time it lands, on its own (the moth hopping along the road of light;
// its pace scales the hop: slow lower, fast higher).
export const MOVE_KINDS = ['none', 'patrols', 'follows', 'flees', 'wanders', 'with-you', 'forages', 'hops'] as const;
export type MoveKind = (typeof MOVE_KINDS)[number];
/** When a patrol plays its path (the canvas's "THE BIRD WILL: repeat it · do it once, when you arrive · do it when you get close"). */
export const PATH_PLAYS = ['repeat', 'once', 'near'] as const;
export type PathPlay = (typeof PATH_PLAYS)[number];
export const PACE_WORDS = ['slow', 'normal', 'fast'] as const;
export type PaceWord = (typeof PACE_WORDS)[number];

/** Control: the input rule's four gestures (`@sap/shared` `INPUT_KINDS`: never a vertical swipe or drag) and what each may drive. */
export { INPUT_KINDS };
// v2.0 step 10b: `drive` turns the wheels of the thing (its `rolls` things joined to it by springs: a car); the hold's side of the
// screen picks the way (the right half forward, the left half back: a brake, then reverse), and in the air it tips the car.
// v2.0 step 19 (Glow Road): `shine` lights the thing's beams, aimed at the finger: while a hold or a sideways drag lasts
// (the drag re-aims it), a short flash for a tap; a `battery` count drains while it shines and puts it out at 0.
export const CONTROL_VERBS = ['jump', 'float', 'dash', 'duck', 'flap', 'steer', 'aim', 'shoot', 'grab', 'flip', 'drive', 'shine'] as const;
export type ControlVerb = (typeof CONTROL_VERBS)[number];
/** The verbs each gesture can drive: a tap is a moment, a hold a span, a sideways drag or a tilt a direction. */
export const CONTROL_FITS: Readonly<Record<InputKind, readonly ControlVerb[]>> = {
  // v2.0 step 10b: a tapped drive is a short burst of the pedal on that side (a held one lasts while the finger stays down).
  tap: ['jump', 'dash', 'duck', 'flap', 'shoot', 'grab', 'flip', 'drive', 'shine'],
  // v2.0 step 10: a held jump jumps when the hold starts and again on every landing while the finger stays down.
  hold: ['float', 'duck', 'dash', 'grab', 'jump', 'drive', 'shine'],
  hdrag: ['steer', 'aim', 'shine'],
  tilt: ['steer'],
};
export const CONTROL_VERB_LABELS: Readonly<Record<ControlVerb, string>> = {
  jump: 'Jump',
  float: 'Float',
  dash: 'Dash',
  duck: 'Duck',
  flap: 'Flap',
  steer: 'Steer',
  aim: 'Aim',
  shoot: 'Shoot',
  grab: 'Grab',
  flip: 'Flip gravity',
  drive: 'Drive',
  shine: 'Shine',
};
/** The most controls a thing wears: one per gesture. */
export const CONTROLS_MAX = INPUT_KINDS.length;

/** Touch: what becomes of the OTHER thing after the touch (the canvas's "AND THE COIN disappears · stays · comes back in 5 s · follows you"). */
export const OTHER_FATES = ['vanishes', 'stays', 'returns', 'follows'] as const;
export type OtherFate = (typeof OTHER_FATES)[number];
export const TOUCH_RULES_MAX = 8;
/**
 * v2.0 step 10: the face of the OTHER thing a touch rule counts on (absent: any): landing on its top, running into
 * its side, hitting it from below (the rhythm runner's blocks: a platform on top, a wall that kills from the side).
 */
export const FACE_WORDS = ['top', 'side', 'bottom'] as const;
export type FaceWord = (typeof FACE_WORDS)[number];
/** `returns`: seconds before the other thing is back. */
export const RETURN_SECONDS = 5;

/**
 * Counts: what a count is for. `score` is what the feed shows; `lives` at 0 loses; `timer` counts down in seconds; `own` is the creator's.
 * v2.0 step 10: `progress` is filled by the card's clock, the percent of its survive goal (or of its limit) done, drawn as
 * the bar at the top; without a `score` count it is the score the feed gets (a runner's score is how far it got).
 */
// v2.0 step 10b: `distance` is how far the card's hero has got from where it started (its furthest point, in metres:
// `UNITS_PER_METRE` world units each); without a `score` count it is the score (the hill driver's).
// v2.0 step 19: `battery` drains while something shines (Glow Road's light: `BATTERY_DRAIN` a second in the runtime), the
// beam goes out at 0 (not a loss) and a count effect refills it up to its `max` (the fireflies).
export const COUNT_ROLES = ['score', 'lives', 'timer', 'own', 'progress', 'distance', 'battery'] as const;
export type CountRole = (typeof COUNT_ROLES)[number];
export const COUNTS_MAX = 16;
export const COUNT_START = { min: -999, max: 9999 } as const;
export const COUNTS_PER_THING_MAX = 4;
export const MODES_MAX = 4;

// ---------------------------------------------------------------------------------------------
// Effects and triggers (touch rules and moments share the "then that" list)
// ---------------------------------------------------------------------------------------------
/**
 * "Then that": the one closed list of effects (the canvas's screens B and 6 and the boxes' Glow Road and Modes).
 * `solid` (a platform the hero stands on, only `while` lit or dark for Glow Road), `light` (a light sticker on
 * or off), `spawn` (one more of a thing), `spawner` (a spawner on or off), `mode` (a thing's other state, step 14).
 */
// v2.0 step 10: `darkness` sets the card's Darkness dial for the rest of the visit (the flyer's darkness rising with the score).
export const EFFECT_KINDS = ['count', 'ouch', 'bounce', 'carry', 'open', 'say', 'go', 'win', 'lose', 'solid', 'light', 'speed', 'sky', 'music', 'slowmo', 'spawn', 'spawner', 'mode', 'darkness'] as const;
export type EffectKind = (typeof EFFECT_KINDS)[number];
export const COUNT_BY = { min: -99, max: 99 } as const;
export const SAY_MAX_CHARS = 80;
export const SLOWMO_SECONDS = { min: 1, max: 5 } as const;
export const SPAWN_COUNT_MAX = 10;
export const LIGHT_SETS = ['on', 'off', 'toggle'] as const;
export type LightSet = (typeof LIGHT_SETS)[number];
export const LIT_STATES = ['lit', 'dark'] as const;
export type LitState = (typeof LIT_STATES)[number];
export const SWITCHES = ['on', 'off'] as const;
export type Switch = (typeof SWITCHES)[number];
export const SPEED_CHANGES = ['slower', 'faster'] as const;
export type SpeedChange = (typeof SPEED_CHANGES)[number];
export const MUSIC_WORDS = ['silent', 'calm', 'driving', 'spooky', 'party'] as const;
export type MusicWord = (typeof MUSIC_WORDS)[number];

/** "When this": the start of the card, its clock, a count, a touch, a light's state, or a count beating its best (step 21). */
// v2.0 step 10b: `break`, when a copy of a thing that `breaks` is hit harder than it can take (the slingshot's critters and planks).
// v2.0 step 12: `miss`, when the player has missed this many times on the card (a Beat card's note or stray tap, an Ask card's
// wrong answer or clock: the canvas's rule card "you miss 3"); only a Beat or an Ask card has misses (`MISS_CARDS`).
export const TRIGGER_KINDS = ['start', 'time', 'count', 'touch', 'light', 'best', 'break', 'miss'] as const;
export type TriggerKind = (typeof TRIGGER_KINDS)[number];
export const TRIGGER_SECONDS = { min: 0, max: CARD_SECONDS.max } as const;
export const REACHES = { min: -999, max: 9999 } as const;
/** v2.0 step 12: a `miss` trigger's number (at most an Ask card's questions). */
export const MISS_TIMES = { min: 1, max: ASK_QUESTIONS_MAX } as const;
/** v2.0 step 12: the cards a player can miss on: a Beat card's notes, an Ask card's answers. */
export const MISS_CARDS = ['beat', 'ask'] as const satisfies ReadonlyArray<CardKind>;

// ---------------------------------------------------------------------------------------------
// Dials, spawners, lights, joints, paths and beats
// ---------------------------------------------------------------------------------------------
export const GRAVITY_WORDS = ['none', 'floaty', 'normal', 'heavy'] as const;
export const SPEED_WORDS = ['chill', 'normal', 'hectic'] as const;
export const TIME_OF_DAY_WORDS = ['dawn', 'day', 'dusk', 'night'] as const;
export const BOUNCE_WORDS = ['none', 'some', 'bouncy', 'rubber'] as const;
export const CHAOS_WORDS = ['calm', 'some', 'wild'] as const;
/** The Darkness dial (step 5): how much of the card the lights must show. */
export const DARKNESS_WORDS = ['none', 'dim', 'dark', 'black'] as const;
export type GravityWord = (typeof GRAVITY_WORDS)[number];
export type SpeedWord = (typeof SPEED_WORDS)[number];
export type TimeOfDayWord = (typeof TIME_OF_DAY_WORDS)[number];
export type BounceWord = (typeof BOUNCE_WORDS)[number];
export type ChaosWord = (typeof CHAOS_WORDS)[number];
export type DarknessWord = (typeof DARKNESS_WORDS)[number];
export const DIALS = ['gravity', 'speed', 'timeOfDay', 'bounce', 'chaos', 'darkness'] as const;
export type Dial = (typeof DIALS)[number];
export const DIAL_LABELS: Readonly<Record<Dial, string>> = { gravity: 'Gravity', speed: 'Speed', timeOfDay: 'Time of day', bounce: 'Bounce', chaos: 'Chaos', darkness: 'Darkness' };
export const DIAL_WORDS: Readonly<Record<Dial, readonly string[]>> = {
  gravity: GRAVITY_WORDS,
  speed: SPEED_WORDS,
  timeOfDay: TIME_OF_DAY_WORDS,
  bounce: BOUNCE_WORDS,
  chaos: CHAOS_WORDS,
  darkness: DARKNESS_WORDS,
};
/** What a dial reads when a deck or a card says nothing. */
export const DIAL_DEFAULTS = { gravity: 'normal', speed: 'normal', timeOfDay: 'day', bounce: 'some', chaos: 'calm', darkness: 'none' } as const satisfies Record<Dial, string>;

/**
 * v2.0 step 29 (`xovyv8y`): a custom value beside a dial's word ("Your own · 1.6x"). `dials` may carry ONE optional
 * number per dial under its own key (`gravityX` beside `gravity`...); where a layer (the deck's dials, or a card's) has
 * the number, the number wins over the word on that layer, and a card's layer that says anything about a dial hides the
 * deck's. The runtime clamps a number to its cap (`clampDial`), so a hand-edited value can never break a game or the
 * feed; `validateDeck` refuses one past the cap in plain words (publishing waits, playing does not). The caps are the
 * board's: Gravity 0 to 3x, Speed 0.5 to 2x, Time of day an hour, Bounce 0 to 1.5x, Chaos and Darkness 0 to 100%.
 * Studio writes them; Lite keeps words.
 */
export const DIAL_CUSTOM_KEYS = { gravity: 'gravityX', speed: 'speedX', timeOfDay: 'hour', bounce: 'bounceX', chaos: 'chaosPct', darkness: 'darknessPct' } as const satisfies Record<Dial, string>;
export type DialCustomKey = (typeof DIAL_CUSTOM_KEYS)[Dial];
export interface DialRange {
  readonly min: number;
  readonly max: number;
  /** The slider's step (a hand-written value is clamped, never rounded). */
  readonly step: number;
  /** How the number reads: `x` a multiple of the runtime's normal, `%` a share, `h` an hour of the day. */
  readonly unit: 'x' | '%' | 'h';
}
export const DIAL_RANGES: Readonly<Record<Dial, DialRange>> = {
  gravity: { min: 0, max: 3, step: 0.1, unit: 'x' },
  speed: { min: 0.5, max: 2, step: 0.1, unit: 'x' },
  timeOfDay: { min: 0, max: 23, step: 1, unit: 'h' },
  bounce: { min: 0, max: 1.5, step: 0.1, unit: 'x' },
  chaos: { min: 0, max: 100, step: 5, unit: '%' },
  darkness: { min: 0, max: 100, step: 5, unit: '%' },
};
/**
 * Where each word sits on its dial's custom scale (the runtime's tables, read as a multiple of its normal: `@sap/runtime`
 * proves they agree): 1x gravity is `normal`, 1x speed is `normal`, 1.5x bounce is `rubber` (the cap), 100% chaos is
 * `wild`, 100% darkness is pitch black with no light at all, and the hours are the sky's four anchors. A word's own
 * number never changes: a deck of words plays exactly as before.
 */
export const DIAL_WORD_LEVELS: Readonly<Record<Dial, Readonly<Record<string, number>>>> = {
  gravity: { none: 0, floaty: 0.44, normal: 1, heavy: 1.57 },
  speed: { chill: 0.67, normal: 1, hectic: 1.44 },
  timeOfDay: { dawn: 6, day: 12, dusk: 18, night: 0 },
  bounce: { none: 0, some: 0.22, bouncy: 0.79, rubber: 1.5 },
  chaos: { calm: 0, some: 42, wild: 100 },
  darkness: { none: 0, dim: 45, dark: 72, black: 93 },
};
/** The dial's custom number held to its cap (a value that is not a finite number reads as the default word's level). */
export function clampDial(dial: Dial, value: unknown): number {
  const r = DIAL_RANGES[dial];
  if (typeof value !== 'number' || !Number.isFinite(value)) return DIAL_WORD_LEVELS[dial][DIAL_DEFAULTS[dial]] ?? r.min;
  return Math.min(r.max, Math.max(r.min, value));
}
/** Whether a custom number is within its dial's cap (what `validateDeck` asks). */
export const dialInRange = (dial: Dial, value: number): boolean => Number.isFinite(value) && value >= DIAL_RANGES[dial].min && value <= DIAL_RANGES[dial].max;
/** The custom number a dials object carries for a dial, unclamped (null: none, or not a finite number). */
export function dialCustomOf(dials: Readonly<Record<string, unknown>> | undefined, dial: Dial): number | null {
  const v = dials?.[DIAL_CUSTOM_KEYS[dial]];
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}
/** The word nearest a custom number (the hours wrap: 23:00 is night). Ties go to the first word. */
export function dialWordFor(dial: Dial, value: number): string {
  const levels = DIAL_WORD_LEVELS[dial];
  const n = clampDial(dial, value);
  let best = DIAL_DEFAULTS[dial] as string;
  let gap = Infinity;
  for (const word of DIAL_WORDS[dial]) {
    const at = levels[word];
    if (at === undefined) continue;
    const d = dial === 'timeOfDay' ? Math.min(Math.abs(n - at), 24 - Math.abs(n - at)) : Math.abs(n - at);
    if (d < gap) {
      gap = d;
      best = word;
    }
  }
  return best;
}
/** How a custom number reads: "1.6x", "60%", "7:00". */
export function dialNumberLabel(dial: Dial, value: number): string {
  const unit = DIAL_RANGES[dial].unit;
  if (unit === 'h') return `${Math.round(value)}:00`;
  if (unit === '%') return `${Math.round(value)}%`;
  const text = (Math.round(value * 100) / 100).toString();
  return `${text}x`;
}
/** The row's pill when a custom number is in play: "Your own · 1.6x". */
export const DIAL_OWN_LABEL = 'Your own';
export const dialOwnLabel = (dial: Dial, value: number): string => `${DIAL_OWN_LABEL} · ${dialNumberLabel(dial, value)}`;

/** Spawners: where new copies come in (`here` wants an `at`), and how often (a rhythm word or a recorded beat). */
export const SPAWN_FROM = ['right', 'left', 'top', 'bottom', 'anywhere', 'here'] as const;
export type SpawnFrom = (typeof SPAWN_FROM)[number];
export const RHYTHM_WORDS = ['rarely', 'now-and-then', 'often', 'nonstop'] as const;
export type RhythmWord = (typeof RHYTHM_WORDS)[number];
export const SPAWNERS_PER_CARD_MAX = 8;
/**
 * v2.0 step 10: a PAIR spawner lays its thing as two columns, one from the top and one from the bottom, with one gap
 * between them at a height from the run's random stream (the one-tap flyer's obstacle pairs); the gap in heroes'
 * heights (`GAP_HEROES` in the runtime: tight 2.5, normal 3, wide 3.75), and a `gate` thing may stand in it.
 */
export const GAP_WORDS = ['tight', 'normal', 'wide'] as const;
export type GapWord = (typeof GAP_WORDS)[number];
/**
 * v2.0 step 19 (Glow Road): a spawner from a side whose copies DRIFT: the first comes at its `at` height, each next at the
 * last one's height plus a step drawn from the run's stream, never further than a band from `at` (the runtime's
 * `DRIFT_STEP` and `DRIFT_BAND`: gentle 22 and 80, steep 40 and 130): a road that rises and falls, a swarm that wanders.
 */
export const DRIFT_WORDS = ['gentle', 'steep'] as const;
export type DriftWord = (typeof DRIFT_WORDS)[number];

/** Lights (step 5): a glow around a thing, a beam from it, or a thing that lights up (and reads `lit` to the rules). */
export const LIGHT_KINDS = ['glow', 'beam', 'light-up'] as const;
export type LightKind = (typeof LIGHT_KINDS)[number];
export const LIGHT_COLOURS = ['white', 'warm', 'cool', 'lime', 'pink'] as const;
export type LightColour = (typeof LIGHT_COLOURS)[number];
export const REACH_WORDS = ['near', 'mid', 'far'] as const;
export type ReachWord = (typeof REACH_WORDS)[number];
/** Where a beam points: the finger (Glow Road), the hero, or the way the thing faces. */
export const LIGHT_AIMS = ['finger', 'hero', 'ahead'] as const;
export type LightAim = (typeof LIGHT_AIMS)[number];
/**
 * v2.0 step 19 (Glow Road): a light-up that FADES stays lit a moment after the light that lit it has gone (quick 0.7 s,
 * slow 1.5 s in the runtime's `FADE_SECONDS`), dimming as it goes, then goes dark (a platform that holds while lit fades
 * when you look away); absent, it goes dark at once (step 5).
 */
export const FADE_WORDS = ['quick', 'slow'] as const;
export type FadeWord = (typeof FADE_WORDS)[number];

/** Joints between two placed things (step 4's ropes and joints). */
export const JOINT_KINDS = ['rope', 'pin', 'spring'] as const;
export type JointKind = (typeof JOINT_KINDS)[number];
export const LENGTH_WORDS = ['short', 'normal', 'long'] as const;
export type LengthWord = (typeof LENGTH_WORDS)[number];
export const JOINTS_PER_CARD_MAX = 16;

/** Paths (teach by doing): offsets from where the thing starts, each with its time in ms; the first point is 0, 0 at 0. */
export const PATHS_MAX = 32;
export const PATH_POINTS = { min: 2, max: 256 } as const;
export const PATH_MS_MAX = 60_000;
/** Beats (a recorded reaction): taps in ms from the start, ascending, an optional lane and hold. */
export const BEATS_MAX = 16;
export const BEAT_TAPS = { min: 1, max: 256 } as const;
export const BEAT_MS_MAX = 120_000;
export const HOLD_MS_MAX = 4000;

// ---------------------------------------------------------------------------------------------
// The world, the clock and the ids
// ---------------------------------------------------------------------------------------------
/** A card's stage in world units (phone-shaped, the poster's size); a Run card's world is `screens` of them long. */
export const WORLD = { w: 360, h: 640 } as const;
/** Where a placed thing may be: a screen before the start, `RUN_SCREENS_MAX` screens along, a screen above or below. */
export const POSITION = { xMin: -WORLD.w, xMax: WORLD.w * RUN_SCREENS_MAX, yMin: -WORLD.h, yMax: WORLD.h * 2 } as const;
/** The runtime's fixed tick (step 4): sixty a second, whatever the display does. */
export const TICK_HZ = 60;
export const TICK_MS = 1000 / TICK_HZ;

/** A deck's id (the same rule as a v1 game's: the converter keeps the id). */
export const DECK_ID_PATTERN = /^[a-z][a-z0-9-]{0,39}$/;
export const DECK_ID_RULE = 'an id is lower-case letters, digits and dashes, starting with a letter (up to 40)';
/** A local id (a thing, a card, a count, a path, a beat, a spawner, a page, a mode): short, stable while the creator edits. */
export const LOCAL_ID_PATTERN = /^[a-z][a-z0-9-]{0,23}$/;
export const LOCAL_ID_RULE = 'lower-case letters, digits and dashes, starting with a letter (up to 24)';
export const TITLE_MAX_CHARS = 60;
export const CREATOR_MAX_CHARS = 40;
export const NAME_MAX_CHARS = 24;
export const REMIX_CHAIN_MAX = 16;
export const BRICKS_MAX = 16;

// ---------------------------------------------------------------------------------------------
// Progression (v2.0 step 21, `e2progr`): the deck's progression stickers
// ---------------------------------------------------------------------------------------------
/**
 * The four progression stickers a deck may wear (`deck.progress`, plus the header's `daily`): the best run of a count kept on
 * the player's device and shown, every card a level (a run goes on from the level reached), things that come once a best or a
 * level is reached, and a new game every day (the day's seed, shared by everyone: step 19's `daily`).
 */
export const PROGRESS_STICKERS = ['best', 'levels', 'unlocks', 'daily'] as const;
export type ProgressSticker = (typeof PROGRESS_STICKERS)[number];
/** At most this many unlocks a deck. */
export const UNLOCKS_MAX = 8;
/** The bests an unlock may wait for in Studio's sheet (a deck may name any whole number from 1). */
export const UNLOCK_BESTS = [5, 10, 25, 50, 100, 250] as const;
/** The largest best an unlock may name. */
export const UNLOCK_BEST_MAX = 1_000_000;

// ---------------------------------------------------------------------------------------------
// Tiers and caps
// ---------------------------------------------------------------------------------------------
export const TIERS = ['free', 'studio'] as const;
export type Tier = (typeof TIERS)[number];
export const TIER_LABELS: Readonly<Record<Tier, string>> = { free: 'free', studio: 'the Studio tier' };
export const isTier = (value: unknown): value is Tier => typeof value === 'string' && (TIERS as readonly string[]).includes(value);

export interface Caps {
  /** Cards in a deck. */
  cards: number;
  /** Things a deck defines (its cast). */
  things: number;
  /** Things placed on one card (what is on screen; spawned copies count against it at run time). */
  onScreen: number;
  /** Moments (rule cards) on one card's timeline. */
  moments: number;
  /** Lights lit at once on one card. */
  lights: number;
  /** A drawing's side, in pixels (`@sap/shared` `DRAWING_MAX_SIDE_PX`). */
  drawingPx: number;
  /** A pack's files, in bytes. */
  packBytes: number;
  /** A game's files (its JSON, pack and own pictures), in bytes. */
  gameBytes: number;
  /** Own uploaded art (atlases) beyond drawings and photos. */
  uploads: boolean;
  /** Soft shadows under the lights (step 5). */
  softShadows: boolean;
}
export const PACK_MAX_BYTES = 1.5 * 1024 * 1024;
export const GAME_MAX_BYTES = 6 * 1024 * 1024;
export const DRAWING_MAX_PX = DRAWING_MAX_SIDE_PX;
/** The caps per tier (the boxes `e2scope` and `e2progr`): the Studio tier lifts cards and things, nothing else. */
export const CAPS: Readonly<Record<Tier, Caps>> = {
  free: { cards: 8, things: 60, onScreen: 60, moments: 12, lights: 8, drawingPx: DRAWING_MAX_PX, packBytes: PACK_MAX_BYTES, gameBytes: GAME_MAX_BYTES, uploads: false, softShadows: false },
  studio: { cards: 50, things: 200, onScreen: 60, moments: 12, lights: 8, drawingPx: DRAWING_MAX_PX, packBytes: PACK_MAX_BYTES, gameBytes: GAME_MAX_BYTES, uploads: true, softShadows: true },
};
/** The largest value any tier allows (what the schema's own bounds use; `validateDeck` applies the tier's). */
export const CAPS_MAX: Caps = CAPS.studio;

/**
 * A cap's breach in plain words: "at most 8 cards in a game, this one has 9 (the Studio tier allows 50)". `what`
 * is the plural noun phrase, `have` what the deck has; `lift` the Studio number when it differs.
 */
export function capMessage(what: string, max: number, have: number, lift?: number): string {
  const more = lift !== undefined && lift > max ? ` (${TIER_LABELS.studio} allows ${lift})` : '';
  return `at most ${max} ${what}, this one has ${have}${more}`;
}

/** The feed's order key of a deck that came from no Lite template: `deck-<kind of its first card>` (`deckTemplateKey` in `deck.ts`). */
export const DECK_ORDER_PREFIX = 'deck-';
