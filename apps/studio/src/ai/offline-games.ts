/**
 * The offline game maker: when there is no AI key or the server is down, a one-line description
 * ("make me fishing game") still becomes a solid, playable game. Common genres map to hand-made
 * templates written as game plans (the same format the AI returns), so they go through the same
 * builder, checks and test run. It asks the same kind of questions locally: genre (when unclear),
 * look and feel, and how you win.
 */
import type { UiThemeId } from '@sap/mminer/core/schema';
import {
  behaviour, outlineOf, planElement, planObject, planRule, planScene, step,
  type GameOutline, type GamePlan, type PlanElement, type PlanObject, type PlanPost, type PlanRule, type PlanScene, type PlanScript, type PlanStep, type PlanVariable,
} from './game-plan';
import type { ClarifyAnswer, ClarifyQuestion } from './game-types';

export type GenreId = 'fishing' | 'racing' | 'runner' | 'shooter' | 'puzzle' | 'platformer' | 'clicker' | 'catch' | 'quiz' | 'farming' | 'dodge';
export type MoodId = 'cute' | 'neon' | 'cosy' | 'retro';
export type GoalId = 'endless' | 'timed' | 'levels';

export interface OfflineChoice { genre: GenreId; mood: MoodId; goal: GoalId; kid: boolean }

// ---------- genre detection ----------

const GENRE_WORDS: Array<[GenreId, RegExp]> = [
  ['fishing', /\b(fish\w*|angl\w*|lake|pond|sea|ocean|rod|hook)\b/],
  ['racing', /\b(rac\w*|car|cars|kart|driv\w*|road|traffic|speed|motor\w*|truck)\b/],
  ['shooter', /\b(shoot\w*|space|alien\w*|laser\w*|blast\w*|invader\w*|spaceship|gun\w*|bullet\w*|boss)\b/],
  ['platformer', /\b(platform\w*|jump\w*|mario|level\w*|side.?scroll\w*)\b/],
  ['runner', /\b(runner|run|running|endless|dash|parkour|subway)\b/],
  ['puzzle', /\b(puzzl\w*|brain|logic|lights?|tiles?|match|sudoku)\b/],
  ['clicker', /\b(click\w*|idle|tycoon|incremental|tap tap|cookie|mine|mining|tapper)\b/],
  ['catch', /\b(catch\w*|basket|falling|fruit\w*|drop\w*)\b/],
  ['quiz', /\b(quiz\w*|trivia|questions?|maths?|math|school|learn\w*)\b/],
  ['farming', /\b(farm\w*|garden\w*|plant\w*|harvest\w*|crops?|grow\w*|seeds?|vegetabl\w*)\b/],
  ['dodge', /\b(dodg\w*|avoid\w*|meteor\w*|asteroid\w*|surviv\w*|rain)\b/],
];

/** The genre a short description names, or null when it is unclear. */
export function detectGenre(description: string): GenreId | null {
  const d = description.toLowerCase();
  for (const [g, re] of GENRE_WORDS) if (re.test(d)) return g;
  return null;
}

export function isForKids(description: string): boolean {
  return /\b(kid|kids|child|children|little|toddler|son|daughter|brother|sister|nephew|niece|baby|easy|[3-9] ?(year|yr)s?)\b/i.test(description);
}

const GENRE_LABEL: Record<GenreId, string> = {
  fishing: 'Fishing', racing: 'Racing', runner: 'Endless runner', shooter: 'Space shooter', puzzle: 'Puzzle', platformer: 'Platformer',
  clicker: 'Clicker', catch: 'Catch the falling things', quiz: 'Quiz', farming: 'Farming', dodge: 'Dodge and survive',
};

const DEFAULT_MOOD: Record<GenreId, MoodId> = {
  fishing: 'cosy', racing: 'neon', runner: 'cute', shooter: 'neon', puzzle: 'neon', platformer: 'cute', clicker: 'cute', catch: 'cute', quiz: 'cute', farming: 'cosy', dodge: 'neon',
};
const DEFAULT_GOAL: Record<GenreId, GoalId> = {
  fishing: 'timed', racing: 'endless', runner: 'endless', shooter: 'levels', puzzle: 'levels', platformer: 'endless', clicker: 'levels', catch: 'endless', quiz: 'endless', farming: 'timed', dodge: 'endless',
};
/** Templates with nothing to lose (no lives) end with the clock, the last level or a Done button. */
const NO_FAIL = new Set<GenreId>(['puzzle', 'clicker', 'farming']);

// ---------- local questions ----------

export function offlineQuestions(description: string): ClarifyQuestion[] {
  const genre = detectGenre(description);
  const kid = isForKids(description);
  const qs: ClarifyQuestion[] = [];
  if (!genre) {
    qs.push({
      id: 'genre', question: 'What kind of game should it be?', why: 'Pick the closest one; you can change everything later.',
      options: [
        { id: 'catch', label: 'Catch falling things', detail: 'Slide a basket, grab fruit, miss the bombs', emoji: '🧺' },
        { id: 'runner', label: 'Endless runner', detail: 'Tap to jump over spikes', emoji: '🏃' },
        { id: 'shooter', label: 'Space shooter', detail: 'Blast aliens as they fly down', emoji: '🚀' },
        { id: 'puzzle', label: 'Puzzle', detail: 'Turn all the lights off', emoji: '🧩' },
      ],
      recommended: 'catch',
    });
  }
  const g = genre ?? 'catch';
  qs.push({
    id: 'mood', question: 'How should it look and feel?', why: 'Sets the colours, buttons and glow.',
    options: [
      { id: 'cute', label: 'Bright and cute', detail: 'Soft colours, round buttons', emoji: '🍭' },
      { id: 'neon', label: 'Neon arcade', detail: 'Dark with glowing colours', emoji: '🌈' },
      { id: 'cosy', label: 'Calm and cosy', detail: 'Warm, gentle, storybook', emoji: '📖' },
      { id: 'retro', label: 'Retro pixel', detail: 'Old console vibes', emoji: '👾' },
    ],
    recommended: kid ? 'cute' : DEFAULT_MOOD[g],
  });
  const noFail = NO_FAIL.has(g);
  qs.push({
    id: 'goal', question: 'How do you win?', why: 'Short rounds and a best score keep people coming back.',
    options: [
      { id: 'endless', label: noFail ? 'Relaxed, no clock' : 'Beat your best score', detail: noFail ? 'Play as long as you like' : 'Three lives, see how far you get', emoji: noFail ? '☕' : '🏆' },
      { id: 'timed', label: 'Race the clock', detail: 'As many points as you can in 60 seconds', emoji: '⏱️' },
      { id: 'levels', label: 'Levels that get harder', detail: 'Reach the target to level up', emoji: '📈' },
    ],
    recommended: DEFAULT_GOAL[g],
  });
  return qs;
}

/** Reads the answers (option ids, labels or "you decide") into a choice. */
export function offlineChoice(description: string, answers: ClarifyAnswer[]): OfflineChoice {
  const qs = offlineQuestions(description);
  // Skipped or missing answers mean "you decide": the recommendation for the chosen genre.
  const pick = (id: string): string | undefined => {
    const q = qs.find((x) => x.id === id);
    if (!q) return undefined;
    const a = answers.find((x) => x.id === id) ?? answers.find((x) => x.question === q.question);
    if (!a || a.skipped) return undefined;
    const opt = q.options.find((o) => o.id === a.optionId) ?? q.options.find((o) => o.label === a.answer);
    return opt?.id;
  };
  const kid = isForKids(description);
  const genre = (detectGenre(description) ?? pick('genre') ?? 'catch') as GenreId;
  return { genre, mood: (pick('mood') ?? (kid ? 'cute' : DEFAULT_MOOD[genre])) as MoodId, goal: (pick('goal') ?? DEFAULT_GOAL[genre]) as GoalId, kid };
}

// ---------- shared look ----------

interface Mood { theme: UiThemeId; primary: string; accent: string; bg: string; ink: string; post: PlanPost }
const MOODS: Record<MoodId, Mood> = {
  cute: { theme: 'candy', primary: '#FF7AB6', accent: '#FFD27A', bg: '#BFE3FF', ink: '#3A2A4A', post: 'soft' },
  neon: { theme: 'neon', primary: '#FF3DCB', accent: '#3DF5FF', bg: '#12031F', ink: '#F2F3F5', post: 'neon' },
  cosy: { theme: 'storybook', primary: '#E2A04A', accent: '#7FB77E', bg: '#F3E6C8', ink: '#4A3520', post: 'soft' },
  retro: { theme: 'retro', primary: '#F2B33D', accent: '#4C8DFF', bg: '#1E2238', ink: '#F2F3F5', post: 'retro' },
};

// ---------- the template parts each genre provides ----------

interface Parts {
  title: string;
  pitch: string;
  howToPlay: string[];
  /** Picture behind every scene (pack id), else the mood's colour. */
  bgImage?: string;
  bgColor?: string;
  objects: PlanObject[];
  rules: PlanRule[];
  /** Decoration on the menu and results scenes. */
  decor: PlanObject[];
  vars?: PlanVariable[];
  hudExtra?: PlanElement[];
  scripts?: PlanScript[];
  /** Points per star on the results screen. */
  starStep: number;
  /** Score target of level 1 and how much it grows. */
  target: number;
  targetStep: number;
  camera?: Partial<PlanScene['camera']>;
  gravity?: number;
  features: string[];
}

const at = (x: number, y: number, z = 0): [number, number, number] => [x, y, z];
const fail = (extra: PlanStep[] = []): PlanStep[] => [
  step('addVar', { name: 'lives', value: -1 }), step('playSound', { preset: 'fail', volume: 0.7 }), step('shake', { strength: 0.15, seconds: 0.25 }),
  step('flash', { color: '#FF5A5A', seconds: 0.2 }), step('vibrate', { ms: 80 }), ...extra,
];
const score = (n: number, where = '$b', color = '#FFD27A'): PlanStep[] => [
  step('addVar', { name: 'score', value: n }), step('popText', { text: `+${n}`, at: where, color }), step('burst', { at: where, color, count: 14, speed: 3, shape: n > 1 ? 'star' : 'dot' }),
  step('playSound', { preset: n > 1 ? 'cheer' : 'coin', volume: 0.6 }), step('vibrate', { ms: 15 }),
];
const spawner = (name: string, template: string, x: number, y: number, s: Record<string, number | string | boolean>): PlanObject =>
  planObject(name, 'marker', { position: at(x, y), markerTag: name.toLowerCase().replace(/\s+/g, '-'), behaviours: [behaviour('spawner', { template, jitter: 0.3, max: 30, ...s })], about: `Makes copies of ${template}.` });
const sprite = (name: string, asset: string | null, x: number, y: number, h: number, o: Partial<PlanObject> = {}): PlanObject => planObject(name, 'sprite', { asset, position: at(x, y), size: [0, h, 0], ...o });
const box = (name: string, x: number, y: number, w: number, h: number, color: string, o: Partial<PlanObject> = {}): PlanObject => planObject(name, 'primitive', { shape: 'box', position: at(x, y), size: [w, h, 0.2], color, ...o });
const ball = (name: string, x: number, y: number, w: number, h: number, color: string, o: Partial<PlanObject> = {}): PlanObject => planObject(name, 'primitive', { shape: 'sphere', position: at(x, y), size: [w, h, 0.2], color, ...o });
const template = (o: PlanObject, tag: string, body: PlanObject['physics'] = 'trigger'): PlanObject => ({ ...o, visible: false, physics: body, tags: [tag], about: `Template: copies of it are made while playing (${tag}).` });

function fishing(m: Mood, kid: boolean): Parts {
  const k = kid ? 0.8 : 1;
  // A fish: an oval body (the template, tapped) with a tail and an eye that let taps through to it.
  // Children sit in the body's own units (they scale with it) and are copied with it by the spawner.
  const fish = (name: string, color: string, w: number, tag: string, dir: 1 | -1): PlanObject[] => [
    template(ball(name, 0, -20, w, w * 0.55, color, { collider: 'sphere' }), tag),
    box(`${name} tail`, -dir * 0.55, 0, 0.42, 0.62, color, { rotation: [0, 0, 45], parent: name, ignoreTaps: true, position: [-dir * 0.55, 0, -0.5] }),
    ball(`${name} eye`, dir * 0.26, 0.12, 0.14, 0.24, '#14161B', { parent: name, ignoreTaps: true, position: [dir * 0.26, 0.12, 0.6] }),
  ];
  return {
    title: 'Reel Rush', pitch: 'Tap the fish as they swim by. Golden fish are worth five, old boots cost a life.',
    howToPlay: ['Tap a fish to hook it.', 'Golden fish are worth 5.', 'Don\'t tap the old boots!'],
    bgImage: 'bg-underwater',
    objects: [
      box('Boat', -0.6, 5.2, 2.2, 0.5, '#8A5A2B', { about: 'The fishing boat on the surface.' }),
      box('Water line', 0, 4.9, 6, 0.08, '#BDF3FA', { about: 'The water surface.' }),
      planObject('Bubbles', 'marker', { position: at(0, -6.2), markerTag: 'bubbles', behaviours: [behaviour('particles', { every: 0.25, count: 2, speed: 0.8, size: 0.07, life: 4, gravity: -0.6, color: '#BDF3FA', color2: '#FFFFFF', areaX: 2.6 })] }),
      ...fish('Fish', '#FF9B3D', 0.9, 'fish', 1),
      ...fish('Blue fish', '#4C8DFF', 0.75, 'fish', -1),
      ...fish('Golden fish', '#FFD23D', 0.6, 'goldfish', 1),
      template(box('Old boot', 0, -20, 0.6, 0.55, '#5A6070'), 'junk'),
      spawner('Left current', 'Fish', -3.8, -0.5, { every: 1.1 / k, spreadY: 3.8, vx: 1.5 * k, life: 6 }),
      spawner('Right current', 'Blue fish', 3.8, -1, { every: 1.5 / k, spreadY: 3.5, vx: -1.8 * k, life: 5 }),
      spawner('Gold current', 'Golden fish', -3.8, 1, { every: 5, spreadY: 2.5, vx: 2.8 * k, life: 3, delay: 4 }),
      spawner('Junk current', 'Old boot', 3.8, -2, { every: 3.2, spreadY: 3, vx: -1.3 * k, life: 7, delay: 3 }),
      spawner('Deep current', 'Fish', 3.8, -4, { every: 1.4, spreadY: 1.2, vx: -2.4 * k, life: 4, delay: 20 }),
    ],
    rules: [
      planRule('Hook a fish', [step('tap', { target: 'tag:fish' })], [...score(1, '$tapped'), step('destroy', { target: '$tapped' })], 'catch'),
      planRule('Hook a golden fish', [step('tap', { target: 'tag:goldfish' })], [...score(5, '$tapped'), step('postPulse', { bloom: 0.8, seconds: 0.4 }), step('destroy', { target: '$tapped' })], 'catch'),
      planRule('Hook a boot', [step('tap', { target: 'tag:junk' })], [...fail(), step('destroy', { target: '$tapped' })], 'catch'),
    ],
    decor: [
      ball('Big fish', 0, 0.8, 1.8, 1.0, '#FF9B3D', { behaviours: [behaviour('gentle-float')] }),
      box('Big fish tail', -0.55, 0, 0.42, 0.62, '#FF9B3D', { rotation: [0, 0, 45], parent: 'Big fish', position: [-0.55, 0, -0.5] }),
      ball('Big fish eye', 0.26, 0.12, 0.14, 0.24, '#14161B', { parent: 'Big fish', position: [0.26, 0.12, 0.6] }),
      box('Boat', -0.6, 5.2, 2.2, 0.5, '#8A5A2B'),
    ],
    starStep: 10, target: 10, targetStep: 8,
    features: ['Fish swim in from both sides, faster as time goes on', 'Rare golden fish worth 5', 'Old boots to avoid'],
  };
}

function racing(m: Mood, kid: boolean): Parts {
  const k = kid ? 0.8 : 1;
  return {
    title: 'Turbo Lane', pitch: 'Weave through traffic, grab coins and keep your car in one piece.',
    howToPlay: ['Hold your finger left or right to steer.', 'Coins are worth 5.', 'Don\'t crash into other cars!'],
    bgColor: '#3A3F4A',
    objects: [
      box('Grass left', -2.55, 0, 0.7, 13, '#58A77D', { about: 'The verge.' }),
      box('Grass right', 2.55, 0, 0.7, 13, '#58A77D'),
      box('Car', 0, -4.2, 0.75, 1.25, m.primary, { physics: 'kinematic', tags: ['player'], about: 'Your car.', behaviours: [behaviour('touchMove', { axis: 'x', speed: 9 }), behaviour('clampArea', { halfX: 1.8, halfY: 0.1 })] }),
      template(box('Stripe', 0, -20, 0.12, 0.8, '#F2F3F5'), 'stripe', 'none'),
      template(box('Blue car', 0, -20, 0.75, 1.25, '#4C8DFF'), 'traffic'),
      template(box('Truck', 0, -20, 0.85, 1.8, '#F2B33D'), 'traffic'),
      template(sprite('Coin', 'coin', 0, -20, 0.55), 'coin'),
      // Stripes spawn a little behind the cars (copies appear at the spawner's depth).
      { ...spawner('Stripes left', 'Stripe', -0.75, 7, { every: 0.3, jitter: 0, vy: -9, life: 1.8 }), position: [-0.75, 7, -0.3] },
      { ...spawner('Stripes right', 'Stripe', 0.75, 7, { every: 0.3, jitter: 0, vy: -9, life: 1.8 }), position: [0.75, 7, -0.3] },
      spawner('Traffic', 'Blue car', 0, 7.5, { every: 1.4 / k, spreadX: 1.6, vy: -4.5 * k, life: 4 }),
      spawner('Trucks', 'Truck', 0, 7.5, { every: 2.6 / k, spreadX: 1.5, vy: -3.5 * k, life: 5, delay: 6 }),
      spawner('Rush hour', 'Blue car', 0, 7.5, { every: 1.2, spreadX: 1.6, vy: -6.5, life: 3, delay: 25 }),
      spawner('Coins', 'Coin', 0, 7.5, { every: 1.7, spreadX: 1.6, vy: -9, life: 2 }),
    ],
    rules: [
      planRule('Distance', [step('every', { seconds: 0.5 })], [step('addVar', { name: 'score', value: 1 })], 'score'),
      planRule('Grab a coin', [step('enter', { a: 'Car', b: 'tag:coin' })], [...score(5), step('destroy', { target: '$b' })], 'score'),
      planRule('Crash', [step('enter', { a: 'Car', b: 'tag:traffic' })], [...fail(), step('burst', { at: '$b', color: '#FF9B3D', count: 24, speed: 4, shape: 'square' }), step('destroy', { target: '$b' })], 'crash'),
    ],
    decor: [box('Car', 0, 0, 1.2, 2, m.primary, { behaviours: [behaviour('gentle-float')] })],
    starStep: 40, target: 40, targetStep: 30,
    features: ['Endless highway with traffic and trucks', 'Rush hour kicks in after 25 seconds', 'Coins worth 5'],
  };
}

function runner(m: Mood, kid: boolean): Parts {
  const k = kid ? 0.85 : 1;
  const scroll = (loopAt: number, loopTo: number) => behaviour('autoScroll', { vx: -5 * k, vy: 0, vz: 0, loopAt, loopTo });
  return {
    title: 'Sky Dash', pitch: 'Tap to jump over crystal spikes and grab every coin on the run.',
    howToPlay: ['Tap anywhere to jump.', 'Jump over the spikes.', 'Grab coins for points.'],
    bgImage: 'bg-sky', gravity: 18,
    objects: [
      ...[-6, 0, 6].map((x, i) => box(`Ground ${i + 1}`, x, -4.7, 6, 3.4, '#58A77D', { physics: 'static', tags: ['ground'], behaviours: [scroll(-9, 9)] })),
      sprite('Player', 'hero', -1.6, -2.4, 1.0, { physics: 'dynamic', tags: ['player'], bounce: 0, about: 'The runner.', behaviours: [behaviour('tapJump', { power: 8, double: kid }), behaviour('squashLand')] }),
      sprite('Spike 1', 'art-crystal-spikes', 4, -2.55, 0.8, { physics: 'trigger', tags: ['spike'], behaviours: [scroll(-4, 9)] }),
      sprite('Spike 2', 'art-crystal-spikes', 9, -2.55, 0.8, { physics: 'trigger', tags: ['spike'], behaviours: [scroll(-4, 9)] }),
      sprite('Coin 1', 'coin', 6.5, -1.6, 0.5, { physics: 'trigger', tags: ['coin'], behaviours: [scroll(-4, 9)] }),
      sprite('Coin 2', 'coin', 11.5, -0.6, 0.5, { physics: 'trigger', tags: ['coin'], behaviours: [scroll(-4, 9)] }),
      planObject('Far away', 'marker', { position: at(9, -2.55), markerTag: 'far' }),
      planObject('Far up', 'marker', { position: at(9.5, -1.2), markerTag: 'far-up' }),
    ],
    rules: [
      planRule('Jump feel', [step('tap', { target: '*' })], [step('vibrate', { ms: 10 })], 'player'),
      planRule('Grab a coin', [step('enter', { a: 'Player', b: 'tag:coin' })], [...score(1), step('teleport', { target: '$b', to: 'Far up' })], 'score'),
      planRule('Hit a spike', [step('enter', { a: 'Player', b: 'tag:spike' })], [...fail(), step('teleport', { target: '$b', to: 'Far away' })], 'danger'),
      planRule('Faster and faster', [step('every', { seconds: 12 })], [step('setSpeedScale', { target: 'tag:spike', factor: 1.08 }), step('setSpeedScale', { target: 'tag:coin', factor: 1.08 }), step('setSpeedScale', { target: 'tag:ground', factor: 1.08 }), step('popText', { text: 'Faster!', at: 'Center', color: m.accent })], 'speed'),
      planRule('Points for distance', [step('every', { seconds: 2 })], [step('addVar', { name: 'score', value: 1 })], 'score'),
    ],
    decor: [sprite('Hero', 'hero', 0, 0.5, 1.6, { behaviours: [behaviour('happy-hop')] })],
    starStep: 15, target: 15, targetStep: 10,
    features: ['One-tap jumping', 'Speeds up every 12 seconds', 'Coins high and low'],
  };
}

function shooter(m: Mood, kid: boolean): Parts {
  const k = kid ? 0.8 : 1;
  return {
    title: 'Star Blaster', pitch: 'Your ship fires on its own: slide it under the aliens and clear the sky.',
    howToPlay: ['Hold and slide to move your ship.', 'It fires by itself.', 'Don\'t let aliens ram you!'],
    bgImage: 'bg-space',
    objects: [
      sprite('Ship', 'space-player-ship', 0, -4.6, 1.0, { physics: 'kinematic', tags: ['player'], about: 'Your ship.', behaviours: [behaviour('touchMove', { axis: 'x', speed: 10 }), behaviour('clampArea', { halfX: 2.3, halfY: 0.1 }), behaviour('shooter', { bullet: 'Laser', rate: kid ? 5 : 4, speed: 12, aim: 'up', fire: 'always', life: 1.1, sound: 'whoosh' })] }),
      template(sprite('Laser', 'space-blue-laser', 0, -20, 0.45), 'bullet', 'kinematic'),
      template(sprite('Alien', 'space-alien-fighter', 0, -20, 0.8), 'enemy'),
      template(sprite('Saucer', 'space-alien-saucer', 0, -20, 0.6), 'enemy'),
      template(sprite('Rock', 'space-small-asteroid', 0, -20, 0.8, { behaviours: [behaviour('spin', { speed: 90, axis: 'z' })] }), 'enemy'),
      spawner('Alien gate', 'Alien', 0, 7, { every: 1.3 / k, spreadX: 2.1, vy: -2.2 * k, life: 7 }),
      spawner('Saucer gate', 'Saucer', 0, 7, { every: 2.4 / k, spreadX: 2.1, vy: -3.2 * k, life: 5, delay: 8 }),
      spawner('Rock field', 'Rock', 0, 7, { every: 3, spreadX: 2.1, vy: -1.6, life: 9, delay: 15 }),
      spawner('Swarm', 'Alien', 0, 7, { every: 0.9, spreadX: 2.1, vy: -3, life: 5, delay: 35 }),
    ],
    rules: [
      planRule('Laser hits', [step('enter', { a: 'tag:bullet', b: 'tag:enemy' })], [step('hide', { target: '$a' }), step('addVar', { name: 'score', value: 1 }), step('burst', { at: '$b', color: m.accent, count: 18, speed: 4, shape: 'star' }), step('playSound', { preset: 'pop', volume: 0.6 }), step('shake', { strength: 0.05, seconds: 0.1 }), step('destroy', { target: '$b' })], 'combat'),
      planRule('Rammed', [step('enter', { a: 'Ship', b: 'tag:enemy' })], [...fail(), step('destroy', { target: '$b' })], 'combat'),
    ],
    decor: [sprite('Ship', 'space-player-ship', 0, 0, 1.8, { behaviours: [behaviour('gentle-float')] })],
    starStep: 20, target: 15, targetStep: 15,
    features: ['Auto-fire lasers', 'Aliens, saucers and tumbling rocks', 'A swarm after 35 seconds'],
  };
}

const LIGHTS_SOURCE = `behaviour("Light board", {
  settings: { onColor: "#FFD27A", offColor: "#2A2E37" },
  start(me, game) {
    this.tiles = [];
    for (let i = 1; i <= 9; i++) { const t = game.find("Tile " + i); if (t) this.tiles.push(t); }
    this.lit = [];
    this.flip = (i) => {
      const r = Math.floor(i / 3), c = i % 3;
      const cells = [[r, c], [r - 1, c], [r + 1, c], [r, c - 1], [r, c + 1]];
      for (const [y, x] of cells) if (y >= 0 && y < 3 && x >= 0 && x < 3) this.lit[y * 3 + x] = !this.lit[y * 3 + x];
    };
    this.paint = () => { this.tiles.forEach((t, i) => t.setColor(this.lit[i] ? this.onColor : this.offColor)); };
    this.deal = () => {
      this.lit = this.tiles.map(() => false);
      const flips = 2 + Math.min(5, Number(game.get("level")) || 1);
      for (let k = 0; k < flips; k++) this.flip(Math.floor(Math.random() * 9));
      if (this.lit.every((v) => !v)) this.flip(4);
      game.set("moves", 0);
      this.busy = false;
      this.paint();
    };
    this.deal();
  },
  on: {
    tapAnywhere(me, game, tapped) {
      if (this.busy || !tapped || !tapped.hasTag("tile")) return;
      const i = this.tiles.findIndex((t) => t.name === tapped.name);
      if (i < 0) return;
      this.flip(i);
      this.paint();
      tapped.flash("#FFFFFF", 0.1);
      game.add("moves", 1);
      game.sound("click", 0.5);
      game.vibrate(10);
      if (this.lit.every((v) => !v)) {
        this.busy = true;
        game.add("score", 1);
        game.sound("cheer", 0.7);
        game.popText("Solved!", [0, 3.2, 0], { color: this.onColor, size: 1.2 });
        game.burst([0, 0, 0], { color: this.onColor, count: 40, speed: 5, shape: "star" });
        game.wait(0.9, () => this.deal());
      }
    },
  },
});`;

function puzzle(m: Mood): Parts {
  const tiles = Array.from({ length: 9 }, (_, i) => box(`Tile ${i + 1}`, ((i % 3) - 1) * 1.55, 1 - Math.floor(i / 3) * 1.55, 1.4, 1.4, '#2A2E37', { tags: ['tile'], behaviours: [behaviour('hitReact', { on: 'tap', react: 'squash', strength: 0.6 })] }));
  return {
    title: 'Lights Out', pitch: 'Every tap flips a tile and its neighbours. Switch every light off to clear the board.',
    howToPlay: ['Tap a tile: it and its neighbours flip.', 'Turn every light off.', 'Each board solved is a point.'],
    objects: [...tiles, planObject('Board', 'marker', { position: at(0, -0.55), markerTag: 'board', about: 'Runs the puzzle.' })],
    rules: [],
    vars: [{ name: 'moves', value: 0, saved: false }],
    hudExtra: [planElement('text', { text: 'Moves {moves}', anchor: 'bottom', size: 'small' })],
    scripts: [{ name: 'Light board', scene: 'Play', attachTo: ['Board'], about: 'Flips tiles, deals new boards, scores solved boards.', source: LIGHTS_SOURCE, settings: [] }],
    decor: tiles.slice(0, 9).map((t, i) => ({ ...t, color: i % 2 ? m.accent : '#2A2E37', tags: [], behaviours: [] })),
    starStep: 2, target: 2, targetStep: 1,
    features: ['A fresh 3×3 board every time', 'Boards get trickier each level', 'Counts your moves'],
  };
}

function platformer(m: Mood, kid: boolean): Parts {
  const ground = (x: number, w: number, i: number) => box(`Ground ${i}`, x, -4.7, w, 3.4, '#58A77D', { physics: 'static', tags: ['ground'] });
  const block = (x: number, y: number, i: number) => sprite(`Block ${i}`, 'tiles-grass-block', x, y, 1, { physics: 'static', tags: ['ground'] });
  const coin = (x: number, y: number, i: number) => sprite(`Coin ${i}`, 'coin', x, y, 0.5, { physics: 'trigger', tags: ['coin'] });
  const slime = (x: number, y: number, i: number) => sprite(`Slime ${i}`, 'slime', x, y, 0.7, { physics: 'trigger', tags: ['enemy'], behaviours: [behaviour('pathMove', { shape: 'line', width: 2.4, height: 0, speed: 0.12, plane: 'xy' })] });
  return {
    title: 'Hop Hill', pitch: 'Run, jump and stomp through a sunny hill to reach the flag.',
    howToPlay: ['Hold left or right side to walk.', 'Tap to jump (second finger works too).', 'Reach the flag, dodge the slimes.'],
    bgImage: 'bg-forest', gravity: 18,
    camera: { follow: 'Player', followAxis: 'x' },
    objects: [
      ground(0, 10, 1), ground(9.5, 6, 2), ground(18, 7, 3), ground(28, 9, 4), ground(38, 8, 5),
      block(6.5, -1.6, 1), block(7.5, -1.6, 2), block(14, -1, 3), block(15, -1, 4), block(22.5, -1.4, 5), block(23.5, -0.4, 6), block(33, -1.5, 7),
      coin(3, -2, 1), coin(7, -0.6, 2), coin(14.5, 0, 3), coin(23.5, 0.6, 4), coin(26, -2, 5), coin(31, -2, 6), coin(36, -2, 7),
      slime(10, -2.6, 1), slime(19, -2.6, 2), slime(29, -2.6, 3), slime(37, -2.6, 4),
      sprite('Spikes', 'tiles-spikes', 27, -2.6, 0.6, { physics: 'trigger', tags: ['spike'] }),
      sprite('Flag', 'tiles-goal-flag', 41, -2.3, 1.4, { physics: 'trigger', tags: ['goal'] }),
      sprite('Player', 'hero', -3, -2.4, 1.0, { physics: 'dynamic', bounce: 0, tags: ['player'], about: 'The hero.', behaviours: [behaviour('holdSides', { speed: kid ? 3.5 : 4.5, accel: 30, face: true }), behaviour('tapJump', { power: 8.5, double: kid }), behaviour('squashLand'), behaviour('outOfBounds', { belowY: -9, farther: 200, do: 'reset' })] }),
      planObject('Halfway', 'marker', { position: at(18, -2.4), markerTag: 'halfway', behaviours: [behaviour('checkpoint', { by: 'player', message: 'Checkpoint!' })] }),
    ],
    rules: [
      planRule('Grab a coin', [step('enter', { a: 'Player', b: 'tag:coin' })], [...score(1), step('destroy', { target: '$b' })], 'score'),
      planRule('Bumped a slime', [step('enter', { a: 'Player', b: 'tag:enemy' })], [...fail(), step('addForce', { target: 'Player', x: -5, y: 7, z: 0 })], 'danger'),
      planRule('Spikes', [step('enter', { a: 'Player', b: 'tag:spike' })], [...fail(), step('addForce', { target: 'Player', x: -4, y: 9, z: 0 })], 'danger'),
      planRule('Fell down', [step('belowFloor', { target: 'Player', y: -8 })], fail(), 'danger'),
      planRule('Reach the flag', [step('enter', { a: 'Player', b: 'Flag' })], [step('addVar', { name: 'score', value: 10 }), step('burst', { at: 'Flag', color: m.accent, count: 50, speed: 6, shape: 'star' }), step('playSound', { preset: 'cheer' }), step('goToScene', { scene: 'Results' })], 'goal'),
    ],
    decor: [sprite('Hero', 'hero', 0, 0.5, 1.6, { behaviours: [behaviour('happy-hop')] }), sprite('Slime', 'slime', 1.4, -0.4, 0.8)],
    starStep: 6, target: 5, targetStep: 4,
    features: ['A hand-built hill with gaps, blocks and slimes', 'Checkpoint halfway', 'Flag at the end'],
  };
}

function clicker(m: Mood): Parts {
  const buy = (label: string, cost: string, then: PlanStep[]): PlanElement[] => [
    planElement('button', { text: `${label} · {${cost}}`, anchor: 'bottom', style: 'primary', showWhen: { name: 'score', op: 'gte', value: cost }, actions: [step('calcVar', { name: 'score', expr: `score - ${cost}` }), ...then, step('playSound', { preset: 'combo' })] }),
    planElement('button', { text: `${label} · needs {${cost}}`, anchor: 'bottom', style: 'ghost', showWhen: { name: 'score', op: 'lt', value: cost }, actions: [step('playSound', { preset: 'click', volume: 0.3 })] }),
  ];
  return {
    title: 'Crystal Tapper', pitch: 'Tap the crystal for gems, buy upgrades, and watch the numbers fly.',
    howToPlay: ['Tap the crystal for gems.', 'Buy stronger taps and helpers.', 'Helpers mine gems for you every second.'],
    objects: [
      sprite('Crystal', 'items-crystal', 0, 0.6, 2.6, { tags: ['crystal'], about: 'The big crystal you tap.', behaviours: [behaviour('hitReact', { on: 'tap', react: 'squash', strength: 1 }), behaviour('glow-pulse')] }),
      planObject('Sparkles', 'marker', { position: at(0, 0.6), behaviours: [behaviour('particles', { every: 0.3, count: 1, speed: 0.6, size: 0.08, life: 1.5, color: m.accent, color2: '#FFFFFF', shape: 'star', areaX: 1.2, areaY: 1.2 })] }),
    ],
    rules: [
      planRule('Tap the crystal', [step('tap', { target: 'Crystal' })], [step('calcVar', { name: 'score', expr: 'score + perTap' }), step('popText', { text: '+{perTap}', at: 'Crystal', color: m.accent }), step('burst', { at: 'Crystal', color: m.accent, count: 8, speed: 3, shape: 'star' }), step('playSound', { preset: 'pop', volume: 0.5 }), step('vibrate', { ms: 8 })], 'mine'),
      planRule('Helpers mine', [step('every', { seconds: 1 }), step('varCompare', { name: 'perSec', op: 'gt', value: 0 })], [step('calcVar', { name: 'score', expr: 'score + perSec' })], 'mine'),
    ],
    vars: [
      { name: 'perTap', value: 1, saved: false }, { name: 'perSec', value: 0, saved: false },
      { name: 'cost1', value: 15, saved: false }, { name: 'cost2', value: 40, saved: false },
    ],
    hudExtra: [
      planElement('text', { text: '{perTap} per tap · {perSec} per second', anchor: 'top', size: 'small' }),
      ...buy('Stronger taps', 'cost1', [step('addVar', { name: 'perTap', value: 1 }), step('calcVar', { name: 'cost1', expr: 'round(cost1 * 1.6)' })]),
      ...buy('Hire a helper', 'cost2', [step('addVar', { name: 'perSec', value: 1 }), step('calcVar', { name: 'cost2', expr: 'round(cost2 * 1.7)' })]),
    ],
    decor: [sprite('Crystal', 'items-crystal', 0, 0.4, 2.4, { behaviours: [behaviour('glow-pulse')] })],
    starStep: 150, target: 100, targetStep: 150,
    features: ['Tap upgrades and helpers that earn every second', 'Prices that grow', 'Juicy pops on every tap'],
  };
}

function catchGame(m: Mood, kid: boolean): Parts {
  const k = kid ? 0.75 : 1;
  return {
    title: 'Fruit Drop', pitch: 'Slide the basket to catch the falling fruit. Stars are worth five; bombs are not your friend.',
    howToPlay: ['Hold and slide to move the basket.', 'Catch fruit, stars are worth 5.', 'Miss a fruit or catch a bomb: lose a life.'],
    bgImage: 'bg-sky',
    objects: [
      box('Basket', 0, -4.6, 1.5, 0.55, '#B07A3F', { physics: 'kinematic', tags: ['player'], about: 'Your basket.', behaviours: [behaviour('touchMove', { axis: 'x', speed: 12 }), behaviour('clampArea', { halfX: 1.9, halfY: 0.1 })] }),
      box('Floor', 0, -6.4, 7, 0.4, '#58A77D', { physics: 'static', about: 'Fruit that reaches it is lost.' }),
      template(sprite('Apple', 'items-apple', 0, -20, 0.7), 'fruit'),
      template(sprite('Mushroom', 'items-mushroom', 0, -20, 0.7), 'fruit'),
      template(sprite('Star', 'items-star', 0, -20, 0.7, { behaviours: [behaviour('spin', { speed: 120, axis: 'z' })] }), 'star'),
      template(sprite('Bomb', 'items-bomb', 0, -20, 0.75), 'bomb'),
      spawner('Apple tree', 'Apple', 0, 6.8, { every: 1.1 / k, spreadX: 2.2, vy: -3.4 * k, life: 5 }),
      spawner('Mushroom tree', 'Mushroom', 0, 6.8, { every: 2.2 / k, spreadX: 2.2, vy: -4.2 * k, life: 4, delay: 10 }),
      spawner('Star shower', 'Star', 0, 6.8, { every: 6, spreadX: 2.2, vy: -5, life: 3, delay: 5 }),
      spawner('Bomb cloud', 'Bomb', 0, 6.8, { every: 2.6 / k, spreadX: 2.2, vy: -4 * k, life: 4, delay: 4 }),
      spawner('Apple storm', 'Apple', 0, 6.8, { every: 0.9, spreadX: 2.2, vy: -5, life: 3, delay: 30 }),
    ],
    rules: [
      planRule('Catch fruit', [step('enter', { a: 'Basket', b: 'tag:fruit' })], [...score(1), step('destroy', { target: '$b' })], 'catch'),
      planRule('Catch a star', [step('enter', { a: 'Basket', b: 'tag:star' })], [...score(5), step('destroy', { target: '$b' })], 'catch'),
      planRule('Catch a bomb', [step('enter', { a: 'Basket', b: 'tag:bomb' })], [...fail(), step('burst', { at: '$b', color: '#FF5A5A', count: 30, speed: 5, shape: 'square' }), step('destroy', { target: '$b' })], 'danger'),
      planRule('Missed fruit', [step('enter', { a: 'Floor', b: 'tag:fruit' })], [...fail(), step('destroy', { target: '$b' })], 'danger'),
      planRule('Bomb lands', [step('enter', { a: 'Floor', b: 'tag:bomb' })], [step('destroy', { target: '$b' }), step('playSound', { preset: 'hit', volume: 0.3 })], 'danger'),
    ],
    decor: [sprite('Apple', 'items-apple', -0.8, 0.6, 1.2, { behaviours: [behaviour('gentle-float')] }), sprite('Star', 'items-star', 0.9, 1.2, 1, { behaviours: [behaviour('spin', { speed: 60, axis: 'z' })] })],
    starStep: 15, target: 12, targetStep: 10,
    features: ['Apples, mushrooms, stars and bombs', 'More fruit every few seconds', 'Missing fruit costs a life'],
  };
}

const QUIZ_SOURCE = `behaviour("Quiz master", {
  settings: { mathShare: 0.5 },
  start(me, game) {
    this.facts = [
      ["Which planet is called the red planet?", "Mars", "Venus", "Saturn"],
      ["How many legs does a spider have?", "8", "6", "10"],
      ["What do bees make?", "Honey", "Milk", "Silk"],
      ["Which is the biggest ocean?", "Pacific", "Atlantic", "Indian"],
      ["How many days are in a week?", "7", "5", "10"],
      ["What colour do you get mixing blue and yellow?", "Green", "Purple", "Orange"],
      ["Which animal is the tallest?", "Giraffe", "Elephant", "Horse"],
      ["What is frozen water called?", "Ice", "Steam", "Sand"],
      ["How many continents are there?", "7", "5", "9"],
      ["Which star is closest to Earth?", "The Sun", "Sirius", "Polaris"],
      ["What do caterpillars turn into?", "Butterflies", "Bees", "Birds"],
      ["Which shape has three sides?", "Triangle", "Square", "Circle"],
      ["What gas do plants breathe in?", "Carbon dioxide", "Helium", "Oxygen"],
      ["Which bird can't fly?", "Penguin", "Eagle", "Sparrow"],
      ["How many minutes are in an hour?", "60", "100", "30"],
      ["What is the fastest land animal?", "Cheetah", "Lion", "Zebra"],
      ["Which instrument has 88 keys?", "Piano", "Violin", "Drum"],
      ["What is the largest planet?", "Jupiter", "Earth", "Mars"],
    ];
    this.ask = () => {
      let q, right, w1, w2;
      if (Math.random() < this.mathShare) {
        const a = Math.floor(game.random(2, 13)), b = Math.floor(game.random(2, 13));
        const op = game.pick(["+", "-", "x"]);
        const value = op === "+" ? a + b : op === "-" ? Math.max(a, b) - Math.min(a, b) : a * b;
        q = op === "-" ? Math.max(a, b) + " - " + Math.min(a, b) + " = ?" : a + " " + op + " " + b + " = ?";
        right = String(value);
        w1 = String(value + game.pick([1, 2, 10])); w2 = String(Math.max(0, value - game.pick([1, 2, 3])));
        if (w2 === right) w2 = String(value + 3);
      } else {
        const f = game.pick(this.facts);
        q = f[0]; right = f[1]; w1 = f[2]; w2 = f[3];
      }
      const slot = Math.floor(Math.random() * 3) + 1;
      const answers = [w1, w2];
      answers.splice(slot - 1, 0, right);
      game.set("question", q);
      game.set("a1", answers[0]); game.set("a2", answers[1]); game.set("a3", answers[2]);
      game.set("correct", slot);
      game.set("pick", 0);
    };
    this.ask();
  },
  update(me, game, dt) {
    const pick = Number(game.get("pick")) || 0;
    if (!pick) return;
    game.set("pick", 0);
    if (pick === Number(game.get("correct"))) {
      game.add("score", 1);
      game.sound("point", 0.7);
      game.popText("Correct!", [0, 2.5, 0], { color: "#58A77D", size: 1 });
      game.burst([0, 2.5, 0], { color: "#FFD27A", count: 16, speed: 3, shape: "star" });
    } else {
      game.add("lives", -1);
      game.sound("fail", 0.7);
      game.shake(0.1, 0.25);
      game.vibrate(80);
      game.popText("Oops!", [0, 2.5, 0], { color: "#E05A5A", size: 1 });
    }
    this.ask();
  },
});`;

function quiz(m: Mood): Parts {
  const answer = (n: number) => planElement('button', { text: `{a${n}}`, anchor: 'bottom', style: 'primary', actions: [step('setVar', { name: 'pick', value: n })] });
  return {
    title: 'Brain Blitz', pitch: 'Quick-fire questions: sums and fun facts. Three wrong answers and it is over.',
    howToPlay: ['Read the question.', 'Tap the right answer.', 'Three wrong answers ends the game.'],
    objects: [
      planObject('Quiz', 'marker', { position: at(0, 0), markerTag: 'quiz', about: 'Runs the questions.' }),
      sprite('Thinker', 'items-lightning', 0, 2.2, 1.6, { behaviours: [behaviour('glow-pulse')], ignoreTaps: true }),
    ],
    rules: [],
    vars: [
      { name: 'question', value: '', saved: false }, { name: 'a1', value: '', saved: false }, { name: 'a2', value: '', saved: false }, { name: 'a3', value: '', saved: false },
      { name: 'pick', value: 0, saved: false }, { name: 'correct', value: 0, saved: false },
    ],
    hudExtra: [planElement('text', { text: '{question}', anchor: 'center', size: 'big' }), answer(1), answer(2), answer(3)],
    scripts: [{ name: 'Quiz master', scene: 'Play', attachTo: ['Quiz'], about: 'Asks sums and fun facts, checks the answer.', source: QUIZ_SOURCE, settings: [{ key: 'mathShare', label: 'Share of sums', value: 0.5, min: 0, max: 1, step: 0.1, unit: null }] }],
    decor: [sprite('Thinker', 'items-lightning', 0, 0.6, 2, { behaviours: [behaviour('glow-pulse')] })],
    starStep: 5, target: 5, targetStep: 5,
    features: ['Sums and fun facts mixed', 'A new question straight away', 'Three lives'],
  };
}

const FARM_SOURCE = `behaviour("Crop plot", {
  settings: { growSeconds: 4 },
  start(me, game) {
    this.crop = game.find("Crop " + me.name.replace("Plot ", ""));
    this.state = "empty";
    this.t = 0;
    if (this.crop) { this.size = this.crop.scale; this.crop.hide(); }
  },
  update(me, game, dt) {
    if (this.state !== "growing" || !this.crop) return;
    this.t += dt;
    const k = Math.min(1, this.t / this.growSeconds);
    const s = 0.3 + 0.7 * k;
    this.crop.setScale(this.size[0] * s, this.size[1] * s, this.size[2]);
    if (k >= 1) {
      this.state = "ripe";
      this.crop.setColor("#E05A5A");
      this.crop.flash("#FFFFFF", 0.2);
      game.burst(this.crop.position, { color: "#FFD27A", count: 10, speed: 2, shape: "star" });
    }
  },
  on: {
    tap(me, game) {
      if (!this.crop) return;
      if (this.state === "empty") {
        this.state = "growing"; this.t = 0;
        this.crop.show(); this.crop.setColor("#58A77D");
        this.crop.setScale(this.size[0] * 0.3, this.size[1] * 0.3, this.size[2]);
        game.sound("place", 0.6);
        game.vibrate(10);
      } else if (this.state === "ripe") {
        this.state = "empty";
        this.crop.hide();
        game.add("score", 1);
        game.popText("+1", me.position, { color: "#FFD27A" });
        game.sound("coin", 0.7);
        game.vibrate(15);
      } else {
        me.flash("#FFFFFF", 0.1);
      }
    },
  },
});`;

function farming(m: Mood): Parts {
  const plots: PlanObject[] = [];
  const crops: PlanObject[] = [];
  for (let i = 0; i < 9; i++) {
    const x = ((i % 3) - 1) * 1.6, y = 0.6 - Math.floor(i / 3) * 1.6;
    plots.push(box(`Plot ${i + 1}`, x, y, 1.4, 1.3, '#7A5230', { tags: ['plot'], about: 'A patch of soil: tap to plant, tap again when ripe.' }));
    crops.push(ball(`Crop ${i + 1}`, x, y + 0.05, 0.9, 0.9, '#58A77D', { tags: ['crop'], ignoreTaps: true, about: 'What grows on the plot.', position: [x, y + 0.05, 0.4] }));
  }
  return {
    title: 'Sunny Patch', pitch: 'Plant, wait, harvest. Keep all nine plots busy for the biggest harvest.',
    howToPlay: ['Tap a soil plot to plant a seed.', 'Wait until it turns red and ripe.', 'Tap again to harvest.'],
    bgColor: '#9ED36A',
    objects: [
      box('Field', 0, -1, 5.2, 5.2, '#5E8F3E', { about: 'The field.', ignoreTaps: true, position: [0, -1, -0.6] }),
      ...plots, ...crops,
      planObject('Butterflies', 'marker', { position: at(0, 3.5), behaviours: [behaviour('particles', { every: 0.8, count: 1, speed: 0.5, size: 0.1, life: 3, color: '#FFD27A', color2: '#FF7AB6', shape: 'star', areaX: 2.4, areaY: 1 })] }),
    ],
    rules: [],
    scripts: [{ name: 'Crop plot', scene: 'Play', attachTo: plots.map((p) => p.name), about: 'Plant, grow and harvest one plot.', source: FARM_SOURCE, settings: [{ key: 'growSeconds', label: 'Grow time', value: 4, min: 1, max: 20, step: 0.5, unit: 's' }] }],
    decor: [ball('Tomato', -0.7, 0.4, 1.2, 1.2, '#E05A5A', { behaviours: [behaviour('gentle-float')] }), ball('Sprout', 0.8, 0.2, 0.8, 0.8, '#58A77D', { behaviours: [behaviour('breathing')] })],
    starStep: 10, target: 8, targetStep: 8,
    features: ['Nine plots to plant and harvest', 'Crops grow before your eyes', 'Sparkles when they ripen'],
  };
}

function dodge(m: Mood, kid: boolean): Parts {
  const k = kid ? 0.75 : 1;
  return {
    title: 'Meteor Dash', pitch: 'Slide left and right to dodge the falling meteors. Every second alive is a point.',
    howToPlay: ['Hold and slide to move.', 'Dodge the meteors.', 'Grab stars for 3 bonus points.'],
    bgImage: 'bg-night-blocks',
    objects: [
      sprite('Blob', 'art-blob-runner', 0, -4.6, 0.9, { physics: 'kinematic', tags: ['player'], about: 'You.', behaviours: [behaviour('touchMove', { axis: 'x', speed: 11 }), behaviour('clampArea', { halfX: 2.2, halfY: 0.1 })] }),
      template(sprite('Meteor', 'space-small-asteroid', 0, -20, 0.8, { collider: 'sphere', behaviours: [behaviour('spin', { speed: 120, axis: 'z' })] }), 'meteor'),
      template(sprite('Big meteor', 'space-big-asteroid', 0, -20, 1.3, { collider: 'sphere', behaviours: [behaviour('spin', { speed: 60, axis: 'z' })] }), 'meteor'),
      template(sprite('Star', 'items-star', 0, -20, 0.6), 'star'),
      spawner('Meteor sky', 'Meteor', 0, 7, { every: 0.9 / k, spreadX: 2.3, vy: -4.5 * k, life: 4 }),
      spawner('Big sky', 'Big meteor', 0, 7, { every: 2.5 / k, spreadX: 2, vy: -3 * k, life: 6, delay: 8 }),
      spawner('Meteor storm', 'Meteor', 0, 7, { every: 0.7, spreadX: 2.3, vy: -6, life: 3, delay: 25 }),
      spawner('Star sky', 'Star', 0, 7, { every: 4, spreadX: 2.2, vy: -3.5, life: 5, delay: 3 }),
    ],
    rules: [
      planRule('Still alive', [step('every', { seconds: 1 })], [step('addVar', { name: 'score', value: 1 })], 'score'),
      planRule('Grab a star', [step('enter', { a: 'Blob', b: 'tag:star' })], [...score(3), step('destroy', { target: '$b' })], 'score'),
      planRule('Hit by a meteor', [step('enter', { a: 'Blob', b: 'tag:meteor' })], [...fail(), step('burst', { at: '$b', color: '#FF9B3D', count: 26, speed: 5, shape: 'square' }), step('destroy', { target: '$b' })], 'danger'),
    ],
    decor: [sprite('Blob', 'art-blob-runner', 0, 0.4, 1.6, { behaviours: [behaviour('happy-hop')] })],
    starStep: 20, target: 15, targetStep: 15,
    features: ['Small and big meteors', 'A meteor storm after 25 seconds', 'Bonus stars'],
  };
}

const GENRES: Record<GenreId, (m: Mood, kid: boolean) => Parts> = {
  fishing, racing, runner, shooter, puzzle, platformer, clicker, catch: catchGame, quiz, farming, dodge,
};

// ---------- the kit: menu, play, results, HUD, lives / clock / levels ----------

export function offlinePlan(choice: OfflineChoice): GamePlan {
  const m = MOODS[choice.mood];
  const parts = GENRES[choice.genre](m, choice.kid);
  const noFail = NO_FAIL.has(choice.genre);
  const goal = choice.goal;
  const lives = choice.kid ? 5 : 3;
  const bg = parts.bgColor ?? m.bg;
  const backdrop = (): PlanObject[] => (parts.bgImage ? [sprite('Background', parts.bgImage, 0, 0, 12, { about: 'The picture behind everything.' })] : []);

  const vars: PlanVariable[] = [
    { name: 'score', value: 0, saved: false }, { name: 'best', value: 0, saved: true }, { name: 'stars', value: 0, saved: false }, { name: 'newBest', value: 0, saved: false },
    ...(noFail ? [] : [{ name: 'lives', value: lives, saved: false }]),
    ...(goal === 'timed' ? [{ name: 'time', value: 60, saved: false }] : []),
    ...(goal === 'levels' ? [{ name: 'level', value: 1, saved: false }, { name: 'target', value: parts.target, saved: false }] : []),
    ...(parts.vars ?? []),
  ];

  // HUD while playing.
  const hud: PlanElement[] = [
    planElement('text', { text: 'Score {score}', anchor: 'top', align: 'left', size: 'big' }),
    ...(noFail ? [] : [planElement('text', { text: '♥ {lives}', anchor: 'top', align: 'right', size: 'big', color: '#FF7A9A' })]),
    ...(goal === 'timed' ? [planElement('text', { text: '⏱ {time}', anchor: 'top', align: 'center', size: 'normal' })] : []),
    ...(goal === 'levels' ? [planElement('text', { text: 'Level {level} · next at {target}', anchor: 'top', align: 'center', size: 'small' })] : []),
    planElement('button', { text: 'Pause', anchor: 'top', align: 'right', size: 'small', style: 'ghost', actions: [step('showScreen', { screen: 'Pause' })] }),
    ...(parts.hudExtra ?? []),
    ...(noFail && goal === 'endless' ? [planElement('button', { text: 'Done', anchor: 'bottom', style: 'ghost', size: 'small', actions: [step('goToScene', { scene: 'Results' })] })] : []),
  ];
  const reset: PlanStep[] = [
    step('setVar', { name: 'score', value: 0 }), step('setVar', { name: 'newBest', value: 0 }),
    ...(noFail ? [] : [step('setVar', { name: 'lives', value: lives })]),
    ...(goal === 'timed' ? [step('setVar', { name: 'time', value: 60 })] : []),
    ...(goal === 'levels' ? [step('setVar', { name: 'level', value: 1 }), step('setVar', { name: 'target', value: parts.target })] : []),
    // Variables a script manages are left to the script (rules and script start in either order).
    ...(parts.scripts?.length ? [] : (parts.vars ?? []).map((v) => step('setVar', { name: v.name, value: v.value }))),
  ];
  const playBtn = (text: string) => planElement('button', { text, anchor: 'bottom', style: 'primary', size: 'big', actions: [step('playSound', { preset: 'select' }), step('goToScene', { scene: 'Play' })] });

  const screens = [
    { name: 'HUD', kind: 'hud' as const, pausesGame: false, background: null, elements: hud },
    {
      name: 'Pause', kind: 'overlay' as const, pausesGame: true, background: 'rgba(10,12,20,0.72)', elements: [
        planElement('text', { text: 'Paused', anchor: 'center', size: 'huge' }),
        planElement('button', { text: 'Resume', anchor: 'center', style: 'primary', actions: [step('hideScreen', { screen: 'Pause' })] }),
        planElement('button', { text: 'Restart', anchor: 'center', style: 'ghost', actions: [step('hideScreen', { screen: 'Pause' }), step('restartScene')] }),
        planElement('button', { text: 'Menu', anchor: 'center', style: 'ghost', actions: [step('hideScreen', { screen: 'Pause' }), step('goToScene', { scene: 'Menu' })] }),
      ],
    },
    {
      name: 'Title', kind: 'hud' as const, pausesGame: false, background: null, elements: [
        planElement('text', { text: parts.title, anchor: 'top', size: 'huge' }),
        planElement('text', { text: parts.pitch, anchor: 'top', size: 'small' }),
        ...parts.howToPlay.map((h) => planElement('text', { text: `• ${h}`, anchor: 'bottom', size: 'small' })),
        playBtn('Play'),
        planElement('text', { text: 'Best {best}', anchor: 'bottom', size: 'small' }),
      ],
    },
    {
      name: 'Score card', kind: 'hud' as const, pausesGame: false, background: null, elements: [
        planElement('text', { text: goal === 'timed' ? 'Time!' : noFail ? 'Well played!' : 'Game over', anchor: 'top', size: 'big' }),
        planElement('text', { text: '{score}', anchor: 'top', size: 'huge' }),
        planElement('text', { text: '☆ ☆ ☆', anchor: 'top', size: 'big', showWhen: { name: 'stars', op: 'eq', value: 0 } }),
        planElement('text', { text: '★ ☆ ☆', anchor: 'top', size: 'big', color: '#FFD27A', showWhen: { name: 'stars', op: 'eq', value: 1 } }),
        planElement('text', { text: '★ ★ ☆', anchor: 'top', size: 'big', color: '#FFD27A', showWhen: { name: 'stars', op: 'eq', value: 2 } }),
        planElement('text', { text: '★ ★ ★', anchor: 'top', size: 'big', color: '#FFD27A', showWhen: { name: 'stars', op: 'gte', value: 3 } }),
        planElement('text', { text: 'New best!', anchor: 'top', size: 'normal', color: m.accent, showWhen: { name: 'newBest', op: 'eq', value: 1 } }),
        planElement('text', { text: 'Best {best}', anchor: 'top', size: 'small' }),
        playBtn('Play again'),
        planElement('button', { text: 'Menu', anchor: 'bottom', style: 'ghost', actions: [step('goToScene', { scene: 'Menu' })] }),
      ],
    },
  ];

  const kitRules: PlanRule[] = [
    planRule('Start fresh', [step('sceneStart')], [...reset, step('playSound', { preset: 'whistle', volume: 0.4 })], 'game'),
    ...(noFail ? [] : [planRule('Out of lives', [step('varChanged', { name: 'lives' }), step('varCompare', { name: 'lives', op: 'lte', value: 0 })], [step('playSound', { preset: 'over' }), step('slowMotion', { factor: 0.3, seconds: 0.6 }), step('goToScene', { scene: 'Results' })], 'game')]),
    ...(goal === 'timed' ? [
      planRule('Clock ticks', [step('every', { seconds: 1 })], [step('addVar', { name: 'time', value: -1 })], 'clock'),
      planRule('Hurry up', [step('varChanged', { name: 'time' }), step('varCompare', { name: 'time', op: 'eq', value: 10 })], [step('popText', { text: '10 seconds!', at: 'Center', color: '#FF7A9A' }), step('playSound', { preset: 'whistle' })], 'clock'),
      planRule('Time up', [step('varChanged', { name: 'time' }), step('varCompare', { name: 'time', op: 'lte', value: 0 })], [step('playSound', { preset: 'whistle' }), step('goToScene', { scene: 'Results' })], 'clock'),
    ] : []),
    ...(goal === 'levels' ? [
      planRule('Level up', [step('varChanged', { name: 'score' }), step('varVsVar', { name: 'score', op: 'gte', other: 'target' })], [
        step('addVar', { name: 'level', value: 1 }), step('calcVar', { name: 'target', expr: `target + ${parts.targetStep} + level * ${Math.max(1, Math.round(parts.targetStep / 4))}` }),
        step('popText', { text: 'Level {level}!', at: 'Center', color: m.accent }), step('burst', { at: 'Center', color: m.accent, count: 40, speed: 6, shape: 'star' }),
        step('playSound', { preset: 'combo' }), step('postPulse', { bloom: 1, seconds: 0.5 }),
      ], 'levels'),
      ...(noFail ? [planRule('Last level done', [step('varChanged', { name: 'level' }), step('varCompare', { name: 'level', op: 'gte', value: 6 })], [step('playSound', { preset: 'cheer' }), step('goToScene', { scene: 'Results' })], 'levels')] : []),
    ] : []),
  ];

  const camera = { position: [0, 0, 10] as [number, number, number], lookAt: null, orthoHeight: null, follow: null, followAxis: null, ...(parts.camera ?? {}) };
  const play = planScene('Play', 'play', {
    about: parts.pitch, background: bg, post: m.post, gravity: parts.gravity ?? 9.81, camera,
    hud: ['HUD'],
    objects: [...backdrop(), planObject('Center', 'marker', { position: at(0, 1.5), markerTag: 'center' }), ...parts.objects],
    rules: [...kitRules, ...parts.rules],
  });
  const menu = planScene('Menu', 'menu', {
    about: 'The title screen.', background: bg, post: m.post, hud: ['Title'],
    objects: [...backdrop(), ...parts.decor.map((d) => ({ ...d, physics: 'none' as const, tags: [], visible: true }))],
  });
  const results = planScene('Results', 'results', {
    about: 'Score, stars and best score.', background: bg, post: m.post, hud: ['Score card'],
    objects: [...backdrop(), ...parts.decor.map((d) => ({ ...d, position: d.parent ? d.position : [d.position[0], d.position[1] - 1.8, d.position[2]] as [number, number, number], physics: 'none' as const, tags: [], visible: true }))],
    rules: [
      planRule('New best?', [step('sceneStart'), step('varVsVar', { name: 'score', op: 'gt', other: 'best' })], [step('setVar', { name: 'newBest', value: 1 }), step('playSound', { preset: 'cheer' })], 'results'),
      planRule('Count stars', [step('sceneStart')], [
        step('maxVar', { name: 'best', from: 'score' }), step('save'), step('calcVar', { name: 'stars', expr: `min(3, floor(score / ${parts.starStep}))` }),
        ...(noFail ? [] : [step('setVar', { name: 'lives', value: lives })]),
        ...(goal === 'timed' ? [step('setVar', { name: 'time', value: 60 })] : []),
      ], 'results'),
    ],
  });

  const goalText = goal === 'timed' ? '60-second rounds' : goal === 'levels' ? 'levels with rising targets' : noFail ? 'relaxed play' : `${lives} lives`;
  return {
    title: parts.title, pitch: parts.pitch, howToPlay: parts.howToPlay, mode: '2d',
    ui: { theme: m.theme, primary: m.primary, accent: m.accent },
    variables: vars, screens, scenes: [menu, play, results], scripts: parts.scripts ?? [],
    notes: [...parts.features, `${GENRE_LABEL[choice.genre]} · ${goalText} · stars and a saved best score`],
    music: '',
  };
}

export function offlineOutline(choice: OfflineChoice): GameOutline {
  return outlineOf(offlinePlan(choice));
}

export const OFFLINE_GENRES = Object.keys(GENRES) as GenreId[];
