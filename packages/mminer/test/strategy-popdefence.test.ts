/**
 * Pop Defence, headless: the gardens are well formed (tracks on screen, room to build, harder gardens
 * shorter and longer-lasting), rounds ramp up, balloons peel layer by layer and pay per layer, the
 * special balloons keep their immunities (iron only to seed bombs, ink to none of them, snow cannot
 * freeze), a scripted gardener who buys and upgrades defenders wins every level, doing nothing loses,
 * selling refunds 70 %, and the result is saved and opens the next garden.
 */
import { describe, expect, it } from 'vitest';
import { BALLOON_TYPES, MAP_BOX, POP_DEFENCE_SOURCE, POP_MAPS, POP_ROUNDS, POP_TOWERS, SHOP, TOWER_R, TRACK_HALF, popDefenceProject, roundRbe } from '../src/examples/strategy/popdefence';
import { EXAMPLES } from '../src/examples';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Tower = { type: string; x: number; y: number; pa: number; pb: number; spent: number; s: Record<string, number> };
type Balloon = { t: string; hp: number; alive: boolean; d: number; frozen: number };

function start(levelNo: number, feedMode: 'play' | 'preview' | null = null) {
  const f = fakeGame({ level: levelNo, progress: '{}' });
  f.feed.mode = feedMode;
  const me = new FakeActor('Garden') as FakeActor & Record<string, any>;
  const s = runScript(POP_DEFENCE_SOURCE, 'Garden', f, me, { level: 0, view: 0 });
  s.start();
  const frame = (n = 1) => { for (let i = 0; i < n; i++) { f.advance(1 / 30); s.update(1 / 30); } };
  return { f, s, st: s.state, me, frame };
}
type G = ReturnType<typeof start>;

/** The open spot that covers the most track for a given reach. */
function bestSpot(g: G, range: number): [number, number] | null {
  let best: [number, number] | null = null, bestC = -1;
  for (let x = MAP_BOX.x0; x <= MAP_BOX.x1 + 1e-6; x += 0.25) {
    for (let y = MAP_BOX.y0; y <= MAP_BOX.y1 + 1e-6; y += 0.25) {
      if (!g.st.core.canPlace(x, y)) continue;
      const c = g.st.core.coverage(x, y, range) - y * 0.01;
      if (c > bestC) { bestC = c; best = [x, y]; }
    }
  }
  return best;
}

type Step = { place: string } | { up: number; path: 0 | 1 };
const PLAN: Step[] = [
  { place: 'hedgehog' }, { place: 'hedgehog' }, { up: 0, path: 0 }, { up: 1, path: 1 }, { place: 'cactus' }, { up: 0, path: 1 }, { up: 1, path: 0 },
  { place: 'frog' }, { up: 2, path: 1 }, { up: 3, path: 0 }, { place: 'hedgehog' }, { up: 4, path: 0 }, { up: 4, path: 1 }, { place: 'snowman' },
  { up: 0, path: 0 }, { up: 1, path: 1 }, { up: 4, path: 0 }, { place: 'frog' }, { up: 3, path: 1 }, { up: 6, path: 0 }, { up: 3, path: 0 }, { up: 6, path: 0 },
  { up: 2, path: 0 }, { up: 5, path: 1 }, { place: 'cactus' }, { up: 7, path: 1 }, { up: 7, path: 0 }, { up: 6, path: 1 },
];

/** A gardener: follows the plan when it can afford the next step, then buys the cheapest upgrade or another defender. */
function botAct(g: G) {
  const st = g.st;
  const money = st.money as number;
  const towers = st.towers as Tower[];
  if (st.plan === undefined) st.plan = 0;
  if (st.plan < PLAN.length) {
    const step = PLAN[st.plan];
    if ('place' in step) {
      if (money < POP_TOWERS[step.place].cost) return;
      const spot = bestSpot(g, POP_TOWERS[step.place].stats.range as number);
      if (spot) st.core.place(step.place, spot[0], spot[1]);
      st.plan++;
    } else {
      const t = towers[step.up];
      const tiers = POP_TOWERS[t.type].paths[step.path], have = step.path ? t.pb : t.pa;
      if (have >= tiers.length) { st.plan++; return; }
      if (money < tiers[have].cost) return;
      st.core.upgrade(t, step.path);
      st.plan++;
    }
    return;
  }
  let cheapest: { t: Tower; path: 0 | 1; cost: number } | null = null;
  for (const t of towers) for (const path of [0, 1] as const) {
    const tier = POP_TOWERS[t.type].paths[path][path ? t.pb : t.pa];
    if (tier && (!cheapest || tier.cost < cheapest.cost)) cheapest = { t, path, cost: tier.cost };
  }
  if (cheapest && money >= cheapest.cost) { st.core.upgrade(cheapest.t, cheapest.path); return; }
  const next = ['frog', 'hedgehog', 'cactus'][towers.length % 3];
  if (money >= POP_TOWERS[next].cost + 400) { const spot = bestSpot(g, POP_TOWERS[next].stats.range as number); if (spot) st.core.place(next, spot[0], spot[1]); }
}

function botPlay(levelNo: number, maxSeconds = 2400) {
  const g = start(levelNo);
  g.me.toggleSpeed();
  for (let i = 0; i < maxSeconds * 30 && !g.st.over; i++) {
    if (i % 10 === 0) { botAct(g); if (!g.st.active) g.st.core.startRound(); }
    g.frame();
  }
  return g;
}

describe('Pop Defence gardens', () => {
  it('five gardens: longer goals, tracks on screen with room to build', () => {
    expect(POP_MAPS.length).toBe(5);
    for (let i = 1; i < POP_MAPS.length; i++) expect(POP_MAPS[i].goal).toBeGreaterThan(POP_MAPS[i - 1].goal);
    expect(POP_MAPS[POP_MAPS.length - 1].len).toBeLessThan(POP_MAPS[0].len);
    for (const m of POP_MAPS) {
      // Starts and ends off the field (under the HUD or past an edge), runs through the field.
      const [s, e] = [m.pts[0], m.pts[m.pts.length - 1]];
      const off = (p: [number, number]) => p[1] > MAP_BOX.y1 + 0.8 || Math.abs(p[0]) > 4.2 || p[1] < SHOP.top - 0.6;
      expect(off(s), `${m.name} start`).toBe(true);
      expect(off(e), `${m.name} end`).toBe(true);
      for (const p of m.pts) {
        expect(Math.abs(p[0]), `${m.name} x`).toBeLessThanOrEqual(4.6);
        expect(p[1] <= 8.2 && p[1] >= -6.5, `${m.name} y ${p[1]}`).toBe(true);
        // Never under the shop bar while on screen.
        if (Math.abs(p[0]) < 3.9) expect(p[1] - TRACK_HALF, `${m.name} runs under the shop bar`).toBeGreaterThan(SHOP.top);
      }
      for (let i = 1; i < m.pts.length; i++) expect(Math.hypot(m.pts[i][0] - m.pts[i - 1][0], m.pts[i][1] - m.pts[i - 1][1])).toBeLessThan(0.4);
      expect(m.len).toBeGreaterThan(14);
    }
  });

  it('placing: not on the track, not on another defender, not off the field', () => {
    const g = start(1);
    const p = g.st.core.pointAt(8);
    expect(g.st.core.canPlace(p[0], p[1])).toBe(false);
    const spot = bestSpot(g, 1.9)!;
    expect(spot).not.toBeNull();
    expect(g.st.core.canPlace(spot[0], spot[1])).toBe(true);
    const t = g.st.core.place('hedgehog', spot[0], spot[1]);
    expect(t).toBeTruthy();
    expect(g.st.core.canPlace(spot[0] + TOWER_R, spot[1])).toBe(false);
    expect(g.st.core.place('hedgehog', spot[0], spot[1])).toBeNull();
    expect(g.st.core.canPlace(0, SHOP.y)).toBe(false);
    expect(g.st.core.canPlace(0, 7.5)).toBe(false);
    expect(g.st.money).toBe(POP_MAPS[0].cash - POP_TOWERS.hedgehog.cost);
    // Every garden has plenty of room.
    for (let n = 1; n <= POP_MAPS.length; n++) {
      const h = start(n);
      let open = 0;
      for (let x = MAP_BOX.x0; x <= MAP_BOX.x1; x += 0.5) for (let y = MAP_BOX.y0; y <= MAP_BOX.y1; y += 0.5) if (h.st.core.canPlace(x, y)) open++;
      expect(open, POP_MAPS[n - 1].name).toBeGreaterThan(40);
    }
  });

  it('rounds ramp up and bring new balloon kinds', () => {
    // Without the airships (a spike every other late round) every round brings more layers than the last.
    const base = (r: number) => POP_ROUNDS[r - 1].filter((g) => g.t !== 'blimp').reduce((n, g) => n + g.n * BALLOON_TYPES[g.t].rbe, 0);
    for (let r = 2; r <= 26; r++) expect(base(r), `round ${r}`).toBeGreaterThan(base(r - 1) * 0.95);
    expect(roundRbe(26)).toBeGreaterThan(roundRbe(1) * 15);
    const kinds = (r: number) => POP_ROUNDS[r - 1].map((g) => g.t);
    expect(kinds(1)).toEqual(['red']);
    expect(POP_ROUNDS.slice(0, 26).flat().map((g) => g.t)).toEqual(expect.arrayContaining(['blue', 'green', 'yellow', 'pink', 'ink', 'snow', 'iron', 'clay', 'blimp']));
    expect(kinds(22)).toContain('blimp');
    expect(POP_ROUNDS.slice(0, 12).flat().some((g) => ['iron', 'clay', 'blimp'].includes(g.t))).toBe(false);
    expect(BALLOON_TYPES.pink.rbe).toBe(5);
    expect(BALLOON_TYPES.blimp.rbe).toBe(160 + 4 * BALLOON_TYPES.clay.rbe);
  });
});

describe('Garden script, headless', () => {
  it('balloons peel layer by layer and pay per layer', () => {
    const g = start(1);
    const red = g.st.core.spawn('red', 3) as Balloon;
    const money = g.st.money;
    g.st.core.damage(red, 1, 'sharp');
    expect(red.alive).toBe(false);
    expect(g.st.money).toBe(money + 1);
    const green = g.st.core.spawn('green', 3) as Balloon;
    const kids = g.st.core.damage(green, 1, 'sharp') as Balloon[];
    expect(green.alive).toBe(false);
    const blue = kids.find((b) => b.alive)!;
    expect(blue.t).toBe('blue');
    expect(g.st.money).toBe(money + 2);
    // Two damage at once goes through two layers.
    const left = g.st.core.damage(blue, 2, 'sharp') as Balloon[];
    expect(left.every((b) => !b.alive)).toBe(true);
    expect(g.st.money).toBe(money + 4);
    expect(g.f.sounds.some((x) => x.startsWith('note:'))).toBe(true);
    // An ink balloon holds two pinks; a clay one takes ten hits.
    const ink = g.st.core.spawn('ink', 2) as Balloon;
    const inkKids = (g.st.core.damage(ink, 1, 'sharp') as Balloon[]).filter((b) => b.alive);
    expect(inkKids.map((b) => b.t)).toEqual(['pink', 'pink']);
    const clay = g.st.core.spawn('clay', 2) as Balloon;
    for (let i = 0; i < 9; i++) g.st.core.damage(clay, 1, 'sharp');
    expect(clay.alive).toBe(true);
    g.st.core.damage(clay, 1, 'sharp');
    expect(clay.alive).toBe(false);
  });

  it('immunities: iron only pops to bombs (or iron quills), ink shrugs off bombs, snow cannot be frozen', () => {
    const g = start(5);
    const iron = g.st.core.spawn('iron', 2) as Balloon;
    expect(g.st.core.damage(iron, 1, 'sharp')).toBeNull();
    expect(iron.alive).toBe(true);
    expect(g.f.texts).toContain('Clink!');
    g.st.core.damage(iron, 1, 'bomb');
    expect(iron.alive).toBe(false);
    const ink = g.st.core.spawn('ink', 2) as Balloon;
    expect(g.st.core.damage(ink, 1, 'bomb')).toBeNull();
    expect(ink.alive).toBe(true);
    const iron2 = g.st.core.spawn('iron', 2) as Balloon;
    g.st.core.damage(iron2, 1, 'heavy');
    expect(iron2.alive).toBe(false);
    // A Frosty freezes reds but not snow balloons.
    const spot = bestSpot(g, 1.4)!;
    const t = g.st.core.place('snowman', spot[0], spot[1]) as Tower;
    expect(t).toBeTruthy();
    // Find a point on the track within reach of the snowman.
    let d = 0;
    for (; d < g.st.total; d += 0.05) { const p = g.st.core.pointAt(d); if (Math.hypot(p[0] - t.x, p[1] - t.y) < 1.2) break; }
    expect(d).toBeLessThan(g.st.total);
    const red = g.st.core.spawn('red', d) as Balloon, snow = g.st.core.spawn('snow', d) as Balloon;
    g.frame(15);
    expect(red.frozen).toBeGreaterThan(0);
    expect(snow.frozen).toBe(0);
    const at = red.d;
    g.frame(10);
    expect(red.d).toBe(at);   // frozen balloons stand still
  });

  it('defenders shoot: a quill hog pops reds that pass it, a seed frog splashes a crowd', () => {
    const g = start(1);
    const spot = bestSpot(g, 1.9)!;
    g.st.core.place('hedgehog', spot[0], spot[1]);
    let d = 0;
    for (; d < 30; d += 0.1) { const p = g.st.core.pointAt(d); if (Math.hypot(p[0] - spot[0], p[1] - spot[1]) < 2.6) break; }
    const reds = [0, 1, 2].map((i) => g.st.core.spawn('red', Math.max(0, d - 1 - i * 0.4)) as Balloon);
    g.frame(150);
    expect(reds.every((b) => !b.alive)).toBe(true);
    expect((g.st.towers[0] as Tower & { pops: number }).pops).toBe(3);
    const h = start(1);
    const fs = bestSpot(h, 2.1)!;
    h.st.core.place('frog', fs[0], fs[1]);
    for (d = 0; d < 30; d += 0.1) { const p = h.st.core.pointAt(d); if (Math.hypot(p[0] - fs[0], p[1] - fs[1]) < 1.6) break; }
    const crowd = [0, 1, 2, 3, 4].map((i) => h.st.core.spawn('red', d + i * 0.08) as Balloon);
    h.frame(40);
    expect(crowd.filter((b) => !b.alive).length).toBeGreaterThanOrEqual(4);
    expect(h.f.texts.some((t) => t.startsWith('Pop x'))).toBe(true);
  });

  it('upgrades change the numbers; selling pays 70 % back', () => {
    const g = start(1);
    const spot = bestSpot(g, 1.9)!;
    const t = g.st.core.place('hedgehog', spot[0], spot[1]) as Tower;
    expect(t.s.pierce).toBe(2);
    expect(g.st.core.upgrade(t, 0)).toBe(true);
    expect(t.s.pierce).toBe(3);
    expect(g.st.core.upgrade(t, 1)).toBe(true);
    expect(t.s.every).toBeCloseTo(0.85 * 0.75);
    g.st.core.select(t);
    expect(g.f.vars.get('sel')).toBe(true);
    expect(String(g.f.vars.get('upA'))).toContain('Long');
    expect(t.spent).toBe(180 + 110 + 120);
    const before = g.st.money;
    expect(g.st.core.sell(t)).toBe(Math.floor(410 * 0.7));
    expect(g.st.money).toBe(before + 287);
    expect(g.st.towers.length).toBe(0);
    expect(g.f.vars.get('sel')).toBe(false);
    // Too poor: no purchase.
    g.st.money = 50;
    expect(g.st.core.place('frog', spot[0], spot[1])).toBeNull();
  });

  it('the shop: drag a card onto the grass to place a defender; tap a card, then the grass', () => {
    const g = start(1);
    const spot = bestSpot(g, 1.9)!;
    const cardX = (i: number) => (i - 2) * SHOP.cardW;
    g.s.on('pointerDown', { x: 0, y: 0, world: [cardX(0), SHOP.y, 0] });
    g.s.on('pointerMove', { x: 0, y: 0, world: [spot[0], spot[1] - 0.5, 0] });
    g.s.on('pointerUp', { x: 0, y: 0, world: [spot[0], spot[1] - 0.5, 0] });
    expect(g.st.towers.length).toBe(1);
    expect(g.st.towers[0].type).toBe('hedgehog');
    g.s.on('pointerDown', { x: 0, y: 0, world: [cardX(1), SHOP.y, 0] });
    g.s.on('pointerUp', { x: 0, y: 0, world: [cardX(1), SHOP.y, 0] });
    expect(g.st.armed).toBe('cactus');
    const s2 = bestSpot(g, 1.6)!;
    g.s.on('pointerDown', { x: 0, y: 0, world: [s2[0], s2[1], 0] });
    g.s.on('pointerUp', { x: 0, y: 0, world: [s2[0], s2[1], 0] });
    expect(g.st.towers.map((t: Tower) => t.type)).toEqual(['hedgehog', 'cactus']);
    // Tapping a defender selects it (the HUD shows its upgrades); tapping the grass lets go.
    g.s.on('pointerDown', { x: 0, y: 0, world: [spot[0], spot[1], 0] });
    expect(g.st.sel).toBe(g.st.towers[0]);
    g.me.upA();
    expect(g.st.towers[0].pa).toBe(1);
    g.s.on('pointerDown', { x: 0, y: 0, world: [MAP_BOX.x0, MAP_BOX.y0, 0] });
    expect(g.st.sel).toBeNull();
  });

  it('doing nothing lets the balloons through: lives run out and the garden is lost', () => {
    const g = start(1);
    g.me.toggleAuto();
    g.me.startRound();
    let guard = 0;
    while (!g.st.over && guard++ < 30 * 600) g.frame();
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('won')).toBe(false);
    expect(g.f.vars.get('lives')).toBe(0);
    g.frame(40);
    expect(g.f.screens.has('Results')).toBe(true);
    expect(JSON.parse(String(g.f.vars.get('progress') ?? '{}')).s?.[0] ?? 0).toBe(0);
  });

  for (let n = 1; n <= POP_MAPS.length; n++) {
    it(`a gardener who buys and upgrades defenders wins level ${n} (${POP_MAPS[n - 1].name})`, () => {
      const g = botPlay(n);
      expect(g.st.round, `reached round ${g.st.round}, lives ${g.st.lives}`).toBe(POP_MAPS[n - 1].goal);
      expect(g.f.vars.get('won')).toBe(true);
      const prog = JSON.parse(String(g.f.vars.get('progress')));
      expect(prog.s[n - 1]).toBeGreaterThanOrEqual(1);
      if (n === 1) expect(prog.s[0]).toBe(3);
      expect(g.f.vars.get('canNext')).toBe(n < POP_MAPS.length);
      g.frame(60);
      expect(g.f.screens.has('Results')).toBe(true);
    }, 60000);
  }

  it('the title garden defends itself without touching the score', () => {
    const f = fakeGame({ level: 3, progress: '{"s":[2]}' });
    const me = new FakeActor('Garden');
    const s = runScript(POP_DEFENCE_SOURCE, 'Garden', f, me, { level: 1, view: 1 });
    s.start();
    expect(s.state.towers.length).toBe(4);
    for (let i = 0; i < 30 * 60; i++) { f.advance(1 / 30); s.update(1 / 30); }
    expect(s.state.round).toBeGreaterThan(1);
    expect(s.state.pops).toBeGreaterThan(20);
    expect(f.vars.get('progress')).toBe('{"s":[2]}');
    expect(f.vars.get('level')).toBe(3);
  });
});

describe('Pop Defence project', () => {
  it('is in the strategy gallery with a menu, a level select and a play scene', () => {
    expect(EXAMPLES.find((e) => e.id === 'popdefence')?.section).toBe('strategy');
    const p = popDefenceProject();
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Levels', 'Play']);
    const play = p.scenes.find((s) => s.name === 'Play')!;
    for (const n of ['Garden', 'Balloon', 'Airship', 'Hedgehog', 'Cactus', 'Frog', 'Snowman', 'Sunflower', 'Quill', 'Needle', 'Seed', 'Range', 'Track edge', 'Track fill', 'Card 1', 'Card 5', 'Selected name']) {
      expect(play.objects.filter((o) => o.name === n).length, n).toBe(1);
    }
    const ids = new Set(p.assets.map((a) => a.id));
    for (const s of p.scenes) for (const o of s.objects) if (o.sprite?.asset) expect(ids.has(o.sprite.asset), o.name).toBe(true);
    // The HUD buttons call methods the script defines.
    const src = p.scripts[0].source;
    for (const sc of p.screens) for (const e of sc.elements) for (const a of e.actions ?? []) if (a.type === 'callScript') expect(src).toContain(`me.${String(a.params.method)} =`);
  });
});

describe('Pop Defence in a game feed', () => {
  const cardX = (i: number) => (i - 2) * SHOP.cardW;

  it('the preview card plays itself: a bot places and upgrades defenders, rounds start by themselves; touches are ignored', () => {
    const g = start(1, 'preview');
    g.s.on('pointerDown', { x: 0, y: 0, world: [cardX(0), SHOP.y, 0] });
    g.s.on('pointerUp', { x: 0, y: 0, world: [cardX(0), SHOP.y, 0] });
    expect(g.st.armed).toBeNull();
    g.me.startRound();
    expect(g.st.round).toBe(0);
    g.frame(30 * 60);
    expect(g.st.towers.length).toBeGreaterThanOrEqual(3);
    expect(g.st.towers.some((t: Tower) => t.pa + t.pb > 0)).toBe(true);
    expect(g.st.round).toBeGreaterThanOrEqual(2);
    expect(g.st.pops).toBeGreaterThan(50);
    expect(g.f.sounds).not.toContain('fail');
  });

  it('a release the feed took (a vertical swipe to the next game) places nothing; tap a card, then the grass, still does', () => {
    const g = start(1, 'play');
    const spot = bestSpot(g, 1.9)!;
    g.s.on('pointerDown', { x: 0, y: 0, world: [cardX(0), SHOP.y, 0] });
    g.s.on('pointerMove', { x: 0, y: 0, world: [cardX(0) + 0.6, SHOP.y + 0.2, 0] });
    g.s.on('pointerUp', { x: 0, y: 0, world: [spot[0], spot[1], 0], cancelled: true });
    expect(g.st.towers.length).toBe(0);
    g.s.on('pointerDown', { x: 0, y: 0, world: [cardX(0), SHOP.y, 0] });
    g.s.on('pointerUp', { x: 0, y: 0, world: [cardX(0), SHOP.y, 0] });
    g.s.on('pointerDown', { x: 0, y: 0, world: [spot[0], spot[1], 0] });
    g.s.on('pointerUp', { x: 0, y: 0, world: [spot[0], spot[1], 0], cancelled: true });
    expect(g.st.towers.length).toBe(0);
    g.s.on('pointerDown', { x: 0, y: 0, world: [cardX(0), SHOP.y, 0] });
    g.s.on('pointerUp', { x: 0, y: 0, world: [cardX(0), SHOP.y, 0] });
    g.s.on('pointerDown', { x: 0, y: 0, world: [spot[0], spot[1], 0] });
    g.s.on('pointerUp', { x: 0, y: 0, world: [spot[0], spot[1], 0] });
    expect(g.st.towers.length).toBe(1);
  });

  it('a feed run is the first ten rounds, started by themselves; the score is the balloons popped and Results ends it', () => {
    const g = start(1, 'play');
    expect(g.f.vars.get('roundsGoal')).toBe(10);
    g.frame(30 * 9);
    expect(g.st.round).toBe(1);   // the first round came by itself
    let i = 0;
    for (; i < 30 * 400 && !g.st.over; i++) { if (i % 10 === 0) botAct(g); g.frame(); }
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('won')).toBe(true);
    expect(g.st.round).toBe(10);
    expect(i / 30 + 9).toBeLessThan(300);   // a medium run: under five minutes
    expect(Number(g.f.vars.get('pops'))).toBeGreaterThan(300);
    g.frame(40);
    expect(g.f.screens.has('Results')).toBe(true);
  }, 60000);

  it('outside a feed the garden keeps its full length and waits for Start', () => {
    const g = start(1);
    expect(g.f.vars.get('roundsGoal')).toBe(POP_MAPS[0].goal);
    g.frame(30 * 12);
    expect(g.st.round).toBe(0);
  });

  it('the gallery example carries its feed setup: garden 1 at once, its own demo, the Results screen ends the run', () => {
    const p = EXAMPLES.find((e) => e.id === 'popdefence')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play', set: { level: 1 } }, preview: { scene: 'Play', set: { level: 1 }, autoplay: 'none' }, results: { screens: ['Results'] }, score: 'pops' });
    expect(p.settings.feed!.results!.next).toBeUndefined();
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
