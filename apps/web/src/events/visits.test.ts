import { describe, expect, it } from 'vitest';
import type { KeyValueStore } from '../identity/guest';
import { labels, named, testTracker } from '../test/events';
import { DAY_MS, SEEN_KEY, VISIT_KEY, createSeenGames, createVisitSignals, daysBetween, readSeenGames, trackAppOpen } from './visits';

function memoryStorage(): KeyValueStore & { map: Map<string, string> } {
  const map = new Map<string, string>();
  return { map, getItem: (key) => map.get(key) ?? null, setItem: (key, value) => void map.set(key, value) };
}

const DAY0 = Date.UTC(2026, 10, 18, 9, 0, 0);
const A = { id: 'neon-metronome', template: 'tap-timing' };
const B = { id: 'dune-dash', template: 'runner' };

describe('app-open (step 16)', () => {
  it('a first visit, then returns with the whole days since the last open; once per app open', () => {
    const storage = memoryStorage();
    const first = testTracker();
    expect(trackAppOpen(first, { newGuest: true, storage, now: () => DAY0 })).toMatchObject({ name: 'app-open', data: { visit: 'first' } });
    expect(trackAppOpen(first, { newGuest: true, storage, now: () => DAY0 }), 'React’s development double effect').toBeNull();
    expect(first.recent()).toHaveLength(1);
    expect(JSON.parse(storage.map.get(VISIT_KEY) ?? '{}')).toEqual({ last: DAY0 });

    const reload = testTracker();
    expect(trackAppOpen(reload, { newGuest: false, storage, now: () => DAY0 + 60_000 })?.data).toEqual({ visit: 'return', daysSince: 0 });
    const later = testTracker();
    expect(trackAppOpen(later, { newGuest: false, storage, now: () => DAY0 + 60_000 + 3 * DAY_MS + 5 })?.data).toEqual({ visit: 'return', daysSince: 3 });
  });

  it('a guest from before step 16 (no visit record) returns without a day count; a lost guest with a record still returns', () => {
    expect(trackAppOpen(testTracker(), { newGuest: false, storage: memoryStorage(), now: () => DAY0 })?.data).toEqual({ visit: 'return' });
    const storage = memoryStorage();
    storage.setItem(VISIT_KEY, JSON.stringify({ last: DAY0 - DAY_MS }));
    expect(trackAppOpen(testTracker(), { newGuest: true, storage, now: () => DAY0 })?.data).toEqual({ visit: 'return', daysSince: 1 });
    expect(trackAppOpen(testTracker(), { newGuest: true, storage: null, now: () => DAY0 })?.data, 'no storage: every open is a first visit').toEqual({ visit: 'first' });
  });

  it('v1.1 step 5: carries the build’s onboarding flow when given (absent: an older build’s gate)', () => {
    expect(trackAppOpen(testTracker(), { newGuest: true, storage: memoryStorage(), now: () => DAY0, arm: 'swipe', flow: 'taste-card' })?.data).toEqual({ visit: 'first', arm: 'swipe', flow: 'taste-card' });
    expect(trackAppOpen(testTracker(), { newGuest: true, storage: memoryStorage(), now: () => DAY0 })?.data).not.toHaveProperty('flow');
  });

  it('counts whole days, never negative', () => {
    expect(daysBetween(DAY0, DAY0 + DAY_MS - 1)).toBe(0);
    expect(daysBetween(DAY0, DAY0 + DAY_MS)).toBe(1);
    expect(daysBetween(DAY0, DAY0 - DAY_MS)).toBe(0);
  });
});

describe('the seen games: return detection', () => {
  it('a game seen in an earlier session is a return, with the days since and whether it was played; not within the same session', () => {
    const storage = memoryStorage();
    let t = DAY0;
    const monday = createSeenGames({ storage, now: () => t, since: DAY0 });
    expect(monday.visit(A.id), 'never seen').toBeNull();
    t += 1000;
    expect(monday.visit(A.id), 'seen again in the same session: not a return').toBeNull();
    monday.played(A.id);
    expect(monday.visit(B.id)).toBeNull();

    t = DAY0 + 2 * DAY_MS + 5_000;
    const wednesday = createSeenGames({ storage, now: () => t, since: t - 10 });
    expect(wednesday.visit(A.id)).toEqual({ daysSince: 2, played: true });
    expect(wednesday.visit(B.id)).toEqual({ daysSince: 2, played: undefined });
    expect(wednesday.visit(A.id), 'once per session').toBeNull();
    expect(Object.keys(JSON.parse(storage.map.get(SEEN_KEY) ?? '{}'))).toEqual([A.id, B.id]);
  });

  it('keeps the newest games only and survives a corrupt record', () => {
    const storage = memoryStorage();
    let t = DAY0;
    const seen = createSeenGames({ storage, now: () => (t += 1), since: DAY0, max: 3 });
    for (const id of ['g1', 'g2', 'g3', 'g4', 'g5']) seen.visit(id);
    expect(Object.keys(JSON.parse(storage.map.get(SEEN_KEY) ?? '{}')).sort()).toEqual(['g3', 'g4', 'g5']);
    storage.setItem(SEEN_KEY, 'not json');
    expect(createSeenGames({ storage, since: DAY0 }).visit('g1')).toBeNull();
  });
});

describe('the card visits: impression, skip, return', () => {
  const setup = (storage = memoryStorage(), start = DAY0) => {
    let t = start;
    const events = testTracker({ now: () => t });
    const visits = createVisitSignals(events, { now: () => t, seen: createSeenGames({ storage, now: () => t, since: events.startedAt }) });
    const off = visits.listen();
    return { events, visits, off, storage, advance: (ms: number) => void (t += ms) };
  };

  it('an impression when a card settles; a skip with under1s when it is left without Play; none when it was played', () => {
    const { events, visits, advance } = setup();
    visits.settle(A, 0, false);
    expect(named(events.recent(), 'impression')[0]).toMatchObject({ game: A.id, template: A.template, data: { position: 0 } });
    advance(400);
    visits.settle(B, 1, true);
    advance(2_500);
    events.track('play-start', {}, { game: B.id }); // Play on B (the card's ring says so)
    visits.settle(A, 0, false);
    advance(1_000);
    visits.settle(null, 2, false); // the closing card
    expect(labels(events.recent())).toEqual(['impression:neon-metronome', 'skip:neon-metronome', 'impression:dune-dash', 'play-start:dune-dash', 'impression:neon-metronome', 'skip:neon-metronome']);
    const skips = named(events.recent(), 'skip');
    expect(skips[0]?.data).toEqual({ seconds: 0.4, under1s: true });
    expect(skips[1]?.data).toEqual({ seconds: 1 });
    expect(named(events.recent(), 'impression')[1]?.data).toEqual({ position: 1, warm: true });
  });

  it('ignores a repeat for the open visit (React’s development double effect) and closes the visit when the feed goes', () => {
    const { events, visits, advance } = setup();
    visits.settle(A, 0, false);
    visits.settle(A, 0, false);
    expect(events.recent()).toHaveLength(1);
    advance(3_000);
    visits.close();
    visits.close();
    expect(labels(events.recent())).toEqual(['impression:neon-metronome', 'skip:neon-metronome']);
  });

  it('a game seen in an earlier session is a return, after its impression', () => {
    const storage = memoryStorage();
    const before = setup(storage);
    before.visits.settle(A, 0, false);
    before.events.track('play-start', {}, { game: A.id });
    before.off();
    const later = setup(storage, DAY0 + DAY_MS);
    later.visits.settle(A, 3, false);
    expect(labels(later.events.recent())).toEqual(['impression:neon-metronome', 'return:neon-metronome']);
    expect(named(later.events.recent(), 'return')[0]?.data).toEqual({ daysSince: 1, played: true });
  });
});

describe('the seen games for the feed order (step 17)', () => {
  it('lists the games this device has seen, least recently seen first; nothing without a readable record', () => {
    const storage = memoryStorage();
    expect(readSeenGames(storage)).toEqual([]);
    const seen = createSeenGames({ since: DAY0, storage, now: () => DAY0 + 10 });
    seen.visit(B.id);
    const later = createSeenGames({ since: DAY0, storage, now: () => DAY0 + 20 });
    later.visit(A.id);
    expect(readSeenGames(storage)).toEqual([B.id, A.id]);
    storage.setItem(SEEN_KEY, JSON.stringify({ x: [3, 0], y: 'broken', z: [1, 1] }));
    expect(readSeenGames(storage)).toEqual(['z', 'x']);
    storage.setItem(SEEN_KEY, '[1,2]');
    expect(readSeenGames(storage)).toEqual([]);
    storage.setItem(SEEN_KEY, '{nope');
    expect(readSeenGames(storage)).toEqual([]);
    expect(readSeenGames(null)).toEqual([]);
  });
});
