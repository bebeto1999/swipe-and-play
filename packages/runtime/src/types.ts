import type { Look } from '@sap/deck';
import type { LightSource } from './light';
import type { BodyKind, CardKind, DarknessWord, HitBox, HitTarget, MoveKind, PathPlay, TimeOfDayWord } from './words';

/**
 * What the input layer hands the simulation (v2.0 step 4): the four gestures of the input rule, in WORLD
 * units (the player converts CSS pixels through the stage's letterbox first, so a replay log is the same on
 * every screen). The same shape as `@sap/engine`'s `GameInput`; a vertical gesture never arrives.
 */
export type SimInput =
  | { kind: 'tap'; x: number; y: number }
  | { kind: 'hold'; phase: 'start' | 'end'; x: number; y: number; ms: number }
  | { kind: 'hdrag'; phase: 'start' | 'move' | 'end'; x: number; y: number; dx: number; total: number }
  | { kind: 'tilt'; x: number; y: number };

/** A static polyline segment (a traced ground: `body.outline`), absolute units. */
export interface Segment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface MoveState {
  does: MoveKind;
  pathId: string | null;
  play: PathPlay;
  pace: number;
  /** Seconds into the path (patrols) or since the last heading (wanders). */
  t: number;
  /** The path has started (`near` waits for the hero; `once` stops at the end). */
  started: boolean;
  done: boolean;
  /** A wanderer's heading, a unit vector. */
  hx: number;
  hy: number;
  /** `with-you`: the offset from the hero. */
  ox: number;
  oy: number;
  /** v2.0 step 10c: a forager's dodge: the seconds it keeps turning away from what it saw ahead, and which way. */
  dodge?: number;
  dodgeDir?: -1 | 1;
}

/** One live thing on the card. Positions are the centre, in world units; y grows downwards. */
export interface Body {
  id: number;
  thing: string;
  /** The placement index it came from, or -1 for a spawned copy. */
  put: number;
  x: number;
  y: number;
  /** Last tick's centre: the display interpolates between the two. */
  px: number;
  py: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  baseW: number;
  baseH: number;
  shape: 'box' | 'ball';
  kind: BodyKind;
  mass: number;
  /** 0 for a static or kinematic body: nothing pushes it. */
  invMass: number;
  restitution: number;
  friction: number;
  drag: number;
  gravity: boolean;
  collides: boolean;
  /** `flip`: -1 pulls the thing upwards. */
  gravitySign: 1 | -1;
  angle: number;
  facing: 1 | -1;
  grounded: boolean;
  /** Driven this tick by a dash, a steer or a Run card's pace: a landing leaves its speed alone. */
  driven: boolean;
  /** Seconds since the ground was last under it (coyote time). */
  sinceGround: number;
  /** The spawner it came from. */
  spawner: string | null;
  removed: boolean;
  move: MoveState | null;
  /** Verb state: seconds left of a duck or a dash; a held float; a steer axis in -1..1; the body carrying this one. */
  ducking: number;
  dashing: number;
  floating: boolean;
  steer: number;
  carriedBy: number | null;
  /** Seconds of invulnerability after an `ouch`, and the landing squash left. */
  safe: number;
  squash: number;
  /** `solid while lit | dark` (Glow Road's seam): collides only while its light matches. */
  solidWhile: 'lit' | 'dark' | null;
  lit: boolean;
  hero: boolean;
  /** Where it was placed (an Aim card reloads there, a `returns` thing comes back there). */
  homeX: number;
  homeY: number;
  outline: Segment[] | null;
  /** A Run card's lap this copy belongs to. */
  lap: number;
  /** The mode it wears (step 14's seam), or null for the thing's own trays. */
  mode: string | null;
  /** v2.0 step 10: a pair spawner's column (the top one hangs from above: the display flips its picture), absent otherwise. */
  pair?: 'top' | 'bottom';
  /** v2.0 step 10: a held jump: the thing jumps again on every landing while the finger stays down. */
  jumpHeld?: boolean;
  /** v2.0 step 10b: a car's wheel: the id of the car body it is mounted on (the car's solver springs, drives and spins it). */
  wheelOf?: number;
  /** v2.0 step 10b: the radius it meets a traced ground with (a car body: smaller than its picture), else its shorter half-side. */
  hitR?: number;
  /** v2.0 step 10b: the ground's direction under a wheel at its last contact (a unit vector along the ground, forward). */
  tx?: number;
  ty?: number;
  /** v2.0 step 10b: takes no box contacts (a car body: it meets a traced ground by its circle, `hitR`, alone). */
  boxless?: boolean;
  /** v2.0 step 10b: the hardest closing speed of its contacts this tick (a thing that `breaks` reads it). */
  impact?: number;
  /** v2.0 step 10b: a traced ground's far end (x), so a Run card keeps it while any of it is ahead. */
  outlineEnd?: number;
  /**
   * v2.0 step 10c: a snake (`slithers`): its length in segments (the hero's is its count, any other copy keeps its own),
   * the path its body lies on (x, y pairs, the first segment first, then `TRAIL_POINTS` more: the light trail), that path
   * a tick ago (the display interpolates), the boost's time toward the next length shed, and its heading in `angle`.
   */
  segs?: number;
  chain?: number[];
  pchain?: number[];
  shed?: number;
  /**
   * v2.0 step 19 (Glow Road): a thing that shines: its finger held (a hold, a sideways drag) and a tap's flash left (seconds);
   * a light-up that fades: its share of light left (1 lit, falling to 0 as it fades; the display cross-fades its `look.lit`).
   */
  shineHold?: boolean;
  shineDrag?: boolean;
  shining?: number;
  litShare?: number;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  colour: number;
}

/** A sticker from the simulation to the player (sounds, the score, the end), drained once per tick. */
export type SimEvent =
  | { kind: 'sound'; slot: string }
  | { kind: 'score'; score: number }
  | { kind: 'over'; score: number; won: boolean }
  | { kind: 'card'; id: string; index: number; cardKind: CardKind }
  | { kind: 'say'; line: string }
  | { kind: 'music'; to: string }
  | { kind: 'verb'; thing: string; does: string }
  | { kind: 'touch'; a: string; b: string }
  | { kind: 'moment'; card: string; index: number }
  | { kind: 'count'; id: string; value: number }
  | { kind: 'light'; thing: string; lit: boolean }
  /** v2.0 step 10: a `retry` card was lost: the crash, then attempt `attempt + 1` from the card's start. */
  | { kind: 'retry'; attempt: number }
  /** v2.0 step 10b: a copy of a thing broke; a rope of the level was cut. */
  | { kind: 'break'; thing: string }
  | { kind: 'cut'; a: string; b: string };

/** One count on the card's top. */
export interface HudCount {
  id: string;
  label: string;
  value: number;
  role: string;
  max: number | null;
}

/** A tappable box of an overlay (an answer pill, a choice, a dress option), in world units. */
export interface OverlayBox {
  box: HitBox;
  target: HitTarget;
  text: string;
  /** Lit: the right answer revealed, the chosen option. */
  state: 'plain' | 'right' | 'wrong' | 'picked';
}

export interface BeatNote {
  t: number;
  lane: number;
  hold: number;
  state: 'coming' | 'hit' | 'missed';
}

/** What the renderer draws: the simulation's state at one tick, read-only. */
export interface Snapshot {
  tick: number;
  card: { id: string; kind: CardKind; name: string | null; index: number; count: number; time: number; limit: number | null; goalText: string | null };
  camera: { x: number; y: number };
  sky: TimeOfDayWord;
  /** v2.0 step 29: the Time of day dial's custom hour (0 to 23) when one is in play: the sky blends between its four anchors. Null: the word's sky. */
  hour: number | null;
  bodies: ReadonlyArray<Body>;
  particles: ReadonlyArray<Particle>;
  counts: HudCount[];
  say: { line: string; left: number } | null;
  shake: number;
  hitStop: number;
  /** An Aim card: the loaded ball's pull (both ends in world units) and the shots left. */
  /**
   * An Aim card: the shots left, the pull's line (from the shot's spot to where the finger holds it back; v2.0 step 18: on a
   * card where the shot lies still, to where it WOULD be held back: a club's line) and the launch, the dotted path from `from`.
   */
  aim: { shots: number; pull: { x0: number; y0: number; x1: number; y1: number; from?: { x: number; y: number } } | null; launch: { vx: number; vy: number } | null } | null;
  /** An Ask card's question, its answers (pills or platforms) and the clock. */
  ask: { index: number; count: number; text: string; answers: OverlayBox[]; timeLeft: number | null; asker: string | null } | null;
  tell: { index: number; text: string; who: string | null; choices: OverlayBox[]; ending: string | null } | null;
  /** v2.0 step 10b: a card with rows: each row's heading and pick, and the confirm pill (null on a one-row card). */
  dress: { options: OverlayBox[]; picked: number | null; rows?: Array<{ label: string | null; thing: string; picked: number }>; confirm?: OverlayBox | null } | null;
  beat: { notes: BeatNote[]; lanes: number; misses: number; missesMax: number; hitLineY: number } | null;
  over: { won: boolean; score: number } | null;
  /** The world's width in units (a Run card's lap length; the arena's one screen). */
  worldW: number;
  /** Step 5: the card's Darkness dial, the lights lit and counted now (at most eight), and the finger's last spot in stage units (a beam's `finger` aim; null before the first touch). */
  darkness: DarknessWord;
  /** v2.0 step 29: the Darkness dial's custom share (0 to 100) while one is in play (the light pass's floor is `ambientOfPct`); null: the word's. */
  darkPct: number | null;
  lights: LightSource[];
  finger: { x: number; y: number; down: boolean } | null;
  /** v2.0 step 10: the card waits for the first tap (`begin: tap`), the seconds left of a `retry` card's crash, and the attempt (1 first). */
  waiting?: boolean;
  crash?: number;
  attempt?: number;
  /**
   * v2.0 step 10b: the looks the Dress cards picked (a thing's id to its look: the renderer draws them), the joints to draw
   * (a rope or a sling's band: both ends), the sling (its fork's box and the shot while loaded), the loaded shot and
   * whether it flies, the gravity (the trajectory's dots), and the card's camera (follow: the layers move with it).
   */
  looks?: Readonly<Record<string, Look>>;
  joints?: Array<{ kind: 'rope' | 'pin' | 'spring'; x1: number; y1: number; x2: number; y2: number }>;
  sling?: { x: number; y: number; w: number; h: number; shot: { x: number; y: number; r: number } | null } | null;
  loaded?: number | null;
  inFlight?: boolean;
  gravity?: number;
  follow?: boolean;
  /** v2.0 step 10c: a followed arena's size (world units: the floor and its edge are drawn), and the card's backdrop word. */
  arena?: { w: number; h: number } | null;
  backdrop?: 'clear' | 'hazy' | 'none';
  /** v2.0 step 19: the beam's trail: where its aim was (world units) and the tick, oldest first (display only). */
  beamTrail?: ReadonlyArray<{ x: number; y: number; tick: number }>;
  /**
   * v2.0 step 21: a run of play's progression (absent in a preview): the kept count's best before the run (null without one)
   * and its label, whether the run beat it, the card's level (null without Levels) of `levels`, the things this run unlocked
   * (names, at the game over), and whether the game is a new one every day.
   */
  progress?: { best: number | null; keeps: string | null; newBest: boolean; level: number | null; levels: number; unlocked: string[]; daily: boolean };
}
