/**
 * The run's one random stream (v2.0 step 4): mulberry32, the same algorithm as `@sap/deck` `rng` (and
 * `@sap/templates`), with its state readable so a replay can hash it and a snapshot can carry it. Advanced
 * only by the simulation (spawners, `wanders`, `chaos`, the Ask card's answer order), never by the display.
 */
export class Random {
  private a: number;

  constructor(seed: number) {
    this.a = seed >>> 0;
  }

  /** The stream's state: part of the state hash. */
  get state(): number {
    return this.a;
  }

  /** A number in [0, 1). */
  next(): number {
    this.a = (this.a + 0x6d2b79f5) >>> 0;
    let t = this.a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** An integer in [lo, hi]. */
  int(lo: number, hi: number): number {
    return lo + Math.floor(this.next() * (hi - lo + 1));
  }

  /** A number in [lo, hi). */
  range(lo: number, hi: number): number {
    return lo + this.next() * (hi - lo);
  }

  /** One of a list (the list must not be empty). */
  pick<T>(list: ReadonlyArray<T>): T {
    const item = list[Math.floor(this.next() * list.length)];
    if (item === undefined) throw new Error('pick() needs a non-empty list');
    return item;
  }
}

/** FNV-1a over a string, as a 32-bit number (the state hash and the daily seed). */
export function fnv(text: string, seed = 0x811c9dc5): number {
  let h = seed >>> 0;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

export const hex = (n: number): string => (n >>> 0).toString(16).padStart(8, '0');

/** The UTC day as `YYYY-MM-DD`, from a date (the player passes `new Date()` ONCE at load; the simulation never reads a clock). */
export function utcDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * The seed a deck runs with: its `seed` (0 when absent), or, when `daily`, the UTC day hashed with the deck's
 * id (so every player of that deck shares one world for the day and two daily decks differ).
 */
export function seedOf(deck: { id: string; seed?: number; daily?: boolean }, day?: string): number {
  if (deck.daily && day) return fnv(`${deck.id}:${day}`);
  return (deck.seed ?? 0) >>> 0;
}
