import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GHOST_TAP_MS, catchGhostTaps } from './ghostTap';

// 2026-12-28: a tap never lands on what came up, or lay under it, in the same breath.

let off: () => void;
let clock = 1000;
const under = vi.fn();
const tap = (target: Element, at: { x?: number; y?: number; after?: number; detail?: number } = {}) => {
  clock += at.after ?? 90;
  const event = new MouseEvent('click', { bubbles: true, cancelable: true, detail: at.detail ?? 1, clientX: at.x ?? 195, clientY: at.y ?? 736 });
  Object.defineProperty(event, 'timeStamp', { value: clock });
  target.dispatchEvent(event);
  return event;
};
const el = (id: string) => document.getElementById(id)!;

beforeEach(() => {
  under.mockClear();
  document.body.innerHTML = '<button id="out">Sign out</button><div class="sheet" id="sheet"><section role="dialog"><button id="save"><span id="word">Save</span></button><button id="like">Like</button></section></div>';
  el('save').addEventListener('click', () => el('sheet').remove());
  el('out').addEventListener('click', under);
  off = catchGhostTaps();
});
afterEach(() => off());

describe('a double tap on a button that closes its sheet', () => {
  it('the second tap does nothing to what lies under it', () => {
    const out = el('out');
    tap(el('word'));
    const second = tap(out);
    expect(under).not.toHaveBeenCalled();
    expect(second.defaultPrevented, 'a link under it does not open either').toBe(true);
    // A third in the same breath neither; the next one of its own does.
    tap(out);
    expect(under).not.toHaveBeenCalled();
    tap(out, { after: GHOST_TAP_MS + 1 });
    expect(under).toHaveBeenCalledTimes(1);
  });

  it('a tap elsewhere, a later one and the keyboard’s pass', () => {
    const out = el('out');
    tap(el('save'));
    tap(out, { y: 600 });
    expect(under).toHaveBeenCalledTimes(1);
    tap(out, { detail: 0 });
    expect(under).toHaveBeenCalledTimes(2);
  });

  it('nor to the sheet that the first one opened: Share does not close again at once', () => {
    const close = vi.fn();
    el('sheet').remove();
    document.body.insertAdjacentHTML('beforeend', '<button id="share">Share</button>');
    el('share').addEventListener('click', () => {
      document.body.insertAdjacentHTML('beforeend', '<div class="sheet" id="late"></div>');
      el('late').addEventListener('click', close);
    });
    tap(el('share'));
    tap(el('late'));
    expect(close).not.toHaveBeenCalled();
    tap(el('late'), { after: GHOST_TAP_MS + 1 });
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('a sheet that closes as the finger lifts (a story) takes the click of that tap with it; the next tap is one', () => {
    const press = (target: Element) => target.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    press(el('word'));
    el('sheet').remove();
    tap(el('out'));
    expect(under).not.toHaveBeenCalled();
    press(el('out'));
    tap(el('out'));
    expect(under).toHaveBeenCalledTimes(1);
  });

  it('two quick taps in a sheet that stays are two taps, and so are two on the screen', () => {
    const like = vi.fn();
    el('like').addEventListener('click', like);
    tap(el('like'));
    tap(el('like'));
    expect(like).toHaveBeenCalledTimes(2);
    tap(el('out'), { after: GHOST_TAP_MS + 1 });
    tap(el('out'));
    expect(under).toHaveBeenCalledTimes(2);
  });
});
