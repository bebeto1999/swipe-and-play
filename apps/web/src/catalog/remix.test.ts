import { describe, expect, it, vi } from 'vitest';
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { CatalogEntry } from './catalog';
import { NOT_REMIXABLE, canRemix, creditIds, creditOf, creditWords, playRemixSound, remixSoundUrl, remixUrl, withCredits } from './remix';
import { STUDIO_GAMES_COLUMN_STEPS, studioEntryOf } from './studioGames';
import { REMIX_SPREAD, feedRemixes, orderFeed, spreadRemixes } from '../feed/order';
import { createSupabaseRemixes, parseWall, wallFaceUrl } from '../social/remixes';
import { remixItems, remixLine } from '../activity/Activity';

// Remix, rethought (2026-12-16): the app's side of a remix, apart from the screens.

const BUILDS = join(__dirname, '..', '..', '..', 'games', 'public', 'builds');
const ORIGIN = 'https://games.example';

const row = (over: Record<string, unknown> = {}) => ({
  id: 'u-b0b0b0b0b0b0',
  source: 'submitted',
  template: 'html5',
  title: 'Follow Me with @bobo',
  creator: 'bobo',
  creator_handle: 'bobo',
  category: 'runner',
  moods: ['silly'],
  length: 'short',
  build_url: '/u/u-b0b0b0b0b0b0/',
  handle_mode: false,
  status: 'published',
  created_at: '2026-12-16T10:00:00Z',
  remix_of: 'followme',
  remix_root: 'followme',
  remix: { line: 'Beat me!', look: 'night', face: 'assets/a_face.webp', faceKind: 'photo', sounds: { start: 'assets/a_s.wav', end: 'assets/a_e.wav' } },
  remix_in_feed: false,
  ...over,
});

describe('which games can be remixed', () => {
  it('every game made in the studio: a Studio game, a house game built with it; never one built elsewhere', () => {
    expect(canRemix({ build: '/u/u-a0a0a0a0a0a0/' })).toBe(true);
    expect(canRemix({ build: '/builds/followme/' })).toBe(true);
    expect(canRemix({ build: '/builds/meldrop/' })).toBe(false);
    expect(canRemix({})).toBe(false);
    expect(canRemix({ build: 'https://elsewhere.example/builds/x/' })).toBe(false);
    expect(canRemix({ build: '/builds/../x/' })).toBe(false);
    expect(remixUrl('u-a0a0a0a0a0a0')).toBe('/studio/#/remix/u-a0a0a0a0a0a0');
  });

  it('NOT_REMIXABLE is exactly the house builds with no game.js carrying a project', () => {
    const without = readdirSync(BUILDS)
      .filter((id) => !existsSync(join(BUILDS, id, 'game.js')) || !/^window\.__MMINER_PROJECT__ = /m.test(readFileSync(join(BUILDS, id, 'game.js'), 'utf8')))
      .sort();
    expect(without).toEqual([...NOT_REMIXABLE].sort());
  });
});

describe('a remix on its catalog entry', () => {
  it('the row’s remix columns are read first (an older database is asked without them)', () => {
    // 2026-12-22: the screenshot and the song first, then as before.
    expect(STUDIO_GAMES_COLUMN_STEPS[0]).toMatch(/, remix_of, remix_root, remix, remix_in_feed, cover, preview_song$/);
    expect(STUDIO_GAMES_COLUMN_STEPS[1]).toMatch(/, remix_of, remix_root, remix, remix_in_feed$/);
    expect(STUDIO_GAMES_COLUMN_STEPS[2]).not.toMatch(/remix/);
  });

  it('a remix row reads with its additions; a game that is not one carries none; a bad remix is dropped, the game kept', () => {
    const entry = studioEntryOf(row(), ORIGIN);
    expect(entry?.remix).toEqual({ line: 'Beat me!', look: 'night', face: 'assets/a_face.webp', faceKind: 'photo', sounds: { start: 'assets/a_s.wav', end: 'assets/a_e.wav' }, of: 'followme', root: 'followme', inFeed: false });
    expect(studioEntryOf(row({ remix: null, remix_of: null, remix_root: null }), ORIGIN)?.remix).toBeUndefined();
    const odd = studioEntryOf(row({ remix: { sounds: { start: '../../x.wav' } }, remix_in_feed: true, remix_root: null }), ORIGIN);
    expect(odd?.remix).toEqual({ of: 'followme', root: null, inFeed: true });
    expect(studioEntryOf(row({ remix: 'nope' }), ORIGIN)?.remix).toBeUndefined();
  });

  it('the credit: the original’s title and maker (the house by its name), or the calm words once it is gone', () => {
    const credit = creditOf({ id: 'followme', title: 'Follow Me', creator: 'Swipe And Play', creator_handle: 'swipeandplay' });
    expect(creditWords(credit)).toBe('Remix of Follow Me by Swipe And Play');
    expect(creditWords(creditOf({ id: 'u-a0a0a0a0a0a0', title: 'Lantern Leap', creator: 'kofi', creator_handle: 'kofi' }))).toBe('Remix of Lantern Leap by @kofi');
    expect(creditWords(creditOf({ id: 'u-a0a0a0a0a0a0', title: 'Lantern Leap', creator: 'Kofi A', creator_handle: null }))).toBe('Remix of Lantern Leap by Kofi A');
    expect(creditWords(null)).toBe('Remix of a game no longer on Swipe And Play');
    expect(creditOf({ id: '../x', title: 'T', creator: 'c' })).toBeNull();
    const games = [studioEntryOf(row(), ORIGIN)!, studioEntryOf(row({ id: 'u-c0c0c0c0c0c0', build_url: '/u/u-c0c0c0c0c0c0/', remix_root: 'u-dddddddddddd' }), ORIGIN)!, studioEntryOf(row({ id: 'u-e0e0e0e0e0e0', build_url: '/u/u-e0e0e0e0e0e0/', remix: null }), ORIGIN)!];
    expect(creditIds(games)).toEqual(['followme', 'u-dddddddddddd']);
    const credited = withCredits(games, new Map([['followme', credit!]]));
    expect(credited[0]?.remix?.credit).toEqual(credit);
    expect(credited[1]?.remix?.credit, 'not answered: gone').toBeNull();
    expect(credited[2]?.remix).toBeUndefined();
  });

  it('its start and end sounds are files of its build on the game origin, played once, with any failure quiet', () => {
    const entry = studioEntryOf(row(), ORIGIN)!;
    expect(remixSoundUrl(entry, 'start', ORIGIN)).toBe(`${ORIGIN}/u/u-b0b0b0b0b0b0/assets/a_s.wav`);
    expect(remixSoundUrl({ build: '/builds/followme/' }, 'end', ORIGIN)).toBeNull();
    const played: string[] = [];
    const make = (url: string) => ({ play: () => (played.push(url), Promise.reject(new Error('no autoplay'))), pause: vi.fn() }) as unknown as HTMLAudioElement;
    playRemixSound(entry, 'end', ORIGIN, make);
    playRemixSound({ build: '/builds/followme/' }, 'start', ORIGIN, make);
    expect(played).toEqual([`${ORIGIN}/u/u-b0b0b0b0b0b0/assets/a_e.wav`]);
  });
});

describe('remixes in the main feed', () => {
  const studio = (id: string, remix?: Partial<NonNullable<CatalogEntry['remix']>>): CatalogEntry =>
    ({ id, template: 'html5', title: id, creator: 'c', tags: [], length: 'short', url: '', studio: true, ...(remix ? { remix: { of: 'r', root: 'r', inFeed: true, ...remix } } : {}) }) as CatalogEntry;

  it('a remix only once somebody other than its maker liked it, but a deep link’s always', () => {
    const games = [studio('u-000000000001'), studio('u-000000000002', { inFeed: false }), studio('u-000000000003', { inFeed: true })];
    expect(feedRemixes(games).map((g) => g.id)).toEqual(['u-000000000001', 'u-000000000003']);
    expect(feedRemixes(games, 'u-000000000002').map((g) => g.id)).toEqual(['u-000000000001', 'u-000000000002', 'u-000000000003']);
  });

  it('never two remixes of one original close together; others keep their order', () => {
    const games = [studio('a1', { root: 'A' }), studio('a2', { root: 'A' }), studio('b1', { root: 'B' }), studio('x'), studio('a3', { root: 'A' }), studio('y')];
    const out = spreadRemixes(games).map((g) => g.id);
    expect(out.slice().sort()).toEqual(games.map((g) => g.id).sort());
    const roots = spreadRemixes(games).map((g) => g.remix?.root ?? null);
    for (let i = 0; i < roots.length; i++) {
      for (let j = i + 1; j < Math.min(roots.length, i + REMIX_SPREAD); j++) if (roots[i] === 'A' && roots[j] === 'A' && j < roots.length - 1) throw new Error(`A at ${i} and ${j}: ${out.join(',')}`);
    }
    expect(out[0]).toBe('a1');
    // Only remixes of one game: they all come, in order.
    expect(spreadRemixes([studio('a1', { root: 'A' }), studio('a2', { root: 'A' })]).map((g) => g.id)).toEqual(['a1', 'a2']);
  });

  it('the feed deals no remix nobody else liked yet', () => {
    const house = Array.from({ length: 12 }, (_, i) => ({ id: `h${i}`, template: 'html5', title: `h${i}`, creator: 'c', tags: [], length: 'short', url: '' }) as CatalogEntry);
    const order = orderFeed([...house, studio('u-000000000002', { inFeed: false }), studio('u-000000000003', { inFeed: true })], { seed: 7, isNewPlayer: false });
    expect(order.map((g) => g.id)).not.toContain('u-000000000002');
    expect(order.map((g) => g.id)).toContain('u-000000000003');
  });
});

describe('the face wall and the counts', () => {
  it('reads the wall’s rows (a Studio game’s id and build, a remix that reads); its faces are files of their builds', () => {
    const wall = parseWall(
      {
        game: 'followme',
        total: 3,
        remixes: [
          { id: 'u-b0b0b0b0b0b0', title: 'Follow Me with @bo', creator: 'bo', handle: 'bo', build_url: '/u/u-b0b0b0b0b0b0/', remix: { face: 'assets/f.webp', faceKind: 'drawn' }, created_at: '2026-12-16T10:00:00Z' },
          { id: 'followme', title: 'x', creator: 'x', build_url: '/builds/followme/', remix: { line: 'x' } },
          { id: 'u-c0c0c0c0c0c0', title: 'Words', creator: 'cy', handle: null, build_url: '/u/u-c0c0c0c0c0c0/', remix: { line: 'Hi' } },
        ],
      },
      'followme',
    );
    expect(wall.total).toBe(3);
    expect(wall.remixes.map((r) => r.id)).toEqual(['u-b0b0b0b0b0b0', 'u-c0c0c0c0c0c0']);
    expect(wallFaceUrl(wall.remixes[0]!, ORIGIN)).toBe(`${ORIGIN}/u/u-b0b0b0b0b0b0/assets/f.webp`);
    expect(wallFaceUrl(wall.remixes[1]!, ORIGIN)).toBeNull();
    expect(parseWall(null, 'g')).toEqual({ game: 'g', total: 0, remixes: [] });
  });

  it('asks the server’s functions; a database without them answers none', async () => {
    const rpc = vi.fn(async (name: string) =>
      name === 'remix_counts' ? { data: [{ game: 'followme', remixes: 38 }, { game: 'x', remixes: 0 }], error: null, status: 200 } : { data: null, error: { code: '42883', message: 'function public.game_remixes does not exist' }, status: 404 },
    );
    const source = createSupabaseRemixes(async () => ({ rpc }) as unknown as SupabaseClient);
    expect([...(await source.counts(['followme', 'x', 'y']))]).toEqual([
      ['followme', 38],
      ['x', 0],
      ['y', 0],
    ]);
    expect(rpc).toHaveBeenCalledWith('remix_counts', { p_games: ['followme', 'x', 'y'] });
    expect(await source.wall('followme', 'new')).toEqual({ game: 'followme', total: 0, remixes: [] });
    expect(rpc).toHaveBeenLastCalledWith('game_remixes', { p_game: 'followme', p_order: 'new', p_limit: 30, p_offset: 0 });
  });
});

describe('Activity: somebody remixed your game', () => {
  it('a line per remix whose game could be read, newest first', () => {
    const games = [studioEntryOf(row(), ORIGIN)!];
    const alerts = [
      { kind: 'remix' as const, game: 'followme', title: 'Follow Me', remix: 'u-b0b0b0b0b0b0', remixTitle: 'Follow Me with @bo', byHandle: 'bo', at: 2 },
      { kind: 'remix' as const, game: 'followme', title: 'Follow Me', remix: 'u-ffffffffffff', remixTitle: 'Gone', byHandle: 'cy', at: 3 },
    ];
    expect(remixItems(alerts, games).map((item) => item.line)).toEqual(['@bo remixed your game Follow Me.']);
    expect(remixLine({ byHandle: null, title: 'Run' })).toBe('Someone remixed your game Run.');
  });
});
