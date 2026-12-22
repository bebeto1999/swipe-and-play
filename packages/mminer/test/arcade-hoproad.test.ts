/**
 * Hop Road: the Hop road script, run headless. A bot that only taps and swipes (looking at where
 * the cars, logs and trains will be) hops past the silver mark; a player who does nothing is caught
 * by the creeping camera; cars, water, trains, logs, trees, coins and swipes all behave; the strip
 * always leaves a way through the meadows and gets harder further on.
 */
import { describe, expect, it } from 'vitest';
import { HOP, HOP_SOURCE, hopRoadProject } from '../src/examples/arcade/hoproad';
import { EXAMPLES } from '../src/examples';
import { compileScript } from '../src/runtime/scripts';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

type St = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function start(seed: number, vars: Record<string, number | string | boolean> = {}, feedMode: 'play' | 'preview' | null = null) {
  const f = fakeGame({ best: 0, coins: 0, score: 0, ...vars });
  f.feed.mode = feedMode;
  for (const n of ['Mochi', 'Edge shade left', 'Edge shade right']) f.named.set(n, new FakeActor(n));
  const s = runScript(HOP_SOURCE, 'Hop road', f, new FakeActor('World'), { seed });
  s.start();
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  const tap = () => { s.on('pointerDown', { x: 200, y: 600 }); s.on('pointerUp', { x: 201, y: 600 }); };
  const swipe = (dx: number, dy: number) => { s.on('pointerDown', { x: 200, y: 600 }); s.on('pointerUp', { x: 200 + dx, y: 600 + dy }); };
  return { f, s, st: s.state as St, frame, tap, swipe };
}

/**
 * Picks the next move by looking ahead: a small search over waits and hops (each one hop long) for
 * the next few seconds, using the script's own clock-based answers for where the cars, trains and
 * logs will be, and takes the first step of the plan that gets furthest and stays safe.
 */
function decide(g: ReturnType<typeof start>): 'f' | 'b' | 'l' | 'r' | null {
  const { st } = g;
  const core = st.core;
  if (st.hop || st.over) return null;
  const H = HOP.hopT + 0.02, STEPS = 16;
  const row = (r: number) => st.rows[r];
  type M = { x0: number; len: number; dir: number; speed: number } | null;
  type Move = ['w' | 'f' | 'b' | 'l' | 'r', number, number, M, boolean];
  const safe = (r: number, x: number, t0: number, t1: number) => {
    for (let k = t0 - 0.03; k <= t1 + 0.05; k += 0.035) if (core.carHit(r, x, k)) return false;
    return true;
  };
  const moves = (r: number, x: number, log: M, t: number) => {
    const out: Move[] = [];
    // Wait one step (riding the log if on one).
    if (log) {
      const nx = x + log.dir * log.speed * H;
      out.push(['w', r, nx, log, Math.abs(nx) < HOP.cols + 0.6]);
    } else out.push(['w', r, x, null, safe(r, x, t, t + H)]);
    for (const d of ['f', 'l', 'r', 'b'] as const) {
      const nr = r + (d === 'f' ? 1 : d === 'b' ? -1 : 0);
      const R = row(nr);
      if (!R || nr < Math.floor(st.f) - HOP.behind + 2) continue;
      let nx = x + (d === 'l' ? -1 : d === 'r' ? 1 : 0);
      if (R.type !== 'river') nx = Math.round(nx);
      if (Math.abs(nx) > HOP.cols + 0.01 || core.blocked(nr, nx)) continue;
      if (R.type === 'river') {
        // Land well inside a log (the script forgives a little more), whatever the frame timing.
        const m = core.floatAt(nr, nx, t + H) as M;
        const firm = !!m && (!m.speed || [-0.04, 0, 0.05].every((e) => Math.abs(core.moverX(m, t + H + e) - nx) < m.len / 2 - 0.1));
        out.push([d, nr, m && !m.speed ? m.x0 : nx, m && m.speed ? m : null, firm]);
      } else out.push([d, nr, nx, null, safe(nr, nx, t, t + H)]);
    }
    return out;
  };
  const memo = new Map<string, number>();
  const best = (r: number, x: number, log: M, t: number, n: number): number => {
    if (n === 0) return r * 10 - Math.abs(x) * 0.3;
    const key = `${r}|${Math.round(x * 10)}|${log ? row(r).movers.indexOf(log) : -1}|${n}`;
    const hit = memo.get(key);
    if (hit !== undefined) return hit;
    let v = -1e9;
    for (const [, nr, nx, nl, ok] of moves(r, x, log, t)) if (ok) v = Math.max(v, best(nr, nx, nl, t + H, n - 1));
    memo.set(key, v);
    return v;
  };
  let pick: Move[0] = 'w', top = -1e9;
  for (const [d, nr, nx, nl, ok] of moves(st.r, st.x, st.onLog, st.t)) {
    if (!ok) continue;
    const v = best(nr, nx, nl, st.t + H, STEPS - 1) + (d === 'f' ? 0.01 : 0);
    if (v > top) { top = v; pick = d; }
  }
  return pick === 'w' ? null : pick;
}

function bot(seed: number, seconds: number, goal = Infinity) {
  const g = start(seed);
  for (let i = 0; i < 60 * seconds && !g.st.over && g.st.score < goal; i++) {
    const d = decide(g);
    if (d === 'f') g.tap();
    else if (d === 'l') g.swipe(-80, 5);
    else if (d === 'r') g.swipe(80, 5);
    else if (d === 'b') g.swipe(0, 80);
    g.frame();
  }
  return g;
}

describe('Hop Road, headless', () => {
  for (const seed of [11, 23, 42]) {
    it(`a bot using only taps and swipes hops past the silver mark (seed ${seed})`, () => {
      const g = bot(seed, 150, HOP.marks[1] + 5);
      expect(g.st.score, `died: ${g.st.how} at row ${g.st.r}`).toBeGreaterThanOrEqual(HOP.marks[1]);
      expect(g.f.vars.get('score')).toBe(g.st.score);
    }, 30000);
  }

  it('a player who does nothing is caught by the creeping camera', () => {
    const g = start(5);
    for (let i = 0; i < 60 * 40 && !g.st.over; i++) g.frame();
    expect(g.st.over).toBe(true);
    expect(g.st.how).toBe('caught');
    expect(g.st.score).toBe(0);
    expect(g.f.vars.get('resultTitle')).toBe('Too slow!');
    g.f.advance(2);
    expect(g.f.screens.has('Results')).toBe(true);
  });

  it('a tap hops forward, swipes hop sideways and back, and a tree blocks the way', () => {
    const g = start(3);
    g.tap();
    for (let i = 0; i < 12; i++) g.frame();
    expect(g.st.r).toBe(1);
    expect(g.st.face).toBe(180);
    g.swipe(90, 10);
    for (let i = 0; i < 12; i++) g.frame();
    expect(g.st.x).toBe(1);
    g.swipe(-90, 4);
    for (let i = 0; i < 12; i++) g.frame();
    expect(g.st.x).toBe(0);
    g.swipe(0, 90);
    for (let i = 0; i < 12; i++) g.frame();
    expect(g.st.r).toBe(0);
    expect(g.st.score).toBe(1);                       // the best row counts
    // A tree in front: no hop.
    g.st.rows[1].trees.push(0);
    g.tap();
    expect(g.st.bump).toBeGreaterThan(0);
    for (let i = 0; i < 12; i++) g.frame();
    expect(g.st.r).toBe(0);
    // The edge: no hop past it.
    g.st.x = HOP.cols;
    g.swipe(90, 0);
    expect(g.st.hop).toBeNull();
  });

  it('a car on Mochi\'s row ends the run', () => {
    const g = start(9);
    const row = g.st.rows[1];
    row.type = 'road'; row.trees = [];
    row.movers = [{ kind: 'Car red', x0: 0, len: 1.5, dir: 1, speed: 0.001 }];
    g.tap();
    for (let i = 0; i < 20; i++) g.frame();
    expect(g.st.over).toBe(true);
    expect(g.st.how).toBe('car');
    expect(g.f.vars.get('resultTitle')).toBe('Squashed!');
  });

  it('water drowns, a log carries Mochi along and off the edge', () => {
    const g = start(9);
    const row = g.st.rows[1];
    row.type = 'river'; row.trees = []; row.movers = [];
    g.tap();
    for (let i = 0; i < 20; i++) g.frame();
    expect(g.st.how).toBe('splash');
    const h = start(9);
    const r2 = h.st.rows[1];
    r2.type = 'river'; r2.trees = [];
    r2.movers = [{ kind: 'Log', x0: 0, len: 2.2, dir: 1, speed: 1.5 }];
    h.tap();
    for (let i = 0; i < 12; i++) h.frame();
    expect(h.st.over).toBe(false);
    expect(h.st.onLog).toBeTruthy();
    const x0 = h.st.x;
    for (let i = 0; i < 30; i++) h.frame();
    expect(h.st.x).toBeGreaterThan(x0 + 0.6);           // riding
    for (let i = 0; i < 60 * 5 && !h.st.over; i++) h.frame();
    expect(h.st.how).toBe('swept');
  });

  it('a train on the crossing ends the run', () => {
    const g = start(9, { best: 50 });
    const row = g.st.rows[1];
    row.type = 'rail'; row.trees = [];
    row.train = { dir: 1, speed: 24, len: 12, period: 4, phase: -g.st.t - 0.3 }; // arrives in a moment
    g.tap();
    for (let i = 0; i < 60 * 2 && !g.st.over; i++) g.frame();
    expect(g.st.how).toBe('train');
    expect(g.f.vars.get('resultTitle')).toBe('Hit by a train!');
  });

  it('coins on the way are collected and saved', () => {
    const g = start(9, { coins: 4 });
    g.st.rows[1].coin = 0; g.st.rows[1].trees = []; g.st.rows[1].coinA = new FakeActor('Coin');
    g.tap();
    for (let i = 0; i < 12; i++) g.frame();
    expect(g.f.vars.get('coins')).toBe(5);
    expect(g.f.vars.get('runCoins')).toBe(1);
    expect(g.f.sounds).toContain('coin');
  });

  it('the strip always leaves a way through the meadows, and gets busier further on', () => {
    const g = start(77);
    const rows: St[] = [];
    // Generate a long stretch by moving the camera focus forward.
    for (let k = 0; k < 400; k += 10) { g.st.f = k; g.frame(); for (let r = k - 8; r < k + 2; r++) if (g.st.rows[r]) rows[r] = g.st.rows[r]; }
    const list = rows.filter(Boolean).filter((r) => r.r >= 0);
    expect(list.length).toBeGreaterThan(300);
    for (let i = 1; i < list.length; i++) {
      const a = list[i - 1], b = list[i];
      if (b.r !== a.r + 1) continue;
      if (b.type === 'grass') {
        expect(b.trees).not.toContain(b.safe);
        if (a.type === 'grass') expect(b.trees).not.toContain(a.safe);
        expect(b.trees.length).toBeLessThanOrEqual(5);
      }
      if (b.type === 'river' && b.pads) expect(b.movers.map((m: { x0: number }) => m.x0)).toContain(b.safe);
    }
    const types = (from: number, to: number) => list.filter((r) => r.r >= from && r.r < to);
    const hazards = (rs: St[]) => rs.filter((r) => r.type !== 'grass').length / rs.length;
    expect(types(0, 4).every((r) => r.type === 'grass')).toBe(true);
    expect(hazards(types(250, 390))).toBeGreaterThan(hazards(types(4, 60)));
    expect(list.some((r) => r.type === 'rail')).toBe(true);
    expect(list.some((r) => r.type === 'river')).toBe(true);
  });
});

describe('Hop Road project', () => {
  const p = hopRoadProject();
  it('is listed in the arcade section as a 3D endless game', () => {
    const ex = EXAMPLES.find((e) => e.id === 'hoproad');
    expect(ex?.section).toBe('arcade');
    expect(ex?.mode).toBe('3d');
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Play']);
  });
  it('has every template the script spawns, hidden, and Mochi', () => {
    const play = p.scenes.find((s) => s.name === 'Play')!;
    const names = [...HOP_SOURCE.matchAll(/game\.spawn\("([^"]+)"/g)].map((m) => m[1]);
    const dynamic = ['Grass dark', 'Grass light', 'Road', 'Road lined', 'Tall tree', 'Tree', 'Rock', 'Car red', 'Car blue', 'Car yellow', 'Car green', 'Truck', 'Log', 'Long log', 'Lily pad'];
    for (const n of new Set([...names, ...dynamic])) {
      const o = play.objects.find((x) => x.name === n);
      expect(o, n).toBeDefined();
      expect(o!.visible, n).toBe(false);
    }
    for (const n of ['Mochi', 'Edge shade left', 'Edge shade right', 'World']) expect(play.objects.some((o) => o.name === n), n).toBe(true);
    expect(p.variables.find((v) => v.name === 'coins')?.saved).toBe(true);
  });
  it('compiles', () => { for (const s of p.scripts) expect(compileScript(s).error).toBeUndefined(); });
});

describe('Hop Road in a game feed', () => {
  for (const seed of [7, 19]) {
    it(`the preview card hops by itself, past the cars, logs and trains, and touches are ignored (seed ${seed})`, () => {
      const g = start(seed, {}, 'preview');
      for (let i = 0; i < 60 * 40 && !g.st.over; i++) {
        g.frame();
        if (i % 45 === 0) { g.swipe(0, 90); g.s.on('keyDown', 'ArrowDown'); }
      }
      expect(g.st.score, `died: ${g.st.how} at row ${g.st.r}`).toBeGreaterThan(25);
      expect(g.st.press).toBeNull();
    }, 30000);
  }

  it('a release the feed took (a vertical swipe to the next game) hops nowhere', () => {
    const g = start(3, {}, 'play');
    g.s.on('pointerDown', { x: 200, y: 600 });
    g.s.on('pointerUp', { x: 201, y: 585, cancelled: true });
    for (let i = 0; i < 12; i++) g.frame();
    expect(g.st.r).toBe(0);
    expect(g.st.hops).toBe(0);
    g.tap();
    for (let i = 0; i < 12; i++) g.frame();
    expect(g.st.r).toBe(1);
  });

  it('the run ends on the results screen (in a feed, the end of the run)', () => {
    const g = start(5, {}, 'play');
    for (let i = 0; i < 60 * 40 && !g.st.over; i++) g.frame();
    expect(g.st.how).toBe('caught');
    g.f.advance(2);
    expect(g.f.screens.has('Results')).toBe(true);
  });

  it('the gallery example carries its feed setup: Play at once, its own demo, the furthest row is the score', () => {
    const p = EXAMPLES.find((e) => e.id === 'hoproad')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play' }, preview: { scene: 'Play', autoplay: 'none' }, results: { screens: ['Results'] }, score: 'score' });
    expect(p.settings.feed!.verticalInput).toBe(true); // drag mode since 2026-12-22: the feed holds still while it plays
    expect(p.settings.feed!.palette).toHaveLength(6);
    const best = p.screens.find((s) => s.name === 'Hop HUD')!.elements.find((e) => e.text === 'Best {best}')!;
    expect(best.showWhen).toEqual({ name: 'feedMode', op: 'eq', value: '' });
  });
});
