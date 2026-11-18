import { afterEach, describe, expect, it, vi } from 'vitest';
import type { KeyValueStore } from '../identity/guest';
import { REACTIONS_KEY_PREFIX, createReactionsStore, parseReactions, reactionsKey, type ReactionChange, type ReactionsSync } from './reactions';

// The reactions store (step 29): likes and saves kept on the device per owner, with the sync seam
// for steps 23 and 24. Storage is a plain fake (or jsdom's localStorage); time is a counter.

function memoryStorage(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value) };
}

function clock(start = 1_000) {
  let t = start;
  return { now: () => t, tick: (ms = 1) => void (t += ms) };
}

/** A sync whose pushes the test resolves or rejects. */
function fakeSync() {
  const calls: { owner: string; changes: ReactionChange[] }[] = [];
  let fail = false;
  const sync: ReactionsSync = {
    push: vi.fn(async (owner: string, changes: readonly ReactionChange[]) => {
      calls.push({ owner, changes: [...changes] });
      if (fail) throw new Error('offline');
    }),
  };
  return { sync, calls, failing: (on: boolean) => void (fail = on) };
}

afterEach(() => {
  window.localStorage.clear();
});

describe('reactions (step 29): toggles', () => {
  it('toggles like and save on and off independently, instantly, and says what changed', () => {
    const { now, tick } = clock();
    const store = createReactionsStore({ storage: memoryStorage(), owner: () => 'guest-1', now });
    expect(store.of('dune-dash')).toEqual({ like: false, save: false });
    expect(store.toggle('like', 'dune-dash')).toEqual({ kind: 'like', game: 'dune-dash', on: true, at: 1_000 });
    expect(store.has('like', 'dune-dash')).toBe(true);
    expect(store.has('save', 'dune-dash')).toBe(false);
    tick();
    expect(store.toggle('save', 'dune-dash')).toMatchObject({ kind: 'save', on: true, at: 1_001 });
    expect(store.of('dune-dash')).toEqual({ like: true, save: true });
    tick();
    expect(store.toggle('like', 'dune-dash')).toMatchObject({ kind: 'like', on: false, at: 1_002 });
    expect(store.of('dune-dash')).toEqual({ like: false, save: true });
  });

  it('set says null when nothing changes; an empty game id is refused', () => {
    const store = createReactionsStore({ storage: memoryStorage(), owner: () => 'guest-1' });
    expect(store.set('save', 'a', false)).toBeNull();
    expect(store.set('save', 'a', true)).not.toBeNull();
    expect(store.set('save', 'a', true)).toBeNull();
    expect(store.set('save', '', true)).toBeNull();
    expect(store.list('save').map((e) => e.game)).toEqual(['a']);
  });

  it('lists each kind newest first', () => {
    const { now, tick } = clock();
    const store = createReactionsStore({ storage: memoryStorage(), owner: () => 'guest-1', now });
    for (const id of ['first', 'second', 'third']) {
      store.set('save', id, true);
      tick();
    }
    store.set('like', 'second', true);
    expect(store.list('save').map((e) => e.game)).toEqual(['third', 'second', 'first']);
    expect(store.list('like')).toEqual([{ game: 'second', at: 1_003 }]);
    // Saved again later: back on top.
    tick();
    store.set('save', 'first', false);
    store.set('save', 'first', true);
    expect(store.list('save').map((e) => e.game)).toEqual(['first', 'third', 'second']);
  });

  it('tells subscribers of every change and bumps its version (useSyncExternalStore)', () => {
    const store = createReactionsStore({ storage: memoryStorage(), owner: () => 'guest-1' });
    const heard = vi.fn();
    const stop = store.subscribe(heard);
    const v0 = store.version();
    store.toggle('like', 'a');
    store.set('like', 'a', true); // no change: nothing to tell
    expect(heard).toHaveBeenCalledTimes(1);
    expect(store.version()).toBe(v0 + 1);
    stop();
    store.toggle('like', 'a');
    expect(heard).toHaveBeenCalledTimes(1);
  });
});

describe('reactions (step 29): kept on the device', () => {
  it('persists per owner under sap:reactions:<owner>, and a new store (a reload) reads it back', () => {
    const storage = memoryStorage();
    const { now } = clock(5_000);
    const store = createReactionsStore({ storage, owner: () => 'guest-1', now });
    store.set('like', 'dune-dash', true);
    store.set('save', 'moon-hop', true);
    expect(reactionsKey('guest-1')).toBe(`${REACTIONS_KEY_PREFIX}guest-1`);
    expect(JSON.parse(storage.data.get('sap:reactions:guest-1') ?? '{}')).toEqual({ v: 1, like: { 'dune-dash': 5_000 }, save: { 'moon-hop': 5_000 } });
    expect(store.persisted()).toBe(true);
    const reloaded = createReactionsStore({ storage, owner: () => 'guest-1' });
    expect(reloaded.of('dune-dash')).toEqual({ like: true, save: false });
    expect(reloaded.list('save')).toEqual([{ game: 'moon-hop', at: 5_000 }]);
  });

  it('keys by owner: another guest on the device has its own reactions', () => {
    const storage = memoryStorage();
    let owner = 'guest-1';
    const store = createReactionsStore({ storage, owner: () => owner });
    store.set('save', 'a', true);
    owner = 'guest-2';
    expect(store.owner()).toBe('guest-2');
    expect(store.has('save', 'a')).toBe(false);
    store.set('save', 'b', true);
    expect([...storage.data.keys()].sort()).toEqual(['sap:reactions:guest-1', 'sap:reactions:guest-2']);
    owner = 'guest-1';
    expect(store.list('save').map((e) => e.game)).toEqual(['a']);
  });

  it('uses the page’s localStorage and the current identity by default', () => {
    const store = createReactionsStore();
    store.set('like', 'neon-metronome', true);
    const key = reactionsKey(store.owner());
    expect(store.owner()).toMatch(/^[0-9a-f-]{36}$/);
    expect(JSON.parse(window.localStorage.getItem(key) ?? '{}')).toMatchObject({ v: 1, like: { 'neon-metronome': expect.any(Number) } });
  });

  it('falls back to memory without storage, or when storage refuses: it still works for the page’s life', () => {
    const none = createReactionsStore({ storage: null, owner: () => 'guest-1' });
    none.toggle('save', 'a');
    expect(none.has('save', 'a')).toBe(true);
    expect(none.persisted()).toBe(false);

    const refusing: KeyValueStore = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException('full', 'QuotaExceededError');
      },
    };
    const full = createReactionsStore({ storage: refusing, owner: () => 'guest-1' });
    expect(full.persisted(), 'nothing failed yet').toBe(true);
    full.toggle('like', 'a');
    full.toggle('like', 'b');
    expect(full.list('like').map((e) => e.game).sort()).toEqual(['a', 'b']);
    expect(full.persisted()).toBe(false);

    const blocked: KeyValueStore = {
      getItem: () => {
        throw new DOMException('denied', 'SecurityError');
      },
      setItem: () => {
        throw new DOMException('denied', 'SecurityError');
      },
    };
    const sealed = createReactionsStore({ storage: blocked, owner: () => 'guest-1' });
    sealed.toggle('save', 'a');
    expect(sealed.has('save', 'a')).toBe(true);
    expect(sealed.persisted()).toBe(false);
  });

  it('an unreadable record reads as empty and is replaced on the next change; stray entries are dropped', () => {
    expect(parseReactions('not json')).toBeNull();
    expect(parseReactions('[1]')).toBeNull();
    expect(parseReactions(JSON.stringify({ v: 1, like: { ok: 5, bad: 'x', '': 3 }, save: [1] }))).toEqual({ like: { ok: 5 }, save: {} });
    const storage = memoryStorage();
    storage.data.set('sap:reactions:guest-1', '{oops');
    const store = createReactionsStore({ storage, owner: () => 'guest-1' });
    expect(store.list('like')).toEqual([]);
    store.set('like', 'a', true);
    expect(parseReactions(storage.data.get('sap:reactions:guest-1') ?? null)?.like).toHaveProperty('a');
  });

  it('keeps the newest games of each kind under the cap', () => {
    const { now, tick } = clock();
    const storage = memoryStorage();
    const store = createReactionsStore({ storage, owner: () => 'guest-1', now, max: 3 });
    for (const id of ['a', 'b', 'c', 'd', 'e']) {
      store.set('save', id, true);
      tick();
    }
    expect(store.list('save').map((e) => e.game)).toEqual(['e', 'd', 'c']);
    expect(Object.keys(parseReactions(storage.data.get('sap:reactions:guest-1') ?? null)?.save ?? {}).sort()).toEqual(['c', 'd', 'e']);
  });

  it('reload re-reads storage (another tab wrote it) and tells subscribers', () => {
    const storage = memoryStorage();
    const here = createReactionsStore({ storage, owner: () => 'guest-1' });
    const there = createReactionsStore({ storage, owner: () => 'guest-1' });
    expect(here.has('save', 'a')).toBe(false);
    there.set('save', 'a', true);
    expect(here.has('save', 'a'), 'cached until told').toBe(false);
    const heard = vi.fn();
    here.subscribe(heard);
    here.reload();
    expect(here.has('save', 'a')).toBe(true);
    expect(heard).toHaveBeenCalledTimes(1);
  });
});

describe('reactions (step 29): the account seam for steps 23 and 24', () => {
  it('sends nothing without a sync: no pending changes', async () => {
    const store = createReactionsStore({ storage: memoryStorage(), owner: () => 'guest-1' });
    store.toggle('like', 'a');
    expect(store.pending()).toEqual([]);
    expect(await store.flush()).toBe(true);
  });

  it('pushes each change as a diff for its owner, and nothing stays pending once the push resolved', async () => {
    const { sync, calls } = fakeSync();
    const { now, tick } = clock();
    const store = createReactionsStore({ storage: memoryStorage(), owner: () => 'guest-1', now, sync });
    store.toggle('like', 'a');
    tick();
    store.toggle('save', 'b');
    expect(await store.flush()).toBe(true);
    expect(calls[0]).toEqual({ owner: 'guest-1', changes: [{ kind: 'like', game: 'a', on: true, at: 1_000 }] });
    const all = calls.flatMap((c) => c.changes);
    expect(all).toEqual([
      { kind: 'like', game: 'a', on: true, at: 1_000 },
      { kind: 'save', game: 'b', on: true, at: 1_001 },
    ]);
    expect(store.pending()).toEqual([]);
  });

  it('a failed push keeps the diff, coalesced per game and kind (the last toggle wins), and sends it with the next flush', async () => {
    const { sync, calls, failing } = fakeSync();
    const { now, tick } = clock();
    const store = createReactionsStore({ storage: memoryStorage(), owner: () => 'guest-1', now, sync });
    failing(true);
    store.toggle('like', 'a');
    tick();
    store.toggle('like', 'a'); // taken back while offline
    tick();
    store.toggle('save', 'a');
    expect(await store.flush()).toBe(false);
    expect(store.pending()).toEqual([
      { kind: 'like', game: 'a', on: false, at: 1_001 },
      { kind: 'save', game: 'a', on: true, at: 1_002 },
    ]);
    failing(false);
    calls.length = 0;
    expect(await store.flush()).toBe(true);
    expect(calls).toEqual([
      {
        owner: 'guest-1',
        changes: [
          { kind: 'like', game: 'a', on: false, at: 1_001 },
          { kind: 'save', game: 'a', on: true, at: 1_002 },
        ],
      },
    ]);
    expect(store.pending()).toEqual([]);
  });

  it('merge unites the server’s snapshot with the device’s (step 24’s pull): a game in either is kept, the newer time wins', () => {
    const storage = memoryStorage();
    const store = createReactionsStore({ storage, owner: () => 'account-1', now: () => 10 });
    store.set('save', 'here', true);
    store.merge({ like: { there: 7 }, save: { here: 50, also: 3 } });
    expect(store.list('save')).toEqual([
      { game: 'here', at: 50 },
      { game: 'also', at: 3 },
    ]);
    expect(store.list('like')).toEqual([{ game: 'there', at: 7 }]);
    expect(parseReactions(storage.data.get('sap:reactions:account-1') ?? null)?.like).toEqual({ there: 7 });
  });

  it('adopt (after step 24’s upgrade) carries the guest’s reactions over to the account, and pushes them', async () => {
    const storage = memoryStorage();
    let owner = 'guest-1';
    const { sync, calls } = fakeSync();
    const store = createReactionsStore({ storage, owner: () => owner, now: () => 100, sync });
    store.set('save', 'a', true);
    store.set('like', 'b', true);
    await store.flush();
    calls.length = 0;
    owner = 'account-1';
    expect(store.list('save')).toEqual([]);
    expect(store.adopt('guest-1')).toBe(2);
    expect(store.list('save')).toEqual([{ game: 'a', at: 100 }]);
    expect(store.has('like', 'b')).toBe(true);
    expect(store.adopt('guest-1'), 'twice adds nothing').toBe(0);
    expect(store.adopt('account-1'), 'not from itself').toBe(0);
    await store.flush();
    expect(calls.flatMap((c) => c.changes.map((ch) => `${c.owner}:${ch.kind}:${ch.game}:${ch.on}`)).sort()).toEqual(['account-1:like:b:true', 'account-1:save:a:true']);
    // The guest's own record stays (a sign-out could fall back to it).
    expect(storage.data.has('sap:reactions:guest-1')).toBe(true);
  });

  it('clear (step 30, the profile’s Clear my history) removes every like and save of the owner from the device, and pushes each as turned off', async () => {
    const storage = memoryStorage();
    let owner = 'guest-1';
    const { sync, calls } = fakeSync();
    const store = createReactionsStore({ storage, owner: () => owner, now: () => 100, sync });
    store.set('save', 'a', true);
    store.set('like', 'b', true);
    owner = 'guest-2';
    store.set('like', 'c', true);
    await store.flush();
    calls.length = 0;
    owner = 'guest-1';
    const seen = vi.fn();
    store.subscribe(seen);
    expect(store.clear()).toBe(2);
    expect(seen).toHaveBeenCalledTimes(1);
    expect(store.list('save')).toEqual([]);
    expect(store.list('like')).toEqual([]);
    expect(JSON.parse(storage.data.get('sap:reactions:guest-1') ?? '{}')).toEqual({ v: 1, like: {}, save: {} });
    expect(createReactionsStore({ storage, owner: () => 'guest-1' }).list('like'), 'a reload finds nothing').toEqual([]);
    await store.flush();
    expect(calls.flatMap((c) => c.changes.map((ch) => `${c.owner}:${ch.kind}:${ch.game}:${ch.on}`)).sort()).toEqual(['guest-1:like:b:false', 'guest-1:save:a:false']);
    expect(store.clear(), 'nothing left').toBe(0);
    owner = 'guest-2';
    expect(store.has('like', 'c'), 'another owner keeps theirs').toBe(true);
  });
});
