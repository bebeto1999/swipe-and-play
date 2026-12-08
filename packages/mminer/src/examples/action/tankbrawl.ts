/**
 * Tank Brawl: top-down tank duels in maze arenas (2D, portrait). The left thumb drives (a floating
 * stick: the hull turns and rolls the way you push), the right thumb aims the turret and fires while
 * held. Shells bounce off walls twice, so you can bank shots round corners (and catch yourself if
 * careless). Bot tanks chase, take cover, dodge shells and shoot back. Power-ups: triple shot,
 * shield, speed. Last tank standing wins the round; first to three rounds wins the match. Three
 * arenas with more bots; stars and best rounds are saved.
 *
 * Built the studio way: walls, tanks, turrets, shields and power-ups are sprites and shapes (pack
 * images where they fit), shells and explosions are pooled hidden templates, the maze comes from a
 * text grid per arena, and the match is a plain simulation (TANK_CORE) the tests play with a bot.
 */
import { newBehaviour, newObject, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, Scene, SceneObject, Vec3 } from '../../core/schema';
import { LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, flatScene, levelTiles, levelsHud, levelsScene, packArt, pauseScreen, progressVariables, quad, resultsScreen, rule, saveProgressRule, when, words, type ScreenColors } from '../arcadekit';
import { animSprite, packImage, sprite } from '../levelkit';
import { ACTION_JS, prim } from './kit';

// ---------- the match (no engine calls; the tests play it too) ----------

export const TANK = { r: 0.38, speed: 3.2, turn: 360, hp: 3, fire: 0.45, maxShells: 4 };
export const SHELL = { speed: 7.5, life: 3.5, bounces: 2, r: 0.09 };
export const ROUNDS_TO_WIN = 3;
export const ROUND_TIME = 75;
/** Camera: ortho half height; the tank sits a little above the middle (thumbs below). */
export const VIEW = { halfH: 8.5, halfW: 8.5 * 390 / 844, lift: 1.4 };
export const TANK_NAMES = ['You', 'Rusty', 'Bolt', 'Dozer'];
export const TANK_COLORS = ['#3D8BFF', '#E8464A', '#5BE06A', '#FFB02E'];

export interface TankArena { name: string; seed: number; bots: number; aimErr: number; react: number; dodge: number; grid: string[]; floor: string; wall: string }
export const TANK_ARENAS: TankArena[] = [
  {
    name: 'Training Yard', seed: 17, bots: 1, aimErr: 11, react: 0.7, dodge: 0.35, floor: '#4A5A3A', wall: '#C8B89A',
    grid: [
      '###############',
      '#S...........S#',
      '#.............#',
      '#..##.....##..#',
      '#..#.......#..#',
      '#.............#',
      '#.....###.....#',
      '#.............#',
      '#.##.......##.#',
      '#.#.........#.#',
      '#.....#.#.....#',
      '#.....#.#.....#',
      '#.##.......##.#',
      '#.....#.#.....#',
      '#.....#.#.....#',
      '#.#.........#.#',
      '#.##.......##.#',
      '#.............#',
      '#.....###.....#',
      '#.............#',
      '#..#.......#..#',
      '#..##.....##..#',
      '#.............#',
      '#S...........S#',
      '###############',
    ],
  },
  {
    name: 'Dockside', seed: 29, bots: 2, aimErr: 7.5, react: 0.5, dodge: 0.6, floor: '#3A4A5A', wall: '#9AA8B8',
    grid: [
      '###############',
      '#S.....#.....S#',
      '#.###..#..###.#',
      '#.#.........#.#',
      '#.#..#####..#.#',
      '#.............#',
      '###..#...#..###',
      '#....#...#....#',
      '#..###...###..#',
      '#.............#',
      '#.##.#####.##.#',
      '#.............#',
      '#....#...#....#',
      '#.............#',
      '#.##.#####.##.#',
      '#.............#',
      '#..###...###..#',
      '#....#...#....#',
      '###..#...#..###',
      '#.............#',
      '#.#..#####..#.#',
      '#.#.........#.#',
      '#.###..#..###.#',
      '#S.....#.....S#',
      '###############',
    ],
  },
  {
    name: 'The Labyrinth', seed: 41, bots: 2, aimErr: 4.5, react: 0.35, dodge: 0.85, floor: '#4A3A3A', wall: '#B89A8A',
    grid: [
      '###############',
      '#S...#...#...S#',
      '#.##.#.#.#.##.#',
      '#.#....#....#.#',
      '#.#.##...##.#.#',
      '#...#..#..#...#',
      '###.#.###.#.###',
      '#.............#',
      '#.###.#.#.###.#',
      '#.....#.#.....#',
      '#.#.###.###.#.#',
      '#.#.........#.#',
      '#...##.#.##...#',
      '#.#.........#.#',
      '#.#.###.###.#.#',
      '#.....#.#.....#',
      '#.###.#.#.###.#',
      '#.............#',
      '###.#.###.#.###',
      '#...#..#..#...#',
      '#.#.##...##.#.#',
      '#.#....#....#.#',
      '#.##.#.#.#.##.#',
      '#S...#...#...S#',
      '###############',
    ],
  },
];

export const TANK_CORE = `// ---- Tank Brawl core: the maze, tanks, bouncing shells, power-ups, rounds ----
const TANK = ${JSON.stringify(TANK)};
const SHELL = ${JSON.stringify(SHELL)};
const ROUNDS_TO_WIN = ${ROUNDS_TO_WIN};
const ROUND_TIME = ${ROUND_TIME};
const TANK_NAMES = ${JSON.stringify(TANK_NAMES)};
const TANK_ARENAS = ${JSON.stringify(TANK_ARENAS.map(({ floor, wall, ...a }) => a))};
const DEG = Math.PI / 180;
const POWERS = ["triple", "shield", "speed"];

/** The maze: grid rows top to bottom, 1 m cells, centred on the origin (y up). */
function makeMaze(grid) {
  const H = grid.length, W = grid[0].length;
  const cells = [], spawns = [];
  for (let r = 0; r < H; r++) for (let c = 0; c < W; c++) {
    const ch = grid[r][c];
    cells.push(ch === "#");
    if (ch === "S") spawns.push(cellCentre({ W, H }, c, r));
  }
  return { W, H, cells, spawns };
}
function cellCentre(m, c, r) { return { x: c - (m.W - 1) / 2, y: (m.H - 1) / 2 - r }; }
function cellOf(m, x, y) { return { c: Math.round(x + (m.W - 1) / 2), r: Math.round((m.H - 1) / 2 - y) }; }
function wallAt(m, c, r) { return c < 0 || r < 0 || c >= m.W || r >= m.H || m.cells[r * m.W + c]; }
function wallAtPoint(m, x, y) { const q = cellOf(m, x, y); return wallAt(m, q.c, q.r); }
/** Pushes a circle out of the wall cells around it. */
function collideWalls(m, o, rad) {
  const q = cellOf(m, o.x, o.y);
  let hit = false;
  for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
    if (!wallAt(m, q.c + dc, q.r + dr)) continue;
    const p = cellCentre(m, q.c + dc, q.r + dr);
    const b = { x: p.x, z: p.y, hx: 0.5, hz: 0.5 }, t = { x: o.x, z: o.y };
    if (pushOut(t, rad, b)) { o.x = t.x; o.y = t.z; hit = true; }
  }
  return hit;
}
function lineClear(m, x0, y0, x1, y1) {
  const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 0.2);
  for (let i = 1; i < n; i++) if (wallAtPoint(m, x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n)) return false;
  return true;
}
/** Breadth-first: the next cell centre on the way from (x0, y0) to (x1, y1), or null. */
function nextStep(m, x0, y0, x1, y1) {
  const a = cellOf(m, x0, y0), b = cellOf(m, x1, y1);
  const key = (c, r) => r * m.W + c, prev = new Map([[key(a.c, a.r), -1]]), q = [[a.c, a.r]];
  while (q.length) {
    const [c, r] = q.shift();
    if (c === b.c && r === b.r) {
      let k = key(c, r), last = k;
      while (prev.get(k) !== -1) { last = k; k = prev.get(k); }
      return cellCentre(m, last % m.W, Math.floor(last / m.W));
    }
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nc = c + dc, nr = r + dr, k = key(nc, nr);
      if (wallAt(m, nc, nr) || prev.has(k)) continue;
      prev.set(k, key(c, r)); q.push([nc, nr]);
    }
  }
  return null;
}

function newMatch(ai) {
  const A = TANK_ARENAS[ai];
  const st = { ai, A, rnd: rng(A.seed), maze: makeMaze(A.grid), t: 0, over: false, won: false, round: 0, roundT: 0, phase: "start", phaseT: 1.6,
    tanks: [], shells: [], powers: [], events: [], gone: [], nextId: 1, powerT: 6, roundWinner: null };
  for (let i = 0; i <= A.bots; i++) st.tanks.push({ id: i, name: TANK_NAMES[i], bot: i > 0, x: 0, y: 0, hull: 90, aim: 90, hp: TANK.hp, alive: true, wins: 0, fireCd: 0,
    triple: 0, shield: 0, fast: 0, kills: 0, deaths: 0, seeT: 0, think: 0, goal: null, strafe: 1, strafeT: 0, target: null, act: null });
  startRound(st);
  return st;
}
function startRound(st) {
  st.round++; st.roundT = 0; st.phase = "start"; st.phaseT = 1.6; st.roundWinner = null;
  for (const s of st.shells) st.gone.push(s);
  for (const p of st.powers) st.gone.push(p);
  st.shells = []; st.powers = []; st.powerT = 5;
  // The player starts bottom-left; the others take the remaining corners.
  const sp = st.maze.spawns.slice().sort((a, b) => (a.y - b.y) || (a.x - b.x));
  const order = [sp[0], sp[sp.length - 1], sp[sp.length - 2], sp[1]];
  st.tanks.forEach((t, i) => {
    const p = order[i % order.length];
    t.x = p.x; t.y = p.y; t.hp = TANK.hp; t.alive = true; t.fireCd = 0.5; t.triple = 0; t.shield = 0; t.fast = 0; t.goal = null; t.seeT = 0;
    t.hull = Math.atan2(-p.y, -p.x) / DEG; t.aim = t.hull;
  });
  st.events.push({ e: "round", n: st.round });
}
function fireShell(st, t) {
  const mine = st.shells.filter((s) => s.owner === t.id).length;
  if (t.fireCd > 0 || mine >= TANK.maxShells + (t.triple > 0 ? 2 : 0)) return false;
  const angles = t.triple > 0 ? [-12, 0, 12] : [0];
  if (t.triple > 0) t.triple--;
  for (const da of angles) {
    const a = (t.aim + da) * DEG, ux = Math.cos(a), uy = Math.sin(a);
    let x = t.x + ux * (TANK.r + 0.3), y = t.y + uy * (TANK.r + 0.3);
    // A barrel poking into a wall fires from just inside the tank.
    if (wallAtPoint(st.maze, x, y)) { x = t.x + ux * 0.1; y = t.y + uy * 0.1; }
    st.shells.push({ id: st.nextId++, owner: t.id, x, y, vx: ux * SHELL.speed, vy: uy * SHELL.speed, life: SHELL.life, bounces: 0, age: 0, act: null, look: "Shell" });
  }
  t.fireCd = TANK.fire;
  st.events.push({ e: "fire", id: t.id, you: !t.bot, x: t.x, y: t.y, triple: angles.length > 1 });
  return true;
}
function hurtTank(st, t, by) {
  if (!t.alive) return;
  if (t.shield > 0) { t.shield--; st.events.push({ e: "shieldHit", id: t.id, x: t.x, y: t.y, you: !t.bot }); return; }
  t.hp--;
  st.events.push({ e: "hit", id: t.id, you: !t.bot, byYou: !!by && !by.bot && by !== t, x: t.x, y: t.y, hp: t.hp });
  if (t.hp > 0) return;
  t.alive = false; t.deaths++;
  if (by && by !== t) by.kills++;
  st.events.push({ e: "boom", id: t.id, you: !t.bot, byYou: !!by && !by.bot && by !== t, self: by === t, name: t.name, by: by ? by.name : "", x: t.x, y: t.y });
}
function stepShells(st, dt) {
  const m = st.maze;
  for (let i = st.shells.length - 1; i >= 0; i--) {
    const s = st.shells[i];
    s.life -= dt; s.age += dt;
    let dead = s.life <= 0;
    const n = Math.max(1, Math.ceil(SHELL.speed * dt / 0.15));
    for (let k = 0; k < n && !dead; k++) {
      const nx = s.x + s.vx * dt / n, ny = s.y + s.vy * dt / n;
      const hx = wallAtPoint(m, nx, s.y), hy = wallAtPoint(m, s.x, ny);
      if (hx || hy || wallAtPoint(m, nx, ny)) {
        if (hx) s.vx = -s.vx;
        if (hy) s.vy = -s.vy;
        if (!hx && !hy) { s.vx = -s.vx; s.vy = -s.vy; }
        s.bounces++;
        if (s.bounces > SHELL.bounces) { dead = true; break; }
        st.events.push({ e: "bounce", x: s.x, y: s.y });
      } else { s.x = nx; s.y = ny; }
      for (const t of st.tanks) {
        if (!t.alive) continue;
        if (t.id === s.owner && s.bounces === 0) continue;
        if ((t.x - s.x) * (t.x - s.x) + (t.y - s.y) * (t.y - s.y) < (TANK.r + SHELL.r) * (TANK.r + SHELL.r)) {
          hurtTank(st, t, st.tanks[s.owner]); dead = true; break;
        }
      }
    }
    if (dead) { st.shells.splice(i, 1); st.gone.push(s); st.events.push({ e: "pop", x: s.x, y: s.y }); }
  }
}
function stepPowers(st, dt) {
  st.powerT -= dt;
  if (st.powerT <= 0 && st.powers.length < 2) {
    st.powerT = 8;
    const m = st.maze;
    for (let tries = 0; tries < 30; tries++) {
      const c = 1 + Math.floor(st.rnd() * (m.W - 2)), r = 1 + Math.floor(st.rnd() * (m.H - 2));
      if (wallAt(m, c, r)) continue;
      const p = cellCentre(m, c, r);
      if (st.tanks.some((t) => t.alive && Math.hypot(t.x - p.x, t.y - p.y) < 3)) continue;
      st.powers.push({ id: st.nextId++, kind: POWERS[Math.floor(st.rnd() * 3)], x: p.x, y: p.y, act: null, look: "" });
      st.events.push({ e: "power", x: p.x, y: p.y });
      break;
    }
  }
  for (let i = st.powers.length - 1; i >= 0; i--) {
    const p = st.powers[i];
    const t = st.tanks.find((q) => q.alive && Math.hypot(q.x - p.x, q.y - p.y) < TANK.r + 0.35);
    if (!t) continue;
    if (p.kind === "triple") t.triple = 6; else if (p.kind === "shield") t.shield = 2; else t.fast = 8;
    st.powers.splice(i, 1); st.gone.push(p);
    st.events.push({ e: "got", id: t.id, you: !t.bot, kind: p.kind, x: p.x, y: p.y });
  }
}
function driveTank(st, t, mx, my, dt) {
  const m = Math.hypot(mx, my);
  if (m > 0.15) {
    const want = Math.atan2(my, mx) / DEG;
    let d = wrapDeg(want - t.hull);
    // Tanks drive backwards too: turn the short way round.
    let dir = 1;
    if (Math.abs(d) > 100) { d = wrapDeg(d + 180); dir = -1; }
    t.hull = wrapDeg(t.hull + clamp(d, -TANK.turn * dt, TANK.turn * dt));
    const sp = TANK.speed * (t.fast > 0 ? 1.6 : 1) * Math.min(1, m) * (Math.abs(d) < 60 ? 1 : 0.35);
    t.x += Math.cos(t.hull * DEG) * sp * dir * dt; t.y += Math.sin(t.hull * DEG) * sp * dir * dt;
  }
  collideWalls(st.maze, t, TANK.r);
}

// ---- bots ----
function botThink(st, t, dt) {
  const A = st.A, m = st.maze;
  let mx = 0, my = 0, fire = false;
  t.think -= dt;
  if (t.think <= 0) {
    t.think = 0.3;
    let best = null, bd = 1e9;
    // Nearest rival; in a free-for-all the bots go for each other a little more than for you.
    for (const o of st.tanks) { if (o === t || !o.alive) continue; const d = Math.hypot(o.x - t.x, o.y - t.y) * (o.bot ? 1 : 1.35); if (d < bd) { bd = d; best = o; } }
    t.target = best;
  }
  const T = t.target && t.target.alive ? t.target : null;
  t.strafeT -= dt;
  if (t.strafeT <= 0) { t.strafe = st.rnd() < 0.5 ? -1 : 1; t.strafeT = 0.8 + st.rnd(); }
  if (T) {
    const dx = T.x - t.x, dy = T.y - t.y, d = Math.hypot(dx, dy) || 1;
    const see = d < 11 && lineClear(m, t.x, t.y, T.x, T.y);
    if (see) {
      t.seeT += dt;
      const want = Math.atan2(dy, dx) / DEG + (st.rnd() - 0.5) * 2 * A.aimErr * dt * 8;
      t.aim = wrapDeg(t.aim + clamp(wrapDeg(want - t.aim), -260 * dt, 260 * dt));
      if (t.seeT > A.react && Math.abs(wrapDeg(Math.atan2(dy, dx) / DEG - t.aim)) < A.aimErr) fire = true;
      mx = -dy / d * t.strafe * 0.7; my = dx / d * t.strafe * 0.7;
      if (d > 6) { mx += dx / d; my += dy / d; } else if (d < 3) { mx -= dx / d; my -= dy / d; }
    } else {
      t.seeT = 0;
      t.aim = wrapDeg(t.aim + clamp(wrapDeg(t.hull - t.aim), -180 * dt, 180 * dt));
      const p = st.powers.find((q) => Math.hypot(q.x - t.x, q.y - t.y) < 5 && lineClear(m, t.x, t.y, q.x, q.y));
      const goal = p || T;
      const nxt = nextStep(m, t.x, t.y, goal.x, goal.y);
      if (nxt) { const gx = nxt.x - t.x, gy = nxt.y - t.y, gd = Math.hypot(gx, gy) || 1; mx = gx / gd; my = gy / gd; }
    }
  }
  // Dodge shells that are about to pass close by.
  for (const s of st.shells) {
    if (s.owner === t.id && s.bounces === 0) continue;
    const rx = t.x - s.x, ry = t.y - s.y, v2 = s.vx * s.vx + s.vy * s.vy;
    const k = (rx * s.vx + ry * s.vy) / v2;
    if (k <= 0 || k > 0.7) continue;
    const cx = s.x + s.vx * k - t.x, cy = s.y + s.vy * k - t.y;
    if (Math.hypot(cx, cy) < 0.8 && st.rnd() < A.dodge) { const l = Math.hypot(cx, cy) || 1; mx = -cx / l * 1.5; my = -cy / l * 1.5; }
  }
  driveTank(st, t, mx, my, dt);
  if (fire) fireShell(st, t);
}

/** One step. inp = { mx, my (left stick, y up), ax, ay (right stick), aiming (right stick held) } or null. */
function stepMatch(st, dt, inp) {
  if (st.over) return;
  st.t += dt;
  if (st.phase === "start") { st.phaseT -= dt; if (st.phaseT <= 0) { st.phase = "fight"; st.events.push({ e: "go" }); } return; }
  if (st.phase === "end") {
    st.phaseT -= dt;
    if (st.phaseT <= 0) {
      const champ = st.tanks.find((t) => t.wins >= (st.toWin || ROUNDS_TO_WIN));
      if (champ) { st.over = true; st.won = !champ.bot; st.events.push({ e: "end", won: st.won, name: champ.name }); }
      else startRound(st);
    }
    stepShells(st, dt);
    return;
  }
  st.roundT += dt;
  for (const t of st.tanks) {
    if (t.fireCd > 0) t.fireCd -= dt;
    if (t.fast > 0) t.fast -= dt;
    if (!t.alive) continue;
    if (t.bot) { botThink(st, t, dt); continue; }
    if (!inp) { collideWalls(st.maze, t, TANK.r); continue; }
    driveTank(st, t, inp.mx, inp.my, dt);
    if (inp.aiming) { t.aim = Math.atan2(inp.ay, inp.ax) / DEG; fireShell(st, t); }
  }
  // Tanks don't overlap.
  for (let a = 0; a < st.tanks.length; a++) for (let b = a + 1; b < st.tanks.length; b++) {
    const p = st.tanks[a], q = st.tanks[b];
    if (!p.alive || !q.alive) continue;
    const dx = q.x - p.x, dy = q.y - p.y, d = Math.hypot(dx, dy), rr = TANK.r * 2;
    if (d < rr && d > 1e-4) { const k = (rr - d) / d * 0.5; p.x -= dx * k; p.y -= dy * k; q.x += dx * k; q.y += dy * k; }
  }
  stepShells(st, dt);
  stepPowers(st, dt);
  const alive = st.tanks.filter((t) => t.alive);
  let winner = null, done = false;
  if (alive.length <= 1) { done = true; winner = alive[0] || null; }
  else if (st.roundT >= ROUND_TIME) {
    done = true;
    const top = alive.slice().sort((a, b) => b.hp - a.hp);
    winner = top[0].hp > top[1].hp ? top[0] : null;
  }
  if (done) {
    if (winner) winner.wins++;
    st.roundWinner = winner;
    st.phase = "end"; st.phaseT = 2.2;
    st.events.push({ e: "roundEnd", name: winner ? winner.name : "", you: !!winner && !winner.bot, n: st.round });
  }
}
`;

export const TANK_MATCH_SOURCE = `// Tank match: plays one arena. Left thumb drives, right thumb aims and fires while held. Shells
// bounce twice. Last tank standing wins the round; first to three rounds wins.
${ACTION_JS}
${TANK_CORE}
${PROGRESS_JS}
const POWER_LOOK = { triple: "Triple shot", shield: "Shield pickup", speed: "Speed pickup" };
const FEED_ROUNDS = 2;   // a game feed's run: first to two rounds
const POWER_TEXT = { triple: "Triple shot!", shield: "Shield!", speed: "Speed!" };
const WALL_TINTS = ${JSON.stringify(TANK_ARENAS.map((a) => a.wall))};
const FLOOR_TINTS = ${JSON.stringify(TANK_ARENAS.map((a) => a.floor))};

function grab(self, game, name) {
  const pool = self.pool[name] || (self.pool[name] = []);
  const a = pool.pop() || game.spawn(name, [0, -80, 0]);
  if (a) a.show();
  return a;
}
function release(self, name, a) { if (!a) return; a.hide(); a.setPosition(0, -80, 0); (self.pool[name] || (self.pool[name] = [])).push(a); }
function roundsText(st) { return st.tanks.map((t) => t.name + " " + "●".repeat(t.wins) + "○".repeat(Math.max(0, (st.toWin || ROUNDS_TO_WIN) - t.wins))).join("   "); }
function pips(t) { return "■".repeat(Math.max(0, t.hp)) + (t.shield > 0 ? " ◆".repeat(t.shield) : ""); }

function react(self, game, ev) {
  const st = self.match, you = st.tanks[0];
  const P = (x, y) => [x, y, 1];
  switch (ev.e) {
    case "round": game.set("roundText", "Round " + ev.n); game.set("rounds", roundsText(st)); game.popText("ROUND " + ev.n, P(you.x, you.y + 2), { color: "#FFFFFF", size: 1, life: 1.2 }); game.sound("whistle", 0.5); break;
    case "go": game.popText("FIGHT!", P(you.x, you.y + 2), { color: "#FFD23C", size: 1.1, life: 0.8 }); game.sound("select", 0.7); break;
    case "fire": game.sound("pop", ev.you ? 0.45 : 0.18); if (ev.you) game.shake(0.05, 0.06); game.burst(P(ev.x, ev.y), { color: "#FFE27A", count: ev.triple ? 8 : 4, speed: 2, size: 0.08, life: 0.15 }); break;
    case "bounce": if (self.fxBudget > 0) { self.fxBudget--; game.burst(P(ev.x, ev.y), { color: "#FFFFFF", count: 3, speed: 1.5, size: 0.06, life: 0.15 }); game.sound("click", 0.15); } break;
    case "pop": break;
    case "hit": {
      const t = st.tanks[ev.id];
      if (t.act) t.act.flash("#FFFFFF", 0.12);
      game.burst(P(ev.x, ev.y), { color: "#FF9A3C", color2: "#FFE27A", count: 14, speed: 3, size: 0.12 });
      game.sound("hit", ev.you || ev.byYou ? 0.7 : 0.3);
      if (ev.you) { game.shake(0.25, 0.2); game.flash("#FF3B30", 0.15); game.vibrate(50); }
      if (ev.byYou) game.popText("HIT", P(ev.x, ev.y + 0.8), { color: "#FFD23C", size: 0.5 });
      break;
    }
    case "shieldHit": game.burst(P(ev.x, ev.y), { color: "#9FE8FF", color2: "#FFFFFF", count: 16, speed: 3 }); game.sound("pop", 0.5); break;
    case "boom": {
      const b = grab(self, game, "Boom");
      if (b) { b.setPosition(ev.x, ev.y, 0.6); b.play("boom"); self.booms.push({ a: b, t: 0.6 }); }
      game.burst(P(ev.x, ev.y), { color: "#FF6A2A", color2: "#FFE27A", count: 40, speed: 5, size: 0.16 });
      game.shake(ev.you || ev.byYou ? 0.5 : 0.25, 0.35); game.sound("smash", 0.8);
      if (ev.byYou) { game.popText("DESTROYED " + ev.name.toUpperCase(), P(ev.x, ev.y + 1), { color: "#FFD23C", size: 0.6, life: 1.2 }); game.sound("combo", 0.6); game.vibrate(80); }
      if (self.feedMode) game.set("kills", you.kills);
      if (ev.you) { game.flash("#FF2A2A", 0.4); game.popText(ev.self ? "Your own shell!" : "Destroyed by " + ev.by, P(ev.x, ev.y + 1), { color: "#FF7A6A", size: 0.6, life: 1.4 }); game.vibrate(150); }
      break;
    }
    case "power": game.burst(P(ev.x, ev.y), { color: "#FFFFFF", count: 10, speed: 2, shape: "star" }); break;
    case "got": game.burst(P(ev.x, ev.y), { color: "#7CFF6B", color2: "#FFFFFF", count: 18, speed: 3, shape: "star" }); if (ev.you) { game.popText(POWER_TEXT[ev.kind], P(ev.x, ev.y + 0.8), { color: "#7CFF6B", size: 0.6 }); game.sound("point", 0.7); } break;
    case "roundEnd":
      game.set("rounds", roundsText(st));
      game.popText(ev.name ? (ev.you ? "ROUND WON!" : ev.name + " takes the round") : "Draw", P(you.x, you.y + 2.5), { color: ev.you ? "#7CFF6B" : "#FF7A6A", size: 0.8, life: 2 });
      game.sound(ev.you ? "clear" : "fail", 0.7);
      if (ev.you) game.postPulse({ bloom: 0.8 }, 0.8);
      break;
    case "end": game.sound(ev.won ? "cheer" : "over", 0.9); break;
  }
}

function finish(self, game) {
  self.ended = true;
  const st = self.match, you = st.tanks[0], arena = st.ai + 1;
  game.showControls(false);
  game.set("won", st.won);
  const lost = st.round - you.wins;
  if (st.won) {
    const stars = lost <= 0 ? 3 : lost <= 1 ? 2 : 1;
    const best = recordLevel(game, arena, stars, 100 - lost * 10 + you.kills, you.wins + "–" + lost + " rounds", false);
    game.set("resultTitle", stars === 3 ? "Flawless victory!" : "Victory!");
    game.set("resultStars", starLine(stars));
    game.set("resultLine1", "Rounds " + you.wins + "–" + lost + " · " + you.kills + " tanks destroyed" + (best ? " · new best!" : ""));
    game.set("resultLine2", "Stars: lose no round ★★★ · one ★★");
    game.set("canNext", arena < TANK_ARENAS.length);
  } else {
    const d = readProgress(game);
    while (d.s.length < arena) { d.s.push(0); d.b.push(""); d.v.push(null); }
    if (!(Number(d.s[arena - 1]) > 0) && you.wins > Number(d.v[arena - 1] || 0)) { d.v[arena - 1] = you.wins; d.b[arena - 1] = "Best: " + you.wins + " rounds"; game.set("progress", JSON.stringify(d)); }
    const champ = st.tanks.find((t) => t.wins >= (st.toWin || ROUNDS_TO_WIN));
    game.set("resultTitle", champ ? champ.name + " wins" : "Defeat");
    game.set("resultStars", starLine(0));
    game.set("resultLine1", "Rounds won: " + you.wins + " · tanks destroyed: " + you.kills);
    game.set("resultLine2", "Bank shells off walls round corners · keep moving");
    game.set("canNext", false);
  }
  game.wait(1.6, () => game.showScreen("Results"));
}

behaviour("Tank match", {
  settings: {},
  start(me, game) {
    const ai = Math.max(0, Math.min(TANK_ARENAS.length - 1, Math.floor(Number(game.get("level") || 1)) - 1));
    const st = this.match = newMatch(ai);
    this.pool = {}; this.ended = false; this.booms = []; this.fxBudget = 0;
    this.cam = game.find("Camera");
    // In a game feed a run is first to two rounds; the preview's tank drives itself (botThink), no controls.
    this.feedMode = (game.feed && game.feed.mode) || null;
    if (this.feedMode) { st.toWin = FEED_ROUNDS; game.set("kills", 0); }
    if (this.feedMode === "preview") { st.tanks[0].bot = true; game.showControls(false); }
    const m = st.maze;
    // The maze walls, from the hidden wall block.
    for (let r = 0; r < m.H; r++) for (let c = 0; c < m.W; c++) {
      if (!wallAt(m, c, r)) continue;
      const p = cellCentre(m, c, r);
      const a = game.spawn("Wall block", [p.x, p.y, -0.5]);
      if (a) { a.show(); a.setPosition(p.x, p.y, -0.5); a.setColor(WALL_TINTS[ai]); }
    }
    const floor = game.find("Floor");
    if (floor) { floor.setColor(FLOOR_TINTS[ai]); floor.setScale(m.W, m.H, 1); }
    // Scuff marks are faint shadows on the floor, not black bars.
    for (let i = 1; i <= 40; i++) { const s = game.find("Scuff " + i); if (s) s.setOpacity(0.25); }
    st.tanks.forEach((t, i) => {
      t.act = game.find("Tank " + (i + 1)); t.turretA = game.find("Tank " + (i + 1) + " turret"); t.shieldA = game.find("Tank " + (i + 1) + " shield"); t.hpA = game.find("Tank " + (i + 1) + " hp");
    });
    for (let i = st.tanks.length + 1; i <= 4; i++) for (const n of ["", " turret", " shield", " hp"]) { const a = game.find("Tank " + i + n); if (a) a.hide(); }
    if (this.cam) { const y0 = st.tanks[0]; this.cam.setPosition(clamp(y0.x, -m.W / 2 + ${VIEW.halfW} - 0.6, m.W / 2 - ${VIEW.halfW} + 0.6), clamp(y0.y - ${VIEW.lift}, -m.H / 2 + ${VIEW.halfH} - 2.2, m.H / 2 - ${VIEW.halfH} + 0.8), 10); }
    game.set("arenaName", (ai + 1) + " · " + st.A.name); game.set("rounds", roundsText(st)); game.set("roundText", "Round 1");
    game.set("won", false); game.set("canNext", false);
  },
  update(me, game, dt) {
    const st = this.match;
    if (this.ended) return;
    this.fxBudget = Math.min(4, this.fxBudget + dt * 12);
    if (this.feedMode === "preview") {
      // The preview keeps moving: short pauses between rounds.
      if (st.phase === "start" && st.phaseT > 0.3) st.phaseT = 0.3;
      if (st.phase === "end" && st.phaseT > 0.9) st.phaseT = 0.9;
      stepMatch(st, dt, null);
    } else {
      const drive = game.joystick("drive", { side: "left", radius: 54, color: "#FFFFFF" });
      const aim = game.joystick("aim", { side: "right", radius: 54, color: "#FFD23C" });
      stepMatch(st, dt, { mx: drive.x, my: drive.y, ax: aim.x, ay: aim.y, aiming: aim.power > 0.35 });
    }
    for (const t of st.tanks) {
      if (!t.act) continue;
      if (!t.alive) { t.act.hide(); if (t.turretA) t.turretA.hide(); if (t.shieldA) t.shieldA.hide(); if (t.hpA) t.hpA.hide(); continue; }
      t.act.show(); t.act.setPosition(t.x, t.y, 0); t.act.setRotation(0, 0, t.hull);
      if (t.turretA) { t.turretA.show(); t.turretA.setPosition(t.x, t.y, 0.1); t.turretA.setRotation(0, 0, t.aim); }
      if (t.shieldA) { if (t.shield > 0) { t.shieldA.show(); t.shieldA.setPosition(t.x, t.y, 0.3); } else t.shieldA.hide(); }
      if (t.hpA) { t.hpA.show(); t.hpA.setPosition(t.x, t.y + 0.62, 0.4); const txt = pips(t); if (txt !== t.shownPips) { t.shownPips = txt; t.hpA.setText(txt); } }
      t.act.setOpacity(t.fast > 0 && Math.floor(st.t * 12) % 2 ? 0.7 : 1);
    }
    for (const s of st.shells) { if (!s.act) s.act = grab(this, game, "Shell"); if (s.act) s.act.setPosition(s.x, s.y, 0.2); }
    for (const p of st.powers) { if (!p.act) { p.look = POWER_LOOK[p.kind]; p.act = grab(this, game, p.look); } if (p.act) { const k = 1 + Math.sin(st.t * 5) * 0.08; p.act.setPosition(p.x, p.y, 0.05); p.act.setScale(k, k, 1); } }
    for (const g of st.gone) if (g.act) { release(this, g.look, g.act); g.act = null; }
    st.gone.length = 0;
    for (const ev of st.events) react(this, game, ev);
    st.events.length = 0;
    for (let i = this.booms.length - 1; i >= 0; i--) { const b = this.booms[i]; b.t -= dt; if (b.t <= 0) { release(this, "Boom", b.a); this.booms.splice(i, 1); } }
    // The camera follows your tank (or, once you are out, the tank that is winning the round).
    const you = st.tanks[0];
    const focus = you.alive ? you : (st.tanks.find((t) => t.alive) || you);
    if (this.cam) {
      const m = st.maze, hw = m.W / 2, hh = m.H / 2;
      const cx = clamp(focus.x, -hw + ${VIEW.halfW} - 0.6, hw - ${VIEW.halfW} + 0.6), cy = clamp(focus.y - ${VIEW.lift}, -hh + ${VIEW.halfH} - 2.2, hh - ${VIEW.halfH} + 0.8);
      const p = this.cam.position || [0, 0, 10];
      this.cam.setPosition(p[0] + (cx - p[0]) * Math.min(1, dt * 6), p[1] + (cy - p[1]) * Math.min(1, dt * 6), 10);
    }
    if (st.over) finish(this, game);
  },
});
`;

// ---------- the project ----------

const POST: PostSettings = { enabled: true, bloom: 0.45, bloomThreshold: 0.7, vignette: 0.45, saturation: 1.12, contrast: 1.08, brightness: 1.0, fringing: 0, sharpen: 0.1 };
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFD23C', dim: '#D6DCC8', panel: 'rgba(20,26,16,0.88)', gold: '#FFD23C' };

/** A tank: hull with tracks (rotates with the hull), a turret with its barrel along +x, a shield bubble and HP pips. */
function tank(p: Project, i: number, at: Vec3): SceneObject[] {
  const color = TANK_COLORS[i];
  const hull = newObject('group', `Tank ${i + 1}`, at);
  hull.tags = i === 0 ? ['player', 'tank'] : ['tank'];
  hull.about = i === 0 ? 'Your tank\'s hull: the left stick drives it.' : `${TANK_NAMES[i]}, a bot tank.`;
  const part = (name: string, pos: Vec3, w: number, h: number, c: string, parent: SceneObject) => { const q = quad(name, pos, w, h, c, { parent: parent.id }); q.physics = undefined; q.ignoreTaps = true; return q; };
  const parts = [
    part(`Tank ${i + 1} track L`, [0, 0.33, 0], 0.86, 0.2, '#2A2A30', hull),
    part(`Tank ${i + 1} track R`, [0, -0.33, 0], 0.86, 0.2, '#2A2A30', hull),
    part(`Tank ${i + 1} body`, [0, 0, 0.01], 0.74, 0.54, color, hull),
    part(`Tank ${i + 1} nose`, [0.3, 0, 0.02], 0.12, 0.44, '#FFFFFF', hull),
  ];
  const turret = newObject('group', `Tank ${i + 1} turret`, [at[0], at[1], 0.1]);
  turret.about = 'The turret: the right stick aims it.';
  const dome = prim(`Tank ${i + 1} dome`, 'cylinder', [0, 0, 0.05], [0.42, 0.05, 0.42], color, { unlit: true, rot: [90, 0, 0] });
  dome.parent = turret.id;
  const ring = prim(`Tank ${i + 1} dome rim`, 'cylinder', [0, 0, 0.03], [0.5, 0.05, 0.5], '#1A1A20', { unlit: true, rot: [90, 0, 0] });
  ring.parent = turret.id;
  const barrel = part(`Tank ${i + 1} barrel`, [0.36, 0, 0.04], 0.5, 0.13, '#1A1A20', turret);
  const shield = sprite(`Tank ${i + 1} shield`, [at[0], at[1], 0.3], 1.3, 1.3, { asset: packImage(p, 'space-shield-bubble'), color: '#9FE8FF', visible: false, about: 'The shield bubble (two free hits).' });
  const hp = words(`Tank ${i + 1} hp`, '■■■', [at[0], at[1] + 0.62, 0.4], 0.26, color);
  hp.about = 'Hit points left.';
  return [hull, ...parts, turret, ring, dome, barrel, shield, hp];
}

function playScene(p: Project, script: { id: string; name: string }, hudId: string): Scene {
  const s = flatScene('Play', '#1A2014', VIEW.halfH, POST);
  s.about = 'The arena. The Tank match script builds this arena\'s maze from the wall block, drives the tanks and follows yours with the camera.';
  const cam = s.objects.find((o) => o.kind === 'camera')!;
  cam.about = 'Follows your tank (moved by the Tank match script).';
  const floor = quad('Floor', [0, 0, -1], 1, 1, TANK_ARENAS[0].floor, { about: 'The arena floor (sized and tinted per arena by the script).' });
  floor.physics = undefined; floor.ignoreTaps = true;
  const under = quad('Outside', [0, 0, -1.2], 80, 90, '#141A10', { about: 'The ground beyond the arena.' });
  under.physics = undefined; under.ignoreTaps = true;
  // Scuff marks on the floor (inside every arena).
  const marks: SceneObject[] = [];
  let seed = 9;
  const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  for (let i = 0; i < 40; i++) {
    const q = quad(`Scuff ${i + 1}`, [(r() * 2 - 1) * 6.5, (r() * 2 - 1) * 11.5, -0.9], 0.3 + r() * 0.9, 0.12 + r() * 0.25, '#000000', { rot: Math.round(r() * 180), batch: true });
    q.physics = undefined; q.ignoreTaps = true;
    marks.push(q);
  }
  const wall = sprite('Wall block', [0, -80, -0.5], 1, 1, { asset: packImage(p, 'tiles-brick-block'), batch: true, visible: false, about: 'Template: a wall block (the script builds the maze from it).' });
  wall.ignoreTaps = true;
  const shell = sprite('Shell', [0, -80, 0.2], 0.26, 0.26, { asset: packImage(p, 'space-plasma-ball'), color: '#FFE27A', batch: true, visible: false, about: 'Template: a shell (pooled): bounces off walls twice.' });
  const triple = sprite('Triple shot', [0, -80, 0.05], 0.7, 0.7, { asset: packImage(p, 'space-double-shot'), visible: false, about: 'Template: triple shot power-up (6 volleys of three).' });
  const shieldP = sprite('Shield pickup', [0, -80, 0.05], 0.7, 0.72, { asset: packImage(p, 'items-shield'), visible: false, about: 'Template: shield power-up (two free hits).' });
  const speedP = sprite('Speed pickup', [0, -80, 0.05], 0.52, 0.7, { asset: packImage(p, 'items-lightning'), visible: false, about: 'Template: speed power-up (8 s).' });
  const boom = animSprite(p, 'Boom', [0, -80, 0.6], 1.6, [{ name: 'boom', anim: 'explosion' }], { visible: false, about: 'Template: an explosion (pooled).' });
  for (const t of [shell, triple, shieldP, speedP, boom]) t.ignoreTaps = true;
  const most = Math.max(...TANK_ARENAS.map((a) => a.bots)) + 1;
  const tanks = Array.from({ length: most }, (_, i) => tank(p, i, [i * 2 - 2, -5, 0])).flat();
  const run = newObject('group', 'Match', [0, 0, 0]);
  run.about = 'Runs the match: the Tank match script.';
  run.behaviours = [newBehaviour('script', script.id, script.name, {})];
  s.objects.push(under, floor, ...marks, wall, shell, triple, shieldP, speedP, boom, ...tanks, run);
  s.hud = [hudId];
  s.rules = [saveProgressRule()];
  return s;
}

export function tankBrawlProject(): Project {
  const p = newProject('Tank Brawl', '2d');
  p.example = 'tankbrawl';
  p.settings.ui = { theme: 'arcade', primary: '#3D8BFF', accent: '#FFD23C', text: '#FFFFFF', panel: 'rgba(20,26,16,0.9)', radius: 14 };
  const lockArt = packArt('lock');
  p.assets = [lockArt];
  p.variables = [...progressVariables(), newVariable('arenaName', ''), newVariable('rounds', ''), newVariable('roundText', ''),
    // A game feed's live score: the tanks you destroyed.
    newVariable('kills', 0)];
  const script = newScript('Tank match', 'developer', TANK_MATCH_SOURCE);
  script.steps = [
    'Build this arena\'s maze from the wall block; tanks start in the corners (you bottom-left).',
    'Left thumb: drive (the hull turns the short way, backwards too). Right thumb: aim the turret, it fires while you hold it.',
    'Shells bounce off walls twice, then pop; your own shell can hit you after a bounce. Three hits destroy a tank.',
    'Power-ups appear every few seconds: triple shot, shield (two free hits), speed. Bots chase, aim, dodge and grab them.',
    'Last tank standing wins the round; first to three rounds wins the match. Stars by rounds lost.',
  ];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each arena tile from the saved progress: stars, best line, lock.', 'Tap an open arena to play it.'];
  picker.settings = [{ key: 'count', label: 'Arenas', value: TANK_ARENAS.length, min: 1, max: 12, step: 1 }];
  p.scripts = [script, picker];

  const hud = newScreen('Match HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: '{roundText}', anchor: 'top', align: 'left', color: '#FFFFFF' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'text', text: '{rounds}', anchor: 'top', align: 'center', size: 'small', color: '#FFD23C' }),
    el({ type: 'text', text: 'Left thumb drives · right thumb aims and fires', anchor: 'bottom', align: 'center', size: 'small', color: '#D6DCC8', showWhen: { name: 'roundText', op: 'eq', value: 'Round 1' } }),
  ];
  const pause = pauseScreen(COLORS, [el({ type: 'text', text: '{arenaName}', anchor: 'center', color: '#D6DCC8' }), el({ type: 'text', text: '{rounds}', anchor: 'center', size: 'small', color: '#FFD23C' })]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('Arenas', COLORS);
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    el({ type: 'spacer', anchor: 'top' }),
    el({ type: 'text', text: 'TANK BRAWL', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Bouncing shells · maze arenas · first to 3 rounds', anchor: 'top', color: '#FFD23C' }),
    el({ type: 'text', text: 'Left thumb drives · right thumb aims and fires · bank shots off the walls', anchor: 'bottom', size: 'small', color: '#D6DCC8' }),
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {totalStars} / {maxStars}', anchor: 'bottom', size: 'small', color: '#FFD23C' }),
  ];
  p.screens = [hud, pause, results, levelsHudScreen, menuScreen];

  const play = playScene(p, script, hud.id);
  const tiles = levelTiles(TANK_ARENAS.map((a) => a.name), {
    w: 5.6, h: 2.5, gap: 0.45, cols: 1, center: [0, -0.6], edge: '#FFFFFF', label: '#FFFFFF', stars: '#FFD23C', info: '#E6ECD8',
    labelSize: 0.5, starsSize: 0.5, infoSize: 0.32, labelY: 0.55, starsY: -0.3, infoY: -0.85, sub: { color: '#D6DCC8', size: 0.26, y: 0.12 },
  }, lockArt.id, TANK_ARENAS.map((a) => (a.bots === 1 ? 'A duel with one bot' : `Free-for-all with ${a.bots} bots`)));
  const levels = levelsScene('#1A2014', 8.2, { ...POST, bloom: 0.3 }, tiles, picker, { count: TANK_ARENAS.length, playScene: 'Play', tileColor: '#3D6B3A', doneColor: '#2F5A2E', lockedColor: '#2A3024', perfectColor: '#C99A1A' }, levelsHudScreen.id);

  // ---- menu: two tanks facing off across a few bricks ----
  const menu = flatScene('Menu', '#1A2014', 8.2, { ...POST, bloom: 0.5 });
  const mfloor = quad('Menu floor', [0, -2.2, -1], 9, 8, '#4A5A3A');
  mfloor.physics = undefined;
  const bricks = [[-1, -2.2], [0, -2.2], [1, -2.2], [-3.2, 0.6], [3.2, -5]].map(([x, y], i) => sprite(`Menu brick ${i + 1}`, [x, y, -0.5], 1, 1, { asset: packImage(p, 'tiles-brick-block'), batch: true }));
  const t1 = tank(p, 0, [0, -5, 0]), t2 = tank(p, 1, [0, 0.8, 0]);
  const rename = (list: SceneObject[], from: string, to: string) => { for (const o of list) o.name = o.name.replace(from, to); };
  rename(t1, 'Tank 1', 'Menu tank blue'); rename(t2, 'Tank 2', 'Menu tank red');
  t1[0].rotation = [0, 0, 90]; t2[0].rotation = [0, 0, -90];
  const tur1 = t1.find((o) => o.name.endsWith('turret'))!, tur2 = t2.find((o) => o.name.endsWith('turret'))!;
  tur1.position = [0, -5, 0.1]; tur1.rotation = [0, 0, 70]; tur2.position = [0, 0.8, 0.1]; tur2.rotation = [0, 0, -110];
  tur1.behaviours = [newBehaviour('builtin', 'spin', 'Spin', { speed: 25, axis: 'z' })];
  for (const o of [...t1, ...t2]) if (o.name.endsWith('shield')) o.visible = false;
  const counter = newObject('group', 'Star counter', [0, 0, 0]);
  counter.about = 'Runs the Level picker with no tiles here, so the menu can show the star total.';
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: TANK_ARENAS.length, playScene: 'Play' })];
  menu.objects.push(mfloor, ...bricks, ...t1, ...t2, counter);
  menu.hud = [menuScreen.id];
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'whoosh', volume: 0.4 })])];

  p.scenes = [menu, levels, play];
  p.start = menu.id;
  return p;
}
