import { MANIFESTS, tapTiming, validateManifest } from '@sap/templates';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { attachInput } from './input';
import { FORBIDDEN_INPUTS, INPUT_KINDS, INPUT_RULE, isForbiddenInput, isInputKind } from './rules';
import type { GameInput } from './template';

function pointer(el: HTMLElement, type: string, x: number, y: number, timeStamp: number): void {
  const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y });
  Object.defineProperty(event, 'pointerId', { value: 1 });
  Object.defineProperty(event, 'isPrimary', { value: true });
  Object.defineProperty(event, 'timeStamp', { value: timeStamp });
  el.dispatchEvent(event);
}

describe('the engine input rule', () => {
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

  it('offers tap, hold, horizontal drag and tilt and forbids vertical swipe and drag', () => {
    expect(INPUT_KINDS).toEqual(['tap', 'hold', 'hdrag', 'tilt']);
    expect(FORBIDDEN_INPUTS).toEqual(['vswipe', 'vdrag']);
    expect(INPUT_RULE).toMatch(/never uses a vertical swipe or a vertical drag/);
    expect(INPUT_RULE).toMatch(/handle mode/);
  });

  it('is the list the manifests are checked against: no manifest can ask for a forbidden input', () => {
    for (const m of MANIFESTS) expect(m.inputs.every(isInputKind), m.id).toBe(true);
    for (const bad of FORBIDDEN_INPUTS) {
      const v = validateManifest({ ...tapTiming, inputs: [bad] });
      expect(v.ok, bad).toBe(false);
      if (!v.ok) expect(v.issues[0]).toMatchObject({ path: 'inputs[0]', message: expect.stringMatching(/feed/) });
    }
  });

  it('is what the input layer enforces: every emitted kind is allowed, a vertical movement emits nothing', () => {
    const source = new EventTarget();
    detach = attachInput({ element: el, kinds: INPUT_KINDS, onInput: (e) => seen.push(e), orientationSource: source, holdMs: 300 });
    pointer(el, 'pointerdown', 10, 10, 0);
    pointer(el, 'pointerup', 10, 10, 50);
    pointer(el, 'pointerdown', 10, 10, 100);
    vi.advanceTimersByTime(320);
    pointer(el, 'pointerup', 10, 10, 500);
    pointer(el, 'pointerdown', 10, 10, 600);
    pointer(el, 'pointermove', 40, 12, 620);
    pointer(el, 'pointerup', 80, 12, 640);
    source.dispatchEvent(Object.assign(new Event('deviceorientation'), { gamma: 10, beta: 0 }));
    const kinds = new Set(seen.map((e) => e.kind));
    expect([...kinds].sort()).toEqual([...INPUT_KINDS].sort());
    expect(seen.every((e) => isInputKind(e.kind) && !isForbiddenInput(e.kind))).toBe(true);

    seen = [];
    pointer(el, 'pointerdown', 10, 10, 1000);
    pointer(el, 'pointermove', 12, 40, 1020);
    pointer(el, 'pointermove', 60, 200, 1040);
    vi.advanceTimersByTime(1000);
    pointer(el, 'pointerup', 60, 200, 2100);
    expect(seen).toEqual([]);
  });
});
