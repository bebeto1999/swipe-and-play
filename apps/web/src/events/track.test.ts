import { IDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EVENT_ID_LENGTH, EVENT_MAX_BYTES, SESSION_ID_LENGTH, eventBytes, flag } from '@sap/shared';
import { labels } from '../test/events';
import { FLUSH_INTERVAL_MS } from './flusher';
import { createDevSink, nullSink } from './sink';
import { createMemoryStore, createQueueStore, openIdbStore } from './store';
import { RECENT_EVENTS, createTracker, randomToken } from './track';

const WHO = '3f1c2a9e-7b4d-4e8f-9a0b-1c2d3e4f5a6b';

afterEach(() => {
  vi.useRealTimers();
});

describe('track: the envelope (step 16)', () => {
  it('stamps v, a random id, the time, who, the session, the game and its template, in the schema order', async () => {
    let t = 1_763_500_000_000.4;
    const tracker = createTracker({ store: createMemoryStore(), sink: null, who: () => WHO, now: () => t });
    tracker.knowGames([{ id: 'neon-metronome', template: 'tap-timing' }]);
    const start = tracker.track('play-start', {}, { game: 'neon-metronome' });
    expect(start).toEqual({ v: 1, id: expect.stringMatching(new RegExp(`^[A-Za-z0-9_-]{${EVENT_ID_LENGTH}}$`)), at: 1_763_500_000_000, who: WHO, session: tracker.session, game: 'neon-metronome', template: 'tap-timing', name: 'play-start', data: {} });
    expect(Object.keys(start ?? {})).toEqual(['v', 'id', 'at', 'who', 'session', 'game', 'template', 'name', 'data']);
    expect(tracker.session).toMatch(new RegExp(`^[A-Za-z0-9_-]{${SESSION_ID_LENGTH}}$`));
    t += 5;
    const open = tracker.track('app-open', { visit: 'first' });
    expect(open).toMatchObject({ at: 1_763_500_000_005, session: tracker.session, name: 'app-open' });
    expect(open && 'game' in open).toBe(false);
    expect(open?.id).not.toBe(start?.id);
    // A context template wins over the known one; an unknown game has none.
    expect(tracker.track('replay', {}, { game: 'neon-metronome', template: 'other' })?.template).toBe('other');
    expect(tracker.track('replay', {}, { game: 'unknown-game' })).not.toHaveProperty('template');
    expect(tracker.startedAt).toBe(1_763_500_000_000.4);
    expect(await tracker.queued()).toHaveLength(4);
  });

  it('keeps one session for the tracker (one app open) and a new one for the next', () => {
    const first = createTracker({ store: createMemoryStore(), sink: null, who: () => WHO });
    const a = first.track('replay', {});
    const b = first.track('replay', {});
    expect(a?.session).toBe(first.session);
    expect(b?.session).toBe(first.session);
    const second = createTracker({ store: createMemoryStore(), sink: null, who: () => WHO });
    expect(second.session).not.toBe(first.session);
    expect(second.track('replay', {})?.session).toBe(second.session);
  });

  it('stamps the current identity on every event (the guest, the account after an upgrade)', () => {
    let id = WHO;
    const tracker = createTracker({ store: createMemoryStore(), sink: null, who: () => id });
    expect(tracker.track('replay', {})?.who).toBe(WHO);
    id = 'account-uuid-0001';
    expect(tracker.track('replay', {})?.who).toBe('account-uuid-0001');
  });

  it('drops flags that are off and refuses an invalid or oversized event (reported, never queued)', async () => {
    const onReject = vi.fn();
    const tracker = createTracker({ store: createMemoryStore(), sink: null, who: () => WHO, onReject });
    const skip = tracker.track('skip', { seconds: 3.2, under1s: flag(false) }, { game: 'g' });
    expect(skip?.data).toEqual({ seconds: 3.2 });
    expect(JSON.stringify(skip)).not.toContain('under1s');
    expect(tracker.track('skip', { seconds: -1 }, { game: 'g' })).toBeNull();
    expect(onReject).toHaveBeenLastCalledWith('skip', ['data.seconds: between 0 and 86400']);
    expect(tracker.track('play-exit', { reason: 'over', secondsPlayed: 1, exitSecond: 1 }, { game: 'g'.repeat(64), template: 't'.repeat(32) })).toBeNull();
    expect(onReject).toHaveBeenLastCalledWith('play-exit', [expect.stringMatching(/byte budget/)]);
    expect(tracker.status().rejected).toBe(2);
    expect(labels(await tracker.queued())).toEqual(['skip:g']);
    for (const event of tracker.recent()) expect(eventBytes(event)).toBeLessThanOrEqual(EVENT_MAX_BYTES);
  });

  it('tells subscribers each event as it is tracked, and watchers of every change', async () => {
    const tracker = createTracker({ store: createMemoryStore(), sink: null, who: () => WHO });
    const seen: string[] = [];
    const watched = vi.fn();
    const off = tracker.subscribe((e) => seen.push(e.name));
    tracker.watch(watched);
    tracker.track('replay', {});
    expect(seen).toEqual(['replay']);
    await tracker.settled();
    expect(watched.mock.calls.length).toBeGreaterThanOrEqual(2); // the event, then its write
    off();
    tracker.track('replay', {});
    expect(seen).toHaveLength(1);
  });

  it('keeps the newest events for the dev page', () => {
    const tracker = createTracker({ store: createMemoryStore(), sink: null, who: () => WHO, recentSize: 3 });
    for (let i = 0; i < 5; i += 1) tracker.track('impression', { position: i });
    expect(tracker.recent().map((e) => (e.name === 'impression' ? e.data.position : -1))).toEqual([2, 3, 4]);
    expect(RECENT_EVENTS).toBeGreaterThanOrEqual(100);
  });

  it('makes random base64url tokens, with or without crypto', () => {
    expect(randomToken(12)).toMatch(/^[A-Za-z0-9_-]{12}$/);
    expect(randomToken(8, undefined)).toMatch(/^[A-Za-z0-9_-]{8}$/);
    expect(new Set(Array.from({ length: 50 }, () => randomToken(12))).size).toBe(50);
  });
});

describe('track: the queue and the flush', () => {
  it('appends to the persistent queue in order: a reload (a new tracker on the same database) still has them, and sends them on its own schedule', async () => {
    // fake-indexeddb schedules its work with setImmediate: only the flusher's timers are faked.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const factory = new IDBFactory();
    const first = createTracker({ store: createQueueStore({ open: () => openIdbStore({ indexedDB: factory }) }), sink: null, who: () => WHO });
    first.track('app-open', { visit: 'first' });
    first.track('impression', { position: 0 }, { game: 'neon-metronome' });
    const before = await first.queued();
    expect(labels(before)).toEqual(['app-open', 'impression:neon-metronome']);
    expect(first.status()).toMatchObject({ store: 'indexeddb', queued: 2, sink: false, auto: false });

    const sink = createDevSink({ log: null });
    const second = createTracker({ store: createQueueStore({ open: () => openIdbStore({ indexedDB: factory }) }), sink, who: () => WHO });
    second.track('app-open', { visit: 'return', daysSince: 0 });
    const after = await second.queued();
    expect(after.slice(0, 2).map((e) => e.id)).toEqual(before.map((e) => e.id));
    expect(after[2]).toMatchObject({ name: 'app-open', session: second.session, data: { visit: 'return', daysSince: 0 } });
    expect(second.session).not.toBe(first.session);
    await vi.advanceTimersByTimeAsync(FLUSH_INTERVAL_MS);
    await vi.waitFor(() => expect(sink.delivered().map((e) => e.id)).toEqual(after.map((e) => e.id)));
    expect(second.status()).toMatchObject({ queued: 0, lastFlush: { ok: true, sent: 3 } });
    second.stop();
  });

  it('works on the memory fallback where IndexedDB is missing', async () => {
    const tracker = createTracker({ store: createQueueStore({ open: () => Promise.reject(new Error('IndexedDB is unavailable')) }), sink: nullSink, who: () => WHO, flusher: { auto: false } });
    tracker.track('replay', {});
    expect(labels(await tracker.queued())).toEqual(['replay']);
    expect(tracker.status().store).toBe('memory');
    expect(await tracker.flush()).toMatchObject({ ok: true, sent: 1, remaining: 0 });
    expect(await tracker.queued()).toEqual([]);
  });

  it('counts what the cap drops', async () => {
    const tracker = createTracker({ store: createMemoryStore(2), sink: null, who: () => WHO });
    for (let i = 0; i < 5; i += 1) tracker.track('impression', { position: i });
    await tracker.settled();
    expect(tracker.status()).toMatchObject({ queued: 2, dropped: 3 });
    expect((await tracker.queued()).map((e) => (e.name === 'impression' ? e.data.position : -1))).toEqual([3, 4]);
  });
});

describe('track: clear (step 32, Clear everything on this device)', () => {
  it('empties the IndexedDB queue and the recent list; a reload finds nothing; tracking goes on after', async () => {
    const factory = new IDBFactory();
    const tracker = createTracker({ store: createQueueStore({ open: () => openIdbStore({ indexedDB: factory }) }), sink: null, who: () => WHO });
    tracker.track('app-open', { visit: 'first' });
    tracker.track('report', { reason: 'scary' }, { game: 'dune-dash' });
    tracker.track('settings', { key: 'sound', value: 'off' });
    expect(await tracker.clear()).toBe(3);
    expect(await tracker.queued()).toEqual([]);
    expect(tracker.recent()).toEqual([]);
    expect(tracker.status().queued).toBe(0);
    const reload = createTracker({ store: createQueueStore({ open: () => openIdbStore({ indexedDB: factory }) }), sink: null, who: () => WHO });
    expect(await reload.queued()).toEqual([]);
    tracker.track('app-open', { visit: 'first' });
    expect(labels(await tracker.queued())).toEqual(['app-open']);
    expect(await createTracker({ store: createMemoryStore(), sink: null, who: () => WHO }).clear(), 'an empty queue').toBe(0);
  });
});
