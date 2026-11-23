import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DOUBLE_TAP_MS, DOUBLE_TAP_SLOP_PX, createTapIntent, useTapIntent, type TapHandlers } from './tapIntent';

// v1.1 step 4: the preview's tap recogniser. One tap plays at once today; step 6's double tap to like
// plugs in through `onDouble` without changing the card's layer or its single tap.

afterEach(() => {
  vi.useRealTimers();
});

describe('the tap recogniser', () => {
  it('without a double handler a tap is a single, at once, every time', () => {
    const onSingle = vi.fn();
    const intent = createTapIntent(() => ({ onSingle }));
    intent.tap({ x: 10, y: 20 });
    expect(onSingle).toHaveBeenCalledWith({ x: 10, y: 20 });
    expect(intent.pending).toBe(false);
    intent.tap({ x: 11, y: 21 });
    expect(onSingle).toHaveBeenCalledTimes(2);
  });

  it('with a double handler (step 6) a single waits for a second tap; none in time is the single', () => {
    vi.useFakeTimers();
    const handlers: TapHandlers = { onSingle: vi.fn(), onDouble: vi.fn() };
    const intent = createTapIntent(() => handlers);
    intent.tap({ x: 100, y: 100 });
    expect(handlers.onSingle).not.toHaveBeenCalled();
    expect(intent.pending).toBe(true);
    vi.advanceTimersByTime(DOUBLE_TAP_MS - 1);
    expect(handlers.onSingle).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(handlers.onSingle).toHaveBeenCalledWith({ x: 100, y: 100 });
    expect(handlers.onDouble).not.toHaveBeenCalled();
    expect(intent.pending).toBe(false);
  });

  it('a second tap near the first in time is the double, and the single never fires', () => {
    vi.useFakeTimers();
    const handlers: TapHandlers = { onSingle: vi.fn(), onDouble: vi.fn() };
    const intent = createTapIntent(() => handlers);
    intent.tap({ x: 100, y: 100 });
    vi.advanceTimersByTime(DOUBLE_TAP_MS / 2);
    intent.tap({ x: 100 + DOUBLE_TAP_SLOP_PX / 2, y: 100 });
    expect(handlers.onDouble).toHaveBeenCalledWith({ x: 100 + DOUBLE_TAP_SLOP_PX / 2, y: 100 });
    vi.advanceTimersByTime(DOUBLE_TAP_MS * 2);
    expect(handlers.onSingle).not.toHaveBeenCalled();
  });

  it('a second tap far away settles the first as a single and is dropped; cancel drops a waiting single', () => {
    vi.useFakeTimers();
    const handlers: TapHandlers = { onSingle: vi.fn(), onDouble: vi.fn() };
    const intent = createTapIntent(() => handlers);
    intent.tap({ x: 0, y: 0 });
    intent.tap({ x: DOUBLE_TAP_SLOP_PX * 3, y: 0 });
    expect(handlers.onSingle).toHaveBeenCalledTimes(1);
    expect(handlers.onSingle).toHaveBeenCalledWith({ x: 0, y: 0 });
    expect(handlers.onDouble).not.toHaveBeenCalled();
    vi.advanceTimersByTime(DOUBLE_TAP_MS * 2);
    expect(handlers.onSingle).toHaveBeenCalledTimes(1);

    intent.tap({ x: 5, y: 5 });
    intent.cancel();
    vi.advanceTimersByTime(DOUBLE_TAP_MS * 2);
    expect(handlers.onSingle).toHaveBeenCalledTimes(1);
  });

  it('reads the handlers when the wait ends, so a caller may hand in fresh closures', () => {
    vi.useFakeTimers();
    let current: TapHandlers = { onSingle: vi.fn(), onDouble: vi.fn() };
    const first = current;
    const intent = createTapIntent(() => current);
    intent.tap({ x: 1, y: 1 });
    current = { onSingle: vi.fn(), onDouble: vi.fn() };
    vi.advanceTimersByTime(DOUBLE_TAP_MS);
    expect(first.onSingle).not.toHaveBeenCalled();
    expect(current.onSingle).toHaveBeenCalledTimes(1);
  });
});

function Layer({ enabled, handlers }: { enabled: boolean; handlers: TapHandlers }) {
  const onTap = useTapIntent(enabled, handlers);
  return <div data-testid="layer" onClick={onTap} />;
}

describe('useTapIntent', () => {
  it('hands the click’s point on while enabled, and nothing while not', () => {
    const onSingle = vi.fn();
    const { rerender } = render(<Layer enabled handlers={{ onSingle }} />);
    fireEvent.click(screen.getByTestId('layer'), { clientX: 30, clientY: 40 });
    expect(onSingle).toHaveBeenCalledWith({ x: 30, y: 40 });
    rerender(<Layer enabled={false} handlers={{ onSingle }} />);
    fireEvent.click(screen.getByTestId('layer'));
    expect(onSingle).toHaveBeenCalledTimes(1);
  });

  it('drops a waiting single when it turns off or unmounts', () => {
    vi.useFakeTimers();
    const handlers: TapHandlers = { onSingle: vi.fn(), onDouble: vi.fn() };
    const { rerender, unmount } = render(<Layer enabled handlers={handlers} />);
    fireEvent.click(screen.getByTestId('layer'));
    rerender(<Layer enabled={false} handlers={handlers} />);
    act(() => void vi.advanceTimersByTime(DOUBLE_TAP_MS * 2));
    expect(handlers.onSingle).not.toHaveBeenCalled();
    rerender(<Layer enabled handlers={handlers} />);
    fireEvent.click(screen.getByTestId('layer'));
    unmount();
    act(() => void vi.advanceTimersByTime(DOUBLE_TAP_MS * 2));
    expect(handlers.onSingle).not.toHaveBeenCalled();
  });
});
