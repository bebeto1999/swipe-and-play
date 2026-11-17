import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { attachInput, requestTiltPermission } from './input';
import type { GameInput } from './template';

/** Fires a pointer event on `el` and reports whether anything called preventDefault. */
function pointer(el: HTMLElement, type: string, x: number, y: number, timeStamp: number, pointerId = 1): boolean {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y }) as MouseEvent & { pointerId?: number; isPrimary?: boolean };
  Object.defineProperty(event, 'pointerId', { value: pointerId });
  Object.defineProperty(event, 'isPrimary', { value: true });
  Object.defineProperty(event, 'timeStamp', { value: timeStamp });
  el.dispatchEvent(event);
  return event.defaultPrevented;
}

describe('attachInput', () => {
  let el: HTMLElement;
  let seen: GameInput[];
  let detach: () => void;

  beforeEach(() => {
    vi.useFakeTimers();
    el = document.createElement('div');
    document.body.appendChild(el);
    seen = [];
  });
  afterEach(() => {
    detach?.();
    el.remove();
    vi.useRealTimers();
  });

  it('asks the browser to keep vertical pans', () => {
    detach = attachInput({ element: el, kinds: ['tap'], onInput: (e) => seen.push(e) });
    expect(el.style.touchAction).toBe('pan-y pinch-zoom');
  });

  it('turns a quick press into a tap', () => {
    detach = attachInput({ element: el, kinds: ['tap', 'hold', 'hdrag'], onInput: (e) => seen.push(e) });
    pointer(el, 'pointerdown', 50, 80, 1000);
    pointer(el, 'pointerup', 52, 81, 1120);
    expect(seen).toEqual([{ kind: 'tap', x: 52, y: 81 }]);
  });

  it('turns a long press into a hold with start and end', () => {
    detach = attachInput({ element: el, kinds: ['tap', 'hold'], onInput: (e) => seen.push(e), holdMs: 300 });
    pointer(el, 'pointerdown', 10, 10, 0);
    vi.advanceTimersByTime(320);
    expect(seen).toEqual([{ kind: 'hold', phase: 'start', x: 10, y: 10, ms: 0 }]);
    pointer(el, 'pointerup', 10, 10, 900);
    expect(seen[1]).toEqual({ kind: 'hold', phase: 'end', x: 10, y: 10, ms: 900 });
  });

  it('turns a sideways movement into a horizontal drag', () => {
    detach = attachInput({ element: el, kinds: ['tap', 'hdrag'], onInput: (e) => seen.push(e) });
    pointer(el, 'pointerdown', 100, 100, 0);
    pointer(el, 'pointermove', 104, 101, 20);
    expect(seen).toEqual([]);
    pointer(el, 'pointermove', 120, 102, 40);
    pointer(el, 'pointermove', 150, 103, 60);
    pointer(el, 'pointerup', 160, 103, 80);
    expect(seen.map((e) => e.kind)).toEqual(['hdrag', 'hdrag', 'hdrag']);
    expect(seen[0]).toMatchObject({ phase: 'start', total: 20 });
    expect(seen[1]).toMatchObject({ phase: 'move', dx: 30, total: 50 });
    expect(seen[2]).toMatchObject({ phase: 'end', dx: 10, total: 60 });
  });

  it('emits nothing for a vertical movement and never prevents the default', () => {
    detach = attachInput({ element: el, kinds: ['tap', 'hold', 'hdrag'], onInput: (e) => seen.push(e) });
    const prevented = [
      pointer(el, 'pointerdown', 100, 100, 0),
      pointer(el, 'pointermove', 102, 120, 20),
      pointer(el, 'pointermove', 104, 200, 40),
      pointer(el, 'pointermove', 140, 260, 60),
      pointer(el, 'pointerup', 140, 260, 80),
    ];
    vi.advanceTimersByTime(1000);
    expect(prevented).toEqual([false, false, false, false, false]);
    expect(seen).toEqual([]);
  });

  it('ends a drag but never taps when the browser cancels the pointer', () => {
    detach = attachInput({ element: el, kinds: ['tap', 'hdrag'], onInput: (e) => seen.push(e) });
    pointer(el, 'pointerdown', 0, 0, 0);
    pointer(el, 'pointercancel', 0, 0, 50);
    expect(seen).toEqual([]);
    pointer(el, 'pointerdown', 0, 0, 100);
    pointer(el, 'pointermove', 40, 0, 120);
    pointer(el, 'pointercancel', 40, 0, 140);
    expect(seen.map((e) => e.kind + ':' + (e as { phase?: string }).phase)).toEqual(['hdrag:start', 'hdrag:end']);
  });

  it('forwards tilt only when the manifest allows it', () => {
    const source = new EventTarget();
    const fire = () => source.dispatchEvent(Object.assign(new Event('deviceorientation'), { gamma: 22.5, beta: -90 }));
    detach = attachInput({ element: el, kinds: ['tap'], onInput: (e) => seen.push(e), orientationSource: source });
    fire();
    expect(seen).toEqual([]);
    detach();
    detach = attachInput({ element: el, kinds: ['tilt'], onInput: (e) => seen.push(e), orientationSource: source });
    fire();
    expect(seen).toEqual([{ kind: 'tilt', x: 0.5, y: -1 }]);
    pointer(el, 'pointerdown', 0, 0, 0);
    pointer(el, 'pointerup', 0, 0, 10);
    expect(seen).toHaveLength(1);
  });

  it('asks iOS for the orientation permission on the first press of a tilt game, once, and only there', async () => {
    const requestPermission = vi.fn(async () => 'granted' as const);
    const ios = { DeviceOrientationEvent: { requestPermission } };
    detach = attachInput({ element: el, kinds: ['tap'], onInput: (e) => seen.push(e), permissionScope: ios });
    pointer(el, 'pointerdown', 0, 0, 0);
    pointer(el, 'pointerup', 0, 0, 10);
    expect(requestPermission, 'a game without tilt never asks').not.toHaveBeenCalled();
    detach();
    seen.length = 0;
    detach = attachInput({ element: el, kinds: ['tilt', 'hdrag'], onInput: (e) => seen.push(e), permissionScope: ios });
    expect(requestPermission, 'not before a gesture').not.toHaveBeenCalled();
    pointer(el, 'pointerdown', 0, 0, 0);
    expect(requestPermission).toHaveBeenCalledTimes(1);
    pointer(el, 'pointerup', 0, 0, 10);
    pointer(el, 'pointerdown', 0, 0, 20);
    pointer(el, 'pointerup', 0, 0, 30);
    expect(requestPermission).toHaveBeenCalledTimes(1);
    expect(seen, 'the prompt is not an input').toEqual([]);
    await expect(requestTiltPermission(ios)).resolves.toBe('granted');
    await expect(requestTiltPermission({ DeviceOrientationEvent: { requestPermission: async () => 'denied' as const } })).resolves.toBe('denied');
    await expect(requestTiltPermission({ DeviceOrientationEvent: { requestPermission: () => Promise.reject(new Error('no gesture')) } })).resolves.toBe('denied');
    await expect(requestTiltPermission({ DeviceOrientationEvent: {} })).resolves.toBe('unsupported');
    await expect(requestTiltPermission({})).resolves.toBe('unsupported');
  });
});
