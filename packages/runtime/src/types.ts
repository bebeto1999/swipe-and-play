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
  | { kind: 'retry'; attempt: number };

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
  bodies: ReadonlyArray<Body>;
  particles: ReadonlyArray<Particle>;
  counts: HudCount[];
  say: { line: string; left: number } | null;
  shake: number;
  hitStop: number;
  /** An Aim card: the loaded ball's pull (both ends in world units) and the shots left. */
  aim: { shots: number; pull: { x0: number; y0: number; x1: number; y1: number } | null; launch: { vx: number; vy: number } | null } | null;
  /** An Ask card's question, its answers (pills or platforms) and the clock. */
  ask: { index: number; count: number; text: string; answers: OverlayBox[]; timeLeft: number | null; asker: string | null } | null;
  tell: { index: number; text: string; who: string | null; choices: OverlayBox[]; ending: string | null } | null;
  dress: { options: OverlayBox[]; picked: number | null } | null;
  beat: { notes: BeatNote[]; lanes: number; misses: number; missesMax: number; hitLineY: number } | null;
  over: { won: boolean; score: number } | null;
  /** The world's width in units (a Run card's lap length; the arena's one screen). */
  worldW: number;
  /** Step 5: the card's Darkness dial, the lights lit and counted now (at most eight), and the finger's last spot in stage units (a beam's `finger` aim; null before the first touch). */
  darkness: DarknessWord;
  lights: LightSource[];
  finger: { x: number; y: number; down: boolean } | null;
  /** v2.0 step 10: the card waits for the first tap (`begin: tap`), the seconds left of a `retry` card's crash, and the attempt (1 first). */
  waiting?: boolean;
  crash?: number;
  attempt?: number;
}
