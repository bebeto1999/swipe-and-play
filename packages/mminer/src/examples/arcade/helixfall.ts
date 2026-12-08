/**
 * Helix Fall: a ball bounces on a tall tower of round platforms. Drag sideways to turn the tower so
 * a gap comes under the ball and it drops to the next floor; every floor it falls through breaks
 * apart and scores more the longer the drop goes on. Fall through three floors in a row and the
 * ball catches fire: the next platform it touches smashes, even a red one. Red segments are deadly
 * otherwise. Reach the golden floor at the bottom to clear the level. Fifteen levels: the tower
 * grows taller, the gaps narrower, the red segments more, and every level has its own colours.
 * Stars: fewer bounces, more stars.
 *
 * Built like the other examples: the ball, pole, goal, camera and backdrop are scene objects; the
 * platform segments, red segments and splats are hidden templates the "Helix tower" developer
 * script spawns and recycles as the ball falls (only the floors near the ball exist). Turning the
 * tower is done by circling the camera and the ball around it, so the tower itself never moves.
 * The level select, pause and results come from the shared arcade kit (../arcadekit.ts).
 */
import { newBehaviour, newProject, newScene, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, Scene, SceneObject } from '../../core/schema';
import {
  LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, levelTiles, levelsHud, levelsScene, packArt, pauseScreen, progressVariables, resultsScreen, rule,
  saveProgressRule, when, type ScreenColors,
} from '../arcadekit';
import { RNG_JS, child, group, hidden, menuScreen, prim } from './kit';

export const HELIX = {
  sectors: 16, rIn: 0.72, rOut: 2.4, platH: 0.34, floorGap: 2.7,
  ballR: 0.3, ballOrbit: 1.6, gravity: 26, bounce: 8.4, vMax: 15, fireAt: 3,
  sens: 0.55, camDist: 11.5, visible: 7,
};
export const HELIX_LEVELS = 15;

/** Colours per level (cycled): platforms, pole, backdrop, glow behind the tower, ball. */
export const HELIX_PALETTES = [
  { plat: '#3DA5FF', pole: '#E9F4FF', bg: '#1B2A5C', glow: '#2F4C9A', ball: '#FFFFFF' },
  { plat: '#FF7A59', pole: '#FFEDE4', bg: '#2E1A4F', glow: '#5B2D7A', ball: '#FFF4C2' },
  { plat: '#2FD27A', pole: '#E4FFF1', bg: '#0F3247', glow: '#1C5A6E', ball: '#FFFFFF' },
  { plat: '#B44CFF', pole: '#F4E8FF', bg: '#16123E', glow: '#3A2A7A', ball: '#FFE27A' },
  { plat: '#FFB020', pole: '#FFF6DE', bg: '#3A1B2C', glow: '#6A2E44', ball: '#FFFFFF' },
  { plat: '#22D3EE', pole: '#E2FCFF', bg: '#2A1543', glow: '#4E2A73', ball: '#FFD0E8' },
];

export const HELIX_SOURCE = `// Helix tower: lays out the level's floors (gaps, red segments, the golden floor), bounces the
// ball, turns the tower when you drag (by circling the camera and the ball round it), breaks the
// floors you fall through, lights the fireball, and ends the level on red or on the golden floor.
const H = ${JSON.stringify(HELIX)};
const LEVELS = ${HELIX_LEVELS};
const PALETTES = ${JSON.stringify(HELIX_PALETTES)};
const RED = "#FF2D4A";
${RNG_JS}${PROGRESS_JS}
const SECT = 360 / H.sectors;
function floorsOf(level) { return 10 + level * 2; }
/** The level's floors: kinds per sector ("solid" | "gap" | "red"), the same every time. */
function makeLevel(level) {
  const R = rng(level * 7919 + 17), n = floorsOf(level), floors = [];
  const reds = Math.min(6, 0.6 + level * 0.38);
  let lastGap = 0;
  for (let k = 0; k < n; k++) {
    const kinds = new Array(H.sectors).fill("solid");
    // One wide gap (narrower on later levels), never right under the previous floor's gap.
    const width = level <= 3 ? 3 : level <= 8 ? (R() < 0.5 ? 3 : 2) : 2;
    let g0 = Math.floor(R() * H.sectors);
    if (k > 0 && Math.abs(((g0 - lastGap + H.sectors + H.sectors / 2) % H.sectors) - H.sectors / 2) < 3) g0 = (g0 + 6) % H.sectors;
    for (let i = 0; i < width; i++) kinds[(g0 + i) % H.sectors] = "gap";
    lastGap = g0;
    // Easy levels sometimes have a second, single gap.
    if (level <= 5 && R() < 0.35) { const g1 = (g0 + 7 + Math.floor(R() * 3)) % H.sectors; kinds[g1] = "gap"; }
    // Red segments: none on the first floors, more further down and on later levels.
    if (k >= (level === 1 ? 3 : 1)) {
      const solids = kinds.filter((x) => x === "solid").length;
      const count = Math.min(solids - 7, Math.floor(reds * (0.5 + R()) * Math.min(1, 0.4 + k / n)));
      for (let r = 0; r < count; r++) {
        const at = Math.floor(R() * H.sectors);
        if (kinds[at] === "solid") kinds[at] = "red";
      }
    }
    floors.push(kinds);
  }
  return floors;
}
/** Turn by yaw about the world's up axis after tilting by pitch about x (degrees), as a quaternion. */
function orient(a, yaw, pitch) {
  if (!a) return;
  const y = yaw * Math.PI / 360, p = pitch * Math.PI / 360;
  const sy = Math.sin(y), cy = Math.cos(y), sp = Math.sin(p), cp = Math.cos(p);
  a.setQuaternion(cy * sp, sy * cp, -sy * sp, cy * cp);
}
function sectorAt(deg) { return Math.floor((((deg % 360) + 360) % 360) / SECT) % H.sectors; }
function topY(k) { return -k * H.floorGap; }

// ---- drawing the floors near the ball (segments are pooled) ----
function grab(st, game, name) {
  const pool = st.pool[name] || (st.pool[name] = []);
  const a = pool.pop() || game.spawn(name, [0, -200, 0]);
  if (a) a.show();
  return a;
}
function release(st, name, a) { if (!a) return; a.hide(); a.setPosition(0, -200, 0); (st.pool[name] || (st.pool[name] = [])).push(a); }

function buildFloor(st, game, k) {
  if (st.drawn[k] || k >= st.floors.length || k < 0) return;
  const kinds = st.floors[k], parts = [];
  const rm = (H.rIn + H.rOut) / 2, y = topY(k) - H.platH / 2;
  for (let i = 0; i < H.sectors; i++) {
    if (kinds[i] === "gap") continue;
    const red = kinds[i] === "red";
    const name = red ? "Danger segment" : "Segment";
    const a = grab(st, game, name);
    if (!a) continue;
    const c = (i + 0.5) * SECT, r = c * Math.PI / 180;
    a.setPosition(Math.sin(r) * rm, y + (red ? 0.012 : 0), Math.cos(r) * rm);
    a.setRotation(0, c, 0);
    if (!red) a.setColor(st.pal.plat);
    parts.push({ a, name, c });
  }
  st.drawn[k] = parts;
}

/** A floor the ball got past breaks apart: its pieces fly outwards and drop, then go back in the pool. */
function breakFloor(st, game, k, smashed) {
  const parts = st.drawn[k];
  if (!parts) return;
  st.drawn[k] = null;
  for (const p of parts) {
    const r = p.c * Math.PI / 180, out = smashed ? 4 : 2.6;
    const pos = p.a.position;
    game.tween(p.a, { position: [pos[0] + Math.sin(r) * out, pos[1] - (smashed ? 2.5 : 1.6), pos[2] + Math.cos(r) * out], rotation: [game.random(-80, 80), p.c + game.random(-40, 40), game.random(-80, 80)] }, 0.5, { ease: "out" });
    game.wait(0.55, () => release(st, p.name, p.a));
  }
  // Splats on that floor go too.
  for (const s of st.splats) if (s.k === k && s.a) s.a.hide();
}

function splat(st, game, x, y, z) {
  let s = st.splats.length < 10 ? null : st.splats.shift();
  if (!s) { const a = game.spawn("Splat", [x, y, z]); s = { a, k: st.next }; }
  if (!s.a) return;
  s.a.show(); s.a.setPosition(x, y + 0.005, z); s.a.setColor(st.fire ? "#FF8A3D" : st.pal.ball); s.k = st.next;
  const sc = 0.55 + Math.random() * 0.2; s.a.setScale(sc, 0.02, sc);
  s.a.setRotation(0, Math.random() * 360, 0);
  st.splats.push(s);
}

// ---- the ball ----
function stars(st) {
  const n = st.floors.length;
  return st.bounces <= Math.ceil(n * 0.3) ? 3 : st.bounces <= n ? 2 : 1;
}

function passFloor(st, game, k, smashed) {
  st.next = k + 1;
  st.combo++;
  const pts = st.level * st.combo + (smashed ? st.level * 2 : 0);
  st.score += pts;
  st.passed++;
  game.set("score", st.score); game.set("floorsPassed", st.passed); game.set("progressPct", Math.round(st.passed / st.floors.length * 100));
  breakFloor(st, game, k, smashed);
  const b = ballPos(st);
  game.popText("+" + pts, [b[0], b[1] + 0.9, b[2]], { color: st.combo >= H.fireAt ? "#FFB347" : "#FFFFFF", size: 0.45 + Math.min(0.4, st.combo * 0.05) });
  game.sound(smashed ? "smash" : "whoosh", smashed ? 0.8 : 0.35);
  if (smashed) { game.shake(0.25, 0.25); game.vibrate(40); game.burst([b[0], b[1] - 0.3, b[2]], { color: "#FF8A3D", color2: "#FFE27A", count: 36, speed: 6, shape: "square" }); }
  if (!st.fire && !smashed && st.combo >= H.fireAt) {
    st.fire = true;
    game.popText("FIRE!", [b[0], b[1] + 1.6, b[2]], { color: "#FF6A1A", size: 0.9 });
    game.sound("combo", 0.8); game.postPulse({ bloom: 0.9 }, 0.5); game.vibrate(25);
    paintBall(st, game);
  }
}

function paintBall(st, game) {
  const ball = st.ball;
  if (!ball) return;
  ball.setColor(st.fire ? "#FF6A1A" : st.pal.ball);
  if (typeof ball.setMaterial === "function") ball.setMaterial({ glow: st.fire ? "#FF4A00" : "#000000", glowStrength: st.fire ? 1.6 : 0 });
  const trail = typeof ball.getBehaviour === "function" ? ball.getBehaviour("Trail") : null;
  if (trail && trail.settings) trail.settings.color = st.fire ? "#FF8A3D" : "#FFFFFF";
}

function ballPos(st) { const r = st.ang * Math.PI / 180; return [Math.sin(r) * H.ballOrbit, st.y, Math.cos(r) * H.ballOrbit]; }

function endLevel(st, game, won) {
  if (st.over) return;
  st.over = true; st.won = won;
  const b = ballPos(st);
  game.set("won", won);
  if (won) {
    const s = stars(st);
    const best = recordLevel(game, st.level, s, st.score, st.score + " pts", false);
    game.set("resultTitle", s === 3 ? "Perfect fall!" : "Level " + st.level + " clear!");
    game.set("resultStars", starLine(s));
    game.set("resultLine1", st.score + " points" + (best ? " · new best!" : ""));
    game.set("resultLine2", st.bounces + " bounces · " + st.smashes + " smashes · fewer bounces, more stars");
    game.set("canNext", st.level < LEVELS);
    game.sound("cheer", 0.9); game.wait(0.25, () => game.sound("clear", 0.8));
    game.flash("#FFFFFF", 0.25); game.postPulse({ bloom: 1.2 }, 1);
    for (let i = 0; i < 6; i++) game.wait(i * 0.12, () => game.burst([b[0] + game.random(-1.5, 1.5), b[1] + game.random(0, 2), b[2]], { color: game.pick(["#FFD23C", st.pal.plat, "#FFFFFF", "#FF6FA8"]), color2: "#FFFFFF", count: 30, speed: 6, shape: "star" }));
    game.popText("LEVEL CLEAR", [b[0], b[1] + 2, b[2]], { color: "#FFD23C", size: 1, life: 1.5 });
  } else {
    game.set("resultTitle", "Hit the red!");
    game.set("resultStars", starLine(0));
    game.set("resultLine1", st.passed + " of " + st.floors.length + " floors · " + st.score + " points");
    game.set("resultLine2", "Turn the tower so the ball drops through the gaps · red is deadly");
    game.set("canNext", false);
    game.sound("over", 0.9); game.shake(0.35, 0.4); game.flash("#FF2D4A", 0.3); game.vibrate(150);
    game.burst(b, { color: st.pal.ball, color2: "#FF2D4A", count: 40, speed: 5, shape: "dot" });
    if (st.ball) st.ball.hide();
    game.slowMotion(0.4, 0.8);
  }
  game.wait(won ? 1.6 : 1.2, () => game.showScreen("Results"));
}

// The feed's preview card plays itself: it turns the tower the short way to the nearest gap in the next floor.
function demoTurn(st, dt) {
  if (st.over || st.next >= st.floors.length) return;
  const kinds = st.floors[st.next];
  let best = null;
  for (let i = 0; i < H.sectors; i++) {
    if (kinds[i] !== "gap") continue;
    const d = (((i + 0.5) * SECT - st.ang) % 360 + 540) % 360 - 180;
    if (best === null || Math.abs(d) < Math.abs(best)) best = d;
  }
  if (best === null) return;
  const most = 420 * dt;
  st.ang += Math.max(-most, Math.min(most, best));
}

function step(st, game, dt) {
  if (st.over) return;
  const prevY = st.y;
  st.vy = Math.max(-H.vMax, st.vy - H.gravity * dt);
  st.y += st.vy * dt;
  const k = st.next;
  // Touching the next floor's top: a gap lets the ball in, anything else is a landing.
  if (st.vy < 0 && k <= st.floors.length) {
    const top = topY(k);
    if (prevY - H.ballR >= top - 1e-6 && st.y - H.ballR <= top) {
      const goal = k === st.floors.length;
      const kind = goal ? "goal" : st.floors[k][sectorAt(st.ang)];
      if (goal) {
        st.y = top + H.ballR; st.vy = 0;
        endLevel(st, game, true);
        return;
      }
      if (kind !== "gap" && st.fire) {
        st.fire = false; st.smashes++;
        passFloor(st, game, k, true);
        st.combo = 0;
        st.vy *= 0.6;
        paintBall(st, game);
      } else if (kind === "red") {
        st.y = top + H.ballR;
        endLevel(st, game, false);
        return;
      } else if (kind === "solid") {
        st.y = top + H.ballR; st.vy = H.bounce;
        st.bounces++; st.combo = 0; st.squash = 1;
        const b = ballPos(st);
        splat(st, game, b[0], top, b[2]);
        game.sound("pop", 0.35); game.vibrate(6);
      }
    }
  }
  // Fell below a floor: it is passed.
  while (st.next < st.floors.length && st.y < topY(st.next) - H.platH - H.ballR * 0.2) passFloor(st, game, st.next, false);
}

behaviour("Helix tower", {
  settings: { level: 0 },
  start(me, game) {
    const st = this;
    const level = Math.max(1, Math.min(LEVELS, Math.floor(Number(st.level || game.get("level") || 1))));
    st.level = level;
    st.pal = PALETTES[(level - 1) % PALETTES.length];
    st.floors = makeLevel(level);
    st.drawn = []; st.pool = {}; st.splats = [];
    st.ang = 0; st.y = topY(0) + 1.6; st.vy = 0; st.next = 0; st.combo = 0; st.fire = false;
    st.score = 0; st.passed = 0; st.bounces = 0; st.smashes = 0; st.over = false; st.won = false; st.squash = 0;
    st.followY = st.y; st.drag = null;
    st.ball = game.find("Ball"); st.cam = game.camera; st.sun = game.find("Sun light"); st.back = game.find("Backdrop"); st.glow = game.find("Glow");
    // The golden floor, the pole and the colours of this level.
    const n = st.floors.length;
    const goal = game.find("Goal"); if (goal) goal.setPosition(0, topY(n) - 0.2, 0);
    const goalText = game.find("Goal ring"); if (goalText) goalText.setPosition(0, topY(n) + 0.01, 0);
    const pole = game.find("Pole");
    if (pole) { const len = n * H.floorGap + 8; pole.setScale(H.rIn * 2, len, H.rIn * 2); pole.setPosition(0, 3 - len / 2, 0); pole.setColor(st.pal.pole); }
    if (st.back) st.back.setColor(st.pal.bg);
    if (st.glow) st.glow.setColor(st.pal.glow);
    paintBall(st, game);
    for (let k = 0; k < H.visible; k++) buildFloor(st, game, k);
    game.set("level", level); game.set("levelName", "Level " + level); game.set("nextLevel", Math.min(LEVELS, level + 1));
    game.set("score", 0); game.set("floorsPassed", 0); game.set("floorsTotal", n); game.set("progressPct", 0);
    game.set("won", false); game.set("canNext", false);
    game.popText("LEVEL " + level, [0, st.y + 1.4, 3], { color: "#FFFFFF", size: 0.9, life: 1.3 });
    game.sound("whoosh", 0.5);
    draw(st, game, 0);
  },
  update(me, game, dt) {
    const st = this;
    if (game.feed.mode === "preview") demoTurn(st, dt);
    step(st, game, dt);
    // Floors appear below as the ball falls.
    for (let k = st.next; k < Math.min(st.floors.length, st.next + H.visible); k++) buildFloor(st, game, k);
    if (st.fire && !st.over && Math.random() < 0.5) { const b = ballPos(st); game.burst([b[0], b[1] + 0.2, b[2]], { color: "#FF8A3D", color2: "#FFE27A", count: 2, speed: 1, size: 0.12, life: 0.35, gravity: -2 }); }
    draw(st, game, dt);
  },
  on: {
    pointerDown(me, game, p) { if (game.feed.mode !== "preview") this.drag = { x: p.x }; },
    pointerMove(me, game, p) {
      if (!this.drag || this.over || game.feed.mode === "preview") return;
      const dx = p.x - this.drag.x;
      this.drag.x = p.x;
      this.ang -= dx * H.sens;   // drag right: the tower turns right under the ball
    },
    pointerUp() { this.drag = null; },
  },
});

/** The ball, the camera circling with it, the light and the backdrop behind the tower. */
function draw(st, game, dt) {
  const r = st.ang * Math.PI / 180, b = ballPos(st);
  st.squash = Math.max(0, st.squash - dt * 6);
  const sq = st.squash, d = H.ballR * 2;
  if (st.ball && !(st.over && !st.won)) { st.ball.setPosition(b[0], b[1], b[2]); st.ball.setScale(d * (1 + sq * 0.25), d * (1 - sq * 0.3), d * (1 + sq * 0.25)); }
  // The camera only follows the ball down (bounces stay in view).
  if (st.y < st.followY) st.followY = st.y;
  st.camY = st.camY === undefined ? st.followY : st.camY + (st.followY - st.camY) * Math.min(1, dt * 10);
  const cy = st.camY + 3.4, ly = st.camY - 1.5;
  if (st.cam) { st.cam.setPosition(Math.sin(r) * H.camDist, cy, Math.cos(r) * H.camDist); st.cam.faceTowards([0, ly, 0]); }
  orient(st.sun, st.ang + 30, 50);
  if (st.back) { st.back.setPosition(-Math.sin(r) * 22, st.camY - 2, -Math.cos(r) * 22); orient(st.back, st.ang, 90); }
  if (st.glow) { st.glow.setPosition(-Math.sin(r) * 9, st.camY - 1, -Math.cos(r) * 9); orient(st.glow, st.ang, 90); }
}
`;

// ---------- the project ----------

const POST: PostSettings = { enabled: true, bloom: 0.45, bloomThreshold: 0.7, vignette: 0.35, saturation: 1.12, contrast: 1.06, brightness: 1.02, fringing: 0, sharpen: 0.12 };
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFD23C', dim: '#D8DEFF', panel: 'rgba(16,18,48,0.86)', gold: '#FFD23C' };

function towerScene(name: string): Scene {
  const s = newScene(name, '3d');
  s.post = { ...POST };
  s.look = 'studio';
  s.lookOverrides = { sky: '#1B2A5C', horizon: '#2F4C9A', ambient: '#AEB6D6', sun: '#FFFFFF', sunIntensity: 1.9, shadows: false, fog: false, exposure: 1.0, toneMapping: 'aces' };
  s.floorY = null;
  s.gravity = 0;
  s.objects = s.objects.filter((o) => o.name !== 'Ground');
  const cam = s.objects.find((o) => o.kind === 'camera')!;
  cam.position = [0, 3.4, HELIX.camDist];
  cam.rotation = [-20, 0, 0];
  cam.camera = { fov: 58, ortho: false, orthoHeight: 8, near: 0.1, far: 120, main: true, clearColor: '#1B2A5C' };
  const sun = s.objects.find((o) => o.kind === 'light')!;
  sun.light = { type: 'directional', color: '#FFFFFF', intensity: 1.9, shadows: false };
  sun.rotation = [50, 30, 0];
  return s;
}

function segment(name: string, color: string, red: boolean): SceneObject {
  const w = 2 * HELIX.rOut * Math.tan(Math.PI / HELIX.sectors);
  return prim(name, 'box', [0, 0, 0], [w, HELIX.platH + (red ? 0.02 : 0), HELIX.rOut - HELIX.rIn], color, { gloss: 0.55, batch: true, ...(red ? { emissive: '#6A0012' } : {}) });
}

export function helixFallProject(): Project {
  const p = newProject('Helix Fall', '3d');
  p.example = 'helixfall';
  p.settings.ui = { theme: 'arcade', primary: '#FF5C8A', accent: '#FFD23C', text: '#FFFFFF', panel: 'rgba(16,18,48,0.9)' };
  const lockArt = packArt('lock');
  p.assets = [lockArt];
  p.variables = [
    ...progressVariables(),
    newVariable('score', 0), newVariable('floorsPassed', 0), newVariable('floorsTotal', 1), newVariable('progressPct', 0),
    newVariable('levelName', ''), newVariable('nextLevel', 2),
  ];

  const script = newScript('Helix tower', 'developer', HELIX_SOURCE);
  script.steps = [
    'Lay out the level\'s floors: each has a gap; red segments appear from the third floor and grow in number on later levels; the golden floor waits at the bottom.',
    'The ball bounces on whatever is under it. Drag sideways to turn the tower (the camera and the ball circle round it).',
    'A floor the ball falls through breaks apart and scores level × drop count; three floors in a row light the fireball, which smashes the next platform it touches, red or not.',
    'Landing on red ends the level; landing on the golden floor clears it. Fewer bounces, more stars.',
  ];
  script.settings = [{ key: 'level', label: 'Play this level (0 = the chosen one)', value: 0, min: 0, max: HELIX_LEVELS, step: 1 }];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each level tile from the saved progress: stars, best score, lock.', 'Tap an open level to play it.'];
  picker.settings = [{ key: 'count', label: 'Levels', value: HELIX_LEVELS, min: 1, max: 40, step: 1 }];
  p.scripts = [script, picker];

  // ---- screens ----
  const hud = newScreen('Helix HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: '{level}', anchor: 'top', align: 'left', size: 'big', color: '#FFFFFF' }),
    el({ type: 'bar', bind: 'progressPct', max: 100, anchor: 'top', align: 'center', color: '#FFD23C' }),
    el({ type: 'text', text: '{nextLevel}', anchor: 'top', align: 'right', size: 'big', color: '#FFD23C' }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'text', text: '{score}', anchor: 'top', align: 'center', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Drag sideways to turn the tower', anchor: 'bottom', color: '#FFFFFF', showWhen: { name: 'floorsPassed', op: 'lt', value: 2 } }),
    el({ type: 'text', text: 'Red is deadly · fall 3 floors in a row for a fireball', anchor: 'bottom', size: 'small', color: '#D8DEFF', showWhen: { name: 'floorsPassed', op: 'lt', value: 2 } }),
  ];
  const pause = pauseScreen(COLORS, [el({ type: 'text', text: '{levelName} · {floorsPassed}/{floorsTotal} floors', anchor: 'center', color: COLORS.dim })]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('Levels', COLORS);
  const menuHud = menuScreen({
    title: ['HELIX', 'FALL'], tagline: 'Drop down the tower. Mind the red.',
    how: ['Drag sideways to turn the tower', 'Fall through 3 floors for a fireball', '★ {totalStars} / {maxStars}'],
    play: 'Play', playScene: 'Levels',
  }, COLORS);
  p.screens = [hud, pause, results, levelsHudScreen, menuHud];

  // ---- play ----
  const play = towerScene('Play');
  play.about = 'The tower. The Tower object runs the Helix tower script: it spawns the floors near the ball from the hidden segment templates and circles the camera round the pole.';
  const pole = prim('Pole', 'cylinder', [0, -15, 0], [HELIX.rIn * 2, 40, HELIX.rIn * 2], '#E9F4FF', { gloss: 0.5 });
  pole.about = 'The pole in the middle of the tower; the script makes it as tall as the level.';
  const ball = prim('Ball', 'sphere', [0, 1.6, HELIX.ballOrbit], [HELIX.ballR * 2, HELIX.ballR * 2, HELIX.ballR * 2], '#FFFFFF', { gloss: 0.9 });
  ball.about = 'The ball. It bounces on the platforms; the script moves it.';
  ball.behaviours = [newBehaviour('builtin', 'trail', 'Trail', { width: 0.35, seconds: 0.22, color: '#FFFFFF', glow: 1.2, taper: true, additive: false })];
  const goal = prim('Goal', 'cylinder', [0, -40, 0], [HELIX.rOut * 2 + 0.2, 0.4, HELIX.rOut * 2 + 0.2], '#FFD23C', { gloss: 0.7, emissive: '#7A5200' });
  goal.about = 'The golden floor at the bottom: land on it to clear the level.';
  const goalRing = prim('Goal ring', 'torus', [0, -40, 0], [3.4, 0.4, 3.4], '#FFFFFF', { unlit: true });
  goalRing.about = 'A white ring on the golden floor.';
  const backdrop = prim('Backdrop', 'plane', [0, 0, -22], [44, 1, 60], '#1B2A5C', { unlit: true, receive: false });
  backdrop.rotation = [90, 0, 0];
  backdrop.ignoreTaps = true;
  backdrop.about = 'The colour behind the tower; the script keeps it opposite the camera.';
  const glow = prim('Glow', 'cylinder', [0, 0, -9], [12, 0.01, 12], '#2F4C9A', { unlit: true, receive: false });
  glow.rotation = [90, 0, 0];
  glow.ignoreTaps = true;
  glow.about = 'A soft round light behind the tower.';
  const tower = group('Tower', [0, 0, 0], 'Runs the Helix tower script.');
  tower.behaviours = [newBehaviour('script', script.id, script.name, { level: 0 })];
  const templates = [
    hidden(segment('Segment', '#3DA5FF', false), 'one sixteenth of a platform (the script colours it per level).'),
    hidden(segment('Danger segment', '#FF2D4A', true), 'a red, deadly segment.'),
    hidden(prim('Splat', 'cylinder', [0, 0, 0], [0.6, 0.02, 0.6], '#FFFFFF', { unlit: true }), 'the mark the ball leaves where it bounces.'),
  ];
  play.objects.push(backdrop, glow, pole, goal, goalRing, ball, ...templates, tower);
  play.hud = [hud.id];
  play.rules = [saveProgressRule()];

  // ---- levels ----
  const tiles = levelTiles(Array.from({ length: HELIX_LEVELS }, (_, i) => `${i + 1}`), {
    w: 2.1, h: 1.75, gap: 0.28, cols: 3, center: [0, -0.7], edge: '#FFFFFF', label: '#FFFFFF', stars: '#FFD23C', info: '#E6EEF7',
    labelSize: 0.55, starsSize: 0.36, infoSize: 0.24, labelY: 0.35, starsY: -0.22, infoY: -0.6,
  }, lockArt.id);
  const levels = levelsScene('#16123E', 8.4, { ...POST, bloom: 0.3 }, tiles, picker, { count: HELIX_LEVELS, playScene: 'Play', tileColor: '#3D5BD9', doneColor: '#2FA56B', lockedColor: '#2A2950', perfectColor: '#E0A100' }, levelsHudScreen.id);

  // ---- menu: a short tower turning, a ball bouncing on it ----
  const menu = towerScene('Menu');
  menu.about = 'The title: a short helix tower turning, the ball bouncing on top.';
  const mcam = menu.objects.find((o) => o.kind === 'camera')!;
  mcam.position = [0, 1.2, 12.5];
  mcam.rotation = [-16, 0, 0];
  const show = group('Showcase tower', [0, 0, 0], 'A short tower that turns slowly (Spin built-in).');
  show.behaviours = [newBehaviour('builtin', 'spin', 'Spin', { speed: 30, axis: 'y' })];
  const parts: SceneObject[] = [child(prim('Showcase pole', 'cylinder', [0, -5, 0], [HELIX.rIn * 2, 13, HELIX.rIn * 2], '#E9F4FF', { gloss: 0.5 }), show)];
  const w = 2 * HELIX.rOut * Math.tan(Math.PI / HELIX.sectors);
  for (let f = 0; f < 4; f++) {
    for (let i = 0; i < HELIX.sectors; i++) {
      const gapAt = (f * 5) % HELIX.sectors;
      if (i === gapAt || i === (gapAt + 1) % HELIX.sectors || i === (gapAt + 2) % HELIX.sectors) continue;
      const red = (f === 2 && i === 9) || (f === 3 && (i === 3 || i === 12));
      const c = (i + 0.5) * (360 / HELIX.sectors), r = c * Math.PI / 180, rm = (HELIX.rIn + HELIX.rOut) / 2;
      const seg = child(prim(`Showcase floor ${f + 1} part ${i + 1}`, 'box', [Math.sin(r) * rm, 0.6 - f * HELIX.floorGap, Math.cos(r) * rm], [w, HELIX.platH, HELIX.rOut - HELIX.rIn], red ? '#FF2D4A' : HELIX_PALETTES[f % 2 ? 1 : 0].plat, { gloss: 0.55, batch: true, ...(red ? { emissive: '#6A0012' } : {}) }), show);
      seg.rotation = [0, c, 0];
      parts.push(seg);
    }
  }
  const mball = prim('Menu ball', 'sphere', [0.2, 1.3, HELIX.ballOrbit], [0.6, 0.6, 0.6], '#FFFFFF', { gloss: 0.9 });
  mball.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.9, speed: 1.6 })];
  const mback = prim('Menu backdrop', 'plane', [0, 0, -20], [60, 1, 60], '#1B2A5C', { unlit: true, receive: false });
  mback.rotation = [90, 0, 0];
  const mglow = prim('Menu glow', 'cylinder', [0, 0.5, -8], [11, 0.01, 11], '#2F4C9A', { unlit: true, receive: false });
  mglow.rotation = [90, 0, 0];
  const counter = group('Star counter', [0, 0, 0], 'Runs the Level picker with no tiles here, so the menu can show the star total.');
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: HELIX_LEVELS, playScene: 'Play' })];
  menu.objects.push(mback, mglow, show, ...parts, mball, counter);
  menu.hud = [menuHud.id];
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [menu, levels, play];
  p.start = menu.id;
  return p;
}
