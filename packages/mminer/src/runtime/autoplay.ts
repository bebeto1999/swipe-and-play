/**
 * The stand-in player of a feed preview for a game without a demo of its own: now and then a tap,
 * sometimes a short sideways drag, through the same input path as a real finger. Never vertical (that
 * is the feed's gesture) and seeded, so the same preview plays the same way on a fixed clock.
 */
import type { InputManager } from './input';

/** The finger id the stand-in player uses (real pointers are small numbers). */
export const AUTOPLAY_FINGER = 9001;

interface Gesture { kind: 'tap' | 'drag'; t: number; dur: number; x0: number; x1: number; y: number }

export class Autoplayer {
  private wait = 0.35;
  private g: Gesture | null = null;
  private seed: number;

  constructor(private input: Pick<InputManager, 'simulate' | 'size'>, seed = 7) { this.seed = seed >>> 0 || 7; }

  private rand(): number {
    // mulberry32
    this.seed = (this.seed + 0x6D2B79F5) >>> 0;
    let t = this.seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  step(dt: number) {
    const { width: w, height: h } = this.input.size();
    if (this.g) {
      const g = this.g;
      g.t += dt;
      if (g.kind === 'drag') {
        const k = Math.min(1, g.t / g.dur);
        this.input.simulate('move', AUTOPLAY_FINGER, g.x0 + (g.x1 - g.x0) * k, g.y);
      }
      if (g.t >= g.dur) {
        this.input.simulate('up', AUTOPLAY_FINGER, g.kind === 'drag' ? g.x1 : g.x0, g.y);
        this.g = null;
        this.wait = 0.25 + this.rand() * 0.55;
      }
      return;
    }
    this.wait -= dt;
    if (this.wait > 0) return;
    const x0 = w * (0.18 + this.rand() * 0.64);
    const y = h * (0.38 + this.rand() * 0.44);
    if (this.rand() < 0.75) {
      this.g = { kind: 'tap', t: 0, dur: 0.06, x0, x1: x0, y };
    } else {
      const reach = w * (0.18 + this.rand() * 0.22) * (this.rand() < 0.5 ? -1 : 1);
      const x1 = Math.max(w * 0.08, Math.min(w * 0.92, x0 + reach));
      this.g = { kind: 'drag', t: 0, dur: 0.25 + this.rand() * 0.25, x0, x1, y };
    }
    this.input.simulate('down', AUTOPLAY_FINGER, x0, y);
  }
}
