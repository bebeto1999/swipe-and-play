/**
 * Sky Runner: a 2D endless runner. Tap to jump, dodge the spikes, grab the coins.
 *
 * Everything here is sprites, flat primitives, built-in behaviours and rules: no script at all,
 * so it is the simplest example to open and change. The world scrolls past a player that only
 * ever jumps; spikes and coins are triggers that report `enter` to the rules.
 */
import { uid } from '../core/ids';
import { defaultPhysics, newBehaviour, newObject, newProject, newScene, newScreen, newVariable } from '../core/defaults';
import type { Action, Asset, Condition, Project, Rule, Scene, SceneObject, Vec3 } from '../core/schema';
import { ART, libraryArt } from './library-art';

const rule = (name: string, group: string, when: Condition[], then: Action[], words?: string): Rule => ({ id: uid('r'), name, on: true, when, then, group, words });
const when = (type: Condition['type'], params: Condition['params'] = {}): Condition => ({ type, params });
const act = (type: Action['type'], params: Action['params'] = {}): Action => ({ type, params });

/** How fast the world moves past the player, in metres per second (negative = to the left). */
export const RUN_SPEED = -5;
/** Obstacles and coins loop from LOOP_AT back to LOOP_TO, so a few templates make an endless run. */
export const LOOP_AT = -12;
export const LOOP_TO = 14;

const SKY = '#8CC1EC';
const GRASS = '#58A77D';
const PLAYER = '#F2B33D';
const SPIKE = '#E05A5A';
const COIN = '#FFD27A';

type SpriteOpts = { tags?: string[]; about?: string; body?: 'none' | 'trigger' | 'dynamic' | 'static'; rotation?: Vec3; size?: Vec3; parent?: string | null; asset?: string };

function sprite(name: string, pos: Vec3, width: number, height: number, color: string, opts: SpriteOpts = {}): SceneObject {
  const o = newObject('sprite', name, pos);
  o.sprite = opts.asset ? { asset: opts.asset, color: '#FFFFFF', width, height } : { color, width, height };
  o.physics = { ...defaultPhysics(opts.body ?? 'none', 'box'), bounce: 0, lockZ: true, lockRotation: true };
  if (opts.size) o.physics.size = opts.size;
  if (opts.rotation) o.rotation = opts.rotation;
  if (opts.tags) o.tags = opts.tags;
  if (opts.about) o.about = opts.about;
  if (opts.parent !== undefined) o.parent = opts.parent;
  return o;
}

type PrimOpts = { tags?: string[]; about?: string; body?: 'none' | 'trigger' | 'static'; shape?: 'box' | 'sphere'; radius?: number };

function prim(name: string, pos: Vec3, scale: Vec3, color: string, opts: PrimOpts = {}): SceneObject {
  const o = newObject('primitive', name, pos);
  o.scale = scale;
  o.render = { primitive: opts.shape ?? 'box', material: { color }, castShadows: false, receiveShadows: false };
  o.physics = { ...defaultPhysics(opts.body ?? 'none', opts.shape === 'sphere' ? 'sphere' : 'box'), bounce: 0, lockZ: true, lockRotation: true };
  if (opts.radius) o.physics.radius = opts.radius;
  if (opts.tags) o.tags = opts.tags;
  if (opts.about) o.about = opts.about;
  return o;
}

function scroll(vx: number, loopAt: number, loopTo: number) {
  return newBehaviour('builtin', 'autoScroll', 'Auto move', { vx, vy: 0, vz: 0, loopAt, loopTo });
}

/** A flat 2D scene with a blue sky, a sun, drifting clouds and a scrolling grass ground. */
interface SkyArt { bg: Asset; cloud: Asset }

function skyScene(name: string, art: SkyArt): { scene: Scene; ground: SceneObject[] } {
  const scene = newScene(name, '2d');
  scene.objects = [];
  scene.look = 'flat';
  scene.lookOverrides = { sky: SKY, horizon: SKY };
  scene.gravity = 18;
  scene.floorY = 0;

  const cam = newObject('camera', 'Camera', [0, 1.5, 10]);
  cam.position = [0, 1.5, 10];   // newObject('camera') resets the position; set it after
  cam.rotation = [0, 0, 0];
  cam.camera = { fov: 50, ortho: true, orthoHeight: 4.6, near: 0.1, far: 100, clearColor: SKY, main: true };
  cam.about = 'A flat side view. The ground is at the bottom, the sky above.';

  const light = newObject('light', 'Sun light', [0, 10, 0]);
  light.light = { type: 'directional', color: '#FFF4D6', intensity: 1, shadows: false };
  light.rotation = [-60, 20, 0];

  const back = sprite('Background', [0, 2.6, -6], 5.9, 10.6, SKY, { asset: art.bg.id, about: 'The sky picture behind everything, with its own sun and hills.' });
  back.locked = true;
  const clouds = [
    sprite('Cloud 1', [-1.8, 4.2, -2], 1.9, 1.15, '#F4F9FD', { asset: art.cloud.id, about: 'Decoration: a cloud that drifts left.' }),
    sprite('Cloud 2', [3.2, 3.3, -2], 1.3, 0.79, '#EEF6FC', { asset: art.cloud.id }),
    sprite('Cloud 3', [7.5, 4.9, -2], 2.3, 1.4, '#F4F9FD', { asset: art.cloud.id }),
  ];
  clouds[0].behaviours = [scroll(-0.6, -9, 9)];
  clouds[1].behaviours = [scroll(-0.9, -9, 9)];
  clouds[2].behaviours = [scroll(-0.5, -9, 9)];

  // Three ground slabs, 12 m wide each, loop seamlessly: -18 .. 18 is exactly three of them.
  const ground = [-12, 0, 12].map((x, i) => {
    const g = prim(`Ground ${i + 1}`, [x, -1.7, 0], [12, 3.4, 1], GRASS, { body: 'static', tags: ['ground'], about: 'A slab of grass. Its top is the floor at y = 0.' });
    g.behaviours = [scroll(RUN_SPEED, -18, 18)];
    return g;
  });
  const bushes = [
    sprite('Bush 1', [-7, 0.26, -0.6], 1.0, 0.52, '#3F8A62', { tags: ['ground'] }),
    sprite('Bush 2', [4, 0.3, -0.6], 1.4, 0.6, '#3F8A62', { tags: ['ground'] }),
    sprite('Bush 3', [15, 0.22, -0.6], 0.8, 0.44, '#3F8A62', { tags: ['ground'] }),
  ];
  for (const b of bushes) b.behaviours = [scroll(RUN_SPEED, -18, 18)];

  scene.objects.push(cam, light, back, ...clouds, ...ground, ...bushes);
  return { scene, ground };
}

export function runnerProject(): Project {
  const p = newProject('Sky Runner', '2d');
  p.settings.ui = { theme: 'candy', primary: '#FF8A1F' }; // Candy HUD in the runner's orange.
  p.example = 'runner';
  p.scenes = [];
  const bg = libraryArt(ART.runnerBg), cloud = libraryArt(ART.runnerCloud), heroArt = libraryArt(ART.runnerHero), coinArt = libraryArt(ART.runnerCoin), spikeArt = libraryArt(ART.runnerSpikes);
  p.assets = [bg, cloud, heroArt, coinArt, spikeArt];
  const sky: SkyArt = { bg, cloud };
  p.variables = [
    newVariable('score', 0),
    newVariable('bestScore', 0, true),
    newVariable('speed', 1),
  ];

  // ---- screens ----
  const hud = newScreen('Run HUD', 'hud');
  hud.elements = [
    { id: uid('e'), type: 'text', text: 'Score {score}', anchor: 'top', align: 'left', size: 'normal' },
    { id: uid('e'), type: 'text', text: 'Speed {speed}', anchor: 'top', align: 'center', size: 'small', color: '#DCEBF7' },
    // The best score is saved data: a game feed has none, so the line stays out of a feed.
    { id: uid('e'), type: 'text', text: 'Best {bestScore}', anchor: 'top', align: 'right', size: 'normal', showWhen: { name: 'feedMode', op: 'eq', value: '' } },
  ];
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    { id: uid('e'), type: 'text', text: 'Sky Runner', anchor: 'top', size: 'huge' },
    { id: uid('e'), type: 'text', text: 'Tap to jump. Dodge the spikes, grab the coins.', anchor: 'top', size: 'small' },
    { id: uid('e'), type: 'button', text: 'Play', anchor: 'bottom', actions: [act('goToScene', { scene: 'Run' })] },
    { id: uid('e'), type: 'text', text: 'Best {bestScore}', anchor: 'bottom', size: 'small' },
  ];
  const resultsScreen = newScreen('Results screen', 'hud');
  resultsScreen.elements = [
    { id: uid('e'), type: 'text', text: 'Score {score}', anchor: 'top', size: 'huge' },
    { id: uid('e'), type: 'text', text: 'Best {bestScore}', anchor: 'top', size: 'big' },
    { id: uid('e'), type: 'button', text: 'Play again', anchor: 'bottom', actions: [act('goToScene', { scene: 'Run' })] },
    { id: uid('e'), type: 'button', text: 'Menu', anchor: 'bottom', style: 'ghost', actions: [act('goToScene', { scene: 'Main menu' })] },
  ];
  p.screens = [hud, menuScreen, resultsScreen];

  // ---- the run ----
  const { scene: run } = skyScene('Run', sky);
  run.about = 'An endless run from left to right. The player stays at x = -1.4 and jumps; the world scrolls left at 5 m/s. Spikes end the run, coins score.';
  run.hud = [hud.id];

  const player = sprite('Player', [-1.4, 0.45, 0], 0.95, 0.83, PLAYER, { asset: heroArt.id, size: [0.36, 0.38, 0.1], tags: ['player'], body: 'dynamic', about: 'The runner. A tap anywhere makes it jump when it stands on the ground.' });
  player.physics = { body: 'dynamic', shape: 'box', mass: 1, bounce: 0, friction: 0.5, drag: 0, gravityScale: 1, lockZ: true, lockRotation: true };
  player.behaviours = [
    newBehaviour('builtin', 'tapJump', 'Tap to jump', { power: 7.5, double: false }),
    newBehaviour('builtin', 'outOfBounds', 'Out of bounds', { belowY: -3, farther: 60, do: 'reset' }),
  ];

  const spikes = [
    sprite('Spike 1', [6, 0.38, 0], 0.62, 0.77, SPIKE, { asset: spikeArt.id, tags: ['spike'], body: 'trigger', size: [0.2, 0.26, 0.1], about: 'A spike. Touching it ends the run.' }),
    sprite('Spike 2', [11, 0.5, 0], 0.8, 1.0, SPIKE, { asset: spikeArt.id, tags: ['spike'], body: 'trigger', size: [0.27, 0.36, 0.1], about: 'A bigger spike.' }),
    sprite('Spike 3', [16, 0.43, 0], 0.7, 0.87, SPIKE, { asset: spikeArt.id, tags: ['spike'], body: 'trigger', size: [0.23, 0.3, 0.1], about: 'A spike.' }),
  ];
  for (const s of spikes) s.behaviours = [scroll(RUN_SPEED, LOOP_AT, LOOP_TO)];

  const coins = [
    sprite('Coin 1', [8.5, 0.7, 0], 0.55, 0.56, COIN, { asset: coinArt.id, body: 'trigger', size: [0.24, 0.24, 0.1], tags: ['coin'], about: 'A coin. Running through it scores a point.' }),
    sprite('Coin 2', [13.5, 1.5, 0], 0.55, 0.56, COIN, { asset: coinArt.id, body: 'trigger', size: [0.24, 0.24, 0.1], tags: ['coin'], about: 'A coin up high: jump for it.' }),
    sprite('Coin 3', [21, 0.7, 0], 0.55, 0.56, COIN, { asset: coinArt.id, body: 'trigger', size: [0.24, 0.24, 0.1], tags: ['coin'] }),
    sprite('Coin 4', [25, 1.6, 0], 0.55, 0.56, COIN, { asset: coinArt.id, body: 'trigger', size: [0.24, 0.24, 0.1], tags: ['coin'] }),
  ];
  for (const c of coins) c.behaviours = [scroll(RUN_SPEED, LOOP_AT, LOOP_TO), newBehaviour('builtin', 'bob', 'Hover', { height: 0.12, speed: 2 })];

  const spawn = newObject('marker', 'Spawn point', [LOOP_TO, 1, 0]);
  spawn.marker = { tag: 'spawn', color: '#E05A5A' };
  spawn.about = 'Where a collected coin reappears, off the right edge.';

  run.objects.push(player, ...spikes, ...coins, spawn);

  // Swipe & Play feed (settings.feed): the built-in variable feedMode is 'play', 'preview' or '' outside a feed.
  const outsideFeed = when('varCompare', { name: 'feedMode', op: 'eq', value: '' });
  const inFeed = when('varCompare', { name: 'feedMode', op: 'ne', value: '' });
  const inPreview = when('varCompare', { name: 'feedMode', op: 'eq', value: 'preview' });
  run.rules = [
    rule('Start the run', 'run', [when('sceneStart')], [act('setVar', { name: 'score', value: 0 }), act('setVar', { name: 'speed', value: 1 }), act('startTimer', { name: 'faster', seconds: 10 }), act('playSound', { preset: 'click', volume: 0.5 })]),
    rule('Tap to jump', 'player', [when('tap', { target: '*' })], [act('vibrate', { ms: 12 })], 'Tapping anywhere makes the player jump.'),
    rule('Grab a coin', 'scoring', [when('enter', { a: 'Player', b: 'tag:coin' })], [act('addVar', { name: 'score', value: 1 }), act('playSound', { preset: 'coin', volume: 0.7 }), act('teleport', { target: '$b', to: 'spawn' })], 'When the player touches a coin, score + 1 and the coin comes back from the right.'),
    rule('Hit a spike', 'scoring', [when('enter', { a: 'Player', b: 'tag:spike' }), outsideFeed], [act('playSound', { preset: 'fail', volume: 0.7 }), act('maxVar', { name: 'bestScore', from: 'score' }), act('save'), act('goToScene', { scene: 'Results' })], 'When the player touches a spike, the run ends and the best score is saved.'),
    // In a game feed (Swipe & Play) a spike ends the run with the score; the feed shows its own end card.
    rule('Hit a spike in a feed', 'feed', [when('enter', { a: 'Player', b: 'tag:spike' }), inFeed], [act('playSound', { preset: 'fail', volume: 0.7 }), act('endRun', { score: 'score' }), act('pause')], 'In a game feed, touching a spike ends the run with the score.'),
    // The feed's preview card plays itself: the runner jumps when a spike comes within 2 m (checked every
    // 0.05 s, so a spike that comes near while it is still in the air gets its jump on landing). As the
    // run speeds up it is caught sooner or later (about half a minute in) and the demo starts again.
    ...['Spike 1', 'Spike 2', 'Spike 3'].map((spike) => rule(`Preview jump (${spike})`, 'feed', [when('every', { seconds: 0.05 }), when('near', { a: 'Player', b: spike, distance: 2 }), inPreview], [act('callScript', { target: 'Player', method: 'jump' })], "In the feed's preview the runner jumps over the spikes by itself.")),
    rule('Faster every 10 s', 'run', [when('timerDone', { name: 'faster' })], [act('setSpeedScale', { target: 'tag:spike', factor: 1.1 }), act('setSpeedScale', { target: 'tag:coin', factor: 1.1 }), act('setSpeedScale', { target: 'tag:ground', factor: 1.1 }), act('addVar', { name: 'speed', value: 1 }), act('playSound', { preset: 'pop', volume: 0.4 }), act('startTimer', { name: 'faster', seconds: 10 })], 'Every 10 seconds everything moves 10% faster.'),
    rule('Fifty!', 'scoring', [when('varCompare', { name: 'score', op: 'gte', value: 50 })], [act('playSound', { preset: 'cheer', volume: 0.8 })]),
  ];

  // ---- menu and results: the same sky, a hero in the middle, screens on top ----
  const { scene: menu } = skyScene('Main menu', sky);
  menu.about = 'The title screen. The runner bounces in the middle while the clouds drift.';
  const hero = sprite('Runner', [0, 1.1, 0], 1.3, 1.13, PLAYER, { asset: heroArt.id, about: 'The runner on the title screen. Decoration.' });
  hero.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.25, speed: 1.2 })];
  menu.objects.push(hero);
  menu.hud = [menuScreen.id];

  const { scene: results } = skyScene('Results', sky);
  results.about = 'The end of a run: the score, the best score, play again.';
  const fallen = sprite('Runner', [0, 1.2, 0], 1.3, 1.13, PLAYER, { asset: heroArt.id, about: 'The runner, spinning after the fall. Decoration.' });
  fallen.behaviours = [newBehaviour('builtin', 'spin', 'Spin', { speed: 120, axis: 'z' })];
  results.objects.push(fallen);
  results.hud = [resultsScreen.id];

  p.scenes = [menu, run, results];
  p.start = menu.id;
  return p;
}
