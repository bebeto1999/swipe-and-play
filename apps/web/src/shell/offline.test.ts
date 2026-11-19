import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { memoryKeyValue } from '../test/supabase';
import { OFFLINE_TOLD_KEY, markOfflineTold, offlineStatusLine, offlineTold, pageServiceWorker, useOfflineReady, type ServiceWorkerLike } from './offline';

// v1.1 step 1: whether the app opens offline, and whether the device was told so.

/** A service worker container: an active registration (or not yet), and its controllerchange listeners. */
function fakeWorker(options: { controller?: unknown; active?: boolean } = {}) {
  const listeners = new Set<() => void>();
  let active = options.active === true;
  const sw: ServiceWorkerLike & { activate(): void; listeners: Set<() => void> } = {
    controller: options.controller ?? null,
    getRegistration: vi.fn(async () => ({ active: active ? {} : null })),
    addEventListener: (_type, listener) => void listeners.add(listener),
    removeEventListener: (_type, listener) => void listeners.delete(listener),
    activate: () => {
      active = true;
      for (const listener of listeners) listener();
    },
    listeners,
  };
  return sw;
}

describe('offline readiness', () => {
  it('Settings’ line', () => {
    expect(offlineStatusLine(true)).toBe('Works offline: ready');
    expect(offlineStatusLine(false)).toBe('Works offline: not yet');
  });

  it('remembers that the device was told, in an sap: key (Clear everything forgets it)', () => {
    const storage = memoryKeyValue();
    expect(OFFLINE_TOLD_KEY.startsWith('sap:')).toBe(true);
    expect(offlineTold(storage)).toBe(false);
    expect(markOfflineTold(storage)).toBe(true);
    expect(offlineTold(storage)).toBe(true);
    expect(markOfflineTold(null), 'nothing to keep it in').toBe(false);
    expect(offlineTold(null)).toBe(false);
    const broken = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('denied'); } };
    expect(offlineTold(broken)).toBe(false);
    expect(markOfflineTold(broken)).toBe(false);
  });

  it('jsdom has no service worker: not ready unless the plugin said so', () => {
    expect(pageServiceWorker()).toBeNull();
    expect(renderHook(() => useOfflineReady(false)).result.current).toBe(false);
    expect(renderHook(() => useOfflineReady(true)).result.current).toBe(true);
  });

  it('a later load: a worker already in control, or an active registration, is ready', async () => {
    expect(renderHook(() => useOfflineReady(false, fakeWorker({ controller: {} }))).result.current).toBe(true);
    const sw = fakeWorker({ active: true });
    const { result } = renderHook(() => useOfflineReady(false, sw));
    await waitFor(() => expect(result.current).toBe(true));
  });

  it('a first visit: not yet, then ready once a worker takes control; the listener goes with the page', async () => {
    const sw = fakeWorker();
    const { result, unmount } = renderHook(() => useOfflineReady(false, sw));
    await act(async () => {});
    expect(result.current).toBe(false);
    expect(sw.listeners.size).toBe(1);
    act(() => sw.activate());
    await waitFor(() => expect(result.current).toBe(true));
    unmount();
    expect(sw.listeners.size).toBe(0);
  });
});
