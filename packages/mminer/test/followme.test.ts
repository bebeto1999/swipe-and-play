/**
 * Follow Me: the project is a valid 2D game with twelve levels; every level (the same simulation the
 * play script runs) has a line of taps and holds that brings every follower home, found by a
 * search, while running straight on without a tap loses; the copying rules hold (a follower walks
 * the hero's path a quarter second later, bunches when the hero waits, falls when a lift moved on);
 * and the play script runs headless against a stand-in engine.
 */
import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../src/examples';
import { FOLLOW_CORE, FOLLOW_DEMO_LINES, FOLLOW_NAMES, FOLLOW_PLAY_SOURCE, followMeProject } from '../src/examples/followme';
import { compileScript, instantiate } from '../src/runtime/scripts';
import type { Actor, GameApi } from '../src/runtime/api';
import type { SceneObject, Vec3 } from '../src/core/schema';

interface Body { x: number; y: number; vx?: number; grounded: boolean; dead?: boolean; home?: boolean; mode?: string; i?: number }
interface Run {
  L: { name: string; followers: number; need: number; map: string[] }; t: number; n: number; over: boolean; won: boolean; saved: number; lost: number;
  hero: Body; fs: Body[]; lv: { W: number; goalX: number; plates: Array<{ open: boolean }>; movers: unknown[]; crumbles: unknown[]; timed: unknown[]; saws: unknown[] };
  events: Array<{ e: string }>;
}
interface Core {
  LEVELS: Array<{ name: string; followers: number; need: number; map: string[] }>; DT: number; GAP: number;
  newRun(n: number): Run; stepRun(st: Run, input: { wait: boolean; jump: boolean }): void; cloneRun(st: Run): Run;
  starsFor(saved: number, total: number, need: number): number;
}
const core = new Function(`${FOLLOW_CORE}; return { LEVELS, DT, GAP, newRun, stepRun, cloneRun, starsFor };`)() as Core;

// ---------- a search for a line that brings everyone home ----------

const STEP = 9;   // decide every 0.15 s
type Node = { st: Run; path: string };

const opened = (n: Node) => n.st.lv.plates.filter((p) => p.open).length;
const spread = (n: Node) => n.st.fs.reduce((a, f) => a + (f.mode === 'follow' ? Math.abs(f.x - n.st.hero.x) : 0), 0);
/** Fewer lost, more gates open, a tighter line. */
const better = (a: Node, b: Node) => (a.st.lost - b.st.lost || opened(b) - opened(a) || spread(a) - spread(b)) < 0;

/**
 * Beam search over run / wait / jump every 0.15 s. To keep waiting lines alive next to running ones,
 * it keeps, for every half-metre of progress, the few earliest states with the fewest followers lost.
 */
function solve(levelNo: number, maxSeconds = 120): { best: Node | null; saved: number } {
  const total = core.LEVELS[levelNo - 1].followers;
  let beam: Node[] = [{ st: core.newRun(levelNo), path: '' }];
  let best: Node | null = null;
  for (let d = 0; d < maxSeconds / (STEP * core.DT) && beam.length; d++) {
    const next = new Map<string, Node>();
    for (const node of beam) {
      for (const a of ['r', 'w', 'j']) {
        if (a === 'j' && !node.st.hero.grounded) continue;
        const st = core.cloneRun(node.st);
        for (let k = 0; k < STEP && !st.over; k++) core.stepRun(st, { wait: a === 'w', jump: a === 'j' && k === 0 });
        if (st.hero.dead) continue;
        const n: Node = { st, path: node.path + a };
        if (st.over) {
          if (st.won && (!best || st.saved > best.st.saved)) best = n;
          if (st.won && st.saved === total) return { best: n, saved: st.saved };
          continue;
        }
        const key = `${Math.round(st.hero.x * 4)}|${Math.round(st.hero.y * 4)}|${st.lost}|${st.hero.grounded ? 1 : 0}|${st.lv.plates.filter((p) => p.open).length}`;
        const had = next.get(key);
        if (!had || better(n, had)) next.set(key, n);
      }
    }
    const all = [...next.values()];
    if (!all.length) break;
    const minLost = Math.min(...all.map((n) => n.st.lost));
    const maxX = Math.max(...all.filter((n) => n.st.lost === minLost).map((n) => n.st.hero.x));
    // Per half-metre of progress keep the 8 earliest states (fewest lost first).
    const buckets = new Map<number, Node[]>();
    for (const n of all) {
      if (n.st.lost > minLost + 1 || n.st.hero.x < maxX - 14) continue;
      const b = Math.round(n.st.hero.x * 2);
      (buckets.get(b) ?? buckets.set(b, []).get(b)!).push(n);
    }
    beam = [];
    // In each half-metre keep the bunched-up lines (waiting on a plate or before a hazard) and the runners.
    for (const list of buckets.values()) {
      list.sort((p, q) => p.st.lost - q.st.lost || opened(q) - opened(p) || spread(p) - spread(q));
      const keep = list.slice(0, 5);
      const rest = list.slice(5).filter((n) => n.st.lost === keep[0].st.lost).sort((p, q) => Math.abs(q.st.hero.vx ?? 0) - Math.abs(p.st.hero.vx ?? 0));
      beam.push(...keep, ...rest.slice(0, 3));
    }
  }
  return { best, saved: best?.st.saved ?? 0 };
}

/** Replays a found line on a fresh run. */
function replay(levelNo: number, path: string): Run {
  const st = core.newRun(levelNo);
  for (const a of path) for (let k = 0; k < STEP && !st.over; k++) core.stepRun(st, { wait: a === 'w', jump: a === 'j' && k === 0 });
  return st;
}

describe('Follow Me levels', () => {
  it('has twelve levels with more followers as they go, and every kind of trouble', () => {
    expect(core.LEVELS.map((l) => l.name)).toEqual(FOLLOW_NAMES);
    for (let i = 1; i < core.LEVELS.length; i++) expect(core.LEVELS[i].followers).toBeGreaterThanOrEqual(core.LEVELS[i - 1].followers);
    const all = core.LEVELS.map((l) => l.map.join(''));
    for (const ch of ['^', 'T', 'C', 'M', 'O', 'P', 'D']) expect(all.some((m) => m.includes(ch)), ch).toBe(true);
    for (const l of core.LEVELS) { expect(l.map.join('')).toContain('S'); expect(l.map.join('')).toContain('G'); }
  });

  it.each(core.LEVELS.map((l, i) => [i + 1, l.name] as const))('level %i (%s) has a line that brings every follower home', { timeout: 120000 }, (n) => {
    const r = solve(n);
    const total = core.LEVELS[n - 1].followers;
    expect(r.saved, `best line saves ${r.saved} of ${total}`).toBe(total);
    const st = replay(n, r.best!.path);
    expect(st.won).toBe(true);
    expect(st.saved).toBe(total);
    expect(core.starsFor(st.saved, total, core.LEVELS[n - 1].need)).toBe(3);
  });

  it.each(core.LEVELS.map((l, i) => [i + 1, l.name] as const))('level %i (%s) is lost by running on without a tap', (n) => {
    const st = core.newRun(n);
    for (let i = 0; i < 60 * 120 && !st.over; i++) core.stepRun(st, { wait: false, jump: false });
    expect(st.won).toBe(false);
  });

  it('makes followers walk the hero\'s path a quarter second apart, and bunch up when it waits', () => {
    const st = core.newRun(1);
    for (let i = 0; i < 90; i++) core.stepRun(st, { wait: false, jump: false });
    const gaps = st.fs.map((f, i) => (i === 0 ? st.hero.x : st.fs[i - 1].x) - f.x);
    for (const g of gaps) expect(g).toBeCloseTo(3.6 * core.GAP * core.DT, 1);
    for (let i = 0; i < 90; i++) core.stepRun(st, { wait: true, jump: false });
    for (const f of st.fs) expect(Math.abs(f.x - st.hero.x)).toBeLessThan(0.15);
  });

  it('copies a jump: each follower jumps where the hero did', () => {
    const st = core.newRun(1);
    const jumpsAt: number[][] = [[], [], [], []];
    for (let i = 0; i < 160; i++) {
      core.stepRun(st, { wait: false, jump: i === 40 });
      for (const e of st.events as Array<{ e: string; who: number }>) if (e.e === 'jump') jumpsAt[e.who + 1].push(e.who === -1 ? st.hero.x : st.fs[e.who].x);
      st.events.length = 0;
    }
    for (let k = 1; k < 4; k++) expect(jumpsAt[k][0]).toBeCloseTo(jumpsAt[0][0], 1);
  });

  it('gives three stars for everyone, two for nearly everyone, one for enough', () => {
    expect(core.starsFor(8, 8, 4)).toBe(3);
    expect(core.starsFor(6, 8, 4)).toBe(2);
    expect(core.starsFor(4, 8, 4)).toBe(1);
    expect(core.starsFor(3, 8, 4)).toBe(0);
    expect(core.starsFor(2, 3, 1)).toBe(2);
  });
});

// ---------- the project ----------

describe('Follow Me project', () => {
  const p = followMeProject();

  it('is listed in the gallery as a 2D game', async () => {
    const { EXAMPLES } = await import('../src/examples');
    expect(EXAMPLES.find((e) => e.id === 'followme')).toMatchObject({ mode: '2d', category: ['game'], genre: 'Platformer' });
  });

  it('is a 2D game with a title, a grid of twelve levels and the play scene, a candy UI theme', () => {
    expect(p.mode).toBe('2d');
    expect(p.scenes.map((s) => s.name)).toEqual(['Title', 'Levels', 'Play']);
    expect(p.settings.ui?.theme).toBe('candy');
    const lv = p.scenes.find((s) => s.name === 'Levels')!;
    for (let i = 1; i <= 12; i++) expect(lv.objects.find((o) => o.name === `Tile ${i}`), `tile ${i}`).toBeDefined();
  });

  it('draws with pack tiles, the animated hero and batched templates', () => {
    const play = p.scenes.find((s) => s.name === 'Play')!;
    const hero = play.objects.find((o) => o.name === 'Hero')!;
    expect(hero.sprite?.clips?.map((c) => c.name)).toEqual(['idle', 'run', 'jump']);
    for (const n of ['Grass', 'Dirt', 'Spikes', 'Crate', 'Cloud']) {
      const t = play.objects.find((o) => o.name === n)!;
      expect(t.visible, n).toBe(false);
      expect(t.sprite?.batch, n).toBe(true);
    }
    expect(play.objects.find((o) => o.name === 'Saw')!.behaviours[0].ref).toBe('spin');
  });
});

// ---------- the play script, headless ----------

class FakeActor {
  dead = false; visible = true; pos: Vec3; scl: Vec3 = [1, 1, 1]; color = ''; clip = ''; text = '';
  constructor(public name: string, at: Vec3 = [0, 0, 0], public home: Vec3 = [0, 0, 0]) { this.pos = [...at] as Vec3; }
  get position(): Vec3 { return [...this.pos] as Vec3; }
  get x() { return this.pos[0]; } get y() { return this.pos[1]; }
  setPosition(x: number, y: number, z: number) { this.pos = [x, y, z]; }
  setScale(x: number, y = x, z = x) { this.scl = [x, y, z]; }
  setColor(c: string) { this.color = c; }
  setText(t: string) { this.text = t; }
  play(c: string) { this.clip = c; }
  show() { this.visible = true; } hide() { this.visible = false; }
}

/** The game feed as the script sees it (game.feed), recording its calls. */
interface FeedStub { mode: 'play' | 'preview' | null; overs: number; levels: number[] }

function harness(level: number, objects: SceneObject[], opts: { feed?: FeedStub; random?: (a: number, b: number) => number } = {}) {
  const vars = new Map<string, number | string | boolean>([['level', level], ['medals', ''], ['saveTick', 0]]);
  let time = 0;
  let waits: Array<{ at: number; fn: () => void }> = [];
  const spawned: FakeActor[] = [];
  const screens: string[] = [];
  const camera = new FakeActor('Camera');
  const game = {
    camera, get time() { return time; },
    get: (n: string) => vars.get(n), set: (n: string, v: number | string | boolean) => { vars.set(n, v); },
    find: (n: string) => { const o = objects.find((x) => x.name === n); return o ? new FakeActor(n, o.position, o.position) : null; },
    byTag: (t: string) => objects.filter((o) => o.tags.includes(t)).map((o) => new FakeActor(o.name, o.position, o.position)),
    spawn: (name: string, at?: Vec3) => { if (!objects.some((o) => o.name === name)) return null; const a = new FakeActor(name, at); spawned.push(a); return a; },
    wait: (s: number, fn: () => void) => { waits.push({ at: time + s, fn }); },
    random: opts.random ?? ((a = 0, b = 1) => (a + b) / 2), pick: <T>(l: T[]) => l[0],
    ...(opts.feed ? { feed: { get mode() { return opts.feed!.mode; }, over() { opts.feed!.overs++; }, level(n: number) { opts.feed!.levels.push(n); }, score() { /* live score */ }, event() { /* events */ } } } : {}),
    tween() { /* moves */ }, sound() { /* quiet */ }, vibrate() { /* quiet */ }, shake() { /* quiet */ }, flash() { /* quiet */ }, burst() { /* quiet */ },
    postPulse() { /* glow */ }, popText() { /* words */ },
    showScreen: (n: string) => { screens.push(n); },
  };
  const compiled = compileScript({ source: FOLLOW_PLAY_SOURCE, from: 'developer', lang: 'js', name: 'Follow the leader' });
  expect(compiled.error).toBeUndefined();
  const me = new FakeActor('Hero');
  const inst = instantiate(me as unknown as Actor, game as unknown as GameApi, 'Follow the leader', compiled.behaviours[0].def, {}, { id: 'b', kind: 'script', ref: 's', name: 'Follow the leader', settings: {}, on: true });
  inst.start?.();
  const run = (seconds: number, each?: (i: number) => void) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      time += 1 / 60;
      const due = waits.filter((w) => w.at <= time); waits = waits.filter((w) => w.at > time);
      for (const w of due) w.fn();
      each?.(i);
      inst.update?.(1 / 60);
    }
  };
  return { inst, me, vars, spawned, screens, camera, run, state: inst.settings as Record<string, unknown> };
}

describe('Follow the leader script, headless', () => {
  const play = followMeProject().scenes.find((s) => s.name === 'Play')!;

  it('lays out the level from the map and runs the hero right with its line behind', () => {
    const h = harness(1, play.objects);
    expect(h.spawned.filter((a) => a.name === 'Grass').length).toBeGreaterThan(30);
    expect(h.spawned.filter((a) => a.name === 'Blob' || a.name === 'Slime').length).toBe(3);
    expect(h.spawned.some((a) => a.name === 'Flag')).toBe(true);
    h.run(1.5);
    expect(h.me.x).toBeGreaterThan(5);
    expect(h.me.clip).toBe('run');
    expect(h.camera.x).toBeGreaterThan(h.me.x);
  });

  it('jumps on a tap and waits while held', () => {
    const h = harness(1, play.objects);
    h.run(0.5);
    h.inst.on?.('pointerDown', {});
    h.run(0.05);
    h.inst.on?.('pointerUp', {});
    h.run(0.15);
    expect(h.me.clip).toBe('jump');
    h.run(1);
    h.inst.on?.('pointerDown', {});
    h.run(0.6);
    const x = h.me.x;
    h.run(0.5);
    expect(Math.abs(h.me.x - x)).toBeLessThan(0.05);
    h.inst.on?.('pointerUp', {});
  });

  it('plays the found line to the flag: everyone home, stars kept, results shown', { timeout: 60000 }, () => {
    const r = solve(1);
    const h = harness(1, play.objects);
    (h.state as Record<string, string>).replay = r.best!.path;
    h.run(40);
    expect(h.vars.get('won')).toBe(true);
    expect(h.vars.get('saved')).toBe(3);
    expect(h.vars.get('stars')).toBe(3);
    expect(String(h.vars.get('medals'))[0]).toBe('3');
    expect(h.screens).toContain('Results');
  });
});

// ---------- in a game feed (Swipe & Play) ----------

describe('Follow Me in a game feed', () => {
  const play = followMeProject().scenes.find((s) => s.name === 'Play')!;
  const feed = (mode: 'play' | 'preview'): FeedStub => ({ mode, overs: 0, levels: [] });
  /** game.random for the preview's level pick: picks level k (1-based). */
  const pickLevel = (k: number) => (a = 0, b = 1) => a + ((k - 0.5) / FOLLOW_DEMO_LINES.length) * (b - a);

  it('the preview plays a random one of the first six levels by itself, everyone home', { timeout: 60000 }, () => {
    for (let k = 1; k <= FOLLOW_DEMO_LINES.length; k++) {
      const h = harness(1, play.objects, { feed: feed('preview'), random: pickLevel(k) });
      expect(h.vars.get('level')).toBe(k);
      h.run(45);
      expect(h.vars.get('won'), `level ${k}`).toBe(true);
      expect(Number(h.vars.get('saved')), `level ${k}`).toBeGreaterThanOrEqual(Number(h.vars.get('need')));
      expect(h.screens).toContain('Results');   // in a feed's preview: the demo starts again
    }
  });

  it('the preview ignores touches', () => {
    const h = harness(1, play.objects, { feed: feed('preview'), random: pickLevel(1) });
    h.inst.on?.('pointerDown', {});
    expect(h.state.press).toBe(-1);
    h.inst.on?.('pointerUp', {});
    expect(h.state.tap).toBe(false);
  });

  it('feed play: a release the feed took (cancelled) is no jump', () => {
    const h = harness(1, play.objects, { feed: feed('play') });
    h.run(0.5);
    h.inst.on?.('pointerDown', {});
    h.run(0.05);
    h.inst.on?.('pointerUp', { cancelled: true });
    expect(h.state.tap).toBe(false);
    h.run(0.15);
    expect(h.me.clip).not.toBe('jump');
    h.inst.on?.('pointerDown', {});
    h.run(0.05);
    h.inst.on?.('pointerUp', {});
    expect(h.state.tap).toBe(true);
  });

  it('feed play: a cleared level shows the results with canNext (the feed chains); a failed one without', { timeout: 60000 }, () => {
    const won = harness(1, play.objects, { feed: feed('play') });
    (won.state as Record<string, string>).replay = FOLLOW_DEMO_LINES[0];
    won.run(40);
    expect(won.vars.get('won')).toBe(true);
    expect(won.vars.get('canNext')).toBe(true);
    expect(won.screens).toContain('Results');
    // Nobody playing: the line does not make it, and the results (the end of the run in a feed) say so.
    const lost = harness(1, play.objects, { feed: feed('play') });
    lost.run(60);
    expect(lost.vars.get('won')).toBe(false);
    expect(lost.vars.get('canNext')).toBe(false);
    expect(lost.screens).toContain('Results');
  });

  it('the gallery example carries its feed setup', () => {
    const p = EXAMPLES.find((e) => e.id === 'followme')!.make();
    const f = p.settings.feed!;
    expect(f.play).toEqual({ scene: 'Play', set: { level: 1 } });
    expect(f.preview).toMatchObject({ scene: 'Play', autoplay: 'none' });
    expect(f.results).toEqual({ screens: ['Results'], next: 'canNext', level: 'level', addUp: true });
    expect(f.score).toBe('saved');
    expect(p.variables.some((v) => v.name === 'saved')).toBe(true);
    expect(p.screens.some((sc) => sc.name === 'Results')).toBe(true);
    expect(f.palette).toHaveLength(6);
  });
});
