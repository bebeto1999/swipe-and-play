/**
 * The music of a running game (2026-12-29, src/runtime/music.ts): when its file is asked for, that it keeps the beat of
 * the rules, stands still with the game, goes on from scene to scene and fades out at the end of a run; the rules "On the
 * beat" and "Right on the beat", `game.music`, and "Bounce to the beat".
 *
 * The Game is the real one with its real start and loadScene, on PlayCanvas's null graphics device. Stood in for: the
 * page, the screens (they only remember what is shown), the network, and the browser's audio, which keeps its own clock
 * and knows at any moment which place of which song reaches the ear, and how loud.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as pc from 'playcanvas';
import { newBehaviour, newObject, newProject, newScene, newScreen, newScript, newVariable } from '../src/core/defaults';
import type { Action, Condition, Project, Rule, Scene } from '../src/core/schema';
import { songBpm, songById, songPath, SONGS, type Song } from '../src/library/songs';
import { Actor, type GameHooks } from '../src/runtime/api';
import { AudioEngine } from '../src/runtime/audio';
import { BUILTINS, builtinDefaults } from '../src/runtime/builtins';
import { FEED_NEXT_LEVEL_DELAY, type SapLike } from '../src/runtime/feed';
import { boot, type Game, type GameOptions } from '../src/runtime/index';
import { aroundBeat, beatsDone, Music, type BeatClock, type MusicOptions } from '../src/runtime/music';
import { describeRule, isEventCondition, RuleEngine, pressAt, type Press } from '../src/runtime/rules';
import type { Built } from '../src/runtime/world';

// ---------- the page ----------

vi.mock('playcanvas', async (original) => {
  const real = await original<typeof pc>();
  /** The application on the null device. It draws nothing by itself: the tests call the ticks. */
  class Application extends real.AppBase {
    constructor(canvas: HTMLCanvasElement) {
      super(canvas);
      const o = new real.AppOptions();
      o.graphicsDevice = new real.NullGraphicsDevice(canvas);
      o.componentSystems = [real.RenderComponentSystem, real.LightComponentSystem, real.CameraComponentSystem];
      o.batchManager = real.BatchManager;
      this.init(o);
    }
    override start() { /* no frames of its own */ }
  }
  return { ...real, Application };
});

vi.mock('../src/runtime/overlays', () => ({
  OverlayLayer: class {
    root = document.createElement('div');
    private on = new Set<string>();
    constructor(_: unknown, private project: Project) {}
    private find(ref: string) { return this.project.screens.find((s) => s.id === ref || s.name === ref); }
    show(ref: string) { const s = this.find(ref); if (s) this.on.add(s.id); return s ?? null; }
    hide(ref: string) { this.on.delete(this.find(ref)?.id ?? ''); }
    hideAll() { this.on.clear(); }
    shown() { return [...this.on]; }
    update() { /* nothing to draw */ }
    destroy() { /* nothing to remove */ }
  },
}));

class FakeElement extends EventTarget {
  style = {} as Record<string, string>;
  width = 390; height = 844;
  children: unknown[] = [];
  appendChild(c: unknown) { this.children.push(c); return c; }
  insertBefore(c: unknown) { return this.appendChild(c); }
  append(...c: unknown[]) { this.children.push(...c); }
  remove() { /* gone */ }
  getBoundingClientRect() { return { left: 0, top: 0, width: 390, height: 844 }; }
  getContext() { return null; }
}

// ---------- the browser's audio ----------

class FakeParam {
  value = 1;
  events: Array<{ at: number; value: number; ramp: boolean }> = [];
  setValueAtTime(value: number, at: number) { this.events.push({ at, value, ramp: false }); }
  linearRampToValueAtTime(value: number, at: number) { this.events.push({ at, value, ramp: true }); }
  cancelScheduledValues(at: number) { this.events = this.events.filter((e) => e.at < at); }
  level(t: number): number {
    const next = this.events.find((e) => e.at > t), last = this.events.filter((e) => e.at <= t).pop();
    if (next?.ramp && last) return last.value + ((next.value - last.value) * (t - last.at)) / (next.at - last.at);
    return last?.value ?? this.value;
  }
}

class FakeNode {
  to = new Set<FakeNode>();
  gain = new FakeParam();
  connect(n: FakeNode) { this.to.add(n); return n; }
  disconnect() { this.to.clear(); }
}

class FakeSource extends FakeNode {
  buffer: { id: string } | null = null;
  loop = false; loopStart = 0; loopEnd = 0;
  startedAt = NaN; offset = 0; stopsAt = Infinity;
  onended: (() => void) | null = null;
  constructor(private ctx: FakeContext) { super(); }
  start(at: number, offset = 0) { this.startedAt = Math.max(at, this.ctx.currentTime); this.offset = offset; }
  stop(at: number) { this.stopsAt = at; }
}

/** How a new context wakes: at once, or only when a finger was lifted. */
let asleep: 'suspended' | 'interrupted' | null = null;
let contexts: FakeContext[] = [];
let decoded: string[] = [];

class FakeContext {
  state: string = asleep ?? 'running';
  currentTime = 0;
  baseLatency = 0.01;
  outputLatency = 0;
  sampleRate = 48000;
  destination = new FakeNode();
  sources: FakeSource[] = [];
  constructor() { contexts.push(this); }
  createGain() { return new FakeNode(); }
  createBufferSource() { const s = new FakeSource(this); this.sources.push(s); return s; }
  resume() { if (this.state !== 'closed' && !asleep) this.state = 'running'; return Promise.resolve(); }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
  close() { this.state = 'closed'; return Promise.resolve(); }
  decodeAudioData(bytes: ArrayBuffer, ok: (b: unknown) => void, no: (e: unknown) => void) {
    const id = /song-([a-z0-9-]+?)-(?:[0-9a-f]{8}|standin)\.mp3/.exec(new TextDecoder().decode(bytes))?.[1];
    if (!id) { no(new Error('EncodingError')); return; }
    decoded.push(id);
    // A minute of silence without a mark: the loop stays where songs.json says.
    ok({ id, sampleRate: 1000, duration: 600, getChannelData: () => new Float32Array(1000) });
  }
}

const context = () => contexts[contexts.length - 1];
/** Seconds from the clock of the context to the ear. */
const WAY = 0.03;

interface Heard { song: Song; /** Seconds into the loop at the ear. */ place: number; level: number }
/** What reaches the ear now: every song that sounds through to the loudspeaker. */
function heard(ctx = context()): Heard[] {
  if (!ctx || ctx.state !== 'running') return [];
  const t = ctx.currentTime;
  const reach = (n: FakeNode): number => (n === ctx.destination ? 1 : Math.max(0, ...[...n.to].map((x) => reach(x) * (x === ctx.destination ? 1 : x.gain.level(t)))));
  return ctx.sources.flatMap((s) => {
    if (!s.buffer?.id || !(t >= s.startedAt) || t >= s.stopsAt) return [];
    const song = songById(s.buffer.id)!, length = song.to - song.from, level = reach(s);
    return level > 0 ? [{ song, place: (((s.offset - song.from + t - s.startedAt - (ctx.outputLatency || WAY)) % length) + length) % length, level }] : [];
  });
}

// ---------- the network ----------

let asked: string[] = [];
/** The answer to every question for a file; a promise that waits is a slow line. */
let answer: (url: string) => Promise<Response> | Response;
const fine = (url: string) => new Response(url);
const flush = () => new Promise<void>((r) => { setImmediate(r); });

// ---------- the songs ----------

const A = SONGS.find((s) => s.entries.length >= 3)!;
const B = SONGS.find((s) => s.id !== A.id)!;
const C = SONGS.find((s) => s.id !== A.id && s.id !== B.id)!;

/** How far the ear is from the beat the rules count, in seconds; the run entered the song at `bar`. */
function apart(m: BeatClock, h: Heard, bar: number): number {
  const length = h.song.to - h.song.from;
  const want = (bar * length) / h.song.bars + (m.beat * 60) / m.bpm;
  const d = (((h.place - want) % length) + length) % length;
  return Math.min(d, length - d);
}

beforeEach(() => {
  asleep = null; contexts = []; decoded = []; asked = []; answer = fine;
  const page = Object.assign(new EventTarget(), { hidden: false, createElement: () => new FakeElement() });
  const win = Object.assign(new EventTarget(), { AudioContext: FakeContext, devicePixelRatio: 1 });
  vi.stubGlobal('document', page);
  vi.stubGlobal('window', Object.assign(win, { parent: win }));
  vi.stubGlobal('ResizeObserver', class { observe() { /* never resized */ } disconnect() { /* nothing */ } });
  vi.stubGlobal('navigator', {});
  vi.stubGlobal('fetch', (url: string) => { asked.push(url); return Promise.resolve(answer(url)); });
});
const games: Game[] = [];
afterEach(() => { for (const g of games.splice(0)) g.destroy(); vi.unstubAllGlobals(); vi.useRealTimers(); });

// ---------- playing ----------

const act = (type: Action['type'], params: Action['params'] = {}): Action => ({ type, params });
const cond = (type: Condition['type'], params: Condition['params'] = {}): Condition => ({ type, params });
let nr = 0;
const rule = (when: Condition | Condition[], ...then: Action[]): Rule => ({ id: `r${++nr}`, name: `Rule ${nr}`, on: true, when: [when].flat(), then });
const add = (name: string) => act('addVar', { name, value: 1 });
const play = (song: Song, more: Action['params'] = {}) => act('playMusic', { song: song.id, ...more });

/** Menu, Play and Results, wired as every AI-made game is; `hits` counts what the rules of a test do. */
function game(song: Song | null = A): { p: Project; menu: Scene; play: Scene; results: Scene } {
  const p = newProject('Music test', '2d');
  const [menu, playing, results] = ['Menu', 'Play', 'Results'].map((n) => newScene(n, '2d'));
  for (const s of [menu, playing, results]) { s.objects = []; s.rules = []; s.hud = []; s.transition = 'cut'; }
  p.scenes = [menu, playing, results];
  p.start = menu.id;
  p.screens = [];
  p.variables = [newVariable('score', 0), newVariable('hits', 0), newVariable('won', false), newVariable('level', 1)];
  p.settings.feed = { results: { scenes: [results.id] } };
  if (song) p.settings.music = { song: song.id };
  return { p, menu, play: playing, results };
}

/** Draws pictures: the audio clock goes on with them, `skew` seconds a second faster or slower. */
async function draw(g: Game, seconds: number, { fps = 60, skew = 0, each }: { fps?: number; skew?: number; each?: () => void } = {}) {
  for (let i = 0, n = Math.round(seconds * fps); i < n; i++) {
    const ctx = g.audio.ctx as unknown as FakeContext | null;
    if (ctx?.state === 'running') ctx.currentTime += (1 + skew) / fps;
    g.tick(1 / fps);
    if (!g.held) g.app.fire('frameend');
    await flush();
    each?.();
  }
}
/** Time goes by with no picture drawn: a hidden page, a level that takes long to load. */
function stall(seconds: number) { const c = context(); if (c?.state === 'running') c.currentTime += seconds; }

async function open(p: Project, opts: GameOptions = { studio: true }): Promise<Game> {
  const g = await boot(new FakeElement() as unknown as HTMLElement, p, opts);
  games.push(g);
  return g;
}

class FakeSap implements SapLike {
  overs: number[] = [];
  private h = {} as { mode: (m: 'preview' | 'play') => void; pause: () => void; resume: () => void; sound: (on: boolean) => void };
  constructor(public sound = true) {}
  ready() { /* noted by nobody */ }
  onMode(fn: (m: 'preview' | 'play', i: { restart: boolean }) => void) { this.h.mode = (m) => fn(m, { restart: false }); }
  onPause(fn: () => void) { this.h.pause = fn; }
  onResume(fn: () => void) { this.h.resume = fn; }
  onSound(fn: (on: boolean) => void) { this.h.sound = fn; }
  score() { /* not looked at */ }
  over(n: number) { this.overs.push(n); }
  event() { /* not looked at */ }
  firstFrame() { /* not looked at */ }
  safeArea() { return { top: 0, right: 0, bottom: 0, left: 0 }; }
  async mode(m: 'preview' | 'play') { this.h.mode(m); for (let i = 0; i < 5; i++) await flush(); }
  pause() { this.h.pause(); }
  resume() { this.h.resume(); }
  switchSound(on: boolean) { this.h.sound(on); }
}

/** As standalone.ts opens a feed build. */
async function feed(p: Project, sound = true, opts: GameOptions = {}): Promise<{ g: Game; sap: FakeSap }> {
  const g = await open(p, { target: 'swipeandplay', sceneId: p.start, ...opts });
  const sap = new FakeSap(sound);
  g.attachFeed(sap, { scene: p.start });
  return { g, sap };
}

const paths = (...songs: Song[]) => songs.map(songPath);
const only = () => { const h = heard(); expect(h).toHaveLength(1); return h[0]; };

// ---------- the file ----------

describe('the song file', () => {
  it('is asked for once a run has drawn its first pictures, not before', async () => {
    const g = await open(game().p);
    await flush();
    expect(asked).toEqual([]);
    await draw(g, 1 / 60);
    expect(asked).toEqual([]);
    await draw(g, 0.2);
    expect(asked).toEqual(paths(A));
    await draw(g, 1);
    expect(only()).toMatchObject({ song: A });
    expect(asked).toEqual(paths(A)); // once
  });

  it('is asked for in a feed when a run starts, never for a preview', async () => {
    const { g, sap } = await feed(game().p);
    await sap.mode('preview');
    await draw(g, 2);
    expect(asked).toEqual([]);
    expect(g.music.beat).toBeCloseTo((2 * songBpm(A)) / 60, 6); // the preview counts beats all the same
    await sap.mode('play');
    expect(asked).toEqual([]);
    await draw(g, 0.5);
    expect(asked).toEqual(paths(A));
    expect(only().song).toBe(A);
    await sap.mode('preview');
    await draw(g, 1);
    expect(heard()).toEqual([]);
  });

  it('nor does a preview play one, even with the sound on', async () => {
    const audio = new AudioEngine(), m = new Music(audio, game().p, { studio: true });
    const run = async (mode: 'play' | 'preview') => { m.begin(mode); for (let i = 0; i < 30; i++) { if (contexts.length) context().currentTime += 1 / 60; m.tick(1 / 60, false); await flush(); } };
    await run('preview');
    expect([asked, contexts]).toEqual([[], []]);
    await run('play');
    expect(only().song).toBe(A);
    m.begin('preview');
    for (let i = 0; i < 30; i++) { context().currentTime += 1 / 60; m.tick(1 / 60, false); await flush(); }
    expect(heard()).toEqual([]);
    m.destroy();
    // The player is back at the preview before the file has come.
    let come = () => { /* set below */ };
    answer = (url) => new Promise((ok) => { come = () => ok(new Response(url)); });
    const late = new Music(audio, game().p, { studio: true });
    late.begin('play');
    for (let i = 0; i < 5; i++) late.tick(1 / 60, false);
    late.begin('preview');
    come();
    for (let i = 0; i < 30; i++) { await flush(); context().currentTime += 1 / 60; late.tick(1 / 60, false); }
    expect(decoded).toEqual([A.id, A.id]);
    expect(heard()).toEqual([]);
    late.destroy();
  });

  it('is not asked for with the sound off, and is when it comes on', async () => {
    const { g, sap } = await feed(game().p, false);
    await sap.mode('play');
    await draw(g, 2);
    expect(asked).toEqual([]);
    sap.switchSound(true);
    await draw(g, 0.5);
    expect(asked).toEqual(paths(A));
    expect(apart(g.music, only(), 0)).toBeLessThan(0.03);
  });

  it('is not asked for without a screen', async () => {
    const g = await open(game().p, { headless: true, studio: true });
    g.audio.muted = false;
    await draw(g, 1);
    expect(asked).toEqual([]);
  });

  it('with the phone\'s data saver on it is left out in a feed, not in the play test', async () => {
    vi.stubGlobal('navigator', { connection: { saveData: true } });
    const { g, sap } = await feed(game().p);
    await sap.mode('play');
    await draw(g, 1);
    expect(asked).toEqual([]);
    const test = await open(game().p);
    await draw(test, 1);
    expect(asked).toEqual(paths(A));
  });

  it('comes out of a downloaded file itself, and one without its song never asks the network', async () => {
    const inside = `data:audio/mpeg,${A.file}`;
    const g = await open(game().p, { songs: { [A.id]: inside } });
    await draw(g, 1);
    expect(asked).toEqual([inside]);
    expect(only().song).toBe(A);
    asked = [];
    for (const songs of [{}, undefined, { [A.id]: 'https://example.com/a.mp3' }]) {
      const silent = await open(game().p, { songs });
      await draw(silent, 1);
      expect(silent.music.beat).toBeGreaterThan(1);
    }
    expect(asked).toEqual([]);
  });

  it('a feed build cannot bring a song of its own', async () => {
    const { g, sap } = await feed(game().p, true, { songs: { [A.id]: `data:audio/mpeg,${B.file}` } });
    await sap.mode('play');
    await draw(g, 0.5);
    expect(asked).toEqual(paths(A));
    expect(only().song).toBe(A);
  });

  it('nor can its settings name anything but a song of ours', async () => {
    const inside = 'data:audio/mpeg;base64,SUQz', address = 'https://example.com/hit.mp3';
    for (const music of ['x', null, 5, { song: {} }, { song: [A.id] }, { song: '__proto__' }, { song: 'constructor' }, { song: address }, { song: inside }, { song: `../${A.id}` }]) {
      const { p } = game();
      (p.settings as { music: unknown }).music = music;
      const { g, sap } = await feed(p, true, { songs: { constructor: inside, [address]: inside } });
      await sap.mode('play');
      await draw(g, 0.5);
      expect(heard()).toEqual([]);
    }
    expect(asked).toEqual([]);
    const { p } = game();
    p.settings.music = { song: A.id, file: address, url: address } as Project['settings']['music'];
    const { g, sap } = await feed(p);
    await sap.mode('play');
    await draw(g, 0.5);
    expect(asked).toEqual(paths(A));
  });

  it('nor can an imported sound that took the name of a song', async () => {
    const g = await open(game().p);
    g.audio.buffers.set(A.id, { id: B.id } as unknown as AudioBuffer);
    await draw(g, 0.5);
    expect(asked).toEqual(paths(A));
    expect(only().song).toBe(A);
  });

  it('a page or an error in its place is silence; the next run and the sound coming on ask again', async () => {
    const { g, sap } = await feed(game().p);
    answer = () => new Response('<!doctype html><title>Not here</title>');
    await sap.mode('play');
    await draw(g, 2);
    expect(asked).toEqual(paths(A));
    expect(heard()).toEqual([]);
    expect(g.music.beat).toBeCloseTo((2 * songBpm(A)) / 60, 6); // and the beats go on at its tempo
    answer = () => new Response('', { status: 404 });
    await sap.mode('play');
    await draw(g, 1);
    expect(asked).toEqual(paths(A, A));
    answer = fine;
    sap.switchSound(false); sap.switchSound(true);
    await draw(g, 0.5);
    expect(asked).toEqual(paths(A, A, A));
    expect(only().song).toBe(A);
  });

  it('outside a feed a new run asks again too', async () => {
    answer = () => new Response('', { status: 500 });
    const g = await open(game().p);
    await draw(g, 1);
    expect(asked).toEqual(paths(A));
    answer = fine;
    g.goToScene('Menu', true);
    await draw(g, 0.5);
    expect(asked).toEqual(paths(A, A));
    expect(only().song).toBe(A);
  });

  it('20 seconds late it joins at the right beat', async () => {
    let come = (_: Response) => { /* set below */ };
    answer = (url) => new Promise((ok) => { come = () => ok(new Response(url)); });
    const g = await open(game().p);
    await draw(g, 20);
    expect(heard()).toEqual([]);
    come(new Response());
    await draw(g, 0.5);
    expect(apart(g.music, only(), 0)).toBeLessThan(0.02);
    expect(g.music.beat).toBeCloseTo((20.5 * songBpm(A)) / 60, 1);
  });

  it('the other songs of the game come once the first one sounds, and two at most stay decoded', async () => {
    const { p, play: scene } = game();
    scene.rules = [rule(cond('sceneStart'), play(B)), rule(cond('timerDone', { name: 'x' }), play(C))];
    let come = () => { /* set below */ };
    answer = (url) => (url === songPath(A) ? new Promise((ok) => { come = () => ok(new Response(url)); }) : fine(url));
    const g = await open(p);
    await draw(g, 1);
    expect(asked).toEqual(paths(A));
    come();
    await draw(g, 1);
    expect(asked).toEqual(paths(A, B, C));
    expect(decoded).toEqual([A.id, B.id]);
    g.runAction(play(C), {});
    await draw(g, 0.2);
    expect(decoded).toEqual([A.id, B.id, C.id]);
    g.runAction(play(B), {});
    await draw(g, 0.2);
    expect(decoded).toEqual([A.id, B.id, C.id]); // still there; A gave way
    g.runAction(play(A), {});
    await draw(g, 0.2);
    expect(decoded).toEqual([A.id, B.id, C.id, A.id]);
    expect(asked).toEqual(paths(A, B, C)); // from the bytes it kept
  });

  it('run after run with previews between them: nothing piles up', async () => {
    const { p, play: scene } = game();
    scene.rules = [rule(cond('timerDone'), play(B)), rule(cond('timerDone'), play(C))];
    const { g, sap } = await feed(p);
    const kept = g.music as unknown as { decoded: Map<string, unknown>; leaving: unknown[] };
    for (let run = 0; run < 10; run++) {
      await sap.mode('play');
      await draw(g, 0.5);
      for (const song of [B, C]) { g.runAction(play(song), {}); await draw(g, 0.5); expect(only().song).toBe(song); }
      expect(kept.decoded.size).toBeLessThanOrEqual(2);
      g.runAction(act('endRun'), {});
      await draw(g, 1);
      await sap.mode('preview');
      await draw(g, 0.2);
      expect([heard(), kept.leaving, kept.decoded.size]).toEqual([[], [], 0]);
    }
    expect(asked).toEqual(paths(A, B, C));
  });

  it('the song that plays is never the one that gives way', async () => {
    const { p, play: scene } = game();
    scene.rules = [rule(cond('timerDone'), play(B))];
    let come = () => { /* set below */ };
    answer = (url) => (url === songPath(B) ? new Promise((ok) => { come = () => ok(new Response(url)); }) : fine(url));
    const g = await open(p);
    await draw(g, 0.5);
    expect(asked).toEqual(paths(A, B));
    g.runAction(play(C), {}); await draw(g, 0.5);
    g.runAction(play(A), {}); await draw(g, 0.1);
    come(); await draw(g, 0.1);
    expect(decoded).toEqual([A.id, C.id, B.id]);
    g.paused = true; await draw(g, 0.1); g.paused = false; await draw(g, 0.1);
    expect(only().song).toBe(A);
    expect(decoded).toEqual([A.id, C.id, B.id]);
  });

  it('a song we do not have plays nothing and says so', async () => {
    const { p } = game();
    p.settings.music = { song: 'no-such-song' };
    const g = await open(p);
    g.runAction(act('playMusic', { song: 'https://example.com/a.mp3' }), {});
    await draw(g, 1);
    expect(asked).toEqual([]);
    expect(g.music.bpm).toBe(120);
    expect(g.logs.filter((l) => l.kind === 'error').map((l) => l.text)).toEqual(['No song called no-such-song', 'No song called https://example.com/a.mp3']);
  });
});

// ---------- the beat ----------

describe('the clock', () => {
  it('counts 120 beats a minute without a song', async () => {
    const g = await open(game(null).p);
    await draw(g, 3);
    expect(g.music.beat).toBeCloseTo(6, 6);
    expect([g.music.bpm, g.music.song]).toEqual([120, '']);
    expect(contexts).toEqual([]);
  });

  it('stays with the ear, whichever clock is faster', async () => {
    for (const skew of [0.01, -0.01]) {
      const g = await open(game().p);
      let worst = 0;
      await draw(g, 1);
      await draw(g, 20, { skew, each: () => { worst = Math.max(worst, apart(g.music, only(), 0)); } });
      expect(worst).toBeLessThan(0.03);
      expect(context().sources.filter((s) => s.buffer)).toHaveLength(1);
    }
  });

  it('takes the way to the loudspeaker into account when the browser tells it', async () => {
    const g = await open(game().p);
    await draw(g, 1);
    context().outputLatency = 0.18; // a headphone, told a moment late
    await draw(g, 3);
    expect(apart(g.music, only(), 0)).toBeLessThan(0.01);
  });

  it('1,000 loops later it is still right', async () => {
    const g = await open(game().p);
    await draw(g, 1);
    const length = A.to - A.from;
    for (let i = 0; i < 1000; i++) { // the pictures of a round are left out: both clocks go on by one
      context().currentTime += length;
      (g.music as unknown as { time: number }).time += length;
      g.music.tick(1 / 60, false); context().currentTime += 1 / 60;
    }
    await draw(g, 0.5);
    expect(apart(g.music, only(), 0)).toBeLessThan(1 / 60);
    expect(context().sources.filter((s) => s.buffer)).toHaveLength(1);
  });

  it('when the pictures stood still it catches up, and the song has no gap', async () => {
    const g = await open(game().p);
    await draw(g, 2);
    const before = g.music.beat;
    stall(1);
    await draw(g, 1 / 60);
    expect(g.music.beat - before).toBeCloseTo((1 * songBpm(A)) / 60, 1);
    await draw(g, 0.5);
    expect(apart(g.music, only(), 0)).toBeLessThan(0.02);
    expect(context().sources.filter((s) => s.buffer)).toHaveLength(1);
  });

  it('never runs backwards when the sound falls behind, a little or a lot', async () => {
    for (const late of [0.1, 0.24, 0.4, 3]) {
      const g = await open(game().p);
      await draw(g, 2);
      context().currentTime -= late;
      let last = g.music.beat, back = 0;
      await draw(g, 2, { each: () => { back = Math.min(back, g.music.beat - last); last = g.music.beat; } });
      expect(back).toBeGreaterThanOrEqual(0);
      expect(apart(g.music, only(), 0)).toBeLessThan(0.01);
      expect(context().sources.filter((s) => s.buffer)).toHaveLength(late > 0.25 ? 2 : 1);
    }
  });

  it('counts on when the audio clock stands still, and brings the song back when it moves', async () => {
    const g = await open(game().p);
    await draw(g, 2);
    for (let i = 0; i < 60; i++) { const b = g.music.beat; g.tick(1 / 60); expect((g.music.beat - b) * 3600 / songBpm(A)).toBeCloseTo(1, 1); }
    await draw(g, 0.5);
    expect(g.music.beat).toBeCloseTo((3.5 * songBpm(A)) / 60, 1);
    expect(apart(g.music, only(), 0)).toBeLessThan(0.02);
  });

  it('counts half beats where the song has them', () => {
    expect([0, 0.49, 0.5, 0.99, 1, 1.5, 7.9].map((b) => beatsDone(b, 0.5))).toEqual([0, 0, 1, 1, 2, 3, 15]);
    expect([0.5, 0.65, 0.66, 1.65, 1.67].map((b) => beatsDone(b, 0.5, 0.66))).toEqual([0, 0, 1, 2, 3]);
    expect([0, 3.99, 4, 8].map((b) => beatsDone(b, 4))).toEqual([0, 0, 1, 2]);
    expect([NaN, 0, -3].map((every) => beatsDone(5.5, every))).toEqual([5, 5, 5]);
    expect(aroundBeat(5, 4)).toEqual({ since: 1, until: 3 });
    expect(aroundBeat(5.75, 0.5, 0.5)).toEqual({ since: 0.25, until: 0.25 });
    const swung = aroundBeat(5.5, 0.5, 0.66);
    expect([swung.since, swung.until].map((x) => +x.toFixed(2))).toEqual([0.5, 0.16]);
  });
});

// ---------- standing still ----------

describe('a pause', () => {
  const ways: Array<[string, (g: Game) => void, (g: Game) => void]> = [
    ['the action Pause', (g) => g.runAction(act('pause'), {}), (g) => g.runAction(act('resume'), {})],
    ['a screen that pauses', (g) => g.runAction(act('showScreen', { screen: 'Pause' }), {}), (g) => g.runAction(act('hideScreen', { screen: 'Pause' }), {})],
    ['the studio', (g) => { g.paused = true; }, (g) => { g.paused = false; }],
    ['editing', (g) => g.setEditMode(true), (g) => g.setEditMode(false)],
    ['a hidden page', () => { (document as { hidden: boolean }).hidden = true; document.dispatchEvent(new Event('visibilitychange')); }, () => { (document as { hidden: boolean }).hidden = false; document.dispatchEvent(new Event('visibilitychange')); }],
  ];

  it.each(ways)('by %s: the song stands still and comes back at its place', async (name, on, off) => {
    const { p } = game();
    p.screens = [{ ...newScreen('Pause'), pausesGame: true }];
    const g = await open(p);
    await draw(g, 2);
    const beat = g.music.beat;
    on(g);
    if (name === 'a hidden page') stall(5); // no picture is drawn meanwhile
    else await draw(g, 5);
    expect(heard()).toEqual([]);
    expect(g.music.beat).toBe(beat);
    off(g);
    await draw(g, 0.2);
    expect((g.music.beat - beat) * 60 / songBpm(A)).toBeCloseTo(0.2, 1);
    expect(apart(g.music, only(), 0)).toBeLessThan(0.02);
  });

  it('by the feed', async () => {
    const { g, sap } = await feed(game().p);
    await sap.mode('play');
    await draw(g, 2);
    const beat = g.music.beat;
    sap.pause();
    await draw(g, 5);
    expect(heard()).toEqual([]);
    expect(g.music.beat).toBe(beat);
    sap.resume();
    await draw(g, 0.2);
    expect(apart(g.music, only(), 0)).toBeLessThan(0.02);
  });

  it('sound off and on: silent at once, and back within 30 ms of the clock', async () => {
    const { g, sap } = await feed(game().p);
    await sap.mode('play');
    await draw(g, 2);
    sap.switchSound(false);
    await draw(g, 0.1);
    expect(heard()).toEqual([]);
    await draw(g, 4);
    sap.switchSound(true);
    await draw(g, 1 / 60);
    expect(apart(g.music, only(), 0)).toBeLessThan(0.03);
    expect(g.music.beat).toBeCloseTo(((6.1 + 1 / 60) * songBpm(A)) / 60, 1);
  });

  it('with the sound off while the feed holds the game, nothing is left to hear when it goes on', async () => {
    const { g, sap } = await feed(game().p);
    await sap.mode('play');
    await draw(g, 2);
    sap.pause(); sap.switchSound(false); sap.resume();
    expect(heard()).toEqual([]);
    await draw(g, 0.1, { each: () => expect(heard()).toEqual([]) });
  });

  it.each([['a slow "Stop the music"', act('stopMusic', { seconds: 10 })], ['the end of the run', act('endRun')]])('sound off in the middle of the fade of %s: silent at once too', async (_, end) => {
    const { g, sap } = await feed(game().p);
    await sap.mode('play');
    await draw(g, 2);
    g.runAction(end, {});
    await draw(g, 0.1);
    expect(heard()).toHaveLength(1);
    sap.switchSound(false);
    await draw(g, 0.1);
    await draw(g, 1, { each: () => expect(heard()).toEqual([]) });
  });

  it('a page hidden in the middle of a slow fade is silent at once too', async () => {
    const g = await open(game().p);
    await draw(g, 2);
    g.runAction(act('stopMusic', { seconds: 10 }), {});
    await draw(g, 0.1);
    (document as { hidden: boolean }).hidden = true;
    document.dispatchEvent(new Event('visibilitychange'));
    stall(0.1); // no picture is drawn meanwhile
    expect(heard()).toEqual([]);
  });

  it('the file arrives while nothing may be heard: it waits', async () => {
    const states: Array<[string, (g: Game, sap: FakeSap) => unknown]> = [
      ['paused', (g) => { g.paused = true; }],
      ['held by the feed', (_, sap) => sap.pause()],
      ['sound off', (_, sap) => sap.switchSound(false)],
      ['the run over', (g) => g.runAction(act('endRun'), {})],
      ['back in the preview', (_, sap) => sap.mode('preview')],
    ];
    for (const [state, go] of states) {
      let come = () => { /* set below */ };
      answer = (url) => new Promise((ok) => { come = () => ok(new Response(url)); });
      const { g, sap } = await feed(game().p);
      await sap.mode('play');
      await draw(g, 1);
      await go(g, sap);
      come();
      await draw(g, 1, { each: () => expect([state, heard()]).toEqual([state, []]) });
    }
  });
});

describe('a sleeping phone', () => {
  it.each(['pointerup', 'touchend'])('wakes from any sleep at a %s anywhere on the game', async (type) => {
    for (const state of ['suspended', 'interrupted'] as const) {
      asleep = state;
      const g = await open(game().p);
      await draw(g, 3);
      expect(context().state).toBe(state);
      expect(heard()).toEqual([]);
      expect(context().sources).toEqual([]);
      asleep = null;
      g.container.dispatchEvent(new Event(type));
      expect(context().state).toBe('running');
      await draw(g, 0.3);
      expect(apart(g.music, only(), 0)).toBeLessThan(0.02);
      expect(g.music.beat).toBeCloseTo((3.3 * songBpm(A)) / 60, 1);
    }
  });

  it('is not sent for the other songs while the first one cannot sound', async () => {
    const { p, play: scene } = game();
    scene.rules = [rule(cond('sceneStart'), play(B))];
    asleep = 'suspended';
    const g = await open(p);
    await draw(g, 1);
    expect(asked).toEqual(paths(A));
    asleep = null;
    g.container.dispatchEvent(new Event('pointerup'));
    await draw(g, 0.5);
    expect(asked).toEqual(paths(A, B));
  });

  it('a run that ends while it sleeps leaves nothing to hear', async () => {
    const g = await open(game().p);
    await draw(g, 1);
    expect(only().song).toBe(A);
    context().state = 'interrupted';
    g.runAction(act('endRun'), {});
    g.container.dispatchEvent(new Event('touchend'));
    expect(context().state).toBe('running');
    expect(heard()).toEqual([]);
  });

  it('a call in the middle of a run: the feed\'s resume wakes it', async () => {
    const { g, sap } = await feed(game().p);
    await sap.mode('play');
    await draw(g, 1);
    context().state = 'interrupted';
    sap.pause(); sap.resume();
    expect(context().state).toBe('running');
    await draw(g, 0.2);
    expect(only().song).toBe(A);
  });

  it('is left asleep by a preview and by a game without sound', async () => {
    const { g, sap } = await feed(game().p);
    await sap.mode('preview');
    g.container.dispatchEvent(new Event('pointerup'));
    expect(contexts).toEqual([]);
  });

  it('a game that is gone listens no more', async () => {
    const g = await open(game().p);
    g.destroy();
    g.container.dispatchEvent(new Event('pointerup'));
    expect(contexts).toEqual([]);
  });
});

// ---------- scenes and runs ----------

describe('from scene to scene', () => {
  it('the song goes on without a cut', async () => {
    const { p } = game();
    const g = await open(p);
    await draw(g, 1);
    const seconds = () => (g.music.beat * 60) / songBpm(A);
    for (const go of [() => g.goToScene('Play'), () => g.runAction(act('restartScene'), {}), () => g.goToScene('Menu')]) { go(); await draw(g, 1); }
    expect(context().sources.filter((s) => s.buffer)).toHaveLength(1);
    expect(seconds()).toBeCloseTo(4, 1);
    expect(only().level).toBeCloseTo(0.9 * 0.4, 6); // the engine's own level times Normal
  });

  it('so it does into the next level of a feed run', async () => {
    const { p, play: scene } = game();
    p.start = scene.id;
    p.settings.feed!.results = { scenes: ['Results'], next: 'won', level: 'level' };
    const { g, sap } = await feed(p);
    await sap.mode('play');
    await draw(g, 1);
    g.vars.set('won', true);
    g.goToScene('Results');
    await draw(g, FEED_NEXT_LEVEL_DELAY + 1);
    expect(g.vars.get('level')).toBe(2);
    expect(sap.overs).toEqual([]);
    expect(context().sources.filter((s) => s.buffer)).toHaveLength(1);
    expect(only().song).toBe(A);
  });

  it('and through a won level\'s results outside a feed', async () => {
    const { p } = game();
    p.settings.feed!.results = { scenes: ['Results'], next: 'won' };
    const g = await open(p);
    g.vars.set('won', true);
    await draw(g, 1);
    g.goToScene('Results'); await draw(g, 1);
    g.goToScene('Play'); await draw(g, 1);
    expect(context().sources.filter((s) => s.buffer)).toHaveLength(1);
    expect(only().song).toBe(A);
  });

  it('"The scene starts: Change the music" wins: in the first scene, on another level, in a preview and after the results', async () => {
    const { p, menu, play: scene } = game();
    menu.rules = [rule(cond('sceneStart'), play(B))];
    scene.rules = [rule(cond('sceneStart'), play(C))];
    const g = await open(p);
    expect(g.music.song).toBe(B.id);
    await draw(g, 1);
    expect(asked[0]).toBe(songPath(B));
    expect(only().song).toBe(B);
    g.goToScene('Play'); await draw(g, 1);
    expect(only().song).toBe(C);
    g.goToScene('Results'); await draw(g, 2);
    expect(heard()).toEqual([]);
    g.goToScene('Menu'); await draw(g, 1);
    expect(only().song).toBe(B);

    const { g: f, sap } = await feed(p);
    for (const mode of ['preview', 'preview', 'play'] as const) { await sap.mode(mode); expect(f.music.song).toBe(B.id); }
  });

  it('a results scene can have music of its own outside a feed', async () => {
    const { p, results } = game();
    results.rules = [rule(cond('sceneStart'), play(B))];
    const g = await open(p);
    await draw(g, 1);
    g.goToScene('Results'); await draw(g, 1);
    expect(only().song).toBe(B);
    // The run after it has the game's own song again.
    g.goToScene('Play'); await draw(g, 1);
    expect(apart(g.music, only(), A.entries[1])).toBeLessThan(0.02);
    expect(only().song).toBe(A);
  });
});

describe('the end of a run', () => {
  const results = () => { const { p } = game(); p.screens = [{ ...newScreen('Done'), pausesGame: true }]; p.settings.feed!.results = { scenes: ['Results'], screens: ['Done'] }; return p; };
  const endings: Array<[string, (g: Game) => void]> = [
    ['a results scene', (g) => g.goToScene('Results')],
    ['a results screen', (g) => g.runAction(act('showScreen', { screen: 'Done' }), {})],
    ['End the run', (g) => g.runAction(act('endRun'), {})],
  ];

  /** The level of the song over the second and a half after the end, ten times a second. */
  async function fade(g: Game) {
    const levels: number[] = [];
    for (let i = 0; i < 15; i++) { await draw(g, 0.1); levels.push(heard()[0]?.level ?? 0); }
    return levels;
  }
  const FULL = 0.9 * 0.4;

  it.each(endings)('%s in a feed: a whole fade under the end card, and silence after it until the next run', async (_, end) => {
    const { g, sap } = await feed(results());
    await sap.mode('play');
    await draw(g, 2);
    end(g);
    expect(sap.overs).toHaveLength(1);
    const levels = await fade(g);
    expect(levels[3]).toBeGreaterThan(FULL * 0.4);
    expect(levels[7]).toBeGreaterThan(0);
    expect(levels.slice(10)).toEqual([0, 0, 0, 0, 0]);
    expect(levels.every((v, i) => i === 0 || v <= levels[i - 1])).toBe(true);
    sap.pause(); sap.resume(); sap.switchSound(false); sap.switchSound(true);
    g.runAction(play(B), {}); // the game behind the end card goes on for a while
    await draw(g, 1, { each: () => expect(heard()).toEqual([]) });
    await sap.mode('play');
    await draw(g, 1);
    expect(only().song).toBe(A);
  });

  it.each(endings)('%s in a feed, and the player swipes on in the middle of the fade: nothing of it is heard later', async (_, end) => {
    const { g, sap } = await feed(results());
    await sap.mode('play');
    await draw(g, 2);
    end(g);
    await draw(g, 0.3);
    sap.pause(); sap.resume();
    expect(heard()).toEqual([]);
    await draw(g, 1, { each: () => expect(heard()).toEqual([]) });
  });

  it.each(endings)('%s outside a feed: the same fade, and the next scene begins the song anew', async (_, end) => {
    const g = await open(results());
    await draw(g, 2);
    end(g);
    const levels = await fade(g);
    expect(levels[3]).toBeGreaterThan(FULL * 0.4);
    expect(levels.slice(10)).toEqual([0, 0, 0, 0, 0]);
    g.paused = true; await draw(g, 0.1); g.paused = false; await draw(g, 0.5);
    expect(heard()).toEqual([]);
    g.goToScene('Menu');
    await draw(g, 1);
    expect(apart(g.music, only(), A.entries[1])).toBeLessThan(0.02);
    expect(g.music.beat).toBeCloseTo(songBpm(A) / 60, 0);
  });

  it('a results screen that is closed without leaving the scene is a new run too', async () => {
    const g = await open(results());
    await draw(g, 1);
    g.runAction(act('showScreen', { screen: 'Done' }), {});
    await draw(g, 1.5);
    g.runAction(act('hideScreen', { screen: 'Done' }), {});
    await draw(g, 0.5);
    expect(apart(g.music, only(), A.entries[1])).toBeLessThan(0.02);
  });

  it('a results screen with music of its own gives way to the game\'s song when it is closed', async () => {
    const g = await open(results());
    await draw(g, 1);
    g.runAction(act('showScreen', { screen: 'Done' }), {});
    g.runAction(play(B), {});
    await draw(g, 0.5);
    g.runAction(act('hideScreen', { screen: 'Done' }), {});
    await draw(g, 0.5);
    expect(only().song).toBe(A);
  });

  it('a slow "Stop the music" is not heard longer than the end of the run', async () => {
    const { g, sap } = await feed(results());
    await sap.mode('play');
    await draw(g, 2);
    g.runAction(act('stopMusic', { seconds: 10 }), {});
    await draw(g, 0.2);
    g.runAction(act('endRun'), {});
    const levels = await fade(g);
    expect(levels[3]).toBeGreaterThan(FULL * 0.4);
    expect(levels.slice(10)).toEqual([0, 0, 0, 0, 0]);
  });

  it('a preview that ends stays silent and counts on', async () => {
    const { g, sap } = await feed(results());
    await sap.mode('preview');
    await draw(g, 1);
    g.goToScene('Results');
    expect(g.music.over).toBe(false);
  });
});

describe('every new run', () => {
  it('enters the song at another place, and beat 0 is always its start', async () => {
    const { g, sap } = await feed(game().p);
    const bars: number[] = [];
    for (let i = 0; i < 5; i++) {
      await sap.mode('play');
      expect(g.music.beat).toBe(0);
      await draw(g, 8);
      const bar = A.entries.find((b) => apart(g.music, only(), b) < 0.02);
      expect(bar).toBeDefined();
      bars.push(bar!);
    }
    expect(bars).toEqual([0, 1, 2, 3, 4].map((i) => A.entries[i % A.entries.length]));
    expect(new Set(bars).size).toBeGreaterThanOrEqual(3);
    expect(asked).toEqual(paths(A));
  });

  it('"Play from the start" in the studio is one; going to a scene is not', async () => {
    const g = await open(game().p);
    await draw(g, 2);
    g.goToScene('Menu', true);
    await draw(g, 1);
    expect(g.music.beat).toBeCloseTo(songBpm(A) / 60, 0);
    expect(apart(g.music, only(), A.entries[1])).toBeLessThan(0.02);
    g.goToScene('Menu');
    await draw(g, 2);
    expect(g.music.beat).toBeCloseTo((3 * songBpm(A)) / 60, 0);
  });
});

// ---------- changing it ----------

describe('Change the music and Stop the music', () => {
  it('another song takes over at once and counts from 0; the one that plays goes on unless it is to restart', async () => {
    const { p, play: scene } = game();
    scene.rules = [rule(cond('timerDone'), play(B))]; // so that it is fetched ahead
    const g = await open(p);
    await draw(g, 2);
    g.runAction(play(A), {});
    await draw(g, 0.1);
    expect(context().sources.filter((s) => s.buffer)).toHaveLength(1);
    g.runAction(play(A, { restart: true }), {});
    await draw(g, 0.1);
    expect(g.music.beat).toBeLessThan(1);
    const turn = g.music.turn;
    g.runAction(play(B), {});
    expect([g.music.song, g.music.beat, g.music.turn]).toEqual([B.id, 0, turn + 1]);
    expect(g.music.bpm).toBe(songBpm(B));
    await draw(g, 0.1);
    expect(heard().map((h) => h.song.id).sort()).toContain(B.id);
    await draw(g, 0.1);
    expect(heard().find((h) => h.song === B)!.level).toBeCloseTo(0.9 * 0.4, 6); // it was waiting: no soft start
    await draw(g, 0.4);
    expect(apart(g.music, only(), B.entries[0])).toBeLessThan(0.02);
  });

  it('stopping fades out and the beats go on; the same song can be started again', async () => {
    const g = await open(game().p);
    await draw(g, 2);
    g.runAction(act('stopMusic', { seconds: 2 }), {});
    expect(g.music.song).toBe('');
    await draw(g, 1);
    expect(only().level).toBeCloseTo(0.9 * 0.2, 2);
    await draw(g, 1.2);
    expect(heard()).toEqual([]);
    expect(g.music.beat).toBeCloseTo((4.2 * songBpm(A)) / 60, 1);
    g.goToScene('Play'); await draw(g, 0.5);
    expect(heard()).toEqual([]);
    g.runAction(play(A), {}); await draw(g, 0.5);
    expect(only().song).toBe(A);
  });

  it('a slow fade gives way to the next song, also when that is the same one', async () => {
    for (const next of [A, B]) {
      const g = await open(game().p);
      await draw(g, 2);
      g.runAction(act('stopMusic', { seconds: 10 }), {});
      await draw(g, 0.5);
      g.runAction(play(next), {});
      await draw(g, 0.5);
      expect(only().song).toBe(next);
    }
  });

  it('comes in softly at the start of a run, and at once after a pause', async () => {
    const g = await open(game().p);
    await draw(g, 0.2);
    const first = only().level;
    expect(first).toBeGreaterThan(0);
    expect(first).toBeLessThan(0.9 * 0.4 * 0.5);
    await draw(g, 1);
    g.paused = true; await draw(g, 0.5); g.paused = false; await draw(g, 0.2);
    expect(only().level).toBeCloseTo(0.9 * 0.4, 6);
  });

  it('plays at the level of the game', async () => {
    for (const [volume, level] of [[0.25, 0.25], [7, 1], [undefined, 0.4]] as const) {
      const { p } = game();
      p.settings.music = { song: A.id, volume };
      const g = await open(p);
      await draw(g, 2);
      expect(only().level).toBeCloseTo(0.9 * level, 6);
    }
  });

  it('leaves the sound objects of the game alone', async () => {
    const g = await open(game().p);
    await draw(g, 1);
    g.audio.buffers.set('hum', { duration: 1 } as AudioBuffer);
    g.audio.play('hum', 1, true);
    const hum = context().sources.find((s) => s.buffer && !s.buffer.id)!;
    g.runAction(act('stopMusic'), {});
    await draw(g, 2);
    expect([hum.stopsAt, g.audio.loops.size]).toEqual([Infinity, 1]);
  });

  it('game.music for scripts: the same, and an object called music keeps its name', async () => {
    const { p, menu, play: scene } = game();
    p.scripts = [newScript('Dj', 'ai', 'behaviour("Dj", { start(me, game) { game.music.play("' + B.id + '"); }, on: { tap(me, game) { game.music.stop(0.5); } } })')];
    menu.objects = [{ ...newObject('marker', 'Dj'), behaviours: [newBehaviour('script', p.scripts[0].id, 'Dj')] }];
    scene.objects = [newObject('marker', 'music'), newObject('marker', 'Beat')];
    const g = await open(p);
    await draw(g, 1);
    const api = g.api;
    expect([api.music.song, api.music.bpm, api.music.beat]).toEqual([B.id, songBpm(B), g.music.beat]);
    g.find('Dj')!.emit('tap');
    expect(api.music.song).toBe('');
    g.goToScene('Play');
    await draw(g, 0.1);
    expect(api.music).toBe(g.find('music'));
    expect(api.Beat).toBe(g.find('Beat'));
    g.goToScene('Results');
    await draw(g, 0.1);
    expect(api.music.bpm).toBe(songBpm(B)); // an object of another scene is not in the way
  });
});

// ---------- the rules ----------

/** A rule engine on a beat set by hand. */
function counting(rules: Rule[], song: Pick<BeatClock, 'bpm' | 'swing'> = { bpm: 120, swing: 0.5 }) {
  const music = { beat: 0, turn: 1, ...song };
  const fired: number[] = [];
  const engine = new RuleEngine({ time: 0, music, find: () => null, matchActor: () => true, getVar: () => undefined, runActions: () => { fired.push(music.beat); }, log: () => undefined }, rules);
  engine.start();
  return { music, engine, fired, to: (beat: number) => { music.beat = beat; engine.update(); } };
}

describe('On the beat', () => {
  const every = (n: number) => rule(cond('beat', { every: n }), add('hits'));

  it.each([60, 30, 15])('every 4 beats: once each time at %i pictures a second, also when the sound falls behind', async (fps) => {
    for (const late of [0, 0.1, 0.4]) {
      const { p, menu } = game();
      menu.rules = [every(4)];
      const g = await open(p);
      const at: number[] = [];
      const each = () => { if (Number(g.vars.get('hits')) > at.length) at.push(g.music.beat); };
      await draw(g, 6, { fps, each });
      if (context()) context().currentTime -= late;
      await draw(g, 14, { fps, each });
      expect(at).toHaveLength(Math.floor(g.music.beat / 4));
      const picture = songBpm(A) / 60 / fps;
      at.forEach((b, i) => { expect(b - 4 * (i + 1)).toBeGreaterThanOrEqual(0); expect(b - 4 * (i + 1)).toBeLessThan(picture * 1.5); });
    }
  });

  it('stays on the count through a new level, and never fires at once in it', async () => {
    const { p, menu } = game(null); // 120 beats a minute
    menu.rules = [every(4), rule(cond('sceneStart'), add('level'))];
    const g = await open(p);
    await draw(g, 2.6); // beat 5.2
    expect(g.vars.get('hits')).toBe(1);
    g.runAction(act('restartScene'), {});
    await draw(g, 1.3); // beat 7.8
    expect([g.vars.get('level'), g.vars.get('hits')]).toEqual([3, 1]);
    await draw(g, 0.2);
    expect(g.vars.get('hits')).toBe(2);
  });

  it('a rule that starts the level again on the beat does it once', async () => {
    const { p, menu } = game(null);
    menu.rules = [rule(cond('beat', { every: 4 }), act('restartScene'), add('hits'))];
    const g = await open(p);
    await draw(g, 4.5); // beat 9
    expect(g.vars.get('hits')).toBe(2);
  });

  it('counts anew after a song change', async () => {
    const { p, menu } = game();
    menu.rules = [every(4)];
    const g = await open(p);
    await draw(g, (4.5 * 60) / songBpm(A));
    expect(g.vars.get('hits')).toBe(1);
    g.runAction(play(B), {});
    await draw(g, (3.8 * 60) / songBpm(B));
    expect(g.vars.get('hits')).toBe(1);
    await draw(g, (0.4 * 60) / songBpm(B));
    expect(g.vars.get('hits')).toBe(2);
  });

  it('fires once a picture at most, and twice a beat with the swing of the song', () => {
    const c = counting([every(1)]);
    for (const b of [0.5, 0.99, 1.01, 1.02, 4.3, 4.4, 5]) c.to(b);
    expect(c.fired).toEqual([1.01, 4.3, 5]);
    const h = counting([every(0.5)], { bpm: 120, swing: 0.66 });
    for (const b of [0.3, 0.5, 0.65, 0.7, 0.9, 1, 1.1]) h.to(b);
    expect(h.fired).toEqual([0.7, 1]);
  });

  it('starts from where the count is, and keeps its other conditions', () => {
    const c = counting([{ ...every(2), when: [cond('beat', { every: 2 }), cond('chance', { percent: 0 })] }, every(2)]);
    for (const b of [1, 2, 3, 4]) c.to(b);
    expect(c.fired).toEqual([2, 4]);
    const late = counting([]);
    late.music.beat = 3.9;
    late.engine.setRules([every(4)]); late.engine.start(); // a new scene just before the beat
    late.to(4.1); late.to(4.2);
    expect(late.fired).toEqual([4.1]);
    late.music.turn++; // another song, first looked at after its first four beats
    late.to(4.3);
    expect(late.fired).toEqual([4.1, 4.3]);
    expect(isEventCondition(cond('beat'))).toBe(true);
    expect(isEventCondition(cond('onBeat'))).toBe(false);
  });

  it('without a beat at all it is quiet', () => {
    const engine = new RuleEngine({ time: 0, find: () => null, matchActor: () => true, getVar: () => undefined, runActions: () => { throw new Error('fired'); }, log: () => undefined }, [every(1), rule([cond('tap'), cond('onBeat')])]);
    engine.start(); engine.update(); engine.event('tap', {});
  });
});

describe('Right on the beat', () => {
  const tap = (window?: string) => rule([cond('tap'), cond('onBeat', window ? { window } : {})], add('hits'));
  /** Whether a tap this many seconds off beat 8 counts. */
  const counts = (window: string | undefined, seconds: number, bpm: number) => {
    const c = counting([tap(window)], { bpm, swing: 0.5 });
    c.music.beat = 8 + (seconds * bpm) / 60;
    c.engine.event('tap', {});
    return c.fired.length === 1;
  };

  it('is a share of the beat, and in a slow song a time', () => {
    // 180 a minute: a beat is 0.333 s. 60 a minute: a beat is 1 s, and the seconds hold.
    for (const [window, share, most] of [['easy', 0.22, 0.13], ['normal', 0.15, 0.09], ['strict', 0.1, 0.06]] as const) {
      for (const [bpm, edge] of [[180, (share * 60) / 180], [60, most]] as const) for (const side of [1, -1]) {
        expect([window, bpm, side, counts(window, side * (edge - 0.002), bpm)]).toEqual([window, bpm, side, true]);
        expect([window, bpm, side, counts(window, side * (edge + 0.002), bpm)]).toEqual([window, bpm, side, false]);
      }
    }
    expect([counts(undefined, 0.085, 60), counts('odd', 0.095, 60)]).toEqual([true, false]); // Normal
  });

  it('each beat counts once for a rule', () => {
    const c = counting([tap(), tap()]);
    for (const b of [0.95, 1, 1.05, 1.1, 1.5, 1.9, 2.1]) { c.music.beat = b; c.engine.event('tap', {}); }
    expect(c.fired).toEqual([0.95, 0.95, 1.9, 1.9]);
    c.music.turn++; c.music.beat = 2; c.engine.event('tap', {}); // beat 2 of another song
    expect(c.fired).toHaveLength(6);
  });

  it('a beat is only used up when the whole rule holds', () => {
    let score = 0;
    const c = counting([]);
    const fired: number[] = [];
    const engine = new RuleEngine({ time: 0, music: c.music, find: () => null, matchActor: () => true, getVar: () => score, runActions: () => { fired.push(c.music.beat); }, log: () => undefined },
      [{ ...tap(), when: [cond('tap'), cond('onBeat'), cond('varCompare', { name: 'score', op: 'gte', value: 1 })] }]);
    engine.start();
    c.music.beat = 2.95; engine.event('tap', {});
    score = 1;
    c.music.beat = 3.05; engine.event('tap', {});
    expect(fired).toEqual([3.05]);
  });

  it.each(SONGS.map((s) => [s.id, s] as const))('%s: tapping at random passes Normal at most 35 %% of the time', (_, song) => {
    const c = counting([tap('normal')], { bpm: songBpm(song), swing: song.swing });
    const n = 4000;
    for (let i = 0; i < n; i++) { c.music.beat = i * 2 + ((i * 0.618034) % 1); c.engine.event('tap', {}); } // spread evenly over the beat
    expect(c.fired.length / n).toBeLessThan(0.35);
    expect(c.fired.length / n).toBeGreaterThan(0.1);
  });

  /** The points of a player who taps like this over 40 beats: one for each beat that a tap hits. */
  const points = (bpm: number, taps: number[]) => {
    const c = counting([tap()], { bpm, swing: 0.5 });
    let last: Press | undefined;
    for (const beat of taps) { c.music.beat = beat; last = pressAt(c.music, last); c.engine.event('tap', { pressed: last }); }
    return c.fired.length;
  };
  /** Taps every so many seconds for 40 beats, a little uneven as a hand is. */
  const every = (seconds: number, bpm: number, from = 1) => {
    const out: number[] = [];
    for (let t = 0, i = 0; (t * bpm) / 60 < 40; t += seconds * (1 + 0.12 * Math.sin(i++ * 2.4))) out.push(from + (t * bpm) / 60);
    return out;
  };

  it('fast tapping earns next to nothing, in every tempo of the songs', () => {
    for (const bpm of [75, 100, 124, 152]) for (const rate of [15, 10, 7]) expect([bpm, rate, points(bpm, every(1 / rate, bpm)) <= 10]).toEqual([bpm, rate, true]); // 33 to 40 without the rule
  });

  it('one tap a beat and two taps a beat earn every beat, and two thumbs at once are one press', () => {
    const hand = (i: number) => 0.06 * Math.sin(i * 2.4);
    expect(points(120, Array.from({ length: 40 }, (_, i) => i + 1 + hand(i)))).toBe(40);
    expect(points(152, Array.from({ length: 80 }, (_, i) => 1 + i / 2 + hand(i) / 2))).toBe(40);
    const both = pressAt({ beat: 8.03, turn: 1, bpm: 120 }, pressAt({ beat: 8, turn: 1, bpm: 120 }));
    expect(both).toEqual({ beat: 8.03, turn: 1, first: 8, wild: false });
  });

  it('many fingers one after another are no single press, and another song starts anew', () => {
    let last: Press | undefined;
    const wild: boolean[] = [];
    for (let i = 0; i < 6; i++) wild.push((last = pressAt({ beat: 8 + i * 0.08, turn: 1, bpm: 120 }, last)).wild); // 0.04 s apart
    expect(wild).toEqual([false, false, true, true, true, true]);
    expect(pressAt({ beat: 8.5, turn: 2, bpm: 120 }, last).wild).toBe(false);
  });

  it('judges the moment the finger came down, not when it was lifted', async () => {
    const { p, menu } = game(null);
    menu.rules = [tap('strict')];
    const g = await open(p);
    await draw(g, 1); // beat 2
    g.input.simulate('down', 1, 100, 300);
    await draw(g, 0.15); // beat 2.3
    g.input.simulate('up', 1, 100, 300);
    expect(g.vars.get('hits')).toBe(1);
    await draw(g, 0.1); // beat 2.5
    g.input.simulate('down', 1, 100, 300);
    await draw(g, 0.25); // beat 3
    g.input.simulate('up', 1, 100, 300);
    expect(g.vars.get('hits')).toBe(1);
  });
});

it('the rules say what they do', () => {
  const say = (when: Condition[], ...then: Action[]) => describeRule(rule(when, ...then));
  expect(say([cond('beat', { every: 4 })], play({ ...A, id: 'edge-of-the-night' }))).toBe('When every 4 beats → Change the music to Edge of the Night');
  expect(say([cond('beat', { every: 0.5 })], act('stopMusic', { seconds: 2 }))).toBe('When twice a beat → Stop the music');
  expect(say([cond('beat', { every: 1 })], act('playMusic', { song: '' }))).toBe('When every beat → Change the music');
  expect(say([cond('tap', { target: '*' }), cond('onBeat', { window: 'normal' })], add('score'))).toBe('When the player taps anywhere and it is right on the beat → score + 1');
  expect(say([cond('onBeat', { window: 'strict' })], act('pause'))).toBe('When it is right on the beat (strict) → Pause');
});

// ---------- Bounce to the beat ----------

describe('Bounce to the beat', () => {
  const hooks: GameHooks = { log: () => undefined, destroyActor: () => undefined, now: () => 0 };
  function pulse(settings: Record<string, string | number>, music?: BeatClock) {
    const entity = new pc.Entity('Drum');
    entity.setLocalScale(2, 1, 1);
    const me = new Actor({ obj: newObject('marker', 'Drum'), entity, collider: { offset: [0, 0, 0] } } as unknown as Built, hooks);
    const clock = music && { ...music };
    const g = new Proxy({}, { get: (_t, k) => (typeof k === 'symbol' && k.description === 'beat' ? clock : undefined) });
    const inst = BUILTINS.beatPulse.create(me, { ...builtinDefaults('beatPulse'), ...settings }, g as never);
    return { entity, clock: clock!, step: (dt = 1 / 60) => { inst.update!(dt); return entity.getLocalScale().x / 2; } };
  }
  const at = (d: ReturnType<typeof pulse>, beat: number) => { (d.clock as { beat: number }).beat = beat; return d.step(); };
  const clock = { beat: 0, turn: 1, bpm: 120, swing: 0.5 };

  it('is largest right on the beat and settles in between', () => {
    const d = pulse({ amount: 0.5 }, clock);
    expect(at(d, 3)).toBeCloseTo(1.5, 6);
    expect(at(d, 3.3)).toBeCloseTo(1.125, 6);
    expect(at(d, 3.7)).toBeCloseTo(1, 6);
    expect(at(d, 3.95)).toBeCloseTo(1.25, 6);
    expect(d.entity.getLocalScale().y).toBeCloseTo(1.25, 6);
  });

  it.each([['Twice a beat', [1, 1.5, 2]], ['Every beat', [1, 2, 3]], ['Every 2 beats', [2, 4, 6]], ['Every 4 beats', [4, 8, 12]], ['every 16 beats', [16, 32, 48]]])('%s', (every, beats) => {
    const d = pulse({ amount: 0.5, every }, clock);
    const tops: number[] = [];
    for (let b = 1; b <= 48 && tops.length < 3; b += 0.25) if (at(d, b) > 1.4999) tops.push(b);
    expect(tops).toEqual(beats);
  });

  it('shares the size with other behaviours', () => {
    const d = pulse({ amount: 0.5 }, clock);
    at(d, 1);
    const s = d.entity.getLocalScale();
    d.entity.setLocalScale(s.x * 3, s.y * 3, s.z * 3);
    expect(at(d, 1.8)).toBeCloseTo(3, 6);
  });

  it('keeps 120 beats a minute where there is no music, and follows it beside an object called music', async () => {
    const d = pulse({ amount: 0.5 });
    for (let i = 0; i < 59; i++) d.step(1 / 60);
    expect(d.step(1 / 60)).toBeGreaterThan(1.45);
    const { p, menu } = game();
    menu.objects = [newObject('marker', 'music'), { ...newObject('marker', 'Drum'), behaviours: [newBehaviour('builtin', 'beatPulse', 'Bounce to the beat', { amount: 0.5, every: 'Every beat' })] }];
    const g = await open(p);
    const tops: number[] = [];
    await draw(g, 4, { each: () => { if (g.find('Drum')!.scale[0] > 1.4) tops.push(g.music.beat); } });
    expect(tops.length).toBeGreaterThan(6);
    expect(tops.every((b) => Math.abs(b - Math.round(b)) < 0.1)).toBe(true);
  });
});

// ---------- the player by itself ----------

it('a file that arrives after the game is gone wakes nothing', async () => {
  let come = () => { /* set below */ };
  answer = (url) => new Promise((ok) => { come = () => ok(new Response(url)); });
  const audio = new AudioEngine();
  const m = new Music(audio, game().p, { studio: true } as MusicOptions);
  m.begin('play');
  for (let i = 0; i < 5; i++) m.tick(1 / 60, false);
  expect(asked).toEqual(paths(A));
  m.destroy(); audio.close();
  come();
  await flush(); await flush();
  expect(decoded).toEqual([]);
  expect(contexts).toHaveLength(1);
});
