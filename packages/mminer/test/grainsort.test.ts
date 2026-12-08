/**
 * Grain Sort: the project is a valid 2D game, and its developer script plays headless against a
 * stand-in engine: the heap spawns without overlaps, dragging the chopsticks pushes grains, a
 * simple bot that drags grains towards their bowls sorts a level for stars, the wrong bowl counts
 * against you, and Done or the clock end the level.
 */
import { describe, expect, it } from 'vitest';
import { grainSortProject, GRAIN_SORT_SOURCE } from '../src/examples/grainsort';
import { EXAMPLES } from '../src/examples';
import { compileScript, instantiate } from '../src/runtime/scripts';
import type { Actor, GameApi } from '../src/runtime/api';
import type { Vec3 } from '../src/core/schema';

// ---------- a stand-in engine, just enough for the script ----------

class FakeActor {
  dead = false;
  pos: Vec3; scl: Vec3 = [1, 1, 1]; rot: Vec3 = [0, 0, 0]; color = '';
  constructor(public name: string, at: Vec3 = [0, 0, 0]) { this.pos = [...at] as Vec3; }
  get position(): Vec3 { return [...this.pos] as Vec3; }
  get scale(): Vec3 { return [...this.scl] as Vec3; }
  setPosition(x: number, y: number, z: number) { this.pos = [x, y, z]; }
  setScale(x: number, y = x, z = x) { this.scl = [x, y, z]; }
  setRotation(x: number, y: number, z: number) { this.rot = [x, y, z]; }
  setColor(hex: string) { this.color = hex; }
  destroy() { this.dead = true; }
}

function fakeGame() {
  const vars = new Map<string, number | string | boolean>([['level', 1], ['best1', 0], ['best2', 0], ['best3', 0]]);
  let time = 0;
  let waits: Array<{ at: number; fn: () => void }> = [];
  const spawned: FakeActor[] = [];
  const named = new Map<string, FakeActor>([['Chopstick A', new FakeActor('Chopstick A')], ['Chopstick B', new FakeActor('Chopstick B')]]);
  const sounds: string[] = [];
  let bursts = 0;
  let seed = 12345;
  const game = {
    screen: { width: 390, height: 844 },
    get: (n: string) => vars.get(n),
    set: (n: string, v: number | string | boolean) => { vars.set(n, v); },
    add: (n: string, d: number) => { const v = Number(vars.get(n) ?? 0) + d; vars.set(n, v); return v; },
    random: (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + (seed / 2147483647) * (b - a); },
    pick: <T>(list: T[]) => list[0],
    find: (n: string) => named.get(n) ?? null,
    spawn: (name: string, at?: Vec3) => { const a = new FakeActor(name, at); spawned.push(a); return a; },
    wait: (s: number, fn: () => void) => { waits.push({ at: time + s, fn }); },
    tween: (a: FakeActor, to: { position?: Vec3; scale?: number | Vec3 }, s: number, opts: { then?: () => void } = {}) => {
      waits.push({ at: time + s, fn: () => {
        if (to.position) a.setPosition(...to.position);
        if (to.scale !== undefined) { const v = typeof to.scale === 'number' ? [to.scale, to.scale, to.scale] as Vec3 : to.scale; a.setScale(...v); }
        opts.then?.();
      } });
    },
    sound: (n: string) => { sounds.push(n); }, vibrate() { /* quiet */ }, shake() { /* quiet */ }, flash() { /* quiet */ },
    burst: () => { bursts++; }, popText() { /* quiet */ }, postPulse() { /* glow */ },
  };
  return { game: game as unknown as GameApi, vars, spawned, named, sounds, bursts: () => bursts, waits: () => waits, setWaits: (w: typeof waits) => { waits = w; }, time: () => time, setTime: (t: number) => { time = t; } };
}

interface Grain { i: number; k: number; x: number; y: number; r: number; state: string; a: FakeActor }
interface St { grains: Grain[]; bowls: number[][]; over: boolean; correct: number; wrong: number; tip: number[]; lift: number; tipRadius: number; timeLeft: number }

function start(level: number, feed: 'play' | 'preview' | null = null, vars: Record<string, number> = {}) {
  const compiled = compileScript({ source: GRAIN_SORT_SOURCE, from: 'developer', lang: 'js', name: 'Grain Sort' });
  expect(compiled.error).toBeUndefined();
  const f = fakeGame();
  f.vars.set('level', level);
  for (const [k, v] of Object.entries(vars)) f.vars.set(k, v);
  // The game feed as the script sees it (game.feed.mode); outside a feed there is none.
  if (feed) (f.game as unknown as Record<string, unknown>).feed = { mode: feed };
  const me = new FakeActor('Sorter');
  const inst = instantiate(me as unknown as Actor, f.game, 'Grain Sort', compiled.behaviours[0].def, {}, { id: 'b', kind: 'script', ref: 's', name: 'Grain Sort', settings: {}, on: true });
  inst.start?.();
  const st = inst.settings as unknown as St;
  const frame = () => {
    const t = f.time() + 1 / 60;
    for (;;) {
      const due = f.waits().filter((w) => w.at <= t).sort((a, b) => a.at - b.at)[0];
      if (!due) break;
      f.setWaits(f.waits().filter((w) => w !== due));
      due.fn();
    }
    f.setTime(t);
    inst.update?.(1 / 60);
  };
  const run = (seconds: number) => { for (let i = 0; i < Math.round(seconds * 60); i++) frame(); };
  /** Drags the finger so the chopstick tips go from one point to another, one frame per step. */
  const drag = (from: [number, number], to: [number, number], step = 0.12) => {
    const lift = st.lift;
    inst.on?.('pointerDown', { x: 0, y: 0, world: [from[0], from[1] - lift, 0] });
    frame();
    const n = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / step));
    for (let s = 1; s <= n; s++) {
      const x = from[0] + ((to[0] - from[0]) * s) / n, y = from[1] + ((to[1] - from[1]) * s) / n;
      inst.on?.('pointerMove', { x: 0, y: 0, world: [x, y - lift, 0] });
      frame();
    }
    inst.on?.('pointerUp', { x: 0, y: 0 });
    frame();
  };
  return { f, st, inst, run, frame, drag };
}

/** The smallest distance between two grain centres. */
function minGap(st: St) {
  let m = Infinity;
  for (let i = 0; i < st.grains.length; i++) for (let j = i + 1; j < st.grains.length; j++) {
    const a = st.grains[i], b = st.grains[j];
    m = Math.min(m, Math.hypot(a.x - b.x, a.y - b.y) / (a.r + b.r));
  }
  return m;
}

/** A patient player: drag the loose grain nearest its bowl into the bowl, one stroke at a time (wrong ones are nudged out by the bowls). */
function bot(g: ReturnType<typeof start>, maxStrokes: number) {
  const { st, f, drag } = g;
  for (let n = 0; n < maxStrokes && !st.over; n++) {
    let best: Grain | null = null, bestD = Infinity;
    for (const gr of st.grains) {
      if (gr.state !== 'loose') continue; // the bowls nudge wrong grains out by themselves
      const b = st.bowls[gr.k];
      const d = Math.hypot(b[0] - gr.x, b[1] - gr.y);
      if (d < bestD) { best = gr; bestD = d; }
    }
    if (!best) { g.run(0.5); continue; }
    const b = st.bowls[best.k];
    const len = Math.hypot(b[0] - best.x, b[1] - best.y);
    const dx = (b[0] - best.x) / len, dy = (b[1] - best.y) / len;
    const back = st.tipRadius + 0.3;
    drag([best.x - dx * back, best.y - dy * back], [b[0] - dx * b[2] * 0.45, b[1] - dy * b[2] * 0.45]);
  }
  return f;
}

describe('Grain Sort project', () => {
  it('is a 2D game with a menu, the sorting table and results', () => {
    const p = grainSortProject();
    expect(p.mode).toBe('2d');
    expect(EXAMPLES.some((e) => e.id === 'grainsort')).toBe(true);
    expect(p.scenes.map((s) => s.name)).toEqual(['Main menu', 'Sort', 'Results']);
    const sort = p.scenes.find((s) => s.name === 'Sort')!;
    const names = sort.objects.map((o) => o.name);
    for (const n of ['Rice grain', 'Lentil', 'Mung bean', 'Rice bowl', 'Lentil bowl', 'Mung bowl', 'Bowl floor', 'Chopstick A', 'Chopstick B', 'Sorter', 'Table']) expect(names).toContain(n);
    for (const n of ['Rice grain', 'Lentil', 'Mung bean']) for (const state of ['', ' home', ' wrong']) {
      const tpl = sort.objects.find((o) => o.name === n + state)!;
      expect(tpl, `template ${n}${state}`).toBeDefined();
      expect(tpl.visible).toBe(false);
      expect(tpl.render?.batch, `${n}${state} batches with its look-alikes`).toBe(true);
    }
    // Sorted grains glow (material glow picked up by the bloom), and the bloom is on.
    expect(sort.objects.find((o) => o.name === 'Rice grain home')!.render?.material?.emissive).toMatch(/^#/);
    expect(sort.objects.find((o) => o.name === 'Rice grain')!.render?.material?.emissive).toBeUndefined();
    expect(sort.post?.enabled).toBe(true);
    // The script never recolours a grain (that would give each its own material and break the batch).
    expect(GRAIN_SORT_SOURCE).not.toMatch(/g\.a\.setColor|setMaterial/);
    expect(sort.objects.find((o) => o.name === 'Sorter')!.behaviours[0].kind).toBe('script');
    expect(sort.objects.find((o) => o.camera?.main)!.camera!.ortho).toBe(true);
    expect(sort.rules.some((r) => r.name === 'Level over')).toBe(true);
    // The results screen picks one row of stars and the leading button by the stars variable.
    const res = p.screens.find((x) => x.name === 'Results screen')!;
    const shown = (stars: number) => res.elements.filter((e) => !e.showWhen || (e.showWhen.op === 'eq' ? stars === e.showWhen.value : stars >= Number(e.showWhen.value)));
    for (let n = 0; n <= 3; n++) {
      const rows = shown(n).filter((e) => /[★☆]/.test(e.text ?? ''));
      expect(rows.map((e) => e.text)).toEqual(['★'.repeat(n) + '☆'.repeat(3 - n)].map((r) => r.split('').join(' ')));
    }
    expect(shown(0).filter((e) => e.type === 'button').map((e) => e.text)).toEqual(['Try again', 'Menu']);
    expect(shown(2).filter((e) => e.type === 'button').map((e) => e.text)).toEqual(['Next level', 'Try again', 'Menu']);
    // A few hundred grains at most, for phones.
    expect(GRAIN_SORT_SOURCE).toMatch(/counts: \[90, 80, 70\]/);
  });
});

describe('Grain Sort script, headless', () => {
  it.each([[1, 110, 2], [2, 180, 2], [3, 240, 3]])('level %i spawns %i grains in a heap without overlaps and %i bowls', (level, count, bowls) => {
    const { f, st } = start(level);
    expect(st.grains.length).toBe(count);
    expect(st.bowls.length).toBe(bowls);
    expect(f.spawned.filter((a) => /bowl$/.test(a.name)).length).toBe(bowls);
    expect(minGap(st)).toBeGreaterThan(0.8);
    expect(st.grains.every((g) => g.state === 'loose')).toBe(true);
    // Everything starts on the visible table.
    for (const g of st.grains) { expect(Math.abs(g.x)).toBeLessThan(3.3); expect(g.y).toBeLessThan(5.3); expect(g.y).toBeGreaterThan(-6.6); }
    expect(f.vars.get('timeLeft')).toBeGreaterThan(60);
  });

  it('pushes grains out of the way of the chopsticks and keeps them apart', () => {
    const g = start(1);
    const before = g.st.grains.map((x) => [x.x, x.y]);
    g.drag([-2.5, 1.0], [2.5, 1.0]);
    const moved = g.st.grains.filter((x, i) => Math.hypot(x.x - before[i][0], x.y - before[i][1]) > 0.05).length;
    expect(moved).toBeGreaterThan(20);
    // The path the tips took is swept nearly clean.
    const inPath = (pts: number[][]) => pts.filter(([x, y]) => Math.abs(y - 1.0) < 0.1 && Math.abs(x) < 2.3).length;
    expect(inPath(before)).toBeGreaterThan(10);
    expect(inPath(g.st.grains.map((x) => [x.x, x.y]))).toBeLessThan(inPath(before) * 0.25);
    expect(minGap(g.st)).toBeGreaterThan(0.6);
    // The chopsticks follow the tips.
    expect(g.f.named.get('Chopstick A')!.pos[0]).toBeGreaterThan(2);
  });

  it('a patient player sorts level 1 fully, with sparkles, and the level ends by itself', () => {
    const g = start(1);
    bot(g, 400);
    g.run(3);
    const { f, st } = g;
    expect(st.over).toBe(true);
    expect(f.vars.get('resultTitle')).toBe('All sorted!');
    expect(Number(f.vars.get('accuracy'))).toBe(100);
    expect(f.vars.get('stars')).toBe(3);
    expect(f.vars.get('levelDone')).toBe(1);
    expect(Number(f.vars.get('best1'))).toBe(f.vars.get('stars'));
    expect(f.bursts()).toBeGreaterThan(10);
    expect(f.sounds).toContain('pop');
    // Sorted grains wear the bright, glowing look: a copy of the "home" template, the loose copy gone.
    const home = st.grains.find((x) => x.state === 'home')!;
    expect(home.a.name).toBe(home.k === 0 ? 'Rice grain home' : 'Lentil home');
    expect(home.a.dead).toBe(false);
    const live = f.spawned.filter((a) => !a.dead && /^(Rice grain|Lentil|Mung bean)( home| wrong)?$/.test(a.name));
    expect(live.length, 'one live copy per grain').toBe(st.grains.length);
  }, 30000);

  it('the three-kind level can be played to stars in time', () => {
    const g = start(3);
    bot(g, 400);
    g.run(3);
    expect(g.st.over).toBe(true);
    expect(Number(g.f.vars.get('stars'))).toBeGreaterThanOrEqual(1);
    expect(g.f.vars.get('levelDone')).toBe(1);
  }, 180000);   // 240 grains for minutes of play: about 5 s alone, far slower on a busy machine

  it('counts grains in the wrong bowl against you', () => {
    const g = start(1);
    const rice = g.st.grains.find((x) => x.k === 0)!;
    const lentilBowl = g.st.bowls[1];
    rice.x = lentilBowl[0]; rice.y = lentilBowl[1];
    g.run(0.2);
    expect(rice.state).toBe('wrong');
    expect(g.f.vars.get('wrong')).toBeGreaterThanOrEqual(1);
    expect(rice.a.name).toBe('Rice grain wrong');
    g.f.vars.set('finish', true);
    g.run(0.1);
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('resultTitle')).toBe('Done');
    expect(g.f.vars.get('stars')).toBe(0);
  });

  it('ends when the clock runs out', () => {
    const g = start(1);
    g.run(91);
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('resultTitle')).toBe("Time's up");
    expect(g.f.vars.get('timeLeft')).toBe(0);
    g.run(2.5);
    expect(g.f.vars.get('levelDone')).toBe(1);
  });

  it('wraps an unknown level back to level 1', () => {
    const g = start(4);
    expect(g.f.vars.get('level')).toBe(1);
    expect(g.st.grains.length).toBe(110);
  });
});

describe('Grain Sort in a game feed', () => {
  it('the preview card sorts grains by itself and ignores touches', () => {
    const g = start(1, 'preview');
    g.inst.on?.('pointerDown', { x: 0, y: 0, world: [0, 0, 0] });
    expect((g.st as unknown as { down: boolean }).down).toBe(false);
    g.run(30);
    expect(g.st.correct).toBeGreaterThan(15);
    expect(Number(g.f.vars.get('grainsSorted'))).toBe(g.st.correct);
  });

  it('in play the score counts every grain sorted over the levels of the run', () => {
    const first = start(1, 'play', { grainsSorted: 99 });
    expect(first.f.vars.get('grainsSorted')).toBe(0);
    const g = start(2, 'play', { grainsSorted: 40 });
    bot(g, 30);
    expect(g.st.correct).toBeGreaterThan(0);
    expect(g.f.vars.get('grainsSorted')).toBe(40 + g.st.correct);
    // Outside a feed nothing is counted.
    const plain = start(1);
    bot(plain, 10);
    expect(plain.f.vars.get('grainsSorted')).toBeUndefined();
  });

  it('a level that ends in a feed goes to the next by rules (no Results scene); no stars or level 2 ends the run', () => {
    const p = grainSortProject();
    const sort = p.scenes.find((s) => s.name === 'Sort')!;
    const byName = (n: string) => sort.rules.find((r) => r.name === n)!;
    expect(byName('Level over').when.some((c) => c.params.name === 'feedMode' && c.params.op === 'eq' && c.params.value === '')).toBe(true);
    expect(byName('Feed run over').then.map((a) => a.type)).toEqual(['endRun']);
    expect(byName('Feed last level').then.map((a) => a.type)).toEqual(['endRun']);
    expect(byName('Feed last level').when.find((c) => c.params.name === 'level')!.params.value).toBe(2);
    expect(byName('Feed next level').then.map((a) => a.type)).toEqual(['levelDone', 'setVar', 'addVar', 'restartScene']);
    expect(byName('Feed next level').then[0].params).toEqual({ level: 'level', score: 'grainsSorted' });
    // The end rules come before the one that moves the level on.
    const order = sort.rules.map((r) => r.name);
    expect(order.indexOf('Feed last level')).toBeLessThan(order.indexOf('Feed next level'));
  });

  it('the gallery example carries its feed setup', () => {
    const p = EXAMPLES.find((e) => e.id === 'grainsort')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Sort', set: { level: 1 } }, preview: { scene: 'Sort', autoplay: 'none' }, score: 'grainsSorted', verticalInput: true });
    expect(p.settings.feed!.results).toBeUndefined();
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
