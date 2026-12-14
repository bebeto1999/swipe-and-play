/**
 * The ending that works everywhere with no code (the owner, 2026-12-14: "One of the games that I made using
 * the AI had no end"; "make sure the AI end game will not conflict if someone is making a game to export for
 * other platforms or just as HTML"): `settings.feed.results.scenes`, the scenes a round ends on.
 *
 *   in a feed       going to a results scene ends the round as a results screen does: one `over` with the
 *                   score in play, the demo starts again in a preview, the next/level chain, once per round;
 *   outside a feed  nothing changes: the scene loads and the game shows its own results and Play again;
 *   both at once    a script's game.feed.over() or the End the run action beside it still gives one `over`.
 *
 * The Game here is the real one (its goToScene, its rule actions, its FeedController), headless: only the
 * heavy half of loadScene (PlayCanvas, the screens) is stood in for. The real loadScene, in a real browser,
 * on both export targets, is apps/studio/test/ending-targets.test.ts.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Action, Project, Rule, Scene } from '../src/core/schema';
import { newProject, newScene, newScreen, newScript, newVariable } from '../src/core/defaults';
import { Game } from '../src/runtime/game';
import { FeedController, FEED_NEXT_LEVEL_DELAY, PREVIEW_LOOP_DELAY_MS, isResultsScene, resultsScenes, type FeedGame, type SapLike } from '../src/runtime/feed';
import { endingScenes, endsRuns, noEndingText, reachesScene, sapChecks } from '../src/export/swipeandplay';
import { readiness } from '../src/export/readiness';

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
  safeArea() { return { top: 0, right: 0, bottom: 0, left: 0 }; }
  of(kind: string) { return this.calls.filter((c) => c[0] === kind); }
}

const rule = (name: string, then: Action[]): Rule => ({ id: `r_${name}`, name, when: [{ type: 'varCompare', params: { name: 'lives', op: 'lte', value: 0 } }], then, on: true } as unknown as Rule);
const goTo = (scene: string): Action => ({ type: 'goToScene', params: { scene } });

/** A game shaped like the AI's: Menu, Play and Results scenes; Play goes to Results when the lives run out. */
function aiStyle(opts: { wired?: boolean } = {}): { p: Project; menu: Scene; play: Scene; results: Scene } {
  const p = newProject('Ending test', '2d');
  const menu = newScene('Menu', '2d'), play = newScene('Play', '2d'), results = newScene('Results', '2d');
  p.scenes = [menu, play, results];
  p.start = menu.id;
  p.variables = [newVariable('score', 0), newVariable('lives', 3), newVariable('best', 0, true)];
  play.rules = [rule('Game over', [goTo('Results')])];
  if (opts.wired !== false) p.settings.feed = { results: { scenes: [results.id] } };
  return { p, menu, play, results };
}

type Inner = { vars: Map<string, unknown>; sceneId: string; pendingScene: string | null; paused: boolean; feedRoundDone: boolean; waits: Array<{ at: number; fn: () => void }>; time: number; loadScene: (id: string) => Promise<void> };
/** The real Game, headless, with the PlayCanvas half of loadScene stood in for (the per-scene state it resets is kept). */
function game(p: Project) {
  const g = new Game({} as HTMLElement, p, { headless: true });
  const inner = g as unknown as Inner;
  const loads: string[] = [];
  for (const v of p.variables) inner.vars.set(v.name, v.value);
  inner.loadScene = async (id: string) => {
    const s = p.scenes.find((x) => x.id === id || x.name === id)!;
    loads.push(s.name);
    inner.sceneId = s.id; inner.waits = []; inner.paused = false; inner.feedRoundDone = false;
    g.feed?.nextLevel();
  };
  /** What tick() does with a pending scene, and with the waits that came due. */
  const settle = async (seconds = 0) => {
    inner.time += seconds;
    for (const w of [...inner.waits]) if (w.at <= inner.time) { inner.waits.splice(inner.waits.indexOf(w), 1); w.fn(); }
    if (inner.pendingScene) { const id = inner.pendingScene; inner.pendingScene = null; await inner.loadScene(id); }
  };
  return { g, inner, loads, settle, act: (a: Action) => g.runActions([a], {}) };
}

async function inFeed(p: Project, mode: 'play' | 'preview') {
  const x = game(p);
  const sap = new FakeSap();
  const feed = x.g.attachFeed(sap);
  await feed.start(mode);
  return { ...x, sap, feed };
}

afterEach(() => { vi.useRealTimers(); });

describe('results scenes in the feed settings', () => {
  it('are matched by name or id, and only when the game has them', () => {
    const { p, results } = aiStyle();
    expect(isResultsScene(p, 'Results')).toBe(true);
    expect(isResultsScene(p, results.id)).toBe(true);
    expect(isResultsScene(p, 'Play')).toBe(false);
    expect(resultsScenes(p).map((s) => s.name)).toEqual(['Results']);
    p.settings.feed = { results: { scenes: ['Results', 'Gone'] } };
    expect(isResultsScene(p, results.id)).toBe(true);
    expect(isResultsScene(p, 'Gone')).toBe(false);
    expect(resultsScenes(p).map((s) => s.name)).toEqual(['Results']);
    p.settings.feed = {};
    expect(isResultsScene(p, 'Results')).toBe(false);
    expect(resultsScenes(p)).toEqual([]);
  });
});

describe('the Swipe & Play feed: going to a results scene ends the run', () => {
  it('in play, one over with the score; the scene does not load and the game stands still behind the end card', async () => {
    const { g, inner, sap, loads, act, settle } = await inFeed(aiStyle().p, 'play');
    expect(loads).toEqual(['Menu']);                 // a run starts where Play starts (the default: the start scene)
    g.goToScene('Play'); await settle();
    inner.vars.set('score', 7); g.feed!.tick();
    act(goTo('Results'));                            // the rule's action, through the real action path
    expect(sap.of('over')).toEqual([['over', 7]]);
    expect(inner.pendingScene).toBeNull();
    await settle();
    expect(loads).toEqual(['Menu', 'Play']);         // Results never loaded
    expect(inner.paused).toBe(true);
    // The rule fires again, a button is tapped again: still one over.
    act(goTo('Results')); g.goToScene('Results'); g.api.goToScene('Results');
    expect(sap.of('over')).toHaveLength(1);
  });

  it('a new start from the feed is a fresh run with its own over', async () => {
    const { g, inner, sap, feed, settle } = await inFeed(aiStyle().p, 'play');
    g.goToScene('Play'); await settle();
    inner.vars.set('score', 4); g.goToScene('Results');
    await feed.start('play');
    expect(inner.paused).toBe(false);
    g.goToScene('Play'); await settle();
    inner.vars.set('score', 9); g.goToScene('Results');
    expect(sap.of('over').map((c) => c[1])).toEqual([4, 9]);
  });

  it('in a preview nothing is reported: the demo starts again', async () => {
    vi.useFakeTimers();
    const { g, sap, loads, settle } = await inFeed(aiStyle().p, 'preview');
    g.goToScene('Play'); await settle();
    g.goToScene('Results');
    expect(sap.of('over')).toEqual([]);
    expect(sap.of('score')).toEqual([]);
    await vi.advanceTimersByTimeAsync(PREVIEW_LOOP_DELAY_MS + 10);
    expect(loads).toEqual(['Menu', 'Play', 'Menu']);  // looped, and Results never loaded
    // The second time round ends the same way.
    g.goToScene('Play'); await settle();
    g.goToScene('Results');
    await vi.advanceTimersByTimeAsync(PREVIEW_LOOP_DELAY_MS + 10);
    expect(loads).toEqual(['Menu', 'Play', 'Menu', 'Play', 'Menu']);
    expect(sap.of('over')).toEqual([]);
  });

  it('a script that also calls game.feed.over(), before or after, still gives exactly one over', async () => {
    // The script ends the run first, with its own score; the results scene comes after.
    const a = await inFeed(aiStyle().p, 'play');
    a.g.goToScene('Play'); await a.settle();
    a.inner.vars.set('score', 5);
    a.g.api.feed.over(12);
    a.g.api.goToScene('Results');
    a.g.api.feed.over(99);
    expect(a.sap.of('over')).toEqual([['over', 12]]);
    expect(a.inner.pendingScene).toBeNull();
    // The other way round: the scene first, the script's call after.
    const b = await inFeed(aiStyle().p, 'play');
    b.g.goToScene('Play'); await b.settle();
    b.inner.vars.set('score', 5);
    b.g.api.goToScene('Results');
    b.g.api.feed.over(99);
    expect(b.sap.of('over')).toEqual([['over', 5]]);
  });

  it('the End the run action beside it gives one over too', async () => {
    const { g, inner, sap, act, settle } = await inFeed(aiStyle().p, 'play');
    g.goToScene('Play'); await settle();
    inner.vars.set('score', 3);
    act({ type: 'endRun', params: {} }); act(goTo('Results')); act({ type: 'endRun', params: {} });
    expect(sap.of('over')).toEqual([['over', 3]]);
  });

  it('FeedController.over is safe to call twice in a round, in play and in a preview', async () => {
    vi.useFakeTimers();
    const p = aiStyle().p;
    const starts: string[] = [];
    const fake: FeedGame = { project: p, setHeld() {}, setMuted() {}, async startFresh(s) { starts.push(s.scene); }, getVar: () => 6, afterFrame: (fn) => fn(), setInsets() {}, setAutoplay() {} };
    const sap = new FakeSap();
    const c = new FeedController(fake, sap);
    c.attach();
    await c.start('play');
    expect(c.runEnded).toBe(false);
    c.over(); c.over(); c.over(40);
    expect(c.runEnded).toBe(true);
    expect(sap.of('over')).toEqual([['over', 6]]);
    await c.start('preview');
    c.over(); c.over();
    await vi.advanceTimersByTimeAsync(PREVIEW_LOOP_DELAY_MS * 3);
    expect(starts).toHaveLength(3);                  // play, the preview, and ONE restart of the preview
    expect(sap.of('over')).toHaveLength(1);
  });

  it('the next/level chain: a won level with a next one goes on, the last one ends the run', async () => {
    const { p } = aiStyle();
    p.variables.push(newVariable('level', 1), newVariable('canNext', false));
    p.settings.feed!.results = { ...p.settings.feed!.results, next: 'canNext', level: 'level' };
    p.settings.feed!.play = { scene: 'Play' };
    const { g, inner, sap, loads, settle } = await inFeed(p, 'play');
    inner.vars.set('canNext', true); inner.vars.set('score', 2);
    g.goToScene('Results'); g.goToScene('Results');   // once per round
    expect(sap.of('event')).toEqual([['event', 'level', { n: 1, score: 2 }]]);
    expect(sap.of('over')).toEqual([]);
    expect(inner.paused).toBe(false);                 // the win plays out, then the next level loads
    await settle(FEED_NEXT_LEVEL_DELAY + 0.01);
    expect(loads).toEqual(['Play', 'Play']);
    expect(inner.vars.get('level')).toBe(2);
    inner.vars.set('canNext', false); inner.vars.set('score', 5);
    g.goToScene('Results');
    expect(sap.of('over')).toEqual([['over', 5]]);
    expect(sap.of('event')).toHaveLength(1);
  });

  it('a run a script already ended does not go on to a next level', async () => {
    const { p } = aiStyle();
    p.variables.push(newVariable('level', 1), newVariable('canNext', true));
    p.settings.feed!.results = { ...p.settings.feed!.results, next: 'canNext' };
    p.settings.feed!.play = { scene: 'Play' };
    const { g, inner, sap, loads, settle } = await inFeed(p, 'play');
    inner.vars.set('score', 8);
    g.api.feed.over();
    g.goToScene('Results');
    await settle(FEED_NEXT_LEVEL_DELAY + 0.01);
    expect(sap.of('over')).toEqual([['over', 8]]);
    expect(sap.of('event')).toEqual([]);
    expect(loads).toEqual(['Play']);
  });

  it('any other scene loads as usual in a feed, and going to the scene the game is in is a restart, never an ending', async () => {
    const { p, results } = aiStyle();
    p.settings.feed!.play = { scene: 'Results' };     // a creator's mistake: Play starts in the results scene
    const { g, sap, loads, settle } = await inFeed(p, 'play');
    expect(loads).toEqual(['Results']);
    g.goToScene(results.id); await settle();
    expect(loads).toEqual(['Results', 'Results']);
    g.goToScene('Menu'); await settle();
    expect(loads).toEqual(['Results', 'Results', 'Menu']);
    expect(sap.of('over')).toEqual([]);
  });

  it('without results scenes in the settings (a game from before) the scene loads and the run goes on', async () => {
    const { g, sap, loads, settle } = await inFeed(aiStyle({ wired: false }).p, 'play');
    g.goToScene('Play'); await settle();
    g.goToScene('Results'); await settle();
    expect(loads).toEqual(['Menu', 'Play', 'Results']);
    expect(sap.of('over')).toEqual([]);
  });
});

describe('outside a feed (the plain HTML export, other platforms): nothing changes', () => {
  it('the results scene loads, Play again goes back, and no feed is involved', async () => {
    const { p } = aiStyle();
    const { g, inner, loads, act, settle } = game(p);
    expect(g.feed).toBeNull();
    expect(g.api.feed.mode).toBeNull();
    await inner.loadScene(p.start);
    g.goToScene('Play'); await settle();
    act(goTo('Results')); await settle();
    expect(loads).toEqual(['Menu', 'Play', 'Results']);
    expect(inner.paused).toBe(false);
    act(goTo('Play')); await settle();                // the results screen's Play again button
    act(goTo('Results')); await settle();
    expect(loads).toEqual(['Menu', 'Play', 'Results', 'Play', 'Results']);
    // Feed calls in a script do nothing there, and break nothing.
    expect(() => { g.api.feed.over(5); g.api.feed.score(3); g.api.feed.level(1); act({ type: 'endRun', params: {} }); }).not.toThrow();
    act(goTo('Menu')); await settle();
    expect(loads.at(-1)).toBe('Menu');
  });

  it('a feed build before the feed has started anything (no mode yet) loads scenes as usual', async () => {
    const { p } = aiStyle();
    const x = game(p);
    const sap = new FakeSap();
    x.g.attachFeed(sap);
    x.g.goToScene('Results'); await x.settle();
    expect(x.loads).toEqual(['Results']);
    expect(sap.of('over')).toEqual([]);
  });
});

describe('endsRuns: whether a run ever ends in the feed', () => {
  it('is true when "Run ends on" names a scene the game has and something goes to', () => {
    const { p, results } = aiStyle();
    expect(endsRuns(p)).toBe(true);
    expect(endingScenes(p)).toEqual([results]);
    p.settings.feed = { results: { scenes: ['Results'] } };      // by name too
    expect(endsRuns(p)).toBe(true);
  });

  it('is false with no setting, with a scene the game does not have, and when nothing goes to the scene', () => {
    const none = aiStyle({ wired: false }).p;
    expect(endsRuns(none)).toBe(false);
    const gone = aiStyle().p; gone.settings.feed = { results: { scenes: ['Nowhere'] } };
    expect(endsRuns(gone)).toBe(false);
    const { p, play, results } = aiStyle();
    play.rules = [];
    expect(reachesScene(p, results)).toBe(false);
    expect(endsRuns(p)).toBe(false);
    // Its own Play again button does not count: it leaves the scene, nothing arrives.
    const own = newScreen('Results screen', 'hud');
    own.elements.push({ id: 'e1', type: 'button', text: 'Again', anchor: 'bottom', actions: [goTo('Results')] } as never);
    p.screens.push(own); results.hud.push(own.id);
    expect(endsRuns(p)).toBe(false);
  });

  it('counts a rule in another scene, a button on another screen, by name or id, and a script that goes to scenes', () => {
    const viaId = aiStyle(); viaId.play.rules = [rule('Over', [goTo(viaId.results.id)])];
    expect(endsRuns(viaId.p)).toBe(true);
    const viaButton = aiStyle(); viaButton.play.rules = [];
    const pause = newScreen('Pause', 'overlay');
    pause.elements.push({ id: 'e2', type: 'button', text: 'Give up', anchor: 'bottom', actions: [goTo('Results')] } as never);
    viaButton.p.screens.push(pause);
    expect(endsRuns(viaButton.p)).toBe(true);
    const viaScript = aiStyle(); viaScript.play.rules = [];
    viaScript.p.scripts.push(newScript('Core', 'ai', 'behaviour("Core", { update(me, game) { if (game.get("lives") <= 0) game.goToScene(this.where); } });'));
    expect(endsRuns(viaScript.p)).toBe(true);
  });

  it('keeps every older way: a results screen, the End the run action, game.feed.over() in a script', () => {
    const screen = aiStyle({ wired: false }).p; screen.settings.feed = { results: { screens: ['Results'] } };
    expect(endsRuns(screen)).toBe(true);
    const action = aiStyle({ wired: false }); action.play.rules = [rule('Over', [{ type: 'endRun', params: {} }])];
    expect(endsRuns(action.p)).toBe(true);
    const script = aiStyle({ wired: false }).p; script.scripts.push(newScript('End', 'ai', 'behaviour("End", { update(me, game) { game.feed.over(); } });'));
    expect(endsRuns(script)).toBe(true);
  });
});

describe('what the creator reads when a run never ends: plain words, never code', () => {
  const code = /game\.|feed\.over|\(\)|End the run/;

  it('points at "Run ends on" when no scene is chosen', () => {
    const p = aiStyle({ wired: false }).p;
    const warn = sapChecks(p).find((c) => /never ends/.test(c.text))!;
    expect(warn.level).toBe('warn');
    expect(warn.text).toBe('Your game never ends in the feed. Under "Run ends on", choose the scene that shows the result.');
    expect(warn.text).toBe(noEndingText(p));
    expect(warn.text).not.toMatch(code);
    const advice = readiness(p, { bytes: 1 }).checks.find((c) => c.id === 'ending')!;
    expect(advice.ok).toBe(false);
    expect(advice.advice).toBe(noEndingText(p));
  });

  it('says which scene nothing goes to when one is chosen', () => {
    const { p, play } = aiStyle();
    play.rules = [];
    const text = sapChecks(p).find((c) => /never ends/.test(c.text))!.text;
    expect(text).toMatch(/nothing in it goes to the Results scene/);
    expect(text).not.toMatch(code);
  });

  it('says when the chosen scene is gone, and nothing when the game ends', () => {
    const gone = aiStyle().p; gone.settings.feed = { results: { scenes: ['s_deleted'] } };
    expect(sapChecks(gone).some((c) => c.level === 'warn' && /"Run ends on" names a scene the game does not have any more/.test(c.text))).toBe(true);
    const fine = aiStyle().p;
    expect(sapChecks(fine).some((c) => /never ends|Run ends on/.test(c.text))).toBe(false);
    expect(readiness(fine, { bytes: 1 }).checks.find((c) => c.id === 'ending')!.ok).toBe(true);
  });

  it('no line of the checklist or the advice shows code for the ending or the score', () => {
    const p = aiStyle({ wired: false }).p; p.variables = [];
    for (const c of sapChecks(p)) expect(c.text).not.toMatch(/game\.feed|feed\.(over|score)/);
    for (const c of readiness(p, { bytes: 1 }).checks) expect(c.advice).not.toMatch(/game\.feed|feed\.(over|score)/);
  });
});
