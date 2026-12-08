/**
 * Genre recipes for the game-making AI: each popular phone genre's core loop, controls and fail
 * condition in the engine's own terms, so a "game like X" gets X's mechanic right. Two genres whose
 * core loop built-ins cannot do (block grid puzzle, snake) come with a proven script skeleton written
 * against the behaviour API (src/ai/api-doc.js); test/genre-recipes.test.ts compiles both and plays them.
 */

/** Block grid puzzle: drag pieces from a tray onto an 8×8 board; full rows and columns clear; game over when no piece fits. */
export const BLOCK_GRID_SCRIPT = `// Needs hidden templates "Cell" (board square) and "Block" (piece square), both size [1, 1, 0.2] primitives or sprites.
const SHAPES = [[[0,0]],[[0,0],[1,0]],[[0,0],[0,1]],[[0,0],[1,0],[2,0]],[[0,0],[0,1],[0,2]],[[0,0],[1,0],[0,1],[1,1]],
  [[0,0],[1,0],[2,0],[1,1]],[[0,0],[0,1],[1,0]],[[0,0],[1,0],[1,1]],[[0,0],[1,0],[2,0],[3,0]],[[0,0],[0,1],[0,2],[1,0]]];
const COLORS = ["#FF5D5D", "#FFB23D", "#FFE14D", "#5BD98A", "#4CB8FF", "#9B7BFF", "#FF7AD9"];
function cellAt(s, c, r) { return [s.left + (c + 0.5) * s.cell, s.bottom + (r + 0.5) * s.cell]; }
function fits(s, shape, c, r) {
  for (const [dx, dy] of shape) { const x = c + dx, y = r + dy; if (x < 0 || y < 0 || x >= s.size || y >= s.size || s.grid[y * s.size + x]) return false; }
  return true;
}
function fitsAnywhere(s, shape) { for (let r = 0; r < s.size; r++) for (let c = 0; c < s.size; c++) if (fits(s, shape, c, r)) return true; return false; }
function lay(s, p, ox, oy, k) {   // ox, oy = bottom-left corner of the piece; k = 1 on the board, smaller in the tray
  p.blocks.forEach((b, i) => { b.setPosition(ox + (p.shape[i][0] + 0.5) * s.cell * k, oy + (p.shape[i][1] + 0.5) * s.cell * k, 0.2); b.setScale(s.cell * 0.92 * k, s.cell * 0.92 * k, 0.2); });
}
function home(s, p) { const w = Math.max(...p.shape.map((q) => q[0])) + 1, h = Math.max(...p.shape.map((q) => q[1])) + 1; lay(s, p, p.slot - w * s.cell * s.trayScale / 2, s.trayY - h * s.cell * s.trayScale / 2, s.trayScale); }
function deal(s, game) {
  s.tray = [-1.7, 0, 1.7].map((slot) => {
    const shape = game.pick(SHAPES), color = game.pick(COLORS);
    const p = { shape, slot, blocks: shape.map(() => game.spawn("Block", [slot, s.trayY, 0.2])) };
    p.blocks.forEach((b) => b.setColor(color));
    home(s, p);
    return p;
  });
}
function clearLines(s, game) {
  const full = [];
  for (let r = 0; r < s.size; r++) { let all = true; for (let c = 0; c < s.size; c++) if (!s.grid[r * s.size + c]) all = false; if (all) for (let c = 0; c < s.size; c++) full.push(r * s.size + c); }
  for (let c = 0; c < s.size; c++) { let all = true; for (let r = 0; r < s.size; r++) if (!s.grid[r * s.size + c]) all = false; if (all) for (let r = 0; r < s.size; r++) full.push(r * s.size + c); }
  const cells = [...new Set(full)];
  const lines = Math.round(full.length / s.size);
  for (const i of cells) { const b = s.grid[i]; game.burst(b.position, { color: "#FFFFFF", count: 6, speed: 3 }); b.destroy(); s.grid[i] = null; }
  if (lines > 0) { game.add("score", lines * lines * 10); game.popText(lines > 1 ? "COMBO x" + lines : "+10", [0, s.bottom + s.size * s.cell / 2, 1]); game.sound("cheer", 0.6); game.shake(0.12, 0.2); }
}
behaviour("BlockGrid", {
  settings: { size: 8, cell: 0.6, boardY: 1.2, trayY: -3.8, trayScale: 0.55, lift: 1.2, results: "Results" },
  start(me, game) {
    this.left = -this.size * this.cell / 2; this.bottom = this.boardY - this.size * this.cell / 2;
    this.grid = new Array(this.size * this.size).fill(null);
    for (let r = 0; r < this.size; r++) for (let c = 0; c < this.size; c++) { const p = cellAt(this, c, r); game.spawn("Cell", [p[0], p[1], 0]).setScale(this.cell * 0.96, this.cell * 0.96, 0.1); }
    this.drag = null; this.over = false;
    deal(this, game);
  },
  on: {
    pointerDown(me, game, p) {
      if (this.over || !p.world) return;
      let best = null, bestD = 1.0;
      for (const piece of this.tray) { const d = Math.hypot(p.world[0] - piece.slot, p.world[1] - this.trayY); if (d < bestD) { best = piece; bestD = d; } }
      this.drag = best;
      if (best) game.sound("click", 0.4);
    },
    pointerMove(me, game, p) {
      const piece = this.drag; if (!piece || !p.world) return;
      const w = Math.max(...piece.shape.map((q) => q[0])) + 1;
      lay(this, piece, p.world[0] - w * this.cell / 2, p.world[1] + this.lift, 1);
    },
    pointerUp(me, game, p) {
      const piece = this.drag; this.drag = null; if (!piece) return;
      const b0 = piece.blocks[0].position;   // centre of the first block = its cell
      const c = Math.round((b0[0] - this.left) / this.cell - 0.5) - piece.shape[0][0];
      const r = Math.round((b0[1] - this.bottom) / this.cell - 0.5) - piece.shape[0][1];
      if (!p.world || !fits(this, piece.shape, c, r)) { home(this, piece); game.sound("fail", 0.3); return; }
      piece.blocks.forEach((b, i) => { const x = c + piece.shape[i][0], y = r + piece.shape[i][1]; this.grid[y * this.size + x] = b; const q = cellAt(this, x, y); b.setPosition(q[0], q[1], 0.2); b.setScale(this.cell * 0.92, this.cell * 0.92, 0.2); });
      game.add("score", piece.blocks.length); game.sound("pop", 0.5); game.vibrate(15);
      this.tray = this.tray.filter((x) => x !== piece);
      clearLines(this, game);
      if (this.tray.length === 0) deal(this, game);
      if (!this.tray.some((x) => fitsAnywhere(this, x.shape))) {
        this.over = true; game.popText("No room!", [0, this.boardY, 1], { color: "#FF5D5D" }); game.sound("fail", 0.7);
        game.wait(1.2, () => game.goToScene(this.results));
      }
    },
  },
});`;

/** Snake: steps on a grid, swipe to turn, grows on each apple, dies on a wall or its own body. */
export const SNAKE_SCRIPT = `// Needs hidden templates "Snake Head" and "Snake Body" (size [1, 1, 0.2]) and a visible "Apple".
function at(s, c, r) { return [s.left + (c + 0.5) * s.cell, s.bottom + (r + 0.5) * s.cell, 0.1]; }
function occupied(s, c, r, skipTail) { const n = s.body.length - (skipTail ? 1 : 0); for (let i = 0; i < n; i++) if (s.body[i].c === c && s.body[i].r === r) return true; return false; }
function placeApple(s, game) {
  for (let k = 0; k < 200; k++) {
    const c = Math.floor(game.random(0, s.cols)), r = Math.floor(game.random(0, s.rows));
    if (!occupied(s, c, r, false)) { s.apple = { c, r }; game.find("Apple").setPosition(...at(s, c, r)); return; }
  }
}
function die(s, me, game) {
  s.dead = true; s.body[0].a.flash("#FF5D5D", 0.3); game.shake(0.2, 0.3); game.vibrate(80); game.sound("fail", 0.8);
  game.wait(1, () => game.goToScene(s.results));
}
behaviour("SnakeGame", {
  settings: { cols: 9, rows: 13, cell: 0.55, centerY: -0.4, stepTime: 0.2, minStep: 0.08, results: "Results" },
  start(me, game) {
    this.left = -this.cols * this.cell / 2; this.bottom = this.centerY - this.rows * this.cell / 2;
    const c = Math.floor(this.cols / 2), r = Math.floor(this.rows / 2);
    this.body = [{ c, r, a: game.spawn("Snake Head", at(this, c, r)) }];
    this.body[0].a.setScale(this.cell, this.cell, 0.2);
    this.dir = [0, 1]; this.next = [0, 1]; this.t = 0; this.grow = 2; this.dead = false; this.step = this.stepTime;
    placeApple(this, game);
  },
  update(me, game, dt) {
    if (this.dead) return;
    this.t += dt;
    if (this.t < this.step) return;
    this.t -= this.step;
    if (this.next[0] !== -this.dir[0] || this.next[1] !== -this.dir[1]) this.dir = this.next;   // no turning back
    const head = this.body[0];
    const c = head.c + this.dir[0], r = head.r + this.dir[1];
    if (c < 0 || r < 0 || c >= this.cols || r >= this.rows || occupied(this, c, r, this.grow === 0)) return die(this, me, game);
    // The old head place becomes a body piece; the head moves on; the tail goes unless the snake is growing.
    const seg = game.spawn("Snake Body", at(this, head.c, head.r)); seg.setScale(this.cell * 0.9, this.cell * 0.9, 0.2);
    this.body.splice(1, 0, { c: head.c, r: head.r, a: seg });
    head.c = c; head.r = r; head.a.setPosition(...at(this, c, r));
    head.a.setRotation(0, 0, this.dir[0] === 1 ? -90 : this.dir[0] === -1 ? 90 : this.dir[1] === -1 ? 180 : 0);
    if (this.grow > 0) this.grow--; else { const tail = this.body.pop(); tail.a.destroy(); }
    if (c === this.apple.c && r === this.apple.r) {
      this.grow += 1; game.add("score", 1); game.sound("coin", 0.6); game.burst(at(this, c, r), { color: "#FF5D5D", count: 10, speed: 3 });
      game.popText("+1", at(this, c, r)); this.step = Math.max(this.minStep, this.step * 0.97);
      placeApple(this, game);
    }
  },
  on: {
    swipe(me, game, swipe) {
      if (Math.abs(swipe.dirX) > Math.abs(swipe.dirY)) this.next = [swipe.dirX > 0 ? 1 : -1, 0];
      else this.next = [0, swipe.dirY > 0 ? -1 : 1];   // screen y grows downwards
    },
  },
});`;

/** One line per genre: core loop, controls, fail condition and the engine pieces that build it. */
export const GENRE_RECIPES: string[] = [
  '- LANE RUNNER (Subway Surfers-like, 3D): the player runs in place at z 0 facing -Z (camera behind and above, e.g. [0, 4.5, 7] looking at [0, 1, -6]); the WORLD moves towards +Z: obstacle/coin/scenery templates spawned far ahead (z -60) by spawners with vz > 0 and life. Player: laneSwipe (lanes 3, width 1.6) = swipe left/right between lanes, swipe up = jump; swipe DOWN = slide: a swipe rule that shrinks the collider or plays a slide clip for 0.6 s. Obstacles match the player\'s height: LOW barriers (0.6-0.8 m tall: jump over), HIGH barriers (bottom edge at 1.2 m: slide under), TRAINS (block the lane: change lane). Coins at the player\'s mid height (y about 0.9). Fail: hitting an obstacle front-on = game over (or lose 1 of 3 lives). Difficulty: speed up the movers with setSpeedScale on a capped level variable.',
  '- BLOCK GRID PUZZLE (Block Blast-like, 2D): an 8×8 board, a tray of 3 random pieces; DRAG a piece onto the board (it snaps to cells); every full row or column clears with a burst and scores (combos for several); a new tray when all 3 are placed; GAME OVER when none of the tray pieces fits anywhere. No timer, no gravity, no balls. Use the BlockGrid script below (templates "Cell" and "Block": primitive boxes or art-block-tile sprites, visible = false; attach the script to a "Board" marker). Score = cells placed + 10 per line.',
  '- FRUIT SLICER (Fruit Ninja-like, 2D): fruit templates launched up from below the screen (spawner at y -7 with vy 9-12, vx spread, gravity on, life 4) arc across the view; SWIPE/drag through a fruit to slice it: it splits into two halves that fly apart and fade (spawn two half templates with opposite vx), juice burst, +1. Bombs (items-bomb) are launched too: slicing one = GAME OVER. 3 lives: a whole fruit that falls back below the screen (exit a trigger strip at y -7.5 or belowFloor) costs a life; 0 lives = game over. Ramp: more fruit per wave over time.',
  '- SNAKE (2D): the snake steps one cell at a time on a visible grid; SWIPE to turn (never straight back); eating the apple grows it by one and scores; hitting a wall or its own body = game over; it gets a little faster per apple. Use the SnakeGame script below (templates "Snake Head", "Snake Body", visible "Apple" with items-apple; attach it to a "Board" marker; draw the border as 4 thin wall shapes around the grid).',
  '- KART RACER (3D): the kart is a model (veh-race-car-3d, nose along +Z) with carDrive (hold left/right side to steer); the camera FOLLOWS BEHIND the kart\'s heading (a camRig / follow with lookAt that turns with the kart, about 6 m behind, 3 m up), not a fixed top view. A closed track (road pieces or a ring of barriers), checkpoint triggers in order and a finish trigger: a lap counts only after all checkpoints (a checkpoint variable), 3 laps = race over → results with the place. 2-3 rivals use waypoints (markers wp-1..wp-N around the track, speed a bit under the player\'s top speed, face the way they go). Item boxes ("?" pickups) give a random boost; boost pads: setSpeedScale with absolute: true to 1.6 for 1.5 s, then absolute 1 (never multiply). Fail/end: the race ends after 3 laps or a 120 s time limit.',
  '- SHOP / MANAGEMENT (supermarket, café, 3D or 2D): a QUEUE of customers (spawned on a timer, walk to the counter, wait with a patience bar) each wanting one item shown in a bubble; TAP the matching shelf/stock to serve: money +price, the customer leaves happy; a customer whose patience runs out leaves angry (lose a heart; 3 hearts = day over). STOCK runs out (a stock variable per item, shown on the shelf) and must be restocked (tap the crate, costs money). UPGRADES are HUD buttons shown with showWhen money gte price (faster service, more shelf space, more patience). Day = 90 s timer → results with the money earned.',
  '- TAP TO DESTROY (2D or 3D): targets (crates, bugs, blocks) appear or fall in waves; TAP them to break (breakable with hits, burst, +score, combo for fast taps); dangerous ones (bombs) cost a life when tapped; targets that reach the bottom/escape cost a life; 3 lives. Waves get faster; a short round (60 s) or lives decide the end.',
  '- TOWER TOPPLER (3D physics): a stacked tower of dynamic boxes with tumble on a static platform; the player taps/swipes to throw a ball (launch towards the tap) with a limited number of balls; score for every block knocked below the platform (belowFloor / exit a trigger under it); level clear when the tower is down, game over when balls run out first.',
];

export const RECIPE_RULES: string[] = [
  '- Balance: level 1 must be winnable by a first-timer in under 3 tries; set star thresholds from the expected pace (points per second × round length: 1 star = an average first round, 3 stars = a good round), never 0 and never so high a random tapper gets them.',
  '- Every round can be LOST in normal play (a careless player loses within about 30 s) and reaches the results scene within about 60-120 s.',
  '- Try again / Play again resets the round: the play scene\'s sceneStart rule sets score, lives, timers, level and flags back to their start values.',
  '- "NEW BEST" shows only when the score is strictly higher than the old best: compare (varVsVar score gt best) and set a newBest flag BEFORE updating best with maxVar.',
];
