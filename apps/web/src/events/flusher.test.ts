import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SapEvent } from '@sap/shared';
import { FLUSH_BATCH_SIZE, FLUSH_INTERVAL_MS, RETRY_BASE_MS, RETRY_MAX_MS, SAVE_DATA_FLUSH_AT, SAVE_DATA_INTERVAL_MS, createFlusher, retryDelay, type FlusherOptions } from './flusher';
import type { EventSink } from './sink';
import { createMemoryStore, type EventStore } from './store';

let n = 0;
const event = (): SapEvent => {
  n += 1;
  return { v: 1, id: `ev-${String(n).padStart(8, '0')}`, at: 1_763_500_000_000 + n, who: 'guest', session: 'session1', name: 'replay', data: {} };
};

/** A sink that records each batch and can be told to fail the next sends. */
function recordingSink() {
  const batches: string[][] = [];
  let failures = 0;
  const sink: EventSink = {
    send: vi.fn(async (batch: readonly SapEvent[]) => {
      if (failures > 0) {
        failures -= 1;
        throw new Error('offline');
      }
      batches.push(batch.map((e) => e.id));
    }),
  };
  return { sink, batches, failNext: (times = 1) => void (failures = times), delivered: () => batches.flat() };
}

/** A queue with `count` events in it, the flusher told about each. */
async function fill(store: EventStore, flusher: { queued(count: number): void }, count: number) {
  const added: SapEvent[] = [];
  for (let i = 0; i < count; i += 1) {
    const e = event();
    added.push(e);
    const { count: queued } = await store.append([e]);
    flusher.queued(queued);
  }
  return added;
}

const settle = () => vi.advanceTimersByTimeAsync(0);

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

function setup(options: Partial<FlusherOptions> = {}) {
  const store = createMemoryStore();
  const recorded = recordingSink();
  const results: unknown[] = [];
  const flusher = createFlusher({ store, sink: recorded.sink, onResult: (r) => results.push(r), ...options });
  return { store, flusher, results, ...recorded };
}

describe('the flusher: when it sends', () => {
  it('sends a full batch at once, the rest in batches of 50', async () => {
    const { store, flusher, batches } = setup();
    await fill(store, flusher, FLUSH_BATCH_SIZE - 1);
    await settle();
    expect(batches, 'under a batch: waits for the timer').toEqual([]);
    await fill(store, flusher, 1);
    await settle();
    expect(batches.map((b) => b.length)).toEqual([FLUSH_BATCH_SIZE]);
    expect(await store.count()).toBe(0);
    expect(flusher.status().lastFlush).toMatchObject({ reason: 'size', ok: true, sent: 50, remaining: 0 });
    flusher.stop();
  });

  it('sends a partial batch on the timer, 10 s after it was queued', async () => {
    const { store, flusher, batches } = setup();
    const added = await fill(store, flusher, 3);
    await vi.advanceTimersByTimeAsync(FLUSH_INTERVAL_MS - 1);
    expect(batches).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(batches).toEqual([added.map((e) => e.id)]);
    expect(flusher.status().lastFlush).toMatchObject({ reason: 'timer', ok: true, sent: 3 });
    // An idle queue sets no timer.
    await vi.advanceTimersByTimeAsync(FLUSH_INTERVAL_MS * 3);
    expect(batches).toHaveLength(1);
    flusher.stop();
  });

  it('a big queue goes out in batches of 50 within one flush', async () => {
    const { store, flusher, batches } = setup({ auto: false });
    await fill(store, flusher, 120);
    const result = await flusher.flush();
    expect(batches.map((b) => b.length)).toEqual([50, 50, 20]);
    expect(result).toMatchObject({ reason: 'manual', ok: true, sent: 120, remaining: 0 });
  });

  it('flushes when the page goes hidden or away', async () => {
    const page = { doc: document, win: window };
    const { store, flusher, batches } = setup({ page });
    await fill(store, flusher, 2);
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    expect(batches.map((b) => b.length)).toEqual([2]);
    expect(flusher.status().lastFlush?.reason).toBe('hidden');
    visibility.mockReturnValue('visible');
    document.dispatchEvent(new Event('visibilitychange'));
    await fill(store, flusher, 1);
    window.dispatchEvent(new Event('pagehide'));
    await settle();
    expect(batches.map((b) => b.length)).toEqual([2, 1]);
    expect(flusher.status().lastFlush?.reason).toBe('pagehide');
    // Stopped: the page's events no longer flush.
    flusher.stop();
    await fill(store, flusher, 1);
    window.dispatchEvent(new Event('pagehide'));
    await settle();
    expect(batches).toHaveLength(2);
  });

  it('under data saver flushes less often (a bigger batch, a longer timer) and drops nothing', async () => {
    const { store, flusher, batches } = setup({ saveData: () => true });
    await fill(store, flusher, FLUSH_BATCH_SIZE);
    await settle();
    expect(batches, 'a normal batch does not trigger under data saver').toEqual([]);
    await vi.advanceTimersByTimeAsync(FLUSH_INTERVAL_MS);
    expect(batches).toEqual([]);
    await vi.advanceTimersByTimeAsync(SAVE_DATA_INTERVAL_MS - FLUSH_INTERVAL_MS);
    expect(batches.flat()).toHaveLength(FLUSH_BATCH_SIZE);
    await fill(store, flusher, SAVE_DATA_FLUSH_AT);
    await settle();
    expect(batches.flat()).toHaveLength(FLUSH_BATCH_SIZE + SAVE_DATA_FLUSH_AT);
    expect(await store.count()).toBe(0);
    flusher.stop();
  });

  it('without a sink (production before step 23) nothing is sent and everything stays queued', async () => {
    const store = createMemoryStore();
    const flusher = createFlusher({ store, sink: null });
    await fill(store, flusher, 60);
    await vi.advanceTimersByTimeAsync(FLUSH_INTERVAL_MS * 2);
    expect(await store.count()).toBe(60);
    expect(flusher.status().auto).toBe(false);
    expect(await flusher.flush()).toMatchObject({ ok: false, sent: 0, remaining: 60, error: expect.stringMatching(/no sink/) });
  });
});

describe('the flusher: failures', () => {
  it('backs off exponentially, capped', () => {
    expect([1, 2, 3, 4].map((f) => retryDelay(f))).toEqual([RETRY_BASE_MS, RETRY_BASE_MS * 2, RETRY_BASE_MS * 4, RETRY_BASE_MS * 8]);
    expect(retryDelay(30)).toBe(RETRY_MAX_MS);
  });

  it('keeps a failed batch queued and retries it with backoff; delivers every event exactly once', async () => {
    const { store, flusher, failNext, delivered, sink } = setup({ page: { doc: document, win: window } });
    const added = await fill(store, flusher, 5);
    failNext(2);
    await vi.advanceTimersByTimeAsync(FLUSH_INTERVAL_MS);
    expect(flusher.status()).toMatchObject({ failures: 1, lastFlush: { ok: false, error: 'offline', remaining: 5 } });
    expect(await store.count(), 'nothing lost').toBe(5);

    // While the retry waits, a full batch, the timer and the page do not hammer the sink.
    const more = await fill(store, flusher, FLUSH_BATCH_SIZE);
    window.dispatchEvent(new Event('pagehide'));
    await vi.advanceTimersByTimeAsync(RETRY_BASE_MS - 1);
    expect(sink.send).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(sink.send).toHaveBeenCalledTimes(2);
    expect(flusher.status()).toMatchObject({ failures: 2, lastFlush: { reason: 'retry', ok: false } });
    await vi.advanceTimersByTimeAsync(RETRY_BASE_MS * 2);
    expect(flusher.status()).toMatchObject({ failures: 0, lastFlush: { reason: 'retry', ok: true, sent: 55, remaining: 0 } });
    expect(delivered()).toEqual([...added, ...more].map((e) => e.id));
    expect(new Set(delivered()).size, 'no duplicates after the retries').toBe(delivered().length);
    flusher.stop();
  });

  it('runs one flush at a time: a flush asked while one runs joins it, so no batch is sent twice', async () => {
    const store = createMemoryStore();
    let release: () => void = () => {};
    const seen: string[] = [];
    const sink: EventSink = {
      send: (batch) =>
        new Promise<void>((resolve) => {
          seen.push(...batch.map((e) => e.id));
          release = resolve;
        }),
    };
    const flusher = createFlusher({ store, sink, auto: false });
    await fill(store, flusher, 3);
    const first = flusher.flush('manual');
    await settle();
    const second = flusher.flush('hidden');
    expect(second).toBe(first);
    release();
    expect((await first).sent).toBe(3);
    expect(seen).toHaveLength(3);
    expect(await store.count()).toBe(0);
  });

  it('a manual flush tries at once even while a retry waits', async () => {
    const { store, flusher, failNext, delivered } = setup();
    await fill(store, flusher, 2);
    failNext(1);
    await flusher.flush('manual');
    expect(flusher.status().retryAt).toBeGreaterThan(0);
    expect(await flusher.flush('manual')).toMatchObject({ ok: true, sent: 2 });
    expect(flusher.status().retryAt).toBeUndefined();
    expect(delivered()).toHaveLength(2);
    flusher.stop();
  });
});
