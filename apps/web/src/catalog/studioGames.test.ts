import { afterEach, describe, expect, it, vi } from 'vitest';
import { STUDIO_GAME_ID_PATTERN, studioGameBuildUrl } from '@sap/shared';
import { applyPlan, GAME_PARAM, planFeed } from '../feed/session';
import { shareUrl } from '../social/share';
import { appStudioCatalog } from '../supabase/studioGamesSource';
import { loadCatalogIndex, type CatalogEntry } from './catalog';
import {
  STUDIO_GAMES_MAX,
  STUDIO_LINK_PARAM,
  createStudioCatalog,
  isReadyRecord,
  isStudioGameId,
  linkedStudioGame,
  studioEntries,
  studioEntryOf,
  studioMediaKey,
  utcDayOf,
  withStudioGames,
  type StudioCatalog,
  type StudioGamesSource,
} from './studioGames';

// The merge with mMiner (2026-12-08): published Studio games (public.games rows the review wrote) as catalog entries,
// merged after the catalog wherever it is loaded, and reachable through the feed's deep link even when not among the newest.

const ORIGIN = 'http://games.test';
const ID = 'u-0123456789ab';

/** A row as `finish_review` writes it and the players' read returns it. */
const row = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  id: ID,
  source: 'submitted',
  template: 'html5',
  title: 'Meteor Mop',
  creator: 'mia_plays',
  creator_handle: 'mia_plays',
  category: 'physics',
  moods: ['silly', 'chill'],
  length: 'short',
  build_url: `/u/${ID}/`,
  handle_mode: false,
  status: 'published',
  created_at: '2026-12-08T10:11:12.345678+00:00',
  ...over,
});

const studioGame = (id: string, title = id): CatalogEntry => ({ id, source: 'submitted', template: 'html5', category: 'timing', title, creator: 'mia_plays', creatorHandle: 'mia_plays', tags: [], length: 'short', url: `${ORIGIN}/u/${id}/`, build: `/u/${id}/`, added: '2026-12-08', studio: true });
const catalogGame = (id: string): CatalogEntry => ({ id, source: 'submitted', template: 'html5', category: 'timing', title: id, creator: 'Swipe And Play', creatorHandle: 'swipeandplay', tags: [], length: 'short', url: `/catalog/${id}.json`, build: `/builds/${id}/` });

/** A source whose reads the test answers. */
function source(over: Partial<StudioGamesSource> = {}): StudioGamesSource & { newest: ReturnType<typeof vi.fn>; byIds: ReturnType<typeof vi.fn> } {
  return { newest: vi.fn(async () => []), byIds: vi.fn(async () => []), ...over } as never;
}

/** A promise the test settles. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('a studio game row as a catalog entry', () => {
  it('maps every field: submitted html5, the build made from the id, the moods as tags, the publish day, Studio, no preview', () => {
    expect(studioEntryOf(row(), ORIGIN)).toEqual({
      id: ID,
      source: 'submitted',
      template: 'html5',
      category: 'physics',
      title: 'Meteor Mop',
      creator: 'mia_plays',
      creatorHandle: 'mia_plays',
      tags: ['silly', 'chill'],
      length: 'short',
      url: `${ORIGIN}/u/${ID}/`,
      build: `/u/${ID}/`,
      added: '2026-12-08',
      studio: true,
    });
    // The build is the shared helper's path on the game origin, and the entry never carries a preview (the card previews live).
    expect(studioEntryOf(row(), ORIGIN)?.build).toBe(studioGameBuildUrl(ID));
    expect(studioEntryOf(row(), ORIGIN)).not.toHaveProperty('preview');
    expect(studioEntryOf(row(), `${ORIGIN}/`)?.url).toBe(`${ORIGIN}/u/${ID}/`);
  });

  it('reads the optional and loose fields: no handle, handle mode, moods it does not know, repeats, a time with an offset, a padded title', () => {
    const entry = studioEntryOf(row({ creator_handle: null, handle_mode: true, moods: ['spooky', 'aim', 'aim', 'rhythm', 'brainy', 'silly'], created_at: '2026-12-08T01:00:00+05:00', title: '  Meteor Mop  ' }), ORIGIN);
    expect(entry).not.toBeNull();
    expect(entry).not.toHaveProperty('creatorHandle');
    expect(entry?.handleMode).toBe(true);
    expect(entry?.tags).toEqual(['aim', 'rhythm', 'brainy']);
    expect(entry?.added).toBe('2026-12-07');
    expect(entry?.title).toBe('Meteor Mop');
    expect(studioEntryOf(row({ creator_handle: undefined, moods: [] }), ORIGIN)?.tags).toEqual([]);
    expect(studioEntryOf(row({ category: 'story', length: 'medium' }), ORIGIN)).toMatchObject({ category: 'story', length: 'medium' });
  });

  it('is ready when the review’s readiness passed (the polish plan, point 3); never dropped for it', () => {
    const readiness = (passed: unknown) => ({ score: 86, passed, checks: [{ id: 'light', ok: true }] });
    expect(studioEntryOf(row({ readiness: readiness(true) }), ORIGIN)?.ready).toBe(true);
    for (const value of [readiness(false), readiness('true'), null, undefined, [], 'passed', { passed: 1 }]) {
      const entry = studioEntryOf(row({ readiness: value }), ORIGIN);
      expect(entry, JSON.stringify(value)).not.toBeNull();
      expect(entry).not.toHaveProperty('ready');
    }
    expect(studioEntries([row({ readiness: readiness(true) }), row({ id: 'u-0123456789ac', build_url: '/u/u-0123456789ac/' })], 50, ORIGIN).map((g) => g.ready)).toEqual([true, undefined]);
    expect(isReadyRecord(readiness(true))).toBe(true);
    expect(isReadyRecord(readiness(false))).toBe(false);
  });

  it('carries its description when it reads (2026-12-09); a bad one is dropped, the game kept', () => {
    expect(studioEntryOf(row({ description: 'Mop up the meteors.\nMind the sparks.' }), ORIGIN)?.description).toBe('Mop up the meteors.\nMind the sparks.');
    expect(studioEntryOf(row({ description: '  Mop up the meteors. ' }), ORIGIN)?.description).toBe('Mop up the meteors.');
    for (const description of [null, undefined, '', '   ', 7, ['Mop'], 'x'.repeat(121), 'One\ntwo\nthree', 'See mygames.com', 'Call 555 123 4567', 'By @mia_plays', 'Bell\u0007']) {
      const entry = studioEntryOf(row({ description }), ORIGIN);
      expect(entry, JSON.stringify(description)).not.toBeNull();
      expect(entry).not.toHaveProperty('description');
    }
  });

  it('carries its preview video and poster keys (part 5b) when they are its own; a bad one is dropped, the game kept', () => {
    const video = `creator/${ID}/preview.0123abcd.mp4`;
    const poster = `creator/${ID}/poster.89abcdef.webp`;
    const both = studioEntryOf(row({ preview_video: video, preview_poster: poster }), ORIGIN);
    expect(both).toMatchObject({ previewVideo: video, poster });
    expect(studioEntryOf(row({ preview_poster: `creator/${ID}/poster.89abcdef.png` }), ORIGIN)?.poster).toBe(`creator/${ID}/poster.89abcdef.png`);
    // Either alone.
    expect(studioEntryOf(row({ preview_video: video, preview_poster: null }), ORIGIN)).not.toHaveProperty('poster');
    expect(studioEntryOf(row({ preview_video: null, preview_poster: poster }), ORIGIN)).not.toHaveProperty('previewVideo');
    const bad = [
      null,
      undefined,
      7,
      [video],
      '',
      `creator/u-ffffffffffff/preview.0123abcd.mp4`, // another game's
      `creator/${ID}/still.0123abcd.webp`, // another kind
      `creator/${ID}/preview.0123abcd.webm`, // not the worker's MP4
      `creator/${ID}/preview.0123ABCD.mp4`,
      `/creator/${ID}/preview.0123abcd.mp4`,
      `https://evil.example/creator/${ID}/preview.0123abcd.mp4`,
      `creator/${ID}/preview.0123abcd.mp4?x=1`,
      `creator/${ID}/../u-ffffffffffff/preview.0123abcd.mp4`,
    ];
    for (const value of bad) {
      const entry = studioEntryOf(row({ preview_video: value, preview_poster: value }), ORIGIN);
      expect(entry, JSON.stringify(value)).not.toBeNull();
      expect(entry, JSON.stringify(value)).not.toHaveProperty('previewVideo');
    }
    for (const value of [...bad, video, `creator/${ID}/poster.89abcdef.mp4`]) expect(studioMediaKey(value, ID, 'poster'), JSON.stringify(value)).toBeNull();
    expect(studioMediaKey(poster, ID, 'preview')).toBeNull();
    expect(studioMediaKey(poster, ID, 'poster')).toBe(poster);
  });

  it('drops a row whose build is anything but /u/<a studio build id>/ (never the row’s text)', () => {
    for (const build_url of [`https://evil.example/u/${ID}/`, `/u/${ID}`, `//evil.example/u/${ID}/`, `/builds/${ID}/`, `/play/`, `/u/${ID}/index.html`, `/u/${ID}/../u-ffffffffffff/`, '/u/pop-parade/', '/u/u-0123456789AB/', `/u/${ID}/?x=1`, null, undefined, 7]) {
      expect(studioEntryOf(row({ build_url }), ORIGIN), String(build_url)).toBeNull();
    }
  });

  it('game updates (2026-12-14): an updated game keeps its id and plays its latest update’s build', () => {
    const entry = studioEntryOf(row({ build_url: '/u/u-ffffffffffff/', title: 'Lantern Leap 2' }), ORIGIN);
    expect(entry).toMatchObject({ id: ID, title: 'Lantern Leap 2', build: '/u/u-ffffffffffff/', url: `${ORIGIN}/u/u-ffffffffffff/`, studio: true });
    // Its preview video and poster are still the GAME's own (creator/<game id>/…), never the build's.
    const video = `creator/${ID}/preview.0123abcd.mp4`;
    expect(studioEntryOf(row({ build_url: '/u/u-ffffffffffff/', preview_video: video }), ORIGIN)?.previewVideo).toBe(video);
    expect(studioEntryOf(row({ build_url: '/u/u-ffffffffffff/', preview_video: 'creator/u-ffffffffffff/preview.0123abcd.mp4' }), ORIGIN)?.previewVideo).toBeUndefined();
    // One card per game: the same id twice is still one entry.
    expect(studioEntries([row({ build_url: '/u/u-ffffffffffff/' }), row()], 50, ORIGIN).map((g) => [g.id, g.build])).toEqual([[ID, '/u/u-ffffffffffff/']]);
  });

  it('drops a row when any other field does not read', () => {
    const bad: Array<Record<string, unknown>> = [
      { id: 'pop-parade', build_url: '/u/pop-parade/' },
      { id: 'u-0123456789AB', build_url: '/u/u-0123456789AB/' },
      { id: 'u-0123', build_url: '/u/u-0123/' },
      { id: 42 },
      { id: null },
      { source: 'engine' },
      { source: 'licensed' },
      { template: 'runner' },
      { status: 'hidden' },
      { status: 'review' },
      { status: undefined },
      { title: '' },
      { title: '   ' },
      { title: 'x'.repeat(81) },
      { title: 'Bad\u0007title' },
      { title: 5 },
      { creator: '' },
      { creator: null },
      { creator_handle: 'Mia!' },
      { creator_handle: 'ab' },
      { creator_handle: 12 },
      { category: 'shooter' },
      { category: null },
      { length: 'long' },
      { length: undefined },
      { moods: 'silly' },
      { moods: null },
      { handle_mode: 'true' },
      { handle_mode: null },
      { created_at: 'yesterday' },
      { created_at: '' },
      { created_at: null },
    ];
    for (const over of bad) expect(studioEntryOf(row(over), ORIGIN), JSON.stringify(over)).toBeNull();
    for (const notARow of [null, undefined, [], 'row', 3]) expect(studioEntryOf(notARow, ORIGIN)).toBeNull();
  });

  it('keeps the rows that read, in order, each id once, at most the cap; anything but a list is none', () => {
    const other = 'u-aaaaaaaaaaaa';
    const rows = [row(), row({ title: '' }), row({ id: other, build_url: `/u/${other}/` }), row({ title: 'Again' })];
    expect(studioEntries(rows, STUDIO_GAMES_MAX, ORIGIN).map((g) => [g.id, g.title])).toEqual([
      [ID, 'Meteor Mop'],
      [other, 'Meteor Mop'],
    ]);
    expect(studioEntries(rows, 1, ORIGIN)).toHaveLength(1);
    expect(studioEntries(null)).toEqual([]);
    expect(studioEntries({ data: rows })).toEqual([]);
  });

  it('reads the UTC day of a Postgres timestamp, else null', () => {
    expect(utcDayOf('2026-12-08T23:59:59.999999+00:00')).toBe('2026-12-08');
    expect(utcDayOf('2026-12-08 23:30:00+00')).toBe('2026-12-08');
    expect(utcDayOf('2026-12-08T22:00:00-03:00')).toBe('2026-12-09');
    expect(utcDayOf('2026-12-08')).toBeNull();
    expect(utcDayOf('not a time')).toBeNull();
    expect(utcDayOf(1_765_000_000_000)).toBeNull();
  });

  it('knows a studio id the way the shared pattern does', () => {
    for (const id of [ID, 'u-ffffffffffff']) expect(isStudioGameId(id) && STUDIO_GAME_ID_PATTERN.test(id)).toBe(true);
    for (const id of ['pop-parade', 'u-FFFFFFFFFFFF', 'u-0123456789abc', '', null, 5]) expect(isStudioGameId(id)).toBe(false);
  });
});

describe('the merge after the catalog', () => {
  it('adds the studio games after the catalog’s own, in their order; an id the catalog has keeps the catalog’s; the same list when none is new', () => {
    const catalog = [catalogGame('pop-parade'), catalogGame('meldrop')];
    const a = studioGame('u-aaaaaaaaaaaa');
    const b = studioGame('u-bbbbbbbbbbbb');
    const merged = withStudioGames(catalog, [b, { ...studioGame('pop-parade'), title: 'Impostor' }, a, { ...b, title: 'Again' }]);
    expect(merged.map((g) => g.id)).toEqual(['pop-parade', 'meldrop', 'u-bbbbbbbbbbbb', 'u-aaaaaaaaaaaa']);
    expect(merged[0]?.title).toBe('pop-parade');
    expect(merged[2]?.title).toBe('u-bbbbbbbbbbbb');
    expect(withStudioGames(catalog, [])).toBe(catalog);
    expect(withStudioGames(catalog, [catalogGame('meldrop')])).toBe(catalog);
  });
});

describe('the studio catalog a page shares (once per TTL, never waits past its wait, a failure forgotten)', () => {
  it('reads the newest once for every screen within the TTL, again after it', async () => {
    let clock = 1_000;
    const games = [studioGame('u-aaaaaaaaaaaa')];
    const from = source({ newest: vi.fn(async () => games) });
    const studio = createStudioCatalog(from, { now: () => clock, ttlMs: 60_000 });
    expect(await studio.newest()).toEqual(games);
    expect(await studio.newest()).toEqual(games);
    expect(from.newest).toHaveBeenCalledTimes(1);
    expect(from.newest).toHaveBeenCalledWith(STUDIO_GAMES_MAX);
    clock += 60_000;
    await studio.newest();
    expect(from.newest).toHaveBeenCalledTimes(2);
  });

  it('a failed read is none and is asked again by the next screen', async () => {
    const games = [studioGame('u-aaaaaaaaaaaa')];
    const newest = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(games);
    const studio = createStudioCatalog(source({ newest }));
    expect(await studio.newest()).toEqual([]);
    expect(await studio.newest()).toEqual(games);
    expect(newest).toHaveBeenCalledTimes(2);
  });

  it('a slow read is waited for at most the wait (none yet); it goes on and the next screen has it', async () => {
    const slow = deferred<CatalogEntry[]>();
    const from = source({ newest: vi.fn(() => slow.promise) });
    const studio = createStudioCatalog(from, { waitMs: 15 });
    expect(await studio.newest()).toEqual([]);
    const games = [studioGame('u-aaaaaaaaaaaa')];
    slow.resolve(games);
    expect(await studio.newest()).toEqual(games);
    expect(from.newest).toHaveBeenCalledTimes(1);
  });

  it('by id: studio ids only, each once, read once per TTL (found or not), a failed read asked again', async () => {
    const a = studioGame('u-aaaaaaaaaaaa');
    const byIds = vi
      .fn()
      .mockImplementationOnce(async () => [a])
      .mockRejectedValueOnce(new Error('offline'))
      .mockImplementation(async (ids: string[]) => ids.filter((id) => id === 'u-cccccccccccc').map((id) => studioGame(id)));
    const studio = createStudioCatalog(source({ byIds }));
    expect(await studio.byIds(['pop-parade', ''])).toEqual([]);
    expect(byIds).not.toHaveBeenCalled();
    expect(await studio.byIds(['u-aaaaaaaaaaaa', 'u-bbbbbbbbbbbb', 'u-aaaaaaaaaaaa', 'pop-parade'])).toEqual([a]);
    expect(byIds).toHaveBeenLastCalledWith(['u-aaaaaaaaaaaa', 'u-bbbbbbbbbbbb']);
    // Both are known now (b as not published): no read.
    expect(await studio.byIds(['u-bbbbbbbbbbbb', 'u-aaaaaaaaaaaa'])).toEqual([a]);
    expect(byIds).toHaveBeenCalledTimes(1);
    // A failed read is none, and forgotten.
    expect(await studio.byIds(['u-cccccccccccc'])).toEqual([]);
    expect((await studio.byIds(['u-cccccccccccc'])).map((g) => g.id)).toEqual(['u-cccccccccccc']);
    expect(byIds).toHaveBeenCalledTimes(3);
  });

  it('by id: an id the newest list (read and fresh) has is answered from it, the rest read; not while the list is on its way', async () => {
    const a = studioGame('u-aaaaaaaaaaaa');
    const b = studioGame('u-bbbbbbbbbbbb');
    const old = studioGame('u-0000000000aa');
    const slow = deferred<CatalogEntry[]>();
    const byIds = vi.fn(async (ids: readonly string[]) => [a, b, old].filter((game) => ids.includes(game.id)));
    let clock = 1_000;
    const studio = createStudioCatalog(source({ newest: vi.fn(() => slow.promise), byIds }), { now: () => clock, ttlMs: 60_000 });
    const listing = studio.newest();
    // On its way: nothing to answer from yet.
    expect(await studio.byIds([a.id])).toEqual([a]);
    expect(byIds).toHaveBeenLastCalledWith([a.id]);
    slow.resolve([a, b]);
    expect(await listing).toEqual([a, b]);
    expect(await studio.byIds([old.id, b.id])).toEqual([old, b]);
    expect(byIds).toHaveBeenLastCalledWith([old.id]);
    expect(byIds).toHaveBeenCalledTimes(2);
    // A list past its TTL answers nothing: the id is read.
    clock += 60_000;
    expect(await studio.byIds([b.id])).toEqual([b]);
    expect(byIds).toHaveBeenLastCalledWith([b.id]);
  });

  it('is none without Supabase (unit tests, the e2e, the lint)', () => {
    expect(appStudioCatalog()).toBeNull();
  });
});

describe('loadCatalogIndex with the studio games', () => {
  const published = { games: [catalogGame('pop-parade'), catalogGame('meldrop')] };
  const serve = (status = 200) => vi.stubGlobal('fetch', async () => new Response(JSON.stringify(published), { status }));
  const fake = (newest: CatalogEntry[], byId: CatalogEntry[] = []): StudioCatalog & { byIds: ReturnType<typeof vi.fn> } => ({ newest: vi.fn(async () => newest), byIds: vi.fn(async (ids: readonly string[]) => byId.filter((g) => ids.includes(g.id))) });

  it('adds the newest after the catalog, one each (the catalog’s own wins), and asks for nothing by id without a link', async () => {
    serve();
    const studio = fake([studioGame('u-bbbbbbbbbbbb'), { ...studioGame('meldrop'), title: 'Impostor' }, studioGame('u-aaaaaaaaaaaa')]);
    const index = await loadCatalogIndex(undefined, { studio, search: '' });
    expect(index.games.map((g) => g.id)).toEqual(['pop-parade', 'meldrop', 'u-bbbbbbbbbbbb', 'u-aaaaaaaaaaaa']);
    expect(index.games.find((g) => g.id === 'meldrop')?.title).toBe('meldrop');
    expect(studio.byIds).not.toHaveBeenCalled();
  });

  it('without Supabase, or with none published, the index as it is', async () => {
    serve();
    expect((await loadCatalogIndex(undefined, { studio: null })).games).toEqual(published.games);
    expect((await loadCatalogIndex(undefined, { studio: fake([]) })).games).toEqual(published.games);
    // The app's own: none in tests.
    expect((await loadCatalogIndex()).games).toEqual(published.games);
  });

  it('a catalog that cannot be read still fails, whatever the studio games', async () => {
    serve(503);
    await expect(loadCatalogIndex(undefined, { studio: fake([studioGame('u-aaaaaaaaaaaa')]) })).rejects.toThrow('503');
  });

  it('2026-12-28: the list is asked for once in five minutes; a failure is not kept, and the players’ games join at every call', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      let status = 503;
      const ask = vi.fn(async (_input: string) => new Response(JSON.stringify(published), { status }));
      vi.stubGlobal('fetch', ask);
      const asks = () => ask.mock.calls.filter(([url]) => String(url).endsWith('/catalog/index.json')).length;
      await expect(loadCatalogIndex(undefined, { studio: null })).rejects.toThrow('503');
      status = 200;
      await loadCatalogIndex(undefined, { studio: null });
      expect(asks()).toBe(2);
      const linked = studioGame('u-0000000000aa');
      vi.advanceTimersByTime(4 * 60_000);
      const second = await loadCatalogIndex(undefined, { studio: fake([], [linked]), search: `?${GAME_PARAM}=${linked.id}` });
      expect(second.games.map((g) => g.id)).toEqual(['pop-parade', 'meldrop', linked.id]);
      expect(asks()).toBe(2);
      expect((await loadCatalogIndex(undefined, { studio: null })).games.map((g) => g.id), 'the linked game is not kept').toEqual(['pop-parade', 'meldrop']);
      vi.advanceTimersByTime(2 * 60_000);
      await loadCatalogIndex(undefined, { studio: null });
      expect(asks()).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it('a deep link to a studio game that is not among the newest fetches it by id and adds it; a catalog game’s link asks nothing', async () => {
    serve();
    const old = studioGame('u-0000000000aa', 'Old But Gold');
    const studio = fake([studioGame('u-bbbbbbbbbbbb')], [old]);
    const index = await loadCatalogIndex(undefined, { studio, search: `?${GAME_PARAM}=${old.id}&s=share` });
    expect(studio.byIds).toHaveBeenCalledWith([old.id]);
    expect(index.games.map((g) => g.id)).toEqual(['pop-parade', 'meldrop', 'u-bbbbbbbbbbbb', old.id]);
    const other = fake([]);
    await loadCatalogIndex(undefined, { studio: other, search: `?${GAME_PARAM}=pop-parade` });
    expect(other.byIds).not.toHaveBeenCalled();
  });
});

describe('the deep link to a studio game (/?g=<id>)', () => {
  it('is the feed’s game link: the share format carries it and the catalog reads it back', () => {
    expect(STUDIO_LINK_PARAM).toBe(GAME_PARAM);
    const link = shareUrl(ID, 'https://swipeandplay.pages.dev');
    expect(link).toBe(`https://swipeandplay.pages.dev/?g=${ID}&s=share`);
    expect(linkedStudioGame(new URL(link).search)).toBe(ID);
    expect(linkedStudioGame(`?g=${ID}`)).toBe(ID);
    expect(linkedStudioGame('?g=pop-parade')).toBeNull();
    expect(linkedStudioGame('')).toBeNull();
  });

  it('opens on the studio game first, though the newest page did not carry it', async () => {
    vi.stubGlobal('fetch', async () => new Response(JSON.stringify({ games: Array.from({ length: 12 }, (_, i) => catalogGame(`game-${i}`)) }), { status: 200 }));
    const old = studioGame('u-0000000000aa', 'Old But Gold');
    const studio: StudioCatalog = { newest: async () => [studioGame('u-bbbbbbbbbbbb')], byIds: async (ids) => (ids.includes(old.id) ? [old] : []) };
    const search = `?${GAME_PARAM}=${old.id}`;
    const index = await loadCatalogIndex(undefined, { studio, search });
    const plan = planFeed({ search, session: null, local: null, navigation: 'navigate', seed: () => 7, hooks: null });
    expect(plan.first).toBe(old.id);
    const ordered = applyPlan(index.games, plan);
    expect(ordered[0]?.id).toBe(old.id);
    expect(ordered[0]?.build).toBe(`/u/${old.id}/`);
    expect(new Set(ordered.map((g) => g.id)).size).toBe(14);
  });
});
