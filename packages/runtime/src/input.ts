import type { InputKind } from '@sap/shared';

/**
 * The input layer (v2.0 step 4): a copy of `@sap/engine` `input.ts` as it stood at commit 0e593e4, with
 * `GameInput` named `PointerInput` here. Copied, not imported: the dependency direction is runtime → deck →
 * shared, never engine (HANDOFF.md "Stack and conventions"), and the v1 engine stays byte for byte as it was
 * until step 13 retires it. The rule is the same (`docs/input-rule.md`): pointer and orientation events
 * become tap, hold, horizontal drag and tilt; a vertical movement is never claimed: the layer emits nothing
 * for it, never calls preventDefault, and sets `touch-action: pan-y pinch-zoom` so the browser (and so the
 * feed) keeps the vertical gesture. Coordinates are CSS pixels inside the element; the player converts them
 * to world units.
 */
export type PointerInput =
  | { kind: 'tap'; x: number; y: number }
  | { kind: 'hold'; phase: 'start' | 'end'; x: number; y: number; ms: number }
  | { kind: 'hdrag'; phase: 'start' | 'move' | 'end'; x: number; y: number; dx: number; total: number }
  | { kind: 'tilt'; x: number; y: number };

export interface InputLayerOptions {
  element: HTMLElement;
  /** The kinds the deck's Control trays name; anything else is not even listened for. */
  kinds: ReadonlyArray<InputKind>;
  onInput: (event: PointerInput) => void;
  /** A press this long becomes a hold instead of a tap (v2.0 step 10c: or asked on each press). */
  holdMs?: number | (() => number);
  /** Movement this far decides between a horizontal drag and a vertical gesture. */
  dragPx?: number;
  /** Where `deviceorientation` arrives; `window` by default. */
  orientationSource?: EventTarget;
  /** Where `DeviceOrientationEvent.requestPermission` is looked up; `globalThis` by default (tests). */
  permissionScope?: unknown;
}

interface Press {
  pointerId: number;
  x0: number;
  y0: number;
  t0: number;
  lastX: number;
  drag: boolean;
  hold: boolean;
  /** The browser owns this gesture (a vertical movement): emit nothing more for it. */
  released: boolean;
  timer: ReturnType<typeof setTimeout> | null;
  /** v2.0 step 10c: this press's hold time (asked when it went down). */
  holdMs: number;
}

const clamp = (value: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, value));

export type TiltPermission = 'granted' | 'denied' | 'unsupported';

interface OrientationEventWithPermission {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

/** iOS 13+ delivers `deviceorientation` only after a permission asked from inside a user gesture. Never throws. */
export function requestTiltPermission(scope: unknown = globalThis): Promise<TiltPermission> {
  const ctor = (scope as { DeviceOrientationEvent?: OrientationEventWithPermission }).DeviceOrientationEvent;
  if (typeof ctor?.requestPermission !== 'function') return Promise.resolve('unsupported');
  try {
    return ctor.requestPermission().then(
      (answer) => (answer === 'granted' ? 'granted' : 'denied'),
      () => 'denied' as const,
    );
  } catch {
    return Promise.resolve('denied');
  }
}

/** The hold time and the drag threshold, as the v1 engine's. */
export const HOLD_MS = 350;
export const DRAG_PX = 12;

/** Attaches the layer; the returned function detaches it. */
export function attachInput(options: InputLayerOptions): () => void {
  const { element, onInput } = options;
  const kinds = new Set(options.kinds);
  // v2.0 step 10c: the hold time may be asked per press (a pedal card of the deck starts its hold sooner than an overlay card).
  const holdMsNow = (): number => (typeof options.holdMs === 'function' ? options.holdMs() : (options.holdMs ?? HOLD_MS));
  const dragPx = options.dragPx ?? DRAG_PX;
  const wantsPointer = kinds.has('tap') || kinds.has('hold') || kinds.has('hdrag');
  const detach: Array<() => void> = [];

  element.style.touchAction = 'pan-y pinch-zoom';
  element.style.userSelect = 'none';

  if (wantsPointer) {
    let press: Press | null = null;
    const local = (event: PointerEvent) => {
      const rect = element.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };
    const clearTimer = (p: Press) => {
      if (p.timer !== null) clearTimeout(p.timer);
      p.timer = null;
    };

    const down = (event: PointerEvent) => {
      if (!event.isPrimary || press) return;
      const { x, y } = local(event);
      const p: Press = { pointerId: event.pointerId, x0: x, y0: y, t0: event.timeStamp, lastX: x, drag: false, hold: false, released: false, timer: null, holdMs: holdMsNow() };
      press = p;
      if (kinds.has('hold')) {
        p.timer = setTimeout(() => {
          p.timer = null;
          if (p.drag || p.released) return;
          p.hold = true;
          onInput({ kind: 'hold', phase: 'start', x, y, ms: 0 });
        }, p.holdMs);
      }
    };

    const move = (event: PointerEvent) => {
      const p = press;
      if (!p || event.pointerId !== p.pointerId || p.released) return;
      const { x, y } = local(event);
      if (p.drag) {
        onInput({ kind: 'hdrag', phase: 'move', x, y, dx: x - p.lastX, total: x - p.x0 });
        p.lastX = x;
        return;
      }
      const dx = x - p.x0;
      const dy = y - p.y0;
      if (p.hold) {
        // v2.0 step 10c: a hold that then slides sideways is also a horizontal drag (the hold goes on): the snake boosts
        // and steers with one finger. A vertical slide is still never claimed (the browser keeps it).
        if (kinds.has('hdrag') && Math.abs(dx) >= dragPx && Math.abs(dx) > Math.abs(dy)) {
          p.drag = true;
          p.lastX = x;
          onInput({ kind: 'hdrag', phase: 'start', x, y, dx: 0, total: dx });
        }
        return;
      }
      if (Math.abs(dy) >= dragPx && Math.abs(dy) >= Math.abs(dx)) {
        // Vertical: the browser's, and through it the feed's. Hands off.
        p.released = true;
        clearTimer(p);
        return;
      }
      if (Math.abs(dx) >= dragPx && kinds.has('hdrag')) {
        p.drag = true;
        clearTimer(p);
        p.lastX = x;
        onInput({ kind: 'hdrag', phase: 'start', x, y, dx: 0, total: dx });
      }
    };

    const up = (event: PointerEvent) => {
      const p = press;
      if (!p || event.pointerId !== p.pointerId) return;
      press = null;
      clearTimer(p);
      if (p.released) return;
      const { x, y } = local(event);
      const ms = event.timeStamp - p.t0;
      if (p.drag) onInput({ kind: 'hdrag', phase: 'end', x, y, dx: x - p.lastX, total: x - p.x0 });
      // (v2.0 step 10c: a hold that became a drag ends both.)
      if (p.hold) onInput({ kind: 'hold', phase: 'end', x, y, ms });
      if (!p.drag && !p.hold && event.type === 'pointerup' && kinds.has('tap') && ms < p.holdMs) onInput({ kind: 'tap', x, y });
    };

    const cancel = (event: PointerEvent) => {
      // The browser took the gesture (a scroll started): finish a drag or hold, never a tap.
      const p = press;
      if (!p || event.pointerId !== p.pointerId) return;
      press = null;
      clearTimer(p);
      if (p.released) return;
      const { x, y } = local(event);
      if (p.drag) onInput({ kind: 'hdrag', phase: 'end', x, y, dx: 0, total: x - p.x0 });
      if (p.hold) onInput({ kind: 'hold', phase: 'end', x, y, ms: event.timeStamp - p.t0 });
    };

    const passive = { passive: true } as const;
    element.addEventListener('pointerdown', down, passive);
    element.addEventListener('pointermove', move, passive);
    element.addEventListener('pointerup', up, passive);
    element.addEventListener('pointercancel', cancel, passive);
    detach.push(() => {
      element.removeEventListener('pointerdown', down);
      element.removeEventListener('pointermove', move);
      element.removeEventListener('pointerup', up);
      element.removeEventListener('pointercancel', cancel);
      if (press) clearTimer(press);
      press = null;
    });
  }

  if (kinds.has('tilt')) {
    const source = options.orientationSource ?? window;
    const tilt = (event: Event) => {
      const { gamma, beta } = event as DeviceOrientationEvent;
      if (gamma === null || beta === null || gamma === undefined || beta === undefined) return;
      onInput({ kind: 'tilt', x: clamp(gamma / 45, -1, 1), y: clamp(beta / 45, -1, 1) });
    };
    source.addEventListener('deviceorientation', tilt);
    detach.push(() => source.removeEventListener('deviceorientation', tilt));
    const ask = () => void requestTiltPermission(options.permissionScope);
    element.addEventListener('pointerdown', ask, { once: true, passive: true });
    detach.push(() => element.removeEventListener('pointerdown', ask));
  }

  return () => {
    for (const fn of detach) fn();
    detach.length = 0;
  };
}
