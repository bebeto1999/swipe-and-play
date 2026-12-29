/**
 * The song files on the game site (apps/games/public/assets) and the engines that ask for them. A game keeps the engine it
 * was published with for good, and that engine knows only the file names of its day: a song file that goes, or changes,
 * silences the games that play it, and nobody sees an error. So every engine ever hosted is read here, not only the last.
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SONG_INFO } from '../src/library/song-info';
import { songById, SONGS } from '../src/library/songs';
import { PKG } from './helpers/paths';

const HOSTED = join(PKG, '../../apps/games/public/assets');
const file = (name: string) => join(HOSTED, name);
/** The song files an engine names. It holds the bare names and puts /assets/ before them as it runs, so a search for whole addresses finds none. */
const named = (source: string) => [...new Set(source.match(/song-[a-z0-9-]+-[0-9a-f]{8}\.mp3/g) ?? [])].sort();
const engines = readdirSync(HOSTED).filter((f) => /^mminer-runtime-[0-9a-f]{8}\.js$/.test(f)).map((f) => ({ name: f, songs: named(readFileSync(file(f), 'utf8')) }));

describe('the hosted songs', () => {
  it.each(SONGS.map((s) => [s.id, s.file] as const))('%s: its file is there, and is the one its name says', (id, name) => {
    expect(existsSync(file(name)), `${name} is missing in apps/games/public/assets`).toBe(true);
    expect(name).toBe(`song-${id}-${createHash('sha256').update(readFileSync(file(name))).digest('hex').slice(0, 8)}.mp3`);
  });

  it.each(SONG_INFO.map((s) => [s.id, s.bytes] as const))('%s: the size the maker counts is the size of the file', (id, bytes) => {
    expect(statSync(file(songById(id)!.file)).size).toBe(bytes);
  });

  it('are finished songs, none a stand-in', () => {
    expect([...readdirSync(HOSTED), ...SONGS.map((s) => s.file)].filter((f) => /^song-.*stand-?in/i.test(f))).toEqual([]);
  });

  it('are all still there for every engine ever hosted', () => {
    expect(engines.length).toBeGreaterThan(0);
    for (const engine of engines) expect(engine.songs.filter((f) => !existsSync(file(f))), engine.name).toEqual([]);
  });

  it('are the songs of a hosted engine: after a change of songs.json, npm run dist -w @sap/mminer and npm run engine:runtime', () => {
    const songs = SONGS.map((s) => s.file).sort();
    expect(engines.filter((e) => e.songs.length === songs.length && e.songs.every((f, i) => f === songs[i])).length).toBeGreaterThan(0);
  });
});
