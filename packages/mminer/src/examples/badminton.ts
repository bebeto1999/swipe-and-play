/**
 * Shuttle Rush: the reference game and the engine's showcase. A 3D badminton match in portrait:
 * an opponent whose behaviour was written from a sentence, character select by tapping the
 * characters, difficulty and day/night courts, camera shake, particles, floating text, slow motion,
 * screens, rules, saved progress.
 */
import { uid } from '../core/ids';
import { defaultPhysics, newBehaviour, newObject, newProject, newScene, newScreen, newVariable, newScript } from '../core/defaults';
import type { Action, Condition, Project, Rule, SceneObject, Script, Vec3 } from '../core/schema';
import { ART, libraryArt } from './library-art';

const rule = (name: string, group: string, when: Condition[], then: Action[], words?: string): Rule => ({ id: uid('r'), name, on: true, when, then, group, words });
const when = (type: Condition['type'], params: Condition['params'] = {}): Condition => ({ type, params });
const act = (type: Action['type'], params: Action['params'] = {}): Action => ({ type, params });
const stillPlaying = when('varCompare', { name: 'winner', op: 'eq', value: '' });
/** Outside a game feed (feedMode is '' there): in a feed the tap swings and the match end is the feed's. */
const notInFeed = when('varCompare', { name: 'feedMode', op: 'eq', value: '' });

export const RETURN_SHUTTLE_WORDS = 'The opponent runs to where the shuttle will land. When he can reach it, he hits it to the corner furthest from the player. He is not perfect and sometimes misses a little. One time out of four he smashes, and a smash shakes the camera. He gets better on Hard.';

export const RETURN_SHUTTLE_SOURCE = `behaviour("Return the shuttle", {
  settings: { skill: 0.7, reach: 1.6, smashChance: 0.25 },
  update(me, game) {
    const shuttle = game.Shuttle;
    if (!shuttle || !shuttle.inFlight) { me.walkTo(me.home); return; }
    const spot = shuttle.predictLanding();
    if (!game.Court.isOnSide(spot, me.side)) { me.walkTo(me.home); return; }
    me.runTo(spot);
    const level = Number(game.get("difficulty") ?? 1);
    const skill = Math.min(1, this.skill * level);
    if (me.distanceTo(shuttle) < this.reach * (0.8 + 0.2 * level) && shuttle.lastHitBy !== me) {
      const smash = game.chance(this.smashChance * level);
      me.play(smash ? "smash" : "swing");
      const hit = shuttle.hitToward(game.Court.farCornerFrom(game.Player),
        { power: smash ? 1.35 : 1, miss: 1 - skill, arc: smash ? 0.35 : 0.6, by: me });
      if (!hit) return;
      game.add("rally", 1);
      game.burst(shuttle.position, { color: smash ? "#FF8A5B" : "#FFFFFF", color2: "#BDF3FA", count: smash ? 40 : 14, speed: smash ? 5 : 3, shape: "star" });
      if (smash) {
        game.shake(0.18, 0.35);
        game.sound("smash", 0.8);
        game.popText("SMASH!", shuttle.position, { color: "#FF8A5B" });
      }
    }
  }
});
`;

export const STAMINA_SOURCE = `behaviour("Stamina", {
  settings: { tiredAfter: 12, slowTo: 0.75 },
  update(me, game) {
    me.speedScale = game.get("rally") > this.tiredAfter ? this.slowTo : 1;
  }
});
`;

const WEAR_SOURCE = `behaviour("Wear the chosen character", {
  start(me, game) {
    me.setCharacter(game.get("player") ?? "striker");
  }
});
`;

const ORBIT_SOURCE = `behaviour("Slow camera orbit", {
  settings: { speed: 0.12, radius: 9, height: 3.2 },
  update(me, game, dt) {
    this.angle = (this.angle ?? 0) + dt * this.speed;
    me.setPosition(Math.sin(this.angle) * this.radius, this.height, Math.cos(this.angle) * this.radius);
    me.entity.lookAt(0, 1.1, 0);
  }
});
`;

/**
 * In a game feed (Swipe & Play) a vertical swipe moves to the next game, so the swing is a tap there,
 * and the feed's preview card plays itself. Outside a feed this script does nothing (the Swing rule
 * plays the swipe).
 */
export const FEED_SWING_SOURCE = `// Feed swing: in a game feed a tap while the shuttle is within reach plays a deep clear to the far
// corner away from the opponent (a vertical swipe is the feed's). The preview card hits every shuttle
// that comes within reach by itself.
behaviour("Feed swing", {
  settings: { reach: 2.4 },
  update(me, game) {
    if (game.feed.mode !== "preview") return;
    const sh = game.find("Shuttle");
    if (sh && sh.inFlight && sh.velocity[2] > 0 && sh.z > 0.4 && sh.y < 2.8 && me.distanceTo(sh) < this.reach * 0.85) swing(me, game, sh);
  },
  on: {
    tapAnywhere(me, game) {
      if (game.feed.mode !== "play" || game.get("winner") !== "") return;
      const sh = game.find("Shuttle");
      if (sh && me.distanceTo(sh) < this.reach) swing(me, game, sh);
    },
  },
});

function swing(me, game, sh) {
  const opp = game.find("Opponent");
  const awayX = opp && opp.x > 0 ? -1 : 1;
  const target = [awayX * game.random(1.0, 2.3), 0, -game.random(3.6, 5.8)];
  if (!sh.hitToward(target, { power: 1, arc: 0.55, by: me })) return;
  me.play("swing");
  game.add("rally", 1);
  game.sound("whoosh", 0.5);
  game.burst(sh.position, { color: "#FFFFFF", color2: "#F2B33D", count: 16, speed: 3, shape: "star" });
}
`;

/** The match camera's view across, for phones narrower than 9:16: the near side lines stay inside the picture. */
export const COURT_VIEW_SOURCE = `// Court view: on a screen narrower than 9 to 16 the camera opens up until the court's near side
// lines (and the player running along them) are inside the picture, as they are at 9 to 16.
behaviour("Court view", {
  settings: { across: 6.24, distance: 10 },
  start(me, game) {
    const s = game.screen;
    if (s && s.height > 0 && s.width / s.height < 0.5625) game.fitWidth(this.across, this.distance);
  },
});
`;

function aiScript(name: string, source: string, words: string, steps: string[], settings: Script['settings'] = [], notes: string[] = []): Script {
  const s = newScript(name, 'ai', source);
  s.words = words; s.steps = steps; s.settings = settings; s.notes = notes;
  return s;
}

function prim(name: string, pos: Vec3, scale: Vec3, color: string, opts: Partial<SceneObject> & { body?: 'none' | 'static'; shape?: 'box' | 'sphere' | 'cylinder' | 'cone' | 'plane' } = {}): SceneObject {
  const o = newObject('primitive', name, pos);
  o.scale = scale;
  o.render = { primitive: opts.shape ?? 'box', material: { color }, castShadows: opts.shape !== 'plane', receiveShadows: true };
  o.physics = defaultPhysics(opts.body ?? 'none', 'box');
  if (opts.tags) o.tags = opts.tags;
  if (opts.about) o.about = opts.about;
  if (opts.parent !== undefined) o.parent = opts.parent;
  return o;
}

function label(name: string, text: string, pos: Vec3, size = 0.32, color = '#F2F3F5', tags: string[] = []): SceneObject {
  const o = newObject('text', name, pos);
  o.text = { text, size, color, align: 'center' };
  o.tags = tags;
  return o;
}

function camera(pos: Vec3, rot: Vec3, fov = 52): SceneObject {
  const c = newObject('camera', 'Camera', pos);
  c.rotation = rot;
  c.camera = { fov, ortho: false, orthoHeight: 6, near: 0.1, far: 300, main: true };
  return c;
}

function sun(): SceneObject {
  const l = newObject('light', 'Sun light', [0, 12, 0]);
  l.light = { type: 'directional', color: '#FFF4D6', intensity: 2.2, shadows: true };
  l.rotation = [-52, 35, 0];
  return l;
}

function courtSet(withLines: boolean): SceneObject[] {
  const ground = prim('Ground', [0, -0.1, 0], [60, 0.1, 80], '#B5654A', { body: 'static' });
  ground.render!.castShadows = false;
  ground.about = 'The plaza around the court.';
  const court = prim('Court', [0, 0.005, 0], [6.1, 0.02, 13.4], '#2E9B62', { about: 'The badminton court. Player side is +z.' });
  court.behaviours = [newBehaviour('builtin', 'court', 'Court', { playerSide: '+z', margin: 0.4 })];
  const net = prim('Net', [0, 0.78, 0], [6.3, 1.55, 0.04], '#F0E2C0', { body: 'static', about: 'The net; 1.55 m high.' });
  net.render!.material = { color: '#F0E2C0', opacity: 0.55 };
  const out: SceneObject[] = [ground, court, net,
    prim('Post left', [-3.15, 0.78, 0], [0.08, 1.56, 0.08], '#2A2E37', { shape: 'cylinder' }),
    prim('Post right', [3.15, 0.78, 0], [0.08, 1.56, 0.08], '#2A2E37', { shape: 'cylinder' })];
  if (withLines) {
    const c = '#BFEBD3';
    const lines = [
      prim('Line left', [-3.0, 0.02, 0], [0.05, 0.01, 13.4], c), prim('Line right', [3.0, 0.02, 0], [0.05, 0.01, 13.4], c),
      prim('Line near', [0, 0.02, 6.65], [6.1, 0.01, 0.05], c), prim('Line far', [0, 0.02, -6.65], [6.1, 0.01, 0.05], c),
      prim('Short service near', [0, 0.02, 1.98], [6.1, 0.01, 0.05], c), prim('Short service far', [0, 0.02, -1.98], [6.1, 0.01, 0.05], c),
      prim('Centre line near', [0, 0.02, 4.3], [0.05, 0.01, 4.6], c), prim('Centre line far', [0, 0.02, -4.3], [0.05, 0.01, 4.6], c),
    ];
    for (const l of lines) l.render!.castShadows = false;
    out.push(...lines);
  }
  return out;
}

function cityGroup(): SceneObject[] {
  const group = newObject('group', 'Stands and city', [0, 0, 0]);
  const standColor = '#C9A58F', seatColor = '#E0C2AE', b = ['#5E6B7A', '#6E7C8C', '#4D5968', '#7A8696'];
  return [group,
    prim('Stand left', [-7.5, 1.0, 0], [3, 2, 16], standColor, { parent: group.id }),
    prim('Stand right', [7.5, 1.0, 0], [3, 2, 16], standColor, { parent: group.id }),
    prim('Seats left', [-7.0, 2.1, 0], [2, 0.2, 15], seatColor, { parent: group.id }),
    prim('Seats right', [7.0, 2.1, 0], [2, 0.2, 15], seatColor, { parent: group.id }),
    prim('Tower', [-14, 9, -24], [6, 18, 6], b[0], { parent: group.id }),
    prim('Block A', [-4, 6, -26], [8, 12, 6], b[1], { parent: group.id }),
    prim('Block B', [6, 7.5, -27], [7, 15, 7], b[2], { parent: group.id }),
    prim('Block C', [15, 5, -24], [8, 10, 6], b[3], { parent: group.id }),
    prim('Far wall', [0, 2, -35], [70, 4, 2], '#5E9C7A', { parent: group.id }),
  ];
}

/** A generated 3D model placed so its base sits on the ground (the models are about 1 unit tall, centred). */
function model(name: string, assetId: string, pos: Vec3, height: number, yaw = 0): SceneObject {
  const m = newObject('model', name, [pos[0], pos[1] + height / 2, pos[2]]);
  m.scale = [height, height, height];
  m.rotation = [0, yaw, 0];
  m.render = { asset: assetId, material: {}, castShadows: true, receiveShadows: true };
  m.physics = defaultPhysics('none', 'box');
  return m;
}

function treeLine(treeId: string, spots: Array<[number, number, number]>): SceneObject[] {
  return spots.map(([x, z, h], i) => model(`Tree ${i + 1}`, treeId, [x, 0, z], h, (i * 67) % 360));
}

const PRESETS: Array<{ id: 'striker' | 'knight' | 'runner' | 'robot'; name: string; colors: { skin: string; shirt: string; pants: string; hair: string } }> = [
  { id: 'striker', name: 'Striker', colors: { skin: '#E8B894', shirt: '#F2B33D', pants: '#2F5AA8', hair: '#3B2A1E' } },
  { id: 'knight', name: 'Knight', colors: { skin: '#D9A77C', shirt: '#8B6FE8', pants: '#3A3A4A', hair: '#2A1A10' } },
  { id: 'runner', name: 'Runner', colors: { skin: '#C98A5E', shirt: '#58A77D', pants: '#F2F3F5', hair: '#1E1410' } },
  { id: 'robot', name: 'Robot', colors: { skin: '#A6ACB8', shirt: '#E05A5A', pants: '#5A6070', hair: '#4C8DFF' } },
];

function hero(name: string, pos: Vec3, wear: Script | null, preset = PRESETS[0]): SceneObject {
  const h = newObject('character', name, pos);
  h.character = { preset: preset.id, colors: { ...preset.colors, accent: '#F2F3F5' }, height: 1.75, prop: 'racket' };
  h.behaviours = [newBehaviour('builtin', 'animator', 'Animator', { auto: false })];
  if (wear) h.behaviours.push(newBehaviour('script', wear.id, wear.name, {}));
  return h;
}

/** Rules every scene shares: night court look. */
const courtLookRule = () => rule('Night court', 'scene', [when('sceneStart'), when('varCompare', { name: 'court', op: 'eq', value: 'Night' })], [act('setLook', { look: 'night' })]);

export function badmintonProject(): Project {
  const p = newProject('Shuttle Rush', '3d');
  p.settings.ui = { theme: 'sport' }; // Broadcast-sport HUD: scoreboard plates, slanted buttons.
  p.example = 'badminton';
  const logo = libraryArt(ART.shuttleRushLogo), treeArt = libraryArt(ART.tree), trophyArt = libraryArt(ART.trophy);
  p.assets = [logo, treeArt, trophyArt];
  p.scenes = [];
  p.variables = [
    newVariable('playerScore', 0), newVariable('cpuScore', 0), newVariable('rally', 0),
    newVariable('server', 'player'), newVariable('winner', ''),
    newVariable('bestScore', 0, true), newVariable('wins', 0, true), newVariable('longestRally', 0, true),
    newVariable('player', 'striker', true),
    newVariable('difficulty', 1, true), newVariable('difficultyName', 'Normal', true),
    newVariable('court', 'Day', true),
  ];

  // ---- scripts (written from sentences) ----
  const returnShuttle = aiScript('Return the shuttle', RETURN_SHUTTLE_SOURCE, RETURN_SHUTTLE_WORDS, [
    'Every frame, work out where the Shuttle will land.',
    "If that spot is on the Opponent's half, run there; if not, walk back to the middle.",
    'When the Shuttle is closer than Reach, play "swing" and hit it to the far corner from the Player.',
    'Aim is off by a small random amount; more when Skill is low. Difficulty raises Skill, Reach and smashes.',
    'One hit in four is a smash: faster, steeper, with a camera shake, a boom and "SMASH!".',
    'Every return adds 1 to the rally and throws sparks.',
  ], [
    { key: 'skill', label: 'Skill', value: 0.7, min: 0, max: 1, step: 0.05 },
    { key: 'reach', label: 'Reach', value: 1.6, min: 0.5, max: 3, step: 0.1, unit: 'm' },
    { key: 'smashChance', label: 'Smash', value: 0.25, min: 0, max: 1, step: 0.05 },
  ]);
  const stamina = aiScript('Stamina', STAMINA_SOURCE, 'The opponent gets slower when a rally lasts more than 12 hits.', ['Watch the rally counter.', 'When it passes Tired after, run at Slow to of normal speed until the rally ends.'], [
    { key: 'tiredAfter', label: 'Tired after', value: 12, min: 2, max: 40, step: 1, unit: 'hits' },
    { key: 'slowTo', label: 'Slow to', value: 0.75, min: 0.3, max: 1, step: 0.05 },
  ]);
  const wear = aiScript('Wear the chosen character', WEAR_SOURCE, 'This character looks like the player picked on the character select screen.', ['When the scene starts, read the "player" variable.', 'Swap to that character with its outfit.']);
  const orbit = aiScript('Slow camera orbit', ORBIT_SOURCE, 'The camera slowly circles the court, always looking at the middle.', ['Every frame, move a little further around a circle.', 'Look at the centre of the court.'], [
    { key: 'speed', label: 'Speed', value: 0.12, min: 0, max: 1, step: 0.01 },
    { key: 'radius', label: 'Radius', value: 9, min: 3, max: 20, step: 0.5, unit: 'm' },
    { key: 'height', label: 'Height', value: 3.2, min: 0.5, max: 10, step: 0.1, unit: 'm' },
  ]);
  const feedSwing = newScript('Feed swing', 'developer', FEED_SWING_SOURCE);
  feedSwing.steps = [
    'Only in a game feed (Swipe & Play), where a vertical swipe moves to the next game: a tap while the shuttle is within reach hits a deep clear to the far corner away from the opponent.',
    'On the feed\'s preview card the player hits every shuttle that comes within reach by itself.',
  ];
  const courtView = newScript('Court view', 'developer', COURT_VIEW_SOURCE);
  courtView.steps = ['On a narrow phone, open the camera up until the near side lines of the court are inside the picture.'];
  courtView.settings = [
    { key: 'across', label: 'Metres across', value: 6.24, min: 3, max: 20, step: 0.01, unit: 'm' },
    { key: 'distance', label: 'At a distance of', value: 10, min: 1, max: 40, step: 0.5, unit: 'm' },
  ];
  p.scripts = [returnShuttle, stamina, wear, orbit, feedSwing, courtView];

  // ---- screens ----
  const scoreboard = newScreen('Scoreboard', 'hud');
  scoreboard.elements = [
    { id: uid('e'), type: 'text', text: 'YOU {playerScore}', anchor: 'top', align: 'left', size: 'big', color: '#F2B33D' },
    { id: uid('e'), type: 'button', text: 'Pause', anchor: 'top', align: 'center', style: 'ghost', actions: [act('showScreen', { screen: 'Pause' })] },
    { id: uid('e'), type: 'text', text: 'rally {rally}', anchor: 'top', align: 'center', size: 'small' },
    { id: uid('e'), type: 'text', text: '{cpuScore} CPU', anchor: 'top', align: 'right', size: 'big', color: '#B9A6FF' },
    // In a game feed a tap swings (see FEED_SWING_SOURCE), so each place gets the hint that is true there.
    { id: uid('e'), type: 'text', text: 'Swipe up to hit · first to 11', anchor: 'bottom', size: 'small', showWhen: { name: 'feedMode', op: 'eq', value: '' } },
    { id: uid('e'), type: 'text', text: 'Tap to hit · first to 11', anchor: 'bottom', size: 'small', showWhen: { name: 'feedMode', op: 'ne', value: '' } },
  ];
  const pause = newScreen('Pause', 'overlay');
  pause.pausesGame = true;
  pause.elements = [
    { id: uid('e'), type: 'text', text: 'Paused', anchor: 'center', size: 'big' },
    { id: uid('e'), type: 'text', text: 'You {playerScore} · {cpuScore} CPU', anchor: 'center', size: 'normal' },
    { id: uid('e'), type: 'button', text: 'Resume', anchor: 'center', actions: [act('hideScreen', { screen: 'Pause' })] },
    { id: uid('e'), type: 'button', text: 'Quit', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('goToScene', { scene: 'Main menu' })] },
  ];
  const loading = newScreen('Loading', 'loading');
  loading.elements = [{ id: uid('e'), type: 'text', text: 'Shuttle Rush', anchor: 'center', size: 'big' }];
  const menuScreen = newScreen('Main menu screen', 'hud');
  menuScreen.elements = [
    { id: uid('e'), type: 'image', image: logo.id, text: 'Shuttle Rush', anchor: 'top' },
    { id: uid('e'), type: 'text', text: 'Swipe to hit. First to 11 wins.', anchor: 'top', size: 'small' },
    { id: uid('e'), type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Match' })] },
    { id: uid('e'), type: 'button', text: 'Pick a player', anchor: 'bottom', style: 'ghost', actions: [act('goToScene', { scene: 'Character select' })] },
    { id: uid('e'), type: 'button', text: 'Options', anchor: 'bottom', style: 'ghost', size: 'small', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Options' })] },
    { id: uid('e'), type: 'text', text: 'Best {bestScore} · Wins {wins} · Longest rally {longestRally}', anchor: 'bottom', size: 'small' },
  ];
  const options = newScreen('Options', 'overlay');
  options.pausesGame = false;
  const pick = (text: string, actions: Action[]) => ({ id: uid('e'), type: 'button' as const, text, anchor: 'center' as const, style: 'ghost' as const, size: 'small' as const, actions: [...actions, act('playSound', { preset: 'select' }), act('save')] });
  options.elements = [
    { id: uid('e'), type: 'text', text: 'Options', anchor: 'top', size: 'big' },
    { id: uid('e'), type: 'text', text: 'Opponent: {difficultyName}', anchor: 'center', size: 'normal' },
    pick('Easy', [act('setVar', { name: 'difficulty', value: 0.75 }), act('setVar', { name: 'difficultyName', value: 'Easy' })]),
    pick('Normal', [act('setVar', { name: 'difficulty', value: 1 }), act('setVar', { name: 'difficultyName', value: 'Normal' })]),
    pick('Hard', [act('setVar', { name: 'difficulty', value: 1.3 }), act('setVar', { name: 'difficultyName', value: 'Hard' })]),
    { id: uid('e'), type: 'spacer', anchor: 'center' },
    { id: uid('e'), type: 'text', text: 'Court: {court}', anchor: 'center', size: 'normal' },
    pick('Day', [act('setVar', { name: 'court', value: 'Day' }), act('setLook', { look: 'sunny' })]),
    pick('Night', [act('setVar', { name: 'court', value: 'Night' }), act('setLook', { look: 'night' })]),
    { id: uid('e'), type: 'button', text: 'Done', anchor: 'bottom', actions: [act('hideScreen', { screen: 'Options' })] },
  ];
  const selectScreen = newScreen('Character select screen', 'hud');
  selectScreen.elements = [
    { id: uid('e'), type: 'text', text: 'Pick a player', anchor: 'top', size: 'big' },
    { id: uid('e'), type: 'text', text: 'Tap a character to play with them', anchor: 'top', size: 'small' },
    { id: uid('e'), type: 'button', text: 'Back', anchor: 'bottom', style: 'ghost', actions: [act('goToScene', { scene: 'Main menu' })] },
  ];
  const resultsScreen = newScreen('Results screen', 'hud');
  resultsScreen.elements = [
    { id: uid('e'), type: 'text', text: '{winner} won', anchor: 'top', size: 'huge' },
    { id: uid('e'), type: 'text', text: 'You {playerScore} · {cpuScore} CPU', anchor: 'top', size: 'big' },
    { id: uid('e'), type: 'text', text: 'Best {bestScore} · Wins {wins} · Longest rally {longestRally}', anchor: 'top', size: 'small' },
    { id: uid('e'), type: 'button', text: 'Play again', anchor: 'bottom', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Match' })] },
    { id: uid('e'), type: 'button', text: 'Menu', anchor: 'bottom', style: 'ghost', actions: [act('goToScene', { scene: 'Main menu' })] },
  ];
  p.screens = [scoreboard, pause, loading, menuScreen, options, selectScreen, resultsScreen];

  // ---- the match ----
  const match = newScene('Match');
  match.about = 'A badminton court in a city. The player is at the near end (+z), the opponent at the far end (-z). The net is at z = 0.';
  match.hud = [scoreboard.id];
  const cam = camera([0, 8, 13.6], [-27, 0, 0], 58);
  cam.about = 'Fixed angle behind the player, high and far enough that the whole near half of the court fits a phone.';
  cam.behaviours = [newBehaviour('script', courtView.id, courtView.name, { across: 6.24, distance: 10 })];

  const player = newObject('character', 'Player', [0, 0, 4.6]);
  player.tags = ['player'];
  player.about = 'The person playing, at the near end of the court. Swipes to hit.';
  player.character = { preset: 'striker', colors: { ...PRESETS[0].colors, accent: '#F2F3F5' }, height: 1.75, prop: 'racket' };
  player.rotation = [0, 180, 0];
  player.behaviours = [
    newBehaviour('builtin', 'mover', 'Character mover', { run: 7, dash: 12, stayOnOwnHalf: true, side: 'player' }),
    newBehaviour('builtin', 'animator', 'Animator', {}),
    newBehaviour('builtin', 'playerAssist', 'Player assist', { ball: 'Shuttle', assist: 0.85 }),
    newBehaviour('builtin', 'touchMove', 'Follow the finger', { axis: 'x' }),
    newBehaviour('script', wear.id, wear.name, {}),
    newBehaviour('script', feedSwing.id, feedSwing.name, { reach: 2.4 }),
  ];

  const opponent = newObject('character', 'Opponent', [0, 0, -4.6]);
  opponent.tags = ['opponent'];
  opponent.about = 'The computer player, at the far end of the court.';
  opponent.character = { preset: 'knight', colors: { ...PRESETS[1].colors, accent: '#F2F3F5' }, height: 1.8, prop: 'racket' };
  opponent.behaviours = [
    newBehaviour('builtin', 'mover', 'Character mover', { run: 7, dash: 12, stayOnOwnHalf: true, side: 'opponent' }),
    newBehaviour('builtin', 'animator', 'Animator', {}),
    newBehaviour('script', returnShuttle.id, returnShuttle.name, { skill: 0.7, reach: 1.6, smashChance: 0.25 }),
    newBehaviour('script', stamina.id, stamina.name, { tiredAfter: 12, slowTo: 0.75 }),
  ];

  const shuttle = newObject('primitive', 'Shuttle', [1.0, 0.09, 3.6]);
  shuttle.about = 'The shuttlecock. Light, with a lot of air drag.';
  shuttle.render = { primitive: 'cone', material: { color: '#FFFFFF' }, castShadows: true, receiveShadows: false };
  shuttle.scale = [0.14, 0.16, 0.14];
  shuttle.physics = { body: 'dynamic', shape: 'sphere', radius: 0.09, mass: 0.05, bounce: 0.05, friction: 0.9, drag: 1.1, gravityScale: 1 };
  shuttle.behaviours = [
    newBehaviour('builtin', 'projectile', 'Projectile', { drag: 1.1, power: 1, arc: 0.55, cooldown: 0.5 }),
    newBehaviour('builtin', 'outOfBounds', 'Out of bounds', { belowY: -3, farther: 60, do: 'reset' }),
  ];
  const trail = newObject('effect', 'Shot trail', [0, 0, 0]);
  trail.parent = shuttle.id;
  trail.effect = { type: 'trail', color: '#BDF3FA', color2: '#FFFFFF', rate: 40, count: 20, size: 0.06, life: 0.5, speed: 0.2, autoplay: true };

  const markers = [
    { name: 'Serve player', tag: 'serve-player', pos: [1.0, 0, 3.6] as Vec3 },
    { name: 'Serve opponent', tag: 'serve-opponent', pos: [-1.0, 0, -3.6] as Vec3 },
    { name: 'Home player', tag: 'home-player', pos: [0, 0, 4.6] as Vec3 },
    { name: 'Home opponent', tag: 'home-opponent', pos: [0, 0, -4.6] as Vec3 },
    { name: 'Net top', tag: 'net-top', pos: [0, 2.2, 0] as Vec3 },
  ].map((m) => { const o = newObject('marker', m.name, m.pos); o.marker = { tag: m.tag, color: '#E05A5A' }; return o; });

  const pointSound = newObject('sound', 'Point sound', [0, 1, 0]);
  pointSound.sound = { preset: 'point', volume: 0.8, loop: false, autoplay: false };

  const matchTrees = treeLine(treeArt.id, [[-5.2, -11, 3.6], [-2.2, -13, 4.4], [1.8, -12.5, 4], [5.4, -11.5, 3.4], [-10.5, -6, 4.2], [10.5, -7, 3.8], [-10.5, 4, 3.6], [10.5, 3, 4]]);
  match.objects = [cam, sun(), ...courtSet(true), player, opponent, shuttle, trail, ...markers, ...cityGroup(), ...matchTrees, pointSound];

  const pointFor = (who: 'you' | 'cpu', side: 'player' | 'opponent', inOut: 'in' | 'out', name: string): Rule => {
    const you = who === 'you';
    return rule(name, 'scoring', [when('lands', { target: 'Shuttle', side, in: inOut }), stillPlaying], [
      act('maxVar', { name: 'longestRally', from: 'rally' }),
      act('addVar', { name: you ? 'playerScore' : 'cpuScore', value: 1 }),
      act('popText', { text: inOut === 'out' ? (you ? 'Out! +1' : 'Out!') : (you ? '+1' : '+1 CPU'), ...(inOut === 'out' ? { at: 'net-top', lift: -0.9, size: 1.1 } : { at: 'Shuttle', lift: 0.8 }), color: you ? '#9BE0BC' : '#FF9B9B' }),
      act('burst', { at: 'Shuttle', color: you ? '#F2B33D' : '#8B6FE8', color2: you ? '#9BE0BC' : '#FF9B9B', count: you ? 40 : 20, speed: you ? 4 : 2.5, shape: you ? 'star' : 'dot' }),
      you ? act('playSound', { target: 'Point sound' }) : act('playSound', { preset: 'fail', volume: 0.6 }),
      ...(you ? [] : [act('shake', { strength: 0.08, seconds: 0.25 })]),
      act('setVar', { name: 'server', value: you ? 'player' : 'opponent' }),
      act('setVar', { name: 'rally', value: 0 }),
      act('startTimer', { name: 'serve', seconds: 1.6 }),
    ]);
  };

  match.rules = [
    rule('Serve at start', 'scoring', [when('sceneStart')], [act('setVar', { name: 'playerScore', value: 0 }), act('setVar', { name: 'cpuScore', value: 0 }), act('setVar', { name: 'rally', value: 0 }), act('setVar', { name: 'winner', value: '' }), act('setVar', { name: 'server', value: 'player' }), act('playSound', { preset: 'whistle', volume: 0.6 }), act('startTimer', { name: 'serve', seconds: 1.2 })]),
    courtLookRule(),
    rule('Player serves', 'scoring', [when('timerDone', { name: 'serve' }), when('varCompare', { name: 'server', op: 'eq', value: 'player' }), stillPlaying], [act('serve', { target: 'Shuttle', from: 'serve-player', towards: 'Opponent', speed: 1 }), act('popText', { text: 'Your serve', at: 'Player', color: '#F2B33D', lift: 2.2 })]),
    rule('Opponent serves', 'scoring', [when('timerDone', { name: 'serve' }), when('varCompare', { name: 'server', op: 'eq', value: 'opponent' }), stillPlaying], [act('serve', { target: 'Shuttle', from: 'serve-opponent', towards: 'Player', speed: 1 })]),
    rule('Swing', 'player', [when('swipe', { target: 'anywhere' }), when('near', { a: 'Player', b: 'Shuttle', distance: 2.4 }), notInFeed], [act('playAnim', { target: 'Player', clip: 'swing' }), act('launch', { target: 'Shuttle', direction: 'swipe', up: 0.55 }), act('addVar', { name: 'rally', value: 1 }), act('playSound', { preset: 'whoosh', volume: 0.5 }), act('burst', { at: 'Shuttle', color: '#FFFFFF', color2: '#F2B33D', count: 16, speed: 3, shape: 'star' })]),
    pointFor('you', 'opponent', 'in', 'Point for you'),
    pointFor('cpu', 'player', 'in', 'Point for CPU'),
    pointFor('cpu', 'opponent', 'out', 'Out behind the opponent'),
    pointFor('you', 'player', 'out', 'Out behind you'),
    rule('Net', 'shuttle', [when('collide', { a: 'Shuttle', b: 'Net' })], [act('playSound', { preset: 'pop', volume: 0.5 }), act('popText', { text: 'Net!', at: 'net-top', color: '#FFD27A' })]),
    rule('Long rally', 'shuttle', [when('varCompare', { name: 'rally', op: 'gt', value: 10 })], [act('setSpeedScale', { target: 'Shuttle', factor: 1.05 }), act('playSound', { preset: 'cheer', volume: 0.5 }), act('popText', { text: 'Long rally!', at: 'net-top', color: '#BDF3FA' })]),
    rule('Game point for you', 'scoring', [when('varCompare', { name: 'playerScore', op: 'eq', value: 10 })], [act('popText', { text: 'Game point!', at: 'net-top', color: '#F2B33D' }), act('playSound', { preset: 'whistle', volume: 0.5 })]),
    rule('Game point for CPU', 'scoring', [when('varCompare', { name: 'cpuScore', op: 'eq', value: 10 })], [act('popText', { text: 'Game point CPU', at: 'net-top', color: '#B9A6FF' }), act('playSound', { preset: 'whistle', volume: 0.5 })]),
    rule('You win', 'scoring', [when('varCompare', { name: 'playerScore', op: 'gte', value: 11 })], [
      act('setVar', { name: 'winner', value: 'You' }), act('addVar', { name: 'wins', value: 1 }), act('maxVar', { name: 'bestScore', from: 'playerScore' }), act('save'),
      act('slowMotion', { factor: 0.3, seconds: 1.4 }), act('flash', { color: '#FFF4D6', seconds: 0.5 }), act('shake', { strength: 0.15, seconds: 0.5 }),
      act('burst', { at: 'Player', color: '#F2B33D', color2: '#58A77D', count: 80, speed: 5, shape: 'square', lift: 1.5 }),
      act('playAnim', { target: 'Player', clip: 'cheer', loop: true }), act('playAnim', { target: 'Opponent', clip: 'hit' }),
      act('playSound', { preset: 'cheer', volume: 0.9 }), act('startTimer', { name: 'end', seconds: 2.2 }),
    ]),
    rule('CPU wins', 'scoring', [when('varCompare', { name: 'cpuScore', op: 'gte', value: 11 })], [
      act('setVar', { name: 'winner', value: 'CPU' }), act('maxVar', { name: 'bestScore', from: 'playerScore' }), act('save'),
      act('slowMotion', { factor: 0.4, seconds: 1 }), act('playAnim', { target: 'Opponent', clip: 'cheer', loop: true }), act('playAnim', { target: 'Player', clip: 'hit' }),
      act('playSound', { preset: 'over', volume: 0.7 }), act('startTimer', { name: 'end', seconds: 2 }),
    ]),
    rule('Match over', 'scoring', [when('timerDone', { name: 'end' }), notInFeed], [act('goToScene', { scene: 'Results' })]),
    // In a game feed the match is the run: it ends with your points (the feed shows its own end card).
    rule('Match over in a feed', 'scoring', [when('timerDone', { name: 'end' }), when('varCompare', { name: 'feedMode', op: 'ne', value: '' })], [act('endRun', { score: 'playerScore' })]),
  ];

  // ---- main menu: the court behind the title, camera circling ----
  const menu = newScene('Main menu');
  const menuCam = camera([0, 3.2, 9], [-12, 0, 0], 50);
  menuCam.behaviours = [newBehaviour('script', orbit.id, orbit.name, { speed: 0.12, radius: 9, height: 3.2 })];
  const menuHero = hero('Hero', [0, 0, 1.5], wear);
  menu.objects = [menuCam, sun(), ...courtSet(true), menuHero, ...treeLine(treeArt.id, [[-5, -8, 3.6], [5, -8.5, 4], [-6.5, 5, 3.4], [6.5, 4.5, 3.8], [0, -11, 4.4]])];
  menu.hud = [menuScreen.id];
  menu.rules = [
    rule('Wave', 'scene', [when('sceneStart')], [act('playAnim', { target: 'Hero', clip: 'cheer', loop: true })]),
    courtLookRule(),
  ];

  // ---- character select: tap a character ----
  const select = newScene('Character select');
  const selCam = camera([0, 2.4, 7.2], [-12, 0, 0], 50);
  const spots: Vec3[] = [[-0.85, 0, 1.2], [0.85, 0, 1.2], [-0.85, 0.45, -1.4], [0.85, 0.45, -1.4]];
  const step = prim('Step', [0, 0.2, -1.4], [3.2, 0.4, 1.4], '#C9A58F');
  const chars: SceneObject[] = [];
  const selectRules: Rule[] = [rule('Look', 'scene', [when('sceneStart')], [act('playSound', { preset: 'click', volume: 0.4 })]), courtLookRule()];
  PRESETS.forEach((pr, i) => {
    const c = hero(pr.name, spots[i], null, pr);
    c.tags = [`pick-${pr.id}`];
    c.about = `Tap to play as ${pr.name}.`;
    const tag = label(`${pr.name} name`, pr.name, [spots[i][0], spots[i][1] + 2.15, spots[i][2]], 0.3, '#F2F3F5', [`pick-${pr.id}`]);
    chars.push(c, tag);
    selectRules.push(rule(`Pick ${pr.name}`, 'player', [when('tap', { target: `tag:pick-${pr.id}` })], [
      act('setVar', { name: 'player', value: pr.id }), act('save'),
      act('playAnim', { target: pr.name, clip: 'cheer', loop: true }),
      act('burst', { at: pr.name, color: pr.colors.shirt, color2: '#FFFFFF', count: 50, speed: 4, shape: 'star', lift: 1.2 }),
      act('popText', { text: pr.name, at: pr.name, color: pr.colors.shirt, lift: 2.6 }),
      act('playSound', { preset: 'select' }), act('startTimer', { name: 'go', seconds: 1.1 }),
    ]));
  });
  selectRules.push(rule('Go to the match', 'scene', [when('timerDone', { name: 'go' })], [act('goToScene', { scene: 'Match' })]));
  select.objects = [selCam, sun(), ...courtSet(false), step, ...chars, ...treeLine(treeArt.id, [[-3.6, -4.5, 3.4], [3.6, -5, 3.8]])];
  select.hud = [selectScreen.id];
  select.rules = selectRules;

  // ---- results ----
  const results = newScene('Results');
  const resCam = camera([0, 1.9, 5.2], [-8, 0, 0], 50);
  const resHero = hero('Hero', [0, 0, 1.2], wear);
  const confettiSpot = newObject('marker', 'Confetti', [0, 2.8, 1.2]);
  confettiSpot.marker = { tag: 'confetti', color: '#F2B33D' };
  const pedestal = prim('Pedestal', [1.25, 0.35, 1.0], [0.7, 0.7, 0.7], '#1B2560');
  const trophy = model('Trophy', trophyArt.id, [1.25, 0.7, 1.0], 0.9);
  trophy.about = 'The golden trophy: shown when you win.';
  trophy.behaviours = [newBehaviour('builtin', 'spin', 'Spin', { speed: 45, axis: 'y' })];
  results.objects = [resCam, sun(), ...courtSet(true), resHero, pedestal, trophy, confettiSpot, ...treeLine(treeArt.id, [[-4.5, -5, 3.6], [4.5, -5.5, 4]])];
  results.hud = [resultsScreen.id];
  results.rules = [
    courtLookRule(),
    rule('Winner cheers', 'scene', [when('sceneStart'), when('varCompare', { name: 'winner', op: 'eq', value: 'You' })], [act('playAnim', { target: 'Hero', clip: 'cheer', loop: true }), act('playSound', { preset: 'cheer', volume: 0.8 }), act('burst', { at: 'confetti', color: '#F2B33D', color2: '#58A77D', count: 90, speed: 4, shape: 'square' }), act('burst', { at: 'Trophy', color: '#FFD27A', color2: '#FFFFFF', count: 40, speed: 3, shape: 'star', lift: 0.4 })]),
    rule('Loser sits', 'scene', [when('sceneStart'), when('varCompare', { name: 'winner', op: 'eq', value: 'CPU' })], [act('playAnim', { target: 'Hero', clip: 'sit', loop: true }), act('hide', { target: 'Trophy' }), act('playSound', { preset: 'over', volume: 0.5 })]),
    rule('More confetti', 'scene', [when('every', { seconds: 1.4 }), when('varCompare', { name: 'winner', op: 'eq', value: 'You' })], [act('burst', { at: 'confetti', color: '#8B6FE8', color2: '#F2B33D', count: 40, speed: 3.5, shape: 'square' })]),
  ];

  p.scenes = [menu, select, match, results];
  p.start = menu.id;
  return p;
}
