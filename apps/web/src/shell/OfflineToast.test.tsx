import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { memoryKeyValue } from '../test/supabase';
import { OfflineToast } from './OfflineToast';
import { OFFLINE_TOAST, OFFLINE_TOAST_MS, OFFLINE_TOLD_KEY } from './offline';

// v1.1 step 1: "Offline ready" is said once per install, never during play, dismissible, gone on its own.

afterEach(() => {
  vi.useRealTimers();
});

const toast = () => screen.queryByTestId('offline-toast');

describe('OfflineToast', () => {
  it('says nothing until the app is ready offline, then shows once and remembers it on the device at once', () => {
    const storage = memoryKeyValue();
    const view = render(<OfflineToast ready={false} playing={false} storage={storage} />);
    expect(toast()).toBeNull();
    expect(screen.getByTestId('offline-toast-region').getAttribute('aria-live'), 'a polite region, empty at rest').toBe('polite');
    expect(storage.getItem(OFFLINE_TOLD_KEY)).toBeNull();
    view.rerender(<OfflineToast ready playing={false} storage={storage} />);
    expect(toast()?.textContent).toBe(OFFLINE_TOAST);
    expect(storage.getItem(OFFLINE_TOLD_KEY), 'remembered the moment it shows').toBe('1');
  });

  it('never shows twice: a device that was told says nothing, ready or not', () => {
    const storage = memoryKeyValue();
    storage.setItem(OFFLINE_TOLD_KEY, '1');
    render(<OfflineToast ready playing={false} storage={storage} />);
    expect(toast()).toBeNull();
  });

  it('waits while a game is in play and shows once play stops', () => {
    const storage = memoryKeyValue();
    const view = render(<OfflineToast ready playing storage={storage} />);
    expect(toast(), 'never during play').toBeNull();
    expect(storage.getItem(OFFLINE_TOLD_KEY), 'not told yet').toBeNull();
    view.rerender(<OfflineToast ready playing={false} storage={storage} />);
    expect(toast()).not.toBeNull();
  });

  it('a game that starts takes it away at once, and it does not come back after the run', () => {
    const storage = memoryKeyValue();
    const view = render(<OfflineToast ready playing={false} storage={storage} />);
    expect(toast()).not.toBeNull();
    view.rerender(<OfflineToast ready playing storage={storage} />);
    expect(toast()).toBeNull();
    view.rerender(<OfflineToast ready playing={false} storage={storage} />);
    expect(toast(), 'said once').toBeNull();
  });

  it('Dismiss takes it away (a 44px round button named Dismiss)', () => {
    render(<OfflineToast ready playing={false} storage={memoryKeyValue()} />);
    const dismiss = screen.getByRole('button', { name: 'Dismiss' });
    expect(dismiss.getAttribute('type')).toBe('button');
    expect(dismiss.classList.contains('offline-toast__dismiss')).toBe(true);
    act(() => dismiss.click());
    expect(toast()).toBeNull();
  });

  it('goes on its own after a while', () => {
    vi.useFakeTimers();
    render(<OfflineToast ready playing={false} storage={memoryKeyValue()} />);
    expect(toast()).not.toBeNull();
    act(() => vi.advanceTimersByTime(OFFLINE_TOAST_MS - 1));
    expect(toast()).not.toBeNull();
    act(() => vi.advanceTimersByTime(1));
    expect(toast()).toBeNull();
  });

  it('without storage it still shows (once for this page)', () => {
    render(<OfflineToast ready playing={false} storage={null} />);
    expect(toast()).not.toBeNull();
  });
});
