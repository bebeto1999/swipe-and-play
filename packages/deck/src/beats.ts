import type { Beat, BeatTap } from './schema';
import { BEAT_LANES_MAX, BEAT_MS_MAX, BEAT_TAPS, HOLD_MS_MAX } from './vocabulary';

/**
 * A recorded beat (v2.0 step 10, `e2five0`; step 17's reaction recorder feeds it): the taps a creator made on the preview
 * while the pack's loop played, in milliseconds from the card's start, become a deck `beats` entry. What the recorder
 * hands in is raw (`RecordedTap`: the time a tap landed, its lane, how long a press was held); what comes out obeys
 * `BeatSchema`: sorted, whole milliseconds, a tap too close to the one before dropped (a double bounce of the thumb), a
 * press shorter than `HOLD_MIN_MS` a plain tap, the lane and the hold clamped, at most `BEAT_TAPS.max` taps.
 *
 * With `grid` (a step of the loop: the packs' loops are 120 beats a minute, so 500 ms a beat, 250 an eighth) every tap
 * is snapped to the grid KEEPING the recording's own lag: a thumb lands a steady few tens of milliseconds after the
 * music (a tap counts when the finger lifts: the input rule), so the taps are snapped to the grid moved by the median
 * of their offsets, and a player whose thumb lags the same way meets the things where the creator did.
 */
export interface RecordedTap {
  /** Milliseconds from the card's start. */
  t: number;
  lane?: number;
  /** How long the finger stayed down, milliseconds. */
  hold?: number;
}

/** Two taps closer than this are one (a bounce of the thumb). */
export const TAP_GAP_MIN_MS = 60;
/** A press shorter than this is a tap, not a hold. */
export const HOLD_MIN_MS = 120;

export interface BeatOptions {
  /** Snap to this step (milliseconds), keeping the recording's median lag. */
  grid?: number;
}

/** The median offset of `times` from the nearest multiple of `grid`, in (-grid / 2, grid / 2]. */
export function gridLag(times: ReadonlyArray<number>, grid: number): number {
  if (!times.length || grid <= 0) return 0;
  const offsets = times.map((t) => {
    let o = t - Math.round(t / grid) * grid;
    if (o <= -grid / 2) o += grid;
    return o;
  });
  offsets.sort((a, b) => a - b);
  const mid = Math.floor(offsets.length / 2);
  return offsets.length % 2 ? (offsets[mid] ?? 0) : Math.round(((offsets[mid - 1] ?? 0) + (offsets[mid] ?? 0)) / 2);
}

/** The deck's beat from a recording (see the file's note). */
export function beatFromTaps(id: string, recorded: ReadonlyArray<RecordedTap | number>, options: BeatOptions = {}): Beat {
  const raw = recorded
    .map((r) => (typeof r === 'number' ? { t: r } : r))
    .filter((r) => Number.isFinite(r.t) && r.t >= 0)
    .sort((a, b) => a.t - b.t);
  const grid = options.grid && options.grid > 0 ? options.grid : 0;
  const lag = grid ? gridLag(raw.map((r) => r.t), grid) : 0;
  const taps: BeatTap[] = [];
  let last = Number.NEGATIVE_INFINITY;
  for (const r of raw) {
    const t = Math.round(grid ? Math.max(0, Math.round((r.t - lag) / grid) * grid + lag) : r.t);
    if (t > BEAT_MS_MAX) break;
    if (t - last < (grid ? 1 : TAP_GAP_MIN_MS) || (taps.length && t <= last)) continue;
    const tap: BeatTap = { t };
    const lane = r.lane === undefined ? 0 : Math.max(0, Math.min(BEAT_LANES_MAX - 1, Math.round(r.lane)));
    if (lane > 0) tap.lane = lane;
    if (r.hold !== undefined && r.hold >= HOLD_MIN_MS) tap.hold = Math.min(HOLD_MS_MAX, Math.round(grid ? Math.max(grid, Math.round(r.hold / grid) * grid) : r.hold));
    taps.push(tap);
    last = t;
    if (taps.length >= BEAT_TAPS.max) break;
  }
  return { id, taps };
}
