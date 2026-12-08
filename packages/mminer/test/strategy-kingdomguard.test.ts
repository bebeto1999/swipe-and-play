/**
 * Kingdom Guard, headless: every map is well formed (the road enters from the top and ends at the
 * gate, build spots sit beside the road and apart, waves ramp up); a bot that builds and upgrades
 * towers wins every map; doing nothing loses; gold, upgrades, selling, armour against magic, fliers
 * passing guards, calling a wave early, lives, stars and saved progress behave.
 */
import { describe, expect, it } from 'vitest';
import {
  GATE, KG_LEVELS, KINDS, KINGDOM_GUARD_SOURCE, LIVES, SELL_BACK, TOWERS, VIEW, kingdomGuardProject, roadDistance, waveStrength, type TowerId,
} from '../src/examples/strategy/kingdomguard';
import { EXAMPLES } from '../src/examples';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

/* eslint-disable @typescript-eslint/no-explicit-any */
function start(levelNo: number, progress = '{}', feedMode: 'play' | 'preview' | null = null) {
  const f = fakeGame({ level: levelNo, progress, score: 0 });
  f.feed.mode = feedMode;
  const me = new FakeActor('Kingdom');
  const s = runScript(KINGDOM_GUARD_SOURCE, 'Kingdom', f, me, { level: 0, view: 0 });
  s.start();
  const frame = (n = 1) => { for (let i = 0; i < n; i++) { f.advance(1 / 30); s.update(1 / 30); } };
  return { f, s, st: s.state as any, me: me as any, frame };
}
type G = ReturnType<typeof start>;

/** The bot's plan: build four towers on the best spots, raise them, add more, raise everything. */
const PLAN_TYPES: TowerId[] = ['archer', 'barracks', 'mage', 'cannon', 'archer', 'mage', 'archer', 'cannon', 'mage', 'archer', 'barracks'];
function botStep(g: G) {
  const spots = g.st.spots as Array<{ tower: { lvl: number } | null }>;
  const built = spots.filter((s) => s.tower);
  const want: Array<() => boolean> = [];
  const nextFree = spots.findIndex((s) => !s.tower);
  const typeFor = PLAN_TYPES[built.length % PLAN_TYPES.length];
  if (built.length < 4 && nextFree >= 0) want.push(() => g.st.core.build(nextFree, typeFor));
  else {
    const low = spots.map((s, i) => ({ s, i })).filter((x) => x.s.tower && x.s.tower.lvl < 2);
    if (low.length) want.push(() => g.st.core.upgrade(low[0].i));
    else if (built.length < 7 && nextFree >= 0) want.push(() => g.st.core.build(nextFree, typeFor));
    else {
      const up = spots.map((s, i) => ({ s, i })).filter((x) => x.s.tower && x.s.tower.lvl < 3);
      if (up.length) want.push(() => g.st.core.upgrade(up[0].i));
      else if (nextFree >= 0) want.push(() => g.st.core.build(nextFree, typeFor));
    }
  }
  for (const w of want) w();
}
function playBot(levelNo: number, callEarly = false) {
  const g = start(levelNo);
  let t = 0;
  while (!g.st.over && t < 3000) {
    botStep(g);
    if (callEarly && g.st.flagUp && g.st.waveNo > 0 && g.st.enemies.length < 3) g.st.core.callWave();
    g.frame(15); t += 0.5;
  }
  return g;
}

describe('Kingdom Guard maps', () => {
  it('eight maps with growing waves', () => {
    expect(KG_LEVELS.length).toBeGreaterThanOrEqual(8);
    const totals = KG_LEVELS.map((L) => L.waves.reduce((s, _, w) => s + waveStrength(L, L.waves, w + 1), 0));
    for (let i = 1; i < totals.length; i++) expect(totals[i]).toBeGreaterThan(totals[i - 1]);
    // New raiders come in over the first maps: armour by map 2, fliers by map 3, the king by map 4.
    const kinds = (n: number) => new Set(KG_LEVELS[n - 1].waves.flat().map((g) => g[0]));
    expect(kinds(1).has('flyer')).toBe(false);
    expect(kinds(2).has('armoured')).toBe(true);
    expect(kinds(3).has('flyer')).toBe(true);
    expect(kinds(4).has('boss')).toBe(true);
  });

  for (const L of KG_LEVELS) {
    it(`${L.name}: road, spots and waves are well formed`, () => {
      const P = L.path;
      expect(P[0][1]).toBeGreaterThan(VIEW.top);
      expect(P[P.length - 1]).toEqual(GATE);
      for (const [x, y] of P) { expect(Math.abs(x)).toBeLessThanOrEqual(3.0); expect(y).toBeGreaterThanOrEqual(GATE[1]); }
      expect(L.spots.length).toBeGreaterThanOrEqual(7);
      for (const [x, y] of L.spots) {
        expect(roadDistance(P, x, y), `${L.name} spot ${x},${y} on the road`).toBeGreaterThanOrEqual(0.99);
        expect(Math.abs(x)).toBeLessThanOrEqual(3.2);
        expect(y).toBeGreaterThan(-5.0); expect(y).toBeLessThan(6.1);
      }
      for (let i = 0; i < L.spots.length; i++) for (let j = i + 1; j < L.spots.length; j++) {
        expect(Math.hypot(L.spots[i][0] - L.spots[j][0], L.spots[i][1] - L.spots[j][1])).toBeGreaterThanOrEqual(1.29);
      }
      for (const [, x, y] of L.decor) expect(roadDistance(P, x, y)).toBeGreaterThanOrEqual(0.89);
      expect(L.waves.length).toBeGreaterThanOrEqual(6);
      for (const w of L.waves) { expect(w.length).toBeGreaterThan(0); for (const [k, c] of w) { expect(KINDS[k]).toBeDefined(); expect(c).toBeGreaterThan(0); } }
      expect(waveStrength(L, L.waves, L.waves.length)).toBeGreaterThan(2 * waveStrength(L, L.waves, 1));
    });
  }
});

describe('Kingdom script, headless', () => {
  for (let n = 1; n <= KG_LEVELS.length; n++) {
    it(`a building bot wins map ${n} (${KG_LEVELS[n - 1].name})`, () => {
      const g = playBot(n, n % 2 === 0);
      expect(g.st.over).toBe(true);
      expect(g.f.vars.get('won'), `lives ${g.st.lives}`).toBe(true);
      const stars = JSON.parse(String(g.f.vars.get('progress'))).s[n - 1];
      expect(stars).toBeGreaterThanOrEqual(n === 1 ? 2 : 1);
      g.frame(60);
      expect(g.f.screens.has('Results')).toBe(true);
      expect(g.f.vars.get('canNext')).toBe(n < KG_LEVELS.length);
    });
  }

  it('doing nothing loses map 1', () => {
    const g = start(1);
    for (let i = 0; i < 30 * 400 && !g.st.over; i++) g.frame(1);
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('won')).toBe(false);
    expect(g.f.vars.get('lives')).toBe(0);
    expect(g.f.vars.get('resultTitle')).toBe('The gate has fallen');
    expect(JSON.parse(String(g.f.vars.get('progress'))).s?.[0] ?? 0).toBe(0);
  });

  it('building costs gold, upgrading raises the level, selling pays part back', () => {
    const g = start(1);
    const gold0 = g.f.vars.get('gold') as number;
    expect(gold0).toBe(KG_LEVELS[0].gold);
    expect(g.st.core.build(0, 'archer')).toBe(true);
    expect(g.f.vars.get('gold')).toBe(gold0 - TOWERS.archer.cost[0]);
    expect(g.st.core.build(0, 'mage')).toBe(false); // taken
    expect(g.st.core.upgrade(0)).toBe(true);
    expect(g.st.spots[0].tower.lvl).toBe(2);
    expect(g.f.vars.get('gold')).toBe(gold0 - TOWERS.archer.cost[0] - TOWERS.archer.cost[1]);
    const spent = TOWERS.archer.cost[0] + TOWERS.archer.cost[1];
    expect(g.st.core.sell(0)).toBe(Math.floor(spent * SELL_BACK));
    expect(g.st.spots[0].tower).toBeNull();
    // Not enough gold: nothing happens.
    g.st.gold = 10; g.f.vars.set('gold', 10);
    expect(g.st.core.build(1, 'cannon')).toBe(false);
    expect(g.f.sounds).toContain('fail');
    // Three levels at most.
    g.st.gold = 2000;
    g.st.core.build(2, 'mage'); g.st.core.upgrade(2); g.st.core.upgrade(2);
    expect(g.st.spots[2].tower.lvl).toBe(3);
    expect(g.st.core.upgrade(2)).toBe(false);
  });

  it('the build ring: tap a spot, tap a button to build; tap the tower to upgrade', () => {
    const g = start(1);
    const [x, y] = KG_LEVELS[0].spots[3];
    expect(g.st.core.tap(x, y)).toBe('menu');
    expect(g.st.menu.items.length).toBe(4);
    const mage = g.st.menu.items.find((i: any) => i.action === 'mage');
    expect(g.st.core.tap(mage.x, mage.y)).toBe('action');
    expect(g.st.spots[3].tower.type).toBe('mage');
    expect(g.st.menu).toBeNull();
    expect(g.st.core.tap(x, y + 0.6)).toBe('menu');
    const up = g.st.menu.items.find((i: any) => i.action === 'upgrade');
    g.st.core.tap(up.x, up.y);
    expect(g.st.spots[3].tower.lvl).toBe(2);
    // A tap on open grass closes nothing and builds nothing.
    expect(g.st.core.tap(0, -7.5)).toBe('none');
  });

  it('armour stops most of an arrow but not magic', () => {
    const g = start(3);
    const a = g.st.core.spawn('armoured'), b = g.st.core.spawn('armoured');
    const phys = g.st.core.hurt(a, 10, false), magic = g.st.core.hurt(b, 10, true);
    expect(magic).toBe(10);
    expect(phys).toBeCloseTo(10 * (1 - KINDS.armoured.armour));
    expect(a.hp).toBeGreaterThan(b.hp);
  });

  it('guards hold ground raiders but fliers fly over them', () => {
    const g = start(3);
    g.st.gold = 1000;
    // A guard post on the spot nearest the start of the road.
    const spots = g.st.spots as Array<{ x: number; y: number }>;
    let best = 0, bd = Infinity;
    spots.forEach((s, i) => { const d = Math.hypot(s.x - KG_LEVELS[2].path[1][0], s.y - KG_LEVELS[2].path[1][1]); if (d < bd) { bd = d; best = i; } });
    g.st.core.build(best, 'barracks');
    g.frame(60);
    const slime = g.st.core.spawn('grunt'), bat = g.st.core.spawn('flyer');
    let held = false;
    for (let i = 0; i < 30 * 20; i++) { g.frame(1); if (slime.blockedBy) held = true; }
    expect(held).toBe(true);
    expect(bat.blockedBy).toBeNull();
    expect(bat.dead || bat.d > slime.d).toBe(true);
  });

  it('calling a wave early pays a bonus and starts it', () => {
    const g = start(1);
    g.frame(30);
    expect(g.f.vars.get('flagUp')).toBe(true);
    const gold = g.f.vars.get('gold') as number;
    const bonus = g.me.callWave();
    expect(bonus).toBeGreaterThan(0);
    expect(g.f.vars.get('gold')).toBe(gold + bonus);
    expect(g.f.vars.get('wave')).toBe(1);
    expect(g.f.vars.get('flagUp')).toBe(false);
    expect(g.me.callWave()).toBe(0); // no flag, no call
    // The flag comes back once the wave has marched in; waiting it out gives no bonus.
    for (let i = 0; i < 30 * 40 && !g.st.flagUp; i++) g.frame(1);
    expect(g.st.flagUp).toBe(true);
    g.frame(30 * 15);
    expect(g.f.vars.get('wave')).toBe(2);
  });

  it('a leak costs lives; stars follow the lives left; progress opens the next map', () => {
    const g = start(1);
    g.st.core.callWave();
    const e = g.st.core.spawn('armoured');
    e.d = g.st.total - 0.01;
    g.frame(2);
    expect(g.f.vars.get('lives')).toBe(LIVES - KINDS.armoured.lives);
    expect(g.f.sounds).toContain('hit');
    // Win with 12 lives: two stars.
    const h = start(2);
    h.st.lives = 12;
    h.st.waveNo = h.st.L.waves.length; h.st.queue = []; h.st.enemies = [];
    h.st.flagUp = false;
    h.frame(40);
    expect(h.f.vars.get('won')).toBe(true);
    expect(h.f.vars.get('resultStars')).toBe('★★☆');
    const prog = JSON.parse(String(h.f.vars.get('progress')));
    expect(prog.s[1]).toBe(2);
    expect(h.f.vars.get('canNext')).toBe(true);
  });

  it('speed ×2 runs the battle twice as fast', () => {
    const g = start(1);
    g.me.toggleSpeed();
    expect(g.f.vars.get('speed')).toBe(2);
    g.frame(30);
    expect(g.st.clock).toBeCloseTo(2, 1);
    g.me.toggleSpeed();
    expect(g.f.vars.get('speed')).toBe(1);
  });

  it('the title map runs itself', () => {
    const f = fakeGame({ progress: '{}' });
    const s = runScript(KINGDOM_GUARD_SOURCE, 'Kingdom', f, new FakeActor('Kingdom'), { level: 5, view: 1 });
    s.start();
    for (let i = 0; i < 30 * 30; i++) { f.advance(1 / 30); s.update(1 / 30); }
    const st = s.state as any;
    expect(st.spots.filter((x: any) => x.tower).length).toBeGreaterThanOrEqual(4);
    expect(st.kills).toBeGreaterThan(0);
    expect(f.screens.has('Results')).toBe(false);
  });
});

describe('Kingdom Guard project', () => {
  it('is in the strategy gallery with a menu, level select and play scene', () => {
    expect(EXAMPLES.find((e) => e.id === 'kingdomguard')?.section).toBe('strategy');
    const p = kingdomGuardProject();
    expect(p.mode).toBe('2d');
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Levels', 'Play']);
    const play = p.scenes.find((s) => s.name === 'Play')!;
    const names = new Set(play.objects.map((o) => o.name));
    for (const n of ['Kingdom', 'Slime', 'Bat', 'Guard', 'Arrow', 'Cannonball', 'Magic bolt', 'Wave flag', 'Build spot', 'Road fill', 'Tree', 'Castle gate', 'Opt archer', 'Opt upgrade', 'Opt sell']) {
      expect(names.has(n), n).toBe(true);
    }
    for (const t of Object.values(TOWERS)) for (let l = 1; l <= 3; l++) expect(names.has(`${t.name} ${l}`), `${t.name} ${l}`).toBe(true);
    const ids = new Set(p.assets.map((a) => a.id));
    for (const s of p.scenes) for (const o of s.objects) {
      if (o.sprite?.asset) expect(ids.has(o.sprite.asset), o.name).toBe(true);
      for (const c of o.sprite?.clips ?? []) expect(ids.has(c.asset), o.name).toBe(true);
    }
    const levels = p.scenes.find((s) => s.name === 'Levels')!;
    expect(levels.objects.filter((o) => /^Level \d+$/.test(o.name)).length).toBe(KG_LEVELS.length);
  });
});

describe('Kingdom Guard in a game feed', () => {
  it('the preview card plays itself: a bot builds, raises towers and calls waves; touches are ignored', () => {
    const g = start(1, '{}', 'preview');
    const [x, y] = KG_LEVELS[0].spots[3];
    g.s.on('pointerDown', { x: 0, y: 0, world: [x, y, 0] });
    g.s.on('pointerUp', { x: 0, y: 0, world: [x, y, 0] });
    expect(g.st.menu).toBeNull();
    expect(g.me.callWave()).toBe(0);
    g.frame(30 * 90);
    const towers = g.st.spots.filter((sp: any) => sp.tower);
    expect(towers.length).toBeGreaterThanOrEqual(4);
    expect(towers.some((sp: any) => sp.tower.lvl >= 2)).toBe(true);
    expect(g.st.waveNo).toBeGreaterThanOrEqual(2);
    expect(g.st.kills).toBeGreaterThan(5);
    expect(g.f.sounds).not.toContain('fail');   // it never tries what it cannot pay for
    expect(g.f.vars.get('score')).toBe(0);
  });

  it('in play a tap acts on the release; a release the feed took (a vertical swipe) opens nothing', () => {
    const g = start(1, '{}', 'play');
    const [x, y] = KG_LEVELS[0].spots[3];
    g.s.on('pointerDown', { x: 0, y: 0, world: [x, y, 0] });
    expect(g.st.menu).toBeNull();
    g.s.on('pointerUp', { x: 0, y: 0, world: [x, y - 2, 0], cancelled: true });
    expect(g.st.menu).toBeNull();
    g.s.on('pointerDown', { x: 0, y: 0, world: [x, y, 0] });
    g.s.on('pointerUp', { x: 0, y: 0, world: [x, y, 0] });
    expect(g.st.menu).not.toBeNull();
    const archer = g.st.menu.items.find((i: any) => i.action === 'archer');
    g.s.on('pointerDown', { x: 0, y: 0, world: [archer.x, archer.y, 0] });
    g.s.on('pointerUp', { x: 0, y: 0, world: [archer.x, archer.y, 0] });
    expect(g.st.spots[3].tower.type).toBe('archer');
  });

  it('a feed run is the first map: 10 a raider beaten, 25 a life left; the Results screen ends it', () => {
    const g = start(1, '{}', 'play');
    expect(g.st.flagT).toBeLessThan(13);   // the first wave comes sooner in a feed
    let t = 0;
    while (!g.st.over && t < 3000) { botStep(g); g.frame(15); t += 0.5; }
    expect(g.f.vars.get('won')).toBe(true);
    expect(g.f.vars.get('score')).toBe(g.st.kills * 10 + g.st.lives * 25);
    expect(g.st.clock).toBeLessThan(300);   // a medium run: under five minutes
    g.frame(60);
    expect(g.f.screens.has('Results')).toBe(true);
  });

  it('outside a feed the score stays untouched and the first wave waits as before', () => {
    const g = start(1);
    expect(g.st.flagT).toBe(25);
    g.st.core.build(0, 'archer');
    g.frame(30 * 60);
    expect(g.st.kills).toBeGreaterThan(0);
    expect(g.f.vars.get('score')).toBe(0);
  });

  it('the gallery example carries its feed setup: map 1 at once, its own demo, the Results screen ends the run', () => {
    const p = EXAMPLES.find((e) => e.id === 'kingdomguard')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play', set: { level: 1 } }, preview: { scene: 'Play', set: { level: 1 }, autoplay: 'none' }, results: { screens: ['Results'] }, score: 'score' });
    expect(p.settings.feed!.results!.next).toBeUndefined();
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
