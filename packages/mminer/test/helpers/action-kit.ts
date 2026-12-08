/**
 * Test helpers for the Action & shooter examples: touch controls on the fake game (sticks, pads and
 * buttons a bot can push), a grid path finder for bots, and a pinhole camera to check framing.
 */
import type { FakeGame } from './fake-game';

export interface BotStick { x: number; y: number; power: number; angle: number; held: boolean; tapped: boolean }
export interface BotPad { dx: number; dy: number; held: boolean; tapped: boolean }
export interface BotButton { held: boolean; pressed: boolean; released: boolean }

/** Gives the fake game game.joystick / lookPad / touchButton / showControls that a bot drives. */
export function addControls(f: FakeGame) {
  const sticks = new Map<string, BotStick>(), pads = new Map<string, BotPad>(), buttons = new Map<string, BotButton>();
  const made: string[] = [];
  const state = { shown: true };
  const g = f.game as unknown as Record<string, unknown>;
  const stickOf = (name = 'move') => { let s = sticks.get(name); if (!s) { s = { x: 0, y: 0, power: 0, angle: 0, held: false, tapped: false }; sticks.set(name, s); made.push(name); } return s; };
  const padOf = (name = 'look') => { let s = pads.get(name); if (!s) { s = { dx: 0, dy: 0, held: false, tapped: false }; pads.set(name, s); made.push(name); } return s; };
  const buttonOf = (name: string) => { let s = buttons.get(name); if (!s) { s = { held: false, pressed: false, released: false }; buttons.set(name, s); made.push(name); } return s; };
  g.joystick = stickOf;
  g.lookPad = padOf;
  g.touchButton = buttonOf;
  g.showControls = (on = true) => { state.shown = !!on; };
  return {
    state, made,
    /** Pushes a stick: x right, y up, clipped to length 1. */
    stick(name: string, x: number, y: number) {
      const s = stickOf(name);
      const m = Math.hypot(x, y), k = m > 1 ? 1 / m : 1;
      s.x = x * k; s.y = y * k; s.power = Math.min(1, m); s.held = m > 0; s.angle = Math.atan2(y, x) * 180 / Math.PI;
    },
    release(name: string) { Object.assign(stickOf(name), { x: 0, y: 0, power: 0, held: false }); },
    pad(name: string, dx: number, dy: number) { const s = padOf(name); s.dx = dx; s.dy = dy; s.held = true; },
    press(name: string, on = true) { const b = buttonOf(name); b.pressed = on && !b.held; b.released = !on && b.held; b.held = on; },
    /** End of a frame: what lasts one frame only is cleared (as the engine does). */
    endFrame() { for (const p of pads.values()) { p.dx = 0; p.dy = 0; } for (const b of buttons.values()) { b.pressed = false; b.released = false; } },
  };
}

/**
 * A* on a grid over a rectangle: cells blocked by `blocked(x, z)`; returns waypoints from the start
 * to the goal (world points), or null when there is no way.
 */
export function findPath(x0: number, z0: number, x1: number, z1: number, area: { minX: number; maxX: number; minZ: number; maxZ: number }, blocked: (x: number, z: number) => boolean, cell = 0.25): Array<[number, number]> | null {
  const W = Math.ceil((area.maxX - area.minX) / cell), H = Math.ceil((area.maxZ - area.minZ) / cell);
  const idx = (x: number, z: number) => [Math.max(0, Math.min(W - 1, Math.floor((x - area.minX) / cell))), Math.max(0, Math.min(H - 1, Math.floor((z - area.minZ) / cell)))];
  const [sx, sz] = idx(x0, z0), [gx, gz] = idx(x1, z1);
  const key = (x: number, z: number) => z * W + x;
  const free = (x: number, z: number) => x >= 0 && z >= 0 && x < W && z < H && !blocked(area.minX + (x + 0.5) * cell, area.minZ + (z + 0.5) * cell);
  const open: Array<[number, number, number]> = [[sx, sz, 0]];
  const came = new Map<number, number>(), cost = new Map<number, number>([[key(sx, sz), 0]]);
  const closed = new Set<number>();
  while (open.length) {
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i][2] < open[bi][2]) bi = i;
    const [cx, cz] = open.splice(bi, 1)[0];
    const ck = key(cx, cz);
    if (closed.has(ck)) continue;
    closed.add(ck);
    if (cx === gx && cz === gz) {
      const out: Array<[number, number]> = [];
      let k = ck;
      while (k !== key(sx, sz)) { out.unshift([area.minX + ((k % W) + 0.5) * cell, area.minZ + (Math.floor(k / W) + 0.5) * cell]); k = came.get(k)!; }
      return out;
    }
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const nx = cx + dx, nz = cz + dz;
      if (!free(nx, nz) || (dx && dz && (!free(cx + dx, cz) || !free(cx, cz + dz)))) continue;
      const c = cost.get(ck)! + Math.hypot(dx, dz);
      const k = key(nx, nz);
      if (c < (cost.get(k) ?? Infinity)) { cost.set(k, c); came.set(k, ck); open.push([nx, nz, c + Math.hypot(gx - nx, gz - nz)]); }
    }
  }
  return null;
}

/** Where a world point lands on a portrait screen (fractions 0..1) for a camera at `eye` looking at `target`. */
export function project(eye: [number, number, number], target: [number, number, number], fov: number, p: [number, number, number], aspect = 390 / 844): [number, number] {
  const f = [target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]];
  const fl = Math.hypot(f[0], f[1], f[2]);
  for (let i = 0; i < 3; i++) f[i] /= fl;
  let r = [-f[2], 0, f[0]];
  const rl = Math.hypot(r[0], r[2]);
  r = r.map((v) => v / rl);
  const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]];
  const d = [p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]];
  const z = d[0] * f[0] + d[1] * f[1] + d[2] * f[2], x = d[0] * r[0] + d[1] * r[1] + d[2] * r[2], y = d[0] * u[0] + d[1] * u[1] + d[2] * u[2];
  const th = Math.tan(fov * Math.PI / 360);
  return [0.5 + x / (z * th * aspect) / 2, 0.5 - y / (z * th) / 2];
}
