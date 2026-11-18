import { describe, expect, it, vi } from 'vitest';
import { createPerf } from '../perf/perf';
import { ACCOUNT_KEY, GUEST_KEY, createGuestStore, currentIdentity, getGuest, getGuestId, randomGuestId, who, type KeyValueStore } from './guest';

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const NOV_18 = Date.UTC(2026, 10, 18, 9, 30);

function memoryStorage() {
  const map = new Map<string, string>();
  const storage: KeyValueStore = { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => void map.set(key, value) };
  return { storage, map };
}

const refusing: KeyValueStore = {
  getItem: () => {
    throw new Error('blocked');
  },
  setItem: () => {
    throw new Error('quota');
  },
};

describe('guest identity', () => {
  it('makes a random guest once and keeps it: the same one on every call and on the next page load', () => {
    const { storage, map } = memoryStorage();
    const randomId = vi.fn(() => 'guest-1');
    const store = createGuestStore({ storage, now: () => NOV_18, randomId });
    const guest = store.getGuest();
    expect(guest).toEqual({ id: 'guest-1', createdAt: '2026-11-18T09:30:00.000Z', kind: 'guest' });
    expect(store.getGuest()).toBe(guest);
    expect(store.current()).toBe(guest);
    expect(store.who()).toBe('guest-1');
    expect(randomId).toHaveBeenCalledTimes(1);
    expect(store.persisted()).toBe(true);

    // Nothing personal: the one key, holding the id and when it was made.
    expect([...map.keys()]).toEqual([GUEST_KEY]);
    expect(JSON.parse(map.get(GUEST_KEY) ?? '')).toEqual({ id: 'guest-1', createdAt: '2026-11-18T09:30:00.000Z' });

    const nextLoad = createGuestStore({ storage, randomId: () => 'guest-2' });
    expect(nextLoad.getGuest()).toEqual(guest);
    // Step 16: the first load made the guest (a first visit), the next one found it (a return).
    expect(store.isNew()).toBe(true);
    expect(nextLoad.isNew()).toBe(false);
    expect(createGuestStore({ storage: null }).isNew(), 'no storage: every load is new').toBe(true);
  });

  it('falls back to memory without storage: one id for the page, nothing thrown', () => {
    for (const storage of [null, refusing]) {
      let n = 0;
      const store = createGuestStore({ storage, randomId: () => `memory-${(n += 1)}` });
      const guest = store.getGuest();
      expect(guest.id).toBe('memory-1');
      expect(store.getGuest()).toBe(guest);
      expect(store.who()).toBe('memory-1');
      expect(store.persisted()).toBe(false);
    }
    // A storage that reads but refuses writes keeps the guest in memory too.
    const readOnly: KeyValueStore = { getItem: () => null, setItem: refusing.setItem };
    const store = createGuestStore({ storage: readOnly, randomId: () => 'kept' });
    expect(store.getGuest().id).toBe('kept');
    expect(store.getGuest().id).toBe('kept');
    expect(store.persisted()).toBe(false);
  });

  it('replaces a stored value it cannot read with a fresh guest', () => {
    for (const bad of ['{not json', '{"id":42,"createdAt":"x"}', '"just a string"', '{"id":"","createdAt":"2026"}']) {
      const { storage, map } = memoryStorage();
      map.set(GUEST_KEY, bad);
      const guest = createGuestStore({ storage, randomId: () => 'fresh' }).getGuest();
      expect(guest.id).toBe('fresh');
      expect(JSON.parse(map.get(GUEST_KEY) ?? '').id).toBe('fresh');
    }
  });

  it('upgrade(accountId), step 24’s hook: the account becomes current and keeps the guest id as formerGuestId', () => {
    const { storage, map } = memoryStorage();
    let t = NOV_18;
    const store = createGuestStore({ storage, now: () => t, randomId: () => 'guest-1' });
    const guest = store.getGuest();
    t += 60_000;
    const account = store.upgrade('acct-1');
    expect(account).toEqual({ id: 'acct-1', kind: 'account', formerGuestId: 'guest-1', createdAt: guest.createdAt, upgradedAt: '2026-11-18T09:31:00.000Z' });
    expect(store.current()).toEqual(account);
    expect(store.who(), 'events now carry the account').toBe('acct-1');
    expect(store.getGuest(), 'the guest record stays').toEqual(guest);
    expect(JSON.parse(map.get(ACCOUNT_KEY) ?? '')).toEqual({ id: 'acct-1', createdAt: guest.createdAt, upgradedAt: account.upgradedAt, formerGuestId: 'guest-1' });

    const nextLoad = createGuestStore({ storage });
    expect(nextLoad.current()).toEqual(account);
    expect(nextLoad.getGuest().id).toBe('guest-1');

    expect(store.upgrade('acct-1')).toEqual(account);
    expect(store.upgrade('acct-2').formerGuestId, 'a second account still names the first guest').toBe('guest-1');
    expect(() => store.upgrade('')).toThrow();
  });

  it('step 24: the account keeps a first name on this device (clean, at most 40 characters), read back on the next page load', () => {
    const { storage, map } = memoryStorage();
    const store = createGuestStore({ storage, now: () => NOV_18, randomId: () => 'guest-1' });
    const account = store.upgrade('acct-1', { name: '  Ana\u0007 ' });
    expect(account).toMatchObject({ id: 'acct-1', formerGuestId: 'guest-1', name: 'Ana', kind: 'account' });
    expect(JSON.parse(map.get(ACCOUNT_KEY) ?? '{}')).toMatchObject({ id: 'acct-1', name: 'Ana' });
    expect(createGuestStore({ storage }).current()).toMatchObject({ kind: 'account', id: 'acct-1', name: 'Ana' });
    expect(store.upgrade('acct-1', {}), 'a second upgrade without a name keeps it').toBe(account);
    expect(store.upgrade('acct-1', { name: 'x'.repeat(60) }).name).toHaveLength(40);
  });

  it('step 36: the account keeps its age band on this device; an upgrade that does not say keeps it; nothing else is a band', () => {
    const { storage, map } = memoryStorage();
    const store = createGuestStore({ storage, now: () => NOV_18, randomId: () => 'guest-1' });
    const adult = store.upgrade('acct-1', { name: 'Ana', band: 'adult' });
    expect(adult).toMatchObject({ id: 'acct-1', name: 'Ana', band: 'adult' });
    expect(JSON.parse(map.get(ACCOUNT_KEY) ?? '{}')).toMatchObject({ band: 'adult' });
    expect(store.upgrade('acct-1', { name: 'Ana' }), 'kept').toBe(adult);
    expect(store.upgrade('acct-1', { band: 'teen' }).band).toBe('teen');
    expect(createGuestStore({ storage }).current()).toMatchObject({ kind: 'account', id: 'acct-1', band: 'teen' });
    map.set(ACCOUNT_KEY, JSON.stringify({ ...JSON.parse(map.get(ACCOUNT_KEY) ?? '{}'), band: 'child' }));
    expect(createGuestStore({ storage }).current()).not.toHaveProperty('band');
  });

  it('builds a version 4 UUID where crypto.randomUUID is missing (http on the LAN)', () => {
    expect(randomGuestId()).toMatch(UUID_V4);
    const zeros = { getRandomValues: <T extends ArrayBufferView | null>(array: T): T => array };
    expect(randomGuestId(zeros)).toBe('00000000-0000-4000-8000-000000000000');
    const filled = {
      getRandomValues: <T extends ArrayBufferView | null>(array: T): T => {
        if (array instanceof Uint8Array) array.fill(0xff);
        return array;
      },
    };
    expect(randomGuestId(filled)).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff');
    expect(randomGuestId({ ...zeros, randomUUID: () => 'a-b-c-d-e' })).toBe('a-b-c-d-e');
    expect(randomGuestId(undefined)).toMatch(UUID_V4);
  });

  it('the app’s guest: made on first use in localStorage, the same id afterwards', () => {
    const guest = getGuest();
    expect(guest.kind).toBe('guest');
    expect(guest.id).toMatch(UUID_V4);
    expect(JSON.parse(window.localStorage.getItem(GUEST_KEY) ?? '').id).toBe(guest.id);
    expect(getGuest()).toBe(guest);
    expect(getGuestId()).toBe(guest.id);
    expect(currentIdentity()).toBe(guest);
    expect(who()).toBe(guest.id);
  });

  it('every sample of the perf ring carries who: the app’s guest id by default', () => {
    const ring = createPerf({ now: () => 0, timeline: null });
    ring.playStarted('a');
    ring.replay('a');
    ring.playExited('a', 'next');
    expect(ring.samples()).toHaveLength(3);
    for (const sample of ring.samples()) expect(sample.who).toBe(getGuestId());

    const other = createPerf({ now: () => 0, timeline: null, who: () => 'guest-x' });
    const seen: string[] = [];
    other.subscribe((sample) => seen.push(sample.who));
    other.playStarted('b');
    expect(other.last('play-start')?.who).toBe('guest-x');
    expect(seen).toEqual(['guest-x']);
  });
});

describe('guest identity: forget (step 32, Clear everything on this device)', () => {
  it('removes the stored guest and account; this page gets a new id kept in memory only; the next load makes a fresh first-visit guest', () => {
    const { map } = memoryStorage();
    const removable = { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => void map.set(key, value), removeItem: (key: string) => void map.delete(key) };
    let n = 0;
    const store = createGuestStore({ storage: removable, randomId: () => `guest-${(n += 1)}` });
    expect(store.getGuest().id).toBe('guest-1');
    store.upgrade('account-1');
    expect(store.who()).toBe('account-1');
    store.forget();
    expect(map.has(GUEST_KEY)).toBe(false);
    expect(map.has(ACCOUNT_KEY)).toBe(false);
    const rotated = store.getGuest().id;
    expect(rotated).toBe('guest-2');
    expect(store.who(), 'the account link is gone too').toBe('guest-2');
    expect(store.persisted(), 'never stored by this page').toBe(false);
    expect(map.has(GUEST_KEY)).toBe(false);
    const nextLoad = createGuestStore({ storage: removable, randomId: () => 'guest-next' });
    expect(nextLoad.getGuest().id).toBe('guest-next');
    expect(nextLoad.isNew()).toBe(true);
  });

  it('works on a storage without removeItem (an empty record reads as none)', () => {
    const { storage, map } = memoryStorage();
    const store = createGuestStore({ storage, randomId: () => 'kept' });
    store.getGuest();
    store.forget();
    expect(map.get(GUEST_KEY)).toBe('');
    expect(createGuestStore({ storage, randomId: () => 'new' }).getGuest().id).toBe('new');
  });
});
