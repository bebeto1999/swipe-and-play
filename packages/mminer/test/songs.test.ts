/**
 * The songs a game can play (2026-12-29): the two lists and what is read from them (src/library/songs.ts for the engine,
 * song-info.ts for people), the songs a project names, the ones that go with a game, and the one way to decode and loop
 * a song (src/runtime/loop.ts), on a stand-in for the browser's audio that keeps its clock and its ramps.
 */
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { build, type Rolldown } from 'vite';
import { newBehaviour, newObject, newProject, newScene, newScreen, newScript } from '../src/core/defaults';
import type { Action, Project, ProjectSettings } from '../src/core/schema';
import { SONG_INFO, SONG_MOODS, songInfo, songsFor, songWords, tempoWord } from '../src/library/song-info';
import { MUSIC_LEVELS, musicLevel, songBpm, songById, songPath, SONGS, songsNamedIn, songTitle } from '../src/library/songs';
import { decodeSong, findMark, playLoop, type LoadedSong } from '../src/runtime/loop';
import { PKG } from './helpers/paths';

describe('the two lists', () => {
  it('hold the same songs, each once', () => {
    const ids = SONGS.map((s) => s.id);
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
    expect(SONG_INFO.map((s) => s.id).sort()).toEqual([...ids].sort());
  });

  it.each(SONGS.map((s) => [s.id, s] as const))('%s: its loop is whole bars at its tempo, with room for a decoder that starts elsewhere', (id, s) => {
    expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(s.file).toMatch(new RegExp(`^song-${id}-[0-9a-f]{8}\\.mp3$`));
    expect(s.from).toBeLessThan(s.to);
    expect(Number.isInteger(s.bars) && s.bars > 0).toBe(true);
    expect(Math.abs((s.bars * 240) / songInfo(id)!.bpm - (s.to - s.from))).toBeLessThan(0.005);
    expect(s.mark).toBeGreaterThanOrEqual(0.1);
    expect(s.from - s.mark).toBeGreaterThan(0.1);
    expect(s.entries.length).toBeGreaterThan(0);
    expect(s.entries.every((e, i) => Number.isInteger(e) && e >= 0 && e < s.bars && (i === 0 || e > s.entries[i - 1]))).toBe(true);
    expect(s.swing).toBeGreaterThanOrEqual(0.5);
    expect(s.swing).toBeLessThan(0.75);
  });

  it.each(SONG_INFO.map((s) => [s.id, s] as const))('%s: one or two moods we know, and every word is there', (id, s) => {
    expect(s.moods.length === 1 || s.moods.length === 2).toBe(true);
    expect(new Set(s.moods).size).toBe(s.moods.length);
    expect(s.moods.filter((m) => !SONG_MOODS.includes(m))).toEqual([]);
    for (const text of [s.name, s.genre, s.goodFor]) expect(text.trim() === text && text.length > 0).toBe(true);
    expect(s.name).toBe(songTitle(id)); // the engine makes the name from the id
    const { from, to } = songById(id)!;
    expect(Math.abs(s.seconds - (to - from))).toBeLessThan(0.06);
    expect(Number.isInteger(s.bytes) && s.bytes > 0).toBe(true);
  });

  it('an unknown id gives nothing', () => {
    for (const id of ['no-such-song', '', 'constructor', '__proto__', undefined, null, 7, { id: SONGS[0].id }]) {
      expect(songById(id)).toBeUndefined();
      expect(songInfo(id)).toBeUndefined();
    }
    expect(songById(SONGS[0].id)).toBe(SONGS[0]);
  });

  it('path, tempo, name, level and search words', () => {
    expect(songPath({ file: 'song-kite-weather-0a1b2c3d.mp3' })).toBe('/assets/song-kite-weather-0a1b2c3d.mp3');
    expect(songBpm({ bars: 16, from: 1, to: 33 })).toBe(120);
    expect(['kite-weather', 'edge-of-the-night', 'the-last-one', 'grandmas-radio'].map(songTitle)).toEqual(['Kite Weather', 'Edge of the Night', 'The Last One', 'Grandma\'s Radio']);
    expect([0.6, 0, 3, -1, undefined, NaN, '1'].map(musicLevel)).toEqual([0.6, 0, 1, 0, MUSIC_LEVELS.normal, MUSIC_LEVELS.normal, MUSIC_LEVELS.normal]);
    expect([70, 95, 120, 140, 170].map(tempoWord)).toEqual(['slow', 'easy-going', 'lively', 'fast', 'very fast']);
    const song = { ...SONG_INFO[0], name: 'Kite Weather', moods: ['Happy' as const], genre: 'Indie pop', goodFor: 'windy days', bpm: 122 };
    expect(songWords({ ...song, voice: false })).toEqual(['Kite Weather', 'Happy', 'Indie pop', 'windy days', 'lively']);
    expect(songWords({ ...song, voice: true })).toContain('With voice');
  });
});

describe('the songs a game names', () => {
  const play = (song: string): Action => ({ type: 'playMusic', params: { song } });
  const known = SONGS.map((s) => s.id);
  const game = (): Project => ({ ...newProject('Test'), scenes: [newScene('Play')], screens: [], scripts: [] });
  const script = (source: string) => newScript('Beat', 'ai', source);

  it('none in a game without music', () => expect(songsNamedIn(game())).toEqual([]));

  it('in the setting, a rule and a button, each once and its own song first, also one we do not have', () => {
    const p = game();
    p.scenes[0].rules.push({ id: 'r', on: true, when: [], then: [{ type: 'log', params: { text: 'x' } }, play('from-a-rule'), play(known[0])] });
    p.screens.push({ ...newScreen('Pause'), elements: [{ id: 't', type: 'text', anchor: 'top' }, { id: 'b', type: 'button', anchor: 'center', actions: [play('from-a-button'), play('')] }] });
    p.settings.music = { song: known[0] };
    expect(songsNamedIn(p)).toEqual([known[0], 'from-a-rule', 'from-a-button']);
  });

  it('in a script: what it plays, and our ids it keeps for later', () => {
    const p = game();
    p.scripts = [script(`const boss = "${known[1]}"; game.music.play('misspelt-song'); game.music?.play(boss); game.log('game over');`)];
    expect(songsNamedIn(p)).toEqual([known[1], 'misspelt-song']);
  });

  it('in the setting of a behaviour whose script plays music', () => {
    const p = game();
    p.scripts = [script('behaviour("Boss", { settings: { song: "" }, start() { this.game.music.play(this.settings.song); } })')];
    p.scenes[0].objects.push({ ...newObject('marker', 'Boss'), behaviours: [newBehaviour('script', p.scripts[0].id, 'Boss', { song: known[1], speed: 3, mode: 'angry' })] });
    expect(songsNamedIn(p)).toEqual([known[1]]);
  });

  it('not in a script that plays no music, nor where music is an object of the creator', () => {
    const p = game();
    p.scripts = [script(`game.say('${known[0]}')`)];
    expect(songsNamedIn(p)).toEqual([]);
    p.scripts = [script('game.music.play("swing")')];
    expect(songsNamedIn(p)).toEqual(['swing']);
    p.scenes[0].objects.push(newObject('sound', 'music'));
    expect(songsNamedIn(p)).toEqual([]);
  });

  it('a setting from outside that is no name counts for nothing', () => {
    const p = game();
    p.settings.music = { song: { file: 'https://example.com/a.mp3' } } as unknown as ProjectSettings['music'];
    expect(songsNamedIn(p)).toEqual([]);
  });
});

describe('songs that go with a game', () => {
  const game = (name: string, theme?: string, moods?: string[]) => ({ name, settings: { ...newProject(name).settings, ...(theme ? { ui: { theme } } : {}), ...(moods ? { feed: { moods } } : {}) } as ProjectSettings });
  const titles = Array.from({ length: 60 }, (_, i) => `Game number ${i}`);
  const loops = SONG_INFO.filter((s) => !s.voice);

  it('the same title gives the same songs, however it is typed', () => {
    for (const t of titles) {
      const ids = songsFor(game(t)).map((s) => s.id);
      expect(ids).toHaveLength(Math.min(3, loops.length));
      expect(new Set(ids).size).toBe(ids.length);
      expect(songsFor(game(` ${t.toUpperCase()} `)).map((s) => s.id)).toEqual(ids);
      expect(songsFor(game(t), 1).map((s) => s.id)).toEqual(ids.slice(0, 1));
    }
  });

  it('never a sung song, however many are asked for', () => {
    expect(SONG_INFO.some((s) => s.voice)).toBe(true);
    for (const t of titles) expect(songsFor(game(t, 'retro', ['rhythm']), 999).map((s) => s.id).sort()).toEqual(loops.map((s) => s.id).sort());
  });

  it('other titles give other songs', () => {
    expect(new Set(titles.map((t) => songsFor(game(t), 1)[0].id)).size).toBeGreaterThan(1);
  });

  it('fits the look and the moods of the game, and is at a loss with neither', () => {
    for (const t of titles) expect(songsFor(game(t, 'arcade'), 1)[0].moods.some((m) => m === 'Fast' || m === 'Retro')).toBe(true);
    // A clean look asks for happy and calm songs, a quick game for fast ones too: those then come first more often.
    const fast = (moods: string[]) => titles.filter((t) => songsFor(game(t, 'clean', moods), 1)[0].moods.some((m) => m === 'Fast' || m === 'Dance')).length;
    expect(fast(['quick-reflex'])).toBeGreaterThan(fast([]));
    expect(songsFor(game('Odd', 'no-such-theme', ['no-such-mood']))).toEqual(songsFor(game('Odd', 'clean')));
  });
});

/** The browser's audio as far as loop.ts needs it: a clock set by hand, and a gain that knows its level at any time. */
class FakeParam {
  events: Array<{ at: number; value: number; ramp: boolean }> = [];
  setValueAtTime(value: number, at: number) { this.events.push({ at, value, ramp: false }); }
  linearRampToValueAtTime(value: number, at: number) { this.events.push({ at, value, ramp: true }); }
  cancelScheduledValues(at: number) { this.events = this.events.filter((e) => e.at < at); }
  level(t: number): number {
    const next = this.events.find((e) => e.at > t), last = this.events.filter((e) => e.at <= t).pop();
    if (next?.ramp && last) return last.value + ((next.value - last.value) * (t - last.at)) / (next.at - last.at);
    return last?.value ?? 1;
  }
}

function fakeAudio(answer: (bytes: ArrayBuffer) => AudioBuffer | null = () => null, callbacksOnly = false) {
  const out = { name: 'out' };
  const src = { buffer: null as unknown, loop: false, loopStart: 0, loopEnd: 0, starts: [] as number[][], stops: [] as number[], to: null as unknown, onended: null as (() => void) | null,
    connect(n: unknown) { this.to = n; return n; }, start(...a: number[]) { this.starts.push(a); }, stop(t: number) { this.stops.push(t); } };
  const gain = { gain: new FakeParam(), to: null as unknown, connect(n: unknown) { this.to = n; return n; }, disconnect() { this.to = null; } };
  const ctx = {
    currentTime: 10, createBufferSource: () => src, createGain: () => gain,
    decodeAudioData(bytes: ArrayBuffer, ok?: (b: AudioBuffer) => void, no?: (e: unknown) => void) {
      const buffer = answer(bytes);
      structuredClone(bytes, { transfer: [bytes] }); // a decoder keeps the bytes
      if (callbacksOnly) { if (buffer) ok?.(buffer); else no?.(null); return undefined; }
      if (buffer) ok?.(buffer); else no?.(new Error('EncodingError'));
      return buffer ? Promise.resolve(buffer) : Promise.reject(new Error('EncodingError'));
    },
  };
  return { ctx: ctx as unknown as BaseAudioContext, clock: ctx, src, gain, out: out as unknown as AudioNode };
}

describe('the loop', () => {
  const song = { buffer: { duration: 21 } as AudioBuffer, from: 0.5, to: 20.5 };

  it('plays round and round between the two places, from any place in the song', () => {
    for (const [at, place] of [[undefined, 0.5], [0, 0.5], [7.5, 8], [20, 0.5], [47.5, 8], [-5, 15.5]] as const) {
      const a = fakeAudio();
      const playing = playLoop(a.ctx, a.out, song, { at, volume: 0.4 });
      expect(a.src.buffer).toBe(song.buffer);
      expect([a.src.loop, a.src.loopStart, a.src.loopEnd]).toEqual([true, 0.5, 20.5]);
      expect(a.src.starts).toHaveLength(1);
      expect(a.src.starts[0][0]).toBe(10);
      expect(a.src.starts[0][1]).toBeCloseTo(place, 9);
      expect(playing.startedAt).toBe(10);
      expect(a.src.to).toBe(a.gain);
      expect(a.gain.to).toBe(a.out);
    }
  });

  it('comes in over the time asked for, and never with a click', () => {
    const a = fakeAudio();
    playLoop(a.ctx, a.out, song, { volume: 0.4, fadeIn: 2 });
    expect([10, 11, 12, 30].map((t) => +a.gain.gain.level(t).toFixed(3))).toEqual([0, 0.2, 0.4, 0.4]);
    const b = fakeAudio();
    playLoop(b.ctx, b.out, song, { volume: 0.4 });
    expect(b.gain.gain.level(10)).toBe(0);
    expect(b.gain.gain.level(10.03)).toBe(0.4);
  });

  it('fades out from where it is and ends by itself', () => {
    const a = fakeAudio();
    const playing = playLoop(a.ctx, a.out, song, { volume: 0.4, fadeIn: 2 });
    a.clock.currentTime = 11; // half way in
    playing.stop(0.9);
    expect(a.src.stops).toEqual([11.9]);
    expect(a.gain.gain.level(11)).toBeCloseTo(0.2, 9);
    expect(a.gain.gain.level(11.45)).toBeCloseTo(0.1, 9);
    expect(a.gain.gain.level(11.9)).toBeCloseTo(0, 9);
    a.clock.currentTime = 11.2;
    playing.setVolume(1); // too late: it is on its way out
    expect(a.gain.gain.level(11.9)).toBeCloseTo(0, 9);
    playing.stop(); // sooner after all, still without a click
    expect(a.src.stops[1]).toBeCloseTo(11.22, 9);
    a.src.onended!();
    expect(a.gain.to).toBeNull();
  });

  it('changes its level from where it is', () => {
    const a = fakeAudio();
    const playing = playLoop(a.ctx, a.out, song, { volume: 0.4 });
    a.clock.currentTime = 15;
    playing.setVolume(0.6);
    expect(a.gain.gain.level(15)).toBeCloseTo(0.4, 9);
    expect(a.gain.gain.level(15.1)).toBeCloseTo(0.6, 9);
    expect(a.src.stops).toEqual([]);
  });
});

describe('decoding a song', () => {
  const RATE = 48000;
  const song = { from: 0.5, to: 2.5, mark: 0.15 };
  /** A decoded file: a sharp sound at `mark` with a faint copy before it, then music from `music` to the end. */
  const decoded = ({ mark, music = 0.3, seconds = 2.8 }: { mark: number | null; music?: number; seconds?: number }) => {
    const d = new Float32Array(Math.round(seconds * RATE));
    if (mark !== null) for (const [k, v] of [[-900, 0.04], [-1, 0.3], [0, 0.6], [1, -0.85], [2, 0.5]]) d[Math.round(mark * RATE) + k] = v;
    for (let i = Math.round(music * RATE); i < d.length; i++) d[i] = 0.5 * Math.sin(i / 20);
    return { sampleRate: RATE, duration: d.length / RATE, getChannelData: () => d } as unknown as AudioBuffer;
  };
  const load = (buffer: AudioBuffer | null, callbacksOnly = false): Promise<LoadedSong> => decodeSong(fakeAudio(() => buffer, callbacksOnly).ctx, new ArrayBuffer(8), song);

  it('finds the mark, not the faint copy an MP3 puts before it', () => {
    expect(findMark(decoded({ mark: 0.15 }).getChannelData(0), RATE)).toBeCloseTo(0.15, 6);
    expect(findMark(new Float32Array(100), RATE)).toBeNull();
  });

  it('keeps the loop where it is when the decoder starts where ours does', async () => {
    const got = await load(decoded({ mark: 0.15 }));
    expect(got.from).toBeCloseTo(0.5, 6);
    expect(got.to).toBeCloseTo(2.5, 6);
  });

  it.each([0.026, -0.05])('moves the loop with a decoder that starts %s s later', async (late) => {
    const got = await load(decoded({ mark: 0.15 + late, music: 0.3 + late }));
    expect(got.from).toBeCloseTo(0.5 + late, 4);
    expect(got.to).toBeCloseTo(2.5 + late, 4);
  });

  it('does not move it for a sound that cannot be the mark', async () => {
    expect((await load(decoded({ mark: null, music: 0.3 }))).from).toBe(0.5);
    expect((await load(decoded({ mark: null, music: 1 }))).from).toBe(0.5);
  });

  it('says so when the file is no sound or ends too early, with old and new browsers', async () => {
    await expect(load(null)).rejects.toThrow('The song file cannot be read');
    await expect(load(null, true)).rejects.toThrow('The song file cannot be read');
    await expect(load(decoded({ mark: 0.15, seconds: 2.4 }))).rejects.toThrow('The song file is cut short');
    expect((await load(decoded({ mark: 0.15 }), true)).from).toBeCloseTo(0.5, 6);
  });

  it('leaves the bytes to the caller', async () => {
    const bytes = new ArrayBuffer(8);
    await decodeSong(fakeAudio(() => decoded({ mark: 0.15 })).ctx, bytes, song);
    expect(bytes.byteLength).toBe(8);
  });
});

describe('the engine file', () => {
  const bundle = async (entry: string) => {
    const made = await build({
      root: PKG, configFile: false, logLevel: 'silent', publicDir: false,
      build: { write: false, minify: false, lib: { entry: join(PKG, entry), name: 'x', formats: ['iife'], fileName: () => 'x.js' } },
    }) as Rolldown.RolldownOutput[];
    return made[0].output[0].code;
  };

  it('carries nothing of song-info: a better word makes no new engine', async () => {
    const words = SONG_INFO.flatMap((s) => [s.genre, s.goodFor]).filter((w) => w.includes(' '));
    // As a text of its own, in quotes: the engine's own sentences may well say "like old arcade games" too.
    const has = (code: string, w: string) => ['"', "'", '`'].some((q) => code.includes(q + w + q));
    const info = await bundle('src/library/song-info.ts');
    expect(info).toContain('goodFor');
    expect(words.filter((w) => !has(info, w))).toEqual([]);
    const engine = await bundle('src/runtime/standalone.ts');
    expect(engine.length).toBeGreaterThan(1e6);
    expect(engine).not.toContain('goodFor');
    expect(words.filter((w) => has(engine, w))).toEqual([]);
  });
});
