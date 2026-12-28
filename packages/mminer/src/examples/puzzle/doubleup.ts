/**
 * Double Up: the sliding number puzzle on a 4×4 board in portrait. Swipe (or press the arrow keys):
 * every tile slides as far as it can, two equal tiles that bump merge into their sum, and a new 2
 * (sometimes a 4) drops in. Make the 2048 tile to win (then keep going for a bigger one); the game
 * ends when the board is full and nothing can merge. One undo per game, the best score and the
 * biggest tile are saved, and the game-over card gives a medal for the biggest tile.
 *
 * Built like the other examples: hidden templates (a bevelled tile and its number) that one
 * developer script ("Double up") spawns and slides; HUD, pause, the 2048 card and game over are
 * screens; the undo button calls the script; saving the best score is a rule.
 */
import { newBehaviour, newObject, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, SceneObject } from '../../core/schema';
import { act, el, flatScene, quad, rule, when, words, type ScreenColors } from '../arcadekit';
import { RNG_JS, blockTileArt, endlessPause, endlessResults, saveBestRule, titleScreen } from './kit';

/** Distance between tile centres, tile size and the board's centre height (metres). */
export const PITCH = 1.62;
export const TILE = 1.46;
export const BOARD_Y = -0.55;
/** The score and best boxes, and the line that names the goal, under the board. */
export const BOX_Y = -5.72, GOAL_Y = -6.85;
/** How long a slide takes; the next swipe waits for it. */
export const SLIDE_TIME = 0.1;
/** A run in a game feed is a round against the clock (a whole game runs far longer than a feed run). */
export const FEED_SECONDS = 120;

export const DOUBLE_UP_SOURCE = `// Double up: slide every tile one way; two equal tiles that meet merge into their sum, then a new
// 2 (or now and then a 4) drops into an empty cell. The board is 16 numbers (0 = empty), row by row
// from the top left. The rules are pure functions (slide, canMove) the tests and the bot share.
const N = 4, P = ${PITCH}, S = ${TILE}, BY = ${BOARD_Y}, SLIDE = ${SLIDE_TIME}, FEED_SECONDS = ${FEED_SECONDS};
const COLORS = { 2: "#9EC5FF", 4: "#7FE0D0", 8: "#F2994A", 16: "#F47B4B", 32: "#EE5A5A", 64: "#E23D3D", 128: "#F5C842", 256: "#F0B528", 512: "#4FCF95", 1024: "#36B7DA", 2048: "#A46BFF" };
const DARK_TEXT = { 2: true, 4: true, 128: true, 256: true };
const DIRS = { left: [0, -1], right: [0, 1], up: [-1, 0], down: [1, 0] };
${RNG_JS}
function colorOf(v) { return COLORS[v] || "#FF4FA3"; }
function X(c) { return (c - 1.5) * P; }
function Y(r) { return BY + (1.5 - r) * P; }
function idx(r, c) { return r * N + c; }
// Words ("Double merge!") pop in the strip between the board and the score boxes, never on the numbers.
const POP_Y = BY - 2 * P - 0.98, BOX_Y = ${BOX_Y}, GOAL_Y = ${GOAL_Y};
/**
 * The camera. In a feed the clock stands 64 px lower and the feed's own Skip tab (52 by 60 px) sits on the right edge
 * with its middle at 62% of the height: the board goes under the clock, and its cells and the boxes stay clear of the tab.
 */
function frame(game) {
  const s = game.screen, w = s && s.width > 0 ? s.width : 390, h = s && s.height > 0 ? s.height : 844, feed = !!game.feed.mode;
  const half = 1.5 * P + S / 2, top = BY + 2 * P + 0.23, bottom = GOAL_Y - 0.25, over = feed ? 114 : 58, under = 94, tab = h * 0.62 - 30;
  const beside = feed ? (w / 2 - 52) / half : 999, above = (tab - over) / (top - BY + half);
  const px = Math.max(8, Math.min(w / 7.2, (h - over - under) / (top - bottom), Math.max(beside, above)));
  let y = (h - over - under - (top - bottom) * px) * 0.25, low = 0;
  if (px > beside) {
    y = Math.max(0, Math.min(y, tab - over - (top - BY + half) * px));
    low = Math.max(0, (tab + 68 - over - y) / px - (top - BOX_Y - 0.73));   // the boxes start under the tab
  }
  for (const [n, at] of [["Score panel", BOX_Y], ["Best panel", BOX_Y], ["Goal line", GOAL_Y]]) { const a = game.find(n); if (a) a.setPosition(a.x, at - low, a.z); }
  game.fitWidth(w / px);
  if (game.camera) game.camera.setPosition(0, top + (over + y - h / 2) / px, 10);
}

/** The cells of line i in the order tiles travel through them: the first one is the wall they slide to. */
function lineCells(dir, i) {
  const out = [];
  for (let k = 0; k < N; k++) {
    if (dir === "left") out.push([i, k]);
    else if (dir === "right") out.push([i, N - 1 - k]);
    else if (dir === "up") out.push([k, i]);
    else out.push([N - 1 - k, i]);
  }
  return out;
}

/** Slides a board one way: the new board, the points made, whether anything moved and every tile's trip. */
function slide(grid, dir) {
  const out = grid.slice();
  let gained = 0, moved = false, merges = 0;
  const moves = [];
  for (let i = 0; i < N; i++) {
    const cells = lineCells(dir, i);
    const res = [0, 0, 0, 0], merged = [false, false, false, false];
    let last = -1;
    for (let k = 0; k < N; k++) {
      const [r, c] = cells[k];
      const v = grid[idx(r, c)];
      if (!v) continue;
      if (last >= 0 && res[last] === v && !merged[last]) {
        res[last] = v * 2; merged[last] = true; gained += v * 2; merges++; moved = true;
        moves.push({ from: [r, c], to: cells[last], merge: true, value: v * 2 });
      } else {
        last++;
        res[last] = v;
        if (last !== k) moved = true;
        moves.push({ from: [r, c], to: cells[last], merge: false, value: v });
      }
    }
    for (let k = 0; k < N; k++) out[idx(cells[k][0], cells[k][1])] = res[k];
  }
  return { grid: out, gained, moved, merges, moves };
}

function canMove(grid) {
  for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) {
    const v = grid[idx(r, c)];
    if (!v) return true;
    if (c < N - 1 && grid[idx(r, c + 1)] === v) return true;
    if (r < N - 1 && grid[idx(r + 1, c)] === v) return true;
  }
  return false;
}

function maxOf(grid) { return grid.reduce((m, v) => Math.max(m, v), 0); }

// ---------- drawing ----------

function textScale(v) { const d = String(v).length; return d <= 2 ? 1 : d === 3 ? 0.82 : d === 4 ? 0.66 : 0.54; }

function spawnTile(st, game, i, v, how) {
  const r = Math.floor(i / N), c = i % N;
  const a = game.spawn("Tile", [X(c), Y(r), 0]);
  const t = game.spawn("Tile number", [X(c), Y(r) - 0.02, 0.05]);
  if (a) a.setColor(colorOf(v));
  if (t) { t.setText(String(v)); t.setColor(DARK_TEXT[v] ? "#1B1830" : "#FFFFFF"); }
  const k = textScale(v);
  if (how === "new") {
    if (a) { a.setScale(0.1, 0.1, 1); game.tween(a, { scale: [1, 1, 1] }, 0.16, { ease: "back" }); }
    if (t) { t.setScale(0.1 * k, 0.1 * k, 1); game.tween(t, { scale: [k, k, 1] }, 0.16, { ease: "back" }); }
  } else if (how === "merge") {
    if (a) { a.setScale(1.22, 1.22, 1); game.tween(a, { scale: [1, 1, 1] }, 0.2, { ease: "back" }); }
    if (t) { t.setScale(1.22 * k, 1.22 * k, 1); game.tween(t, { scale: [k, k, 1] }, 0.2, { ease: "back" }); }
  } else if (t) t.setScale(k, k, 1);
  st.tiles[i] = { a, t, v };
}

function clearTile(tile) { if (!tile) return; if (tile.a) tile.a.destroy(); if (tile.t) tile.t.destroy(); }

function redrawAll(st, game) {
  for (const t of st.tiles) clearTile(t);
  st.tiles = new Array(N * N).fill(null);
  st.grid.forEach((v, i) => { if (v) spawnTile(st, game, i, v, "new"); });
}

function addRandom(st, game) {
  const empty = [];
  st.grid.forEach((v, i) => { if (!v) empty.push(i); });
  if (!empty.length) return -1;
  const i = empty[Math.floor(st.rng() * empty.length)];
  const v = st.rng() < 0.1 ? 4 : 2;
  st.grid[i] = v;
  if (game) spawnTile(st, game, i, v, "new");
  return i;
}

function setVars(st, game) {
  game.set("score", st.score);
  game.set("maxTile", maxOf(st.grid));
  game.set("moves", st.moves);
  game.set("undoLeft", st.undoLeft);
}

// ---------- a move ----------

function move(st, game, dir) {
  if (st.over) return false;
  if (game.time < st.busyUntil) { st.queued = dir; return false; }
  const res = slide(st.grid, dir);
  if (!res.moved) {
    // Nothing can go that way: the tiles lean a little and come back.
    const d = DIRS[dir];
    for (const t of st.tiles) if (t && t.a) { const p = t.a.position; game.tween(t.a, { position: [p[0] + d[1] * 0.08, p[1] - d[0] * 0.08, p[2]] }, 0.05, { then: () => game.tween(t.a, { position: p }, 0.1, { ease: "out" }) }); }
    game.sound("click", 0.2);
    return false;
  }
  st.undo = { grid: st.grid.slice(), score: st.score, moves: st.moves };
  const old = st.tiles;
  st.tiles = new Array(N * N).fill(null);
  const mergedAt = [], dead = [];
  // Moves come line by line in travel order, so a merge always finds its partner already in place.
  for (const m of res.moves) {
    const from = idx(m.from[0], m.from[1]), to = idx(m.to[0], m.to[1]);
    const tile = old[from];
    if (!tile) continue;
    const pos = [X(m.to[1]), Y(m.to[0]), 0];
    if (tile.a) game.tween(tile.a, { position: pos }, SLIDE, { ease: "out" });
    if (tile.t) game.tween(tile.t, { position: [pos[0], pos[1] - 0.02, 0.05] }, SLIDE, { ease: "out" });
    if (m.merge) {
      // Both tiles go; a new one pops in their place once they meet.
      dead.push(tile);
      if (st.tiles[to]) dead.push(st.tiles[to]);
      st.tiles[to] = null;
      mergedAt.push({ i: to, v: m.value });
    } else st.tiles[to] = tile;
  }
  st.grid = res.grid;
  st.score += res.gained;
  st.moves++;
  st.busyUntil = game.time + SLIDE + 0.02;
  game.wait(SLIDE, () => {
    for (const t of dead) clearTile(t);
    for (const m of mergedAt) {
      spawnTile(st, game, m.i, m.v, "merge");
      const r = Math.floor(m.i / N), c = m.i % N, at = [X(c), Y(r), 0.3];
      game.burst(at, { color: colorOf(m.v), color2: "#FFFFFF", count: m.v >= 128 ? 26 : 12, speed: m.v >= 128 ? 4 : 2.5, shape: m.v >= 128 ? "star" : "square", size: 0.12 });
      if (m.v >= 64) game.popText("+" + m.v, [at[0], at[1] + 0.5, 0.6], { color: "#FFFFFF", size: 0.42 });
    }
    addRandom(st, game);
    afterMove(st, game);
  });
  if (res.merges) {
    const top = Math.max(...mergedAt.map((m) => m.v));
    game.sound(res.merges >= 2 ? "combo" : top >= 128 ? "coin" : "pop", res.merges >= 2 ? 0.7 : 0.5);
    st.streak++;
    if (res.merges >= 2) game.popText(res.merges >= 3 ? "Triple merge!" : "Double merge!", [0, POP_Y, 0.6], { color: "#FFD86B", size: 0.62, rise: 0.35 });
    else if (st.streak > 0 && st.streak % 6 === 0) game.popText("Streak " + st.streak + "!", [0, POP_Y, 0.6], { color: "#9FE8C4", size: 0.6, rise: 0.35 });
    game.vibrate(res.merges >= 2 ? 25 : 10);
  } else { st.streak = 0; game.sound("whoosh", 0.18); }
  setVars(st, game);
  return true;
}

function afterMove(st, game) {
  const top = maxOf(st.grid);
  setVars(st, game);
  if (top > st.maxSeen) {
    st.maxSeen = top;
    if (top >= 128) {
      game.popText(top + "!", [0, POP_Y, 0.6], { color: colorOf(top), size: 0.9, life: 1.2, rise: 0.25 });
      game.flash(colorOf(top), 0.15); game.shake(0.12, 0.2);
      game.postPulse({ bloom: 0.9 }, 0.5);
    }
    if (top > Number(game.get("bestTile") || 0)) game.set("bestTile", top);
  }
  if (top >= 2048 && !st.won) {
    st.won = true;
    game.set("reached2048", true);
    game.sound("cheer", 0.9);
    for (let k = 0; k < 6; k++) game.wait(k * 0.12, () => game.burst([game.random(-3, 3), game.random(-3, 4), 0.6], { color: game.pick(["#A46BFF", "#F5C842", "#4FCF95", "#36B7DA"]), color2: "#FFFFFF", count: 30, speed: 5, shape: "star" }));
    // The card stops the game: not in a game feed, where the run goes on against the clock.
    if (!game.feed.mode) game.wait(0.6, () => game.showScreen("You made it"));
  }
  if (st.score > Number(game.get("bestScore") || 0)) { game.set("bestScore", st.score); st.newBest = true; }
  if (!canMove(st.grid)) gameOver(st, game);
}

function medal(top) {
  if (top >= 2048) return "🏆 Crown tile";
  if (top >= 1024) return "🥇 Gold medal";
  if (top >= 512) return "🥈 Silver medal";
  if (top >= 256) return "🥉 Bronze medal";
  return "Reach 256 for a medal";
}

function gameOver(st, game) {
  if (st.over) return;
  st.over = true;
  const top = maxOf(st.grid);
  game.set("newBest", !!st.newBest);
  game.set("resultTitle", st.won ? "What a run!" : "No more moves");
  game.set("resultMedal", medal(top));
  game.set("resultLine", "Biggest tile " + top + " · " + st.moves + " moves");
  game.sound("over", 0.7);
  game.shake(0.2, 0.35);
  if (game.setPost) game.setPost({ saturation: 0.45 });
  let k = 0;
  for (const t of st.tiles) if (t && t.a) { const a = t.a; game.wait(0.03 * k++, () => a.setOpacity(0.55)); }
  game.wait(1.2, () => game.showScreen("Results"));
}

// ---------- in a game feed ----------

/** The round's clock ran out: the score so far is the run's (the feed takes the Results screen). */
function timeUp(st, game) {
  if (st.over) return;
  st.over = true;
  const top = maxOf(st.grid);
  game.set("newBest", false);
  game.set("resultTitle", "Time!");
  game.set("resultMedal", medal(top));
  game.set("resultLine", "Biggest tile " + top + " · " + st.moves + " moves");
  game.sound("over", 0.7);
  game.wait(0.8, () => game.showScreen("Results"));
}
/** A tap in a feed slides towards the side of the board it lands on (up and down swipes are the feed's). */
function tapDir(w) {
  const dx = w[0], dy = w[1] - BY;
  return Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "up" : "down");
}
/** The feed's preview card plays itself: the slide that leaves the most room and merges the most, rarely up. */
function demoStep(st, game, dt) {
  if (st.over || game.time < st.busyUntil) return;
  st.botWait -= dt;
  if (st.botWait > 0) return;
  st.botWait = 0.3 + Math.random() * 0.2;
  let best = null, bestScore = -Infinity;
  for (const dir of ["down", "left", "right", "up"]) {
    const res = slide(st.grid, dir);
    if (!res.moved) continue;
    const empty = res.grid.filter((v) => !v).length;
    const corner = res.grid[idx(N - 1, 0)] === maxOf(res.grid) ? 3 : 0;
    const score = empty + res.merges * 1.5 + corner + (dir === "up" ? -6 : 0) + Math.random() * 1.5;
    if (score > bestScore) { bestScore = score; best = dir; }
  }
  if (best) move(st, game, best);
}

behaviour("Double up", {
  settings: { seed: 0 },
  start(me, game) {
    const st = this;
    st.rng = makeRng(st.seed);
    st.grid = new Array(N * N).fill(0);
    st.tiles = new Array(N * N).fill(null);
    st.score = 0; st.moves = 0; st.undo = null; st.undoLeft = 1; st.busyUntil = 0; st.queued = null;
    st.over = false; st.won = false; st.newBest = false; st.streak = 0; st.maxSeen = 2; st.down = null; st.fired = false;
    game.set("newBest", false); game.set("reached2048", false);
    // A game feed's run: a round against the clock, taps on a side of the board slide that way.
    st.clock = FEED_SECONDS; st.botWait = 0.6;
    if (game.feed.mode === "play") { game.set("timeLeft", FEED_SECONDS); game.set("tip", "Swipe sideways or tap a side of the board"); }
    frame(game);
    // Two tiles to start.
    game.wait(0.25, () => { addRandom(st, game); addRandom(st, game); setVars(st, game); game.sound("pop", 0.4); });
    setVars(st, game);
    me.undo = () => {
      if (st.over) return;
      if (!st.undo || st.undoLeft <= 0) {
        game.popText(st.undoLeft <= 0 ? "No undo left" : "Nothing to undo", [0, POP_Y, 0.6], { color: "#FFFFFF", size: 0.55, rise: 0.35 });
        game.sound("fail", 0.4);
        return;
      }
      st.grid = st.undo.grid; st.score = st.undo.score; st.moves = st.undo.moves; st.undo = null; st.undoLeft--;
      redrawAll(st, game); setVars(st, game);
      game.sound("whoosh", 0.6);
      game.popText("Undone", [0, POP_Y, 0.6], { color: "#9FC3FF", size: 0.6, rise: 0.35 });
    };
    // Hooks for the tests and the bot: the pure rules.
    st.core = { slide, canMove, maxOf, move: (dir) => move(st, game, dir) };
  },
  update(me, game, dt) {
    const st = this;
    if (game.feed.mode === "play" && !st.over) {
      st.clock -= dt;
      const shown = Math.max(0, Math.ceil(st.clock));
      if (shown !== game.get("timeLeft")) { game.set("timeLeft", shown); if (shown <= 5 && shown > 0) game.sound("click", 0.5); }
      if (st.clock <= 0) timeUp(st, game);
    }
    if (game.feed.mode === "preview") demoStep(st, game, dt);
    if (st.queued && game.time >= st.busyUntil) { const d = st.queued; st.queued = null; move(st, game, d); }
  },
  on: {
    pointerDown(me, game, p) { if (game.feed.mode === "preview") return; this.down = p && p.world ? p.world : null; this.fired = false; },
    pointerMove(me, game, p) {
      const st = this;
      if (!st.down || st.fired || !p || !p.world) return;
      const dx = p.world[0] - st.down[0], dy = p.world[1] - st.down[1];
      if (Math.hypot(dx, dy) < 0.5) return;
      st.fired = true;
      move(st, game, Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "up" : "down"));
    },
    pointerUp(me, game, p) {
      const st = this, down = st.down;
      st.down = null;
      // In a feed a tap slides towards its side of the board; a release the feed took (a vertical swipe) does nothing.
      if (game.feed.mode !== "play" || !down || st.fired || !p || p.cancelled || !p.world) return;
      if (Math.hypot(p.world[0] - down[0], p.world[1] - down[1]) < 0.4) move(st, game, tapDir(down));
    },
    keyDown(me, game, key) {
      const k = String(key);
      const dir = k === "ArrowLeft" || k === "a" ? "left" : k === "ArrowRight" || k === "d" ? "right" : k === "ArrowUp" || k === "w" ? "up" : k === "ArrowDown" || k === "s" ? "down" : "";
      if (dir) move(this, game, dir);
    },
  },
});
`;

// ---------- the project ----------

const C = { bg: '#1B1830', board: '#2B2747', cell: '#433D6E', frame: '#4A4475', gold: '#F5C842', text: '#FFFFFF' };
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#9FC3FF', dim: '#C9C3E6', panel: 'rgba(22,19,40,0.9)', gold: C.gold };
export const DOUBLE_UP_POST: PostSettings = { enabled: true, bloom: 0.35, bloomThreshold: 0.7, vignette: 0.35, saturation: 1.1, contrast: 1, brightness: 1.0, fringing: 0, sharpen: 0.15 };
const ORTHO = 8.2;

function template(o: SceneObject): SceneObject { o.visible = false; o.position = [40, 40, 0]; return o; }

export function doubleUpProject(): Project {
  const p = newProject('Double Up', '2d');
  p.example = 'doubleup';
  p.settings.ui = { theme: 'clean', primary: '#F5C842', accent: '#9FC3FF', text: '#FFFFFF', panel: 'rgba(30,26,54,0.92)', radius: 14 };
  const tileArt = blockTileArt();
  p.assets = [tileArt];
  p.variables = [
    newVariable('score', 0), newVariable('bestScore', 0, true), newVariable('bestTile', 0, true), newVariable('maxTile', 0),
    newVariable('moves', 0), newVariable('undoLeft', 1), newVariable('reached2048', false), newVariable('newBest', false),
    newVariable('resultTitle', ''), newVariable('resultMedal', ''), newVariable('resultLine', ''),
    // A game feed's round: the seconds left, and the how-to line (a feed says tap instead of swipe up and down).
    newVariable('timeLeft', FEED_SECONDS), newVariable('tip', 'Swipe to slide · equal tiles merge'),
  ];

  const script = newScript('Double up', 'developer', DOUBLE_UP_SOURCE);
  script.steps = [
    'Start with two tiles on an empty 4×4 board.',
    'A swipe (or an arrow key) slides every tile that way as far as it goes; two equal tiles that meet merge into their sum and score it.',
    'After every move that changed the board, a 2 (one time in ten a 4) drops into an empty cell.',
    'Reach the 2048 tile to win, then keep going. When the board is full and no neighbours match, the game is over.',
    'Undo takes back the last move, once per game. The best score and the biggest tile are saved.',
  ];
  script.settings = [{ key: 'seed', label: 'Deal (0 = a new one each game)', value: 0, min: 0, max: 9999, step: 1 }];
  p.scripts = [script];

  // ---- screens ----
  const hud = newScreen('Board HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: 'DOUBLE UP', anchor: 'top', align: 'left', size: 'normal', color: C.gold }),
    el({ type: 'text', text: '⏱ {timeLeft}', anchor: 'top', align: 'center', size: 'big', color: '#FFFFFF', showWhen: { name: 'feedMode', op: 'eq', value: 'play' } }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'button', text: '↶ Undo ×{undoLeft}', anchor: 'bottom', align: 'center', style: 'ghost', actions: [act('callScript', { target: 'Board', method: 'undo' })] }),
    el({ type: 'text', text: '{tip}', anchor: 'bottom', size: 'small', color: COLORS.dim, showWhen: { name: 'moves', op: 'lt', value: 4 } }),
  ];
  const pause = endlessPause(COLORS, [el({ type: 'text', text: 'Score {score} · biggest tile {maxTile}', anchor: 'center', color: COLORS.accent })]);
  const results = endlessResults(COLORS);
  const won = newScreen('You made it', 'overlay');
  won.pausesGame = true;
  won.background = COLORS.panel;
  won.elements = [
    el({ type: 'text', text: '2048!', anchor: 'center', size: 'huge', color: '#A46BFF' }),
    el({ type: 'text', text: 'You made the big tile', anchor: 'center', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Score {score}', anchor: 'center', size: 'big', color: C.gold }),
    el({ type: 'spacer', anchor: 'center' }),
    el({ type: 'button', text: 'Keep going', anchor: 'center', size: 'big', actions: [act('playSound', { preset: 'select' }), act('hideScreen', { screen: 'You made it' })] }),
    el({ type: 'button', text: 'New game', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'You made it' }), act('restartScene')] }),
  ];
  const title = titleScreen({
    title: ['DOUBLE', 'UP'], titleColors: ['#FFFFFF', C.gold], tagline: 'Slide, merge, make 2048',
    howTo: ['Swipe to slide every tile', 'Two equal tiles merge into one', 'Make the 2048 tile · one undo per game'],
    playScene: 'Play', footer: 'Best {bestScore} · biggest tile {bestTile}', colors: COLORS,
  });
  p.screens = [hud, pause, results, won, title];

  // ---- play ----
  const play = flatScene('Play', C.bg, ORTHO, DOUBLE_UP_POST);
  play.about = 'The 4×4 board. The Double up script spawns tiles from the hidden templates and slides them.';
  play.hud = [hud.id];
  const span = PITCH * 4 + 0.22;
  const boardFrame = quad('Board frame', [0, BOARD_Y, -0.3], span + 0.24, span + 0.24, C.frame, { about: 'The rim around the board.' });
  const board = quad('Board', [0, BOARD_Y, -0.25], span, span, C.board, { about: 'The board. The Double up script runs on it.' });
  board.behaviours = [newBehaviour('script', script.id, script.name, { seed: 0 })];
  const cells: SceneObject[] = [];
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
    cells.push(quad(`Cell ${r * 4 + c + 1}`, [(c - 1.5) * PITCH, BOARD_Y + (1.5 - r) * PITCH, -0.2], TILE, TILE, C.cell, { asset: tileArt.id, batch: true, ignoreTaps: true }));
  }
  // Score and best panels under the board (world text with live {variables}).
  const panel = (name: string, x: number, label: string, value: string, color: string): SceneObject[] => {
    const box = quad(`${name} panel`, [x, BOX_Y, -0.2], 3.0, 1.45, C.board, { asset: tileArt.id });
    return [box, words(`${name} label`, label, [0, 0.35, 0.05], 0.42, '#D8D3F0', box.id), words(`${name} value`, value, [0, -0.22, 0.05], 0.68, color, box.id)];
  };
  const panels = [...panel('Score', -1.65, 'SCORE', '{score}', '#FFFFFF'), ...panel('Best', 1.65, 'BEST', '{bestScore}', C.gold)];
  const goal = words('Goal line', 'Join the numbers and get to 2048', [0, GOAL_Y, 0], 0.42, '#BDB6E2');
  const tile = template(quad('Tile', [0, 0, 0], TILE, TILE, '#3E4C74', { asset: tileArt.id, about: 'Template: a number tile. The script tints it by its value.' }));
  const number = template(words('Tile number', '2', [0, 0, 0], 0.66, '#FFFFFF'));
  number.about = 'Template: the number on a tile.';
  play.objects.push(boardFrame, board, ...cells, ...panels, goal, tile, number);
  play.rules = [saveBestRule(), rule('Save biggest tile', 'progress', [when('varChanged', { name: 'bestTile' })], [act('save')])];

  // ---- menu: a little staircase of tiles doubling up ----
  const menu = flatScene('Menu', C.bg, ORTHO, DOUBLE_UP_POST);
  menu.about = 'The title: tiles from 2 to 2048 in a gentle wave.';
  menu.hud = [title.id];
  const values = [2, 4, 8, 16, 32, 64, 128, 256, 512, 1024, 2048];
  const tint: Record<number, string> = { 2: '#3E4C74', 4: '#56649C', 8: '#F2994A', 16: '#F47B4B', 32: '#EE5A5A', 64: '#E23D3D', 128: '#F5C842', 256: '#F0B528', 512: '#4FCF95', 1024: '#36B7DA', 2048: '#A46BFF' };
  const deco: SceneObject[] = [];
  values.forEach((v, i) => {
    const col = i % 4, row = Math.floor(i / 4);
    const x = (col - 1.5) * 1.65 + (row === 2 ? 0.82 : 0), y = 1.9 - row * 1.65;
    const t = quad(`Menu tile ${v}`, [x, y, 0], 1.45, 1.45, tint[v], { asset: tileArt.id });
    t.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.12, speed: 0.7 + (i % 4) * 0.12 })];
    const s = String(v).length;
    deco.push(t, words(`Menu tile ${v} number`, String(v), [0, -0.02, 0.05], s <= 2 ? 0.66 : s === 3 ? 0.54 : 0.44, v === 128 || v === 256 ? '#3A2A10' : '#FFFFFF', t.id));
  });
  const glow = quad('Big tile glow', [0.5 * 1.65 + 0.82, 1.9 - 2 * 1.65, -0.1], 1.9, 1.9, '#6B47C9', { rot: 45 });
  glow.behaviours = [newBehaviour('builtin', 'spin', 'Spin', { speed: 30, axis: 'z' })];
  menu.objects.push(glow, ...deco);
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [menu, play];
  p.start = menu.id;
  return p;
}
