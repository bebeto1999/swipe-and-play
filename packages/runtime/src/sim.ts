import type { Card, Count, Deck, Effect, Light, Look, Moment, Path, Thing } from '@sap/deck';
import { bestCountsOf, dialsOf, keptCountOf, nextCardOf } from '@sap/deck';
import { bounceLiftOf, chaosOf, darknessPctOf, gravityOf, hourOf, paceOf } from './stickers';
import { lockedThings, unlockMet, type RunEnd, type RunProgress } from './progress';
import { aimPoint, shapeOf, shinesOn, type LightShape, type LightSource } from './light';
import { collide, integrate, solidNow, solveJoints, touches, type Gravity, type JointLink } from './physics';
import { Random, fnv, hex, seedOf } from './random';
import {
  AIM_PULL_MAX,
  BEAT_MISSES_DEFAULT,
  BODY_RULES,
  BRAKE_ACCEL,
  BREAK_SPEED,
  CAR_BODY_HIT,
  CAR_INERTIA_SHARE,
  CAR_PASSES,
  CUT_SPEED,
  DRIVE_ACCEL,
  DRIVE_ALONE,
  FOLLOW_DOWN,
  FOLLOW_EASE,
  FOLLOW_LEAD,
  GRIP_SECONDS,
  REVERSE_SPEED,
  ROLL_KEEP,
  OVERSPEED_LOSS,
  SUSPENSION_DAMP,
  SUSPENSION_K,
  SUSPENSION_TRAVEL,
  TIP_ACCEL,
  TIP_SPIN_MAX,
  TYRE_SHARE,
  AIR_SETTLE,
  COYOTE_SECONDS,
  DUCK_SCALE,
  FATE_RULES,
  FLOAT_GRAVITY,
  FLOAT_JUMP,
  GAP_BAND,
  GROUND_H,
  GAP_HEROES,
  GRAVITY,
  HIT_STOP_SECONDS,
  JOINT_LENGTH,
  MOVE_RULES,
  NEAR_UNITS,
  OUCH_KNOCK,
  OUCH_SAFE_SECONDS,
  PACE,
  PARTICLES_PER_BURST,
  PARTICLE_SECONDS,
  POWER,
  REACH_UNITS,
  RETRY_SECONDS,
  RHYTHM_SECONDS,
  ROLE_RULES,
  SAY_SECONDS,
  SHAKE_SECONDS,
  SHOT_MAX_SECONDS,
  SHOT_REST_SECONDS,
  SLING_HOLD,
  SLOWMO_SCALE,
  SPEED_CHANGE,
  SPIN_RATE,
  SQUASH_SECONDS,
  STEER_PX,
  TIMER_SECONDS,
  VERB_RULES,
  WANDER_SECONDS,
  WEIGHT_MASS,
  WEIGHT_VERB,
  WINDOW_SECONDS,
  BOOST,
  DODGE_SECONDS,
  DROP_EVERY,
  FORAGE_LOOK,
  FORAGE_PACE,
  FORAGE_ROOM,
  FORAGE_SIGHT,
  FORAGE_TURN,
  HEAD_HIT,
  SEGMENT_SHARE,
  SEGMENT_SPACING,
  SHED_SECONDS,
  SLITHER_SPEED_SHARE,
  SLITHER_TURN,
  SNAKE_LENGTH_DEFAULT,
  SNAKE_LENGTH_MAX,
  SPAWN_CLEAR,
  TRAIL_FADE,
  TRAIL_GLOWS,
  TRAIL_POINTS,
  WALL_ROOM,
  BATTERY_DRAIN,
  BEAM_TRAIL_EVERY,
  BEAM_TRAIL_TICKS,
  DRIFT_BAND,
  DRIFT_STEP,
  FADE_SECONDS,
  HOP_SHARE,
  PLAY_RULES,
  SHAPE_RULES,
  sizeOf,
  type SoundSlot,
} from './stickers';
import type { BeatNote, Body, HudCount, MoveState, OverlayBox, Particle, Segment, SimEvent, SimInput, Snapshot } from './types';
import { CAPS, RETURN_SECONDS, TICK_HZ, WORLD, type CardKind, type DarknessWord, type HitBox, type LightKind, type Scroll, type TimeOfDayWord } from './words';
import { UNITS_PER_METRE, type DriftWord, type FaceWord, type GapWord } from '@sap/deck/vocabulary';

/**
 * The simulation (v2.0 step 4, `e2runtm`): a deck played at fixed ticks. One instance is one run: the card
 * stack in order, one count store, one seeded random stream, the live bodies of the current card, its
 * spawners, joints, lights (the model: lit states, the eight counted, Glow Road's shine; `lightpass.ts` draws them) and moments. `step()` is one tick of
 * `1 / TICK_HZ` seconds; inputs queue through `input()` and are applied at the start of the next tick, in
 * WORLD units; nothing reads a clock. `hash()` is the state of the run after a tick, and the replay harness
 * proves the same deck, seed and input log give the same hash every tick. The display reads `snapshot()`.
 */
export const TICK_S = 1 / TICK_HZ;
/** The world's one-screen height a card's bodies fall out of. */
const BELOW = WORLD.h;
/** v2.0 step 10: a laid copy comes in this far past the screen's edge (out of view: it never pops in). */
const LAY_MARGIN = 40;
/** Pseudo-things the card kinds make (an Ask card's platforms): never a deck thing, never a touch rule's pair. */
export const ANSWER_THING = '#answer';
/** How long an Ask card shows the right answer before the next question, and a Tell ending before the card ends. */
const REVEAL_SECONDS = 1.2;
const ENDING_SECONDS = 2.5;
const DRESS_SECONDS = 0.8;
/** v2.0 step 10b: a card with rows ends this soon after its confirm pill. */
const DRESS_CONFIRM_SECONDS = 0.3;
/** v2.0 step 10b: a card with rows: where the rows start, a row's heading, chip and whole height, the side margin and the gap between chips. */
export const DRESS_TOP = 286;
const DRESS_HEADING = 18;
const DRESS_CHIP = 62;
const DRESS_ROW = DRESS_HEADING + DRESS_CHIP + 12;
const DRESS_SIDE = 16;
const DRESS_GAP = 8;
/** A Beat card's notes approach the hit line for this long (the display's lead). */
export const BEAT_LEAD_SECONDS = 2;
export const BEAT_LINE_Y = 520;
/** A patrol's pace word scales its path's clock. */
const PATH_PACE = { slow: 0.7, normal: 1, fast: 1.4 } as const;

export interface SimOptions {
  /** The seed to run with (absent: `seedOf(deck, day)`). */
  seed?: number;
  /** The UTC day for a `daily` deck (`utcDay(new Date())` read once by the player; absent: the deck's seed). */
  day?: string;
  /**
   * v2.0 step 21: the player's progress the run starts from (the bests before it, the furthest level reached, the level it
   * starts on); absent: none (a preview, a test, every replay before step 21), and the run plays exactly as before.
   */
  progress?: RunProgress;
}

export type SimState = 'ready' | 'playing' | 'over';

interface SpawnerState {
  id: string;
  thing: string;
  from: 'right' | 'left' | 'top' | 'bottom' | 'anywhere' | 'here';
  at: { x: number; y: number } | null;
  period: number;
  beat: Array<{ t: number; hold: number }> | null;
  beatAt: number;
  beatT: number;
  cap: number;
  on: boolean;
  next: number;
  /** v2.0 step 10: a pair spawner's gap word and the gate in it. */
  gap: GapWord | null;
  gate: string | null;
  /**
   * v2.0 step 10: a beat spawner from the side ahead of a sideways Run card LAYS its copies on the hero's track
   * (`layTick`): the beat's start in card seconds, a row's copies laid so far, and the beat's cycle (its whole length,
   * every lane's last tap, plus one mean step: the beat starts again as the card did, its lead-in kept).
   */
  lay: boolean;
  beatBase: number;
  rowAt: number;
  cycle: number;
  /** v2.0 step 19: a drifting spawner's word and the height its last copy came at (null before the first). */
  drift: DriftWord | null;
  driftY: number | null;
}

interface LightState extends LightSource {
  kind: LightKind;
  /** The light's switch: its card's `lit` (absent: on), then `light` effects. */
  lit: boolean;
  /** A light-up lit by a glow or a beam that falls on it (step 5, Glow Road's seam): lit while it is shone on, whatever its switch. */
  shone: boolean;
  /** Beyond the eighth brightest: kept in the model, never counted as lit. */
  dropped: boolean;
  /** v2.0 step 10c: a glow on a snake: drawn as its light trail (`trailLights`), ranked apart from the others. */
  trail: boolean;
  /** v2.0 step 19: a light-up's fade (seconds it stays lit after its light goes; 0: none) and the seconds of it left. */
  fade: number;
  fadeLeft: number;
}

interface Return {
  thing: string;
  x: number;
  y: number;
  put: number;
  lap: number;
  at: number;
}

interface AimState {
  shots: number;
  loaded: number | null;
  pull: { x0: number; y0: number; x: number; y: number } | null;
  flight: { since: number; rest: number } | null;
  power: number;
}
interface AskState {
  index: number;
  rights: number;
  timeLeft: number | null;
  reveal: { answer: number; right: boolean; left: number } | null;
  platforms: number[];
  style: 'tap' | 'jump';
  pass: number;
  timer: number;
}
interface TellState {
  page: string;
  endingLeft: number | null;
}
interface DressState {
  picked: number | null;
  left: number;
  /** v2.0 step 10b: a card with rows: each row (its thing, heading and options), the pick in each, and the confirm tap. */
  rows: Array<{ thing: string; label: string | null; options: ReadonlyArray<{ label: string; look: Look }> }> | null;
  picks: number[];
  confirmed: boolean;
}
/** v2.0 step 10b: a car's wheel: its body, its mount along the car body's own axis (`ax`), its spring's rest (`s0`, down that axis) and its radius. */
interface CarWheel {
  body: Body;
  ax: number;
  s0: number;
  r: number;
}
/**
 * v2.0 step 10b: a car: the hero that drives (its body turns: `angle` and `omega`, a turning weight of its own) and the
 * `rolls` things its springs join to it, each on its own line through the body; the pedal held now (1 the gas, -1 the
 * brake, 0 none) and a tapped burst's seconds and side.
 */
interface CarState {
  chassis: Body;
  wheels: CarWheel[];
  omega: number;
  inertia: number;
  pedal: -1 | 0 | 1;
  pulse: number;
  pulseSide: -1 | 1;
}
interface BeatState {
  notes: BeatNote[];
  misses: number;
  missesMax: number;
  lanes: number;
  window: number;
}
interface RunState {
  axis: 'x' | 'y';
  dir: 1 | -1;
  lapLength: number;
  lap: number;
}

export class Sim {
  readonly deck: Deck;
  readonly seed: number;
  tick = 0;
  state: SimState = 'ready';
  won = false;
  readonly rng: Random;
  /** The run's one count store, in the deck's order. */
  readonly counts = new Map<string, number>();
  readonly countDefs: ReadonlyArray<Count>;
  private readonly things = new Map<string, Thing>();
  private readonly paths = new Map<string, Path>();
  /** A Dress card's picks: the look a thing wears for the rest of the run. */
  private readonly looks = new Map<string, Look>();
  /** `mode` effects: the mode each thing wears now. */
  private readonly modes = new Map<string, string>();
  private readonly firedRun = new Set<string>();
  private readonly firedVisit = new Set<string>();
  private readonly countWatch = new Map<string, number>();
  readonly outbox: SimEvent[] = [];
  private readonly inputs: SimInput[] = [];

  // v2.0 step 21: the progress the run started from, the kept bests, the things still waiting for an unlock, and what this
  // run reached (each kept count's highest value, the furthest card entered).
  private readonly progress: RunProgress | undefined;
  private readonly bests = new Map<string, number>();
  private readonly locked: ReadonlySet<string>;
  private readonly bestIds: ReadonlySet<string>;
  private readonly peaks = new Map<string, number>();
  private furthestRun = 0;

  // The card.
  cardIndex = 0;
  card: Card;
  cardTime = 0;
  private visit = 0;
  private gravity: Gravity = { x: 0, y: GRAVITY.normal };
  private pace = 1;
  private sky: TimeOfDayWord = 'day';
  /** v2.0 step 29: the Time of day dial's custom hour when one is in play (the renderer blends the sky), else null. */
  private hour: number | null = null;
  private music = 'calm';
  private slowmoLeft = 0;
  private hitStop = 0;
  private shake = 0;
  private say: { line: string; left: number } | null = null;
  private timerFraction = 0;
  readonly bodies: Body[] = [];
  private nextId = 1;
  private readonly particles: Particle[] = [];
  private readonly touching = new Set<string>();
  private joints: JointLink[] = [];
  /** v2.0 step 10b: `car`: a car's spring (its solver's, not the joint passes'); `cut`: a rope of the level a hit cut (never tied again on this visit). */
  private jointDefs: Array<{ kind: 'rope' | 'pin' | 'spring'; a: string; b: string; length: number; car?: boolean; cut?: boolean }> = [];
  private outlines: Array<{ owner: Body; segments: Segment[] }> = [];
  private spawners: SpawnerState[] = [];
  private lights: LightState[] = [];
  /** Step 5: a thing's light switch as `light` effects left it on this card, for the copies made after (spawned, returned, the next lap). */
  private readonly switched = new Map<string, boolean>();
  /** Step 5: the card has a light-up and a glow or beam that can light it (the per-tick shine test runs only then). */
  private shines = false;
  /** Step 5: the finger's last spot in stage units, from the input log (a beam's `finger` aim): deterministic, never a pointer read. */
  private finger: { x: number; y: number; down: boolean } | null = null;
  private returns: Return[] = [];
  private camera = { x: 0, y: 0 };
  private held = new Set<string>();
  private aim: AimState | null = null;
  private ask: AskState | null = null;
  private tell: TellState | null = null;
  private dress: DressState | null = null;
  private beat: BeatState | null = null;
  private run: RunState | null = null;
  /**
   * v2.0 step 10: the card waits for the first tap (`begin: tap`); a `retry` card's crash left (seconds); the attempt
   * (1 first); the Darkness dial now (a `darkness` effect moves it); the counts as the card began (a retry restores them).
   */
  private waiting = false;
  private retryLeft = 0;
  attempt = 1;
  private darknessNow: DarknessWord = 'none';
  /** v2.0 step 29: the Darkness dial's custom share (0 to 100) while one is in play; a `darkness` effect's word ends it. */
  private darkPct: number | null = null;
  private cardStartCounts = new Map<string, number>();
  /** v2.0 step 12: the player's misses on this visit of the card (a Beat card's notes and stray taps, an Ask card's wrong answers): the `miss` trigger. */
  private missesNow = 0;
  /**
   * v2.0 step 10b: the card's car; a `camera: follow` Run card (and whether the camera is to snap to the hero); the
   * hero's start (a `distance` count's zero); an Aim card's sling (the thing a spring ties the shot to).
   */
  private car: CarState | null = null;
  private follows = false;
  private cameraSnap = false;
  private distanceFrom = 0;
  /** v2.0 step 13: the metres a distance count has been given on this card (it adds them on; a count effect adds to it too). */
  private distanceCredit = 0;
  private sling: Body | null = null;
  /**
   * v2.0 step 10c: a followed Arena card's size (null on any other card); whether the card has a snake (the snake ticks
   * run only then); each thing's food (the things its touch rules count up from: a forager turns toward them); each
   * snake's head path (x, y pairs, oldest first: its body is laid along it).
   */
  private arena: { w: number; h: number } | null = null;
  private snakes = false;
  private readonly food = new Map<string, Set<string>>();
  private readonly heads = new Map<number, number[]>();
  /**
   * v2.0 step 19 (Glow Road): the things a `solid while` touch rule names (solid only while lit, or dark, from the moment
   * they exist: the rule is a standing one), the things that shine (a `shine` control), the battery's drain short of a
   * whole unit, the beam's trail (where its aim was, a point every `BEAM_TRAIL_EVERY` ticks: display only, never hashed)
   * and the thing the hero last hopped off.
   */
  private readonly solidBy = new Map<string, 'lit' | 'dark'>();
  private readonly shiners = new Set<string>();
  private batteryFraction = 0;
  private beamTrail: Array<{ x: number; y: number; tick: number }> = [];
  private landedOn = '';
  /** What the run did, for `inspect()` and the e2e: verbs, launches, landings, cards. */
  private readonly tally = { jumps: 0, launches: 0, verbs: 0, touches: 0, spawned: 0, moments: 0, cards: 0, ouches: 0, breaks: 0, cuts: 0, hops: 0, refills: 0 };

  constructor(deck: Deck, options: SimOptions = {}) {
    this.deck = deck;
    this.seed = options.seed ?? seedOf(deck, options.day);
    this.rng = new Random(this.seed);
    this.countDefs = deck.counts ?? [];
    this.progress = options.progress;
    for (const [id, n] of Object.entries(options.progress?.bests ?? {})) this.bests.set(id, n);
    // (A run without progress, a preview and Studio's world, holds everything: only a run of play waits for its unlocks.)
    this.locked = options.progress ? lockedThings(deck, options.progress) : new Set();
    this.bestIds = new Set(bestCountsOf(deck));
    for (const t of deck.things) this.things.set(t.id, t);
    for (const p of deck.paths ?? []) this.paths.set(p.id, p);
    // v2.0 step 10c: a thing's food: the things a touch rule of its own counts up from (a forager turns toward them).
    for (const t of deck.things) {
      const eats = new Set((t.touch ?? []).filter((r) => r.then.do === 'count' && r.then.by > 0).map((r) => r.with));
      if (eats.size) this.food.set(t.id, eats);
    }
    // v2.0 step 19: a `solid while lit | dark` touch rule is a standing rule on the other thing; the things that shine.
    for (const t of deck.things) {
      for (const r of t.touch ?? []) if (r.then.do === 'solid' && r.then.while) this.solidBy.set(r.with, r.then.while);
      if (t.control?.some((c) => c.does === 'shine')) this.shiners.add(t.id);
    }
    const first = deck.cards[0];
    if (!first) throw new Error('a deck has at least one card');
    this.card = first;
    this.darknessNow = dialsOf(deck, first).darkness as DarknessWord;
    this.darkPct = darknessPctOf(deck, first);
    this.waiting = first.begin === 'tap';
  }

  // -----------------------------------------------------------------------------------------
  // The run
  // -----------------------------------------------------------------------------------------
  /** Starts (or restarts) the run from the first card with the counts at their start. */
  start(): void {
    this.tick = 0;
    this.state = 'playing';
    this.won = false;
    this.firedRun.clear();
    this.looks.clear();
    this.modes.clear();
    this.outbox.length = 0;
    this.inputs.length = 0;
    this.finger = null;
    this.attempt = 1;
    this.retryLeft = 0;
    this.batteryFraction = 0;
    for (const c of this.countDefs) this.counts.set(c.id, c.start);
    this.visit = 0;
    // v2.0 step 21: the peaks of the kept counts start at their start; with Levels the run starts on the level reached.
    this.peaks.clear();
    for (const id of this.bestIds) this.peaks.set(id, this.counts.get(id) ?? 0);
    this.furthestRun = 0;
    const level = this.deck.progress?.levels ? Math.max(0, Math.min(this.deck.cards.length - 1, this.progress?.level ?? 0)) : 0;
    this.loadCard(level);
  }

  /**
   * v2.0 step 21: the progression a run of play shows: the kept count's best before this run, whether this run beat it, the
   * level and the levels (with Levels on), and at the game over the things this run unlocked (their names).
   */
  private progressSnap(): NonNullable<Snapshot['progress']> {
    const kept = keptCountOf(this.deck);
    const best = kept ? (this.bests.get(kept.id) ?? null) : null;
    const peak = kept ? (this.peaks.get(kept.id) ?? 0) : 0;
    const unlocked: string[] = [];
    if (this.state === 'over') {
      const after = { top: Math.max(this.progress?.top ?? 0, peak), furthest: Math.max(this.progress?.furthest ?? 0, this.furthestRun) };
      for (const u of this.deck.progress?.unlocks ?? []) if (this.locked.has(u.thing) && unlockMet(u, after)) unlocked.push(this.things.get(u.thing)?.name ?? u.thing);
    }
    return {
      best: kept ? best : null,
      keeps: kept ? kept.label : null,
      newBest: best !== null && peak > best,
      level: this.deck.progress?.levels ? this.cardIndex : null,
      levels: this.deck.cards.length,
      unlocked,
      daily: this.deck.daily === true,
    };
  }

  /** v2.0 step 21: the run's end as progress sees it (each kept count's highest value, the furthest card entered, the card now, won). */
  runEnd(): RunEnd {
    return { peaks: Object.fromEntries(this.peaks), furthest: this.furthestRun, card: this.cardIndex, won: this.won };
  }

  /** The score count's value (v2.0 step 10: without one, the progress count's; v2.0 step 10b: then the distance count's; 0 without any). */
  get score(): number {
    const def = this.countDefs.find((c) => c.role === 'score') ?? this.countDefs.find((c) => c.role === 'progress') ?? this.countDefs.find((c) => c.role === 'distance');
    return def ? (this.counts.get(def.id) ?? 0) : 0;
  }

  /** The card's hero: the first live body of a thing with a Control tray. */
  hero(): Body | null {
    for (const b of this.bodies) if (b.hero && !b.removed) return b;
    return null;
  }

  /** Queues an input for the next tick (world units). */
  input(event: SimInput): void {
    if (this.state !== 'playing') return;
    this.inputs.push(event);
  }

  /** Drains the stickers of the ticks since the last drain (the player sends sounds and messages from them). */
  drain(): SimEvent[] {
    return this.outbox.splice(0);
  }

  // -----------------------------------------------------------------------------------------
  // Cards
  // -----------------------------------------------------------------------------------------
  private loadCard(index: number): void {
    const card = this.deck.cards[index];
    if (!card) return;
    this.cardIndex = index;
    this.card = card;
    this.cardTime = 0;
    this.furthestRun = Math.max(this.furthestRun, index);
    this.visit += 1;
    this.tally.cards += 1;
    this.firedVisit.clear();
    this.countWatch.clear();
    const dials = dialsOf(this.deck, card);
    this.gravity = { x: 0, y: gravityOf(this.deck, card) };
    this.pace = 1;
    this.sky = dials.timeOfDay as TimeOfDayWord;
    this.hour = hourOf(this.deck, card);
    this.darknessNow = dials.darkness as DarknessWord;
    this.darkPct = darknessPctOf(this.deck, card);
    this.waiting = card.begin === 'tap';
    this.retryLeft = 0;
    this.missesNow = 0;
    this.slowmoLeft = 0;
    this.hitStop = 0;
    this.shake = 0;
    this.say = null;
    this.timerFraction = 0;
    this.beamTrail = [];
    this.landedOn = '';
    this.bodies.length = 0;
    // v2.0 step 10b: the traced grounds go with the card's bodies (a card's outline never outlives it).
    this.outlines = [];
    this.car = null;
    this.sling = null;
    this.follows = card.kind === 'run' && card.camera === 'follow';
    // v2.0 step 10c: an Arena card that follows its hero is `screens` screens across and down.
    this.arena = card.kind === 'arena' && card.camera === 'follow' ? { w: WORLD.w * (card.screens ?? 1), h: WORLD.h * (card.screens ?? 1) } : null;
    this.snakes = false;
    this.heads.clear();
    this.cameraSnap = true;
    this.particles.length = 0;
    this.touching.clear();
    this.returns = [];
    this.held.clear();
    this.aim = null;
    this.ask = null;
    this.through = false;
    this.tell = null;
    this.dress = null;
    this.beat = null;
    this.run = null;
    for (const id of card.reset ?? []) {
      const def = this.countDefs.find((c) => c.id === id);
      if (def) this.counts.set(id, def.start);
    }
    this.cardStartCounts = new Map(this.counts);
    // The run's lap axis first: placements need it.
    if (card.kind === 'run') {
      const scroll: Scroll = card.scroll ?? 'right';
      const axis = scroll === 'up' || scroll === 'down' ? 'y' : 'x';
      const dir = scroll === 'left' || scroll === 'up' ? -1 : 1;
      this.run = { axis, dir, lapLength: (card.screens ?? 1) * (axis === 'x' ? WORLD.w : WORLD.h), lap: 0 };
    }
    let heroSet = false;
    card.put.forEach((p, i) => {
      const body = this.makeBody(p.of, p.x, p.y, i, 0, p.flip === true);
      if (!body) return;
      if (!heroSet && (this.things.get(p.of)?.control?.length ?? 0) > 0) {
        body.hero = true;
        heroSet = true;
      }
    });
    // Joints between the first placed copies.
    this.jointDefs = (card.joints ?? []).map((j) => {
      const a = this.firstOf(j.a);
      const b = this.firstOf(j.b);
      const placed = a && b ? Math.sqrt((b.x - a.x) ** 2 + (b.y - a.y) ** 2) : JOINT_LENGTH.normal;
      return { kind: j.kind, a: j.a, b: j.b, length: j.length ? JOINT_LENGTH[j.length] : Math.max(1, placed) };
    });
    // v2.0 step 10b: a hero that drives and the `rolls` things its springs join it to are a car (before the joints are tied: its springs are its own).
    this.buildCar();
    this.tieJoints();
    this.distanceFrom = this.hero()?.x ?? 0;
    this.distanceCredit = 0;
    // Lights: every placed copy carries one; the dimmest beyond the cap are dropped.
    this.lights = [];
    this.switched.clear();
    for (const light of card.lights ?? []) {
      for (const b of this.bodies) {
        if (b.thing !== light.thing) continue;
        const state = lightState(light, b, light.lit !== false);
        this.lights.push(state);
        b.lit = state.lit;
      }
    }
    const kinds = new Set((card.lights ?? []).map((l) => l.kind));
    this.shines = kinds.has('light-up') && (kinds.has('glow') || kinds.has('beam'));
    this.rankLights();
    // Spawners.
    this.spawners = (card.spawners ?? []).map((s) => {
      const beat = s.beat ? (this.deck.beats ?? []).find((b) => b.id === s.beat) : undefined;
      const period = s.rhythm ? RHYTHM_SECONDS[s.rhythm] : 1;
      // v2.0 step 10: a lane takes that lane's taps only; a beat spawner from the side ahead of a sideways Run card lays its copies on the track.
      const taps = beat ? beat.taps.filter((t) => s.lane === undefined || (t.lane ?? 0) === s.lane).map((t) => ({ t: t.t / 1000, hold: (t.hold ?? 0) / 1000 })) : null;
      const ahead = this.run && this.run.axis === 'x' ? (this.run.dir === 1 ? 'right' : 'left') : null;
      return { id: s.id, thing: s.thing, from: s.from, at: s.at ?? null, period, beat: taps, beatAt: 0, beatT: 0, cap: s.cap, on: s.on !== false, next: period, gap: s.gap ?? null, gate: s.gate ?? null, lay: taps !== null && s.from === ahead, beatBase: 0, rowAt: 0, cycle: beat ? beatCycle(beat.taps) : 1, drift: s.drift ?? null, driftY: null };
    });
    // The kind's own state.
    switch (card.kind) {
      case 'aim': {
        const loaded = this.hero();
        this.aim = { shots: card.shots, loaded: loaded?.id ?? null, pull: null, flight: null, power: POWER[card.power ?? 'normal'] };
        // v2.0 step 10b: a shot a SPRING ties to a thing sits in it as in a sling (held at its place until the pull); a rope is a tether, as before.
        const band = loaded ? this.jointDefs.find((j) => j.kind === 'spring' && (j.a === loaded.thing || j.b === loaded.thing)) : undefined;
        this.sling = band ? this.firstOf(band.a === loaded?.thing ? band.b : band.a) : null;
        break;
      }
      case 'ask':
        this.through = card.platforms === 'through';
        this.ask = { index: 0, rights: 0, timeLeft: null, reveal: null, platforms: [], style: card.style ?? 'tap', pass: card.pass ?? card.questions.length, timer: TIMER_SECONDS[card.timer ?? 'none'] };
        this.askQuestion(0);
        break;
      case 'tell':
        this.tell = { page: card.pages[0]?.id ?? '', endingLeft: card.pages[0]?.ending || card.pages[0]?.go ? ENDING_SECONDS : null };
        break;
      case 'dress': {
        // v2.0 step 10b: a card with rows dresses each row's thing, starting on its first option; it ends on the confirm pill.
        const rows = card.more?.length ? [{ thing: card.thing, label: card.label ?? null, options: card.options }, ...card.more.map((m) => ({ thing: m.thing, label: m.label ?? null, options: m.options }))] : null;
        this.dress = { picked: null, left: 0, rows, picks: rows ? rows.map(() => 0) : [], confirmed: false };
        rows?.forEach((_, i) => this.dressPick(i, 0, false));
        break;
      }
      case 'beat': {
        const beat = (this.deck.beats ?? []).find((b) => b.id === card.beat);
        const lanes = card.lanes ?? 1;
        this.beat = {
          notes: (beat?.taps ?? []).map((t) => ({ t: t.t / 1000 + BEAT_LEAD_SECONDS, lane: Math.min(lanes - 1, t.lane ?? 0), hold: (t.hold ?? 0) / 1000, state: 'coming' })),
          misses: 0,
          missesMax: card.misses ?? BEAT_MISSES_DEFAULT,
          lanes,
          window: WINDOW_SECONDS[card.window ?? 'normal'],
        };
        break;
      }
      default:
        break;
    }
    this.updateCamera();
    this.outbox.push({ kind: 'card', id: card.id, index, cardKind: card.kind });
    // `start` moments.
    (card.moments ?? []).forEach((m, i) => {
      if (m.when.on === 'start') this.fireMoment(m, i, {});
    });
  }

  /** The card is won (the next card, or the game) or lost (the game is over; v2.0 step 10: a `retry` card crashes and starts again). */
  private finishCard(won: boolean, next?: Card | null): void {
    if (this.state !== 'playing' || this.retryLeft > 0) return;
    if (!won) {
      if (this.card.retry) this.crash();
      else this.gameOver(false);
      return;
    }
    const following = next === undefined ? nextCardOf(this.deck, this.card) : next;
    this.sound('win');
    if (following === null) {
      this.gameOver(true);
      return;
    }
    this.loadCard(this.deck.cards.indexOf(following));
  }

  /** v2.0 step 10: a `retry` card is lost: a short crash (the world holds, the hero bursts, the shake), then `again`. */
  private crash(): void {
    this.retryLeft = RETRY_SECONDS;
    this.shake = SHAKE_SECONDS;
    const hero = this.hero();
    if (hero) this.burst(hero.x, hero.y);
    this.sound('lose');
    this.outbox.push({ kind: 'retry', attempt: this.attempt });
  }

  /** The next attempt: the card from its start, its counts as they were when it began, its once-per-run moments ready again. */
  private again(): void {
    this.attempt += 1;
    const prefix = `${this.card.id}#`;
    for (const key of [...this.firedRun]) if (key.startsWith(prefix)) this.firedRun.delete(key);
    for (const [id, value] of this.cardStartCounts) {
      if (this.counts.get(id) === value) continue;
      this.counts.set(id, value);
      this.outbox.push({ kind: 'count', id, value });
    }
    this.outbox.push({ kind: 'score', score: this.score });
    this.loadCard(this.cardIndex);
  }

  private gameOver(won: boolean): void {
    this.state = 'over';
    this.won = won;
    if (!won) {
      this.shake = SHAKE_SECONDS;
      this.sound('lose');
    }
    this.outbox.push({ kind: 'over', score: this.score, won });
  }

  // -----------------------------------------------------------------------------------------
  // Bodies
  // -----------------------------------------------------------------------------------------
  /** The thing's trays as it wears them now: its mode's look, body and moves over its own; a Dress pick over the look. */
  private traysOf(id: string): { look: Look; body: Thing['body']; moves: Thing['moves'] } | null {
    const thing = this.things.get(id);
    if (!thing) return null;
    const mode = this.modes.get(id);
    const m = mode ? thing.modes?.find((x) => x.id === mode) : undefined;
    return { look: this.looks.get(id) ?? m?.look ?? thing.look, body: m?.body ?? thing.body, moves: m?.moves ?? thing.moves };
  }

  /** A live copy of a thing with its top-left at (x, y). Null when the thing is unknown or the on-screen cap is full. */
  makeBody(thingId: string, x: number, y: number, put: number, lap: number, flip = false): Body | null {
    // v2.0 step 21: a thing still waiting for its unlock is not in the game (not placed, spawned or dropped).
    if (this.locked.has(thingId)) return null;
    const trays = this.traysOf(thingId);
    if (!trays) return null;
    const { look, body, moves } = trays;
    const rule = BODY_RULES[body.is];
    const size = sizeOf(look.size, body.is, body.shape);
    const mass = WEIGHT_MASS[body.weight ?? 'normal'];
    const lift = bounceLiftOf(this.deck, this.card);
    const move = moves && moves.does !== 'none' ? this.moveState(moves) : null;
    const kinematic = move ? MOVE_RULES[move.does].kinematic : false;
    // A ball-shaped body that falls keeps rolling on the ground (a cannonball skims the dock); a box slides to a stop.
    // (v2.0 step 11: the shape's row in `SHAPE_RULES`.)
    const shape = body.shape ?? (body.is === 'rolls' ? 'ball' : 'box');
    const rolling = SHAPE_RULES[shape].round && rule.dynamic && rule.gravity;
    const made: Body = {
      id: this.nextId++,
      thing: thingId,
      put,
      x: x + size.w / 2,
      y: y + size.h / 2,
      px: x + size.w / 2,
      py: y + size.h / 2,
      vx: 0,
      vy: 0,
      w: size.w,
      h: size.h,
      baseW: size.w,
      baseH: size.h,
      shape,
      kind: body.is,
      mass,
      invMass: rule.dynamic && !kinematic ? 1 / mass : 0,
      restitution: rule.dynamic ? rule.restitution + lift * (body.is === 'bounces' ? 1.5 : 1) : 0,
      friction: rolling ? Math.max(rule.friction, BODY_RULES.rolls.friction) : rule.friction,
      drag: rule.drag,
      gravity: rule.gravity && !kinematic,
      collides: rule.collides,
      gravitySign: 1,
      angle: 0,
      facing: (flip ? -1 : 1) * (look.flip ? -1 : 1) === -1 ? -1 : 1,
      grounded: false,
      driven: false,
      sinceGround: 1,
      spawner: null,
      removed: false,
      move,
      ducking: 0,
      dashing: 0,
      floating: false,
      steer: 0,
      carriedBy: null,
      safe: 0,
      squash: 0,
      // (v2.0 step 19: a `solid while` touch rule names this thing: so from the moment it exists.)
      solidWhile: this.solidBy.get(thingId) ?? null,
      lit: false,
      hero: false,
      homeX: x + size.w / 2,
      homeY: y + size.h / 2,
      outline: null,
      lap,
      mode: this.modes.get(thingId) ?? null,
    };
    if (body.outline) {
      const path = this.paths.get(body.outline);
      if (path) {
        made.outline = [];
        for (let i = 1; i < path.points.length; i += 1) {
          const a = path.points[i - 1];
          const b = path.points[i];
          if (a && b) made.outline.push({ x1: x + a.dx, y1: y + a.dy, x2: x + b.dx, y2: y + b.dy });
        }
        made.collides = false;
        this.outlines.push({ owner: made, segments: made.outline });
      }
    }
    // v2.0 step 10c: a snake starts as long as its count's start, heading the way it faces, its body laid straight behind it.
    if (body.is === 'slithers') {
      this.snakes = true;
      made.segs = this.lengthStart(thingId);
      made.angle = made.facing === -1 ? Math.PI : 0;
      made.shed = 0;
      this.layPath(made);
    }
    this.bodies.push(made);
    return made;
  }

  private moveState(moves: NonNullable<Thing['moves']>): MoveState {
    // (v2.0 step 10b: a `with-you` thing starts when its offset from the hero is taken, on its first move: it rides where it was put.)
    const play = moves.play ?? 'repeat';
    return { does: moves.does, pathId: moves.path ?? null, play, pace: PACE[moves.pace ?? 'normal'], t: 0, started: !PLAY_RULES[play].waits && moves.does !== 'with-you', done: false, hx: 1, hy: 0, ox: 0, oy: 0 };
  }

  private firstOf(thing: string): Body | null {
    for (const b of this.bodies) if (b.thing === thing && !b.removed) return b;
    return null;
  }

  private live(thing: string): number {
    let n = 0;
    for (const b of this.bodies) if (b.thing === thing && !b.removed) n += 1;
    return n;
  }

  private liveCount(): number {
    let n = 0;
    for (const b of this.bodies) if (!b.removed && b.thing !== ANSWER_THING) n += 1;
    return n;
  }

  private remove(body: Body, burst = false): void {
    if (body.removed) return;
    body.removed = true;
    if (burst) this.burst(body.x, body.y);
    for (const b of this.bodies) if (b.carriedBy === body.id) this.release(b);
    const before = this.lights.length;
    this.lights = this.lights.filter((l) => l.body !== body.id);
    // A light gone frees its place among the eight: the next brightest is counted again.
    if (this.lights.length !== before) this.rankLights();
    this.outlines = this.outlines.filter((o) => o.owner !== body);
  }

  /** Whether a joint of the card ties the two things (by thing, so the pair stays clear of each other once a shot cuts the rope). */
  /** v2.0 step 18: the Ask card's answer platforms are `through` (jumped up through, landed on). */
  private through = false;
  private readonly jointed = (a: Body, b: Body): boolean =>
    this.jointDefs.some((j) => (j.a === a.thing && j.b === b.thing) || (j.a === b.thing && j.b === a.thing)) || (this.through && (passesUp(a, b) || passesUp(b, a)));

  private tieJoints(): void {
    this.joints = [];
    for (const def of this.jointDefs) {
      // v2.0 step 10b: a car's springs are its solver's; a rope a hit cut stays cut.
      if (def.car || def.cut) continue;
      const a = this.firstOf(def.a);
      const b = this.firstOf(def.b);
      if (a && b && a !== b) this.joints.push({ kind: def.kind, a, b, length: def.length });
    }
  }

  /**
   * v2.0 step 10b: the card's car, when its hero drives: each spring of the card between the hero's thing and a `rolls`
   * thing mounts the next copy of that thing as a wheel, on a line down through the car body at the wheel's placed offset
   * (`ax` along the body, `s0` down it: the spring's rest). The springs are the car's own (`carTick`), never the joint
   * passes'; the two still pass through each other (`jointed`). The car body meets the ground with a smaller circle than
   * its picture (`CAR_BODY_HIT`): the wheels carry it.
   */
  private buildCar(): void {
    const hero = this.hero();
    if (!hero || !this.things.get(hero.thing)?.control?.some((c) => c.does === 'drive')) return;
    const wheels: CarWheel[] = [];
    for (const def of this.jointDefs) {
      if (def.kind !== 'spring') continue;
      const other = def.a === hero.thing ? def.b : def.b === hero.thing ? def.a : null;
      if (!other || other === hero.thing || this.traysOf(other)?.body.is !== 'rolls') continue;
      const wheel = this.bodies.find((b) => b.thing === other && !b.removed && b.wheelOf === undefined);
      if (!wheel) continue;
      def.car = true;
      wheel.wheelOf = hero.id;
      wheel.hitR = Math.min(wheel.w, wheel.h) * TYRE_SHARE;
      wheels.push({ body: wheel, ax: wheel.x - hero.x, s0: wheel.y - hero.y, r: wheel.hitR });
    }
    if (!wheels.length) return;
    hero.hitR = Math.min(hero.w, hero.h) * CAR_BODY_HIT;
    hero.boxless = true;
    const k = Math.max(hero.w, hero.h) * CAR_INERTIA_SHARE;
    this.car = { chassis: hero, wheels, omega: 0, inertia: hero.mass * k * k, pedal: 0, pulse: 0, pulseSide: 1 };
  }

  /**
   * The eight lit lights that count: the glows and beams before the light-ups (a light-up is lit by them, so a
   * source is never dropped for what it lights), then far before mid before near, then in the order they came.
   */
  private rankLights(): void {
    // (v2.0 step 10c: a snake's glows are its light trail, ranked by `trailLights` in what room the others leave.)
    const lit = this.lights.filter((l) => (l.lit || l.shone) && !l.trail);
    // (v2.0 step 19: the hero's own lights first: its small glow never goes out for the road it lights.)
    const hero = this.hero()?.id;
    lit.sort((p, q) => Number(p.body !== hero) - Number(q.body !== hero) || Number(p.kind === 'light-up') - Number(q.kind === 'light-up') || q.reach - p.reach);
    for (const l of this.lights) l.dropped = false;
    lit.forEach((l, i) => {
      l.dropped = i >= CAPS.free.lights;
    });
  }

  /** The lights lit and counted now (the model the light pass draws, at most eight). */
  litLights(): LightSource[] {
    // (v2.0 step 19: a light-up that fades carries its share of light left.)
    const plain = this.lights
      .filter((l) => (l.lit || l.shone) && !l.dropped && !l.trail)
      .map(({ thing, body, kind, colour, reach, aim, lit, fade, fadeLeft }): LightSource => (fade > 0 && !lit && fadeLeft < fade ? { thing, body, kind, colour, reach, aim, strength: fadeLeft / fade } : { thing, body, kind, colour, reach, aim }));
    if (!this.snakes) return plain;
    return [...plain, ...this.trailLights(CAPS.free.lights - plain.length)];
  }

  /**
   * v2.0 step 10c: the snakes' light trails in the room the eight leave: a lit glow on a snake is drawn as `TRAIL_GLOWS`
   * glows, at its head, the middle of its body and the light trail behind its tail, each `TRAIL_FADE` of the one before;
   * the hero's first, then the snakes nearest the middle of the screen (one further than a screen's height away lights
   * nothing the player sees), until the room is full.
   */
  private trailLights(room: number): LightSource[] {
    if (room <= 0) return [];
    const cx = this.camera.x + WORLD.w / 2;
    const cy = this.camera.y + WORLD.h / 2;
    const lit: Array<{ l: LightState; b: Body; d: number }> = [];
    for (const l of this.lights) {
      if (!l.trail || !(l.lit || l.shone)) continue;
      const b = this.bodies.find((x) => x.id === l.body && !x.removed);
      if (!b) continue;
      const d = b.hero ? -1 : Math.hypot(b.x - cx, b.y - cy);
      if (d > WORLD.h) continue;
      lit.push({ l, b, d });
    }
    lit.sort((p, q) => p.d - q.d || p.b.id - q.b.id);
    const out: LightSource[] = [];
    for (const { l, b } of lit) {
      const segs = b.segs ?? 0;
      const spots = [undefined, Math.floor(segs / 2), segs + Math.floor(TRAIL_POINTS / 2)];
      for (let k = 0; k < Math.min(TRAIL_GLOWS, spots.length) && out.length < room; k += 1) {
        const source: LightSource = { thing: l.thing, body: l.body, kind: l.kind, colour: l.colour, reach: l.reach * TRAIL_FADE ** k, aim: l.aim };
        const seg = spots[k];
        if (seg !== undefined) source.seg = seg;
        out.push(source);
      }
      if (out.length >= room) break;
    }
    return out;
  }

  /** A copy made after the card began (spawned, returned, the next lap, a reloaded shot) carries its thing's lights, switched as the rules left them. */
  private lightUp(b: Body): void {
    let added = false;
    for (const light of this.card.lights ?? []) {
      if (light.thing !== b.thing) continue;
      if (this.lights.some((l) => l.body === b.id && l.kind === light.kind)) continue;
      const state = lightState(light, b, this.switched.get(light.thing) ?? light.lit !== false);
      this.lights.push(state);
      b.lit = state.lit;
      added = true;
    }
    if (added) this.rankLights();
  }

  /** A light's lit state changed (its switch or its shine): the `light` sticker and the card's `light` moments. */
  private lightChanged(thing: string, lit: boolean): void {
    this.outbox.push({ kind: 'light', thing, lit });
    (this.card.moments ?? []).forEach((m, i) => {
      if (m.when.on === 'light' && m.when.thing === thing && (m.when.is === 'lit') === lit) this.fireMoment(m, i, {});
    });
  }

  /**
   * Glow Road's seam (step 5): a light-up is lit while a lit glow or beam falls on it (`shinesOn` in `light.ts`, the
   * same geometry the light pass draws), whatever its switch; the `light` trigger fires and `solid while lit | dark`
   * reads it. Runs only on a card with a light-up and a glow or beam; the finger is the input log's.
   */
  private shineTick(dt: number): void {
    if (!this.shines) return;
    const card = this.card;
    const hero = this.hero();
    const shapes: LightShape[] = [];
    for (const l of this.lights) {
      if (l.kind === 'light-up' || !l.lit || l.dropped) continue;
      const b = this.bodies.find((x) => x.id === l.body && !x.removed);
      if (b) shapes.push(shapeOf(l, b, aimPoint(l, b, hero, this.finger, this.camera), this.tick));
    }
    let changed = false;
    for (const l of this.lights) {
      if (l.kind !== 'light-up') continue;
      const b = this.bodies.find((x) => x.id === l.body && !x.removed);
      if (!b) continue;
      const direct = shapes.some((s) => shinesOn(s, b));
      // v2.0 step 19: a light-up that fades stays lit `fade` seconds after its light goes, its share of light falling.
      if (l.fade > 0) {
        if (direct) l.fadeLeft = l.fade;
        else if (l.fadeLeft > 0) l.fadeLeft = l.fadeLeft - dt <= 1e-9 ? 0 : l.fadeLeft - dt;
        b.litShare = l.lit ? 1 : l.fadeLeft / l.fade;
      }
      const shone = direct || l.fadeLeft > 0;
      if (shone === l.shone) continue;
      const before = l.lit || l.shone;
      l.shone = shone;
      changed = true;
      const now = l.lit || l.shone;
      if (before === now) continue;
      b.lit = now;
      this.lightChanged(l.thing, now);
      if (this.state !== 'playing' || this.card !== card) return;
    }
    if (changed) this.rankLights();
  }

  /** The finger's spot for a beam's aim, from the input itself (stage units): a tap leaves it up, a hold or a drag holds it down until it ends. */
  private track(e: SimInput): void {
    if (e.kind === 'tilt') return;
    const down = e.kind === 'tap' ? false : e.phase !== 'end';
    this.finger = { x: e.x, y: e.y, down };
  }

  /**
   * v2.0 step 19 (Glow Road): a thing that shines has its beams lit while its finger is down (a hold, a sideways drag) or a
   * tap's flash lasts, and while the deck's `battery` count has charge; anything shining drains the battery
   * (`BATTERY_DRAIN` a second, whole units) and at 0 the beams go out until a refill; a lit beam's aim leaves the trail.
   */
  private shineVerbs(dt: number): void {
    // The trail keeps its last `BEAM_TRAIL_TICKS` whether or not a beam shines now.
    while (this.beamTrail.length && (this.beamTrail[0]?.tick ?? 0) < this.tick - BEAM_TRAIL_TICKS) this.beamTrail.shift();
    const battery = this.countDefs.find((c) => c.role === 'battery');
    const charge = () => (battery ? (this.counts.get(battery.id) ?? battery.start) : 1);
    const shining: Body[] = [];
    for (const b of this.bodies) {
      if (b.removed || !this.shiners.has(b.thing)) continue;
      const wants = b.shineHold === true || b.shineDrag === true || (b.shining ?? 0) > 0;
      if ((b.shining ?? 0) > 0) b.shining = (b.shining ?? 0) - dt <= 1e-9 ? 0 : (b.shining ?? 0) - dt;
      const on = wants && charge() > 0;
      this.switchBeams(b, on);
      if (on) shining.push(b);
    }
    if (!shining.length) return;
    if (battery) {
      this.batteryFraction += BATTERY_DRAIN * dt;
      const whole = Math.floor(this.batteryFraction + 1e-9);
      if (whole > 0) {
        this.batteryFraction -= whole;
        const now = charge();
        if (now > 0) this.changeCount(battery.id, -Math.min(whole, now));
        if (this.state !== 'playing') return;
        // Empty: the beams go out now (a held finger lights them again after a refill).
        if (charge() <= 0) {
          for (const b of shining) {
            b.shining = 0;
            this.switchBeams(b, false);
          }
          return;
        }
      }
    }
    // The trail: where each lit beam's aim is (the finger, else ahead), at most the beam's length from its thing.
    if (this.tick % BEAM_TRAIL_EVERY === 0) {
      const hero = this.hero();
      for (const b of shining) {
        for (const l of this.lights) {
          if (l.body !== b.id || l.kind !== 'beam' || !l.lit) continue;
          const target = aimPoint(l, b, hero, this.finger, this.camera);
          const shape = shapeOf(l, b, target, this.tick);
          const reach = target ? Math.min(shape.radius, Math.hypot(target.x - b.x, target.y - b.y)) : shape.radius * 0.5;
          this.beamTrail.push({ x: b.x + shape.dx * reach, y: b.y + shape.dy * reach, tick: this.tick });
        }
      }
    }
  }

  /** v2.0 step 19: a shining thing's beams switched (the `light` sticker and the card's `light` moments when one changes). */
  private switchBeams(b: Body, on: boolean): void {
    let changed = false;
    for (const l of this.lights) {
      if (l.body !== b.id || l.kind !== 'beam' || l.lit === on) continue;
      const before = l.lit || l.shone;
      l.lit = on;
      changed = true;
      const now = l.lit || l.shone;
      if (before === now) continue;
      b.lit = now;
      this.lightChanged(l.thing, now);
    }
    if (changed) this.rankLights();
  }

  /** v2.0 step 19: the solid thing a body stands on now (its top at the body's foot, the two overlapping across), or null. */
  private groundUnder(b: Body): Body | null {
    const foot = b.y + b.h / 2;
    let best: Body | null = null;
    for (const o of this.bodies) {
      if (o === b || o.removed || !solidNow(o)) continue;
      const top = o.y - o.h / 2;
      if (Math.abs(top - foot) > 2 || o.x + o.w / 2 <= b.x - b.w / 2 || o.x - o.w / 2 >= b.x + b.w / 2) continue;
      if (!best || Math.abs(o.x - b.x) < Math.abs(best.x - b.x)) best = o;
    }
    return best;
  }

  // -----------------------------------------------------------------------------------------
  // The tick
  // -----------------------------------------------------------------------------------------
  /** One fixed tick. */
  step(): void {
    if (this.state !== 'playing') return;
    this.tick += 1;
    for (const b of this.bodies) {
      b.px = b.x;
      b.py = b.y;
    }
    // v2.0 step 10: a `retry` card's crash holds the world (inputs dropped), then the card starts again.
    if (this.retryLeft > 0) {
      this.inputs.length = 0;
      // A hair of slack: 0.5 s is thirty ticks, not 30.0000001 of them.
      this.retryLeft = this.retryLeft - TICK_S <= 1e-9 ? 0 : this.retryLeft - TICK_S;
      this.decay(TICK_S);
      if (this.retryLeft <= 0) this.again();
      return;
    }
    const inputs = this.inputs.splice(0);
    // v2.0 step 10: `begin: tap` holds the card still until the first input, which starts its clock and is played.
    if (this.waiting) {
      if (!inputs.length) {
        this.decay(TICK_S);
        return;
      }
      this.waiting = false;
    }
    for (const e of inputs) this.applyInput(e);
    if (this.state !== 'playing') return;
    if (this.hitStop > 0) {
      this.hitStop = Math.max(0, this.hitStop - TICK_S);
      this.decay(TICK_S);
      return;
    }
    const dt = this.slowmoLeft > 0 ? TICK_S * SLOWMO_SCALE : TICK_S;
    this.slowmoLeft = Math.max(0, this.slowmoLeft - TICK_S);
    this.cardTime += dt;
    this.tickTimers(dt);
    this.progressTick();
    if (this.state !== 'playing') return;
    this.movers(dt);
    this.verbs(dt);
    // v2.0 step 19: the beams a finger (or a tap's flash) lights, the battery they drain, the trail they leave.
    if (this.shiners.size) {
      this.shineVerbs(dt);
      if (this.state !== 'playing') return;
    }
    this.carDrive(dt);
    // v2.0 step 10c: the snakes move on their own (turn, boost, their bodies laid along their heads' paths).
    if (this.snakes) this.snakeTick(dt);
    integrate(this.bodies, this.gravity, dt);
    for (const b of this.bodies) if (b.floating && b.gravity && b.vy * b.gravitySign > VERB_RULES.float.speed) b.vy = VERB_RULES.float.speed * b.gravitySign;
    this.follow();
    for (const b of this.bodies) b.impact = 0;
    collide(this.bodies, this.outlines, dt, this.jointed);
    solveJoints(this.joints, dt);
    // v2.0 step 10b: the car's springs and wheel lines; a rope of the level a fast thing crosses is cut.
    this.carTick(dt);
    this.cutTick();
    this.follow();
    this.edges();
    // v2.0 step 10c: a snake's head on another snake's body (or the arena's wall) breaks it.
    if (this.snakes && this.state === 'playing') this.snakeHits();
    // v2.0 step 10b: a thing that breaks, hit harder than its weight takes, bursts; the distance moves on. (The card's
    // kind still ticks after an edge ended the run, as it always has: the golden replays count on it.)
    if (this.state === 'playing') this.breakTick();
    if (this.state === 'playing') this.distanceTick();
    this.kindTick(dt);
    if (this.state !== 'playing') return;
    this.touchesTick();
    if (this.state !== 'playing') return;
    this.spawnersTick(dt);
    this.returnsTick();
    this.shineTick(dt);
    if (this.state !== 'playing') return;
    this.momentsTick();
    if (this.state !== 'playing') return;
    this.goalsTick();
    this.decay(dt);
    this.prune();
    this.updateCamera();
  }

  private tickTimers(dt: number): void {
    const timers = this.countDefs.filter((c) => ROLE_RULES[c.role].countsDown);
    if (!timers.length) return;
    this.timerFraction += dt;
    while (this.timerFraction >= 1) {
      this.timerFraction -= 1;
      for (const def of timers) this.changeCount(def.id, -1);
    }
  }

  /** v2.0 step 10: `progress` counts follow the card's clock: the percent of its survive goal (else its limit) done. */
  private progressTick(): void {
    const goal = this.card.goal;
    const total = goal?.kind === 'survive' ? goal.seconds : (this.card.limit ?? 0);
    if (!total) return;
    const value = Math.min(100, Math.floor((100 * this.cardTime) / total + 1e-9));
    for (const def of this.countDefs) {
      if (def.role !== 'progress') continue;
      const now = this.counts.get(def.id) ?? def.start;
      if (now !== value) this.changeCount(def.id, value - now);
      if (this.state !== 'playing') return;
    }
  }

  private movers(dt: number): void {
    const hero = this.hero();
    for (const b of this.bodies) {
      if (b.removed || !b.move || b.carriedBy !== null) continue;
      const m = b.move;
      switch (m.does) {
        case 'patrols': {
          const path = m.pathId ? this.paths.get(m.pathId) : undefined;
          if (!path) break;
          if (!m.started) {
            if (hero && Math.abs(hero.x - b.x) + Math.abs(hero.y - b.y) <= NEAR_UNITS) m.started = true;
            else break;
          }
          if (m.done) break;
          const total = (path.points[path.points.length - 1]?.t ?? 0) / 1000;
          m.t += dt * (PATH_PACE[(this.things.get(b.thing)?.moves?.pace ?? 'normal') as keyof typeof PATH_PACE] ?? 1) * this.pace;
          let t = m.t;
          if (PLAY_RULES[m.play].loops) t = total > 0 ? m.t % total : 0;
          else if (m.t >= total) {
            t = total;
            m.done = true;
          }
          const o = pathOffset(path, t * 1000);
          const tx = b.homeX + o.dx;
          const ty = b.homeY + o.dy;
          b.vx = (tx - b.x) / dt;
          b.vy = (ty - b.y) / dt;
          b.x = tx;
          b.y = ty;
          break;
        }
        case 'hops': {
          // v2.0 step 19: it jumps again every time it lands, its pace's share of the jump verb (the moth along the road).
          if (!b.grounded || !b.gravity) break;
          const trays = this.traysOf(b.thing);
          const k = WEIGHT_VERB[(trays?.body.weight ?? 'normal') as keyof typeof WEIGHT_VERB] ?? 1;
          const under = this.groundUnder(b);
          b.vy = -VERB_RULES.jump.speed * k * HOP_SHARE[trays?.moves?.pace ?? 'normal'] * b.gravitySign;
          b.grounded = false;
          b.sinceGround = 1;
          b.squash = -1;
          this.tally.hops += 1;
          if (b.hero) this.landedOn = under?.thing ?? '';
          this.sound('tick');
          break;
        }
        case 'with-you':
          if (!hero || hero === b) break;
          if (!m.started) {
            m.ox = b.x - hero.x;
            m.oy = b.y - hero.y;
            m.started = true;
          }
          break;
        case 'follows':
        case 'flees': {
          if (!hero || hero === b) break;
          const sign = m.does === 'follows' ? 1 : -1;
          let dx = hero.x - b.x;
          let dy = hero.y - b.y;
          const d = Math.sqrt(dx * dx + dy * dy) || 1;
          dx /= d;
          dy /= d;
          const speed = m.pace * this.pace;
          b.vx = sign * dx * speed;
          if (!b.gravity) b.vy = sign * dy * speed;
          if (b.vx !== 0) b.facing = b.vx < 0 ? -1 : 1;
          break;
        }
        case 'wanders': {
          m.t += dt;
          if (m.t >= WANDER_SECONDS) {
            m.t = 0;
            const chaos = chaosOf(this.deck, this.card);
            let hx = this.rng.range(-1, 1);
            let hy = this.rng.range(-1, 1);
            const l = Math.sqrt(hx * hx + hy * hy);
            if (l < 1e-6) {
              hx = 1;
              hy = 0;
            } else {
              hx /= l;
              hy /= l;
            }
            m.hx = hx;
            m.hy = hy;
            m.pace = m.pace * (1 - chaos) + m.pace * chaos * (0.5 + this.rng.next());
          }
          b.vx = m.hx * m.pace * this.pace;
          if (!b.gravity) b.vy = m.hy * m.pace * this.pace;
          if (b.vx !== 0) b.facing = b.vx < 0 ? -1 : 1;
          break;
        }
        case 'forages': {
          // v2.0 step 10c: a snake forages by turning (`snakeTick`); anything else walks toward the nearest food it sees, else wanders.
          if (b.kind === 'slithers') break;
          const food = this.nearestFood(b);
          m.t += dt;
          if (food) {
            const d = Math.hypot(food.x - b.x, food.y - b.y) || 1;
            m.hx = (food.x - b.x) / d;
            m.hy = (food.y - b.y) / d;
          } else if (m.t >= WANDER_SECONDS) {
            m.t = 0;
            const a = this.rng.range(-Math.PI, Math.PI);
            m.hx = Math.cos(a);
            m.hy = Math.sin(a);
          }
          b.vx = m.hx * m.pace * this.pace;
          if (!b.gravity) b.vy = m.hy * m.pace * this.pace;
          if (b.vx !== 0) b.facing = b.vx < 0 ? -1 : 1;
          break;
        }
        default:
          break;
      }
    }
  }

  /** Carried and with-you bodies sit on the hero after every move. */
  private follow(): void {
    const hero = this.hero();
    for (const b of this.bodies) {
      if (b.removed) continue;
      if (b.carriedBy !== null) {
        const by = this.bodies.find((x) => x.id === b.carriedBy && !x.removed);
        if (!by) {
          this.release(b);
          continue;
        }
        b.x = by.x;
        b.y = by.y - by.h / 2 - b.h / 2;
        b.vx = by.vx;
        b.vy = by.vy;
      } else if (b.move?.does === 'with-you' && b.move.started && hero && hero !== b) {
        if (this.car && this.car.chassis === hero) {
          // v2.0 step 10b: a car's rider (the driver) sits where it was put in the car body's own frame and turns with it.
          const cos = Math.cos(hero.angle);
          const sin = Math.sin(hero.angle);
          b.x = hero.x + b.move.ox * cos - b.move.oy * sin;
          b.y = hero.y + b.move.ox * sin + b.move.oy * cos;
          b.angle = hero.angle;
        } else {
          b.x = hero.x + b.move.ox;
          b.y = hero.y + b.move.oy;
        }
        b.vx = hero.vx;
        b.vy = hero.vy;
      }
    }
  }

  private verbs(dt: number): void {
    for (const b of this.bodies) {
      if (b.removed) continue;
      // v2.0 step 10c: a snake reads its steer and its boost in its own tick; a tapped boost runs down here.
      if (b.kind === 'slithers') {
        if (b.dashing > 0 && b.dashing !== Number.POSITIVE_INFINITY) b.dashing = Math.max(0, b.dashing - dt);
        continue;
      }
      const verb = WEIGHT_VERB[(this.things.get(b.thing)?.body.weight ?? 'normal') as keyof typeof WEIGHT_VERB] ?? 1;
      if (b.floating && b.gravity && b.vy * b.gravitySign > 0) {
        b.vy -= this.gravity.y * b.gravitySign * (1 - FLOAT_GRAVITY) * dt;
        if (b.vy * b.gravitySign > VERB_RULES.float.speed) b.vy = VERB_RULES.float.speed * b.gravitySign;
      }
      b.driven = false;
      if (b.dashing > 0) {
        b.vx = b.facing * VERB_RULES.dash.speed * verb;
        b.vy = 0;
        b.driven = true;
        b.dashing = Math.max(0, b.dashing - dt);
      } else if (b.steer !== 0) {
        b.vx = b.steer * VERB_RULES.steer.speed * verb;
        b.facing = b.steer < 0 ? -1 : 1;
        b.driven = true;
      }
      if (b.ducking > 0) {
        if (b.h === b.baseH) {
          b.h = b.baseH * DUCK_SCALE;
          b.y += (b.baseH - b.h) / 2;
        }
        if (b.ducking !== Number.POSITIVE_INFINITY) b.ducking = Math.max(0, b.ducking - dt);
      } else if (b.h !== b.baseH) {
        b.y -= (b.baseH - b.h) / 2;
        b.h = b.baseH;
      }
      if (b.kind === 'spins') b.angle += SPIN_RATE * dt * this.pace;
      // v2.0 step 10: a held jump jumps again on every landing.
      if (b.jumpHeld && b.grounded) this.jump(b);
      // A Run card drives the hero along the scroll axis.
      // (v2.0 step 10b: not on a `camera: follow` card, where the hero moves by its own controls.)
      if (this.run && b.hero && b.dashing <= 0 && this.card.kind === 'run' && !this.follows) {
        const speed = paceOf(this.deck, this.card) * this.pace * this.run.dir;
        b.driven = true;
        if (this.run.axis === 'x') {
          b.vx = speed;
          b.facing = this.run.dir;
        } else {
          b.vy = speed;
          b.gravity = false;
        }
      }
    }
  }

  // -----------------------------------------------------------------------------------------
  // Input and verbs
  // -----------------------------------------------------------------------------------------
  private applyInput(e: SimInput): void {
    this.track(e);
    if (this.overlayInput(e)) return;
    for (const b of this.bodies) {
      if (b.removed) continue;
      const thing = this.things.get(b.thing);
      const control = thing?.control?.find((c) => c.on === e.kind);
      if (!control) continue;
      this.verb(b, control.does, e);
    }
  }

  private verb(b: Body, does: keyof typeof VERB_RULES, e: SimInput): void {
    const rule = VERB_RULES[does];
    const k = WEIGHT_VERB[(this.things.get(b.thing)?.body.weight ?? 'normal') as keyof typeof WEIGHT_VERB] ?? 1;
    const announce = () => {
      this.tally.verbs += 1;
      this.outbox.push({ kind: 'verb', thing: b.thing, does });
      this.sound(rule.sound);
    };
    switch (rule.kind) {
      case 'jump': {
        // v2.0 step 10: a held jump jumps at the hold's start and again on every landing until the hold ends (`verbs`).
        if (e.kind === 'hold') {
          b.jumpHeld = e.phase === 'start';
          if (e.phase === 'start') this.jump(b);
          return;
        }
        if (e.kind !== 'tap') return;
        this.jump(b);
        return;
      }
      case 'flap':
        if (e.kind !== 'tap') return;
        b.vy = -rule.speed * k * b.gravitySign;
        b.dashing = 0;
        this.tally.jumps += 1;
        announce();
        return;
      case 'float':
        if (e.kind !== 'hold') return;
        b.floating = e.phase === 'start';
        if (e.phase === 'start') announce();
        return;
      case 'dash':
        if (e.kind === 'tap') b.dashing = rule.seconds;
        else if (e.kind === 'hold') b.dashing = e.phase === 'start' ? Number.POSITIVE_INFINITY : 0;
        else return;
        if (e.kind === 'tap' || e.phase === 'start') announce();
        return;
      case 'duck':
        if (e.kind === 'tap') b.ducking = rule.seconds;
        else if (e.kind === 'hold') b.ducking = e.phase === 'start' ? Number.POSITIVE_INFINITY : 0;
        else return;
        if (e.kind === 'tap' || e.phase === 'start') announce();
        return;
      case 'steer':
        if (e.kind === 'hdrag') b.steer = e.phase === 'end' ? 0 : Math.max(-1, Math.min(1, e.total / STEER_PX));
        else if (e.kind === 'tilt') b.steer = Math.max(-1, Math.min(1, e.x));
        else return;
        if ((e.kind === 'hdrag' && e.phase === 'start') || e.kind === 'tilt') announce();
        return;
      case 'aim':
        if (e.kind !== 'hdrag') return;
        this.aimInput(b, e);
        if (e.phase === 'end') announce();
        return;
      case 'shoot': {
        if (e.kind !== 'tap') return;
        if (this.aim && this.aim.loaded === b.id && !this.aim.flight) {
          this.launch(b, b.facing * rule.speed * 0.9, -rule.speed * 0.5);
        } else {
          b.vx = b.facing * rule.speed * k;
          b.vy = -rule.speed * 0.35 * k;
        }
        announce();
        return;
      }
      case 'grab': {
        if (e.kind === 'hold' && e.phase === 'end') {
          for (const o of this.bodies) if (o.carriedBy === b.id) this.release(o);
          return;
        }
        if (e.kind !== 'tap' && e.kind !== 'hold') return;
        const carried = this.bodies.find((o) => o.carriedBy === b.id && !o.removed);
        if (carried) {
          this.release(carried);
          announce();
          return;
        }
        const near = this.bodies.find((o) => o !== b && !o.removed && !o.hero && o.carriedBy === null && o.thing !== ANSWER_THING && o.kind !== 'still' && touches(b, o));
        if (near) {
          this.carry(near, b);
          announce();
        }
        return;
      }
      case 'flip':
        if (e.kind !== 'tap') return;
        b.gravitySign = b.gravitySign === 1 ? -1 : 1;
        b.vy = 0;
        announce();
        return;
      case 'shine':
        // v2.0 step 19: the thing's beams shine while a hold or a sideways drag lasts (the drag re-aims them: the finger
        // is tracked from every input); a tap flashes them for the verb's seconds (`shineVerbs` lights them).
        if (e.kind === 'tap') b.shining = Math.max(b.shining ?? 0, rule.seconds);
        else if (e.kind === 'hold') b.shineHold = e.phase === 'start';
        else if (e.kind === 'hdrag') b.shineDrag = e.phase !== 'end';
        else return;
        if (e.kind === 'tap' || e.phase === 'start') announce();
        return;
      case 'drive': {
        // v2.0 step 10b: the side of the screen is the pedal: the right half the gas, the left half the brake (then reverse).
        const side: -1 | 1 = e.kind !== 'tilt' && e.x < WORLD.w / 2 ? -1 : 1;
        const car = this.car && this.car.chassis === b ? this.car : null;
        if (e.kind === 'hold') {
          if (car) car.pedal = e.phase === 'start' ? side : 0;
          else b.steer = e.phase === 'start' ? side * DRIVE_ALONE : 0;
          if (e.phase === 'start') announce();
          return;
        }
        if (e.kind !== 'tap') return;
        if (car) {
          car.pulse = rule.seconds;
          car.pulseSide = side;
        } else {
          b.vx = side * rule.speed * DRIVE_ALONE;
        }
        announce();
        return;
      }
      default:
        return;
    }
  }

  /** A jump when the thing can (grounded, or within the coyote time; a `floats` body any time, a nudge): the tap's and the held jump's. */
  private jump(b: Body): boolean {
    const rule = VERB_RULES.jump;
    const k = WEIGHT_VERB[(this.things.get(b.thing)?.body.weight ?? 'normal') as keyof typeof WEIGHT_VERB] ?? 1;
    const canJump = b.grounded || b.sinceGround <= COYOTE_SECONDS;
    if (b.gravity && !canJump) return false;
    b.vy = -rule.speed * k * (b.gravity ? 1 : FLOAT_JUMP) * b.gravitySign;
    b.grounded = false;
    b.sinceGround = 1;
    b.squash = -1;
    b.dashing = 0;
    this.tally.jumps += 1;
    this.tally.verbs += 1;
    this.outbox.push({ kind: 'verb', thing: b.thing, does: 'jump' });
    this.sound(rule.sound);
    return true;
  }

  /** v2.0 step 10: how long the hero's jump takes to its top (seconds; 0 without a jump verb or gravity): a laid copy waits there. */
  jumpApex(hero: Body | null = this.hero()): number {
    if (!hero || !hero.gravity) return 0;
    const thing = this.things.get(hero.thing);
    if (!thing?.control?.some((c) => c.does === 'jump')) return 0;
    const g = Math.abs(this.gravity.y);
    if (g <= 0) return 0;
    const k = WEIGHT_VERB[(thing.body.weight ?? 'normal') as keyof typeof WEIGHT_VERB] ?? 1;
    return (VERB_RULES.jump.speed * k) / g;
  }

  private carry(what: Body, by: Body): void {
    what.carriedBy = by.id;
    what.invMass = 0;
    what.vx = 0;
    what.vy = 0;
  }

  private release(what: Body): void {
    const by = this.bodies.find((x) => x.id === what.carriedBy);
    what.carriedBy = null;
    const rule = BODY_RULES[what.kind];
    what.invMass = rule.dynamic ? 1 / what.mass : 0;
    if (by) {
      what.vx = by.vx;
      what.vy = by.vy;
    }
  }

  // -----------------------------------------------------------------------------------------
  // v2.0 step 10b: the car, ropes that cut, things that break, distance
  // -----------------------------------------------------------------------------------------
  /**
   * The pedals, once a tick before the bodies move. A wheel on the ground (within `GRIP_SECONDS`) pulls the whole car
   * along the ground under it: the gas up to the drive verb's speed at `DRIVE_ACCEL`, the brake down to a stop at
   * `BRAKE_ACCEL` and then back up to `REVERSE_SPEED`; with no pedal it rolls on, losing `1 - ROLL_KEEP` a tick. The pull
   * is put on the wheel, low on the car, so the car leans back as it pulls away. With no wheel down the pedals turn the
   * car instead: the gas tips it forward (nose down), the brake back, up to `TIP_SPIN_MAX`.
   */
  private carDrive(dt: number): void {
    const car = this.car;
    if (!car || car.chassis.removed) return;
    if (car.pulse > 0) car.pulse = car.pulse - dt <= 1e-9 ? 0 : car.pulse - dt;
    const pedal = car.pedal !== 0 ? car.pedal : car.pulse > 0 ? car.pulseSide : 0;
    const c = car.chassis;
    const top = VERB_RULES.drive.speed;
    const down = car.wheels.filter((w) => !w.body.removed && w.body.sinceGround <= GRIP_SECONDS && w.body.tx !== undefined && w.body.ty !== undefined);
    let total = c.mass;
    for (const w of car.wheels) total += w.body.mass;
    for (const w of car.wheels) {
      const b = w.body;
      if (b.removed) continue;
      const grounded = down.includes(w);
      // The wheel turns with the ground under it (a picture's turn, from the run's own numbers).
      if (grounded) b.angle += ((b.vx * (b.tx ?? 1) + b.vy * (b.ty ?? 0)) * dt) / Math.max(1, w.r);
      else if (pedal !== 0) b.angle += (pedal * top * 0.5 * dt) / Math.max(1, w.r);
    }
    if (down.length) {
      for (const w of down) {
        const b = w.body;
        const tx = b.tx ?? 1;
        const ty = b.ty ?? 0;
        const speed = c.vx * tx + c.vy * ty;
        let a: number;
        if (pedal === 1) a = speed < top ? Math.min(DRIVE_ACCEL, (top - speed) / dt) : 0;
        else if (pedal === -1) a = speed > 0 ? -Math.min(BRAKE_ACCEL, speed / dt) : speed > -REVERSE_SPEED ? -Math.min(DRIVE_ACCEL * 0.6, (speed + REVERSE_SPEED) / dt) : 0;
        else a = (-(1 - ROLL_KEEP) * speed) / dt;
        // Past the top speed either way, the excess goes (a long hill down stays fast, never a blur).
        if (Math.abs(speed) > top) a -= (Math.sign(speed) * (Math.abs(speed) - top) * OVERSPEED_LOSS) / dt;
        const push = (a * dt * total) / down.length;
        b.vx += tx * push * b.invMass;
        b.vy += ty * push * b.invMass;
      }
      return;
    }
    if (pedal === 0) return;
    // (The wheels turn with the body in the air: `carTick`.)
    let spin = car.omega + pedal * TIP_ACCEL * dt;
    if (Math.abs(spin) > TIP_SPIN_MAX && Math.abs(spin) >= Math.abs(car.omega)) spin = Math.abs(car.omega) < TIP_SPIN_MAX ? Math.sign(spin) * TIP_SPIN_MAX : car.omega;
    car.omega = spin;
  }

  /**
   * The car body and its wheels after the contacts: the body turns at its spin; each wheel is held on its line through
   * the body (a stiff constraint across it, `CAR_PASSES` times, with the stops at `SUSPENSION_TRAVEL` either way of its
   * rest) and sprung along it (`SUSPENSION_K` and `SUSPENSION_DAMP` per unit of the body's mass, once a tick). The pushes
   * are shared between the wheel (a point) and the body (its mass and turning weight), so a wheel that lands first tips
   * the car, and the pull of the pedals moves the whole car.
   */
  private carTick(dt: number): void {
    const car = this.car;
    if (!car) return;
    const c = car.chassis;
    if (c.removed) {
      this.car = null;
      return;
    }
    c.angle += car.omega * dt;
    // In the air the car is one piece: each wheel on its line, its spring easing back to its rest, moving with the body
    // and its turn (so the pedals' turn is the whole car's). The springs and the lines work again from the first touch.
    if (car.wheels.every((w) => w.body.removed || w.body.sinceGround > GRIP_SECONDS)) {
      const ux = Math.cos(c.angle);
      const uy = Math.sin(c.angle);
      for (const w of car.wheels) {
        const b = w.body;
        if (b.removed) continue;
        const along = (b.x - (c.x + ux * w.ax)) * -uy + (b.y - (c.y + uy * w.ax)) * ux;
        const s = along + (w.s0 - along) * AIR_SETTLE;
        b.x = c.x + ux * w.ax - uy * s;
        b.y = c.y + uy * w.ax + ux * s;
        b.vx = c.vx - car.omega * (b.y - c.y);
        b.vy = c.vy + car.omega * (b.x - c.x);
      }
      return;
    }
    const push = (b: Body, rx: number, ry: number, nx: number, ny: number, impulse: number) => {
      b.vx += nx * impulse * b.invMass;
      b.vy += ny * impulse * b.invMass;
      c.vx -= nx * impulse * c.invMass;
      c.vy -= ny * impulse * c.invMass;
      car.omega -= ((rx * ny - ry * nx) * impulse) / car.inertia;
    };
    // The wheel's speed against the body's point under it, along (nx, ny); and how hard that is to change.
    const closing = (b: Body, rx: number, ry: number, nx: number, ny: number) => (b.vx - (c.vx - car.omega * ry)) * nx + (b.vy - (c.vy + car.omega * rx)) * ny;
    const weight = (b: Body, rx: number, ry: number, nx: number, ny: number) => b.invMass + c.invMass + (rx * ny - ry * nx) ** 2 / car.inertia;
    const frame = () => ({ ux: Math.cos(c.angle), uy: Math.sin(c.angle), dx: -Math.sin(c.angle), dy: Math.cos(c.angle) });
    // The springs, once.
    {
      const { ux, uy, dx, dy } = frame();
      for (const w of car.wheels) {
        const b = w.body;
        if (b.removed) continue;
        const rx = b.x - c.x;
        const ry = b.y - c.y;
        const along = (b.x - (c.x + ux * w.ax)) * dx + (b.y - (c.y + uy * w.ax)) * dy;
        const force = -(SUSPENSION_K * (along - w.s0) + SUSPENSION_DAMP * closing(b, rx, ry, dx, dy)) * c.mass;
        push(b, rx, ry, dx, dy, force * dt);
      }
    }
    for (let pass = 0; pass < CAR_PASSES; pass += 1) {
      const { ux, uy, dx, dy } = frame();
      for (const w of car.wheels) {
        const b = w.body;
        if (b.removed) continue;
        const rx = b.x - c.x;
        const ry = b.y - c.y;
        const ex = b.x - (c.x + ux * w.ax);
        const ey = b.y - (c.y + uy * w.ax);
        // Across the line: stiff.
        const side = ex * ux + ey * uy;
        push(b, rx, ry, ux, uy, -(closing(b, rx, ry, ux, uy) + (0.25 * side) / dt) / weight(b, rx, ry, ux, uy));
        // Along it: only at the stops.
        const along = ex * dx + ey * dy;
        const lo = w.s0 - SUSPENSION_TRAVEL;
        const hi = w.s0 + SUSPENSION_TRAVEL;
        if (along < lo) push(b, rx, ry, dx, dy, Math.max(0, -(closing(b, rx, ry, dx, dy) + (0.25 * (along - lo)) / dt) / weight(b, rx, ry, dx, dy)));
        else if (along > hi) push(b, rx, ry, dx, dy, Math.min(0, -(closing(b, rx, ry, dx, dy) + (0.25 * (along - hi)) / dt) / weight(b, rx, ry, dx, dy)));
      }
    }
    // What is left across the lines, moved out by mass (the body's place, not its turn).
    const { ux, uy } = frame();
    for (const w of car.wheels) {
      const b = w.body;
      if (b.removed) continue;
      const side = (b.x - (c.x + ux * w.ax)) * ux + (b.y - (c.y + uy * w.ax)) * uy;
      const share = b.invMass + c.invMass;
      if (share <= 0) continue;
      b.x -= ux * side * (b.invMass / share);
      b.y -= uy * side * (b.invMass / share);
      c.x += ux * side * (c.invMass / share);
      c.y += uy * side * (c.invMass / share);
    }
  }

  /** A rope of the level (neither end a thing with controls) is cut by a solid thing that crosses it faster than `CUT_SPEED`. */
  private cutTick(): void {
    if (!this.joints.length) return;
    const cut: JointLink[] = [];
    for (const j of this.joints) {
      if (j.kind !== 'rope' || j.a.removed || j.b.removed || this.controlled(j.a.thing) || this.controlled(j.b.thing)) continue;
      for (const o of this.bodies) {
        if (o.removed || o === j.a || o === j.b || o.invMass === 0 || !o.collides || o.vx * o.vx + o.vy * o.vy < CUT_SPEED * CUT_SPEED) continue;
        if (segmentDistance(o.x, o.y, j.a.x, j.a.y, j.b.x, j.b.y) <= Math.min(o.w, o.h) / 2) {
          cut.push(j);
          break;
        }
      }
    }
    if (!cut.length) return;
    this.joints = this.joints.filter((j) => !cut.includes(j));
    for (const j of cut) {
      for (const def of this.jointDefs) if (def.kind === 'rope' && ((def.a === j.a.thing && def.b === j.b.thing) || (def.a === j.b.thing && def.b === j.a.thing))) def.cut = true;
      this.tally.cuts += 1;
      this.outbox.push({ kind: 'cut', a: j.a.thing, b: j.b.thing });
      this.sound('pop');
    }
  }

  private controlled(thing: string): boolean {
    return (this.things.get(thing)?.control?.length ?? 0) > 0;
  }

  /** A thing whose body `breaks`, hit harder this tick than `BREAK_SPEED` for its weight, bursts; the card's `break` moments fire. */
  private breakTick(): void {
    for (const b of this.bodies) {
      if (b.removed || b.hero || !(b.impact && b.impact > 0)) continue;
      const body = this.traysOf(b.thing)?.body;
      if (!body?.breaks || b.impact <= BREAK_SPEED[body.weight ?? 'normal']) continue;
      this.remove(b, true);
      this.tally.breaks += 1;
      this.outbox.push({ kind: 'break', thing: b.thing });
      this.sound('pop');
      // v2.0 step 10c: what it leaves behind, where it broke.
      if (body.drops) this.dropAt(body.drops, b.x, b.y);
      (this.card.moments ?? []).forEach((m, i) => {
        if (m.when.on === 'break' && m.when.thing === b.thing && this.state === 'playing') this.fireMoment(m, i, { self: b });
      });
      if (this.state !== 'playing') return;
    }
  }

  /** `distance` counts: the hero's furthest point along the card from where it started, in metres (`UNITS_PER_METRE`). */
  private distanceTick(): void {
    const defs = this.countDefs.filter((c) => c.role === 'distance');
    const hero = defs.length ? this.hero() : null;
    if (!hero) return;
    const dir = this.run?.dir ?? 1;
    const metres = Math.floor(Math.max(0, dir * (hero.x - this.distanceFrom)) / UNITS_PER_METRE);
    // v2.0 step 13: the new metres are ADDED (was: the count set to the furthest metres when that is more): a distance count
    // goes on from what it had when the card began and keeps what a touch rule adds (a converted runner: its metres plus its coins).
    if (metres <= this.distanceCredit) return;
    const add = metres - this.distanceCredit;
    this.distanceCredit = metres;
    for (const def of defs) {
      this.changeCount(def.id, add);
      if (this.state !== 'playing') return;
    }
  }

  // -----------------------------------------------------------------------------------------
  // v2.0 step 10c: the snakes (a `slithers` body: a head, a body laid along its path, a light trail behind it)
  // -----------------------------------------------------------------------------------------
  /** The count a snake's length is: the first its thing carries (null: none, a fixed length). */
  private lengthCount(thing: string): string | null {
    return this.things.get(thing)?.counts?.[0] ?? null;
  }

  /** A snake's length when it comes, and the least a boost leaves it: its count's start (`SNAKE_LENGTH_DEFAULT` without one). */
  private lengthStart(thing: string): number {
    const id = this.lengthCount(thing);
    const def = id ? this.countDefs.find((c) => c.id === id) : undefined;
    return Math.max(1, Math.min(SNAKE_LENGTH_MAX, def ? def.start : SNAKE_LENGTH_DEFAULT));
  }

  /** The room between a snake's segments along its path. */
  private spacing(b: Body): number {
    return b.w * SEGMENT_SPACING;
  }

  /** A snake's head path laid straight behind it (oldest first, its head last), its body and trail on it. */
  private layPath(b: Body): void {
    const s = this.spacing(b);
    const n = (b.segs ?? 0) + TRAIL_POINTS + 1;
    const cos = Math.cos(b.angle);
    const sin = Math.sin(b.angle);
    const path: number[] = [];
    for (let i = n; i >= 0; i -= 1) path.push(b.x - cos * s * i, b.y - sin * s * i);
    this.heads.set(b.id, path);
    b.chain = this.chainOf(b, path);
    b.pchain = b.chain;
  }

  /**
   * The body and trail along the head's path: a point every `spacing` back from the head, the length and then
   * `TRAIL_POINTS` more; a path too short for them (a snake that just grew) leaves the rest at its oldest point, so the body
   * grows from the tail as the head moves on. The path behind what is needed is dropped.
   */
  private chainOf(b: Body, path: number[]): number[] {
    const s = this.spacing(b);
    const want = (b.segs ?? 0) + TRAIL_POINTS;
    const out: number[] = [];
    let i = path.length / 2 - 1;
    let px = path[i * 2] ?? b.x;
    let py = path[i * 2 + 1] ?? b.y;
    let need = s;
    while (out.length < want * 2 && i > 0) {
      const qx = path[(i - 1) * 2] ?? px;
      const qy = path[(i - 1) * 2 + 1] ?? py;
      const d = Math.hypot(qx - px, qy - py);
      if (d >= need && d > 0) {
        px += ((qx - px) * need) / d;
        py += ((qy - py) * need) / d;
        out.push(px, py);
        need = s;
      } else {
        need -= d;
        px = qx;
        py = qy;
        i -= 1;
      }
    }
    while (out.length < want * 2) out.push(px, py);
    if (i > 2) path.splice(0, (i - 2) * 2);
    return out;
  }

  /**
   * Once a tick before the bodies move: every snake turns (the hero by its steer, a forager by `forageSteer`), boosts while
   * its dash is held (shedding a length a `SHED_SECONDS` while it is longer than its start), moves at its speed along its
   * heading, and lays its body along its head's path. The hero's length is its count's; any other copy keeps its own.
   */
  private snakeTick(dt: number): void {
    const dial = paceOf(this.deck, this.card);
    const base = dial * SLITHER_SPEED_SHARE * this.pace;
    for (const b of this.bodies) {
      if (b.removed || b.kind !== 'slithers') continue;
      const path = this.heads.get(b.id);
      if (!path) continue;
      if (b.hero) {
        const id = this.lengthCount(b.thing);
        if (id) b.segs = Math.max(1, Math.min(SNAKE_LENGTH_MAX, this.counts.get(id) ?? b.segs ?? 1));
      }
      const forager = !b.hero && b.move?.does === 'forages';
      const steer = forager ? this.forageSteer(b, true) : b.steer;
      b.angle = wrapAngle(b.angle + steer * (forager ? FORAGE_TURN : SLITHER_TURN) * dt);
      const pace = forager ? (FORAGE_PACE[(this.things.get(b.thing)?.moves?.pace ?? 'normal') as keyof typeof FORAGE_PACE] ?? 1) : 1;
      let speed = base * pace;
      if (b.dashing > 0 && (b.segs ?? 0) > this.lengthStart(b.thing)) {
        speed *= BOOST;
        b.shed = (b.shed ?? 0) + dt;
        if (b.shed >= SHED_SECONDS - 1e-9) {
          b.shed -= SHED_SECONDS;
          this.shed(b);
        }
      } else b.shed = 0;
      b.vx = Math.cos(b.angle) * speed;
      b.vy = Math.sin(b.angle) * speed;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.facing = b.vx < 0 ? -1 : 1;
      b.driven = true;
      if (!this.traysOf(b.thing)?.body.breaks) this.keepInside(b);
      path.push(b.x, b.y);
      b.pchain = b.chain ?? [];
      b.chain = this.chainOf(b, path);
    }
  }

  /** A snake that does not break turns back from the arena's edge (the head kept inside, its heading mirrored). */
  private keepInside(b: Body): void {
    const W = this.arena?.w ?? WORLD.w;
    const H = this.arena?.h ?? WORLD.h;
    const r = b.w / 2;
    if (b.x < r || b.x > W - r) {
      b.x = Math.max(r, Math.min(W - r, b.x));
      b.angle = wrapAngle(Math.PI - b.angle);
    }
    if (b.y < r || b.y > H - r) {
      b.y = Math.max(r, Math.min(H - r, b.y));
      b.angle = wrapAngle(-b.angle);
    }
  }

  /** A boost's shed: one length less (the hero's count, another copy's own) and a copy of its `drops` thing at the tail. */
  private shed(b: Body): void {
    const n = b.segs ?? 0;
    const chain = b.chain ?? [];
    const id = b.hero ? this.lengthCount(b.thing) : null;
    if (id) this.changeCount(id, -1);
    b.segs = Math.max(1, n - 1);
    const drops = this.traysOf(b.thing)?.body.drops;
    if (drops) this.dropAt(drops, chain[(n - 1) * 2] ?? b.x, chain[(n - 1) * 2 + 1] ?? b.y, true);
  }

  /**
   * Where a snake wants to turn (-1 left to 1 right, a full steer): away from danger a look ahead (another snake's head or
   * body, the arena's edge: the side with less of it), else toward the nearest thing it eats within `FORAGE_SIGHT`, else
   * (`wander`, a forager's own tick) toward a heading it picks every few seconds from the run's stream. The preview's thumb
   * asks it for the hero without `wander`, so it never draws from the stream.
   */
  forageSteer(b: Body, wander = false): number {
    const look = FORAGE_LOOK + b.w / 2;
    const at = (a: number) => this.danger(b, b.x + Math.cos(a) * look, b.y + Math.sin(a) * look) + this.danger(b, b.x + Math.cos(a) * look * 0.5, b.y + Math.sin(a) * look * 0.5);
    // A dodge is kept for `DODGE_SECONDS` once begun (a forager's), so it never swings back into what it saw.
    const m = wander ? b.move : null;
    if (m && (m.dodge ?? 0) > 0) {
      m.dodge = Math.max(0, (m.dodge ?? 0) - TICK_S);
      return m.dodgeDir ?? 1;
    }
    if (at(b.angle) > 0) {
      const left = at(b.angle - 0.9) + at(b.angle - 1.7) / 2;
      const right = at(b.angle + 0.9) + at(b.angle + 1.7) / 2;
      const dir: -1 | 1 = left < right ? -1 : left > right ? 1 : b.id % 2 === 0 ? -1 : 1;
      if (m) {
        m.dodge = DODGE_SECONDS;
        m.dodgeDir = dir;
      }
      return dir;
    }
    let target: number | null = null;
    const food = this.nearestFood(b, FORAGE_SIGHT, true);
    if (food) target = Math.atan2(food.y - b.y, food.x - b.x);
    else if (wander && b.move) {
      const m = b.move;
      m.t += TICK_S;
      if (m.t >= WANDER_SECONDS * 4 || (m.hx === 1 && m.hy === 0)) {
        m.t = 0;
        const a = b.angle + this.rng.range(-1.2, 1.2);
        m.hx = Math.cos(a);
        m.hy = Math.sin(a);
      }
      target = Math.atan2(m.hy, m.hx);
    }
    if (target === null) return 0;
    return Math.max(-1, Math.min(1, wrapAngle(target - b.angle) * 2));
  }

  /** How dangerous a spot is for a snake: the arena's edge near it, another snake's head or body within `FORAGE_ROOM`. */
  private danger(self: Body, px: number, py: number): number {
    let d = 0;
    const W = this.arena?.w ?? WORLD.w;
    const H = this.arena?.h ?? WORLD.h;
    if (px < WALL_ROOM || py < WALL_ROOM || px > W - WALL_ROOM || py > H - WALL_ROOM) d += 10;
    for (const o of this.bodies) {
      if (o === self || o.removed || o.kind !== 'slithers' || !o.chain) continue;
      const room = FORAGE_ROOM + o.w / 2;
      const reach = (o.segs ?? 0) * this.spacing(o) + room;
      if (Math.abs(o.x - px) > reach || Math.abs(o.y - py) > reach) continue;
      if ((o.x - px) ** 2 + (o.y - py) ** 2 < room * room) {
        d += 3;
        continue;
      }
      const n = o.segs ?? 0;
      for (let i = 0; i < n; i += 2) {
        const dx = (o.chain[i * 2] ?? 0) - px;
        const dy = (o.chain[i * 2 + 1] ?? 0) - py;
        if (dx * dx + dy * dy < room * room) {
          d += 1;
          break;
        }
      }
    }
    return d;
  }

  /**
   * The nearest live thing `b` eats (its touch rules count up from it) within `sight`, or null; `safe`: the nearest whose
   * spot is clear of other snakes (of the three nearest), so a snake never dives at a berry beside another's body.
   */
  private nearestFood(b: Body, sight = FORAGE_SIGHT, safe = false): Body | null {
    const eats = this.food.get(b.thing);
    if (!eats) return null;
    const near: Array<{ o: Body; d: number }> = [];
    const max = sight * sight;
    for (const o of this.bodies) {
      if (o.removed || o === b || !eats.has(o.thing)) continue;
      const d = (o.x - b.x) ** 2 + (o.y - b.y) ** 2;
      if (d < max) near.push({ o, d });
    }
    near.sort((p, q) => p.d - q.d || p.o.id - q.o.id);
    if (!safe) return near[0]?.o ?? null;
    for (const { o } of near.slice(0, 3)) if (this.danger(b, o.x, o.y) === 0) return o;
    return null;
  }

  /**
   * After the moves: a snake that `breaks` breaks when its head meets another snake's body (never its own, never a head:
   * two heads meet each other's bodies a tick later) or the arena's wall. Every snake is read before any breaks, so two
   * that run into each other both go.
   */
  private snakeHits(): void {
    const W = this.arena?.w ?? WORLD.w;
    const H = this.arena?.h ?? WORLD.h;
    const broken: Body[] = [];
    for (const a of this.bodies) {
      if (a.removed || a.kind !== 'slithers' || !this.traysOf(a.thing)?.body.breaks) continue;
      const ra = a.w * HEAD_HIT;
      if (a.x < ra || a.y < ra || a.x > W - ra || a.y > H - ra) {
        broken.push(a);
        continue;
      }
      for (const o of this.bodies) {
        if (o === a || o.removed || o.kind !== 'slithers' || !o.chain) continue;
        const rs = o.w * SEGMENT_SHARE * 0.45;
        const n = o.segs ?? 0;
        const reach = n * this.spacing(o) + ra + rs;
        if (Math.abs(o.x - a.x) > reach || Math.abs(o.y - a.y) > reach) continue;
        const r2 = (ra + rs) * (ra + rs);
        let hit = false;
        for (let i = 0; i < n; i += 1) {
          const dx = (o.chain[i * 2] ?? 0) - a.x;
          const dy = (o.chain[i * 2 + 1] ?? 0) - a.y;
          if (dx * dx + dy * dy < r2) {
            hit = true;
            break;
          }
        }
        if (hit) {
          broken.push(a);
          break;
        }
      }
    }
    for (const b of broken) {
      this.snakeBreak(b);
      if (this.state !== 'playing') return;
    }
  }

  /** A snake breaks: it bursts and is gone, its `drops` thing left along its body (its length back as pellets), the card's `break` moments fire. */
  private snakeBreak(b: Body): void {
    const drops = this.traysOf(b.thing)?.body.drops;
    const chain = b.chain ?? [];
    const n = b.segs ?? 0;
    this.remove(b, true);
    this.heads.delete(b.id);
    this.tally.breaks += 1;
    this.outbox.push({ kind: 'break', thing: b.thing });
    this.sound(b.hero ? 'hurt' : 'pop');
    if (drops) for (let i = DROP_EVERY - 1; i < n; i += DROP_EVERY) this.dropAt(drops, chain[i * 2] ?? b.x, chain[i * 2 + 1] ?? b.y, true);
    (this.card.moments ?? []).forEach((m, i) => {
      if (m.when.on === 'break' && m.when.thing === b.thing && this.state === 'playing') this.fireMoment(m, i, { self: b });
    });
  }

  /**
   * A copy of `thing` left at (x, y) (its centre): a new copy within the card's on-screen cap; on a full card the copy of
   * it farthest from here and out of view moves here instead, so a drop is never lost to the cap. A snake's drops
   * (`recycle`) move a far copy first and make a new one only when none is out of view: the arena keeps the same pellets,
   * gathered where a snake broke, so the cap always has room for the snakes to come back.
   */
  private dropAt(thing: string, x: number, y: number, recycle = false): void {
    const trays = this.traysOf(thing);
    if (!trays) return;
    const size = sizeOf(trays.look.size, trays.body.is, trays.body.shape);
    if (recycle && this.recycle(thing, x, y)) return;
    if (this.liveCount() < CAPS.free.onScreen) {
      this.spawnAt(thing, 'here', { x: x - size.w / 2, y: y - size.h / 2 });
      return;
    }
    if (!recycle) this.recycle(thing, x, y);
  }

  /** The copy of `thing` farthest from (x, y) and out of view moves there (its home kept: it comes back there when eaten); false when none is out of view. */
  private recycle(thing: string, x: number, y: number): boolean {
    const cam = this.camera;
    let far: Body | null = null;
    let fd = -1;
    for (const o of this.bodies) {
      if (o.removed || o.thing !== thing || o.hero) continue;
      if (o.x > cam.x - 40 && o.x < cam.x + WORLD.w + 40 && o.y > cam.y - 40 && o.y < cam.y + WORLD.h + 40) continue;
      const d = (o.x - x) ** 2 + (o.y - y) ** 2;
      if (d > fd) {
        fd = d;
        far = o;
      }
    }
    if (!far) return false;
    far.x = x;
    far.y = y;
    far.px = x;
    far.py = y;
    return true;
  }

  /**
   * A spot (top-left) for a copy of `size` anywhere in a followed arena: out of the camera's view and, for a snake, at least
   * `SPAWN_CLEAR` from every snake's head; up to eight draws from the run's stream, else the last.
   */
  private arenaSpot(size: { w: number; h: number }, snake: boolean): { x: number; y: number } {
    const a = this.arena ?? { w: WORLD.w, h: WORLD.h };
    const cam = this.camera;
    let x = 0;
    let y = 0;
    for (let tries = 0; tries < 8; tries += 1) {
      x = this.rng.range(WALL_ROOM, a.w - WALL_ROOM - size.w);
      y = this.rng.range(WALL_ROOM, a.h - WALL_ROOM - size.h);
      const cx = x + size.w / 2;
      const cy = y + size.h / 2;
      const inView = cx > cam.x - 30 && cx < cam.x + WORLD.w + 30 && cy > cam.y - 30 && cy < cam.y + WORLD.h + 30;
      if (inView) continue;
      if (snake && this.bodies.some((o) => !o.removed && o.kind === 'slithers' && (o.x - cx) ** 2 + (o.y - cy) ** 2 < SPAWN_CLEAR * SPAWN_CLEAR)) continue;
      break;
    }
    return { x, y };
  }

  private aimInput(b: Body, e: Extract<SimInput, { kind: 'hdrag' }>): void {
    const onAim = this.aim !== null && this.aim.loaded === b.id;
    if (onAim && this.aim?.flight) return;
    if (e.phase === 'start') {
      if (this.aim && onAim) this.aim.pull = { x0: e.x, y0: e.y, x: e.x, y: e.y };
      return;
    }
    if (e.phase === 'move') {
      if (this.aim && onAim && this.aim.pull) {
        this.aim.pull.x = e.x;
        this.aim.pull.y = e.y;
        const whole = this.pullOf(this.aim.pull);
        // v2.0 step 18: a shot that lies where the last one stopped stays put while the finger pulls (a putt: the ball is
        // never pulled back into the ground it lies on); the dotted path shows the shot.
        if (this.card.kind === 'aim' && this.card.reload === 'rest') return;
        // v2.0 step 10b: a shot in a sling is held back a share of the pull (it stays in view; the launch takes the whole pull).
        const pull = this.sling ? { x: whole.x * SLING_HOLD, y: whole.y * SLING_HOLD } : whole;
        // The ball is held back along the pull, kept on the screen (the launch still takes the whole pull).
        b.x = Math.max(b.w / 2, Math.min(WORLD.w - b.w / 2, b.homeX - pull.x));
        // (v2.0 step 10b: never down into the ground strip at the world's foot: the shot leaves from above it.)
        b.y = Math.max(b.h / 2, Math.min(WORLD.h - GROUND_H - b.h / 2, b.homeY - pull.y));
        b.vx = 0;
        b.vy = 0;
        b.invMass = 0;
      }
      return;
    }
    // Release: the pull becomes the launch.
    const power = this.aim?.power ?? POWER.normal;
    const pull = this.aim && onAim && this.aim.pull ? this.pullOf(this.aim.pull) : this.pullOf({ x0: e.x - e.total, y0: e.y, x: e.x, y: e.y });
    if (this.aim && onAim) this.aim.pull = null;
    if (pull.x === 0 && pull.y === 0) return;
    this.launch(b, pull.x * power, pull.y * power);
  }

  /** The pull vector (where the ball is held back to, as a launch direction), capped at `AIM_PULL_MAX`. */
  private pullOf(p: { x0: number; y0: number; x: number; y: number }): { x: number; y: number } {
    let x = p.x0 - p.x;
    let y = p.y0 - p.y;
    const d = Math.sqrt(x * x + y * y);
    if (d > AIM_PULL_MAX) {
      x = (x / d) * AIM_PULL_MAX;
      y = (y / d) * AIM_PULL_MAX;
    }
    return { x, y };
  }

  private launch(b: Body, vx: number, vy: number): void {
    const rule = BODY_RULES[b.kind];
    b.invMass = rule.dynamic ? 1 / b.mass : 1;
    b.vx = vx;
    b.vy = vy;
    b.facing = vx < 0 ? -1 : 1;
    this.tally.launches += 1;
    if (this.aim && this.aim.loaded === b.id) {
      this.aim.flight = { since: 0, rest: 0 };
      // The shot flies free of its joints.
      this.joints = this.joints.filter((j) => j.a !== b && j.b !== b);
    }
  }

  /** Taps on an Ask card's pills, a Tell card's choices, a Dress card's options, a Beat card's notes. */
  private overlayInput(e: SimInput): boolean {
    if (this.beat) {
      if (e.kind === 'tap' || (e.kind === 'hold' && e.phase === 'start')) this.beatTap(e.x, e.kind === 'hold');
      return true;
    }
    // v2.0 step 10b: a card with rows takes every input (nothing drives off while it is dressed); a tap picks or confirms.
    if (this.dress && this.dress.rows) {
      if (e.kind !== 'tap' || this.dress.confirmed) return true;
      const hit = this.dressBoxes().find((b) => inBox(b.box, e.x, e.y));
      if (hit?.target.kind === 'part' && hit.target.id === 'dress-go') {
        this.dress.confirmed = true;
        this.dress.left = DRESS_CONFIRM_SECONDS;
        this.sound('pop');
      } else if (hit?.target.kind === 'part' && hit.target.id.startsWith('dress-r')) {
        const [row, index] = hit.target.id.slice('dress-r'.length).split('-').map(Number);
        this.dressPick(row ?? 0, index ?? 0, true);
      }
      return true;
    }
    if (e.kind !== 'tap') return false;
    if (this.ask && this.ask.style === 'tap' && !this.ask.reveal) {
      const hit = this.askBoxes().find((b) => inBox(b.box, e.x, e.y));
      if (hit && hit.target.kind === 'question' && hit.target.answer !== undefined) this.answer(hit.target.answer);
      return true;
    }
    if (this.tell) {
      const page = this.tellPage();
      const hit = this.tellBoxes().find((b) => inBox(b.box, e.x, e.y));
      if (hit && hit.target.kind === 'scene' && hit.target.choice !== undefined) {
        const to = page?.choices?.[hit.target.choice]?.to;
        if (to) this.turnPage(to);
      } else if ((page?.ending || page?.go) && this.tell.endingLeft !== null) this.tell.endingLeft = 0;
      else if (page && !page.choices?.length && !page.ending) this.finishCard(true);
      return true;
    }
    if (this.dress && this.dress.picked === null) {
      const hit = this.dressBoxes().find((b) => inBox(b.box, e.x, e.y));
      if (hit && hit.target.kind === 'part') this.pick(Number(hit.target.id.split('-')[1]) - 1);
      return true;
    }
    return false;
  }

  // -----------------------------------------------------------------------------------------
  // Edges and the card kinds
  // -----------------------------------------------------------------------------------------
  private edges(): void {
    const card = this.card;
    const hero = this.hero();
    if (card.kind === 'run' && this.run) {
      const r = this.run;
      for (const b of this.bodies) {
        if (b.removed) continue;
        // v2.0 step 10b: on a `camera: follow` card the world goes up and down with the camera: a thing falls off two screens under it.
        const below = this.follows ? this.camera.y + WORLD.h * 2 : BELOW;
        const fellOff = r.axis === 'x' ? b.y - b.h / 2 > below : b.x + b.w / 2 < 0 || b.x - b.w / 2 > WORLD.w;
        if (!fellOff) continue;
        if (b.hero) {
          this.ouch(b, true);
          if (r.axis === 'x') {
            b.y = -b.h;
            b.vy = 0;
          } else b.x = WORLD.w / 2;
        } else this.remove(b);
      }
      if (hero) this.laps(hero);
      return;
    }
    const mode = card.kind === 'arena' ? (card.edges ?? 'walls') : card.kind === 'aim' ? 'open' : 'walls';
    // v2.0 step 10c: a followed arena's walls are its own size's.
    const W = this.arena?.w ?? WORLD.w;
    const H = this.arena?.h ?? BELOW;
    for (const b of this.bodies) {
      if (b.removed || b.invMass === 0) continue;
      const half = b.w / 2;
      if (mode === 'walls') {
        if (b.x < half) {
          b.x = half;
          if (b.vx < 0) b.vx = -b.vx * b.restitution;
        } else if (b.x > W - half) {
          b.x = W - half;
          if (b.vx > 0) b.vx = -b.vx * b.restitution;
        }
        if (b.y < b.h / 2 && !b.gravity) {
          b.y = b.h / 2;
          if (b.vy < 0) b.vy = -b.vy * b.restitution;
        }
        if (b.y - b.h / 2 > H) {
          if (b.hero) {
            this.ouch(b, true);
            b.x = b.homeX;
            b.y = b.homeY;
            b.vx = 0;
            b.vy = 0;
          } else this.remove(b);
        } else if (b.y > H - b.h / 2 && !b.gravity && card.kind === 'arena') {
          b.y = H - b.h / 2;
          if (b.vy > 0) b.vy = -b.vy * b.restitution;
        }
      } else if (mode === 'wrap') {
        if (b.x < -half) b.x += WORLD.w + b.w;
        else if (b.x > WORLD.w + half) b.x -= WORLD.w + b.w;
        if (b.y < -b.h / 2) b.y += WORLD.h + b.h;
        else if (b.y > WORLD.h + b.h / 2) b.y -= WORLD.h + b.h;
      } else {
        const out = b.x + half < -WORLD.w / 2 || b.x - half > WORLD.w * 1.5 || b.y - b.h / 2 > BELOW || b.y + b.h / 2 < -WORLD.h;
        if (!out) continue;
        if (b.hero && card.kind !== 'aim') {
          this.ouch(b, true);
          b.x = b.homeX;
          b.y = b.homeY;
          b.vx = 0;
          b.vy = 0;
        } else if (this.aim && this.aim.loaded === b.id) this.shotOver(true);
        else this.remove(b);
      }
    }
  }

  /** A Run card loops its placements every lap: the next lap is laid ahead, the lap behind is cleared. */
  private laps(hero: Body): void {
    const r = this.run as RunState;
    const progress = r.dir * (r.axis === 'x' ? hero.x : hero.y);
    const screen = r.axis === 'x' ? WORLD.w : WORLD.h;
    if (progress >= (r.lap + 1) * r.lapLength - screen) {
      r.lap += 1;
      this.card.put.forEach((p, i) => {
        // (v2.0 step 10b: nor the hero's own parts: a thing a joint ties to a controlled thing, a rider that goes with the hero.)
        if (this.controlled(p.of) || this.ridesWithHero(p.of)) return;
        const shift = r.dir * r.lap * r.lapLength;
        const made = this.makeBody(p.of, p.x + (r.axis === 'x' ? shift : 0), p.y + (r.axis === 'y' ? shift : 0), i, r.lap, p.flip === true);
        if (made) this.lightUp(made);
      });
      this.tieJoints();
    }
    for (const b of this.bodies) {
      if (b.removed || b.hero) continue;
      // v2.0 step 10b: a traced ground stays while any of it is ahead (its far end, not its box).
      const at = b.outline?.length && r.axis === 'x' ? outlineReach(b.outline, r.dir) * r.dir : r.dir * (r.axis === 'x' ? b.x : b.y);
      if (at < progress - screen * 1.5) this.remove(b);
    }
  }

  /** v2.0 step 10b: a thing that is the hero's part: tied by a joint of the card to a controlled thing, or riding with the hero. */
  private ridesWithHero(thing: string): boolean {
    if (this.things.get(thing)?.moves?.does === 'with-you') return true;
    return this.jointDefs.some((j) => (j.a === thing && this.controlled(j.b)) || (j.b === thing && this.controlled(j.a)));
  }

  private kindTick(dt: number): void {
    if (this.aim) this.aimTick(dt);
    if (this.ask) this.askTick(dt);
    if (this.tell && this.tell.endingLeft !== null) {
      this.tell.endingLeft -= dt;
      // (v2.0 step 18: a page that goes into play wins the story and goes to its card.)
      const page = this.tellPage();
      if (this.tell.endingLeft <= 0) this.finishCard(page?.ending === 'good' || page?.go !== undefined, page?.go ? (this.deck.cards.find((c) => c.id === page.go) ?? null) : undefined);
    }
    if (this.dress && (this.dress.picked !== null || this.dress.confirmed)) {
      this.dress.left -= dt;
      if (this.dress.left <= 0) this.finishCard(true);
    }
    if (this.beat) this.beatTick();
  }

  private aimTick(dt: number): void {
    const a = this.aim as AimState;
    const ball = this.bodies.find((b) => b.id === a.loaded);
    if (!ball) return;
    if (ball.removed) {
      // A touch rule took the shot itself (`other: vanishes` on the crate's side): the shot is over.
      if (a.flight) this.shotOver();
      return;
    }
    // v2.0 step 10b: a shot in a sling sits in it, still, until the pull (which holds it itself) or the launch.
    // (v2.0 step 18: so does a shot that waits where the last one lay: it never rolls off down a slope before the pull.)
    const lies = this.card.kind === 'aim' && this.card.reload === 'rest';
    if (!a.flight && !a.pull && ((this.sling && !this.sling.removed) || lies)) {
      ball.x = ball.homeX;
      ball.y = ball.homeY;
      ball.vx = 0;
      ball.vy = 0;
      ball.invMass = 0;
    }
    if (a.flight) {
      a.flight.since += dt;
      const speed = Math.abs(ball.vx) + Math.abs(ball.vy);
      a.flight.rest = speed < 20 ? a.flight.rest + dt : 0;
      if (a.flight.since >= SHOT_MAX_SECONDS || a.flight.rest >= SHOT_REST_SECONDS) this.shotOver();
    }
  }

  /**
   * A shot ends: the next one is loaded, or the card is lost when the goal was not met. (v2.0 step 18: on a card that
   * reloads where the shot came to rest, the next one waits there, unless it left the world: then where the last one waited.)
   */
  private shotOver(out = false): void {
    const a = this.aim as AimState;
    if (!a.flight) return;
    a.flight = null;
    a.shots -= 1;
    const ball = this.bodies.find((b) => b.id === a.loaded);
    if (this.goalMet()) {
      this.finishCard(true);
      return;
    }
    if (a.shots <= 0) {
      this.finishCard(false);
      return;
    }
    if (ball) {
      if (this.card.kind === 'aim' && this.card.reload === 'rest' && !out && !ball.removed) {
        ball.homeX = ball.x;
        ball.homeY = ball.y;
      }
      ball.removed = false;
      ball.x = ball.homeX;
      ball.y = ball.homeY;
      ball.px = ball.x;
      ball.py = ball.y;
      ball.vx = 0;
      ball.vy = 0;
      ball.invMass = BODY_RULES[ball.kind].dynamic ? 1 / ball.mass : 0;
      this.tieJoints();
      this.lightUp(ball);
    }
  }

  private askCard() {
    return this.card.kind === 'ask' ? this.card : null;
  }

  private askQuestion(index: number): void {
    const card = this.askCard();
    const a = this.ask;
    if (!card || !a) return;
    a.index = index;
    a.reveal = null;
    a.timeLeft = a.timer > 0 ? a.timer : null;
    for (const id of a.platforms) {
      const b = this.bodies.find((x) => x.id === id);
      if (b) this.remove(b);
    }
    a.platforms = [];
    const q = card.questions[index];
    if (!q) return;
    if (a.style === 'jump') {
      const n = q.answers.length;
      const w = Math.min(96, (WORLD.w - 24 * (n + 1)) / n);
      for (let i = 0; i < n; i += 1) {
        const x = 24 + i * (w + 24) + (WORLD.w - (n * w + (n + 1) * 24)) / 2;
        const b: Body = {
          ...this.blank(),
          id: this.nextId++,
          thing: ANSWER_THING,
          put: -1,
          x: x + w / 2,
          y: 440 + 12,
          px: x + w / 2,
          py: 452,
          w,
          h: 24,
          baseW: w,
          baseH: 24,
          homeX: x + w / 2,
          homeY: 452,
        };
        this.bodies.push(b);
        a.platforms.push(b.id);
      }
      const hero = this.hero();
      if (hero) {
        hero.x = hero.homeX;
        hero.y = hero.homeY;
        hero.vx = 0;
        hero.vy = 0;
      }
    }
  }

  private blank(): Body {
    return {
      id: 0,
      thing: '',
      put: -1,
      x: 0,
      y: 0,
      px: 0,
      py: 0,
      vx: 0,
      vy: 0,
      w: 1,
      h: 1,
      baseW: 1,
      baseH: 1,
      shape: 'box',
      kind: 'still',
      mass: 1,
      invMass: 0,
      restitution: 0,
      friction: 0,
      drag: 0,
      gravity: false,
      collides: true,
      gravitySign: 1,
      angle: 0,
      facing: 1,
      grounded: false,
      driven: false,
      sinceGround: 1,
      spawner: null,
      removed: false,
      move: null,
      ducking: 0,
      dashing: 0,
      floating: false,
      steer: 0,
      carriedBy: null,
      safe: 0,
      squash: 0,
      solidWhile: null,
      lit: false,
      hero: false,
      homeX: 0,
      homeY: 0,
      outline: null,
      lap: 0,
      mode: null,
    };
  }

  private askTick(dt: number): void {
    const a = this.ask as AskState;
    const card = this.askCard();
    if (!card) return;
    if (a.reveal) {
      a.reveal.left -= dt;
      if (a.reveal.left > 0) return;
      // (v2.0 step 13: `pass: 0` plays every question, as a converted quiz does: never won early.)
      if (a.pass > 0 && a.rights >= a.pass) {
        this.finishCard(true);
        return;
      }
      if (a.index + 1 >= card.questions.length) {
        this.finishCard(a.rights >= a.pass);
        return;
      }
      this.askQuestion(a.index + 1);
      return;
    }
    if (a.timeLeft !== null) {
      a.timeLeft -= dt;
      if (a.timeLeft <= 0) {
        this.answer(-1);
        return;
      }
    }
    if (a.style === 'jump') {
      const hero = this.hero();
      if (!hero || !hero.grounded) return;
      for (let i = 0; i < a.platforms.length; i += 1) {
        const p = this.bodies.find((b) => b.id === a.platforms[i]);
        if (p && !p.removed && touches(hero, { ...p, h: p.h + 4 }) && hero.y < p.y) {
          this.answer(i);
          return;
        }
      }
    }
  }

  private answer(index: number): void {
    const a = this.ask as AskState;
    const card = this.askCard();
    const q = card?.questions[a.index];
    if (!q) return;
    const right = index === q.right;
    a.reveal = { answer: index, right, left: REVEAL_SECONDS };
    if (right) {
      a.rights += 1;
      const target = this.countDefs.find((c) => c.id === 'right') ?? this.countDefs.find((c) => c.role === 'score');
      if (target) this.changeCount(target.id, 1);
      this.sound('pickup');
    } else {
      const lives = this.countDefs.find((c) => c.role === 'lives');
      if (lives) this.changeCount(lives.id, -1);
      const p = index >= 0 ? this.bodies.find((b) => b.id === a.platforms[index]) : undefined;
      if (p) this.remove(p, true);
      this.sound('hurt');
      // v2.0 step 12: a wrong answer (or the clock) is a miss: the card's `miss` rule cards.
      if (this.state === 'playing' && this.ask === a) this.missed();
    }
  }

  private tellPage() {
    return this.card.kind === 'tell' && this.tell ? (this.card.pages.find((p) => p.id === this.tell?.page) ?? null) : null;
  }

  private turnPage(to: string): void {
    const t = this.tell as TellState;
    t.page = to;
    const page = this.tellPage();
    t.endingLeft = page?.ending || page?.go ? ENDING_SECONDS : null;
    this.sound('blip');
  }

  private pick(index: number): void {
    const d = this.dress as DressState;
    const card = this.card.kind === 'dress' ? this.card : null;
    const option = card?.options[index];
    if (!card || !option) return;
    d.picked = index;
    d.left = DRESS_SECONDS;
    this.looks.set(card.thing, option.look);
    for (const b of this.bodies) if (b.thing === card.thing && !b.removed) this.reskin(b);
    this.sound('pop');
  }

  /** v2.0 step 10b: a row's pick on a card with rows: the row's thing wears that look from now on (its live copies at once). */
  private dressPick(row: number, index: number, heard: boolean): void {
    const d = this.dress;
    const option = d?.rows?.[row]?.options[index];
    if (!d?.rows || !option) return;
    const thing = d.rows[row]?.thing ?? '';
    d.picks[row] = index;
    this.looks.set(thing, option.look);
    for (const b of this.bodies) if (b.thing === thing && !b.removed) this.reskin(b);
    if (heard) this.sound('pop');
  }

  private beatTap(x: number, hold: boolean): void {
    const b = this.beat as BeatState;
    const lane = Math.max(0, Math.min(b.lanes - 1, Math.floor(x / (WORLD.w / b.lanes))));
    let best: BeatNote | null = null;
    for (const n of b.notes) {
      if (n.state !== 'coming' || n.lane !== lane) continue;
      const off = Math.abs(n.t - this.cardTime);
      if (off <= b.window && (!best || off < Math.abs(best.t - this.cardTime))) best = n;
    }
    if (best && (hold || best.hold === 0)) {
      best.state = 'hit';
      const score = this.countDefs.find((c) => c.role === 'score');
      if (score) this.changeCount(score.id, 1);
      this.sound('pickup');
      return;
    }
    this.beatMiss();
  }

  private beatMiss(): void {
    const b = this.beat as BeatState;
    b.misses += 1;
    this.sound('hurt');
    // v2.0 step 12: the card's `miss` rule cards first (one may end or change the card).
    this.missed();
    if (this.state !== 'playing' || this.beat !== b) return;
    if (b.misses >= b.missesMax) this.finishCard(false);
  }

  /**
   * v2.0 step 12: the player missed on this card (a Beat card's note or stray tap, an Ask card's wrong answer or clock): the
   * card's `miss` moments whose number this miss reaches (with `every`, each time the misses reach a multiple of it).
   */
  private missed(): void {
    this.missesNow += 1;
    const card = this.card;
    (card.moments ?? []).forEach((m, i) => {
      if (m.when.on !== 'miss' || this.state !== 'playing' || this.card !== card) return;
      const times = m.when.times;
      if (this.missesNow === times || (m.every === true && this.missesNow % times === 0)) this.fireMoment(m, i, {});
    });
  }

  private beatTick(): void {
    const b = this.beat as BeatState;
    for (const n of b.notes) {
      if (n.state === 'coming' && this.cardTime > n.t + b.window) {
        n.state = 'missed';
        this.beatMiss();
        // (v2.0 step 12: a `miss` rule card may have moved the run to another card.)
        if (this.state !== 'playing' || this.beat !== b) return;
      }
    }
    if (b.notes.every((n) => n.state !== 'coming')) this.finishCard(true);
  }

  // -----------------------------------------------------------------------------------------
  // Touch rules, moments, effects
  // -----------------------------------------------------------------------------------------
  private touchesTick(): void {
    const now = new Set<string>();
    const live = this.bodies.filter((b) => !b.removed && b.thing !== ANSWER_THING);
    for (let i = 0; i < live.length; i += 1) {
      const a = live[i] as Body;
      for (let j = i + 1; j < live.length; j += 1) {
        const b = live[j] as Body;
        if (!this.meets(a, b)) continue;
        const key = `${a.id}:${b.id}`;
        now.add(key);
        if (this.touching.has(key)) continue;
        this.onTouch(a, b);
        if (this.state !== 'playing') return;
      }
    }
    this.touching.clear();
    for (const k of now) this.touching.add(k);
  }

  /** Whether two things touch: their boxes overlap, or (v2.0 step 10b) one is a traced ground and the other's circle meets its line. */
  private meets(a: Body, b: Body): boolean {
    if (a.outline && !b.outline) return outlineMeets(b, a.outline);
    if (b.outline && !a.outline) return outlineMeets(a, b.outline);
    return touches(a, b);
  }

  private onTouch(a: Body, b: Body): void {
    this.tally.touches += 1;
    this.outbox.push({ kind: 'touch', a: a.thing, b: b.thing });
    for (const [self, other] of [
      [a, b],
      [b, a],
    ] as const) {
      const rules = this.things.get(self.thing)?.touch ?? [];
      for (const rule of rules) {
        if (rule.with !== other.thing || self.removed || other.removed) continue;
        // v2.0 step 10: a rule on one face of the other thing (the runner's block: its side kills, its top is a floor).
        if (rule.face && faceOf(self, other) !== rule.face) continue;
        this.runEffect(rule.then, { self, other });
        if (this.state !== 'playing') return;
        const fate = FATE_RULES[rule.other ?? 'stays'];
        if (fate.removes) {
          if (fate.back) this.returns.push({ thing: other.thing, x: other.homeX - other.baseW / 2, y: other.homeY - other.baseH / 2, put: other.put, lap: other.lap, at: this.cardTime + RETURN_SECONDS });
          this.remove(other, true);
          this.sound('pop');
        } else if (fate.follows && !other.hero) {
          other.move = { does: 'with-you', pathId: null, play: 'repeat', pace: 0, t: 0, started: false, done: false, hx: 0, hy: 0, ox: 0, oy: 0 };
          other.invMass = 0;
          other.gravity = false;
        }
      }
    }
    (this.card.moments ?? []).forEach((m, i) => {
      if (m.when.on !== 'touch') return;
      const w = m.when;
      if ((w.a === a.thing && w.b === b.thing) || (w.a === b.thing && w.b === a.thing)) this.fireMoment(m, i, { self: w.a === a.thing ? a : b, other: w.a === a.thing ? b : a });
    });
  }

  private fireMoment(m: Moment, index: number, ctx: { self?: Body; other?: Body }): void {
    const key = `${this.card.id}#${index}`;
    if (m.every) {
      if (m.when.on === 'start' || m.when.on === 'time') {
        if (this.firedVisit.has(key)) return;
        this.firedVisit.add(key);
      }
    } else {
      if (this.firedRun.has(key)) return;
      this.firedRun.add(key);
    }
    this.tally.moments += 1;
    this.outbox.push({ kind: 'moment', card: this.card.id, index });
    this.runEffect(m.then, ctx);
  }

  private momentsTick(): void {
    (this.card.moments ?? []).forEach((m, i) => {
      if (m.when.on === 'time' && this.cardTime >= m.when.seconds) this.fireMoment(m, i, {});
    });
  }

  private changeCount(id: string, by: number): void {
    const def = this.countDefs.find((c) => c.id === id);
    if (!def) return;
    const before = this.counts.get(id) ?? def.start;
    let value = before + by;
    if (def.max !== undefined && value > def.max) value = def.max;
    if (ROLE_RULES[def.role].losesAtZero && value < 0) value = 0;
    if (value === before) return;
    this.counts.set(id, value);
    this.outbox.push({ kind: 'count', id, value });
    // (v2.0 step 19: a battery topped up: a refill, for the e2e.)
    if (def.role === 'battery' && value > before) this.tally.refills += 1;
    // v2.0 step 10: without a score count, the progress count is the score the feed gets.
    // (v2.0 step 10b: then the distance count, without a score or a progress count.)
    const scored = def.role === 'score' || (def.role === 'progress' && !this.countDefs.some((c) => c.role === 'score')) || (def.role === 'distance' && !this.countDefs.some((c) => c.role === 'score' || c.role === 'progress'));
    if (scored) this.outbox.push({ kind: 'score', score: value });
    (this.card.moments ?? []).forEach((m, i) => {
      if (m.when.on !== 'count' || m.when.count !== id) return;
      const r = m.when.reaches;
      const crossed = value === r || (before < r && value > r) || (before > r && value < r);
      if (crossed) this.fireMoment(m, i, {});
    });
    // v2.0 step 21: the run's highest value of a kept count, and "beats your best": the count passes the best kept before this
    // run (a game with no best yet has none to beat: the first run never beats it).
    if (this.bestIds.has(id) && value > (this.peaks.get(id) ?? -Infinity)) this.peaks.set(id, value);
    const best = this.bests.get(id);
    if (best !== undefined && before <= best && value > best) {
      (this.card.moments ?? []).forEach((m, i) => {
        if (m.when.on === 'best' && m.when.count === id) this.fireMoment(m, i, {});
      });
    }
    if (this.state !== 'playing') return;
    if (ROLE_RULES[def.role].losesAtZero && value <= 0) this.finishCard(false);
  }

  private goalMet(): boolean {
    const goal = this.card.goal;
    if (!goal) return false;
    switch (goal.kind) {
      case 'survive':
        return this.cardTime >= goal.seconds;
      case 'collect':
        return (this.counts.get(goal.count) ?? 0) >= goal.to;
      case 'reach': {
        const hero = this.hero();
        if (!hero) return false;
        return this.bodies.some((b) => b.thing === goal.thing && !b.removed && b !== hero && touches(hero, b));
      }
      case 'clear':
        return this.live(goal.thing) === 0 && !this.returns.some((r) => r.thing === goal.thing);
      default:
        return false;
    }
  }

  private goalsTick(): void {
    if (this.goalMet()) {
      this.finishCard(true);
      return;
    }
    if (this.card.limit !== undefined && this.cardTime >= this.card.limit) this.finishCard(false);
  }

  private runEffect(effect: Effect, ctx: { self?: Body; other?: Body }): void {
    const hero = this.hero();
    const target = ctx.self ?? hero;
    switch (effect.do) {
      case 'count':
        // v2.0 step 10c: a snake that is not the hero keeps its own length: a count it carries changes its own copy.
        if (ctx.self && !ctx.self.hero && ctx.self.kind === 'slithers' && this.lengthCount(ctx.self.thing) === effect.count) {
          ctx.self.segs = Math.max(1, Math.min(SNAKE_LENGTH_MAX, (ctx.self.segs ?? 0) + effect.by));
          return;
        }
        this.changeCount(effect.count, effect.by);
        if (effect.by > 0) this.sound('pickup');
        return;
      case 'ouch':
        if (target) this.ouch(target, false, ctx.other);
        return;
      case 'bounce':
        if (target) {
          target.vy = -VERB_RULES.jump.speed * 0.8 * target.gravitySign;
          target.grounded = false;
          target.dashing = 0;
          this.sound('boing');
        }
        return;
      case 'carry':
        if (ctx.other && ctx.self && !ctx.other.hero) this.carry(ctx.other, ctx.self);
        return;
      case 'open':
        for (const b of this.bodies) if (b.thing === effect.thing && !b.removed) this.remove(b, true);
        this.sound('pop');
        return;
      case 'say':
        this.say = { line: effect.line, left: SAY_SECONDS };
        this.outbox.push({ kind: 'say', line: effect.line });
        this.sound('blip');
        return;
      case 'go': {
        const card = this.deck.cards.find((c) => c.id === effect.card);
        if (card) this.finishCard(true, card);
        return;
      }
      case 'win':
        this.finishCard(true);
        return;
      case 'lose':
        this.finishCard(false);
        return;
      case 'solid': {
        const who = ctx.other ?? ctx.self;
        if (!who) return;
        if (effect.while) who.solidWhile = effect.while;
        else {
          who.kind = 'still';
          who.invMass = 0;
          who.gravity = false;
          who.collides = true;
          who.vx = 0;
          who.vy = 0;
        }
        return;
      }
      case 'light': {
        const thing = effect.thing ?? ctx.self?.thing ?? hero?.thing;
        if (!thing) return;
        // The thing's switch for the copies made later (spawned, returned, the next lap).
        const def = (this.card.lights ?? []).find((l) => l.thing === thing);
        const was = this.switched.get(thing) ?? def?.lit !== false;
        this.switched.set(thing, effect.set === 'toggle' ? !was : effect.set === 'on');
        for (const l of this.lights) {
          if (l.thing !== thing) continue;
          const lit = effect.set === 'toggle' ? !l.lit : effect.set === 'on';
          if (lit === l.lit) continue;
          const before = l.lit || l.shone;
          l.lit = lit;
          const now = l.lit || l.shone;
          if (before === now) continue;
          const body = this.bodies.find((b) => b.id === l.body);
          if (body) body.lit = now;
          this.lightChanged(thing, now);
        }
        this.rankLights();
        return;
      }
      case 'speed':
        this.pace *= SPEED_CHANGE[effect.to];
        return;
      case 'sky':
        this.sky = effect.to;
        return;
      case 'music':
        this.music = effect.to;
        this.outbox.push({ kind: 'music', to: effect.to });
        return;
      case 'slowmo':
        this.slowmoLeft = effect.seconds;
        return;
      case 'spawn':
        for (let i = 0; i < (effect.count ?? 1); i += 1) {
          const made = ctx.other ? this.spawnAt(effect.thing, 'here', { x: ctx.other.x - 32, y: ctx.other.y - 32 }) : this.spawnAt(effect.thing, 'top', null);
          if (made) this.sound('pop');
        }
        return;
      case 'spawner': {
        const s = this.spawners.find((x) => x.id === effect.spawner);
        if (s) s.on = effect.set === 'on';
        return;
      }
      case 'mode':
        this.modes.set(effect.thing, effect.mode);
        for (const b of this.bodies) if (b.thing === effect.thing && !b.removed) this.reskin(b);
        return;
      case 'darkness':
        // v2.0 step 10: the Darkness dial for the rest of the visit (the flyer's night falls with the score).
        this.darknessNow = effect.to;
        this.darkPct = null;
        return;
      default:
        return;
    }
  }

  /** A thing's live copies take its current trays (a mode, a Dress pick) where they stand. */
  private reskin(b: Body): void {
    const made = this.makeBody(b.thing, b.x - b.w / 2, b.y - b.h / 2, b.put, b.lap, b.facing === -1);
    if (!made) return;
    this.bodies.pop();
    const keep = { id: b.id, vx: b.vx, vy: b.vy, hero: b.hero, lit: b.lit, carriedBy: b.carriedBy, safe: b.safe, lap: b.lap, homeX: b.homeX, homeY: b.homeY, px: b.px, py: b.py };
    // (v2.0 step 10c: a snake keeps its length, heading and path; the copy's own path goes.)
    const snake = b.kind === 'slithers' && made.kind === 'slithers' ? { segs: b.segs, angle: b.angle, chain: b.chain, pchain: b.pchain } : {};
    this.heads.delete(made.id);
    Object.assign(b, made, keep, snake, { mode: this.modes.get(b.thing) ?? null });
    b.y = made.y - (made.h - b.h) / 2;
  }

  private ouch(b: Body, fell: boolean, from?: Body): void {
    if (b.safe > 0 && !fell) return;
    this.tally.ouches += 1;
    b.safe = OUCH_SAFE_SECONDS;
    this.hitStop = HIT_STOP_SECONDS;
    this.sound('hurt');
    if (from && !fell) {
      const away = b.x < from.x ? -1 : 1;
      b.vx = away * OUCH_KNOCK * 0.5;
      b.vy = -OUCH_KNOCK * 0.6 * b.gravitySign;
    }
    const lives = this.countDefs.find((c) => c.role === 'lives');
    if (lives) this.changeCount(lives.id, -1);
  }

  // -----------------------------------------------------------------------------------------
  // Spawners, returns, caps
  // -----------------------------------------------------------------------------------------
  private spawnersTick(dt: number): void {
    const chaos = chaosOf(this.deck, this.card);
    for (const s of this.spawners) {
      if (!s.on) continue;
      if (s.beat && s.lay) {
        this.layTick(s);
        if (this.state !== 'playing') return;
        continue;
      }
      if (s.beat) {
        s.beatT += dt;
        const tap = s.beat[s.beatAt];
        if (!tap) {
          s.beatAt = 0;
          s.beatT = -1;
          continue;
        }
        if (s.beatT < tap.t) continue;
        if (this.spawnFrom(s)) s.beatAt += 1;
        continue;
      }
      s.next -= dt * this.pace;
      if (s.next > 0) continue;
      if (this.spawnFrom(s)) s.next = s.period * (1 + (chaos > 0 ? chaos * (this.rng.next() * 2 - 1) : 0));
    }
  }

  /**
   * v2.0 step 10, the rhythm runner's level: a beat spawner from the side ahead of a sideways Run card LAYS each tap's
   * copy on the hero's track, out of view, where the hero's centre will be a jump's apex after the tap (`jumpApex`; 0
   * without a jump verb: the hero meets it on the tap), moved along the track by `at.x` and at the height `at.y` (top
   * edge, world units; absent: a random height). A held tap lays a row as long as the hold; a pair spawner lays a pair.
   * Taps already passed are skipped; after the last tap the beat starts again one mean step later.
   */
  private layTick(s: SpawnerState): void {
    const hero = this.hero();
    const r = this.run;
    const taps = s.beat;
    if (!hero || !r || !taps?.length) return;
    const speed = paceOf(this.deck, this.card) * this.pace;
    const lead = this.jumpApex(hero);
    const trays = this.traysOf(s.thing);
    if (!trays || speed <= 0) return;
    const size = sizeOf(trays.look.size, trays.body.is, trays.body.shape);
    const edge = this.camera.x + (r.dir === 1 ? WORLD.w : 0);
    for (let guard = 0; guard < 64; guard += 1) {
      const tap = taps[s.beatAt];
      if (!tap) {
        s.beatBase += s.cycle;
        s.beatAt = 0;
        continue;
      }
      const ahead = (s.beatBase + tap.t + lead - this.cardTime) * speed + (s.at?.x ?? 0);
      if (ahead < 0) {
        s.beatAt += 1;
        continue;
      }
      const cx = hero.x + r.dir * ahead;
      if (r.dir * (cx - edge) - size.w / 2 > LAY_MARGIN) return;
      const copies = Math.max(1, Math.round((tap.hold * speed) / size.w) + (tap.hold > 0 ? 1 : 0));
      // A row the caps cut short goes on from where it stopped (`rowAt`), never laid twice.
      for (; s.rowAt < copies; s.rowAt += 1) {
        const x = cx + r.dir * s.rowAt * size.w - size.w / 2;
        if (!(s.gap ? this.spawnPair(s, x) : this.layOne(s, x, size.h))) return;
      }
      s.rowAt = 0;
      s.beatAt += 1;
    }
  }

  /** One laid copy (`layTick`) with its left edge at `x`, within the caps (false: it waits). */
  private layOne(s: SpawnerState, x: number, h: number): boolean {
    if (this.mine(s) >= s.cap) return false;
    // (v2.0 step 19: a drifting beat lays its copies at drifting heights.)
    if (s.drift && this.liveCount() >= CAPS.free.onScreen) return false;
    const drifted = s.drift ? this.driftHeight(s) : null;
    const y = drifted !== null ? this.camera.y + drifted : s.at ? this.camera.y + s.at.y : this.camera.y + this.rng.range(40, WORLD.h - 120 - h);
    const made = this.spawnAt(s.thing, 'here', { x, y });
    if (!made) return false;
    if (drifted !== null) s.driftY = drifted;
    made.spawner = s.id;
    return true;
  }

  private mine(s: SpawnerState): number {
    let n = 0;
    for (const b of this.bodies) if (b.spawner === s.id && !b.removed) n += 1;
    return n;
  }

  /**
   * v2.0 step 10, the one-tap flyer's obstacles: a pair spawner's thing as two columns, one from a screen above the top
   * and one to the world's foot, with one gap between them, `GAP_HEROES` of the hero's height, its centre drawn from the
   * run's random stream inside `GAP_BAND`; the gate (when the spawner names one) stands in the gap, as tall as it. The
   * two columns count against the spawner's cap; the three against the card's on-screen cap.
   */
  private spawnPair(s: SpawnerState, x: number): boolean {
    if (!s.gap || this.mine(s) + 2 > s.cap || this.liveCount() + (s.gate ? 3 : 2) > CAPS.free.onScreen) return false;
    const trays = this.traysOf(s.thing);
    if (!trays) return false;
    const w = sizeOf(trays.look.size, trays.body.is, trays.body.shape).w;
    const heroH = this.hero()?.baseH ?? sizeOf('small', 'falls', 'box').h;
    const gap = GAP_HEROES[s.gap] * heroH;
    const cam = this.camera;
    const centre = cam.y + this.rng.range(WORLD.h * GAP_BAND.top, WORLD.h * GAP_BAND.bottom);
    const lap = this.run?.lap ?? 0;
    const spans: Array<{ pair: 'top' | 'bottom'; top: number; bottom: number }> = [
      { pair: 'top', top: cam.y - WORLD.h, bottom: centre - gap / 2 },
      { pair: 'bottom', top: centre + gap / 2, bottom: cam.y + WORLD.h },
    ];
    for (const span of spans) {
      const made = this.makeBody(s.thing, x, span.top, -1, lap);
      if (!made) return false;
      this.resize(made, x, span.top, w, span.bottom - span.top);
      made.pair = span.pair;
      made.spawner = s.id;
      this.tally.spawned += 1;
      this.lightUp(made);
    }
    if (s.gate) {
      const gate = this.traysOf(s.gate);
      if (gate) {
        const gw = sizeOf(gate.look.size, gate.body.is, gate.body.shape).w;
        const made = this.makeBody(s.gate, x + (w - gw) / 2, centre - gap / 2, -1, lap);
        if (made) {
          this.resize(made, x + (w - gw) / 2, centre - gap / 2, gw, gap);
          this.tally.spawned += 1;
          this.lightUp(made);
        }
      }
    }
    return true;
  }

  /** A body's box set to a top-left and a size (a pair's column, its gate), its home and last position with it. */
  private resize(b: Body, x: number, y: number, w: number, h: number): void {
    b.w = w;
    b.h = h;
    b.baseW = w;
    b.baseH = h;
    b.x = x + w / 2;
    b.y = y + h / 2;
    b.px = b.x;
    b.py = b.y;
    b.homeX = b.x;
    b.homeY = b.y;
  }

  private spawnFrom(s: SpawnerState): boolean {
    let mine = 0;
    for (const b of this.bodies) if (b.spawner === s.id && !b.removed) mine += 1;
    if (mine >= s.cap) return false;
    // v2.0 step 10: a pair spawner on a timed rhythm brings its pair in from its side.
    if (s.gap) {
      const trays = this.traysOf(s.thing);
      const w = trays ? sizeOf(trays.look.size, trays.body.is, trays.body.shape).w : 0;
      return this.spawnPair(s, s.from === 'left' ? this.camera.x - w : this.camera.x + WORLD.w);
    }
    // v2.0 step 19: a drifting spawner's copy comes at the last one's height plus a step from the run's stream.
    if (s.drift && s.at) {
      if (this.liveCount() >= CAPS.free.onScreen) return false;
      const y = this.driftHeight(s);
      const made = this.spawnAt(s.thing, s.from, { x: s.at.x, y });
      if (!made) return false;
      s.driftY = y;
      made.spawner = s.id;
      return true;
    }
    const made = this.spawnAt(s.thing, s.from, s.at);
    if (!made) return false;
    made.spawner = s.id;
    return true;
  }

  /**
   * v2.0 step 19: a drifting spawner's next height (the top edge, world units): its `at` for the first copy, then the last
   * one's plus a step of up to `DRIFT_STEP` either way from the run's stream, kept within `DRIFT_BAND` of its `at`.
   */
  private driftHeight(s: SpawnerState): number {
    const at = s.at?.y ?? 0;
    if (!s.drift || s.driftY === null) return at;
    const band = DRIFT_BAND[s.drift];
    const step = DRIFT_STEP[s.drift];
    return Math.max(at - band, Math.min(at + band, s.driftY + this.rng.range(-step, step)));
  }

  /** One more copy of a thing from a side of the screen, within the on-screen cap (null when it must wait). */
  spawnAt(thing: string, from: SpawnerState['from'], at: { x: number; y: number } | null): Body | null {
    if (this.liveCount() >= CAPS.free.onScreen) return null;
    const trays = this.traysOf(thing);
    if (!trays) return null;
    const size = sizeOf(trays.look.size, trays.body.is, trays.body.shape);
    const cam = this.camera;
    let x = cam.x + WORLD.w / 2;
    let y = -size.h;
    switch (from) {
      // v2.0 step 10: from a side, an `at` gives the height (its `y`, the top edge) in place of a random one.
      case 'right':
        x = cam.x + WORLD.w;
        y = cam.y + (at ? at.y : this.rng.range(40, WORLD.h - 120));
        break;
      case 'left':
        x = cam.x - size.w;
        y = cam.y + (at ? at.y : this.rng.range(40, WORLD.h - 120));
        break;
      case 'top':
        x = cam.x + this.rng.range(20, WORLD.w - 20 - size.w);
        y = cam.y - size.h;
        break;
      case 'bottom':
        x = cam.x + this.rng.range(20, WORLD.w - 20 - size.w);
        y = cam.y + WORLD.h;
        break;
      case 'anywhere': {
        // v2.0 step 10c: on a followed arena, anywhere in it, out of view and clear of the snakes' heads.
        if (this.arena) {
          const spot = this.arenaSpot(size, trays.body.is === 'slithers');
          x = spot.x;
          y = spot.y;
          break;
        }
        x = cam.x + this.rng.range(20, WORLD.w - 20 - size.w);
        y = cam.y + this.rng.range(40, WORLD.h - 120);
        break;
      }
      case 'here':
        x = at?.x ?? x;
        y = at?.y ?? y;
        break;
      default:
        break;
    }
    const made = this.makeBody(thing, x, y, -1, this.run?.lap ?? 0);
    if (made) {
      this.tally.spawned += 1;
      // v2.0 step 10c: a snake that comes into a followed arena heads for its middle, its body laid behind it.
      if (made.kind === 'slithers' && this.arena) {
        made.angle = Math.atan2(this.arena.h / 2 - made.y, this.arena.w / 2 - made.x);
        made.facing = Math.cos(made.angle) < 0 ? -1 : 1;
        this.layPath(made);
      }
      this.lightUp(made);
    }
    return made;
  }

  private returnsTick(): void {
    if (!this.returns.length) return;
    const due = this.returns.filter((r) => r.at <= this.cardTime);
    if (!due.length) return;
    this.returns = this.returns.filter((r) => r.at > this.cardTime);
    for (const r of due) {
      const made = this.makeBody(r.thing, r.x, r.y, r.put, r.lap);
      if (made) {
        this.burst(made.x, made.y);
        this.lightUp(made);
      }
    }
  }

  private prune(): void {
    for (let i = this.bodies.length - 1; i >= 0; i -= 1) {
      const b = this.bodies[i];
      if (b?.removed && !(this.aim && this.aim.loaded === b.id)) this.bodies.splice(i, 1);
    }
  }

  private updateCamera(): void {
    const hero = this.hero();
    // v2.0 step 10c: a followed arena keeps its hero in the middle of the screen (and stays where it was when the hero is gone).
    if (this.arena) {
      if (hero) {
        this.camera.x = hero.x - WORLD.w / 2;
        this.camera.y = hero.y - WORLD.h / 2;
      }
      return;
    }
    if (this.card.kind === 'run' && this.run && hero) {
      if (this.follows && this.run.axis === 'x') {
        // v2.0 step 10b: the camera follows the hero both ways; sideways at once, up and down eased (a snap on the card's start).
        this.camera.x = hero.x - (this.run.dir === 1 ? FOLLOW_LEAD : WORLD.w - FOLLOW_LEAD);
        const y = hero.y - WORLD.h * FOLLOW_DOWN;
        this.camera.y = this.cameraSnap ? y : this.camera.y + (y - this.camera.y) * FOLLOW_EASE;
        this.cameraSnap = false;
        return;
      }
      if (this.run.axis === 'x') {
        const lead = this.run.dir === 1 ? 80 : WORLD.w - 80;
        this.camera.x = hero.x - lead;
        this.camera.y = 0;
      } else {
        this.camera.x = 0;
        this.camera.y = hero.y - (this.run.dir === 1 ? 160 : WORLD.h - 160);
      }
      return;
    }
    this.camera.x = 0;
    this.camera.y = 0;
  }

  // -----------------------------------------------------------------------------------------
  // Juice
  // -----------------------------------------------------------------------------------------
  private decay(dt: number): void {
    for (const b of this.bodies) {
      if (b.squash !== 0) {
        const toward = b.squash > 0 ? -1 : 1;
        const next = b.squash + (toward * dt) / SQUASH_SECONDS;
        b.squash = (b.squash > 0 && next < 0) || (b.squash < 0 && next > 0) ? 0 : next;
      }
      if (b.safe > 0) b.safe = Math.max(0, b.safe - dt);
    }
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt);
    if (this.say) {
      this.say.left -= dt;
      if (this.say.left <= 0) this.say = null;
    }
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const p = this.particles[i] as Particle;
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += 600 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  /** Particles on a vanish: deterministic from the spot and the tick, never from the run's stream. */
  private burst(x: number, y: number): void {
    const r = new Random(fnv(`${this.tick}:${Math.round(x)}:${Math.round(y)}`));
    for (let i = 0; i < PARTICLES_PER_BURST; i += 1) {
      this.particles.push({ x, y, vx: r.range(-180, 180), vy: r.range(-260, -40), life: PARTICLE_SECONDS, colour: i % 3 });
    }
  }

  private sound(slot: SoundSlot): void {
    this.outbox.push({ kind: 'sound', slot });
  }

  // -----------------------------------------------------------------------------------------
  // Reading the run
  // -----------------------------------------------------------------------------------------
  /** The state after the last tick, hashed: the replay harness compares it tick by tick. */
  hash(): string {
    const parts: string[] = [String(this.tick), String(this.cardIndex), String(this.cardTime), String(this.rng.state), String(this.state), String(this.pace), String(this.slowmoLeft), String(this.hitStop)];
    for (const [id, v] of this.counts) parts.push(`${id}=${v}`);
    for (const b of this.bodies) {
      if (b.removed) continue;
      parts.push(`${b.id}:${b.thing}:${b.x}:${b.y}:${b.vx}:${b.vy}:${b.angle}:${b.w}:${b.h}:${b.grounded ? 1 : 0}:${b.facing}:${b.lit ? 1 : 0}:${b.carriedBy ?? ''}`);
    }
    for (const s of this.spawners) parts.push(`s:${s.id}:${s.on ? 1 : 0}:${s.next}:${s.beatAt}:${s.beatT}`);
    if (this.aim) parts.push(`aim:${this.aim.shots}:${this.aim.flight?.since ?? ''}:${this.aim.pull ? `${this.aim.pull.x},${this.aim.pull.y}` : ''}`);
    if (this.ask) parts.push(`ask:${this.ask.index}:${this.ask.rights}:${this.ask.timeLeft ?? ''}:${this.ask.reveal?.answer ?? ''}`);
    if (this.tell) parts.push(`tell:${this.tell.page}:${this.tell.endingLeft ?? ''}`);
    if (this.dress) parts.push(`dress:${this.dress.picked ?? ''}`);
    if (this.beat) parts.push(`beat:${this.beat.misses}:${this.beat.notes.map((n) => n.state[0]).join('')}`);
    // v2.0 step 10's state, only where it is in play (so a run without it hashes as before).
    if (this.waiting) parts.push('waiting');
    if (this.retryLeft > 0 || this.attempt > 1) parts.push(`retry:${this.retryLeft}:${this.attempt}`);
    if (this.darknessNow !== dialsOf(this.deck, this.card).darkness) parts.push(`dark:${this.darknessNow}`);
    // v2.0 step 29: a custom Darkness share, only while one is in play (a deck of words hashes as before).
    if (this.darkPct !== null) parts.push(`darkpct:${this.darkPct}`);
    for (const s of this.spawners) if (s.lay) parts.push(`lay:${s.id}:${s.beatBase}:${s.rowAt}`);
    // v2.0 step 10b's state, again only where it is in play.
    if (this.car) parts.push(`car:${this.car.omega}:${this.car.pedal}:${this.car.pulse}`);
    if (this.dress?.rows) parts.push(`rows:${this.dress.picks.join(',')}:${this.dress.confirmed ? 1 : 0}:${this.dress.left}`);
    if (this.follows) parts.push(`cam:${this.camera.x}:${this.camera.y}`);
    for (const j of this.jointDefs) if (j.cut) parts.push(`cut:${j.a}:${j.b}`);
    // v2.0 step 10c's state, again only where it is in play: the snakes' lengths, boosts and tails, the arena's camera.
    if (this.snakes) {
      for (const b of this.bodies) {
        if (b.removed || b.kind !== 'slithers') continue;
        const c = b.chain ?? [];
        parts.push(`sn:${b.id}:${b.segs}:${b.shed}:${b.dashing}:${b.steer}:${c[c.length - 2]}:${c[c.length - 1]}`);
      }
    }
    if (this.arena) parts.push(`arena:${this.camera.x}:${this.camera.y}`);
    // v2.0 step 19's state, again only where it is in play: the shining things, the battery's drain, the fades, the drifts.
    if (this.shiners.size) {
      for (const b of this.bodies) if (!b.removed && this.shiners.has(b.thing)) parts.push(`sh:${b.id}:${b.shining ?? 0}:${b.shineHold ? 1 : 0}:${b.shineDrag ? 1 : 0}`);
      parts.push(`bat:${this.batteryFraction}`);
    }
    for (const l of this.lights) if (l.fade > 0 && l.fadeLeft > 0) parts.push(`fade:${l.body}:${l.fadeLeft}`);
    for (const s of this.spawners) if (s.drift) parts.push(`drift:${s.id}:${s.driftY}`);
    return hex(fnv(parts.join('|')));
  }

  /** A flat snapshot for tests and the player page's `?debug=1` hook. */
  inspect(): Record<string, number | boolean | string> {
    const hero = this.hero();
    const out: Record<string, number | boolean | string> = {
      tick: this.tick,
      state: this.state,
      won: this.won,
      card: this.card.id,
      cardKind: this.card.kind,
      cardIndex: this.cardIndex,
      cardTime: Math.round(this.cardTime * 1000) / 1000,
      score: this.score,
      bodies: this.bodies.filter((b) => !b.removed).length,
      heroX: hero ? Math.round(hero.x * 100) / 100 : -1,
      heroY: hero ? Math.round(hero.y * 100) / 100 : -1,
      heroVX: hero ? Math.round(hero.vx * 100) / 100 : 0,
      heroVY: hero ? Math.round(hero.vy * 100) / 100 : 0,
      grounded: hero?.grounded ?? false,
      jumps: this.tally.jumps,
      launches: this.tally.launches,
      verbs: this.tally.verbs,
      touches: this.tally.touches,
      spawned: this.tally.spawned,
      moments: this.tally.moments,
      ouches: this.tally.ouches,
      cards: this.tally.cards,
      shots: this.aim?.shots ?? -1,
      inFlight: this.aim?.flight !== null && this.aim !== null,
      sky: this.sky,
      music: this.music,
      pace: this.pace,
      lights: this.litLights().length,
      litThings: [...new Set(this.litLights().map((l) => l.thing))].join(','),
      darkness: this.darkness(),
      darkPct: this.darkPct ?? -1,
      hour: this.hour ?? -1,
      // v2.0 step 10: the get-ready pause, the attempt and its crash, and the hero's laid things ahead (the e2e reads them).
      waiting: this.waiting,
      attempt: this.attempt,
      crashing: this.retryLeft > 0,
      // v2.0 step 10b: the car (its turn, the pedal, the wheels on the ground), breaks and cut ropes.
      carAngle: this.car ? Math.round(this.car.chassis.angle * 1000) / 1000 : 0,
      pedal: this.car ? (this.car.pedal !== 0 ? this.car.pedal : this.car.pulse > 0 ? this.car.pulseSide : 0) : 0,
      wheelsDown: this.car ? this.car.wheels.filter((w) => !w.body.removed && w.body.sinceGround <= GRIP_SECONDS).length : 0,
      breaks: this.tally.breaks,
      cuts: this.tally.cuts,
      hash: this.hash(),
    };
    // v2.0 step 21: the progress the run started from (the e2e reads it): the kept best (-1 without), the level, what still waits.
    if (this.progress) {
      const kept = keptCountOf(this.deck);
      out.best = kept ? (this.bests.get(kept.id) ?? -1) : -1;
      out.level = this.deck.progress?.levels ? this.cardIndex : -1;
      out.locked = [...this.locked].join(',');
    }
    // v2.0 step 19 (Glow Road): the beam (shining now), the battery, the hops and what the hero last hopped off, the things
    // solid while lit that are solid now, the refills, the trail's points (the e2e and the proof read them).
    if (this.shiners.size) {
      const battery = this.countDefs.find((c) => c.role === 'battery');
      out.shining = this.lights.some((l) => l.kind === 'beam' && l.lit && this.shiners.has(l.thing));
      out.battery = battery ? (this.counts.get(battery.id) ?? battery.start) : -1;
      out.hops = this.tally.hops;
      out.landedOn = this.landedOn;
      out.litSolid = this.bodies.filter((b) => !b.removed && b.solidWhile === 'lit' && solidNow(b)).length;
      out.refills = this.tally.refills;
      out.trail = this.beamTrail.length;
    }
    for (const [id, v] of this.counts) out[`count:${id}`] = v;
    if (this.ask) out.question = this.ask.index;
    if (this.tell) out.page = this.tell.page;
    if (this.beat) out.misses = this.beat.misses;
    if (this.dress) out.picked = this.dress.picked ?? -1;
    if (this.dress?.rows) out.picks = this.dress.picks.join(',');
    // v2.0 step 10b: the Dress cards' picks, thing=art (the style the run wears).
    if (this.looks.size) out.looks = [...this.looks].map(([id, look]) => `${id}=${look.art}`).join(',');
    // v2.0 step 10c: the snakes alive, the hero's length, heading and boost (the e2e and the proof read them).
    if (this.snakes) {
      out.snakes = this.bodies.filter((b) => !b.removed && b.kind === 'slithers').length;
      out.length = hero?.kind === 'slithers' ? (hero.segs ?? 0) : -1;
      out.heading = hero?.kind === 'slithers' ? Math.round(hero.angle * 1000) / 1000 : 0;
      out.boosting = hero?.kind === 'slithers' && hero.dashing > 0 && (hero.segs ?? 0) > this.lengthStart(hero.thing);
      // The steer a forager would take for the hero now (the preview's thumb's; the e2e's in-page thumb reads it): never draws from the stream.
      out.forage = hero?.kind === 'slithers' ? this.forageSteer(hero) : 0;
    }
    return out;
  }

  private askBoxes(): OverlayBox[] {
    const card = this.askCard();
    const a = this.ask;
    const q = card?.questions[a?.index ?? 0];
    if (!card || !a || !q) return [];
    const pillH = 48;
    const gap = 12;
    return q.answers.map((text, i) => {
      const top = 300 + i * (pillH + gap);
      let state: OverlayBox['state'] = 'plain';
      if (a.reveal) state = i === q.right ? 'right' : i === a.reveal.answer ? 'wrong' : 'plain';
      if (a.style === 'jump') {
        const p = this.bodies.find((b) => b.id === a.platforms[i]);
        const box: HitBox = p ? { x: p.x - p.w / 2, y: p.y - p.h / 2, w: p.w, h: p.h } : { x: 0, y: 0, w: 0, h: 0 };
        return { box, target: { kind: 'question', index: a.index, answer: i }, text, state };
      }
      return { box: { x: 40, y: top, w: WORLD.w - 80, h: pillH }, target: { kind: 'question', index: a.index, answer: i }, text, state };
    });
  }

  private tellBoxes(): OverlayBox[] {
    const page = this.tellPage();
    if (!page || this.card.kind !== 'tell') return [];
    const index = this.card.pages.indexOf(page);
    const choices = page.choices ?? [];
    const pillH = 48;
    const gap = 12;
    const total = choices.length * pillH + (choices.length - 1) * gap;
    return choices.map((c, i) => ({ box: { x: 32, y: WORLD.h - 72 - total + i * (pillH + gap), w: WORLD.w - 64, h: pillH }, target: { kind: 'scene', index, choice: i }, text: c.text, state: 'plain' }));
  }

  private dressBoxes(): OverlayBox[] {
    if (this.card.kind !== 'dress' || !this.dress) return [];
    if (this.dress.rows) return [...this.dressChips(), this.dressConfirm()];
    const pillH = 44;
    const gap = 10;
    const picked = this.dress.picked;
    return this.card.options.map((o, i) => ({ box: { x: 40, y: 380 + i * (pillH + gap), w: WORLD.w - 80, h: pillH }, target: { kind: 'part', id: `dress-${i + 1}` }, text: o.label, state: picked === i ? 'picked' : 'plain' }));
  }

  /**
   * v2.0 step 10b: a card with rows: each row's options as chips across the screen under the dressed things (their
   * pictures drawn by the renderer), the row's pick lit; the confirm pill under them.
   */
  private dressChips(): OverlayBox[] {
    const d = this.dress;
    if (!d?.rows) return [];
    const out: OverlayBox[] = [];
    d.rows.forEach((row, r) => {
      const n = row.options.length;
      const w = (WORLD.w - 2 * DRESS_SIDE - (n - 1) * DRESS_GAP) / n;
      const y = DRESS_TOP + r * DRESS_ROW + DRESS_HEADING;
      row.options.forEach((o, i) => out.push({ box: { x: DRESS_SIDE + i * (w + DRESS_GAP), y, w, h: DRESS_CHIP }, target: { kind: 'part', id: `dress-r${r}-${i}` }, text: o.label, state: d.picks[r] === i ? 'picked' : 'plain' }));
    });
    return out;
  }

  private dressConfirm(): OverlayBox {
    const d = this.dress;
    const card = this.card.kind === 'dress' ? this.card : null;
    const y = DRESS_TOP + (d?.rows?.length ?? 0) * DRESS_ROW + 4;
    return { box: { x: 70, y, w: WORLD.w - 140, h: 44 }, target: { kind: 'part', id: 'dress-go' }, text: card?.confirm ?? 'Ready', state: d?.confirmed ? 'picked' : 'plain' };
  }

  /** The read-only state the renderer draws. */
  snapshot(): Snapshot {
    const counts: HudCount[] = this.countDefs
      .filter((c) => (c.show ?? ROLE_RULES[c.role].shown) === true)
      .map((c) => ({ id: c.id, label: c.label, value: this.counts.get(c.id) ?? c.start, role: c.role, max: c.max ?? null }));
    const goal = this.card.goal;
    const goalText = goal
      ? goal.kind === 'survive'
        ? `Survive ${goal.seconds} s`
        : goal.kind === 'collect'
          ? `${this.countDefs.find((c) => c.id === goal.count)?.label ?? goal.count} to ${goal.to}`
          : goal.kind === 'reach'
            ? `Reach the ${this.things.get(goal.thing)?.name ?? goal.thing}`
            : `Clear every ${this.things.get(goal.thing)?.name ?? goal.thing}`
      : null;
    const loaded = this.aim ? this.bodies.find((b) => b.id === this.aim?.loaded) : undefined;
    const pull = this.aim?.pull && loaded ? this.pullOf(this.aim.pull) : null;
    const tellPage = this.tellPage();
    return {
      tick: this.tick,
      card: { id: this.card.id, kind: this.card.kind, name: this.card.name ?? null, index: this.cardIndex, count: this.deck.cards.length, time: this.cardTime, limit: this.card.limit ?? null, goalText },
      camera: { ...this.camera },
      sky: this.sky,
      hour: this.hour,
      bodies: this.bodies,
      particles: this.particles,
      counts,
      say: this.say ? { ...this.say } : null,
      shake: this.shake,
      hitStop: this.hitStop,
      aim: this.aim
        ? {
            shots: this.aim.shots,
            pull:
              pull && loaded
                ? this.card.kind === 'aim' && this.card.reload === 'rest'
                  ? { x0: loaded.homeX, y0: loaded.homeY, x1: loaded.homeX - pull.x, y1: loaded.homeY - pull.y, from: { x: loaded.x, y: loaded.y } }
                  : { x0: loaded.homeX, y0: loaded.homeY, x1: loaded.x, y1: loaded.y }
                : null,
            launch: pull ? { vx: pull.x * this.aim.power, vy: pull.y * this.aim.power } : null,
          }
        : null,
      ask:
        this.ask && this.card.kind === 'ask'
          ? { index: this.ask.index, count: this.card.questions.length, text: this.card.questions[this.ask.index]?.text ?? '', answers: this.askBoxes(), timeLeft: this.ask.timeLeft, asker: this.card.asker ?? null }
          : null,
      tell: tellPage && this.card.kind === 'tell' ? { index: this.card.pages.indexOf(tellPage), text: tellPage.text, who: tellPage.who ?? null, choices: this.tellBoxes(), ending: tellPage.ending ?? null } : null,
      dress: this.dress
        ? this.dress.rows
          ? { options: this.dressChips(), picked: this.dress.picked, rows: this.dress.rows.map((row, i) => ({ label: row.label, thing: row.thing, picked: this.dress?.picks[i] ?? 0 })), confirm: this.dressConfirm() }
          : { options: this.dressBoxes(), picked: this.dress.picked }
        : null,
      beat: this.beat ? { notes: this.beat.notes, lanes: this.beat.lanes, misses: this.beat.misses, missesMax: this.beat.missesMax, hitLineY: BEAT_LINE_Y } : null,
      over: this.state === 'over' ? { won: this.won, score: this.score } : null,
      worldW: this.run ? this.run.lapLength : WORLD.w,
      darkness: this.darkness(),
      darkPct: this.darkPct,
      lights: this.litLights(),
      finger: this.finger ? { ...this.finger } : null,
      waiting: this.waiting,
      crash: this.retryLeft,
      attempt: this.attempt,
      // v2.0 step 19: the beam's trail (display only).
      beamTrail: this.beamTrail.length ? this.beamTrail.map((p) => ({ ...p })) : undefined,
      // v2.0 step 21: what a run of play started from progress shows (a preview has none).
      ...(this.progress ? { progress: this.progressSnap() } : {}),
      // v2.0 step 10b.
      looks: this.looks.size ? Object.fromEntries(this.looks) : undefined,
      joints: this.joints.filter((j) => !j.a.removed && !j.b.removed && j.b !== loaded && j.a !== loaded).map((j) => ({ kind: j.kind, x1: j.a.x, y1: j.a.y, x2: j.b.x, y2: j.b.y })),
      sling: this.sling && !this.sling.removed ? { x: this.sling.x, y: this.sling.y, w: this.sling.w, h: this.sling.h, shot: loaded && !loaded.removed && !this.aim?.flight ? { x: loaded.x, y: loaded.y, r: Math.min(loaded.w, loaded.h) / 2 } : null } : null,
      loaded: this.aim?.loaded ?? null,
      inFlight: this.aim?.flight != null,
      gravity: this.gravity.y,
      follow: this.follows,
      // v2.0 step 10c.
      arena: this.arena ? { ...this.arena } : null,
      backdrop: this.card.backdrop ?? 'clear',
    };
  }

  /** The card's Darkness dial (step 5): how much of it the lights must show (v2.0 step 10: as a `darkness` effect left it). */
  darkness(): DarknessWord {
    return this.darknessNow;
  }
}

/** v2.0 step 10: a laid beat's cycle, seconds: its last tap plus its mean step (a single tap: a second more). */
/**
 * v2.0 step 18: an Ask card's answer platform is one you jump ONTO: a body going up, or one whose foot was under the
 * platform's top a tick ago, passes through it (the platforms stand side by side closer than a hero is wide, so from below
 * every jump met one's underside and none could be reached).
 */
function passesUp(mover: Body, platform: Body): boolean {
  // (Only on a card whose platforms are `through`: step 4's solid platforms stay as they were, the golden with them.)
  if (platform.thing !== ANSWER_THING || mover.thing === ANSWER_THING) return false;
  return mover.vy < 0 || mover.py + mover.h / 2 > platform.y - platform.h / 2 + 2;
}

export function beatCycle(taps: ReadonlyArray<{ t: number }>): number {
  const first = (taps[0]?.t ?? 0) / 1000;
  const last = (taps[taps.length - 1]?.t ?? 0) / 1000;
  const step = taps.length > 1 ? (last - first) / (taps.length - 1) : 1;
  return last + Math.max(0.25, step);
}

/** v2.0 step 10: how far (units) a thing may sink into another and still be standing on it (the contacts leave a slop). */
export const FACE_SLOP = 2;

/**
 * v2.0 step 10: the face of `other` that `self` meets, read from where the two were at the start of the tick (`px`, `py`):
 * its top when `self` was above it (to within `FACE_SLOP`: a thing resting on a row of blocks meets the next block's top,
 * never a corner of its side), its bottom when below, else its side.
 */
export function faceOf(self: Body, other: Body): FaceWord {
  if (self.py + self.h / 2 <= other.py - other.h / 2 + FACE_SLOP) return 'top';
  if (self.py - self.h / 2 >= other.py + other.h / 2 - FACE_SLOP) return 'bottom';
  return 'side';
}

/** A light's model on one copy of its thing. */
function lightState(light: Light, body: Body, lit: boolean): LightState {
  return {
    thing: light.thing,
    body: body.id,
    kind: light.kind,
    colour: light.colour ?? 'white',
    reach: REACH_UNITS[light.reach ?? 'mid'],
    aim: light.aim ?? 'ahead',
    lit,
    shone: false,
    dropped: false,
    trail: light.kind === 'glow' && body.kind === 'slithers',
    // v2.0 step 19: a light-up's fade.
    fade: light.kind === 'light-up' && light.fade ? FADE_SECONDS[light.fade] : 0,
    fadeLeft: 0,
  };
}

/** A path's offset at `ms`, interpolated between its points (held at the ends). */
export function pathOffset(path: Path, ms: number): { dx: number; dy: number } {
  const pts = path.points;
  const first = pts[0];
  const last = pts[pts.length - 1];
  if (!first || !last) return { dx: 0, dy: 0 };
  if (ms <= first.t) return { dx: first.dx, dy: first.dy };
  if (ms >= last.t) return { dx: last.dx, dy: last.dy };
  for (let i = 1; i < pts.length; i += 1) {
    const a = pts[i - 1];
    const b = pts[i];
    if (!a || !b || ms > b.t) continue;
    const k = (ms - a.t) / (b.t - a.t);
    return { dx: a.dx + (b.dx - a.dx) * k, dy: a.dy + (b.dy - a.dy) * k };
  }
  return { dx: last.dx, dy: last.dy };
}

/** v2.0 step 10b: how far a point is from a segment. */
export function segmentDistance(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const ex = x2 - x1;
  const ey = y2 - y1;
  const len2 = ex * ex + ey * ey;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - x1) * ex + (py - y1) * ey) / len2));
  return Math.hypot(px - (x1 + ex * t), py - (y1 + ey * t));
}

/** v2.0 step 10b: whether a thing's circle (its `hitR`, else its shorter half-side) meets a traced ground's line. */
export function outlineMeets(b: Body, segments: ReadonlyArray<Segment>): boolean {
  const r = b.hitR ?? Math.min(b.w, b.h) / 2;
  for (const s of segments) {
    if (Math.max(s.x1, s.x2) < b.x - r || Math.min(s.x1, s.x2) > b.x + r) continue;
    // (Within half a unit: the contacts leave a thing resting exactly at its radius from the line.)
    if (segmentDistance(b.x, b.y, s.x1, s.y1, s.x2, s.y2) < r + 0.5) return true;
  }
  return false;
}

/** v2.0 step 10b: a traced ground's far end along a Run card going `dir` (its rightmost x going right, its leftmost going left). */
export function outlineReach(segments: ReadonlyArray<Segment>, dir: 1 | -1): number {
  let far = dir === 1 ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY;
  for (const s of segments) far = dir === 1 ? Math.max(far, s.x1, s.x2) : Math.min(far, s.x1, s.x2);
  return far;
}

const inBox = (box: HitBox, x: number, y: number): boolean => x >= box.x && x <= box.x + box.w && y >= box.y && y <= box.y + box.h;

/** v2.0 step 10c: an angle brought into -π..π (a snake's heading). */
export function wrapAngle(a: number): number {
  let v = a;
  while (v > Math.PI) v -= 2 * Math.PI;
  while (v < -Math.PI) v += 2 * Math.PI;
  return v;
}

export type { CardKind };
