/**
 * Shared pieces of the "Classic handheld" section (Road Sweeper, Bull Run, Fire Catch, Egg Basket,
 * Brick Blitz): one look for the whole section, a pocket LCD game on a coloured plastic case.
 *
 * - The LCD: a pale grey-green panel with soft printed scenery; the moving figures are dark "ink"
 *   segments, drawn as pixel art (one quad per run of pixels, attached under a group so the figure
 *   moves, turns and scales as one). Positions a figure can take are printed as faint ghosts, the way
 *   real LCD games show their unlit segments.
 * - Numbers are seven-segment digits made of quads (unlit segments stay faintly visible); a small
 *   pasted helper (SEG_JS) lights them.
 * - Beeps: square-wave notes from game.note (BEEP_JS), the sound of those games.
 * - The case: body colour, a dark bezel, the game's name printed under the screen, a speaker grille;
 *   masks around the LCD so figures slide in from under the bezel.
 * - Screens: a menu with GAME A / GAME B (the mode is a variable), a HUD with the mode, best and a
 *   pause button, pause and results overlays (score, best, stars, Play again, Menu).
 */
import { defaultPhysics, newObject, newScreen, newVariable } from '../../core/defaults';
import type { SceneObject, Screen, ScreenElement, Variable, Vec3 } from '../../core/schema';
import { act, el, quad, words, type ScreenColors } from '../arcadekit';

/** The LCD colours every game in the section shares. */
export const LCD = { bg: '#CDD5C0', ghost: '#BEC7B0', ink: '#1E241C', ink2: '#3A4236', print: '#B4BDA6', line: '#E9EEDF' };

/** Orthographic half-height of every play scene: the 390×844 portrait screen shows x ±4.62, y ±10. */
export const ORTHO = 10;

// ---------- pixel art ----------

export interface PixOpts { parent?: string; about?: string; visible?: boolean; tags?: string[]; anchor?: 'center' | 'bottom'; z?: number }

/**
 * A pixel-art figure: a group at `pos` with one quad per horizontal run of same-coloured pixels.
 * `rows` are strings, one char per pixel; `colors` maps chars to colours ('.' and ' ' are empty).
 * The art is centred on the group (or stands on it with anchor 'bottom').
 */
export function pixelArt(name: string, rows: string[], px: number, pos: Vec3, colors: Record<string, string>, o: PixOpts = {}): SceneObject[] {
  const root = newObject('group', name, pos);
  if (o.parent) root.parent = o.parent;
  if (o.about) root.about = o.about;
  if (o.visible === false) root.visible = false;
  if (o.tags) root.tags = o.tags;
  const out: SceneObject[] = [root];
  const h = rows.length, w = Math.max(...rows.map((r) => r.length));
  const oy = o.anchor === 'bottom' ? h * px : (h * px) / 2;
  let k = 0;
  rows.forEach((row, r) => {
    let c = 0;
    while (c < row.length) {
      const ch = row[c];
      if (ch === '.' || ch === ' ' || !colors[ch]) { c++; continue; }
      let e = c;
      while (e + 1 < row.length && row[e + 1] === ch) e++;
      const len = e - c + 1;
      const x = (c + len / 2) * px - (w * px) / 2;
      const y = oy - (r + 0.5) * px;
      k++;
      out.push(quad(`${name} px${k}`, [round(x), round(y), o.z ?? 0], round(len * px + 0.002), round(px + 0.002), colors[ch], { parent: root.id }));
      c = e + 1;
    }
  });
  return out;
}

/** Mirrors pixel art left to right. */
export const mirror = (rows: string[]): string[] => {
  const w = Math.max(...rows.map((r) => r.length));
  return rows.map((r) => r.padEnd(w, '.').split('').reverse().join(''));
};

const round = (v: number) => Math.round(v * 1000) / 1000;

// ---------- seven-segment digits ----------

/**
 * Seven-segment digits made of quads, named "<name> <i> <a..g>" (i = 0 is the rightmost digit).
 * `right` is the right edge of the number, `y` its centre, `h` the digit height. Unlit segments are
 * the ghost colour; SEG_JS lights them.
 */
export function segDigits(name: string, right: number, y: number, digits: number, h: number, ghost = LCD.ghost, z = 0.1): SceneObject[] {
  const w = h * 0.56, t = h * 0.13, gap = h * 0.2;
  const out: SceneObject[] = [];
  for (let i = 0; i < digits; i++) {
    const x = right - w / 2 - i * (w + gap);
    const hl = w - t * 1.15, vl = h / 2 - t * 1.15;
    const seg: Record<string, [number, number, number, number]> = {
      a: [x, y + h / 2 - t / 2, hl, t], g: [x, y, hl, t], d: [x, y - h / 2 + t / 2, hl, t],
      b: [x + w / 2 - t / 2, y + h / 4, t, vl], c: [x + w / 2 - t / 2, y - h / 4, t, vl],
      f: [x - w / 2 + t / 2, y + h / 4, t, vl], e: [x - w / 2 + t / 2, y - h / 4, t, vl],
    };
    for (const k of 'abcdefg') {
      const [sx, sy, sw, sh] = seg[k];
      out.push(quad(`${name} ${i} ${k}`, [round(sx), round(sy), z], round(sw), round(sh), ghost, { ignoreTaps: true }));
    }
  }
  return out;
}

/** Pasted into play scripts: segInit(game, name, digits) once, then segShow(seg, value) when it changes. */
export const SEG_JS = `const SEG_MAP = ["abcdef", "bc", "abdeg", "abcdg", "bcfg", "acdfg", "acdefg", "abc", "abcdefg", "abcdfg"];
function segInit(game, name, n, ink, ghost) {
  const d = [];
  for (let i = 0; i < n; i++) { const s = {}; for (const k of "abcdefg") s[k] = game.find(name + " " + i + " " + k); d.push(s); }
  return { d, last: null, ink: ink || "${LCD.ink}", ghost: ghost || "${LCD.ghost}" };
}
function segShow(seg, value) {
  const v = Math.max(0, Math.floor(Number(value) || 0));
  if (!seg || seg.last === v) return;
  seg.last = v;
  const str = String(v);
  for (let i = 0; i < seg.d.length; i++) {
    const ch = i < str.length ? str[str.length - 1 - i] : "";
    const on = ch === "" ? "" : SEG_MAP[Number(ch)];
    for (const k of "abcdefg") { const a = seg.d[i][k]; if (a) a.setColor(on.indexOf(k) >= 0 ? seg.ink : seg.ghost); }
  }
}
`;

// ---------- the status row: score digits, lives and miss marks ----------

/** An X mark: one lights per miss. */
export const MISS_MARK = [
  'X...X',
  '.X.X.',
  '..X..',
  '.X.X.',
  'X...X',
];

/**
 * The top strip of the LCD: 5 score digits on the right ("Score 0 a"...), three life icons on the
 * left ("Life 1".."Life 3", the given head art) and three miss marks ("Miss 1".."Miss 3") with a label.
 */
export function statusRow(y: number, head: string[] | null, headPx = 0.11, missLabel = 'MISS'): SceneObject[] {
  const out: SceneObject[] = [...segDigits('Score', 4.0, y, 5, 0.95)];
  if (head) for (let i = 0; i < 3; i++) out.push(...pixelArt(`Life ${i + 1}`, head, headPx, [-3.85 + i * 0.75, y, 0.1], { X: LCD.ink, w: LCD.bg }));
  // Without lives (three misses end the game), the miss marks are bigger and sit on the left.
  const mx = head ? -1.75 : -3.7, step = head ? 0.5 : 0.72, mpx = head ? 0.1 : 0.13;
  const label = words('Miss label', missLabel, [mx + step, y + (head ? 0.42 : 0.5), 0.1], head ? 0.26 : 0.3, LCD.ink2);
  label.ignoreTaps = true;
  out.push(label);
  for (let i = 0; i < 3; i++) out.push(...pixelArt(`Miss ${i + 1}`, MISS_MARK, mpx, [mx + i * step, y - 0.12, 0.1], { X: LCD.ghost }));
  return out;
}

/** Pasted into play scripts: lights `n` of three marks named "<name> 1".."<name> 3". */
export const MARKS_JS = `function lightMarks(game, name, n) {
  for (let i = 1; i <= 3; i++) { const a = game.find(name + " " + i); if (a) a.setColor(i <= n ? "${LCD.ink}" : "${LCD.ghost}"); }
}
`;

// ---------- beeps ----------

/** Pasted into play scripts: the square-wave beeps of a pocket LCD game. */
export const BEEP_JS = `function beep(game, kind, n) {
  const sq = { wave: "square", volume: 0.16 };
  switch (kind) {
    case "tick": game.note(n || "C6", 0.03, { wave: "square", volume: 0.07 }); break;
    case "move": game.note("G5", 0.035, { wave: "square", volume: 0.1 }); break;
    case "catch": game.note(n || "E6", 0.06, sq); break;
    case "point": game.note("C6", 0.05, sq); game.note("G6", 0.07, { ...sq, delay: 0.05 }); break;
    case "combo": { const base = 72 + Math.min(12, (n || 1) * 2); game.note(base, 0.05, sq); game.note(base + 4, 0.05, { ...sq, delay: 0.05 }); game.note(base + 7, 0.08, { ...sq, delay: 0.1 }); break; }
    case "miss": game.note("E4", 0.12, { wave: "square", volume: 0.2 }); game.note("C4", 0.22, { wave: "square", volume: 0.2, delay: 0.13 }); break;
    case "hurt": game.note("A3", 0.1, { wave: "sawtooth", volume: 0.2 }); game.note("F3", 0.1, { wave: "sawtooth", volume: 0.2, delay: 0.11 }); game.note("D3", 0.3, { wave: "sawtooth", volume: 0.2, delay: 0.22, slide: 30 }); break;
    case "bonus": ["C6", "E6", "G6", "C7"].forEach((p, i) => game.note(p, 0.07, { ...sq, delay: i * 0.07 })); break;
    case "start": ["C5", "E5", "G5", "C6", "G5", "C6"].forEach((p, i) => game.note(p, 0.08, { ...sq, delay: i * 0.09 })); break;
    case "over": ["G4", "E4", "C4", "G3"].forEach((p, i) => game.note(p, 0.16, { wave: "square", volume: 0.18, delay: i * 0.18 })); break;
    case "faster": ["G5", "A5", "B5", "D6"].forEach((p, i) => game.note(p, 0.05, { ...sq, delay: i * 0.05 })); break;
  }
}
`;

/** The same seeded generator the merge games use (rng(seed) → 0..1; seed 0 = a fresh one). */
export const RNG_JS = `function makeRng(seed) {
  let s = (Number(seed) || Math.floor(Math.random() * 2147483647)) >>> 0;
  return function () {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
`;

/**
 * Pasted into play scripts: ends an endless round. Keeps the best of the current mode (bestA/bestB),
 * gives 0-3 stars against `stars` thresholds and fills the results screen.
 */
export const FINISH_JS = `function finishRound(game, score, title, stars, extra) {
  const mode = String(game.get("gameMode") || "A") === "B" ? "B" : "A";
  const key = "best" + mode;
  const old = Number(game.get(key) || 0);
  const isBest = score > old && score > 0;
  if (isBest) game.set(key, score);
  game.set("best", Math.max(old, score));
  let n = 0; for (const s of stars) if (score >= s) n++;
  game.set("medal", n);
  game.set("resultTitle", title);
  game.set("resultStars", ["☆☆☆", "★☆☆", "★★☆", "★★★"][n]);
  game.set("resultLine1", "Score " + score + (isBest ? "  NEW BEST!" : ""));
  game.set("resultLine2", "GAME " + mode + "   ·   Best " + Math.max(old, score) + (extra ? "   ·   " + extra : ""));
  return isBest;
}
`;

// ---------- the case ----------

export interface Rect { cx: number; cy: number; w: number; h: number }

export interface CaseLook {
  /** Plastic body colour and a trim colour (stripes, printed name). */
  body: string; trim: string;
  /** Name printed under the screen, and a smaller line under it. */
  title: string; sub?: string;
  /** Where the LCD is. */
  lcd: Rect;
  /** y of the printed name (default: just under the bezel). */
  titleY?: number;
  /** Where the glint on the glass sits (default: the bottom right of the LCD). */
  glint?: [number, number];
  /** Screen colour (default: the LCD grey-green); a dark one makes a colour arcade screen. */
  screen?: string;
}

/**
 * The plastic case around the LCD: body colour, the LCD panel, the bezel, masks so figures slide out
 * from under the bezel, the printed name and a speaker grille. The LCD sits at z -3; figures go
 * between z -2 and 3; the masks and bezel at z 4+.
 */
export function caseParts(c: CaseLook): SceneObject[] {
  const { cx, cy, w, h } = c.lcd;
  const L = cx - w / 2, R = cx + w / 2, T = cy + h / 2, B = cy - h / 2, b = 0.26;
  const out: SceneObject[] = [
    quad('Case', [0, 0, -6], 40, 40, c.body, { ignoreTaps: true, about: 'The plastic case of the pocket game.' }),
    quad('LCD', [cx, cy, -3], w, h, c.screen ?? LCD.bg, { ignoreTaps: true, about: 'The screen: printed scenery, faint ghost segments, the figures.' }),
    // Masks: the case colour over everything outside the bezel, so figures slip in from under it.
    quad('Mask left', [L - b - 10, cy, 4], 20, h + 40, c.body, { ignoreTaps: true }),
    quad('Mask right', [R + b + 10, cy, 4], 20, h + 40, c.body, { ignoreTaps: true }),
    quad('Mask top', [cx, T + b + 10, 4], w + 2 * b, 20, c.body, { ignoreTaps: true }),
    quad('Mask bottom', [cx, B - b - 10, 4], w + 2 * b, 20, c.body, { ignoreTaps: true }),
    // The bezel ring.
    quad('Bezel top', [cx, T + b / 2, 4.1], w + 2 * b, b, '#202326', { ignoreTaps: true }),
    quad('Bezel bottom', [cx, B - b / 2, 4.1], w + 2 * b, b, '#202326', { ignoreTaps: true }),
    quad('Bezel left', [L - b / 2, cy, 4.1], b, h + 2 * b, '#202326', { ignoreTaps: true }),
    quad('Bezel right', [R + b / 2, cy, 4.1], b, h + 2 * b, '#202326', { ignoreTaps: true }),
    quad('Bezel shine', [cx, B - b - 0.06, 4.1], w + 2 * b, 0.1, shade(c.body, 0.25), { ignoreTaps: true }),
    // A glint on the glass.
    quad('Glass glint', [c.glint ? c.glint[0] : R - 1.2, c.glint ? c.glint[1] : B + 1.3, 3.9], 0.12, 2.0, c.screen ? shade(c.screen, 0.1) : '#DCE3D2', { rot: -28, ignoreTaps: true }),
    quad('Glass glint 2', [c.glint ? c.glint[0] + 0.35 : R - 0.85, c.glint ? c.glint[1] + 0.2 : B + 1.5, 3.9], 0.05, 1.3, c.screen ? shade(c.screen, 0.1) : '#DCE3D2', { rot: -28, ignoreTaps: true }),
  ];
  // Rounded case corners at the bezel: little body-coloured squares turned 45°.
  for (const [x, y] of [[L - b, T + b], [R + b, T + b], [L - b, B - b], [R + b, B - b]]) out.push(quad(`Bezel corner ${out.length}`, [x, y, 4.15], 0.3, 0.3, c.body, { rot: 45, ignoreTaps: true }));
  const ty = c.titleY ?? B - b - 0.75;
  const title = words('Case title', c.title, [cx, ty, 4.2], 0.62, c.trim);
  title.ignoreTaps = true;
  out.push(title);
  out.push(quad('Case stripe left', [cx - 3.6, ty, 4.2], 0.9, 0.1, c.trim, { ignoreTaps: true }));
  out.push(quad('Case stripe right', [cx + 3.6, ty, 4.2], 0.9, 0.1, c.trim, { ignoreTaps: true }));
  if (c.sub) { const s = words('Case sub', c.sub, [cx, ty - 0.55, 4.2], 0.3, shade(c.body, -0.35)); s.ignoreTaps = true; out.push(s); }
  return out;
}

/** A speaker grille: rows of little dark slots. */
export function grille(x: number, y: number, color = '#2A2A2A'): SceneObject[] {
  const out: SceneObject[] = [];
  for (let i = 0; i < 5; i++) out.push(quad(`Grille ${i + 1}`, [x, y + (i - 2) * 0.22, 4.2], 0.9, 0.08, color, { ignoreTaps: true }));
  return out;
}

/** A round case button (a flat disc with a darker rim), with a label under it. */
export function caseButton(name: string, x: number, y: number, d: number, color: string, label?: string, labelColor = '#FFFFFF'): SceneObject[] {
  const out: SceneObject[] = [];
  const rim = disc(`${name} rim`, [x, y - 0.07, 4.2], d + 0.12, shade(color, -0.4));
  const top = disc(name, [x, y, 4.3], d, color);
  const hi = disc(`${name} shine`, [x - d * 0.16, y + d * 0.16, 4.35], d * 0.36, shade(color, 0.35));
  out.push(rim, top, hi);
  if (label) { const t = words(`${name} label`, label, [x, y - d / 2 - 0.36, 4.3], 0.3, labelColor); t.ignoreTaps = true; out.push(t); }
  return out;
}

/** A flat disc facing the camera (a cylinder turned to face +z), `d` across. */
export function disc(name: string, pos: Vec3, d: number, color: string, o: { parent?: string; ignoreTaps?: boolean; opacity?: number } = {}): SceneObject {
  const p = newObject('primitive', name, pos);
  p.scale = [d, 0.04, d];
  p.rotation = [90, 0, 0];
  p.render = { primitive: 'cylinder', material: { color, gloss: 0.2, unlit: true, ...(o.opacity !== undefined ? { opacity: o.opacity } : {}) }, castShadows: false, receiveShadows: false };
  p.physics = { ...defaultPhysics('none', 'box'), lockZ: true, lockRotation: true };
  if (o.parent) p.parent = o.parent;
  p.ignoreTaps = o.ignoreTaps ?? true;
  return p;
}

/** Lightens (amt > 0) or darkens (amt < 0) a #RRGGBB colour. */
export function shade(hex: string, amt: number): string {
  const n = parseInt(hex.slice(1, 7), 16);
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(amt >= 0 ? v + (255 - v) * amt : v * (1 + amt))));
  const r = f((n >> 16) & 255), g = f((n >> 8) & 255), b = f(n & 255);
  return '#' + [r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase();
}

/** Hides an object and parks it out of sight: a template the play script copies. */
export function template<T extends SceneObject>(o: T, about?: string): T {
  o.visible = false;
  o.position = [60, 60, 0];
  if (about) o.about = about;
  return o;
}

// ---------- variables and screens ----------

/** Variables every classic game declares (the play script adds its own). */
export function classicVariables(extra: Variable[] = []): Variable[] {
  return [
    newVariable('gameMode', 'A', true), newVariable('bestA', 0, true), newVariable('bestB', 0, true), newVariable('best', 0),
    newVariable('score', 0), newVariable('medal', 0),
    newVariable('resultTitle', ''), newVariable('resultStars', ''), newVariable('resultLine1', ''), newVariable('resultLine2', ''),
    ...extra,
  ];
}

export interface MenuText { title: string; tagline: string; howTo: string[]; modeA: string; modeB: string }

/** The start screen: title, tagline, how to play, GAME A / GAME B and the best of each. */
export function menuScreen(m: MenuText, c: ScreenColors): Screen {
  const s = newScreen('Menu screen', 'hud');
  const go = (mode: 'A' | 'B') => [act('setVar', { name: 'gameMode', value: mode }), act('save'), act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Play' })];
  s.elements = [
    el({ type: 'text', text: m.title, anchor: 'top', size: 'huge', color: c.text }),
    el({ type: 'text', text: m.tagline, anchor: 'top', color: c.accent }),
    el({ type: 'text', text: 'How to play', anchor: 'bottom', size: 'small', color: c.gold }),
    ...m.howTo.map((line) => el({ type: 'text', text: line, anchor: 'bottom', size: 'small', color: c.dim })),
    el({ type: 'button', text: 'GAME A', anchor: 'bottom', size: 'big', actions: go('A') }),
    el({ type: 'text', text: `${m.modeA} · best {bestA}`, anchor: 'bottom', size: 'small', color: c.gold }),
    el({ type: 'button', text: 'GAME B', anchor: 'bottom', style: 'ghost', actions: go('B') }),
    el({ type: 'text', text: `${m.modeB} · best {bestB}`, anchor: 'bottom', size: 'small', color: c.gold }),
  ];
  return s;
}

/** The play HUD: the mode and best on the left, pause on the right (the score is on the LCD). */
export function playHud(name: string, c: ScreenColors, extra: ScreenElement[] = []): Screen {
  const s = newScreen(name, 'hud');
  s.elements = [
    el({ type: 'text', text: 'GAME {gameMode}', anchor: 'top', align: 'left', size: 'big', color: c.text }),
    el({ type: 'text', text: 'BEST {best}', anchor: 'top', align: 'left', size: 'small', color: c.gold }),
    ...extra,
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
  ];
  return s;
}

export function classicPause(c: ScreenColors): Screen {
  const s = newScreen('Pause', 'overlay');
  s.pausesGame = true;
  s.background = c.panel;
  s.elements = [
    el({ type: 'text', text: 'PAUSE', anchor: 'center', size: 'huge', color: c.text }),
    el({ type: 'text', text: 'GAME {gameMode} · score {score} · best {best}', anchor: 'center', size: 'small', color: c.dim }),
    el({ type: 'button', text: 'Resume', anchor: 'center', size: 'big', actions: [act('playSound', { preset: 'click' }), act('hideScreen', { screen: 'Pause' })] }),
    el({ type: 'button', text: 'Restart', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('restartScene')] }),
    el({ type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Pause' }), act('goToScene', { scene: 'Menu' })] }),
  ];
  return s;
}

export function classicResults(c: ScreenColors): Screen {
  const s = newScreen('Results', 'overlay');
  s.pausesGame = false;
  s.background = c.panel;
  s.elements = [
    el({ type: 'text', text: '{resultTitle}', anchor: 'center', size: 'huge', color: c.text }),
    el({ type: 'text', text: '{resultStars}', anchor: 'center', size: 'huge', color: c.gold }),
    el({ type: 'text', text: '{resultLine1}', anchor: 'center', size: 'big', color: c.accent }),
    el({ type: 'text', text: '{resultLine2}', anchor: 'center', size: 'small', color: c.dim }),
    el({ type: 'spacer', anchor: 'center' }),
    el({ type: 'button', text: 'Play again', anchor: 'center', size: 'big', actions: [act('hideScreen', { screen: 'Results' }), act('playSound', { preset: 'select' }), act('restartScene')] }),
    el({ type: 'button', text: 'Menu', anchor: 'center', style: 'ghost', actions: [act('hideScreen', { screen: 'Results' }), act('goToScene', { scene: 'Menu' })] }),
  ];
  return s;
}
