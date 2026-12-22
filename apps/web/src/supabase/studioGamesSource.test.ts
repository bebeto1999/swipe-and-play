import type { SupabaseClient } from '@supabase/supabase-js';
import { describe, expect, it } from 'vitest';
import { STUDIO_GAMES_COLUMNS_WITH_LOOKS, STUDIO_GAMES_COLUMNS, STUDIO_GAMES_COLUMNS_BEFORE_DESCRIPTION, STUDIO_GAMES_COLUMNS_BEFORE_READINESS, STUDIO_GAMES_COLUMNS_WITH_PREVIEW, STUDIO_GAMES_COLUMNS_WITH_REMIX, STUDIO_GAMES_MAX } from '../catalog/studioGames';
import { appStudioCatalog, createSupabaseStudioGames } from './studioGamesSource';

// The merge with mMiner (2026-12-08): the published Studio games read from public.games on a fake client (no network):
// the players' read narrowed to the review's rows, newest first, capped, with a deadline; every row checked on the device.

interface Call {
  table: string;
  columns?: string;
  filters: Array<[string, string, unknown]>;
  order: Array<[string, unknown]>;
  limit?: number;
  signal?: AbortSignal;
}

interface Answer {
  data?: unknown;
  error?: { message: string; code?: string } | null;
  status?: number;
}

/** A client that records each chain and answers it with `answer` (which may never settle). */
function fakeClient(answer: (call: Call) => Answer | Promise<Answer>) {
  const calls: Call[] = [];
  const client = {
    from(table: string) {
      return {
        select(columns?: string) {
          const call: Call = { table, columns, filters: [], order: [] };
          calls.push(call);
          const chain = {
            eq: (column: string, value: unknown) => (call.filters.push(['eq', column, value]), chain),
            like: (column: string, value: unknown) => (call.filters.push(['like', column, value]), chain),
            in: (column: string, value: unknown) => (call.filters.push(['in', column, value]), chain),
            order: (column: string, options: unknown) => (call.order.push([column, options]), chain),
            limit: (n: number) => ((call.limit = n), chain),
            abortSignal: (signal: AbortSignal) => ((call.signal = signal), chain),
            then<A, B>(resolve: (value: { data: unknown; error: Answer['error']; status: number }) => A, reject?: (reason: unknown) => B) {
              return Promise.resolve()
                .then(() => answer(call))
                .then((r) => ({ data: r.data ?? null, error: r.error ?? null, status: r.status ?? (r.error ? 400 : 200) }))
                .then(resolve, reject);
            },
          };
          return chain;
        },
      };
    },
  };
  return { client: client as unknown as SupabaseClient, calls };
}

const row = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  source: 'submitted',
  template: 'html5',
  title: `Game ${id}`,
  creator: 'mia_plays',
  creator_handle: 'mia_plays',
  category: 'timing',
  moods: ['chill'],
  length: 'short',
  build_url: `/u/${id}/`,
  handle_mode: false,
  status: 'published',
  created_at: '2026-12-08T10:00:00+00:00',
  ...over,
});

const NARROW: Array<[string, string, unknown]> = [
  ['eq', 'source', 'submitted'],
  ['eq', 'template', 'html5'],
  ['eq', 'status', 'published'],
  ['like', 'id', 'u-%'],
];

describe('the studio games on Supabase', () => {
  it('newest: the players’ read of public.games, narrowed to the review’s rows, newest first, at most 50, with a deadline; rows that do not read dropped', async () => {
    const fake = fakeClient(() => ({ data: [row('u-bbbbbbbbbbbb'), row('u-aaaaaaaaaaaa', { build_url: 'https://evil.example/' }), row('pop-parade'), row('u-cccccccccccc')] }));
    const games = await createSupabaseStudioGames({ client: async () => fake.client }).newest(STUDIO_GAMES_MAX);
    expect(games.map((g) => g.id)).toEqual(['u-bbbbbbbbbbbb', 'u-cccccccccccc']);
    expect(games[0]).toMatchObject({ source: 'submitted', template: 'html5', build: '/u/u-bbbbbbbbbbbb/', studio: true, added: '2026-12-08' });
    expect(fake.calls).toHaveLength(1);
    const [call] = fake.calls;
    expect(call?.table).toBe('games');
    expect(call?.columns).toBe(STUDIO_GAMES_COLUMNS_WITH_LOOKS);
    expect(call?.filters).toEqual(NARROW);
    expect(call?.order).toEqual([
      ['created_at', { ascending: false }],
      ['id', { ascending: true }],
    ]);
    expect(call?.limit).toBe(50);
    expect(call?.signal).toBeInstanceOf(AbortSignal);
    expect(call?.signal?.aborted).toBe(false);
  });

  it('reads only columns players are granted (never who sent it), and filters on none it is not', () => {
    const all = STUDIO_GAMES_COLUMNS_WITH_LOOKS.split(',').map((c) => c.trim());
    const columns = STUDIO_GAMES_COLUMNS.split(',').map((c) => c.trim());
    // readiness: granted by 20261209030000_readiness.sql (the polish plan, point 3); description by
    // 20261210040000_game_descriptions.sql (2026-12-09); preview_video and preview_poster by part 5b's migration.
    // Remix, rethought (2026-12-16): remix_of, remix_root, remix and remix_in_feed by 20261216020000_remix.sql.
    const granted = ['id', 'source', 'template', 'title', 'creator', 'creator_handle', 'category', 'moods', 'length', 'definition', 'build_url', 'preview', 'handle_mode', 'status', 'created_at', 'updated_at', 'readiness', 'description', 'preview_video', 'preview_poster', 'remix_of', 'remix_root', 'remix', 'remix_in_feed', 'cover', 'preview_song'];
    for (const column of [...all, ...NARROW.map(([, c]) => c)]) expect(granted, column).toContain(column);
    for (const hidden of ['submitted_by', 'published_at', 'creator_hidden']) expect(all).not.toContain(hidden);
    expect(all).toEqual([...columns, 'preview_video', 'preview_poster', 'remix_of', 'remix_root', 'remix', 'remix_in_feed', 'cover', 'preview_song']);
    expect(STUDIO_GAMES_COLUMNS_WITH_PREVIEW.split(',').map((c) => c.trim())).toEqual([...columns, 'preview_video', 'preview_poster']);
    expect(columns.slice(-2)).toEqual(['readiness', 'description']);
    expect(STUDIO_GAMES_COLUMNS_BEFORE_DESCRIPTION.split(',').map((c) => c.trim())).toEqual(columns.slice(0, -1));
    expect(STUDIO_GAMES_COLUMNS_BEFORE_READINESS.split(',').map((c) => c.trim())).toEqual(columns.slice(0, -2));
  });

  it('reads the readiness (ready when it passed); a database without the column yet is read again without it, from then on', async () => {
    const fake = fakeClient((call) =>
      call.columns?.includes('readiness') ? { error: { message: 'column games.readiness does not exist', code: '42703' }, status: 400 } : { data: [row('u-bbbbbbbbbbbb')] },
    );
    const studio = createSupabaseStudioGames({ client: async () => fake.client });
    expect((await studio.newest(STUDIO_GAMES_MAX)).map((g) => g.id)).toEqual(['u-bbbbbbbbbbbb']);
    expect(fake.calls.map((c) => c.columns)).toEqual([STUDIO_GAMES_COLUMNS_WITH_LOOKS, STUDIO_GAMES_COLUMNS_WITH_REMIX, STUDIO_GAMES_COLUMNS_WITH_PREVIEW, STUDIO_GAMES_COLUMNS, STUDIO_GAMES_COLUMNS_BEFORE_DESCRIPTION, STUDIO_GAMES_COLUMNS_BEFORE_READINESS]);
    expect(fake.calls[5]?.filters).toEqual(NARROW);
    expect((await studio.byIds(['u-bbbbbbbbbbbb'])).map((g) => g.id)).toEqual(['u-bbbbbbbbbbbb']);
    expect(fake.calls.map((c) => c.columns).slice(6)).toEqual([STUDIO_GAMES_COLUMNS_BEFORE_READINESS]);

    const now = fakeClient(() => ({ data: [row('u-bbbbbbbbbbbb', { readiness: { score: 86, passed: true, checks: [] } }), row('u-cccccccccccc', { readiness: null })] }));
    const games = await createSupabaseStudioGames({ client: async () => now.client }).newest(STUDIO_GAMES_MAX);
    expect(games.map((g) => [g.id, g.ready])).toEqual([['u-bbbbbbbbbbbb', true], ['u-cccccccccccc', undefined]]);
    expect(now.calls).toHaveLength(1);

    // Any other failure is not read again.
    const other = fakeClient(() => ({ error: { message: 'permission denied', code: '42501' }, status: 401 }));
    await expect(createSupabaseStudioGames({ client: async () => other.client }).newest(STUDIO_GAMES_MAX)).rejects.toThrow('permission denied');
    expect(other.calls).toHaveLength(1);
  });


  it('reads the description (2026-12-09); a database with the readiness but not the description yet is read again without it alone', async () => {
    const fake = fakeClient((call) =>
      call.columns?.includes('description') ? { error: { message: 'column games.description does not exist', code: '42703' }, status: 400 } : { data: [row('u-bbbbbbbbbbbb', { readiness: { score: 86, passed: true, checks: [] } })] },
    );
    const studio = createSupabaseStudioGames({ client: async () => fake.client });
    expect((await studio.newest(STUDIO_GAMES_MAX)).map((g) => [g.id, g.ready])).toEqual([['u-bbbbbbbbbbbb', true]]);
    expect(fake.calls.map((c) => c.columns)).toEqual([STUDIO_GAMES_COLUMNS_WITH_LOOKS, STUDIO_GAMES_COLUMNS_WITH_REMIX, STUDIO_GAMES_COLUMNS_WITH_PREVIEW, STUDIO_GAMES_COLUMNS, STUDIO_GAMES_COLUMNS_BEFORE_DESCRIPTION]);
    await studio.byIds(['u-bbbbbbbbbbbb']);
    expect(fake.calls.map((c) => c.columns).slice(5)).toEqual([STUDIO_GAMES_COLUMNS_BEFORE_DESCRIPTION]);

    const two = 'Hop the clouds.\nMind the gaps.';
    const now = fakeClient(() => ({ data: [row('u-bbbbbbbbbbbb', { description: two }), row('u-cccccccccccc', { description: 'See mygames.com' }), row('u-dddddddddddd', { description: null })] }));
    const games = await createSupabaseStudioGames({ client: async () => now.client }).newest(STUDIO_GAMES_MAX);
    expect(games.map((g) => [g.id, g.description])).toEqual([['u-bbbbbbbbbbbb', two], ['u-cccccccccccc', undefined], ['u-dddddddddddd', undefined]]);
    expect(now.calls).toHaveLength(1);
  });

  it('reads the preview video and poster (part 5b); a database without them yet is read again without them alone, from then on', async () => {
    const fake = fakeClient((call) =>
      call.columns?.includes('preview_video') ? { error: { message: 'column games.preview_video does not exist', code: '42703' }, status: 400 } : { data: [row('u-bbbbbbbbbbbb', { description: 'Hop.' })] },
    );
    const studio = createSupabaseStudioGames({ client: async () => fake.client });
    expect((await studio.newest(STUDIO_GAMES_MAX)).map((g) => [g.id, g.description, g.previewVideo])).toEqual([['u-bbbbbbbbbbbb', 'Hop.', undefined]]);
    expect(fake.calls.map((c) => c.columns)).toEqual([STUDIO_GAMES_COLUMNS_WITH_LOOKS, STUDIO_GAMES_COLUMNS_WITH_REMIX, STUDIO_GAMES_COLUMNS_WITH_PREVIEW, STUDIO_GAMES_COLUMNS]);
    await studio.byIds(['u-bbbbbbbbbbbb']);
    expect(fake.calls.map((c) => c.columns).slice(4)).toEqual([STUDIO_GAMES_COLUMNS]);

    const video = 'creator/u-bbbbbbbbbbbb/preview.0123abcd.mp4';
    const poster = 'creator/u-bbbbbbbbbbbb/poster.89abcdef.webp';
    const now = fakeClient(() => ({ data: [row('u-bbbbbbbbbbbb', { preview_video: video, preview_poster: poster }), row('u-cccccccccccc', { preview_video: video, preview_poster: null })] }));
    const games = await createSupabaseStudioGames({ client: async () => now.client }).newest(STUDIO_GAMES_MAX);
    // Another game's key is dropped, the game kept.
    expect(games.map((g) => [g.id, g.previewVideo, g.poster])).toEqual([['u-bbbbbbbbbbbb', video, poster], ['u-cccccccccccc', undefined, undefined]]);
    expect(now.calls).toHaveLength(1);
  });

  it('reads the creator’s screenshot and song (2026-12-22): a key of a checked picture and one of our songs, anything else dropped, the game kept; a database without them is read again without them alone', async () => {
    const cover = `photos/00000000-0000-4000-8000-000000000000/${'a'.repeat(64)}.webp`;
    const now = fakeClient(() => ({ data: [row('u-bbbbbbbbbbbb', { cover, preview_song: 'funky' }), row('u-cccccccccccc', { cover: 'https://evil.example/x.webp', preview_song: 'my-own.mp3' }), row('u-dddddddddddd', { cover: null, preview_song: null })] }));
    const games = await createSupabaseStudioGames({ client: async () => now.client }).newest(STUDIO_GAMES_MAX);
    expect(games.map((g) => [g.id, g.cover, g.song])).toEqual([['u-bbbbbbbbbbbb', cover, 'funky'], ['u-cccccccccccc', undefined, undefined], ['u-dddddddddddd', undefined, undefined]]);
    const older = fakeClient((call) => (call.columns?.includes('cover') ? { error: { message: 'column games.cover does not exist', code: '42703' }, status: 400 } : { data: [row('u-bbbbbbbbbbbb')] }));
    expect((await createSupabaseStudioGames({ client: async () => older.client }).newest(STUDIO_GAMES_MAX)).map((g) => g.id)).toEqual(['u-bbbbbbbbbbbb']);
    expect(older.calls.map((c) => c.columns)).toEqual([STUDIO_GAMES_COLUMNS_WITH_LOOKS, STUDIO_GAMES_COLUMNS_WITH_REMIX]);
  });

  it('Remix, rethought: a remix reads with its additions and the original it credits (read once per batch); a database without the remix columns is read again without them alone', async () => {
    const fake = fakeClient((call) =>
      call.columns?.includes('remix_root') ? { error: { message: 'column games.remix_root does not exist', code: '42703' }, status: 400 } : { data: [row('u-bbbbbbbbbbbb')] },
    );
    const studio = createSupabaseStudioGames({ client: async () => fake.client });
    expect((await studio.newest(STUDIO_GAMES_MAX)).map((g) => [g.id, g.remix])).toEqual([['u-bbbbbbbbbbbb', undefined]]);
    expect(fake.calls.map((c) => c.columns)).toEqual([STUDIO_GAMES_COLUMNS_WITH_LOOKS, STUDIO_GAMES_COLUMNS_WITH_REMIX, STUDIO_GAMES_COLUMNS_WITH_PREVIEW]);

    const remix = (id: string, root: string) => row(id, { remix_of: root, remix_root: root, remix: { line: 'Beat me!' }, remix_in_feed: true });
    const now = fakeClient((call) =>
      call.columns === 'id, title, creator, creator_handle'
        ? { data: [{ id: 'followme', title: 'Follow Me', creator: 'Swipe And Play', creator_handle: 'swipeandplay' }] }
        : { data: [remix('u-bbbbbbbbbbbb', 'followme'), remix('u-cccccccccccc', 'u-dddddddddddd'), row('u-eeeeeeeeeeee')] },
    );
    const games = await createSupabaseStudioGames({ client: async () => now.client }).newest(STUDIO_GAMES_MAX);
    expect(games.map((g) => [g.id, g.remix?.credit === undefined ? 'none' : (g.remix.credit?.title ?? null)])).toEqual([
      ['u-bbbbbbbbbbbb', 'Follow Me'],
      ['u-cccccccccccc', null],
      ['u-eeeeeeeeeeee', 'none'],
    ]);
    expect(now.calls).toHaveLength(2);
    expect(now.calls[1]?.filters).toEqual([
      ['eq', 'status', 'published'],
      ['in', 'id', ['followme', 'u-dddddddddddd']],
    ]);
  });
  it('never asks for more than the cap', async () => {
    const fake = fakeClient(() => ({ data: [] }));
    const studio = createSupabaseStudioGames({ client: async () => fake.client });
    await studio.newest(500);
    await studio.newest(0);
    expect(fake.calls.map((c) => c.limit)).toEqual([50, 1]);
  });

  it('a refused read rejects (the catalog reads it as none)', async () => {
    const fake = fakeClient(() => ({ error: { message: 'permission denied for table games', code: '42501' }, status: 401 }));
    await expect(createSupabaseStudioGames({ client: async () => fake.client }).newest(10)).rejects.toThrow('permission denied');
    await expect(createSupabaseStudioGames({ client: () => Promise.reject(new Error('no client')) }).newest(10)).rejects.toThrow('no client');
  });

  it('a read past its deadline is aborted and rejects', async () => {
    const fake = fakeClient(() => new Promise<Answer>(() => undefined));
    await expect(createSupabaseStudioGames({ client: async () => fake.client, timeoutMs: 20 }).newest(10)).rejects.toThrow('20 ms');
    expect(fake.calls[0]?.signal?.aborted).toBe(true);
  });

  it('by id: the same narrowed read for the studio ids asked (each once), none asked for nothing, rows not asked for dropped', async () => {
    const fake = fakeClient(() => ({ data: [row('u-aaaaaaaaaaaa'), row('u-ffffffffffff')] }));
    const studio = createSupabaseStudioGames({ client: async () => fake.client });
    expect(await studio.byIds(['pop-parade', 'u-NOT-AN-ID'])).toEqual([]);
    expect(fake.calls).toHaveLength(0);
    const games = await studio.byIds(['u-aaaaaaaaaaaa', 'pop-parade', 'u-aaaaaaaaaaaa', 'u-bbbbbbbbbbbb']);
    expect(games.map((g) => g.id)).toEqual(['u-aaaaaaaaaaaa']);
    expect(fake.calls[0]?.filters).toEqual([...NARROW, ['in', 'id', ['u-aaaaaaaaaaaa', 'u-bbbbbbbbbbbb']]]);
    expect(fake.calls[0]?.signal).toBeInstanceOf(AbortSignal);
  });

  it('is none in the app without Supabase', () => {
    expect(appStudioCatalog()).toBeNull();
  });
});
