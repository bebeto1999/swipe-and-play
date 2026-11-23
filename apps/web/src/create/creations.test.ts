import { describe, expect, it, vi } from 'vitest';
import { runner, starterGame } from '@sap/templates';
import { memoryKeyValue } from '../test/supabase';
import {
  CREATION_EVERY,
  CREATION_FIRST_AT,
  GUEST_CREATOR,
  PHOTO_HELD_MESSAGE,
  createCreationsStore,
  hasDevicePhotos,
  creationEntries,
  creationEntry,
  creationsKey,
  newCreationId,
  parseCreations,
  withCreations,
  type CreationsSync,
  type GameJson,
} from './creations';

const draft = (id = 'c-abc', title = 'Mine'): GameJson => ({ ...starterGame(runner, { id, creator: GUEST_CREATOR, title }) }) as unknown as GameJson;

function setup(options: { sync?: CreationsSync | null; owner?: string } = {}) {
  const storage = memoryKeyValue();
  let owner = options.owner ?? 'guest-1';
  let clock = 1000;
  const store = createCreationsStore({ storage, owner: () => owner, now: () => (clock += 10), sync: options.sync ?? null });
  return { store, storage, setOwner: (next: string) => (owner = next) };
}

describe('the creations store (step 35): drafts per owner, autosave and restore', () => {
  it('keeps a new draft under the owner’s key, saves changes and restores them from storage', () => {
    const { store, storage } = setup();
    const created = store.create(draft(), 'runner');
    expect(created).toMatchObject({ id: 'c-abc', template: 'runner', category: 'runner' });
    expect(store.list().map((c) => c.id)).toEqual(['c-abc']);
    expect(store.save('c-abc', { ...draft(), title: 'Faster' })).toBe(true);
    expect(store.save('c-abc', { ...draft(), title: 'Faster' }), 'nothing changed').toBe(false);
    expect(store.save('nope', draft())).toBe(false);
    // Another store over the same storage (a reload) reads it back.
    const again = createCreationsStore({ storage, owner: () => 'guest-1' });
    expect(again.get('c-abc')?.draft.title).toBe('Faster');
    expect(parseCreations(storage.getItem(creationsKey('guest-1')))?.[0]?.id).toBe('c-abc');
  });

  it('keeps each owner’s games apart and moves a guest’s to the account at sign-in', () => {
    const { store, setOwner, storage } = setup();
    store.create(draft('c-one'));
    setOwner('account-1');
    expect(store.list()).toEqual([]);
    store.create(draft('c-two'));
    expect(store.adopt('guest-1')).toBe(1);
    expect(store.list().map((c) => c.id).sort()).toEqual(['c-one', 'c-two']);
    expect(parseCreations(storage.getItem(creationsKey('guest-1')))).toEqual([]);
    expect(store.adopt('guest-1')).toBe(0);
  });

  it('lists the last edited first, removes, clears and keeps at most the newest', () => {
    const storage = memoryKeyValue();
    let t = 0;
    const store = createCreationsStore({ storage, owner: () => 'g', now: () => (t += 1), max: 2 });
    store.create(draft('c-a'));
    store.create(draft('c-b'));
    store.save('c-a', { ...draft('c-a'), title: 'Edited' });
    expect(store.list().map((c) => c.id)).toEqual(['c-a', 'c-b']);
    store.create(draft('c-c'));
    expect(store.list().map((c) => c.id)).toEqual(['c-c', 'c-a']);
    expect(store.remove('c-a')).toBe(true);
    expect(store.remove('c-a')).toBe(false);
    expect(store.clear()).toBe(1);
    expect(store.list()).toEqual([]);
  });

  it('reads damaged records leniently and makes random ids an engine game may carry', () => {
    expect(parseCreations('not json')).toBeNull();
    expect(parseCreations(JSON.stringify({ v: 1, games: [{ id: 'BAD id' }, { id: 'c-ok', template: 'runner', draft: {}, createdAt: 1, updatedAt: 2, published: 'x', submission: { state: 'odd', at: 1 } }] }))).toEqual([
      { id: 'c-ok', template: 'runner', draft: {}, createdAt: 1, updatedAt: 2 },
    ]);
    const ids = new Set(Array.from({ length: 50 }, () => newCreationId()));
    expect(ids.size).toBe(50);
    for (const id of ids) expect(id).toMatch(/^c-[a-z0-9]{10}$/);
  });

  it('notifies subscribers on every change', () => {
    const { store } = setup();
    const seen = vi.fn();
    store.subscribe(seen);
    store.create(draft());
    store.save('c-abc', { ...draft(), title: 'x' });
    expect(seen).toHaveBeenCalledTimes(2);
  });
});

describe('publishing on this device, and to the server', () => {
  it('without a server: the published copy joins the device’s entries, marked local', async () => {
    const { store } = setup();
    store.create(draft());
    const game = { ...draft(), title: 'Ready', creator: 'Sam' };
    const published = await store.publish('c-abc', game);
    expect(published?.submission?.state).toBe('local');
    const entries = creationEntries(store);
    expect(entries).toEqual([
      expect.objectContaining({ id: 'c-abc', source: 'engine', template: 'runner', title: 'Ready', creator: 'Sam', length: 'short', url: '', game: expect.objectContaining({ id: 'c-abc', title: 'Ready' }) }),
    ]);
    // A later edit of the draft does not change what the feed plays until the next Publish.
    store.save('c-abc', { ...game, title: 'Draft again' });
    expect(creationEntries(store)[0]?.title).toBe('Ready');
    expect(creationEntry({ ...store.list()[0]!, published: undefined })).toBeNull();
  });

  it('with a server: sending, then in review; a refusal for good says why; a failure waits and goes at the next start', async () => {
    const answers: Array<() => Promise<{ ok: true; state: 'review' } | { ok: false; message: string }>> = [
      async () => ({ ok: true, state: 'review' }),
      async () => ({ ok: false, message: 'Too many today.' }),
      async () => {
        throw new Error('offline');
      },
      async () => ({ ok: true, state: 'review' }),
    ];
    const submit = vi.fn(async (_game: GameJson) => (answers.shift() ?? (async () => ({ ok: true as const, state: 'review' as const })))());
    const { store } = setup({ sync: { submit } });
    store.create(draft('c-one'));
    store.create(draft('c-two'));
    store.create(draft('c-three'));
    const one = store.publish('c-one', draft('c-one'));
    // v1.2 step 1: the server checks it first (`checking`).
    expect(store.get('c-one')?.submission?.state).toBe('checking');
    expect((await one)?.submission?.state).toBe('review');
    expect((await store.publish('c-two', draft('c-two')))?.submission).toMatchObject({ state: 'refused', message: 'Too many today.' });
    expect((await store.publish('c-three', draft('c-three')))?.submission?.state).toBe('waiting');
    expect(submit).toHaveBeenCalledTimes(3);
    expect(submit.mock.calls[0]?.[0]).toMatchObject({ id: 'c-one', template: 'runner' });
    // The next start sends what waits, and only that.
    expect(await store.flush()).toBe(true);
    expect(submit).toHaveBeenCalledTimes(4);
    expect(store.get('c-three')?.submission?.state).toBe('review');
  });

  it('step 36: a game with the creator’s own picture is published on this device only (held), never sent, not even at the next start', async () => {
    const submit = vi.fn(async () => ({ ok: true as const, state: 'review' as const }));
    const { store } = setup({ sync: { submit } });
    store.create(draft('c-photo'));
    const game = { ...draft('c-photo'), assets: { ...(draft('c-photo').assets as Record<string, string>), runner: 'photo:p-abcdefghij' } };
    expect(hasDevicePhotos(game)).toBe(true);
    expect(hasDevicePhotos(draft('c-photo'))).toBe(false);
    const published = await store.publish('c-photo', game);
    expect(published?.submission).toMatchObject({ state: 'held', message: PHOTO_HELD_MESSAGE });
    expect(creationEntries(store)).toEqual([expect.objectContaining({ id: 'c-photo', game: expect.objectContaining({ assets: expect.objectContaining({ runner: 'photo:p-abcdefghij' }) }) })]);
    expect(await store.flush()).toBe(true);
    expect(submit).not.toHaveBeenCalled();
    // Without the picture it goes for review as any game.
    expect((await store.publish('c-photo', draft('c-photo')))?.submission?.state).toBe('review');
    expect(submit).toHaveBeenCalledTimes(1);
  });
});

describe('v1.2 step 1: publish for everyone (checking, live, clip ready, not published)', () => {
  const POSTER = `data:image/webp;base64,${'UklGR'.padEnd(64, 'A')}`;

  it('checking, then live with the poster’s key; the poster rides along and stays for this device’s card', async () => {
    const submit = vi.fn<CreationsSync['submit']>(async () => ({ ok: true, state: 'live', poster: 'creator/c-one/poster.0123abcd.webp' }));
    const { store, storage } = setup({ sync: { submit } });
    store.create(draft('c-one'));
    const run = store.publish('c-one', draft('c-one'), { poster: POSTER });
    expect(store.get('c-one')?.submission?.state).toBe('checking');
    const done = await run;
    expect(done?.submission?.state).toBe('live');
    expect(done?.media).toEqual({ poster: 'creator/c-one/poster.0123abcd.webp' });
    expect(submit.mock.calls[0]?.[1]).toEqual({ poster: POSTER });
    // This device's card shows the poster it drew; the stored record keeps both.
    expect(creationEntry(done!)?.preview).toEqual({ poster: POSTER });
    expect(parseCreations(storage.getItem(creationsKey('guest-1')))?.[0]).toMatchObject({ poster: POSTER, media: { poster: 'creator/c-one/poster.0123abcd.webp' } });
  });

  it('a refusal takes the game back to a draft (out of this device’s feed) with its calm reason', async () => {
    const submit = vi.fn<CreationsSync['submit']>(async () => ({ ok: false, reason: 'title', message: 'The title can’t be used.' }));
    const { store } = setup({ sync: { submit } });
    store.create(draft('c-one'));
    const done = await store.publish('c-one', draft('c-one'));
    expect(done?.published).toBeUndefined();
    expect(done?.submission).toMatchObject({ state: 'refused', reason: 'title', message: 'The title can’t be used.' });
    expect(creationEntries(store)).toEqual([]);
    expect(await store.flush()).toBe(true);
    expect(submit).toHaveBeenCalledTimes(1);
  });

  it('a guest’s game stays in its own feed with the line to sign in; a game that could not be checked waits and goes again (poster and all) at the next start', async () => {
    const answers: Array<() => Promise<Awaited<ReturnType<CreationsSync['submit']>>>> = [
      async () => ({ ok: true, state: 'local', message: 'Sign in on your profile to publish it for everyone.' }),
      async () => {
        throw new Error('offline');
      },
      async () => ({ ok: true, state: 'live' }),
    ];
    const submit = vi.fn<CreationsSync['submit']>(async () => (answers.shift() ?? (async () => ({ ok: true as const, state: 'live' as const })))());
    const { store } = setup({ sync: { submit } });
    store.create(draft('c-guest'));
    store.create(draft('c-later'));
    expect((await store.publish('c-guest', draft('c-guest')))?.submission).toMatchObject({ state: 'local', message: expect.stringContaining('Sign in') });
    expect((await store.publish('c-later', draft('c-later'), { poster: POSTER }))?.submission?.state).toBe('waiting');
    expect(await store.flush()).toBe(true);
    expect(submit.mock.calls[2]?.[1]).toEqual({ poster: POSTER });
    expect(store.get('c-later')?.submission?.state).toBe('live');
  });

  it('reconciles with the server: a recorded clip makes it Clip ready (its clips on the card), a pull puts it in review, a take-down refuses it; checking and refused games keep theirs', async () => {
    const { store } = setup();
    for (const id of ['c-a', 'c-b', 'c-c', 'c-d']) store.create(draft(id));
    store.mark('c-a', { state: 'live', at: 1 });
    store.mark('c-b', { state: 'live', at: 1 });
    store.mark('c-c', { state: 'clip', at: 1 });
    store.mark('c-d', { state: 'checking', at: 1 });
    const media = { poster: 'creator/c-a/poster.0123abcd.webp', clips: ['creator/c-a/preview.11111111.mp4', 'creator/c-a/preview.22222222.webm'], clip: 'creator/c-a/preview.22222222.webm', still: 'creator/c-a/still.33333333.webp', seconds: 7 };
    const changed = store.reconcile([
      { id: 'c-a', status: 'published', clipReady: true, media },
      { id: 'c-b', status: 'review', clipReady: false, media: null },
      { id: 'c-c', status: 'hidden', clipReady: true, media: null },
      { id: 'c-d', status: 'published', clipReady: false, media: null },
    ]);
    expect(changed).toBe(3);
    expect(store.get('c-a')?.submission?.state).toBe('clip');
    expect(creationEntry(store.get('c-a')!)?.preview).toEqual({ poster: '/creator/c-a/poster.0123abcd.webp', clips: ['/creator/c-a/preview.11111111.mp4', '/creator/c-a/preview.22222222.webm'], clip: '/creator/c-a/preview.22222222.webm', still: '/creator/c-a/still.33333333.webp', seconds: 7 });
    expect(store.get('c-b')?.submission?.state).toBe('review');
    expect(store.get('c-c')?.submission).toMatchObject({ state: 'refused', reason: 'removed' });
    expect(store.get('c-d')?.submission?.state).toBe('checking');
    expect(store.reconcile([{ id: 'c-a', status: 'published', clipReady: true, media }])).toBe(0);
  });

  it('reads back only well-formed posters and this game’s media keys', () => {
    const stored = JSON.stringify({ v: 1, games: [{ id: 'c-x', template: 'runner', draft: {}, createdAt: 1, updatedAt: 1, poster: 'javascript:alert(1)', media: { poster: 'creator/c-other/poster.0123abcd.webp' }, submission: { state: 'refused', at: 1, reason: 'nope' } }] });
    const [creation] = parseCreations(stored) ?? [];
    expect(creation?.poster).toBeUndefined();
    expect(creation?.media).toBeUndefined();
    expect(creation?.submission).toEqual({ state: 'refused', at: 1 });
  });
});

describe('withCreations: the device’s own games join its feed and grid', () => {
  const games = Array.from({ length: 12 }, (_, i) => ({ id: `g${i}` }));
  const mine = [{ id: 'c-new' }, { id: 'c-old' }];

  it('takes a place after the opening, then one every few cards; the same list without any', () => {
    expect(withCreations(games, [])).toBe(games);
    const out = withCreations(games, mine);
    expect(out).toHaveLength(14);
    expect(out[CREATION_FIRST_AT]).toEqual({ id: 'c-new' });
    expect(out[CREATION_FIRST_AT + CREATION_EVERY + 1]).toEqual({ id: 'c-old' });
    expect(out.slice(0, CREATION_FIRST_AT)).toEqual(games.slice(0, CREATION_FIRST_AT));
  });

  it('puts the linked creation first (the page opened on it) and never twice', () => {
    const out = withCreations([...games, { id: 'c-old' }], mine, 'c-old');
    expect(out[0]).toEqual({ id: 'c-old' });
    expect(out.filter((g) => g.id === 'c-old')).toHaveLength(1);
    expect(withCreations(games.slice(0, 2), mine).map((g) => g.id)).toEqual(['g0', 'g1', 'c-new', 'c-old']);
  });
});
