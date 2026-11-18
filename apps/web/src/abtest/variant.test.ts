import { describe, expect, it } from 'vitest';
import { randomGuestId, type KeyValueStore } from '../identity/guest';
import { named, testTracker } from '../test/events';
import { VARIANT_KEY, armOf, decideVariant, hashText, readVariant, trackVariant } from './variant';

/** A `localStorage` stand-in. */
function memory(seed: Record<string, string> = {}): KeyValueStore & { data: Map<string, string> } {
  const data = new Map(Object.entries(seed));
  return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value) };
}

const refusing: KeyValueStore = {
  getItem: () => {
    throw new Error('denied');
  },
  setItem: () => {
    throw new Error('denied');
  },
};

/** A guest id whose split is `arm`. */
const idFor = (arm: 'swipe' | 'grid') => {
  for (let i = 0; ; i += 1) if (armOf(`guest-${i}`) === arm) return `guest-${i}`;
};

describe('the swipe-versus-grid assignment (step 18)', () => {
  it('draws the arm from the guest id: the same id always gets the same arm', () => {
    const id = '3f1c2a9e-7b4d-4e8f-9a0b-1c2d3e4f5a6b';
    const first = armOf(id);
    for (let i = 0; i < 20; i += 1) expect(armOf(id)).toBe(first);
    expect(hashText(id)).toBe(hashText(id));
    expect(hashText('a')).not.toBe(hashText('b'));
  });

  it('splits many guests roughly half and half', () => {
    const ids = Array.from({ length: 4000 }, () => randomGuestId());
    const grid = ids.filter((id) => armOf(id) === 'grid').length;
    expect(grid / ids.length).toBeGreaterThan(0.46);
    expect(grid / ids.length).toBeLessThan(0.54);
    // Sequential ids too (FNV-1a spreads them before the draw).
    const counted = Array.from({ length: 2000 }, (_, i) => armOf(`guest-${i}`)).filter((arm) => arm === 'swipe').length;
    expect(counted / 2000).toBeGreaterThan(0.45);
    expect(counted / 2000).toBeLessThan(0.55);
  });

  it('assigns once per guest and keeps it: stored as an assignment, read back on the next open', () => {
    const storage = memory();
    const id = idFor('grid');
    expect(decideVariant({ search: '', guestId: id, storage, hook: null })).toEqual({ arm: 'grid', how: 'assigned' });
    expect(JSON.parse(storage.data.get(VARIANT_KEY) ?? '{}')).toEqual({ arm: 'grid', how: 'assigned' });
    expect(readVariant(storage)).toEqual({ arm: 'grid', how: 'assigned' });
    // The stored assignment wins over a fresh draw (a later guest id that would draw the other arm).
    expect(decideVariant({ search: '', guestId: idFor('swipe'), storage, hook: null })).toEqual({ arm: 'grid', how: 'assigned' });
  });

  it('?variant= overrides the split and sticks for the guest: later opens without it keep the arm', () => {
    const storage = memory();
    const id = idFor('swipe');
    expect(decideVariant({ search: '?variant=grid', guestId: id, storage, hook: null })).toEqual({ arm: 'grid', how: 'override' });
    expect(decideVariant({ search: '', guestId: id, storage, hook: null })).toEqual({ arm: 'grid', how: 'override' });
    expect(decideVariant({ search: '?g=dune-dash', guestId: id, storage, hook: null }), 'a game link keeps the arm').toEqual({ arm: 'grid', how: 'override' });
    // Another override replaces it; an unknown value changes nothing.
    expect(decideVariant({ search: '?variant=swipe', guestId: id, storage, hook: null })).toEqual({ arm: 'swipe', how: 'override' });
    expect(decideVariant({ search: '?variant=list', guestId: id, storage, hook: null })).toEqual({ arm: 'swipe', how: 'override' });
    expect(readVariant(storage)).toEqual({ arm: 'swipe', how: 'override' });
  });

  it('the dev hook stands in for the split only: the parameter and a stored override win, nothing is stored', () => {
    const id = idFor('grid');
    const fresh = memory();
    expect(decideVariant({ search: '', guestId: id, storage: fresh, hook: 'swipe' })).toEqual({ arm: 'swipe', how: 'override' });
    expect(fresh.data.has(VARIANT_KEY)).toBe(false);
    expect(decideVariant({ search: '?variant=grid', guestId: id, storage: fresh, hook: 'swipe' })).toEqual({ arm: 'grid', how: 'override' });
    expect(decideVariant({ search: '', guestId: id, storage: fresh, hook: 'swipe' }), 'the stored override').toEqual({ arm: 'grid', how: 'override' });
    const assigned = memory({ [VARIANT_KEY]: JSON.stringify({ arm: 'grid', how: 'assigned' }) });
    expect(decideVariant({ search: '', guestId: id, storage: assigned, hook: 'swipe' }), 'over a stored assignment').toEqual({ arm: 'swipe', how: 'override' });
    expect(decideVariant({ search: '', guestId: id, storage: assigned, hook: 'list' }), 'an unknown hook is no hook').toEqual({ arm: 'grid', how: 'assigned' });
  });

  it('survives unreadable or refused storage: a bad record is redrawn, no storage still splits by the id', () => {
    const id = idFor('swipe');
    const bad = memory({ [VARIANT_KEY]: '{"arm":"feed"' });
    expect(readVariant(bad)).toBeNull();
    expect(decideVariant({ search: '', guestId: id, storage: bad, hook: null })).toEqual({ arm: 'swipe', how: 'assigned' });
    expect(decideVariant({ search: '', guestId: id, storage: refusing, hook: null })).toEqual({ arm: 'swipe', how: 'assigned' });
    expect(decideVariant({ search: '?variant=grid', guestId: id, storage: null, hook: null })).toEqual({ arm: 'grid', how: 'override' });
    expect(decideVariant({ search: '', guestId: id, storage: null, hook: null })).toEqual({ arm: 'swipe', how: 'assigned' });
  });

  it('logs variant once per tracker, app-level, with the arm and how', () => {
    const events = testTracker();
    const first = trackVariant(events, { arm: 'grid', how: 'override' });
    expect(first).toMatchObject({ name: 'variant', data: { arm: 'grid', how: 'override' } });
    expect(first?.game).toBeUndefined();
    expect(trackVariant(events, { arm: 'swipe', how: 'assigned' }), 'a second call (StrictMode, a remount) logs nothing').toBeNull();
    expect(named(events.recent(), 'variant')).toHaveLength(1);
    expect(trackVariant(testTracker(), { arm: 'swipe', how: 'assigned' }), 'the next app open logs its own').not.toBeNull();
  });
});
