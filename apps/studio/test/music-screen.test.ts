// @vitest-environment jsdom
/**
 * The Music list and the doors to it (2026-12-29): one of our own songs for the whole game. The songs here are a small list of
 * their own, so these tests stay when the real one grows; the French is held against the real one.
 */
import 'fake-indexeddb/auto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { h, render, type ComponentChild } from 'preact';
import { act } from 'preact/test-utils';
import { readyWords, setLanguage } from '@sap/shared/i18n';
import { newObject, newProject } from '@sap/mminer/core/defaults';
import type { Project } from '@sap/mminer/core/schema';

const LIST = [
  ['kite-weather', 'Kite Weather', ['Happy'], 'Indie pop', 'sunny days', false, 122],
  ['gecko-grand-prix', 'Gecko Grand Prix', ['Fast', 'Happy'], 'Surf rock', 'races and chases', false, 152],
  ['cherry-fizz', 'Cherry Fizz', ['Dance', 'Happy'], 'Electro pop', 'dancing and tapping', false, 128],
  ['banner-hill', 'Banner Hill', ['Epic'], 'Orchestra', 'battles and castles', false, 132],
  ['hay-wagon', 'Hay Wagon', ['Happy', 'Fast'], 'Country', 'farms and villages', false, 120],
  ['muddy-thunder', 'Muddy Thunder', ['Fast'], 'Rock', 'races and chases', false, 138],
  ['two-spoons', 'Two Spoons', ['Happy'], 'Acoustic pop', 'cooking and shops', true, 112],
  ['last-bus-home', 'Last Bus Home', ['Calm'], 'Soul', 'night drives', true, 84],
] as const;

vi.mock('../../../packages/mminer/src/library/songs.json', () => ({
  default: LIST.map(([id, , , , , , bpm]) => ({ id, file: `song-${id}-0123abcd.mp3`, bars: 8, from: 0.5, to: 0.5 + (8 * 240) / bpm, mark: 0.15, entries: [0, 4], swing: 0.5 })),
}));
vi.mock('../../../packages/mminer/src/library/song-info.json', () => ({
  default: LIST.map(([id, name, moods, genre, goodFor, voice, bpm]) => ({ id, name, moods: [...moods], genre, goodFor, voice, bpm, seconds: (8 * 240) / bpm, bytes: 200_000 })),
}));

const { FR } = await import('@/i18n/fr');
const store = await import('@/studio/store');
const { AssetsScreen } = await import('@/studio/screens/Assets');
const { MusicTab, SONG_WAIT_MS, SongBrowser, listen, listening, searchSongs, songChips, stopListening } = await import('@/studio/screens/Music');
const { FlowScreen } = await import('@/studio/screens/Flow');
const { PolishScreen } = await import('@/studio/screens/Polish');
const { ObjectsScreen } = await import('@/studio/screens/Objects');
const { InspectScreen } = await import('@/studio/screens/Inspect');
const { SongRow } = await import('@/studio/screens/SongRow');
const { PlayScreen } = await import('@/studio/screens/Play');
const { songsFor } = await import('@sap/mminer/library/song-info');
const { engineFiles } = await import('../scripts/engine-files.mjs');

// ---------- a browser's sound ----------

interface Source { file: string; started: boolean; stopped: boolean; level: number }
let sources: Source[] = [];
/** File name to what the network does with it; anything else arrives at once. */
let network: Record<string, () => Promise<unknown>> = {};
let fetched: string[] = [];
/** Set, it keeps the decoder busy until the test calls what it was given. */
let decoding: ((done: () => void) => void) | null = null;
const RATE = 1000;

class FakeAudio {
  state = 'suspended';
  currentTime = 0;
  destination = {};
  resume() { this.state = 'running'; return Promise.resolve(); }
  decodeAudioData(bytes: { file: string; broken?: boolean }, ok: (b: unknown) => void, no: (e: Error) => void) {
    const samples = new Float32Array(60 * RATE);
    samples[0.15 * RATE] = 0.8;
    if (bytes.broken) { no(new Error('EncodingError')); return; }
    const done = () => ok({ file: bytes.file, sampleRate: RATE, duration: 60, getChannelData: () => samples });
    if (decoding) decoding(done);
    else done();
  }
  createGain() {
    const node = { source: null as Source | null, gain: { setValueAtTime() {}, cancelScheduledValues() {}, linearRampToValueAtTime: (v: number) => { if (node.source) node.source.level = v; } }, connect: () => undefined, disconnect: () => undefined };
    return node;
  }
  createBufferSource() {
    const source: Source = { file: '', started: false, stopped: false, level: -1 };
    sources.push(source);
    return {
      set buffer(b: { file: string }) { source.file = b.file; },
      connect: (gain: { source: Source | null; connect: () => void }) => { gain.source = source; return gain; },
      start: () => { source.started = true; },
      stop: () => { source.stopped = true; },
    };
  }
}

const bytes = (file: string, broken = false) => ({ file, broken, slice() { return this; } });
const arrives = (file: string, broken = false, ok = true) => ({ ok, status: ok ? 200 : 404, arrayBuffer: async () => bytes(file, broken) });
const sounding = () => sources.filter((s) => s.started && !s.stopped).map((s) => s.file);
const fileOf = (id: string) => `song-${id}-0123abcd.mp3`;

// ---------- the screen ----------

const wait = (ms = 5) => new Promise((r) => setTimeout(r, ms));
let host: HTMLElement;
async function mount(node: ComponentChild): Promise<HTMLElement> {
  host = document.createElement('div');
  document.body.append(host);
  await act(async () => { render(node, host); await wait(); });
  return host;
}
/** A tap, and what follows from it; a song's file has arrived then, or failed, unless the network holds it back. */
const press = async (el: Element | null | undefined, held = false) => {
  if (!el) throw new Error('no such button');
  await act(async () => {
    (el as HTMLElement).click();
    await wait();
    for (let i = 0; i < 200 && !held && listening.value?.state === 'loading'; i++) await wait();
  });
};
const buttons = () => [...host.querySelectorAll('button')];
const button = (text: string) => buttons().find((b) => b.textContent?.trim() === text);
/** The row's button, by what a screen reader hears; a song in two lists is taken from the last (all songs) unless `first`. */
const row = (name: string, first = false) => { const all = buttons().filter((b) => new RegExp(`^(Play|Stop) ${name}\\.`).test(b.getAttribute('aria-label') ?? '')); return first ? all[0] : all.at(-1); };
const chips = () => [...host.querySelectorAll('.mm-chips')].at(-1)!;
const chip = (name: string) => [...chips().querySelectorAll('button')].find((b) => b.textContent === name);
const listed = () => { const card = [...host.querySelectorAll('.mm-card')].at(-1)!; return [...card.querySelectorAll('button[aria-label]')].map((b) => /^(?:Play|Stop) ([^.]+)/.exec(b.getAttribute('aria-label')!)![1]); };
const type = async (text: string) => { const input = host.querySelector<HTMLInputElement>('input:not([type])')!; await act(async () => { input.value = text; input.dispatchEvent(new Event('input', { bubbles: true })); await wait(); }); };
/** The Music tab on the open project, drawn again when it changes. */
const Tab = () => (store.project.value ? h(MusicTab, { p: store.project.value, query: '', nothing: null }) : null);

function open(name = 'Kite Run'): Project {
  const p = newProject(name, '2d');
  store.openProject(p);
  return p;
}

beforeEach(() => {
  sources = []; network = {}; fetched = []; decoding = null;
  location.hash = '';
  vi.stubGlobal('AudioContext', FakeAudio);
  vi.stubGlobal('fetch', async (url: URL | string, init?: { signal?: AbortSignal }) => {
    const file = String(url).split('/').pop()!;
    fetched.push(String(url));
    const answer = await (network[file] ?? (async () => arrives(file)))();
    if (init?.signal?.aborted) throw new DOMException('aborted', 'AbortError');
    return answer;
  });
});
afterEach(async () => {
  await act(async () => { render(null, host); stopListening(); });
  setLanguage('en');
  store.closeProject();
  document.body.innerHTML = '';
  vi.unstubAllEnvs();
});

describe('choosing a song', () => {
  it('puts first what goes with the game: three songs, never a sung one', async () => {
    const p = open();
    await mount(h(Tab, null));
    const card = [...host.querySelectorAll('.mm-label')].find((l) => l.textContent === 'Goes with your game')!.nextElementSibling!;
    const names = [...card.querySelectorAll('button')].map((b) => b.getAttribute('aria-label')!);
    expect(names).toHaveLength(3);
    songsFor(p).forEach((s, i) => expect(names[i]).toMatch(new RegExp(`^Play ${s.name}\\. `)));
    expect(names.join()).not.toMatch(/Two Spoons|Last Bus Home/);
  });

  it('plays a song and opens its row with one tap, in one of the two lists only', async () => {
    open();
    await mount(h(Tab, null));
    const [first] = songsFor(store.project.value!);
    await press(row(first.name));
    expect(sounding()).toEqual([fileOf(first.id)]);
    expect(host.textContent).toContain(`Good for ${first.goodFor}`);
    expect(host.querySelectorAll('.mm-list-row.is-on')).toHaveLength(1);
    expect(row(first.name)!.closest('.mm-list-row')!.className).toContain('is-on');
    await press(row(first.name, true));
    expect(sounding()).toEqual([]);
    await press(row(first.name, true));
    expect(row(first.name, true)!.closest('.mm-list-row')!.className).toContain('is-on');
    expect(host.querySelectorAll('.mm-list-row.is-on')).toHaveLength(1);
    // The file was asked for once: the song decoded last is kept.
    expect(fetched).toHaveLength(1);
  });

  it('"Use" writes the song into the settings and nothing else; Undo takes it back', async () => {
    const before = structuredClone(open());
    await mount(h(Tab, null));
    expect(host.textContent).toContain('No music yet. Pick a song below.');
    expect(button('Use "Kite Weather"')).toBeUndefined();
    await press(row('Kite Weather'));
    expect(store.project.value).toEqual(before);
    await press(button('Use "Kite Weather"'));
    expect(store.toast.value?.text).toBe('Kite Weather plays in your game');
    expect({ ...store.project.value, updatedAt: 0 }).toEqual({ ...before, updatedAt: 0, settings: { ...before.settings, music: { song: 'kite-weather' } } });
    expect(button('Use "Kite Weather"')).toBeUndefined();
    await act(async () => { store.undo(); await wait(); });
    expect(store.project.value!.settings).not.toHaveProperty('music');
    expect(host.textContent).toContain('No music yet. Pick a song below.');
  });

  it('takes the message away when another song is tapped: it would hide the button that uses it', async () => {
    open();
    await mount(h(Tab, null));
    await press(row('Kite Weather'));
    await press(button('Use "Kite Weather"'));
    expect(store.toast.value).not.toBeNull();
    await press(row('Gecko Grand Prix'));
    expect(button('Use "Gecko Grand Prix"')).toBeDefined();
    expect(store.toast.value).toBeNull();
  });

  it('keeps the level when the song changes, sets it at once in what is heard, and takes the song out', async () => {
    open();
    store.update((d) => { d.settings.music = { song: 'kite-weather' }; });
    await mount(h(Tab, null));
    const card = () => host.querySelector('[data-testid="music-card"]')!;
    const level = () => [...card().querySelectorAll('[aria-pressed="true"]')].map((b) => b.textContent);
    expect(card().querySelector('b')!.textContent).toBe('Kite Weather');
    expect(level()).toEqual(['Normal']);
    await press(button('Listen'));
    expect(sources.at(-1)!.level).toBe(0.4);
    await press(button('Loud'));
    expect(level()).toEqual(['Loud']);
    expect(sources).toHaveLength(1);
    expect(sources[0].level).toBe(0.6);
    await press(row('Banner Hill'));
    expect(sources.at(-1)!.level).toBe(0.6);
    await press(button('Use "Banner Hill"'));
    expect(store.project.value!.settings.music).toEqual({ song: 'banner-hill', volume: 0.6 });
    await press(host.querySelector('[aria-label="Remove Banner Hill"]'));
    expect(store.project.value!.settings).not.toHaveProperty('music');
    expect(sounding()).toEqual([]);
  });

  it('says so when the game names a song we do not have, and offers no Listen for it', async () => {
    open();
    store.update((d) => { d.settings.music = { song: 'no-such-song' }; });
    await mount(h(Tab, null));
    expect(host.textContent).toContain('We do not have this song. Pick another one below.');
    expect(button('Listen')).toBeUndefined();
  });

  it('hands the id to a rule’s field, which keeps its own choice', async () => {
    const p = open();
    const onPick = vi.fn();
    await mount(h(SongBrowser, { value: '', onPick, project: p }));
    await press(row('Muddy Thunder'));
    expect(onPick.mock.calls).toEqual([['muddy-thunder']]);
    expect(store.project.value).toEqual(p);
  });
});

describe('listening', () => {
  it('is one song at a time: a second stops the first, also one whose file is still on its way', async () => {
    open();
    let late!: (v: unknown) => void;
    network[fileOf('kite-weather')] = () => new Promise((r) => { late = r; });
    await mount(h(Tab, null));
    await press(row('Kite Weather'), true);
    expect(row('Kite Weather')!.textContent).toContain('Loading…');
    await press(row('Banner Hill'));
    expect(sounding()).toEqual([fileOf('banner-hill')]);
    await act(async () => { late(arrives(fileOf('kite-weather'))); await wait(30); });
    expect(sounding()).toEqual([fileOf('banner-hill')]);
    await press(row('Muddy Thunder'));
    expect(sounding()).toEqual([fileOf('muddy-thunder')]);
  });

  it('stays silent when it is stopped while the song is being read', async () => {
    open();
    let read!: () => void;
    decoding = (done) => { read = done; };
    await mount(h(Tab, null));
    await press(row('Kite Weather'), true);
    await press(row('Kite Weather'));
    expect(listening.value).toBeNull();
    await act(async () => { read(); await wait(30); });
    expect(sources).toEqual([]);
    expect(listening.value).toBeNull();
  });

  it('keeps no song in memory once the list is left', async () => {
    open();
    await mount(h(Tab, null));
    await press(row('Kite Weather'));
    await act(async () => { render(null, host); });
    await act(async () => { render(h(Tab, null), host); await wait(); });
    await press(row('Kite Weather'));
    expect(fetched).toHaveLength(2);
  });

  it('ends when the screen is left, the phone shows something else, or the list changes', async () => {
    open();
    await mount(h(Tab, null));
    await press(row('Muddy Thunder'));
    await press(chip('Happy'));
    expect(sounding()).toEqual([]);
    await press(row('Hay Wagon'));
    expect(sounding()).toHaveLength(1);
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
    await act(async () => { document.dispatchEvent(new Event('visibilitychange')); });
    hidden.mockRestore();
    expect(sounding()).toEqual([]);
    await press(row('Hay Wagon'));
    expect(sounding()).toHaveLength(1);
    await act(async () => { render(null, host); });
    expect(sounding()).toEqual([]);
    expect(listening.value).toBeNull();
  });

  it.each([
    ['the line is down', 'Kite Weather', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['the file is not there', 'Banner Hill', async () => arrives('x', false, false)],
    ['the file cannot be read', 'Hay Wagon', async () => arrives('x', true)],
  ])('says so when %s; another tap tries again', async (_, name, fails) => {
    const file = fileOf(LIST.find((s) => s[1] === name)![0]);
    open();
    network[file] = fails;
    await mount(h(Tab, null));
    await press(row(name));
    expect(host.querySelector('[role="alert"]')!.textContent).toBe('This song could not be loaded. Check your connection.');
    expect(sounding()).toEqual([]);
    network = {};
    await press(row(name));
    expect(host.querySelector('[role="alert"]')).toBeNull();
    expect(sounding()).toEqual([file]);
  });

  it('asks the game site for the file, where the play frame is', async () => {
    vi.stubEnv('VITE_STUDIO_PLAY_URL', 'https://games.example/studio-play/');
    open();
    await mount(h(Tab, null));
    await press(row('Two Spoons'));
    expect(fetched).toEqual([`https://games.example/assets/${fileOf('two-spoons')}`]);
  });
});

describe('the chips', () => {
  it('stand only for two songs or more, With voice second', async () => {
    open();
    await mount(h(Tab, null));
    expect(songChips()).toEqual(['All', 'With voice', 'Happy', 'Fast']);
    expect([...chips().querySelectorAll('button')].map((b) => b.textContent)).toEqual(['All', 'With voice', 'Happy', 'Fast']);
  });

  it('show the songs of a mood, those that are most of all that first', async () => {
    open();
    await mount(h(Tab, null));
    expect(listed()).toEqual(LIST.map(([, name]) => name));
    await press(chip('Fast'));
    expect(listed()).toEqual(['Gecko Grand Prix', 'Muddy Thunder', 'Hay Wagon']);
    await press(chip('With voice'));
    expect(listed()).toEqual(['Two Spoons', 'Last Bus Home']);
  });
});

describe('a song that never arrives', () => {
  afterEach(() => { vi.useRealTimers(); });

  it('is said to have failed after half a minute, not before; one the creator left says nothing', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('fetch', (_url: URL, init: { signal: AbortSignal }) => new Promise((_ok, no) => { init.signal.addEventListener('abort', () => no(new DOMException('aborted', 'AbortError'))); }));
    void listen('kite-weather', 1);
    await vi.advanceTimersByTimeAsync(SONG_WAIT_MS - 1000);
    expect(listening.value).toEqual({ id: 'kite-weather', state: 'loading' });
    await vi.advanceTimersByTimeAsync(1000);
    expect(listening.value).toEqual({ id: 'kite-weather', state: 'failed' });
    void listen('kite-weather', 1);
    stopListening();
    await vi.advanceTimersByTimeAsync(SONG_WAIT_MS * 2);
    expect(listening.value).toBeNull();
  });
});

describe('searching', () => {
  const found = (q: string) => searchSongs(q).map((s) => s.id);

  it('finds a song by name, mood, style and what it is good for; the words for music find all', () => {
    expect(found('kite')).toEqual(['kite-weather']);
    expect(found('surf')).toEqual(['gecko-grand-prix']);
    expect(found('races')).toEqual(['gecko-grand-prix', 'muddy-thunder']);
    expect(found('fast happy')).toEqual(['gecko-grand-prix', 'cherry-fizz', 'hay-wagon']);
    expect(found('with voice')).toEqual(['two-spoons', 'last-bus-home']);
    for (const word of ['music', 'Music ', 'song', 'songs', 'musique', 'chanson', 'chansons']) expect(found(word), word).toHaveLength(LIST.length);
    expect(found('happy music')).toEqual(found('happy'));
    expect(found('zebra')).toEqual([]);
  });

  it('does not mind a hyphen or an apostrophe, straight or as an iPhone writes it', () => {
    expect(found('gecko-grand')).toEqual(['gecko-grand-prix']);
    expect(found('kite’')).toEqual(['kite-weather']);
    expect(found("kite'")).toEqual(['kite-weather']);
  });

  it('finds it in French too, accents or not', () => {
    expect(found('joyeux')).toEqual([]);
    setLanguage('fr', readyWords(FR));
    expect(found('joyeux')).toEqual(found('happy'));
    expect(found('épique')).toEqual(['banner-hill']);
    expect(found('epique')).toEqual(['banner-hill']);
    expect(found('fermes')).toEqual(['hay-wagon']);
    expect(found('avec voix')).toEqual(['two-spoons', 'last-bus-home']);
    expect(found('kite')).toEqual(['kite-weather']);
  });

  it('counts the hits of every tab on its chip, and leads to Music from any of them', async () => {
    open();
    await mount(h(AssetsScreen, { tab: 'characters' }));
    const tabs = () => [...host.querySelector('.mm-chips')!.querySelectorAll('button')].map((b) => b.textContent);
    expect(tabs().slice(0, 5)).toEqual(['Characters', 'Models', 'Sprites', 'Music', 'Sounds']);
    await type('music');
    expect(tabs()[3]).toBe(`Music${LIST.length}`);
    expect(tabs().every((t) => /\d$/.test(t!))).toBe(true);
    expect(host.textContent).toContain('Nothing here. Look in:');
    await press([...host.querySelectorAll('[role="status"] button')].find((b) => b.textContent!.startsWith('Music')));
    expect(location.hash).toBe('#/assets/music');
    await type('qqqq');
    expect(host.textContent).toContain('Nothing matches "qqqq".');
  });

  it('shows in each tab as many things as its chip says', async () => {
    open();
    await mount(h(AssetsScreen, { tab: 'sounds' }));
    await type('co');
    const count = (label: string) => Number(new RegExp(`^${label}(\\d+)$`).exec(buttons().map((b) => b.textContent!).find((t) => new RegExp(`^${label}\\d+$`).test(t))!)![1]);
    expect(count('Sounds')).toBeGreaterThan(0);
    expect(host.querySelectorAll('.mm-body .mm-list-row')).toHaveLength(count('Sounds'));
    await act(async () => { render(h(AssetsScreen, { tab: 'effects' }), host); await wait(); });
    expect(host.querySelectorAll('.mm-body .mm-grid-2 > button')).toHaveLength(count('Effects'));
    await act(async () => { render(h(AssetsScreen, { tab: 'music' }), host); await wait(); });
    expect(listed()).toHaveLength(count('Music'));
  });
});

describe('no songs from outside', () => {
  it('the Music tab takes no file: Import is not on it', async () => {
    open();
    await mount(h(AssetsScreen, { tab: 'sounds' }));
    expect(button('Import')).toBeDefined();
    await act(async () => { render(h(AssetsScreen, { tab: 'music' }), host); await wait(); });
    expect(button('Import')).toBeUndefined();
    expect(host.querySelector('.mm-body input')).toBeNull();
  });
});

describe('the doors to the list', () => {
  const leads = async (text: string) => { location.hash = ''; await press(buttons().find((b) => b.textContent === text)); expect(location.hash).toBe('#/assets/music'); };
  const withSong = () => act(async () => { store.update((d) => { d.settings.music = { song: 'kite-weather' }; }); await wait(); });

  it('Flow settings has a row for it', async () => {
    open();
    await mount(h(FlowScreen, null));
    await press(button('Settings'));
    await leads('Choose a song');
    await withSong();
    await leads('Kite Weather');
  });

  it('Polish has a card, which is no touch', async () => {
    open();
    await mount(h(PolishScreen, null));
    await leads('Choose a song');
    await withSong();
    expect(host.textContent).toContain('Kite Weather plays in your game');
    await leads('Change the song');
  });

  it('so do the places where a sound is added and edited', async () => {
    const p = open();
    const sound = newObject('sound', 'Ping', [0, 0, 0]);
    store.update((d) => { d.scenes[0].objects.push(sound); });
    store.setScene(p.scenes[0].id);
    await mount(h(ObjectsScreen, null));
    await leads('Music for the whole game: choose a song');
    await act(async () => { render(h(InspectScreen, { id: sound.id }), host); await wait(); });
    await press(button('Look'));
    await leads('Music for the whole game: choose a song');
    await withSong();
    await leads('Music for the whole game: Kite Weather');
  });

  it('the export names the song of the card and the song of the game apart', async () => {
    open();
    const Row = () => (store.project.value ? h(SongRow, { p: store.project.value }) : null);
    await mount(h(Row, null));
    expect(host.querySelector('label')!.textContent).toBe('Song on your card');
    expect(host.textContent).not.toContain('On your card:');
    await withSong();
    // Nothing picked for the card: it takes the nearest of the six.
    expect(host.textContent).toContain('On your card: Upbeat. In your game: Kite Weather.');
    expect(button('Listen')!.disabled).toBe(false);
    await act(async () => { store.update((d) => { d.settings.feed = { ...d.settings.feed, song: 'epic' }; }); await wait(); });
    expect(host.textContent).toContain('On your card: Epic. In your game: Kite Weather.');
    await act(async () => { store.update((d) => { delete d.settings.music; }); await wait(); });
    expect(host.textContent).toContain('On your card: Epic. No music in your game yet.');
    await leads('Music for the whole game: choose a song');
  });
});

describe('the play test', () => {
  it('may sound, and both ways of playing again begin the music anew', async () => {
    const p = open();
    await mount(h(PlayScreen, null));
    const frame = host.querySelector('iframe')!;
    expect(frame.getAttribute('allow')).toBe('autoplay');
    const sent: unknown[] = [];
    vi.spyOn(frame.contentWindow!, 'postMessage').mockImplementation(((m: unknown) => { sent.push(m); }) as never);
    for (const text of ['Play from the start', 'Play this scene']) {
      await press(host.querySelector('[aria-label="More"]'));
      await press(button(text));
    }
    expect(sent).toEqual([{ type: 'goToScene', sceneId: p.start, fresh: true }, { type: 'goToScene', sceneId: store.sceneId.value, fresh: true }]);
  });

  it('finds the songs in local development where the game site has them, and nothing else of that site', async () => {
    const root = mkdtempSync(join(tmpdir(), 'songs-'));
    try {
      const assets = join(root, 'apps/games/public/assets');
      mkdirSync(assets, { recursive: true });
      writeFileSync(join(assets, 'song-a-0123abcd.mp3'), 'the song');
      writeFileSync(join(assets, 'other.js'), 'not a song');
      let serve!: (req: unknown, res: unknown, next: () => void) => void;
      const plugin = engineFiles(join(root, 'packages/mminer')) as unknown as Record<string, (arg: unknown) => void>;
      plugin.configResolved({ base: '/studio/', root, build: { outDir: 'dist' }, env: {} });
      plugin.configureServer({ middlewares: { use: (f: typeof serve) => { serve = f; } } });
      const get = (url: string) => new Promise<{ status: number; type?: string; cors?: string; text: string } | 'next'>((done) => {
        let text = '';
        const headers: Record<string, string> = {};
        const res = Object.assign(new Writable({ write(chunk, _, next) { text += chunk; next(); } }), { statusCode: 200, setHeader: (k: string, v: string) => { headers[k] = v; } });
        res.on('finish', () => done({ status: res.statusCode, type: headers['Content-Type'], cors: headers['Access-Control-Allow-Origin'], text }));
        serve({ url }, res, () => done('next'));
      });
      expect(await get('/assets/song-a-0123abcd.mp3')).toEqual({ status: 200, type: 'audio/mpeg', cors: '*', text: 'the song' });
      expect(await get('/assets/song-b-0123abcd.mp3')).toMatchObject({ status: 404 });
      expect(await get('/assets/other.js')).toBe('next');
    } finally { rmSync(root, { recursive: true, force: true }); }
  });
});

describe('in French', () => {
  const read = (file: string) => JSON.parse(readFileSync(join(import.meta.dirname, '../../..', file), 'utf8'));

  it('has a line for every mood, style, tempo and "good for" of the real list', async () => {
    vi.resetModules();
    vi.doUnmock('../../../packages/mminer/src/library/song-info.json');
    vi.doUnmock('../../../packages/mminer/src/library/songs.json');
    const { FR: real } = await import('@/i18n/fr');
    const info = await import('@sap/mminer/library/song-info');
    const songs = read('packages/mminer/src/library/song-info.json') as typeof info.SONG_INFO;
    expect(info.SONG_INFO.map((s) => s.id)).toEqual(songs.map((s) => s.id));
    const says = [...info.SONG_MOODS, ...[80, 100, 120, 130, 150].map(info.tempoWord), 'With voice', 'Good for {0}', ...songs.flatMap((s) => [s.genre, s.goodFor])];
    expect([...new Set(says)].filter((text) => !(`${text}⟨sound⟩` in real) && !(text in real))).toEqual([]);
  });

  it('says it on the screen, the names of the songs as they are', async () => {
    setLanguage('fr', readyWords(FR));
    open();
    await mount(h(Tab, null));
    const label = (name: string) => buttons().map((b) => b.getAttribute('aria-label') ?? '').filter((l) => l.includes(name)).at(-1);
    expect(label('Muddy Thunder')).toBe('Écouter Muddy Thunder. Rock · rapide');
    // The stone of the library stays a stone beside it.
    expect(FR.Rock).toBe('Rocher');
    expect(label('Last Bus Home')).toBe('Écouter Last Bus Home. Soul · lent · avec voix');
    expect([...chips().querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Toutes', 'Avec voix', 'Joyeux', 'Rapide']);
    await press(buttons().filter((b) => b.getAttribute('aria-label')?.includes('Muddy Thunder')).at(-1));
    expect(host.textContent).toContain('Idéal pour les courses et les poursuites');
    expect(host.textContent).toContain('Mettre « Muddy Thunder »'.replace(/« /, '«\u00a0').replace(/ »/, '\u00a0»'));
  });
});
