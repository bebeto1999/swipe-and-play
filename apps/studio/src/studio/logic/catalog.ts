/**
 * Catalogue for the Logic package: every condition and action type with a plain-English label,
 * its parameter fields, defaults, and small pure helpers shared by the Logic, Rule and Variables
 * screens. No UI and no store in here so it stays testable.
 */
import { mark, t as tr } from '@sap/shared/i18n';
import type { Action, ActionType, Condition, ConditionType, ObjectKind, Project, Rule, SceneObject, Variable } from '@sap/mminer/core/schema';
import { exprVariables, parseExpr as parseExprForCheck } from '@sap/mminer/runtime/rules';
import { newVariable } from '@sap/mminer/core/defaults';
import { FEED_MODE_VAR } from '@sap/mminer/runtime/feed';

export type ParamValue = string | number | boolean;
export type Params = Record<string, ParamValue>;

export type FieldKind =
  | 'object'      // a scene object (stores the id; names, '*', 'anywhere', 'tag:x', '$tapped' are accepted)
  | 'variable'    // a project variable name
  | 'value'       // a value typed like the variable named in params.name
  | 'number'
  | 'text'
  | 'select'
  | 'boolean'
  | 'scene'       // a scene (stores the name)
  | 'screen'      // a screen (stores the name)
  | 'clip'        // a character animation clip
  | 'sound'       // a sound preset or a sound object (writes params.preset or params.target)
  | 'song'        // one of our own songs (stores its id, library/songs.ts)
  | 'look'
  | 'direction'   // launch direction
  | 'key'
  | 'timer'       // a timer name
  | 'amount'      // a number, or the name of a variable holding one
  | 'expr';       // a sum of variables and numbers (calcVar)

export interface FieldDef {
  key: string;
  label: string;
  kind: FieldKind;
  options?: Array<{ value: string; label: string }>;
  default?: ParamValue;
  placeholder?: string;
  hint?: string;
  /** Object fields: an extra first option meaning "any" ('*' or 'anywhere'). */
  any?: { value: string; label: string };
  /** Object fields: offer "anything tagged x" entries. */
  tag?: boolean;
  /** Object fields: offer the rule's event objects ($tapped, $a, $b). */
  event?: boolean;
  /** Object fields: restrict to these kinds. */
  kinds?: ObjectKind[];
  /** Object fields: a point, so markers come first. */
  point?: boolean;
  optional?: boolean;
  step?: number;
  min?: number;
  max?: number;
  unit?: string;
  /** Spans both columns of the field grid. */
  wide?: boolean;
}

export interface ConditionDef { type: ConditionType; label: string; group: 'Triggers' | 'Checks'; fields: FieldDef[]; hint?: string }
export interface ActionDef { type: ActionType; label: string; group: ActionGroup; fields: FieldDef[]; hint?: string }

export type ActionGroup = 'Variables' | 'Objects' | 'Scenes & screens' | 'Sound & feel' | 'Time & game';
export const ACTION_GROUPS: ActionGroup[] = [mark('Variables') as ActionGroup, mark('Objects') as ActionGroup, mark('Scenes & screens') as ActionGroup, mark('Sound & feel') as ActionGroup, mark('Time & game') as ActionGroup];

export const SOUND_PRESETS = ['point', 'hit', 'whoosh', 'cheer', 'click', 'fail', 'jump', 'coin', 'pop', 'crowd', 'smash', 'place', 'clear', 'combo', 'over', 'select', 'whistle'] as const;
export const LOOK_IDS = ['sunny', 'night', 'neon', 'studio', 'flat'] as const;

export const COMPARE_OPS: Array<{ value: string; label: string }> = [
  { value: 'eq', label: mark('is') },
  { value: 'ne', label: mark('is not') },
  { value: 'lt', label: mark('is under') },
  { value: 'lte', label: mark('is at most') },
  { value: 'gt', label: mark('is over') },
  { value: 'gte', label: mark('reaches') },
];

const obj = (key: string, label: string, extra: Partial<FieldDef> = {}): FieldDef => ({ key, label, kind: 'object', event: true, wide: true, ...extra });
const num = (key: string, label: string, def: number, extra: Partial<FieldDef> = {}): FieldDef => ({ key, label, kind: 'number', default: def, step: 0.1, ...extra });
/** A choice; with a number as its default the rule stores numbers, not the texts of the list. */
const sel = (key: string, label: string, options: Array<{ value: string; label: string }>, def: string | number): FieldDef => ({ key, label, kind: 'select', options, default: def });

// ---------- Conditions ----------

export const CONDITIONS: Record<ConditionType, ConditionDef> = {
  sceneStart: { type: 'sceneStart', label: mark('The scene starts'), group: 'Triggers', fields: [], hint: mark('Fires once, right when the scene begins.') },
  every: { type: 'every', label: mark('Every few seconds'), group: 'Triggers', fields: [num('seconds', mark('Seconds'), 1, { min: 0.05, step: 0.5, unit: 's' })] },
  tap: { type: 'tap', label: mark('The player taps'), group: 'Triggers', fields: [obj('target', mark('On'), { event: false, any: { value: '*', label: mark('Anywhere') }, tag: true })] },
  swipe: { type: 'swipe', label: mark('The player swipes'), group: 'Triggers', fields: [obj('target', mark('On'), { event: false, any: { value: 'anywhere', label: mark('Anywhere') }, tag: true }), num('minSpeed', mark('Min speed'), 0, { min: 0, step: 50, unit: 'px/s', optional: true, hint: mark('0 = any swipe') })] },
  keyDown: { type: 'keyDown', label: mark('A key is pressed'), group: 'Triggers', fields: [{ key: 'key', label: mark('Key'), kind: 'key', default: 'Space', placeholder: mark('Space, ArrowLeft, a…'), wide: true }], hint: mark('For play on a computer. Leave the key empty for any key.') },
  collide: { type: 'collide', label: mark('Two things touch'), group: 'Triggers', fields: [obj('a', mark('This'), { event: false, any: { value: '*', label: mark('Anything') }, tag: true }), obj('b', mark('Touches'), { event: false, any: { value: '*', label: mark('Anything') }, tag: true })] },
  enter: { type: 'enter', label: mark('Something enters a zone'), group: 'Triggers', fields: [obj('a', mark('This'), { event: false, any: { value: '*', label: mark('Anything') }, tag: true }), obj('b', mark('Enters'), { event: false, tag: true })], hint: mark('The zone is an object whose body is set to Trigger.') },
  exit: { type: 'exit', label: mark('Something leaves a zone'), group: 'Triggers', fields: [obj('a', mark('This'), { event: false, any: { value: '*', label: mark('Anything') }, tag: true }), obj('b', mark('Leaves'), { event: false, tag: true })] },
  lands: {
    type: 'lands', label: mark('Something lands'), group: 'Triggers',
    fields: [
      obj('target', mark('What lands'), { event: false, any: { value: '*', label: mark('Anything') }, tag: true }),
      sel('side', mark('Side'), [{ value: 'any', label: mark('Either side') }, { value: 'player', label: mark('Player\'s side') }, { value: 'opponent', label: mark('Opponent\'s side') }], 'any'),
      sel('in', mark('In or out'), [{ value: 'any', label: mark('In or out') }, { value: 'in', label: mark('In') }, { value: 'out', label: mark('Out') }], 'any'),
    ],
    hint: mark('Sides come from a court in the scene.'),
  },
  animationEnd: { type: 'animationEnd', label: mark('An animation finishes'), group: 'Triggers', fields: [obj('target', mark('On'), { event: false }), { key: 'clip', label: mark('Clip'), kind: 'clip', default: 'swing' }] },
  varChanged: { type: 'varChanged', label: mark('A variable changes'), group: 'Triggers', fields: [{ key: 'name', label: mark('Variable'), kind: 'variable', wide: true }], hint: mark('Fires once each time the value changes, for example when the door loses HP.') },
  timerDone: { type: 'timerDone', label: mark('A timer ends'), group: 'Triggers', fields: [{ key: 'name', label: mark('Timer'), kind: 'timer', default: 'timer', wide: true }], hint: mark('Start timers with the "Start a timer" action.') },
  beat: {
    type: 'beat', label: mark('On the beat'), group: 'Triggers',
    fields: [{ ...sel('every', mark('How often'), [{ value: '0.5', label: mark('Twice a beat') }, { value: '1', label: mark('Every beat') }, { value: '2', label: mark('Every 2 beats') }, { value: '4', label: mark('Every 4 beats') }, { value: '16', label: mark('Every 16 beats') }], 1), wide: true }],
    hint: mark('Follows the music of the game. Without music it counts 120 beats a minute.'),
  },
  near: { type: 'near', label: mark('Two things are close'), group: 'Checks', fields: [obj('a', mark('This')), obj('b', mark('Is near')), num('distance', mark('Within'), 1.5, { min: 0.05, unit: 'm' })] },
  varCompare: { type: 'varCompare', label: mark('A variable is…'), group: 'Checks', fields: [{ key: 'name', label: mark('Variable'), kind: 'variable', wide: true }, sel('op', mark('Compare'), COMPARE_OPS, 'gte'), { key: 'value', label: mark('Value'), kind: 'value', default: 10 }] },
  belowFloor: { type: 'belowFloor', label: mark('Something falls too low'), group: 'Checks', fields: [obj('target', mark('What')), num('y', mark('Below height'), -5, { step: 0.5, unit: 'm' })] },
  varVsVar: { type: 'varVsVar', label: mark('A variable compared with another'), group: 'Checks', fields: [{ key: 'name', label: mark('Variable'), kind: 'variable', wide: true }, sel('op', mark('Compare'), COMPARE_OPS, 'gt'), { key: 'other', label: mark('Other variable'), kind: 'variable' }], hint: mark('For example progress is over best.') },
  chance: { type: 'chance', label: mark('By chance'), group: 'Checks', fields: [num('percent', mark('Chance'), 50, { min: 0, max: 100, step: 5, unit: '%', wide: true, hint: mark('50 = half the time, 10 = now and then') })], hint: mark('Rolls the dice each time the trigger fires. Pair it with a trigger such as Every few seconds.') },
  onBeat: { type: 'onBeat', label: mark('Right on the beat'), group: 'Checks', fields: [{ ...sel('window', mark('How exact'), [{ value: 'easy', label: mark('Easy') }, { value: 'normal', label: mark('Normal') }, { value: 'strict', label: mark('Strict') }], 'normal'), wide: true }], hint: mark('Pair it with a trigger such as The player taps. Each beat counts once, and tapping very fast hits none.') },
};

export const TRIGGER_TYPES: ConditionType[] = ['sceneStart', 'every', 'tap', 'swipe', 'keyDown', 'collide', 'enter', 'exit', 'lands', 'animationEnd', 'timerDone', 'varChanged', 'beat'];
export const CHECK_TYPES: ConditionType[] = ['near', 'varCompare', 'varVsVar', 'chance', 'belowFloor', 'onBeat'];
export const CONDITION_TYPES: ConditionType[] = [...TRIGGER_TYPES, ...CHECK_TYPES];

export function isTrigger(type: ConditionType): boolean { return CONDITIONS[type].group === 'Triggers'; }

// ---------- Actions ----------

export const ACTIONS: Record<ActionType, ActionDef> = {
  setVar: { type: 'setVar', label: mark('Set a variable'), group: 'Variables', fields: [{ key: 'name', label: mark('Variable'), kind: 'variable' }, { key: 'value', label: mark('To'), kind: 'value', default: 0 }] },
  addVar: { type: 'addVar', label: mark('Add to a variable'), group: 'Variables', fields: [{ key: 'name', label: mark('Variable'), kind: 'variable' }, num('value', mark('Add'), 1, { step: 1, hint: mark('A negative number takes away') })] },
  toggleVar: { type: 'toggleVar', label: mark('Flip a yes/no variable'), group: 'Variables', fields: [{ key: 'name', label: mark('Variable'), kind: 'variable', wide: true }] },
  maxVar: { type: 'maxVar', label: mark('Keep the highest'), group: 'Variables', fields: [{ key: 'name', label: mark('Variable'), kind: 'variable' }, { key: 'from', label: mark('Highest of'), kind: 'variable' }], hint: mark('Good for a best score: variable = max(variable, other).') },
  mulVar: { type: 'mulVar', label: mark('Multiply a variable'), group: 'Variables', fields: [{ key: 'name', label: mark('Variable'), kind: 'variable' }, { key: 'by', label: mark('Times'), kind: 'amount', default: 2, hint: mark('A number or a variable; 0.5 halves it') }] },
  clampVar: { type: 'clampVar', label: mark('Keep within a range'), group: 'Variables', fields: [{ key: 'name', label: mark('Variable'), kind: 'variable', wide: true }, { key: 'min', label: mark('Lowest'), kind: 'amount', default: 0 }, { key: 'max', label: mark('Highest'), kind: 'amount', default: 10 }], hint: mark('Each limit is a number or a variable. Leave one empty for no limit on that side.') },
  randomVar: { type: 'randomVar', label: mark('Random whole number'), group: 'Variables', fields: [{ key: 'name', label: mark('Variable'), kind: 'variable', wide: true }, { key: 'min', label: mark('From'), kind: 'amount', default: 1 }, { key: 'max', label: mark('To'), kind: 'amount', default: 6 }], hint: mark('Both ends can come up: 1 to 6 is a dice roll.') },
  calcVar: { type: 'calcVar', label: mark('Work out a sum'), group: 'Variables', fields: [{ key: 'name', label: mark('Variable'), kind: 'variable', wide: true }, { key: 'expr', label: mark('Equals'), kind: 'expr', default: 'score * 2', placeholder: mark('score * 2 + bonus'), wide: true }], hint: mark('Use variables, numbers, + − × ÷ and brackets, and min( ), max( ), round( ), floor( ), ceil( ), abs( ).') },
  pickVar: { type: 'pickVar', label: mark('Pick one at random'), group: 'Variables', fields: [{ key: 'name', label: mark('Variable'), kind: 'variable', wide: true }, { key: 'values', label: mark('One of'), kind: 'text', default: 'red, green, blue', placeholder: mark('red, green, blue  or  1, 2, 3'), wide: true }], hint: mark('Sets the variable to one of these, by chance. Rules that check the variable then do different things.') },

  playAnim: { type: 'playAnim', label: mark('Play an animation'), group: 'Objects', hint: mark('Characters and rigged humanoid models play any of the 500 library clips; one-shots return to the loop by themselves.'), fields: [obj('target', mark('On')), { key: 'clip', label: mark('Clip'), kind: 'clip', default: 'jump', wide: true }, { key: 'loop', label: mark('Loop'), kind: 'boolean', default: false }, { key: 'layer', label: mark('Plays on'), kind: 'select', default: 'body', options: [{ value: 'body', label: mark('Whole body') }, { value: 'upper', label: mark('Arms and upper body (over walking)') }] }] },
  show: { type: 'show', label: mark('Show an object'), group: 'Objects', fields: [obj('target', mark('Object'))] },
  hide: { type: 'hide', label: mark('Hide an object'), group: 'Objects', fields: [obj('target', mark('Object'))] },
  destroy: { type: 'destroy', label: mark('Remove an object'), group: 'Objects', fields: [obj('target', mark('Object'))] },
  spawn: { type: 'spawn', label: mark('Spawn a copy'), group: 'Objects', fields: [obj('template', mark('Copy of'), { event: false }), obj('at', mark('At'), { point: true, optional: true, tag: false }), { key: 'name', label: mark('Name the copy'), kind: 'text', optional: true, placeholder: mark('optional'), wide: true }] },
  moveTo: { type: 'moveTo', label: mark('Move an object to a point'), group: 'Objects', fields: [obj('target', mark('Move')), obj('to', mark('To'), { point: true }), num('seconds', mark('Seconds'), 1, { min: 0.05, step: 0.5, unit: 's', hint: mark('Characters with a mover run there instead') })] },
  teleport: { type: 'teleport', label: mark('Put an object at a point'), group: 'Objects', fields: [obj('target', mark('Put')), obj('to', mark('At'), { point: true })] },
  launch: { type: 'launch', label: mark('Launch an object'), group: 'Objects', fields: [obj('target', mark('Launch')), { key: 'direction', label: mark('Direction'), kind: 'direction', default: 'forward', wide: true }, num('speed', mark('Speed'), 10, { min: 0, step: 1, unit: 'm/s', hint: mark('0 lets the swipe decide') }), num('up', mark('Arc'), 0.5, { min: 0, max: 2, step: 0.05 })] },
  setSpeedScale: { type: 'setSpeedScale', label: mark('Change an object\'s speed'), group: 'Objects', fields: [obj('target', mark('Object')), num('factor', mark('Multiply by'), 1.1, { min: 0.05, step: 0.05, unit: 'x', hint: mark('1.1 = 10% faster, 0.8 = 20% slower') }), { key: 'absolute', label: mark('Set the speed instead of multiplying'), kind: 'boolean', default: false, wide: true }] },
  addForce: { type: 'addForce', label: mark('Push an object'), group: 'Objects', fields: [obj('target', mark('Push')), num('x', 'X', 0, { step: 0.5 }), num('y', 'Y', 5, { step: 0.5 }), num('z', 'Z', 0, { step: 0.5 })] },
  serve: { type: 'serve', label: mark('Serve a projectile'), group: 'Objects', fields: [obj('target', mark('Serve'), { event: false }), obj('from', mark('From'), { point: true }), obj('towards', mark('Towards')), num('speed', mark('Power'), 1, { min: 0.1, max: 3, step: 0.1, unit: 'x' })], hint: mark('Needs the projectile built-in on the object.') },
  effect: { type: 'effect', label: mark('Play or stop an effect'), group: 'Objects', fields: [obj('target', mark('Effect'), { kinds: ['effect'], event: false }), sel('do', mark('Do'), [{ value: 'play', label: mark('Play') }, { value: 'burst', label: mark('Burst once') }, { value: 'stop', label: mark('Stop') }], 'play')] },
  callScript: { type: 'callScript', label: mark('Call a script method'), group: 'Objects', fields: [obj('target', mark('On')), { key: 'method', label: mark('Method'), kind: 'text', placeholder: mark('e.g. stop'), wide: true }], hint: mark('Methods come from built-ins and scripts: runTo, stop, hitToward…') },

  goToScene: { type: 'goToScene', label: mark('Go to a scene'), group: 'Scenes & screens', fields: [{ key: 'scene', label: mark('Scene'), kind: 'scene' }, sel('transition', mark('Transition'), [{ value: 'fade', label: mark('Fade') }, { value: 'cut', label: mark('Cut') }, { value: 'slide', label: mark('Slide') }], 'fade')] },
  restartScene: { type: 'restartScene', label: mark('Restart the scene'), group: 'Scenes & screens', fields: [] },
  showScreen: { type: 'showScreen', label: mark('Show a screen'), group: 'Scenes & screens', fields: [{ key: 'screen', label: mark('Screen'), kind: 'screen', wide: true }] },
  hideScreen: { type: 'hideScreen', label: mark('Hide a screen'), group: 'Scenes & screens', fields: [{ key: 'screen', label: mark('Screen'), kind: 'screen', wide: true }] },

  playSound: { type: 'playSound', label: mark('Play a sound'), group: 'Sound & feel', fields: [{ key: 'preset', label: mark('Sound'), kind: 'sound', default: 'pop' }, num('volume', mark('Volume'), 0.8, { min: 0, max: 1, step: 0.1 })] },
  playMusic: { type: 'playMusic', label: mark('Change the music'), group: 'Sound & feel', fields: [{ key: 'song', label: mark('Song'), kind: 'song', wide: true }, { key: 'restart', label: mark('Start it again if it is playing already'), kind: 'boolean', default: false, wide: true }], hint: mark('The song goes on over the next scenes. A new run starts with the song of the game again.') },
  stopMusic: { type: 'stopMusic', label: mark('Stop the music'), group: 'Sound & feel', fields: [num('seconds', mark('Fade out'), 1, { min: 0, max: 10, step: 0.5, unit: 's' })] },
  setLook: { type: 'setLook', label: mark('Change the look'), group: 'Sound & feel', fields: [{ key: 'look', label: mark('Look'), kind: 'look', default: 'sunny', wide: true }] },
  shake: { type: 'shake', label: mark('Shake the camera'), group: 'Sound & feel', fields: [num('strength', mark('Strength'), 0.25, { min: 0.02, max: 2, step: 0.05, unit: 'm' }), num('seconds', mark('For'), 0.3, { min: 0.05, max: 3, step: 0.05, unit: 's' })] },
  flash: { type: 'flash', label: mark('Flash the screen'), group: 'Sound & feel', fields: [{ key: 'color', label: mark('Colour'), kind: 'text', default: '#FFFFFF', placeholder: '#FFFFFF' }, num('seconds', mark('For'), 0.25, { min: 0.05, max: 2, step: 0.05, unit: 's' })] },
  burst: { type: 'burst', label: mark('Particles at a point'), group: 'Sound & feel', fields: [obj('at', mark('At'), { point: true }), { key: 'color', label: mark('Colour'), kind: 'text', default: '#FFD27A', placeholder: '#FFD27A' }, num('count', mark('Amount'), 24, { min: 1, max: 200, step: 1 }), num('speed', mark('Speed'), 3, { min: 0, max: 20, step: 0.5 }), sel('shape', mark('Shape'), [{ value: 'dot', label: mark('Sparks') }, { value: 'star', label: mark('Stars') }, { value: 'square', label: mark('Shards') }], 'dot')] },
  popText: { type: 'popText', label: mark('Floating text'), group: 'Sound & feel', fields: [{ key: 'text', label: mark('Text'), kind: 'text', default: '+1', placeholder: mark('+1 or {score}'), wide: true }, obj('at', mark('At'), { point: true }), { key: 'color', label: mark('Colour'), kind: 'text', default: '#FFFFFF', placeholder: '#FFFFFF' }] },
  vibrate: { type: 'vibrate', label: mark('Vibrate the phone'), group: 'Sound & feel', fields: [num('ms', mark('For'), 60, { min: 10, max: 1000, step: 10, unit: 'ms' })] },
  slowMotion: { type: 'slowMotion', label: mark('Slow motion for a moment'), group: 'Sound & feel', fields: [num('factor', mark('Speed'), 0.3, { min: 0.05, max: 1, step: 0.05, unit: 'x' }), num('seconds', mark('For'), 1.5, { min: 0.1, step: 0.5, unit: 's' })] },
  postPulse: { type: 'postPulse', label: mark('Pulse the glow'), group: 'Sound & feel', fields: [num('bloom', mark('Extra glow'), 0.8, { min: 0, max: 3, step: 0.1 }), num('fringing', mark('Colour fringe'), 0.3, { min: 0, max: 2, step: 0.1 }), num('vignette', mark('Dark corners'), 0, { min: 0, max: 1, step: 0.1 }), num('brightness', mark('Brightness'), 0, { min: -1, max: 1, step: 0.1 }), num('seconds', mark('For'), 0.4, { min: 0.05, max: 3, step: 0.05, unit: 's' })], hint: mark('A short boost that fades away. Works in scenes with post effects on (Settings › Post effects).') },
  setLight: { type: 'setLight', label: mark('Change a light'), group: 'Sound & feel', fields: [obj('target', mark('Light'), { kinds: ['light'], event: false }), num('intensity', mark('Brightness'), 1, { min: 0, max: 10, step: 0.1 }), { key: 'color', label: mark('Colour'), kind: 'text', optional: true, placeholder: '#FFD27A (empty = keep)' }] },

  startTimer: { type: 'startTimer', label: mark('Start a timer'), group: 'Time & game', fields: [{ key: 'name', label: mark('Timer'), kind: 'timer', default: 'timer' }, num('seconds', mark('Seconds'), 2, { min: 0.05, step: 0.5, unit: 's' })], hint: mark('When it ends, rules with "A timer ends" fire.') },
  pause: { type: 'pause', label: mark('Pause the game'), group: 'Time & game', fields: [] },
  resume: { type: 'resume', label: mark('Resume the game'), group: 'Time & game', fields: [] },
  save: { type: 'save', label: mark('Save progress'), group: 'Time & game', fields: [], hint: mark('Writes the variables marked "saved" to the device.') },
  endRun: { type: 'endRun', label: mark('End the run'), group: 'Time & game', fields: [{ key: 'score', label: mark('Score'), kind: 'variable', optional: true, wide: true }], hint: mark('In a game feed (Swipe & Play) the run is over and the feed shows the result. Elsewhere it does nothing, so keep your own game-over screen.') },
  levelDone: { type: 'levelDone', label: mark('A level is done'), group: 'Time & game', fields: [{ key: 'level', label: mark('Level'), kind: 'variable', default: 'level' }, { key: 'score', label: mark('Score'), kind: 'variable', optional: true }], hint: mark('In a game feed the run goes on with the next level; the feed keeps count.') },
  log: { type: 'log', label: mark('Write a log line'), group: 'Time & game', fields: [{ key: 'text', label: mark('Text'), kind: 'text', default: 'Hello', wide: true }], hint: mark('Shows in the play-test log.') },
};

export const ACTION_TYPES: ActionType[] = [
  'setVar', 'addVar', 'toggleVar', 'maxVar', 'mulVar', 'clampVar', 'randomVar', 'calcVar', 'pickVar',
  'playAnim', 'show', 'hide', 'destroy', 'spawn', 'moveTo', 'teleport', 'launch', 'setSpeedScale', 'addForce', 'serve', 'effect', 'callScript',
  'goToScene', 'restartScene', 'showScreen', 'hideScreen',
  'playSound', 'playMusic', 'stopMusic', 'setLook', 'vibrate', 'slowMotion', 'shake', 'flash', 'burst', 'popText', 'postPulse', 'setLight',
  'startTimer', 'pause', 'resume', 'save', 'endRun', 'levelDone', 'log',
];

export function conditionLabel(type: string): string { return (CONDITIONS as Record<string, ConditionDef | undefined>)[type]?.label ?? type; }
/** An action's fields as its editor shows them (setSpeedScale with `absolute` sets a factor, 0 = stopped). */
export function actionFields(action: Pick<Action, 'type' | 'params'>): FieldDef[] {
  const fields = (ACTIONS as Record<string, ActionDef | undefined>)[action.type]?.fields ?? [];
  if (action.type !== 'setSpeedScale' || !(action.params.absolute === true || action.params.absolute === 'true')) return fields;
  return fields.map((f) => (f.key === 'factor' ? { ...f, label: tr('Set to'), min: 0, hint: tr('1 = normal speed, 2 = twice as fast, 0 = stopped') } : f));
}
export function actionLabel(type: string): string { return (ACTIONS as Record<string, ActionDef | undefined>)[type]?.label ?? type; }

// ---------- Defaults ----------

/** What the pickers know about the scene when they choose sensible defaults. */
export interface DefaultsContext {
  objects: SceneObject[];
  variables: Variable[];
  sceneNames: string[];
  screenNames: string[];
}

const QUIET_KINDS: ObjectKind[] = ['camera', 'light', 'group'];
const PICK_ORDER: ObjectKind[] = ['character', 'sprite', 'model', 'primitive', 'text', 'marker', 'effect', 'sound', 'screen'];

/** Objects worth picking by default: not cameras, lights or groups. */
export function interestingObjects(objects: SceneObject[], kinds?: ObjectKind[]): SceneObject[] {
  return objects.filter((o) => (kinds ? kinds.includes(o.kind) : !QUIET_KINDS.includes(o.kind)));
}

/** The same objects, characters first, then things, then markers and the rest (stable within a kind). */
function pickOrder(objects: SceneObject[]): SceneObject[] {
  const rank = (o: SceneObject) => { const i = PICK_ORDER.indexOf(o.kind); return i < 0 ? PICK_ORDER.length : i; };
  return objects.map((o, i) => ({ o, i })).sort((x, y) => rank(x.o) - rank(y.o) || x.i - y.i).map((x) => x.o);
}

export function defaultFor(field: FieldDef, ctx: DefaultsContext, slot = 0): ParamValue | undefined {
  switch (field.kind) {
    case 'object': {
      if (field.any) return field.any.value;
      if (field.optional) return undefined;
      const pool = field.point ? [...interestingObjects(ctx.objects, ['marker']), ...pickOrder(interestingObjects(ctx.objects, field.kinds))] : pickOrder(interestingObjects(ctx.objects, field.kinds));
      const pick = pool[Math.min(slot, Math.max(0, pool.length - 1))];
      return pick?.id ?? '';
    }
    case 'variable': return ctx.variables[0]?.name ?? '';
    case 'value': return field.default ?? 0;
    case 'scene': return ctx.sceneNames[0] ?? '';
    case 'screen': return ctx.screenNames[0] ?? '';
    case 'sound': return field.default ?? 'pop';
    case 'song': return field.default ?? '';
    case 'clip': return field.default ?? 'jump';
    case 'look': return field.default ?? 'sunny';
    case 'direction': return field.default ?? 'forward';
    case 'boolean': return field.default ?? false;
    case 'number': return field.default ?? 0;
    case 'key': case 'timer': case 'text': case 'select': case 'expr': return field.optional ? undefined : field.default ?? '';
    case 'amount': return field.optional ? undefined : field.default ?? 0;
    default: return field.default;
  }
}

/** Default params for a condition or action type. Object fields get different objects when there are several. */
export function defaultParams(fields: FieldDef[], ctx: DefaultsContext): Params {
  const out: Params = {};
  let slot = 0, pointSlot = 0;
  for (const f of fields) {
    const v = defaultFor(f, ctx, f.kind === 'object' && !f.any ? (f.point ? pointSlot++ : slot++) : 0);
    if (v !== undefined) out[f.key] = v;
  }
  return out;
}

/** Params for a new type, keeping what the old params had under the same keys. */
export function retypeParams(fields: FieldDef[], ctx: DefaultsContext, previous: Params): Params {
  const fresh = defaultParams(fields, ctx);
  for (const f of fields) if (previous[f.key] !== undefined && f.kind !== 'select') fresh[f.key] = previous[f.key];
  return fresh;
}

export function newCondition(type: ConditionType, ctx: DefaultsContext): Condition {
  return { type, params: defaultParams(CONDITIONS[type].fields, ctx) };
}

export function newAction(type: ActionType, ctx: DefaultsContext): Action {
  return { type, params: defaultParams(ACTIONS[type].fields, ctx) };
}

/** A sensible first action: add to the first variable, or play a sound when there are none. */
export function suggestedActionType(ctx: DefaultsContext): ActionType {
  return ctx.variables.length > 0 ? 'addVar' : 'playSound';
}

/** Event objects a rule's trigger hands to its actions and checks. */
export function eventRefsFor(rule: Pick<Rule, 'when'>): Array<{ value: string; label: string }> {
  const trigger = rule.when.find((c) => isTrigger(c.type));
  if (!trigger) return [];
  switch (trigger.type) {
    case 'tap': case 'swipe': return [{ value: '$tapped', label: tr('The tapped object') }];
    case 'collide': case 'enter': case 'exit': return [{ value: '$a', label: tr('The first one (a)') }, { value: '$b', label: tr('The second one (b)') }];
    case 'lands': return [{ value: '$a', label: tr('The thing that landed') }];
    case 'animationEnd': return [{ value: '$a', label: tr('The animated object') }];
    default: return [];
  }
}

// ---------- Reading rules ----------

const OBJECT_KEYS = new Set(['target', 'a', 'b', 'template', 'at', 'to', 'from', 'towards']);

/** Every object-like reference a rule makes (ids, names, tags, event refs). */
export function ruleRefs(rule: Pick<Rule, 'when' | 'then'>): string[] {
  const refs: string[] = [];
  const take = (params: Params) => {
    for (const [k, v] of Object.entries(params)) {
      if (typeof v !== 'string' || !v) continue;
      if (OBJECT_KEYS.has(k)) refs.push(v);
      else if (k === 'direction' && v.startsWith('towards:')) refs.push(v.slice(8));
    }
  };
  for (const c of rule.when) take(c.params);
  for (const a of rule.then) take(a.params);
  return refs;
}

/** Finds the object a reference points at: by id, then by name (case-insensitive, spaces optional). */
export function findObjectByRef(objects: SceneObject[], ref: string): SceneObject | undefined {
  if (!ref || ref === '*' || ref === 'anywhere' || ref.startsWith('$') || ref.startsWith('tag:')) return undefined;
  const lower = ref.toLowerCase();
  return objects.find((o) => o.id === ref) ?? objects.find((o) => o.name === ref) ?? objects.find((o) => o.name.toLowerCase() === lower) ?? objects.find((o) => o.name.replace(/\s+/g, '').toLowerCase() === lower);
}

/** The scene objects a rule talks about, in order of first mention. */
export function objectsInRule(rule: Pick<Rule, 'when' | 'then'>, objects: SceneObject[]): SceneObject[] {
  const seen = new Set<string>();
  const out: SceneObject[] = [];
  for (const ref of ruleRefs(rule)) {
    const o = findObjectByRef(objects, ref);
    if (o && !seen.has(o.id)) { seen.add(o.id); out.push(o); }
  }
  return out;
}

/** Distinct rule groups, in order of first use. */
export function groupsIn(rules: Rule[]): string[] {
  const out: string[] = [];
  for (const r of rules) { const g = r.group?.trim(); if (g && !out.includes(g)) out.push(g); }
  return out;
}

/** Timer names started by any rule in the scene. */
export function timerNames(rules: Rule[]): string[] {
  const out = new Set<string>();
  for (const r of rules) for (const a of r.then) if (a.type === 'startTimer' && a.params.name) out.add(String(a.params.name));
  for (const r of rules) for (const c of r.when) if (c.type === 'timerDone' && c.params.name) out.add(String(c.params.name));
  return [...out];
}

/** Turns a raw reference into words. `name` resolves ids to names (the store's objectName). */
export function prettyRef(ref: string, name: (id: string) => string = (x) => x): string {
  if (!ref) return tr('nothing');
  if (ref === '*' || ref === 'anything') return tr('anything');
  if (ref === 'anywhere') return tr('anywhere');
  if (ref === '$tapped') return tr('the tapped object');
  if (ref === '$a') return tr('it');
  if (ref === '$b') return tr('the other one');
  if (ref.startsWith('tag:')) return tr`anything tagged ${ref.slice(4)}`;
  return name(ref);
}

/** Tidies a description: "towards:o_123" becomes "towards Name", and any raw id left in the text (e.g. a sound object) reads as its name. */
export function polishDescription(text: string, name: (id: string) => string = (x) => x): string {
  return text
    .replace(/towards:(\S+)/g, (_m, id: string) => tr`towards ${prettyRef(id, name)}`)
    .replace(/\b[a-z]{1,3}_[a-z0-9]{7}\b/g, (id) => name(id));
}

/** Problems that stop a rule from doing anything useful. Empty means fine. */
export function ruleProblems(rule: Pick<Rule, 'when' | 'then'>): string[] {
  const out: string[] = [];
  if (rule.when.length === 0) out.push(mark('Add what starts the rule.'));
  if (rule.then.length === 0) out.push(mark('Add what happens.'));
  const triggers = rule.when.filter((c) => isTrigger(c.type));
  if (triggers.length > 1) out.push(mark('Only the first trigger starts the rule; the others are ignored.'));
  if (triggers.length === 0 && rule.when.some((c) => c.type === 'chance')) out.push(mark('A chance check needs a trigger to roll on, such as Every few seconds or a tap.'));
  if (triggers.length === 0 && rule.when.some((c) => c.type === 'onBeat')) out.push(mark('Right on the beat needs a trigger to judge, such as The player taps.'));
  if (rule.then.some((a) => a.type === 'playMusic' && !a.params.song)) out.push(mark('Choose the song for Change the music.'));
  for (const a of rule.then) if (a.type === 'calcVar') { const err = exprProblem(String(a.params.expr ?? '')); if (err) out.push(`${mark('Sum')}: ${err}`); }
  return out;
}

// ---------- Variables ----------

export const VARIABLE_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
export function isValidVariableName(name: string): boolean { return VARIABLE_NAME.test(name); }

const SUGGESTED_NAMES = ['score', 'lives', 'coins', 'level', 'time', 'best', 'combo', 'health', 'speed', 'round'];

/** A name no other variable has: the next free suggestion, then var2, var3… */
export function uniqueVariableName(existing: Array<{ name: string }>, base?: string): string {
  const taken = new Set(existing.map((v) => v.name.toLowerCase()));
  if (base) {
    const clean = base.replace(/[^A-Za-z0-9_]/g, '_').replace(/^(\d)/, '_$1') || 'var';
    if (!taken.has(clean.toLowerCase())) return clean;
    for (let i = 2; i < 1000; i++) if (!taken.has(`${clean}${i}`.toLowerCase())) return `${clean}${i}`;
  }
  for (const n of SUGGESTED_NAMES) if (!taken.has(n)) return n;
  for (let i = 2; i < 1000; i++) if (!taken.has(`var${i}`)) return `var${i}`;
  return `var${Date.now()}`;
}

const VAR_KEYS: Record<string, string[]> = {
  setVar: ['name'], addVar: ['name'], toggleVar: ['name'], maxVar: ['name', 'from'], varCompare: ['name'], varVsVar: ['name', 'other'], varChanged: ['name'],
  mulVar: ['name', 'by'], clampVar: ['name', 'min', 'max'], randomVar: ['name', 'min', 'max'], calcVar: ['name'], pickVar: ['name'],
};

/**
 * The variables these rules set or change that the project does not have yet, ready to add. Only their actions count:
 * a word a rule merely compares may be misread, and the export's check has to say so.
 */
export function missingVariables(rules: Rule[], existing: Array<{ name: string }>): Variable[] {
  const out: Variable[] = [];
  const known = (name: string) => name === FEED_MODE_VAR || [...existing, ...out].some((v) => v.name === name);
  for (const r of rules) for (const a of r.then) {
    const name = VAR_KEYS[a.type] ? String(a.params.name ?? '') : '';
    if (!VARIABLE_NAME.test(name) || known(name)) continue;
    const to = a.type === 'setVar' ? a.params.value : 0;
    const text = typeof to === 'string' && to !== '' && !Number.isFinite(Number(to)) && !known(to);
    out.push(newVariable(name, a.type === 'toggleVar' || typeof to === 'boolean' ? false : text ? '' : 0));
  }
  return out;
}

/** Whether an expression (calcVar) mentions a variable. */
function exprUses(expr: unknown, name: string): boolean { return typeof expr === 'string' && exprVariables(expr).includes(name); }

/** Renames a variable inside an expression, leaving functions (min, max…) alone. */
export function renameInExpr(expr: string, from: string, to: string): string {
  return expr.replace(/\b[A-Za-z_]\w*\b(?!\s*\()/g, (w: string) => (w === from ? to : w));
}

/** Empty when the sum reads well, else a plain-language problem. */
export function exprProblem(expr: string): string {
  const r = parseExprForCheck(expr);
  return typeof r === 'string' ? r : '';
}

/** How many rules (across every scene) and screens mention a variable. */
export function variableUses(project: Project, name: string): { rules: number; screens: number } {
  let rules = 0;
  for (const s of project.scenes) for (const r of s.rules) {
    const hit = r.when.some((c) => (VAR_KEYS[c.type] ?? []).some((k) => c.params[k] === name)) || r.then.some((a) => (VAR_KEYS[a.type] ?? []).some((k) => a.params[k] === name) || (a.type === 'calcVar' && exprUses(a.params.expr, name)));
    if (hit) rules++;
  }
  let screens = 0;
  const token = `{${name}}`;
  for (const sc of project.screens) if (sc.elements.some((e) => e.bind === name || e.maxVar === name || e.minVar === name || e.showWhen?.name === name || e.showWhen?.other === name || (e.text ?? '').includes(token))) screens++;
  return { rules, screens };
}

/** Renames a variable in the project draft and everywhere rules, screens and text objects use it. */
export function renameVariableEverywhere(draft: Project, from: string, to: string): void {
  if (from === to) return;
  const v = draft.variables.find((x) => x.name === from);
  if (v) v.name = to;
  const token = new RegExp(`\\{${from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\}`, 'g');
  for (const s of draft.scenes) {
    for (const r of s.rules) {
      for (const c of r.when) for (const k of VAR_KEYS[c.type] ?? []) if (c.params[k] === from) c.params[k] = to;
      for (const a of r.then) {
        for (const k of VAR_KEYS[a.type] ?? []) if (a.params[k] === from) a.params[k] = to;
        if (a.type === 'calcVar' && typeof a.params.expr === 'string') a.params.expr = renameInExpr(a.params.expr, from, to);
      }
    }
    for (const o of s.objects) if (o.text?.bind === from) o.text.bind = to;
  }
  for (const sc of draft.screens) for (const e of sc.elements) {
    if (e.bind === from) e.bind = to;
    if (e.maxVar === from) e.maxVar = to;
    if (e.minVar === from) e.minVar = to;
    if (e.showWhen?.name === from) e.showWhen.name = to;
    if (e.showWhen?.other === from) e.showWhen.other = to;
    if (e.text) e.text = e.text.replace(token, `{${to}}`);
    for (const a of e.actions ?? []) for (const k of VAR_KEYS[a.type] ?? []) if (a.params[k] === from) a.params[k] = to;
  }
}

/** Converts a value to a variable type without losing the obvious meaning. */
export function coerceValue(value: ParamValue, type: Variable['type']): ParamValue {
  switch (type) {
    case 'number': { const n = typeof value === 'boolean' ? (value ? 1 : 0) : Number(value); return Number.isFinite(n) ? n : 0; }
    case 'boolean': return value === true || value === 'true' || value === 'yes' || (typeof value === 'number' && value > 0);
    default: return String(value);
  }
}

/** Parses typed text into the value a rule should store: numbers and true/false become typed. */
export function parseTypedValue(text: string, type?: Variable['type']): ParamValue {
  const t = text.trim();
  if (type === 'string') return text;
  if (type === 'boolean') return t === 'true' || t === 'yes' || t === '1';
  if (type === 'number') { const n = Number(t); return Number.isFinite(n) && t !== '' ? n : 0; }
  if (t !== '' && Number.isFinite(Number(t))) return Number(t);
  if (t === 'true') return true;
  if (t === 'false') return false;
  return text;
}
