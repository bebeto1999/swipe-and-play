/**
 * Snow Outpost, headless: the maps are well formed (every place on the map, goals reachable with the
 * plots and furnace levels there are, upgrades affordable from early production, fronts inside the
 * days); the numbers work (workers produce, the furnace burns coal then wood, the camp cools with
 * the fire out, building spends and changes rates, huts bring newcomers); an unprepared camp
 * freezes in the cold front; doing nothing loses; a bot that assigns sensibly and builds wins every
 * map and saves the progress; the panel buttons and taps work; the project is built as expected.
 */
import { describe, expect, it } from 'vitest';
import { DAY, FURNACE, HUT, OUT_LIMIT, SNOW_LEVELS, SNOW_OUTPOST_SOURCE, PANEL, WORK, frontStart, layoutFor, snowOutpostProject } from '../src/examples/strategy/snowoutpost';
import { EXAMPLES } from '../src/examples';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

const JOBS = ['wood', 'coal', 'food'] as const;
type Job = typeof JOBS[number];

function start(levelNo: number, progress = '{}', feedMode: 'play' | 'preview' | null = null) {
  const f = fakeGame({ level: levelNo, progress, score: 0 });
  f.feed.mode = feedMode;
  for (const n of ['Panel', 'Minus button', 'Plus button', 'Upgrade button', 'Upgrade label', 'Panel title', 'Panel info', 'Night', 'Glow', 'Woods crew']) f.named.set(n, new FakeActor(n));
  const me = new FakeActor("Camp") as FakeActor & { speedUp: () => void };
  const s = runScript(SNOW_OUTPOST_SOURCE, 'Camp', f, me, { level: 0, view: 0 });
  s.start();
  const frame = (n = 1) => { for (let i = 0; i < n; i++) { f.advance(1 / 20); s.update(1 / 20); } };
  return { f, s, st: s.state, core: s.state.core, me, frame };
}
type G = ReturnType<typeof start>;
const seconds = (g: G, sec: number) => g.frame(Math.round(sec * 20));

/**
 * A sensible player: enough coal for the furnace and fish for everyone; the other hands go to wood or
 * coal, whichever the next build is shorter of. Builds, in order: the furnace a front needs, huts while
 * people can still come, a bigger work place when one is full, the furnace goal.
 */
function bot(g: G) {
  const { st, core } = g;
  if (st.over) return;
  const L = st.L;
  const fr = core.frontNow() ?? core.nextFront();
  const huts = st.huts.filter(Boolean).length;
  const heatNeed = fr ? -13 - fr.temp - huts * HUT.warmth : 0;
  const found = FURNACE.heat.findIndex((h: number, i: number) => i > 0 && h >= heatNeed);
  const frontNeed = found < 0 ? 4 : found;
  const caps = JOBS.reduce((a, j) => a + WORK[j].cap[st.bld[j]], 0);
  // The next thing to build.
  let goal: string | null = null;
  const freeHut = st.huts.findIndex((h: boolean) => !h);
  const frontIn = fr ? core.frontStart(fr) - st.t : 1e9;
  if (st.furnace < frontNeed && frontIn < 75) goal = 'furnace';
  else if (freeHut >= 0 && st.folk.length + 1 >= core.beds() && st.folk.length + st.dead < L.maxPeople) goal = `hut${freeHut}`;
  else if (st.folk.length >= caps - 1) {
    // A full place to build up: the one furthest short of what the camp needs (food to eat, coal to burn and save, wood to build).
    const full = (j: Job) => WORK[j].base * WORK[j].mult[st.bld[j]] * L.yield * WORK[j].cap[st.bld[j]];
    const pending = st.furnace < Math.max(frontNeed, L.goals.furnace);
    const need: Record<Job, number> = { food: core.eat() * 1.2, coal: core.burn() * 1.3 + (pending ? 0.3 : 0.1), wood: 1.6 };
    const order = [...JOBS].sort((x, y) => full(x) / need[x] - full(y) / need[y]);
    goal = order.find((j) => core.workers(j) >= WORK[j].cap[st.bld[j]] && core.upgradeCost(j)) ?? null;
  }
  if (!goal && st.furnace < Math.max(frontNeed, L.goals.furnace)) goal = 'furnace';
  if (!goal && freeHut >= 0 && st.folk.length + st.dead < L.maxPeople) goal = `hut${freeHut}`;
  const cost = goal ? core.upgradeCost(goal) : null;
  // Coal kept back for the next front (it burns 1.4 times as fast).
  const reserve = fr ? FURNACE.burn[Math.max(st.furnace, frontNeed)] * 1.4 * fr.len * 0.6 : 10;
  const factor = st.temp >= 0 ? 1 : 0.75;
  const pw = (j: Job) => WORK[j].base * WORK[j].mult[st.bld[j]] * L.yield * factor;
  const cap = (j: Job) => WORK[j].cap[st.bld[j]];
  const plan: Record<Job, number> = { coal: 0, food: 0, wood: 0 };
  let left = st.folk.length;
  const give = (j: Job, n: number) => { const k = Math.max(0, Math.min(n, cap(j) - plan[j], left)); plan[j] += k; left -= k; };
  give('coal', Math.ceil(core.burn() / pw('coal')));
  give('food', Math.ceil(core.eat() / pw('food')) + (st.res.food < 10 ? 1 : 0));
  const shortW = Math.max(0, (cost?.wood ?? 0) - st.res.wood);
  const shortC = Math.max(0, (cost?.coal ?? 0) + reserve - st.res.coal);
  while (left > 0) {
    const tw = shortW / (plan.wood * pw('wood') + 0.01), tc = shortC / (Math.max(0, plan.coal * pw('coal') - core.burn()) + 0.01);
    const order: Job[] = tc > tw ? ['coal', 'wood', 'food'] : ['wood', 'coal', 'food'];
    const j = order.find((x) => plan[x] < cap(x));
    if (!j) break;
    give(j, 1);
  }
  for (const j of JOBS) while (core.workers(j) > plan[j]) core.assign(j, -1);
  for (const j of JOBS) while (core.workers(j) < plan[j] && core.idle() > 0) if (!core.assign(j, 1)) break;
  // Build it when it is paid for (keeping the coal reserve unless it is the furnace a front needs).
  if (goal && cost && st.res.wood >= (cost.wood || 0) && st.res.coal >= (cost.coal || 0) + (goal === 'furnace' && st.furnace < frontNeed ? 2 : reserve)) core.upgrade(goal);
}
function play(g: G, maxSec = 600): string[] {
  const trace: string[] = [];
  for (let t = 0; t < maxSec && !g.st.over; t += 0.5) {
    bot(g); seconds(g, 0.5);
    if (t % 10 === 0) trace.push(`t${Math.round(g.st.t)} w${Math.round(g.st.res.wood)} f${Math.round(g.st.res.food)} c${Math.round(g.st.res.coal)} T${Math.round(g.st.temp)} p${g.st.folk.length} F${g.st.furnace} h${g.st.huts.filter(Boolean).length} b${g.st.bld.wood}${g.st.bld.coal}${g.st.bld.food} j${g.core.workers('wood')}/${g.core.workers('coal')}/${g.core.workers('food')}`);
  }
  return trace;
}

describe('Snow Outpost maps', () => {
  it('six maps, longer and colder each time', () => {
    expect(SNOW_LEVELS.length).toBe(6);
    for (let i = 1; i < SNOW_LEVELS.length; i++) {
      const a = SNOW_LEVELS[i - 1], b = SNOW_LEVELS[i];
      expect(b.days).toBeGreaterThanOrEqual(a.days);
      expect(b.temp.night).toBeLessThanOrEqual(a.temp.night);
      expect(Math.min(...b.fronts.map((f) => f.temp))).toBeLessThanOrEqual(Math.min(...a.fronts.map((f) => f.temp)));
      expect(b.yield).toBeLessThanOrEqual(a.yield);
    }
  });

  for (const L of SNOW_LEVELS) {
    it(`${L.name}: well formed and its goals can be reached`, () => {
      const Y = layoutFor(L);
      const all = [Y.furnace, Y.wood, Y.coal, Y.food, ...Y.pads];
      for (const p of all) { expect(Math.abs(p[0])).toBeLessThan(3.6); expect(p[1]).toBeGreaterThan(PANEL.y + PANEL.h / 2); expect(p[1]).toBeLessThan(5); }
      for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) expect(Math.hypot(all[i][0] - all[j][0], all[i][1] - all[j][1]), `${L.name} places ${i} and ${j} overlap`).toBeGreaterThan(1.4);
      expect(Y.pads.length).toBe(L.pads);
      // Enough beds and arrivals for the people goal; the furnace goal exists.
      expect(L.beds + L.pads * HUT.beds).toBeGreaterThanOrEqual(L.goals.people);
      expect(L.maxPeople).toBeGreaterThanOrEqual(L.goals.people);
      expect(L.goals.furnace).toBeLessThan(FURNACE.heat.length);
      // The top furnace with every hut keeps the camp out of freezing in the worst front.
      const worst = Math.min(...L.fronts.map((f) => f.temp));
      expect(worst + FURNACE.heat[4] + L.pads * HUT.warmth).toBeGreaterThanOrEqual(-10);
      for (const f of L.fronts) { expect(f.day).toBeGreaterThanOrEqual(2); expect(frontStart(f) + f.len).toBeLessThanOrEqual(L.days * DAY); }
      // Starting stocks keep the first fire going for most of a day without coal workers.
      expect(L.res.coal / FURNACE.burn[1]).toBeGreaterThan(DAY * 0.9 * 0.5);
    });
  }
});

describe('Camp script, headless', () => {
  it('starts with people by the fire and the numbers on the HUD', () => {
    const g = start(1);
    expect(g.st.folk.length).toBe(5);
    expect(g.core.idle()).toBe(5);
    expect(g.f.vars.get('people')).toBe(5);
    expect(g.f.vars.get('wood')).toBe(40);
    expect(g.f.vars.get('days')).toBe(4);
    expect(String(g.f.vars.get('frontLine'))).toContain('Cold front in');
    expect(String(g.f.vars.get('goalLine'))).toContain('Survive 4 days');
    expect(g.f.spawned.filter((a) => a.name.startsWith('Worker')).length).toBe(5);
  });

  it('assigned workers produce; the furnace burns coal, then wood; the camp cools with the fire out', () => {
    const g = start(1);
    g.core.assign('wood', 1); g.core.assign('wood', 1);
    expect(g.core.workers('wood')).toBe(2);
    expect(g.core.idle()).toBe(3);
    const wood0 = g.st.res.wood, coal0 = g.st.res.coal;
    seconds(g, 10);
    expect(g.st.res.wood - wood0).toBeGreaterThan(5);
    expect(coal0 - g.st.res.coal).toBeCloseTo(FURNACE.burn[1] * 10, 0);
    expect(g.f.texts).toContain('+5 wood');
    // Out of coal: wood burns at twice the rate.
    g.core.assign('wood', -1); g.core.assign('wood', -1);
    g.st.res.coal = 0; g.st.res.wood = 50;
    seconds(g, 4);
    expect(50 - g.st.res.wood).toBeCloseTo(FURNACE.burn[1] * 2 * 4, 0);
    expect(g.f.texts).toContain('Out of coal: burning wood!');
    const warm = g.core.camp();
    g.st.res.wood = 0;
    seconds(g, 1);
    expect(g.st.lit).toBe(false);
    expect(g.core.camp()).toBeLessThan(warm - 15);
    expect(g.f.texts).toContain('The furnace went out!');
    // Fuel back: it lights again.
    g.st.res.coal = 10;
    seconds(g, 1);
    expect(g.st.lit).toBe(true);
  });

  it('workers cannot go past the place\'s room; calling them back sends them to the fire', () => {
    const g = start(3);
    for (let i = 0; i < 5; i++) g.core.assign('coal', 1);
    expect(g.core.workers('coal')).toBe(WORK.coal.cap[0]);
    expect(g.f.texts).toContain('No room: build it up');
    g.core.assign('coal', -1);
    expect(g.core.workers('coal')).toBe(WORK.coal.cap[0] - 1);
  });

  it('building spends resources and changes the rates; huts bring newcomers', () => {
    const g = start(1);
    g.st.res = { wood: 400, coal: 200, food: 100 };
    g.core.assign('coal', 1);
    const r0 = g.core.rate('coal');
    expect(g.core.upgrade('coal')).toBe(true);
    expect(g.st.res.wood).toBe(400 - WORK.coal.cost[0].wood);
    expect(g.core.rate('coal')).toBeCloseTo(r0 * WORK.coal.mult[1] / WORK.coal.mult[0], 5);
    expect(g.f.spawned.some((a) => a.name.startsWith('Mine'))).toBe(true);
    const heat0 = g.core.camp();
    expect(g.core.upgrade('furnace')).toBe(true);
    expect(g.st.furnace).toBe(2);
    expect(g.core.camp()).toBeCloseTo(heat0 + FURNACE.heat[2] - FURNACE.heat[1], 5);
    expect(g.core.burn()).toBeCloseTo(FURNACE.burn[2], 5);
    const beds0 = g.core.beds();
    expect(g.core.upgrade('hut0')).toBe(true);
    expect(g.core.beds()).toBe(beds0 + HUT.beds);
    expect(g.core.upgradeCost('hut0')).toBeNull();
    expect(g.core.upgradeCost('hut1')!.wood).toBe(HUT.wood + HUT.more);
    seconds(g, 60);
    expect(g.st.folk.length).toBe(Math.min(beds0 + HUT.beds, SNOW_LEVELS[0].maxPeople));
    expect(g.f.texts).toContain('A survivor arrived!');
    // Too poor: nothing is spent.
    g.st.res = { wood: 5, coal: 0, food: 0 };
    expect(g.core.upgrade('wood')).toBe(false);
    expect(g.st.res.wood).toBe(5);
    expect(g.f.texts.some((t) => t.startsWith('Need '))).toBe(true);
  });

  it('the cold front freezes an unprepared camp', () => {
    const g = start(1);
    g.core.assign('coal', 1); g.core.assign('coal', 1); g.core.assign('food', 1); g.core.assign('food', 1);
    const f = SNOW_LEVELS[0].fronts[0];
    seconds(g, frontStart(f) - 1);
    expect(g.st.dead).toBe(0);
    seconds(g, 2);
    expect(g.core.frontNow()).not.toBeNull();
    expect(g.f.texts).toContain('COLD FRONT!');
    expect(g.core.camp()).toBeLessThan(-10);
    seconds(g, f.len);
    expect(g.st.dead).toBeGreaterThan(0);
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('won')).toBe(false);
    expect(g.f.vars.get('resultTitle')).toBe('The camp froze');
  });

  it('a furnace raised before the front keeps everyone alive through it', () => {
    const g = start(1);
    g.st.res = { wood: 200, coal: 200, food: 200 };
    g.core.upgrade('furnace');
    const f = SNOW_LEVELS[0].fronts[0];
    seconds(g, frontStart(f) + f.len + 2);
    expect(g.st.dead).toBe(0);
    expect(g.f.texts).toContain('The front has passed');
  });

  it('doing nothing loses', () => {
    const g = start(1);
    seconds(g, SNOW_LEVELS[0].days * DAY + 5);
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('won')).toBe(false);
    g.frame(40);
    expect(g.f.screens.has('Results')).toBe(true);
  });

  it('a fire out too long loses even with people left', () => {
    const g = start(2);
    g.st.res.coal = 0; g.st.res.wood = 0;
    g.st.L = { ...g.st.L, temp: { day: 5, night: 5 }, fronts: [] };
    seconds(g, OUT_LIMIT + 1);
    expect(g.st.over).toBe(true);
    expect(g.st.folk.length).toBeGreaterThan(0);
    expect(g.f.vars.get('resultTitle')).toBe('The fire died');
  });

  for (let n = 1; n <= SNOW_LEVELS.length; n++) {
    it(`a sensible bot survives map ${n} (${SNOW_LEVELS[n - 1].name}) and saves the progress`, () => {
      const g = start(n);
      const trace = play(g, SNOW_LEVELS[n - 1].days * DAY + 10);
      expect(g.st.over).toBe(true);
      expect(g.f.vars.get('won'), `map ${n}: ${g.st.dead} dead\n${trace.join('\n')}`).toBe(true);
      expect(g.st.stars, trace.join('\n')).toBeGreaterThanOrEqual(n <= 2 ? 3 : 2);
      const d = JSON.parse(String(g.f.vars.get('progress')));
      expect(d.s[n - 1]).toBeGreaterThanOrEqual(n <= 2 ? 3 : 2);
      expect(g.f.vars.get('canNext')).toBe(n < SNOW_LEVELS.length);
      g.frame(40);
      expect(g.f.screens.has('Results')).toBe(true);
    });
  }

  it('x2 and x3 speed run the same days faster', () => {
    const g = start(1);
    g.me.speedUp();
    expect(g.f.vars.get('speed')).toBe(2);
    seconds(g, 5);
    expect(g.st.t).toBeCloseTo(10, 0);
    g.me.speedUp(); g.me.speedUp();
    expect(g.f.vars.get('speed')).toBe(1);
  });

  it('taps select places and the panel buttons work', () => {
    const g = start(1);
    const Y = layoutFor(SNOW_LEVELS[0]);
    const tap = (x: number, y: number) => g.s.on('pointerDown', { x: 0, y: 0, world: [x, y, 0] });
    tap(Y.coal[0], Y.coal[1]);
    expect(g.st.sel).toBe('coal');
    expect(g.f.named.get('Panel')!.visible).toBe(true);
    const by = PANEL.y + PANEL.plus[1];
    tap(PANEL.plus[0], by);
    tap(PANEL.plus[0], by);
    expect(g.core.workers('coal')).toBe(2);
    tap(PANEL.minus[0], by);
    expect(g.core.workers('coal')).toBe(1);
    // Tapping the selected place again sends one more.
    tap(Y.coal[0], Y.coal[1]);
    expect(g.core.workers('coal')).toBe(2);
    tap(Y.pads[0][0], Y.pads[0][1]);
    expect(g.st.sel).toBe('hut0');
    tap(PANEL.up[0], by);
    expect(g.st.huts[0]).toBe(true);
    expect(g.f.named.get('Upgrade button')!.visible).toBe(false);
    tap(Y.furnace[0], Y.furnace[1]);
    expect(g.st.sel).toBe('furnace');
    expect(g.f.named.get('Plus button')!.visible).toBe(false);
    // Empty snow closes the panel.
    tap(0, 3.0);
    expect(g.st.sel).toBeNull();
    expect(g.f.named.get('Panel')!.visible).toBe(false);
  });

  it('a won map opens the next one in the progress', () => {
    const g = start(1);
    g.st.res = { wood: 300, coal: 300, food: 300 };
    g.core.upgrade('furnace');
    seconds(g, SNOW_LEVELS[0].days * DAY + 2);
    expect(g.f.vars.get('won')).toBe(true);
    const d = JSON.parse(String(g.f.vars.get('progress')));
    expect(d.s[0]).toBeGreaterThanOrEqual(2);
    expect(g.f.vars.get('canNext')).toBe(true);
  });

  it('the title camp runs by itself without touching the HUD', () => {
    const f = fakeGame({ level: 1, progress: '{}' });
    const s = runScript(SNOW_OUTPOST_SOURCE, 'Camp', f, new FakeActor('Camp'), { level: 1, view: 1 });
    s.start();
    for (let i = 0; i < 20 * 120; i++) { f.advance(1 / 20); s.update(1 / 20); }
    expect(s.state.over).toBe(false);
    expect(s.state.folk.length).toBeGreaterThanOrEqual(4);
    expect(f.vars.has('people')).toBe(false);
  });
});

describe('Snow Outpost project', () => {
  it('is in the strategy gallery with a menu, a map select and a camp built from places and templates', () => {
    expect(EXAMPLES.find((e) => e.id === 'snowoutpost')?.section).toBe('strategy');
    const p = snowOutpostProject();
    expect(p.mode).toBe('2d');
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Levels', 'Play']);
    const play = p.scenes.find((s) => s.name === 'Play')!;
    for (const n of ['Furnace', 'Woods', 'Coal heap', 'Ice hole', 'Hut pad 1', 'Hut pad 5', 'Worker', 'Bundle', 'Hut', 'Sawmill', 'Mine', 'Lodge', 'Flake', 'Panel', 'Upgrade button', 'Night', 'Blizzard', 'Glow', 'Smoke', 'Camp', 'Woods crew', 'Food label']) {
      expect(play.objects.filter((o) => o.name === n).length, n).toBe(1);
    }
    const levels = p.scenes.find((s) => s.name === 'Levels')!;
    for (let i = 1; i <= SNOW_LEVELS.length; i++) expect(levels.objects.some((o) => o.name === `Level ${i}`)).toBe(true);
    const ids = new Set(p.assets.map((a) => a.id));
    for (const s of p.scenes) for (const o of s.objects) if (o.sprite?.asset) expect(ids.has(o.sprite.asset), o.name).toBe(true);
    expect(p.screens.map((s) => s.name)).toEqual(expect.arrayContaining(['Camp HUD', 'Pause', 'Results', 'Levels HUD', 'Menu screen']));
  });
});

describe('Snow Outpost in a game feed', () => {
  it('the preview card plays itself: a bot puts people to work, raises the furnace and builds; touches are ignored', () => {
    const g = start(1, '{}', 'preview');
    const Y = layoutFor(SNOW_LEVELS[0]);
    g.s.on('pointerDown', { x: 0, y: 0, world: [Y.coal[0], Y.coal[1], 0] });
    g.s.on('pointerUp', { x: 0, y: 0, world: [Y.coal[0], Y.coal[1], 0] });
    g.me.speedUp();
    expect(g.f.vars.get('speed')).toBe(1);
    seconds(g, 3);
    expect(JOBS.reduce((n, j) => n + g.core.workers(j), 0)).toBeGreaterThan(0);
    seconds(g, 57);
    expect(g.core.workers('coal')).toBeGreaterThan(0);
    expect(g.core.workers('food')).toBeGreaterThan(0);
    expect(g.st.furnace).toBeGreaterThanOrEqual(2);
    expect(g.st.made.wood + g.st.made.coal + g.st.made.food).toBeGreaterThan(30);
    expect(g.f.vars.get('score')).toBe(0);
  });

  it('in play a tap acts on the release; a release the feed took (a vertical swipe) does nothing', () => {
    const g = start(1, '{}', 'play');
    const Y = layoutFor(SNOW_LEVELS[0]);
    g.s.on('pointerDown', { x: 0, y: 0, world: [Y.coal[0], Y.coal[1], 0] });
    expect(g.st.sel).toBeNull();
    g.s.on('pointerUp', { x: 0, y: 0, world: [Y.coal[0], Y.coal[1] - 2, 0], cancelled: true });
    expect(g.st.sel).toBeNull();
    g.s.on('pointerDown', { x: 0, y: 0, world: [Y.coal[0], Y.coal[1], 0] });
    g.s.on('pointerUp', { x: 0, y: 0, world: [Y.coal[0], Y.coal[1], 0] });
    expect(g.st.sel).toBe('coal');
    const by = PANEL.y + PANEL.plus[1];
    g.s.on('pointerDown', { x: 0, y: 0, world: [PANEL.plus[0], by, 0] });
    g.s.on('pointerUp', { x: 0, y: 0, world: [PANEL.plus[0], by, 0], cancelled: true });
    expect(g.core.workers('coal')).toBe(0);
    g.s.on('pointerDown', { x: 0, y: 0, world: [PANEL.plus[0], by, 0] });
    g.s.on('pointerUp', { x: 0, y: 0, world: [PANEL.plus[0], by, 0] });
    expect(g.core.workers('coal')).toBe(1);
  });

  it('a feed run is the first map: 10 a survivor and 50 a day survived; the Results screen ends it', () => {
    const g = start(1, '{}', 'play');
    seconds(g, 1);
    expect(g.f.vars.get('score')).toBe(SNOW_LEVELS[0].people * 10);
    play(g, SNOW_LEVELS[0].days * DAY + 10);
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('won')).toBe(true);
    expect(g.f.vars.get('score')).toBe(g.st.folk.length * 10 + SNOW_LEVELS[0].days * 50);
    g.frame(40);
    expect(g.f.screens.has('Results')).toBe(true);
  });

  it('outside a feed taps act at once and the score stays untouched', () => {
    const g = start(1);
    const Y = layoutFor(SNOW_LEVELS[0]);
    g.s.on('pointerDown', { x: 0, y: 0, world: [Y.coal[0], Y.coal[1], 0] });
    expect(g.st.sel).toBe('coal');
    seconds(g, 5);
    expect(g.f.vars.get('score')).toBe(0);
  });

  it('the gallery example carries its feed setup: map 1 at once, its own demo, the Results screen ends the run', () => {
    const p = EXAMPLES.find((e) => e.id === 'snowoutpost')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play', set: { level: 1 } }, preview: { scene: 'Play', set: { level: 1 }, autoplay: 'none' }, results: { screens: ['Results'] }, score: 'score' });
    expect(p.settings.feed!.results!.next).toBeUndefined();
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
