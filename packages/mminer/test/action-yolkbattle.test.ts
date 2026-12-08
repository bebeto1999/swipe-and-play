/**
 * Yolk Battle: tables are well formed (cover inside the table, spawns and strawberries on free floor,
 * every spawn can reach every other), and the match script, played headless through its touch
 * controls (left stick, look drag, FIRE / JUMP / R buttons), behaves: a bot that aims with the drag
 * and strafes wins table 1 and saves stars, a player who never touches the screen loses with no
 * cracks, cover stops shots, five hits crack an egg, reloads take time, strawberries heal.
 */
import { describe, expect, it } from 'vitest';
import { ARENA, COVER_SIZE, EGG, GUN, LAYOUTS, PICKUPS, SPAWNS, TABLES, YOLK_MATCH_SOURCE, yolkBattleProject } from '../src/examples/action/yolkbattle';
import { EXAMPLES } from '../src/examples';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';
import { addControls, findPath } from './helpers/action-kit';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Box = { x: number; z: number; hx: number; hz: number; h: number };

function start(table: number) {
  const f = fakeGame({ level: table, progress: '{}' });
  for (const n of ['Player', 'Camera', 'Muzzle flash', 'Egg 1', 'Egg 2', 'Egg 3', 'Egg 4', 'Egg 5', 'Strawberry 1', 'Strawberry 2', 'Strawberry 3', 'Strawberry 4']) f.named.set(n, new FakeActor(n));
  const c = addControls(f);
  const s = runScript(YOLK_MATCH_SOURCE, 'Yolk match', f, new FakeActor('Match'));
  s.start();
  const st = s.state.match;
  const frame = (dt = 1 / 30) => { f.advance(dt); s.update(dt); c.endFrame(); };
  return { f, s, st, c, frame };
}

const boxesOf = (layout: number): Box[] => LAYOUTS[layout].map(([x, z, look, rot]) => { const s = COVER_SIZE[look]; return { x, z, hx: rot ? s.hz : s.hx, hz: rot ? s.hx : s.hz, h: s.h }; });
const AREA = { minX: -ARENA.hw, maxX: ARENA.hw, minZ: -ARENA.hw, maxZ: ARENA.hw };
const blocked = (boxes: Box[], r: number) => (x: number, z: number) => Math.abs(x) > ARENA.hw - r || Math.abs(z) > ARENA.hw - r || boxes.some((b) => Math.abs(x - b.x) < b.hx + r && Math.abs(z - b.z) < b.hz + r);

function segBox3(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, b: Box) {
  let t0 = 0, t1 = 1;
  const o = [x0, y0, z0], d = [x1 - x0, y1 - y0, z1 - z0], mn = [b.x - b.hx, -1, b.z - b.hz], mx = [b.x + b.hx, b.h, b.z + b.hz];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (o[i] < mn[i] || o[i] > mx[i]) return -1; continue; }
    let ta = (mn[i] - o[i]) / d[i], tb = (mx[i] - o[i]) / d[i];
    if (ta > tb) [ta, tb] = [tb, ta];
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
    if (t0 > t1) return -1;
  }
  return t0;
}
const sight = (boxes: Box[], a: any, b: any) => boxes.every((x) => segBox3(a.x, a.y + EGG.eye, a.z, b.x, b.y + 0.85, b.z, x) < 0);
const wrap = (a: number) => { a = (a + 180) % 360; if (a < 0) a += 360; return a - 180; };
const yawOf = (dx: number, dz: number) => Math.atan2(dx, dz) * 180 / Math.PI;

/**
 * The bot: turns the view with the look drag (at most 360°/s), holds FIRE when lined up, strafes at
 * a comfortable range, walks a path to the nearest rival when it sees nobody and to a strawberry
 * when hurt.
 */
function play(table: number, idle = false, seconds = 330) {
  const g = start(table);
  const { f, st, c, frame } = g;
  const boxes: Box[] = st.boxes;
  let yaw = st.eggs[0].yaw, pitch = 0, strafe = 1, strafeT = 0, path: Array<[number, number]> | null = null, pathT = 0;
  for (let i = 0; i < seconds * 30 && !st.over; i++) {
    const me = st.eggs[0];
    if (idle || !me.alive) { c.release('fp-move'); c.press('fire', false); frame(); continue; }
    yaw = me.yaw; pitch = me.pitch;
    const rivals = st.eggs.filter((e: any) => e !== me && e.alive);
    const seen = rivals.filter((e: any) => Math.hypot(e.x - me.x, e.z - me.z) < 24 && sight(boxes, me, e)).sort((a: any, b: any) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z));
    let wx = 0, wz = 0, fire = false;
    const T = seen[0];
    strafeT -= 1 / 30;
    if (strafeT <= 0) { strafe = -strafe; strafeT = 0.6 + (i % 7) * 0.12; }
    if (T) {
      const dx = T.x - me.x, dz = T.z - me.z, d = Math.hypot(dx, dz);
      const wy = yawOf(dx, dz), wp = Math.atan2(T.y + 0.85 - (me.y + EGG.eye), d) * 180 / Math.PI;
      const ty = Math.max(-12, Math.min(12, wrap(wy - yaw))), tp = Math.max(-12, Math.min(12, wp - pitch));
      c.pad('fp-look', -ty / GUN.look, -tp / GUN.look);
      fire = Math.abs(wrap(wy - yaw)) < 3 && me.ammo > 0;
      wx = -dz / d * strafe; wz = dx / d * strafe;
      if (d > 11) { wx += dx / d; wz += dz / d; } else if (d < 5) { wx -= dx / d; wz -= dz / d; }
      path = null;
    } else {
      // Nobody in sight: a strawberry when hurt, else the nearest rival.
      if (me.ammo < GUN.mag) c.press('reload', true);
      const berry = me.hp < 60 ? st.pickups.filter((p: any) => p.on).sort((a: any, b: any) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0] : null;
      const goal = berry || rivals.sort((a: any, b: any) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0];
      if (goal) {
        pathT -= 1 / 30;
        if (!path || pathT <= 0) { path = findPath(me.x, me.z, goal.x, goal.z, AREA, blocked(boxes, EGG.r + 0.1), 0.4); pathT = 0.5; }
        while (path && path.length > 1 && Math.hypot(path[0][0] - me.x, path[0][1] - me.z) < 0.4) path.shift();
        const p = path && path.length ? path[0] : [goal.x, goal.z];
        const dx = p[0] - me.x, dz = p[1] - me.z, d = Math.hypot(dx, dz) || 1;
        wx = dx / d; wz = dz / d;
        const ty = Math.max(-8, Math.min(8, wrap(yawOf(dx, dz) - yaw)));
        c.pad('fp-look', -ty / GUN.look, pitch / GUN.look);
      }
    }
    // World direction -> stick (y forward, x right of the view).
    const fx = Math.sin(yaw * Math.PI / 180), fz = Math.cos(yaw * Math.PI / 180);
    c.stick('fp-move', wx * -fz + wz * fx, wx * fx + wz * fz);
    c.press('fire', fire);
    frame();
    c.press('reload', false);
  }
  for (let i = 0; i < 60; i++) frame();
  return g;
}

describe('Yolk Battle', { timeout: 20000 }, () => {
  it('tables get harder: more bots, higher targets, sharper aim', () => {
    for (let i = 1; i < TABLES.length; i++) {
      expect(TABLES[i].bots).toBeGreaterThan(TABLES[i - 1].bots);
      expect(TABLES[i].target).toBeGreaterThan(TABLES[i - 1].target);
      expect(TABLES[i].aimErr).toBeLessThan(TABLES[i - 1].aimErr);
    }
  });

  it('every table is well formed: cover inside, spawns and strawberries free, every spawn reaches every other', () => {
    for (let l = 0; l < LAYOUTS.length; l++) {
      const boxes = boxesOf(l);
      for (const b of boxes) expect(Math.abs(b.x) + b.hx < ARENA.hw && Math.abs(b.z) + b.hz < ARENA.hw).toBe(true);
      const free = blocked(boxes, EGG.r + 0.05);
      for (const [x, z] of [...SPAWNS, ...PICKUPS]) expect(free(x, z)).toBe(false);
      for (const [x, z] of SPAWNS.slice(1)) expect(findPath(SPAWNS[0][0], SPAWNS[0][1], x, z, AREA, free, 0.4)).not.toBeNull();
    }
  });

  it('a bot that aims with the drag and strafes wins table 1 and saves its stars', () => {
    const { f, st } = play(1);
    expect(st.over).toBe(true);
    expect(st.won).toBe(true);
    expect(st.eggs[0].score).toBe(TABLES[0].target);
    expect(f.screens.has('Results')).toBe(true);
    const saved = JSON.parse(String(f.vars.get('progress')));
    expect(saved.s[0]).toBeGreaterThanOrEqual(1);
    expect(f.vars.get('canNext')).toBe(true);
  });

  it('the same bot also wins tables 2 and 3', () => {
    expect(play(2).st.won).toBe(true);
    expect(play(3).st.won).toBe(true);
  }, 30000);

  it('a player who never touches the screen cracks nobody and loses', () => {
    const { f, st } = play(1, true);
    expect(st.over).toBe(true);
    expect(st.won).toBe(false);
    expect(st.eggs[0].score).toBe(0);
    expect(st.eggs[0].deaths).toBeGreaterThan(0);
    expect(String(f.vars.get('resultTitle'))).toMatch(/wins$|Time's up/);
    expect((JSON.parse(String(f.vars.get('progress'))).s || [])[0] ?? 0).toBe(0);
  });

  it('bots fight each other too', () => {
    const { st } = play(3, true, 120);
    const botCracks = st.eggs.slice(1).reduce((n: number, e: any) => n + e.score, 0);
    expect(botCracks).toBeGreaterThan(st.eggs[0].deaths);
  });

  it('five hits crack an egg, the shooter scores, the egg comes back after a while', () => {
    const { st, c, frame } = start(1);
    const me = st.eggs[0], bot = st.eggs[1];
    for (const e of st.eggs.slice(2)) { e.x = 13; e.z = 13; e.alive = false; e.respawnT = 999; }
    me.x = 0; me.z = 9; bot.x = 0; bot.z = 12.5; bot.inv = 0; bot.scanT = 99; bot.target = null; bot.goal = { x: 0, z: 12.5 }; bot.goalT = 99;
    st.boxes = [];
    const yaw0 = st.eggs[0].yaw;
    c.pad('fp-look', yaw0 / GUN.look, 0);
    let shots = 0;
    for (let i = 0; i < 60 && bot.alive; i++) { c.press('fire', true); bot.x = 0; bot.z = 12.5; frame(); shots = GUN.mag - me.ammo; }
    expect(bot.alive).toBe(false);
    expect(me.score).toBe(1);
    expect(shots).toBeGreaterThanOrEqual(4);
    expect(Math.ceil(EGG.hp / GUN.dmg)).toBe(4);
    c.press('fire', false);
    for (let i = 0; i < 30 * (EGG.respawn + 0.2); i++) frame();
    expect(bot.alive).toBe(true);
  });

  it('cover stops shots, reloads take time, strawberries heal', () => {
    const { st, c, frame } = start(1);
    const me = st.eggs[0], bot = st.eggs[1];
    for (const e of st.eggs.slice(1)) { e.alive = false; e.respawnT = 999; }
    bot.alive = true; bot.inv = 0; bot.hp = EGG.hp; bot.scanT = 99; bot.goalT = 99; bot.goal = { x: 0, z: 7 };
    st.boxes = [{ x: 0, z: 4, hx: 1, hz: 0.4, h: 3 }];
    me.x = 0; me.z = 1;
    c.pad('fp-look', st.eggs[0].yaw / GUN.look, 0);
    for (let i = 0; i < 30; i++) { bot.x = 0; bot.z = 7; c.press('fire', true); frame(); }
    expect(bot.hp).toBe(EGG.hp);
    expect(me.reloadT > 0 || me.ammo < GUN.mag).toBe(true);
    c.press('fire', false);
    me.ammo = 0; me.reloadT = 0;
    c.press('reload', true); frame(); c.press('reload', false);
    expect(me.reloadT).toBeGreaterThan(0);
    for (let i = 0; i < 30 * GUN.reload + 3; i++) frame();
    expect(me.ammo).toBe(GUN.mag);
    me.hp = 30; me.x = PICKUPS[0][0]; me.z = PICKUPS[0][1];
    frame();
    expect(me.hp).toBe(70);
    expect(st.pickups[0].on).toBe(false);
  });

  it('jumping lands on butter, walls of cover push you out', () => {
    const { st, c, frame } = start(1);
    const me = st.eggs[0];
    for (const e of st.eggs.slice(1)) { e.alive = false; e.respawnT = 999; }
    st.boxes = [{ x: 0, z: 2, hx: 0.8, hz: 0.5, h: 0.8 }];
    me.x = 0; me.z = 0.5; me.y = 0;
    c.pad('fp-look', st.eggs[0].yaw / GUN.look, 0);
    frame();
    for (let i = 0; i < 20; i++) { c.stick('fp-move', 0, 1); frame(); }
    expect(me.z).toBeLessThan(2 - 0.5);
    c.press('jump', true); frame(); c.press('jump', false);
    for (let i = 0; i < 8; i++) { c.stick('fp-move', 0, 1); frame(); }
    c.release('fp-move');
    for (let i = 0; i < 4; i++) frame();
    expect(me.y).toBeCloseTo(0.8, 1);
  });

  it('is listed in the action section; the Player carries the First-person controls built-in', () => {
    const ex = EXAMPLES.find((e) => e.id === 'yolkbattle')!;
    expect(ex.section).toBe('action');
    expect(ex.mode).toBe('3d');
    const p = yolkBattleProject();
    const play = p.scenes.find((s) => s.name === 'Play')!;
    const player = play.objects.find((o) => o.name === 'Player')!;
    expect(player.behaviours.some((b) => b.ref === 'firstPerson')).toBe(true);
    for (const n of ['Cereal box', 'Milk carton', 'Can', 'Toast', 'Butter', 'Egg 1', 'Egg 5', 'Yolk shot', 'Bot shot', 'Strawberry 1', 'Muzzle flash']) expect(play.objects.some((o) => o.name === n)).toBe(true);
    for (const a of p.assets) if (a.kind === 'model') expect(String(a.meta.url)).toMatch(/^library\/models\/.+\.glb$/);
  });
});

describe('Yolk Battle in a game feed', { timeout: 30000 }, () => {
  function startFeed(mode: 'play' | 'preview') {
    const f = fakeGame({ level: 1, progress: '{}' });
    f.feed.mode = mode;
    for (const n of ['Player', 'Camera', 'Muzzle flash', 'Egg 1', 'Egg 2', 'Egg 3', 'Egg 4', 'Egg 5', 'Strawberry 1', 'Strawberry 2', 'Strawberry 3', 'Strawberry 4']) f.named.set(n, new FakeActor(n));
    const c = addControls(f);
    const s = runScript(YOLK_MATCH_SOURCE, 'Yolk match', f, new FakeActor('Match'));
    s.start();
    const st = s.state.match;
    const frame = (dt = 1 / 30) => { f.advance(dt); s.update(dt); c.endFrame(); };
    return { f, s, st, c, frame };
  }

  it('the preview: your egg plays as a bot, the view follows it, no controls and touches do nothing', () => {
    const { f, s, st, c, frame } = startFeed('preview');
    const me = st.eggs[0];
    expect(me.bot).toBe(true);
    expect(c.state.shown).toBe(false);
    // Touches on the card: none reach the match (the stick and buttons are not even read).
    c.stick('fp-move', 0, 1); c.press('fire');
    const g = f.game as any, joystick = g.joystick, button = g.touchButton;
    let reads = 0;
    g.joystick = (...a: unknown[]) => { reads++; return joystick(...a); };
    g.touchButton = (...a: unknown[]) => { reads++; return button(...a); };
    let walked = 0, px = me.x, pz = me.z;
    for (let i = 0; i < 30 * 90 && !st.over; i++) {
      frame();
      walked += Math.hypot(me.x - px, me.z - pz); px = me.x; pz = me.z;
      expect(s.state.yaw).toBe(me.yaw);
    }
    expect(walked).toBeGreaterThan(20);
    expect(st.eggs.reduce((n: number, e: any) => n + e.score, 0)).toBeGreaterThan(3);
    expect(st.shots.length + st.eggs.slice(1).reduce((n: number, e: any) => n + e.deaths, 0)).toBeGreaterThan(0);
    expect(reads).toBe(0);
    expect(f.feed.overs).toEqual([]);
  });

  it('a feed run is one table: it ends on the Results screen, the score is your cracks', () => {
    const { f, st, frame } = startFeed('play');
    st.eggs[0].score = 3;
    st.t = st.L.time - 0.01;   // the clock runs out
    frame();
    expect(st.over).toBe(true);
    f.advance(2);
    expect(f.screens).toContain('Results');
    const feed = EXAMPLES.find((e) => e.id === 'yolkbattle')!.make().settings.feed!;
    expect(feed.results).toEqual({ screens: ['Results'] });
    expect(feed.score).toBe('myScore');
  });

  it('the gallery example carries its feed setup (handle mode: walking and looking need vertical drags)', () => {
    const feed = EXAMPLES.find((e) => e.id === 'yolkbattle')!.make().settings.feed!;
    expect(feed.play).toEqual({ scene: 'Play', set: { level: 1 } });
    expect(feed.preview).toMatchObject({ scene: 'Play', autoplay: 'none' });
    expect(feed.verticalInput).toBe(true);
    const p = yolkBattleProject();
    expect(p.variables.some((v) => v.name === 'myScore')).toBe(true);
    expect(p.scenes.some((s) => s.name === 'Play')).toBe(true);
  });
});
