/**
 * Polish touches ("juice"): the small bits of game feel a beginner's game should have without asking.
 * A sound on the main actions, sparkles where you score, a thud, a red blink and a gentle shake when you
 * lose a life, a soft start, a slow-motion beat before the end, and a difficulty that ramps up over the
 * first 30 seconds.
 *
 * Every touch is plain project data made of the engine's existing rule actions (playSound with a synth
 * preset, burst, popText, flash, shake, vibrate, slowMotion, startTimer, setSpeedScale). Nothing here is
 * part of the runtime or of an export, and nothing calls it when a game is built or verified: a touch
 * changes a project only when it is added, by a new game's defaults or by the creator's tap in the
 * Studio's Polish screen. So published games, their projects and the bytes they build to stay as they
 * were.
 *
 * `polishReport(project)` says per touch whether the game has it, misses it (and how many places would
 * change), or cannot have it yet (no score, no lives, no ending, nothing that spawns or scrolls).
 * `addPolish(project, id)` adds one touch in place; `addMissingPolish(project)` adds every missing one.
 *
 * What the touches add, and how to find it again: new rules have ids starting `polish-` and the group
 * "polish" (a chip in Logic); actions added to the creator's own rules are ordinary actions placed first.
 * The motion stays small (a 0.12 m shake for 0.2 s, a 0.3 s slow-motion beat): the runtime has no
 * reduced-motion signal today, so the touches cannot switch off for a player who asks for less motion.
 */
import type { Action, Condition, Project, Rule, Scene, SceneObject } from '../core/schema';
import { findScene, sceneMode } from '../core/schema';
import { newObject, newVariable } from '../core/defaults';
import { uid } from '../core/ids';
import { isResultsScreen, scoreVarOf } from '../runtime/feed';
import { isEventCondition } from '../runtime/rules';

export type PolishId = 'tapSound' | 'scoreFx' | 'hitFx' | 'hitShake' | 'smoothStart' | 'smoothOver' | 'ramp';
/** has: the game has it; missing: it can be added; na: the game has nothing it applies to yet. */
export type PolishState = 'has' | 'missing' | 'na';

export interface PolishTouch { id: PolishId; name: string; blurb: string }
export interface PolishStatus extends PolishTouch {
  state: PolishState;
  /** Plain words: what adding it would change, or why it does not apply yet. */
  detail: string;
  /** How many rules, objects or scenes adding it would change (0 unless missing). */
  places: number;
}

/** The touches, in the order the Studio lists them. */
export const POLISH_TOUCHES: PolishTouch[] = [
  { id: 'tapSound', name: 'Tap sound', blurb: 'A soft pop on every tap the game answers.' },
  { id: 'scoreFx', name: 'Score sparkle', blurb: 'A chime, sparkles and "+1" where you score.' },
  { id: 'hitFx', name: 'Hit feedback', blurb: 'A thud, a quick red blink and a buzz when you lose a life.' },
  { id: 'hitShake', name: 'Hit shake', blurb: 'A small, short camera shake when you lose a life.' },
  { id: 'smoothStart', name: 'Smooth start', blurb: 'The game fades in with "Go!" and a soft sound.' },
  { id: 'smoothOver', name: 'Game-over moment', blurb: 'A falling sound and a short slow-motion beat before the game ends.' },
  { id: 'ramp', name: 'Difficulty ramp', blurb: 'Spawning and scrolling get a little faster every 5 seconds for the first 30.' },
];

/** The group of every rule a touch adds (Logic shows it as a chip). */
export const POLISH_GROUP = 'polish';
/** Rules a touch adds have ids starting with this. */
export const POLISH_RULE_PREFIX = 'polish-';
/** The marker (a child of the play scene's camera) where touches without a place of their own show sparkles and words. */
export const POLISH_SPOT_TAG = 'polish-spot';
/** The variable counting the ramp's steps. */
export const POLISH_RAMP_VAR = 'polishRamp';
/** Timers that hold the end of a run for the game-over moment are called polishOver1, polishOver2... */
export const POLISH_OVER_TIMER = 'polishOver';
/** The ramp: a step every 5 s, 6 steps (the first 30 s), each 5% faster (about a third faster at 30 s). */
export const POLISH_RAMP = { every: 5, steps: 6, factor: 1.05 } as const;
/** Gentle on purpose: a phone in portrait, and players who dislike motion. */
export const POLISH_SHAKE = { strength: 0.12, seconds: 0.2 } as const;
export const POLISH_OVER_BEAT = { factor: 0.4, seconds: 0.3 } as const;

/** Builtins that already make a sound when the player taps or swipes. */
const TAP_SOUND_BUILTINS = new Set(['tapJump', 'flapFly', 'tapAction', 'laneSwipe', 'swipeDash', 'gridStep']);
/** Triggers that happen at a thing, so its effects can show there. */
const ACTION_TRIGGERS = new Set<Condition['type']>(['tap', 'swipe', 'collide', 'enter', 'exit', 'lands', 'keyDown', 'animationEnd']);
/** Triggers that do not mean the player was hit (a clock, the beat of the music, a start, a timer). */
const NOT_A_HIT = new Set<Condition['type']>(['every', 'beat', 'sceneStart', 'timerDone']);
/** Variable names read as lives, first match wins. */
const LIVES_NAMES = ['lives', 'life', 'hearts', 'health', 'hp'];
/** Scene names read as where a game ends. */
const ENDING_SCENE = /\b(results?|game ?over|over|lose|lost|fail(ed|ure)?|finish(ed)?|end(ing)?|score ?card)\b/i;
const ENDING_SCREEN = /\b(game ?over|lose|lost|fail(ed|ure)?)\b/i;
const META_SCENE = /^(menu|title|start|home|intro|results?|game ?over|end|credits|settings)\b/i;
const GOLD = '#FFD27A';

const act = (type: Action['type'], params: Action['params']): Action => ({ type, params });
const when = (type: Condition['type'], params: Condition['params'] = {}): Condition => ({ type, params });
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const isPolishRule = (r: Pick<Rule, 'id'>) => r.id.startsWith(POLISH_RULE_PREFIX);
const polishRule = (touch: PolishId, name: string, w: Condition[], then: Action[]): Rule => ({
  id: `${POLISH_RULE_PREFIX}${touch}-${uid()}`, name, on: true, when: w, then, group: POLISH_GROUP,
});

const has = (r: Rule, ...types: Action['type'][]) => r.then.some((a) => types.includes(a.type));
const triggerOf = (r: Rule) => r.when.find(isEventCondition);

interface Place { scene: Scene; rule: Rule }

/** The creator's own rules that are on, in every scene (never the ones a touch added). */
function ownRules(p: Project): Place[] {
  const out: Place[] = [];
  for (const scene of p.scenes) for (const rule of scene.rules) if (rule.on && !isPolishRule(rule)) out.push({ scene, rule });
  return out;
}

/** Whether an action moves the named number up (sign 1) or down (-1): addVar by a number, or calcVar "name + ..." / "name - ...". */
function changes(a: Action, name: string, sign: 1 | -1): boolean {
  if (String(a.params.name ?? '') !== name) return false;
  if (a.type === 'addVar') { const v = Number(a.params.value ?? 1); return Number.isFinite(v) && v !== 0 && Math.sign(v) === sign; }
  if (a.type === 'calcVar') {
    const m = new RegExp(`^\\s*${esc(name)}\\s*([+-])`).exec(String(a.params.expr ?? ''));
    return !!m && (m[1] === '+' ? 1 : -1) === sign;
  }
  return false;
}

/** The variable the game counts lives in: lives, life, hearts, health or hp (a number), or null. */
export function livesVarOf(p: Project): string | null {
  for (const n of LIVES_NAMES) {
    const v = p.variables.find((x) => x.name.toLowerCase() === n && x.type === 'number');
    if (v) return v.name;
  }
  return null;
}

/** The scene a run is played in: the feed's play scene, else one called Play / Game / Level, else the busiest that is not a menu or an end. */
export function playSceneOf(p: Project): Scene | null {
  const feed = p.settings.feed?.play?.scene;
  const byFeed = feed ? findScene(p, feed) : undefined;
  if (byFeed) return byFeed;
  const named = p.scenes.find((s) => /^(play|game|level)\b/i.test(s.name.trim()));
  if (named) return named;
  const gameplay = p.scenes.filter((s) => !META_SCENE.test(s.name.trim()));
  const busiest = [...(gameplay.length ? gameplay : p.scenes)].sort((a, b) => (b.rules.length + b.objects.length) - (a.rules.length + a.objects.length))[0];
  return busiest ?? findScene(p, p.start) ?? null;
}

/** Scripts attached (and on) to objects of a scene. */
function sceneScripts(p: Project, scene: Scene): string[] {
  const ids = new Set<string>();
  for (const o of scene.objects) for (const b of o.behaviours) if (b.on && b.kind === 'script') ids.add(b.ref);
  return p.scripts.filter((s) => ids.has(s.id)).map((s) => s.source);
}

const builtinOn = (o: SceneObject, ref: string) => o.behaviours.find((b) => b.on && b.kind === 'builtin' && b.ref === ref);

/** Whether the scene already answers taps with a sound outside its rules (a builtin or a script). */
function tapsSoundIn(p: Project, scene: Scene): boolean {
  for (const o of scene.objects) for (const b of o.behaviours) {
    if (!b.on || b.kind !== 'builtin') continue;
    if (TAP_SOUND_BUILTINS.has(b.ref)) return true;
    if (b.ref === 'hitReact' && String(b.settings.sound ?? '') && String(b.settings.on ?? 'both') !== 'collide') return true;
  }
  return sceneScripts(p, scene).some((src) => /\b(tap\w*|swipe)\s*\(/.test(src) && /\.sound\s*\(/.test(src));
}

/** Whether a script in the project changes a variable by name (game.add("score", ...) / game.set("lives", ...)). */
function scriptChanges(p: Project, name: string): string[] {
  const re = new RegExp(`\\b(add|set)\\s*\\(\\s*(["'\`])${esc(name)}\\2`);
  return p.scripts.map((s) => s.source).filter((src) => re.test(src));
}

/** Where an action's effects can show: the thing tapped or touched, or null when the trigger has no place. */
function placeOf(r: Rule): string | null {
  const t = triggerOf(r);
  if (!t) return null;
  const target = String(t.params.target ?? '*');
  switch (t.type) {
    case 'tap': case 'swipe': return target === '*' || target === 'anywhere' || target === '' ? null : '$tapped';
    case 'collide': case 'enter': case 'exit': return '$b';
    case 'lands': case 'animationEnd': return '$a';
    default: return null;
  }
}

/** The polish spot of a scene (made once, a child of its main camera): sparkles and words with no place of their own show there. */
function spotIn(p: Project, scene: Scene): string {
  if (scene.objects.some((o) => o.marker?.tag === POLISH_SPOT_TAG)) return POLISH_SPOT_TAG;
  const cam = scene.objects.find((o) => o.camera?.main) ?? scene.objects.find((o) => o.camera);
  const flat = sceneMode(p, scene) === '2d';
  const spot = newObject('marker', 'Polish spot');
  spot.marker = { tag: POLISH_SPOT_TAG, color: GOLD };
  spot.about = 'Where the polish touches show sparkles and words. It moves with the camera.';
  spot.ignoreTaps = true;
  if (cam) {
    spot.parent = cam.id;
    // In front of the camera, a little above the middle: 2D on the world's plane (z = 0), 3D 6 m ahead.
    spot.position = flat ? [0, (cam.camera?.orthoHeight ?? 6) * 0.35, -(cam.position[2] || 10)] : [0, 0.6, -6];
  } else spot.position = [0, 2, 0];
  scene.objects.push(spot);
  return POLISH_SPOT_TAG;
}

const accentOf = (p: Project) => (p.settings.ui?.accent && /^#[0-9a-f]{6}$/i.test(p.settings.ui.accent) ? p.settings.ui.accent : GOLD);

function declareNumber(p: Project, name: string, value = 0) {
  if (!p.variables.some((v) => v.name === name)) p.variables.push(newVariable(name, value, false));
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// ---------- the touches ----------

interface Check { state: PolishState; detail: string; places: number }
interface Touch { check(p: Project): Check; add(p: Project): number }

const na = (detail: string): Check => ({ state: 'na', detail, places: 0 });
const done = (detail: string): Check => ({ state: 'has', detail, places: 0 });
const todo = (places: number, detail: string): Check => ({ state: 'missing', detail, places });

// Tap sound: a soft pop first in every tap or swipe rule that makes no sound (unless a builtin or script in its scene already does).
function tapTargets(p: Project): { all: Place[]; bare: Place[]; covered: boolean } {
  const all = ownRules(p).filter(({ rule }) => { const t = triggerOf(rule)?.type; return t === 'tap' || t === 'swipe'; });
  const covered = p.scenes.some((s) => tapsSoundIn(p, s));
  const bare = all.filter(({ scene, rule }) => !has(rule, 'playSound') && !tapsSoundIn(p, scene));
  return { all, bare, covered };
}
const tapSound: Touch = {
  check(p) {
    const { all, bare, covered } = tapTargets(p);
    if (bare.length) return todo(bare.length, `Adds a soft pop to ${plural(bare.length, 'tap rule')}.`);
    if (all.length || covered) return done('Your taps make a sound.');
    return na('Nothing answers a tap yet. Add a tap rule first.');
  },
  add(p) {
    const { bare } = tapTargets(p);
    for (const { rule } of bare) rule.then.unshift(act('playSound', { preset: 'pop', volume: 0.5 }));
    return bare.length;
  },
};

// Score sparkle: a chime, sparkles and "+n" first in every rule where an action adds to the score.
function scoreTargets(p: Project, score: string): { all: Place[]; bare: Place[] } {
  const all = ownRules(p).filter(({ rule }) => { const t = triggerOf(rule)?.type; return !!t && ACTION_TRIGGERS.has(t) && rule.then.some((a) => changes(a, score, 1)); });
  return { all, bare: all.filter(({ rule }) => !(has(rule, 'playSound') && has(rule, 'burst', 'popText', 'effect'))) };
}
/** "+5" for a number, "+{bonus}" for "score + bonus", else nothing (the sparkles still show). */
function gainText(r: Rule, score: string): string | null {
  for (const a of r.then) {
    if (!changes(a, score, 1)) continue;
    if (a.type === 'addVar') return `+${Number(a.params.value ?? 1)}`;
    const m = new RegExp(`^\\s*${esc(score)}\\s*\\+\\s*([A-Za-z_]\\w*|\\d+(?:\\.\\d+)?)\\s*$`).exec(String(a.params.expr ?? ''));
    if (m) return /^\d/.test(m[1]) ? `+${m[1]}` : `+{${m[1]}}`;
  }
  return null;
}
const scoreFx: Touch = {
  check(p) {
    const score = scoreVarOf(p);
    if (!score) return na('Needs a score: add a number variable called score.');
    const { all, bare } = scoreTargets(p, score);
    if (bare.length) return todo(bare.length, `Adds a chime, sparkles and "+1" to ${plural(bare.length, 'rule')} that score.`);
    if (all.length) return done('Scoring already chimes and sparkles.');
    if (p.scenes.some((s) => s.objects.some((o) => { const b = builtinOn(o, 'collectible'); return !!b && String(b.settings.variable ?? 'score') === score; }))) return done('Your collectibles chime and sparkle.');
    const scripts = scriptChanges(p, score);
    if (scripts.length) return scripts.some((src) => /\.(burst|popText)\s*\(/.test(src)) ? done('Your scripts make scoring sparkle.') : na('Your score goes up in a script. Ask for sparkles there.');
    return na('No action adds to the score yet.');
  },
  add(p) {
    const score = scoreVarOf(p);
    if (!score) return 0;
    const { bare } = scoreTargets(p, score);
    const color = accentOf(p);
    for (const { scene, rule } of bare) {
      const fx: Action[] = [];
      if (!has(rule, 'playSound')) fx.push(act('playSound', { preset: 'coin', volume: 0.5 }));
      if (!has(rule, 'burst', 'popText', 'effect')) {
        const own = placeOf(rule);
        const at = own ?? spotIn(p, scene);
        const lift: Record<string, number> = own ? {} : { lift: 0 };
        fx.push(act('burst', { at, color, color2: '#FFFFFF', count: 12, speed: 2.5, shape: 'star', ...lift }));
        const text = gainText(rule, score);
        if (text) fx.push(act('popText', { text, at, color, ...lift }));
      }
      // First, so a coin that the rule then removes still has its place.
      rule.then.unshift(...fx);
    }
    return bare.length;
  },
};

// Hits: rules (not clocks or timers) that take a life.
function hitTargets(p: Project, lives: string): Place[] {
  return ownRules(p).filter(({ rule }) => { const t = triggerOf(rule)?.type; return !(t && NOT_A_HIT.has(t)) && rule.then.some((a) => changes(a, lives, -1)); });
}
const healthOn = (p: Project, lives: string) => p.scenes.flatMap((s) => s.objects).map((o) => builtinOn(o, 'health')).filter((b) => !!b && String(b.settings.variable ?? '') === lives);

const hitFx: Touch = {
  check(p) {
    const lives = livesVarOf(p);
    if (!lives) return na('Needs lives: add a number variable called lives.');
    const all = hitTargets(p, lives);
    const bare = all.filter(({ rule }) => !(has(rule, 'playSound') && has(rule, 'flash', 'burst', 'postPulse')));
    if (bare.length) return todo(bare.length, `Adds a thud and a red blink to ${plural(bare.length, 'rule')} that take a life.`);
    if (all.length || healthOn(p, lives).length) return done('Losing a life already thuds and blinks.');
    const scripts = scriptChanges(p, lives);
    if (scripts.length) return scripts.some((src) => /\.(sound|flash)\s*\(/.test(src)) ? done('Your scripts react when a life is lost.') : na('Lives go down in a script. Ask for a sound and a blink there.');
    return na('No rule takes a life yet.');
  },
  add(p) {
    const lives = livesVarOf(p);
    if (!lives) return 0;
    const bare = hitTargets(p, lives).filter(({ rule }) => !(has(rule, 'playSound') && has(rule, 'flash', 'burst', 'postPulse')));
    for (const { rule } of bare) {
      const fx: Action[] = [];
      if (!has(rule, 'playSound')) fx.push(act('playSound', { preset: 'hit', volume: 0.6 }));
      if (!has(rule, 'flash', 'burst', 'postPulse')) fx.push(act('flash', { color: '#FF5A5A', seconds: 0.18 }));
      if (!has(rule, 'vibrate')) fx.push(act('vibrate', { ms: 40 }));
      rule.then.unshift(...fx);
    }
    return bare.length;
  },
};

const hitShake: Touch = {
  check(p) {
    const lives = livesVarOf(p);
    if (!lives) return na('Needs lives: add a number variable called lives.');
    const all = hitTargets(p, lives);
    const bare = all.filter(({ rule }) => !has(rule, 'shake'));
    if (bare.length) return todo(bare.length, `Adds a small shake to ${plural(bare.length, 'rule')} that take a life.`);
    if (all.length || healthOn(p, lives).some((b) => Number(b!.settings.shake ?? 0.15) > 0)) return done('Losing a life already shakes the camera.');
    const scripts = scriptChanges(p, lives);
    if (scripts.length) return scripts.some((src) => /\.shake\s*\(/.test(src)) ? done('Your scripts shake when a life is lost.') : na('Lives go down in a script. Ask for a small shake there.');
    return na('No rule takes a life yet.');
  },
  add(p) {
    const lives = livesVarOf(p);
    if (!lives) return 0;
    const bare = hitTargets(p, lives).filter(({ rule }) => !has(rule, 'shake'));
    for (const { rule } of bare) rule.then.unshift(act('shake', { ...POLISH_SHAKE }));
    return bare.length;
  },
};

// Smooth start: the play scene fades in (its transition) and greets the run with "Go!" and a soft sound.
const startCue = (scene: Scene) => scene.rules.find((r) => r.on && triggerOf(r)?.type === 'sceneStart' && has(r, 'playSound', 'popText'));
/** A script in the scene already counts the run in ("Go!", "Ready?", "Tap to start"...). */
const SCRIPT_CUE = /(["'`])\s*(go|ready|get ready|ready, set, go|3, 2, 1|tap to (start|play))[!?.]*\s*/i;
const smoothStart: Touch = {
  check(p) {
    const scene = playSceneOf(p);
    if (!scene) return na('The game has no scene yet.');
    const fades = scene.transition !== 'cut';
    const cue = startCue(scene) ?? sceneScripts(p, scene).some((src) => SCRIPT_CUE.test(src));
    if (fades && cue) return done(`${scene.name} fades in and greets the run.`);
    return todo(1, `${scene.name} fades in with "Go!" and a soft sound.`);
  },
  add(p) {
    const scene = playSceneOf(p);
    if (!scene) return 0;
    let n = 0;
    if (scene.transition === 'cut') { scene.transition = 'fade'; n = 1; }
    if (!startCue(scene) && !sceneScripts(p, scene).some((src) => SCRIPT_CUE.test(src))) {
      const flat = sceneMode(p, scene) === '2d';
      scene.rules.push(polishRule('smoothStart', 'Polish: a soft start', [when('sceneStart')], [
        act('popText', { text: 'Go!', at: spotIn(p, scene), color: '#FFFFFF', size: flat ? 0.9 : 0.7, lift: 0 }),
        act('playSound', { preset: 'select', volume: 0.5 }),
      ]));
      n = 1;
    }
    return n;
  },
};

// Game-over moment: before a rule ends the run (End the run, a results or game-over scene, a results screen),
// a falling sound and a short slow-motion beat; the end itself waits for that beat on a timer.
function endsHere(p: Project, scene: Scene, a: Action): boolean {
  if (a.type === 'endRun') return true;
  if (a.type === 'goToScene') {
    const to = findScene(p, String(a.params.scene ?? ''));
    return !!to && to.id !== scene.id && ENDING_SCENE.test(to.name);
  }
  if (a.type === 'showScreen') {
    const ref = String(a.params.screen ?? '');
    const sc = p.screens.find((s) => s.id === ref || s.name === ref);
    return isResultsScreen(p, ref) || (!!sc && ENDING_SCREEN.test(sc.name));
  }
  return false;
}
const isOverTimer = (a: Action) => a.type === 'startTimer' && String(a.params.name ?? '').startsWith(POLISH_OVER_TIMER);
const isBeat = (a: Action) => a.type === 'slowMotion' || isOverTimer(a);
function overTargets(p: Project): { all: Place[]; bare: Place[] } {
  // A rule whose ending already waits for the beat (moved to a "then the game ends" rule) still counts.
  const all = ownRules(p).filter(({ scene, rule }) => rule.then.some((a) => endsHere(p, scene, a) || isOverTimer(a)));
  return { all, bare: all.filter(({ rule }) => !rule.then.some(isBeat)) };
}
const usesEventRefs = (actions: Action[]) => actions.some((a) => Object.values(a.params).some((v) => typeof v === 'string' && v.startsWith('$')));
const smoothOver: Touch = {
  check(p) {
    const { all, bare } = overTargets(p);
    if (bare.length) return todo(bare.length, `Adds a falling sound and a short slow-motion beat before ${plural(bare.length, 'ending')}.`);
    if (all.length) return done('The end of a run already has its moment.');
    return na(p.scripts.some((s) => /\bfeed\s*\.\s*over\s*\(|goToScene\s*\(/.test(s.source)) ? 'The game ends in a script. Ask for a slow-motion beat there.' : 'No rule ends the game yet.');
  },
  add(p) {
    const { bare } = overTargets(p);
    let timers = 0;
    for (const s of p.scenes) for (const r of s.rules) for (const a of r.then) if (a.type === 'startTimer' && String(a.params.name ?? '').startsWith(POLISH_OVER_TIMER)) timers++;
    for (const { scene, rule } of bare) {
      const i = rule.then.findIndex((a) => endsHere(p, scene, a));
      const before = rule.then.slice(0, i), ending = rule.then.slice(i);
      const beat: Action[] = [];
      if (!before.some((a) => a.type === 'playSound')) beat.push(act('playSound', { preset: 'over', volume: 0.6 }));
      beat.push(act('slowMotion', { ...POLISH_OVER_BEAT }));
      // An ending that names the thing touched ($a, $b, $tapped) cannot wait: that thing is gone by then.
      if (usesEventRefs(ending)) { rule.then = [...before, ...beat, ...ending]; continue; }
      const timer = `${POLISH_OVER_TIMER}${++timers}`;
      rule.then = [...before, ...beat, act('startTimer', { name: timer, seconds: POLISH_OVER_BEAT.seconds })];
      // The same variable checks again (lives still 0...): a heart caught during the beat still saves the run.
      const still = rule.when.filter((c) => c.type === 'varCompare' || c.type === 'varVsVar').map((c) => ({ type: c.type, params: { ...c.params } }));
      scene.rules.push(polishRule('smoothOver', 'Polish: then the game ends', [when('timerDone', { name: timer }), ...still], ending));
    }
    return bare.length;
  },
};

// Difficulty ramp: spawners spawn and scrollers scroll 5% faster every 5 s, six times.
const MOVERS = ['spawner', 'autoScroll'];
const moversIn = (scene: Scene) => scene.objects.filter((o) => MOVERS.some((m) => builtinOn(o, m)));
function rampsAlready(p: Project, scene: Scene): boolean {
  if (scene.rules.some((r) => r.on && has(r, 'setSpeedScale'))) return true;
  // A later wave (a spawner that starts after 10 s) is a ramp too.
  if (scene.objects.some((o) => { const b = builtinOn(o, 'spawner'); return !!b && Number(b.settings.delay ?? 0) >= 10; })) return true;
  return sceneScripts(p, scene).some((src) => /speedScale/.test(src));
}
const ramp: Touch = {
  check(p) {
    const scene = playSceneOf(p);
    const movers = scene ? moversIn(scene) : [];
    if (!scene || !movers.length) return na('Nothing spawns or scrolls in the play scene yet.');
    if (rampsAlready(p, scene)) return done(`${scene.name} already gets harder over time.`);
    return todo(1, `Makes ${plural(movers.length, 'spawner or scroller', 'spawners and scrollers')} in ${scene.name} 5% faster every 5 s, 6 times (about a third faster at 30 s).`);
  },
  add(p) {
    const scene = playSceneOf(p);
    if (!scene || rampsAlready(p, scene)) return 0;
    const movers = moversIn(scene).slice(0, 12);
    if (!movers.length) return 0;
    declareNumber(p, POLISH_RAMP_VAR, 0);
    scene.rules.push(
      polishRule('ramp', 'Polish: the ramp starts calm', [when('sceneStart')], [act('setVar', { name: POLISH_RAMP_VAR, value: 0 })]),
      polishRule('ramp', 'Polish: a little faster', [when('every', { seconds: POLISH_RAMP.every }), when('varCompare', { name: POLISH_RAMP_VAR, op: 'lt', value: POLISH_RAMP.steps })], [
        act('addVar', { name: POLISH_RAMP_VAR, value: 1 }),
        ...movers.map((o) => act('setSpeedScale', { target: o.id, factor: POLISH_RAMP.factor })),
      ]),
    );
    return 1;
  },
};

const TOUCHES: Record<PolishId, Touch> = { tapSound, scoreFx, hitFx, hitShake, smoothStart, smoothOver, ramp };
/** The order addMissingPolish adds them in: scoring and hits first, so a tap rule that scores gets a chime, not a pop as well. */
const ADD_ORDER: PolishId[] = ['scoreFx', 'hitFx', 'hitShake', 'tapSound', 'smoothStart', 'smoothOver', 'ramp'];

/** Every touch with its state for this project. Pure: the project is not changed. */
export function polishReport(p: Project): PolishStatus[] {
  return POLISH_TOUCHES.map((t) => ({ ...t, ...TOUCHES[t.id].check(p) }));
}

/** Adds one touch to the project in place. Returns how many rules, scenes or objects changed (0 when nothing was missing). */
export function addPolish(p: Project, id: PolishId): number {
  const touch = TOUCHES[id];
  if (!touch || touch.check(p).state !== 'missing') return 0;
  return touch.add(p);
}

/** Adds every missing touch (or the missing ones of `only`) in place; returns the ones added. */
export function addMissingPolish(p: Project, only?: PolishId[]): PolishId[] {
  const added: PolishId[] = [];
  for (const id of ADD_ORDER) {
    if (only && !only.includes(id)) continue;
    if (addPolish(p, id) > 0) added.push(id);
  }
  return added;
}

/** The touch's name, for messages. */
export function polishName(id: PolishId): string {
  return POLISH_TOUCHES.find((t) => t.id === id)?.name ?? id;
}
