import { afterEach, describe, expect, it } from 'vitest';
import type { TeaserCreator, TeaserRow } from '@sap/shared/teasers';
import type { TakenClip } from '../game/clip';
import { LAST_RUNS_KEPT, TEASERS_SEEN_KEY, allSeen, firstUnseen, forgetRunsForTests, keepRun, lastRun, teaserClipOk, teaserSeenStore } from './teaserState';

const clip = (ms: number, bytes = 1000): TakenClip => ({ blob: new Blob([new Uint8Array(bytes)], { type: 'video/webm' }), ms, type: 'video/webm', width: 480, height: 854, sound: true });

const row = (id: string): TeaserRow => ({ id, game: 'g', title: 'G', sticker: null, best: null, video: 'v', poster: 'p', face: false, at: '2026-12-10T10:00:00Z', until: '2026-12-11T10:00:00Z', mine: false });

function memory(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key) => map.get(key) ?? null,
    key: (i) => [...map.keys()][i] ?? null,
    removeItem: (key) => void map.delete(key),
    setItem: (key, value) => void map.set(key, value),
  };
}

afterEach(() => forgetRunsForTests());

describe('the creator’s last runs (Part 2, teasers)', () => {
  it('keeps a run the server would take: 2 to 21 s, under 6 MiB', () => {
    expect(teaserClipOk(clip(1999))).toBe(false);
    expect(teaserClipOk(clip(2000))).toBe(true);
    expect(teaserClipOk(clip(21_000))).toBe(true);
    expect(teaserClipOk(clip(21_001))).toBe(false);
    expect(teaserClipOk(clip(5000, 0))).toBe(false);
    expect(teaserClipOk(null)).toBe(false);
  });

  it('holds the newest run per game, of the last two games, in memory only', () => {
    expect(LAST_RUNS_KEPT).toBe(2);
    const a1 = clip(8000);
    const a2 = clip(9000);
    keepRun('a', a1);
    keepRun('a', a2);
    expect(lastRun('a')).toBe(a2);
    keepRun('b', clip(8000));
    keepRun('c', clip(8000));
    expect(lastRun('a'), 'the oldest game goes').toBeNull();
    expect(lastRun('b')).not.toBeNull();
    expect(lastRun('c')).not.toBeNull();
    keepRun('d', clip(500));
    expect(lastRun('d'), 'a run too short is not kept').toBeNull();
    expect(lastRun(null)).toBeNull();
  });
});

describe('seen on this device', () => {
  it('marks a teaser seen, keeps it 48 hours, and tells its listeners', () => {
    const storage = memory();
    let now = Date.parse('2026-12-10T12:00:00Z');
    const store = teaserSeenStore(storage, () => now);
    let told = 0;
    const stop = store.subscribe(() => (told += 1));
    expect(store.has('x')).toBe(false);
    store.mark('x');
    store.mark('x');
    expect(store.has('x')).toBe(true);
    expect(told, 'once').toBe(1);
    expect(store.version()).toBe(1);
    stop();
    expect(JSON.parse(storage.getItem(TEASERS_SEEN_KEY) ?? '{}')).toEqual({ x: now });
    now += 47 * 60 * 60 * 1000;
    expect(teaserSeenStore(storage, () => now).has('x')).toBe(true);
    now += 2 * 60 * 60 * 1000;
    expect(teaserSeenStore(storage, () => now).has('x'), 'pruned after 48 h').toBe(false);
  });

  it('reads a broken entry as nothing seen, and works without storage', () => {
    const storage = memory();
    storage.setItem(TEASERS_SEEN_KEY, '{oops');
    expect(teaserSeenStore(storage).has('x')).toBe(false);
    const bare = teaserSeenStore(null);
    bare.mark('y');
    expect(bare.has('y')).toBe(true);
  });

  it('quiets a ring once all of a creator’s teasers were seen, and starts at the first one not seen', () => {
    const store = teaserSeenStore(memory());
    const creator: TeaserCreator = { person: { handle: 'ana', avatar: null, house: false, adult: true, verified: false, photo: null, name: null }, followed: true, rising: false, suggested: false, teasers: [row('1'), row('2'), row('3')] };
    expect(allSeen(creator.teasers, store)).toBe(false);
    expect(firstUnseen(creator, store)).toBe(0);
    store.mark('1');
    expect(firstUnseen(creator, store)).toBe(1);
    store.mark('2');
    store.mark('3');
    expect(allSeen(creator.teasers, store)).toBe(true);
    expect(firstUnseen(creator, store), 'all seen: from the first').toBe(0);
    expect(allSeen([], store), 'no teasers: no ring to quiet').toBe(false);
  });
});
