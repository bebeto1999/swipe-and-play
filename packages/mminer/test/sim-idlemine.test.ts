/**
 * Idle Mine: ore goes shaft crate -> elevator -> surface pile -> carrier -> cash. A busy tycoon (the
 * bot) taps, upgrades, hires managers, digs deeper and earns every star; a player who never taps
 * earns nothing; managers keep the chain running on their own and pay for the time away (capped);
 * selling a mine moves to a richer one and keeps the stars. The play script turns taps into rounds,
 * scrolls the mine by dragging, greets a returning player with the managers' pay and sells the mine
 * through the Sell / Results cards; the title demo never touches the save.
 */
import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../src/examples';
import { MINE_CORE, MINE_DATA, MINE_LAYOUT, MINE_PLAY_SOURCE, idleMineProject } from '../src/examples/sim/idlemine';
import { compileScript } from '../src/runtime/scripts';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';
import { projectProblems } from './helpers/project-check';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Mine = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const core: Record<string, (...a: any[]) => any> = new Function(`${MINE_CORE}; return { newMine, loadMine, saveText, step, tapShaft, tapElev, tapCarry, upgrade, hire, buildShaft, upCost, mgrCost, nextShaftCost, shaftRate, elevRate, carryRate, tripTime, idleRate, awayPay, starsOf, canSell, sellMine, autoMine, doMine, minersAt, perMiner, elevCap, carryCap, depthOf, CYCLE };`)();

/** A tycoon who looks at the mine every `every` seconds (taps what is idle, buys what helps). */
function play(m: Mine, seconds: number, every = 0.5, opts: Record<string, boolean> = {}) {
  for (let t = 0; t < seconds; t += every) {
    for (const a of core.autoMine(m, opts)) core.doMine(m, a);
    core.step(m, every);
    m.events = [];
  }
}

describe('Idle Mine rules', () => {
  it('a busy tycoon earns one star in a few minutes and all three in a quarter to a full hour, with managers and deeper shafts', () => {
    const m = core.newMine(0);
    let one = 0, three = 0;
    for (let min = 1; min <= 60; min++) {
      play(m, 60);
      const s = core.starsOf(m.earned);
      if (s >= 1 && !one) one = min;
      if (s >= 3 && !three) three = min;
    }
    expect(one).toBeGreaterThan(0);
    expect(one).toBeLessThanOrEqual(8);
    expect(three).toBeGreaterThanOrEqual(15);
    expect(three).toBeLessThanOrEqual(60);
    expect(m.shafts.length).toBeGreaterThanOrEqual(3);
    expect(m.elev.mgr && m.carry.mgr && m.shafts[0].mgr).toBe(true);
    expect(core.idleRate(m)).toBeGreaterThan(0);
  });

  it('a player who never taps earns nothing', () => {
    const m = core.newMine(0);
    core.step(m, 3600);
    expect(m.cash).toBe(0);
    expect(m.earned).toBe(0);
    expect(m.shafts[0].crate).toBe(0);
    expect(core.idleRate(m)).toBe(0);
    expect(core.awayPay(m, 7200)).toBe(0);
  });

  it('one round of each part moves the ore from the face to cash', () => {
    const m = core.newMine(0);
    expect(core.tapElev(m)).toBe(false);
    expect(m.events.pop()).toMatchObject({ e: 'empty', part: 'elev' });
    expect(core.tapShaft(m, 0)).toBe(true);
    expect(core.tapShaft(m, 0)).toBe(false);
    core.step(m, Number(core.CYCLE) - 0.05);
    expect(m.shafts[0].crate).toBe(0);
    core.step(m, 0.1);
    expect(m.shafts[0].crate).toBe(core.perMiner(0, 1));
    expect(m.shafts[0].t).toBe(-1);
    expect(core.tapElev(m)).toBe(true);
    core.step(m, core.tripTime(m) + 0.01);
    expect(m.shafts[0].crate).toBe(0);
    expect(m.top).toBe(3);
    expect(core.tapCarry(m)).toBe(true);
    expect(m.top).toBe(0);
    core.step(m, 2.05);
    expect(m.cash).toBe(3);
    expect(m.earned).toBe(3);
    core.step(m, 2);
    expect(m.carry.t).toBe(-1);
  });

  it('the elevator carries only its capacity, top shaft first', () => {
    const m = core.newMine(0);
    m.shafts.push({ lvl: 1, crate: 0, t: -1, mgr: false });
    m.shafts[0].crate = 15; m.shafts[1].crate = 15;
    core.tapElev(m);
    core.step(m, core.tripTime(m) + 0.01);
    expect(m.top).toBe(core.elevCap(1));
    expect(m.shafts[0].crate).toBe(0);
    expect(m.shafts[1].crate).toBe(30 - core.elevCap(1));
  });

  it('managers run their part alone, and pay for the time away (three hours at most)', () => {
    const m = core.newMine(0);
    m.cash = 1000;
    expect(core.hire(m, '0')).toBe(true);
    expect(core.hire(m, '0')).toBe(false);
    expect(core.hire(m, 'elev')).toBe(true);
    expect(core.hire(m, 'carry')).toBe(true);
    expect(m.cash).toBe(1000 - 50 - 80 - 60);
    const start = m.earned;
    core.step(m, 120);
    expect(m.earned).toBeGreaterThan(start);
    const r = core.idleRate(m);
    expect(r).toBeCloseTo(Math.min(core.shaftRate(m, 0), core.elevRate(m), core.carryRate(m)), 6);
    // Earnings over two minutes are close to the rate (one round of start-up delay).
    expect(m.earned).toBeGreaterThan(r * 120 * 0.8);
    expect(core.awayPay(m, 3600)).toBe(Math.floor(r * 3600));
    expect(core.awayPay(m, 10 * 3600)).toBe(Math.floor(r * MINE_DATA.awayCap));
    // Without the carrier's manager the chain stops while away.
    m.carry.mgr = false;
    expect(core.awayPay(m, 3600)).toBe(0);
  });

  it('upgrades cost more each level, add ore and a miner every four levels; too poor says so', () => {
    const m = core.newMine(0);
    expect(core.upgrade(m, '0')).toBe(false);
    expect(m.events.pop()).toMatchObject({ e: 'poor', cost: core.upCost(m, '0') });
    m.cash = 1e6;
    const costs: number[] = [];
    for (let l = 1; l < 9; l++) { costs.push(core.upCost(m, '0')); core.upgrade(m, '0'); }
    for (let k = 1; k < costs.length; k++) expect(costs[k]).toBeGreaterThan(costs[k - 1]);
    expect(m.shafts[0].lvl).toBe(9);
    expect(core.minersAt(1)).toBe(1);
    expect(core.minersAt(5)).toBe(2);
    expect(core.minersAt(9)).toBe(3);
    expect(core.minersAt(40)).toBe(5);
    expect(core.perMiner(0, 9)).toBeGreaterThan(core.perMiner(0, 1));
    const cap = core.elevCap(1), speedTrip = core.tripTime(m);
    core.upgrade(m, 'elev');
    expect(core.elevCap(2)).toBeGreaterThan(cap);
    expect(core.tripTime(m)).toBeLessThan(speedTrip);
    core.upgrade(m, 'carry');
    expect(m.carry.lvl).toBe(2);
  });

  it('deeper shafts cost more, dig richer ore, and stop at five', () => {
    const m = core.newMine(0);
    m.cash = 1e9;
    const costs = [];
    while (m.shafts.length < 5) { costs.push(core.nextShaftCost(m)); expect(core.buildShaft(m)).toBe(true); }
    expect(costs).toEqual(MINE_DATA.shaftCost.slice(1));
    expect(core.buildShaft(m)).toBe(false);
    expect(core.shaftRate(m, 4)).toBeGreaterThan(core.shaftRate(m, 0) * 100);
    expect(core.tripTime(m)).toBeGreaterThan(core.tripTime(core.newMine(0)));
  });

  it('selling a mine needs a star, keeps the best stars and moves to a richer mine', () => {
    const m = core.newMine(0);
    m.earned = MINE_DATA.goals[0] - 1;
    expect(core.canSell(m)).toBe(false);
    expect(core.sellMine(m)).toBeNull();
    m.earned = MINE_DATA.goals[1];
    const r = core.sellMine(m);
    expect(r).toMatchObject({ stars: 2, best: 2, from: 'Emerald Hollow', to: 'Ruby Deep' });
    expect(r.next.mine).toBe(1);
    expect(r.next.stars).toEqual([2, 0, 0]);
    expect(r.next.cash).toBe(0);
    expect(r.next.shafts.length).toBe(1);
    // Ruby Deep pays three times as much for the same ore.
    const n = r.next;
    n.top = 10; core.tapCarry(n); core.step(n, 2.1);
    expect(n.cash).toBe(30);
    // The last mine sells into a fresh copy of itself.
    const last = core.newMine(2);
    last.earned = MINE_DATA.goals[2];
    expect(core.sellMine(last).next.mine).toBe(2);
  });

  it('saves and loads; ore in transit goes back on the pile; a broken save starts fresh', () => {
    const m = core.newMine(1);
    m.cash = 55; m.earned = 400; m.shafts[0].lvl = 4; m.shafts[0].crate = 7; m.elev.load = 5; m.elev.t = 1; m.carry.load = 3; m.carry.t = 1; m.top = 2;
    const back = core.loadMine(core.saveText(m));
    expect(back).toMatchObject({ mine: 1, cash: 55, earned: 400, top: 10 });
    expect(back.shafts[0]).toMatchObject({ lvl: 4, crate: 7, t: -1 });
    expect(back.elev.t).toBe(-1);
    expect(core.loadMine('oops').mine).toBe(0);
    expect(core.loadMine('').shafts.length).toBe(1);
  });
});

// ---------- the play script, headless ----------

const project = idleMineProject();
function mineGame(vars: Record<string, string | number | boolean> = {}, demo = false, savedAgo = 0, feed: 'play' | 'preview' | null = null) {
  const f = fakeGame({ mineSave: '', earned: 0, shiftLeft: 0, cash: '$0', income: '', mineName: '', goalLine: '', goalPct: 0, canSell: false, cmd: '', awayLine: '', resultTitle: '', stars: 0, starLine: '', resultLine: '', nextLine: '', ...vars });
  if (savedAgo > 0) { f.clock.savedAt = f.clock.now - savedAgo; f.clock.away = savedAgo; }
  // Every object of the play scene, by name and tags, so the script finds what the real scene has.
  const scene = project.scenes.find((s) => s.name === (demo ? 'Title' : 'Play'))!;
  for (const o of scene.objects) if (o.kind !== 'camera' && !f.named.has(o.name)) f.named.set(o.name, new FakeActor(o.name, o.position, o.tags ?? []));
  f.feed.mode = feed;
  const s = runScript(MINE_PLAY_SOURCE, 'Mine', f, new FakeActor('Tycoon'), { demo });
  s.start();
  const frame = (dt = 0.1) => { f.clock.now += dt; f.advance(dt); s.update(dt); };
  const run = (seconds: number) => { for (let t = 0; t < seconds; t += 0.1) frame(); };
  return { f, s, st: s.state, frame, run };
}
type G = ReturnType<typeof mineGame>;
const tapAt = (g: G, at: number[]) => { g.s.on('pointerDown', { x: 195, y: 400, world: at }); g.s.on('pointerUp', { x: 195, y: 400 }); };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const spot = new Function(`${MINE_PLAY_SOURCE.replace(/behaviour\("Mine"[\s\S]*$/, '')}; return spotOf;`)() as (m: Mine, a: Record<string, unknown>) => number[];

describe('Mine script, headless', () => {
  it('taps send each part for one round and the cash shows in the HUD', () => {
    const g = mineGame();
    expect(g.f.vars.get('cash')).toBe('$0');
    expect(g.f.vars.get('mineName')).toBe('Emerald Hollow');
    expect(g.f.named.get('Shaft 1 tap')!.visible).toBe(true);
    tapAt(g, spot(g.st.m, { a: 'tap', part: 0 }));
    expect(g.st.m.shafts[0].t).toBeGreaterThanOrEqual(0);
    expect(g.f.sounds).toContain('click');
    g.run(1);
    expect(g.f.named.get('Miner 1-1')!.clip).toBe('run');
    g.run(4);
    expect(g.f.named.get('Shaft 1 crate text')!.text).toBe('$3');
    expect(g.f.texts).toContain('+$3');
    tapAt(g, spot(g.st.m, { a: 'tap', part: 'elev' }));
    g.run(3.2);
    expect(g.st.m.top).toBe(3);
    expect(g.f.named.get('Pile text')!.text).toBe('$3');
    tapAt(g, spot(g.st.m, { a: 'tap', part: 'carry' }));
    g.run(2.5);
    expect(g.st.m.cash).toBe(3);
    expect(g.f.vars.get('cash')).toBe('$3');
    expect(g.f.sounds).toContain('coin');
  });

  it('buttons upgrade, hire and dig; a drag scrolls the mine instead of tapping', () => {
    const g = mineGame();
    g.st.m.cash = 5000;
    tapAt(g, spot(g.st.m, { a: 'up', part: '0' }));
    expect(g.st.m.shafts[0].lvl).toBe(2);
    expect(g.f.named.get('Shaft 1 up text')!.text).toMatch(/^Lv 2 · Up \$/);
    tapAt(g, spot(g.st.m, { a: 'hire', part: '0' }));
    expect(g.st.m.shafts[0].mgr).toBe(true);
    expect(g.f.texts).toContain('Manager hired!');
    expect(g.f.named.get('Shaft 1 boss text')!.text).toBe('Manager');
    tapAt(g, spot(g.st.m, { a: 'shaft' }));
    expect(g.st.m.shafts.length).toBe(2);
    expect(g.f.named.get('Shaft 2 rock')!.visible).toBe(false);
    expect(g.f.named.get('Shaft 3 sign')!.visible).toBe(true);
    expect(g.f.clock.saves).toBeGreaterThan(1);
    // Drag the mine up: the camera goes down (as far as the next shaft), and nothing is tapped.
    const before = g.st.m.shafts.length;
    g.run(2);
    g.s.on('pointerDown', { x: 195, y: 700, world: spot(g.st.m, { a: 'shaft' }) });
    g.s.on('pointerMove', { x: 195, y: 300 });
    g.s.on('pointerMove', { x: 195, y: 100 });
    g.s.on('pointerUp', { x: 195, y: 100 });
    const cam = g.f.named.get('Camera')!;
    expect(cam.y).toBeLessThan(MINE_LAYOUT.cam.top - 2);
    expect(cam.y).toBeGreaterThanOrEqual(-3 - 3.2 * 2 + 4 - 1e-9);
    expect(g.st.m.shafts.length).toBe(before);
    // Dragging back down stops at the surface.
    g.s.on('pointerDown', { x: 195, y: 100, world: [0, 0, 0] });
    g.s.on('pointerMove', { x: 195, y: 800 });
    g.s.on('pointerUp', { x: 195, y: 800 });
    expect(cam.y).toBe(MINE_LAYOUT.cam.top);
  });

  it('managers keep the chain going with no taps at all', () => {
    const g = mineGame();
    g.st.m.cash = 400;
    for (const part of ['0', 'elev', 'carry']) tapAt(g, spot(g.st.m, { a: 'hire', part }));
    expect(g.st.m.cash).toBe(400 - 190);
    g.run(60);
    expect(g.st.m.earned).toBeGreaterThan(20);
    expect(String(g.f.vars.get('income'))).toMatch(/\/s idle$/);
  });

  it('a player who never taps earns nothing', () => {
    const g = mineGame();
    g.run(60);
    expect(g.st.m.earned).toBe(0);
    expect(g.f.vars.get('cash')).toBe('$0');
    expect(g.f.vars.get('canSell')).toBe(false);
  });

  it('coming back after two hours: the managers\' pay is shown and collected', () => {
    const m = core.newMine(0);
    m.shafts[0].mgr = true; m.elev.mgr = true; m.carry.mgr = true; m.cash = 10;
    const pay = core.awayPay(m, 7200);
    expect(pay).toBeGreaterThan(0);
    const g = mineGame({ mineSave: core.saveText(m) }, false, 7200);
    expect(g.f.screens.has('Welcome back')).toBe(true);
    expect(String(g.f.vars.get('awayLine'))).toBe(`Your managers earned $${pay >= 1000 ? (Math.floor(pay / 100) / 10) + 'K' : pay} in 2h 0m`);
    g.f.vars.set('cmd', 'collect');
    g.run(0.3);
    expect(g.st.m.cash).toBe(10 + pay);
    expect(g.f.sounds).toContain('cheer');
    // Without managers: no card, just a tip.
    const g2 = mineGame({ mineSave: core.saveText(core.newMine(0)) }, false, 7200);
    expect(g2.f.screens.has('Welcome back')).toBe(false);
    expect(g2.f.texts.some((t) => /Hire managers/.test(t))).toBe(true);
  });

  it('a mine with a star can be sold: results, then the richer mine is saved', () => {
    const m = core.newMine(0);
    m.earned = MINE_DATA.goals[0] + 10;
    const g = mineGame({ mineSave: core.saveText(m) });
    g.frame(0.3);
    expect(g.f.vars.get('canSell')).toBe(true);
    expect(String(g.f.vars.get('goalLine'))).toMatch(/^★☆☆/);
    g.f.vars.set('cmd', 'sell');
    g.frame();
    expect(g.f.screens.has('Results')).toBe(true);
    expect(g.f.vars.get('resultTitle')).toBe('Emerald Hollow sold!');
    expect(g.f.vars.get('starLine')).toBe('★☆☆');
    expect(String(g.f.vars.get('nextLine'))).toMatch(/Ruby Deep \(income x3\)/);
    const saved = core.loadMine(String(g.f.vars.get('mineSave')));
    expect(saved.mine).toBe(1);
    expect(saved.stars[0]).toBe(1);
  });

  it('the title demo mines by itself without touching the save', () => {
    const g = mineGame({ mineSave: 'keep me' }, true);
    const start = g.st.m.earned;
    g.run(40);
    expect(g.st.m.earned).toBeGreaterThan(start);
    expect(g.f.vars.get('mineSave')).toBe('keep me');
    expect(g.f.clock.saves).toBe(0);
  });
});

describe('Idle Mine project', () => {
  it('is a valid 2D project', () => {
    expect(projectProblems(project)).toEqual([]);
    expect(project.example).toBe('idlemine');
    expect(project.scenes.map((s) => s.name)).toEqual(['Title', 'Play']);
    expect(project.variables.find((v) => v.name === 'mineSave')!.saved).toBe(true);
  });
  it('has five shaft rows with five miners each, and the surface parts', () => {
    for (const sc of project.scenes) {
      for (let n = 1; n <= 5; n++) for (const part of ['tunnel', 'crate', 'crate text', 'up', 'up text', 'boss', 'boss text', 'info', 'rock', 'sign', 'sign text', 'tap', 'face']) expect(sc.objects.filter((o) => o.name === `Shaft ${n} ${part}`).length, `${sc.name}: Shaft ${n} ${part}`).toBe(1);
      expect(sc.objects.filter((o) => o.tags?.includes('miner')).length).toBe(25);
      for (const n of ['Cab', 'Cab text', 'Pile text', 'Carrier', 'Carrier load', 'Warehouse', 'Elevator up', 'Elevator boss text', 'Warehouse up text', 'Warehouse boss', 'Elevator tap', 'Warehouse tap']) expect(sc.objects.filter((o) => o.name === n).length, `${sc.name}: ${n}`).toBe(1);
    }
  });
  it('compiles its scripts', () => {
    for (const s of project.scripts) expect(compileScript(s).error, s.name).toBeUndefined();
  });
});

describe('Idle Mine in a game feed', () => {
  it('the preview card runs the demo mine by itself on the play screen, shows its numbers and ignores touches', () => {
    const g = mineGame({}, false, 0, 'preview');
    expect(g.st.demo).toBe(true);
    const start = g.st.m.earned;
    for (let i = 0; i < 300; i++) {
      g.frame();
      if (i % 20 === 0) tapAt(g, spot(g.st.m, { a: 'up', part: 'elev' }));
    }
    expect(g.st.m.earned).toBeGreaterThan(start);
    expect(Number(g.f.vars.get('earned'))).toBeGreaterThan(start);   // the HUD shows the demo mine
    expect(g.st.down).toBeNull();
    expect(g.f.clock.saves).toBe(0);
    expect(g.f.feed.overs).toEqual([]);
  });

  it('a run is a three-minute shift in a new mine: taps dig, the clock ends it with the cash earned', () => {
    const g = mineGame({}, false, 0, 'play');
    expect(g.f.vars.get('shiftLeft')).toBe(180);
    expect(g.st.m.shafts.length).toBe(1);
    let taps = 0;
    for (let i = 0; i < 1900 && !g.f.feed.overs.length; i++) {
      g.frame();
      if (i % 5 === 0) for (const a of core.autoMine(g.st.m, { tapOnly: true })) { tapAt(g, spot(g.st.m, a)); taps++; }
    }
    expect(taps).toBeGreaterThan(20);
    expect(g.st.m.earned).toBeGreaterThan(30);
    expect(g.f.feed.overs).toEqual([Math.floor(g.st.m.earned)]);
    expect(g.f.vars.get('earned')).toBe(Math.floor(g.st.m.earned));
    // The shift is over: the mine stands still.
    const cash = g.st.m.cash;
    g.run(5);
    expect(g.st.m.cash).toBe(cash);
    expect(g.f.feed.overs).toHaveLength(1);
  });

  it('the view stays put, a shift has two shafts, the mine is never sold, and a release the feed took is no tap', () => {
    const g = mineGame({}, false, 0, 'play');
    g.st.m.cash = 1e6; g.st.m.earned = 5000;
    tapAt(g, spot(g.st.m, { a: 'shaft' }));
    expect(g.st.m.shafts.length).toBe(2);
    g.run(1);
    tapAt(g, spot(g.st.m, { a: 'shaft' }));
    expect(g.st.m.shafts.length).toBe(2);
    const cam = g.f.named.get('Camera')!;
    expect(cam.y).toBe(MINE_LAYOUT.cam.top);
    g.s.on('pointerDown', { x: 195, y: 400, world: [0, 0, 0] });
    g.s.on('pointerMove', { x: 260, y: 200 });
    g.s.on('pointerUp', { x: 260, y: 200 });
    expect(cam.y).toBe(MINE_LAYOUT.cam.top);
    g.run(0.5);
    expect(g.f.vars.get('canSell')).toBe(false);
    // A vertical swipe the feed took ends in a cancelled release: the shaft under it is not sent.
    const s0 = g.st.m.shafts[0];
    s0.t = -1;
    g.s.on('pointerDown', { x: 195, y: 400, world: spot(g.st.m, { a: 'tap', part: 0 }) });
    g.s.on('pointerUp', { x: 195, y: 380, cancelled: true });
    expect(s0.t).toBe(-1);
  });

  it('the gallery example carries its feed setup: the mine at once, its own demo, scored by cash earned', () => {
    const p = EXAMPLES.find((e) => e.id === 'idlemine')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play' }, preview: { scene: 'Play', autoplay: 'none' }, score: 'earned' });
    expect(p.settings.feed!.palette).toHaveLength(6);
    expect(p.variables.some((v) => v.name === 'earned')).toBe(true);
  });
});
