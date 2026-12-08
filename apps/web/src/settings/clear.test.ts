import { IDBFactory } from 'fake-indexeddb';
import { afterEach, describe, expect, it } from 'vitest';
import { PHOTOS_DB_NAME } from '../create/photoRefs';
import { WELCOME_KEY } from '../welcome/Welcome';
import { createMemoryStore } from '../events/store';
import { GUEST_KEY, createGuestStore } from '../identity/guest';
import { createHistoryStore, historyKey } from '../profile/history';
import { createChallengesStore } from '../social/challenges';
import { createReactionsStore, reactionsKey } from '../social/reactions';
import { createReportsStore, reportsKey } from '../moderation/reports';
import { testTracker } from '../test/events';
import { APP_KEY_PREFIX, appKeys, clearEverything } from './clear';
import { SETTINGS_KEY, createSettingsStore } from './prefs';

afterEach(() => {
  window.localStorage.clear();
  window.sessionStorage.clear();
});

describe('Clear everything on this device (step 32)', () => {
  it('empties every store, the event queue and the tab session, and rotates the guest id; what is not the app’s stays', async () => {
    const local = window.localStorage;
    const session = window.sessionStorage;
    const guest = createGuestStore({ storage: local });
    const before = guest.getGuest().id;
    const owner = () => guest.who();
    const history = createHistoryStore({ storage: local, owner });
    const reactions = createReactionsStore({ storage: local, owner });
    const challenges = createChallengesStore({ storage: local, owner });
    const reports = createReportsStore({ storage: local, owner });
    const settings = createSettingsStore({ storage: local });
    history.started('dune-dash');
    history.ended('dune-dash', { seconds: 12, score: 40, held: false });
    reactions.set('like', 'dune-dash', true);
    reactions.set('save', 'moon-hop', true);
    challenges.addSent({ game: 'dune-dash', target: 40, id: 'Ab3_x-', issuedAt: 1_763_500_000_000 });
    reports.report('rope-drop', 'scary', 'too scary for me');
    settings.set('sound', false);
    local.setItem(WELCOME_KEY, '1');
    local.setItem('sap:taste', JSON.stringify({ moods: ['aim'] }));
    local.setItem('sap:variant', JSON.stringify({ arm: 'grid', how: 'assigned' }));
    local.setItem('someone-else', 'kept');
    session.setItem('sap:feed', JSON.stringify({ seed: 1, seen: [] }));
    const events = testTracker({ who: owner });
    events.track('like', {});
    events.track('settings', { key: 'sound', value: 'off' });
    await events.settled();
    expect((await events.queued()).length).toBe(2);
    expect(appKeys(local).length).toBeGreaterThanOrEqual(9);

    const result = await clearEverything({ local, session, events, guest, stores: [history, reactions, challenges, reports, settings] });

    expect(appKeys(local), 'nothing of the app is left').toEqual([]);
    expect(appKeys(session)).toEqual([]);
    expect(local.getItem('someone-else'), 'another app’s key is not ours to remove').toBe('kept');
    expect(result.keys).toBeGreaterThan(5);
    expect(result.events).toBe(2);
    expect(await events.queued()).toEqual([]);
    expect(events.recent()).toEqual([]);
    expect(events.status().queued).toBe(0);
    // The stores read empty storage again, for whoever plays next.
    expect(history.stats()).toMatchObject({ games: 0, plays: 0 });
    expect(reactions.list('like')).toEqual([]);
    expect(reactions.list('save')).toEqual([]);
    expect(challenges.list()).toEqual([]);
    expect(reports.hidden()).toEqual([]);
    expect(reports.queue()).toEqual([]);
    expect(settings.get().sound).toBe(true);
    // The guest: a new random id, not stored by this page (the next load makes and keeps its own).
    const after = guest.getGuest().id;
    expect(after).not.toBe(before);
    expect(local.getItem(GUEST_KEY)).toBeNull();
    expect(local.getItem(historyKey(after)) ?? local.getItem(reactionsKey(after)) ?? local.getItem(reportsKey(after))).toBeNull();
    expect(local.getItem(SETTINGS_KEY)).toBeNull();
    const nextLoad = createGuestStore({ storage: local });
    expect(nextLoad.getGuest().id).not.toBe(before);
    expect(nextLoad.isNew(), 'the next app open is a first visit').toBe(true);
  });

  it('clears a store that lived in memory (refused storage) through its own clear', async () => {
    const reports = createReportsStore({ storage: null, owner: () => 'guest-under-test' });
    reports.report('dune-dash', 'broken');
    await clearEverything({ local: null, session: null, stores: [reports] });
    expect(reports.hidden()).toEqual([]);
  });

  it('step 36: deletes the creator’s own pictures (their IndexedDB database, which an earlier version kept)', async () => {
    const indexedDB = new IDBFactory();
    const open = (): Promise<IDBDatabase> =>
      new Promise((resolve, reject) => {
        const request = indexedDB.open(PHOTOS_DB_NAME, 1);
        request.onupgradeneeded = () => request.result.createObjectStore('photos', { keyPath: 'id' });
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    const db = await open();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction('photos', 'readwrite');
      tx.objectStore('photos').put({ id: 'p-aaaaaaaaaa', data: 'data:image/png;base64,' });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    await clearEverything({ local: null, session: null, databases: [PHOTOS_DB_NAME], indexedDB });
    const again = await open();
    const left = await new Promise<unknown>((resolve) => {
      const request = again.transaction('photos').objectStore('photos').get('p-aaaaaaaaaa');
      request.onsuccess = () => resolve(request.result);
    });
    expect(left).toBeUndefined();
    again.close();
    // No IndexedDB at all: nothing to delete, nothing breaks.
    await expect(clearEverything({ local: null, session: null, databases: [PHOTOS_DB_NAME], indexedDB: null })).resolves.toMatchObject({ keys: 0 });
  });

  it('lists only the app’s keys (the `sap:` prefix)', () => {
    window.localStorage.setItem('sap:x', '1');
    window.localStorage.setItem('other', '1');
    expect(APP_KEY_PREFIX).toBe('sap:');
    expect(appKeys(window.localStorage)).toEqual(['sap:x']);
    expect(appKeys(null)).toEqual([]);
    expect(createMemoryStore().kind).toBe('memory');
  });
});
