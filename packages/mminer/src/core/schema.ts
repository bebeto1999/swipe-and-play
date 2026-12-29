/**
 * mMiner project format, version 1.
 *
 * One readable JSON document per game. The studio edits it, the runtime plays it, the export
 * inlines it. Scripts live inside the document as source text so a project is self-contained,
 * and project sync writes them out as files (scripts/<name>.js) for developers.
 */

export type Vec3 = [number, number, number];
export type Mode = '3d' | '2d';

export type ObjectKind =
  | 'character' | 'model' | 'primitive' | 'sprite' | 'text'
  | 'light' | 'camera' | 'effect' | 'sound' | 'screen' | 'marker' | 'group';

export type PrimitiveShape = 'box' | 'sphere' | 'capsule' | 'cylinder' | 'cone' | 'plane' | 'torus';

export type LookId = 'sunny' | 'night' | 'neon' | 'studio' | 'flat';

export type CharacterPreset = 'striker' | 'knight' | 'runner' | 'robot';

/** A behaviour attached to an object: a built-in one or a script from the project. */
export interface BehaviourRef {
  id: string;
  /** 'builtin' names one of the runtime's built-ins; 'script' points at Script.id. */
  kind: 'builtin' | 'script';
  ref: string;
  /** Display name (the script's name, or the built-in's). */
  name: string;
  on: boolean;
  /** Values for the settings the behaviour exposes. */
  settings: Record<string, number | string | boolean>;
}

export interface MaterialDef {
  color?: string;          // hex
  emissive?: string;       // hex
  metalness?: number;      // 0..1
  gloss?: number;          // 0..1
  opacity?: number;        // 0..1
  texture?: string;        // asset id (image)
  shader?: string;         // asset id (shader, developer mode)
  unlit?: boolean;
}

export interface RenderDef {
  primitive?: PrimitiveShape;
  asset?: string;              // model asset id (glTF)
  material?: MaterialDef;
  castShadows?: boolean;
  receiveShadows?: boolean;
  /** Draw together with other batched objects that look the same (crowds of identical small things). */
  batch?: boolean;
}

export interface SpriteClip {
  name: string;
  asset: string;               // a one-row spritesheet asset
  frames: number;
  fps: number;
  loop?: boolean;              // default true; a one-shot clip holds its last frame
}

export interface SpriteDef {
  asset?: string;              // image or spritesheet asset id; none = coloured quad
  color?: string;
  frame?: number;
  frames?: number;             // for sheets: how many frames across
  fps?: number;
  /** Named animations (one-row strips): the first plays at start; play("run") from rules or scripts switches. */
  clips?: SpriteClip[];
  width: number;               // world units
  height: number;
  flipX?: boolean;
  /** Lit by the scene's lights (default: always full brightness). */
  lit?: boolean;
  /** Draw together with other batched sprites that use the same still image. */
  batch?: boolean;
}

export interface TextDef {
  text: string;
  size: number;                // world units
  color: string;
  align?: 'left' | 'center' | 'right';
  bind?: string;               // variable name shown instead of text
}

export interface CharacterDef {
  preset: CharacterPreset;
  /** Rigged glTF asset id when the character comes from an import or the generator. */
  asset?: string;
  colors: { skin: string; shirt: string; pants: string; hair?: string; accent?: string };
  /** Image asset id used as the face texture ("your face on a character"). */
  face?: string;
  /** Height in metres; proportions scale with it. */
  height: number;
  /** Which prop the character holds, if any. */
  prop?: 'racket' | 'bat' | 'sword' | 'none';
}

export interface LightDef {
  type: 'directional' | 'point' | 'spot';
  color: string;
  intensity: number;
  shadows: boolean;
  range?: number;
  angle?: number;
}

export interface CameraDef {
  fov: number;
  ortho: boolean;
  orthoHeight: number;
  near: number;
  far: number;
  clearColor?: string;
  /** Object id the camera follows, keeping its offset. */
  follow?: string;
  followLerp?: number;
  /** Follow along each axis (missing = yes); off keeps the camera still on that axis. */
  followX?: boolean;
  followY?: boolean;
  followZ?: boolean;
  /** Make this the active camera when the scene starts. */
  main: boolean;
}

export type BodyType = 'none' | 'static' | 'dynamic' | 'kinematic' | 'trigger';
export type ColliderShape = 'box' | 'sphere' | 'capsule';

export interface PhysicsDef {
  body: BodyType;
  shape: ColliderShape;
  /** Box half-size override; by default from the render shape and scale. */
  size?: Vec3;
  radius?: number;
  /** Local offset of the collider. */
  offset?: Vec3;
  mass: number;
  bounce: number;        // 0..1
  friction: number;      // 0..1 (ground friction for dynamics)
  drag: number;          // per-second linear drag, 0 = none
  gravityScale: number;  // 1 = normal
  /** Lock axes so a 2D body stays on its plane. */
  lockZ?: boolean;
  lockRotation?: boolean;
  /** Dynamic only: "Can tumble": turns from off-centre hits and keeps spinning (falling plates, rolling crates). */
  tumble?: boolean;
  /** Spin slowdown per second for tumbling bodies (default 0.4; 0 = spins forever). */
  spinDamping?: number;
  /** Dynamic only: a hinge point (metres, in the object's own frame, measured from its position); the body swings around it like a pendulum. */
  hinge?: Vec3;
}

export interface EffectDef {
  type: 'trail' | 'burst' | 'confetti' | 'sparkle' | 'smoke';
  color: string;
  color2?: string;
  rate: number;          // particles per second (trail/sparkle/smoke)
  count: number;         // particles per burst
  size: number;
  life: number;          // seconds
  speed: number;
  autoplay: boolean;
  gravity?: number;
}

export type SynthPreset = 'point' | 'hit' | 'whoosh' | 'cheer' | 'click' | 'fail' | 'jump' | 'coin' | 'crowd' | 'pop'
  | 'smash' | 'place' | 'clear' | 'combo' | 'over' | 'select' | 'whistle';

export interface SoundDef {
  asset?: string;        // audio asset id; none = synth preset
  preset?: SynthPreset;
  volume: number;
  loop: boolean;
  autoplay: boolean;
  spatial?: boolean;
}

export interface MarkerDef {
  tag: string;           // e.g. "serve", "spawn", "home-player"
  color?: string;
}

export interface SceneObject {
  id: string;
  name: string;
  kind: ObjectKind;
  parent: string | null;
  position: Vec3;
  rotation: Vec3;        // Euler degrees
  scale: Vec3;
  visible: boolean;
  locked?: boolean;
  tags: string[];
  /** Free text the AI sees about this object ("the court", "the player's racket"). */
  about?: string;
  render?: RenderDef;
  sprite?: SpriteDef;
  text?: TextDef;
  character?: CharacterDef;
  light?: LightDef;
  camera?: CameraDef;
  physics?: PhysicsDef;
  /** Taps pass through this object to whatever is behind it (covers, overlays, decoration). */
  ignoreTaps?: boolean;
  effect?: EffectDef;
  sound?: SoundDef;
  marker?: MarkerDef;
  /** For kind 'screen': the overlay screen shown by this object. */
  screen?: string;
  behaviours: BehaviourRef[];
}

// ---------- Rules: "when this, do that" ----------

export type ConditionType =
  | 'sceneStart'        // once when the scene starts
  | 'every'             // params: seconds
  | 'tap'               // params: target (object id or '*')
  | 'swipe'             // params: target? (object id or 'anywhere'), minSpeed?
  | 'keyDown'           // params: key
  | 'collide'           // params: a (object id or tag:xxx), b (object id or tag:xxx)
  | 'enter'             // params: a enters trigger b
  | 'exit'              // params: a exits trigger b
  | 'lands'             // params: target, side ('player' | 'opponent' | 'any'), in ('in' | 'out' | 'any')
  | 'near'              // params: a, b, distance
  | 'varCompare'        // params: name, op (eq, ne, lt, lte, gt, gte), value
  | 'belowFloor'        // params: target, y
  | 'animationEnd'      // params: target, clip
  | 'timerDone'         // params: name
  | 'varChanged'        // params: name — fires when the variable's value changes
  | 'varVsVar'          // params: name, op, other (variable): compares two variables
  | 'chance'            // params: percent (0..100): true that share of the time
  | 'beat'              // params: every (0.5, 1, 2, 4 or 16 beats): fires on the beat of the music
  | 'onBeat';           // params: window ('easy' | 'normal' | 'strict'): this moment is right on the beat

export interface Condition { type: ConditionType; params: Record<string, string | number | boolean>; }

export type ActionType =
  | 'setVar' | 'addVar' | 'toggleVar'
  | 'maxVar'            // name, from (variable): name = max(name, from)
  | 'playAnim'          // target, clip, loop?
  | 'playSound'         // target (sound object) or preset, volume?
  | 'goToScene'         // scene (id or name), transition?
  | 'showScreen' | 'hideScreen'
  | 'spawn'             // template (object id), at (object id or marker tag), name?
  | 'destroy'           // target
  | 'show' | 'hide'     // target
  | 'moveTo'            // target, to (object id / marker), seconds
  | 'teleport'          // target, to
  | 'launch'            // target, direction ('swipe' | 'up' | 'forward' | 'towards:<id>'), speed, up?
  | 'setSpeedScale'     // target, factor
  | 'addForce'          // target, x, y, z
  | 'setLook'           // look
  | 'log'               // text
  | 'save'              // saves flagged variables
  | 'startTimer'        // name, seconds
  | 'slowMotion'        // factor, seconds
  | 'pause' | 'resume'
  | 'restartScene'
  | 'effect'            // target (effect object), do: 'play' | 'stop' | 'burst'
  | 'vibrate'           // ms
  | 'serve'             // target (projectile), from (marker tag or object), towards (object), speed
  | 'shake'             // strength (m), seconds
  | 'flash'             // color, seconds
  | 'burst'             // at (object / marker / $a), color, color2?, count, speed, size?, shape ('dot' | 'square' | 'star')
  | 'popText'           // text (may hold {variable}), at, color, size?
  | 'callScript'        // target, method
  | 'mulVar'            // name, by: name = name × by
  | 'clampVar'          // name, min, max (numbers or variable names): keeps name between them
  | 'randomVar'         // name, min, max (numbers or variable names): a random whole number, both ends included
  | 'calcVar'           // name, expr: name = expression of variables and numbers (+ - * / ( ), min, max, round, floor, ceil, abs)
  | 'pickVar'           // name, values ("red, blue, green"): one of them at random
  | 'postPulse'         // bloom, vignette, fringing, saturation, brightness, seconds: a fading boost of the post effects
  | 'setLight'          // target (light object), intensity?, color?
  | 'endRun'            // score? (variable): the run is over (a feed shows the result; elsewhere nothing)
  | 'levelDone'         // level? (variable), score? (variable): a level of the run is done (a feed's progress)
  | 'playMusic'         // song (id, library/songs.ts), restart? (true: from its start again when it plays already)
  | 'stopMusic';        // seconds: the music fades out

export interface Action { type: ActionType; params: Record<string, string | number | boolean>; }

export interface Rule {
  id: string;
  name?: string;
  on: boolean;
  when: Condition[];
  then: Action[];
  /** Short tag used by the Logic filter chips: 'player' | 'shuttle' | 'scoring' ... */
  group?: string;
  /** Set when the rule came from a sentence. */
  words?: string;
}

// ---------- Scripts ----------

export interface SettingDef {
  key: string;
  label: string;
  value: number | string | boolean;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
}

export interface Script {
  id: string;
  name: string;
  /** 'ai' scripts run inside the engine API only; 'developer' scripts are unrestricted. */
  from: 'ai' | 'developer';
  lang: 'js' | 'ts';
  source: string;
  /** JavaScript compiled from a TypeScript source (developer mode); the runtime runs this when present. */
  compiled?: string;
  /** The sentence the creator wrote (AI scripts). The text stays the source of truth. */
  words?: string;
  /** What mMiner understood, as plain steps. */
  steps?: string[];
  /** Settings the script exposes (mirrors behaviour("...", { settings })). */
  settings: SettingDef[];
  /** Notes such as "no smash animation, swing used". */
  notes?: string[];
  /** Result of the last headless test play. */
  test?: { ok: boolean; summary: string; at: number };
  /** Library imports a developer script declares (URLs). Flagged at export. */
  imports?: string[];
  createdAt: number;
  updatedAt: number;
}

// ---------- Screens over the scene (HUD, pause, loading) ----------

export interface ScreenElement {
  id: string;
  type: 'text' | 'button' | 'image' | 'bar' | 'spacer';
  text?: string;            // may contain {variable}
  bind?: string;            // variable name for bars
  max?: number;             // bar max
  image?: string;           // asset id
  actions?: Action[];       // for buttons
  anchor: 'top' | 'center' | 'bottom';
  align?: 'left' | 'center' | 'right';
  size?: 'small' | 'normal' | 'big' | 'huge';
  color?: string;
  style?: 'primary' | 'ghost';
  /** Bars: the bar's empty value (default 0). */
  min?: number;
  /** Bars: a variable whose value is the max (wins over `max`). */
  maxVar?: string;
  /** Bars: a variable whose value is the min (wins over `min`). */
  minVar?: string;
  /** Buttons: run the actions when the finger goes down instead of when it lifts (timing games). */
  fireOnPress?: boolean;
  /** Only shown while this holds; missing = always shown. */
  showWhen?: ShowWhen;
}

/** A condition on a screen element: variable `name` compared (op as in varCompare) with `value`, or with the variable `other` when set. */
export interface ShowWhen {
  name: string;
  op: 'eq' | 'ne' | 'lt' | 'lte' | 'gt' | 'gte';
  value?: number | string | boolean;
  other?: string;
}

export interface Screen {
  id: string;
  name: string;
  kind: 'hud' | 'overlay' | 'loading';
  elements: ScreenElement[];
  background?: string;      // rgba overlay colour for overlays
  pausesGame?: boolean;
}

// ---------- Scenes, flow, variables, assets ----------

export type Transition = 'cut' | 'fade' | 'slide';

export interface LookSettings {
  sky: string;              // top colour
  horizon: string;          // bottom colour
  sun: string;              // light colour
  sunIntensity: number;
  sunAngle: [number, number]; // pitch, yaw degrees
  ambient: string;
  shadows: boolean;
  fog: boolean;
  fogColor: string;
  fogStart: number;
  fogEnd: number;
  exposure: number;
  toneMapping: 'linear' | 'aces' | 'filmic';
}

export type PostTonemap = 'linear' | 'aces' | 'filmic' | 'neutral' | 'agx';

/**
 * Post effects drawn over the finished frame (3D scenes). Off unless `enabled`; an old project
 * without this block renders exactly as before.
 */
export interface PostSettings {
  enabled: boolean;
  /** Glow around bright things, 0 = off, 1 = strong. */
  bloom: number;
  /** Only things brighter than this glow (0 = everything softly glows). */
  bloomThreshold: number;
  /** Darker corners, 0..1. */
  vignette: number;
  /** 1 = unchanged. */
  saturation: number;
  contrast: number;
  brightness: number;
  /** Colour fringes towards the edges, 0..1. */
  fringing: number;
  /** Crisper edges, 0..1. */
  sharpen: number;
  /** Unset: the look's tone mapping. */
  tonemap?: PostTonemap;
}

export interface Scene {
  id: string;
  name: string;
  mode?: Mode;              // overrides project mode
  look: LookId;
  lookOverrides?: Partial<LookSettings>;
  /** Bloom, vignette, colour grading. Missing = off. */
  post?: PostSettings;
  objects: SceneObject[];
  rules: Rule[];
  /** HUD screens shown while this scene runs. */
  hud: string[];
  gravity: number;          // m/s^2, positive down
  floorY: number | null;    // infinite ground plane, null = none
  transition?: Transition;
  /** Free text the AI sees about the scene. */
  about?: string;
}

export interface Variable {
  name: string;
  type: 'number' | 'string' | 'boolean';
  value: number | string | boolean;
  /** Saved on the player's device between plays. */
  saved: boolean;
}

export type AssetKind = 'model' | 'image' | 'spritesheet' | 'audio' | 'character' | 'effect' | 'shader' | 'font';

export interface Asset {
  id: string;
  name: string;
  kind: AssetKind;
  /** 'library' ships with mMiner (procedural or bundled), 'import' is the creator's own file. */
  source: 'library' | 'import';
  mime?: string;
  /** Bytes this asset adds to an export (0 for procedural library items). */
  bytes: number;
  /** Key of the blob in local storage (imports). */
  blobKey?: string;
  /** Asset-kind specific data (sheet grid, model stats, shader code, character preset). */
  meta: Record<string, unknown>;
  createdAt: number;
}

export type QualityTier = 'low' | 'medium' | 'high';

/**
 * The game's own UI style: HUD, menus and buttons of an exported game (not the studio).
 * Presets set fonts, colours, button shape and panels; the optional fields override a preset.
 */
export type UiThemeId = 'clean' | 'arcade' | 'neon' | 'candy' | 'retro' | 'storybook' | 'noir' | 'sport';
export interface UiTheme {
  theme: UiThemeId;
  /** Main button / highlight colour. */
  primary?: string;
  /** Second colour (score numbers, accents). */
  accent?: string;
  /** Text colour on the game. */
  text?: string;
  /** Panel (menus, overlays) background, CSS colour with alpha allowed. */
  panel?: string;
  /** Corner roundness of buttons and panels in px. */
  radius?: number;
  /** Heading font: a CSS font-family from the theme set or a Google Fonts family name. */
  font?: string;
}

export interface ProjectSettings {
  /** 'auto' picks per device; 'auto-cap' never below the cap; 'fixed' one tier. */
  quality: { mode: 'auto' | 'auto-cap' | 'fixed'; tier: QualityTier };
  splash: boolean;               // "Made with mMiner" (free plan)
  icon?: string;                 // image asset id
  budgetMB: number;              // export size budget
  orientation: 'portrait' | 'landscape' | 'any';
  storePackage: boolean;
  /** Developer mode on for this project. */
  developer: boolean;
  /** The game's UI style (HUD, menus, buttons). Missing = 'clean'. */
  ui?: UiTheme;
  /** How the game runs in a game feed (Swipe & Play): where a run starts, its self-playing preview, the live score. */
  feed?: FeedSettings;
  /** The music of the whole game. Missing: none. */
  music?: MusicSettings;
}

/**
 * One of our own songs, by its id (library/songs.ts). Never a file or an address: a creator chooses from the list and
 * brings no song of their own, and an id we do not have plays nothing.
 */
export interface MusicSettings {
  song: string;
  /** 0..1 (library/songs.ts `musicLevel`). Missing: 0.4, Normal. */
  volume?: number;
}

/** The moods a feed listing may carry (one to three). */
export type FeedMood = 'chill' | 'quick-reflex' | 'aim' | 'rhythm' | 'brainy' | 'silly';
export const FEED_MOODS: FeedMood[] = ['chill', 'quick-reflex', 'aim', 'rhythm', 'brainy', 'silly'];

/** Where a feed run or preview starts: a scene, and variables set before it loads (level: 1...). */
export interface FeedStart { scene: string; set?: Record<string, number | string | boolean> }

/**
 * A game in a feed (Swipe & Play) never shows its menus: the feed's tap is the Play button. `play` is
 * where a real run starts; `preview` is the silent self-playing demo the card shows first (lively from
 * the first second, never scores, never ends). A run ends when the game goes to a results scene or
 * shows a results screen named in `results` (no code), on the End the run action, or when a script calls
 * `game.feed.over()`; scripts read `game.feed.mode` and may report `game.feed.level(n)`. The score
 * variable is reported on every change.
 */
export interface FeedSettings {
  /** Where Play starts (default: the start scene). */
  play?: FeedStart;
  /** The self-playing preview. Without one the play scene runs with stand-in taps (autoplay). */
  preview?: FeedStart & { autoplay?: 'taps' | 'none' };
  /** The variable reported as the live score (default: 'score' when the game has one). */
  score?: string;
  /** Drag mode: the game is played with drags in any direction, so the feed holds still while it plays (a Skip button moves on). Off: a swipe up or down is the feed's. */
  verticalInput?: boolean;
  /**
   * The screens a round ends on (its results). In a feed they never show: when `next` names a variable
   * that is true, the run goes on (a level event, the `level` variable + 1, the scene again); otherwise
   * the run is over. `addUp`: the score variable starts again each level, so the feed adds the levels up.
   *
   * `scenes` (names or ids): the scenes a round ends on, for a game whose results are a scene of its own
   * (every AI-made game: menu, play, results). In a feed, going to one of them ends the round exactly as
   * a results screen does (the scene does not load: the feed's own end card takes over, a preview starts
   * again). Outside a feed (the plain HTML export, any other site) it means nothing: the scene loads and
   * the game shows its own results and Play again. No script is needed, and a script that also calls
   * `game.feed.over()` is harmless: a run ends once.
   */
  results?: { screens?: string[]; scenes?: string[]; next?: string; level?: string; addUp?: boolean };
  /** A run lasts up to a minute (short) or up to five (medium). */
  length?: 'short' | 'medium';
  moods?: FeedMood[];
  /** The catalog's kind of game. */
  category?: FeedCategory;
  /**
   * The game's description in the feed (2026-12-09): one or two lines under the title, like an Instagram caption, at most
   * 120 characters with no link, email or phone number (export/description.ts). Absent: never set, so the studio may
   * pre-fill it from the AI maker's pitch; '' the creator cleared it.
   */
  description?: string;
  /** The song under the game's card in the feed until Play (2026-12-22; export/song.ts `FEED_SONGS`). Absent: the feed picks one. */
  song?: 'upbeat' | 'chill' | 'epic' | 'funky' | 'retro' | 'calm';
  /** Six colours for the card's stand-in poster: bg, bg2, primary, secondary, accent, ink. */
  palette?: [string, string, string, string, string, string];
}

export type FeedCategory = 'timing' | 'runner' | 'physics' | 'quiz' | 'story';
export const FEED_CATEGORIES: FeedCategory[] = ['timing', 'runner', 'physics', 'quiz', 'story'];

export interface Project {
  v: 1;
  id: string;
  name: string;
  mode: Mode;
  start: string;                 // scene id
  scenes: Scene[];
  screens: Screen[];
  variables: Variable[];
  assets: Asset[];
  scripts: Script[];
  settings: ProjectSettings;
  /** Example id this project was opened from, if any. */
  example?: string;
  /** This game is a remix of a game in the feed (Remix, 2026-12-16: src/remix/remix.ts). */
  remix?: RemixInfo;
  createdAt: number;
  updatedAt: number;
}

/**
 * What a remix was made from, and what the player put of themselves in it (src/remix/remix.ts). The objects a remix
 * adds (the face sticker, the voice sounds) carry the tag 'remix'; a remix of a remix starts without them.
 */
export interface RemixInfo {
  /** The game it was made from (its id in the feed: u-… for a Studio game, the house game's id). */
  of: string;
  /** The line the feed shows when a run ends ("Beat me if you can!"). */
  line?: string;
  /** A colour filter the feed lays over the game (@sap/shared REMIX_LOOKS). */
  look?: string;
  /** The face picture's asset id, and the object wearing it. */
  face?: string;
  faceOn?: string;
  /** Recorded sounds by slot (jump, start, end): audio asset ids. */
  sounds?: Partial<Record<'jump' | 'start' | 'end', string>>;
}

// ---------- Helpers ----------

export const PROJECT_VERSION = 1 as const;

export function findScene(p: Project, id: string): Scene | undefined {
  return p.scenes.find((s) => s.id === id) ?? p.scenes.find((s) => s.name === id);
}

export function findObject(scene: Scene, id: string): SceneObject | undefined {
  return scene.objects.find((o) => o.id === id) ?? scene.objects.find((o) => o.name === id);
}

export function sceneMode(p: Project, s: Scene): Mode {
  return s.mode ?? p.mode;
}

export function findScript(p: Project, id: string): Script | undefined {
  return p.scripts.find((s) => s.id === id);
}

export function findAsset(p: Project, id: string): Asset | undefined {
  return p.assets.find((a) => a.id === id);
}
