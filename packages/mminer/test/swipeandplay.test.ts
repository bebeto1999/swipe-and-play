/**
 * Swipe & Play target: the feed build's files obey the game origin's CSP (no inline code or styles,
 * scripts compiled ahead of time), the feed controller follows the SDK's life cycle (held until a
 * mode, pause/resume and sound from the feed, score on change, one over per run, previews that loop),
 * the input rule (a vertical swipe is the feed's) and the preview's stand-in player.
 */
import { describe, expect, it, vi, beforeAll } from 'vitest';
import { strFromU8, unzipSync } from 'fflate';
import { newProject } from '../src/core/defaults';
import type { Project, Script } from '../src/core/schema';
import { assembleSapFiles, packSap, sapChecks, assetPath, endsRuns, sapId, sharedRuntimeName } from '../src/export/swipeandplay';
import { usedAssetIds } from '../src/export/assets';
import { opensPauseScreen } from '../src/runtime/overlays';
import { compileScript, type ScriptFactory } from '../src/runtime/scripts';
import { FeedController, feedStarts, isResultsScreen, scoreVarOf, PREVIEW_LOOP_DELAY_MS, type FeedGame, type SapLike } from '../src/runtime/feed';
import { InputManager } from '../src/runtime/input';
import { Autoplayer, AUTOPLAY_FINGER } from '../src/runtime/autoplay';
import { EXAMPLES } from '../src/examples';

const SCRIPT_SRC = `behaviour("Spinner", {
  settings: { speed: 2 },
  update(me, game, dt) { me.rotateLocal(0, this.speed * dt, 0); },
});`;

function sampleProject(): Project {
  const p = newProject('Feed Test', '3d');
  const s: Script = { id: 's_spin', name: 'Spinner', from: 'ai', lang: 'js', source: SCRIPT_SRC } as Script;
  p.scripts.push(s);
  p.variables.push({ name: 'score', value: 0 } as Project['variables'][number]);
  return p;
}

describe('Swipe & Play build files', () => {
  const p = sampleProject();
  const files = assembleSapFiles(p, { runtime: 'window.mminer={};', sdk: 'window.SAP={};', assets: {} });
  const text = (path: string) => strFromU8(files[path]);

  it('has the entry page, the stylesheet, the game data, the engine, the SDK and the listing', () => {
    for (const f of ['index.html', 'game.css', 'game.js', 'runtime.js', 'sap-sdk.js', 'swipeandplay.json']) expect(files[f], f).toBeDefined();
  });

  it('index.html has no inline script, no style element and no style attribute', () => {
    const html = text('index.html');
    const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
    expect(scripts.map((m) => /\bsrc="([^"]+)"/.exec(m[1])?.[1])).toEqual(['sap-sdk.js', 'game.js', 'runtime.js']);
    for (const m of scripts) expect(m[2].trim()).toBe('');
    expect(html).not.toMatch(/<style\b/i);
    expect(html).not.toMatch(/\sstyle=/i);
    expect(html).toContain('<link rel="stylesheet" href="game.css">');
    expect(html).not.toMatch(/https?:\/\//);
  });

  it('game.js carries the project and the scripts as real functions that compile without new Function', () => {
    const js = text('game.js');
    const win: Record<string, unknown> = {};
    new Function('window', js)(win);
    expect((win.__MMINER_PROJECT__ as Project).name).toBe('Feed Test');
    expect(win.__MMINER_OPTIONS__).toMatchObject({ target: 'swipeandplay', cssFile: true, splash: false });
    const factories = win.__MMINER_SCRIPTS__ as Record<string, ScriptFactory>;
    expect(typeof factories.s_spin).toBe('function');
    // With the factory, compileScript never reaches new Function.
    const spy = vi.spyOn(globalThis, 'Function');
    const compiled = compileScript(p.scripts[0], {}, factories.s_spin);
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
    expect(compiled.error).toBeUndefined();
    expect(compiled.behaviours.map((b) => b.name)).toEqual(['Spinner']);
    expect(compiled.behaviours[0].def.settings).toEqual({ speed: 2 });
  });

  it('AI scripts keep the browser shadowed and the policy check when compiled ahead of time', () => {
    const js = text('game.js');
    expect(js).toMatch(/"s_spin": function \(behaviour, Math, console, window, self, globalThis, document, fetch/);
    const q = sampleProject();
    q.scripts[0] = { ...q.scripts[0], source: 'behaviour("Peek", { start() { this.d = document.title; } });' };
    const win: Record<string, unknown> = {};
    new Function('window', strFromU8(assembleSapFiles(q, { runtime: '', sdk: '', assets: {} })['game.js']))(win);
    const c = compileScript(q.scripts[0], {}, (win.__MMINER_SCRIPTS__ as Record<string, ScriptFactory>).s_spin);
    expect(c.behaviours).toEqual([]);
    expect(c.error).toMatch(/AI scripts may not/);
  });

  it('assets become files under assets/, and game.js points at them', () => {
    const q = sampleProject();
    q.assets.push({ id: 'a_tex', name: 'Wood', kind: 'image', source: 'import', mime: 'image/png', bytes: 3, blobKey: 'k', meta: {}, createdAt: 0 });
    q.scenes[0].objects[0].render = { ...(q.scenes[0].objects[0].render ?? {}), material: { texture: 'a_tex' } } as never;
    const f = assembleSapFiles(q, { runtime: '', sdk: '', assets: { a_tex: new Uint8Array([1, 2, 3]) } });
    expect(assetPath(q.assets[0])).toBe('assets/a_tex.png');
    expect([...f['assets/a_tex.png']]).toEqual([1, 2, 3]);
    expect(strFromU8(f['game.js'])).toContain('"a_tex":"assets/a_tex.png"');
  });

  it('zips with index.html at the top and reports every file', () => {
    const built = packSap(p, { runtime: 'x', sdk: 'y', assets: {} });
    const unz = unzipSync(built.zip);
    expect(Object.keys(unz)).toContain('index.html');
    expect(built.files.map((f) => f.path)).toContain('game.js');
    expect(built.filename).toBe('feed-test-swipeandplay.zip');
  });

  it('the listing says the run length, the moods and handle mode', () => {
    const q = sampleProject();
    q.settings.feed = { length: 'medium', moods: ['chill', 'aim'], verticalInput: true };
    const l = JSON.parse(strFromU8(assembleSapFiles(q, { runtime: '', sdk: '', assets: {} })['swipeandplay.json']));
    expect(l).toMatchObject({ title: 'Feed Test', length: 'medium', moods: ['chill', 'aim'], needsVerticalInput: true, sdk: '1.1.0' });
  });
});

describe('Swipe & Play checks', () => {
  it('refuses Draco models, scripts that load from the web, broken scripts and builds over 15 MB', () => {
    const p = sampleProject();
    p.assets.push({ id: 'a_m', name: 'Ship', kind: 'model', source: 'import', bytes: 10, blobKey: 'k', meta: { draco: true }, createdAt: 0 });
    p.scenes[0].objects[0].render = { ...(p.scenes[0].objects[0].render ?? {}), asset: 'a_m' } as never;
    p.scripts.push({ id: 's_dev', name: 'Lib user', from: 'developer', lang: 'js', source: 'import confetti from "https://cdn.example/confetti.js";\nbehaviour("x", {});' } as Script);
    p.scripts.push({ id: 's_bad', name: 'Broken', from: 'ai', lang: 'js', source: 'behaviour("y", { start( { } });' } as Script);
    const errors = sapChecks(p, 16 * 1024 * 1024).filter((c) => c.level === 'error').map((c) => c.text);
    expect(errors.some((t) => /Draco/.test(t))).toBe(true);
    expect(errors.some((t) => /cdn\.example/.test(t))).toBe(true);
    expect(errors.some((t) => /Broken/.test(t))).toBe(true);
    expect(errors.some((t) => /15 MB/.test(t))).toBe(true);
  });

  it('a clean game has no errors; a missing demo is a warning; drag mode is a normal choice, not a warning (2026-12-22)', () => {
    const p = sampleProject();
    expect(sapChecks(p).filter((c) => c.level === 'error')).toEqual([]);
    expect(sapChecks(p).filter((c) => c.level === 'ok').map((c) => c.text).join(' ')).toMatch(/a swipe up or down moves to the next game/);
    p.settings.feed = { verticalInput: true };
    const warns = sapChecks(p).filter((c) => c.level === 'warn').map((c) => c.text).join(' ');
    expect(warns).toMatch(/stand-in taps/);
    expect(warns).not.toMatch(/drag|handle/i);
    expect(sapChecks(p).filter((c) => c.level === 'ok').map((c) => c.text).join(' ')).toMatch(/Drag mode: the feed holds still/);
  });
});

// ---------- the feed controller ----------

class FakeSap implements SapLike {
  sound = true;
  calls: Array<[string, ...unknown[]]> = [];
  h: Record<string, (...a: never[]) => void> = {};
  ready(o?: unknown) { this.calls.push(['ready', o]); }
  onMode(fn: (m: 'preview' | 'play', i: { restart: boolean }) => void) { this.h.mode = fn as never; }
  onPause(fn: () => void) { this.h.pause = fn; }
  onResume(fn: () => void) { this.h.resume = fn; }
  onSound(fn: (on: boolean) => void) { this.h.sound = fn as never; }
  score(n: number) { this.calls.push(['score', n]); }
  over(n: number) { this.calls.push(['over', n]); }
  event(name: string, data?: unknown) { this.calls.push(['event', name, data]); }
  firstFrame() { this.calls.push(['firstFrame']); }
  safeArea() { return { top: 64, right: 0, bottom: 0, left: 0 }; }
  of(kind: string) { return this.calls.filter((c) => c[0] === kind); }
}

function fakeFeedGame(project: Project) {
  const vars = new Map<string, unknown>([['score', 0]]);
  const log: string[] = [];
  const g: FeedGame & { held: boolean; muted: boolean; autoplay: boolean; vars: Map<string, unknown>; log: string[]; insets: unknown } = {
    project, held: false, muted: false, autoplay: false, vars, log, insets: null,
    setHeld(on) { this.held = on; },
    setMuted(on) { this.muted = on; },
    async startFresh(start) { log.push(`start ${start.scene} ${JSON.stringify(start.set ?? {})}`); vars.set('score', 0); },
    getVar: (n) => vars.get(n),
    afterFrame: (fn) => fn(),
    setInsets(i) { this.insets = i; },
    setAutoplay(on) { this.autoplay = on; },
  };
  return g;
}

function feedProject(): Project {
  const p = sampleProject();
  p.scenes.push({ ...p.scenes[0], id: 'sc_play', name: 'Play' }, { ...p.scenes[0], id: 'sc_menu', name: 'Menu' });
  p.settings.feed = { play: { scene: 'Play', set: { level: 1 } }, preview: { scene: 'Menu', set: { demo: true } } };
  return p;
}

describe('FeedController', () => {
  it('says ready (manual first frame, no vertical input) and stays held until the feed sends a mode', () => {
    const sap = new FakeSap(); const g = fakeFeedGame(feedProject());
    new FeedController(g, sap).attach();
    expect(sap.of('ready')[0][1]).toEqual({ needsVerticalInput: false, firstFrame: 'manual' });
    expect(g.held).toBe(true);
    expect(g.muted).toBe(true);
  });

  it('play starts a fresh run at the play scene, with sound, the safe area and the first frame', async () => {
    const sap = new FakeSap(); const g = fakeFeedGame(feedProject());
    const c = new FeedController(g, sap); c.attach();
    await c.start('play');
    expect(g.log).toEqual(['start Play {"level":1}']);
    expect(g.held).toBe(false);
    expect(g.muted).toBe(false);
    expect(g.autoplay).toBe(false);
    expect(g.insets).toEqual({ top: 64, right: 0, bottom: 0, left: 0 });
    expect(sap.of('firstFrame')).toHaveLength(1);
  });

  it('reports the score only when it changes, levels as events, and one over at the end', async () => {
    const sap = new FakeSap(); const g = fakeFeedGame(feedProject());
    const c = new FeedController(g, sap); c.attach();
    await c.start('play');
    c.tick(); c.tick();
    g.vars.set('score', 5); c.tick(); c.tick();
    g.vars.set('score', 9); c.tick();
    c.level(1);
    c.over(); c.over();
    g.vars.set('score', 12); c.tick();
    expect(sap.of('score').map((x) => x[1])).toEqual([0, 5, 9]);
    expect(sap.of('event')).toEqual([['event', 'level', { n: 1, score: 9 }]]);
    expect(sap.of('over')).toEqual([['over', 9]]);
  });

  it('a preview is silent, never scores or ends: an over starts the demo again', async () => {
    vi.useFakeTimers();
    const sap = new FakeSap(); const g = fakeFeedGame(feedProject());
    const c = new FeedController(g, sap); c.attach();
    await c.start('preview');
    expect(g.log).toEqual(['start Menu {"demo":true}']);
    expect(g.muted).toBe(true);
    g.vars.set('score', 3); c.tick();
    c.over();
    expect(sap.of('score')).toEqual([]);
    expect(sap.of('over')).toEqual([]);
    await vi.advanceTimersByTimeAsync(PREVIEW_LOOP_DELAY_MS + 10);
    expect(g.log).toEqual(['start Menu {"demo":true}', 'start Menu {"demo":true}']);
    vi.useRealTimers();
  });

  it('pause and resume come from the feed; the sound setting mutes a run', async () => {
    const sap = new FakeSap(); const g = fakeFeedGame(feedProject());
    const c = new FeedController(g, sap); c.attach();
    await c.start('play');
    sap.h.pause(); expect(g.held).toBe(true);
    sap.h.resume(); expect(g.held).toBe(false);
    (sap.h.sound as (on: boolean) => void)(false); expect(g.muted).toBe(true);
    (sap.h.sound as (on: boolean) => void)(true); expect(g.muted).toBe(false);
  });

  it('a restart (the same mode again) is a fresh run with its own over', async () => {
    const sap = new FakeSap(); const g = fakeFeedGame(feedProject());
    const c = new FeedController(g, sap); c.attach();
    await c.start('play'); g.vars.set('score', 4); c.tick(); c.over();
    await c.start('play'); g.vars.set('score', 2); c.tick(); c.over();
    expect(sap.of('over').map((x) => x[1])).toEqual([4, 2]);
  });

  it('defaults: play at the start scene, a preview of the play scene with stand-in taps, the "score" variable', async () => {
    const p = sampleProject();
    expect(feedStarts(p)).toEqual({ play: { scene: p.start }, preview: { scene: p.start, set: undefined, autoplay: true } });
    expect(scoreVarOf(p)).toBe('score');
    const sap = new FakeSap(); const g = fakeFeedGame(p);
    const c = new FeedController(g, sap); c.attach();
    await c.start('preview');
    expect(g.autoplay).toBe(true);
  });
});

describe('Feed results, levels and the listing', () => {
  it('addUp: each level\'s score carries into the run total, without a spike while the next level loads', async () => {
    const p = feedProject();
    p.settings.feed!.results = { screens: ['Results'], next: 'canNext', addUp: true };
    const sap = new FakeSap(); const g = fakeFeedGame(p);
    const c = new FeedController(g, sap); c.attach();
    await c.start('play');
    g.vars.set('score', 5); c.tick();
    c.level(1);
    c.tick();                                  // the old level is still on screen: the total holds
    g.vars.set('score', 0); c.nextLevel();     // level 2 starts from 0
    g.vars.set('score', 3); c.tick();
    c.over();
    expect(sap.of('event')).toEqual([['event', 'level', { n: 1, score: 5 }]]);
    expect(sap.of('score').map((x) => x[1])).toEqual([5, 8]);
    expect(sap.of('over')).toEqual([['over', 8]]);
  });

  it('results screens are matched by name or id; pause-menu buttons are found by the screen they open', () => {
    const p = feedProject();
    const results = { id: 'scr_res', name: 'Results', kind: 'overlay', elements: [], pausesGame: false } as unknown as Project['screens'][number];
    const pause = { id: 'scr_pause', name: 'Pause', kind: 'overlay', elements: [], pausesGame: true } as unknown as Project['screens'][number];
    p.screens.push(results, pause);
    p.settings.feed!.results = { screens: ['Results'] };
    expect(isResultsScreen(p, 'Results')).toBe(true);
    expect(isResultsScreen(p, 'scr_res')).toBe(true);
    expect(isResultsScreen(p, 'Pause')).toBe(false);
    const btn = (screen: string) => ({ id: 'b', type: 'button', anchor: 'top', actions: [{ type: 'showScreen', params: { screen } }] }) as unknown as Project['screens'][number]['elements'][number];
    expect(opensPauseScreen(btn('Pause'), p)).toBe(true);
    expect(opensPauseScreen(btn('Results'), p)).toBe(false);
  });

  it('warns when a run never ends in the feed, and when Play starts in a scene that is not there', () => {
    const p = feedProject();
    expect(sapChecks(p).some((c) => c.level === 'warn' && /never ends/.test(c.text))).toBe(true);
    p.settings.feed!.results = { screens: ['Results'] };
    expect(sapChecks(p).some((c) => /never ends/.test(c.text))).toBe(false);
    expect(sapChecks(p).some((c) => /results screen "Results"/.test(c.text))).toBe(true);
    const q = feedProject(); q.settings.feed!.play = { scene: 'Nowhere' };
    expect(sapChecks(q).some((c) => c.level === 'error' && /Nowhere/.test(c.text))).toBe(true);
    const r = feedProject(); r.scripts[0].source += '\n// game.feed.over(game.get("score"));';
    expect(endsRuns(r)).toBe(true);
  });

  it('the listing has the folder id, category and palette; a shared runtime leaves runtime.js out', () => {
    const p = feedProject();
    p.settings.feed!.category = 'physics';
    p.settings.feed!.palette = ['#000000', '#111111', '#222222', '#333333', '#444444', '#555555'];
    const name = sharedRuntimeName('ABCDEF0123456789');
    expect(name).toBe('mminer-runtime-abcdef01.js');
    const files = assembleSapFiles(p, { runtime: 'x', sdk: 'y', assets: {}, runtimeUrl: `/assets/${name}` });
    expect(files['runtime.js']).toBeUndefined();
    expect(strFromU8(files['index.html'])).toContain(`<script src="/assets/${name}"></script>`);
    const listing = JSON.parse(strFromU8(files['swipeandplay.json']));
    expect(listing).toMatchObject({ id: 'feed-test', category: 'physics', runtime: `/assets/${name}` });
    expect(listing.palette).toHaveLength(6);
    expect(sapId({ ...p, example: undefined, name: '3 In A Row!' } as Project)).toBe('game-3-in-a-row');
  });
});

// ---------- the input rule and the stand-in player ----------

function fakeCanvas() {
  const handlers: Record<string, (e: unknown) => void> = {};
  return {
    style: {} as Record<string, string>,
    handlers,
    addEventListener: (t: string, fn: (e: unknown) => void) => { handlers[t] = fn; },
    removeEventListener: () => undefined,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 390, height: 844 }),
    setPointerCapture: vi.fn(),
  };
}

beforeAll(() => {
  const g = globalThis as unknown as { window?: unknown };
  if (!g.window) g.window = { addEventListener: () => undefined, removeEventListener: () => undefined };
});

function touch(c: ReturnType<typeof fakeCanvas>, type: string, x: number, y: number) {
  c.handlers[type]({ pointerId: 1, pointerType: 'touch', clientX: x, clientY: y });
}

describe('Input in a feed', () => {
  it('lets the browser pan vertically and never captures a touch', () => {
    const c = fakeCanvas();
    new InputManager(c as unknown as HTMLElement, { feedScroll: true });
    expect(c.style.touchAction).toBe('pan-y pinch-zoom');
    touch(c, 'pointerdown', 100, 400);
    expect(c.setPointerCapture).not.toHaveBeenCalled();
    const plain = fakeCanvas();
    new InputManager(plain as unknown as HTMLElement);
    expect(plain.style.touchAction).toBe('none');
  });

  it('a touch that sets off vertically is the feed\'s: no drag, no tap, no swipe', () => {
    const c = fakeCanvas();
    const inp = new InputManager(c as unknown as HTMLElement, { feedScroll: true });
    const seen: string[] = [];
    for (const t of ['drag', 'dragstart', 'tap', 'swipe'] as const) inp.on(t as 'tap', () => seen.push(t));
    touch(c, 'pointerdown', 200, 500);
    touch(c, 'pointermove', 202, 470);
    touch(c, 'pointermove', 203, 300);
    touch(c, 'pointerup', 203, 250);
    expect(seen).toEqual([]);
  });

  it('in a preview real touches do nothing, while the stand-in player\'s fingers still play', () => {
    const c = fakeCanvas();
    const inp = new InputManager(c as unknown as HTMLElement, { feedScroll: true });
    const taps: number[] = [];
    inp.on('tap', (e) => taps.push(e.x));
    inp.realInput = false;
    touch(c, 'pointerdown', 120, 400); touch(c, 'pointerup', 120, 400);
    expect(taps).toEqual([]);
    inp.simulate('down', 99, 150, 400); inp.simulate('up', 99, 150, 400);
    expect(taps).toEqual([150]);
    inp.realInput = true;
    touch(c, 'pointerdown', 180, 400); touch(c, 'pointerup', 180, 400);
    expect(taps).toEqual([150, 180]);
  });

  it('a sideways drag and a tap still reach the game', () => {
    const c = fakeCanvas();
    const inp = new InputManager(c as unknown as HTMLElement, { feedScroll: true });
    const seen: string[] = [];
    for (const t of ['dragstart', 'tap', 'swipe'] as const) inp.on(t as 'tap', () => seen.push(t));
    touch(c, 'pointerdown', 100, 500);
    touch(c, 'pointermove', 140, 505);
    touch(c, 'pointermove', 260, 510);
    touch(c, 'pointerup', 260, 510);
    touch(c, 'pointerdown', 50, 50);
    touch(c, 'pointerup', 51, 51);
    expect(seen).toEqual(['dragstart', 'swipe', 'tap']);
  });
});

describe('The preview stand-in player', () => {
  it('taps and drags sideways only, through the real input path', () => {
    const moves: Array<[string, number, number, number]> = [];
    const ap = new Autoplayer({ simulate: (k, id, x, y) => moves.push([k, id, x, y]), size: () => ({ width: 390, height: 844 }) });
    for (let i = 0; i < 60 * 20; i++) ap.step(1 / 60);
    const downs = moves.filter((m) => m[0] === 'down');
    expect(downs.length).toBeGreaterThan(15);
    expect(moves.every((m) => m[1] === AUTOPLAY_FINGER)).toBe(true);
    // Every gesture stays on its own row: never a vertical movement.
    let y = 0;
    for (const m of moves) { if (m[0] === 'down') y = m[3]; else expect(m[3]).toBe(y); }
    expect(moves.some((m) => m[0] === 'move')).toBe(true);
  });
});

describe('Examples in a feed build', () => {
  it('every example builds files that pass the static checks (no errors)', () => {
    const errs: string[] = [];
    for (const e of EXAMPLES) {
      const p = e.make();
      for (const c of sapChecks(p)) if (c.level === 'error') errs.push(`${e.id}: ${c.text}`);
      const html = strFromU8(assembleSapFiles(p, { runtime: '', sdk: '', assets: {} })['index.html']);
      if (/<script>/.test(html)) errs.push(`${e.id}: inline script`);
    }
    expect(errs).toEqual([]);
  }, 120_000);

  it('ships the art of every animation clip, not only a sprite\'s first strip', () => {
    const missing: string[] = [];
    for (const e of EXAMPLES) {
      const p = e.make();
      const used = usedAssetIds(p);
      for (const s of p.scenes) for (const o of s.objects) for (const c of o.sprite?.clips ?? []) {
        if (c.asset && !used.has(c.asset)) missing.push(`${e.id}: ${o.name} · ${c.name}`);
      }
    }
    expect(missing).toEqual([]);
  }, 120_000);
});

describe('Hold games in a feed', () => {
  it('a resting thumb that drifts a few pixels keeps holding; a clear vertical swipe is the feed\'s', () => {
    const c = fakeCanvas();
    const inp = new InputManager(c as unknown as HTMLElement, { feedScroll: true });
    const ups: Array<boolean | undefined> = [];
    inp.on('up', (e) => ups.push(e.cancelled));
    touch(c, 'pointerdown', 200, 500);
    touch(c, 'pointermove', 201, 492);   // 8 px of drift
    expect(ups).toEqual([]);
    touch(c, 'pointermove', 201, 470);   // now clearly a swipe
    expect(ups).toEqual([true]);
  });
});
