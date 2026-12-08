/**
 * A pile of round things in a box: stable 2D circle physics for drop-and-merge games (fruit in a jar,
 * balls in a tube, coins in a pusher). The general physics (physics.ts) resolves each contact once
 * per frame, which is right for a few bodies but lets a tall stack of circles jitter and sink. This
 * solver is position based with sub-steps and several relaxation passes per sub-step, mass-weighted
 * corrections, friction, rolling (an angle you can draw with), sleeping and a speed cap, so dozens of
 * circles of very different sizes settle into a calm, stable heap and a new circle growing in the
 * middle of the heap pushes its neighbours aside gently instead of shooting them out.
 *
 * It is pure data (no entities): a script owns one, steps it every frame and copies the positions
 * onto its actors. Script API (game.circlePile(options)):
 *
 *   const pile = game.circlePile({ left: -3, right: 3, floor: -4, gravity: 22 })
 *   const b = pile.add(x, y, radius, { vx, vy, mass, data })   // b.x b.y b.r b.angle (degrees) b.data b.id
 *   pile.remove(b)
 *   const touches = pile.step(dt)       // pairs [a, b] touching after the step (each pair once)
 *   pile.touching(a, b), pile.bodies, pile.settled(speed), pile.top(except?) (highest top edge)
 *   b.r can be changed at any time (a circle that grows), b.x / b.y / b.vx / b.vy too.
 *
 * Units are metres and seconds, +y is up. The box is open at the top unless `ceiling` is given.
 */

export interface PileBody {
  id: number;
  x: number; y: number;
  vx: number; vy: number;
  r: number;
  mass: number;
  /** Rolling angle in degrees (counter-clockwise), for drawing. */
  angle: number;
  /** Degrees per second the circle is rolling at. */
  spin: number;
  /** Whatever the owner keeps with the body (its actor, its kind). */
  data: unknown;
  /** Resting: not moved by gravity until something touches it. */
  asleep: boolean;
  /** Seconds it has been almost still. */
  still: number;
  /** Touching something underneath (the floor or another circle) after the last step. */
  supported: boolean;
  /** Internal: where the solver left it (a change from outside wakes it). */
  _seen?: [number, number, number];
}

export interface PileOptions {
  left: number; right: number; floor: number;
  /** Optional lid (top wall). */
  ceiling?: number;
  /** m/s² downwards (default 20: snappier than real life, it reads better on a phone). */
  gravity?: number;
  /** Sub-steps per step (default 6) and relaxation passes per sub-step (default 4). */
  substeps?: number;
  iterations?: number;
  /** 0..1 how much sliding along a contact is kept per second (default 0.35 = quite grippy). */
  friction?: number;
  /** Fraction of the speed into a wall or the floor that bounces back (default 0.15). */
  bounce?: number;
  /** Speed cap in m/s (default 30). */
  maxSpeed?: number;
  /** The most speed (m/s) a body gains from being pushed out of an overlap (default 4). */
  pushSpeed?: number;
  /** Air drag per second (default 0.05). */
  drag?: number;
  /** A body slower than this for `sleepAfter` seconds sleeps (default 0.04 m/s and 0.6 s; 0 = never). */
  sleepSpeed?: number;
  sleepAfter?: number;
}

const SLOP = 0.0015;

export class CirclePile {
  bodies: PileBody[] = [];
  left: number; right: number; floor: number; ceiling: number | null;
  gravity: number; substeps: number; iterations: number; friction: number; bounce: number;
  maxSpeed: number; pushSpeed: number; drag: number; sleepSpeed: number; sleepAfter: number;
  private nextId = 1;
  private pairs = new Set<string>();

  constructor(o: PileOptions) {
    this.left = o.left; this.right = o.right; this.floor = o.floor; this.ceiling = o.ceiling ?? null;
    this.gravity = o.gravity ?? 20;
    this.substeps = Math.max(1, Math.round(o.substeps ?? 6));
    this.iterations = Math.max(1, Math.round(o.iterations ?? 4));
    this.friction = Math.max(0, Math.min(1, o.friction ?? 0.35));
    this.bounce = Math.max(0, Math.min(1, o.bounce ?? 0.15));
    this.maxSpeed = o.maxSpeed ?? 30;
    this.pushSpeed = o.pushSpeed ?? 4;
    this.drag = o.drag ?? 0.05;
    this.sleepSpeed = o.sleepSpeed ?? 0.04;
    this.sleepAfter = o.sleepAfter ?? 0.6;
  }

  add(x: number, y: number, r: number, o: { vx?: number; vy?: number; mass?: number; data?: unknown } = {}): PileBody {
    const b: PileBody = {
      id: this.nextId++, x, y, vx: o.vx ?? 0, vy: o.vy ?? 0, r: Math.max(0.01, r),
      mass: o.mass ?? Math.max(0.01, r * r), angle: 0, spin: 0, data: o.data ?? null, asleep: false, still: 0, supported: false,
    };
    this.bodies.push(b);
    return b;
  }

  remove(b: PileBody | null | undefined) {
    if (!b) return;
    const i = this.bodies.indexOf(b);
    if (i >= 0) this.bodies.splice(i, 1);
    for (const o of this.bodies) if (o.asleep && Math.hypot(o.x - b.x, o.y - b.y) < o.r + b.r + 0.05) this.wake(o);
  }

  clear() { this.bodies = []; this.pairs.clear(); }

  wake(b: PileBody) { b.asleep = false; b.still = 0; }

  /** Whether two bodies touched at the end of the last step. */
  touching(a: PileBody, b: PileBody): boolean { return this.pairs.has(a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`); }

  /** True when nothing moves faster than `speed` m/s. */
  settled(speed = 0.08): boolean { return this.bodies.every((b) => b.asleep || Math.hypot(b.vx, b.vy) < speed); }

  /** The highest top edge of the pile (floor when empty), leaving out one body (the one being dropped). */
  top(except?: PileBody | null): number {
    let t = this.floor;
    for (const b of this.bodies) if (b !== except && b.y + b.r > t) t = b.y + b.r;
    return t;
  }

  /**
   * Moves the pile on by dt seconds and returns the pairs touching at the end of it. Speeds come from
   * where the solver moved each body (position based), so stacks rest instead of buzzing.
   */
  step(dt: number): Array<[PileBody, PileBody]> {
    if (dt <= 0 || !this.bodies.length) { this.pairs.clear(); return []; }
    dt = Math.min(dt, 1 / 20);
    const h = dt / this.substeps, list = this.bodies, n = list.length;
    const px = new Float64Array(n), py = new Float64Array(n), s0 = new Float64Array(n);
    for (let i = 0; i < n; i++) s0[i] = Math.hypot(list[i].vx, list[i].vy) + this.gravity * dt + this.pushSpeed;
    // Anything moved or resized from outside since the last step wakes up (a merged circle growing).
    for (const b of list) {
      const w = b._seen;
      if (b.asleep && (!w || w[0] !== b.x || w[1] !== b.y || w[2] !== b.r)) this.wake(b);
    }
    const keep = Math.pow(this.friction, h);           // tangential speed kept per sub-step
    const dragK = Math.max(0, 1 - this.drag * h);
    for (let s = 0; s < this.substeps; s++) {
      for (let i = 0; i < n; i++) {
        const b = list[i];
        px[i] = b.x; py[i] = b.y;
        if (b.asleep) continue;
        b.vy -= this.gravity * h;
        b.vx *= dragK; b.vy *= dragK;
        b.x += b.vx * h; b.y += b.vy * h;
      }
      for (let it = 0; it < this.iterations; it++) {
        // Circle against circle: push apart along the line between centres, lighter one moves more.
        for (let i = 0; i < n; i++) {
          const a = list[i];
          for (let j = i + 1; j < n; j++) {
            const b = list[j];
            const dx = b.x - a.x, dy = b.y - a.y, rr = a.r + b.r;
            if (dx > rr || dx < -rr || dy > rr || dy < -rr) continue;
            const d2 = dx * dx + dy * dy;
            if (d2 >= rr * rr) continue;
            if (a.asleep && b.asleep) continue;
            const d = Math.sqrt(d2) || 1e-6;
            const nx = d2 > 1e-12 ? dx / d : 0, ny = d2 > 1e-12 ? dy / d : 1;
            const pen = rr - d - SLOP;
            if (pen <= 0) continue;
            // A sleeping body only wakes for a real push.
            if (a.asleep && pen > 0.01) this.wake(a);
            if (b.asleep && pen > 0.01) this.wake(b);
            const ia = a.asleep ? 0 : 1 / a.mass, ib = b.asleep ? 0 : 1 / b.mass, sum = ia + ib;
            if (sum <= 0) continue;
            const k = pen / sum;
            a.x -= nx * k * ia; a.y -= ny * k * ia;
            b.x += nx * k * ib; b.y += ny * k * ib;
          }
        }
        // Walls and floor.
        for (const b of list) {
          if (b.asleep) continue;
          if (b.x - b.r < this.left) b.x = this.left + b.r;
          if (b.x + b.r > this.right) b.x = this.right - b.r;
          if (b.y - b.r < this.floor) b.y = this.floor + b.r;
          if (this.ceiling !== null && b.y + b.r > this.ceiling) b.y = this.ceiling - b.r;
        }
      }
      // New speeds from the motion; then friction on contacts and a little bounce off the walls.
      for (let i = 0; i < n; i++) {
        const b = list[i];
        if (b.asleep) { b.vx = 0; b.vy = 0; continue; }
        const ovx = b.vx, ovy = b.vy;
        b.vx = (b.x - px[i]) / h; b.vy = (b.y - py[i]) / h;
        if (b.y - b.r <= this.floor + 1e-4) { b.vx *= keep; if (ovy < -2) b.vy = -ovy * this.bounce; }
        if (b.x - b.r <= this.left + 1e-4 || b.x + b.r >= this.right - 1e-4) { b.vy *= Math.sqrt(keep); if (Math.abs(ovx) > 2) b.vx = -ovx * this.bounce; }
        // Being pushed out of an overlap (a neighbour that grew) adds at most `pushSpeed` per step: no launches.
        const lim = s0[i];
        let sp = Math.hypot(b.vx, b.vy);
        if (sp > lim) { b.vx *= lim / sp; b.vy *= lim / sp; sp = lim; }
        if (sp > this.maxSpeed) { b.vx *= this.maxSpeed / sp; b.vy *= this.maxSpeed / sp; }
      }
      // Friction between circles: damp the sliding part of the relative speed.
      for (let i = 0; i < n; i++) {
        const a = list[i];
        for (let j = i + 1; j < n; j++) {
          const b = list[j];
          const dx = b.x - a.x, dy = b.y - a.y, rr = a.r + b.r + SLOP * 2;
          const d2 = dx * dx + dy * dy;
          if (d2 > rr * rr || d2 < 1e-12) continue;
          const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
          const rvx = b.vx - a.vx, rvy = b.vy - a.vy;
          const vt = -rvx * ny + rvy * nx;          // sliding speed along the tangent
          const ia = a.asleep ? 0 : 1 / a.mass, ib = b.asleep ? 0 : 1 / b.mass, sum = ia + ib;
          if (sum <= 0) continue;
          const dv = vt * (1 - keep) / sum;
          a.vx -= ny * dv * ia; a.vy += nx * dv * ia;
          b.vx += ny * dv * ib; b.vy -= nx * dv * ib;
        }
      }
    }
    // Contacts, support, rolling and sleep.
    this.pairs.clear();
    const out: Array<[PileBody, PileBody]> = [];
    for (const b of list) b.supported = b.y - b.r <= this.floor + 0.01;
    for (let i = 0; i < n; i++) {
      const a = list[i];
      for (let j = i + 1; j < n; j++) {
        const b = list[j];
        const dx = b.x - a.x, dy = b.y - a.y, rr = a.r + b.r + 0.02;
        if (dx * dx + dy * dy > rr * rr) continue;
        this.pairs.add(a.id < b.id ? `${a.id}:${b.id}` : `${b.id}:${a.id}`);
        out.push([a, b]);
        const d = Math.hypot(dx, dy) || 1;
        if (dy / d > 0.3) b.supported = true;
        if (-dy / d > 0.3) a.supported = true;
      }
    }
    for (const b of list) {
      // A sleeper whose support went away (a neighbour rolled off or merged) falls again.
      if (b.asleep && !b.supported) this.wake(b);
      if (b.asleep) continue;
      // A supported circle rolls with its sideways speed; in the air it keeps its spin.
      if (b.supported) b.spin = (-b.vx / b.r) * (180 / Math.PI);
      b.angle = (b.angle + b.spin * dt) % 360;
      if (this.sleepSpeed > 0 && b.supported && Math.hypot(b.vx, b.vy) < this.sleepSpeed) {
        b.still += dt;
        if (b.still >= this.sleepAfter) { b.asleep = true; b.vx = 0; b.vy = 0; b.spin = 0; }
      } else b.still = 0;
    }
    for (const b of list) b._seen = [b.x, b.y, b.r];
    return out;
  }
}
