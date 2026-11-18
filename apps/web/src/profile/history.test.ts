import { describe, expect, it, vi } from 'vitest';
import { createPerf } from '../perf/perf';
import { HISTORY_MAX, createHistoryStore, historyKey, parseHistory, type HistoryStore, type HistorySync, type PlayRecord } from './history';

// The play history (step 30) without React: a memory or fake storage, a fixed owner and clock. The
// card feeds it from the perf ring (`started` at Play beside `playStarted`, `ended` with the exit
// `playExited` returns), so the scripted runs below go through a real ring with a fake clock: the
// time recorded is the ring's own, pauses excluded, exactly what `play-exit` carries.

function fakeStorage(seed: Record<string, string> = {}) {
  const data = new Map(Object.entries(seed));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
    removeItem: (key: string) => void data.delete(key),
  };
}

function setup(options: { storage?: ReturnType<typeof fakeStorage> | null; owner?: () => string; sync?: HistorySync; max?: number } = {}) {
  let t = 1_700_000_000_000;
  const now = () => t;
  const perf = createPerf({ now, timeline: null, timers: { set: () => 0, clear: () => {} } });
  const history = createHistoryStore({ storage: options.storage === undefined ? null : options.storage, owner: options.owner ?? (() => 'guest-1'), now, sync: options.sync, max: options.max });
  /** One run as the card plays it: Play, the game's scores, pauses, then the exit (over by default) with the run's last score. */
  const run = (game: string, script: { play?: number; pause?: number; resume?: number; score?: number; reason?: 'over' | 'swipe' | 'escape' } = {}) => {
    perf.playStarted(game);
    history.started(game);
    t += (script.play ?? 10) * 1000;
    if (script.pause) {
      perf.playPaused(game);
      t += script.pause * 1000;
      perf.playResumed(game);
      t += (script.resume ?? 0) * 1000;
    }
    const exit = perf.playExited(game, script.reason ?? 'over', script.score === undefined ? {} : { score: script.score });
    if (!exit) throw new Error('no session');
    return history.ended(game, { seconds: exit.secondsPlayed, score: exit.score, held: exit.heldPast20s });
  };
  return { history, perf, run, tick: (ms: number) => void (t += ms), now };
}

describe('play history (step 30): recording runs', () => {
  it('a scripted run: first and last played, one play, the time without the pause, the score as the first best (not a new best)', () => {
    const { history, run, now } = setup();
    const start = now();
    const outcome = run('neon-metronome', { play: 8, pause: 30, resume: 4, score: 12 });
    expect(outcome?.newBest, 'the game’s first score is not a new best').toBe(false);
    expect(outcome?.prev).toBeUndefined();
    expect(history.get('neon-metronome')).toEqual({
      game: 'neon-metronome',
      first: start,
      last: now(),
      plays: 1,
      seconds: 12, // 8 + 4: the 30 s pause is not play
      best: { score: 12, at: now(), held: false },
    });
  });

  it('the best per game: a higher score beats it (with the one it beat), a lower or equal one does not; other games keep their own', () => {
    const { history, run } = setup();
    run('dune-dash', { score: 40 });
    const lower = run('dune-dash', { score: 30 });
    expect(lower).toMatchObject({ newBest: false, prev: 40 });
    const equal = run('dune-dash', { score: 40 });
    expect(equal?.newBest, 'a tie is not a new best').toBe(false);
    const higher = run('dune-dash', { play: 25, score: 55 });
    expect(higher).toMatchObject({ newBest: true, prev: 40 });
    expect(history.get('dune-dash')?.best).toMatchObject({ score: 55, held: true });
    expect(history.get('dune-dash')?.plays).toBe(4);
    expect(history.get('dune-dash')?.seconds).toBe(55);
    run('neon-metronome', { score: 3 });
    expect(history.get('neon-metronome')?.best?.score).toBe(3);
    expect(history.get('dune-dash')?.best?.score).toBe(55);
  });

  it('a zero is a score (beaten by any point); a run that reported none sets no best but its time counts', () => {
    const { history, run } = setup();
    run('pop-parade', { score: 0 });
    expect(history.get('pop-parade')?.best?.score).toBe(0);
    expect(run('pop-parade', { score: 1 })).toMatchObject({ newBest: true, prev: 0 });
    run('third-party', { play: 6 });
    expect(history.get('third-party')).toMatchObject({ plays: 1, seconds: 6 });
    expect(history.get('third-party')?.best).toBeUndefined();
  });

  it('the run’s last score counts whatever ended it (a swipe away, Escape), held past 20 s or not', () => {
    const { history, run } = setup();
    run('ring-of-fire', { play: 21, score: 9, reason: 'swipe' });
    expect(history.get('ring-of-fire')?.best).toMatchObject({ score: 9, held: true });
    run('ring-of-fire', { play: 3, score: 11, reason: 'escape' });
    expect(history.get('ring-of-fire')?.best).toMatchObject({ score: 11, held: false });
  });

  it('one exit per run: the ring returns nothing for a closed session, so the card records nothing twice', () => {
    const { history, perf, run } = setup();
    run('dune-dash', { score: 5 });
    expect(perf.playExited('dune-dash', 'swipe', { score: 99 })).toBeUndefined();
    expect(history.get('dune-dash')).toMatchObject({ plays: 1, seconds: 10, best: { score: 5 } });
  });

  it('lists the games last played first, the bests newest first, and counts the stats from the records only', () => {
    const { history, run, tick } = setup();
    run('a', { score: 1 });
    tick(1000);
    run('b', { play: 70 });
    tick(1000);
    run('c', { score: 7 });
    tick(1000);
    run('a', { score: 4 });
    expect(history.list().map((r) => r.game)).toEqual(['a', 'c', 'b']);
    expect(history.bests().map((r) => r.game)).toEqual(['a', 'c']);
    expect(history.stats()).toEqual({ games: 3, plays: 4, seconds: 100, bests: 2 });
  });

  it('ignores ids it cannot use', () => {
    const { history } = setup();
    expect(history.started('')).toBeNull();
    expect(history.ended('x'.repeat(129), { seconds: 1, held: false })).toBeNull();
    expect(history.list()).toEqual([]);
  });

  it('a run whose start is not on record (cleared meanwhile) still counts as one play', () => {
    const { history } = setup();
    expect(history.ended('dune-dash', { seconds: 4.26, score: 2, held: false })?.record).toMatchObject({ plays: 1, seconds: 4.3, best: { score: 2 } });
  });
});

describe('play history (step 30): storage, owners, pruning, clearing', () => {
  it('keeps one record per owner under sap:history:<owner>, readable by a new store (a reload); held only when true', () => {
    const storage = fakeStorage();
    let who = 'guest-1';
    const { history, run } = setup({ storage, owner: () => who });
    run('dune-dash', { score: 8 });
    const raw = JSON.parse(storage.data.get(historyKey('guest-1')) ?? 'null') as { v: number; games: Record<string, unknown> };
    expect(raw.v).toBe(1);
    expect(raw.games['dune-dash']).toEqual({ first: expect.any(Number), last: expect.any(Number), plays: 1, seconds: 10, best: { score: 8, at: expect.any(Number) } });
    expect(history.persisted()).toBe(true);
    const again = createHistoryStore({ storage, owner: () => 'guest-1' });
    expect(again.get('dune-dash')?.best?.score).toBe(8);

    who = 'guest-2';
    expect(history.list(), 'another owner starts empty').toEqual([]);
    run('neon-metronome', { score: 1 });
    expect([...storage.data.keys()].sort()).toEqual([historyKey('guest-1'), historyKey('guest-2')]);
    who = 'guest-1';
    expect(history.list().map((r) => r.game)).toEqual(['dune-dash']);
  });

  it('falls back to memory where storage refuses, and says so', () => {
    const refusing = { getItem: () => null, setItem: () => { throw new Error('quota'); }, removeItem: () => {} };
    const history = createHistoryStore({ storage: refusing, owner: () => 'g' });
    history.started('dune-dash');
    expect(history.get('dune-dash')?.plays).toBe(1);
    expect(history.persisted()).toBe(false);
  });

  it('reads a damaged record as far as it is sound', () => {
    expect(parseHistory('not json')).toBeNull();
    expect(parseHistory(null)).toBeNull();
    expect(parseHistory(JSON.stringify({ v: 1, games: { ok: { first: 1, last: 2, plays: 3, seconds: 4 }, bad: { first: 'x' }, half: { first: 1, last: 2, plays: 1, seconds: 1, best: { score: 'high' } } } }))).toEqual({
      ok: { game: 'ok', first: 1, last: 2, plays: 3, seconds: 4 },
      half: { game: 'half', first: 1, last: 2, plays: 1, seconds: 1 },
    });
  });

  it('keeps the newest HISTORY_MAX games by last play (200 by default)', () => {
    expect(HISTORY_MAX).toBe(200);
    const { history, tick } = setup({ max: 3 });
    for (const game of ['a', 'b', 'c', 'd', 'e']) {
      history.started(game);
      tick(1000);
    }
    expect(history.list().map((r) => r.game)).toEqual(['e', 'd', 'c']);
    history.started('c');
    tick(1000);
    history.started('f');
    expect(history.list().map((r) => r.game)).toEqual(['f', 'c', 'e']);
  });

  it('clear wipes the owner’s record from the device (and only that owner’s)', () => {
    const storage = fakeStorage();
    let who = 'guest-1';
    const { history, run } = setup({ storage, owner: () => who });
    run('dune-dash', { score: 3 });
    who = 'guest-2';
    run('neon-metronome', { score: 1 });
    const seen = vi.fn();
    history.subscribe(seen);
    history.clear();
    expect(seen).toHaveBeenCalled();
    expect(history.list()).toEqual([]);
    expect(history.stats()).toEqual({ games: 0, plays: 0, seconds: 0, bests: 0 });
    expect(storage.data.has(historyKey('guest-2'))).toBe(false);
    who = 'guest-1';
    expect(history.list().map((r) => r.game)).toEqual(['dune-dash']);
  });
});

describe('play history (step 30): the account seam', () => {
  function syncing() {
    const pushed: { owner: string; changes: PlayRecord[] }[] = [];
    const cleared: string[] = [];
    let fail = false;
    const sync: HistorySync = {
      push: vi.fn(async (owner: string, changes: readonly PlayRecord[]) => {
        if (fail) throw new Error('offline');
        pushed.push({ owner, changes: [...changes] });
      }),
      clear: vi.fn(async (owner: string) => {
        if (fail) throw new Error('offline');
        cleared.push(owner);
      }),
    };
    return { sync, pushed, cleared, failing: (on: boolean) => void (fail = on) };
  }

  it('pushes the changed games as whole records, the latest per game; nothing without a sync', async () => {
    const { sync, pushed } = syncing();
    const { history, run } = setup({ sync });
    run('dune-dash', { score: 4 });
    await history.flush();
    expect(pushed.at(-1)).toEqual({ owner: 'guest-1', changes: [history.get('dune-dash')] });
    expect(history.pending()).toEqual([]);
    expect(setup().history.pending(), 'no sync, nothing pending').toEqual([]);
  });

  it('a rejected push keeps the diff (coalesced per game) for the next flush', async () => {
    const { sync, pushed, failing } = syncing();
    const { history, run } = setup({ sync });
    failing(true);
    run('dune-dash', { score: 4 });
    run('dune-dash', { score: 6 });
    run('neon-metronome', { score: 1 });
    await history.flush();
    expect(history.pending().map((r) => [r.game, r.plays, r.best?.score])).toEqual([
      ['dune-dash', 2, 6],
      ['neon-metronome', 1, 1],
    ]);
    failing(false);
    expect(await history.flush()).toBe(true);
    expect(pushed.at(-1)?.changes.map((r) => r.game)).toEqual(['dune-dash', 'neon-metronome']);
    expect(history.pending()).toEqual([]);
  });

  it('clear drops the pending diff and asks the server to forget, again until it does', async () => {
    const { sync, cleared, failing } = syncing();
    const { history, run } = setup({ sync });
    failing(true);
    run('dune-dash', { score: 4 });
    history.clear();
    expect(history.pending()).toEqual([]);
    expect(await history.flush()).toBe(false);
    failing(false);
    expect(await history.flush()).toBe(true);
    expect(cleared).toEqual(['guest-1']);
  });

  it('merge unites the server’s copy field by field (earlier first, later last, larger counts, higher best) and pushes what only the device had', async () => {
    const { sync, pushed } = syncing();
    const { history, run } = setup({ sync });
    run('dune-dash', { play: 20, score: 9 });
    await history.flush();
    const ours = history.get('dune-dash')!;
    history.merge({
      'dune-dash': { game: 'dune-dash', first: ours.first - 1000, last: ours.last - 1000, plays: 5, seconds: 3, best: { score: 7, at: 1, held: false } },
      'moon-hop': { game: 'moon-hop', first: 10, last: 20, plays: 2, seconds: 30 },
    });
    expect(history.get('dune-dash')).toEqual({ ...ours, first: ours.first - 1000, plays: 5 });
    expect(history.get('moon-hop')).toMatchObject({ plays: 2, seconds: 30 });
    await history.flush();
    expect(pushed.at(-1)?.changes.map((r) => r.game), 'the server lacked the device’s time and best').toEqual(['dune-dash']);
  });

  it('adopt moves a guest’s records into the account at sign-in: counts added, the higher best, once', () => {
    const storage = fakeStorage();
    let who = 'guest-1';
    const { history, run } = setup({ storage, owner: () => who });
    run('dune-dash', { score: 4 });
    run('neon-metronome', { score: 2 });
    who = 'account-1';
    run('dune-dash', { score: 3 });
    const store: HistoryStore = history;
    expect(store.adopt('guest-1')).toBe(1);
    expect(store.get('dune-dash')).toMatchObject({ plays: 2, seconds: 20, best: { score: 4 } });
    expect(store.get('neon-metronome')?.plays).toBe(1);
    expect(storage.data.has(historyKey('guest-1')), 'the guest’s record moved').toBe(false);
    expect(store.adopt('guest-1'), 'a second call adds nothing').toBe(0);
    expect(store.adopt('account-1')).toBe(0);
  });
});

describe('play history: games that keep score (step 31)', () => {
  it('remembers that a game sent a live score, keeps it through storage, a merge and an adoption', () => {
    const storage = fakeStorage();
    let who = 'guest-1';
    const store = createHistoryStore({ storage, owner: () => who, now: () => 1_700_000_000_000 });
    store.started('pop-parade');
    store.ended('pop-parade', { seconds: 5, score: 0, held: false });
    expect(store.get('pop-parade')?.scored, 'only the over score: not yet').toBeUndefined();
    store.started('pop-parade');
    store.ended('pop-parade', { seconds: 5, score: 2, held: false, scored: true });
    store.started('pop-parade');
    store.ended('pop-parade', { seconds: 5, score: 0, held: false, scored: false });
    expect(store.get('pop-parade')?.scored, 'once kept, kept').toBe(true);
    expect(JSON.parse(storage.data.get(historyKey('guest-1')) ?? '{}').games['pop-parade'].scored).toBe(true);
    expect(parseHistory(JSON.stringify({ v: 1, games: { a: { first: 1, last: 1, plays: 1, seconds: 1, scored: 'yes' } } }))?.a?.scored).toBeUndefined();

    store.merge({ other: { game: 'other', first: 1, last: 2, plays: 1, seconds: 1, scored: true } });
    expect(store.get('other')?.scored).toBe(true);
    who = 'account-1';
    store.started('pop-parade');
    expect(store.adopt('guest-1')).toBe(1);
    expect(store.get('pop-parade')).toMatchObject({ plays: 4, scored: true });
  });
});
