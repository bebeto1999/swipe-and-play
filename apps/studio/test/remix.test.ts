/**
 * Remix in the studio (2026-12-16): where a remix comes from (the game's row as a player reads it, the original it
 * credits, the published build's project and files), the drawn faces and the face's place in a camera frame, and a
 * recorded sound as the remix keeps it.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { REMIX_GONE, VOICE_MAX_MS } from '@sap/shared/remix';
import { WAV_RATE, wavMs } from '@sap/shared/wav';
import { buildFiles } from '@sap/mminer/remix/remix';
import { blobPathsOf, loadRemixProject, readHandle, readHouseSource, readRemixSource, type RemixSource } from '../src/studio/remix/source';
import { DRAWN_FACES, drawnFaceSvg, drawnFaceUrl, faceSquare } from '../src/studio/remix/face';
import { voiceWav } from '../src/studio/remix/voice';
import { REMIX_SCREEN_WORDS } from '../src/studio/screens/Remix';

const BUILDS = fileURLToPath(new URL('../../games/public/builds/', import.meta.url));
const ORIGIN = 'https://games.example';

/** A fake of the database: rows by table and id, and an error for the columns it does not have yet. */
function fakeDb(rows: Record<string, Record<string, Record<string, unknown>>>, missing: string[] = []) {
  const asked: string[] = [];
  return {
    asked,
    from(table: string) {
      return {
        select(columns: string) {
          return {
            eq(_col: string, id: string) {
              return {
                async maybeSingle() {
                  asked.push(`${table}:${id}:${columns}`);
                  if (missing.some((c) => columns.includes(c))) return { data: null, error: { code: '42703', message: `column ${missing[0]} does not exist` } };
                  return { data: rows[table]?.[id] ?? null, error: null };
                },
              };
            },
          };
        },
      };
    },
  } as unknown as Parameters<typeof readRemixSource>[0] & { asked: string[] };
}

/**
 * The game origin as files of this repo (the house builds). The house builds' pictures come from the studio's library;
 * /u/studiogame/ is Arrow Hero as a Studio game would ship it: its picture imported, a file of the build.
 */
const fetchBuilds = (got: string[]) => async (url: string): Promise<Response> => {
  got.push(url);
  if (url === `${ORIGIN}/u/studiogame/game.js`) {
    const js = readFileSync(join(BUILDS, 'arrowhero', 'game.js'), 'utf8').replace('"source":"library"', '"source":"import","blobKey":"p_orig/a_a4ox0ia"');
    return new Response(js);
  }
  const rel = url.startsWith(`${ORIGIN}/builds/`) ? url.slice(`${ORIGIN}/builds/`.length) : url.startsWith(`${ORIGIN}/u/studiogame/`) ? `arrowhero/${url.slice(`${ORIGIN}/u/studiogame/`.length)}` : '';
  const path = rel ? join(BUILDS, rel) : '';
  if (!path || !existsSync(path)) return new Response('missing', { status: 404 });
  return new Response(readFileSync(path));
};

const followMe = { id: 'followme', title: 'Follow Me', creator: 'Swipe And Play', creator_handle: 'swipeandplay', build_url: '/builds/followme/', category: 'runner', moods: ['brainy', 'silly'], length: 'medium', remix_root: null, remix: null };

describe('where a remix comes from', () => {
  it('a game in the feed: itself as the original; a remix: the original it credits; gone: the calm words', async () => {
    const db = fakeDb({ games: {
      followme: followMe,
      'u-aaaaaaaaaaaa': { id: 'u-aaaaaaaaaaaa', title: 'Follow Me with @bo', creator: 'bo', creator_handle: 'bo', build_url: '/u/u-aaaaaaaaaaaa/', remix_root: 'followme', remix: { line: 'Hi' } },
      'u-bbbbbbbbbbbb': { id: 'u-bbbbbbbbbbbb', title: 'Lost with @cy', creator: 'cy', creator_handle: 'cy', build_url: '/u/u-bbbbbbbbbbbb/', remix_root: null, remix: { line: 'Hi' } },
    } });
    const own = await readRemixSource(db, 'followme');
    expect(own).toMatchObject({ id: 'followme', buildUrl: '/builds/followme/', credit: { root: { id: 'followme', title: 'Follow Me', handle: 'swipeandplay' } } });
    const ofRemix = await readRemixSource(db, 'u-aaaaaaaaaaaa');
    expect(ofRemix).toMatchObject({ id: 'u-aaaaaaaaaaaa', credit: { root: { id: 'followme', title: 'Follow Me' } } });
    const orphan = await readRemixSource(db, 'u-bbbbbbbbbbbb');
    expect(orphan).toMatchObject({ credit: { root: null } });
    expect(REMIX_SCREEN_WORDS.credit((orphan as RemixSource).credit)).toBe(`${REMIX_GONE}.`);
    expect(REMIX_SCREEN_WORDS.credit((own as RemixSource).credit)).toBe('Remix of Follow Me by Swipe And Play. This credit stays.');
    expect(await readRemixSource(db, 'u-cccccccccccc')).toBe('gone');
    expect(await readRemixSource(db, '../etc')).toBe('gone');
  });

  it('a database without the remix columns yet is read without them', async () => {
    const db = fakeDb({ games: { followme: followMe } }, ['remix_root']);
    expect(await readRemixSource(db, 'followme')).toMatchObject({ id: 'followme', credit: { root: { id: 'followme' } } });
    expect(db.asked.length).toBe(2);
  });

  it('a build the feed does not serve from us is not remixed', async () => {
    const db = fakeDb({ games: { odd: { ...followMe, id: 'odd', build_url: 'https://elsewhere.example/game/' } } });
    expect(await readRemixSource(db, 'odd')).toBe('gone');
  });

  it('the player\'s handle, or none', async () => {
    const db = fakeDb({ profiles: { me: { handle: 'awa' }, nobody: { handle: null } } });
    expect(await readHandle(db, 'me')).toBe('awa');
    expect(await readHandle(db, 'nobody')).toBeNull();
  });

  it('the copy: the build\'s project as a new remix named for the player, every own file kept under the copy\'s keys', async () => {
    const studioGame = { ...followMe, id: 'u-a0a0a0a0a0a0', title: 'Arrow Hero', creator_handle: 'ana', build_url: '/u/studiogame/' };
    const src = (await readRemixSource(fakeDb({ games: { 'u-a0a0a0a0a0a0': studioGame } }), 'u-a0a0a0a0a0a0')) as RemixSource;
    const got: string[] = [];
    const kept = new Map<string, Blob>();
    const p = await loadRemixProject(src, 'awa', { origin: ORIGIN, fetch: fetchBuilds(got), put: async (key, blob) => { kept.set(key, blob); } });
    if (p === 'unreadable') throw new Error('the build did not read');
    expect(p.name).toBe('Arrow Hero with @awa');
    expect(p.remix).toEqual({ of: 'u-a0a0a0a0a0a0' });
    expect(got[0]).toBe(`${ORIGIN}/u/studiogame/game.js`);
    expect(got[1]).toBe(`${ORIGIN}/u/studiogame/assets/a_a4ox0ia.webp`);
    const files = buildFiles(p);
    expect(files.length).toBeGreaterThan(0);
    for (const { asset } of files) {
      expect(asset.blobKey).toBe(`${p.id}/${asset.id}`);
      expect(kept.get(asset.blobKey!)?.size).toBeGreaterThan(0);
    }
    // The listing reads as the feed's.
    expect(p.settings.feed?.category).toBeTruthy();
    // Without a handle: "<Title> remix".
    const anon = await loadRemixProject(src, null, { origin: ORIGIN, fetch: fetchBuilds([]), put: async () => undefined });
    expect(anon !== 'unreadable' && anon.name).toBe('Arrow Hero remix');
  });

  it('a remix of a remix is named for the original, never "with @x with @y"', async () => {
    const src: RemixSource = { id: 'u-aaaaaaaaaaaa', title: 'Follow Me with @bo', buildUrl: '/builds/followme/', listing: { category: 'runner', moods: [], length: 'short' }, credit: { root: { id: 'followme', title: 'Follow Me', handle: 'swipeandplay', creator: 'Swipe And Play' } } };
    const p = await loadRemixProject(src, 'cy', { origin: ORIGIN, fetch: fetchBuilds([]), put: async () => undefined });
    expect(p !== 'unreadable' && p.name).toBe('Follow Me with @cy');
    expect(p !== 'unreadable' && p.remix).toEqual({ of: 'u-aaaaaaaaaaaa' });
  });

  it('a build with no project, or a file that does not come, is unreadable', async () => {
    const src: RemixSource = { id: 'meldrop', title: 'Meldrop', buildUrl: '/builds/meldrop/', listing: { category: null, moods: [], length: null }, credit: { root: null } };
    expect(await loadRemixProject(src, 'awa', { origin: ORIGIN, fetch: fetchBuilds([]), put: async () => undefined })).toBe('unreadable');
    const follow = { ...src, id: 'u-a0a0a0a0a0a0', buildUrl: '/u/studiogame/' };
    const noFiles = async (url: string) => (url.endsWith('game.js') ? fetchBuilds([])(url) : new Response('gone', { status: 404 }));
    expect(await loadRemixProject(follow, 'awa', { origin: ORIGIN, fetch: noFiles, put: async () => undefined })).toBe('unreadable');
  });

  it('the studio on its own: a house game from its build\'s listing, credited to the house; never a Studio game', async () => {
    const src = await readHouseSource('followme', { origin: ORIGIN, fetch: fetchBuilds([]) });
    expect(src).toEqual({ id: 'followme', title: 'Follow Me', buildUrl: '/builds/followme/', listing: { category: 'runner', moods: ['brainy', 'silly'], length: 'medium' }, credit: { root: { id: 'followme', title: 'Follow Me', handle: 'swipeandplay', creator: 'Swipe And Play' } } });
    expect(await readHouseSource('u-a0a0a0a0a0a0', { origin: ORIGIN, fetch: fetchBuilds([]) })).toBe('gone');
    expect(await readHouseSource('no-such-game', { origin: ORIGIN, fetch: fetchBuilds([]) })).toBe('gone');
    expect(await readHouseSource('../x', { origin: ORIGIN, fetch: fetchBuilds([]) })).toBe('gone');
  });

  it('the build\'s own file map, only paths inside the build', () => {
    expect(blobPathsOf('a\nwindow.__MMINER_OPTIONS__ = {"blobs":{"a1":"assets/a1.png","x":"../x.js","n":3}};\n')).toEqual({ a1: 'assets/a1.png' });
    expect(blobPathsOf('nothing here')).toEqual({});
    expect(blobPathsOf('window.__MMINER_OPTIONS__ = {oops};')).toEqual({});
  });
});

describe('faces and voices', () => {
  it('six drawn faces, each a small SVG that reads as a picture', () => {
    expect(DRAWN_FACES).toEqual(['fox', 'cat', 'robot', 'alien', 'bear', 'lion']);
    for (const f of DRAWN_FACES) {
      expect(drawnFaceSvg(f)).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 100 100"/);
      expect(drawnFaceUrl(f).startsWith('data:image/svg+xml;charset=utf-8,')).toBe(true);
    }
  });

  it('the face is the square under the camera screen\'s circle, inside the frame', () => {
    for (const [w, h] of [[640, 480], [480, 640], [1280, 720], [720, 1280]] as const) {
      const sq = faceSquare(w, h);
      expect(sq.x).toBeGreaterThanOrEqual(0);
      expect(sq.y).toBeGreaterThanOrEqual(0);
      expect(sq.x + sq.side).toBeLessThanOrEqual(w);
      expect(sq.y + sq.side).toBeLessThanOrEqual(h);
      expect(sq.side).toBe(Math.round(Math.min(w, h) * 0.72));
    }
  });

  it('a recorded sound: mono 16 kHz WAV, at most two seconds, silence cut; nothing heard is none', () => {
    const rate = 48000;
    const say = (seconds: number, quietFor = 0) => Float32Array.from({ length: Math.round(rate * (seconds + quietFor)) }, (_, i) => (i < rate * quietFor ? 0 : Math.sin(i / 9) * 0.4));
    const one = voiceWav([say(1, 0.5), say(1, 0.5)], rate);
    expect(one).not.toBeNull();
    expect(wavMs(one!)).toBeGreaterThan(900);
    expect(wavMs(one!)).toBeLessThan(1150);
    expect(new DataView(one!.buffer, one!.byteOffset).getUint32(24, true)).toBe(WAV_RATE);
    const long = voiceWav([say(4)], rate);
    expect(wavMs(long!)).toBeLessThanOrEqual(VOICE_MAX_MS);
    expect(voiceWav([new Float32Array(rate)], rate)).toBeNull();
  });
});
