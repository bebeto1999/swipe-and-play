import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SapEvent } from '@sap/shared';
import { sessionResults } from '../abtest/results';
import { memoryKeyValue } from '../test/supabase';
import { ARCHIVED_NAMES, SENT_KEY, archivingSink, createSentArchive } from './archive';
import { chooseSink } from './app';
import { createDevSink } from './sink';

const T = Date.UTC(2026, 10, 18, 12, 0, 0);
let n = 0;

afterEach(() => {
  localStorage.clear();
});
const ev = (name: string, data: Record<string, unknown> = {}, game?: string, at = T + (n += 1) * 1000): SapEvent =>
  ({ v: 1, id: `evt${String(n).padStart(9, '0')}`, at, who: 'guest-under-test', session: 'sessAB01', ...(game ? { game, template: 'tap-timing' } : {}), name, data }) as SapEvent;

/** One swipe-arm session: open, arm, the feed, two cards seen, two plays (one held, one quick exit). */
function session(): SapEvent[] {
  return [
    ev('app-open', { visit: 'first', arm: 'swipe' }),
    ev('variant', { arm: 'swipe', how: 'assigned' }),
    ev('feed-order', { algo: 'shuffle-v1', mode: 'personalized', seed: 7, catalog: 'abcdef12', opening: 'variety' }),
    ev('impression', { position: 0 }, 'neon-metronome'),
    ev('play-start', {}, 'neon-metronome'),
    ev('hold-20s', {}, 'neon-metronome'),
    ev('play-exit', { reason: 'over', secondsPlayed: 31.2, exitSecond: 31, heldPast20s: true }, 'neon-metronome'),
    ev('impression', { position: 1, warm: true }, 'dune-dash'),
    ev('play-start', {}, 'dune-dash'),
    ev('play-exit', { reason: 'swipe', secondsPlayed: 2.1, exitSecond: 2, swipeOutUnder5s: true }, 'dune-dash'),
    ev('like', {}, 'dune-dash'),
  ];
}

describe('the sent archive', () => {
  it('keeps what the results page reads, enough for the same numbers', async () => {
    const storage = memoryKeyValue();
    const all = session();
    const sink = archivingSink(createDevSink({ log: null }), createSentArchive({ storage }));
    await sink.send(all.slice(0, 5));
    await sink.send(all.slice(5));
    const kept = sink.delivered();
    expect(kept.every((e) => (ARCHIVED_NAMES as readonly string[]).includes(e.name))).toBe(true);
    expect(kept.some((e) => e.name === 'impression' || e.name === 'like')).toBe(false);
    expect(sessionResults(kept)).toEqual(sessionResults(all));
    expect(sessionResults(kept)[0]).toMatchObject({ arm: 'swipe', plays: 2, games: 2, held: 1, quick: 1 });
    expect(sink.batches).toBe(2);
    // It survives the page: another archive on the same storage reads it.
    expect(createSentArchive({ storage }).delivered().map((e) => e.id)).toEqual(kept.map((e) => e.id));
  });

  it('copies nothing when the sink refused the batch', async () => {
    const storage = memoryKeyValue();
    const failing = { send: vi.fn(async () => Promise.reject(new Error('offline'))) };
    const sink = archivingSink(failing, createSentArchive({ storage }));
    await expect(sink.send(session())).rejects.toThrow('offline');
    expect(sink.delivered()).toEqual([]);
    expect(storage.getItem(SENT_KEY)).toBeNull();
  });

  it('keeps the newest events up to its cap, once each', () => {
    const archive = createSentArchive({ storage: memoryKeyValue(), keep: 3 });
    const batch = [ev('play-start', {}, 'a-game'), ev('play-start', {}, 'b-game'), ev('play-start', {}, 'c-game'), ev('play-start', {}, 'd-game')];
    archive.add(batch);
    archive.add(batch.slice(2));
    expect(archive.delivered().map((e) => e.game)).toEqual(['b-game', 'c-game', 'd-game']);
    archive.clear();
    expect(archive.delivered()).toEqual([]);
  });

  it('lives under a sap: key, so Clear everything removes it', () => {
    expect(SENT_KEY.startsWith('sap:')).toBe(true);
  });
});

describe('chooseSink', () => {
  it('archives the Supabase sink when there is one, else the dev sink in dev, else none', async () => {
    const cloudSink = { send: vi.fn(async () => {}) };
    const chosen = chooseSink({ cloudSink, dev: true, log: false });
    await chosen?.send(session());
    expect(cloudSink.send).toHaveBeenCalledTimes(1);
    expect(chosen?.delivered().length).toBeGreaterThan(0);
    expect(chooseSink({ cloudSink: null, dev: true, log: false })).not.toBeNull();
    expect(chooseSink({ cloudSink: null, dev: false, log: false })).toBeNull();
  });
});
