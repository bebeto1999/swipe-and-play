import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StoryCreator, StoryRow } from '@sap/shared/teasers';
import { RING_GATHER_MS, RING_KEEP_MS, storyRingStore, type RingReports } from './storyRings';
import { STORIES_OF_MAX } from './teaserSource';

const NOW = Date.parse('2026-12-16T12:00:00Z');
const row = (id: string, until = '2026-12-17T10:00:00Z'): StoryRow => ({ id, kind: 'video', source: 'run', game: null, title: null, sticker: null, best: null, caption: null, video: 'v', poster: 'p', picture: null, face: false, at: '2026-12-16T10:00:00Z', until, mine: false });
const creator = (handle: string, stories: StoryRow[] = [row(`${handle}-1`)]): StoryCreator => ({ person: { handle, avatar: 'a1', house: false, adult: true, verified: false, photo: null, name: null }, followed: false, rising: false, suggested: false, stories });

function reportsOf(hidden: string[]): RingReports & { hide(target: string): void } {
  const set = new Set(hidden);
  const listeners = new Set<() => void>();
  let version = 0;
  return {
    hiddenIds: () => set,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    version: () => version,
    hide(target) {
      set.add(target);
      version += 1;
      for (const listener of listeners) listener();
    },
  };
}

describe('stories everywhere: who has a live story (the owner, 2026-12-16)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('gathers one screen’s faces into one read, and keeps each answer', async () => {
    const read = vi.fn(async (handles: readonly string[]) => handles.filter((h) => h === 'kofi').map((h) => creator(h)));
    const store = storyRingStore(read, { now: () => NOW });
    store.want('kofi');
    store.want('Ama');
    store.want('kofi');
    expect(store.get('kofi')).toBeUndefined();
    await vi.advanceTimersByTimeAsync(RING_GATHER_MS);
    expect(read).toHaveBeenCalledTimes(1);
    expect(read.mock.calls[0]?.[0]).toEqual(['kofi', 'ama']);
    expect(store.get('kofi')?.stories.map((s) => s.id)).toEqual(['kofi-1']);
    expect(store.get('KOFI')?.person.handle).toBe('kofi');
    expect(store.get('ama')).toBeNull();
    // A fresh answer is kept: no second read.
    store.want('kofi');
    await vi.advanceTimersByTimeAsync(RING_GATHER_MS);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('asks at most STORIES_OF_MAX people a call', async () => {
    const read = vi.fn(async (_handles: readonly string[]): Promise<StoryCreator[]> => []);
    const store = storyRingStore(read, { now: () => NOW });
    for (let i = 0; i < STORIES_OF_MAX + 10; i++) store.want(`p${i}`);
    await vi.advanceTimersByTimeAsync(RING_GATHER_MS);
    expect(read).toHaveBeenCalledTimes(2);
    expect(read.mock.calls[0]?.[0]).toHaveLength(STORIES_OF_MAX);
    expect(read.mock.calls[1]?.[0]).toHaveLength(10);
  });

  it('reads a person again once the answer is old, and everybody again after a story was posted or deleted', async () => {
    let now = NOW;
    let answer: StoryCreator[] = [];
    const read = vi.fn(async () => answer);
    const store = storyRingStore(read, { now: () => now });
    store.want('kofi');
    await vi.advanceTimersByTimeAsync(RING_GATHER_MS);
    expect(store.get('kofi')).toBeNull();
    now += RING_KEEP_MS + 1;
    answer = [creator('kofi')];
    store.want('kofi');
    await vi.advanceTimersByTimeAsync(RING_GATHER_MS);
    expect(read).toHaveBeenCalledTimes(2);
    expect(store.get('kofi')).not.toBeNull();
    answer = [];
    const heard = vi.fn();
    store.subscribe(heard);
    store.reset();
    expect(store.get('kofi')).toBeUndefined();
    await vi.advanceTimersByTimeAsync(RING_GATHER_MS);
    expect(read).toHaveBeenCalledTimes(3);
    expect(store.get('kofi')).toBeNull();
    expect(heard).toHaveBeenCalled();
  });

  it('drops an answer that comes after a reset (the newer read wins)', async () => {
    let release: (value: StoryCreator[]) => void = () => undefined;
    const read = vi.fn().mockImplementationOnce(() => new Promise<StoryCreator[]>((resolve) => (release = resolve))).mockImplementation(async () => []);
    const store = storyRingStore(read, { now: () => NOW });
    store.want('kofi');
    await vi.advanceTimersByTimeAsync(RING_GATHER_MS);
    store.reset();
    await vi.advanceTimersByTimeAsync(RING_GATHER_MS);
    expect(store.get('kofi')).toBeNull();
    release([creator('kofi')]);
    await vi.advanceTimersByTimeAsync(0);
    expect(store.get('kofi')).toBeNull();
  });

  it('a read that fails or a server without the read: no ring', async () => {
    const store = storyRingStore(vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(null), { now: () => NOW });
    store.want('kofi');
    store.want('ama');
    await vi.advanceTimersByTimeAsync(RING_GATHER_MS);
    expect(store.get('kofi')).toBeNull();
    expect(store.get('ama')).toBeNull();
  });

  it('leaves out a story past its 24 hours, a story reported here, and every story of a person reported here', async () => {
    const reports = reportsOf([]);
    const store = storyRingStore(async () => [creator('kofi', [row('old', '2026-12-16T11:00:00Z'), row('k1'), row('k2')]), creator('ama')], { now: () => NOW, reports });
    store.want('kofi');
    store.want('ama');
    await vi.advanceTimersByTimeAsync(RING_GATHER_MS);
    expect(store.get('kofi')?.stories.map((s) => s.id)).toEqual(['k1', 'k2']);
    const before = store.version();
    reports.hide('teaser:k1');
    expect(store.version()).not.toBe(before);
    expect(store.get('kofi')?.stories.map((s) => s.id)).toEqual(['k2']);
    reports.hide('teaser:k2');
    expect(store.get('kofi')).toBeNull();
    expect(store.get('ama')).not.toBeNull();
    reports.hide('@ama');
    expect(store.get('ama')).toBeNull();
  });
});
