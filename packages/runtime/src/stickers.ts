import type { InputKind } from '@sap/shared';
import {
  BEAT_MISSES_DEFAULT as DECK_BEAT_MISSES_DEFAULT,
  BODY_KINDS,
  BOUNCE_WORDS,
  CAMERA_WORDS,
  CHAOS_WORDS,
  CONTROL_VERBS,
  COUNT_ROLES,
  DRIFT_WORDS,
  EFFECT_KINDS,
  FADE_WORDS,
  GAP_WORDS,
  GRAVITY_WORDS,
  LENGTH_WORDS,
  MOVE_KINDS,
  OTHER_FATES,
  PACE_WORDS,
  POWER_WORDS,
  REACH_WORDS,
  RHYTHM_WORDS,
  SIZE_UNITS,
  SPEED_WORDS,
  TIMER_WORDS,
  TRIGGER_KINDS,
  WEIGHT_WORDS,
  WINDOW_WORDS,
  WORLD,
  type ArtKind,
  type BodyKind,
  type BounceWord,
  type FaceWord,
  type PathPlay,
  type ShapeWord,
  type SpinWord,
  type ChaosWord,
  type ControlVerb,
  type CountRole,
  type DriftWord,
  type EffectKind,
  type FadeWord,
  type GapWord,
  type GravityWord,
  type LengthWord,
  type MoveKind,
  type OtherFate,
  type PaceWord,
  type PowerWord,
  type ReachWord,
  type RhythmWord,
  type SizeWord,
  type SpeedWord,
  type TimerWord,
  type TriggerKind,
  type WeightWord,
  type WindowWord,
  DIAL_RANGES,
} from '@sap/deck/vocabulary';
import { dialReadingsOf } from '@sap/deck';
import type { Card, Deck } from '@sap/deck';

/**
 * The sticker behaviours as numbers (v2.0 step 4, `e2runtm`): every word of `@sap/deck`'s vocabulary that
 * the runtime reads has a row here, and `stickers.test.ts` asserts the tables cover the lists exactly. The
 * README's behaviour table (`docs/engine-v2/README.md` "What the runtime of step 4 must implement") is the
 * contract; these are the numbers that make it play. World units: `WORLD` 360 by 640 per screen, seconds.
 */

// ---------------------------------------------------------------------------------------------
// Body: what physics does to a thing
// ---------------------------------------------------------------------------------------------
export interface BodyRule {
  /** Moved by forces and collisions (a static body only moves by its own Moves sticker). */
  dynamic: boolean;
  /** The gravity vector pulls it. */
  gravity: boolean;
  /** Takes part in collisions (a ghost overlaps everything; touch rules still see the overlap). */
  collides: boolean;
  /** Velocity kept after a landing (0 stops dead, 1 springs back the whole way). */
  restitution: number;
  /** Horizontal velocity kept per second on the ground (1 slides for ever). */
  friction: number;
  /** Linear damping per second in the air (floats drift to a stop). */
  drag: number;
  /** A round body that rolls (its angle follows its travel) or a thing that turns in place. */
  spin: 'none' | 'rolls' | 'turns';
}
export const BODY_RULES: Readonly<Record<BodyKind, BodyRule>> = {
  still: { dynamic: false, gravity: false, collides: true, restitution: 0, friction: 0, drag: 0, spin: 'none' },
  falls: { dynamic: true, gravity: true, collides: true, restitution: 0, friction: 0.02, drag: 1, spin: 'none' },
  floats: { dynamic: true, gravity: false, collides: true, restitution: 0.5, friction: 0.6, drag: 0.18, spin: 'none' },
  bounces: { dynamic: true, gravity: true, collides: true, restitution: 0.62, friction: 0.3, drag: 1, spin: 'none' },
  slides: { dynamic: true, gravity: true, collides: true, restitution: 0, friction: 0.9, drag: 1, spin: 'none' },
  spins: { dynamic: false, gravity: false, collides: true, restitution: 0, friction: 0, drag: 0, spin: 'turns' },
  rolls: { dynamic: true, gravity: true, collides: true, restitution: 0.08, friction: 0.97, drag: 1, spin: 'rolls' },
  ghost: { dynamic: false, gravity: false, collides: false, restitution: 0, friction: 0, drag: 0, spin: 'none' },
  // v2.0 step 10c: a snake is moved by its own tick (`sim.ts` `snakeTick`): no forces, no box contacts (its head and
  // body meet other snakes by circles; its touch rules still see its head's box).
  slithers: { dynamic: false, gravity: false, collides: false, restitution: 0, friction: 0, drag: 0, spin: 'none' },
};
/** The mass a weight word gives (a touch between two dynamic bodies shares the push by inverse mass). */
export const WEIGHT_MASS: Readonly<Record<WeightWord, number>> = { feather: 0.5, normal: 1, heavy: 2.5 };
/** How much lighter a thing's verbs feel per weight (a heavy hero jumps a little lower). */
export const WEIGHT_VERB: Readonly<Record<WeightWord, number>> = { feather: 1.12, normal: 1, heavy: 0.88 };
/** How fast a `spins` thing turns, radians a second. */
export const SPIN_RATE = 2.4;

// ---------------------------------------------------------------------------------------------
// Size and placement
// ---------------------------------------------------------------------------------------------
/** A ground tile: a `still` box of size `huge` is a strip two screens wide (the fixtures place one every 720) and this high. */
export const GROUND_W = WORLD.w * 2;
export const GROUND_H = 40;
export function sizeOf(size: SizeWord | undefined, body: BodyKind, shape: 'box' | 'ball' | undefined): { w: number; h: number } {
  const side = SIZE_UNITS[size ?? 'medium'];
  if (body === 'still' && size === 'huge' && shape !== 'ball') return { w: GROUND_W, h: GROUND_H };
  return { w: side, h: side };
}

// ---------------------------------------------------------------------------------------------
// Dials
// ---------------------------------------------------------------------------------------------
/** Gravity, units a second squared (downwards). */
export const GRAVITY: Readonly<Record<GravityWord, number>> = { none: 0, floaty: 620, normal: 1400, heavy: 2200 };
/** The Speed dial: a Run card's pace (units a second) and the clock of movers and spawners. */
export const SPEED_PACE: Readonly<Record<SpeedWord, number>> = { chill: 120, normal: 180, hectic: 260 };
/** The Bounce dial lifts every dynamic body's restitution by this much (a `bounces` body by half as much again). */
export const BOUNCE_LIFT: Readonly<Record<BounceWord, number>> = { none: 0, some: 0.05, bouncy: 0.18, rubber: 0.34 };
/** The Chaos dial: how far a spawner's rhythm and a wanderer's steps wobble (a fraction of the period). */
export const CHAOS_JITTER: Readonly<Record<ChaosWord, number>> = { calm: 0, some: 0.25, wild: 0.6 };
/** A `speed` effect: `faster` and `slower` scale the card's pace by these (stacking). */
export const SPEED_CHANGE = { faster: 1.25, slower: 0.8 } as const;

// v2.0 step 29 (`xovyv8y`): a dial's number for a card. A custom value beside the word ("Your own · 1.6x") is read from the
// deck's `DIAL_RANGES` scale, clamped to its cap by `dialReadingsOf`, and turned into the runtime's own unit here (1x is
// the `normal` row of the table above); a word alone reads its row exactly, so a deck of words plays as it always did.
type DialDeck = Pick<Deck, 'dials'>;
type DialCard = Pick<Card, 'dials'>;
/** The one unit of custom Bounce: 1.5x is `rubber`'s lift (the cap meets the last word). */
export const BOUNCE_UNIT = BOUNCE_LIFT.rubber / DIAL_RANGES.bounce.max;
/** Gravity, units a second squared: the custom multiple of `normal`, else the word's row. */
export function gravityOf(deck: DialDeck, card?: DialCard): number {
  const r = dialReadingsOf(deck, card).gravity;
  return r.custom !== null ? GRAVITY.normal * r.custom : (GRAVITY[r.word as GravityWord] ?? GRAVITY.normal);
}
/** The Speed dial's pace, units a second: the custom multiple of `normal`, else the word's row. */
export function paceOf(deck: DialDeck, card?: DialCard): number {
  const r = dialReadingsOf(deck, card).speed;
  return r.custom !== null ? SPEED_PACE.normal * r.custom : (SPEED_PACE[r.word as SpeedWord] ?? SPEED_PACE.normal);
}
/** The Bounce dial's lift of every body's restitution. */
export function bounceLiftOf(deck: DialDeck, card?: DialCard): number {
  const r = dialReadingsOf(deck, card).bounce;
  return r.custom !== null ? BOUNCE_UNIT * r.custom : (BOUNCE_LIFT[r.word as BounceWord] ?? 0);
}
/** The Chaos dial's jitter, a fraction of the period: 100% is `wild`. */
export function chaosOf(deck: DialDeck, card?: DialCard): number {
  const r = dialReadingsOf(deck, card).chaos;
  return r.custom !== null ? (CHAOS_JITTER.wild * r.custom) / DIAL_RANGES.chaos.max : (CHAOS_JITTER[r.word as ChaosWord] ?? 0);
}
/** The Time of day dial's hour (0 to 23) when a custom one is in play, else null (the word's sky). */
export function hourOf(deck: DialDeck, card?: DialCard): number | null {
  return dialReadingsOf(deck, card).timeOfDay.custom;
}
/** The Darkness dial's custom share (0 to 100) when one is in play, else null (the word's ambient, `DARKNESS_AMBIENT`). */
export function darknessPctOf(deck: DialDeck, card?: DialCard): number | null {
  return dialReadingsOf(deck, card).darkness.custom;
}
/** The light map's floor for a custom Darkness share: 0% is bright, 100% no light at all. */
export const ambientOfPct = (pct: number): number => 1 - Math.min(100, Math.max(0, pct)) / 100;

// ---------------------------------------------------------------------------------------------
// Moves
// ---------------------------------------------------------------------------------------------
export interface MoveRule {
  /** Driven by its path or the hero (kinematic): pushes dynamic bodies, is pushed by none. */
  kinematic: boolean;
  /** Needs the card's hero (nothing to follow: it idles). */
  needsHero: boolean;
  /** Needs a path. */
  needsPath: boolean;
}
export const MOVE_RULES: Readonly<Record<MoveKind, MoveRule>> = {
  none: { kinematic: false, needsHero: false, needsPath: false },
  patrols: { kinematic: true, needsHero: false, needsPath: true },
  follows: { kinematic: false, needsHero: true, needsPath: false },
  flees: { kinematic: false, needsHero: true, needsPath: false },
  wanders: { kinematic: false, needsHero: false, needsPath: false },
  'with-you': { kinematic: true, needsHero: true, needsPath: false },
  // v2.0 step 10c: roams toward food and away from snakes and walls (a snake turns to the heading; anything else walks it).
  forages: { kinematic: false, needsHero: false, needsPath: false },
  // v2.0 step 19: jumps again every time it lands (the moth hopping along the road of light).
  hops: { kinematic: false, needsHero: false, needsPath: false },
};
/**
 * v2.0 step 19: a `hops` thing's hop is this share of the jump verb's (its weight's share too) by its pace word: slow lower,
 * fast higher (the moth, feather and normal: 627 a second up, 140 units high and 0.9 s in the air at normal gravity).
 */
export const HOP_SHARE: Readonly<Record<PaceWord, number>> = { slow: 0.85, normal: 1, fast: 1.12 };
/** A mover's pace, units a second. */
export const PACE: Readonly<Record<PaceWord, number>> = { slow: 60, normal: 110, fast: 170 };
/** A wanderer picks a new heading this often (seconds), from the run's random stream. */
export const WANDER_SECONDS = 0.5;
/** `patrols` with `play: near` starts when the hero is within this many units. */
export const NEAR_UNITS = WORLD.w;

// ---------------------------------------------------------------------------------------------
// Control: a verb's impulse, per gesture
// ---------------------------------------------------------------------------------------------
export interface VerbRule {
  /** What the verb does to the thing (the table in HANDOFF.md "Decisions to keep"). */
  kind: 'jump' | 'float' | 'dash' | 'duck' | 'flap' | 'steer' | 'aim' | 'shoot' | 'grab' | 'flip' | 'drive' | 'shine';
  /** The impulse, units a second (a jump's and a flap's upward speed, a dash's and a steer's sideways speed, a shot's power). */
  speed: number;
  /** How long a timed verb lasts (a dash, a tapped duck), seconds; 0 for a moment or a held span. */
  seconds: number;
  /** Needs the ground under the thing (a jump); a floats body is never grounded and gets a lighter nudge instead. */
  grounded: boolean;
  /** The sound slot it plays. */
  sound: SoundSlot;
}
export const VERB_RULES: Readonly<Record<ControlVerb, VerbRule>> = {
  jump: { kind: 'jump', speed: 560, seconds: 0, grounded: true, sound: 'jump' },
  float: { kind: 'float', speed: 80, seconds: 0, grounded: false, sound: 'whoosh' },
  dash: { kind: 'dash', speed: 420, seconds: 0.2, grounded: false, sound: 'whoosh' },
  duck: { kind: 'duck', speed: 0, seconds: 0.35, grounded: false, sound: 'whoosh' },
  flap: { kind: 'flap', speed: 320, seconds: 0, grounded: false, sound: 'jump' },
  steer: { kind: 'steer', speed: 240, seconds: 0, grounded: false, sound: 'whoosh' },
  // v2.0 step 10b: the launch plays the pack's own sound (its jump), as the throttle does.
  aim: { kind: 'aim', speed: 4.5, seconds: 0, grounded: false, sound: 'jump' },
  shoot: { kind: 'shoot', speed: 520, seconds: 0, grounded: false, sound: 'launch' },
  grab: { kind: 'grab', speed: 0, seconds: 0, grounded: false, sound: 'grab' },
  flip: { kind: 'flip', speed: 0, seconds: 0, grounded: false, sound: 'flip' },
  // v2.0 step 10b: the car's top speed along the ground; a tap is a burst of the pedal this long.
  drive: { kind: 'drive', speed: 340, seconds: 0.3, grounded: false, sound: 'jump' },
  // v2.0 step 19: the thing's beams on while the finger is down; a tap is a flash this long.
  shine: { kind: 'shine', speed: 0, seconds: 0.3, grounded: false, sound: 'blip' },
};
/** A jump off a floats body (no ground to push from): a nudge of this fraction of the jump. */
export const FLOAT_JUMP = 0.45;
/** `float` while held: gravity is scaled by this and the fall capped at `VERB_RULES.float.speed`. */
export const FLOAT_GRAVITY = 0.25;
/** A jump pressed this soon after leaving the ground still counts (coyote time, seconds). */
export const COYOTE_SECONDS = 0.1;
/** A duck halves the thing's height. */
export const DUCK_SCALE = 0.5;
/** `steer` by a horizontal drag: the drag's total this far is a full steer. */
export const STEER_PX = 80;
/** `aim`: the pull is capped at this many units; the launch speed is the pull times the power's factor. */
export const AIM_PULL_MAX = 120;
export const POWER: Readonly<Record<PowerWord, number>> = { gentle: 3, normal: 4.5, mighty: 6 };
/** An Aim card's shot is over when its ball rests for this long, or after this many seconds in flight. */
export const SHOT_REST_SECONDS = 1.2;
export const SHOT_MAX_SECONDS = 6;

// ---------------------------------------------------------------------------------------------
// v2.0 step 10b: the car (a hero that drives, on `rolls` things joined to it by springs) and the slingshot
// ---------------------------------------------------------------------------------------------
/**
 * The car's pedals, units a second (squared): the gas pulls the car along the ground at `DRIVE_ACCEL` up to the drive
 * verb's speed (340, about 17 m/s); the brake slows it at `BRAKE_ACCEL`, then reverses up to `REVERSE_SPEED`. The pull is
 * the whole car's (it is shared by the wheels on the ground), so a hill as steep as asin(DRIVE_ACCEL / gravity) is the
 * steepest it climbs from a stop (about 46 degrees at normal gravity).
 */
export const DRIVE_ACCEL = 1000;
/** A thing that drives with no wheels: a hold steers it at this share of a steer, a tap shoves it at this share of the top speed. */
export const DRIVE_ALONE = 0.75;
/** The car's springs and wheel lines are solved this many times a tick (like the joint passes). */
export const CAR_PASSES = 4;
export const BRAKE_ACCEL = 1500;
export const REVERSE_SPEED = 130;
/** A wheel off the ground for less than this (seconds) still grips (the contact flickers on a bumpy line). */
export const GRIP_SECONDS = 0.05;
/** A free wheel's speed along the ground kept per tick (its rolling resistance): a car coasts a long way on the flat. */
export const ROLL_KEEP = 0.998;
/** Past the top speed (a long hill down) the car loses this share of the excess a tick on the ground: fast, never a blur. */
export const OVERSPEED_LOSS = 0.025;
/** In the air the pedals turn the car: the gas tips it forward (nose down), the brake back; radians a second squared, and the spin they stop adding at. */
export const TIP_ACCEL = 20;
export const TIP_SPIN_MAX = 6;
/** The car's body against its wheels: a spring along its own up axis (per unit of travel, a second squared) with its damping, and the travel either way before the stop. */
export const SUSPENSION_K = 520;
export const SUSPENSION_DAMP = 26;
export const SUSPENSION_TRAVEL = 10;
/** In the air a wheel's spring eases back to its rest by this share a tick (the car flies as one piece). */
export const AIR_SETTLE = 0.2;
/** The car body's turning weight: its mass times (this share of its size) squared; the wheels add theirs through the joints. */
export const CAR_INERTIA_SHARE = 0.32;
/** The car body meets the ground (its floor and roof) as a circle of this share of its size (radius): the wheels carry it. */
export const CAR_BODY_HIT = 0.2;
/** A car's wheel meets the ground at its tyre: a circle of this share of its size (radius; a pack's frame keeps a margin round the art). */
export const TYRE_SHARE = 0.44;
/** A followed hero's place on the screen (a `camera: follow` card): this far from the left, this far down; the camera's ease per tick. */
export const FOLLOW_LEAD = 110;
export const FOLLOW_DOWN = 0.52;
export const FOLLOW_EASE = 0.12;
/** A thing that `breaks` breaks when a contact closes faster than this (units a second) for its weight. */
export const BREAK_SPEED: Readonly<Record<WeightWord, number>> = { feather: 170, normal: 320, heavy: 560 };
/** A rope of the level (neither end a thing with controls) is cut by a thing crossing it faster than this. */
export const CUT_SPEED = 200;
/** A shot in a sling is held back this share of the pull (the band stretches, the shot stays in view; the launch takes the whole pull). */
export const SLING_HOLD = 0.55;
/**
 * v2.0 step 10b → 10c: a press becomes a held `drive` this soon (ms), not after the input rule's 350: a pedal answers at
 * once. Nothing fires on the press itself (a tap still counts on release) and a touch that moves vertically within the
 * window is still the feed's. The player passes the shortest hold start of the deck's hold controls to the input layer.
 */
// (v2.0 step 19: a held `shine` too: the beam answers a press as the pedal does.)
export const HOLD_START_MS: Readonly<Partial<Record<ControlVerb, number>>> = { drive: 130, shine: 130 };

// ---------------------------------------------------------------------------------------------
// v2.0 step 19: Glow Road (the beam that shines, the battery, light-ups that fade, a spawner's drift, the beam's trail)
// ---------------------------------------------------------------------------------------------
/** A `battery` count drains this much a second while something shines (100 is eight seconds of beam). */
export const BATTERY_DRAIN = 12.5;
/** A light-up with a `fade` stays lit this long after the light leaves it, its light dimming to nothing. */
export const FADE_SECONDS: Readonly<Record<FadeWord, number>> = { quick: 0.7, slow: 1.5 };
/** A drifting spawner's step (at most, either way, from the run's stream) and the band round its `at` it stays in, units. */
export const DRIFT_STEP: Readonly<Record<DriftWord, number>> = { gentle: 22, steep: 40 };
export const DRIFT_BAND: Readonly<Record<DriftWord, number>> = { gentle: 80, steep: 130 };
/** The beam's trail: where its aim was, a point every `BEAM_TRAIL_EVERY` ticks while it shines, kept `BEAM_TRAIL_TICKS` (display only, never hashed). */
export const BEAM_TRAIL_EVERY = 2;
export const BEAM_TRAIL_TICKS = 150;

// ---------------------------------------------------------------------------------------------
// v2.0 step 10c: the snake arena (a `slithers` body, the `forages` move, an Arena card that follows the hero)
// ---------------------------------------------------------------------------------------------
/** A snake moves at this share of the Speed dial's pace (normal: 135 a second), a forager at `FORAGE_PACE` of that. */
export const SLITHER_SPEED_SHARE = 0.75;
export const FORAGE_PACE: Readonly<Record<PaceWord, number>> = { slow: 0.8, normal: 0.92, fast: 1.05 };
/** A held boost (the `dash` verb on a snake): this many times the speed; it sheds one length a `SHED_SECONDS` (a pellet at the tail), never below the count's start. */
export const BOOST = 1.8;
export const SHED_SECONDS = 0.25;
/** Turning, radians a second: the hero's at a full steer (a drag of `STEER_PX` sideways), a forager's at most. */
export const SLITHER_TURN = 4.2;
export const FORAGE_TURN = 3.2;
/** The body: a segment every this share of the head's size along the path, drawn and met at `SEGMENT_SHARE` of the head; the head meets them by a circle of `HEAD_HIT` of its size. */
export const SEGMENT_SPACING = 0.3;
export const SEGMENT_SHARE = 0.72;
export const HEAD_HIT = 0.36;
/** A snake with no count carries this many segments; none carries more than `SNAKE_LENGTH_MAX`. */
export const SNAKE_LENGTH_DEFAULT = 8;
export const SNAKE_LENGTH_MAX = 160;
/** The light trail: this many more points of the path behind the tail (a fading streak); a lit snake's glows: at its head, the middle of its body and the trail, `TRAIL_GLOWS` in all, each `TRAIL_FADE` of the one before. */
export const TRAIL_POINTS = 12;
export const TRAIL_GLOWS = 3;
export const TRAIL_FADE = 0.75;
/** A broken snake leaves a copy of its `drops` thing along every this many of its segments. */
export const DROP_EVERY = 2;
/** A forager: what it sees (food within this), how far ahead it looks for danger, the room it keeps from bodies, and from the arena's edge. */
export const FORAGE_SIGHT = 240;
export const FORAGE_LOOK = 64;
export const FORAGE_ROOM = 40;
export const WALL_ROOM = 70;
/** A forager that turns away from danger keeps turning that way this long (seconds): it never swings back into it. */
export const DODGE_SECONDS = 0.3;
/** A spawned copy on a followed arena comes in out of view and at least this far from every snake's head. */
export const SPAWN_CLEAR = 140;

// ---------------------------------------------------------------------------------------------
// Touch, counts, spawners, joints, timers
// ---------------------------------------------------------------------------------------------
/** The other thing's fate after a touch; `returns` after `RETURN_SECONDS` (`@sap/deck`). */
export const FATE_RULES: Readonly<Record<OtherFate, { removes: boolean; back: boolean; follows: boolean }>> = {
  vanishes: { removes: true, back: false, follows: false },
  stays: { removes: false, back: false, follows: false },
  returns: { removes: true, back: true, follows: false },
  follows: { removes: false, back: false, follows: true },
};
export const ROLE_RULES: Readonly<Record<CountRole, { score: boolean; losesAtZero: boolean; countsDown: boolean; shown: boolean }>> = {
  score: { score: true, losesAtZero: false, countsDown: false, shown: true },
  lives: { score: false, losesAtZero: true, countsDown: false, shown: true },
  timer: { score: false, losesAtZero: true, countsDown: true, shown: true },
  own: { score: false, losesAtZero: false, countsDown: false, shown: false },
  // v2.0 step 10: filled by the card's clock (the percent of its survive goal or limit); the bar at the top.
  progress: { score: false, losesAtZero: false, countsDown: false, shown: true },
  // v2.0 step 10b: how far the hero got (metres); the score when there is no score count.
  distance: { score: false, losesAtZero: false, countsDown: false, shown: true },
  // v2.0 step 19: drains while something shines (`BATTERY_DRAIN`); at 0 the beam goes out (not a loss); the gauge at the top.
  battery: { score: false, losesAtZero: false, countsDown: false, shown: true },
};
/** A rhythm word's period, seconds between copies. */
export const RHYTHM_SECONDS: Readonly<Record<RhythmWord, number>> = { rarely: 4, 'now-and-then': 2, often: 1, nonstop: 0.4 };
/**
 * v2.0 step 10: a pair spawner's gap in the hero's heights (the one-tap flyer: "a gap the width of about 3 heroes"),
 * and the band its centre is drawn from (fractions of the world's height: the gap never hugs the top or the ground).
 */
export const GAP_HEROES: Readonly<Record<GapWord, number>> = { tight: 2.5, normal: 3, wide: 3.75 };
export const GAP_BAND = { top: 0.23, bottom: 0.7 } as const;
/** v2.0 step 10: a `retry` card's crash, seconds, before the card starts again (the rhythm runner's restart in under a second). */
export const RETRY_SECONDS = 0.5;
/** A joint's length word, units; absent, the placed distance. */
export const JOINT_LENGTH: Readonly<Record<LengthWord, number>> = { short: 80, normal: 140, long: 220 };
/** A spring's pull per unit of stretch (an acceleration a second squared) and its damping: soft enough to see it bounce. */
export const SPRING_K = 48;
export const SPRING_DAMP = 3;
/** An Ask card's clock per question, seconds (0: none). */
export const TIMER_SECONDS: Readonly<Record<TimerWord, number>> = { none: 0, calm: 12, quick: 6 };
/** A Beat card's window, seconds either side of a tap. */
export const WINDOW_SECONDS: Readonly<Record<WindowWord, number>> = { forgiving: 0.18, normal: 0.12, strict: 0.07 };
/** (The deck's `BEAT_MISSES_DEFAULT`: what the v2.0 step 12 reading and validation say a Beat card is lost at.) */
export const BEAT_MISSES_DEFAULT = DECK_BEAT_MISSES_DEFAULT;
/** A light's reach, units: a glow's radius, a beam's length over `BEAM_LENGTH` (`light.ts`); the ranking drops the dimmest beyond eight. */
export const REACH_UNITS: Readonly<Record<ReachWord, number>> = { near: 60, mid: 120, far: 220 };

// ---------------------------------------------------------------------------------------------
// Juice (built in, not data)
// ---------------------------------------------------------------------------------------------
export const SQUASH_SECONDS = 0.16;
export const HIT_STOP_SECONDS = 0.12;
export const OUCH_SAFE_SECONDS = 1;
export const OUCH_KNOCK = 240;
export const SHAKE_SECONDS = 0.45;
export const SAY_SECONDS = 2.5;
export const PARTICLES_PER_BURST = 8;
export const PARTICLE_SECONDS = 0.5;
export const SLOWMO_SCALE = 0.4;

/** The sound slots the runtime fills (the pack's six sounds, step 7, will map onto them; until then a synth). */
export const SOUND_SLOTS = ['jump', 'whoosh', 'launch', 'grab', 'flip', 'pickup', 'hurt', 'boing', 'pop', 'blip', 'win', 'lose', 'over', 'tick'] as const;
export type SoundSlot = (typeof SOUND_SLOTS)[number];

// ---------------------------------------------------------------------------------------------
// What runs now and what a later step finishes
// ---------------------------------------------------------------------------------------------
export type Status = 'runs' | `deferred:${string}`;
/** Every effect kind: how it runs in step 4, or the step that finishes it (the README lists the same). */
export const EFFECT_STATUS: Readonly<Record<EffectKind, Status>> = {
  count: 'runs',
  ouch: 'runs',
  bounce: 'runs',
  carry: 'runs',
  open: 'runs',
  say: 'runs',
  go: 'runs',
  win: 'runs',
  lose: 'runs',
  // `solid` without `while` runs; `while lit | dark` reads the light model (a switch, or since step 5 a glow or beam that falls on a light-up); step 19 (Glow Road) builds on it.
  solid: 'runs',
  // The light model (lit flags, the `light` event) runs; step 5 draws it (`lightpass.ts`) and keeps the switch for copies made later.
  light: 'runs',
  speed: 'runs',
  sky: 'runs',
  // The music word is kept and announced (`sap:event music`); the pack's loops come with step 7.
  music: 'runs',
  slowmo: 'runs',
  spawn: 'runs',
  spawner: 'runs',
  mode: 'runs',
  // v2.0 step 10: the card's Darkness dial for the rest of the visit (the light pass reads it every frame).
  darkness: 'runs',
};
export const TRIGGER_STATUS: Readonly<Record<TriggerKind, Status>> = {
  start: 'runs',
  time: 'runs',
  count: 'runs',
  touch: 'runs',
  // Fires from the light model's `light` events: a `light` effect, or (step 5) a light-up lit or put out by a glow or a beam (the finger's).
  light: 'runs',
  // Progression (step 21): the runtime has no record of a player's best; the trigger never fires until then.
  best: 'runs',
  // v2.0 step 10b: a copy of a thing that `breaks` was hit harder than its weight takes.
  break: 'runs',
  // v2.0 step 12: the player's misses on the card reach the number (a Beat card's notes and stray taps, an Ask card's wrong answers).
  miss: 'runs',
};

// ---------------------------------------------------------------------------------------------
// v2.0 step 11: the trays' value words and stickers, each with the runtime's behaviour (the table test pairs them with
// `@sap/deck/trays` `TRAY_WORDS` and `TRAY_STICKERS`: every word a creator can pick has a row here and a feel word there)
// ---------------------------------------------------------------------------------------------
/** Where a picture comes from, as the player draws it: the pack's atlas frame, a checked picture, the device's, a file. */
export const ART_RULES: Readonly<Record<ArtKind, { drawn: 'atlas' | 'picture' }>> = { pack: { drawn: 'atlas' }, screened: { drawn: 'picture' }, local: { drawn: 'picture' }, url: { drawn: 'picture' } };
/** A body's shape: a ball is round (it meets traced ground as a circle and, when it falls, rolls on); a box slides to a stop. */
export const SHAPE_RULES: Readonly<Record<ShapeWord, { round: boolean }>> = { box: { round: false }, ball: { round: true } };
/** A picture's turn on the display (`look.spin`): `air` makes this many full turns over these seconds in the air (render.ts). */
export const SPIN_RULES: Readonly<Record<SpinWord, { turns: number; seconds: number }>> = { air: { turns: 1, seconds: 0.55 } };
/** When a patrol plays its path: `loops` again and again, or once (`waits` until the hero is within `NEAR_UNITS`). */
export const PLAY_RULES: Readonly<Record<PathPlay, { loops: boolean; waits: boolean }>> = { repeat: { loops: true, waits: false }, once: { loops: false, waits: false }, near: { loops: false, waits: true } };
/** The face of the other thing a touch rule counts on, from where the two were at the tick's start (`sim.ts` `faceOf`, `FACE_SLOP`). */
export const FACE_RULES: Readonly<Record<FaceWord, { self: 'above' | 'beside' | 'below' }>> = { top: { self: 'above' }, side: { self: 'beside' }, bottom: { self: 'below' } };
/**
 * The input rule's gestures as the input layer turns a finger into them (`input.ts`, a copy of the v1 engine's): a tap on
 * release, a hold once still for `HOLD_MS` 350 (a pedal's or a shine's after `HOLD_START_MS`), a drag past `DRAG_PX` 12
 * sideways, a tilt from the device. Never a vertical swipe or drag: that is the feed's.
 */
export const GESTURE_RULES: Readonly<Record<InputKind, { fires: 'on release' | 'held still' | 'moved sideways' | 'device tilt' }>> = { tap: { fires: 'on release' }, hold: { fires: 'held still' }, hdrag: { fires: 'moved sideways' }, tilt: { fires: 'device tilt' } };
/** The stickers that are a switch or a reference, and the runtime's number for each. */
export const STICKER_RULES = {
  look: { flip: { mirrors: true }, segment: { spacing: SEGMENT_SPACING, share: SEGMENT_SHARE }, lit: { fade: FADE_SECONDS.quick } },
  body: { breaks: BREAK_SPEED, drops: { every: DROP_EVERY }, outline: { solid: 'by its line' } },
  moves: { path: { near: NEAR_UNITS } },
  control: {},
  touch: { with: { overlap: 'boxes' } },
  counts: {},
} as const;
/** Every tray's lists and the runtime's table for each (the step 11 table test walks `@sap/deck/trays` `TRAY_WORDS` through it). */
export const TRAY_RULES = {
  look: { art: ART_RULES, size: SIZE_UNITS, spin: SPIN_RULES },
  body: { is: BODY_RULES, weight: WEIGHT_MASS, shape: SHAPE_RULES },
  moves: { does: MOVE_RULES, play: PLAY_RULES, pace: PACE },
  control: { on: GESTURE_RULES, does: VERB_RULES },
  touch: { then: EFFECT_STATUS, other: FATE_RULES, face: FACE_RULES },
  counts: { role: ROLE_RULES },
} as const;

/** The lists the tables must cover (the table test reads them). */
export const COVERED = {
  bodies: BODY_KINDS,
  weights: WEIGHT_WORDS,
  moves: MOVE_KINDS,
  paces: PACE_WORDS,
  verbs: CONTROL_VERBS,
  fates: OTHER_FATES,
  roles: COUNT_ROLES,
  effects: EFFECT_KINDS,
  triggers: TRIGGER_KINDS,
  gravity: GRAVITY_WORDS,
  speed: SPEED_WORDS,
  bounce: BOUNCE_WORDS,
  chaos: CHAOS_WORDS,
  rhythms: RHYTHM_WORDS,
  gaps: GAP_WORDS,
  lengths: LENGTH_WORDS,
  powers: POWER_WORDS,
  timers: TIMER_WORDS,
  windows: WINDOW_WORDS,
  reaches: REACH_WORDS,
  cameras: CAMERA_WORDS,
  breaks: WEIGHT_WORDS,
  fades: FADE_WORDS,
  drifts: DRIFT_WORDS,
} as const;
