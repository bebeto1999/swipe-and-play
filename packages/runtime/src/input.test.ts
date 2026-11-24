// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { DRAG_PX, HOLD_MS, attachInput, requestTiltPermission, type PointerInput } from './input';

/** The copied input layer keeps the v1 engine's rule (`docs/input-rule.md`); the same proof as `@sap/engine` input.test.ts, in short. */
function layer(kinds: Parameters<typeof attachInput>[0]['kinds']) {
  const element = document.createElement('div');
  document.body.appendChild(element);
  element.getBoundingClientRect = () => ({ left: 10, top: 20, width: 360, height: 640, right: 370, bottom: 660, x: 10, y: 20, toJSON: () => ({}) });
  const seen: PointerInput[] = [];
  const detach = attachInput({ element, kinds, onInput: (e) => seen.push(e) });
  const fire = (type: string, x: number, y: number, t: number) => {
    const event = new PointerEvent(type, { pointerId: 1, isPrimary: true, clientX: x + 10, clientY: y + 20, cancelable: true });
    Object.defineProperty(event, 'timeStamp', { value: t });
    element.dispatchEvent(event);
    return event;
  };
  return { element, seen, fire, detach };
}

describe('the input layer (copied from @sap/engine, the same rule)', () => {
  it('sets touch-action to pan-y pinch-zoom and never prevents a default', () => {
    const { element, fire } = layer(['tap', 'hold', 'hdrag']);
    expect(element.style.touchAction).toBe('pan-y pinch-zoom');
    const down = fire('pointerdown', 100, 100, 0);
    const move = fire('pointermove', 100, 200, 50);
    const up = fire('pointerup', 100, 220, 80);
    expect(down.defaultPrevented || move.defaultPrevented || up.defaultPrevented).toBe(false);
  });
  it('a quick press is a tap; a long one a hold with a start and an end', () => {
    vi.useFakeTimers();
    const { seen, fire } = layer(['tap', 'hold']);
    fire('pointerdown', 50, 60, 0);
    fire('pointerup', 50, 60, 40);
    expect(seen).toEqual([{ kind: 'tap', x: 50, y: 60 }]);
    fire('pointerdown', 50, 60, 1000);
    vi.advanceTimersByTime(HOLD_MS + 1);
    fire('pointerup', 50, 60, 1600);
    expect(seen.slice(1)).toEqual([
      { kind: 'hold', phase: 'start', x: 50, y: 60, ms: 0 },
      { kind: 'hold', phase: 'end', x: 50, y: 60, ms: 600 },
    ]);
    vi.useRealTimers();
  });
  it('a sideways movement past the threshold is a drag; a vertical one is the browser’s and emits nothing', () => {
    const { seen, fire } = layer(['tap', 'hdrag']);
    fire('pointerdown', 100, 100, 0);
    fire('pointermove', 100 + DRAG_PX + 1, 102, 20);
    fire('pointermove', 140, 104, 40);
    fire('pointerup', 150, 104, 60);
    expect(seen.map((e) => `${e.kind}:${'phase' in e ? e.phase : ''}`)).toEqual(['hdrag:start', 'hdrag:move', 'hdrag:end']);
    expect((seen[2] as { total: number }).total).toBe(50);
    seen.length = 0;
    fire('pointerdown', 100, 100, 100);
    fire('pointermove', 102, 100 + DRAG_PX + 2, 120);
    fire('pointermove', 140, 200, 140);
    fire('pointerup', 150, 220, 160);
    expect(seen).toEqual([]);
  });
  it('listens only for the kinds it is given', () => {
    const { seen, fire, detach } = layer(['hold']);
    fire('pointerdown', 10, 10, 0);
    fire('pointerup', 10, 10, 30);
    expect(seen).toEqual([]);
    detach();
  });
  it('tilt asks the iOS permission once and reports unsupported elsewhere', async () => {
    expect(await requestTiltPermission({})).toBe('unsupported');
    const granted = await requestTiltPermission({ DeviceOrientationEvent: { requestPermission: () => Promise.resolve('granted') } });
    expect(granted).toBe('granted');
    const { seen, fire } = layer(['tilt']);
    fire('pointerdown', 1, 1, 0);
    window.dispatchEvent(Object.assign(new Event('deviceorientation'), { gamma: 22.5, beta: -90 }));
    expect(seen).toEqual([{ kind: 'tilt', x: 0.5, y: -1 }]);
  });
});
