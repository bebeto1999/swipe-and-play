import { afterEach, describe, expect, it, vi } from 'vitest';
import { runner, starterGame } from '@sap/templates';
import type { CreatorGameRow, SocialSource } from '../social/creators';
import type { CatalogEntry } from './catalog';
import { checkCreatorRows, creatorEntries, creatorEntriesWithin, resetCreatorEntries, withCreatorGames } from './creatorGames';

// v1.1 step 3: a published creator game reaches every player's app from its definition, checked against
// its template's schema before it may play (inline, like the device's own creations).

const definition = (id: string) => ({ ...starterGame(runner, { id, creator: 'Ana', title: 'Mia Run' }) }) as unknown as Record<string, unknown>;
const row = (id: string, over: Partial<CreatorGameRow> = {}): CreatorGameRow => ({ id, template: 'runner', category: 'runner', title: 'Mia Run', creator: 'mia_plays', creator_handle: 'mia_plays', avatar: 'star-pink', moods: ['silly'], length: 'short', definition: definition(id), ...over });
const source = (rows: CreatorGameRow[]): SocialSource => ({ creatorGames: vi.fn(async () => rows) }) as unknown as SocialSource;

afterEach(() => {
  resetCreatorEntries();
  vi.useRealTimers();
});

describe('published creator games', () => {
  it('a definition that passes its template becomes an inline entry with the server’s name, handle and avatar', async () => {
    const [entry] = await checkCreatorRows([row('c-mia1')]);
    expect(entry).toMatchObject({ id: 'c-mia1', source: 'engine', template: 'runner', title: 'Mia Run', creator: 'mia_plays', creatorHandle: 'mia_plays', creatorAvatar: 'star-pink', tags: ['silly'], length: 'short', url: '' });
    expect(entry?.game).toMatchObject({ id: 'c-mia1', template: 'runner', creator: 'mia_plays' });
  });

  it('v1.2 step 3: carries its variant for the feed’s spread (none on the template’s defaults); a made-up variant value is dropped', async () => {
    const [plain] = await checkCreatorRows([row('c-mia1')]);
    expect(plain && 'variant' in plain).toBe(false);
    const ducking = definition('c-mia2');
    const [duck] = await checkCreatorRows([row('c-mia2', { definition: { ...ducking, params: { ...(ducking.params as object), move: 'duck', powerup: 'magnet' } } })]);
    expect(duck?.variant).toBe('duck+magnet');
    expect(await checkCreatorRows([row('c-mia3', { definition: { ...ducking, params: { move: 'fly' } } })])).toEqual([]);
  });

  it('a definition that does not pass (an unknown template, a clip, an asset off the library) is dropped', async () => {
    const clipped = row('c-clip', { definition: { ...definition('c-clip'), preview: { clip: 'https://example.com/x.mp4' } } });
    const offLibrary = row('c-url', { definition: { ...definition('c-url'), assets: { ...(definition('c-url').assets as Record<string, string>), runner: 'https://example.com/x.svg' } } });
    expect(await checkCreatorRows([row('c-x', { template: 'nope' }), clipped, offLibrary])).toEqual([]);
  });

  it('v1.2 step 1: go live poster first, then with the recorded clip; another game’s keys are ignored', async () => {
    const poster = 'creator/c-mia1/poster.0123abcd.webp';
    const [first] = await checkCreatorRows([row('c-mia1', { preview: { poster } })]);
    expect(first?.preview).toEqual({ poster: `/${poster}` });
    const clips = ['creator/c-mia1/preview.11111111.mp4', 'creator/c-mia1/preview.22222222.webm'];
    const [clipped] = await checkCreatorRows([row('c-mia1', { preview: { poster, clips, clip: clips[1], still: 'creator/c-mia1/still.33333333.webp', seconds: 7 } })]);
    expect(clipped?.preview).toEqual({ poster: `/${poster}`, clips: clips.map((k) => `/${k}`), clip: `/${clips[1]}`, still: '/creator/c-mia1/still.33333333.webp', seconds: 7 });
    const [none] = await checkCreatorRows([row('c-mia1')]);
    expect(none?.preview).toBeUndefined();
  });

  it('join the catalog after its games, an id the catalog has keeping the catalog’s', () => {
    const catalog = [{ id: 'dune-dash' }, { id: 'moon-hop' }] as CatalogEntry[];
    const mine = [{ id: 'c-1' }, { id: 'dune-dash' }] as CatalogEntry[];
    expect(withCreatorGames(catalog, mine).map((g) => g.id)).toEqual(['dune-dash', 'moon-hop', 'c-1']);
    expect(withCreatorGames(catalog, [])).toBe(catalog);
  });

  it('are asked once per page load; none without a server; a slow answer does not hold the catalog', async () => {
    const server = source([row('c-mia1')]);
    expect((await creatorEntries(server)).map((g) => g.id)).toEqual(['c-mia1']);
    await creatorEntries(server);
    expect(server.creatorGames).toHaveBeenCalledTimes(1);
    expect(await creatorEntries(null)).toEqual([]);
    resetCreatorEntries();
    vi.useFakeTimers();
    const slow = { creatorGames: vi.fn(() => new Promise<CreatorGameRow[]>(() => undefined)) } as unknown as SocialSource;
    const late = creatorEntriesWithin(100, slow);
    await vi.advanceTimersByTimeAsync(150);
    expect(await late).toEqual([]);
  });
});
