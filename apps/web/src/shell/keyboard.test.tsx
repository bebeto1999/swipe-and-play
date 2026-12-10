import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { KEYBOARD_MIN_PX, keyboardUp, sheetStyle, useSheetViewport, viewportBox, type VisualViewportLike } from './keyboard';

// The owner's feedback of 2026-12-09: the comment sheet hid under a phone's keyboard. A sheet follows the visual viewport
// (its resize and scroll) while the keyboard is up; here with a fake one.

class FakeViewport extends EventTarget implements VisualViewportLike {
  // jsdom's layout viewport is 768 tall (no clientHeight: the hook reads innerHeight).
  height = 768;
  offsetTop = 0;
  scale = 1;
  set(changes: Partial<Pick<FakeViewport, 'height' | 'offsetTop' | 'scale'>>, event: 'resize' | 'scroll' = 'resize') {
    Object.assign(this, changes);
    this.dispatchEvent(new Event(event));
  }
}

function Sheet() {
  const { style, keyboard } = useSheetViewport();
  return <div data-testid="sheet" data-keyboard={keyboard ? 'open' : undefined} style={style} />;
}

afterEach(() => vi.unstubAllGlobals());

describe('the visible part of the page (2026-12-09)', () => {
  it('reads the visual viewport against the layout height, rounded', () => {
    expect(viewportBox({ height: 480.4, offsetTop: 12.6 }, 800)).toEqual({ top: 13, height: 480, shortBy: 320 });
    expect(viewportBox({ height: 900, offsetTop: -3 }, 800)).toEqual({ top: 0, height: 900, shortBy: 0 });
  });

  it('says a keyboard is up only when the page is a keyboard shorter, at its own zoom', () => {
    expect(keyboardUp(null)).toBe(false);
    expect(keyboardUp({ top: 0, height: 800, shortBy: 0 })).toBe(false);
    expect(keyboardUp({ top: 0, height: 800 - KEYBOARD_MIN_PX + 1, shortBy: KEYBOARD_MIN_PX - 1 }), 'a toolbar settling').toBe(false);
    expect(keyboardUp({ top: 0, height: 480, shortBy: 320 })).toBe(true);
    expect(keyboardUp({ top: 0, height: 480, shortBy: 320 }, 2), 'a pinch zoom').toBe(false);
  });

  it('gives the sheet the visible box while it differs from the layout, else nothing', () => {
    expect(sheetStyle(null, false)).toBeUndefined();
    expect(sheetStyle({ top: 0, height: 800, shortBy: 0 }, false)).toBeUndefined();
    expect(sheetStyle({ top: 0, height: 480, shortBy: 320 }, true)).toEqual({ top: '0px', bottom: 'auto', height: '480px', '--sheet-height': '480px' });
    expect(sheetStyle({ top: 140, height: 480, shortBy: 320 }, true)).toMatchObject({ top: '140px', height: '480px' });
  });
});

describe('useSheetViewport (2026-12-09)', () => {
  it('lifts the sheet when the keyboard opens (resize), follows a scroll of the page under it, and lets go when it closes', () => {
    const viewport = new FakeViewport();
    vi.stubGlobal('visualViewport', viewport);
    expect(window.innerHeight).toBe(768);
    render(<Sheet />);
    const sheet = screen.getByTestId('sheet');
    expect(sheet.dataset.keyboard).toBeUndefined();
    expect(sheet.getAttribute('style')).toBeNull();
    act(() => viewport.set({ height: 470 }));
    expect(sheet.dataset.keyboard).toBe('open');
    expect(sheet.style.top).toBe('0px');
    expect(sheet.style.height).toBe('470px');
    expect(sheet.style.bottom).toBe('auto');
    expect(sheet.style.getPropertyValue('--sheet-height')).toBe('470px');
    // iOS scrolls the page under the keyboard: the sheet goes with the visible part.
    act(() => viewport.set({ offsetTop: 210 }, 'scroll'));
    expect(sheet.style.top).toBe('210px');
    act(() => viewport.set({ height: 768, offsetTop: 0 }));
    expect(sheet.dataset.keyboard).toBeUndefined();
    expect(sheet.style.cssText).toBe('');
  });

  it('stops listening when the sheet goes, and does nothing without a visual viewport', () => {
    const viewport = new FakeViewport();
    const off = vi.spyOn(viewport, 'removeEventListener');
    vi.stubGlobal('visualViewport', viewport);
    const { unmount } = render(<Sheet />);
    unmount();
    expect(off.mock.calls.map((call) => call[0]).sort()).toEqual(['resize', 'scroll']);
    vi.stubGlobal('visualViewport', undefined);
    render(<Sheet />);
    expect(screen.getByTestId('sheet').getAttribute('style')).toBeNull();
  });
});
