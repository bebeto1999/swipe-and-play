import type { DarknessWord, LightAim, LightColour, LightKind } from './words';
import { WORLD } from './words';

/**
 * The light model's geometry (v2.0 step 5, `e2light`): plain TS, node-safe, shared by the simulation (which
 * thing a beam or a glow lights: Glow Road's seam) and the light pass that draws it (`lightpass.ts`). Every
 * number is a word's: a light's reach is `REACH_UNITS` (near 60, mid 120, far 220 world units); a glow is a
 * disc of that reach around the thing (plus half its size), a beam a cone from the thing toward its aim, a
 * light-up the thing's own lit state (a small bright disc on it). The Darkness dial is the light map's floor:
 * how much of the card shows where no light reaches. Nothing here reads a clock; a warm light's flicker is a
 * function of the tick and the body.
 */

/** The light map's floor per Darkness word: 1 is no darkness layer at all, 0 would be pitch black. */
export const DARKNESS_AMBIENT: Readonly<Record<DarknessWord, number>> = { none: 1, dim: 0.55, dark: 0.28, black: 0.07 };

/** A light's colour (the halo's, added in the air); the light map mixes it halfway to white (`MAP_TINT`) so a pink lamp still shows the scene. */
export const LIGHT_RGB: Readonly<Record<LightColour, readonly [number, number, number]>> = {
  white: [1, 1, 1],
  warm: [1, 0.78, 0.48],
  cool: [0.55, 0.78, 1],
  lime: [0.78, 0.94, 0.23],
  pink: [0.83, 0.06, 0.42],
};
export const MAP_TINT = 0.5;
/** How bright a light is at its core in the light map (1 shows the scene as by day; above saturates the core). */
export const INTENSITY: Readonly<Record<LightKind, number>> = { glow: 1.1, beam: 1.15, 'light-up': 1.35 };
/** How much of a light's colour is added in the air around it (the glow you see in the dark). */
export const HALO: Readonly<Record<LightKind, number>> = { glow: 0.34, beam: 0.2, 'light-up': 0.55 };
/** A beam's length is its reach times this (a far beam crosses the screen: 680 units); its half-angle, radians (a cone of 40 degrees); its soft edge starts at this share of the half-angle. */
export const BEAM_LENGTH = 3;
export const BEAM_SPREAD = 0.35;
export const BEAM_EDGE = 0.6;
/** The beam's holder glows a little (a share of the reach), so the lamp itself is seen. */
export const BEAM_SOURCE = 0.3;
export const BEAM_SOURCE_STRENGTH = 0.6;
/** A beam with no finger or hero to point at points ahead: the way the thing faces, tilted this far toward its gravity (a headlamp). */
export const AHEAD_TILT = 0.45;
/** A light-up's disc: half the thing's diagonal plus this share of its reach. */
export const LIGHT_UP_REACH = 0.4;
/** A thing counts as lit by a light where the light's strength at it is at least this (where the light is seen, not its faint rim). */
export const SHONE_MIN = 0.1;
/** A warm light flickers by this much, from the tick and the body: never a clock. */
export const FLICKER = 0.06;
/** Soft shadows (the Studio tier): at most this many blockers a frame, each a disc; how dark a full shadow is; how fast the penumbra widens behind a blocker. */
export const SHADOW_DISCS = 8;
export const SHADOW_DEPTH = 0.82;
export const SHADOW_SOFT = 0.12;
/** At most this many lights are drawn (the simulation already drops the dimmest beyond the cap). */
export const LIGHTS_DRAWN = 8;

/** One light the simulation counts as lit now (`Sim.litLights()`, the snapshot's `lights`). */
export interface LightSource {
  thing: string;
  body: number;
  kind: LightKind;
  colour: LightColour;
  /** World units (`REACH_UNITS`). */
  reach: number;
  aim: LightAim;
  /** v2.0 step 10c: a snake's light trail: the glow sits on this segment of the body's path (absent: on the thing itself). */
  seg?: number;
  /** v2.0 step 19: a fading light-up's share of its light left (1 down to 0 as it fades; absent: 1). */
  strength?: number;
}

/** Where a light's thing is: its centre, size and facing (a body, interpolated or not). */
export interface Spot {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  facing: 1 | -1;
  gravitySign: 1 | -1;
}

/** A light as drawn: its source, reach and direction in world units, its colour and strengths. */
export interface LightShape {
  kind: LightKind;
  body: number;
  thing: string;
  x: number;
  y: number;
  /** A glow's or a light-up's radius; a beam's length. */
  radius: number;
  /** A beam's unit direction (1, 0 otherwise). */
  dx: number;
  dy: number;
  /** A beam's half-angle, radians (0 otherwise). */
  spread: number;
  /** A beam's holder glow radius (0 otherwise). */
  source: number;
  rgb: readonly [number, number, number];
  /** The core brightness in the light map, with the flicker. */
  intensity: number;
  halo: number;
}

/** A blocker of the Studio tier's shadows: a disc in world units (every thing is square, so a disc is its shape). */
export interface Disc {
  x: number;
  y: number;
  r: number;
  body: number;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
/** The falloff: 1 at the centre, 0 at the rim, smooth at both ends: (1 - u²)². */
export function bump(u: number): number {
  const k = clamp01(1 - u * u);
  return k * k;
}
export function smoothstep(a: number, b: number, v: number): number {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
}

/** Where a beam points: the finger (stage units plus the camera), the hero, or null for ahead. */
export function aimPoint(light: LightSource, at: Spot, hero: Spot | null, finger: { x: number; y: number } | null, camera: { x: number; y: number }): { x: number; y: number } | null {
  if (light.kind !== 'beam') return null;
  if (light.aim === 'finger' && finger) return { x: finger.x + camera.x, y: finger.y + camera.y };
  if (light.aim === 'hero' && hero && hero.id !== at.id) return { x: hero.x, y: hero.y };
  return null;
}

/** A warm light's flicker at a tick: a product of two slow sines of the tick and the body id. */
export function flicker(colour: LightColour, tick: number, body: number): number {
  if (colour !== 'warm') return 1;
  return 1 + FLICKER * Math.sin(tick * 0.83 + body * 1.7) * Math.sin(tick * 0.29 + body * 0.6);
}

/** The shape of one light on its thing at `at`, pointing at `target` (a beam; null: ahead). */
export function shapeOf(light: LightSource, at: Spot, target: { x: number; y: number } | null, tick: number): LightShape {
  const rgb = LIGHT_RGB[light.colour] ?? LIGHT_RGB.white;
  // (v2.0 step 19: a fading light-up dims, its light map and its halo alike.)
  const strength = light.strength ?? 1;
  const intensity = INTENSITY[light.kind] * flicker(light.colour, tick, light.body) * strength;
  const half = Math.max(at.w, at.h) / 2;
  const base = { kind: light.kind, body: light.body, thing: light.thing, x: at.x, y: at.y, rgb, intensity, halo: HALO[light.kind] * strength, dx: 1, dy: 0, spread: 0, source: 0 };
  if (light.kind === 'glow') return { ...base, radius: light.reach + half };
  if (light.kind === 'light-up') return { ...base, radius: Math.hypot(at.w, at.h) / 2 + light.reach * LIGHT_UP_REACH };
  let dx = at.facing;
  let dy = Math.tan(AHEAD_TILT) * at.gravitySign;
  if (target) {
    dx = target.x - at.x;
    dy = target.y - at.y;
  }
  let len = Math.hypot(dx, dy);
  if (len < 1) {
    dx = at.facing;
    dy = 0;
    len = 1;
  }
  return { ...base, radius: light.reach * BEAM_LENGTH + half, dx: dx / len, dy: dy / len, spread: BEAM_SPREAD, source: light.reach * BEAM_SOURCE + half };
}

/** A light's strength at (px, py), world units: 0 to 1, before its colour and intensity. */
export function falloff(s: LightShape, px: number, py: number): number {
  const vx = px - s.x;
  const vy = py - s.y;
  const d = Math.hypot(vx, vy);
  if (s.kind !== 'beam') return bump(d / s.radius);
  const src = s.source > 0 ? bump(d / s.source) * BEAM_SOURCE_STRENGTH : 0;
  const c = d > 0 ? (vx * s.dx + vy * s.dy) / d : 1;
  const cone = smoothstep(Math.cos(s.spread), Math.cos(s.spread * BEAM_EDGE), c);
  return Math.max(src, bump(d / s.radius) * cone);
}

/** How much a disc shades light `s` at (px, py): 0 to 1 (a full shadow is `SHADOW_DEPTH` of that). The light's own thing never shades it. */
export function shade(s: LightShape, disc: Disc, px: number, py: number): number {
  const lcx = disc.x - s.x;
  const lcy = disc.y - s.y;
  const dc = Math.hypot(lcx, lcy);
  if (dc <= disc.r) return 0;
  const lpx = px - s.x;
  const lpy = py - s.y;
  const dp = Math.hypot(lpx, lpy);
  if (dp <= dc - disc.r || dp === 0) return 0;
  const dirx = lpx / dp;
  const diry = lpy / dp;
  const t = lcx * dirx + lcy * diry;
  if (t <= 0) return 0;
  const perp = Math.hypot(lcx - dirx * t, lcy - diry * t);
  const pen = disc.r * 0.3 + Math.max(0, dp - dc) * SHADOW_SOFT;
  return (1 - smoothstep(disc.r - pen, disc.r + pen, perp)) * smoothstep(dc - disc.r, dc, dp);
}

/** Whether light `s` lights the thing at `at` (its centre or a point near an edge is where the light is seen). */
export function shinesOn(s: LightShape, at: Spot): boolean {
  if (s.body === at.id) return false;
  const ex = at.w * 0.4;
  const ey = at.h * 0.4;
  const points: Array<[number, number]> = [
    [at.x, at.y],
    [at.x - ex, at.y],
    [at.x + ex, at.y],
    [at.x, at.y - ey],
    [at.x, at.y + ey],
  ];
  return points.some(([x, y]) => falloff(s, x, y) >= SHONE_MIN);
}

/** The light map's value at a point (one channel per colour), for tests and the 2D path's reference: the floor plus every light, shadows applied, at most 1. */
export function lightAt(shapes: ReadonlyArray<LightShape>, ambient: number, px: number, py: number, discs: ReadonlyArray<Disc> = []): [number, number, number] {
  const out: [number, number, number] = [ambient, ambient, ambient];
  for (const s of shapes.slice(0, LIGHTS_DRAWN)) {
    const f = falloff(s, px, py);
    if (f <= 0) continue;
    let lit = 1;
    if (discs.length && s.kind !== 'light-up') {
      let worst = 0;
      for (const d of discs) worst = Math.max(worst, shade(s, d, px, py));
      lit = 1 - worst * SHADOW_DEPTH;
    }
    for (let c = 0; c < 3; c += 1) out[c] = Math.min(1, (out[c] as number) + ((s.rgb[c] as number) * (1 - MAP_TINT) + MAP_TINT) * s.intensity * f * lit);
  }
  return out;
}

/** The blockers of the Studio tier's shadows: solid things near a light (not the ground strip, not a ghost), the nearest first, at most `SHADOW_DISCS`. */
export function discsOf(bodies: ReadonlyArray<Spot & { kind?: string; collides?: boolean; removed?: boolean; thing?: string }>, shapes: ReadonlyArray<LightShape>): Disc[] {
  const near: Array<{ d: number; disc: Disc }> = [];
  for (const b of bodies) {
    if (b.removed || b.collides === false || b.kind === 'ghost' || b.thing === '#answer' || b.w >= WORLD.w) continue;
    const r = Math.min(b.w, b.h) / 2;
    let d = Number.POSITIVE_INFINITY;
    for (const s of shapes) {
      if (s.kind === 'light-up' || s.body === b.id) continue;
      const gap = Math.hypot(b.x - s.x, b.y - s.y) - r - s.radius;
      if (gap < d) d = gap;
    }
    if (d < 0) near.push({ d, disc: { x: b.x, y: b.y, r, body: b.id } });
  }
  near.sort((p, q) => p.d - q.d || p.disc.body - q.disc.body);
  return near.slice(0, SHADOW_DISCS).map((n) => n.disc);
}
