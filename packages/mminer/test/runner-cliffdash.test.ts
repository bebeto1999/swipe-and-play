/**
 * Cliff Dash: the path (the same simulation the play script runs) never runs over itself, keeps its
 * hazards far enough apart and away from the corners for the speed it will be run at, and a bot
 * that turns at the corners, jumps gaps and roots, slides under branches and leans past rocks runs
 * past 3 km on several seeds while the speed ramps to the top; a runner who does nothing goes over
 * the edge at the first corner; a trip brings the boulder close and a second trip gets you caught;
 * leaning grabs the edge coins; shields and magnets work; and the play script runs headless against
 * the stand-in engine, from swipes to the results screen and a saved best.
 */
import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../src/examples';
import { CLIFF_CORE, CLIFF_PLAY_SOURCE, cliffDashProject } from '../src/examples/runner/cliffdash';
import { compileScript } from '../src/runtime/scripts';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';
import { projectProblems } from './helpers/project-check';

interface Obs { type: string; s: number; depth: number; side?: number; lat0?: number; lat1?: number; hit: boolean }
interface Coin { s: number; lat: number; y: number; got: boolean }
interface Seg { id: number; x0: number; z0: number; h: number; n: number; len: number; end: string; distAt: number; gaps: number[]; obs: Obs[]; coins: Coin[]; items: Array<Coin & { type: string }>; branches: Seg[] | null; chosen?: number }
interface Run {
  segs: Seg[]; cur: number; t: number; dist: number; s: number; lat: number; leanT: number; y: number; vy: number; grounded: boolean; falling: boolean;
  slideT: number; v: number; turns: number; stumbleT: number; chase: number; magnetT: number; shieldT: number; coins: number; over: boolean; why: string;
  events: Array<{ e: string; [k: string]: unknown }>;
}
interface Input { turn?: number; jump?: boolean; slide?: boolean; lean?: number }
interface Core {
  DT: number; C: number; HALF: number; V0: number; VMAX: number; JUMP_V: number; G: number; CHASE_NEAR: number; CHASE_FAR: number; STUMBLE_T: number; D: number[][];
  newRun(seed: number): Run; stepRun(st: Run, inp: Input): void; speedAt(d: number): number; lastCell(n: number, v: number): number; hazardSpace(v: number): number;
  scoreOf(st: Run): number; medalFor(score: number): number; inTurnZone(st: Run): boolean;
}
const core = new Function(`${CLIFF_CORE}; return { DT, C, HALF, V0, VMAX, JUMP_V, G, CHASE_NEAR, CHASE_FAR, STUMBLE_T, D, newRun, stepRun, speedAt, lastCell, hazardSpace, scoreOf, medalFor, inTurnZone };`)() as Core;
const seg = (st: Run) => st.segs[st.cur];

/** A careful runner: turns at every corner (forks: alternately), jumps gaps and roots, slides branches, leans past rocks and towards coins. */
function bot(st: Run, opts: { coins?: boolean; forks?: number } = {}): Input {
  const g = seg(st), inp: Input = {};
  if (g.len - st.s < 4) inp.turn = g.end === 'T' ? ((opts.forks ?? 1) * (g.id % 2 ? 1 : -1)) : g.end === 'R' ? 1 : -1;
  let lean: number | null = null;
  for (const o of g.obs) {
    if (o.hit) continue;
    const ahead = o.s - st.s;
    if (o.type === 'branch' && ahead > 0 && ahead < 2.4 && st.slideT < 0.1) inp.slide = true;
    if (o.type === 'root' && ahead > 0 && ahead < st.v * 0.33) inp.jump = true;
    if (o.type === 'rock' && ahead > -1.2 && ahead < 14) lean = -(o.side ?? 1);
  }
  for (const k of g.gaps) { const ahead = k * core.C - core.HALF - st.s; if (ahead > -0.2 && ahead < 0.6) inp.jump = true; }
  if (lean === null && opts.coins !== false) {
    const c = g.coins.filter((x) => !x.got && x.s > st.s && x.s - st.s < 10 && x.y < 1.5).sort((a, b) => a.s - b.s)[0];
    if (c) lean = Math.sign(c.lat);
  }
  inp.lean = lean ?? 0;
  return inp;
}

function play(seed: number, meters: number, opts: { coins?: boolean; forks?: number } = {}) {
  const st = core.newRun(seed);
  let maxV = 0, steps = 0;
  const seen: Seg[] = [];
  while (!st.over && st.dist < meters && steps < 60 * 600) {
    core.stepRun(st, bot(st, opts));
    maxV = Math.max(maxV, st.v);
    steps++;
  }
  for (const g of st.segs) { if (!seen.some((x) => x.id === g.id)) seen.push(g); if (g.branches) for (const b of g.branches) if (!seen.some((x) => x.id === b.id)) seen.push(b); }
  return { st, maxV, seen };
}

describe('Cliff Dash path', () => {
  it('never runs over itself or alongside itself, forks included', () => {
    for (const seed of [1, 2, 3, 7, 42]) {
      const { seen, st } = play(seed, 3000);
      const cells = new Map<string, number>();
      for (const g of seen) {
        const d = core.D[g.h];
        for (let k = 1; k <= g.n; k++) {
          const x = Math.round((g.x0 + d[0] * k * core.C) / core.C), z = Math.round((g.z0 + d[1] * k * core.C) / core.C);
          const key = `${x},${z}`;
          expect(cells.has(key), `seed ${seed}: segment ${g.id} cell ${k} is on segment ${cells.get(key)}`).toBe(false);
          cells.set(key, g.id);
        }
      }
      // No two cells of segments that are not neighbours (along the run, or at the same fork) touch side by side.
      const links = new Set<string>();
      const link = (a: number, b: number) => { links.add(`${a}-${b}`); links.add(`${b}-${a}`); };
      st.segs.forEach((g, i) => { if (i) link(st.segs[i - 1].id, g.id); });
      for (const g of seen) if (g.branches) { link(g.id, g.branches[0].id); link(g.id, g.branches[1].id); link(g.branches[0].id, g.branches[1].id); }
      const near = (a: number, b: number) => a === b || links.has(`${a}-${b}`);
      for (const [key, id] of cells) {
        const [x, z] = key.split(',').map(Number);
        for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
          const other = cells.get(`${x + dx},${z + dz}`);
          if (other === undefined || near(id, other)) continue;
          expect.fail(`seed ${seed}: segments ${id} and ${other} touch at ${x},${z}`);
        }
      }
    }
  });

  it('keeps hazards apart and clear of the corners for the speed they are met at, and gaps are jumpable', () => {
    for (const seed of [1, 5, 9]) {
      const { seen } = play(seed, 3200);
      for (const g of seen) {
        const v = core.speedAt(g.distAt + g.len);
        const at = [...g.gaps.map((k) => k * core.C), ...g.obs.map((o) => o.s)].sort((a, b) => a - b);
        for (let i = 1; i < at.length; i++) expect(at[i] - at[i - 1], `seed ${seed} segment ${g.id}`).toBeGreaterThanOrEqual(v * 1.1);
        for (const s of at) { expect(s).toBeGreaterThanOrEqual(3 * core.C); expect(s).toBeLessThanOrEqual(core.lastCell(g.n, v) * core.C); }
        // A jump at the slowest speed clears a gap cell with room to spare.
        expect(core.V0 * 2 * core.JUMP_V / core.G).toBeGreaterThan(core.C + 2);
        // Every corner leaves room to turn after landing from the last jump.
        if (at.length) expect(g.len - at[at.length - 1]).toBeGreaterThan(v * 0.8);
        for (const c of g.coins) expect(c.s).toBeLessThan(g.len - Math.max(6, v * 0.6));
      }
      expect(seen.some((g) => g.end === 'T')).toBe(true);
      expect(seen.some((g) => g.gaps.length) && seen.some((g) => g.obs.some((o) => o.type === 'branch')) && seen.some((g) => g.obs.some((o) => o.type === 'rock'))).toBe(true);
    }
  });
});

describe('Cliff Dash run, headless', () => {
  for (const seed of [1, 2, 3, 11, 99]) {
    it(`a careful runner gets past 3 km on seed ${seed}, speeding up to the top`, () => {
      const { st, maxV } = play(seed, 3100, { forks: seed % 2 ? 1 : -1 });
      expect(st.over, `seed ${seed}: ${st.why} at ${Math.round(st.dist)} m on segment ${seg(st).id} (s ${st.s.toFixed(1)})`).toBe(false);
      expect(st.dist).toBeGreaterThanOrEqual(3100);
      expect(maxV).toBeCloseTo(core.VMAX, 5);
      expect(st.turns).toBeGreaterThan(40);
      expect(st.coins).toBeGreaterThan(60);
      expect(core.medalFor(core.scoreOf(st))).toBe(3);
    });
  }

  it('a runner who does nothing runs off the first corner', () => {
    const st = core.newRun(4);
    for (let i = 0; i < 60 * 20 && !st.over; i++) core.stepRun(st, {});
    expect(st.over).toBe(true);
    expect(st.why).toBe('fell');
    expect(st.cur).toBe(0);
    expect(st.dist).toBeLessThan(seg(st).len + 6);
    expect(core.medalFor(core.scoreOf(st))).toBe(0);
  });

  it('starts at 9 m/s and ramps up with distance; turning at the wrong corner side does nothing', () => {
    expect(core.speedAt(0)).toBe(core.V0);
    expect(core.speedAt(1300)).toBeGreaterThan(13);
    expect(core.speedAt(5000)).toBe(core.VMAX);
    const st = core.newRun(4);
    const g = seg(st);
    const wrong = g.end === 'R' ? -1 : 1;
    let said = false;
    for (let i = 0; i < 60 * 8 && !st.over; i++) {
      core.stepRun(st, g.len - st.s < 1.2 && !said ? { turn: wrong } : {});
      if (st.events.some((e) => e.e === 'wrongWay')) said = true;
      st.events.length = 0;
    }
    expect(said).toBe(true);
    expect(st.why).toBe('fell');
  });

  it('turns keep the runner in place and point it down the new straight', () => {
    const st = core.newRun(4);
    while (seg(st).len - st.s > 1) core.stepRun(st, { lean: 0.5 });
    const g = seg(st);
    const before = [g.x0 + core.D[g.h][0] * st.s + core.D[(g.h + 1) % 4][0] * st.lat, g.z0 + core.D[g.h][1] * st.s + core.D[(g.h + 1) % 4][1] * st.lat];
    core.stepRun(st, { turn: g.end === 'R' ? 1 : -1 });
    const n = seg(st);
    expect(n.id).not.toBe(g.id);
    expect(n.h).toBe((g.h + (g.end === 'R' ? 1 : 3)) % 4);
    const after = [n.x0 + core.D[n.h][0] * st.s + core.D[(n.h + 1) % 4][0] * st.lat, n.z0 + core.D[n.h][1] * st.s + core.D[(n.h + 1) % 4][1] * st.lat];
    expect(Math.hypot(after[0] - before[0], after[1] - before[1])).toBeLessThan(st.v * core.DT + 0.2);
    expect(st.grounded).toBe(true);
  });

  it('a gap you do not jump is a fall, a branch you do not slide under is a crash', () => {
    const a = core.newRun(8);
    for (let i = 0; i < 60; i++) core.stepRun(a, {});
    seg(a).gaps.push(Math.round(a.s / core.C) + 2);
    for (let i = 0; i < 120 && !a.over; i++) core.stepRun(a, {});
    expect(a.why).toBe('fell');
    const b = core.newRun(8);
    for (let i = 0; i < 60; i++) core.stepRun(b, {});
    seg(b).obs.push({ type: 'branch', s: b.s + 3, depth: 0.6, hit: false });
    for (let i = 0; i < 60 && !b.over; i++) core.stepRun(b, {});
    expect(b.why).toBe('crash');
    // Sliding under it, and jumping the gap, is fine.
    const c = core.newRun(8);
    for (let i = 0; i < 60; i++) core.stepRun(c, {});
    seg(c).obs.push({ type: 'branch', s: c.s + 3, depth: 0.6, hit: false });
    seg(c).gaps.push(Math.round((c.s + 12) / core.C));
    for (let i = 0; i < 120 && !c.over; i++) core.stepRun(c, bot(c));
    expect(c.over).toBe(false);
    expect(c.dist).toBeGreaterThan(20);
  });

  it('a trip brings the boulder close; a second trip before it falls back is the end; later it is just a trip again', () => {
    // The careful runner steers; the roots and rocks below are dropped right at its feet, too late to dodge.
    const go = (x: Run, frames: number) => { for (let i = 0; i < frames && !x.over; i++) core.stepRun(x, bot(x)); };
    const st = core.newRun(6);
    go(st, 60 * 3.5);
    expect(st.chase).toBeGreaterThan(5);                 // falling back after the start
    seg(st).obs.push({ type: 'root', s: st.s + 0.3, depth: 0.5, hit: false });
    const v = core.speedAt(st.dist);
    go(st, 2);
    expect(st.stumbleT).toBeGreaterThan(0);
    expect(st.v).toBeLessThan(v);
    go(st, 90);
    expect(st.chase).toBeLessThan(core.CHASE_NEAR + 0.5);
    seg(st).obs.push({ type: 'root', s: st.s + 0.3, depth: 0.5, hit: false });
    go(st, 2);
    expect(st.why).toBe('caught');
    expect(st.chase).toBe(0);
    // After the boulder falls back a trip is only a trip.
    const t = core.newRun(6);
    go(t, 60 * 3);
    t.lat = 0; t.leanT = 0;
    seg(t).obs.push({ type: 'rock', s: t.s + 0.2, side: 1, depth: 1, lat0: 0.05, lat1: 1.6, hit: false });
    go(t, 1);
    expect(t.stumbleT).toBeGreaterThan(0);
    expect(t.lat).toBeLessThan(0);                       // pushed off the rock's side
    go(t, 60 * (core.STUMBLE_T + 0.5));
    expect(t.over).toBe(false);
    expect(t.stumbleT).toBe(0);
    expect(t.chase).toBeGreaterThan(core.CHASE_NEAR);
    seg(t).obs.push({ type: 'root', s: t.s + 0.3, depth: 0.5, hit: false });
    go(t, 2);
    expect(t.stumbleT).toBeGreaterThan(0);
    expect(t.over).toBe(false);
  });

  it('jumping clears a root, and a shield takes a crash for you', () => {
    const st = core.newRun(6);
    for (let i = 0; i < 60; i++) core.stepRun(st, {});
    seg(st).obs.push({ type: 'root', s: st.s + st.v * 0.3, depth: 0.5, hit: false });
    core.stepRun(st, { jump: true });
    for (let i = 0; i < 40; i++) core.stepRun(st, {});
    expect(st.stumbleT).toBe(0);
    st.shieldT = 10;
    seg(st).obs.push({ type: 'branch', s: st.s + 2, depth: 0.6, hit: false });
    for (let i = 0; i < 30; i++) core.stepRun(st, {});
    expect(st.over).toBe(false);
    expect(st.shieldT).toBe(0);
  });

  it('leaning grabs the coins on the edge; without leaning you miss them; a magnet pulls them all in', () => {
    const run = (lean: number) => { const st = core.newRun(3); while (st.s < 30) core.stepRun(st, { lean: st.s > 18 ? lean : 0 }); return st; };
    const edge = core.newRun(3).segs[0].coins.filter((c) => c.lat > 0.5).length;
    expect(edge).toBeGreaterThanOrEqual(3);
    const centre = run(0), leaned = run(1);
    expect(leaned.coins - centre.coins).toBe(edge);
    const m = core.newRun(3);
    m.magnetT = 20;
    while (m.s < 30) core.stepRun(m, {});
    expect(m.coins).toBe(m.segs[0].coins.length);
  });

  it('a sideways swipe means "turn" only near a corner', () => {
    const st = core.newRun(3);
    expect(core.inTurnZone(st)).toBe(false);
    while (seg(st).len - st.s > 8) core.stepRun(st, {});
    expect(core.inTurnZone(st)).toBe(true);
  });
});

describe('Cliff Dash play script, headless', () => {
  function start(vars: Record<string, number | string | boolean> = {}) {
    const f = fakeGame({ best: 0, bank: 0, runs: 0, saveTick: 0, hint: true, ...vars });
    for (const n of ['Chaser', 'Chaser stone', 'Shield bubble', 'Mist', 'Spires']) f.named.set(n, new FakeActor(n));
    const me = new FakeActor('Runner');
    f.named.set('Runner', me);
    const s = runScript(CLIFF_PLAY_SOURCE, 'Cliff run', f, me, { seed: 5 });
    s.start();
    const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
    return { f, s, st: s.state, frame, me };
  }

  it('lays the path from templates, runs, turns on a swipe at the corner and keeps the camera behind', () => {
    const { f, s, st, frame, me } = start();
    const run = st.run as Run;
    expect(f.spawned.some((a) => a.name.startsWith('Stone'))).toBe(true);
    expect(f.spawned.some((a) => a.name.startsWith('Corner stone'))).toBe(true);
    expect(me.clip).toBe('run-sprint');
    for (let i = 0; i < 60; i++) frame();
    expect(run.dist).toBeGreaterThan(8);
    expect(f.vars.get('meters')).toBe(Math.floor(run.dist));
    // A swipe up jumps; a swipe down slides.
    s.on('swipe', { dirX: 0, dirY: -1, speed: 900 });
    frame();
    expect(run.y).toBeGreaterThan(0);
    expect(f.sounds).toContain('jump');
    for (let i = 0; i < 50; i++) frame();
    s.on('swipe', { dirX: 0.1, dirY: 0.99, speed: 900 });
    frame();
    expect(run.slideT).toBeGreaterThan(0);
    // A sideways swipe on the straight leans; at the corner it turns.
    s.on('pointerDown', { x: 200, y: 600 });
    s.on('swipe', { dirX: 1, dirY: 0, speed: 900 });
    for (let i = 0; i < 10; i++) frame();
    expect(run.leanT).toBe(1);
    while (seg(run).len - run.s > 3 && !run.over) frame();
    const g = seg(run);
    s.on('swipe', { dirX: g.end === 'R' ? 1 : -1, dirY: 0, speed: 900 });
    for (let i = 0; i < 30; i++) frame();
    expect(run.over).toBe(false);
    expect(run.turns).toBe(1);
    // The camera sits behind and above the runner.
    const cam = f.named.get('Camera')!;
    expect(cam.y).toBeGreaterThan(3);
    expect(Math.hypot(cam.x - me.x, cam.z - me.z)).toBeGreaterThan(4);
    expect(Math.hypot(cam.x - me.x, cam.z - me.z)).toBeLessThan(9);
    // Pieces left behind are recycled.
    for (let i = 0; i < 60 * 3; i++) frame();
    expect(f.spawned.filter((a) => !a.visible).length).toBeGreaterThan(5);
  });

  it('runs to the end on its own, shows the results and saves the best and the coins', () => {
    const { f, st, frame } = start({ best: 5, bank: 12 });
    for (let i = 0; i < 60 * 30 && !f.screens.has('Results'); i++) frame();
    const run = st.run as Run;
    expect(run.over).toBe(true);
    expect(run.why).toBe('fell');
    expect(f.screens.has('Results')).toBe(true);
    expect(f.vars.get('best')).toBe(core.scoreOf(run));
    expect(f.vars.get('bank')).toBe(12 + run.coins);
    expect(f.vars.get('newBest')).toBe(true);
    expect(f.vars.get('saveTick')).toBe(1);
    expect(f.vars.get('resultTitle')).toBe('Over the edge!');
    expect(f.sounds.some((x) => x.startsWith('note:'))).toBe(true);   // the coins played their tune
  });
});

describe('Cliff Dash project', () => {
  const p = cliffDashProject();

  it('is a valid 3D project with a menu and a play scene, saving best, coins and runs', () => {
    expect(p.example).toBe('cliffdash');
    expect(p.name).toBe('Cliff Dash');
    expect(p.mode).toBe('3d');
    expect(projectProblems(p)).toEqual([]);
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Play']);
    expect(p.scenes.find((s) => s.id === p.start)!.name).toBe('Menu');
    for (const n of ['best', 'bank', 'runs']) expect(p.variables.find((v) => v.name === n)?.saved).toBe(true);
    expect(p.screens.map((s) => s.name)).toEqual(expect.arrayContaining(['Run HUD', 'Pause', 'Results', 'Menu screen']));
    expect(p.assets.some((a) => a.meta.url === 'library/pack/hero-rigged.glb')).toBe(true);
    for (const s of p.scripts) expect(compileScript(s).error, s.name).toBeUndefined();
  });

  it('has every template the script spawns, hidden, and the runner with the script', () => {
    const play = p.scenes.find((s) => s.name === 'Play')!;
    const names = new Set([...CLIFF_PLAY_SOURCE.matchAll(/put\("([^"]+)"/g)].map((m) => m[1]));
    for (const n of ['Stone', 'Stone dark', 'Corner stone', 'Pillar', 'Broken lip', 'Branch', 'Root', 'Rock', 'Coin', 'Magnet orb', 'Shield orb', 'Tree ledge', 'Crystal ledge']) names.add(n);
    for (const n of names) {
      const o = play.objects.find((x) => x.name === n);
      expect(o, n).toBeDefined();
      expect(o!.visible, `${n} is a hidden template`).toBe(false);
    }
    const runner = play.objects.find((o) => o.name === 'Runner')!;
    expect(runner.kind).toBe('model');
    expect(runner.behaviours[0].name).toBe('Cliff run');
    for (const n of ['Chaser', 'Chaser stone', 'Shield bubble', 'Mist', 'Spires']) expect(play.objects.some((o) => o.name === n), n).toBe(true);
  });
});

// ---------- in a game feed (Swipe & Play) ----------

describe('Cliff Dash in a game feed', () => {
  function start(mode: 'play' | 'preview') {
    const f = fakeGame({ best: 0, bank: 0, runs: 0, saveTick: 0, hint: false });
    f.feed.mode = mode;
    for (const n of ['Chaser', 'Chaser stone', 'Shield bubble', 'Mist', 'Spires']) f.named.set(n, new FakeActor(n));
    const me = new FakeActor('Runner');
    f.named.set('Runner', me);
    const s = runScript(CLIFF_PLAY_SOURCE, 'Cliff run', f, me, { seed: 5 });
    s.start();
    const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
    return { f, s, st: s.state, frame, me };
  }

  it('the preview runs itself: the careful bot turns the corners and jumps the gaps with no input', () => {
    const { f, st, frame } = start('preview');
    const run = st.run as Run;
    for (let i = 0; i < 60 * 25 && !run.over; i++) frame();
    expect(run.over).toBe(false);
    expect(run.turns).toBeGreaterThan(2);
    expect(run.dist).toBeGreaterThan(150);
    expect(f.vars.get('hint')).toBe(false);   // no swipe hint in a feed
  });

  it('the preview ignores touches and keys', () => {
    const { s, st, frame } = start('preview');
    for (let i = 0; i < 30; i++) frame();
    st.input = {};
    s.on('swipe', { dirX: 1, dirY: 0, speed: 900 });
    s.on('pointerDown', { x: 100, y: 100 });
    s.on('pointerMove', { x: 300, y: 100 });
    s.on('tapAnywhere', null);
    s.on('keyDown', 'ArrowUp');
    expect(st.input).toEqual({});
  });

  it('feed play: a tap high jumps, a tap low slides, sideways drags lean; a cancelled release does nothing', () => {
    const { f, s, st, frame } = start('play');
    const run = st.run as Run;
    // The start lines stand at the screen's foot for a moment (shown by the variable "tips").
    const tip = cliffDashProject().screens.flatMap((x) => x.elements).find((e) => /Tap high/.test(e.text ?? ''));
    expect(tip?.showWhen).toEqual({ name: 'tips', op: 'eq', value: true });
    expect(f.vars.get('tips')).toBe(true);
    expect(f.vars.get('hint')).toBe(false);
    for (let i = 0; i < 40; i++) frame();
    s.on('pointerDown', { x: 195, y: 100 });
    s.on('pointerUp', { x: 195, y: 100, cancelled: true });
    expect(st.input).toEqual({});
    s.on('pointerDown', { x: 195, y: 100 });
    s.on('tapAnywhere', null);
    expect(st.input.jump).toBe(true);
    frame();
    expect(run.y).toBeGreaterThan(0);
    for (let i = 0; i < 50; i++) frame();
    s.on('pointerDown', { x: 195, y: 700 });
    s.on('tapAnywhere', null);
    frame();
    expect(run.slideT).toBeGreaterThan(0);
    s.on('pointerDown', { x: 150, y: 600 });
    s.on('pointerMove', { x: 300, y: 605 });
    expect(st.input.lean).toBeGreaterThan(0);
  });

  it("feed play: a fall ends the run at the Results screen (the feed's end card)", () => {
    const { f, st, frame } = start('play');
    for (let i = 0; i < 60 * 30 && !f.screens.has('Results'); i++) frame();
    expect((st.run as Run).over).toBe(true);
    expect(f.screens.has('Results')).toBe(true);
    expect(f.vars.get('score')).toBe(core.scoreOf(st.run as Run));
  });

  it('the gallery example carries its feed setup', () => {
    const p = EXAMPLES.find((e) => e.id === 'cliffdash')!.make();
    const feed = p.settings.feed!;
    expect(feed.play?.scene).toBe('Play');
    expect(feed.preview).toMatchObject({ scene: 'Play', autoplay: 'none' });
    expect(feed.results?.screens).toEqual(['Results']);
    expect(feed.score).toBe('score');
    expect(feed.verticalInput).toBe(true); // drag mode since 2026-12-22: the feed holds still while it plays
    expect(p.scenes.some((sc) => sc.name === 'Play')).toBe(true);
    expect(p.screens.some((sc) => sc.name === 'Results')).toBe(true);
    expect(feed.palette).toHaveLength(6);
  });
});
