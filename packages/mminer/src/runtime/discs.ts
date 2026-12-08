/**
 * Table physics: round things moving on a flat surface (pool and snooker balls, air-hockey pucks,
 * curling stones, marbles, a golf ball on a green) or, with a gravity vector, a side view. The
 * general physics world (physics.ts) is built for falling boxes and characters; this one is exact
 * for circles: collisions are found by their time of impact (a fast ball never passes through
 * another ball or a thin cushion), balls slide and then roll (spin: follow, draw and side), walls
 * are segments that can move (windmill blades, sliding blockers), pockets swallow a ball whose
 * centre drops inside them (optionally only when it is slow enough, like a golf cup), and zones push
 * (slopes), slow (sand) or just report (water).
 *
 * It is deterministic and has no engine dependencies, so a script can clone a world and play a shot
 * out in advance (a computer opponent choosing its shot), and tests can run it directly.
 *
 * Script API: game.discs(options) returns a new DiscWorld (see API_DOC in src/ai/api-doc.js). The
 * script draws it: disc positions are in the script's own units on its own plane.
 */

export interface DiscWorldOptions {
  /** Rolling resistance: how fast a rolling disc slows down, units/s² (default 0.5). */
  rolling?: number;
  /** Sliding friction while a ball skids (spin not matched to its speed yet), units/s² (default 2.5). 0 = no spin model: discs always roll. */
  sliding?: number;
  /** Extra slowing proportional to speed, per second (default 0). */
  drag?: number;
  /** Disc-disc restitution 0..1 (default 0.94). */
  bounce?: number;
  /** Default wall restitution 0..1 (default 0.75). */
  wallBounce?: number;
  /** Default wall friction 0..1: how much of the speed along the wall a hit takes away (default 0.08). */
  wallFriction?: number;
  /** Below this speed a disc stops (default 0.005). */
  stopSpeed?: number;
  /** A constant acceleration on every disc, [ax, ay] (a side view's gravity). */
  gravity?: [number, number];
  /** Longest internal step in seconds (default 1/120). */
  substep?: number;
}

export interface DiscOpts { x?: number; y?: number; r?: number; mass?: number; fixed?: boolean; tag?: string; data?: unknown; vx?: number; vy?: number }
export interface WallOpts { bounce?: number; friction?: number; tag?: string; data?: unknown }
export interface PocketOpts { capture?: number; pull?: number; tag?: string; data?: unknown }
export interface ZoneOpts { accel?: [number, number]; drag?: number; tag?: string; data?: unknown }
export interface ZoneShape { x: number; y: number; w?: number; h?: number; angle?: number; r?: number }

export interface DiscEvent {
  type: 'hit' | 'wall' | 'pocket' | 'enter' | 'exit' | 'stop';
  disc: Disc;
  /** The other disc (hit), the wall, the pocket or the zone. */
  other: Disc | Wall | Pocket | Zone | null;
  /** Closing speed of a hit (units/s), or the disc's speed for pockets and zones. */
  speed: number;
  x: number; y: number;
}

export interface CastResult {
  kind: 'disc' | 'wall' | 'pocket' | null;
  /** Where the moving disc's centre is when it first touches (or the end of the line). */
  x: number; y: number; dist: number;
  other: Disc | Wall | Pocket | null;
  /** Disc hits: the way the struck disc goes (along the line of centres). */
  objDir: [number, number] | null;
  /** Disc hits: the way the moving disc glances off (a stun shot, 90° to objDir); [0, 0] for a full hit. */
  cueDir: [number, number] | null;
  /** Wall hits: the mirrored direction off the wall. */
  bounceDir: [number, number] | null;
  /** Contact normal (from the thing hit towards the moving disc's centre). */
  normal: [number, number] | null;
}

let nextId = 1;

export class Disc {
  id = nextId++;
  x = 0; y = 0; vx = 0; vy = 0;
  /** Rolling velocity: the speed the ball's spin alone would carry it at (ω × r on the plane). Equal to (vx, vy) while rolling. */
  rx = 0; ry = 0;
  /** Side spin (english), about -1..1: bends a cushion rebound; fades. */
  side = 0;
  r = 0.5; mass = 1; fixed = false; sunk = false; tag = ''; data: unknown = null;
  /** Ids of the zones its centre is in. */
  zones: number[] = [];
  moving = false;
  get speed() { return Math.hypot(this.vx, this.vy); }
  /** How fast the ball skids (speed minus rolling speed); 0 when it rolls cleanly. */
  get slip() { return Math.hypot(this.vx - this.rx, this.vy - this.ry); }
}

export class Wall {
  id = nextId++;
  x1 = 0; y1 = 0; x2 = 0; y2 = 0;
  bounce = 0.75; friction = 0.08; tag = ''; data: unknown = null;
  /** Endpoint velocities while it is being moved (moveWall). */
  v = [0, 0, 0, 0];
  target: number[] | null = null;
  from: number[] | null = null;
}

export class Pocket {
  id = nextId++;
  x = 0; y = 0; r = 0.1;
  /** Only a disc slower than this drops in (golf cup); undefined = any speed. */
  capture: number | undefined = undefined;
  /** A pull towards the centre while a disc is over it (units/s²): a fast ball curls round the lip. */
  pull = 0;
  tag = ''; data: unknown = null;
}

export class Zone {
  id = nextId++;
  x = 0; y = 0; w = 1; h = 1; angle = 0; r = 0;
  round = false;
  ax = 0; ay = 0; drag = 0;
  tag = ''; data: unknown = null;
  contains(px: number, py: number): boolean {
    if (this.round) return Math.hypot(px - this.x, py - this.y) <= this.r;
    const a = -this.angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    const dx = px - this.x, dy = py - this.y;
    const lx = dx * c - dy * s, ly = dx * s + dy * c;
    return Math.abs(lx) <= this.w / 2 && Math.abs(ly) <= this.h / 2;
  }
}

const EPS = 1e-9;

/** Earliest t >= 0 at which two moving circles touch (|p + v t| = R) while closing; Infinity if never. */
function toiCircles(px: number, py: number, vx: number, vy: number, R: number): number {
  const pv = px * vx + py * vy;
  if (pv >= -EPS) return Infinity;
  const c = px * px + py * py - R * R;
  if (c <= 0) return 0;
  const vv = vx * vx + vy * vy;
  const disc = pv * pv - vv * c;
  if (disc < 0) return Infinity;
  const t = (-pv - Math.sqrt(disc)) / vv;
  return t > 0 ? t : 0;
}

/** Earliest touch of a disc (centre p, velocity v, radius r) with a segment; the normal points from the wall to the disc. */
function toiSegment(x: number, y: number, vx: number, vy: number, r: number, w: Wall, out: { nx: number; ny: number }): number {
  const ex = w.x2 - w.x1, ey = w.y2 - w.y1, len = Math.hypot(ex, ey);
  let best = Infinity;
  if (len > EPS) {
    let nx = -ey / len, ny = ex / len;
    let s = (x - w.x1) * nx + (y - w.y1) * ny;
    if (s < 0) { nx = -nx; ny = -ny; s = -s; }
    const vn = vx * nx + vy * ny;
    if (vn < -EPS) {
      let t: number;
      if (s <= r) t = 0;
      else t = (s - r) / -vn;
      const qx = x + vx * t, qy = y + vy * t;
      const u = ((qx - w.x1) * ex + (qy - w.y1) * ey) / (len * len);
      if (u >= 0 && u <= 1) { best = t; out.nx = nx; out.ny = ny; }
    }
  }
  for (const [ex0, ey0] of [[w.x1, w.y1], [w.x2, w.y2]]) {
    const t = toiCircles(x - ex0, y - ey0, vx, vy, r);
    if (t < best) {
      const qx = x + vx * t - ex0, qy = y + vy * t - ey0, d = Math.hypot(qx, qy) || 1;
      best = t; out.nx = qx / d; out.ny = qy / d;
    }
  }
  return best;
}

/** Closest point on a segment to a point, and the segment parameter. */
function closest(w: Wall, x: number, y: number): { cx: number; cy: number; u: number } {
  const ex = w.x2 - w.x1, ey = w.y2 - w.y1, l2 = ex * ex + ey * ey;
  const u = l2 > EPS ? Math.max(0, Math.min(1, ((x - w.x1) * ex + (y - w.y1) * ey) / l2)) : 0;
  return { cx: w.x1 + ex * u, cy: w.y1 + ey * u, u };
}

export class DiscWorld {
  discs: Disc[] = [];
  walls: Wall[] = [];
  pockets: Pocket[] = [];
  zones: Zone[] = [];
  time = 0;
  rolling: number; sliding: number; drag: number; bounce: number; wallBounce: number; wallFriction: number; stopSpeed: number;
  gravity: [number, number]; substep: number;

  constructor(o: DiscWorldOptions = {}) {
    this.rolling = o.rolling ?? 0.5;
    this.sliding = o.sliding ?? 2.5;
    this.drag = o.drag ?? 0;
    this.bounce = o.bounce ?? 0.94;
    this.wallBounce = o.wallBounce ?? 0.75;
    this.wallFriction = o.wallFriction ?? 0.08;
    this.stopSpeed = o.stopSpeed ?? 0.005;
    this.gravity = o.gravity ? [Number(o.gravity[0]) || 0, Number(o.gravity[1]) || 0] : [0, 0];
    this.substep = Math.max(1 / 2000, o.substep ?? 1 / 120);
  }

  // ---------- building ----------

  addDisc(o: DiscOpts = {}): Disc {
    const d = new Disc();
    d.x = o.x ?? 0; d.y = o.y ?? 0; d.r = Math.max(1e-4, o.r ?? 0.5);
    d.mass = Math.max(1e-6, o.mass ?? 1); d.fixed = !!o.fixed; d.tag = o.tag ?? ''; d.data = o.data ?? null;
    d.vx = d.rx = o.vx ?? 0; d.vy = d.ry = o.vy ?? 0;
    d.moving = d.speed > 0;
    this.discs.push(d);
    return d;
  }

  addWall(x1: number, y1: number, x2: number, y2: number, o: WallOpts = {}): Wall {
    const w = new Wall();
    w.x1 = x1; w.y1 = y1; w.x2 = x2; w.y2 = y2;
    w.bounce = o.bounce ?? this.wallBounce; w.friction = o.friction ?? this.wallFriction;
    w.tag = o.tag ?? ''; w.data = o.data ?? null;
    this.walls.push(w);
    return w;
  }

  /** Walls along a list of points [[x, y], ...] (closed: back to the first). */
  addPolyline(points: number[][], o: WallOpts & { closed?: boolean } = {}): Wall[] {
    const out: Wall[] = [];
    const n = points.length;
    for (let i = 0; i + 1 < n || (o.closed && i < n && n > 2); i++) {
      const a = points[i], b = points[(i + 1) % n];
      out.push(this.addWall(a[0], a[1], b[0], b[1], o));
      if (i + 1 >= n) break;
    }
    return out;
  }

  /** The four sides of a box (centre, size, turned by angle degrees). */
  addBox(cx: number, cy: number, w: number, h: number, angle = 0, o: WallOpts = {}): Wall[] {
    return this.addPolyline(boxPoints(cx, cy, w, h, angle), { ...o, closed: true });
  }

  addPocket(x: number, y: number, r: number, o: PocketOpts = {}): Pocket {
    const p = new Pocket();
    p.x = x; p.y = y; p.r = r; p.capture = o.capture; p.pull = o.pull ?? 0; p.tag = o.tag ?? ''; p.data = o.data ?? null;
    this.pockets.push(p);
    return p;
  }

  /** A rectangle { x, y, w, h, angle } or a circle { x, y, r } that pushes (accel), slows (drag) or just reports enter/exit. */
  addZone(shape: ZoneShape, o: ZoneOpts = {}): Zone {
    const z = new Zone();
    z.x = shape.x; z.y = shape.y;
    if (shape.r !== undefined && shape.w === undefined) { z.round = true; z.r = shape.r; }
    else { z.w = shape.w ?? 1; z.h = shape.h ?? 1; z.angle = shape.angle ?? 0; }
    z.ax = o.accel?.[0] ?? 0; z.ay = o.accel?.[1] ?? 0; z.drag = o.drag ?? 0; z.tag = o.tag ?? ''; z.data = o.data ?? null;
    this.zones.push(z);
    return z;
  }

  remove(thing: Disc | Wall | Pocket | Zone): void {
    const drop = <T>(list: T[]) => { const i = list.indexOf(thing as unknown as T); if (i >= 0) list.splice(i, 1); };
    if (thing instanceof Disc) drop(this.discs);
    else if (thing instanceof Wall) drop(this.walls);
    else if (thing instanceof Pocket) drop(this.pockets);
    else drop(this.zones);
  }

  /** Moves a wall to new ends over the next step; discs in its way are pushed (windmill blades, sliding gates). */
  moveWall(w: Wall, x1: number, y1: number, x2: number, y2: number): void { w.target = [x1, y1, x2, y2]; }

  /** Puts a disc somewhere at rest (back on the table if it was sunk). */
  place(d: Disc, x: number, y: number): void {
    d.x = x; d.y = y; d.vx = d.vy = d.rx = d.ry = 0; d.side = 0; d.sunk = false; d.moving = false; d.zones = [];
  }

  /** The first disc overlapping a circle at (x, y) with radius r (ignoring `except`), or null. */
  overlaps(x: number, y: number, r: number, except?: Disc | null): Disc | null {
    for (const d of this.discs) if (d !== except && !d.sunk && Math.hypot(d.x - x, d.y - y) < d.r + r - 1e-9) return d;
    return null;
  }

  /** Strikes a disc like a cue: speed along (dirX, dirY); follow > 0 top spin, < 0 draw (back spin), side = english (-1..1). */
  strike(d: Disc, dirX: number, dirY: number, speed: number, spin: { follow?: number; side?: number } = {}): void {
    const l = Math.hypot(dirX, dirY) || 1, ux = dirX / l, uy = dirY / l;
    d.vx = ux * speed; d.vy = uy * speed;
    // A cue tip h above the centre gives ω r = 2.5 (h / r) v; the playable range is about half a radius.
    const f = Math.max(-1, Math.min(1, Number(spin.follow) || 0)) * 1.25;
    if (this.sliding > 0) { d.rx = d.vx * f; d.ry = d.vy * f; } else { d.rx = d.vx; d.ry = d.vy; }
    d.side = Math.max(-1, Math.min(1, Number(spin.side) || 0));
    d.moving = true;
  }

  /** True while any disc is moving or skidding. */
  moving(): boolean {
    for (const d of this.discs) if (!d.sunk && !d.fixed && (d.vx !== 0 || d.vy !== 0 || d.rx !== 0 || d.ry !== 0)) return true;
    return false;
  }

  // ---------- stepping ----------

  step(dt: number): DiscEvent[] {
    const events: DiscEvent[] = [];
    if (!(dt > 0)) return events;
    const n = Math.max(1, Math.ceil(dt / this.substep - 1e-9));
    const h = dt / n;
    const movers = this.walls.filter((w) => w.target);
    for (const w of movers) {
      w.from = [w.x1, w.y1, w.x2, w.y2];
      const t = w.target!;
      w.v = [(t[0] - w.x1) / dt, (t[1] - w.y1) / dt, (t[2] - w.x2) / dt, (t[3] - w.y2) / dt];
    }
    for (let i = 0; i < n; i++) {
      for (const w of movers) {
        const f = w.from!, t = w.target!, k = (i + 1) / n;
        w.x1 = f[0] + (t[0] - f[0]) * k; w.y1 = f[1] + (t[1] - f[1]) * k; w.x2 = f[2] + (t[2] - f[2]) * k; w.y2 = f[3] + (t[3] - f[3]) * k;
      }
      this.substepOnce(h, events);
    }
    for (const w of movers) { w.target = null; w.from = null; w.v = [0, 0, 0, 0]; }
    this.time += dt;
    return events;
  }

  /** Steps until nothing moves (or maxSeconds pass); returns every event. */
  settle(maxSeconds = 30, dt = 1 / 60): DiscEvent[] {
    const all: DiscEvent[] = [];
    for (let t = 0; t < maxSeconds && this.moving(); t += dt) for (const e of this.step(dt)) all.push(e);
    return all;
  }

  private substepOnce(h: number, events: DiscEvent[]): void {
    const live = this.discs.filter((d) => !d.sunk && !d.fixed);
    // ---- forces: gravity, zones, pocket pull, friction ----
    for (const d of live) {
      let ax = this.gravity[0], ay = this.gravity[1], extra = 0;
      const inside: number[] = [];
      for (const z of this.zones) {
        if (!z.contains(d.x, d.y)) continue;
        inside.push(z.id);
        ax += z.ax; ay += z.ay; extra += z.drag;
        if (!d.zones.includes(z.id)) events.push({ type: 'enter', disc: d, other: z, speed: d.speed, x: d.x, y: d.y });
      }
      for (const id of d.zones) if (!inside.includes(id)) { const z = this.zones.find((q) => q.id === id) ?? null; events.push({ type: 'exit', disc: d, other: z, speed: d.speed, x: d.x, y: d.y }); }
      d.zones = inside;
      for (const p of this.pockets) {
        if (!p.pull) continue;
        const dx = p.x - d.x, dy = p.y - d.y, dd = Math.hypot(dx, dy);
        if (dd < p.r + d.r * 0.5 && dd > 1e-6) { ax += dx / dd * p.pull; ay += dy / dd * p.pull; }
      }
      const pushed = ax !== 0 || ay !== 0;
      if (pushed) { d.vx += ax * h; d.vy += ay * h; d.rx += ax * h; d.ry += ay * h; }
      // Skidding: friction at the contact point slows the ball and turns its spin into roll.
      if (this.sliding > 0) {
        const ux = d.vx - d.rx, uy = d.vy - d.ry, u = Math.hypot(ux, uy);
        if (u > 1e-9) {
          const dv = this.sliding * h;
          if (u <= 3.5 * dv) {
            const fx = (5 * d.vx + 2 * d.rx) / 7, fy = (5 * d.vy + 2 * d.ry) / 7;
            d.vx = d.rx = fx; d.vy = d.ry = fy;
          } else {
            d.vx -= ux / u * dv; d.vy -= uy / u * dv;
            d.rx += ux / u * 2.5 * dv; d.ry += uy / u * 2.5 * dv;
          }
        }
      } else { d.rx = d.vx; d.ry = d.vy; }
      // Rolling resistance, drag and zone drag.
      const sp = d.speed;
      const rollingNow = d.slip < 1e-6;
      if (sp > 0) {
        const dec = (this.rolling + extra + this.drag * sp) * h;
        const limit = Math.hypot(ax, ay) * h;
        if (dec >= sp && (!pushed || limit <= dec)) {
          d.vx = d.vy = 0;
          if (rollingNow) d.rx = d.ry = 0;
        } else if (dec < sp) {
          const k = (sp - dec) / sp;
          d.vx *= k; d.vy *= k;
          if (rollingNow) { d.rx *= k; d.ry *= k; }
        }
      } else if (rollingNow) { d.rx = d.ry = 0; }
      // Pure spin with no speed (a ball drawn back to a stop) keeps working through the sliding step above.
      if (Math.abs(d.rx) + Math.abs(d.ry) < 1e-9 && sp < this.stopSpeed && !pushed) { d.vx = d.vy = d.rx = d.ry = 0; }
      d.side *= Math.max(0, 1 - 1.2 * h);
      if (Math.abs(d.side) < 1e-4) d.side = 0;
    }
    // ---- movement: advance to each contact in time order ----
    let remaining = h;
    const nrm = { nx: 0, ny: 0 };
    for (let guard = 0; guard < 80 && remaining > 1e-12; guard++) {
      let best = remaining;
      let hitA: Disc | null = null, hitB: Disc | null = null, hitW: Wall | null = null, hnx = 0, hny = 0;
      const all = this.discs;
      for (let i = 0; i < all.length; i++) {
        const a = all[i];
        if (a.sunk) continue;
        const aMoves = !a.fixed && (a.vx !== 0 || a.vy !== 0);
        for (let j = i + 1; j < all.length; j++) {
          const b = all[j];
          if (b.sunk) continue;
          const bMoves = !b.fixed && (b.vx !== 0 || b.vy !== 0);
          if (!aMoves && !bMoves) continue;
          const t = toiCircles(b.x - a.x, b.y - a.y, b.vx - a.vx, b.vy - a.vy, a.r + b.r);
          if (t < best) { best = t; hitA = a; hitB = b; hitW = null; }
        }
        if (!aMoves) continue;
        for (const w of this.walls) {
          // Against the wall's own motion (a moving blade): its mean velocity over the step.
          const t = toiSegment(a.x, a.y, a.vx - (w.v[0] + w.v[2]) / 2, a.vy - (w.v[1] + w.v[3]) / 2, a.r, w, nrm);
          if (t < best) { best = t; hitA = a; hitB = null; hitW = w; hnx = nrm.nx; hny = nrm.ny; }
        }
      }
      for (const d of live) { d.x += d.vx * best; d.y += d.vy * best; }
      remaining -= best;
      if (hitA && hitB) this.resolveDiscs(hitA, hitB, events);
      else if (hitA && hitW) this.resolveWall(hitA, hitW, hnx, hny, events);
      else break;
    }
    if (remaining > 1e-12) for (const d of live) { d.x += d.vx * remaining; d.y += d.vy * remaining; }
    // ---- overlaps left over (moving walls sweeping into a ball, resting contacts) ----
    for (const d of live) {
      for (const w of this.walls) {
        const c = closest(w, d.x, d.y);
        const dx = d.x - c.cx, dy = d.y - c.cy, dd = Math.hypot(dx, dy);
        if (dd >= d.r - 1e-9) continue;
        let nx: number, ny: number;
        if (dd > 1e-9) { nx = dx / dd; ny = dy / dd; } else { const ex = w.x2 - w.x1, ey = w.y2 - w.y1, l = Math.hypot(ex, ey) || 1; nx = -ey / l; ny = ex / l; }
        d.x = c.cx + nx * d.r; d.y = c.cy + ny * d.r;
        this.resolveWall(d, w, nx, ny, events, c.u);
      }
    }
    for (let i = 0; i < this.discs.length; i++) {
      const a = this.discs[i];
      if (a.sunk) continue;
      for (let j = i + 1; j < this.discs.length; j++) {
        const b = this.discs[j];
        if (b.sunk || (a.fixed && b.fixed)) continue;
        const dx = b.x - a.x, dy = b.y - a.y, dd = Math.hypot(dx, dy), R = a.r + b.r;
        if (dd >= R - 1e-9 || dd < 1e-12) continue;
        const over = R - dd, nx = dx / dd, ny = dy / dd;
        const ia = a.fixed ? 0 : 1 / a.mass, ib = b.fixed ? 0 : 1 / b.mass, s = ia + ib;
        if (s <= 0) continue;
        a.x -= nx * over * ia / s; a.y -= ny * over * ia / s;
        b.x += nx * over * ib / s; b.y += ny * over * ib / s;
      }
    }
    // ---- pockets and stops ----
    for (const d of live) {
      for (const p of this.pockets) {
        if (d.sunk) break;
        if (Math.hypot(d.x - p.x, d.y - p.y) > p.r) continue;
        if (p.capture !== undefined && d.speed > p.capture) continue;
        const sp = d.speed;
        d.sunk = true; d.vx = d.vy = d.rx = d.ry = 0; d.side = 0; d.moving = false;
        events.push({ type: 'pocket', disc: d, other: p, speed: sp, x: p.x, y: p.y });
      }
      if (d.sunk) continue;
      const now = d.vx !== 0 || d.vy !== 0 || d.rx !== 0 || d.ry !== 0;
      if (d.moving && !now) events.push({ type: 'stop', disc: d, other: null, speed: 0, x: d.x, y: d.y });
      d.moving = now;
    }
  }

  /**
   * The contacts a disc is closing on right now with discs it touches (or all but touches): a ball
   * just struck inside a pool rack pushes on all of them at once.
   */
  private starOf(d: Disc): Array<[Disc, Disc]> {
    const out: Array<[Disc, Disc]> = [];
    if (d.sunk) return out;
    for (const o of this.discs) {
      if (o === d || o.sunk) continue;
      const dx = o.x - d.x, dy = o.y - d.y, dist = Math.hypot(dx, dy) || 1;
      if (dist - d.r - o.r > 0.03 * (d.r + o.r)) continue;
      const vn = ((o.vx - d.vx) * dx + (o.vy - d.vy) * dy) / dist;
      if (vn < -1e-9) out.push([d, o]);
    }
    return out;
  }

  /**
   * Impulses on every contact of a cluster together, Poisson style: first the squeeze that stops every
   * contact closing (solved over all contacts at once), then each contact pushes back by the bounce
   * times its own squeeze, then nothing may close again. A hit on a rack spreads through it like a
   * real break instead of running down one line of balls.
   */
  private solveCluster(contacts: Array<[Disc, Disc]>, events: DiscEvent[]): void {
    const cs = contacts.map(([a, b]) => {
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
      const nx = dx / d, ny = dy / d;
      const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      const ia = a.fixed ? 0 : 1 / a.mass, ib = b.fixed ? 0 : 1 / b.mass;
      return { a, b, nx, ny, ia, ib, vn0: vn, P: 0, Q: 0 };
    });
    const apply = (c: typeof cs[number], dp: number) => {
      c.a.vx -= dp * c.ia * c.nx; c.a.vy -= dp * c.ia * c.ny;
      c.b.vx += dp * c.ib * c.nx; c.b.vy += dp * c.ib * c.ny;
    };
    const squeeze = (key: 'P' | 'Q') => {
      for (let it = 0; it < 60; it++) {
        let change = 0;
        for (const c of cs) {
          const s = c.ia + c.ib;
          if (s <= 0) continue;
          const vn = (c.b.vx - c.a.vx) * c.nx + (c.b.vy - c.a.vy) * c.ny;
          const np = Math.max(0, c[key] - vn / s);
          const dp = np - c[key];
          if (dp === 0) continue;
          c[key] = np; change = Math.max(change, Math.abs(dp));
          apply(c, dp);
        }
        if (change < 1e-10) break;
      }
    };
    squeeze('P');
    for (const c of cs) if (c.P > 0) apply(c, this.bounce * c.P);
    squeeze('Q');
    for (const c of cs) {
      const P = c.P * (1 + this.bounce) + c.Q;
      if (P <= 1e-12) continue;
      for (const d of [c.a, c.b]) { if (d.fixed) continue; d.moving = true; if (this.sliding <= 0) { d.rx = d.vx; d.ry = d.vy; } }
      events.push({ type: 'hit', disc: c.a, other: c.b, speed: Math.max(-c.vn0, P * Math.max(c.ia, c.ib) / 2), x: c.a.x + c.nx * c.a.r, y: c.a.y + c.ny * c.a.r });
    }
  }

  private resolveDiscs(a: Disc, b: Disc, events: DiscEvent[]): void {
    this.resolvePair(a, b, events);
    // A ball struck while it touches others (a rack, a frozen combination) passes the push on to all of
    // them together, so the break spreads through the rack instead of running down one line of balls.
    for (const d of [b, a]) { const star = this.starOf(d); if (star.length >= 2) this.solveCluster(star, events); }
  }

  private resolvePair(a: Disc, b: Disc, events: DiscEvent[]): void {
    const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1;
    const nx = dx / d, ny = dy / d;
    const vrel = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (vrel >= 0) return;
    const ia = a.fixed ? 0 : 1 / a.mass, ib = b.fixed ? 0 : 1 / b.mass;
    if (ia + ib <= 0) return;
    const j = -(1 + this.bounce) * vrel / (ia + ib);
    a.vx -= j * ia * nx; a.vy -= j * ia * ny;
    b.vx += j * ib * nx; b.vy += j * ib * ny;
    // Balls are smooth: the hit changes speed, not spin (so follow and draw act after the hit).
    if (this.sliding <= 0) { a.rx = a.vx; a.ry = a.vy; b.rx = b.vx; b.ry = b.vy; }
    if (!a.fixed) a.moving = true;
    if (!b.fixed) b.moving = true;
    events.push({ type: 'hit', disc: a, other: b, speed: -vrel, x: a.x + nx * a.r, y: a.y + ny * a.r });
  }

  private resolveWall(d: Disc, w: Wall, nx: number, ny: number, events: DiscEvent[], u?: number): void {
    const k = u ?? closest(w, d.x, d.y).u;
    const wvx = w.v[0] + (w.v[2] - w.v[0]) * k, wvy = w.v[1] + (w.v[3] - w.v[1]) * k;
    const rvx = d.vx - wvx, rvy = d.vy - wvy;
    const vn = rvx * nx + rvy * ny;
    if (vn >= 0) return;
    const tx = -ny, ty = nx;
    let vt = rvx * tx + rvy * ty;
    vt *= 1 - w.friction;
    // Side spin bends the rebound and is partly used up (side > 0: clockwise seen on the x/y plane,
    // "right english": the spinning ball grips the cushion and comes off to its right).
    vt -= d.side * 0.45 * -vn;
    d.side *= 0.55;
    const nvn = -w.bounce * vn;
    d.vx = wvx + nvn * nx + vt * tx; d.vy = wvy + nvn * ny + vt * ty;
    const rn = d.rx * nx + d.ry * ny;
    if (rn < 0) { d.rx -= (1 + w.bounce) * rn * nx; d.ry -= (1 + w.bounce) * rn * ny; }
    if (this.sliding <= 0) { d.rx = d.vx; d.ry = d.vy; }
    d.moving = true;
    events.push({ type: 'wall', disc: d, other: w, speed: -vn, x: d.x - nx * d.r, y: d.y - ny * d.r });
  }

  // ---------- looking ahead ----------

  /** Where a disc sent along (dirX, dirY) first touches something (the aim guide), up to maxDist. */
  cast(d: Disc, dirX: number, dirY: number, maxDist = 100): CastResult {
    const l = Math.hypot(dirX, dirY) || 1, ux = dirX / l, uy = dirY / l;
    let best = maxDist;
    let kind: CastResult['kind'] = null, other: Disc | Wall | Pocket | null = null, nx = 0, ny = 0;
    for (const o of this.discs) {
      if (o === d || o.sunk) continue;
      const t = toiCircles(o.x - d.x, o.y - d.y, -ux, -uy, o.r + d.r);
      if (t < best) { best = t; kind = 'disc'; other = o; }
    }
    const nrm = { nx: 0, ny: 0 };
    for (const w of this.walls) {
      const t = toiSegment(d.x, d.y, ux, uy, d.r, w, nrm);
      if (t < best) { best = t; kind = 'wall'; other = w; nx = nrm.nx; ny = nrm.ny; }
    }
    for (const p of this.pockets) {
      // The centre crossing into the pocket's circle.
      const px = d.x - p.x, py = d.y - p.y;
      const b = px * ux + py * uy, c = px * px + py * py - p.r * p.r;
      const disc = b * b - c;
      if (disc < 0) continue;
      const t = c <= 0 ? 0 : -b - Math.sqrt(disc);
      if (t >= 0 && t < best) { best = t; kind = 'pocket'; other = p; }
    }
    const x = d.x + ux * best, y = d.y + uy * best;
    const res: CastResult = { kind, x, y, dist: best, other, objDir: null, cueDir: null, bounceDir: null, normal: null };
    if (kind === 'disc' && other instanceof Disc) {
      const ox = other.x - x, oy = other.y - y, ol = Math.hypot(ox, oy) || 1;
      const ex = ox / ol, ey = oy / ol;
      res.objDir = [ex, ey];
      res.normal = [-ex, -ey];
      const along = ux * ex + uy * ey;
      const tx = ux - along * ex, ty = uy - along * ey, tl = Math.hypot(tx, ty);
      res.cueDir = tl > 1e-6 ? [tx / tl, ty / tl] : [0, 0];
    } else if (kind === 'wall') {
      const dn = ux * nx + uy * ny;
      res.bounceDir = [ux - 2 * dn * nx, uy - 2 * dn * ny];
      res.normal = [nx, ny];
    }
    return res;
  }

  /** A copy to try things on (discs keep their order and ids; data is shared). */
  clone(): DiscWorld {
    const w = new DiscWorld({ rolling: this.rolling, sliding: this.sliding, drag: this.drag, bounce: this.bounce, wallBounce: this.wallBounce, wallFriction: this.wallFriction, stopSpeed: this.stopSpeed, gravity: [...this.gravity] as [number, number], substep: this.substep });
    w.time = this.time;
    w.discs = this.discs.map((d) => Object.assign(new Disc(), d, { zones: [...d.zones] }));
    w.walls = this.walls.map((x) => Object.assign(new Wall(), x, { v: [...x.v], target: x.target ? [...x.target] : null, from: null }));
    w.pockets = this.pockets.map((x) => Object.assign(new Pocket(), x));
    w.zones = this.zones.map((x) => Object.assign(new Zone(), x));
    return w;
  }

  /** The disc with this id (in a clone: the copy of the original's disc). */
  find(id: number): Disc | null { return this.discs.find((d) => d.id === id) ?? null; }
}

/** Corners of a box turned by angle degrees (counter-clockwise). */
export function boxPoints(cx: number, cy: number, w: number, h: number, angle = 0): number[][] {
  const a = angle * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => [cx + x * c - y * s, cy + x * s + y * c]);
}

export function createDiscWorld(o: DiscWorldOptions = {}): DiscWorld { return new DiscWorld(o); }
