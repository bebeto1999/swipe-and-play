import { describe, expect, it, vi } from 'vitest';
import type { Challenge } from '@sap/shared';
import { CHALLENGES_KEY_PREFIX, challengesKey, createChallengesStore, parseChallenges, receivedOutcome, type ChallengeRecord, type ChallengesSync } from './challenges';

// The challenges kept on the device (step 31): sent and received per owner, the runs against a received
// one, newest first for the profile, and the account seam (sync, merge, adopt) like steps 29 and 30.

const T0 = 1_763_500_000_000;
const dare = (id: string, game = 'dune-dash', target = 1240, issuedAt = T0): Challenge => ({ id, game, target, issuedAt });

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
}

function storeAt(options: Parameters<typeof createChallengesStore>[0] = {}) {
  let t = T0 + 60_000;
  const store = createChallengesStore({ storage: null, owner: () => 'guest-1', now: () => t, ...options });
  return { store, tick: (ms: number) => void (t += ms), now: () => t };
}

describe('challenges on the device (step 31)', () => {
  it('keeps a sent challenge once, at the time it was made', () => {
    const { store } = storeAt();
    expect(store.addSent(dare('AAAAAA'))).toEqual({ kind: 'sent', id: 'AAAAAA', game: 'dune-dash', target: 1240, at: T0 });
    store.addSent(dare('AAAAAA'));
    expect(store.list()).toHaveLength(1);
    expect(store.addSent({ ...dare('BBBBBB'), target: 1.5 }), 'not a score a link carries').toBeNull();
  });

  it('keeps a received challenge once: fresh the first time, then the same record', () => {
    const { store, now } = storeAt();
    const first = store.addReceived(dare('AAAAAA'));
    expect(first).toEqual({ fresh: true, record: { kind: 'received', id: 'AAAAAA', game: 'dune-dash', target: 1240, issuedAt: T0, at: now(), tries: 0 } });
    expect(store.addReceived(dare('AAAAAA'))?.fresh).toBe(false);
    expect(store.list()).toHaveLength(1);
  });

  it('counts the runs against a received challenge and keeps the best: beat, tie and miss, a target of 0 included', () => {
    const { store, tick } = storeAt();
    const zero = dare('ZZZZZZ', 'pop-parade', 0);
    store.addReceived(zero);
    expect(receivedOutcome(store.get('received', 'ZZZZZZ') as never)).toBeNull();
    expect(store.addTry(zero, -1)?.outcome).toBe('missed');
    tick(1000);
    expect(store.addTry(zero, 0)?.outcome).toBe('tied');
    tick(1000);
    const beaten = store.addTry(zero, 3);
    expect(beaten?.outcome).toBe('beat');
    expect(beaten?.record).toMatchObject({ tries: 3, best: 3 });
    expect(store.addTry(zero, 1)?.outcome, 'each run is judged on its own').toBe('beat');
    expect(store.get('received', 'ZZZZZZ')).toMatchObject({ tries: 4, best: 3 });
    expect(receivedOutcome({ target: 0, best: 3 })).toBe('beat');
    expect(receivedOutcome({ target: 5, best: 5 })).toBe('tied');
    expect(receivedOutcome({ target: 5, best: 4 })).toBe('missed');
    // A run against a challenge this device had not kept (another tab cleared it) keeps it now.
    expect(store.addTry(dare('NEWONE'), 2000)?.record).toMatchObject({ tries: 1, best: 2000 });
  });

  it('lists sent and received together, the newest first', () => {
    const { store, tick } = storeAt();
    store.addSent(dare('SENT01', 'dune-dash', 10, T0 - 5000));
    store.addReceived(dare('RECV01'));
    tick(1000);
    store.addReceived(dare('RECV02', 'neon-metronome', 4));
    store.addSent(dare('SENT02', 'dune-dash', 12, T0 + 10 * 60_000));
    expect(store.list().map((r) => `${r.kind}:${r.id}`)).toEqual(['sent:SENT02', 'received:RECV02', 'received:RECV01', 'sent:SENT01']);
  });

  it('lives in storage per owner, survives a reload, and keeps the newest of each kind', () => {
    const storage = memoryStorage();
    let who = 'guest-1';
    const { store } = storeAt({ storage, owner: () => who, max: 2 });
    store.addReceived(dare('RECV01'));
    store.addTry(dare('RECV01'), 1300);
    for (const id of ['SENT01', 'SENT02', 'SENT03']) store.addSent(dare(id, 'dune-dash', 1, T0 + Number(id.slice(-1)) * 1000));
    expect(store.persisted()).toBe(true);
    const raw = JSON.parse(storage.map.get(challengesKey('guest-1')) ?? '{}');
    expect(raw.v).toBe(1);
    expect(Object.keys(raw.sent).sort(), 'the newest two').toEqual(['SENT02', 'SENT03']);
    expect(raw.received.RECV01).toEqual({ game: 'dune-dash', target: 1240, issuedAt: T0, at: T0 + 60_000, tries: 1, best: 1300, last: T0 + 60_000 });
    expect(JSON.stringify(raw), 'nothing about anyone').not.toMatch(/guest|name|who/);
    const again = createChallengesStore({ storage, owner: () => who });
    expect(again.list().map((r) => r.id)).toEqual(['RECV01', 'SENT03', 'SENT02']);
    who = 'guest-2';
    expect(store.list(), 'another owner has none').toEqual([]);
    expect(challengesKey('x')).toBe(`${CHALLENGES_KEY_PREFIX}x`);
  });

  it('reads only well-formed records and falls back to memory where storage refuses', () => {
    expect(parseChallenges(null)).toBeNull();
    expect(parseChallenges('{oops')).toBeNull();
    expect(
      parseChallenges(JSON.stringify({ v: 1, sent: { AAAAAA: { game: 'dune-dash', target: 3, at: 1 }, bad: { game: 'x y', target: 3, at: 1 } }, received: { BBBBBB: { game: 'dune-dash', target: 2.5, issuedAt: 1, at: 1, tries: 0 }, CCCCCC: { game: 'dune-dash', target: 2, issuedAt: 1, at: 2, tries: 1, best: 4 } } })),
    ).toEqual({ sent: { AAAAAA: { kind: 'sent', id: 'AAAAAA', game: 'dune-dash', target: 3, at: 1 } }, received: { CCCCCC: { kind: 'received', id: 'CCCCCC', game: 'dune-dash', target: 2, issuedAt: 1, at: 2, tries: 1, best: 4 } } });
    const refusing = { getItem: () => null, setItem: () => { throw new Error('quota'); } };
    const { store } = storeAt({ storage: refusing });
    store.addSent(dare('AAAAAA'));
    expect(store.list()).toHaveLength(1);
    expect(store.persisted()).toBe(false);
  });

  it('Clear my history empties it (and asks the server to forget, with a sync)', async () => {
    const storage = memoryStorage();
    const sync: ChallengesSync = { push: vi.fn(async () => {}), clear: vi.fn(async () => {}) };
    const { store } = storeAt({ storage, sync });
    store.addSent(dare('AAAAAA'));
    store.addReceived(dare('BBBBBB'));
    store.clear();
    expect(store.list()).toEqual([]);
    expect(storage.map.has(challengesKey('guest-1'))).toBe(false);
    await store.flush();
    expect(sync.clear).toHaveBeenCalledWith('guest-1');
  });

  it('the account seam: pushes changed records, keeps them pending when the push fails, unites a pulled copy and adopts a guest’s', async () => {
    let fail = true;
    const pushed: ChallengeRecord[][] = [];
    const sync: ChallengesSync = {
      push: async (_owner, changes) => {
        if (fail) throw new Error('offline');
        pushed.push([...changes]);
      },
    };
    let who = 'guest-1';
    const storage = memoryStorage();
    const { store } = storeAt({ storage, sync, owner: () => who });
    store.addSent(dare('AAAAAA'));
    await store.flush();
    expect(store.pending().map((r) => r.id)).toEqual(['AAAAAA']);
    fail = false;
    expect(await store.flush()).toBe(true);
    expect(pushed.flat().map((r) => r.id)).toEqual(['AAAAAA']);

    // The server's copy: an earlier sending, a received challenge with more tries but a lower best.
    store.addReceived(dare('BBBBBB'));
    store.addTry(dare('BBBBBB'), 1300);
    store.merge({ sent: { AAAAAA: { kind: 'sent', id: 'AAAAAA', game: 'dune-dash', target: 1240, at: T0 - 1000 } }, received: { BBBBBB: { kind: 'received', id: 'BBBBBB', game: 'dune-dash', target: 1240, issuedAt: T0, at: T0, tries: 4, best: 900 } } });
    expect(store.get('sent', 'AAAAAA')?.at).toBe(T0 - 1000);
    expect(store.get('received', 'BBBBBB')).toMatchObject({ at: T0, tries: 4, best: 1300 });

    // Step 24: the guest's challenges move into the account's, tries added.
    who = 'account-1';
    store.addReceived(dare('BBBBBB'));
    store.addTry(dare('BBBBBB'), 100);
    expect(store.adopt('guest-1')).toBe(1);
    expect(store.get('received', 'BBBBBB')).toMatchObject({ tries: 5, best: 1300 });
    expect(store.get('sent', 'AAAAAA')).toBeDefined();
    expect(storage.map.has(challengesKey('guest-1')), 'moved, not copied').toBe(false);
    expect(store.adopt('guest-1'), 'a second call adds nothing').toBe(0);
  });

  it('tells its subscribers of every change', () => {
    const { store } = storeAt();
    const heard = vi.fn();
    const stop = store.subscribe(heard);
    const before = store.version();
    store.addSent(dare('AAAAAA'));
    store.addReceived(dare('BBBBBB'));
    store.addTry(dare('BBBBBB'), 1);
    expect(heard).toHaveBeenCalledTimes(3);
    expect(store.version()).toBe(before + 3);
    stop();
    store.clear();
    expect(heard).toHaveBeenCalledTimes(3);
  });
});
