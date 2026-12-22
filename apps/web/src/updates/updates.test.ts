import { describe, expect, it } from 'vitest';
import type { KeyValueStore } from '../identity/guest';
import { UPDATES, UPDATES_SEEN_KEY, UPDATES_SHOWN_MAX, markUpdatesSeen, updateDay, updatesSince, updatesToShow, type UpdateNote } from './updates';

const memory = (start: Record<string, string> = {}): KeyValueStore & { data: Record<string, string> } => {
  const data = { ...start };
  return { data, getItem: (key) => data[key] ?? null, setItem: (key, value) => void (data[key] = value) };
};

const note = (id: string): UpdateNote => ({ id, date: id.slice(0, 10), title: `Update ${id}`, lines: ['One line.'] });
const THREE = [note('2027-01-10-c'), note('2027-01-03-b'), note('2026-12-22-a')];

describe('the update notes players read (the rule: every release adds one at the top)', () => {
  it('are well formed: an id of a date and a slug, unique and newest first, a short title, one to four plain lines', () => {
    expect(UPDATES.length).toBeGreaterThan(0);
    const ids = UPDATES.map((update) => update.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids, 'newest first: each id sorts after the one below it').toEqual([...ids].sort().reverse());
    for (const update of UPDATES) {
      expect(update.id, update.id).toMatch(/^\d{4}-\d{2}-\d{2}-[a-z0-9]+(-[a-z0-9]+)*$/);
      expect(update.id.startsWith(`${update.date}-`), update.id).toBe(true);
      expect(Number.isNaN(new Date(`${update.date}T00:00:00Z`).getTime()), update.id).toBe(false);
      expect(update.title.trim(), update.id).toBe(update.title);
      expect(update.title.length, update.id).toBeGreaterThan(2);
      expect(update.title.length, `${update.id}: a title of a few words`).toBeLessThanOrEqual(40);
      expect(update.lines.length, update.id).toBeGreaterThanOrEqual(1);
      expect(update.lines.length, `${update.id}: four lines at most`).toBeLessThanOrEqual(4);
      for (const line of update.lines) {
        expect(line.trim(), update.id).toBe(line);
        expect(line.length, `${update.id}: a short line`).toBeLessThanOrEqual(140);
      }
      expect(new Set(update.lines).size, update.id).toBe(update.lines.length);
    }
  });

  it('says the day in words, the same on every device', () => {
    expect(updateDay('2026-12-22')).toBe('22 December 2026');
    expect(updateDay('2027-01-03')).toBe('3 January 2027');
    expect(updateDay('soon')).toBe('soon');
  });
});

describe('which updates a device is shown', () => {
  it('those newer than the last one it saw, newest first, a few at most', () => {
    expect(updatesSince(null, THREE).map((u) => u.id)).toEqual(['2027-01-10-c', '2027-01-03-b', '2026-12-22-a']);
    expect(updatesSince('2026-12-22-a', THREE).map((u) => u.id)).toEqual(['2027-01-10-c', '2027-01-03-b']);
    expect(updatesSince('2027-01-03-b', THREE).map((u) => u.id)).toEqual(['2027-01-10-c']);
    expect(updatesSince('2027-01-10-c', THREE)).toEqual([]);
    // An id that left the list still places the device in time; a far date sees nothing (the e2e's seed).
    expect(updatesSince('2027-01-05-gone', THREE).map((u) => u.id)).toEqual(['2027-01-10-c']);
    expect(updatesSince('9999-12-31', THREE)).toEqual([]);
    const many = Array.from({ length: UPDATES_SHOWN_MAX + 2 }, (_, i) => note(`2027-02-${String(20 - i).padStart(2, '0')}-x`));
    expect(updatesSince(null, many)).toHaveLength(UPDATES_SHOWN_MAX);
    expect(updatesSince(null, many)[0]?.id).toBe('2027-02-20-x');
  });

  it('a first-time visitor sees none, and the device notes the newest one silently', () => {
    const storage = memory();
    expect(updatesToShow({ returning: false, storage, updates: THREE })).toEqual([]);
    expect(storage.data[UPDATES_SEEN_KEY]).toBe('2027-01-10-c');
    // Back later, now a returning player: still nothing until the next update ships.
    expect(updatesToShow({ returning: true, storage, updates: THREE })).toEqual([]);
    expect(updatesToShow({ returning: true, storage, updates: [note('2027-03-01-d'), ...THREE] }).map((u) => u.id)).toEqual(['2027-03-01-d']);
  });

  it('a returning player sees what is new until they close it; closing notes the newest one', () => {
    const storage = memory();
    // Here before the notes existed: nothing kept, so the notes on the list are news.
    expect(updatesToShow({ returning: true, storage, updates: THREE }).map((u) => u.id)).toEqual(['2027-01-10-c', '2027-01-03-b', '2026-12-22-a']);
    expect(storage.data[UPDATES_SEEN_KEY], 'reading alone marks nothing: an unread notice comes back').toBeUndefined();
    expect(updatesToShow({ returning: true, storage, updates: THREE })).toHaveLength(3);
    expect(markUpdatesSeen(storage, THREE)).toBe(true);
    expect(storage.data[UPDATES_SEEN_KEY]).toBe('2027-01-10-c');
    expect(updatesToShow({ returning: true, storage, updates: THREE })).toEqual([]);
  });

  it('shows nothing where nothing can be kept (it would come back at every open), and survives a storage that throws', () => {
    expect(updatesToShow({ returning: true, storage: null, updates: THREE })).toEqual([]);
    expect(updatesToShow({ returning: true, storage: memory(), updates: [] })).toEqual([]);
    expect(markUpdatesSeen(null, THREE)).toBe(false);
    expect(markUpdatesSeen(memory(), [])).toBe(false);
    const broken: KeyValueStore = { getItem: () => { throw new Error('denied'); }, setItem: () => { throw new Error('full'); } };
    expect(updatesToShow({ returning: true, storage: broken, updates: THREE })).toHaveLength(3);
    expect(markUpdatesSeen(broken, THREE)).toBe(false);
    expect(updatesToShow({ returning: false, storage: broken, updates: THREE })).toEqual([]);
  });
});
