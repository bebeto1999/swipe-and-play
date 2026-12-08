/**
 * Paint Grab: a top-down territory game. You are a little square on a big tiled floor with a patch
 * of land in your colour. Leave your land and you draw a trail behind you; get back to your land and
 * the trail, and everything it closes in, becomes yours. The rival squares do the same. Run into
 * someone's trail and you cut them off (they lose all their land and come back later); if one of
 * them touches your trail, or you trip over your own, the round is over. Paint the target share of
 * the floor to clear the level. Eight levels: more rivals, bigger targets, and the rivals grow bold
 * enough to hunt your trail. Stars: the faster you get there, the more.
 *
 * Built like the other examples: the floor and the territory are two sprites with the Paint grid
 * built-in (one texture each, however many cells); the player square, its eyes and name are scene
 * objects; rivals and their name tags are hidden templates the "Paint arena" developer script
 * spawns. The script keeps the trails, claims enclosed land with claimEnclosed, runs the rivals'
 * little plans (out, sideways, back home, now and then a hunt) and keeps the leaderboard.
 */
import { newBehaviour, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, Scene, SceneObject } from '../../core/schema';
import {
  LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, flatScene, levelTiles, levelsHud, levelsScene, packArt, pauseScreen, progressVariables, quad, resultsScreen,
  rule, saveProgressRule, when, words, type ScreenColors,
} from '../arcadekit';
import { RNG_JS, group, hidden, menuScreen } from './kit';

export const PAINT = {
  n: 48, cs: 0.45, speed: 7, turn: 460, botTurn: 330, home: 3, botHome: 2, grace: 3, respawn: 2.5, stick: 70, calm: 6, hunt: 3, stalk: 0.8,
};

/** Per level: rivals, the share of the floor to paint (%), how bold the rivals are (0..1), their speed (× yours), par time (s). */
export const PAINT_LEVELS = [
  { bots: 2, target: 20, aggr: 0, speed: 0.85, par: 45 },
  { bots: 3, target: 24, aggr: 0.1, speed: 0.86, par: 55 },
  { bots: 3, target: 28, aggr: 0.15, speed: 0.87, par: 60 },
  { bots: 4, target: 32, aggr: 0.2, speed: 0.88, par: 70 },
  { bots: 4, target: 36, aggr: 0.25, speed: 0.9, par: 80 },
  { bots: 5, target: 40, aggr: 0.3, speed: 0.91, par: 90 },
  { bots: 5, target: 45, aggr: 0.35, speed: 0.92, par: 100 },
  { bots: 6, target: 50, aggr: 0.4, speed: 0.94, par: 115 },
];

/** You first, then the rivals: name, land colour, body colour, trail colour (see-through). */
export const PAINT_UNITS = [
  { name: 'You', land: '#FF6B8B', body: '#E8385F', trail: '#FF6B8B99' },
  { name: 'Pip', land: '#4D9BFF', body: '#2C6FD6', trail: '#4D9BFF99' },
  { name: 'Zola', land: '#FFC93C', body: '#DDA000', trail: '#FFC93C99' },
  { name: 'Bix', land: '#34D17E', body: '#1FA35C', trail: '#34D17E99' },
  { name: 'Mango', land: '#B467FF', body: '#8A3FDB', trail: '#B467FF99' },
  { name: 'Kiko', land: '#FF9447', body: '#E06A1A', trail: '#FF944799' },
  { name: 'Rue', land: '#2CCFE8', body: '#119CB5', trail: '#2CCFE899' },
];

/** The Paint grid palette: 0 clear, 1..7 land, 8 clear, 9..15 trails (value = owner + 8). */
export function paintPalette(): string {
  return ['none', ...PAINT_UNITS.map((u) => u.land), 'none', ...PAINT_UNITS.map((u) => u.trail)].join(',');
}

export const PAINT_SOURCE = `// Paint arena: moves you and the rivals over the Board grid, lays trails, claims what a trail closes
// in (claimEnclosed), cuts whoever's trail gets crossed, runs the rivals' plans and the leaderboard.
const P = ${JSON.stringify(PAINT)};
const LEVELS = ${JSON.stringify(PAINT_LEVELS)};
const UNITS = ${JSON.stringify(PAINT_UNITS)};
${RNG_JS}${PROGRESS_JS}
const N = P.n, CS = P.cs, X0 = -N * CS / 2, TAU = Math.PI * 2;
const SPOTS = [[24, 24], [10, 10], [38, 38], [38, 10], [10, 38], [24, 8], [24, 40]];
const FEED_LEVELS = 3;
function wx(x) { return X0 + x * CS; }
function wrapA(a) { while (a > Math.PI) a -= TAU; while (a < -Math.PI) a += TAU; return a; }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

// ---- the board ----
function landOf(st, id) { return st.counts ? st.counts[id] || 0 : 0; }
function recount(st, game) {
  st.counts = st.board.cellCounts();
  const total = N * N;
  for (const u of st.units) u.land = st.counts[u.id] || 0;
  st.pct = st.me.land / total * 100;
  game.set("pct", Math.floor(st.pct * 10) / 10);
  game.set("painted", Math.floor(st.pct));
  game.set("pctBar", Math.min(100, Math.round(st.pct / st.L.target * 100)));
  const ranked = st.units.filter((u) => u.alive || u === st.me).sort((a, b) => b.land - a.land);
  for (let i = 0; i < 4; i++) {
    const u = ranked[i];
    game.set("lb" + (i + 1), u ? (i + 1) + ". " + u.name + "  " + (u.land / total * 100).toFixed(1) + "%" : "");
  }
  st.rank = ranked.indexOf(st.me) + 1;
}

// ---- units ----
function makeUnit(st, game, i) {
  const look = UNITS[i];
  const u = { id: i + 1, name: look.name, look, bot: i > 0, alive: true, x: 0, y: 0, c: -1, r: -1, ang: 0, want: 0,
    speed: P.speed * (i > 0 ? st.L.speed : 1), out: false, trail: [], land: 0, lastLand: [0, 0], pulse: 0, respawn: 0,
    brain: { phase: "home", dist: 0, d0: 0, side: 1, legOut: 4, legSide: 4, think: 0, mean: false, chase: null, timer: 0, blocks: 0 } };
  if (i === 0) { u.a = game.find("Player"); u.tag = game.find("Player name"); }
  else {
    u.a = game.spawn("Rival", [0, 0, 0.2]);
    u.tag = game.spawn("Rival name", [0, 0, 0.4]);
    if (u.a) u.a.setColor(look.body);
    if (u.tag) { u.tag.setText(look.name); u.tag.setColor(look.body); }
  }
  return u;
}
function placeHome(st, u, cx, cy, rad) {
  st.board.fillCells(cx - rad, cy - rad, cx + rad, cy + rad, u.id);
  u.x = cx + 0.5; u.y = cy + 0.5; u.c = cx; u.r = cy;
  u.lastLand = [u.x, u.y];
  u.ang = u.want = Math.atan2(N / 2 - cy, N / 2 - cx + 0.01);
  u.out = false; u.trail = [];
  u.brain.phase = "home"; u.brain.think = 0.6 + st.R() * 0.8;
}
function alive(st, id) { const u = st.byId[id]; return !!u && u.alive; }

function kill(st, game, u, how, by) {
  if (!u.alive || st.over) return;
  u.alive = false;
  // The trail melts away: each cell goes back to what it was (if its owner is still about).
  for (let k = u.trail.length - 1; k >= 0; k--) {
    const t = u.trail[k];
    if (st.board.getCell(t.c, t.r) === u.id + 8) st.board.setCell(t.c, t.r, t.prev >= 1 && t.prev <= 7 && !alive(st, t.prev) ? 0 : t.prev);
  }
  st.board.replaceCells(u.id + 8, 0);
  u.trail = []; u.out = false;
  const p = [wx(u.x), wx(u.y), 0.5];
  game.burst(p, { color: u.look.land, color2: "#FFFFFF", count: 34, speed: 5, shape: "square" });
  if (u.bot) {
    st.board.replaceCells(u.id, 0);
    if (u.a) u.a.hide();
    if (u.tag) u.tag.hide();
    u.respawn = P.respawn + st.R() * 2;
    if (by === st.me) {
      st.kills++; game.set("kills", st.kills);
      game.popText(how === "boxed" ? "BOXED IN!" : "CUT!", [p[0], p[1] + 0.9, 1], { color: "#FFFFFF", size: 0.8 });
      game.sound("smash", 0.8); game.shake(0.25, 0.25); game.vibrate(60);
    } else game.sound("pop", 0.4);
    recount(st, game);
  } else lose(st, game, how, by);
}

function respawn(st, game, u) {
  for (let k = 0; k < 40; k++) {
    const cx = 4 + Math.floor(st.R() * (N - 8)), cy = 4 + Math.floor(st.R() * (N - 8));
    if (Math.hypot(cx - st.me.x, cy - st.me.y) < 9) continue;
    let free = true;
    for (let r = cy - P.botHome; r <= cy + P.botHome && free; r++) for (let c = cx - P.botHome; c <= cx + P.botHome; c++) if (st.board.getCell(c, r) !== 0) { free = false; break; }
    if (!free) continue;
    u.alive = true;
    placeHome(st, u, cx, cy, P.botHome);
    if (u.a) u.a.show();
    if (u.tag) u.tag.show();
    u.pulse = 1;
    recount(st, game);
    return;
  }
  u.respawn = 1;
}

/** Back on your own land with a trail out: the trail and whatever it closes in become yours. */
function claim(st, game, u) {
  const before = u.land;
  const res = st.board.claimEnclosed(u.id, u.id + 8);
  u.out = false; u.trail = [];
  // Rivals whose trails were swallowed are boxed in.
  for (const k in res.from) {
    const v = Number(k);
    if (v > 8) { const o = st.byId[v - 8]; if (o && o !== u && o.alive) kill(st, game, o, "boxed", u); }
  }
  recount(st, game);
  if (st.over) return;
  for (const o of st.units) if (o !== u && o.alive && o.land === 0 && !o.out) kill(st, game, o, "wiped", u);
  if (st.over) return;
  const gain = (u.land - before) / (N * N) * 100;
  u.pulse = 1;
  if (u === st.me) {
    st.claims++; game.set("claims", st.claims);
    const big = gain >= 3;
    game.popText("+" + gain.toFixed(1) + "%", [wx(u.x), wx(u.y) + 0.9, 1], { color: big ? "#FFD23C" : "#FFFFFF", size: big ? 0.9 : 0.6 });
    game.sound(big ? "coin" : "point", big ? 0.8 : 0.5);
    game.burst([wx(u.x), wx(u.y), 0.5], { color: u.look.land, color2: "#FFFFFF", count: big ? 30 : 14, speed: big ? 5 : 3, shape: "star" });
    if (big) { game.shake(0.12, 0.2); game.vibrate(20); }
    if (st.pct >= st.L.target) win(st, game);
  }
}

/** Steps a unit into a cell. */
function enter(st, game, u, c, r) {
  u.c = c; u.r = r;
  const v = st.board.getCell(c, r);
  if (v === u.id) { u.lastLand = [c + 0.5, r + 0.5]; if (u.out) claim(st, game, u); return; }
  if (v === u.id + 8) {
    let k = u.trail.length - 1;
    while (k >= 0 && (u.trail[k].c !== c || u.trail[k].r !== r)) k--;
    if (k >= u.trail.length - P.grace) return;          // just turned round on it: forgiven
    kill(st, game, u, "self", null);
    return;
  }
  if (v > 8) {
    const vic = st.byId[v - 8];
    if (vic && vic.alive) { kill(st, game, vic, "cut", u); if (st.over || !u.alive) return; enter(st, game, u, c, r); return; }
  }
  if (!u.out) { u.out = true; u.brain.phase = u.brain.chase ? "chase" : "out"; u.brain.dist = 0; }
  u.trail.push({ c, r, prev: v < 0 || v > 8 ? 0 : v });
  st.board.setCell(c, r, u.id + 8);
}

/** Would a rival step here? (Polite ones go round other trails; nobody wants their own.) */
function mayEnter(st, u, c, r) {
  const v = st.board.getCell(c, r);
  if (v === u.id + 8) {
    let k = u.trail.length - 1;
    while (k >= 0 && (u.trail[k].c !== c || u.trail[k].r !== r)) k--;
    return k >= u.trail.length - P.grace;
  }
  if (v > 8) return u.brain.mean && st.byId[v - 8] === u.brain.prey;   // hunters cut only their prey
  return true;
}

function move(st, game, u, dt) {
  const rate = (u.bot ? P.botTurn : P.turn) * Math.PI / 180 * dt;
  const d = wrapA(u.want - u.ang);
  u.ang = wrapA(u.ang + clamp(d, -rate, rate));
  // A hunter first stalks (slow, its "!" showing), then goes at a touch under full speed.
  const sp = u.speed * dt * (u.bot && u.brain.phase === "chase" ? (u.brain.timer > P.hunt - P.stalk ? 0.35 : 0.9) : 1);
  let nx = u.x + Math.cos(u.ang) * sp, ny = u.y + Math.sin(u.ang) * sp;
  const hitWall = nx < 0.5 || ny < 0.5 || nx > N - 0.5 || ny > N - 0.5;
  nx = clamp(nx, 0.5, N - 0.5); ny = clamp(ny, 0.5, N - 0.5);
  if (hitWall && u.bot) u.brain.wall = true;
  const c = Math.floor(nx), r = Math.floor(ny);
  if (u.bot && (c !== u.c || r !== u.r) && (!mayEnter(st, u, c, r) || (c !== u.c && r !== u.r && !mayEnter(st, u, c, u.r)))) {
    // Turn away instead. Boxed in by its own trail for good, it goes anyway; never into another's.
    u.brain.blocks++;
    if (u.brain.blocks < 6 || st.board.getCell(c, r) !== u.id + 8) {
      u.ang = wrapA(u.ang + (u.brain.blocks < 6 ? u.brain.side * Math.PI / 2 : st.R() * TAU)); u.want = u.ang;
      if (u.out) { u.brain.phase = "home"; u.brain.chase = null; }
      return;
    }
  }
  u.brain.blocks = 0;
  u.x = nx; u.y = ny;
  if (c === u.c && r === u.r) return;
  if (c !== u.c && r !== u.r) { enter(st, game, u, c, u.r); if (!u.alive || st.over) return; }
  enter(st, game, u, c, r);
}

// ---- the rivals' plans: out, sideways, back, home (and now and then a hunt) ----
/**
 * The way home: the shortest walk over the cells (never onto the unit's own trail, and keeping off
 * the cells right beside it where it can) to the nearest cell of its land. Returns the point to
 * steer for, a couple of cells along that walk.
 */
function homeTarget(st, u) {
  const B = st.board, own = u.id, trail = u.id + 8, total = N * N;
  if (!st.dist) { st.dist = new Int32Array(total); st.prev = new Int32Array(total); }
  const dist = st.dist, prev = st.prev;
  dist.fill(1e9);
  const start = clamp(u.r, 0, N - 1) * N + clamp(u.c, 0, N - 1);
  const nearTrail = (c, r) => {
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) if ((dr || dc) && B.getCell(c + dc, r + dr) === trail) return true;
    return false;
  };
  const buckets = [[start]];
  dist[start] = 0; prev[start] = -1;
  let goal = -1;
  for (let d = 0; d < buckets.length && goal < 0; d++) {
    const list = buckets[d];
    if (!list) continue;
    for (const i of list) {
      if (dist[i] !== d) continue;
      const c = i % N, r = (i - c) / N;
      if (i !== start && B.getCell(c, r) === own) { goal = i; break; }
      for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nc = c + dc, nr = r + dr;
        if (nc < 0 || nr < 0 || nc >= N || nr >= N) continue;
        const v = B.getCell(nc, nr);
        if (v === trail) continue;
        const nd = d + 1 + (v !== own && nearTrail(nc, nr) ? 3 : 0);
        const j = nr * N + nc;
        if (nd < dist[j]) { dist[j] = nd; prev[j] = i; (buckets[nd] = buckets[nd] || []).push(j); }
      }
    }
  }
  if (goal < 0) return u.lastLand;
  const path = [];
  for (let i = goal; i !== start && i >= 0; i = prev[i]) path.push(i);
  path.reverse();
  const k = path[Math.min(path.length - 1, 1)];
  return [k % N + 0.5, Math.floor(k / N) + 0.5];
}
function room(x, y, m) { return x > m && y > m && x < N - m && y < N - m; }
function think(st, game, u, dt) {
  const b = u.brain, L = st.L;
  b.think -= dt;
  const spd = u.speed * dt;
  b.dist += spd;
  if (b.phase === "chase") {
    if ((b.timer -= dt) <= 0 || !b.chase || (b.prey && !b.prey.out)) { b.phase = u.out ? "home" : "idle"; b.chase = null; b.mean = false; b.prey = null; }
    else { u.want = Math.atan2(b.chase[1] + 0.5 - u.y, b.chase[0] + 0.5 - u.x); return; }
  }
  if (!u.out) {
    if (b.phase !== "leave") {
      // Pick a way out with room for the whole loop.
      for (let k = 0; k < 12; k++) {
        const a = Math.floor(st.R() * 8) * Math.PI / 4 + (st.R() - 0.5) * 0.4;
        const lo = 3 + st.R() * 4 + L.aggr * 3 + Math.min(4, u.land / 120), ls = 3 + st.R() * 5 + Math.min(4, u.land / 150);
        const side = st.R() < 0.5 ? 1 : -1;
        const ax = u.x + Math.cos(a) * (lo + 3), ay = u.y + Math.sin(a) * (lo + 3);
        const bx = ax + Math.cos(a + side * Math.PI / 2) * ls, by = ay + Math.sin(a + side * Math.PI / 2) * ls;
        if (room(ax, ay, 1.5) && room(bx, by, 1.5) || k === 11) { b.d0 = a; b.legOut = lo; b.legSide = ls; b.side = side; break; }
      }
      b.phase = "leave"; b.mean = false; b.chase = null;
    }
    u.want = b.d0;
  } else {
    const ahead = !room(u.x + Math.cos(u.ang) * 2, u.y + Math.sin(u.ang) * 2, 1);
    if (b.phase === "leave" || b.phase === "idle") { b.phase = "out"; b.dist = 0; }
    if (b.phase === "out" && (b.dist >= b.legOut || ahead || b.wall)) { b.phase = "side"; b.dist = 0; }
    else if (b.phase === "side" && (b.dist >= b.legSide || ahead || b.wall)) { b.phase = "back"; b.dist = 0; }
    else if (b.phase === "back" && (b.dist >= b.legOut + 1.5 || ahead || b.wall)) { b.phase = "home"; b.dist = 0; }
    b.wall = false;
    // Danger: someone close to a long trail sends it home.
    if (u.trail.length > 6) {
      for (const o of st.units) if (o !== u && o.alive && Math.hypot(o.x - u.x, o.y - u.y) < 3 + (1 - L.aggr) * 2) { b.phase = "home"; break; }
    }
    if (b.phase !== b.was) { b.homeT = 0; b.was = b.phase; }
    if (b.phase === "home" && (b.homeT = (b.homeT || 0) - dt) <= 0) { b.homeT = 0.1; b.home = homeTarget(st, u); }
    if (b.phase === "out") u.want = b.d0;
    else if (b.phase === "side") u.want = b.d0 + b.side * Math.PI / 2;
    else if (b.phase === "back") u.want = b.d0 + Math.PI;
    else { const h = b.home || u.lastLand; u.want = Math.atan2(h[1] - u.y, h[0] - u.x); }
  }
  // Now and then a bold rival hunts a trail nearby (yours most of all).
  if (b.think <= 0) {
    b.think = 0.45;
    if (L.aggr > 0 && st.t > P.calm && b.phase !== "chase" && st.R() < L.aggr * 0.35) {
      const reach = 3 + L.aggr * 4;
      let best = null, bd = reach, prey = null;
      for (const o of st.units) {
        if (o === u || !o.alive || !o.trail.length) continue;
        const w = o === st.me ? 1 : 0.6;
        for (let k = 0; k < o.trail.length; k += 2) {
          const t = o.trail[k], dd = Math.hypot(t.c + 0.5 - u.x, t.r + 0.5 - u.y) / w;
          if (dd < bd) { bd = dd; best = [t.c, t.r]; prey = o; }
        }
      }
      if (best) {
        b.phase = "chase"; b.chase = best; b.timer = P.hunt; b.mean = true; b.prey = prey;
        // A hunter shows itself: a "!" over its head and a whistle when it is after you.
        if (prey === st.me) { game.popText("!", [wx(u.x), wx(u.y) + 0.8, 1], { color: u.look.body, size: 0.9, life: 0.8 }); game.sound("whistle", 0.35); u.pulse = 1; }
      }
    }
  }
}

// ---- the feed's preview card plays itself ----
// It loops out the most open way, sideways, back and home (home early when a rival comes near or
// shows its "!"), the way a careful player paints.
function demoStep(st) {
  const me = st.me, B = st.board;
  const d = st.demoPlan || (st.demoPlan = { phase: "home", d0: 0, side: 1, dist: 0, last: [me.x, me.y], home: null, k: 0 });
  const own = (x, y) => B.getCell(Math.floor(x), Math.floor(y)) === me.id;
  d.dist += Math.hypot(me.x - d.last[0], me.y - d.last[1]);
  d.last = [me.x, me.y];
  if (!me.out) {
    if (d.phase !== "leave") {
      // The way out with the most unpainted floor ahead.
      let best = -1;
      for (let k = 0; k < 16; k++) {
        const a = k * Math.PI / 8;
        let free = 0;
        for (let s = 1; s <= 14; s++) {
          const x = me.x + Math.cos(a) * s, y = me.y + Math.sin(a) * s;
          if (!room(x, y, 1.5)) { if (s === 1) free = -1; break; }
          if (!own(x, y)) free += B.getCell(Math.floor(x), Math.floor(y)) === 0 ? 1 : 0.3;
        }
        if (free > best) { best = free; d.d0 = a; }
      }
      d.side = room(me.x + Math.cos(d.d0 + Math.PI / 2) * 8, me.y + Math.sin(d.d0 + Math.PI / 2) * 8, 2) ? 1 : -1;
      d.phase = "leave";
    }
    me.want = d.d0; d.home = null;
    return;
  }
  const near = st.units.some((o) => o !== me && o.alive && (Math.hypot(o.x - me.x, o.y - me.y) < 6
    || (o.brain.phase === "chase" && o.brain.prey === me)
    || me.trail.some((t, k) => k % 2 === 0 && Math.hypot(o.x - t.c - 0.5, o.y - t.r - 0.5) < 5)));
  const leg = 6 + Math.min(4, st.pct / 6);
  if (d.phase === "leave") { d.phase = "out"; d.dist = 0; }
  const ahead = !room(me.x + Math.cos(me.ang) * 2, me.y + Math.sin(me.ang) * 2, 1);
  if (d.phase === "out" && (d.dist >= leg || ahead)) { d.phase = "side"; d.dist = 0; }
  else if (d.phase === "side" && (d.dist >= leg || ahead)) { d.phase = "back"; d.dist = 0; }
  else if (d.phase === "back" && (d.dist >= leg + 2 || ahead)) d.phase = "home";
  if (near) d.phase = "home";
  if (d.phase === "out") me.want = d.d0;
  else if (d.phase === "side") me.want = d.d0 + d.side * Math.PI / 2;
  else if (d.phase === "back") me.want = d.d0 + Math.PI;
  else {
    if (d.k++ % 5 === 0 || !d.home) d.home = homeTarget(st, me);
    me.want = Math.atan2(d.home[1] - me.y, d.home[0] - me.x);
  }
}

// ---- winning and losing ----
function stars(st) { const par = st.L.par; return st.t <= par ? 3 : st.t <= par * 1.6 ? 2 : 1; }
function win(st, game) {
  if (st.over) return;
  st.over = true; st.won = true;
  const s = stars(st), secs = Math.round(st.t);
  const best = recordLevel(game, st.level, s, secs, secs + " s", true);
  game.set("won", true);
  game.set("resultTitle", s === 3 ? "Painted it!" : "Level " + st.level + " clear!");
  game.set("resultStars", starLine(s));
  game.set("resultLine1", st.pct.toFixed(1) + "% in " + secs + " s" + (best ? " · new best!" : ""));
  game.set("resultLine2", st.kills + " rivals cut · ★★★ under " + st.L.par + " s");
  // A game feed's run is the first FEED_LEVELS levels (settings.feed.results goes on while canNext).
  game.set("canNext", st.level < (game.feed.mode ? FEED_LEVELS : LEVELS.length));
  game.sound("cheer", 0.9); game.wait(0.25, () => game.sound("clear", 0.8));
  game.flash("#FFFFFF", 0.2);
  const p = [wx(st.me.x), wx(st.me.y), 1];
  for (let i = 0; i < 6; i++) game.wait(i * 0.12, () => game.burst([p[0] + game.random(-2, 2), p[1] + game.random(-2, 2), 1], { color: game.pick(["#FFD23C", st.me.look.land, "#FFFFFF"]), color2: "#FFFFFF", count: 26, speed: 6, shape: "star" }));
  game.popText("LEVEL CLEAR", [p[0], p[1] + 1.5, 1], { color: "#FFD23C", size: 1, life: 1.5 });
  game.wait(1.6, () => game.showScreen("Results"));
}
function lose(st, game, how, by) {
  if (st.over) return;
  st.over = true; st.won = false; st.how = how; st.by = by ? by.name : "";
  const words = { cut: "Cut off!", self: "Tripped on your trail!", boxed: "Boxed in!", wiped: "Land lost!" };
  game.set("won", false);
  game.set("resultTitle", words[how] || "Out!");
  game.set("resultStars", starLine(0));
  game.set("resultLine1", st.pct.toFixed(1) + "% of " + st.L.target + "%");
  game.set("resultLine2", how === "self" ? "Your own trail is a wall too: loop wide, come home"
    : (st.by ? st.by + " got you · " : "") + "watch for the \\"!\\" and head home");
  game.set("canNext", false);
  game.sound("over", 0.9); game.shake(0.35, 0.4); game.flash("#FF2D4A", 0.3); game.vibrate(150);
  if (st.me.a) game.tween(st.me.a, { scale: 0.01 }, 0.4, { ease: "in" });
  game.slowMotion(0.4, 0.8);
  game.wait(1.2, () => game.showScreen("Results"));
}

behaviour("Paint arena", {
  settings: { level: 0 },
  start(me, game) {
    const st = this;
    const level = clamp(Math.floor(Number(st.level || game.get("level") || 1)), 1, LEVELS.length);
    st.level = level; st.L = LEVELS[level - 1];
    st.R = rng(level * 4243 + 99);
    st.board = game.find("Board");
    st.t = 0; st.over = false; st.won = false; st.kills = 0; st.claims = 0; st.pct = 0; st.rank = 1;
    st.stick = null; st.demoPlan = null;
    st.core = { homeTarget: (u) => homeTarget(st, u) };
    // In a game feed an upward drag is the feed's swipe: there a tap points the square.
    if (game.feed.mode) game.set("steerHint", "Tap where to go · leave your land, loop back to paint it");
    // The checkered floor.
    const floor = game.find("Floor");
    if (floor && floor.setCell) for (let r = 0; r < N / 2; r++) for (let c = 0; c < N / 2; c++) if ((c + r) % 2) floor.setCell(c, r, 1);
    st.board.clearGrid(0);
    st.units = []; st.byId = {};
    for (let i = 0; i <= st.L.bots; i++) { const u = makeUnit(st, game, i); st.units.push(u); st.byId[u.id] = u; }
    st.me = st.units[0];
    for (const [i, u] of st.units.entries()) {
      const s = SPOTS[i], j = i ? Math.floor(st.R() * 5) - 2 : 0;
      placeHome(st, u, s[0] + j, s[1] - j, i ? P.botHome : P.home);
    }
    st.me.ang = st.me.want = Math.PI / 2;
    recount(st, game);
    game.set("level", level); game.set("levelName", "Level " + level); game.set("target", st.L.target);
    game.set("won", false); game.set("canNext", false); game.set("kills", 0); game.set("claims", 0); game.set("timeText", "0:00");
    game.popText("PAINT " + st.L.target + "%", [wx(st.me.x), wx(st.me.y) + 1.6, 1], { color: "#FFFFFF", size: 0.8, life: 1.4 });
    game.sound("whoosh", 0.5);
    draw(st, game, 0);
  },
  update(me, game, dt) {
    const st = this;
    dt = Math.min(dt, 0.05);
    if (!st.over) {
      st.t += dt;
      const sec = Math.floor(st.t);
      if (sec !== st.shown) { st.shown = sec; game.set("timeText", Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0")); }
      if (game.feed.mode === "preview") demoStep(st);
      for (const u of st.units) {
        if (st.over) break;
        if (!u.alive) { if (u.bot && (u.respawn -= dt) <= 0) respawn(st, game, u); continue; }
        if (u.bot) think(st, game, u, dt);
        move(st, game, u, dt);
      }
    }
    draw(st, game, dt);
  },
  on: {
    pointerDown(me, game, p) { if (game.feed.mode !== "preview") this.stick = { x: p.x, y: p.y, moved: false }; },
    pointerMove(me, game, p) {
      const s = this.stick;
      if (!s || this.over) return;
      const dx = p.x - s.x, dy = p.y - s.y, d = Math.hypot(dx, dy);
      if (d < 10) return;
      s.moved = true;
      this.me.want = Math.atan2(-dy, dx);
      // A floating stick: the centre follows the finger, so turning back is quick.
      if (d > P.stick) { s.x = p.x - dx / d * P.stick; s.y = p.y - dy / d * P.stick; }
    },
    pointerUp(me, game, p) {
      const s = this.stick;
      this.stick = null;
      // In a game feed a tap points the square at that spot (a cancelled release is the feed's swipe: nothing).
      if (game.feed.mode === "play" && s && !s.moved && p && !p.cancelled && p.world && !this.over) this.me.want = Math.atan2(p.world[1] - wx(this.me.y), p.world[0] - wx(this.me.x));
    },
    keyDown(me, game, key) {
      if (game.feed.mode === "preview") return;
      const a = { ArrowRight: 0, d: 0, ArrowUp: 90, w: 90, ArrowLeft: 180, a: 180, ArrowDown: -90, s: -90 }[key];
      if (a !== undefined && !this.over) this.me.want = a * Math.PI / 180;
    },
  },
});

/** The squares, their name tags and the camera following you. */
function draw(st, game, dt) {
  for (const u of st.units) {
    if (!u.alive) continue;
    u.pulse = Math.max(0, u.pulse - dt * 3);
    const s = 1 + u.pulse * 0.35, x = wx(u.x), y = wx(u.y);
    if (u.a && !(st.over && u === st.me && !st.won)) { u.a.setPosition(x, y, 0.2); u.a.setRotation(0, 0, u.ang * 180 / Math.PI - 90); u.a.setScale(s, s, 1); }
    if (u.tag) u.tag.setPosition(x, y + 0.62, 0.4);
  }
  const cam = game.camera;
  if (cam) {
    const tx = wx(st.me.x), ty = wx(st.me.y) + 0.8;
    st.cx = st.cx === undefined ? tx : st.cx + (tx - st.cx) * Math.min(1, dt * 6);
    st.cy = st.cy === undefined ? ty : st.cy + (ty - st.cy) * Math.min(1, dt * 6);
    cam.setPosition(st.cx, st.cy, 10);
  }
}
`;

// ---------- the project ----------

const POST: PostSettings = { enabled: true, bloom: 0.15, bloomThreshold: 0.85, vignette: 0.18, saturation: 1.08, contrast: 1.04, brightness: 1.0, fringing: 0, sharpen: 0.1 };
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFD23C', dim: '#E3E8F5', panel: 'rgba(32,36,64,0.88)', gold: '#FFD23C' };
const BG = '#B9C3DB';
const FLOOR = '#EEF2F8';
const SIZE = PAINT.n * PAINT.cs;

/** A square with a soft shadow and two eyes looking the way it goes (+y before turning). */
function square(name: string, color: string, about: string): SceneObject[] {
  const body = quad(name, [0, 0, 0.2], 0.62, 0.62, color, { about });
  const parts: SceneObject[] = [
    quad(`${name} shadow`, [0.06, -0.08, -0.05], 0.66, 0.66, '#5A6488', { parent: body.id, ignoreTaps: true }),
    quad(`${name} shine`, [-0.12, 0.12, 0.01], 0.2, 0.2, '#FFFFFF', { parent: body.id, ignoreTaps: true }),
    quad(`${name} eye left`, [-0.13, 0.14, 0.02], 0.17, 0.2, '#FFFFFF', { parent: body.id, ignoreTaps: true }),
    quad(`${name} eye right`, [0.13, 0.14, 0.02], 0.17, 0.2, '#FFFFFF', { parent: body.id, ignoreTaps: true }),
    quad(`${name} pupil left`, [-0.13, 0.18, 0.03], 0.08, 0.1, '#1E2340', { parent: body.id, ignoreTaps: true }),
    quad(`${name} pupil right`, [0.13, 0.18, 0.03], 0.08, 0.1, '#1E2340', { parent: body.id, ignoreTaps: true }),
  ];
  // The shine would hide the left eye: keep it small, in the lower corner instead.
  parts[1].position = [-0.17, -0.17, 0.01];
  parts[1].sprite!.width = 0.1; parts[1].sprite!.height = 0.1;
  return [body, ...parts];
}

function arenaScene(name: string): Scene {
  const s = flatScene(name, BG, 6.6, POST);
  return s;
}

export function paintGrabProject(): Project {
  const p = newProject('Paint Grab', '2d');
  p.example = 'paintgrab';
  p.settings.ui = { theme: 'candy', primary: '#E8385F', accent: '#FFD23C', text: '#FFFFFF', panel: 'rgba(32,36,64,0.9)' };
  const lockArt = packArt('lock');
  p.assets = [lockArt];
  p.variables = [
    ...progressVariables(),
    newVariable('pct', 0), newVariable('pctBar', 0), newVariable('target', 20), newVariable('levelName', ''), newVariable('timeText', '0:00'),
    newVariable('kills', 0), newVariable('claims', 0), newVariable('painted', 0),
    newVariable('steerHint', 'Drag to steer · leave your land, loop back to paint it'),
    newVariable('lb1', ''), newVariable('lb2', ''), newVariable('lb3', ''), newVariable('lb4', ''),
  ];

  const script = newScript('Paint arena', 'developer', PAINT_SOURCE);
  script.steps = [
    'Give you and each rival a patch of land on the Board (a Paint grid: value = owner, owner + 8 = their trail).',
    'Drag to steer (a floating stick); everyone keeps moving. Off your land you leave a trail.',
    'Back on your land: claimEnclosed turns the trail and everything it closes in into your land.',
    'Cross a rival\'s trail and they are cut (their land goes, they come back later). A rival on your trail, or you on your own, ends the round.',
    'Rivals loop out and back; on later levels they hunt nearby trails. Paint the target share to clear the level; faster, more stars.',
  ];
  script.settings = [{ key: 'level', label: 'Play this level (0 = the chosen one)', value: 0, min: 0, max: PAINT_LEVELS.length, step: 1 }];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each level tile from the saved progress: stars, best time, lock.', 'Tap an open level to play it.'];
  picker.settings = [{ key: 'count', label: 'Levels', value: PAINT_LEVELS.length, min: 1, max: 40, step: 1 }];
  p.scripts = [script, picker];

  // ---- screens ----
  const hud = newScreen('Paint HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: '{levelName}', anchor: 'top', align: 'left', color: '#2A3050' }),
    el({ type: 'text', text: '{pct}% / {target}%', anchor: 'top', align: 'center', size: 'big', color: '#E8385F' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'bar', bind: 'pctBar', max: 100, anchor: 'top', align: 'center', color: '#E8385F' }),
    el({ type: 'text', text: '{lb1}', anchor: 'top', align: 'right', size: 'small', color: '#2A3050' }),
    el({ type: 'text', text: '{lb2}', anchor: 'top', align: 'right', size: 'small', color: '#2A3050' }),
    el({ type: 'text', text: '{lb3}', anchor: 'top', align: 'right', size: 'small', color: '#2A3050' }),
    el({ type: 'text', text: '{lb4}', anchor: 'top', align: 'right', size: 'small', color: '#2A3050' }),
    el({ type: 'text', text: '⏱ {timeText}', anchor: 'top', align: 'left', size: 'small', color: '#2A3050' }),
    el({ type: 'text', text: '{steerHint}', anchor: 'bottom', color: '#2A3050', showWhen: { name: 'claims', op: 'lt', value: 2 } }),
    el({ type: 'text', text: 'Cross a rival\'s trail to cut them · keep yours safe', anchor: 'bottom', size: 'small', color: '#4A5375', showWhen: { name: 'claims', op: 'lt', value: 2 } }),
  ];
  const pause = pauseScreen(COLORS, [el({ type: 'text', text: '{levelName} · {pct}% of {target}%', anchor: 'center', color: COLORS.dim })]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('Levels', { ...COLORS, text: '#2A3050', dim: '#4A5375', gold: '#C98A00' });
  const menuHud = menuScreen({
    title: ['PAINT', 'GRAB'], tagline: 'Loop out, come home, the land is yours.',
    how: ['Drag to steer your square', 'Cross a rival\'s trail to cut them', '★ {totalStars} / {maxStars}'],
    play: 'Play', playScene: 'Levels',
  }, { ...COLORS, text: '#2A3050', dim: '#4A5375', accent: '#E8385F' });
  p.screens = [hud, pause, results, levelsHudScreen, menuHud];

  // ---- play ----
  const play = arenaScene('Play');
  play.about = 'The arena: a tiled floor, the Board (a Paint grid holding everyone\'s land and trails), your square and the walls. The Arena object runs the Paint arena script, which spawns the rivals.';
  const floor = quad('Floor', [0, 0, 0], SIZE, SIZE, FLOOR, { about: 'The floor; a Paint grid draws the checkers on it.' });
  floor.behaviours = [newBehaviour('builtin', 'paintGrid', 'Paint grid', { cols: PAINT.n / 2, rows: PAINT.n / 2, colors: 'none,#E2E7F1', smooth: false })];
  floor.ignoreTaps = true;
  const under = quad('Floor colour', [0, 0, -0.02], SIZE, SIZE, FLOOR, { ignoreTaps: true, about: 'The floor colour under the checkers.' });
  const board = quad('Board', [0, 0, 0.05], SIZE, SIZE, '#FFFFFF', { about: 'Everyone\'s land and trails: a Paint grid, one cell per square of floor.' });
  board.behaviours = [newBehaviour('builtin', 'paintGrid', 'Paint grid', { cols: PAINT.n, rows: PAINT.n, colors: paintPalette(), smooth: false })];
  board.ignoreTaps = true;
  const t = 0.5, h = SIZE / 2 + t / 2;
  const walls = [
    quad('Wall top', [0, h, 0.1], SIZE + 2 * t, t, '#8F9BBD', { ignoreTaps: true }),
    quad('Wall bottom', [0, -h, 0.1], SIZE + 2 * t, t, '#8F9BBD', { ignoreTaps: true }),
    quad('Wall left', [-h, 0, 0.1], t, SIZE, '#8F9BBD', { ignoreTaps: true }),
    quad('Wall right', [h, 0, 0.1], t, SIZE, '#8F9BBD', { ignoreTaps: true }),
  ];
  walls.forEach((w) => { w.about = 'The arena wall: nobody gets past it.'; });
  const player = square('Player', PAINT_UNITS[0].body, 'You. The Paint arena script moves you the way you drag.');
  const playerName = words('Player name', 'You', [0, 0.62, 0.4], 0.32, PAINT_UNITS[0].body);
  const rival = square('Rival', '#2C6FD6', 'a rival square (the script colours it).');
  rival[0].visible = false; rival[0].position = [0, -60, 0.2]; rival[0].about = 'Template: a rival square (the script colours it and moves it).'; rival[0].ignoreTaps = true;
  const rivalName = hidden(words('Rival name', 'Rival', [0, 0, 0.4], 0.3, '#2C6FD6'), 'a rival\'s name tag.');
  const arena = group('Arena', [0, 0, 0], 'Runs the Paint arena script.');
  arena.behaviours = [newBehaviour('script', script.id, script.name, { level: 0 })];
  play.objects.push(under, floor, board, ...walls, ...player, playerName, ...rival, rivalName, arena);
  play.hud = [hud.id];
  play.rules = [saveProgressRule()];

  // ---- levels ----
  const tiles = levelTiles(PAINT_LEVELS.map((l, i) => `${i + 1}`), {
    w: 2.3, h: 1.9, gap: 0.3, cols: 2, center: [0, -0.4], edge: '#FFFFFF', label: '#FFFFFF', stars: '#FFE27A', info: '#FFFFFF',
    labelSize: 0.6, starsSize: 0.38, infoSize: 0.26, labelY: 0.38, starsY: -0.22, infoY: -0.62,
  }, lockArt.id);
  const levelDecor = PAINT_LEVELS.map((l, i) => words(`Level ${i + 1} goal`, `${l.target}% · ${l.bots} rivals`, [0, 0, 0], 0.2, '#2A3050'));
  // Put each goal line just under its tile.
  levelDecor.forEach((d, i) => {
    const tile = tiles.find((o) => o.name === `Level ${i + 1}`)!;
    d.position = [tile.position[0], tile.position[1] - 1.12, 0.02];
  });
  const levels = levelsScene(BG, 6.6, POST, tiles, picker, { count: PAINT_LEVELS.length, playScene: 'Play', tileColor: '#E8385F', doneColor: '#2FA56B', lockedColor: '#8F9BBD', perfectColor: '#E0A100' }, levelsHudScreen.id, levelDecor);

  // ---- menu: a painted floor with squares going about ----
  const menu = arenaScene('Menu');
  menu.about = 'The title: a floor painted in everyone\'s colours, a rival sliding along its trail, your square in the middle.';
  const deco: SceneObject[] = [quad('Menu floor', [0, 0, 0], 14, 20, FLOOR, { ignoreTaps: true })];
  const blocks: Array<[number, number, number, number, string]> = [
    [-2.2, 3.4, 3.6, 2.8, PAINT_UNITS[1].land], [2.4, 2.2, 2.6, 3.4, PAINT_UNITS[2].land], [-1.8, -3.6, 3.2, 2.4, PAINT_UNITS[3].land],
    [0.2, -0.3, 2.4, 2.4, PAINT_UNITS[0].land], [2.6, -4.2, 2.0, 2.0, PAINT_UNITS[4].land],
  ];
  blocks.forEach(([x, y, w, hh, c], i) => deco.push(quad(`Menu land ${i + 1}`, [x, y, 0.05], w, hh, c, { ignoreTaps: true })));
  deco.push(quad('Menu trail', [1.25, 0.9, 0.06], 0.45, 2.0, PAINT_UNITS[0].trail.slice(0, 7), { ignoreTaps: true }));
  deco.push(quad('Menu trail 2', [0.1, 1.7, 0.06], 2.3, 0.45, PAINT_UNITS[0].trail.slice(0, 7), { ignoreTaps: true }));
  const mplayer = square('Menu square', PAINT_UNITS[0].body, 'Your square, bobbing.');
  mplayer[0].position = [-1.0, 1.7, 0.2];
  mplayer[0].rotation = [0, 0, 90];
  mplayer[0].behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.12, speed: 2.2 })];
  const mrival = square('Menu rival', PAINT_UNITS[1].body, 'A rival sliding up and down beside its land (Back and forth built-in).');
  mrival[0].position = [-4.4, 1.4, 0.2];
  mrival[0].behaviours = [newBehaviour('builtin', 'shuttleMove', 'Back and forth', { dx: 0, dy: 3.6, dz: 0, seconds: 2.2, pause: 0.4, ease: 'smooth' })];
  const rtrail = quad('Menu rival trail', [-4.4, 3.2, 0.06], 0.45, 3.6, PAINT_UNITS[1].trail.slice(0, 7), { ignoreTaps: true });
  const counter = group('Star counter', [0, 0, 0], 'Runs the Level picker with no tiles here, so the menu can show the star total.');
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: PAINT_LEVELS.length, playScene: 'Play' })];
  menu.objects.push(...deco, rtrail, ...mplayer, ...mrival, counter);
  menu.hud = [menuHud.id];
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [menu, levels, play];
  p.start = menu.id;
  return p;
}
