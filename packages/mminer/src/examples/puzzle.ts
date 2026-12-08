/**
 * Colour Match: a 2D tap puzzle. Nine tiles, four colours; a tap moves a tile to the next colour.
 * Make them all the same in as few taps as you can.
 *
 * The tiles share one AI-style behaviour ("Cycle colour on tap"); a hidden Judge runs a second
 * one ("Check the board") that counts matching tiles and declares the win through a variable, so
 * a plain rule can take over from there. Tiles are flat boxes: in the flat look a box shows exactly
 * its colour, and me.setColor() changes it.
 */
import { uid } from '../core/ids';
import { defaultPhysics, newBehaviour, newObject, newProject, newScene, newScreen, newScript, newVariable } from '../core/defaults';
import type { Action, Condition, Project, Rule, Scene, SceneObject, Vec3 } from '../core/schema';

const rule = (name: string, group: string, when: Condition[], then: Action[], words?: string): Rule => ({ id: uid('r'), name, on: true, when, then, group, words });
const when = (type: Condition['type'], params: Condition['params'] = {}): Condition => ({ type, params });
const act = (type: Action['type'], params: Action['params'] = {}): Action => ({ type, params });

/** The four tile colours, in cycle order. Index 0..3 is what the tile_T* variables hold. */
export const TILE_COLOURS = ['#F2B33D', '#8B6FE8', '#58A77D', '#4C8DFF'];
/** The opening board, as colour indexes for T1..T9 (left to right, top to bottom). */
export const START_BOARD = [0, 1, 2, 1, 3, 0, 2, 0, 3];
const BACKDROP = '#1B1530';

export const CYCLE_COLOUR_WORDS = 'When I tap a tile it changes to the next of the four colours, the game remembers which colour it has, and every tap counts.';

export const CYCLE_COLOUR_SOURCE = `const PALETTE = ["#F2B33D", "#8B6FE8", "#58A77D", "#4C8DFF"];

behaviour("Cycle colour on tap", {
  settings: { colours: 4 },
  start(me, game) {
    // The board lives in variables named after the tiles (tile_T1 ... tile_T9).
    this.i = game.get("tile_" + me.name) ?? 0;
    me.setColor(PALETTE[this.i % PALETTE.length]);
  },
  update(me, game) {
    // In a game feed the board is dealt again without a new scene: follow the variable.
    if (!game.feed || !game.feed.mode) return;
    const v = game.get("tile_" + me.name) ?? 0;
    if (v !== this.i) { this.i = v; me.setColor(PALETTE[v % PALETTE.length]); }
  },
  on: {
    tap(me, game) {
      // The feed's preview plays itself: a tap on the card is the feed's Play.
      if (game.feed && game.feed.mode === "preview") return;
      const count = Math.max(2, Math.min(this.colours, PALETTE.length));
      this.i = (this.i + 1) % count;
      game.set("tile_" + me.name, this.i);
      me.setColor(PALETTE[this.i]);
      game.sound("pop", 0.4);
      game.add("taps", 1);
    },
  },
});
`;

/** Seconds in a game feed's round (a run is as many boards as you can solve in that time). */
export const FEED_ROUND = 60;

export const CHECK_BOARD_WORDS = 'Keep counting how many tiles have the same colour as the first one. When all nine match, the puzzle is won: remember the best number of taps and scramble the board for next time.';

export const CHECK_BOARD_SOURCE = `// In a game feed a run is a round against the clock: every board solved scores (more for fewer taps)
// and a new one is dealt at once; the preview's board solves itself.
function fewestTaps(game, tiles, colours) {
  let best = Infinity;
  for (let c = 0; c < colours; c++) {
    let n = 0;
    for (let i = 1; i <= tiles; i++) n += (c - game.get("tile_T" + i) + colours) % colours;
    best = Math.min(best, n);
  }
  return best;
}
function deal(game, tiles, colours) {
  let differ = false;
  for (let i = 1; i <= tiles; i++) {
    const c = Math.floor(game.random(0, colours));
    if (i > 1 && c !== game.get("tile_T1")) differ = true;
    game.set("tile_T" + i, c);
  }
  if (!differ) game.set("tile_T" + tiles, (game.get("tile_T1") + 1) % colours);
}
function feedRound(st, game, dt) {
  const mode = game.feed.mode;
  if (st.done) return;
  if (mode === "play") {
    st.left -= dt;
    const shown = Math.max(0, Math.ceil(st.left));
    if (shown !== game.get("timeLeft")) game.set("timeLeft", shown);
    if (st.left <= 0) { st.done = true; game.sound("whistle", 0.6); game.feed.over(game.get("score")); return; }
  }
  if (st.pause > 0) {
    st.pause -= dt;
    if (st.pause <= 0) { deal(game, st.tiles, st.colours); st.par = fewestTaps(game, st.tiles, st.colours); game.set("taps", 0); }
    return;
  }
  if (mode === "preview") {
    // The bot: aim for the colour that needs the fewest taps, and tap a tile that is not there yet.
    st.botWait -= dt;
    if (st.botWait <= 0) {
      st.botWait = 0.3 + game.random(0, 0.25);
      let target = 0, need = Infinity;
      for (let c = 0; c < st.colours; c++) {
        let n = 0;
        for (let i = 1; i <= st.tiles; i++) n += (c - game.get("tile_T" + i) + st.colours) % st.colours;
        if (n < need) { need = n; target = c; }
      }
      for (let i = 1; i <= st.tiles; i++) {
        const v = game.get("tile_T" + i);
        if (v === target) continue;
        game.set("tile_T" + i, (v + 1) % st.colours);
        game.add("taps", 1);
        game.sound("pop", 0.4);
        break;
      }
    }
  }
  const first = game.get("tile_T1");
  let same = 0;
  for (let i = 1; i <= st.tiles; i++) if (game.get("tile_T" + i) === first) same++;
  game.set("matched", same);
  if (same < st.tiles) return;
  const points = Math.max(2, 10 - Math.max(0, game.get("taps") - st.par));
  if (mode === "play") game.add("score", points);
  game.set("boards", (game.get("boards") || 0) + 1);
  game.sound("cheer", 0.6);
  game.popText(points >= 10 ? "Perfect! +" + points : "+" + points, [0, 2.1, 0.5], { color: "#FFFFFF", size: 0.7 });
  st.pause = 0.8;
}

behaviour("Check the board", {
  settings: { tiles: 9, colours: 4 },
  start(me, game) {
    game.set("won", 0);
    game.set("matched", 0);
    this.left = ${FEED_ROUND}; this.pause = 0; this.done = false; this.botWait = 0.8;
    if (game.feed && game.feed.mode) { this.par = fewestTaps(game, this.tiles, this.colours); game.set("timeLeft", ${FEED_ROUND}); }
  },
  update(me, game, dt) {
    if (game.feed && game.feed.mode) { feedRound(this, game, dt); return; }
    if (game.get("won") === 1) return;
    const first = game.get("tile_T1");
    let same = 0;
    for (let i = 1; i <= this.tiles; i++) {
      if (game.get("tile_T" + i) === first) same++;
    }
    game.set("matched", same);
    if (same < this.tiles) return;

    // Solved. Keep the best tap count, then deal a fresh board for the next round.
    const taps = game.get("taps");
    if (taps < game.get("bestTaps")) game.set("bestTaps", taps);
    let differ = false;
    for (let i = 1; i <= this.tiles; i++) {
      const c = Math.floor(game.random(0, this.colours));
      if (i > 1 && c !== game.get("tile_T1")) differ = true;
      game.set("tile_T" + i, c);
    }
    if (!differ) game.set("tile_T" + this.tiles, (game.get("tile_T1") + 1) % this.colours);
    game.log("All " + this.tiles + " tiles match in " + taps + " taps");
    game.set("won", 1);
  },
});
`;

function tile(name: string, pos: Vec3, color: string, size = 0.9): SceneObject {
  const o = newObject('primitive', name, pos);
  o.scale = [size, size, 0.2];
  o.render = { primitive: 'box', material: { color }, castShadows: false, receiveShadows: false };
  o.physics = { ...defaultPhysics('none', 'box'), lockZ: true, lockRotation: true };
  o.tags = ['tile'];
  return o;
}

/** A flat, dark 2D scene with an orthographic camera looking at the origin. */
function boardScene(name: string, orthoHeight = 3.6): Scene {
  const scene = newScene(name, '2d');
  scene.objects = [];
  scene.look = 'flat';
  scene.lookOverrides = { sky: BACKDROP, horizon: BACKDROP };
  scene.gravity = 9.81;
  scene.floorY = null;
  const cam = newObject('camera', 'Camera', [0, 0, 10]);
  cam.position = [0, 0, 10];   // newObject('camera') resets the position; set it after
  cam.rotation = [0, 0, 0];
  cam.camera = { fov: 50, ortho: true, orthoHeight, near: 0.1, far: 100, clearColor: BACKDROP, main: true };
  cam.about = 'A flat front view of the board.';
  const light = newObject('light', 'Sun light', [0, 10, 0]);
  light.light = { type: 'directional', color: '#FFFFFF', intensity: 1, shadows: false };
  light.rotation = [-60, 20, 0];
  scene.objects.push(cam, light);
  return scene;
}

export function puzzleProject(): Project {
  const p = newProject('Colour Match', '2d');
  p.settings.ui = { theme: 'candy', primary: '#8B6FE8' }; // Candy HUD in the purple of a tile.
  p.example = 'puzzle';
  p.scenes = [];
  p.variables = [
    ...START_BOARD.map((c, i) => newVariable(`tile_T${i + 1}`, c)),
    newVariable('taps', 0),
    newVariable('matched', 0),
    newVariable('won', 0),
    newVariable('bestTaps', 999, true),
    // A game feed's round: the points, the boards solved and the seconds left.
    newVariable('score', 0),
    newVariable('boards', 0),
    newVariable('timeLeft', FEED_ROUND),
  ];

  // ---- scripts ----
  const cycle = newScript('Cycle colour on tap', 'ai', CYCLE_COLOUR_SOURCE);
  cycle.words = CYCLE_COLOUR_WORDS;
  cycle.steps = [
    'When the scene starts, read this tile\'s colour number from the variable named after it (tile_T1 for T1) and paint the tile.',
    'When the player taps the tile, move to the next colour of the four and wrap around after the last.',
    'In a game feed, follow the tile variable every frame (the board is dealt again in place), and leave the preview to its bot.',
    'Write the new colour number back to the variable, paint the tile, play "pop" and add 1 to taps.',
  ];
  cycle.settings = [{ key: 'colours', label: 'Colours in the cycle', value: 4, min: 2, max: 4, step: 1 }];
  cycle.notes = ['The colours are amber, purple, green and blue, in that order.'];

  const check = newScript('Check the board', 'ai', CHECK_BOARD_SOURCE);
  check.words = CHECK_BOARD_WORDS;
  check.steps = [
    'When the scene starts, set won to 0 and matched to 0.',
    'Every frame, count the tiles whose variable equals tile_T1 and store the count in matched.',
    'When all nine match: if taps is lower than bestTaps, store it; deal a new random board into the tile variables; set won to 1.',
    'A rule watches won and goes to the Results scene.',
    'In a game feed: a one-minute round. Each solved board scores 10 minus the taps over the fewest possible (at least 2) and a new board comes at once; at the end the run is over. The preview taps its own way to a solved board.',
  ];
  check.settings = [
    { key: 'tiles', label: 'Tiles', value: 9, min: 2, max: 9, step: 1 },
    { key: 'colours', label: 'Colours', value: 4, min: 2, max: 4, step: 1 },
  ];
  p.scripts = [cycle, check];

  // ---- screens ----
  const hud = newScreen('Puzzle HUD', 'hud');
  hud.elements = [
    { id: uid('e'), type: 'text', text: 'Taps {taps}', anchor: 'top', align: 'left', size: 'normal' },
    { id: uid('e'), type: 'text', text: 'Matched {matched}/9', anchor: 'top', align: 'right', size: 'normal' },
    { id: uid('e'), type: 'text', text: '⏱ {timeLeft}', anchor: 'top', size: 'big', showWhen: { name: 'feedMode', op: 'eq', value: 'play' } },
    { id: uid('e'), type: 'text', text: 'Tap a tile to change its colour', anchor: 'bottom', size: 'small' },
  ];
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    { id: uid('e'), type: 'text', text: 'Colour Match', anchor: 'top', size: 'huge' },
    { id: uid('e'), type: 'text', text: 'Tap tiles until they all match. Fewer taps is better.', anchor: 'top', size: 'small' },
    { id: uid('e'), type: 'button', text: 'Play', anchor: 'bottom', actions: [act('goToScene', { scene: 'Puzzle' })] },
    { id: uid('e'), type: 'text', text: 'Best {bestTaps} taps', anchor: 'bottom', size: 'small' },
  ];
  const resultsScreen = newScreen('Results screen', 'hud');
  resultsScreen.elements = [
    { id: uid('e'), type: 'text', text: 'Solved in {taps} taps', anchor: 'top', size: 'huge' },
    { id: uid('e'), type: 'text', text: 'Best {bestTaps}', anchor: 'top', size: 'big' },
    { id: uid('e'), type: 'button', text: 'Play again', anchor: 'bottom', actions: [act('goToScene', { scene: 'Puzzle' })] },
    { id: uid('e'), type: 'button', text: 'Menu', anchor: 'bottom', style: 'ghost', actions: [act('goToScene', { scene: 'Main menu' })] },
  ];
  p.screens = [hud, menuScreen, resultsScreen];

  // ---- the puzzle ----
  const puzzle = boardScene('Puzzle');
  puzzle.about = 'A 3 x 3 board of coloured tiles named T1 (top left) to T9 (bottom right). Each tile keeps its colour number in a variable named tile_<name>.';
  puzzle.hud = [hud.id];

  const judge = newObject('primitive', 'Judge', [0, -3.2, 0]);
  judge.scale = [0.3, 0.3, 0.3];
  judge.visible = false;
  judge.render = { primitive: 'box', material: { color: '#5A6070' }, castShadows: false, receiveShadows: false };
  judge.physics = defaultPhysics('none', 'box');
  judge.about = 'Hidden. Runs the behaviour that checks whether the board is solved.';
  judge.behaviours = [newBehaviour('script', check.id, check.name, { tiles: 9, colours: 4 })];

  const tiles: SceneObject[] = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < 3; col++) {
      const n = row * 3 + col + 1;
      const t = tile(`T${n}`, [col - 1, 1 - row, 0], TILE_COLOURS[START_BOARD[n - 1]]);
      t.about = `Tile ${n}: row ${row + 1}, column ${col + 1}.`;
      t.behaviours = [newBehaviour('script', cycle.id, cycle.name, { colours: 4 })];
      tiles.push(t);
    }
  }
  const frame = newObject('primitive', 'Board', [0, 0, -0.3]);
  frame.scale = [3.3, 3.3, 0.2];
  frame.render = { primitive: 'box', material: { color: '#2A2340' }, castShadows: false, receiveShadows: false };
  frame.physics = defaultPhysics('none', 'box');
  frame.about = 'The dark board behind the tiles. Decoration.';

  puzzle.objects.push(judge, frame, ...tiles);

  puzzle.rules = [
    rule('New board', 'board', [when('sceneStart')], [act('setVar', { name: 'taps', value: 0 }), act('setVar', { name: 'matched', value: 0 }), act('setVar', { name: 'won', value: 0 }), act('playSound', { preset: 'click', volume: 0.5 })]),
    rule('Tap a tile', 'tiles', [when('tap', { target: 'tag:tile' })], [act('vibrate', { ms: 10 })], 'A small buzz when a tile is tapped; the tile itself changes colour.'),
    rule('Solved', 'board', [when('varCompare', { name: 'won', op: 'eq', value: 1 })], [act('playSound', { preset: 'cheer', volume: 0.8 }), act('save'), act('goToScene', { scene: 'Results' })], 'When won becomes 1, cheer, save the best and show the results.'),
  ];

  // ---- menu and results ----
  const menu = boardScene('Main menu');
  menu.about = 'The title screen: four tiles turning slowly.';
  const ring: SceneObject[] = TILE_COLOURS.map((c, i) => {
    const angle = (i / 4) * Math.PI * 2;
    const t = tile(`Tile ${i + 1}`, [Math.cos(angle) * 1.1, Math.sin(angle) * 1.1 - 0.2, 0], c, 0.8);
    t.tags = [];
    t.about = 'Decoration on the title screen.';
    t.behaviours = [
      newBehaviour('builtin', 'spin', 'Spin', { speed: 40 * (i % 2 ? -1 : 1), axis: 'z' }),
      newBehaviour('builtin', 'bob', 'Hover', { height: 0.1, speed: 0.6 + i * 0.15 }),
    ];
    return t;
  });
  menu.objects.push(...ring);
  menu.hud = [menuScreen.id];

  const results = boardScene('Results');
  results.about = 'The end of a round: taps used, best so far, play again.';
  const big = tile('Tile', [0, -0.2, 0], TILE_COLOURS[0], 1.6);
  big.tags = [];
  big.about = 'One big tile turning. Decoration.';
  big.behaviours = [newBehaviour('builtin', 'spin', 'Spin', { speed: 60, axis: 'z' })];
  results.objects.push(big);
  results.hud = [resultsScreen.id];

  p.scenes = [menu, puzzle, results];
  p.start = menu.id;
  return p;
}
