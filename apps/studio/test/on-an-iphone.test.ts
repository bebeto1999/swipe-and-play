/** The maker on an iPhone (2026-12-29): its storage after the app was in the background and in a private tab, and the line about Safari's 7 days. */
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb';
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetsAfterAWeek } from '../src/studio/screens/games/safariTab';

beforeEach(() => { vi.resetModules(); globalThis.indexedDB = new IDBFactory(); });
afterEach(() => { vi.restoreAllMocks(); });

describe('what the maker keeps on the device', () => {
  it('opens its database again after the phone closed the connection', async () => {
    const opened: IDBDatabase[] = [];
    const open = indexedDB.open.bind(indexedDB);
    vi.spyOn(indexedDB, 'open').mockImplementation((...args) => {
      const request = open(...args);
      request.addEventListener('success', () => opened.push(request.result));
      return request;
    });
    const { getMeta, setMeta } = await import('@sap/mminer/storage/db');
    await setMeta('draft', 1);
    opened.at(-1)!.close(); // dead, and nobody was told
    await setMeta('draft', 2);
    expect(await getMeta('draft', 0)).toBe(2);
    opened.at(-1)!.close();
    opened.at(-1)!.onclose?.(new Event('close')); // dead, and told
    expect(await getMeta('draft', 0)).toBe(2);
  });

  it('keeps a file as its bytes where a private tab takes no Blob, and gives the file back', async () => {
    const put = IDBObjectStore.prototype.put;
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (this: IDBObjectStore, value: unknown, key?: IDBValidKey) {
      if (value instanceof Blob) throw new DOMException('BlobURLs are not yet supported.', 'DataCloneError');
      return put.call(this, value, key);
    });
    const { getBlob, putBlob } = await import('@sap/mminer/storage/db');
    await putBlob('p/a', new Blob(['a photo'], { type: 'image/jpeg' }));
    const back = await getBlob('p/a');
    expect(back).toBeInstanceOf(Blob);
    expect(back!.type).toBe('image/jpeg');
    expect(await back!.text()).toBe('a photo');
    expect(await getBlob('p/none')).toBeUndefined();
  });
});

describe('the line about Safari’s 7 days', () => {
  const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
  const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15';
  it('is for a tab on an iPhone or iPad, not for the installed app, a computer or Android', () => {
    expect(forgetsAfterAWeek({ userAgent: IPHONE, maxTouchPoints: 5, standalone: false })).toBe(true);
    expect(forgetsAfterAWeek({ userAgent: MAC, maxTouchPoints: 5 })).toBe(true); // an iPad says it is a Mac
    expect(forgetsAfterAWeek({ userAgent: IPHONE, maxTouchPoints: 5, standalone: true })).toBe(false);
    expect(forgetsAfterAWeek({ userAgent: MAC, maxTouchPoints: 0 })).toBe(false);
    expect(forgetsAfterAWeek({ userAgent: 'Mozilla/5.0 (Linux; Android 15) Chrome/140 Mobile', maxTouchPoints: 5 })).toBe(false);
  });
});
