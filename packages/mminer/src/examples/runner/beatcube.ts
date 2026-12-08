/**
 * Beat Cube: a 2D rhythm runner in portrait. A neon cube slides right on its own in time with a
 * synth track; tap to jump (it turns a quarter turn per jump and lands square), hold to keep
 * jumping every time it lands. Spikes kill, blocks carry you on top but kill you if you run into
 * their side, yellow pads launch you high, yellow rings give an air jump when you tap inside them,
 * and portals flip gravity so you run along the ceiling. Six levels from 96 to 132 BPM, every
 * obstacle on the beat grid (four cells to a beat), progress %, an attempt counter, three coins per
 * level and a practice mode that drops checkpoints (a practice clear opens the next level).
 *
 * Built the way a studio user would: the levels are text maps (one character per cell); the "Beat
 * run" developer script on the cube lays a map out from hidden neon templates (blocks, spikes, pads,
 * rings, portals, coins, beat lines), runs the fixed-step simulation (BEAT_CORE, the same code the
 * tests run), plays the song with pitched synth notes scheduled on the beat (game.note) plus drum
 * presets, and pulses the glow on every beat. The level select is the shared Level picker
 * (arcadekit.ts); HUD, pause (with the practice switch) and results are screens; a rule saves.
 */
import { newBehaviour, newObject, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, SceneObject, Vec3 } from '../../core/schema';
import {
  LEVEL_PICKER_SOURCE, act, el, flatScene, levelTiles, levelsHud, levelsScene, packArt, pauseScreen, progressVariables, quad,
  resultsScreen, rule, saveProgressRule, when, words, type ScreenColors,
} from '../arcadekit';

// ---------- levels as data ----------

/** Rows from the top (row 6) to the ground (row 0); fewer rows = the rows nearest the ground. */
type Seg = string[];

export interface SongSpec {
  /** MIDI note of the key's root (57 = A3). */
  root: number; minor: boolean;
  /** Chord roots (scale degrees, 1-based), one per bar, looping. */
  prog: number[];
  /** The lead: 8 steps (eighth notes) per bar, looping; 1-9 = scale degree above the root, '.' = rest. */
  lead: string;
  /** Bars of drums and bass before the lead comes in. */
  intro: number;
  wave: 'square' | 'sawtooth' | 'triangle';
}

export interface BeatLevel { name: string; bpm: number; map: string[]; song: SongSpec; tip: string }

export const ROWS = 7;
export const CELLS_PER_BEAT = 4;

/** Joins pieces side by side into the seven rows of a map (top row first). */
export function joinSegs(segs: Seg[]): string[] {
  const rows = Array.from({ length: ROWS }, () => '');
  for (const s of segs) {
    const w = Math.max(...s.map((r) => r.length));
    if (w % CELLS_PER_BEAT) throw new Error(`a piece must be whole beats wide: ${s.join('/')}`);
    for (let r = 0; r < ROWS; r++) rows[ROWS - 1 - r] += (s[s.length - 1 - r] ?? '').padEnd(w, '.');
  }
  return rows;
}
const gap = (beats: number): Seg => ['.'.repeat(beats * CELLS_PER_BEAT)];

// Characters: # block · ^ spike on the ground/a block · v spike hanging from the ceiling/a block ·
// J pad (floor) · j pad (ceiling) · O air-jump ring · U portal to the ceiling · D portal back down · c coin.
const SPECS: Array<{ name: string; bpm: number; tip: string; song: SongSpec; segs: Seg[] }> = [
  {
    name: 'First Pulse', bpm: 96, tip: 'Tap to jump the spikes',
    song: { root: 57, minor: true, prog: [1, 6, 3, 7], lead: '1.3.5.3.6.5.3...5.3.1.3.2...7...1.3.5.8.6.5.3...5.6.5.3.2.1...', intro: 2, wave: 'square' },
    segs: [
      gap(4),
      ['................', '^.......^.......'],
      ['................', '........^.......'],
      ['....c...........', '................', '....^.......^...'],
      ['................', '........########'],
      ['................', '....^...........', '########........'],
      ['................', '....^.......^...'],
      ['........', '..######', 'J.######'],
      ['.c..............', '####............', '####....^.......'],
      ['....c...........', '................', '....^.......^...'],
      gap(4),
    ],
  },
  {
    name: 'Step Up', bpm: 104, tip: 'Land on top of the blocks',
    song: { root: 60, minor: false, prog: [1, 5, 6, 4], lead: '3.5.8.5.6.5.3.2.3.5.8.9.8...5...3.5.8.5.6.8.9.8.7.6.5.3.2...', intro: 2, wave: 'square' },
    segs: [
      gap(4),
      ['................', '^.......^^......'],
      ['................', '....####....####'],
      ['....c...........', '................', '................'],
      ['................', '....^.......^...'],
      ['................', '....^^..........'],
      ['............####', '........########', '....############'],
      ['....^...........', '################', '################'],
      ['c...............', '................', '........^.......'],
      ['................', '....^^......^...'],
      ['..c.....', '........', '........', 'J.^.....'],
      ['................', '....^.......^^..'],
      gap(4),
    ],
  },
  {
    name: 'Ring Garden', bpm: 112, tip: 'Tap inside a ring to jump again in the air',
    song: { root: 62, minor: true, prog: [1, 4, 7, 3], lead: '5.3.1.3.5.6.5...4.6.8.6.5.4.3...5.3.1.3.5.6.8.9.8.7.6.5.4...', intro: 2, wave: 'sawtooth' },
    segs: [
      gap(4),
      ['................', '^.......^^......'],
      ['................', '......O.........', '................', '....^^^^^^......'],
      ['................', '....####....^...'],
      ['......c.........', '......O.........', '................', '....^^^^^^......'],
      ['................', '....^^......^...'],
      ['................', '........########', '....############'],
      ['................', '....^.......^...', '################'],
      ['....c...........', '....O...........', '................', '..^^^^^^........'],
      ['................', '....^...J.^.....'],
      ['................', '................', '..c.............', '................', '....^^......^...'],
      gap(4),
    ],
  },
  {
    name: 'Flip Side', bpm: 120, tip: 'Portals flip gravity: run on the ceiling',
    song: { root: 55, minor: true, prog: [1, 6, 7, 5], lead: '1.5.8.5.7.5.8.9.8.7.5...3.5.6.5.1.5.8.5.7.5.8.9.8.7.6.5.4...', intro: 2, wave: 'square' },
    segs: [
      gap(4),
      ['................', '^.......^^......'],
      ['................', '..U.............', '................'],
      ['....v.......v...', '................', '................', '................', '................', '................', '................'],
      ['........vv......', '................', '....c...........', '................', '................', '................', '................'],
      ['########........', '....D...........', '................', '................', '................', '................', '................'],
      ['............c...', '............^...'],
      ['................', '....####....^...'],
      ['................', '..U.............', '................'],
      ['....vv......v...', '................', '.........c......', '................', '................', '................', '................'],
      ['................', '..D.............', '................', '................', '................', '................', '................'],
      ['................', '....^^......^...'],
      gap(4),
    ],
  },
  {
    name: 'Neon Stairs', bpm: 126, tip: 'Hold to keep jumping up the stairs',
    song: { root: 59, minor: true, prog: [1, 6, 4, 5], lead: '8.7.5.3.5.7.8.9.8.7.5.3.2...3...1.3.5.8.9.8.7.5.6.5.3.2.1...', intro: 2, wave: 'sawtooth' },
    segs: [
      gap(4),
      ['................', '^.......^^......'],
      ['................', '................', '........########', '....############'],
      ['...........c....', '....########....', '################', '################'],
      ['................', '................', '................', '................'],
      ['................', '....^^......^^..'],
      ['................', '....O...........', '................', '..^^^^^^........'],
      ['................', '..U.............', '................'],
      ['....vv......##..', '.........c......', '................', '................', '................', '................', '................'],
      ['..........j.....', '................', '................', '................', '................', '................', '................'],
      ['................', '..D.............', '................', '................', '................', '................', '................'],
      ['................', '....^^......^...'],
      ['......c.........', '................', '................', '....J.^^........'],
      gap(4),
    ],
  },
  {
    name: 'Overdrive', bpm: 132, tip: 'Everything at once. Practice helps!',
    song: { root: 57, minor: true, prog: [1, 7, 6, 5], lead: '1.1.5.1.8.1.7.5.6.6.4.6.8.6.5.4.3.3.7.3.9.8.7.5.5.6.7.8.9.8.7.5', intro: 1, wave: 'sawtooth' },
    segs: [
      gap(3),
      ['................', '^.......^^......'],
      ['................', '....####..^.####'],
      ['................', '....^.......^^..'],
      ['................', '....O...........', '................', '..^^^^^^........'],
      ['................', '..U.............', '................'],
      ['....vv......v...', '................', '................', '................', '................', '................', '................'],
      ['..##........##..', '..##............', '................', '.......c........', '................', '................', '................'],
      ['................', '..D.............', '................', '................', '................', '................', '................'],
      ['................', '....^^......^...'],
      ['......c.........', '................', '................', '....J.^^........'],
      ['................', '........########', '....############'],
      ['................', '....^.......^...', '################'],
      ['................', '.c..............', '................', '....^^......^...'],
      gap(4),
    ],
  },
];

export const LEVELS: BeatLevel[] = SPECS.map((s) => ({
  name: s.name, bpm: s.bpm, tip: s.tip, map: joinSegs(s.segs),
  // The lead loops in whole bars (eight steps each).
  song: { ...s.song, lead: s.song.lead.padEnd(Math.ceil(s.song.lead.length / 8) * 8, '.') },
}));

/** Jump, gravity and the cube's sizes (metres, seconds). One cell = 1 m; four cells to a beat. */
export const PHYS = { G: 62, JUMP_V: 15, PAD_V: 19.5, ORB_V: 15, MAXV: 20, HALF: 0.5, HAZ: 0.34, TOL: 0.34, BUFFER: 0.12, CP_EVERY: 8 };

// ---------- the simulation (no engine calls; the tests run this too) ----------

export const BEAT_CORE = `// ---- Beat Cube core: maps, the cube, hazards, practice checkpoints ----
const LEVELS = __LEVELS__;
const PHYS = __PHYS__;
const DT = 1 / 60, ROWS = ${ROWS}, CPB = ${CELLS_PER_BEAT};

/** Lists what a map holds. Cell (c, r) spans x c..c+1, y r..r+1 (r = 0 is the bottom row); the floor is below 0, the ceiling above ROWS. */
function buildLevel(L) {
  const rows = L.map, W = Math.max(...rows.map((r) => r.length));
  const at = (c, r) => (rows[ROWS - 1 - r] || "")[c] || ".";
  const lv = { W, at, spikes: [], pads: [], orbs: [], portals: [], coins: [] };
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < W; c++) {
    const ch = at(c, r);
    if (ch === "^") lv.spikes.push({ c, r, up: true, x0: c + 0.32, x1: c + 0.68, y0: r, y1: r + 0.5 });
    else if (ch === "v") lv.spikes.push({ c, r, up: false, x0: c + 0.32, x1: c + 0.68, y0: r + 0.5, y1: r + 1 });
    else if (ch === "J") lv.pads.push({ c, r, up: true, x0: c + 0.05, x1: c + 0.95, y0: r, y1: r + 0.35 });
    else if (ch === "j") lv.pads.push({ c, r, up: false, x0: c + 0.05, x1: c + 0.95, y0: r + 0.65, y1: r + 1 });
    else if (ch === "O") lv.orbs.push({ c, r, x: c + 0.5, y: r + 0.5, used: false });
    else if (ch === "U" || ch === "D") lv.portals.push({ c, r, g: ch === "U" ? -1 : 1, x0: c + 0.1, x1: c + 0.9, y0: r - 1, y1: r + 2 });
    else if (ch === "c") lv.coins.push({ c, r, x: c + 0.5, y: r + 0.5, got: false, i: lv.coins.length });
  }
  return lv;
}
function solid(lv, c, r) { return r < 0 || r >= ROWS || lv.at(c, r) === "#"; }
/** Solid cells overlapping a box (the floor and ceiling rows count). */
function cellsIn(lv, x0, x1, y0, y1) {
  const out = [];
  for (let c = Math.floor(x0); c <= Math.floor(x1 - 1e-9); c++) for (let r = Math.floor(y0); r <= Math.floor(y1 - 1e-9); r++) if (solid(lv, c, r)) out.push({ c, r });
  return out;
}
function boxHit(ax0, ax1, ay0, ay1, b) { return ax1 > b.x0 && ax0 < b.x1 && ay1 > b.y0 && ay0 < b.y1; }

function newRun(levelNo, practice) {
  const L = LEVELS[levelNo - 1], lv = buildLevel(L);
  const speed = L.bpm / 60 * CPB;
  return { L, lv, level: levelNo, practice: !!practice, speed, t: 0, frame: 0,
    cube: { x: 0.5, y: 0.5, vy: 0, g: 1, grounded: true, rot: 0 },
    pressBuf: 0, over: false, won: false, dead: false, deaths: 0, coins: 0, pct: 0, cp: null, lastCpX: 0, events: [] };
}

function pctOf(st) { return Math.max(0, Math.min(100, Math.floor(st.cube.x / st.lv.W * 100))); }
function snapshot(st) { const c = st.cube; return { x: c.x, y: c.y, vy: c.vy, g: c.g, rot: c.rot, grounded: c.grounded, t: st.t, frame: st.frame }; }

/** Nothing dangerous in the next few cells: a fair place for a practice checkpoint. */
function safeAhead(st) {
  const c = st.cube, lv = st.lv, a = c.x - 1, b = c.x + 3;
  for (const s of lv.spikes) if (s.x1 > a && s.x0 < b) return false;
  for (const p of lv.pads) if (p.x1 > a && p.x0 < b) return false;
  for (const p of lv.portals) if (p.x1 > a && p.x0 < b) return false;
  for (const o of lv.orbs) if (o.x > a && o.x < b) return false;
  if (cellsIn(lv, c.x + 0.5, b, c.y - 0.4, c.y + 0.4).length) return false;
  return true;
}

function die(st, why) {
  const c = st.cube;
  st.events.push({ e: "die", why, x: c.x, y: c.y, pct: pctOf(st) });
  st.deaths++;
  if (st.practice) {
    // Back to the last checkpoint (or the start); rings and coins past it come back.
    const cp = st.cp || { x: 0.5, y: 0.5, vy: 0, g: 1, rot: 0, grounded: true, t: 0, frame: 0 };
    c.x = cp.x; c.y = cp.y; c.vy = cp.vy; c.g = cp.g; c.rot = cp.rot; c.grounded = cp.grounded;
    st.t = cp.t; st.frame = cp.frame; st.pressBuf = 0;
    for (const o of st.lv.orbs) if (o.x > cp.x) o.used = false;
    for (const k of st.lv.coins) if (k.x > cp.x && k.got) { k.got = false; st.coins--; st.events.push({ e: "coinBack", i: k.i }); }
    st.events.push({ e: "respawn", x: c.x, y: c.y, g: c.g });
  } else { st.over = true; st.won = false; st.dead = true; }
}

/** One fixed step. input: { down (finger or key held), press (pressed this step) }. */
function stepRun(st, input) {
  if (st.over) return;
  const c = st.cube, lv = st.lv, P = PHYS, H = P.HALF;
  st.t += DT; st.frame++;
  if (input && input.press) st.pressBuf = P.BUFFER;
  const down = !!(input && input.down);
  // ---- jump (a press, a buffered press, or holding) ----
  if (c.grounded && (down || st.pressBuf > 0)) {
    c.vy = c.g * P.JUMP_V; c.grounded = false; st.pressBuf = 0;
    st.events.push({ e: "jump", x: c.x, y: c.y });
  }
  // ---- along: the cube never stops; running into a side is the end ----
  c.x += st.speed * DT;
  if (cellsIn(lv, c.x - H, c.x + H, c.y - H + P.TOL, c.y + H - P.TOL).length) { die(st, "wall"); return; }
  // ---- up and down ----
  const wasGrounded = c.grounded;
  c.vy -= c.g * P.G * DT;
  c.vy = Math.max(-P.MAXV, Math.min(P.MAXV, c.vy));
  c.y += c.vy * DT;
  c.grounded = false;
  const hits = cellsIn(lv, c.x - H + 0.02, c.x + H - 0.02, c.y - H, c.y + H);
  if (hits.length) {
    const falling = c.vy * c.g <= 0;
    if (c.g > 0) {
      if (falling) {
        const top = Math.max(...hits.map((h) => h.r + 1));
        if (top - (c.y - H) <= P.TOL + 0.02) { c.y = top + H; c.vy = 0; c.grounded = true; }
        else { die(st, "wall"); return; }
      } else {
        const low = Math.min(...hits.map((h) => h.r));
        if (low >= ROWS) { c.y = low - H; c.vy = 0; }
        else { die(st, "bonk"); return; }
      }
    } else {
      if (falling) {
        const low = Math.min(...hits.map((h) => h.r));
        if ((c.y + H) - low <= P.TOL + 0.02) { c.y = low - H; c.vy = 0; c.grounded = true; }
        else { die(st, "wall"); return; }
      } else {
        const top = Math.max(...hits.map((h) => h.r + 1));
        if (top <= 0) { c.y = top + H; c.vy = 0; }
        else { die(st, "bonk"); return; }
      }
    }
  }
  // ---- spikes (a forgiving box), pads, rings, portals, coins ----
  const hz = P.HAZ;
  for (const s of lv.spikes) if (boxHit(c.x - hz, c.x + hz, c.y - hz, c.y + hz, s)) { die(st, "spike"); return; }
  for (const p of lv.pads) if (c.vy * c.g <= 0.5 && boxHit(c.x - H, c.x + H, c.y - H, c.y + H, p)) {
    c.vy = c.g * P.PAD_V; c.grounded = false; st.events.push({ e: "pad", x: p.c + 0.5, y: p.up ? p.r : p.r + 1 });
  }
  if (st.pressBuf > 0) for (const o of lv.orbs) if (!o.used && Math.hypot(o.x - c.x, o.y - c.y) < 0.95) {
    o.used = true; c.vy = c.g * P.ORB_V; c.grounded = false; st.pressBuf = 0; st.events.push({ e: "orb", x: o.x, y: o.y }); break;
  }
  for (const p of lv.portals) if (p.g !== c.g && boxHit(c.x - H, c.x + H, c.y - H, c.y + H, p)) {
    c.g = p.g; c.vy *= 0.4; c.grounded = false; st.events.push({ e: "portal", g: c.g, x: p.c + 0.5, y: p.r + 0.5 });
  }
  for (const k of lv.coins) if (!k.got && Math.hypot(k.x - c.x, k.y - c.y) < 0.8) { k.got = true; st.coins++; st.events.push({ e: "coin", i: k.i, x: k.x, y: k.y }); }
  if (st.pressBuf > 0) st.pressBuf = Math.max(0, st.pressBuf - DT);
  // ---- turning: a quarter turn over one jump, square again on landing ----
  if (!c.grounded) c.rot -= c.g * 90 / (2 * P.JUMP_V / P.G) * DT;
  else if (!wasGrounded) { c.rot = Math.round(c.rot / 90) * 90; st.events.push({ e: "land", x: c.x, y: c.y }); }
  // ---- practice checkpoints ----
  if (st.practice && c.grounded && c.x - st.lastCpX >= P.CP_EVERY && safeAhead(st)) {
    st.cp = snapshot(st); st.lastCpX = c.x; st.events.push({ e: "checkpoint", x: c.x, y: c.y, g: c.g });
  }
  // ---- progress and the end ----
  st.pct = pctOf(st);
  if (c.x - H >= lv.W) { st.over = true; st.won = true; st.pct = 100; st.events.push({ e: "win" }); }
  if (st.frame > 60 * 400) { st.over = true; st.won = false; }
}

/** A copy of a run (for the tests' search). */
function cloneRun(st) {
  const lv = st.lv;
  const lv2 = Object.assign({}, lv, { orbs: lv.orbs.map((o) => Object.assign({}, o)), coins: lv.coins.map((k) => Object.assign({}, k)) });
  return Object.assign({}, st, { lv: lv2, cube: Object.assign({}, st.cube), cp: st.cp ? Object.assign({}, st.cp) : null, events: [] });
}

/** Stars: a practice clear 1, a clear 2, a clear with all three coins 3. */
function starsFor(won, practice, coins, total) { return !won ? 0 : practice ? 1 : coins >= total ? 3 : 2; }
`.replace('__LEVELS__', JSON.stringify(LEVELS.map((l) => ({ name: l.name, bpm: l.bpm, map: l.map })))).replace('__PHYS__', JSON.stringify(PHYS));

// ---------- the play script ----------

/** Frames to tap at that clear each level (found by a search): the feed preview plays them. */
export const BEAT_DEMO_TAPS: number[][] = [
  [145, 220, 370, 482, 557, 661, 782, 932, 1007, 1195, 1307, 1382],
  [133, 203, 299, 368, 583, 653, 722, 852, 887, 922, 999, 1172, 1276, 1345, 1483, 1553],
  [124, 188, 285, 306, 405, 477, 542, 563, 670, 735, 791, 823, 927, 992, 1040, 1061, 1185, 1313, 1377],
  [116, 176, 386, 446, 536, 588, 806, 858, 926, 1106, 1166, 1346, 1406],
  [110, 167, 246, 274, 360, 596, 653, 696, 717, 939, 989, 1282, 1339],
  [78, 132, 207, 246, 323, 378, 419, 439, 651, 701, 730, 807, 978, 1032, 1189, 1216, 1305, 1360, 1414, 1469],
];

export const BEAT_PLAY_SOURCE = BEAT_CORE + `
// ---- in a game feed (Swipe & Play): the preview plays a level along recorded taps; a crash ends a run ----
const DEMO_TAPS = ${JSON.stringify(BEAT_DEMO_TAPS)};
const feedMode = (game) => (game.feed ? game.feed.mode : null);

// ---- music: pitched notes on the beat (game.note) plus drum presets ----
const SONGS = __SONGS__;
const MINOR = [0, 2, 3, 5, 7, 8, 10], MAJOR = [0, 2, 4, 5, 7, 9, 11];
function degree(S, d) { const sc = S.minor ? MINOR : MAJOR, k = d - 1; return S.root + 12 * Math.floor(k / 7) + sc[((k % 7) + 7) % 7]; }
/** Plays eighth-note step k of the song, \`delay\` seconds from now. */
function playStep(st, game, k, delay) {
  const S = SONGS[st.run.level - 1], stepT = 30 / st.run.L.bpm, bar = Math.floor(k / 8), s = k % 8;
  const chord = S.prog[bar % S.prog.length];
  // Drums: a kick on every beat (a dropping sine), a snare on 2 and 4, a soft hat in between.
  if (s % 2 === 0) game.note(92, 0.16, { wave: "sine", slide: 36, volume: 0.55, delay });
  const later = (fn) => { if (delay <= 0.01) fn(); else game.wait(delay, fn); };
  if (s === 2 || s === 6) later(() => game.sound("hit", 0.28));
  else if (s % 2 === 1) later(() => game.sound("click", 0.1));
  // Bass: the chord root, pumping octaves.
  game.note(degree(S, chord) - 24 + (s % 2 ? 12 : 0), stepT * 0.85, { wave: "sawtooth", volume: 0.11, delay });
  // Lead once the intro is over.
  if (bar >= S.intro) {
    const ch = S.lead[k % S.lead.length];
    if (ch >= "1" && ch <= "9") game.note(degree(S, Number(ch)), stepT * 1.6, { wave: S.wave, volume: 0.075, delay });
  }
}

// ---- drawing a level from its map ----
const COL = { up: "#FF4FD8", down: "#3DFFA2" };
function drawLevel(st, game) {
  const lv = st.run.lv, W = lv.W;
  st.coinArt = []; st.orbArt = []; st.cpArt = null;
  for (let r = 0; r < ROWS; r++) for (let c = 0; c < W; c++) if (lv.at(c, r) === "#") game.spawn("Block", [c + 0.5, r + 0.5, 0.05]);
  for (const s of lv.spikes) { const a = game.spawn("Spike", [s.c + 0.5, s.up ? s.r : s.r + 1, 0]); if (a && !s.up) a.setRotation(0, 0, 180); }
  for (const p of lv.pads) { const a = game.spawn("Pad", [p.c + 0.5, p.up ? p.r + 0.1 : p.r + 0.9, 0.06]); if (a && !p.up) a.setRotation(0, 0, 180); }
  for (const o of lv.orbs) st.orbArt.push(game.spawn("Ring", [o.x, o.y, 0.07]));
  for (const p of lv.portals) game.spawn(p.g < 0 ? "Portal up" : "Portal down", [p.c + 0.5, p.r + 0.5, 0.04]);
  for (const k of lv.coins) st.coinArt.push(game.spawn("Coin", [k.x, k.y, 0.08]));
  for (let b = 0; b * CPB <= W; b++) { const a = game.spawn(b % 4 ? "Beat line" : "Bar line", [b * CPB, ROWS / 2, -0.3]); if (a) st.beatLines.push(a); }
  const ground = game.spawn("Ground", [W / 2, -3, 0.1]); if (ground) ground.setScale(W + 40, 6, 1);
  const gl = game.spawn("Ground line", [W / 2, 0, 0.12]); if (gl) { gl.setScale(W + 40, 1, 1); st.groundLine = gl; }
  const roof = game.spawn("Roof", [W / 2, ROWS + 3, 0.1]); if (roof) roof.setScale(W + 40, 6, 1);
  const rl = game.spawn("Roof line", [W / 2, ROWS, 0.12]); if (rl) { rl.setScale(W + 40, 1, 1); st.roofLine = rl; }
  game.spawn("Finish", [W + 0.5, ROWS / 2, 0.02]);
}

function place(self, me, game) {
  const c = self.run.cube;
  me.setPosition(c.x, c.y, 0.5);
  me.setRotation(0, 0, c.rot);
  const cam = game.camera;
  const cx = c.x + 2.35;
  if (cam) cam.setPosition(cx, 4, 10);
  if (self.back) self.back.setPosition(cx * 0.6, 4, -2);
}

function setPct(self, game) {
  const p = self.run.pct;
  if (p !== game.get("pct")) game.set("pct", p);
}

function readProgress(game) {
  let d = null;
  try { d = JSON.parse(String(game.get("progress") || "{}")); } catch (e) { d = null; }
  if (!d || typeof d !== "object") d = {};
  d.s = Array.isArray(d.s) ? d.s : []; d.b = Array.isArray(d.b) ? d.b : []; d.v = Array.isArray(d.v) ? d.v : [];
  return d;
}
/** Keeps the best % of normal runs, the stars and the tile's best line. Returns whether the % is a new best. */
function record(game, n, pct, stars, practice) {
  const d = readProgress(game);
  while (d.s.length < n) { d.s.push(0); d.b.push(""); d.v.push(0); }
  const old = Number(d.v[n - 1]) || 0;
  const better = !practice && pct > old;
  if (better) d.v[n - 1] = pct;
  if (stars > (Number(d.s[n - 1]) || 0)) d.s[n - 1] = stars;
  const s = Number(d.s[n - 1]) || 0, v = Number(d.v[n - 1]) || 0;
  d.b[n - 1] = s >= 3 ? "All coins!" : s === 2 ? "Cleared" : s === 1 ? "Practice ✓ · " + v + "%" : v ? "Best " + v + "%" : "";
  game.set("progress", JSON.stringify(d));
  return { better, best: Math.max(old, practice ? 0 : pct) };
}

function react(self, me, game, ev) {
  const run = self.run;
  if (ev.e === "jump") { game.sound("jump", 0.22); return; }
  if (ev.e === "land") { game.burst([ev.x - 0.3, ev.y - 0.5 * run.cube.g, 0.6], { color: "#3DF2FF", color2: "#FFFFFF", count: 6, speed: 1.6, size: 0.08, life: 0.3 }); return; }
  if (ev.e === "pad") { game.sound("whoosh", 0.5); game.burst([ev.x, ev.y, 0.6], { color: "#FFE14D", color2: "#FFFFFF", count: 18, speed: 3.5, shape: "star" }); game.vibrate(10); return; }
  if (ev.e === "orb") {
    game.sound("pop", 0.6); game.vibrate(10);
    game.burst([ev.x, ev.y, 0.6], { color: "#FFE14D", color2: "#FFFFFF", count: 22, speed: 3.5, shape: "star", gravity: 0 });
    const a = self.orbArt[run.lv.orbs.findIndex((o) => o.x === ev.x && o.y === ev.y)];
    if (a) a.setOpacity(0.35);
    return;
  }
  if (ev.e === "portal") {
    game.sound("whoosh", 0.7); game.flash(ev.g < 0 ? COL.up : COL.down, 0.12); game.postPulse({ bloom: 0.8, fringing: 0.5 }, 0.4); game.vibrate(20);
    game.popText(ev.g < 0 ? "FLIP!" : "DOWN!", [ev.x + 1.5, ev.y + 1.5, 1], { color: ev.g < 0 ? COL.up : COL.down, size: 0.6, life: 0.6 });
    return;
  }
  if (ev.e === "coin") {
    const a = self.coinArt[ev.i]; if (a) a.hide();
    game.sound("coin", 0.7); game.vibrate(15);
    game.burst([ev.x, ev.y, 0.6], { color: "#FFD23C", color2: "#FFFFFF", count: 24, speed: 3.5, shape: "star", gravity: 0 });
    game.popText("◆ " + run.coins + " / " + run.lv.coins.length, [ev.x, ev.y + 0.9, 1], { color: "#FFD23C", size: 0.5 });
    game.set("coins", run.coins);
    return;
  }
  if (ev.e === "coinBack") { const a = self.coinArt[ev.i]; if (a) a.show(); game.set("coins", run.coins); return; }
  if (ev.e === "checkpoint") {
    if (!self.cpArt) self.cpArt = game.spawn("Checkpoint", [ev.x, ev.y, 0.3]);
    else self.cpArt.setPosition(ev.x, ev.y, 0.3);
    if (self.cpArt) self.cpArt.setRotation(0, 0, 45);
    game.sound("select", 0.35);
    return;
  }
  if (ev.e === "die") {
    me.hide();
    game.burst([ev.x, ev.y, 0.6], { color: "#3DF2FF", color2: "#FF4FD8", count: 60, speed: 6, shape: "square" });
    game.burst([ev.x, ev.y, 0.6], { color: "#FFFFFF", color2: "#FFE14D", count: 24, speed: 3, shape: "star" });
    game.shake(0.3, 0.35); game.flash("#FF4FD8", 0.15); game.postPulse({ bloom: 1.6, fringing: 0.8, saturation: 0.3 }, 0.5);
    game.sound("fail", 0.7); game.vibrate(70);
    if (run.practice) {
      game.add("attempts", 1);
      self.freeze = 0.55;
    }
    return;
  }
  if (ev.e === "respawn") { self.respawned = true; return; }
}

function finish(self, me, game) {
  self.ended = true;
  const run = self.run, n = run.level, total = run.lv.coins.length;
  const stars = starsFor(run.won, run.practice, run.coins, total);
  const res = record(game, n, run.won ? 100 : run.pct, stars, run.practice);
  game.set("best", res.best);
  game.set("won", run.won); game.set("canNext", run.won && n < LEVELS.length);
  game.set("resultStars", ["☆☆☆", "★☆☆", "★★☆", "★★★"][stars]);
  const tries = Number(game.get("attempts") || 1);
  if (run.won) {
    game.set("resultTitle", run.practice ? "Practice clear!" : stars === 3 ? "Perfect clear!" : "Level clear!");
    game.set("resultLine1", (run.practice ? "Practice · " : "") + "Attempt " + tries + " · ◆ " + run.coins + "/" + total);
    game.set("resultLine2", run.practice ? "Now clear it without checkpoints for ★★" : stars < 3 ? "Grab all three ◆ in one run for ★★★" : "Every coin, every beat.");
    game.sound("cheer", 0.8); game.wait(0.15, () => game.sound("clear", 0.8));
    game.flash("#FFFFFF", 0.25); game.postPulse({ bloom: 1.2 }, 1);
    for (let i = 0; i < 6; i++) game.wait(i * 0.12, () => game.burst([run.cube.x + game.random(-1, 3), game.random(1, 6), 1], { color: game.pick(["#3DF2FF", "#FF4FD8", "#FFE14D", "#3DFFA2"]), color2: "#FFFFFF", count: 30, speed: 5, shape: "star", gravity: 0 }));
    game.popText("100%", [run.cube.x + 1.5, 5, 1], { color: "#3DFFA2", size: 1.2, life: 1.4 });
  } else {
    game.set("resultTitle", (run.pct >= 85 ? "So close! " : "Crashed at ") + run.pct + "%");
    game.set("resultLine1", res.better ? "NEW BEST " + run.pct + "%" : "Best " + res.best + "%");
    game.set("resultLine2", "Attempt " + tries + " · try Practice to learn the tricky bits");
    if (res.better && run.pct >= 5) game.popText("NEW BEST " + run.pct + "%", [run.cube.x + 1.5, run.cube.y + 1.6, 1], { color: "#FFE14D", size: 0.7, life: 1.2 });
  }
  // A clear shows the results; a crash goes straight into the next attempt (Pause leads out).
  if (run.won) game.wait(1.5, () => game.showScreen("Results"));
  else {
    game.popText(run.pct + "%", [run.cube.x + 1.5, run.cube.y + 0.6, 1], { color: "#FFFFFF", size: 0.9, life: 0.8 });
    // In a game feed one attempt is the run: a crash ends it with the % (levels cleared before count 100 each).
    if (feedMode(game)) game.wait(1.0, () => game.feed.over());
    else game.wait(1.0, () => game.restartScene());
  }
}

behaviour("Beat run", {
  settings: { replay: "" },
  start(me, game) {
    // The feed's preview plays a random level along taps that clear it.
    if (feedMode(game) === "preview") { const k = Math.floor(game.random(0, DEMO_TAPS.length)) % DEMO_TAPS.length; game.set("level", k + 1); game.set("practice", false); this.replay = DEMO_TAPS[k].join(","); }
    const n = Math.max(1, Math.min(LEVELS.length, Math.floor(Number(game.get("level") || 1))));
    const practice = !!game.get("practice");
    this.run = newRun(n, practice);
    this.acc = 0; this.down = false; this.press = false; this.ended = false; this.freeze = 0; this.step = -1; this.beat = -1;
    this.beatLines = []; this.back = game.find("Backdrop");
    drawLevel(this, game);
    // Attempts count per level; picking another level starts again from 1.
    if (Number(game.get("attemptLevel") || 0) !== n) { game.set("attemptLevel", n); game.set("attempts", 0); }
    game.add("attempts", 1);
    const L = this.run.L;
    game.set("levelName", n + " · " + L.name); game.set("pct", 0); game.set("coins", 0); game.set("coinsTotal", this.run.lv.coins.length);
    game.set("won", false); game.set("canNext", false); game.set("bpmText", L.bpm + " BPM");
    const d = readProgress(game); game.set("best", Number(d.v[n - 1]) || 0);
    game.popText("Attempt " + game.get("attempts"), [3.2, 5.2, 1], { color: "#FFFFFF", size: 0.75, life: 1.3 });
    if (practice) game.popText("PRACTICE", [3.2, 4.3, 1], { color: "#3DFFA2", size: 0.5, life: 1.3 });
    place(this, me, game);
  },
  update(me, game, dt) {
    const run = this.run;
    if (this.freeze > 0) {
      this.freeze -= dt;
      if (this.freeze <= 0) { me.show(); if (me.clearTrail) me.clearTrail(); this.step = Math.floor(run.cube.x / 2) - 1; }
      return;
    }
    this.acc += Math.min(dt, 0.1);
    while (this.acc >= DT && !run.over && this.freeze <= 0) {
      this.acc -= DT;
      // A recorded run (settings: replay) plays itself: frame numbers to tap at, "h" holds all along.
      let input;
      if (this.replay) input = { down: this.replay === "h", press: this.replay !== "h" && ("," + this.replay + ",").indexOf("," + (run.frame + 1) + ",") >= 0 };
      else input = { down: this.down || game.input.keys.has(" ") || game.input.keys.has("ArrowUp"), press: this.press };
      this.press = false;
      stepRun(run, input);
      for (const ev of run.events) react(this, me, game, ev);
      run.events.length = 0;
    }
    if (this.freeze > 0) return;
    // ---- the song: schedule the next eighth note ahead so it lands exactly on the beat ----
    const x = run.cube.x, cur = Math.floor(x / 2);
    if (!run.over) {
      while (this.step < cur + 1) {
        const k = this.step + 1;
        playStep(this, game, k, Math.max(0, (k * 2 - x) / run.speed));
        this.step = k;
      }
      const beat = Math.floor(x / CPB);
      if (beat !== this.beat) {
        this.beat = beat;
        const bar = beat % 4 === 0;
        game.postPulse({ bloom: bar ? 0.5 : 0.25 }, 0.22);
        if (this.back) { game.tween(this.back, { scale: [bar ? 1.06 : 1.03, bar ? 1.06 : 1.03, 1] }, 0.05, { then: () => game.tween(this.back, { scale: [1, 1, 1] }, 0.3, { ease: "out" }) }); }
        if (this.groundLine) this.groundLine.flash("#FFFFFF", 0.1);
      }
    }
    setPct(this, game);
    place(this, me, game);
    if (run.over && !this.ended) finish(this, me, game);
  },
  on: {
    pointerDown(me, game) { if (feedMode(game) === "preview") return; this.down = true; this.press = true; },
    pointerUp(me, game) { this.down = false; },
    keyDown(me, game, key) { if (feedMode(game) !== "preview" && (key === " " || key === "ArrowUp" || key === "w")) this.press = true; },
  },
});
`.replace('__SONGS__', JSON.stringify(LEVELS.map((l) => l.song)));

/** The title cube hops a quarter turn on every beat. */
export const TITLE_HOP_SOURCE = `behaviour("Title hop", {
  settings: { bpm: 112 },
  start(me, game) { this.t = 0; this.rot = 0; this.home = me.position; },
  update(me, game, dt) {
    this.t += dt;
    const beat = 60 / this.bpm;
    if (this.t >= beat) {
      this.t -= beat;
      this.rot -= 90;
      const h = this.home;
      game.tween(me, { position: [h[0], h[1] + 1.3, h[2]], rotation: [0, 0, this.rot + 45] }, beat * 0.45, { ease: "out", then: () => game.tween(me, { position: h, rotation: [0, 0, this.rot] }, beat * 0.45, { ease: "in" }) });
      game.postPulse({ bloom: 0.3 }, 0.2);
    }
  },
});
`;

// ---------- art ----------

const BG = '#0A0622';
const CYAN = '#3DF2FF', PINK = '#FF4FD8', YELLOW = '#FFE14D', GREEN = '#3DFFA2', BLOCK_EDGE = '#7A5CFF';
const POST: PostSettings = { enabled: true, bloom: 1.0, bloomThreshold: 0.45, vignette: 0.5, saturation: 1.25, contrast: 1.1, brightness: 1.0, fringing: 0.08, sharpen: 0.1, tonemap: 'neutral' };
export const ORTHO = 8;

function hidden(o: SceneObject, about: string): SceneObject { o.visible = false; o.position = [0, -40, 0]; o.about = `Template: ${about}`; o.ignoreTaps = true; return o; }
function g(name: string, about: string, scale?: Vec3): SceneObject { const o = hidden(newObject('group', name, [0, -40, 0]), about); if (scale) o.scale = scale; return o; }
const part = (name: string, pos: Vec3, w: number, h: number, color: string, parent: SceneObject, rot = 0) => quad(name, pos, w, h, color, { parent: parent.id, rot, batch: true, ignoreTaps: true });

/** The player's cube: a bright outline, a dark fill, a face; the script on it runs the level. */
function cube(name: string, scriptRef: { id: string; name: string } | null, settings: Record<string, string | number | boolean> = {}): SceneObject[] {
  const c = newObject('group', name, [0.5, 0.5, 0.5]);
  c.tags = ['player'];
  c.about = 'The cube. It slides right on the beat; tap to jump, hold to keep jumping. Its script runs the whole level.';
  if (scriptRef) {
    c.behaviours = [
      newBehaviour('script', scriptRef.id, scriptRef.name, settings),
      newBehaviour('builtin', 'trail', 'Trail', { width: 0.32, seconds: 0.35, color: CYAN, glow: 1.6, taper: true, additive: true }),
    ];
  }
  return [c,
    quad(`${name} edge`, [0, 0, 0], 1, 1, CYAN, { parent: c.id }),
    quad(`${name} fill`, [0, 0, 0.01], 0.78, 0.78, '#14204A', { parent: c.id }),
    quad(`${name} face`, [0, 0, 0.02], 0.46, 0.46, CYAN, { parent: c.id }),
    quad(`${name} eye L`, [-0.1, 0.06, 0.03], 0.1, 0.14, '#0A0622', { parent: c.id }),
    quad(`${name} eye R`, [0.1, 0.06, 0.03], 0.1, 0.14, '#0A0622', { parent: c.id }),
  ];
}

/** Faint turning squares far behind; the script keeps the group slower than the camera and pulses it on the beat. */
function backdrop(): SceneObject[] {
  const b = newObject('group', 'Backdrop', [0, 4, -2]);
  b.about = 'Decoration far behind the level. The script scrolls it slower than the camera and pulses it on every beat.';
  const out: SceneObject[] = [b];
  const tints = ['#1A0E46', '#120A38', '#22104F', '#0E1640'];
  for (let i = 0; i < 70; i++) {
    const size = 1.4 + ((i * 7) % 5) * 0.6;
    const x = i * 3.1 - 12 + ((i * 13) % 5) * 0.4, y = ((i * 37) % 13) - 6;
    const sq = quad(`Backdrop square ${i + 1}`, [x, y, -(i % 3) * 0.01], size, size, tints[i % tints.length], { rot: (i * 23) % 90, parent: b.id, batch: true, ignoreTaps: true });
    if (i % 3 === 0) sq.behaviours = [newBehaviour('builtin', 'spin', 'Spin', { speed: i % 2 ? 10 : -8, axis: 'z' })];
    out.push(sq);
  }
  return out;
}

/** Every template the Beat run script spawns, hidden. */
function templates(): SceneObject[] {
  const out: SceneObject[] = [];
  const block = g('Block', 'a solid block (land on top; its side is deadly).');
  out.push(block, part('Block edge', [0, 0, 0], 1, 1, BLOCK_EDGE, block), part('Block fill', [0, 0, 0.01], 0.84, 0.84, '#1C1250', block), part('Block core', [0, 0, 0.02], 0.3, 0.3, '#33228A', block, 45));
  // A spike: a turned square squeezed sideways, half sunk into what it stands on (that hides the lower half).
  const spike = g('Spike', 'a spike (its lower half hides in the ground or block under it).', [0.64, 1, 1]);
  out.push(spike, part('Spike edge', [0, 0, 0], 1.13, 1.13, PINK, spike, 45), part('Spike fill', [0, -0.08, 0.01], 0.72, 0.72, '#4A0F44', spike, 45));
  const pad = g('Pad', 'a yellow jump pad: it launches the cube high.');
  out.push(pad, part('Pad glow', [0, 0.05, -0.01], 1.0, 0.36, '#6B5A10', pad), part('Pad top', [0, 0, 0], 0.86, 0.2, YELLOW, pad));
  const ring = g('Ring', 'a yellow ring: tap inside it for a jump in the air.');
  ring.behaviours = [newBehaviour('builtin', 'spin', 'Spin', { speed: 140, axis: 'z' })];
  out.push(ring, part('Ring edge', [0, 0, 0], 0.86, 0.86, YELLOW, ring, 45), part('Ring hole', [0, 0, 0.01], 0.6, 0.6, '#2A2208', ring, 45), part('Ring core', [0, 0, 0.02], 0.22, 0.22, YELLOW, ring, 45));
  for (const [name, color, fill, label] of [['Portal up', PINK, '#3A0A35', '▲'], ['Portal down', GREEN, '#0A3A2A', '▼']] as const) {
    const p = g(name, `a gravity portal (${label === '▲' ? 'up to the ceiling' : 'back down to the floor'}).`);
    out.push(p, part(`${name} glow`, [0, 0, -0.01], 1.0, 3.3, fill, p), part(`${name} edge`, [0, 0, 0], 0.7, 3.0, color, p), part(`${name} fill`, [0, 0, 0.01], 0.4, 2.6, fill, p));
    const t = words(`${name} arrow`, label, [0, 0, 0.03], 0.5, color, p.id);
    out.push(t);
  }
  const coin = g('Coin', 'a coin (three per level; all three in one clear for ★★★).');
  coin.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.12, speed: 1.2 })];
  out.push(coin, part('Coin edge', [0, 0, 0], 0.62, 0.62, '#FFD23C', coin, 45), part('Coin fill', [0, 0, 0.01], 0.4, 0.4, '#8A5A00', coin, 45), part('Coin shine', [0, 0, 0.02], 0.16, 0.16, '#FFF6C8', coin, 45));
  const cp = g('Checkpoint', 'the practice checkpoint (a green diamond where you come back).');
  out.push(cp, part('Checkpoint edge', [0, 0, 0], 0.5, 0.5, GREEN, cp), part('Checkpoint core', [0, 0, 0.01], 0.24, 0.24, '#FFFFFF', cp));
  out.push(hidden(quad('Beat line', [0, 0, 0], 0.05, 7, '#1E1550', { batch: true }), 'a faint line on every beat.'));
  out.push(hidden(quad('Bar line', [0, 0, 0], 0.08, 7, '#2E2070', { batch: true }), 'a line at the start of every bar.'));
  out.push(hidden(quad('Ground', [0, 0, 0], 1, 1, '#120A33'), 'the ground under the run (stretched).'));
  out.push(hidden(quad('Ground line', [0, 0, 0], 1, 0.1, CYAN), 'the bright edge of the ground.'));
  out.push(hidden(quad('Roof', [0, 0, 0], 1, 1, '#0F0830'), 'the ceiling over the run (stretched).'));
  out.push(hidden(quad('Roof line', [0, 0, 0], 1, 0.08, '#5B3DFF'), 'the edge of the ceiling.'));
  const fin = g('Finish', 'the finish wall at the end of the level.');
  out.push(fin, part('Finish glow', [0, 0, -0.01], 1.6, 7, '#0A4A33', fin), part('Finish bar', [0, 0, 0], 0.3, 7, GREEN, fin));
  const fw = words('Finish label', 'CLEAR', [0, 1.5, 0.03], 0.6, '#FFFFFF', fin.id);
  fw.rotation = [0, 0, 90];
  out.push(fw);
  return out;
}

const COLORS: ScreenColors = { text: '#FFFFFF', accent: CYAN, dim: '#B8B0E8', panel: 'rgba(10,6,34,0.88)', gold: YELLOW };

export function beatCubeProject(): Project {
  const p = newProject('Beat Cube', '2d');
  p.example = 'beatcube';
  p.settings.ui = { theme: 'neon', primary: PINK, accent: CYAN };
  const lockArt = packArt('lock');
  p.assets = [lockArt];
  p.variables = [
    ...progressVariables(),
    newVariable('levelName', ''), newVariable('pct', 0), newVariable('best', 0), newVariable('attempts', 0), newVariable('attemptLevel', 0),
    newVariable('practice', false, true), newVariable('coins', 0), newVariable('coinsTotal', 3), newVariable('bpmText', ''),
  ];

  const run = newScript('Beat run', 'developer', BEAT_PLAY_SOURCE);
  run.steps = [
    'Read the level map and lay it out from the templates: blocks, spikes, pads, rings, portals, coins, beat lines, the ground and the ceiling.',
    'The cube slides right at four cells per beat. Tap to jump (a quarter turn per jump, square again on landing); hold to jump again on every landing.',
    'Landing on a block carries you; running into its side, a spike, or bumping your head ends the run. Pads launch you, a tap inside a ring jumps in the air, portals flip gravity.',
    'The song plays with pitched notes scheduled on the beat (kick, snare, hat, pumping bass and a lead); the glow and the background pulse on every beat.',
    'Practice mode drops a checkpoint every couple of beats where it is safe and brings you back to it.',
    'A crash shows how far you got (a new best is kept) and the next attempt starts at once; Pause leads out.',
    'At the end: stars (practice clear 1, clear 2, clear with all three coins 3), best % and the results.',
  ];
  run.settings = [{ key: 'replay', label: 'Play a recorded run (frame numbers to tap at, or h to hold)', value: '' }];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each level tile from the saved progress: stars, best line, lock.', 'Tap an open level to play it.'];
  picker.settings = [{ key: 'count', label: 'Levels', value: LEVELS.length, min: 1, max: 40, step: 1 }];
  const hop = newScript('Title hop', 'developer', TITLE_HOP_SOURCE);
  hop.steps = ['On every beat the cube hops and turns a quarter turn.'];
  hop.settings = [{ key: 'bpm', label: 'Beats per minute', value: 112, min: 60, max: 200, step: 1 }];
  p.scripts = [run, picker, hop];

  // ---- screens ----
  const hud = newScreen('Play HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: '{levelName}', anchor: 'top', align: 'left', size: 'small', color: '#FFFFFF' }),
    el({ type: 'text', text: '{pct}%', anchor: 'top', align: 'center', size: 'big', color: '#FFFFFF' }),
    el({ type: 'button', text: '❚❚', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'bar', bind: 'pct', max: 100, anchor: 'top', align: 'center', color: CYAN }),
    el({ type: 'text', text: 'Attempt {attempts}', anchor: 'top', align: 'left', size: 'small', color: '#B8B0E8' }),
    el({ type: 'text', text: '◆ {coins}/{coinsTotal}', anchor: 'top', align: 'right', size: 'small', color: '#FFD23C' }),
    el({ type: 'text', text: 'PRACTICE', anchor: 'top', align: 'center', size: 'small', color: GREEN, showWhen: { name: 'practice', op: 'eq', value: true } }),
    el({ type: 'text', text: 'Tap to jump · hold to keep jumping', anchor: 'bottom', size: 'small', color: '#D8D0FF', showWhen: { name: 'level', op: 'lte', value: 2 } }),
  ];
  const pause = pauseScreen(COLORS, [
    el({ type: 'text', text: '{levelName} · {pct}% · best {best}%', anchor: 'center', color: '#B8B0E8' }),
    el({ type: 'button', text: 'Practice mode', anchor: 'center', style: 'ghost', showWhen: { name: 'practice', op: 'eq', value: false }, actions: [act('setVar', { name: 'practice', value: true }), act('save'), act('hideScreen', { screen: 'Pause' }), act('restartScene')] }),
    el({ type: 'button', text: 'Normal mode', anchor: 'center', style: 'ghost', showWhen: { name: 'practice', op: 'eq', value: true }, actions: [act('setVar', { name: 'practice', value: false }), act('save'), act('hideScreen', { screen: 'Pause' }), act('restartScene')] }),
  ]);
  const results = resultsScreen(COLORS);
  results.elements.push(
    el({ type: 'button', text: 'Practice', anchor: 'center', style: 'ghost', showWhen: { name: 'won', op: 'eq', value: false }, actions: [act('hideScreen', { screen: 'Results' }), act('setVar', { name: 'practice', value: true }), act('save'), act('restartScene')] }),
    el({ type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Results' }), act('goToScene', { scene: 'Menu' })] }),
  );
  const levelsHudScreen = levelsHud('Levels', COLORS);
  levelsHudScreen.elements.push(
    el({ type: 'button', text: 'Practice: off', anchor: 'bottom', style: 'ghost', showWhen: { name: 'practice', op: 'eq', value: false }, actions: [act('setVar', { name: 'practice', value: true }), act('save'), act('playSound', { preset: 'click' })] }),
    el({ type: 'button', text: 'Practice: on', anchor: 'bottom', style: 'ghost', showWhen: { name: 'practice', op: 'eq', value: true }, actions: [act('setVar', { name: 'practice', value: false }), act('save'), act('playSound', { preset: 'click' })] }),
  );
  const menuScreen = newScreen('Menu screen', 'hud');
  menuScreen.elements = [
    el({ type: 'text', text: 'BEAT CUBE', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Jump to the beat', anchor: 'top', color: CYAN }),
    el({ type: 'text', text: 'Tap to jump · hold to keep jumping', anchor: 'center', size: 'small', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Yellow pads launch you · tap in a ring to jump again', anchor: 'center', size: 'small', color: YELLOW }),
    el({ type: 'text', text: 'Portals flip gravity · sides and spikes are deadly', anchor: 'center', size: 'small', color: PINK }),
    el({ type: 'text', text: 'Practice mode drops checkpoints', anchor: 'center', size: 'small', color: GREEN }),
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {totalStars} / {maxStars}', anchor: 'bottom', size: 'small', color: YELLOW }),
  ];
  p.screens = [hud, pause, results, levelsHudScreen, menuScreen];

  // ---- play ----
  const play = flatScene('Play', BG, ORTHO, POST);
  play.about = 'One level at a time: cells are 1 m, the ground is y 0 and the ceiling y 7; the cube runs right at four cells per beat. The Beat run script on the Cube lays the level out from the hidden templates.';
  play.hud = [hud.id];
  const cam = play.objects.find((o) => o.camera?.main)!;
  cam.position = [2.85, 4, 10];
  cam.about = 'A side view 16 m tall; the script keeps the cube a fifth in from the left.';
  play.objects.push(...backdrop(), ...templates(), ...cube('Cube', run));
  play.rules = [saveProgressRule(), rule('Save the mode', 'progress', [when('varChanged', { name: 'practice' })], [act('save')])];

  // ---- levels ----
  const tiles = levelTiles(LEVELS.map((l) => l.name), {
    w: 3.3, h: 2.7, gap: 0.3, cols: 2, center: [0, -0.4], edge: CYAN, label: '#FFFFFF', stars: YELLOW, info: '#E6DEFF',
    labelSize: 0.4, starsSize: 0.46, infoSize: 0.28, labelY: 0.6, starsY: -0.45, infoY: -0.95, sub: { color: '#B8B0E8', size: 0.26, y: 0.15 },
  }, lockArt.id, LEVELS.map((l) => `${l.bpm} BPM`));
  const levels = levelsScene(BG, ORTHO, POST, tiles, picker, { count: LEVELS.length, playScene: 'Play', tileColor: '#3B1E8F', doneColor: '#5A2BB8', lockedColor: '#1E1840', perfectColor: '#B8327E' }, levelsHudScreen.id, backdrop().map((o) => { if (o.name === 'Backdrop') o.position = [0, 0, -2]; return o; }));

  // ---- menu: the cube hops on the beat over a strip of ground ----
  const menu = flatScene('Menu', BG, ORTHO, POST);
  menu.about = 'The title: the cube hops a quarter turn on every beat over a neon floor.';
  menu.hud = [menuScreen.id];
  const mc = cube('Title cube', null);
  mc[0].position = [0, -3.5, 0.5];
  mc[0].scale = [1.4, 1.4, 1];
  mc[0].behaviours = [newBehaviour('script', hop.id, hop.name, { bpm: 112 })];
  const counter = newObject('group', 'Star counter', [0, 0, 0]);
  counter.about = 'Runs the Level picker with no tiles here, so the menu can show the star total.';
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: LEVELS.length, playScene: 'Play' })];
  const deco: SceneObject[] = [
    quad('Menu ground', [0, -7.2, 0.1], 12, 5.4, '#120A33', { ignoreTaps: true }),
    quad('Menu ground line', [0, -4.5, 0.12], 12, 0.1, CYAN, { ignoreTaps: true }),
    quad('Menu spike', [2.6, -4.5, 0], 1.13, 1.13, PINK, { rot: 45, ignoreTaps: true }),
    quad('Menu spike 2', [-2.6, -4.5, 0], 1.13, 1.13, PINK, { rot: 45, ignoreTaps: true }),
    quad('Menu ring', [0, 1.2, 0], 0.9, 0.9, YELLOW, { rot: 45, ignoreTaps: true }),
  ];
  deco[2].scale = [0.64, 1, 1]; deco[3].scale = [0.64, 1, 1];
  deco[4].behaviours = [newBehaviour('builtin', 'spin', 'Spin', { speed: 120, axis: 'z' }), newBehaviour('builtin', 'bob', 'Hover', { height: 0.3, speed: 0.6 })];
  menu.objects.push(...backdrop().map((o) => { if (o.name === 'Backdrop') o.position = [0, 0, -2]; return o; }), ...deco, ...mc, counter);
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [menu, levels, play];
  p.start = menu.id;
  return p;
}
