import type { InputKind } from '@sap/templates';
import type { GameInput } from './template';

/**
 * Turns pointer and orientation events into the four inputs a game may use: tap, hold,
 * horizontal drag and tilt. A vertical movement is never claimed: the layer emits nothing for
 * it, never calls preventDefault, and sets `touch-action: pan-y` so the browser (and so the
 * feed) keeps the vertical gesture. This is the engine side of the no-vertical-swipe rule.
 */
export interface InputLayerOptions {
  element: HTMLElement;
  /** The kinds the manifest allows; anything else is not even listened for. */
  kinds: ReadonlyArray<InputKind>;
  onInput: (event: GameInput) => void;
  /** A press this long becomes a hold instead of a tap. */
  holdMs?: number;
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
}

const clamp = (value: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, value));

export type TiltPermission = 'granted' | 'denied' | 'unsupported';

interface OrientationEventWithPermission {
  requestPermission?: () => Promise<'granted' | 'denied'>;
}

/**
 * iOS 13+ delivers `deviceorientation` only after `DeviceOrientationEvent.requestPermission()`,
 * which must be called from inside a user gesture; the input layer calls this on the first press
 * on a tilt game. Browsers without the function (Android, desktop) report `unsupported` and tilt
 * simply works or does not exist there. Never throws.
 */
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

/** Attaches the layer; the returned function detaches it. */
export function attachInput(options: InputLayerOptions): () => void {
  const { element, onInput } = options;
  const kinds = new Set(options.kinds);
  const holdMs = options.holdMs ?? 350;
  const dragPx = options.dragPx ?? 12;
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
      const p: Press = { pointerId: event.pointerId, x0: x, y0: y, t0: event.timeStamp, lastX: x, drag: false, hold: false, released: false, timer: null };
      press = p;
      if (kinds.has('hold')) {
        p.timer = setTimeout(() => {
          p.timer = null;
          if (p.drag || p.released) return;
          p.hold = true;
          onInput({ kind: 'hold', phase: 'start', x, y, ms: 0 });
        }, holdMs);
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
      if (p.hold) return;
      const dx = x - p.x0;
      const dy = y - p.y0;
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
      else if (p.hold) onInput({ kind: 'hold', phase: 'end', x, y, ms });
      else if (event.type === 'pointerup' && kinds.has('tap') && ms < holdMs) onInput({ kind: 'tap', x, y });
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
      else if (p.hold) onInput({ kind: 'hold', phase: 'end', x, y, ms: event.timeStamp - p.t0 });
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
    // The one-tap permission prompt iOS needs, asked from the first press on the game itself
    // (a gesture inside the game page, where the sensor is used); a no-op elsewhere.
    const ask = () => void requestTiltPermission(options.permissionScope);
    element.addEventListener('pointerdown', ask, { once: true, passive: true });
    detach.push(() => element.removeEventListener('pointerdown', ask));
  }

  return () => {
    for (const fn of detach) fn();
    detach.length = 0;
  };
}
