/**
 * Army Merge, headless: the shop (prices rise, no coins or a full grid refuse), the grid (merge twins
 * into the next rank, move onto empty tiles, swap different units), the battle (a stronger army wins,
 * nobody on your side loses, the giant comes every fifth level), the rewards and the saved progress,
 * and a bot that buys and merges greedily climbing through the first levels.
 */
import { describe, expect, it } from 'vitest';
import { ARMY_LEVELS, ARMY_SOURCE, COLS, ROWS, START_COINS, armyMergeProject, enemyBudget, priceOf, unitPower } from '../src/examples/strategy/armymerge';
import { EXAMPLES } from '../src/examples';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

interface Unit { kind: string; tier: number; side: string; dead: boolean; hp: number; maxHp: number; a: FakeActor | null }

function start(vars: Record<string, number | string | boolean> = {}, feedMode: 'play' | 'preview' | null = null) {
  const f = fakeGame({ level: 1, coins: START_COINS, army: '[]', boughtSoldiers: 0, boughtArchers: 0, bestLevel: 1, bestTier: 1, canNext: false, score: 0, ...vars });
  f.feed.mode = feedMode;
  const me = new FakeActor('Army');
  const s = runScript(ARMY_SOURCE, 'Army', f, me, { seed: 7 });
  s.start();
  const frame = (n = 1) => { for (let i = 0; i < n; i++) { f.advance(1 / 30); s.update(1 / 30); } };
  frame(10);
  return { f, s, st: s.state, me: me as FakeActor & Record<string, () => boolean>, frame };
}
type G = ReturnType<typeof start>;
const grid = (g: G) => g.st.grid as Array<Unit | null>;
const coins = (g: G) => Number(g.f.vars.get('coins'));

/** Merge every pair of twins, then buy the cheaper kind (keeping about a third archers) while coins and tiles last. */
function botPlan(g: G) {
  for (let guard = 0; guard < 200; guard++) {
    const m = g.st.core.findMerge();
    if (m) { expect(g.st.core.move(m.a, m.b)).toBe('merge'); continue; }
    const units = grid(g).filter(Boolean) as Unit[];
    const archers = units.filter((u) => u.kind === 'archer').length;
    const want = archers * 3 < units.length + 1 && Number(g.f.vars.get('level')) >= 2 ? 'archer' : 'soldier';
    const other = want === 'archer' ? 'soldier' : 'archer';
    if (g.st.core.buy(want)) continue;
    if (units.length < 4 && g.st.core.buy(other)) continue;
    break;
  }
}
/** Runs the fight to its end; returns whether it was won. */
function battle(g: G): boolean {
  expect(g.st.core.fight()).toBe(true);
  for (let i = 0; i < 30 * 70 && g.st.phase === 'fight'; i++) g.frame();
  expect(g.st.phase).toBe('over');
  g.frame(60);
  expect(g.f.screens.has('Results')).toBe(true);
  return g.f.vars.get('won') === true;
}
/** The saved variables carried into the next battle (like a scene restart). */
function carry(g: G) {
  const keep = ['level', 'coins', 'army', 'boughtSoldiers', 'boughtArchers', 'bestLevel', 'bestTier'];
  return Object.fromEntries(keep.map((k) => [k, g.f.vars.get(k)!]));
}

describe('Army Merge levels', () => {
  it('forty designed levels that grow, with a giant every fifth', () => {
    expect(ARMY_LEVELS.length).toBe(40);
    for (const L of ARMY_LEVELS) {
      expect(L.units.length + (L.giant ? 1 : 0)).toBeGreaterThan(0);
      expect(L.units.length + (L.giant ? 1 : 0)).toBeLessThanOrEqual(COLS * ROWS);
      const tiles = new Set(L.units.map((u) => u.i));
      if (L.giant) tiles.add(L.giant.i);
      expect(tiles.size).toBe(L.units.length + (L.giant ? 1 : 0));
      for (const i of tiles) expect(i >= 0 && i < COLS * ROWS).toBe(true);
      expect(!!L.giant).toBe(L.n % 5 === 0);
      // The power shown is close to the level's budget.
      expect(L.power / enemyBudget(L.n)).toBeGreaterThan(0.6);
      expect(L.power / enemyBudget(L.n)).toBeLessThan(1.5);
      expect(L.name.length).toBeGreaterThan(2);
    }
    for (let i = 1; i < ARMY_LEVELS.length; i++) expect(ARMY_LEVELS[i].reward).toBeGreaterThan(ARMY_LEVELS[i - 1].reward);
    expect(ARMY_LEVELS[0].units.every((u) => u.t === 'soldier' && u.tier === 1)).toBe(true);
    expect(ARMY_LEVELS[19].units.some((u) => u.tier >= 3)).toBe(true);
    expect(unitPower('soldier', 2)).toBeGreaterThan(2 * unitPower('soldier', 1));
  });
});

describe('Army script, headless', () => {
  it('buying spends coins, raises the price, and refuses with too few coins or a full grid', () => {
    const g = start();
    expect(g.f.vars.get('priceSoldier')).toBe(priceOf('soldier', 0));
    expect(g.st.core.buy('soldier')).toBe(true);
    expect(coins(g)).toBe(START_COINS - priceOf('soldier', 0));
    expect(g.f.vars.get('priceSoldier')).toBe(priceOf('soldier', 1));
    expect(g.f.vars.get('boughtSoldiers')).toBe(1);
    expect(grid(g).filter(Boolean).length).toBe(1);
    expect(g.f.vars.get('myPower')).toBe(unitPower('soldier', 1));
    // Spend down to nothing: the next one is refused.
    while (g.st.core.buy('soldier') || g.st.core.buy('archer'));
    expect(coins(g)).toBeLessThan(Number(g.f.vars.get('priceSoldier')));
    expect(coins(g)).toBeLessThan(Number(g.f.vars.get('priceArcher')));
    const n = grid(g).filter(Boolean).length;
    expect(g.st.core.buy('archer')).toBe(false);
    expect(grid(g).filter(Boolean).length).toBe(n);
    expect(g.f.texts.some((t) => t.startsWith('Need'))).toBe(true);
    // A full grid refuses even with coins.
    const full = start({ coins: 99999, army: JSON.stringify(Array.from({ length: 15 }, (_, i) => [i, i % 2 ? 'a' : 's', 1 + (i % 3)])) });
    expect(full.st.core.buy('soldier')).toBe(false);
    expect(coins(full)).toBe(99999);
    expect(full.f.texts).toContain('Grid full: merge twins!');
  });

  it('merges twins into the next rank, moves onto empty tiles and swaps different units', () => {
    const g = start({ army: JSON.stringify([[0, 's', 1], [1, 's', 1], [2, 'a', 1], [3, 's', 2]]) });
    expect(g.f.vars.get('myPower')).toBe(2 * unitPower('soldier', 1) + unitPower('archer', 1) + unitPower('soldier', 2));
    expect(g.st.core.move(0, 1)).toBe('merge');
    const u = grid(g)[1]!;
    expect(u.kind).toBe('soldier');
    expect(u.tier).toBe(2);
    expect(grid(g)[0]).toBeNull();
    expect(g.f.texts.some((t) => t.startsWith('Rank 2!'))).toBe(true);
    // Two rank-2 soldiers make a rank 3.
    expect(g.st.core.move(1, 3)).toBe('merge');
    expect(grid(g)[3]!.tier).toBe(3);
    expect(g.f.vars.get('bestTier')).toBe(3);
    // A soldier onto an archer: they swap.
    expect(g.st.core.move(3, 2)).toBe('swap');
    expect(grid(g)[2]!.kind).toBe('soldier');
    expect(grid(g)[3]!.kind).toBe('archer');
    // Onto an empty tile: it moves.
    expect(g.st.core.move(2, 14)).toBe('move');
    expect(grid(g)[14]!.tier).toBe(3);
    // The army is saved as it is now.
    expect(JSON.parse(String(g.f.vars.get('army'))).sort()).toEqual([[14, 's', 3], [3, 'a', 1]].sort());
  });

  it('drags with the finger: pick a unit, drop it on its twin', () => {
    const g = start({ army: JSON.stringify([[2, 's', 1], [7, 's', 1]]) });
    const [x0, z0] = g.st.core.tileXZ('me', 2), [x1, z1] = g.st.core.tileXZ('me', 7);
    g.s.on('pointerDown', { x: 0, y: 0, world: [x0, 0, z0] });
    expect(g.st.drag).toBeTruthy();
    g.s.on('pointerMove', { x: 0, y: 0, world: [(x0 + x1) / 2, 0, (z0 + z1) / 2] });
    g.s.on('pointerUp', { x: 0, y: 0, world: [x1 + 0.2, 0, z1 - 0.2] });
    expect(grid(g)[2]).toBeNull();
    expect(grid(g)[7]!.tier).toBe(2);
    // Dropped off the grid: it goes back home.
    g.s.on('pointerDown', { x: 0, y: 0, world: [x1, 0, z1] });
    g.s.on('pointerUp', { x: 0, y: 0, world: [0, 0, -5] });
    expect(grid(g)[7]!.tier).toBe(2);
    expect(grid(g)[7]!.a!.position[2]).toBeCloseTo(z1);
  });

  it('a much stronger army wins and is paid; the level goes up and the army is kept', () => {
    const army = JSON.stringify([[1, 's', 4], [2, 's', 4], [12, 'a', 3]]);
    const g = start({ army });
    const before = coins(g);
    expect(Number(g.f.vars.get('myPower'))).toBeGreaterThan(Number(g.f.vars.get('enemyPower')));
    expect(battle(g)).toBe(true);
    expect(g.f.vars.get('level')).toBe(2);
    expect(coins(g)).toBeGreaterThanOrEqual(before + ARMY_LEVELS[0].reward);
    expect(g.f.vars.get('resultTitle')).toBe('Victory!');
    expect(String(g.f.vars.get('resultStars'))).toContain('★');
    expect(g.f.vars.get('army')).toBe(army);
    expect(g.f.sounds).toContain('cheer');
    // Every fallen enemy was cleared away.
    expect((g.st.foes as Unit[]).every((u) => u.dead && u.a!.dead)).toBe(true);
  });

  it('a weak army loses, earns a share of the coins and keeps its units', () => {
    const army = JSON.stringify([[2, 's', 1]]);
    const g = start({ level: 6, army });
    const before = coins(g);
    expect(battle(g)).toBe(false);
    expect(g.f.vars.get('level')).toBe(6);
    expect(coins(g)).toBe(before + Math.round(ARMY_LEVELS[5].reward * 0.4));
    expect(g.f.vars.get('resultTitle')).toBe('Defeat');
    expect(g.f.vars.get('army')).toBe(army);
  });

  it('doing nothing: no units, no fight', () => {
    const g = start();
    expect(g.st.core.fight()).toBe(false);
    expect(g.st.phase).toBe('plan');
    g.frame(300);
    expect(g.f.screens.has('Results')).toBe(false);
    expect(g.f.vars.get('level')).toBe(1);
  });

  it('archers shoot arrows and the giant of level 5 smashes with a shake', () => {
    const g = start({ level: 5, army: JSON.stringify([[2, 's', 3], [1, 's', 3], [3, 's', 3], [12, 'a', 3], [11, 'a', 3]]) });
    expect((g.st.foes as Unit[]).some((u) => u.kind === 'giant')).toBe(true);
    g.st.core.fight();
    let arrows = 0;
    for (let i = 0; i < 30 * 70 && g.st.phase === 'fight'; i++) { g.frame(); arrows = Math.max(arrows, g.st.arrows.length); }
    expect(arrows).toBeGreaterThan(0);
    expect(g.f.spawned.some((a) => a.name.startsWith('Arrow'))).toBe(true);
  });

  it('a greedy bot that buys and merges climbs through the first twenty levels', () => {
    let vars: Record<string, number | string | boolean> = {};
    let level = 1, battles = 0, losses = 0;
    while (level <= 20 && battles < 40) {
      const g = start(vars);
      botPlan(g);
      const won = battle(g);
      battles++;
      if (!won) losses++;
      vars = carry(g);
      level = Number(vars.level);
    }
    expect(level).toBeGreaterThan(20);
    expect(losses).toBeLessThanOrEqual(4);
    expect(Number(vars.bestTier)).toBeGreaterThanOrEqual(3);
  });

  it('level 1 is won by simply buying what the starting coins allow', () => {
    const g = start();
    while (g.st.core.buy('soldier'));
    expect(battle(g)).toBe(true);
  });
});

describe('Army Merge project', () => {
  it('is in the gallery with a menu and a battle scene built from hero models', () => {
    expect(EXAMPLES.find((e) => e.id === 'armymerge')?.section).toBe('strategy');
    const p = armyMergeProject();
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Battle']);
    const battle = p.scenes.find((s) => s.name === 'Battle')!;
    for (const n of ['Blue soldier', 'Blue archer', 'Red soldier', 'Red archer', 'Giant', 'Helmet', 'Shield', 'Hood', 'Quiver', 'Plume', 'Arrow', 'Tier ring', 'Badge', 'Bar back', 'Bar fill blue', 'Bar fill red', 'Army', 'Tile 15']) {
      expect(battle.objects.filter((o) => o.name === n).length, n).toBe(1);
    }
    const ids = new Set(p.assets.map((a) => a.id));
    for (const s of p.scenes) for (const o of s.objects) if (o.render?.asset) expect(ids.has(o.render.asset), o.name).toBe(true);
    for (const v of ['level', 'coins', 'army', 'boughtSoldiers', 'boughtArchers']) expect(p.variables.find((x) => x.name === v)?.saved, v).toBe(true);
    expect(ROWS * COLS).toBe(15);
  });
});

describe('Army Merge in a game feed', () => {
  it('the preview card plays itself: a bot buys, merges twins and presses FIGHT; touches are ignored', () => {
    const g = start({}, 'preview');
    expect(g.me.buySoldier()).toBe(false);
    expect(g.me.fight()).toBe(false);
    for (let i = 0; i < 30 * 20 && g.st.phase === 'plan'; i++) g.frame();
    expect(g.st.phase).not.toBe('plan');
    expect(g.f.sounds.filter((x) => x === 'place').length).toBeGreaterThanOrEqual(3);
    expect(g.st.merges).toBeGreaterThan(0);
    for (let i = 0; i < 30 * 70 && g.st.phase === 'fight'; i++) g.frame();
    expect(g.st.kills).toBeGreaterThan(0);
    g.frame(60);
    expect(g.f.screens.has('Results')).toBe(true);
    expect(g.f.vars.get('score')).toBe(0);
  });

  it('in play a tap picks a unit up and a tap on its twin merges them; a release the feed took moves nothing', () => {
    const g = start({ army: JSON.stringify([[2, 's', 1], [12, 's', 1]]) }, 'play');
    const [x0, z0] = g.st.core.tileXZ('me', 2), [x1, z1] = g.st.core.tileXZ('me', 12);
    // A vertical swipe the feed took: the unit goes home.
    g.s.on('pointerDown', { x: 0, y: 0, world: [x0, 0, z0] });
    g.s.on('pointerUp', { x: 0, y: 0, world: [x1, 0, z1], cancelled: true });
    expect(grid(g)[2]!.tier).toBe(1);
    expect(grid(g)[12]!.tier).toBe(1);
    expect(grid(g)[2]!.a!.position[2]).toBeCloseTo(z0);
    // Tap, tap: merged across rows.
    g.s.on('pointerDown', { x: 0, y: 0, world: [x0, 0, z0] });
    g.s.on('pointerUp', { x: 0, y: 0, world: [x0, 0, z0] });
    expect(g.st.picked).toBe(2);
    g.s.on('pointerDown', { x: 0, y: 0, world: [x1, 0, z1] });
    g.s.on('pointerUp', { x: 0, y: 0, world: [x1, 0, z1] });
    expect(g.st.picked).toBeNull();
    expect(grid(g)[2]).toBeNull();
    expect(grid(g)[12]!.tier).toBe(2);
    // Picked, then an empty tile: it moves there.
    const [x2, z2] = g.st.core.tileXZ('me', 4);
    g.s.on('pointerDown', { x: 0, y: 0, world: [x1, 0, z1] });
    g.s.on('pointerUp', { x: 0, y: 0, world: [x1, 0, z1] });
    g.s.on('pointerDown', { x: 0, y: 0, world: [x2, 0, z2] });
    g.s.on('pointerUp', { x: 0, y: 0, world: [x2, 0, z2] });
    expect(grid(g)[4]!.tier).toBe(2);
    expect(grid(g)[4]!.a!.position[1]).toBe(0);
  });

  it('a won level in a feed goes on (canNext, the level left to the feed) up to the fifth; a loss ends the run', () => {
    const g = start({ army: JSON.stringify([[1, 's', 4], [2, 's', 4], [12, 'a', 3]]) }, 'play');
    expect(battle(g)).toBe(true);
    expect(g.f.vars.get('canNext')).toBe(true);
    expect(g.f.vars.get('level')).toBe(1);   // the feed's results raise it
    expect(Number(g.f.vars.get('score'))).toBe(g.st.kills * 10 + 100);
    const fifth = start({ level: 5, army: JSON.stringify([[1, 's', 7], [2, 's', 7], [3, 's', 7], [12, 'a', 6]]) }, 'play');
    expect(battle(fifth)).toBe(true);
    expect(fifth.f.vars.get('canNext')).toBe(false);
    const lost = start({ level: 6, army: JSON.stringify([[2, 's', 1]]) }, 'play');
    expect(battle(lost)).toBe(false);
    expect(lost.f.vars.get('canNext')).toBe(false);
  });

  it('the gallery example carries its feed setup: level 1 at once, its own demo, Results chain the levels', () => {
    const p = EXAMPLES.find((e) => e.id === 'armymerge')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Battle', set: { level: 1 } }, preview: { scene: 'Battle', set: { level: 1 }, autoplay: 'none' }, results: { screens: ['Results'], next: 'canNext', level: 'level' }, score: 'score' });
    expect(p.settings.feed!.results!.addUp).toBeFalsy();
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
