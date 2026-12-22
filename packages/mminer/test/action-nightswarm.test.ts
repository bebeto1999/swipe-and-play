/**
 * Night Swarm: the night script, played headless through its joystick. A bot that keeps away from
 * the swarm, picks up gems and chooses upgrades by a fixed taste survives night 1 to dawn (beats the
 * Night Lord) and saves stars; a player who never moves falls long before 10:00; weapons, gems,
 * level-ups, evolutions and chests work; the swarm stays pooled (no actor made twice per foe).
 */
import { describe, expect, it } from 'vitest';
import { ARENA, FOES, NIGHT, NIGHT_RUN_SOURCE, STAGES, VIEW, WEAPONS, nightSwarmProject } from '../src/examples/action/nightswarm';
import { EXAMPLES } from '../src/examples';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';
import { addControls } from './helpers/action-kit';

/* eslint-disable @typescript-eslint/no-explicit-any */

function start(night: number, vars: Record<string, number | string | boolean> = {}) {
  const f = fakeGame({ level: night, progress: '{}', ...vars });
  for (const n of ['Hero', 'Camera', 'Aura', 'Ground', 'Hero hp back', 'Hero hp fill']) f.named.set(n, new FakeActor(n));
  const c = addControls(f);
  const s = runScript(NIGHT_RUN_SOURCE, 'Night run', f, new FakeActor('Run'));
  s.start();
  const st = s.state.run;
  const frame = (dt = 1 / 30) => { f.advance(dt); s.update(dt); c.endFrame(); };
  return { f, s, st, c, frame };
}

const TASTE = ['evo:', 'w:knives', 'w:aura', 'w:bolt', 'i:wings', 'i:armor', 'w:whip', 'i:hourglass', 'i:heart', 'w:zap', 'i:candle', 'i:magnet', 'heal', 'might'];
const rank = (o: string) => { const i = TASTE.findIndex((t) => o.startsWith(t)); return i < 0 ? 99 : i; };

/** Picks the upgrade on the Level up screen the way the bot likes. */
function pickUpgrade(f: ReturnType<typeof start>['f'], st: any, idle = false) {
  if (!f.screens.has('Level up')) return;
  const keys: string[] = st.choices;
  const want = idle ? keys[0] : keys.slice().sort((a, b) => rank(a) - rank(b))[0];
  f.vars.set('pick', keys.indexOf(want) + 1);
  f.screens.delete('Level up');
}

/** The bot's stick: away from foes (bosses count triple), off the walls, towards gems and drops when it is safe. */
function botStick(st: any): { x: number; y: number } | null {
  const h = st.hero;
  let vx = 0, vy = 0;
  for (const f of st.foes) {
    const dx = h.x - f.x, dy = h.y - f.y, d = Math.hypot(dx, dy) || 0.01;
    const reach = f.kind === 'lord' ? 5 : f.kind === 'elite' ? 4 : f.mode === 'fly' ? 2.4 : 3.0;
    if (d > reach + f.r) continue;
    const w = (f.kind === 'lord' || f.kind === 'elite' ? 3 : 1) / Math.max(0.15, (d - f.r) * (d - f.r) + 0.1);
    vx += dx / d * w; vy += dy / d * w;
  }
  const m = 5;
  if (h.x < -ARENA.hw + m) vx += (-ARENA.hw + m - h.x) * 3;
  if (h.x > ARENA.hw - m) vx -= (h.x - (ARENA.hw - m)) * 3;
  if (h.y < -ARENA.hh + m) vy += (-ARENA.hh + m - h.y) * 3;
  if (h.y > ARENA.hh - m) vy -= (h.y - (ARENA.hh - m)) * 3;
  const danger = Math.hypot(vx, vy);
  // Circle around the swarm, turning the way that leads back towards the middle.
  if (danger > 0.5) { let tx = -vy, ty = vx; if (tx * -h.x + ty * -h.y < 0) { tx = -tx; ty = -ty; } vx += tx * 0.5; vy += ty * 0.5; }
  // Pick things up when it is calm enough.
  let goal: { x: number; y: number } | null = null, gd = 9;
  for (const d of st.drops) { const dd = Math.hypot(d.x - h.x, d.y - h.y); if (dd < 12 && dd < gd + 4) { goal = d; gd = dd - 4; } }
  if (!goal) for (const g of st.gems) { const dd = Math.hypot(g.x - h.x, g.y - h.y) - g.v * 0.2; if (dd < gd) { goal = g; gd = dd; } }
  if (goal && danger < 2.5) { const dx = goal.x - h.x, dy = goal.y - h.y, d = Math.hypot(dx, dy) || 1; const w = danger < 0.8 ? 1.5 : 0.6; vx += dx / d * w; vy += dy / d * w; }
  else if (danger < 0.3) { vx += -h.x * 0.05; vy += -h.y * 0.05; }
  const l = Math.hypot(vx, vy);
  return l < 0.05 ? null : { x: vx / l, y: vy / l };
}

function play(night: number, idle = false, seconds = NIGHT + 200) {
  const g = start(night);
  const { f, st, c, frame } = g;
  let low = st.hero.hp;
  for (let i = 0; i < seconds * 30 && !st.over; i++) {
    pickUpgrade(f, st, idle);
    const s = idle ? null : botStick(st);
    if (s) c.stick('move', s.x, s.y); else c.release('move');
    frame();
    low = Math.min(low, st.hero.hp);
  }
  for (let i = 0; i < 90; i++) frame();
  return { ...g, low };
}

describe('Night Swarm', { timeout: 20000 }, () => {
  it('a night ramps up: more foes allowed and faster spawns every minute, tougher nights after', () => {
    const { st, frame } = start(1);
    st.weapons = {}; st.t = 60; st.hero.hp = 1e9; st.rings = []; st.swarms = []; st.elites = [];
    let early = 0; for (let i = 0; i < 30 * 20; i++) { const n = st.nextId; frame(); early += st.nextId - n; }
    st.foes.length = 0; st.t = 420;
    let late = 0; for (let i = 0; i < 30 * 20; i++) { const n = st.nextId; frame(); late += st.nextId - n; if (st.over) break; }
    expect(late).toBeGreaterThan(early * 2);
    expect(STAGES.map((s) => s.hpK)).toEqual([...STAGES.map((s) => s.hpK)].sort((a, b) => a - b));
    expect(STAGES[2].rateK).toBeGreaterThan(STAGES[0].rateK);
    expect(FOES.lord.hp).toBeGreaterThan(FOES.elite.hp * 5);
    for (const k of Object.keys(WEAPONS)) expect(WEAPONS[k].evo).toBeTruthy();
  });

  it('a bot that keeps moving survives night 1, beats the Night Lord and saves its stars', () => {
    const { f, st, low } = play(1);
    expect(st.bossSpawned).toBe(true);
    expect(st.won).toBe(true);
    expect(st.kills).toBeGreaterThan(400);
    expect(st.lv).toBeGreaterThan(12);
    expect(Object.values(st.evolved).length).toBeGreaterThan(0);
    expect(low).toBeGreaterThan(0);
    expect(f.screens.has('Results')).toBe(true);
    const saved = JSON.parse(String(f.vars.get('progress')));
    expect(saved.s[0]).toBeGreaterThanOrEqual(1);
    expect(f.vars.get('canNext')).toBe(true);
  });

  it('the same bot also sees dawn on nights 2 and 3, taking more hits on the last', () => {
    const one = play(1), three = play(3);
    expect(play(2).st.won).toBe(true);
    expect(three.st.won).toBe(true);
    expect(three.low).toBeLessThan(one.low);
  }, 30000);

  it('a player who never moves falls well before dawn and keeps only a best time', () => {
    const { f, st } = play(1, true);
    expect(st.won).toBe(false);
    expect(st.t).toBeLessThan(NIGHT - 60);
    expect(f.vars.get('resultTitle')).toMatch(/^Fell at \d+:\d\d$/);
    const saved = JSON.parse(String(f.vars.get('progress')));
    expect(saved.s[0]).toBe(0);
    expect(saved.b[0]).toMatch(/^Best: \d+:\d\d$/);
  });

  it('foes spawn just outside the camera view and inside the field', () => {
    const { st, frame } = start(1);
    const seen = new Set<number>();
    for (let i = 0; i < 30 * 40; i++) {
      const before = new Set(st.foes.map((x: any) => x.id));
      for (const fo of st.foes) seen.add(fo.id);
      frame();
      for (const fo of st.foes) {
        if (before.has(fo.id)) continue;
        expect(Math.abs(fo.x) <= ARENA.hw && Math.abs(fo.y) <= ARENA.hh).toBe(true);
        const out = Math.abs(fo.x - st.hero.x) > VIEW.halfW || Math.abs(fo.y - st.hero.y) > VIEW.halfH;
        expect(out).toBe(true);
      }
      if (st.state === 'pick') st.state = 'play', st.pending = 0;
    }
    expect(seen.size).toBeGreaterThan(30);
  });

  it('gems level you up: three choices on the Level up screen, picking one applies it', () => {
    const { f, st, frame } = start(1);
    st.gems.push({ x: 0.5, y: 0, v: st.need, pull: false, act: null, look: null });
    for (let i = 0; i < 10; i++) frame();
    expect(st.state).toBe('pick');
    expect(st.lv).toBe(2);
    expect(st.choices.length).toBe(3);
    expect(f.screens.has('Level up')).toBe(true);
    expect(String(f.vars.get('choice1'))).toContain('·');
    const k = st.choices.findIndex((o: string) => o.startsWith('w:') || o.startsWith('i:'));
    const o = st.choices[k];
    f.vars.set('pick', k + 1); f.screens.delete('Level up');
    frame();
    expect(st.state).toBe('play');
    const [t, key] = o.split(':');
    expect(t === 'w' ? st.weapons[key] : st.items[key]).toBeGreaterThanOrEqual(1);
  });

  it('a level-5 weapon with its item evolves (from a chest or a level-up)', () => {
    const { st, frame } = start(1);
    st.weapons.knives = 5; st.items.wings = 1;
    st.drops.push({ id: 999, kind: 'chest', x: 0.3, y: 0, act: null });
    frame(); frame();
    expect(st.evolved.knives).toBe(true);
    expect(st.knives.length).toBe(6);
    st.weapons.bolt = 5; st.items.hourglass = 1;
    st.gems.push({ x: 0.2, y: 0, v: st.need, pull: false, act: null, look: null });
    for (let i = 0; i < 5; i++) frame();
    expect(st.choices[0]).toBe('evo:bolt');
  });

  it('weapons hit: whip on both sides, knives and aura on touch, zaps on screen', () => {
    const { st, frame } = start(1);
    st.weapons = { whip: 2, knives: 1, aura: 1, zap: 1 };
    st.spawnT = -1e9;
    const mk = (x: number, y: number) => { const fo: any = { id: 9000 + Math.round(x * 10 + y), kind: 'slime', x, y, r: 0.3, hp: 1000, maxHp: 1000, speed: 0, dmg: 0, hitCd: 0, knifeCd: 0, kx: 0, ky: 0, t: 0, vx: 0, vy: 0, mode: 'walk', modeT: 9, dx: 0, dy: 0, act: null, look: null }; st.foes.push(fo); return fo; };
    const left = mk(-1.5, 0.15), right = mk(1.5, 0.15), far = mk(0, 6);
    for (let i = 0; i < 30 * 4; i++) { frame(); left.x = -1.5; left.y = 0.15; right.x = 1.5; right.y = 0.15; far.x = 0; far.y = 6; }
    expect(left.hp).toBeLessThan(1000);
    expect(right.hp).toBeLessThan(1000);
    expect(far.hp).toBeLessThan(1000); // only the zap reaches it
  });

  it('touching foes hurts at most every 0.8 s each, and Iron Skin takes a point off', () => {
    const { st, frame } = start(1);
    st.spawnT = -1e9;
    st.weapons = {};
    st.foes.push({ id: 7777, kind: 'slime', x: 0.1, y: 0, r: 0.3, hp: 999, maxHp: 999, speed: 0, dmg: 7, hitCd: 0, knifeCd: 0, kx: 0, ky: 0, t: 0, vx: 0, vy: 0, mode: 'walk', modeT: 9, dx: 0, dy: 0, act: null, look: null });
    for (let i = 0; i < 30; i++) frame();
    expect(st.hero.hp).toBe(100 - 7 * 2);
    st.items.armor = 1;
    for (let i = 0; i < 24; i++) frame();
    expect(st.hero.hp).toBe(100 - 14 - 6);
  });

  it('the swarm is pooled: actors are reused, never one per foe', () => {
    const { f, st, frame } = start(1);
    let peak = 0;
    for (let i = 0; i < 30 * 150; i++) {
      pickUpgrade(f, st);
      frame();
      peak = Math.max(peak, st.foes.length + st.gems.length + st.shots.length);
    }
    expect(st.kills).toBeGreaterThan(30);
    expect(f.spawned.length).toBeLessThan(peak + 80);
    expect(f.spawned.length).toBeLessThan(st.kills + st.gems.length + st.foes.length);
  });

  it('is listed in the action section with three nights and its screens', () => {
    const ex = EXAMPLES.find((e) => e.id === 'nightswarm')!;
    expect(ex.section).toBe('action');
    expect(ex.mode).toBe('2d');
    const p = nightSwarmProject();
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Levels', 'Play']);
    expect(p.screens.map((s) => s.name)).toEqual(expect.arrayContaining(['Night HUD', 'Level up', 'Pause', 'Results']));
    const play = p.scenes.find((s) => s.name === 'Play')!;
    for (const n of ['Bat', 'Slime', 'Bee', 'Wraith', 'Brute', 'Elite', 'Night Lord', 'Bolt', 'Knife', 'Gem blue', 'Chest', 'Hero', 'Camera', 'Aura']) expect(play.objects.some((o) => o.name === n)).toBe(true);
  });
});

describe('Night Swarm in a game feed', { timeout: 20000 }, () => {
  it('the preview card plays itself: it walks, levels up and chooses upgrades with no input, and ignores touches', () => {
    const { f, s, c, frame } = start(1);
    f.feed.mode = 'preview';
    s.start();
    const run = s.state.run;
    let walked = 0, last = { x: run.hero.x, y: run.hero.y };
    for (let i = 0; i < 30 * 60 && !run.over; i++) {
      if (i % 25 === 0) { c.stick('move', 0, -1); s.on('pointerDown', { x: 0, y: 0, world: [5, 5, 0] }); s.on('pointerUp', { x: 0, y: 0, world: [5, 5, 0] }); }
      frame();
      walked += Math.hypot(run.hero.x - last.x, run.hero.y - last.y); last = { x: run.hero.x, y: run.hero.y };
    }
    expect(run.over).toBe(false);
    expect(walked).toBeGreaterThan(30);
    expect(run.kills).toBeGreaterThan(30);
    expect(run.lv).toBeGreaterThanOrEqual(3);
    expect(f.screens.has('Level up'), 'the preview chooses its upgrades itself').toBe(false);
    expect(Object.keys(run.weapons).length + Object.keys(run.items).length).toBeGreaterThan(1);
  });

  it('feed play: a tap walks the hero there; a touch the feed took (a vertical swipe) walks nowhere', () => {
    const { f, s, frame } = start(1);
    f.feed.mode = 'play';
    s.start();
    const run = s.state.run;
    run.spawnT = -1e9;
    const stick = (f.game as any).joystick('move');
    s.on('pointerDown', { x: 0, y: 0, world: [-3, 3, 0] });
    s.on('pointerUp', { x: 0, y: 0, world: [-3, 3, 0], cancelled: true });
    stick.tapped = true;
    for (let i = 0; i < 30; i++) { frame(); stick.tapped = false; }
    expect(Math.hypot(run.hero.x, run.hero.y)).toBeLessThan(1e-6);
    s.on('pointerDown', { x: 0, y: 0, world: [2, 3.55, 0] });
    s.on('pointerUp', { x: 0, y: 0, world: [2, 3.55, 0] });
    stick.tapped = true;
    for (let i = 0; i < 45; i++) { frame(); stick.tapped = false; }
    expect(Math.hypot(run.hero.x - 2, run.hero.y - 3)).toBeLessThan(0.2);
    for (let i = 0; i < 15; i++) frame();
    expect(Math.hypot(run.hero.x - 2, run.hero.y - 3), 'and stays there').toBeLessThan(0.2);
  });

  it('a feed run is a three-minute night: then a weaker Night Lord; beating it shows the results', () => {
    const { f, s, frame } = start(1);
    f.feed.mode = 'play';
    s.start();
    const run = s.state.run;
    expect(run.night).toBe(180);
    run.hero.hp = run.hero.maxHp = 1e9;
    run.t = 179.9;
    for (let i = 0; i < 10 && !run.bossSpawned; i++) frame();
    expect(run.bossSpawned).toBe(true);
    expect(run.boss.maxHp).toBeLessThan(FOES.lord.hp * 0.5);
    run.boss.hp = 1;
    run.boss.x = run.hero.x + 1; run.boss.y = run.hero.y;
    for (let i = 0; i < 30 * 10 && !run.over; i++) frame();
    expect(run.won).toBe(true);
    f.advance(3);
    expect(f.screens.has('Results')).toBe(true);
  });

  it('a fall in a feed run shows the results too, with the foes downed as the score', () => {
    const { f, s, frame } = start(1);
    f.feed.mode = 'play';
    s.start();
    const run = s.state.run;
    for (let i = 0; i < 30 * 170 && !run.over; i++) { pickUpgrade(f, run, true); frame(); }
    expect(run.over).toBe(true);
    expect(run.won).toBe(false);
    expect(f.vars.get('kills')).toBe(run.kills);
    f.advance(2);
    expect(f.screens.has('Results')).toBe(true);
  });

  it('the gallery example carries its feed setup: night 1 at once, its own demo, the results end the run', () => {
    const p = EXAMPLES.find((e) => e.id === 'nightswarm')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play', set: { level: 1 } }, preview: { scene: 'Play', autoplay: 'none' }, results: { screens: ['Results'] }, score: 'kills', length: 'medium' });
    expect(p.settings.feed!.verticalInput).toBe(true); // drag mode since 2026-12-22: the feed holds still while it plays
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
