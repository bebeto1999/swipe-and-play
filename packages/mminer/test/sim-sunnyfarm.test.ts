/**
 * Sunny Farm: the farm runs on the wall clock. A busy farmer (the bot) sows, harvests, feeds, bakes
 * and ships orders and climbs the levels; a farmer who never touches anything earns nothing; crops,
 * hens, the oven and the truck keep time while the game is closed; the play script sows and
 * harvests by swiping, feeds by tapping, ships orders, greets a returning player and shows the
 * level-up card; the title demo never touches the saved farm.
 */
import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../src/examples';
import { FARM_CORE, FARM_DATA, FARM_LAYOUT, FARM_PLAY_SOURCE, sunnyFarmProject } from '../src/examples/sim/sunnyfarm';
import { compileScript } from '../src/runtime/scripts';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';
import { projectProblems } from './helpers/project-check';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Farm = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const core: Record<string, (...a: any[]) => any> = new Function(`${FARM_CORE}; return { newFarm, loadFarm, saveText, plotInfo, plant, harvest, touchPlot, animalInfo, tapAnimal, bakeryInfo, bake, canBake, collectBakery, canFill, fill, tick, makeOrder, makeable, levelOf, autoFarm, doFarm };`)();

const T0 = 1_800_000_000;

/** Runs a farm for `seconds` of wall time; a busy farmer does up to `perSecond` things every second. */
function run(f: Farm, from: number, seconds: number, perSecond = 3) {
  let now = from;
  for (let s = 0; s < seconds; s++) {
    now += 1;
    core.tick(f, now);
    for (let k = 0; k < perSecond; k++) { const a = core.autoFarm(f, now); if (!a || !core.doFarm(f, a, now)) break; }
    f.events = [];
  }
  return now;
}

describe('Sunny Farm rules', () => {
  it('a busy farmer climbs the levels: level 2 in a few minutes, level 5 (every crop) in a quarter to a full hour, never broke', () => {
    const f = core.newFarm(T0);
    let now = T0, lvl2 = 0, lvl5 = 0;
    for (let m = 1; m <= 120; m++) {
      now = run(f, now, 60);
      const l = core.levelOf(f.xp);
      if (l >= 2 && !lvl2) lvl2 = m;
      if (l >= 5 && !lvl5) lvl5 = m;
      expect(f.coins).toBeGreaterThanOrEqual(0);
    }
    expect(lvl2).toBeGreaterThan(0);
    expect(lvl2).toBeLessThanOrEqual(3);
    expect(lvl5).toBeGreaterThanOrEqual(10);
    expect(lvl5).toBeLessThanOrEqual(60);
    expect(core.levelOf(f.xp)).toBeGreaterThanOrEqual(7);
    // Everything got used: cakes or pizzas baked, eggs and milk collected, orders shipped.
    expect(f.orderN).toBeGreaterThan(20);
    expect(f.coins).toBeGreaterThan(200);
  });

  it('a farmer who never plays earns nothing', () => {
    const f = core.newFarm(T0);
    run(f, T0, 7200, 0);
    expect(f.coins).toBe(20);
    expect(f.xp).toBe(0);
    expect(core.levelOf(f.xp)).toBe(1);
    expect(f.orders.filter(Boolean).length).toBe(3);
  });

  it('crops grow by the clock and give two for one', () => {
    const f = core.newFarm(T0);
    expect(core.plant(f, 0, 'wheat', T0)).toBe(true);
    expect(f.inv.wheat).toBe(5);
    const W = FARM_DATA.crops[0].grow;
    expect(core.plotInfo(f, 0, T0 + W - 1).state).toBe('growing');
    expect(core.plotInfo(f, 0, T0 + W / 2).frac).toBeCloseTo(0.5, 5);
    expect(core.harvest(f, 0, T0 + W - 1)).toBe(false);
    expect(core.plotInfo(f, 0, T0 + W).state).toBe('ripe');
    expect(core.touchPlot(f, 0, T0 + W)).toBe(true);
    expect(f.inv.wheat).toBe(7);
    expect(f.xp).toBe(1);
    expect(core.plotInfo(f, 0, T0 + W + 1).state).toBe('empty');
    // Planting on a busy plot does nothing.
    core.plant(f, 1, 'wheat', T0);
    expect(core.plant(f, 1, 'wheat', T0 + 1)).toBe(false);
  });

  it('keeps growing while the game is closed (save, come back an hour later)', () => {
    const f = core.newFarm(T0);
    for (let i = 0; i < 4; i++) core.plant(f, i, 'wheat', T0);
    core.tapAnimal(f, 'coop', T0);
    const text = core.saveText(f);
    expect(JSON.parse(text).events).toBeUndefined();
    const back = core.loadFarm(text, T0 + 3600);
    for (let i = 0; i < 4; i++) expect(core.plotInfo(back, i, T0 + 3600).state).toBe('ripe');
    expect(core.animalInfo(back, 'coop', T0 + 3600).state).toBe('ready');
    expect(back.inv.wheat).toBe(1);
    // A broken save starts a fresh farm.
    expect(core.loadFarm('not json', T0).coins).toBe(20);
    expect(core.loadFarm('', T0).plots.length).toBe(12);
  });

  it('buys seeds with coins when out of a crop, and says so when broke', () => {
    const f = core.newFarm(T0);
    f.inv.wheat = 0; f.coins = 1;
    expect(core.plant(f, 0, 'wheat', T0)).toBe(true);
    expect(f.coins).toBe(0);
    expect(f.events.some((e: Farm) => e.e === 'buySeed')).toBe(true);
    expect(core.plant(f, 1, 'wheat', T0)).toBe(false);
    expect(f.events.some((e: Farm) => e.e === 'noSeed')).toBe(true);
  });

  it('locks crops, the cows, the bakery and the far plots until their level', () => {
    const f = core.newFarm(T0);
    expect(core.plant(f, 0, 'corn', T0)).toBe(false);
    expect(f.events.pop()).toMatchObject({ e: 'locked', lvl: 2 });
    expect(core.animalInfo(f, 'pen', T0).state).toBe('locked');
    expect(core.bakeryInfo(f, T0).state).toBe('locked');
    expect(core.plotInfo(f, 8, T0).state).toBe('locked');
    f.xp = FARM_DATA.levels[2];
    core.tick(f, T0);
    const up = f.events.find((e: Farm) => e.e === 'levelUp');
    expect(up.level).toBe(3);
    expect(up.opened).toEqual(expect.arrayContaining(['Corn', 'Bread', 'Bakery', 'Carrot', 'Cows', 'Cookies', '4 more plots']));
    expect(f.inv.corn).toBe(3);
    expect(f.inv.carrot).toBe(3);
    expect(core.plotInfo(f, 11, T0).state).toBe('empty');
    expect(core.animalInfo(f, 'pen', T0).state).toBe('hungry');
  });

  it('hens eat wheat and lay three eggs after their time', () => {
    const f = core.newFarm(T0);
    expect(core.tapAnimal(f, 'coop', T0)).toBe(true);
    expect(f.inv.wheat).toBe(5);
    expect(core.animalInfo(f, 'coop', T0 + 39).state).toBe('busy');
    expect(core.tapAnimal(f, 'coop', T0 + 39)).toBe(false);
    expect(core.tapAnimal(f, 'coop', T0 + 40)).toBe(true);
    expect(f.inv.egg).toBe(3);
    expect(f.xp).toBe(2);
    f.inv.wheat = 0;
    expect(core.tapAnimal(f, 'coop', T0 + 41)).toBe(false);
    expect(f.events.pop()).toMatchObject({ e: 'noFeed', feed: 'wheat' });
  });

  it('the bakery turns ingredients into goods in real time', () => {
    const f = core.newFarm(T0);
    f.xp = FARM_DATA.levels[1];
    f.inv = { wheat: 3 };
    expect(core.canBake(f, 'bread')).toBe(true);
    expect(core.bake(f, 'cookies', T0)).toBe(false);
    expect(core.bake(f, 'bread', T0)).toBe(true);
    expect(f.inv.wheat).toBe(0);
    expect(core.bakeryInfo(f, T0 + 10)).toMatchObject({ state: 'busy', r: 'bread' });
    expect(core.bake(f, 'bread', T0 + 10)).toBe(false);
    expect(core.collectBakery(f, T0 + 39)).toBe(false);
    expect(core.collectBakery(f, T0 + 40)).toBe(true);
    expect(f.inv.bread).toBe(1);
    expect(f.xp).toBe(FARM_DATA.levels[1] + 4);
    expect(core.bakeryInfo(f, T0 + 41).state).toBe('idle');
  });

  it('orders: filled ones ride off in the truck and pay on its return; new ones come in; stale ones are swapped', () => {
    const f = core.newFarm(T0);
    core.tick(f, T0);
    expect(f.orders.filter(Boolean).length).toBe(1);
    core.tick(f, T0 + 4);
    expect(f.orders.filter(Boolean).length).toBe(3);
    const o = f.orders[0];
    for (const it in o.items) f.inv[it] = o.items[it] + 1;
    for (const it in f.orders[1].items) f.inv[it] = (f.inv[it] || 0) + f.orders[1].items[it];
    expect(core.canFill(f, 0)).toBe(true);
    const coins = f.coins;
    expect(core.fill(f, 0, T0 + 5)).toBe(true);
    for (const it in o.items) expect(f.inv[it]).toBeGreaterThanOrEqual(1);
    expect(f.truck.away).toBe(true);
    expect(core.fill(f, 1, T0 + 6)).toBe(false);
    expect(f.events.pop()).toMatchObject({ e: 'truckAway' });
    core.tick(f, T0 + 16);
    expect(f.coins).toBe(coins);
    core.tick(f, T0 + 17);
    expect(f.coins).toBe(coins + o.coins);
    expect(f.xp).toBe(o.xp);
    expect(o.coins).toBeGreaterThan(0);
    // The empty slot gets a new order 4 s after the truck left.
    expect(f.orders[0]).not.toBeNull();
    const before = JSON.stringify(f.orders[2].items);
    core.tick(f, T0 + 4 + 600);
    expect(f.events.some((e: Farm) => e.e === 'order' && e.swapped)).toBe(true);
    expect(f.orderN).toBeGreaterThan(4);
    void before;
  });

  it('orders only ask for things the farm can make at its level', () => {
    for (let level = 1; level <= 10; level++) {
      const can = new Set(core.makeable(level));
      for (let n = 1; n < 60; n++) {
        const o = core.makeOrder(n, level);
        const keys = Object.keys(o.items);
        expect(keys.length).toBeGreaterThanOrEqual(1);
        expect(keys.length).toBeLessThanOrEqual(3);
        for (const k of keys) { expect(can.has(k), `${k} at ${level}`).toBe(true); expect(o.items[k]).toBeGreaterThanOrEqual(1); }
        expect(o.coins).toBeGreaterThan(0);
      }
    }
  });
});

// ---------- the play script, headless ----------

function farmGame(vars: Record<string, string | number | boolean> = {}, demo = false, at = T0, away = 0, feed: 'play' | 'preview' | null = null) {
  const f = fakeGame({ farm: '', coins: 0, xp: 0, dayLeft: 0, farmLevel: 1, xpPct: 0, xpLine: '', awayLine: '', resultTitle: '', resultLine: '', medal: '', bestLine: '', ...vars });
  f.clock.now = at;
  // The engine keeps when the game was last saved (an earlier session).
  if (away > 0) { f.clock.savedAt = at - away; f.clock.away = away; }
  const names = ['Truck', 'Recipe panel', 'Bakery status', 'Bakery smoke', 'Hens status', 'Hens lock', 'Cows status', 'Cows lock'];
  for (let i = 1; i <= 12; i++) names.push(`Plot ${i}`, `Plot ${i} timer`);
  for (let k = 1; k <= 5; k++) names.push(`Chip ${k}`, `Chip ${k} count`);
  for (let k = 1; k <= 6; k++) names.push(`Goods ${k} count`);
  for (let k = 1; k <= 3; k++) names.push(`Card ${k}`, `Card ${k} pay`, `Card ${k} xp`, `Card ${k} need 1`, `Card ${k} need 2`, `Card ${k} need 3`);
  for (let k = 1; k <= 4; k++) names.push(`Recipe ${k}`, `Recipe ${k} text`);
  for (const n of names) f.named.set(n, new FakeActor(n, n === 'Truck' ? [FARM_LAYOUT.truck[0], FARM_LAYOUT.truck[1], 0.5] : [0, 0, 0]));
  for (let i = 1; i <= 3; i++) f.named.set(`Hen ${i}`, new FakeActor(`Hen ${i}`, [-2, -0.4, 0.2], ['hen']));
  for (let i = 1; i <= 2; i++) f.named.set(`Cow ${i}`, new FakeActor(`Cow ${i}`, [2, -0.4, 0.2], ['cow']));
  f.feed.mode = feed;
  const s = runScript(FARM_PLAY_SOURCE, 'Farm', f, new FakeActor('Farmer'), { demo, speed: demo ? 8 : 1 });
  s.start();
  const frame = (dt = 0.25) => { f.clock.now += dt; f.advance(dt); s.update(dt); };
  return { f, s, st: s.state, frame };
}
type G = ReturnType<typeof farmGame>;
const P = (x: number, y: number) => ({ x: 0, y: 0, world: [x, y, 0] });
const plotXY = (i: number): [number, number] => [FARM_LAYOUT.plots.xs[i % 4], FARM_LAYOUT.plots.ys[Math.floor(i / 4)]];
const tap = (g: G, at: [number, number]) => { g.s.on('pointerDown', P(at[0], at[1])); g.s.on('pointerUp', P(at[0], at[1])); };
/** A finger that goes down on the first plot and slides over the others. */
function swipe(g: G, plots: number[]) {
  const [x0, y0] = plotXY(plots[0]);
  g.s.on('pointerDown', P(x0, y0));
  for (const i of plots.slice(1)) { const [x, y] = plotXY(i); g.s.on('pointerMove', P(x, y)); }
  g.s.on('pointerUp', P(0, 0));
}

describe('Farm script, headless', () => {
  it('a new farm starts with a hint, saves itself, and swipes sow the chosen seed', () => {
    const g = farmGame();
    expect(String(g.f.vars.get('awayLine'))).toMatch(/swipe/i);
    expect(g.f.clock.saves).toBeGreaterThan(0);
    expect(g.f.vars.get('coins')).toBe(20);
    swipe(g, [0, 1, 2, 3]);
    expect(g.st.f.plots.slice(0, 4).every((p: Farm) => p.c === 'wheat')).toBe(true);
    expect(g.st.f.inv.wheat).toBe(2);
    expect(g.f.sounds.filter((x) => x.startsWith('note:')).length).toBe(4);
    expect(g.f.named.get('Chip 1 count')!.text).toBe('2');
    expect(g.f.spawned.some((a) => a.name.startsWith('Sprout') && !a.dead)).toBe(true);
    // Saved after the swipe: the text holds the sown plots.
    expect(JSON.parse(String(g.f.vars.get('farm'))).plots[0].c).toBe('wheat');
    expect(g.f.vars.get('awayLine')).toBe('');
  });

  it('crops ripen by the clock and a swipe harvests them for XP', () => {
    const g = farmGame();
    swipe(g, [0, 1, 2, 3]);
    g.frame(15);
    expect(g.f.named.get('Plot 1 timer')!.text).toBe('30s');
    g.frame(FARM_DATA.crops[0].grow - 14);
    expect(g.f.spawned.filter((a) => a.name.startsWith('Icon wheat') && !a.dead).length).toBeGreaterThanOrEqual(4 + 1);
    swipe(g, [3, 2, 1, 0]);
    expect(g.st.f.inv.wheat).toBe(10);
    expect(g.st.f.xp).toBe(4);
    expect(g.f.texts.filter((t) => t === '+2 wheat').length).toBe(4);
    expect(g.f.vars.get('xpPct')).toBe(Math.round((4 / FARM_DATA.levels[1]) * 100));
  });

  it('locked seeds say when they open; picking a seed changes what is sown', () => {
    const g = farmGame();
    tap(g, [FARM_LAYOUT.chips.xs[1], FARM_LAYOUT.chips.y]);
    expect(g.f.texts).toContain('Opens at level 2');
    expect(g.st.f.sel).toBe('wheat');
    g.st.f.xp = FARM_DATA.levels[1];
    g.frame();
    expect(g.f.screens.has('Results')).toBe(false);
    g.f.advance(1);
    expect(g.f.screens.has('Results')).toBe(true);
    expect(g.f.vars.get('resultTitle')).toBe('Farm level 2!');
    expect(String(g.f.vars.get('resultLine'))).toMatch(/Corn/);
    tap(g, [FARM_LAYOUT.chips.xs[1], FARM_LAYOUT.chips.y]);
    expect(g.st.f.sel).toBe('corn');
    swipe(g, [5]);
    expect(g.st.f.plots[5].c).toBe('corn');
  });

  it('tapping the coop feeds the hens and, later, collects eggs', () => {
    const g = farmGame();
    tap(g, FARM_LAYOUT.coop);
    expect(g.st.f.inv.wheat).toBe(5);
    expect(g.f.texts).toContain('Yum!');
    g.frame(20);
    expect(g.f.named.get('Hens status')!.text).toMatch(/Busy/);
    g.frame(21);
    expect(g.f.named.get('Hens status')!.text).toBe('Tap to collect!');
    tap(g, FARM_LAYOUT.coop);
    expect(g.st.f.inv.egg).toBe(3);
    expect(g.f.named.get('Goods 1 count')!.text).toBe('3');
    // The cow pen is locked at level 1.
    tap(g, FARM_LAYOUT.pen);
    expect(g.f.named.get('Cows lock')!.visible).toBe(true);
    expect(g.f.texts).toContain('Opens at level 3');
  });

  it('the bakery opens a recipe card; picking a recipe bakes it', () => {
    const g = farmGame();
    g.st.f.xp = FARM_DATA.levels[1]; g.st.f.inv.wheat = 6;
    g.frame();
    tap(g, FARM_LAYOUT.bakery);
    expect(g.f.named.get('Recipe panel')!.visible).toBe(true);
    expect(g.f.named.get('Recipe 1 text')!.text).toMatch(/^Bread · wheat 3\/3/);
    expect(g.f.named.get('Recipe 2 text')!.text).toMatch(/opens at level 3/);
    tap(g, [0, FARM_LAYOUT.panel.ys[0]]);
    expect(g.f.named.get('Recipe panel')!.visible).toBe(false);
    expect(g.st.f.bakery.r).toBe('bread');
    expect(g.st.f.inv.wheat).toBe(3);
    g.frame(41);
    tap(g, FARM_LAYOUT.bakery);
    expect(g.st.f.inv.bread).toBe(1);
  });

  it('a filled order rides off in the truck and pays when it comes back', () => {
    const g = farmGame();
    g.frame(5);
    const o = g.st.f.orders[0];
    for (const it in o.items) g.st.f.inv[it] = (g.st.f.inv[it] || 0) + o.items[it];
    const coins = g.st.f.coins;
    tap(g, [FARM_LAYOUT.board[0], FARM_LAYOUT.cards.ys[0]]);
    expect(g.st.f.truck.away).toBe(true);
    expect(g.f.named.get('Truck')!.x).toBe(8);
    expect(g.f.sounds).toContain('whoosh');
    for (let i = 0; i < 13 * 4; i++) g.frame();
    expect(g.st.f.coins).toBe(coins + o.coins);
    expect(g.f.named.get('Truck')!.x).toBeCloseTo(FARM_LAYOUT.truck[0], 5);
    expect(g.f.texts.some((t) => t.startsWith('+$' + o.coins))).toBe(true);
    expect(g.f.vars.get('coins')).toBe(coins + o.coins);
  });

  it('a returning player is greeted with what grew while away', () => {
    const g = farmGame();
    swipe(g, [0, 1, 2, 3, 4, 5]);
    const saved = String(g.f.vars.get('farm'));
    const g2 = farmGame({ farm: saved }, false, T0 + 3 * 3600, 3 * 3600);
    expect(String(g2.f.vars.get('awayLine'))).toMatch(/^Welcome back! You were away 180m00 · 6 plots are ripe/);
    expect(g2.f.texts).toContain('6 plots ready to harvest!');
    expect(g2.st.f.plots.slice(0, 6).every((p: Farm) => p.c === 'wheat')).toBe(true);
  });

  it('the title demo farms by itself, faster, without touching the saved farm', () => {
    const saved = core.saveText(core.newFarm(T0));
    const g = farmGame({ farm: saved }, true);
    for (let i = 0; i < 4 * 60; i++) g.frame();
    expect(g.st.f.xp).toBeGreaterThan(95);
    expect(g.f.vars.get('farm')).toBe(saved);
    expect(g.f.clock.saves).toBe(0);
    expect(g.f.screens.has('Results')).toBe(false);
  });
});

describe('Sunny Farm project', () => {
  const p = sunnyFarmProject();
  it('is a valid 2D project', () => {
    expect(projectProblems(p)).toEqual([]);
    expect(p.example).toBe('sunnyfarm');
    expect(p.scenes.map((s) => s.name)).toEqual(['Title', 'Play']);
    expect(p.variables.find((v) => v.name === 'farm')!.saved).toBe(true);
  });
  it('has the icon and plant templates hidden, and the objects the script uses', () => {
    const items = ['wheat', 'corn', 'carrot', 'tomato', 'strawberry', 'egg', 'milk', 'bread', 'cookies', 'pizza', 'cake'];
    for (const sc of p.scenes) {
      for (const n of [...items.map((k) => `Icon ${k}`), 'Sprout', 'Young plant']) { const o = sc.objects.find((x) => x.name === n); expect(o, `${sc.name}: ${n}`).toBeDefined(); expect(o!.visible).toBe(false); }
      for (const n of ['Truck', 'Recipe panel', 'Plot 12', 'Plot 12 timer', 'Chip 5', 'Card 3 need 3', 'Recipe 4 text', 'Hens status', 'Cows lock', 'Bakery smoke', 'Goods 6 count']) expect(sc.objects.filter((o) => o.name === n).length, `${sc.name}: ${n}`).toBe(1);
      expect(sc.objects.filter((o) => o.tags?.includes('hen')).length).toBe(3);
      expect(sc.objects.filter((o) => o.tags?.includes('cow')).length).toBe(2);
    }
  });
  it('compiles its scripts', () => {
    for (const s of p.scripts) expect(compileScript(s).error, s.name).toBeUndefined();
  });
});

describe('Sunny Farm in a game feed', () => {
  it('the preview card farms by itself at 8x on the play screen, shows its numbers and ignores touches', () => {
    const g = farmGame({}, false, T0, 0, 'preview');
    expect(g.st.demo).toBe(true);
    for (let i = 0; i < 4 * 40; i++) {
      g.frame();
      if (i % 8 === 0) tap(g, [FARM_LAYOUT.chips.xs[1], FARM_LAYOUT.chips.y]);
    }
    expect(g.st.f.xp).toBeGreaterThan(95);
    expect(Number(g.f.vars.get('xp'))).toBe(g.st.f.xp);
    expect(g.st.hand).toBeNull();
    expect(g.f.screens.has('Results')).toBe(false);
    expect(g.f.feed.overs).toEqual([]);
  });

  it('a run is one fast day on a new farm: the clock runs 4x, levels pop up without a card, sunset ends it with the XP', () => {
    // A saved farm from an earlier session does not exist in a feed; the run starts from a new one.
    const g = farmGame({}, false, T0, 0, 'play');
    expect(g.f.vars.get('dayLeft')).toBe(120);
    swipe(g, [0, 1, 2, 3]);
    for (let i = 0; i < 4 * 12; i++) g.frame();              // 12 s: wheat (45 s) is ripe at 4x
    swipe(g, [3, 2, 1, 0]);
    expect(g.st.f.xp).toBe(4);
    expect(g.f.vars.get('xp')).toBe(4);
    // A level up is a pop, not the level-up card (it would stop a short day).
    g.st.f.xp = FARM_DATA.levels[1];
    g.frame(); g.f.advance(1);
    expect(g.f.screens.has('Results')).toBe(false);
    expect(g.f.texts).toContain('Farm level 2!');
    for (let i = 0; i < 4 * 110 && !g.f.feed.overs.length; i++) g.frame();
    expect(g.f.feed.overs).toEqual([g.st.f.xp]);
    expect(g.f.vars.get('dayLeft')).toBe(0);
    // After sunset the farm stands still and taps do nothing.
    const wheat = g.st.f.inv.wheat;
    tap(g, plotXY(5)); g.frame();
    expect(g.st.f.inv.wheat).toBe(wheat);
    expect(g.f.feed.overs).toHaveLength(1);
  });

  it('the gallery example carries its feed setup: the farm at once, its own demo, scored by XP', () => {
    const p = EXAMPLES.find((e) => e.id === 'sunnyfarm')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play' }, preview: { scene: 'Play', autoplay: 'none' }, score: 'xp' });
    expect(p.settings.feed!.palette).toHaveLength(6);
    expect(p.variables.some((v) => v.name === 'xp')).toBe(true);
  });
});
