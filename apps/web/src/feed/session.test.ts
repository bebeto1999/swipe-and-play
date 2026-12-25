import { afterEach, describe, expect, it } from 'vitest';
import { HOUSE_HANDLE } from '@sap/shared';
import { utcToday } from './trial';
import { EVENT_MAX_BYTES, eventBytes, tasteCode, tasteOfCode, validateEvent } from '@sap/shared';
import type { KeyValueStore } from '../identity/guest';
import { SEEN_KEY } from '../events/visits';
import { TEST_WHO, named, testTracker } from '../test/events';
import { GAME_PARAM as FEED_GAME_PARAM } from './Feed';
import { HAND_ALGO, NON_PERSONALIZED, PERSONALIZED, HOUSE_NEW_MAX, SHUFFLE_ALGO, catalogHash, houseNews, orderFeed, retasteOrder, type OrderEntry } from './order';
import { FEED_SESSION_KEY, GAME_PARAM, applyPlan, feedOrderData, navigationKind, modeFor, planFeed, planWithMode, planWithTaste, randomSeed, readFeedSession, saveFeedTasteAt, trackFeedOrder, type FeedPlan, type PlanOptions } from './session';

// The session's plan (step 17): the seed drawn once per tab session and kept across reloads, the
// visit memory frozen with it, a deep link's game first, the hand-order switch, and the one
// `feed-order` event per app open.

const GAMES: OrderEntry[] = ['a1', 'a2', 'a3', 'b1', 'b2', 'b3', 'c1', 'c2', 'c3'].map((id) => ({ id, template: `t-${id[0]}` }));

/** A Storage-like map (one per "tab" or "device"). */
function memory(initial: Record<string, string> = {}): KeyValueStore & { data: Map<string, string> } {
  const data = new Map(Object.entries(initial));
  return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value) };
}

/** Plans with fake storages and no dev hooks; `seeds` are drawn in turn. */
function planner(seeds: number[] = [1111, 2222, 3333], local = memory()) {
  let drawn = 0;
  return (session: KeyValueStore | null, options: Partial<PlanOptions> = {}): FeedPlan =>
    planFeed({ search: '', session, local, hooks: null, navigation: 'navigate', seed: () => seeds[drawn++] ?? 0, ...options });
}

afterEach(() => {
  window.sessionStorage.clear();
  window.localStorage.clear();
});

describe('session: the plan for an app open', () => {
  it('draws a seed for a new tab session and keeps it across reloads; a new tab session reshuffles', () => {
    const plan = planner();
    const tab = memory();
    const first = plan(tab);
    expect(first, 'step 32: personalized unless the player turned it off').toEqual({ algo: SHUFFLE_ALGO, mode: PERSONALIZED, day: utcToday(), seed: 1111, seen: [], stats: null });
    expect(readFeedSession(tab), '2026-12-09: without Supabase the session decides no records at once').toEqual({ seed: 1111, seen: [], stats: null });
    expect(plan(tab, { navigation: 'reload' }).seed, 'a reload keeps the seed').toBe(1111);
    expect(plan(tab, { navigation: 'back_forward' }).seed, 'Back into the app keeps it').toBe(1111);
    expect(plan(memory()).seed, 'another tab, another session').toBe(2222);
    expect(applyPlan(GAMES, plan(tab, { navigation: 'reload' })).map((g) => g.id)).toEqual(applyPlan(GAMES, first).map((g) => g.id));
  });

  it('freezes the games seen in earlier sessions when the tab session begins (least recently seen first)', () => {
    const local = memory({ [SEEN_KEY]: JSON.stringify({ b2: [200, 1], a1: [100, 0], bad: 'x' }) });
    const plan = planner([7], local);
    const tab = memory();
    expect(plan(tab).seen).toEqual(['a1', 'b2']);
    local.setItem(SEEN_KEY, JSON.stringify({ a1: [100, 0], b2: [200, 1], c3: [300, 0] }));
    expect(plan(tab, { navigation: 'reload' }).seen, 'games seen during the session do not reshuffle it').toEqual(['a1', 'b2']);
  });

  it('a deep link names the first game; a reload keeps the session’s, a new navigation in the tab replaces it', () => {
    const plan = planner();
    const tab = memory();
    expect(plan(tab, { search: '?g=b2' }).first).toBe('b2');
    // The feed rewrote ?g= to the card in view; the reload must not reorder around it.
    const reloaded = plan(tab, { search: '?g=c3', navigation: 'reload' });
    expect(reloaded).toMatchObject({ seed: 1111, first: 'b2' });
    expect(plan(tab, { search: '?g=a3' })).toMatchObject({ seed: 1111, first: 'a3' });
    expect(plan(tab, { search: '' }).first, 'a bare open in the same tab: no linked game').toBeUndefined();
    expect(readFeedSession(tab), '2026-12-09: without Supabase the session decides no records at once').toEqual({ seed: 1111, seen: [], stats: null });
    expect(applyPlan(GAMES, plan(tab, { search: '?g=c2' }))[0]?.id).toBe('c2');
  });

  it('keeps the hand order with ?order=hand or the dev hook; the hook can also fix the seed', () => {
    const plan = planner();
    expect(plan(memory(), { search: '?order=hand' }).algo).toBe(HAND_ALGO);
    expect(plan(memory(), { hooks: { order: 'hand' } }).algo).toBe(HAND_ALGO);
    expect(plan(memory(), { search: '?order=other' }).algo).toBe(SHUFFLE_ALGO);
    expect(applyPlan(GAMES, plan(memory(), { search: '?order=hand&g=c1' })).map((g) => g.id), 'as given, a link included').toEqual(GAMES.map((g) => g.id));
    const tab = memory();
    expect(plan(tab, { hooks: { seed: 42 } }).seed).toBe(42);
    expect(plan(tab, { hooks: { seed: 43 }, navigation: 'reload' }).seed, 'the hook wins over the stored seed').toBe(43);
    expect(plan(memory(), { hooks: { seed: -1 } }).seed, 'an invalid hook seed is ignored').not.toBe(-1);
  });

  it('reads the dev hooks from the window in dev builds (Vitest is one)', () => {
    window.__sapFeedOrder = 'hand';
    window.__sapFeedSeed = 99;
    try {
      const plan = planFeed({ search: '', session: memory(), local: memory() });
      expect(plan).toMatchObject({ algo: HAND_ALGO, seed: 99 });
    } finally {
      delete window.__sapFeedOrder;
      delete window.__sapFeedSeed;
    }
  });

  it('survives unreadable or refused storage: a new session for this page', () => {
    const plan = planner([5, 6]);
    expect(plan(memory({ [FEED_SESSION_KEY]: '{not json' })).seed).toBe(5);
    expect(plan(memory({ [FEED_SESSION_KEY]: JSON.stringify({ seed: -3, seen: [] }) })).seed).toBe(6);
    const refusing: KeyValueStore = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(() => plan(refusing)).not.toThrow();
    expect(plan(null).algo).toBe(SHUFFLE_ALGO);
  });

  it('uses the page’s sessionStorage and localStorage by default', () => {
    const plan = planFeed({ search: '?g=a1', hooks: null, navigation: 'navigate', seed: () => 77 });
    expect(plan).toMatchObject({ seed: 77, first: 'a1' });
    expect(JSON.parse(window.sessionStorage.getItem(FEED_SESSION_KEY) ?? '{}')).toEqual({ seed: 77, seen: [], first: 'a1', stats: null });
  });

  it('draws unsigned 32-bit seeds and reads the navigation type', () => {
    for (let i = 0; i < 50; i += 1) {
      const seed = randomSeed();
      expect(Number.isInteger(seed) && seed >= 0 && seed <= 0xffff_ffff).toBe(true);
    }
    expect(randomSeed({ getRandomValues: <T extends ArrayBufferView | null>(array: T) => (((array as unknown as Uint32Array)[0] = 0xffff_ffff), array) })).toBe(0xffff_ffff);
    expect(randomSeed(undefined)).toBeGreaterThanOrEqual(0);
    const entries = (type: string) => ({ getEntriesByType: () => [{ type }] as unknown as PerformanceEntryList });
    expect(navigationKind(entries('reload'))).toBe('reload');
    expect(navigationKind(entries('back_forward'))).toBe('back_forward');
    expect(navigationKind(entries('navigate'))).toBe('navigate');
    expect(navigationKind({ getEntriesByType: () => [] })).toBe('navigate');
    expect(navigationKind(undefined)).toBe('navigate');
    expect(GAME_PARAM).toBe(FEED_GAME_PARAM);
  });
});

describe('session: the feed-order record', () => {
  const plan = (extra: Partial<FeedPlan> = {}): FeedPlan => ({ algo: SHUFFLE_ALGO, mode: PERSONALIZED, seed: 123, seen: [], ...extra });

  it('applies the shuffle with the variety opening for a new player and the returning one after five seen games', () => {
    expect(applyPlan(GAMES, plan()).map((g) => g.id)).toEqual(orderFeed(GAMES, { seed: 123, isNewPlayer: true }).map((g) => g.id));
    const seen = ['a1', 'a2', 'b1', 'b2', 'c1'];
    expect(applyPlan(GAMES, plan({ seen })).map((g) => g.id)).toEqual(orderFeed(GAMES, { seed: 123, isNewPlayer: false, seen }).map((g) => g.id));
  });

  it('records the rule, the mode, the seed, the catalog’s hash and the opening; seen and linked only when they apply', () => {
    expect(feedOrderData(GAMES, plan())).toEqual({ algo: 'shuffle-v1', mode: 'personalized', seed: 123, catalog: catalogHash(GAMES), opening: 'variety', seen: undefined, linked: undefined });
    expect(feedOrderData(GAMES, plan({ seen: ['a1', 'a2', 'b1', 'b2', 'c1', 'gone'], first: 'c3' }))).toMatchObject({ opening: 'returning', seen: 5, linked: true });
    expect(feedOrderData(GAMES, plan({ first: 'not-in-catalog' })).linked).toBeUndefined();
    expect(feedOrderData(GAMES, plan({ algo: HAND_ALGO, seen: ['a1'], first: 'c3' }))).toMatchObject({ algo: 'hand', opening: 'variety', seen: undefined, linked: undefined });
  });

  it('is tracked once per tracker (one per app open), a valid event well under the byte budget', () => {
    const events = testTracker();
    const data = feedOrderData(GAMES, plan({ seed: 0xffff_ffff, seen: ['a1', 'a2', 'b1', 'b2', 'c1'], first: 'c3' }));
    const event = trackFeedOrder(events, data);
    expect(event).toMatchObject({ who: TEST_WHO, name: 'feed-order', data: { algo: 'shuffle-v1', seed: 0xffff_ffff, seen: 5, linked: true } });
    expect(event && 'game' in event).toBe(false);
    expect(validateEvent(event).ok).toBe(true);
    expect(eventBytes(event)).toBeLessThan(EVENT_MAX_BYTES);
    expect(trackFeedOrder(events, data), 'a second feed mount logs nothing').toBeNull();
    expect(named(events.recent(), 'feed-order')).toHaveLength(1);
    expect(trackFeedOrder(testTracker(), data), 'the next app open logs its own').not.toBeNull();
  });

  it('takes the player’s taste (step 20): the opening follows it, the record carries its code, the seed and the rest stay', () => {
    const tasted = planWithTaste(plan({ first: 'c3' }), { moods: ['silly'], time: 'couple' });
    expect(tasted).toEqual({ ...plan({ first: 'c3' }), taste: { moods: ['silly'], time: 'couple' } });
    expect(planWithTaste(tasted, undefined), 'no taste: the key goes').toEqual(plan({ first: 'c3' }));
    const games: OrderEntry[] = GAMES.map((g) => ({ ...g, tags: g.id === 'b3' ? ['silly'] : [], length: g.id.endsWith('1') ? 'short' : 'medium' }));
    expect(applyPlan(games, planWithTaste(plan(), { moods: ['silly'] }))[0]?.id, 'the one silly game first').toBe('b3');
    expect(applyPlan(games, planWithTaste(plan(), { moods: ['silly'] })).map((g) => g.id)).toEqual(orderFeed(games, { seed: 123, isNewPlayer: true, taste: { moods: ['silly'] } }).map((g) => g.id));
    expect(feedOrderData(games, tasted).taste).toBe(tasteCode({ moods: ['silly'], time: 'couple' }));
    expect(tasteOfCode(feedOrderData(games, tasted).taste ?? 0), 'the server reads it back').toEqual({ moods: ['silly'], time: 'couple' });
    expect(feedOrderData(games, planWithTaste(plan(), { moods: [], time: 'ten' })).taste, 'a taste that steers nothing is not recorded').toBeUndefined();
    expect(feedOrderData(games, { ...tasted, algo: HAND_ALGO }).taste, 'the hand order takes no taste').toBeUndefined();
    expect(applyPlan(games, { ...tasted, algo: HAND_ALGO })).toEqual(games);
  });

  it('logs feed-order again when a new taste changes the order within the app open (and only then)', () => {
    const events = testTracker();
    const plain = feedOrderData(GAMES, plan());
    const tasted = feedOrderData(GAMES, planWithTaste(plan(), { moods: ['aim'] }));
    expect(trackFeedOrder(events, plain)).not.toBeNull();
    expect(trackFeedOrder(events, plain)).toBeNull();
    expect(trackFeedOrder(events, tasted)).toMatchObject({ data: { taste: tasteCode({ moods: ['aim'] }) } });
    expect(trackFeedOrder(events, tasted)).toBeNull();
    expect(named(events.recent(), 'feed-order')).toHaveLength(2);
  });
});

describe('session: the Personalized feed setting (step 32)', () => {
  const plan = (extra: Partial<FeedPlan> = {}): FeedPlan => ({ algo: SHUFFLE_ALGO, mode: PERSONALIZED, seed: 123, seen: [], ...extra });
  const seen = ['a1', 'a2', 'b1', 'b2', 'c1'];
  const games: OrderEntry[] = GAMES.map((g) => ({ ...g, tags: g.id === 'b3' ? ['silly'] : [] }));

  it('plans the mode from the setting; the hand order is never personalized', () => {
    expect(planner()(memory(), { personalized: false }).mode).toBe(NON_PERSONALIZED);
    expect(planner()(memory()).mode).toBe(PERSONALIZED);
    expect(planner()(memory(), { search: '?order=hand' }).mode, 'the curated order uses nobody').toBe(NON_PERSONALIZED);
    expect(modeFor(SHUFFLE_ALGO, true)).toBe(PERSONALIZED);
    expect(modeFor(HAND_ALGO, true)).toBe(NON_PERSONALIZED);
    const base = plan({ seen });
    expect(planWithMode(base, true), 'unchanged: the same plan').toBe(base);
    expect(planWithMode(base, false)).toEqual({ ...base, mode: NON_PERSONALIZED });
    expect(planWithMode(planWithMode(base, false), true)).toEqual(base);
  });

  it('off: the seed’s first-visit order for everyone, the taste and the seen games ignored; the record says so', () => {
    const off = planWithMode(planWithTaste(plan({ seen }), { moods: ['silly'] }), false);
    const firstVisit = orderFeed(games, { seed: 123, isNewPlayer: true }).map((g) => g.id);
    expect(applyPlan(games, off).map((g) => g.id)).toEqual(firstVisit);
    expect(applyPlan(games, planWithTaste(plan({ seen }), { moods: ['silly'] })).map((g) => g.id), 'on, the same plan deals another order').not.toEqual(firstVisit);
    expect(feedOrderData(games, off)).toEqual({ algo: 'shuffle-v1', mode: 'non-personalized', seed: 123, catalog: catalogHash(games), opening: 'variety', seen: undefined, linked: undefined, taste: undefined });
    // A deep link still puts its game first: the link is not the player's history.
    expect(applyPlan(games, { ...off, first: 'c3' })[0]?.id).toBe('c3');
    expect(feedOrderData(games, { ...off, first: 'c3' }).linked).toBe(true);
  });

  it('a changed setting logs feed-order again within the app open', () => {
    const events = testTracker();
    expect(trackFeedOrder(events, feedOrderData(GAMES, plan()))).not.toBeNull();
    expect(trackFeedOrder(events, feedOrderData(GAMES, planWithMode(plan(), false)))).toMatchObject({ data: { mode: 'non-personalized' } });
    expect(named(events.recent(), 'feed-order').map((e) => e.data.mode)).toEqual(['personalized', 'non-personalized']);
  });
});

describe('session: the mood card’s answer after a few cards (v1.1 step 5)', () => {
  const TAGGED: OrderEntry[] = GAMES.map((g, i) => ({ ...g, tags: i % 3 === 0 ? ['aim'] : ['chill'], length: 'short' as const }));
  const AIM = { moods: ['aim' as const] };

  it('planWithTaste keeps tasteAt only with a taste that steers, after one card or more; the plan’s own by default', () => {
    const plan = planner()(memory());
    expect(planWithTaste(plan, AIM, 3)).toMatchObject({ taste: AIM, tasteAt: 3 });
    expect(planWithTaste(plan, AIM, 0)).not.toHaveProperty('tasteAt');
    expect(planWithTaste(plan, { moods: [] }, 3), 'nothing steers').not.toHaveProperty('tasteAt');
    expect(planWithTaste(plan, undefined, 3)).not.toHaveProperty('taste');
    expect(planWithTaste(plan, undefined, 3)).not.toHaveProperty('tasteAt');
    expect(planWithTaste({ ...plan, tasteAt: 3 }, AIM), 'the plan’s own (a reload)').toMatchObject({ tasteAt: 3 });
  });

  it('applyPlan keeps the cards before it and re-deals the rest; feed-order says where; not personalized, nothing of it counts', () => {
    const plan = planner()(memory());
    const base = applyPlan(TAGGED, plan);
    const re = applyPlan(TAGGED, planWithTaste(plan, AIM, 3));
    expect(re.slice(0, 3)).toEqual(base.slice(0, 3));
    expect(re).toEqual(retasteOrder(base, 3, AIM));
    const data = feedOrderData(TAGGED, planWithTaste(plan, AIM, 3));
    expect(data).toMatchObject({ taste: tasteCode(AIM), tasteAt: 3 });
    expect(validateEvent({ v: 1, id: 'A'.repeat(12), at: 1, who: TEST_WHO, session: 'S'.repeat(8), name: 'feed-order', data }).ok).toBe(true);
    expect(feedOrderData(TAGGED, planWithTaste(plan, AIM)).tasteAt, 'from the first card').toBeUndefined();
    const off = planWithMode(planWithTaste(plan, AIM, 3), false);
    expect(applyPlan(TAGGED, off)).toEqual(applyPlan(TAGGED, planWithMode(plan, false)));
    expect(feedOrderData(TAGGED, off)).not.toHaveProperty('tasteAt', 3);
  });

  it('the tab session remembers it (a reload deals the same); a new tab session starts without it', () => {
    const session = memory();
    const plan = planner()(session);
    expect(saveFeedTasteAt(3, session)).toBe(true);
    expect(readFeedSession(session)).toMatchObject({ seed: plan.seed, tasteAt: 3 });
    expect(planner()(session, { navigation: 'reload' }).tasteAt).toBe(3);
    expect(saveFeedTasteAt(undefined, session)).toBe(true);
    expect(readFeedSession(session)).not.toHaveProperty('tasteAt');
    expect(saveFeedTasteAt(3, memory()), 'no session to add it to').toBe(false);
    expect(planner()(memory()).tasteAt).toBeUndefined();
    session.setItem(FEED_SESSION_KEY, JSON.stringify({ seed: 1, seen: [], tasteAt: -2 }));
    expect(readFeedSession(session), 'an unreadable place is dropped').toEqual({ seed: 1, seen: [] });
  });
});

describe('a new game by Swipe And Play is shown to everyone (2026-12-22)', () => {
  const DAY = '2026-12-22';
  const fresh = (id: string, added: string, extra: Partial<OrderEntry> = {}): OrderEntry => ({ id, template: 'html5', source: 'submitted', studio: true, creatorHandle: HOUSE_HANDLE, added, ...extra });
  const NEWS = [fresh('u-new', '2026-12-21'), fresh('u-old', '2026-12-01'), fresh('u-player', '2026-12-22', { creatorHandle: 'ana_plays' })];
  const ALL = [...GAMES, ...NEWS];
  const ids = (games: readonly OrderEntry[]) => games.map((game) => game.id);
  const plan = (extra: Partial<FeedPlan> = {}): FeedPlan => ({ algo: SHUFFLE_ALGO, mode: PERSONALIZED, seed: 123, seen: [], day: DAY, ...extra });

  it('leads the feed for a new player, a returning one and a feed that is not personalized; every game still comes once', () => {
    for (const each of [plan(), plan({ seen: ids(GAMES) }), plan({ mode: NON_PERSONALIZED, seen: ['u-new'] })]) {
      const order = applyPlan(ALL, each);
      expect(order[0]?.id).toBe('u-new');
      expect(ids(order).sort()).toEqual(ids(ALL).sort());
    }
  });

  it('the rest keep the order they have without it; met in an earlier session, it has its ordinary place again', () => {
    const without = ALL.filter((game) => game.id !== 'u-new');
    expect(ids(applyPlan(ALL, plan())).slice(1)).toEqual(ids(applyPlan(without, plan())));
    const met = applyPlan(ALL, plan({ seen: ['u-new'] }));
    expect(met[0]?.id).not.toBe('u-new');
    expect(ids(met)).toEqual(ids(orderFeed(ALL, { seed: 123, isNewPlayer: true, seen: ['u-new'] })));
  });

  it('a link’s game stays first, the new one right after it; a link to the new one puts it first, once', () => {
    expect(ids(applyPlan(ALL, plan({ first: 'b2' }))).slice(0, 2)).toEqual(['b2', 'u-new']);
    const linked = ids(applyPlan(ALL, plan({ first: 'u-new' })));
    expect(linked[0]).toBe('u-new');
    expect(linked.filter((id) => id === 'u-new')).toHaveLength(1);
  });

  it('the cards already dealt never move when the mood card is answered', () => {
    const TAGS = ALL.map((game, i): OrderEntry => ({ ...game, tags: i % 2 ? ['aim'] : ['chill'] }));
    const before = applyPlan(TAGS, plan());
    for (const at of [1, 2, 3, 4]) {
      const after = applyPlan(TAGS, planWithTaste(plan(), { moods: ['aim'], time: 'couple' } as never, at));
      expect(ids(after).slice(0, at), `after ${at}`).toEqual(ids(before).slice(0, at));
      expect(ids(after).sort()).toEqual(ids(TAGS).sort());
    }
  });

  it('only the house account’s, for 14 days, the newest first and a few at once; never a remix or a game without a day', () => {
    expect(ids(houseNews(ALL, DAY))).toEqual(['u-new']);
    expect(ids(houseNews(ALL, '2027-01-03'))).toEqual(['u-new']);
    expect(houseNews(ALL, '2027-01-04')).toEqual([]);
    expect(ids(houseNews([fresh('u-tomorrow', '2026-12-23')], DAY)), 'a clock a little behind').toEqual(['u-tomorrow']);
    expect(houseNews([fresh('u-later', '2026-12-24')], DAY)).toEqual([]);
    const many = ['2026-12-18', '2026-12-20', '2026-12-19', '2026-12-21', '2026-12-17'].map((day, i) => fresh(`u-${i}`, day));
    expect(ids(houseNews(many, DAY))).toEqual(['u-3', 'u-1', 'u-2', 'u-0']);
    expect(houseNews(many, DAY)).toHaveLength(HOUSE_NEW_MAX);
    expect(houseNews([{ id: 'h', template: 'html5', creatorHandle: HOUSE_HANDLE }, fresh('u-r', DAY, { remix: { of: 'a1', inFeed: true } as never })], DAY)).toEqual([]);
  });

  it('the hand order stays the hand order', () => {
    expect(ids(applyPlan(ALL, plan({ algo: HAND_ALGO })))).toEqual(ids(ALL));
  });
});
