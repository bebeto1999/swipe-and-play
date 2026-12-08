/**
 * Big Head Soccer: one against one, side on, two players with enormous heads and a bouncy ball.
 * Hold ◀ ▶ to run, JUMP to jump, KICK to swing your boot; head the ball, volley it, bounce it off the
 * crossbar. Every touch and every second fills your power bar: when it is full your next kick is a
 * flaming power shot that knocks the keeper back into his own net. Ninety seconds a match (a golden
 * goal if it is level), six opponents from the group games to the final.
 *
 * Built the way a studio user would: the stadium, the goals with their nets, the two characters
 * (head, hair, eyes, kit, boots), the ball (the library football picture) and the thumb pads are
 * scene objects; the play script runs a small fixed-step match (BHS_CORE: circle collisions for
 * heads, bodies, the ball and the crossbars, kicks, power shots, the computer player) and moves the
 * art. The computer runs the same input code as you, with its reaction time, speed and aim.
 */
import { newBehaviour, newObject, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, Scene, SceneObject } from '../../core/schema';
import { LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, flatScene, levelTiles, levelsHud, levelsScene, packArt, pauseScreen, progressVariables, quad, resultsScreen, rule, saveProgressRule, when, words, type ScreenColors } from '../arcadekit';
import { packImage } from '../levelkit';
import { disc, flat, group } from './kit';

export interface BhsOpponent { name: string; round: string; skin: string; hair: string; style: HairStyle; kit: string; kit2: string; spd: number; think: number; err: number; jumpy: number; kickRate: number; look: number }
type HairStyle = 'flat' | 'spiky' | 'afro' | 'mohawk' | 'bald' | 'pony' | 'band';

/** The cup: three group games, then the knockout rounds. Each one runs faster, reads the ball sooner and aims better. */
export const BHS_OPPONENTS: BhsOpponent[] = [
  { name: 'Pip Puddle', round: 'Group game 1', skin: '#F2C9A0', hair: '#E3A33B', style: 'flat', kit: '#F2C12E', kit2: '#1C3D6E', spd: 0.52, think: 0.42, err: 1.4, jumpy: 0.12, kickRate: 0.4, look: 0.06 },
  { name: 'Bruno Boulder', round: 'Group game 2', skin: '#C98E62', hair: '#2B1B12', style: 'bald', kit: '#2E7D32', kit2: '#F4F1E6', spd: 0.68, think: 0.27, err: 0.85, jumpy: 0.35, kickRate: 0.6, look: 0.18 },
  { name: 'Kiki Swift', round: 'Group game 3', skin: '#F5D3B8', hair: '#B5121B', style: 'pony', kit: '#FF7A1A', kit2: '#1A1A1A', spd: 0.76, think: 0.21, err: 0.65, jumpy: 0.5, kickRate: 0.7, look: 0.22 },
  { name: 'Duke Dynamo', round: 'Quarter-final', skin: '#8D5A3B', hair: '#111111', style: 'mohawk', kit: '#6A1B9A', kit2: '#FFD23C', spd: 0.84, think: 0.16, err: 0.45, jumpy: 0.65, kickRate: 0.8, look: 0.26 },
  { name: 'Mina Volt', round: 'Semi-final', skin: '#E8B48A', hair: '#3A2A6E', style: 'afro', kit: '#00A3A3', kit2: '#FFFFFF', spd: 0.92, think: 0.12, err: 0.3, jumpy: 0.8, kickRate: 0.9, look: 0.3 },
  { name: 'El Gigante', round: 'Final', skin: '#B97A52', hair: '#1B1B1B', style: 'band', kit: '#D7263D', kit2: '#FFFFFF', spd: 1.0, think: 0.08, err: 0.18, jumpy: 0.9, kickRate: 1, look: 0.34 },
];

/** Crossbar height (the goal mouth): a little above head height. */
const GOAL_H = 3.1;

const YOU_LOOK = { name: 'Rico Rocket', skin: '#E8B48A', hair: '#5A3A22', style: 'spiky' as HairStyle, kit: '#1F6FEB', kit2: '#FFFFFF' };

export const BHS_CORE = `// ---- Big Head Soccer core: the pitch, two big-headed players, the ball, goals, the computer ----
// Units: x across (the left goal line at -GOAL_X, the right at GOAL_X), y up (the grass at 0).
// You (player 0) defend the left goal and shoot right; the rival (player 1) the other way.
const DT = 1 / 120, BALL_R = 0.45, HEAD_R = 0.85, HEAD_Y = 1.45, BODY_R = 0.5, BODY_Y = 0.55;
const GOAL_X = 7, BAR_Y = ${GOAL_H}, BACK_X = 8.4, CEIL = 16, MATCH = 90, GOLDEN = 45;
const WALK = 6.5, JUMP_V = 11.5, P_GRAV = 30, B_GRAV = 15, KICK_T = 0.24, POWER_FILL = 12;
const OPPONENTS = ${JSON.stringify(BHS_OPPONENTS)};
const STRONG = { spd: 1.0, think: 0.05, err: 0.08, jumpy: 0.95, kickRate: 1, look: 0.3 };

function rngOf(seed) {
  let s = (seed >>> 0) || 1;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }

function newPlayer(side) { return { side, x: side * 4, y: 0, vx: 0, vy: 0, ground: true, kickT: -1, kicked: false, prevKick: false, power: 0, stun: 0, ai: null }; }

function newMatch(level, seed) {
  const n = clamp(Math.floor(level || 1), 1, OPPONENTS.length);
  const m = { level: n, A: OPPONENTS[n - 1], rng: rngOf(seed || 1), t: 0, clock: MATCH, you: 0, them: 0, phase: "kickoff", timer: 1.2, golden: false, over: false, events: [], P: [newPlayer(-1), newPlayer(1)], ball: null, shots: [0, 0], powers: [0, 0] };
  kickoff(m);
  return m;
}

function kickoff(m) {
  m.ball = { x: 0, y: 7, vx: (m.rng() - 0.5) * 1.5, vy: 0, spin: 0, rot: 0, power: 0, last: -1, ignore: null };
  for (const p of m.P) { p.x = p.side * 4; p.y = 0; p.vx = 0; p.vy = 0; p.ground = true; p.kickT = -1; p.stun = 0; p.ai = null; }
  m.phase = "kickoff"; m.timer = 1.2;
  m.events.push({ e: "kickoff" });
}

/** Where the ball alone would be after t seconds (gravity, grass, walls): the computer's read of it. */
function predict(b, t) {
  let x = b.x, y = b.y, vx = b.vx, vy = b.vy;
  const h = 1 / 60, g = b.power > 0 ? B_GRAV * 0.3 : B_GRAV;
  for (let s = 0; s < t; s += h) {
    vy -= g * h; x += vx * h; y += vy * h;
    if (y < BALL_R) { y = BALL_R; vy = Math.abs(vy) > 1.2 ? -vy * 0.68 : 0; vx *= 0.92; }
    if (x < -BACK_X + BALL_R) { x = -BACK_X + BALL_R; vx = -vx * 0.7; }
    if (x > BACK_X - BALL_R) { x = BACK_X - BALL_R; vx = -vx * 0.7; }
  }
  return { x, y, vx, vy };
}

/** The computer player's thumbs: get round the ball, run at it, jump for headers, kick when it is at the boot. */
function aiInput(m, p, A) {
  const b = m.ball, s = p.side, att = -s, rng = m.rng;
  if (!p.ai) p.ai = { t: 0, tx: p.x, jump: false, kickOk: true };
  const ai = p.ai;
  ai.t -= DT;
  if (ai.t <= 0) {
    ai.t = A.think * (0.7 + rng() * 0.6);
    const f = predict(b, A.look), o = m.P[1 - m.P.indexOf(p)], own = s * GOAL_X;
    const wrongSide = (f.x - p.x) * s > -0.25;           // the ball is between me and my own goal
    const theirs = Math.abs(f.x - o.x) + 0.8 < Math.abs(f.x - p.x) && (f.x - own) * -s < 9;
    let tx;
    if (wrongSide) tx = f.x + s * 1.4;                     // get round the ball
    else if (theirs) tx = own - s * 1.6 + (f.x - own) * 0.25;   // they get there first: guard the goal
    else tx = f.x + s * 0.55;                              // run at it, boot first
    // A fast ball at my goal: get back between it and the goal line.
    if (b.vx * s > 5 && Math.abs(b.x - own) < 8) tx = own * 0.75 + b.x * 0.25;
    tx += (rng() - 0.5) * 2 * A.err;
    ai.tx = clamp(tx, -7.6, 7.6);
    const high = f.y > 2.1 && f.y < 5.6 && Math.abs(f.x - p.x) < 1.9;
    const hurdle = wrongSide && Math.abs(b.x - p.x) < 1.8 && b.y < 1.6;  // hop over the ball to get round it
    ai.jump = (high && rng() < A.jumpy) || (hurdle && rng() < 0.4 + A.jumpy * 0.6);
    ai.kickOk = rng() < A.kickRate;
  }
  let dx = ai.tx - p.x;
  // Never walk the ball into my own goal: with it low and close on my goal side, hop over it or wait.
  const behindNow = (b.x - p.x) * s > 0 && Math.abs(b.x - p.x) < 1.7 && b.y < 2.2;
  let jump = ai.jump && p.ground;
  if (behindNow && dx * s > 0 && p.ground) { if (rng() < 0.02 + A.jumpy * 0.06) jump = true; else dx = 0; }
  const fx = p.x + att * 0.8, fy = p.y + 0.45;
  const near = Math.hypot(b.x - fx, b.y - fy) < BALL_R + 0.65 && (b.x - p.x) * att > -0.1;
  return { left: dx < -0.2, right: dx > 0.2, jump, kick: near && ai.kickOk, spd: A.spd };
}

function movePlayers(m, inps) {
  m.P.forEach((p, i) => {
    let inp = inps[i] || {};
    if (p.stun > 0) { p.stun -= DT; inp = {}; }
    const want = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
    const sp = WALK * (inp.spd || 1);
    if (p.stun <= 0) p.vx += (want * sp - p.vx) * Math.min(1, DT * 14);
    else p.vx *= 1 - DT * 2;
    if (inp.jump && p.ground && p.stun <= 0) { p.vy = JUMP_V; p.ground = false; m.events.push({ e: "jump", who: i, x: p.x }); }
    const k = !!inp.kick;
    if (k && !p.prevKick && p.kickT < 0 && p.stun <= 0) { p.kickT = 0; p.kicked = false; m.events.push({ e: "swing", who: i }); }
    p.prevKick = k;
    if (p.kickT >= 0) { p.kickT += DT; if (p.kickT > KICK_T) p.kickT = -1; }
    p.vy -= P_GRAV * DT;
    p.x += p.vx * DT; p.y += p.vy * DT;
    if (p.y <= 0) { if (!p.ground && p.vy < -8) m.events.push({ e: "land", who: i, x: p.x }); p.y = 0; p.vy = 0; p.ground = true; }
    p.x = clamp(p.x, -7.9, 7.9);
    if (m.phase === "play") p.power = Math.min(1, p.power + DT / POWER_FILL);
  });
  const a = m.P[0], b = m.P[1], dx = b.x - a.x;
  if (Math.abs(dx) < 1.6 && Math.abs(a.y - b.y) < 1.9) {
    const push = (1.6 - Math.abs(dx)) / 2 * (dx >= 0 ? 1 : -1);
    a.x = clamp(a.x - push, -7.9, 7.9); b.x = clamp(b.x + push, -7.9, 7.9);
  }
}

/** A boot meets the ball during the swing: a lofted shot, a low volley, or (power full) a flaming power shot. */
function kicks(m) {
  const b = m.ball;
  m.P.forEach((p, i) => {
    if (p.kickT < 0.03 || p.kickT > 0.17 || p.kicked) return;
    const att = -p.side, fx = p.x + att * 0.8, fy = p.y + 0.45;
    if (Math.hypot(b.x - fx, b.y - fy) > BALL_R + 0.62) return;
    p.kicked = true;
    const power = p.power >= 1;
    let ang = b.y > p.y + 1.1 ? 0.28 : 0.66, sp = 12 + Math.abs(p.vx) * 0.4;
    if (power) { ang = 0.1; sp = 22; p.power = 0; b.power = 0.9; m.powers[i]++; }
    else p.power = Math.min(1, p.power + 0.06);
    b.vx = att * Math.cos(ang) * sp; b.vy = Math.sin(ang) * sp;
    b.spin = -att * 14; b.last = i; b.ignore = { who: i, t: 0.12 };
    b.x = Math.max(b.x * att, fx * att) * att;
    m.shots[i]++;
    m.events.push({ e: "kick", who: i, power, x: b.x, y: b.y });
  });
}

function bump(m, b, cx, cy, r, p, i, e, part) {
  const dx = b.x - cx, dy = b.y - cy, d = Math.hypot(dx, dy), R = r + BALL_R;
  if (d >= R || d < 1e-6) return;
  const nx = dx / d, ny = dy / d;
  if (b.power > 0 && i !== b.last) {
    // A power shot blasts through: the player is knocked back toward his own goal.
    p.stun = 1.0; p.vx = p.side * 7; p.vy = 5; p.ground = false;
    b.vx *= 0.75; b.vy *= 0.75; b.ignore = { who: i, t: 0.3 };
    m.events.push({ e: "blasted", who: i, x: p.x, y: p.y + HEAD_Y });
    return;
  }
  b.x = cx + nx * R; b.y = cy + ny * R;
  const rvx = b.vx - p.vx, rvy = b.vy - p.vy, vn = rvx * nx + rvy * ny;
  if (vn < 0) {
    b.vx -= (1 + e) * vn * nx; b.vy -= (1 + e) * vn * ny;
    b.last = i;
    p.power = Math.min(1, p.power + 0.03);
    if (-vn > 2) m.events.push({ e: part, who: i, speed: -vn, x: b.x, y: b.y });
  }
}

function stepBall(m) {
  const b = m.ball;
  b.power = Math.max(0, b.power - DT);
  b.vy -= (b.power > 0 ? B_GRAV * 0.3 : B_GRAV) * DT;
  b.vx *= 1 - 0.08 * DT; b.vy *= 1 - 0.08 * DT;
  b.x += b.vx * DT; b.y += b.vy * DT;
  if (b.y < BALL_R) {
    b.y = BALL_R;
    if (b.vy < 0) { const sp = -b.vy; b.vy = sp > 1.2 ? sp * 0.68 : 0; b.vx *= 0.94; if (sp > 2.5) m.events.push({ e: "bounce", speed: sp, x: b.x }); }
    b.vx *= 1 - 1.1 * DT;
    b.spin = -b.vx / BALL_R;
  }
  if (b.y > CEIL - BALL_R) { b.y = CEIL - BALL_R; b.vy = -Math.abs(b.vy) * 0.6; }
  for (const s of [-1, 1]) {
    if ((b.x - s * (BACK_X - BALL_R)) * s > 0) { b.x = s * (BACK_X - BALL_R); b.vx = -s * Math.abs(b.vx) * (b.y < BAR_Y ? 0.2 : 0.7); }
    // The crossbar: a bar from the goal line back to the net, the ball bounces off it (and rolls off its top).
    const x0 = Math.min(s * GOAL_X, s * BACK_X), x1 = Math.max(s * GOAL_X, s * BACK_X);
    const cx = clamp(b.x, x0, x1), dx = b.x - cx, dy = b.y - BAR_Y, d = Math.hypot(dx, dy), R = BALL_R + 0.1;
    if (d < R && d > 1e-6) {
      const nx = dx / d, ny = dy / d;
      b.x = cx + nx * R; b.y = BAR_Y + ny * R;
      const vn = b.vx * nx + b.vy * ny;
      if (vn < 0) { b.vx -= 1.6 * vn * nx; b.vy -= 1.6 * vn * ny; if (-vn > 2) m.events.push({ e: "bar", side: s, speed: -vn, x: b.x, y: b.y }); }
      if (ny > 0.7) b.vx += -s * 4 * DT;
    }
  }
  m.P.forEach((p, i) => {
    if (b.ignore && b.ignore.who === i && b.ignore.t > 0) return;
    bump(m, b, p.x, p.y + HEAD_Y, HEAD_R, p, i, 0.7, "header");
    bump(m, b, p.x, p.y + BODY_Y, BODY_R, p, i, 0.4, "body");
  });
  if (b.ignore) { b.ignore.t -= DT; if (b.ignore.t <= 0) b.ignore = null; }
  b.rot += b.spin * DT;
}

function scored(m, who) {
  if (who === 0) m.you++; else m.them++;
  m.phase = "goal"; m.timer = 2.4;
  m.events.push({ e: "goal", who, own: m.ball.last === 1 - who, power: m.ball.power > 0, you: m.you, them: m.them });
}

/** One fixed step. inp0: your thumbs { left, right, jump, kick }; inp1: the rival's (the computer when left out). */
function stepMatch(m, inp0, inp1) {
  if (m.over) return;
  if (m.phase === "kickoff") {
    m.timer -= DT;
    movePlayers(m, [{}, {}]);
    if (m.timer <= 0) { m.phase = "play"; m.events.push({ e: "go" }); }
    return;
  }
  if (m.phase === "goal") {
    m.timer -= DT;
    movePlayers(m, [{}, {}]);
    stepBall(m);
    if (m.timer <= 0) { if (m.golden) end(m); else kickoff(m); }
    return;
  }
  m.t += DT;
  m.clock = Math.max(0, m.clock - DT);
  const i1 = inp1 || aiInput(m, m.P[1], m.A);
  movePlayers(m, [inp0 || {}, i1]);
  kicks(m);
  stepBall(m);
  const b = m.ball;
  if (b.x + BALL_R < -GOAL_X && b.y < BAR_Y) { scored(m, 1); return; }
  if (b.x - BALL_R > GOAL_X && b.y < BAR_Y) { scored(m, 0); return; }
  if (m.clock <= 0) {
    if (m.you === m.them && !m.golden) { m.golden = true; m.clock = GOLDEN; m.events.push({ e: "golden" }); kickoff(m); }
    else end(m);
  }
}
function end(m) { m.over = true; m.phase = "over"; m.events.push({ e: "over", you: m.you, them: m.them }); }

/** Stars: a win, by two goals, by three. */
function starsFor(m) { const d = m.you - m.them; return d <= 0 ? 0 : d >= 3 ? 3 : d >= 2 ? 2 : 1; }
`;

export const BHS_PLAY_SOURCE = BHS_CORE + PROGRESS_JS + `
// ---- the stadium on screen: players, ball, pads, juice ----
const VIEW_W = 17.5, CAM_Y = 5.5;
const PADS = { band: 0.8, y: 0.905, xs: [0.125, 0.375, 0.625, 0.875], keys: ["L", "R", "J", "K"] };

function view(game) {
  const sc = game.screen || { width: 390, height: 844 };
  const halfH = VIEW_W / (sc.width / sc.height) / 2;
  return { sc, halfH, wx: (fx) => (fx - 0.5) * VIEW_W, wy: (fy) => CAM_Y + halfH - fy * 2 * halfH };
}
function padAt(game, x, y) {
  const sc = game.screen || { width: 390, height: 844 };
  if (y < sc.height * PADS.band) return "";
  return PADS.keys[clamp(Math.floor(x / sc.width * 4), 0, 3)];
}
function held(self, game) {
  const k = game.input && game.input.keys;
  const key = (n) => !!(k && k.has && k.has(n));
  const f = Object.values(self.fingers);
  return {
    left: f.includes("L") || key("ArrowLeft") || key("a"),
    right: f.includes("R") || key("ArrowRight") || key("d"),
    jump: f.includes("J") || key("ArrowUp") || key("w") || key(" "),
    kick: f.includes("K") || key("x") || key("k") || key("Enter"),
  };
}

function deg(a) { return a * 180 / Math.PI; }
function showIf(a, on) { if (!a) return; if (on && !a.visible) a.show(); else if (!on && a.visible) a.hide(); }

function drawPlayer(self, game, i) {
  const m = self.m, p = m.P[i], A = self.art[i];
  if (!A.root) return;
  const att = -p.side, b = m.ball;
  const walk = p.ground && Math.abs(p.vx) > 0.5 ? Math.abs(Math.sin(game.time * 16 + i)) * 0.06 : 0;
  const tilt = p.stun > 0 ? p.side * -25 * Math.min(1, p.stun * 2) : -p.vx * 0.6;
  const c = Math.cos(tilt * Math.PI / 180), s = Math.sin(tilt * Math.PI / 180);
  const at = (ox, oy) => [p.x + ox * c - oy * s, p.y + walk + ox * s + oy * c];
  A.root.setPosition(p.x, p.y + walk, 1);
  A.root.setRotation(0, 0, tilt);
  if (A.shadow) { const s = Math.max(0.4, 1 - p.y * 0.12); A.shadow.setPosition(p.x, 0.04, 0.6); A.shadow.setScale(A.shadowScale[0] * s, A.shadowScale[1] * s, A.shadowScale[2]); }
  // Eyes follow the ball.
  const ex = b.x - (p.x + att * 0.4), ey = b.y - (p.y + 1.62), el = Math.hypot(ex, ey) || 1;
  const look = p.stun > 0 ? [Math.cos(game.time * 20) * 0.07, Math.sin(game.time * 20) * 0.07] : [ex / el * 0.08, ey / el * 0.08];
  A.eyes.forEach((e, k) => { if (!e) return; const q = at(att * (k ? 0.55 : 0.18), 1.62); e.setPosition(q[0] + look[0], q[1] + look[1], 1.12); });
  // The kicking leg swings from the hip.
  const sw = p.kickT >= 0 ? Math.sin(Math.min(1, p.kickT / KICK_T) * Math.PI) : 0;
  const a = -0.25 + sw * 1.9, h = at(att * 0.12, 0.55);
  const fx = h[0] + att * Math.sin(a) * 0.55, fy = h[1] - Math.cos(a) * 0.55;
  if (A.leg) { A.leg.setPosition((h[0] + fx) / 2, (h[1] + fy) / 2, 1.04); A.leg.setRotation(0, 0, deg(a) * att); }
  if (A.boot) { A.boot.setPosition(fx + att * 0.08, fy - 0.02, 1.06); A.boot.setRotation(0, 0, deg(a) * att * 0.5); }
}

function drawBall(self, game) {
  const b = self.m.ball;
  if (self.ball) { self.ball.setPosition(b.x, b.y, 1.3); self.ball.setRotation(0, 0, deg(b.rot)); }
  if (self.ballShadow) { const s = Math.max(0.3, 1 - b.y * 0.08); self.ballShadow.setPosition(b.x, 0.04, 0.55); self.ballShadow.setScale(self.ballShadowScale[0] * s, self.ballShadowScale[1] * s, self.ballShadowScale[2]); }
  showIf(self.fire, b.power > 0);
  if (self.fire && b.power > 0) { self.fire.setPosition(b.x - b.vx * 0.02, b.y - b.vy * 0.02, 1.25); const s = 1 + Math.sin(game.time * 30) * 0.12; self.fire.setScale(self.fireScale[0] * s, self.fireScale[1] * s, self.fireScale[2]); }
}

function drawPads(self, game) {
  const v = view(game), h = held(self, game);
  const on = [h.left, h.right, h.jump, h.kick];
  if (self.band) self.band.setPosition(0, v.wy((PADS.band + 1) / 2), 2);
  self.pads.forEach((pd, k) => {
    if (!pd) return;
    pd.setPosition(v.wx(PADS.xs[k]), v.wy(PADS.y), 2.1);
    const s = on[k] ? 0.92 : 1;
    pd.setScale(s, s, 1);
  });
  const ready = self.m.P[0].power >= 1;
  if (self.kickFace) self.kickFace.setColor(ready ? "#FF6A00" : "#2A3550");
  if (self.kickLabel) self.kickLabel.setText(ready ? "POWER!" : "KICK");
  if (self.powerFill) for (let i = 0; i < 2; i++) { const f = self.powerFill[i]; if (f) { const k = Math.max(0.02, self.m.P[i].power); f.setScale(k, 1, 1); f.setPosition((i ? 1 : -1) * (7.6 - 2.4 * k), self.powerY, 2.05); f.setColor(self.m.P[i].power >= 1 ? "#FF6A00" : "#FFD23C"); } }
}

function hud(self, game) {
  const m = self.m;
  const set = (k, v) => { if (game.get(k) !== v) game.set(k, v); };
  set("youScore", m.you); set("themScore", m.them);
  set("clock", (m.golden ? "+" : "") + Math.ceil(m.clock));
  set("golden", m.golden);
}

function react(self, game, ev) {
  const m = self.m;
  if (ev.e === "kickoff") { if (!self.demo) game.sound("whistle", 0.5); return; }
  if (ev.e === "go") { if (!self.demo) game.popText("GO!", [0, 6.5, 3], { color: "#FFFFFF", size: 1.3, life: 0.6 }); return; }
  if (ev.e === "jump") { game.sound("jump", 0.25); return; }
  if (ev.e === "land") { game.burst([ev.x, 0.1, 1.5], { color: "#9CCC65", color2: "#FFFFFF", count: 6, speed: 2, size: 0.12, gravity: 6 }); return; }
  if (ev.e === "swing") { game.sound("whoosh", 0.2); return; }
  if (ev.e === "kick") {
    if (ev.power) {
      game.sound("smash", 0.9); game.flash("#FF8A1F", 0.2); game.shake(0.25, 0.3); game.slowMotion(0.35, 0.35); game.vibrate(40);
      game.popText("POWER SHOT!", [ev.x, ev.y + 2, 3], { color: "#FF8A1F", size: 1.0, life: 0.9 });
      game.postPulse({ bloom: 0.9 }, 0.6);
    } else { game.sound("hit", 0.6); game.shake(0.06, 0.08); }
    game.burst([ev.x, ev.y, 1.5], { color: "#FFFFFF", color2: ev.power ? "#FF8A1F" : "#FFD23C", count: ev.power ? 20 : 8, speed: 5, size: 0.14 });
    return;
  }
  if (ev.e === "header") { game.sound("pop", Math.min(0.8, 0.3 + ev.speed * 0.04)); game.note(ev.who ? "E4" : "G4", 0.06, { wave: "triangle", volume: 0.14 }); if (ev.speed > 7) game.popText("Header!", [ev.x, ev.y + 1.4, 3], { color: "#FFFFFF", size: 0.7, life: 0.6 }); return; }
  if (ev.e === "body") { game.sound("place", 0.3); return; }
  if (ev.e === "bounce") { game.note("C3", 0.06, { wave: "sine", volume: Math.min(0.25, ev.speed * 0.02) }); return; }
  if (ev.e === "bar") { game.note("A5", 0.12, { wave: "square", volume: 0.18 }); game.note("E5", 0.2, { wave: "triangle", volume: 0.14, delay: 0.02 }); game.shake(0.08, 0.12); const n = self.nets[ev.side > 0 ? 1 : 0]; if (n) game.tween(n, { scale: [1, 1.04, 1] }, 0.05, { then: () => game.tween(n, { scale: [1, 1, 1] }, 0.3, { ease: "elastic" }) }); if (ev.speed > 5) game.popText("Crossbar!", [ev.x, ev.y + 1.2, 3], { color: "#FFFFFF", size: 0.8 }); return; }
  if (ev.e === "blasted") { game.sound("smash", 0.6); game.popText(ev.who ? "BLASTED!" : "Ouch!", [ev.x, ev.y + 1.4, 3], { color: "#FF8A1F", size: 0.9 }); game.burst([ev.x, ev.y, 1.5], { color: "#FFD23C", color2: "#FF6A00", count: 16, speed: 4, size: 0.16, shape: "star" }); return; }
  if (ev.e === "goal") {
    const mine = ev.who === 0, x = mine ? 7.6 : -7.6;
    const n = self.nets[mine ? 1 : 0];
    if (n) game.tween(n, { scale: [1.18, 1.06, 1] }, 0.08, { then: () => game.tween(n, { scale: [1, 1, 1] }, 0.6, { ease: "elastic" }) });
    game.burst([x, 1.8, 1.5], { color: mine ? "#1F6FEB" : m.A.kit, color2: "#FFFFFF", count: 40, speed: 7, size: 0.2, shape: "star" });
    game.shake(0.3, 0.4); game.flash("#FFFFFF", 0.18); game.vibrate(mine ? 60 : 30);
    game.popText(mine ? "GOAL!" : "THEIR GOAL", [0, 8, 3], { color: mine ? "#FFD23C" : "#FFFFFF", size: mine ? 2.2 : 1.4, life: 1.6 });
    game.sound(mine ? "cheer" : "fail", 0.8); game.sound("crowd", mine ? 0.8 : 0.4);
    if (mine) game.postPulse({ bloom: 0.9, saturation: 1.3 }, 1.2);
    return;
  }
  if (ev.e === "golden") { game.sound("whistle", 0.8); game.popText("GOLDEN GOAL!", [0, 8, 3], { color: "#FFD23C", size: 1.6, life: 1.6 }); return; }
  if (ev.e === "over") { finish(self, game); return; }
}

function finish(self, game) {
  const m = self.m;
  if (self.ended) return;
  self.ended = true;
  if (self.demo) { game.wait(1.5, () => { self.m = newMatch(4, Math.floor(Math.random() * 1e9)); self.ended = false; }); return; }
  const stars = starsFor(m), won = stars > 0, last = m.level >= OPPONENTS.length;
  game.sound("whistle", 0.8);
  game.set("won", won);
  // In a game feed the run is the three group games (about five minutes), not the whole cup.
  game.set("canNext", won && !last && !(game.feed.mode && m.level >= FEED_ROUNDS));
  game.set("resultTitle", won ? (last ? "Cup winners!" : stars === 3 ? "Thrashing!" : "You win!") : m.you === m.them ? "A draw" : "Beaten");
  game.set("resultStars", starLine(stars));
  game.set("resultLine1", m.you + " - " + m.them + " vs " + m.A.name + (m.golden ? " (golden goal)" : ""));
  game.set("resultLine2", m.A.round + " · " + m.shots[0] + " shots · " + m.powers[0] + " power shots");
  if (won) recordLevel(game, m.level, stars, m.you - m.them, m.you + "-" + m.them, false);
  if (won) { game.sound("cheer", 0.9); game.sound("crowd", 0.8); } else game.sound("over", 0.6);
  game.wait(1.6, () => game.showScreen("Results"));
}

const FEED_ROUNDS = 3;

behaviour("Big head match", {
  settings: { demo: false },
  start(me, game) {
    const lv = this.demo ? 1 : clamp(Math.floor(Number(game.get("level") || 1)), 1, OPPONENTS.length);
    this.m = newMatch(this.demo ? 4 : lv, this.demo ? 3 : Math.floor(Math.random() * 1e9));
    this.acc = 0; this.ended = false; this.fingers = {};
    const f = (n) => game.find(n);
    this.art = ["You", "Rival"].map((w) => ({ root: f(w), shadow: f(w + " shadow"), eyes: [f(w + " pupil 1"), f(w + " pupil 2")], leg: f(w + " kick leg"), boot: f(w + " kick boot"), shadowScale: [1, 1, 1] }));
    for (const A of this.art) if (A.shadow) A.shadowScale = A.shadow.scale;
    this.ball = f("Ball"); this.ballShadow = f("Ball shadow"); this.fire = f("Ball fire");
    this.ballShadowScale = this.ballShadow ? this.ballShadow.scale : [1, 1, 1];
    this.fireScale = this.fire ? this.fire.scale : [1, 1, 1];
    this.nets = [f("Net left"), f("Net right")];
    this.band = f("Pad band");
    this.pads = ["Pad left", "Pad right", "Pad jump", "Pad kick"].map(f);
    this.kickFace = f("Pad kick face"); this.kickLabel = f("Pad kick label");
    this.powerFill = [f("Power fill you"), f("Power fill rival")];
    const track = f("Power track you"); this.powerY = track ? track.y : 15.2;
    // The rival's colours.
    const A = this.m.A;
    for (const [n, c] of [["Rival shirt", A.kit], ["Rival sleeve", A.kit], ["Rival shorts", A.kit2], ["Rival kick leg", A.kit2], ["Rival back leg", A.kit2], ["Rival head", A.skin], ["Rival ear", A.skin]]) { const a = f(n); if (a) a.setColor(c); }
    for (const a of game.byTag("rivalhair")) a.setColor(A.hair);
    for (const st of ["flat", "bald", "pony", "mohawk", "afro", "band", "spiky"]) for (const a of game.byTag("rivalhair-" + st)) { if (st === A.style) a.show(); else a.hide(); }
    game.fitWidth(VIEW_W);
    if (game.camera) game.camera.setPosition(0, CAM_Y, 10);
    game.set("themName", A.name); game.set("roundName", A.round);
    hud(this, game);
    if (!this.demo) game.popText(A.round + " · vs " + A.name, [0, 9, 3], { color: "#FFFFFF", size: 0.9, life: 1.6 });
  },
  update(me, game, dt) {
    const m = this.m;
    this.acc += Math.min(dt, 0.1);
    const inp = this.demo ? null : held(this, game);
    while (this.acc >= DT && !m.over) {
      this.acc -= DT;
      const i0 = this.demo ? aiInput(m, m.P[0], { spd: 0.9, think: 0.12, err: 0.4, jumpy: 0.7, kickRate: 0.9, look: 0.25 }) : inp;
      stepMatch(m, i0, null);
      for (const ev of m.events) react(this, game, ev);
      m.events.length = 0;
    }
    if (m.over && !this.ended) finish(this, game);
    if (!this.demo && m.phase === "play" && m.clock < 10.5 && Math.ceil(m.clock) !== this.tick) { this.tick = Math.ceil(m.clock); game.note("A5", 0.05, { wave: "square", volume: 0.1 }); }
    drawPlayer(this, game, 0); drawPlayer(this, game, 1);
    drawBall(this, game);
    if (!this.demo) drawPads(this, game);
    hud(this, game);
  },
  on: {
    fingerDown(me, game, p) {
      if (this.demo) return;
      const pad = padAt(game, p.x, p.y);
      if (!pad) return;
      this.fingers[String(p.finger === undefined ? 0 : p.finger)] = pad;
      game.vibrate(5);
    },
    fingerUp(me, game, p) {
      delete this.fingers[String(p.finger === undefined ? 0 : p.finger)];
      if (p.fingers === 0) this.fingers = {};
    },
  },
});
`;

// ---------- the stadium ----------

const BG = '#7FD3FF';
const POST: PostSettings = { enabled: true, bloom: 0.25, bloomThreshold: 0.8, vignette: 0.25, saturation: 1.12, contrast: 1.05, brightness: 1.0, fringing: 0, sharpen: 0.2 };

function stadium(): SceneObject[] {
  const out: SceneObject[] = [
    flat('Sky glow', [0, 20, -1], 20, 12, '#A8E3FF', { batch: true }),
    flat('Stand top', [0, 14.6, -0.9], 20, 1.2, '#2A3550', { batch: true }),
    flat('Roof', [0, 15.6, -0.85], 20, 0.8, '#E6EEF7', { batch: true }),
  ];
  const tiers = ['#3A4A6E', '#34446A', '#2E3D62'];
  const fans = ['#E5383B', '#FFD23C', '#2B6CFF', '#F4F1E6', '#1FA34A', '#FF7A1A', '#9C27B0'];
  for (let r = 0; r < 3; r++) {
    out.push(flat(`Stand tier ${r + 1}`, [0, 5.4 + r * 3, -0.8], 20, 3, tiers[r], { batch: true }));
    for (let i = 0; i < 18; i++) {
      const x = -8.5 + i + (r % 2) * 0.5;
      out.push(flat(`Fan ${r + 1}-${i + 1}`, [x, 5.6 + r * 3, -0.75], 0.55, 0.7, fans[(i * 5 + r * 3) % fans.length], { batch: true }));
      out.push(disc(`Fan head ${r + 1}-${i + 1}`, [x, 6.15 + r * 3, -0.74], 0.24, ['#F2C9A0', '#C98E62', '#8D5A3B', '#E8B48A'][(i + r) % 4]));
    }
  }
  for (const s of [-1, 1]) {
    out.push(flat(`Floodlight pole ${s > 0 ? 'R' : 'L'}`, [s * 8.3, 13, -0.7], 0.25, 8, '#4A5568'));
    out.push(flat(`Floodlight ${s > 0 ? 'R' : 'L'}`, [s * 8.3, 17.3, -0.65], 2, 1, '#FFF6D8'));
  }
  // Advertising boards along the back of the pitch (made-up brands).
  const ads: Array<[string, string, string]> = [['ZAP ENERGY', '#E5383B', '#FFFFFF'], ['BIG HEAD CUP', '#1F6FEB', '#FFD23C'], ['MOOSE COLA', '#2E7D32', '#FFFFFF'], ['BOOTS & CO', '#FF7A1A', '#1A1A1A']];
  ads.forEach(([t, bg, fg], i) => {
    const x = -6.3 + i * 4.2;
    out.push(flat(`Ad board ${i + 1}`, [x, 0.85, -0.6], 4.1, 1.3, bg, { batch: true }), words(`Ad board ${i + 1} text`, t, [x, 0.8, -0.55], 0.5, fg));
  });
  out.push(
    flat('Pitch back', [0, 2, -0.65], 20, 3.6, '#5DBB63', { batch: true }),
    flat('Pitch', [0, -0.8, -0.5], 20, 1.6, '#4CAF50', { batch: true }),
    flat('Pitch line', [0, -0.02, -0.45], 20, 0.08, '#F4F7F1', { batch: true }),
    flat('Halfway mark', [0, -0.5, -0.44], 0.1, 0.9, '#F4F7F1', { batch: true }),
    flat('Turf front', [0, -3.2, -0.5], 20, 3.2, '#3E8E47', { batch: true }),
    flat('Running track', [0, -5.4, -0.5], 20, 1.2, '#B5562B', { batch: true }),
  );
  return out;
}

function goal(side: -1 | 1): SceneObject[] {
  const S = side > 0 ? 'right' : 'left';
  const out: SceneObject[] = [];
  const H = GOAL_H, mid = H / 2;
  const net = group(`Net ${S}`, [side * 7.7, mid, 0.2], `The ${S} goal's net: it bulges when the ball goes in.`);
  out.push(net);
  for (let i = 0; i < 5; i++) out.push(flat(`Net ${S} v${i + 1}`, [side * (-0.6 + i * 0.32), 0, 0], 0.04, H - 0.1, '#DDE3EA', { parent: net.id }));
  for (let j = 0; j < 8; j++) out.push(flat(`Net ${S} h${j + 1}`, [0, -mid + 0.2 + j * ((H - 0.4) / 7), 0], 1.4, 0.04, '#DDE3EA', { parent: net.id }));
  out.push(
    flat(`Goal ${S} post`, [side * 7, mid, 1.4], 0.16, H, '#FFFFFF', { about: `The ${S} goal post: the goal line is here.` }),
    flat(`Goal ${S} bar`, [side * 7.7, H, 1.4], 1.56, 0.2, '#FFFFFF', { about: 'The crossbar: the ball bounces off it and rolls off its top.' }),
    flat(`Goal ${S} back`, [side * 8.4, mid, 0.25], 0.12, H, '#C9D2DE'),
    flat(`Goal ${S} shade`, [side * 7.7, mid, 0.1], 1.4, H - 0.1, '#3B8F45'),
  );
  return out;
}

interface CharLook { skin: string; hair: string; style: HairStyle; kit: string; kit2: string }

/** A big-headed player. dir = which way he faces (+1 right). The play script moves the root, the eyes and the kicking leg. */
function character(who: 'You' | 'Rival', dir: 1 | -1, look: CharLook, allStyles: boolean): SceneObject[] {
  const g = group(who, [-dir * 4, 0, 1], who === 'You' ? 'You: Rico Rocket. The play script moves him from your thumbs.' : 'The rival: the play script runs him (the computer) and dresses him in this opponent\'s colours and hair.');
  const P = (o: SceneObject) => { o.parent = g.id; return o; };
  const out: SceneObject[] = [g];
  const tag = who === 'Rival' ? 'rivalhair' : 'youhair';
  const hairTags = (st: HairStyle) => [tag, `${tag}-${st}`];
  const hairParts = (st: HairStyle): SceneObject[] => {
    const h = look.hair, t = hairTags(st), vis = allStyles ? st === look.style : true;
    const v = { tags: t, visible: vis };
    if (st === 'flat') return [P(flat(`${who} hair flat top`, [0, 2.22, -0.02], 1.5, 0.42, h, v)), P(flat(`${who} hair flat back`, [-dir * 0.55, 1.95, -0.03], 0.6, 0.7, h, v))];
    if (st === 'spiky') return [-1, 0, 1].map((k) => P(flat(`${who} hair spike ${k + 2}`, [k * 0.42 - dir * 0.1, 2.25 + (k === 0 ? 0.08 : 0), -0.02], 0.42, 0.62, h, { ...v, rot: -k * 22 })));
    if (st === 'afro') return [P(disc(`${who} hair afro`, [-dir * 0.1, 1.75, -0.04], 1.08, h, { tags: t, visible: vis }))];
    if (st === 'mohawk') return [P(flat(`${who} hair mohawk`, [0, 2.4, -0.02], 0.32, 0.75, h, v))];
    if (st === 'bald') return [P(disc(`${who} hair shine`, [dir * 0.25, 2.0, 0.02], 0.16, '#FFFFFF', { tags: [`${tag}-${st}`], visible: vis, opacity: 0.45 }))];
    if (st === 'pony') return [P(flat(`${who} hair pony top`, [0, 2.2, -0.02], 1.45, 0.36, h, v)), P(disc(`${who} hair pony tail`, [-dir * 1.0, 1.7, -0.03], 0.32, h, { tags: t, visible: vis }))];
    return [P(flat(`${who} hair band back`, [0, 2.12, -0.03], 1.55, 0.5, h, v)), P(flat(`${who} hair band`, [0, 1.95, 0.02], 1.72, 0.22, '#FFFFFF', { tags: [`${tag}-${st}`], visible: vis }))];
  };
  out.push(
    P(flat(`${who} back leg`, [-dir * 0.14, 0.3, -0.05], 0.24, 0.55, look.kit2)),
    P(disc(`${who} back boot`, [-dir * 0.08, 0.08, -0.04], 0.19, '#222831', { sy: 0.55 })),
    P(flat(`${who} shorts`, [0, 0.62, -0.02], 0.72, 0.3, look.kit2)),
    P(disc(`${who} shirt`, [0, 0.88, -0.01], 0.4, look.kit, { sy: 0.95 })),
    P(disc(`${who} sleeve`, [dir * 0.22, 0.95, 0], 0.16, look.kit)),
    P(disc(`${who} ear`, [-dir * 0.42, 1.45, 0.01], 0.17, look.skin)),
    P(disc(`${who} head`, [0, 1.45, 0], 0.85, look.skin)),
    P(disc(`${who} eye white 1`, [dir * 0.18, 1.62, 0.02], 0.2, '#FFFFFF')),
    P(disc(`${who} eye white 2`, [dir * 0.55, 1.62, 0.02], 0.17, '#FFFFFF')),
    P(flat(`${who} brow 1`, [dir * 0.18, 1.87, 0.03], 0.3, 0.07, '#2B1B12', { rot: dir * 8 })),
    P(flat(`${who} brow 2`, [dir * 0.56, 1.85, 0.03], 0.24, 0.07, '#2B1B12', { rot: dir * -8 })),
    P(disc(`${who} nose`, [dir * 0.8, 1.42, 0.03], 0.13, '#000000', { opacity: 0.14 })),
    P(flat(`${who} mouth`, [dir * 0.45, 1.13, 0.03], 0.32, 0.08, '#8E2A2A', { rot: dir * -6 })),
  );
  const styles: HairStyle[] = allStyles ? ['flat', 'spiky', 'afro', 'mohawk', 'bald', 'pony', 'band'] : [look.style];
  for (const st of styles) out.push(...hairParts(st));
  out.push(
    disc(`${who} shadow`, [-dir * 4, 0.04, 0.6], 0.8, '#1B3A20', { sy: 0.22, opacity: 0.35 }),
    disc(`${who} pupil 1`, [0, -20, 1.12], 0.09, '#1A1A1A'),
    disc(`${who} pupil 2`, [0, -20, 1.12], 0.08, '#1A1A1A'),
    flat(`${who} kick leg`, [0, -20, 1.04], 0.24, 0.6, look.kit2, { about: 'The kicking leg: the play script swings it from the hip.' }),
    disc(`${who} kick boot`, [0, -20, 1.06], 0.21, '#222831', { sy: 0.55 }),
  );
  return out;
}

function pad(name: string, label: string, color: string): SceneObject[] {
  const g = group(name, [0, -20, 2.1], `${name}: the play script keeps it in the bottom band and presses it while a thumb holds it.`);
  return [g,
    flat(`${name} edge`, [0, 0, -0.01], 3.85, 3.35, '#FFD23C', { parent: g.id }),
    flat(`${name} face`, [0, 0, 0], 3.65, 3.15, color, { parent: g.id }),
    words(`${name} label`, label, [0, -0.1, 0.02], label.length > 2 ? 0.8 : 1.4, '#FFFFFF', g.id),
  ];
}

function pitchScene(name: string, demo: boolean, scriptId: string, scriptName: string, p: Project): Scene {
  const s = flatScene(name, BG, 18.9, POST);
  s.objects.find((o) => o.kind === 'camera')!.position = [0, 5.5, 10];
  const ctrl = newObject('group', 'Referee', [0, 0, 0]);
  ctrl.about = demo ? 'Plays a match by itself behind the title (Big head match, demo).' : 'Runs the match: the Big head match script (your pads, the computer, the ball, goals, the clock).';
  ctrl.behaviours = [newBehaviour('script', scriptId, scriptName, { demo })];
  const ballArt = packImage(p, 'sport-football');
  const r = BHS_OPPONENTS[0];
  s.objects.push(
    ...stadium(), ...goal(-1), ...goal(1),
    ...character('You', 1, YOU_LOOK, false),
    ...character('Rival', -1, { skin: r.skin, hair: r.hair, style: r.style, kit: r.kit, kit2: r.kit2 }, true),
    disc('Ball shadow', [0, 0.04, 0.55], 0.5, '#1B3A20', { sy: 0.25, opacity: 0.35 }),
    disc('Ball fire', [0, -20, 1.25], 0.75, '#FF8A1F', { visible: false, opacity: 0.75 }),
    flat('Ball', [0, 7, 1.3], 0.9, 0.9, '#FFFFFF', { asset: ballArt, about: 'The ball (the library football picture): the play script bounces and spins it.' }),
    flat('Power track you', [-5.2, 15.2, 2], 4.8, 0.45, '#1A2236'),
    flat('Power fill you', [-7.6, 15.2, 2.05], 4.8, 0.3, '#FFD23C', { about: 'Your power bar: full means your next kick is a power shot.' }),
    flat('Power track rival', [5.2, 15.2, 2], 4.8, 0.45, '#1A2236'),
    flat('Power fill rival', [7.6, 15.2, 2.05], 4.8, 0.3, '#FFD23C'),
    words('Power label you', 'POWER', [-5.2, 15.95, 2.05], 0.45, '#FFFFFF'),
    words('Power label rival', 'POWER', [5.2, 15.95, 2.05], 0.45, '#FFFFFF'),
    ctrl,
  );
  if (!demo) {
    s.objects.push(
      flat('Pad band', [0, -10, 2], 20, 7.5, '#141B2D', { about: 'The dark band at the bottom that holds the four thumb pads.' }),
      ...pad('Pad left', '◀', '#2A3550'), ...pad('Pad right', '▶', '#2A3550'), ...pad('Pad jump', 'JUMP', '#2A3550'), ...pad('Pad kick', 'KICK', '#2A3550'),
    );
  }
  return s;
}

const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFD23C', dim: '#C9D2DE', panel: 'rgba(14,22,40,0.9)', gold: '#FFD23C' };

export function bigHeadSoccerProject(): Project {
  const p = newProject('Big Head Soccer', '2d');
  p.example = 'bigheadsoccer';
  p.settings.ui = { theme: 'candy', primary: '#FFD23C', accent: '#1F6FEB', text: '#FFFFFF', panel: 'rgba(14,22,40,0.92)' };
  const lockArt = packArt('lock');
  p.assets = [lockArt];
  p.variables = [
    ...progressVariables(),
    newVariable('youScore', 0), newVariable('themScore', 0), newVariable('clock', '90'), newVariable('golden', false),
    newVariable('themName', ''), newVariable('roundName', ''),
  ];
  const play = newScript('Big head match', 'developer', BHS_PLAY_SOURCE);
  play.settings = [{ key: 'demo', label: 'Two computers play (the title screen)', value: false }];
  play.steps = [
    'Kick-off: both players on their marks, the ball drops in the middle. Hold ◀ ▶ to run, JUMP to jump, KICK to swing your boot (two thumbs at once work; arrow keys, space and X on a computer).',
    'The ball bounces off the grass, the walls, the crossbars and both players\' heads and bodies (real circle bounces). Your boot meeting it mid-swing kicks it: lofted from the ground, low as a volley.',
    'Time and touches fill the power bar; full, the next kick is a flaming power shot that knocks anyone in its way back toward his own goal.',
    'The rival runs the same moves from the computer: it reads where the ball is going, gets round it, jumps for headers and kicks when the ball is at its boot (quicker and surer in later rounds).',
    'A goal when the whole ball crosses the line under the bar. 90 seconds; level at the end means a golden goal. Win for a star, by two for two, by three for three.',
  ];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each round\'s tile from the saved progress: stars, best score, lock.', 'Tap an open round to play it.'];
  picker.settings = [{ key: 'count', label: 'Rounds', value: BHS_OPPONENTS.length, min: 1, max: 12, step: 1 }];
  p.scripts = [play, picker];

  // ---- screens ----
  const hud = newScreen('Match HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: 'RICO {youScore}', anchor: 'top', align: 'left', size: 'big', color: '#1F6FEB' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'text', text: '{themScore} RIVAL', anchor: 'top', align: 'right', size: 'big', color: '#FFFFFF' }),
    el({ type: 'text', text: '⏱ {clock}', anchor: 'top', align: 'center', size: 'big', color: '#FFFFFF' }),
    el({ type: 'text', text: 'GOLDEN GOAL', anchor: 'top', align: 'center', size: 'small', color: '#FFD23C', showWhen: { name: 'golden', op: 'eq', value: true } }),
  ];
  const pause = pauseScreen(COLORS, [el({ type: 'text', text: '{roundName} · vs {themName}', anchor: 'center', color: '#C9D2DE' })]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('The Cup', COLORS);
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    el({ type: 'text', text: 'BIG HEAD SOCCER', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Big heads. Bouncy ball. One cup.', anchor: 'top', color: '#1F4FA8' }),
    el({ type: 'text', text: '◀ ▶ run · JUMP to head it · KICK to shoot · fill the bar for a power shot', anchor: 'bottom', size: 'small', color: '#FFFFFF' }),
    // In a game feed this title is the card's preview: no cup button and no saved stars there.
    el({ type: 'button', text: 'Play the cup', anchor: 'bottom', size: 'big', showWhen: { name: 'feedMode', op: 'eq', value: '' }, actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {totalStars} / {maxStars}', anchor: 'bottom', size: 'small', color: '#FFD23C', showWhen: { name: 'feedMode', op: 'eq', value: '' } }),
  ];
  p.screens = [hud, pause, results, levelsHudScreen, menuScreen];

  // ---- scenes ----
  const game = pitchScene('Play', false, play.id, play.name, p);
  game.about = 'One 90-second match against this round\'s rival. The Big head match script runs both players, the ball, the goals and the clock.';
  game.hud = [hud.id];
  game.rules = [
    saveProgressRule(),
    rule('Crowd', 'match', [when('sceneStart')], [act('playSound', { preset: 'crowd', volume: 0.35 })], 'The crowd cheers as the teams come out.'),
  ];

  const menu = pitchScene('Menu', true, play.id, play.name, p);
  menu.about = 'The title: two computer players play a match behind the title.';
  menu.hud = [menuScreen.id];
  const counter = newObject('group', 'Star counter', [0, 0, 0]);
  counter.about = 'Runs the Level picker with no tiles here, so the menu can show the star total.';
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: BHS_OPPONENTS.length, playScene: 'Play' })];
  menu.objects.push(counter);
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'whistle', volume: 0.4 })])];

  const tiles = levelTiles(BHS_OPPONENTS.map((o) => o.name), {
    w: 3.1, h: 2.5, gap: 0.3, cols: 2, center: [0, -0.7], edge: '#FFFFFF', label: '#FFFFFF', stars: '#FFD23C', info: '#E6EEF7',
    labelSize: 0.42, starsSize: 0.44, infoSize: 0.3, labelY: 0.55, starsY: -0.42, infoY: -0.9, sub: { color: '#E3F2FD', size: 0.28, y: 0.08 },
  }, lockArt.id, BHS_OPPONENTS.map((o) => o.round));
  const decorBall = packImage(p, 'sport-football');
  const decor: SceneObject[] = [
    quad('Grass strip', [0, 6.4, -0.5], 9, 1.4, '#4CAF50', { ignoreTaps: true }),
    quad('Decor ball', [0, 6.5, -0.4], 1.1, 1.1, '#FFFFFF', { ignoreTaps: true, asset: decorBall }),
  ];
  const levels = levelsScene('#1F4FA8', 8.2, POST, tiles, picker, { count: BHS_OPPONENTS.length, playScene: 'Play', tileColor: '#1F6FEB', doneColor: '#2E7D32', lockedColor: '#26324A', perfectColor: '#E07A00' }, levelsHudScreen.id, decor);

  p.scenes = [menu, levels, game];
  p.start = menu.id;
  return p;
}

