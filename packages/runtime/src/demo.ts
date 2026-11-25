import { Random } from './random';
import { BEAT_LEAD_SECONDS, type Sim } from './sim';
import type { SimInput } from './types';
import { STEER_PX } from './stickers';
import { WORLD } from './words';

/**
 * The preview's thumb (v2.0 step 4): a preview plays itself, as every v1 template did with its demo player,
 * so a feed card shows the game without a finger. Deterministic: its decisions read the simulation's state
 * and its own stream (seeded from the run's seed, apart from the run's), and every input it queues goes
 * through the same log a finger's would, so a preview replays like a play. Simple on purpose: it taps when
 * something is ahead, pulls and lets go, taps the beat, answers mostly right, picks the first choice.
 */
export class Demo {
  private readonly rng: Random;
  private drag: { t: number; from: number } | null = null;
  private holdUntil = -1;
  /** v2.0 step 10b: the pedal its thumb holds on a car (1 the gas, -1 the brake, 0 none). */
  private pedal: -1 | 0 | 1 = 0;
  /** v2.0 step 10c: its finger is down steering a snake. */
  private steering = false;
  /** v2.0 step 19: its finger is down shining the beam. */
  private shining = false;

  constructor(seed: number) {
    this.rng = new Random((seed ^ 0x9e3779b9) >>> 0);
  }

  /** Queues this tick's inputs for `sim`. */
  tick(sim: Sim, tick: number, queue: (input: SimInput) => void): void {
    const s = sim.inspect();
    const kind = String(s.cardKind);
    const hero = sim.hero();
    const x = hero ? hero.x - sim.snapshot().camera.x : WORLD.w / 2;
    const y = hero ? hero.y : WORLD.h / 2;
    switch (kind) {
      case 'run': {
        if (!hero) return;
        // v2.0 step 10b: a car holds the gas (the right half), lets go in the air when it noses down, brakes when it tips too far.
        if (sim.deck.things.find((t) => t.id === hero.thing)?.control?.some((c) => c.does === 'drive')) {
          if (Boolean(s.waiting)) {
            queue({ kind: 'hold', phase: 'start', x: WORLD.w * 0.75, y: WORLD.h * 0.7, ms: 0 });
            this.pedal = 1;
            return;
          }
          const angle = Number(s.carAngle);
          const want: -1 | 0 | 1 = angle > 0.6 ? -1 : angle < -0.7 ? 1 : Number(s.wheelsDown) > 0 || angle < 0.15 ? 1 : 0;
          if (want !== this.pedal) {
            if (this.pedal !== 0) queue({ kind: 'hold', phase: 'end', x: WORLD.w * (this.pedal === 1 ? 0.75 : 0.25), y: WORLD.h * 0.7, ms: 400 });
            if (want !== 0) queue({ kind: 'hold', phase: 'start', x: WORLD.w * (want === 1 ? 0.75 : 0.25), y: WORLD.h * 0.7, ms: 0 });
            this.pedal = want;
          }
          return;
        }
        // v2.0 step 19: a hero that shines: the beam held ahead of and below it while it comes down (where it lands), lifted
        // once it has hopped off again (the battery lasts).
        if (sim.deck.things.find((t) => t.id === hero.thing)?.control?.some((c) => c.does === 'shine')) {
          const spot = { x: x + 70, y: Math.min(WORLD.h - 20, y + 130) };
          if (Boolean(s.waiting)) {
            queue({ kind: 'tap', ...spot });
            return;
          }
          if (!this.shining && hero.vy > -230) {
            queue({ kind: 'hold', phase: 'start', ...spot, ms: 0 });
            this.shining = true;
          } else if (this.shining && hero.vy < -320) {
            queue({ kind: 'hold', phase: 'end', ...spot, ms: 300 });
            this.shining = false;
          }
          return;
        }
        // v2.0 step 10: a flier flaps when it sinks below the next gap's middle (the gate ahead), else mid-screen.
        if (sim.deck.things.find((t) => t.id === hero.thing)?.control?.some((c) => c.does === 'flap')) {
          const gate = sim.bodies.filter((b) => !b.removed && b.kind === 'ghost' && b.x > hero.x - 20).sort((a, b) => a.x - b.x)[0];
          const aim = (gate ? gate.y : WORLD.h * 0.45) + 14;
          if (Boolean(s.waiting) || (hero.y > aim && hero.vy > -60)) queue({ kind: 'tap', x, y });
          return;
        }
        const ahead = sim.bodies.some((b) => !b.removed && !b.hero && b.kind !== 'ghost' && b.thing !== hero.thing && b.x > hero.x && b.x - hero.x < 150 && Math.abs(b.y - hero.y) < 90 && b.h < 100);
        if (hero.grounded && (ahead || tick % 90 === 30)) queue({ kind: 'tap', x, y });
        if (!hero.grounded && hero.vy > 0 && tick % 40 === 0 && this.rng.next() < 0.5) {
          queue({ kind: 'hold', phase: 'start', x, y, ms: 0 });
          this.holdUntil = tick + 20;
        }
        if (this.holdUntil === tick) queue({ kind: 'hold', phase: 'end', x, y, ms: 350 });
        return;
      }
      case 'aim': {
        if (Boolean(s.inFlight) || !hero) return;
        if (!this.drag && tick % 150 === 20) this.drag = { t: tick, from: x };
        if (!this.drag) return;
        const k = tick - this.drag.t;
        // The finger goes back (left) and down, so the ball lobs forward and up.
        const pullX = -70 - this.rng.int(0, 30);
        const pullY = 40;
        if (k === 0) queue({ kind: 'hdrag', phase: 'start', x, y, dx: 0, total: 0 });
        else if (k < 20) queue({ kind: 'hdrag', phase: 'move', x: x + (pullX * k) / 20, y: y + (pullY * k) / 20, dx: pullX / 20, total: (pullX * k) / 20 });
        else {
          queue({ kind: 'hdrag', phase: 'end', x: x + pullX, y: y + pullY, dx: 0, total: pullX });
          this.drag = null;
        }
        return;
      }
      case 'arena': {
        if (!hero) return;
        // v2.0 step 10c: a snake is steered as a forager steers (toward berries, away from bodies and the edge), one drag held.
        if (hero.kind === 'slithers') {
          const y0 = hero.y - sim.snapshot().camera.y;
          if (!this.steering) {
            queue({ kind: 'hdrag', phase: 'start', x, y: y0, dx: 0, total: 0 });
            this.steering = true;
          } else if (tick % 6 === 0) {
            const total = sim.forageSteer(hero) * STEER_PX;
            queue({ kind: 'hdrag', phase: 'move', x: x + total, y: y0, dx: 0, total });
          }
          return;
        }
        if (tick % 45 === 1) {
          const target = this.rng.range(40, WORLD.w - 40);
          const total = Math.max(-80, Math.min(80, target - x));
          queue({ kind: 'hdrag', phase: 'start', x, y, dx: 0, total: 0 });
          queue({ kind: 'hdrag', phase: 'move', x: x + total, y, dx: total, total });
          if (hero.grounded) queue({ kind: 'tap', x, y });
        }
        if (tick % 45 === 30) queue({ kind: 'hdrag', phase: 'end', x, y, dx: 0, total: 0 });
        return;
      }
      case 'beat': {
        const snap = sim.snapshot();
        const note = snap.beat?.notes.find((n) => n.state === 'coming' && Math.abs(n.t - snap.card.time) < 0.012);
        if (note && this.rng.next() < 0.85) {
          const lanes = snap.beat?.lanes ?? 1;
          const lx = (note.lane + 0.5) * (WORLD.w / lanes);
          queue(note.hold > 0 ? { kind: 'hold', phase: 'start', x: lx, y: 500, ms: 0 } : { kind: 'tap', x: lx, y: 500 });
        }
        void BEAT_LEAD_SECONDS;
        return;
      }
      case 'ask': {
        const snap = sim.snapshot();
        const ask = snap.ask;
        if (!ask || tick % 80 !== 40) return;
        const right = ask.answers.findIndex((a) => a.state === 'right');
        const card = sim.deck.cards[snap.card.index];
        const answer = card?.kind === 'ask' ? card.questions[ask.index]?.right ?? 0 : 0;
        const pickIndex = right >= 0 ? right : this.rng.next() < 0.75 ? answer : this.rng.int(0, ask.answers.length - 1);
        const box = ask.answers[pickIndex]?.box;
        if (!box) return;
        if (card?.kind === 'ask' && (card.style ?? 'tap') === 'jump' && hero) {
          // Steer under the platform and jump onto it.
          const total = Math.max(-80, Math.min(80, box.x + box.w / 2 - hero.x));
          queue({ kind: 'hdrag', phase: 'start', x, y, dx: 0, total: 0 });
          queue({ kind: 'hdrag', phase: 'move', x: x + total, y, dx: total, total });
          queue({ kind: 'tap', x, y });
          this.holdUntil = tick + 25;
          return;
        }
        queue({ kind: 'tap', x: box.x + box.w / 2, y: box.y + box.h / 2 });
        return;
      }
      case 'tell': {
        const snap = sim.snapshot();
        const choice = snap.tell?.choices[0]?.box;
        if (tick % 120 === 60) queue(choice ? { kind: 'tap', x: choice.x + choice.w / 2, y: choice.y + choice.h / 2 } : { kind: 'tap', x: WORLD.w / 2, y: WORLD.h / 2 });
        return;
      }
      case 'dress': {
        const snap = sim.snapshot();
        // v2.0 step 10b: a card with rows: the second look of the first row, then the confirm pill.
        if (snap.dress?.rows && snap.dress.confirm) {
          const chip = snap.dress.options[1];
          const box = snap.dress.rows[0]?.picked === 0 && chip ? chip.box : snap.dress.confirm.box;
          if (tick % 90 === 45) queue({ kind: 'tap', x: box.x + box.w / 2, y: box.y + box.h / 2 });
          return;
        }
        const option = snap.dress?.options[1] ?? snap.dress?.options[0];
        if (option && tick % 90 === 45) queue({ kind: 'tap', x: option.box.x + option.box.w / 2, y: option.box.y + option.box.h / 2 });
        return;
      }
      default:
        return;
    }
  }
}
