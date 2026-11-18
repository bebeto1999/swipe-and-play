import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it, vi } from 'vitest';
import type { SapEvent } from '@sap/shared';
import { EVENT_QUEUE_MAX, createMemoryStore, createQueueStore, openIdbStore, type EventStore } from './store';

let n = 0;
const event = (name: 'play-start' | 'replay' = 'play-start'): SapEvent => {
  n += 1;
  return { v: 1, id: `event-${String(n).padStart(6, '0')}`, at: 1_763_500_000_000 + n, who: 'guest', session: 'session1', game: 'neon-metronome', template: 'tap-timing', name, data: {} };
};
const ids = (rows: { event: SapEvent }[]) => rows.map((row) => row.event.id);

/** The queue contract, for both stores. */
function contract(label: string, open: (max?: number) => Promise<EventStore>) {
  describe(`${label}: the queue contract`, () => {
    it('keeps events in order, reads the oldest first, removes what was sent', async () => {
      const store = await open();
      const sent = [event(), event('replay'), event()];
      expect(await store.append(sent.slice(0, 2))).toEqual({ count: 2, dropped: 0 });
      expect(await store.append(sent.slice(2))).toEqual({ count: 3, dropped: 0 });
      const rows = await store.read(2);
      expect(ids(rows)).toEqual([sent[0]?.id, sent[1]?.id]);
      expect(rows[0]?.event).toEqual(sent[0]);
      expect(rows[0]!.key).toBeLessThan(rows[1]!.key);
      await store.remove(rows.map((row) => row.key));
      expect(await store.count()).toBe(1);
      expect(ids(await store.read(10))).toEqual([sent[2]?.id]);
      await store.remove([987_654]); // unknown: ignored
      expect(await store.read(0)).toEqual([]);
      store.close();
    });

    it('drops the oldest beyond its cap', async () => {
      const store = await open(3);
      const all = Array.from({ length: 5 }, () => event());
      expect(await store.append(all.slice(0, 2))).toEqual({ count: 2, dropped: 0 });
      expect(await store.append(all.slice(2))).toEqual({ count: 3, dropped: 2 });
      expect(ids(await store.read(10))).toEqual(all.slice(2).map((e) => e.id));
      store.close();
    });
  });
}

contract('memory', async (max) => createMemoryStore(max));
contract('IndexedDB', async (max) => openIdbStore({ indexedDB: new IDBFactory(), max }));

describe('the IndexedDB queue', () => {
  it('survives a reload: a store opened again on the same database finds the events, in order', async () => {
    const factory = new IDBFactory();
    const first = await openIdbStore({ indexedDB: factory });
    expect(first.kind).toBe('indexeddb');
    const kept = [event(), event(), event('replay')];
    await first.append(kept);
    first.close();

    const second = await openIdbStore({ indexedDB: factory });
    expect(ids(await second.read(EVENT_QUEUE_MAX))).toEqual(kept.map((e) => e.id));
    const more = event();
    await second.append([more]);
    expect(ids(await second.read(10)).at(-1)).toBe(more.id);
    second.close();
  });

  it('caps the queue at 2,000 events by default', () => {
    expect(EVENT_QUEUE_MAX).toBe(2000);
  });

  it('refuses where IndexedDB is missing, throws, or never answers', async () => {
    await expect(openIdbStore({ indexedDB: undefined as unknown as IDBFactory })).rejects.toThrow(/unavailable/);
    const throwing = { open: () => { throw new Error('SecurityError'); } } as unknown as IDBFactory;
    await expect(openIdbStore({ indexedDB: throwing })).rejects.toThrow('SecurityError');
    const silent = { open: () => ({}) } as unknown as IDBFactory;
    await expect(openIdbStore({ indexedDB: silent, timeoutMs: 10 })).rejects.toThrow(/in time/);
  });
});

describe('the app queue: IndexedDB, else memory', () => {
  it('uses IndexedDB when it opens', async () => {
    const store = createQueueStore({ open: () => openIdbStore({ indexedDB: new IDBFactory() }) });
    expect(await store.ready).toBe('indexeddb');
    await store.append([event()]);
    expect(store.kind).toBe('indexeddb');
    expect(await store.count()).toBe(1);
  });

  it('falls back to memory without IndexedDB (a private mode) and keeps working', async () => {
    const onFallback = vi.fn();
    const store = createQueueStore({ open: () => Promise.reject(new Error('IndexedDB is unavailable')), onFallback });
    expect(await store.ready).toBe('memory');
    expect(onFallback).toHaveBeenCalledTimes(1);
    const kept = [event(), event()];
    await store.append(kept);
    expect(store.kind).toBe('memory');
    expect(ids(await store.read(10))).toEqual(kept.map((e) => e.id));
  });

  it('moves to memory when IndexedDB fails later in the page, retrying the operation there', async () => {
    const failing: EventStore = {
      kind: 'indexeddb',
      append: () => Promise.reject(new Error('QuotaExceededError')),
      read: () => Promise.reject(new Error('gone')),
      remove: () => Promise.reject(new Error('gone')),
      count: () => Promise.reject(new Error('gone')),
      close: () => {},
    };
    const onFallback = vi.fn();
    const store = createQueueStore({ open: async () => failing, onFallback });
    expect(await store.ready).toBe('indexeddb');
    const kept = event();
    expect(await store.append([kept])).toEqual({ count: 1, dropped: 0 });
    expect(store.kind).toBe('memory');
    expect(onFallback).toHaveBeenCalledWith(expect.objectContaining({ message: 'QuotaExceededError' }));
    expect(ids(await store.read(10))).toEqual([kept.id]);
  });
});
