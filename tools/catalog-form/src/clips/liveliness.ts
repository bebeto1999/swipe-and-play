/**
 * Picking the clip out of the take (step 22): pure functions over frame differences, so the choice is
 * unit-tested without a browser or an encoder.
 *
 * The recorder captures a take of the game's preview at a fixed frame rate (one frame per step of the
 * game's clock), turns each frame into a small grey picture and measures how much each frame differs
 * from the one before (`frameDifferences`: the mean absolute difference of the grey levels, 0 to 255).
 * A window's liveliness is the mean of those differences inside it, each capped at `LIVELINESS_CAP`
 * and scaled to 0..1: a still frame adds 0, a frame that moves a lot adds 1, and a single flash or cut
 * cannot outweigh steady motion. `bestWindow` slides a window of the clip's length over the take and
 * keeps the liveliest one that starts at or after the game's first drawn frame and overlaps no blocked
 * span (the title card the engine announces with `sap:event intro`); ties go to the earliest window.
 */

/** A run of frames by index, `from` included, `to` excluded. */
export interface Span {
  from: number;
  to: number;
}

export interface WindowChoice extends Span {
  /** The window's liveliness, 0..1. */
  liveliness: number;
}

/**
 * A frame whose grey levels move this much on average (out of 255, on the recorder's small grey
 * pictures) counts as fully lively. Measured on the catalog's takes: a flick game's rolling puck moves
 * 0.1 to 0.4, a tap-timing game's steady play about 0.7, a scrolling runner more, a miss's red flash
 * 45; at 2 a flash or a cut counts as one lively frame, no more, and a flick game's shot still tells
 * apart from its aim.
 */
export const LIVELINESS_CAP = 2;

/**
 * The difference of each frame from the one before: `frames` holds `count` grey pictures of
 * `frameSize` bytes back to back; the result has one number per frame, the first 0.
 */
export function frameDifferences(frames: Uint8Array, frameSize: number): number[] {
  if (frameSize <= 0) throw new RangeError('frameSize must be positive');
  const count = Math.floor(frames.length / frameSize);
  const diffs = count > 0 ? [0] : [];
  for (let f = 1; f < count; f += 1) {
    const a = (f - 1) * frameSize;
    const b = f * frameSize;
    let sum = 0;
    for (let i = 0; i < frameSize; i += 1) sum += Math.abs((frames[b + i] ?? 0) - (frames[a + i] ?? 0));
    diffs.push(sum / frameSize);
  }
  return diffs;
}

/** The liveliness of the frames `[from, to)`: the mean capped difference of each frame after the first from the one before. */
export function liveliness(diffs: ReadonlyArray<number>, span: Span, cap = LIVELINESS_CAP): number {
  const inside = span.to - span.from - 1;
  if (inside <= 0) return 0;
  let sum = 0;
  for (let i = span.from + 1; i < span.to; i += 1) sum += Math.min(diffs[i] ?? 0, cap) / cap;
  return sum / inside;
}

const overlaps = (a: Span, b: Span) => a.from < b.to && b.from < a.to;

export interface WindowOptions {
  /** The window's length in frames. */
  length: number;
  /** The first frame a window may start on: the game's first drawn frame (never menus or loading). */
  start: number;
  /** Spans no window may touch (the title card). */
  blocked?: ReadonlyArray<Span>;
  cap?: number;
}

/** The liveliest window of `length` frames, or null when none fits after `start` clear of every blocked span. */
export function bestWindow(diffs: ReadonlyArray<number>, options: WindowOptions): WindowChoice | null {
  const { length, blocked = [], cap = LIVELINESS_CAP } = options;
  const start = Math.max(0, Math.ceil(options.start));
  if (length < 2) throw new RangeError('a window is at least two frames');
  let best: WindowChoice | null = null;
  for (let from = start; from + length <= diffs.length; from += 1) {
    const span = { from, to: from + length };
    if (blocked.some((b) => overlaps(span, b))) continue;
    const score = liveliness(diffs, span, cap);
    if (!best || score > best.liveliness + 1e-12) best = { ...span, liveliness: score };
  }
  return best;
}

/**
 * The frames an announced title card covers: from the frame it was announced on (`at`) for `seconds`,
 * plus one frame of margin either side (an event is stamped on the step it arrived in, within a frame
 * of when it was drawn).
 */
export function introSpan(at: number, seconds: number, fps: number): Span {
  return { from: Math.max(0, at - 1), to: at + Math.ceil(seconds * fps) + 1 };
}
