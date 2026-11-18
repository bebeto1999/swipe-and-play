import { describe, expect, it, vi } from 'vitest';
import { REPORT_NOTE_MAX, REPORT_REASONS } from '@sap/shared';
import type { KeyValueStore } from '../identity/guest';
import { HIDDEN_MAX, REPORT_QUEUE_MAX, createReportsStore, parseReports, reportsKey, type QueuedReport, type ReportsSync } from './reports';
import { withoutHidden } from './useReports';

function memory(): KeyValueStore & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (key) => data.get(key) ?? null, setItem: (key, value) => void data.set(key, value) };
}

const OWNER = 'guest-under-test';
const make = (extra: Parameters<typeof createReportsStore>[0] = {}) => {
  let t = 1_763_500_000_000;
  let n = 0;
  return createReportsStore({ storage: memory(), owner: () => OWNER, now: () => (t += 1000), id: () => `r${(n += 1)}`, ...extra });
};

describe('reports and hidden games (step 32)', () => {
  it('a report hides the game at once and queues the reason with the note; every reason is accepted', () => {
    const storage = memory();
    const store = make({ storage });
    const heard = vi.fn();
    store.subscribe(heard);
    const queued = store.report('dune-dash', 'scary', '  the monster jumps out  ');
    expect(queued).toMatchObject({ id: 'r1', game: 'dune-dash', reason: 'scary', note: 'the monster jumps out' });
    expect(store.isHidden('dune-dash')).toBe(true);
    expect(store.hiddenIds().has('dune-dash')).toBe(true);
    expect(store.hidden().map((h) => h.game)).toEqual(['dune-dash']);
    expect(store.queue()).toEqual([queued]);
    expect(heard).toHaveBeenCalledTimes(1);
    for (const reason of REPORT_REASONS) expect(store.report(`game-${reason}`, reason), reason).not.toBeNull();
    expect(store.hidden()[0]?.game, 'newest first').toBe('game-other');
    // Kept on the device for the next load, note and all (nowhere else).
    const nextLoad = createReportsStore({ storage, owner: () => OWNER });
    expect(nextLoad.isHidden('dune-dash')).toBe(true);
    expect(nextLoad.queue()[0]?.note).toBe('the monster jumps out');
    expect(JSON.parse(storage.data.get(reportsKey(OWNER)) ?? '{}')).toMatchObject({ v: 1 });
  });

  it('caps the note at 200 characters and drops an empty one', () => {
    const store = make();
    expect(store.report('a', 'other', 'x'.repeat(REPORT_NOTE_MAX + 50))?.note).toHaveLength(REPORT_NOTE_MAX);
    expect(store.report('b', 'other', '   ')).not.toHaveProperty('note');
    expect(store.report('c', 'broken')).not.toHaveProperty('note');
  });

  it('refuses a report without a game or with an unknown reason', () => {
    const store = make();
    expect(store.report('', 'broken')).toBeNull();
    expect(store.report('dune-dash', 'boring' as never)).toBeNull();
    expect(store.hidden()).toEqual([]);
    expect(store.queue()).toEqual([]);
  });

  it('unhide shows the game again and keeps its report queued (the report is about the game)', () => {
    const store = make();
    store.report('dune-dash', 'broken');
    store.report('moon-hop', 'copied');
    expect(store.unhide('dune-dash')).toBe(true);
    expect(store.unhide('dune-dash'), 'not hidden any more').toBe(false);
    expect(store.isHidden('dune-dash')).toBe(false);
    expect(store.hidden().map((h) => h.game)).toEqual(['moon-hop']);
    expect(store.queue().map((r) => r.game)).toEqual(['dune-dash', 'moon-hop']);
  });

  it('keeps the same hidden set between changes (cheap list filters) and filters lists by it', () => {
    const store = make();
    const empty = store.hiddenIds();
    expect(store.hiddenIds()).toBe(empty);
    const games = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    expect(withoutHidden(games, empty), 'nothing hidden: the same list').toBe(games);
    store.report('b', 'sexual');
    const hidden = store.hiddenIds();
    expect(hidden).not.toBe(empty);
    expect(store.hiddenIds()).toBe(hidden);
    expect(withoutHidden(games, hidden).map((g) => g.id)).toEqual(['a', 'c']);
    expect(withoutHidden([{ id: 'a' }], hidden).map((g) => g.id)).toEqual(['a']);
  });

  it('keeps the newest reports and hidden games within their caps', () => {
    const store = make();
    for (let i = 0; i < REPORT_QUEUE_MAX + 5; i += 1) store.report(`g${i}`, 'other');
    expect(store.queue()).toHaveLength(REPORT_QUEUE_MAX);
    expect(store.queue()[0]?.game).toBe('g5');
    expect(HIDDEN_MAX).toBeGreaterThanOrEqual(REPORT_QUEUE_MAX);
    expect(store.hidden()).toHaveLength(REPORT_QUEUE_MAX + 5);
  });

  it('sends the queue through the review seam (step 33) and lets it go once stored; a failure keeps it', async () => {
    const pushed: unknown[] = [];
    let fail = true;
    const sync: ReportsSync = {
      push: vi.fn(async (owner: string, reports: readonly QueuedReport[]) => {
        if (fail) throw new Error('offline');
        pushed.push([owner, reports.map((r) => r.id)]);
      }),
    };
    const store = make({ sync });
    store.report('dune-dash', 'hateful', 'mean words');
    expect(sync.push).toHaveBeenCalledTimes(1);
    expect(await store.flush(), 'the push in flight failed').toBe(false);
    expect(store.queue(), 'kept for the next try').toHaveLength(1);
    fail = false;
    expect(await store.flush()).toBe(true);
    expect(pushed).toEqual([[OWNER, ['r1']]]);
    expect(store.queue()).toEqual([]);
    expect(store.isHidden('dune-dash'), 'still hidden here').toBe(true);
    expect(await make().flush(), 'no sync: nothing goes').toBe(false);
  });

  it('moves a former owner’s hidden games and reports to the account (step 24), once', () => {
    const storage = memory();
    let who = 'guest-1';
    const store = createReportsStore({ storage, owner: () => who, id: () => `id-${who}` });
    store.report('dune-dash', 'broken');
    who = 'account-1';
    store.report('moon-hop', 'scary');
    expect(store.adopt('guest-1')).toBe(1);
    expect(store.hidden().map((h) => h.game).sort()).toEqual(['dune-dash', 'moon-hop']);
    expect(store.queue().map((r) => r.game).sort()).toEqual(['dune-dash', 'moon-hop']);
    expect(createReportsStore({ storage, owner: () => 'guest-1' }).hidden(), 'the guest’s record moved').toEqual([]);
    expect(store.adopt('guest-1'), 'nothing left to move').toBe(0);
  });

  it('clear takes every hidden game and queued report of the owner', () => {
    const store = make();
    store.report('dune-dash', 'broken', 'note');
    store.clear();
    expect(store.hidden()).toEqual([]);
    expect(store.queue()).toEqual([]);
  });

  it('reads back only well-formed records', () => {
    expect(parseReports(null)).toBeNull();
    expect(parseReports('nope')).toBeNull();
    const parsed = parseReports(JSON.stringify({ hidden: { a: 1, '': 2, b: 'x' }, queue: [{ id: 'r', game: 'a', reason: 'broken', at: 1, note: 'n' }, { id: 'r2', game: 'a', reason: 'boring', at: 1 }, 7] }));
    expect(parsed).toEqual({ hidden: { a: 1 }, queue: [{ id: 'r', game: 'a', reason: 'broken', note: 'n', at: 1 }] });
  });
});
