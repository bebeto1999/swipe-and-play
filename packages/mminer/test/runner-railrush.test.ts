/**
 * Rail Rush: the yard generator always leaves a way through (a track you can run on foot in every
 * block, ramps that lead onto wagon roofs, express trains on a kept-clear track); the simulation the
 * play script runs, headless: a bot that looks ahead and swipes survives a long run and scores, a
 * player who never swipes crashes early; jump, roll, lane bumps, ramps and roofs, the magnet, the
 * jetpack, the hoverboard and the multiplier behave; the speed ramps up; the play script runs against
 * a stand-in engine through to the results; the project is valid and has every template it spawns.
 */
import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../src/examples';
import { RAIL, RAIL_CORE, RAIL_PLAY_SOURCE, MENU_STAGE_SOURCE, MEDALS, railRushProject } from '../src/examples/runner/railrush';
import { compileScript } from '../src/runtime/scripts';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';
import { projectProblems } from './helpers/project-check';

interface Obs { id: number; kind: string; lane: number; z0: number; len: number; top?: number; cars?: number; ramp?: boolean; dtrig?: number; gone?: boolean }
interface World { obs: Obs[][]; all: Obs[]; movers: Obs[]; coins: Array<{ id: number; lane: number; d: number; y: number; taken: boolean; sky?: boolean }>; powers: Array<{ lane: number; d: number; kind: string; taken: boolean }>; kinds: string[][]; next: number }
interface Run {
  W: World; t: number; d: number; v: number; lane: number; x: number; y: number; vy: number; grounded: boolean; roll: number;
  jet: number; mag: number; x2: number; board: boolean; safe: number; score: number; coins: number; mult: number; over: boolean; crashed: string;
  bumps: number; events: Array<{ e: string; [k: string]: unknown }>;
}
type Input = { left?: boolean; right?: boolean; jump?: boolean; roll?: boolean } | null;
interface Core {
  DT: number; newRun(seed: number, opts?: { ready?: number; board?: boolean }): Run; stepRun(st: Run, input: Input): void; cloneRun(st: Run): Run;
  ensureGen(W: World, upto: number): void; blockStart(b: number): number; speedAt(d: number): number; laneX(l: number): number;
  probe(st: Run, lane: number, d: number, y: number, h: number): { ground: number; hit: Obs | null }; moverFront(m: Obs, d: number): number;
}
const core = new Function(`${RAIL_CORE}; return { DT, newRun, stepRun, cloneRun, ensureGen, blockStart, speedAt, laneX, probe, moverFront };`)() as Core;

const steps = (st: Run, n: number, input: Input = null) => { for (let i = 0; i < n && !st.over; i++) core.stepRun(st, i === 0 ? input : null); };
/** Runs until the runner reaches distance d (or crashes). */
const runTo = (st: Run, d: number) => { while (st.d < d && !st.over) core.stepRun(st, null); };

// ---------- a bot that looks ahead ----------

const ACTIONS: Array<[string, Input]> = [['none', null], ['left', { left: true }], ['right', { right: true }], ['jump', { jump: true }], ['roll', { roll: true }]];
const LAYER = 10, DEPTH = 6;   // decide every 1/6 s, look a second ahead

/** The first action of a sequence that survives the next second (fewest moves first), or null. */
function plan(st: Run): Input | 'dead' {
  let layer: Array<{ s: Run; first: Input; moves: number }> = [{ s: core.cloneRun(st), first: null, moves: 0 }];
  for (let depth = 0; depth < DEPTH; depth++) {
    const next = new Map<string, { s: Run; first: Input; moves: number }>();
    for (const node of layer) {
      for (const [name, inp] of ACTIONS) {
        if (name === 'jump' && !node.s.grounded) continue;
        if (name === 'roll' && node.s.roll > 0.2) continue;
        if ((name === 'left' && node.s.lane === 0) || (name === 'right' && node.s.lane === 2)) continue;
        const s = core.cloneRun(node.s);
        steps(s, LAYER, inp);
        if (s.over) continue;
        const moves = node.moves + (name === 'none' ? 0 : 1);
        const key = `${s.lane}|${Math.round(s.x * 2)}|${Math.round(s.y * 2)}|${s.grounded ? 1 : 0}|${s.roll > 0 ? 1 : 0}|${Math.round(s.vy / 4)}`;
        const had = next.get(key);
        const first = depth === 0 ? inp : node.first;
        if (!had || moves < had.moves) next.set(key, { s, first, moves });
      }
    }
    layer = [...next.values()];
    if (!layer.length) return 'dead';
  }
  // Prefer the line with the fewest moves; among those, staying on the ground near the middle.
  layer.sort((a, b) => a.moves - b.moves || Math.abs(a.s.lane - 1) - Math.abs(b.s.lane - 1));
  return layer[0].first;
}

function botRun(seed: number, toD: number, opts: { board?: boolean } = {}) {
  const st = core.newRun(seed, { ready: 0, board: opts.board });
  const counts: Record<string, number> = {};
  let inputs = 0;
  while (!st.over && st.d < toD) {
    const p = plan(st);
    const inp = p === 'dead' ? null : p;
    if (inp) inputs++;
    core.stepRun(st, inp);
    for (const ev of st.events) counts[ev.e] = (counts[ev.e] ?? 0) + 1;
    st.events.length = 0;
    for (let i = 1; i < LAYER && !st.over; i++) { core.stepRun(st, null); for (const ev of st.events) counts[ev.e] = (counts[ev.e] ?? 0) + 1; st.events.length = 0; }
  }
  return { st, counts, inputs };
}

// ---------- the yard ----------

describe('Rail Rush yard', () => {
  it('every block leaves a track you can run on foot, and contents end well before the next block', () => {
    const kinds = new Set<string>();
    for (const seed of [1, 7, 42, 999, 31337]) {
      const st = core.newRun(seed);
      core.ensureGen(st.W, core.blockStart(120));
      const W = st.W;
      expect(W.kinds.length).toBeGreaterThanOrEqual(120);
      W.kinds.forEach((k, b) => {
        expect(k.some((x) => x === 'empty' || x === 'low' || x === 'high'), `seed ${seed} block ${b}: ${k.join(',')}`).toBe(true);
      });
      for (let l = 0; l < 3; l++) for (const o of W.obs[l]) {
        const b = Math.floor((o.z0 - RAIL.first) / RAIL.block);
        expect(o.z0 + o.len, `${o.kind} at ${o.z0}`).toBeLessThanOrEqual(core.blockStart(b) + RAIL.content + 0.7);
      }
      // Ramps lead straight onto the roof of a wagon on the same track.
      for (let l = 0; l < 3; l++) W.obs[l].forEach((o, i) => {
        if (o.kind !== 'ramp') return;
        const tr = W.obs[l][i + 1];
        expect(tr.kind).toBe('train');
        expect(tr.z0).toBeCloseTo(o.z0 + o.len, 6);
        expect(tr.ramp).toBe(true);
        expect(o.top).toBe(tr.top);
      });
      // An express train's track is clear from where it is triggered to beyond its end.
      for (const m of W.movers) {
        for (const o of W.obs[m.lane]) expect(o.z0 + o.len < m.dtrig! - 5 || o.z0 > m.z0 + m.len, `express on ${m.lane} at ${m.z0} vs ${o.kind} at ${o.z0}`).toBe(true);
        const meet = (m.z0 + RAIL.moverK * m.dtrig!) / (1 + RAIL.moverK);
        expect(meet).toBeGreaterThan(m.dtrig!);
        expect(meet).toBeLessThan(m.z0);
      }
      expect(W.movers.length).toBeGreaterThan(2);
      expect(W.powers.length).toBeGreaterThan(5);
      for (const p of W.powers) kinds.add(p.kind);
      // Coins are sorted along the run (the pickup pointer relies on it).
      for (let i = 1; i < W.coins.length; i++) expect(W.coins[i].d).toBeGreaterThanOrEqual(W.coins[i - 1].d);
    }
    expect([...kinds].sort()).toEqual(['board', 'jet', 'magnet', 'x2']);
  });

  it('is the same yard for the same seed and a different one for another seed', () => {
    const a = core.newRun(5), b = core.newRun(5), c = core.newRun(6);
    for (const r of [a, b, c]) core.ensureGen(r.W, 2000);
    expect(JSON.stringify(a.W.kinds)).toBe(JSON.stringify(b.W.kinds));
    expect(JSON.stringify(a.W.kinds)).not.toBe(JSON.stringify(c.W.kinds));
  });

  it('gets harder: more wagons, barriers and express trains further on', () => {
    const st = core.newRun(3);
    core.ensureGen(st.W, core.blockStart(160));
    const busy = (from: number, to: number) => st.W.kinds.slice(from, to).flat().filter((k) => k !== 'empty').length / (to - from);
    expect(busy(100, 160)).toBeGreaterThan(busy(2, 25) + 0.4);
    expect(st.W.movers.every((m) => m.z0 > core.blockStart(7))).toBe(true);
  });
});

// ---------- the simulation ----------

describe('Rail Rush run, headless', () => {
  it('a bot that looks ahead and swipes survives a long run and scores', () => {
    for (const seed of [11, 2024, 7, 555]) {
      const { st, counts, inputs } = botRun(seed, 2600);
      expect(st.over, `seed ${seed}: crashed into ${st.crashed} at ${Math.round(st.d)} m`).toBe(false);
      expect(st.d).toBeGreaterThanOrEqual(2600);
      expect(st.v).toBe(RAIL.vmax);
      expect(st.mult).toBeGreaterThanOrEqual(7);
      expect(st.coins).toBeGreaterThan(40);
      expect(st.score).toBeGreaterThan(MEDALS.gold);
      expect(inputs).toBeGreaterThan(30);
      expect((counts.jump ?? 0) + (counts.roll ?? 0)).toBeGreaterThan(5);
      expect(counts.lane ?? 0).toBeGreaterThan(10);
      expect(counts.power ?? 0).toBeGreaterThan(0);
    }
  }, 120_000);

  it('a player who never swipes crashes early', () => {
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const st = core.newRun(seed, { ready: 0 });
      runTo(st, 3000);
      expect(st.over).toBe(true);
      expect(st.d, `seed ${seed}`).toBeLessThan(700);
      expect(['low', 'high', 'train', 'mover']).toContain(st.crashed);
      expect(st.events.some((e) => e.e === 'crash')).toBe(true);
    }
  });

  it('waits for the countdown, then speeds up with the distance', () => {
    const st = core.newRun(1);
    steps(st, 60);
    expect(st.d).toBe(0);
    expect(core.speedAt(0)).toBe(RAIL.v0);
    expect(core.speedAt(1000)).toBeGreaterThan(RAIL.v0 + 5);
    expect(core.speedAt(5000)).toBe(RAIL.vmax);
    steps(st, 30);
    expect(st.d).toBeGreaterThan(0);
  });

  it('swipes change tracks, jump clears a low barrier, roll goes under a high one, and the wrong move crashes', () => {
    // A clean stretch: drop the generated yard and put things by hand.
    const fresh = () => { const st = core.newRun(1, { ready: 0 }); const W = st.W; W.obs = [[], [], []]; W.movers = []; W.coins = []; W.powers = []; W.next = 1e6; return st; };
    const put = (st: Run, o: Partial<Obs>) => { const full = { id: 900 + st.W.obs[o.lane!].length, len: 0.6, top: RAIL.trainTop, ...o } as Obs; st.W.obs[o.lane!].push(full); st.W.obs[o.lane!].sort((a, b) => a.z0 - b.z0); return full; };
    let st = fresh();
    steps(st, 1, { left: true });
    steps(st, 30);
    expect(st.lane).toBe(0);
    expect(st.x).toBeCloseTo(-RAIL.laneW, 6);
    steps(st, 1, { left: true });
    expect(st.events.some((e) => e.e === 'bump')).toBe(true);
    expect(st.lane).toBe(0);
    // Jump a low barrier.
    st = fresh(); put(st, { kind: 'low', lane: 1, z0: 12 });
    runTo(st, 9.5); steps(st, 1, { jump: true }); runTo(st, 20);
    expect(st.over).toBe(false);
    st = fresh(); put(st, { kind: 'low', lane: 1, z0: 12 }); runTo(st, 20);
    expect(st.crashed).toBe('low');
    // Roll under a high one; rolling is no help against a low one.
    st = fresh(); put(st, { kind: 'high', lane: 1, z0: 12 });
    runTo(st, 9); steps(st, 1, { roll: true }); runTo(st, 20);
    expect(st.over).toBe(false);
    st = fresh(); put(st, { kind: 'high', lane: 1, z0: 12 });
    runTo(st, 9.5); steps(st, 1, { jump: true }); runTo(st, 20);
    expect(st.crashed).toBe('high');
    st = fresh(); put(st, { kind: 'low', lane: 1, z0: 12 });
    runTo(st, 10); steps(st, 1, { roll: true }); runTo(st, 20);
    expect(st.crashed).toBe('low');
    // A roll in the air drops you fast.
    st = fresh(); steps(st, 1, { jump: true }); steps(st, 6);
    const vy0 = st.vy; steps(st, 1, { roll: true });
    expect(st.vy).toBeLessThan(Math.min(vy0, -20));
  });

  it('a ramp leads up onto a wagon roof; you run along it, drop off its end; a wagon front without a ramp is a crash; its side bounces you back', () => {
    const fresh = () => { const st = core.newRun(1, { ready: 0 }); const W = st.W; W.obs = [[], [], []]; W.movers = []; W.coins = []; W.powers = []; W.next = 1e6; return st; };
    let st = fresh();
    st.W.obs[1].push({ id: 1, kind: 'ramp', lane: 1, z0: 10, len: RAIL.rampLen, top: RAIL.trainTop }, { id: 2, kind: 'train', lane: 1, z0: 10 + RAIL.rampLen, len: 3 * RAIL.carLen, top: RAIL.trainTop, cars: 3, ramp: true });
    runTo(st, 14);
    expect(st.y).toBeGreaterThan(1);
    expect(st.y).toBeLessThan(RAIL.trainTop);
    runTo(st, 25);
    expect(st.over).toBe(false);
    expect(st.y).toBeCloseTo(RAIL.trainTop, 6);
    expect(st.grounded).toBe(true);
    // Jumping on the roof lands back on the roof.
    steps(st, 1, { jump: true }); steps(st, 40);
    expect(st.y).toBeCloseTo(RAIL.trainTop, 6);
    runTo(st, 52);
    expect(st.over).toBe(false);
    expect(st.y).toBe(0);
    // No ramp: crash into the front.
    st = fresh();
    st.W.obs[1].push({ id: 3, kind: 'train', lane: 1, z0: 15, len: RAIL.carLen, top: RAIL.trainTop, cars: 1 });
    runTo(st, 30);
    expect(st.crashed).toBe('train');
    // Into its side: bounced back to your own track.
    st = fresh();
    st.W.obs[0].push({ id: 4, kind: 'train', lane: 0, z0: 5, len: 3 * RAIL.carLen, top: RAIL.trainTop, cars: 3 });
    runTo(st, 10);
    steps(st, 1, { left: true }); steps(st, 20);
    expect(st.lane).toBe(1);
    expect(st.bumps).toBe(1);
    expect(st.over).toBe(false);
  });

  it('an express train comes towards you once you are near and crashes you if you stay on its track', () => {
    const st = core.newRun(1, { ready: 0 }); const W = st.W; W.obs = [[], [], []]; W.coins = []; W.powers = []; W.next = 1e6;
    W.movers = [{ id: 7, kind: 'mover', lane: 1, z0: 200, len: RAIL.locoLen + RAIL.carLen, top: RAIL.trainTop, dtrig: 110 }];
    runTo(st, 100);
    expect(core.moverFront(W.movers[0], st.d)).toBe(200);
    runTo(st, 120);
    expect(core.moverFront(W.movers[0], st.d)).toBeLessThan(200);
    runTo(st, 200);
    expect(st.crashed).toBe('mover');
    expect(st.d).toBeCloseTo((200 + RAIL.moverK * 110) / (1 + RAIL.moverK), 0);
    // Step aside in time and it goes by.
    const s2 = core.newRun(1, { ready: 0 }); const W2 = s2.W; W2.obs = [[], [], []]; W2.coins = []; W2.powers = []; W2.next = 1e6;
    W2.movers = [{ id: 7, kind: 'mover', lane: 1, z0: 200, len: RAIL.locoLen + RAIL.carLen, top: RAIL.trainTop, dtrig: 110 }];
    runTo(s2, 140); steps(s2, 1, { right: true }); runTo(s2, 220);
    expect(s2.over).toBe(false);
  });

  it('coins score with the multiplier; the magnet pulls them in from the other tracks; 2× doubles', () => {
    const fresh = () => { const st = core.newRun(1, { ready: 0 }); const W = st.W; W.obs = [[], [], []]; W.movers = []; W.coins = []; W.powers = []; W.next = 1e6; return st; };
    let st = fresh();
    st.W.coins.push({ id: 1, lane: 1, d: 10, y: 0.9, taken: false }, { id: 2, lane: 0, d: 12, y: 0.9, taken: false }, { id: 3, lane: 1, d: 14, y: 6, taken: false });
    runTo(st, 20);
    expect(st.coins).toBe(1);                // only the one on your track at your height
    st = fresh();
    st.W.powers.push({ lane: 1, d: 5, kind: 'magnet', taken: false } as never);
    st.W.coins.push({ id: 1, lane: 0, d: 12, y: 0.9, taken: false }, { id: 2, lane: 2, d: 14, y: 0.9, taken: false });
    runTo(st, 20);
    expect(st.mag).toBeGreaterThan(0);
    expect(st.coins).toBe(2);
    expect(st.events.filter((e) => e.e === 'coin').every((e) => e.magnet)).toBe(true);
    // Score: metres × multiplier, coins 5 × multiplier, both doubled by 2×.
    st = fresh();
    runTo(st, 100);
    const plain = st.score;
    expect(plain).toBeGreaterThan(99); expect(plain).toBeLessThan(102);
    st = fresh(); st.x2 = 100; runTo(st, 100);
    expect(st.score).toBeCloseTo(plain * 2, 0);
    st = fresh(); runTo(st, RAIL.multEvery * 2 + 1);
    expect(st.mult).toBe(3);
    expect(st.events.filter((e) => e.e === 'mult').length).toBe(2);
  });

  it('the jetpack flies you over everything along a coin trail, then lands you safely', () => {
    const st = core.newRun(77, { ready: 0 });
    runTo(st, 60);
    st.W.powers.push({ lane: st.lane, d: st.d + 3, kind: 'jet', taken: false } as never);
    st.W.powers.sort((a, b) => a.d - b.d);
    runTo(st, st.d + 6);
    expect(st.jet).toBeGreaterThan(0);
    const trail = st.W.coins.filter((c) => c.sky);
    expect(trail.length).toBeGreaterThan(20);
    for (let i = 1; i < st.W.coins.length; i++) expect(st.W.coins[i].d).toBeGreaterThanOrEqual(st.W.coins[i - 1].d);
    const c0 = st.coins;
    let maxY = 0;
    for (let i = 0; i < 60 * (RAIL.jetT - 0.3); i++) { core.stepRun(st, null); maxY = Math.max(maxY, st.y); if (i % 20 === 0) { const want = trail.find((c) => !c.taken && c.d > st.d + 2); if (want && want.lane !== st.lane) core.stepRun(st, want.lane < st.lane ? { left: true } : { right: true }); } }
    expect(st.over).toBe(false);
    expect(maxY).toBeGreaterThan(RAIL.jetY - 0.5);
    expect(st.coins - c0).toBeGreaterThan(trail.length * 0.6);
    // After it runs out: a moment of safety while falling back down.
    steps(st, 30);
    expect(st.jet).toBe(0);
    expect(st.events.some((e) => e.e === 'jetEnd')).toBe(true);
    runTo(st, st.d + 40);
    expect(st.grounded).toBe(true);
  });

  it('the hoverboard takes one crash: a barrier is knocked away, a wagon bounces you onto its roof; the next crash ends the run', () => {
    const fresh = () => { const st = core.newRun(1, { ready: 0, board: true }); const W = st.W; W.obs = [[], [], []]; W.movers = []; W.coins = []; W.powers = []; W.next = 1e6; return st; };
    let st = fresh();
    const bar = { id: 1, kind: 'low', lane: 1, z0: 10, len: 0.6 } as Obs;
    st.W.obs[1].push(bar, { id: 2, kind: 'high', lane: 1, z0: 40, len: 0.6 } as Obs);
    runTo(st, 20);
    expect(st.over).toBe(false);
    expect(st.board).toBe(false);
    expect(bar.gone).toBe(true);
    expect(st.events.some((e) => e.e === 'boardBreak')).toBe(true);
    runTo(st, 50);
    expect(st.crashed).toBe('high');
    st = fresh();
    st.W.obs[1].push({ id: 3, kind: 'train', lane: 1, z0: 15, len: 2 * RAIL.carLen, top: RAIL.trainTop, cars: 2 });
    runTo(st, 22);
    expect(st.over).toBe(false);
    expect(st.y).toBeCloseTo(RAIL.trainTop, 1);
    // A board picked up on the way works the same.
    st = core.newRun(1, { ready: 0 }); st.W.obs = [[], [], []]; st.W.movers = []; st.W.coins = []; st.W.next = 1e6;
    st.W.powers = [{ lane: 1, d: 5, kind: 'board', taken: false } as never];
    st.W.obs[1].push({ id: 4, kind: 'low', lane: 1, z0: 20, len: 0.6 } as Obs);
    runTo(st, 30);
    expect(st.over).toBe(false);
  });
});

// ---------- the play script ----------

describe('Rail run script, headless', () => {
  function start(vars: Record<string, number | string | boolean> = {}) {
    const f = fakeGame({ best: 0, bank: 0, saveTick: 0, ...vars });
    for (const n of ['Hero', 'Board', 'Jetpack', 'Magnet aura', 'Shadow', 'Ground', 'Ballast', 'Pavement left', 'Pavement right']) f.named.set(n, new FakeActor(n));
    const me = new FakeActor('Runner');
    const s = runScript(RAIL_PLAY_SOURCE, 'Rail run', f, me, { seed: 4242 });
    s.start();
    const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
    return { f, s, st: s.state, frame, me };
  }

  it('runs, takes swipes and keys, draws the yard from templates, and ends on the results with the best saved', () => {
    const { f, s, st, frame, me } = start({ best: 50, bank: 10 });
    for (let i = 0; i < 60 * 3; i++) frame();
    expect(st.run.d).toBeGreaterThan(15);
    expect(me.z).toBeCloseTo(-st.run.d, 6);
    const lane0 = st.run.lane;
    s.on('swipe', { dirX: lane0 === 0 ? 1 : -1, dirY: 0.1, speed: 900 });
    frame(); frame();
    expect(st.run.lane).not.toBe(lane0);
    s.on('swipe', { dirX: 0.05, dirY: -1, speed: 900 });
    frame();
    expect(st.run.grounded).toBe(false);                 // swipe up = jump
    for (let i = 0; i < 40; i++) frame();
    s.on('swipe', { dirX: 0, dirY: 1, speed: 900 });
    frame();
    expect(st.run.roll).toBeGreaterThan(0);               // swipe down = roll
    s.on('keyDown', 'ArrowRight'); frame();
    expect(f.sounds).toContain('jump');
    expect(f.sounds.some((x) => x.startsWith('note:'))).toBe(true);
    // Templates spawned: tracks, houses, lamps, obstacles, coins.
    const names = new Set(f.spawned.map((a) => a.name.replace(/ \d+$/, '')));
    for (const n of ['Track', 'House red', 'Lamp', 'Coin']) expect(names.has(n), n).toBe(true);
    expect(f.vars.get('score')).toBeGreaterThan(0);
    // Keep running without dodging until the crash.
    for (let i = 0; i < 60 * 90 && !st.run.over; i++) frame();
    expect(st.run.over).toBe(true);
    f.advance(2); frame();
    expect(f.screens.has('Results')).toBe(true);
    const score = Number(f.vars.get('score'));
    expect(f.vars.get('best')).toBe(Math.max(50, score));
    expect(f.vars.get('bank')).toBe(10 + st.run.coins);
    expect(Number(f.vars.get('saveTick'))).toBe(1);
    expect(String(f.vars.get('resultLine'))).toContain(' m');
    expect(f.texts.some((t) => /Crash|Bonk|Tripped/.test(t))).toBe(true);
  });

  it('recycles what is behind instead of spawning forever', () => {
    const { f, st, frame } = start();
    st.run.board = true;
    let n0 = 0;
    for (let i = 0; i < 60 * 20 && !st.run.over; i++) { frame(); if (i === 60 * 8) n0 = f.spawned.length; }
    // Spawned copies grow far slower than the distance covered.
    expect(f.spawned.length - n0).toBeLessThan(120);
    expect(Object.values(st.pool as Record<string, unknown[]>).some((p) => p.length > 0)).toBe(true);
  });
});

// ---------- the project ----------

describe('Rail Rush project', () => {
  const p = railRushProject();

  it('is a valid 3D project with a menu and a run scene, in the arcade theme', () => {
    expect(projectProblems(p)).toEqual([]);
    expect(p.example).toBe('railrush');
    expect(p.name).toBe('Rail Rush');
    expect(p.mode).toBe('3d');
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Run']);
    expect(p.settings.ui?.theme).toBe('arcade');
    expect(p.variables.filter((v) => v.saved).map((v) => v.name).sort()).toEqual(['bank', 'best']);
    for (const s of p.scripts) expect(compileScript(s).error, s.name).toBeUndefined();
    expect(MENU_STAGE_SOURCE).toContain('Menu stage');
  });

  it('has every template the script spawns, hidden, and the library hero and train', () => {
    const run = p.scenes.find((s) => s.name === 'Run')!;
    const spawned = new Set<string>(['Track', 'House red', 'House blue', 'House yellow', 'House green', 'Lamp', 'Low barrier', 'High barrier', 'Ramp',
      'Wagon teal', 'Wagon orange', 'Wagon cream', 'Express', 'Express wagon', 'Coin', 'Magnet pickup', 'Jetpack pickup', 'Board pickup', 'Double pickup']);
    for (const m of RAIL_PLAY_SOURCE.matchAll(/(?:spawn|grab\(st, game,) ?\("([^"]+)"/g)) spawned.add(m[1]);
    for (const n of spawned) {
      const o = run.objects.find((x) => x.name === n);
      expect(o, n).toBeDefined();
      expect(o!.visible, `${n} is a hidden template`).toBe(false);
    }
    for (const n of ['Runner', 'Hero', 'Board', 'Jetpack', 'Magnet aura', 'Shadow', 'Ground']) expect(run.objects.some((o) => o.name === n), n).toBe(true);
    const urls = p.assets.map((a) => String(a.meta.url));
    expect(urls).toEqual(expect.arrayContaining(['library/pack/hero-rigged.glb', 'library/models/veh-train.glb', 'library/models/city-rail-track.glb']));
    // Models stand on the ground: barriers and wagons are placed at y 0 by the script; templates are hidden out of sight.
    expect(run.objects.find((o) => o.name === 'Hero')!.parent).toBe(run.objects.find((o) => o.name === 'Runner')!.id);
  });
});

// ---------- in a game feed (Swipe & Play) ----------

describe('Rail Rush in a game feed', () => {
  function start(mode: 'play' | 'preview') {
    const f = fakeGame({ best: 0, bank: 0, saveTick: 0 });
    f.feed.mode = mode;
    for (const n of ['Hero', 'Board', 'Jetpack', 'Magnet aura', 'Shadow', 'Ground', 'Ballast', 'Pavement left', 'Pavement right']) f.named.set(n, new FakeActor(n));
    const me = new FakeActor('Runner');
    const s = runScript(RAIL_PLAY_SOURCE, 'Rail run', f, me, { seed: 4242 });
    s.start();
    const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
    return { f, s, st: s.state, frame, me };
  }

  it('the preview runs itself with the look-ahead bot: it dodges and scores with no input', () => {
    const { f, st, frame } = start('preview');
    // The same yard with nobody playing: the runner crashes somewhere along it.
    const idle = core.newRun(4242);
    while (!idle.over && idle.d < 5000) core.stepRun(idle, null);
    expect(idle.over).toBe(true);
    let moves = 0;
    for (let i = 0; i < 60 * 25 && !st.run.over; i++) { const was = `${st.run.lane}|${st.run.grounded}|${st.run.roll > 0}`; frame(); if (`${st.run.lane}|${st.run.grounded}|${st.run.roll > 0}` !== was) moves++; }
    expect(st.run.over).toBe(false);
    expect(st.run.d).toBeGreaterThan(Math.max(200, idle.d));
    expect(moves).toBeGreaterThan(2);
    expect(Number(f.vars.get('score'))).toBeGreaterThan(0);
  });

  it('the preview ignores touches and keys', () => {
    const { s, st, frame } = start('preview');
    for (let i = 0; i < 60 * 2; i++) frame();
    st.input = null;
    s.on('swipe', { dirX: 1, dirY: 0.1, speed: 900 });
    s.on('keyDown', 'ArrowLeft');
    s.on('pointerDown', { x: 100, y: 100 });
    s.on('tapAnywhere', null);
    expect(st.input).toBeNull();
  });

  it('feed play: sideways swipes switch tracks, a tap high jumps, a tap low rolls; a cancelled release does nothing', () => {
    const { f, s, st, frame } = start('play');
    // The start lines stand at the screen's foot for a moment (shown by the variable "tips").
    const tip = railRushProject().screens.flatMap((x) => x.elements).find((e) => /Tap high/.test(e.text ?? ''));
    expect(tip?.showWhen).toEqual({ name: 'tips', op: 'eq', value: true });
    expect(f.vars.get('tips')).toBe(true);
    for (let i = 0; i < 60 * 2; i++) frame();
    expect(f.vars.get('tips')).toBe(false);
    const lane0 = st.run.lane;
    s.on('swipe', { dirX: lane0 === 0 ? 1 : -1, dirY: 0.1, speed: 900 });
    frame(); frame();
    expect(st.run.lane).not.toBe(lane0);
    for (let i = 0; i < 30; i++) frame();
    // A touch the feed took (a vertical swipe): an up with cancelled, no tap.
    s.on('pointerDown', { x: 195, y: 100 });
    s.on('pointerUp', { x: 195, y: 100, cancelled: true });
    expect(st.input).toBeNull();
    s.on('pointerDown', { x: 195, y: 100 });
    s.on('tapAnywhere', null);
    expect(st.input).toEqual({ jump: true });
    frame();
    expect(st.run.grounded).toBe(false);
    for (let i = 0; i < 50; i++) frame();
    s.on('pointerDown', { x: 195, y: 700 });
    s.on('tapAnywhere', null);
    frame();
    expect(st.run.roll).toBeGreaterThan(0);
  });

  it("feed play: a crash ends the run at the Results screen (the feed's end card)", () => {
    const { f, st, frame } = start('play');
    for (let i = 0; i < 60 * 90 && !st.run.over; i++) frame();
    expect(st.run.over).toBe(true);
    f.advance(2); frame();
    expect(f.screens.has('Results')).toBe(true);
    expect(Number(f.vars.get('score'))).toBe(Math.floor(st.run.score));
  });

  it('the gallery example carries its feed setup', () => {
    const p = EXAMPLES.find((e) => e.id === 'railrush')!.make();
    const feed = p.settings.feed!;
    expect(feed.play?.scene).toBe('Run');
    expect(feed.preview).toMatchObject({ scene: 'Run', autoplay: 'none' });
    expect(feed.results?.screens).toEqual(['Results']);
    expect(feed.score).toBe('score');
    expect(feed.verticalInput).toBe(true); // drag mode since 2026-12-22: the feed holds still while it plays
    expect(p.scenes.some((sc) => sc.name === feed.play!.scene)).toBe(true);
    expect(p.screens.some((sc) => sc.name === 'Results')).toBe(true);
    expect(p.variables.some((v) => v.name === 'score')).toBe(true);
    expect(feed.palette).toHaveLength(6);
  });
});
