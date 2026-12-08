/**
 * Pin Pull: glass chambers hold gold balls, lava and water, kept apart by metal pins. Drag a pin
 * out along its length (or tap it) and whatever it held tumbles down. Get the gold into the pot at
 * the bottom. Lava burns gold it touches, lava in the pot ruins it, and water poured on lava cools
 * it into harmless stone (the cooling runs through the whole lava pile). Grey balls turn to gold
 * when gold touches them. Pull the pins in the right order.
 *
 * Twelve levels, from a single pin to five-pin vaults. Each level knows its solution (the order of
 * pins), which the Hint button shows step by step and the test plays through the real script. A
 * level is won when everything has come to rest with enough gold in the pot; stars for the share of
 * gold that made it. Progress and stars are saved (the shared level picker).
 *
 * The balls are simulated by the play script itself (a small 2D ball solver: gravity, walls and
 * pins as thick segments, ball-to-ball pushes) so the game plays the same in the editor, the
 * player and the headless tests. They are lit spheres in a 2D scene; walls and the pot are boxes.
 * Built like the other examples: hidden templates (Ball, Wall, Pin, Pin handle) spawned by one
 * developer script ("Pin pull"); HUD, pause and results are screens; Hint calls the script.
 */
import { defaultPhysics, newBehaviour, newObject, newProject, newScreen, newScript, newVariable } from '../../core/defaults';
import type { PostSettings, Project, Scene, SceneObject, Vec3 } from '../../core/schema';
import {
  LEVEL_PICKER_SOURCE, PROGRESS_JS, act, el, flatScene, levelTiles, levelsHud, levelsScene, pauseScreen, progressVariables,
  resultsScreen, rule, saveProgressRule, when, words, type ScreenColors,
} from '../arcadekit';
import { packImage } from './kit';

/** Ball radius, wall and pin half thickness (metres). */
export const R = 0.16;
export const WALL = 0.07;
export const PIN_T = 0.06;
export const POT_T = 0.1;
export const GRAVITY = -22;
export const SUBSTEPS = 6;
/** The pot: inner bottom centre and rim height, half width at the bottom and how far the sides lean out. */
export const POT = { x: 0, y: -6.45, top: -4.95, half: 1.6, flare: 0.32 };
/** The play area: side walls and floor. */
export const BOUNDS = { left: -3.72, right: 3.72, floor: -6.62, top: 9 };

export type Kind = 'gold' | 'lava' | 'water' | 'grey';
export type Seg = [number, number, number, number];
/** A pin from its tip to the handle end; pulling slides it towards the handle. */
export interface PinDef { tip: [number, number]; end: [number, number] }
export interface BallSpot { k: Kind; x: number; y: number }
export interface PinLevel { name: string; tip: string; walls: Seg[]; pins: PinDef[]; balls: BallSpot[]; solution: number[]; need: number }

type Pt = [number, number];
interface Fill { k: Kind; n: number; poly: Pt[] }
interface Spec { name: string; tip: string; walls: Seg[]; pins: PinDef[]; fills: Fill[]; solution: number[]; need?: number }

// ---------- level building ----------

const v = (x: number, y0: number, y1: number): Seg => [x, y0, x, y1];
const s = (x1: number, y1: number, x2: number, y2: number): Seg => [x1, y1, x2, y2];
/** A chamber with straight sides from yTop to ySlant, then sloping in to a mouth at yMouth. */
function funnel(cx: number, yTop: number, ySlant: number, yMouth: number, halfTop: number, halfMouth: number): Seg[] {
  return [v(cx - halfTop, yTop, ySlant), v(cx + halfTop, yTop, ySlant), s(cx - halfTop, ySlant, cx - halfMouth, yMouth), s(cx + halfTop, ySlant, cx + halfMouth, yMouth)];
}
function chute(cx: number, half: number, y0: number, y1: number): Seg[] { return [v(cx - half, y0, y1), v(cx + half, y0, y1)]; }
const pin = (tx: number, ty: number, ex: number, ey: number): PinDef => ({ tip: [tx, ty], end: [ex, ey] });
const fill = (k: Kind, n: number, poly: Pt[]): Fill => ({ k, n, poly });
const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
/** The inside of a funnel() chamber, down to y0 (the pin under its mouth). */
function funnelPoly(cx: number, yTop: number, ySlant: number, y0: number, halfTop: number, halfMouth: number): Pt[] {
  return [[cx - halfTop, yTop], [cx - halfTop, ySlant], [cx - halfMouth, y0], [cx + halfMouth, y0], [cx + halfTop, ySlant], [cx + halfTop, yTop]];
}
function insidePoly(poly: Pt[], x: number, y: number): boolean {
  let ins = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}

export function potSegs(): Seg[] {
  const { x, y, top, half, flare } = POT;
  return [s(x - half - flare, top, x - half, y), s(x - half, y, x + half, y), s(x + half, y, x + half + flare, top)];
}
export function boundSegs(): Seg[] {
  const b = BOUNDS;
  return [s(b.left, b.floor, b.right, b.floor), v(b.left, b.floor, b.top), v(b.right, b.floor, b.top)];
}

function segDist(g: Seg, px: number, py: number): number {
  const dx = g[2] - g[0], dy = g[3] - g[1], L2 = dx * dx + dy * dy;
  let t = L2 > 0 ? ((px - g[0]) * dx + (py - g[1]) * dy) / L2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (g[0] + dx * t), py - (g[1] + dy * t));
}
const pinSeg = (p: PinDef): Seg => [p.tip[0], p.tip[1], p.end[0], p.end[1]];

/** Packs the balls of each fill into its box, bottom row first, clear of walls, pins and each other. */
function place(spec: Spec): BallSpot[] {
  const solid: Array<{ g: Seg; t: number }> = [
    ...spec.walls.map((g) => ({ g, t: WALL })), ...spec.pins.map((p) => ({ g: pinSeg(p), t: PIN_T })),
    ...potSegs().map((g) => ({ g, t: POT_T })), ...boundSegs().map((g) => ({ g, t: WALL })),
  ];
  const out: BallSpot[] = [];
  const pitch = 2 * R + 0.012, rowH = pitch * 0.87;
  for (const f of spec.fills) {
    let got = 0;
    const xs = f.poly.map((q) => q[0]), ys = f.poly.map((q) => q[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    for (let row = 0; got < f.n; row++) {
      const y = y0 + R + row * rowH;
      if (y > y1) throw new Error(`${spec.name}: only ${got} of ${f.n} ${f.k} balls fit`);
      const shift = row % 2 ? pitch / 2 : 0;
      for (let x = x0 + R + shift; x <= x1 - R + 1e-9 && got < f.n; x += pitch) {
        if (!insidePoly(f.poly, x, y)) continue;
        if (solid.some((o) => segDist(o.g, x, y) < R + o.t + 0.012)) continue;
        if (out.some((b) => Math.hypot(b.x - x, b.y - y) < 2 * R + 0.005)) continue;
        out.push({ k: f.k, x: Math.round(x * 1000) / 1000, y: Math.round(y * 1000) / 1000 });
        got++;
      }
    }
  }
  return out;
}

function build(spec: Spec): PinLevel {
  return { name: spec.name, tip: spec.tip, walls: spec.walls, pins: spec.pins, balls: place(spec), solution: spec.solution, need: spec.need ?? 0.6 };
}
/** The same level seen in a mirror. */
function mirror(spec: Spec, name: string, tip: string): Spec {
  const mx = (g: Seg): Seg => [-g[0], g[1], -g[2], g[3]];
  return {
    ...spec, name, tip, walls: spec.walls.map(mx), pins: spec.pins.map((p) => pin(-p.tip[0], p.tip[1], -p.end[0], p.end[1])),
    fills: spec.fills.map((f) => ({ ...f, poly: f.poly.map(([x, y]): Pt => [-x, y]) })),
  };
}

const L1: Spec = {
  name: 'First Pull', tip: 'Drag the pin out and the gold drops into the pot.',
  walls: [...funnel(0, 5.4, 3.0, 1.7, 1.5, 0.45), ...chute(0, 0.45, 1.7, -4.2)],
  pins: [pin(-0.56, 1.45, 1.75, 1.45)],
  fills: [fill('gold', 16, funnelPoly(0, 5.4, 3.0, 1.45, 1.5, 0.45))],
  solution: [0],
};

const L2: Spec = {
  name: 'Pick One', tip: 'Only one of these belongs in the pot.',
  walls: [...funnel(-1.6, 5.4, 3.2, 2.0, 1.25, 0.36), ...chute(-1.6, 0.36, 2.0, -4.3), ...funnel(1.6, 5.4, 3.2, 2.0, 1.25, 0.36), ...chute(1.6, 0.36, 2.0, -4.3)],
  pins: [pin(-1.12, 1.8, -2.55, 1.8), pin(1.12, 1.8, 2.55, 1.8)],
  fills: [fill('lava', 12, funnelPoly(-1.6, 5.4, 3.2, 1.8, 1.25, 0.36)), fill('gold', 14, funnelPoly(1.6, 5.4, 3.2, 1.8, 1.25, 0.36))],
  solution: [1],
};

const L3: Spec = {
  name: 'Lava Above', tip: 'Lava burns gold. Mind what falls on what.',
  walls: [
    ...funnel(0, 5.6, 4.3, 3.3, 1.3, 0.42), ...chute(0, 0.42, 3.3, 2.7),
    s(-1.45, 2.7, -0.42, 2.7), s(0.42, 2.7, 1.45, 2.7),
    ...funnel(0, 2.7, 0.9, -0.2, 1.45, 0.45), ...chute(0, 0.45, -0.2, -4.2),
  ],
  pins: [pin(-0.54, 3.0, 1.85, 3.0), pin(0.57, -0.45, -1.85, -0.45)],
  fills: [fill('lava', 10, funnelPoly(0, 5.6, 4.3, 3.0, 1.3, 0.42)), fill('gold', 16, funnelPoly(0, 2.7, 0.9, -0.45, 1.45, 0.45))],
  solution: [1],
};

const L4: Spec = {
  name: 'Cool Down', tip: 'Water turns lava into stone. Stone is harmless.',
  walls: [
    ...funnel(0, 2.5, 1.5, 0.4, 1.5, 0.45), ...chute(0, 0.45, 0.4, -4.2),
    v(-3.0, 5.6, 3.6), v(-1.0, 5.6, 3.6), s(-3.2, 3.05, -0.95, 2.6),
    v(3.0, 5.6, 3.6), v(1.0, 5.6, 3.6), s(3.2, 3.05, 0.95, 2.6),
  ],
  pins: [pin(-0.88, 3.45, -3.12, 3.45), pin(0.88, 3.45, 3.12, 3.45), pin(-0.57, 0.15, 1.95, 0.15)],
  fills: [fill('lava', 9, funnelPoly(0, 2.3, 1.5, 0.15, 1.5, 0.45)), fill('water', 11, rect(-3.0, 3.45, -1.0, 5.6)), fill('gold', 14, rect(1.0, 3.45, 3.0, 5.6))],
  solution: [0, 2, 1],
};

const L5: Spec = {
  name: 'Shine On', tip: 'Gold turns grey balls into gold when they touch.',
  walls: [
    ...funnel(0, 5.6, 3.4, 2.3, 1.6, 0.45), ...chute(0, 0.45, 2.3, -4.2),
    ...funnel(-2.15, 1.9, 0.7, -0.5, 1.05, 0.4), s(-2.55, -0.5, -2.05, -4.3), s(-1.75, -0.5, -1.25, -4.3),
  ],
  pins: [pin(-0.56, 2.1, 1.9, 2.1), pin(-1.62, -0.7, -3.05, -0.7)],
  fills: [fill('grey', 18, funnelPoly(0, 5.6, 3.4, 2.1, 1.6, 0.45)), fill('gold', 6, funnelPoly(-2.15, 1.9, 0.7, -0.7, 1.05, 0.4))],
  solution: [0, 1],
};

const L6: Spec = {
  name: 'Divider', tip: 'Some pins are better left alone.',
  walls: [
    v(-2.6, 5.6, 3.0), s(-2.6, 3.0, -1.55, 1.75), s(0, 2.0, -0.95, 1.75), ...chute(-1.25, 0.3, 1.75, -4.3),
    v(2.6, 5.6, 2.6), s(2.6, 2.6, 0, 2.0),
  ],
  pins: [pin(0, 1.95, 0, 6.0), pin(-0.85, 1.5, -2.1, 1.5)],
  fills: [fill('gold', 18, [[-2.6, 5.6], [-2.6, 3.0], [-1.55, 1.5], [-0.95, 1.5], [0, 2.0], [0, 5.6]]), fill('lava', 12, [[0, 5.6], [0, 2.0], [2.6, 2.6], [2.6, 5.6]])],
  solution: [1],
};

const L7: Spec = {
  name: 'Detour', tip: 'A slanted pin can send lava away from the pot.',
  walls: [
    ...funnel(0, 5.6, 4.7, 3.9, 1.3, 0.42), ...chute(0, 0.42, 3.9, 3.3),
    s(-1.4, 3.3, -0.42, 3.3), s(0.42, 3.3, 1.4, 3.3), ...funnel(0, 3.3, 2.1, 1.3, 1.4, 0.45),
    v(-0.45, 1.3, 0.65), v(0.45, 1.3, -4.2), v(-0.45, -0.35, -4.2),
    s(-0.5, -0.4, -3.1, -2.4), s(-0.45, 0.65, -1.6, -0.15),
  ],
  pins: [pin(0.57, 1.1, -1.85, 1.1), pin(-0.6, -0.25, 1.25, 1.05), pin(-0.54, 3.7, 1.85, 3.7)],
  fills: [fill('lava', 10, funnelPoly(0, 3.3, 2.1, 1.1, 1.4, 0.45)), fill('gold', 14, funnelPoly(0, 5.6, 4.7, 3.7, 1.3, 0.42))],
  solution: [0, 1, 2],
};

const L8: Spec = {
  name: 'Trapdoor', tip: 'Empty the lava out of the side before the gold comes down.',
  walls: [
    ...funnel(0, 5.6, 4.6, 3.75, 1.4, 0.42), ...chute(0, 0.42, 3.75, 3.2),
    s(-1.6, 3.2, -0.42, 3.2), s(0.42, 3.2, 1.6, 3.2), v(1.6, 3.2, 1.2), v(-1.6, 3.2, 2.1),
    s(-1.95, 0.75, -3.4, -0.6),
    s(-1.5, 0.7, -0.45, -0.3), s(1.6, 1.2, 0.45, -0.3), ...chute(0, 0.45, -0.3, -4.2),
  ],
  pins: [pin(-1.6, 2.15, -1.6, 0.15), pin(-1.95, 0.95, 2.2, 1.75), pin(-0.54, 3.55, 1.9, 3.55)],
  fills: [fill('lava', 9, [[-1.6, 3.2], [1.6, 3.2], [1.6, 1.7], [-1.6, 1.05]]),fill('gold', 14, funnelPoly(0, 5.6, 4.6, 3.55, 1.4, 0.42))],
  solution: [0, 1, 2],
};

const L9 = mirror({
  ...L4,
  fills: [fill('lava', 10, funnelPoly(0, 2.3, 1.5, 0.15, 1.5, 0.45)), fill('water', 12, rect(-3.0, 3.45, -1.0, 5.6)), fill('gold', 5, rect(1.0, 3.45, 3.0, 4.1)), fill('grey', 9, rect(1.0, 4.1, 3.0, 5.6))],
}, 'Steam Bath', 'Cool the lava, then bring the gold and the grey down together.');

const WRONG_WAY: Spec = {
  name: 'Wrong Way', tip: 'A pin can be a ramp. Where does this one lead?',
  walls: [
    ...funnel(0, 5.6, 4.6, 3.8, 1.3, 0.42), ...chute(0, 0.42, 3.8, 2.7),
    ...chute(0, 0.5, 0.9, -4.2), v(1.7, 0.45, -1.0), s(1.7, -1.0, 3.72, -1.0),
  ],
  pins: [pin(2.15, 1.1, -1.35, 2.25), pin(-0.54, 3.6, 1.85, 3.6)],
  fills: [fill('gold', 15, funnelPoly(0, 5.6, 4.6, 3.6, 1.3, 0.42)), fill('lava', 10, rect(1.75, -0.95, 3.68, 0.2))],
  solution: [0, 1],
};

const TWO_TOWERS: Spec = {
  name: 'Two Towers', tip: 'You need the gold from both towers.',
  walls: [
    // Left: lava over gold.
    ...funnel(-1.75, 5.7, 4.6, 3.9, 1.0, 0.35), ...chute(-1.75, 0.35, 3.9, 3.4), s(-2.85, 3.4, -2.1, 3.4), s(-1.4, 3.4, -0.65, 3.4),
    ...funnel(-1.75, 3.4, 1.5, 0.5, 1.1, 0.4), s(-2.15, 0.5, -1.65, -4.3), s(-1.35, 0.5, -0.85, -4.3),
    // Right: gold over water over lava.
    ...funnel(1.75, 5.7, 5.0, 4.4, 1.0, 0.35), ...chute(1.75, 0.35, 4.4, 4.0), s(0.75, 4.0, 1.4, 4.0), s(2.1, 4.0, 2.75, 4.0),
    ...funnel(1.75, 4.0, 3.2, 2.6, 1.0, 0.35), ...chute(1.75, 0.35, 2.6, 2.2), s(0.75, 2.2, 1.4, 2.2), s(2.1, 2.2, 2.75, 2.2),
    ...funnel(1.75, 2.2, 1.2, 0.5, 1.0, 0.4), s(2.15, 0.5, 1.65, -4.3), s(1.35, 0.5, 0.85, -4.3),
  ],
  pins: [
    pin(-1.28, 3.75, -3.15, 3.75), pin(-1.25, 0.3, -3.15, 0.3),
    pin(1.28, 4.25, 3.15, 4.25), pin(2.22, 2.45, 0.35, 2.45), pin(1.25, 0.3, 3.15, 0.3),
  ],
  fills: [
    fill('lava', 9, funnelPoly(-1.75, 5.7, 4.6, 3.75, 1.0, 0.35)), fill('gold', 10, funnelPoly(-1.75, 3.4, 1.5, 0.3, 1.1, 0.4)),
    fill('gold', 9, funnelPoly(1.75, 5.7, 5.0, 4.25, 1.0, 0.35)), fill('water', 9, funnelPoly(1.75, 4.0, 3.2, 2.45, 1.0, 0.35)), fill('lava', 7, funnelPoly(1.75, 2.2, 1.2, 0.3, 1.0, 0.4)),
  ],
  solution: [1, 3, 4, 2],
  need: 0.75,
};

const GRAND_VAULT: Spec = {
  name: 'Grand Vault', tip: 'Water, lava, a detour and grey gold. Think before you pull.',
  walls: [
    ...funnel(0, 2.5, 1.5, 0.4, 1.5, 0.45),
    v(-3.0, 5.6, 3.6), v(-1.0, 5.6, 3.6), s(-3.2, 3.05, -0.95, 2.6),
    v(3.0, 5.6, 3.6), v(1.0, 5.6, 3.6), s(3.2, 3.05, 0.95, 2.6),
    v(0.45, 0.4, -4.2), v(-0.45, 0.4, -1.35), v(-0.45, -2.35, -4.2),
    s(-0.5, -2.4, -3.0, -3.9), s(-0.45, -1.35, -1.6, -2.15),
  ],
  pins: [pin(-0.88, 3.45, -3.12, 3.45), pin(0.88, 3.45, 3.12, 3.45), pin(-0.57, 0.15, 1.95, 0.15), pin(-0.6, -2.25, 1.25, -0.95)],
  fills: [
    fill('lava', 10, funnelPoly(0, 2.3, 1.5, 0.15, 1.5, 0.45)), fill('water', 12, rect(-3.0, 3.45, -1.0, 5.6)),
    fill('gold', 5, rect(1.0, 3.45, 3.0, 3.9)), fill('grey', 12, rect(1.0, 3.9, 3.0, 5.6)),
  ],
  solution: [0, 2, 3, 1],
  need: 0.7,
};

export const PIN_SPECS: Spec[] = [L1, L2, L3, L5, WRONG_WAY, L6, L4, L7, L8, L9, TWO_TOWERS, GRAND_VAULT];
export const PIN_LEVELS: PinLevel[] = PIN_SPECS.map(build);

// ---------- the play script ----------

const LOOKS = {
  gold: { color: '#FFC83D', gloss: 0.85, metalness: 0.75, glow: '#FF9E1A', glowStrength: 0.25 },
  lava: { color: '#FF4A12', gloss: 0.5, metalness: 0, glow: '#FF2A00', glowStrength: 1.3 },
  water: { color: '#38A8FF', gloss: 0.95, metalness: 0.1, glow: '#1E6BFF', glowStrength: 0.25 },
  grey: { color: '#C3C8D3', gloss: 0.6, metalness: 0.3, glow: '#000000', glowStrength: 0 },
  stone: { color: '#5F6572', gloss: 0.15, metalness: 0, glow: '#000000', glowStrength: 0 },
  burnt: { color: '#2E2624', gloss: 0.1, metalness: 0, glow: '#000000', glowStrength: 0 },
};
export const HANDLE_COLORS = ['#FF5D73', '#4DB8FF', '#9BE15D', '#FFB13D', '#B06CFF'];

export const PIN_PULL_SOURCE = `// Pin pull: the balls are simulated here (gravity, walls and pins as thick segments, balls
// pushing each other), the pins are dragged out by the player, and the pot counts the gold.
const LEVELS = __LEVELS__;
const R = ${R}, D = 2 * R, G = ${GRAVITY}, SUB = ${SUBSTEPS}, BOUNCE = 0.12;
const WALL = ${WALL}, PIN_T = ${PIN_T}, POT_T = ${POT_T};
const POT = ${JSON.stringify(POT)};
const POT_SEGS = ${JSON.stringify(potSegs())};
const BOUND_SEGS = ${JSON.stringify(boundSegs())};
const LOOKS = ${JSON.stringify(LOOKS)};
const HANDLES = ${JSON.stringify(HANDLE_COLORS)};
const SLIDE = 0.28, GRAB = 0.42, PULL_AT = 0.32;
${PROGRESS_JS}
// ---------- geometry ----------
function closest(g, px, py) {
  const dx = g[2] - g[0], dy = g[3] - g[1], L2 = dx * dx + dy * dy;
  let t = L2 > 0 ? ((px - g[0]) * dx + (py - g[1]) * dy) / L2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  return [g[0] + dx * t, g[1] + dy * t];
}
function inPot(b) {
  if (b.y > POT.top || b.y < POT.y - 0.25) return false;
  const k = Math.max(0, (b.y - POT.y) / (POT.top - POT.y));
  return Math.abs(b.x - POT.x) < POT.half + POT.flare * k + 0.02;
}
/** Below the rim and outside the pot: gone for good. */
function isLost(b) { return b.y < POT.top - 0.35 && !inPot(b); }

// ---------- balls ----------
function look(b) {
  const L = LOOKS[b.k];
  if (!b.a || !L) return;
  b.a.setColor(L.color);
  b.a.setMaterial({ gloss: L.gloss, metalness: L.metalness, glow: L.glow, glowStrength: L.glowStrength });
}
function sfx(st, game, name, vol, gap) {
  const t = st.time;
  if (st.sfx[name] !== undefined && t - st.sfx[name] < (gap || 0.08)) return;
  st.sfx[name] = t;
  game.sound(name, vol);
}
function turn(st, game, b, k) {
  b.k = k;
  look(b);
  if (k === "burnt") {
    game.burst([b.x, b.y, 0.4], { color: "#3A3330", color2: "#FF6A2A", count: 8, speed: 1.6, size: 0.12, gravity: -1, life: 0.6 });
    sfx(st, game, "fail", 0.35, 0.25);
    st.burnt++;
  } else if (k === "stone") {
    b.hot = 0.6;
    game.burst([b.x, b.y, 0.4], { color: "#FFFFFF", color2: "#BFD6E6", count: 6, speed: 1.4, size: 0.14, gravity: -2, life: 0.7 });
    sfx(st, game, "whoosh", 0.3, 0.2);
  } else if (k === "gold") {
    game.burst([b.x, b.y, 0.4], { color: "#FFE27A", color2: "#FFFFFF", count: 5, speed: 1.8, size: 0.08, shape: "star", life: 0.4 });
    sfx(st, game, "point", 0.3, 0.12);
  }
}
/** What two touching balls do to each other. */
function touch(st, game, a, b) {
  if (a.k === b.k) return;
  if (b.k === "lava") { const t = a; a = b; b = t; }
  if (a.k === "lava") {
    if (b.k === "gold" || b.k === "grey") turn(st, game, b, "burnt");
    else if (b.k === "water") { turn(st, game, a, "stone"); turn(st, game, b, "stone"); }
    else if (b.k === "stone" && b.hot > 0 && !a.pend) a.pend = 0.07;   // the cooling spreads through the lava
    return;
  }
  if (a.k === "grey" && b.k === "gold") { const t = a; a = b; b = t; }
  if (a.k === "gold" && b.k === "grey" && !b.pend) b.pend = 0.06;
}
function step(st, game, h) {
  const balls = st.balls, segs = st.segs, n = balls.length;
  const solid = segs.concat(st.pins.filter((p) => !p.out).map((p) => ({ g: p.g, t: PIN_T })));
  for (const b of balls) {
    b.vy += G * h;
    const sp = Math.hypot(b.vx, b.vy);
    if (sp > 12) { b.vx *= 12 / sp; b.vy *= 12 / sp; }
    b.x += b.vx * h; b.y += b.vy * h;
  }
  for (let i = 0; i < n; i++) {
    const a = balls[i];
    for (let j = i + 1; j < n; j++) {
      const b = balls[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      if (dx > D + 0.03 || dx < -D - 0.03 || dy > D + 0.03 || dy < -D - 0.03) continue;
      const d2 = dx * dx + dy * dy;
      if (d2 >= (D + 0.02) * (D + 0.02) || d2 < 1e-10) continue;
      if (a.k !== b.k) touch(st, game, a, b);
      if (d2 >= D * D) continue;
      const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, pen = (D - d) / 2;
      a.x -= nx * pen; a.y -= ny * pen; b.x += nx * pen; b.y += ny * pen;
      const rv = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (rv < 0) {
        const j2 = -(1 + BOUNCE) * rv / 2;
        a.vx -= j2 * nx; a.vy -= j2 * ny; b.vx += j2 * nx; b.vy += j2 * ny;
      }
    }
  }
  for (const b of balls) {
    for (const o of solid) {
      const g = o.g, lim = R + o.t;
      if (b.x < Math.min(g[0], g[2]) - lim || b.x > Math.max(g[0], g[2]) + lim || b.y < Math.min(g[1], g[3]) - lim || b.y > Math.max(g[1], g[3]) + lim) continue;
      const c = closest(g, b.x, b.y);
      const dx = b.x - c[0], dy = b.y - c[1], d2 = dx * dx + dy * dy;
      if (d2 >= lim * lim) continue;
      const d = Math.sqrt(d2) || 1e-6, nx = d2 > 1e-12 ? dx / d : 0, ny = d2 > 1e-12 ? dy / d : 1;
      b.x += nx * (lim - d); b.y += ny * (lim - d);
      const vn = b.vx * nx + b.vy * ny;
      if (vn < 0) { b.vx -= (1 + BOUNCE) * vn * nx; b.vy -= (1 + BOUNCE) * vn * ny; }
      const tx = -ny, ty = nx, vt = b.vx * tx + b.vy * ty;
      b.vx -= tx * vt * 0.004; b.vy -= ty * vt * 0.004;
    }
    b.vx *= 0.9995; b.vy *= 0.9995;
  }
}

// ---------- pins ----------
function pinAt(st, w) {
  if (!w) return -1;
  let best = -1, bd = 1e9;
  st.pins.forEach((p, i) => {
    if (p.out) return;
    const c = closest(p.g, w[0], w[1]);
    const hx = p.g[2] + p.dx * 0.22, hy = p.g[3] + p.dy * 0.22;
    const d = Math.min(Math.hypot(w[0] - c[0], w[1] - c[1]), Math.hypot(w[0] - hx, w[1] - hy) - 0.12);
    if (d < GRAB && d < bd) { bd = d; best = i; }
  });
  return best;
}
function posePin(p) {
  const off = p.slide + p.nudge;
  const mx = (p.g[0] + p.g[2]) / 2 + p.dx * off, my = (p.g[1] + p.g[3]) / 2 + p.dy * off;
  if (p.shaft) { p.shaft.setPosition(mx, my, 0.12); p.shaft.setRotation(0, 0, p.ang); }
  if (p.handle) p.handle.setPosition(p.g[2] + p.dx * (0.2 + off), p.g[3] + p.dy * (0.2 + off), 0.12);
}
function pull(st, game, i) {
  const p = st.pins[i];
  if (!p || p.out || st.over) return false;
  p.out = true; p.t = 0;
  st.pulled.push(i);
  st.calm = 0;
  game.set("pinsLeft", st.pins.filter((q) => !q.out).length);
  game.sound("whoosh", 0.6);
  game.burst([p.g[2], p.g[3], 0.5], { color: "#FFFFFF", color2: HANDLES[i % HANDLES.length], count: 8, speed: 2.4, size: 0.1, shape: "star", life: 0.35 });
  return true;
}

// ---------- the end ----------
function finish(st, game, won, title, line) {
  if (st.over) return;
  st.over = true;
  st.grab = null;
  const levelNo = st.levelNo, pct = Math.round(100 * st.potGold / Math.max(1, st.total));
  if (won) {
    const stars = pct >= 90 ? 3 : pct >= 75 ? 2 : 1;
    const best = recordLevel(game, levelNo, stars, pct, pct + "% gold", false);
    game.set("won", true);
    game.set("resultStars", starLine(stars));
    game.set("resultTitle", stars === 3 ? "Full pot!" : "Gold!");
    game.set("resultLine1", st.potGold + " gold · " + pct + "%" + (best ? "  · best!" : ""));
    game.set("resultLine2", st.pulled.length + " pin" + (st.pulled.length > 1 ? "s" : "") + " pulled");
    game.set("canNext", levelNo < LEVELS.length);
    game.sound("clear", 0.9);
    game.wait(0.3, () => game.sound("cheer", 0.7));
    game.flash("#FFF4C2", 0.25);
    game.postPulse({ bloom: 1.2 }, 0.9);
    for (let k = 0; k < 4; k++) game.wait(0.12 * k, () => game.burst([POT.x + (k - 1.5) * 0.8, POT.top + 0.2, 0.6], { color: "#FFE27A", color2: "#FFFFFF", count: 16, speed: 4, shape: "star" }));
  } else {
    game.set("won", false);
    game.set("resultStars", "");
    game.set("resultTitle", title);
    game.set("resultLine1", line);
    game.set("resultLine2", "Level " + levelNo + " · " + st.L.name);
    game.set("canNext", false);
    game.sound("over", 0.8);
    game.shake(0.18, 0.35);
  }
  game.wait(won ? 1.5 : 1.3, () => game.showScreen("Results"));
}
function judge(st, game, dt) {
  let potGold = 0, lavaIn = false, gold = 0, grey = 0, fast = 0;
  for (const b of st.balls) {
    const sp = Math.abs(b.vx) + Math.abs(b.vy);
    if (sp > fast) fast = sp;
    const pot = inPot(b);
    if (b.k === "lava" && pot) lavaIn = true;
    if (b.k === "gold") { if (pot) potGold++; if (!isLost(b)) gold++; }
    if (b.k === "grey" && !isLost(b)) grey++;
    if (b.k === "gold" && pot && !b.counted) {
      b.counted = true;
      sfx(st, game, "coin", 0.35, 0.07);
      if (st.pulled.length) game.burst([b.x, b.y + 0.2, 0.5], { color: "#FFE27A", color2: "#FFFFFF", count: 3, speed: 1.5, size: 0.08, shape: "star", life: 0.3 });
    }
  }
  if (potGold !== st.potGold) { st.potGold = potGold; game.set("gold", potGold); }
  if (st.over) return;
  if (lavaIn) {
    game.flash("#FF3B1F", 0.3);
    finish(st, game, false, "Lava in the pot!", "Lava ruins the gold. Cool it or send it away first.");
    return;
  }
  const alive = gold > 0 ? gold + grey : 0;
  if (alive < st.need) {
    finish(st, game, false, st.burnt ? "Burnt!" : "Gold lost", st.burnt ? "Lava touched the gold." : "Not enough gold can reach the pot.");
    return;
  }
  const moving = st.pins.some((p) => p.out && p.t < SLIDE);
  // At rest: nothing has moved more than a few centimetres in the last quarter second.
  st.win += dt;
  if (st.win >= 0.25) {
    let far = 0;
    st.balls.forEach((b, i) => { const m = st.mark[i]; far = m ? Math.max(far, Math.abs(b.x - m[0]) + Math.abs(b.y - m[1])) : 1; st.mark[i] = [b.x, b.y]; });
    st.calm = far < 0.04 && !moving && fast < 3 ? st.calm + st.win : 0;
    st.win = 0;
  }
  if (st.calm < 0.6 || !st.pulled.length || st.judged === st.pulled.length) return;
  st.judged = st.pulled.length;
  if (potGold >= st.need) finish(st, game, true);
  else if (st.pins.every((p) => p.out)) finish(st, game, false, "Not enough gold", potGold + " of " + st.need + " gold in the pot.");
}

/** The feed's preview card plays itself: the level's own solution, one pin each time everything has come to rest. */
function demoStep(st, game, dt) {
  if (st.over) return;
  st.botWait -= dt;
  if (st.botWait > 0 || st.calm < 0.5) return;
  const next = st.L.solution[st.pulled.length];
  if (next === undefined) return;
  const p = st.pins[next];
  if (p && p.handle) p.handle.flash("#FFFFFF", 0.2);
  pull(st, game, next);
  st.botWait = 1.0;
}

behaviour("Pin pull", {
  settings: { level: 0 },
  start(me, game) {
    const st = this;
    const count = LEVELS.length;
    let levelNo = Math.max(1, Math.min(count, Math.floor(Number(st.level || game.get("level") || 1))));
    // The feed's preview shows one of the early levels, a different one each time round.
    if (game.feed.mode === "preview") levelNo = Math.min(count, 2 + Math.floor(Math.random() * 4));
    const L = LEVELS[levelNo - 1];
    st.levelNo = levelNo; st.L = L; st.botWait = 1.4;
    st.time = 0; st.sfx = {}; st.over = false; st.grab = null; st.pulled = []; st.calm = 0; st.judged = 0; st.burnt = 0; st.potGold = 0;
    st.win = 0; st.mark = [];
    const scr = game.screen, aspect = scr && scr.height > 0 ? scr.width / scr.height : 390 / 844;
    game.fitWidth(Math.max(7.7, 16.4 * aspect));
    st.segs = L.walls.map((g) => ({ g, t: WALL })).concat(POT_SEGS.map((g) => ({ g, t: POT_T })), BOUND_SEGS.map((g) => ({ g, t: WALL })));
    for (const g of L.walls) {
      const w = game.spawn("Wall", [(g[0] + g[2]) / 2, (g[1] + g[3]) / 2, 0]);
      if (!w) continue;
      const len = Math.hypot(g[2] - g[0], g[3] - g[1]);
      w.setScale(len + 2 * WALL, 2 * WALL, 0.3);
      w.setRotation(0, 0, Math.atan2(g[3] - g[1], g[2] - g[0]) * 180 / Math.PI);
    }
    st.pins = L.pins.map((d, i) => {
      const len = Math.hypot(d.end[0] - d.tip[0], d.end[1] - d.tip[1]);
      const dx = (d.end[0] - d.tip[0]) / len, dy = (d.end[1] - d.tip[1]) / len;
      const p = { i, g: [d.tip[0], d.tip[1], d.end[0], d.end[1]], dx, dy, len, ang: Math.atan2(dy, dx) * 180 / Math.PI, out: false, t: 0, slide: 0, nudge: 0,
        shaft: game.spawn("Pin", [0, 0, 0.12]), handle: game.spawn("Pin handle", [0, 0, 0.12]) };
      if (p.shaft) p.shaft.setScale(len, 2 * PIN_T, 2 * PIN_T);
      if (p.handle) p.handle.setColor(HANDLES[i % HANDLES.length]);
      posePin(p);
      return p;
    });
    st.balls = L.balls.map((s) => {
      const b = { k: s.k, x: s.x, y: s.y, vx: 0, vy: 0, a: game.spawn("Ball", [s.x, s.y, 0]), pend: 0, hot: 0, counted: false };
      look(b);
      return b;
    });
    st.total = st.balls.filter((b) => b.k === "gold" || b.k === "grey").length;
    st.need = Math.ceil(L.need * st.total);
    game.set("level", levelNo); game.set("levelName", L.name); game.set("won", false); game.set("canNext", false);
    game.set("gold", 0); game.set("goldNeed", st.need); game.set("pinsLeft", st.pins.length);
    game.wait(0.3, () => game.popText(L.name, [0, 6.3, 0.5], { color: "#FFFFFF", size: 0.6, life: 1.6 }));
    game.wait(0.9, () => game.popText(L.tip, [0, 5.8, 0.5], { color: "#FFE27A", size: 0.3, life: 2.6 }));
    me.hint = () => {
      if (st.over) return;
      const sol = L.solution, done = st.pulled;
      const onTrack = done.every((p, k) => sol[k] === p);
      if (!onTrack) { game.popText("Off the path: tap Restart", [0, 5.6, 0.5], { color: "#FFFFFF", size: 0.32 }); game.sound("fail", 0.3); return; }
      const next = st.pins[sol[done.length]];
      if (!next) return;
      const hx = next.g[2] + next.dx * 0.2, hy = next.g[3] + next.dy * 0.2;
      if (next.handle) next.handle.flash("#FFFFFF", 0.4);
      game.burst([hx, hy, 0.6], { color: "#FFFFFF", color2: "#FFE27A", count: 14, speed: 2.2, shape: "star" });
      game.popText("Pull this one", [hx, hy + 0.55, 0.6], { color: "#FFE27A", size: 0.36 });
      game.sound("select", 0.5);
    };
    st.core = { pull: (i) => pull(st, game, i), inPot, isLost };
  },
  update(me, game, dt) {
    const st = this;
    const h = Math.min(dt, 1 / 30);
    st.time += h;
    for (const p of st.pins) {
      if (p.out && p.t < SLIDE + 0.1) {
        p.t += h;
        const k = Math.min(1, p.t / SLIDE);
        p.slide = (p.len + 0.6) * k * k;
        posePin(p);
        if (k >= 1) { if (p.shaft) p.shaft.hide(); if (p.handle) p.handle.hide(); }
      }
    }
    for (let k = 0; k < SUB; k++) step(st, game, h / SUB);
    for (const b of st.balls) {
      if (b.hot > 0) b.hot -= h;
      if (b.pend > 0) {
        b.pend -= h;
        if (b.pend <= 0) {
          b.pend = 0;
          if (b.k === "lava") turn(st, game, b, "stone");
          else if (b.k === "grey") turn(st, game, b, "gold");
        }
      }
      if (b.a) b.a.setPosition(b.x, b.y, 0);
    }
    judge(st, game, h);
    if (game.feed.mode === "preview") demoStep(st, game, h);
  },
  on: {
    pointerDown(me, game, p) {
      const st = this;
      if (st.over || !p || !p.world || game.feed.mode === "preview") return;
      const i = pinAt(st, p.world);
      if (i < 0) return;
      st.grab = { i, x: p.world[0], y: p.world[1], far: 0 };
      game.sound("click", 0.3);
    },
    pointerMove(me, game, p) {
      const st = this, g = st.grab;
      if (!g || !p || !p.world) return;
      const pn = st.pins[g.i];
      if (!pn || pn.out) { st.grab = null; return; }
      const mx = p.world[0] - g.x, my = p.world[1] - g.y;
      g.far = Math.max(g.far, Math.hypot(mx, my));
      const along = mx * pn.dx + my * pn.dy;
      pn.nudge = Math.max(0, Math.min(PULL_AT, along));
      if (along >= PULL_AT) { pn.nudge = 0; st.grab = null; pull(st, game, g.i); }
      posePin(pn);
    },
    pointerUp(me, game, p) {
      const st = this, g = st.grab;
      st.grab = null;
      if (!g) return;
      const pn = st.pins[g.i];
      if (!pn || pn.out) return;
      pn.nudge = 0;
      posePin(pn);
      // A release the feed took (a vertical swipe to the next game) pulls nothing.
      if (g.far < 0.18 && !(p && p.cancelled)) pull(st, game, g.i);
    },
  },
});
`.replace('__LEVELS__', JSON.stringify(PIN_LEVELS));

// ---------- the project ----------

const C = { bg: '#152038', glass: '#A9DCFF', pot: '#B8692A', potRim: '#E0954A', gold: '#FFD23F' };
const COLORS: ScreenColors = { text: '#FFFFFF', accent: '#FFE27A', dim: '#A9BCD8', panel: 'rgba(14,22,40,0.9)', gold: C.gold };
export const PIN_POST: PostSettings = { enabled: true, bloom: 0.55, bloomThreshold: 0.62, vignette: 0.4, saturation: 1.12, contrast: 1.05, brightness: 1.02, fringing: 0, sharpen: 0.1 };
const ORTHO = 8.2;

interface PrimOpts { shape?: 'box' | 'sphere' | 'torus' | 'cylinder'; rot?: Vec3; gloss?: number; metalness?: number; glow?: string; about?: string; parent?: string; hidden?: boolean }
function prim(name: string, pos: Vec3, scale: Vec3, color: string, o: PrimOpts = {}): SceneObject {
  const b = newObject('primitive', name, pos);
  b.scale = scale;
  if (o.rot) b.rotation = o.rot;
  b.render = {
    primitive: o.shape ?? 'box',
    material: { color, gloss: o.gloss ?? 0.5, ...(o.metalness !== undefined ? { metalness: o.metalness } : {}), ...(o.glow ? { emissive: o.glow } : {}) },
    castShadows: false, receiveShadows: false,
  };
  b.physics = defaultPhysics('none', 'box');
  b.ignoreTaps = true;
  if (o.about) b.about = o.about;
  if (o.parent) b.parent = o.parent;
  if (o.hidden) { b.visible = false; b.position = [40, 40, 0]; }
  return b;
}

/** A 2D scene with a lamp, so the balls read as round. */
function litScene(name: string): Scene {
  const sc = flatScene(name, C.bg, ORTHO, PIN_POST);
  sc.look = 'studio';
  sc.lookOverrides = { sky: C.bg, horizon: C.bg, ambient: '#7A8299', sun: '#FFF4E0', sunIntensity: 1.2, shadows: false, fog: false, exposure: 1, toneMapping: 'linear' };
  const light = newObject('light', 'Lamp', [0, 0, 6]);
  light.light = { type: 'directional', color: '#FFF4E0', intensity: 1.2, shadows: false };
  light.rotation = [50, -30, 0];
  light.about = 'A warm lamp from the top left that makes the balls and pins round and shiny.';
  sc.objects.push(light);
  return sc;
}

/** The pot at the bottom of every level: two leaning sides, a floor, a rim and a front band. */
function potObjects(prefix = 'Pot'): SceneObject[] {
  const out: SceneObject[] = [];
  potSegs().forEach((g, i) => {
    const len = Math.hypot(g[2] - g[0], g[3] - g[1]);
    out.push(prim(`${prefix} side ${i + 1}`, [(g[0] + g[2]) / 2, (g[1] + g[3]) / 2, -0.05], [len + 2 * POT_T, 2 * POT_T, 0.7], C.pot,
      { rot: [0, 0, Math.atan2(g[3] - g[1], g[2] - g[0]) * 180 / Math.PI], gloss: 0.55, metalness: 0.5, about: i === 1 ? 'The bottom of the pot.' : 'A side of the pot.' }));
  });
  const rimW = 2 * (POT.half + POT.flare) + 0.5;
  out.push(prim(`${prefix} rim left`, [POT.x - POT.half - POT.flare - 0.05, POT.top + 0.02, 0], [0.42, 0.2, 0.8], C.potRim, { gloss: 0.7, metalness: 0.6, about: 'The left lip of the pot.' }));
  out.push(prim(`${prefix} rim right`, [POT.x + POT.half + POT.flare + 0.05, POT.top + 0.02, 0], [0.42, 0.2, 0.8], C.potRim, { gloss: 0.7, metalness: 0.6, about: 'The right lip of the pot.' }));
  out.push(prim(`${prefix} inside`, [POT.x, (POT.y + POT.top) / 2, -0.45], [rimW - 0.4, POT.top - POT.y, 0.1], '#3B2414', { gloss: 0.1, about: 'The dark inside of the pot.' }));
  out.push(prim(`${prefix} foot`, [POT.x, POT.y - 0.12, -0.05], [2 * POT.half - 0.4, 0.14, 0.6], C.potRim, { gloss: 0.7, metalness: 0.6, about: 'The foot the pot stands on.' }));
  return out;
}

export function pinPullProject(): Project {
  const p = newProject('Pin Pull', '2d');
  p.example = 'pinpull';
  p.settings.ui = { theme: 'arcade', primary: '#FFB13D', accent: '#FF5D73', text: '#FFFFFF', panel: 'rgba(20,30,54,0.92)', radius: 16 };
  const lockArt = packImage('interface-lock');
  p.assets = [lockArt];
  p.variables = [...progressVariables(), newVariable('levelName', ''), newVariable('gold', 0), newVariable('goldNeed', 0), newVariable('pinsLeft', 0)];

  const script = newScript('Pin pull', 'developer', PIN_PULL_SOURCE);
  script.steps = [
    'Build the level: glass walls, pins and the balls (gold, lava, water, grey) from the hidden templates.',
    'Simulate the balls every frame: gravity, bounces off walls, pins and the pot, and balls pushing each other.',
    'Drag a pin along its length (or tap it) to pull it out; whatever it held falls.',
    'Lava burns gold and grey balls; water and lava become stone, and the cooling spreads through the lava; gold turns grey balls gold.',
    'When everything is still: enough gold in the pot wins (stars for the share of gold); lava in the pot, or too little gold left, loses.',
    'Hint shows the next pin of the level\'s solution.',
  ];
  script.settings = [{ key: 'level', label: 'Play this level (0 = the chosen one)', value: 0, min: 0, max: PIN_LEVELS.length, step: 1 }];
  const picker = newScript('Level picker', 'developer', LEVEL_PICKER_SOURCE);
  picker.steps = ['Colour each level tile from the saved progress: stars, best gold, lock.', 'Tap an open tile to play it.'];
  picker.settings = [{ key: 'count', label: 'Levels', value: PIN_LEVELS.length, min: 1, max: 40, step: 1 }];
  p.scripts = [script, picker];

  // ---- screens ----
  const hud = newScreen('Pin HUD', 'hud');
  hud.elements = [
    el({ type: 'text', text: 'Level {level}', anchor: 'top', align: 'left', color: '#FFFFFF' }),
    el({ type: 'text', text: 'Gold {gold} / {goldNeed}', anchor: 'top', align: 'center', size: 'big', color: C.gold }),
    el({ type: 'button', text: 'II', anchor: 'top', align: 'right', style: 'ghost', actions: [act('playSound', { preset: 'click' }), act('showScreen', { screen: 'Pause' })] }),
    el({ type: 'button', text: '↻ Restart', anchor: 'bottom', align: 'left', style: 'ghost', showWhen: { name: 'feedMode', op: 'eq', value: '' }, actions: [act('playSound', { preset: 'click' }), act('restartScene')] }),
    el({ type: 'button', text: '? Hint', anchor: 'bottom', align: 'right', style: 'ghost', actions: [act('callScript', { target: 'Level', method: 'hint' })] }),
  ];
  const pause = pauseScreen(COLORS, [el({ type: 'text', text: 'Level {level} · {levelName}', anchor: 'center', color: COLORS.accent })]);
  const results = resultsScreen(COLORS);
  const levelsHudScreen = levelsHud('Pin Pull', COLORS);
  const menuScreen = newScreen('Title screen', 'hud');
  menuScreen.elements = [
    el({ type: 'spacer', anchor: 'top' }),
    el({ type: 'text', text: 'PIN', anchor: 'top', size: 'huge', color: '#FFFFFF' }),
    el({ type: 'text', text: 'PULL', anchor: 'top', size: 'huge', color: C.gold }),
    el({ type: 'text', text: 'Get the gold into the pot', anchor: 'top', color: COLORS.accent }),
    el({ type: 'text', text: 'How to play', anchor: 'bottom', size: 'small', color: C.gold }),
    el({ type: 'text', text: 'Drag a pin out to let what it holds fall', anchor: 'bottom', size: 'small', color: COLORS.dim }),
    el({ type: 'text', text: 'Lava burns gold; water turns lava to stone', anchor: 'bottom', size: 'small', color: COLORS.dim }),
    el({ type: 'text', text: 'Pull the pins in the right order', anchor: 'bottom', size: 'small', color: COLORS.dim }),
    el({ type: 'spacer', anchor: 'bottom' }),
    el({ type: 'button', text: 'Play', anchor: 'bottom', size: 'big', actions: [act('playSound', { preset: 'select' }), act('goToScene', { scene: 'Levels' })] }),
    el({ type: 'text', text: '★ {totalStars} / {maxStars}', anchor: 'bottom', size: 'small', color: C.gold }),
  ];
  p.screens = [hud, pause, results, levelsHudScreen, menuScreen];

  // ---- play ----
  const play = litScene('Play');
  play.about = 'One level: glass chambers, pins, balls and the pot. The Pin pull script builds the level from the hidden templates and moves the balls itself.';
  play.hud = [hud.id];
  const level = newObject('group', 'Level', [0, 0, 0]);
  level.about = 'Runs the level: the Pin pull script. The Hint button calls it.';
  level.behaviours = [newBehaviour('script', script.id, script.name, { level: 0 })];
  const back = prim('Back panel', [0, -0.4, -1.2], [7.5, 13.6, 0.1], '#1C2A48', { gloss: 0.2, about: 'The dark blue board behind the chambers.' });
  const templates = [
    prim('Ball', [0, 0, 0], [2 * R, 2 * R, 2 * R], LOOKS.gold.color, { shape: 'sphere', gloss: 0.85, metalness: 0.7, hidden: true, about: 'Template: one ball; the script colours it gold, lava, water, grey, stone or burnt.' }),
    prim('Wall', [0, 0, 0], [1, 2 * WALL, 0.3], C.glass, { gloss: 0.9, metalness: 0.1, hidden: true, about: 'Template: a piece of glass wall; the script stretches and turns it along each wall of the level.' }),
    prim('Pin', [0, 0, 0], [1, 2 * PIN_T, 2 * PIN_T], '#D9DEE8', { gloss: 0.9, metalness: 0.85, hidden: true, about: 'Template: the metal shaft of a pin.' }),
    prim('Pin handle', [0, 0, 0], [0.44, 0.44, 0.44], HANDLE_COLORS[0], { shape: 'torus', rot: [90, 0, 0], gloss: 0.8, metalness: 0.3, hidden: true, about: 'Template: the ring at the end of a pin you grab.' }),
  ];
  play.objects.push(back, ...potObjects(), ...templates, level);
  play.rules = [
    saveProgressRule(),
    rule('Hello', 'look', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.3 })], 'A soft pop as the level appears.'),
  ];

  // ---- levels ----
  const picks = PIN_LEVELS.map((_, i) => String(i + 1));
  const subs = PIN_LEVELS.map((L) => `${L.pins.length} pin${L.pins.length > 1 ? 's' : ''}`);
  const tiles = levelTiles(picks, {
    w: 1.9, h: 1.65, gap: 0.3, cols: 3, center: [0, -0.9], edge: '#FFE27A', label: '#FFFFFF', stars: '#FFE27A', info: '#FFF3C8',
    labelSize: 0.62, starsSize: 0.3, infoSize: 0.2, labelY: 0.2, starsY: -0.32, infoY: -0.6, sub: { color: '#FFE9A8', size: 0.18, y: 0.6 },
  }, lockArt.id, subs);
  const levels = levelsScene(C.bg, ORTHO, PIN_POST, tiles, picker, { count: PIN_LEVELS.length, playScene: 'Play', tileColor: '#2F5FA8', doneColor: '#3E7BD0', lockedColor: '#2A3654', perfectColor: '#D9961B' }, levelsHudScreen.id);

  // ---- menu: a pot full of gold under a pinned chamber ----
  const menu = litScene('Menu');
  menu.about = 'The title: a glass chamber of gold held by a pin over the pot, gold glinting in the pot.';
  menu.hud = [menuScreen.id];
  const deco: SceneObject[] = [prim('Menu back', [0, -0.4, -1.2], [7.5, 13.6, 0.1], '#1C2A48', { gloss: 0.2 }), ...potObjects('Menu pot')];
  const glass = [v(-1.5, 2.6, 0.9), v(1.5, 2.6, 0.9), s(-1.5, 0.9, -0.45, -0.3), s(1.5, 0.9, 0.45, -0.3)];
  glass.forEach((g, i) => {
    const len = Math.hypot(g[2] - g[0], g[3] - g[1]);
    deco.push(prim(`Menu glass ${i + 1}`, [(g[0] + g[2]) / 2, (g[1] + g[3]) / 2, 0], [len + 2 * WALL, 2 * WALL, 0.3], C.glass, { rot: [0, 0, Math.atan2(g[3] - g[1], g[2] - g[0]) * 180 / Math.PI], gloss: 0.9 }));
  });
  deco.push(prim('Menu pin', [0.55, -0.45, 0.12], [2.1, 2 * PIN_T, 2 * PIN_T], '#D9DEE8', { gloss: 0.9, metalness: 0.85 }));
  const handle = prim('Menu pin handle', [1.8, -0.45, 0.12], [0.44, 0.44, 0.44], HANDLE_COLORS[0], { shape: 'torus', rot: [90, 0, 0], gloss: 0.8, metalness: 0.3 });
  handle.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.06, speed: 1.2 })];
  deco.push(handle);
  // The same packing as the levels: gold heaped in the chamber on its pin, and a layer in the pot.
  const heap = place({
    name: 'Menu', tip: '', walls: glass, pins: [pin(-0.5, -0.45, 1.6, -0.45)], solution: [],
    fills: [fill('gold', 22, funnelPoly(0, 2.6, 0.9, -0.45, 1.5, 0.45)), fill('gold', 16, [[-1.6, POT.y], [1.6, POT.y], [1.8, POT.y + 1.0], [-1.8, POT.y + 1.0]])],
  });
  heap.forEach((b, i) => deco.push(prim(`Menu gold ${i + 1}`, [b.x, b.y, 0], [2 * R, 2 * R, 2 * R], LOOKS.gold.color, { shape: 'sphere', gloss: 0.85, metalness: 0.75, glow: '#5A3200' })));
  const lava = [[-2.7, 3.6], [-2.4, 3.9], [-2.95, 4.0], [2.6, 3.3], [2.9, 3.6]];
  lava.forEach(([x, y], i) => {
    const b = prim(`Menu lava ${i + 1}`, [x, y, 0], [2 * R, 2 * R, 2 * R], LOOKS.lava.color, { shape: 'sphere', glow: '#FF2A00', gloss: 0.5 });
    b.behaviours = [newBehaviour('builtin', 'bob', 'Hover', { height: 0.15, speed: 0.6 + i * 0.15 })];
    deco.push(b);
  });
  const counter = newObject('group', 'Star counter', [0, 0, 0]);
  counter.about = 'Runs the Level picker with no tiles here, so the title can show the star total.';
  counter.behaviours = [newBehaviour('script', picker.id, picker.name, { count: PIN_LEVELS.length, playScene: 'Play' })];
  menu.objects.push(...deco, words('Menu sparkle', '✦', [1.9, -4.2, 0.4], 0.5, '#FFE27A'), counter);
  menu.rules = [rule('Hello', 'menu', [when('sceneStart')], [act('playSound', { preset: 'pop', volume: 0.4 })])];

  p.scenes = [menu, levels, play];
  p.start = menu.id;
  return p;
}
