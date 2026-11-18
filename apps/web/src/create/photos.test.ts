import { IDBFactory } from 'fake-indexeddb';
import { describe, expect, it } from 'vitest';
import { photoPath } from '@sap/shared';
import { deleteDatabase } from '../settings/clear';
import { createCreationsStore } from './creations';
import { PHOTOS_DB_NAME } from './photoRefs';
import { PHOTO_RECORD_VERSION, createMemoryPhotoStore, createPhotoStore, isPhotoRecord, openPhotoStore, type PhotoRecord, type PhotoStore } from './photos';
import { memoryKeyValue } from '../test/supabase';

const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const png = (bytes: number) => `data:image/png;base64,${Buffer.concat([Buffer.from(PNG_HEAD), Buffer.alloc(bytes - PNG_HEAD.length)]).toString('base64')}`;
const record = (id: string, creation = 'c-draft00001', slot = 'runner', bytes = 600): PhotoRecord => ({ v: PHOTO_RECORD_VERSION, id, creation, slot, type: 'image/png', data: png(bytes), bytes, width: 256, height: 256 });

/** The store contract, for IndexedDB and memory. */
function contract(label: string, open: () => Promise<PhotoStore>) {
  describe(`${label}: the photo store`, () => {
    it('keeps a picture and gives back its data by its photo: path; refuses a record that is not a picture', async () => {
      const store = await open();
      expect(await store.put(record('p-aaaaaaaaaa'))).toBe(true);
      expect(await store.get('p-aaaaaaaaaa')).toMatchObject({ creation: 'c-draft00001', slot: 'runner', bytes: 600 });
      expect(await store.dataUrls([photoPath('p-aaaaaaaaaa'), photoPath('p-missingxx'), '/library/runner/runner/neon.svg'])).toEqual({ [photoPath('p-aaaaaaaaaa')]: png(600) });
      expect(await store.put({ ...record('p-bbbbbbbbbb'), data: 'data:image/svg+xml;base64,PHN2Zz4=' })).toBe(false);
      expect(await store.put({ ...record('p-cccccccccc'), bytes: 1 })).toBe(false);
      expect(await store.put({ ...record('../nope') })).toBe(false);
      expect(await store.get('p-bbbbbbbbbb')).toBeNull();
    });

    it('lists a draft’s pictures, drops the ones it no longer names, and all of them when it goes', async () => {
      const store = await open();
      await store.put(record('p-aaaaaaaaaa'));
      await store.put(record('p-bbbbbbbbbb', 'c-draft00001', 'obstacle'));
      await store.put(record('p-cccccccccc', 'c-other0001'));
      expect((await store.ofCreation('c-draft00001')).map((r) => r.id).sort()).toEqual(['p-aaaaaaaaaa', 'p-bbbbbbbbbb']);
      expect(await store.prune('c-draft00001', [photoPath('p-bbbbbbbbbb')])).toBe(1);
      expect((await store.ofCreation('c-draft00001')).map((r) => r.id)).toEqual(['p-bbbbbbbbbb']);
      expect(await store.prune('c-draft00001', [])).toBe(1);
      expect(await store.ofCreation('c-draft00001')).toEqual([]);
      expect(await store.get('p-cccccccccc'), 'another draft’s picture stays').not.toBeNull();
      await store.clear();
      expect(await store.get('p-cccccccccc')).toBeNull();
    });
  });
}

contract('IndexedDB', () => openPhotoStore({ indexedDB: new IDBFactory() }));
contract('memory', async () => createMemoryPhotoStore());

describe('a draft with a picture, stored and restored', () => {
  it('the draft (localStorage) names the picture; a new page finds it again in IndexedDB', async () => {
    const indexedDB = new IDBFactory();
    const storage = memoryKeyValue();
    const drafts = createCreationsStore({ storage, owner: () => 'acct-1' });
    const photos = await openPhotoStore({ indexedDB });
    drafts.create({ id: 'c-draft00001', template: 'runner', assets: { runner: '/library/runner/runner/neon.svg' } }, 'runner');
    await photos.put(record('p-aaaaaaaaaa'));
    drafts.save('c-draft00001', { id: 'c-draft00001', template: 'runner', assets: { runner: photoPath('p-aaaaaaaaaa') } });

    // The next page load: a new store over the same device.
    const again = createCreationsStore({ storage, owner: () => 'acct-1' });
    const draft = again.get('c-draft00001')?.draft as { assets: Record<string, string> };
    expect(draft.assets.runner).toBe('photo:p-aaaaaaaaaa');
    const reopened = createPhotoStore({ indexedDB });
    expect(await reopened.ready).toBe('indexeddb');
    expect(await reopened.dataUrls([draft.assets.runner as string])).toEqual({ 'photo:p-aaaaaaaaaa': png(600) });
    // Only the picture's own fields are kept: no file name, no date, no place.
    expect(Object.keys((await reopened.get('p-aaaaaaaaaa')) ?? {}).sort()).toEqual(['bytes', 'creation', 'data', 'height', 'id', 'slot', 'type', 'v', 'width']);
  });

  it('falls back to memory where IndexedDB will not open, and Clear everything deletes the database', async () => {
    const store = createPhotoStore({ open: () => Promise.reject(new Error('blocked')) });
    expect(await store.ready).toBe('memory');
    expect(await store.put(record('p-aaaaaaaaaa'))).toBe(true);
    expect(await store.dataUrls(['photo:p-aaaaaaaaaa'])).toHaveProperty('photo:p-aaaaaaaaaa');

    const indexedDB = new IDBFactory();
    const kept = await openPhotoStore({ indexedDB });
    await kept.put(record('p-aaaaaaaaaa'));
    expect(await deleteDatabase(indexedDB, PHOTOS_DB_NAME)).toBe(true);
    const fresh = await openPhotoStore({ indexedDB });
    expect(await fresh.get('p-aaaaaaaaaa')).toBeNull();
    expect(await deleteDatabase(null, PHOTOS_DB_NAME)).toBe(false);
  });

  it('checks every record it reads back like the frame does', () => {
    expect(isPhotoRecord(record('p-aaaaaaaaaa'))).toBe(true);
    expect(isPhotoRecord({ ...record('p-aaaaaaaaaa'), type: 'image/webp' })).toBe(false);
    expect(isPhotoRecord({ ...record('p-aaaaaaaaaa'), width: 0 })).toBe(false);
    expect(isPhotoRecord(null)).toBe(false);
  });
});
