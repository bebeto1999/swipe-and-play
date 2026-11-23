import { describe, expect, it, vi } from 'vitest';
import { tasteCode } from '@sap/shared';
import type { CatalogEntry } from '../catalog/catalog';
import { createCloudSession } from '../supabase/session';
import { fakeSupabase, memoryKeyValue } from '../test/supabase';
import {
  FEED_PAGE_SIZE,
  FEED_RPC,
  RANKED_ALGO,
  RANKED_KEY,
  createDeal,
  cursorAfter,
  dealFor,
  dealKey,
  feedNextArgs,
  parseRankedPage,
  rankedOrder,
  rankedRequest,
  supabaseFeedNext,
  wantsRanking,
  type FeedNext,
  type FeedNextRequest,
  type RankedPage,
  type Timers,
} from './ranked';
import { applyPlan, type FeedPlan } from './session';

const entry = (id: string, template: string): CatalogEntry => ({ id, template, title: id, creator: 'Test', tags: [], length: 'short', url: `/catalog/${id}.json` });
const CATALOG: CatalogEntry[] = [
  entry('a1', 'tap-timing'),
  entry('a2', 'tap-timing'),
  entry('b1', 'runner'),
  entry('b2', 'runner'),
  entry('c1', 'flick'),
  entry('c2', 'flick'),
];
const PLAN: FeedPlan = { algo: 'shuffle-v1', mode: 'personalized', seed: 7, seen: [] };

const page = (games: string[], more: Partial<RankedPage> = {}): RankedPage => ({
  cards: games.map((game, i) => ({ game, slot: i === 0 ? 'opening' : 'ranked', score: 0.1 * (i + 1) })),
  cursor: `v1:${games.join(',')}`,
  done: false,
  opening: true,
  ...more,
});

/** A promise to resolve or reject by hand. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

/** Timers fired by hand: `fire()` runs every pending callback. */
function manualTimers(): Timers & { fire(): void; pending(): number } {
  const callbacks = new Map<number, () => void>();
  let id = 0;
  return {
    set(callback) {
      id += 1;
      callbacks.set(id, callback);
      return id;
    },
    clear(handle) {
      callbacks.delete(handle as number);
    },
    fire() {
      const now = [...callbacks.values()];
      callbacks.clear();
      for (const callback of now) callback();
    },
    pending: () => callbacks.size,
  };
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('ranked: the feed API’s pages', () => {
  it('reads a page: cards with their slot and score, the cursor, done and the opening', () => {
    const read = parseRankedPage({ v: 1, cards: [{ game: 'a1', slot: 'explore', score: 0.0987, position: 0 }], cursor: 'v1:a1', done: false, opening: true, personalized: true });
    expect(read).toEqual({ cards: [{ game: 'a1', slot: 'explore', score: 0.0987 }], cursor: 'v1:a1', done: false, opening: true });
  });

  it('is lenient inside a page (an unknown slot reads as ranked, a repeated card once, a bad score as 0) and strict about its shape', () => {
    const read = parseRankedPage({ cards: [{ game: 'a1', slot: 'promoted', score: -2 }, { game: 'a1', slot: 'ranked', score: 1 }, { slot: 'ranked' }, null], cursor: 'v1:a1', done: true });
    expect(read.cards).toEqual([{ game: 'a1', slot: 'ranked', score: 0 }]);
    expect(read.opening).toBe(false);
    expect(() => parseRankedPage(null)).toThrow();
    expect(() => parseRankedPage([])).toThrow();
    expect(() => parseRankedPage({ cards: [], done: true })).toThrow(/cursor/);
  });

  it('asks with the plan: personalized unless Settings says otherwise, the picks only when personalized and steering, the deep link', () => {
    expect(rankedRequest(PLAN)).toEqual({ personalized: true, seed: 7 });
    expect(rankedRequest({ ...PLAN, first: 'b2', taste: { moods: ['aim'] } })).toEqual({ personalized: true, seed: 7, first: 'b2', taste: 16 });
    expect(rankedRequest({ ...PLAN, mode: 'non-personalized', taste: { moods: ['aim'] } }), 'not personalized: no picks').toEqual({ personalized: false, seed: 7 });
    expect(rankedRequest({ ...PLAN, taste: { moods: [], time: 'ten' } }), 'a taste that does not steer is not sent').toEqual({ personalized: true, seed: 7 });
    expect(feedNextArgs({ cursor: null, size: 10, personalized: false, seed: 3 })).toEqual({ after_cursor: null, page_size: 10, personalized: false, seed: 3, first_game: null, taste: null });
  });

  it('a new seed, mode, deep link or set of picks is a new deal; the hand order is never ranked', () => {
    const keys = new Set([dealKey(PLAN), dealKey({ ...PLAN, seed: 8 }), dealKey({ ...PLAN, mode: 'non-personalized' }), dealKey({ ...PLAN, first: 'a1' }), dealKey({ ...PLAN, taste: { moods: ['aim'] } })]);
    expect(keys.size).toBe(5);
    expect(dealKey({ ...PLAN, seen: ['a1'] }), 'the seen games are the server’s business').toBe(dealKey(PLAN));
    expect(wantsRanking(PLAN)).toBe(true);
    expect(wantsRanking({ ...PLAN, algo: 'hand', mode: 'non-personalized' })).toBe(false);
  });
});

describe('ranked: feed_next through Supabase', () => {
  it('waits for the guest’s anonymous session, then calls the RPC with its named arguments', async () => {
    const rpc = vi.fn((_fn: string, _args: Record<string, unknown>, _user: string) => ({ data: { cards: [{ game: 'a1', slot: 'ranked', score: 0.2 }], cursor: 'v1:a1', done: true, opening: false } }));
    const server = fakeSupabase({ rpc });
    const session = createCloudSession({ client: async () => server.client, guestId: () => 'guest-1', storage: memoryKeyValue() });
    const next = supabaseFeedNext({ client: async () => server.client, session });
    const result = await next({ cursor: 'v1:x', size: 10, personalized: true, seed: 42, first: 'a1', taste: 16 });
    expect(server.auth.signInAnonymously).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith(FEED_RPC, { after_cursor: 'v1:x', page_size: 10, personalized: true, seed: 42, first_game: 'a1', taste: 16 }, 'user-1');
    expect(result).toEqual({ cards: [{ game: 'a1', slot: 'ranked', score: 0.2 }], cursor: 'v1:a1', done: true, opening: false });
  });

  it('rejects on a refusal, and an auth failure resets the session for the next try', async () => {
    const server = fakeSupabase({ session: { id: 'user-9', anonymous: true } });
    const session = { ready: vi.fn(async () => undefined), reset: vi.fn() };
    const next = supabaseFeedNext({ client: async () => server.client, session });
    await expect(next({ cursor: null, size: 10, personalized: true, seed: 1 })).rejects.toThrow(/not found/);
    expect(session.reset).not.toHaveBeenCalled();
    server.setRespond((call) => (call.op === 'rpc' ? { error: { message: 'JWT expired', code: 'PGRST301' }, status: 401 } : undefined));
    await expect(next({ cursor: null, size: 10, personalized: true, seed: 1 })).rejects.toThrow(/JWT expired/);
    expect(session.reset).toHaveBeenCalledTimes(1);
  });
});

describe('ranked: a session’s deal', () => {
  it('waits for the first page, then holds it (kept for a reload in the tab)', async () => {
    const first = deferred<RankedPage>();
    const next = vi.fn<FeedNext>(() => first.promise);
    const storage = memoryKeyValue();
    const deal = createDeal({ next, request: rankedRequest(PLAN), key: 'k1', storage, timers: manualTimers() });
    const seen = vi.fn();
    deal.subscribe(seen);
    expect(deal.state()).toEqual({ status: 'waiting' });
    expect(next).toHaveBeenCalledWith({ cursor: null, size: FEED_PAGE_SIZE, personalized: true, seed: 7 });
    first.resolve(page(['b1', 'a1', 'c1']));
    await flush();
    expect(deal.state()).toMatchObject({ status: 'ranked', cards: [{ game: 'b1' }, { game: 'a1' }, { game: 'c1' }], cursor: 'v1:b1,a1,c1', done: false, opening: true, loading: false, failed: false });
    expect(seen).toHaveBeenCalledTimes(1);
    expect(JSON.parse(storage.map.get(RANKED_KEY) ?? '{}')).toMatchObject({ key: 'k1', cursor: 'v1:b1,a1,c1' });

    // A reload in the tab: the same deal comes back without a request; another deal asks afresh.
    const again = vi.fn<FeedNext>(() => new Promise(() => undefined));
    expect(createDeal({ next: again, request: rankedRequest(PLAN), key: 'k1', storage }).state()).toMatchObject({ status: 'ranked', cursor: 'v1:b1,a1,c1' });
    expect(again).not.toHaveBeenCalled();
    expect(createDeal({ next: again, request: rankedRequest(PLAN), key: 'k2', storage, timers: manualTimers() }).state()).toEqual({ status: 'waiting' });
    expect(again).toHaveBeenCalledTimes(1);
  });

  it('falls back to the device’s order for good when the first page fails or is late (a late answer is ignored)', async () => {
    const failing = createDeal({ next: () => Promise.reject(new Error('offline')), request: rankedRequest(PLAN), key: 'k', storage: null, timers: manualTimers() });
    await flush();
    expect(failing.state()).toEqual({ status: 'local' });

    const late = deferred<RankedPage>();
    const timers = manualTimers();
    const slow = createDeal({ next: () => late.promise, request: rankedRequest(PLAN), key: 'k', storage: null, timers });
    timers.fire();
    await flush();
    expect(slow.state()).toEqual({ status: 'local' });
    late.resolve(page(['a1']));
    await flush();
    expect(slow.state(), 'the feed already shows the device’s order').toEqual({ status: 'local' });
    slow.more();
    expect(slow.state()).toEqual({ status: 'local' });
  });

  it('pages on: one request at a time, new cards appended (a repeat dropped), done when the server is', async () => {
    const pages = [deferred<RankedPage>(), deferred<RankedPage>(), deferred<RankedPage>()];
    let call = 0;
    const next = vi.fn<FeedNext>(() => (pages[call++] as ReturnType<typeof deferred<RankedPage>>).promise);
    const deal = createDeal({ next, request: rankedRequest(PLAN), key: 'k', storage: null, timers: manualTimers() });
    pages[0]?.resolve(page(['a1', 'b1']));
    await flush();
    deal.more();
    deal.more();
    expect(next).toHaveBeenCalledTimes(2);
    expect((next.mock.calls[1]?.[0] as FeedNextRequest).cursor).toBe('v1:a1,b1');
    expect(deal.state()).toMatchObject({ loading: true });
    pages[1]?.resolve(page(['b1', 'c1', 'a2'], { cursor: 'v1:a1,b1,c1,a2' }));
    await flush();
    expect(deal.state()).toMatchObject({ status: 'ranked', loading: false, done: false, cursor: 'v1:a1,b1,c1,a2' });
    const state = deal.state();
    expect(state.status === 'ranked' ? state.cards.map((card) => card.game) : []).toEqual(['a1', 'b1', 'c1', 'a2']);
    deal.more();
    pages[2]?.resolve(page(['c2'], { done: true }));
    await flush();
    expect(deal.state()).toMatchObject({ done: true });
    deal.more();
    expect(next).toHaveBeenCalledTimes(3);
  });

  it('a later page that fails or is late marks the deal failed (the device’s order follows); a page with nothing new ends it', async () => {
    const timers = manualTimers();
    let answer: () => Promise<RankedPage> = () => Promise.resolve(page(['a1']));
    const deal = createDeal({ next: () => answer(), request: rankedRequest(PLAN), key: 'k', storage: null, timers });
    await flush();
    answer = () => new Promise(() => undefined);
    deal.more();
    timers.fire();
    await flush();
    expect(deal.state()).toMatchObject({ status: 'ranked', failed: true, loading: false });

    const empty = createDeal({ next: vi.fn<FeedNext>().mockResolvedValueOnce(page(['a1'])).mockResolvedValueOnce(page(['a1'])), request: rankedRequest(PLAN), key: 'k', storage: null, timers: manualTimers() });
    await flush();
    empty.more();
    await flush();
    expect(empty.state()).toMatchObject({ done: true, failed: false });
  });

  it('one deal per plan for a source: the feed and the grid (and a feed mounted again) share it', () => {
    const next = vi.fn<FeedNext>(() => new Promise(() => undefined));
    expect(dealFor(next, PLAN, { storage: null })).toBe(dealFor(next, { ...PLAN }, { storage: null }));
    expect(dealFor(next, { ...PLAN, seed: 9 }, { storage: null })).not.toBe(dealFor(next, PLAN, { storage: null }));
    expect(next).toHaveBeenCalledTimes(2);
  });
});

describe('ranked: the order over the catalog', () => {
  it('the dealt cards the catalog has, in order, with their slots; logged as ranked-v1 with the server’s opening', () => {
    const cards = [
      { game: 'c1', slot: 'opening' as const, score: 0.3 },
      { game: 'gone', slot: 'ranked' as const, score: 0.2 },
      { game: 'a2', slot: 'explore' as const, score: 0.1 },
    ];
    const ranked = rankedOrder(CATALOG, { ...PLAN, seen: ['a1', 'b1'], first: 'c1' }, cards, false, true);
    expect(ranked.games.map((game) => game.id)).toEqual(['c1', 'a2']);
    expect(ranked.slots.get('a2')).toEqual({ game: 'a2', slot: 'explore', score: 0.1 });
    expect(ranked.feedOrder).toMatchObject({ algo: RANKED_ALGO, mode: 'personalized', seed: 7, opening: 'variety', linked: true });
    expect(ranked.feedOrder).not.toHaveProperty('seen');
    expect(rankedOrder(CATALOG, PLAN, cards, false, false).feedOrder.opening).toBe('returning');
  });

  it('after a failed page the rest of the catalog follows in the device’s order', () => {
    const cards = [{ game: 'b2', slot: 'ranked' as const, score: 0.3 }];
    const ranked = rankedOrder(CATALOG, PLAN, cards, true, true);
    const local = applyPlan(CATALOG, PLAN).filter((game) => game.id !== 'b2');
    expect(ranked.games.map((game) => game.id)).toEqual(['b2', ...local.map((game) => game.id)]);
    expect(ranked.slots.size).toBe(1);
  });
});

describe('ranked: the mood card’s answer re-deals the rest (v1.1 step 5)', () => {
  const AIM = { moods: ['aim' as const] };
  const TASTED: FeedPlan = { ...PLAN, taste: AIM, tasteAt: 3 };

  it('a deal of its own: the key says where the picks began; the request carries the picks', () => {
    expect(dealKey(TASTED)).toBe(`${dealKey({ ...PLAN, taste: AIM })}@3`);
    expect(dealKey({ ...PLAN, tasteAt: 3 }), 'no taste: no place').toBe(dealKey(PLAN));
    expect(rankedRequest(TASTED)).toMatchObject({ taste: tasteCode(AIM) });
    expect(cursorAfter([{ game: 'b1', slot: 'opening', score: 1 }, { game: 'a1', slot: 'opening', score: 1 }])).toBe('v1:b1,a1');
  });

  it('keeps the cards before the card and asks the server at once for the rest after them, with the picks; a failure keeps them and the device deals the rest', async () => {
    const kept = page(['b1', 'a1', 'c1']).cards;
    const asked = deferred<RankedPage>();
    const next = vi.fn<FeedNext>(() => asked.promise);
    const deal = createDeal({ next, request: rankedRequest(TASTED), key: dealKey(TASTED), storage: null, timers: manualTimers(), keep: { cards: kept, opening: true } });
    expect(deal.state(), 'no waiting: the feed keeps showing').toMatchObject({ status: 'ranked', cards: kept, cursor: 'v1:b1,a1,c1', loading: true, opening: true });
    expect(next).toHaveBeenCalledWith({ cursor: 'v1:b1,a1,c1', size: FEED_PAGE_SIZE, personalized: true, seed: 7, taste: tasteCode(AIM) });
    asked.resolve(page(['c2', 'a1', 'b2']));
    await flush();
    expect(deal.state()).toMatchObject({ status: 'ranked', loading: false, done: false });
    expect((deal.state() as { cards: readonly { game: string }[] }).cards.map((c) => c.game), 'nothing twice').toEqual(['b1', 'a1', 'c1', 'c2', 'b2']);

    const failing = createDeal({ next: () => Promise.reject(new Error('offline')), request: rankedRequest(TASTED), key: 'x', storage: null, timers: manualTimers(), keep: { cards: kept, opening: true } });
    await flush();
    expect(failing.state()).toMatchObject({ status: 'ranked', cards: kept, failed: true });
    expect(rankedOrder(CATALOG, TASTED, kept, true, true).games.map((g) => g.id).slice(0, 3), 'the dealt cards stay, the rest from the device').toEqual(['b1', 'a1', 'c1']);
    expect(createDeal({ next, request: rankedRequest(TASTED), key: 'y', storage: null, keep: null }).state(), 'the first deal was the device’s: so is this one').toEqual({ status: 'local' });
  });

  it('dealFor continues the plan’s deal without the picks: its first cards, then the server’s with the picks', async () => {
    const calls: FeedNextRequest[] = [];
    const next: FeedNext = async (request) => {
      calls.push(request);
      return request.cursor === null ? page(['b1', 'a1', 'c1', 'b2', 'a2', 'c2'], { done: true }) : page(['c2', 'a2', 'b2'], { done: true });
    };
    const storage = memoryKeyValue();
    const base = dealFor(next, PLAN, { storage, timers: manualTimers() });
    await flush();
    expect(base.state()).toMatchObject({ status: 'ranked' });
    const tasted = dealFor(next, TASTED, { storage, timers: manualTimers() });
    expect(tasted).not.toBe(base);
    await flush();
    expect(calls.at(-1)).toMatchObject({ cursor: 'v1:b1,a1,c1', taste: tasteCode(AIM) });
    expect((tasted.state() as { cards: readonly { game: string }[] }).cards.map((c) => c.game)).toEqual(['b1', 'a1', 'c1', 'c2', 'a2', 'b2']);
    expect(dealFor(next, TASTED, { storage }), 'one deal per plan').toBe(tasted);
    expect(JSON.parse(storage.map.get(RANKED_KEY) ?? '{}')).toMatchObject({ key: dealKey(TASTED) });
  });
});
