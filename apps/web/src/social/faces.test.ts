import { describe, expect, it, vi } from 'vitest';
import { HOUSE_HANDLE } from '@sap/shared';
import { createFacesStore, parseFaces, supabaseFaces, HOUSE_FACE } from './faces';

// Part 4b (faces everywhere): a creator's face read apart by handle, a few at a time, once a visit.

const PHOTO = `photos/2f1c9a2e-1111-4222-8333-944455556666/${'c'.repeat(64)}.png`;
const tick = () => new Promise((resolve) => setTimeout(resolve, 5));

describe('the faces read', () => {
  it('reads public.creators rows: a photo only when it is a screened picture’s key', () => {
    expect(
      parseFaces([
        { handle: 'mia_plays', avatar: 'star-pink', photo: PHOTO, verified: true },
        { handle: 'kofi_makes', avatar: 'bolt-lime', photo: 'https://example.com/x.png', verified: false },
        { handle: 'Not A Handle', avatar: 'star-pink' },
        'junk',
      ]),
    ).toEqual([
      { handle: 'mia_plays', avatar: 'star-pink', photo: PHOTO, verified: true },
      { handle: 'kofi_makes', avatar: 'bolt-lime', verified: false },
    ]);
    expect(parseFaces(null)).toEqual([]);
  });

  it('gathers the asks of one moment in one read, asks a handle once, never the house', async () => {
    const read = vi.fn(async (handles: readonly string[]) => handles.map((handle) => ({ handle, avatar: 'star-pink', verified: handle === 'mia_plays' })));
    const store = createFacesStore(supabaseFaces(read), { delay: 0 });
    const heard = vi.fn();
    store.subscribe(heard);
    store.want('mia_plays');
    store.want('kofi_makes');
    store.want('mia_plays');
    store.want(HOUSE_HANDLE);
    await tick();
    expect(read).toHaveBeenCalledTimes(1);
    expect(read.mock.calls[0]?.[0]).toEqual(['mia_plays', 'kofi_makes']);
    expect(store.get('mia_plays')).toEqual({ handle: 'mia_plays', avatar: 'star-pink', verified: true });
    expect(store.get(HOUSE_HANDLE)).toEqual(HOUSE_FACE);
    expect(heard).toHaveBeenCalled();
    store.want('mia_plays');
    await tick();
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('an outage keeps the drawn avatars (nothing known, nothing thrown); no source asks nothing', async () => {
    const store = createFacesStore({ faces: async () => Promise.reject(new Error('down')) }, { delay: 0 });
    store.want('mia_plays');
    await tick();
    expect(store.get('mia_plays')).toBeUndefined();
    const none = createFacesStore(null, { delay: 0 });
    none.want('mia_plays');
    await tick();
    expect(none.get('mia_plays')).toBeUndefined();
  });
});
