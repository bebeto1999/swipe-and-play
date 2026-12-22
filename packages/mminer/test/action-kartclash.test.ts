/**
 * Kart Clash: arenas are well formed (starts, item boxes, pads and ramps on free floor inside the
 * fence), and the battle script, played headless through its steering stick and USE button, behaves:
 * a bot driver that grabs boxes and lines up its shots wins arena 1 and saves stars, a player who
 * never touches the screen scores nothing and loses, rockets home and score, shields block a hit,
 * mines catch the next kart, boosting rams score, ramps launch karts over mines.
 */
import { describe, expect, it } from 'vitest';
import { ARENA, ARENAS, KART, KART_BATTLE_SOURCE, MATCH_TIME, RAMP, STARTS, kartClashProject } from '../src/examples/action/kartclash';
import { EXAMPLES } from '../src/examples';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';
import { addControls } from './helpers/action-kit';

/* eslint-disable @typescript-eslint/no-explicit-any */

function start(arena: number) {
  const f = fakeGame({ level: arena, progress: '{}' });
  for (const n of ['Camera', 'Kart 1', 'Kart 2', 'Kart 3', 'Kart 4']) f.named.set(n, new FakeActor(n));
  const c = addControls(f);
  const s = runScript(KART_BATTLE_SOURCE, 'Kart battle', f, new FakeActor('Battle'));
  s.start();
  const st = s.state.battle;
  const frame = (dt = 1 / 30) => { f.advance(dt); s.update(dt); c.endFrame(); };
  return { f, s, st, c, frame };
}

const wrap = (a: number) => { a = (a + 180) % 360; if (a < 0) a += 360; return a - 180; };
const yawOf = (dx: number, dz: number) => Math.atan2(dx, dz) * 180 / Math.PI;
const free = (a: (typeof ARENAS)[number], x: number, z: number, r: number) => Math.abs(x) < ARENA.hw - r && Math.abs(z) < ARENA.hw - r && a.blocks.every(([bx, bz, hx, hz]) => Math.abs(x - bx) > hx + r || Math.abs(z - bz) > hz + r);

/** Steer towards a point: the stick's x (right = positive). */
const steerTo = (k: any, x: number, z: number, k0 = 20) => Math.max(-1, Math.min(1, -wrap(yawOf(x - k.x, z - k.z) - k.yaw) / k0));
function lineClear(st: any, x0: number, z0: number, x1: number, z1: number) {
  for (let i = 1; i < 12; i++) { const x = x0 + (x1 - x0) * i / 12, z = z0 + (z1 - z0) * i / 12; if (st.boxes.some((b: any) => Math.abs(x - b.x) < b.hx && Math.abs(z - b.z) < b.hz)) return false; }
  return true;
}

/** The bot driver: boxes when empty-handed, lines up rockets and boosts, drops mines on chasers, shields at once, dodges walls. */
function play(arena: number, idle = false) {
  const g = start(arena);
  const { st, c, frame } = g;
  for (let i = 0; i < (MATCH_TIME + 6) * 30 && !st.over; i++) {
    const me = st.karts[0];
    if (idle) { frame(); continue; }
    let steer = 0, use = false;
    const rivals = st.karts.slice(1).filter((k: any) => k.inv <= 0);
    const T = rivals.sort((a: any, b: any) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0];
    if (me.item === 'shield') use = true;
    else if (me.item === 'mine') { use = st.karts.some((k: any) => k !== me && Math.hypot(k.x - me.x, k.z - me.z) < 9 && Math.abs(wrap(yawOf(k.x - me.x, k.z - me.z) - me.yaw)) > 110); }
    if ((me.item === 'rocket' || me.item === 'boost') && T) {
      const d = Math.hypot(T.x - me.x, T.z - me.z), lead = d / 22;
      const tx = T.x + Math.sin(T.yaw * Math.PI / 180) * T.speed * lead * 0.6, tz = T.z + Math.cos(T.yaw * Math.PI / 180) * T.speed * lead * 0.6;
      steer = steerTo(me, tx, tz, 15);
      const off = Math.abs(wrap(yawOf(tx - me.x, tz - me.z) - me.yaw));
      if (off < 7 && d < (me.item === 'rocket' ? 26 : 12) && lineClear(st, me.x, me.z, T.x, T.z)) use = true;
    } else {
      const box = st.items.filter((b: any) => b.on).sort((a: any, b: any) => Math.hypot(a.x - me.x, a.z - me.z) - Math.hypot(b.x - me.x, b.z - me.z))[0];
      if (box) steer = steerTo(me, box.x, box.z);
    }
    // Walls and blocks right ahead: turn towards the middle.
    const fx = Math.sin(me.yaw * Math.PI / 180), fz = Math.cos(me.yaw * Math.PI / 180);
    for (const dd of [2.5, 5]) {
      const x = me.x + fx * dd, z = me.z + fz * dd;
      if (Math.abs(x) > ARENA.hw - 1.5 || Math.abs(z) > ARENA.hw - 1.5 || st.boxes.some((b: any) => Math.abs(x - b.x) < b.hx + 1 && Math.abs(z - b.z) < b.hz + 1)) { steer = steerTo(me, 0, 0) >= 0 ? 1 : -1; break; }
    }
    for (const m of st.mines) { const off = wrap(yawOf(m.x - me.x, m.z - me.z) - me.yaw); if (Math.hypot(m.x - me.x, m.z - me.z) < 7 && Math.abs(off) < 25) steer = off > 0 ? 1 : -1; }
    c.stick('steer', steer, 0);
    c.press('use', use);
    frame();
    c.press('use', false);
  }
  for (let i = 0; i < 60; i++) frame();
  return g;
}

describe('Kart Clash', { timeout: 20000 }, () => {
  it('arenas are well formed: starts, boxes, pads and ramps on free floor inside the fence; bots sharpen', () => {
    for (const a of ARENAS) {
      for (const [x, z] of STARTS) expect(free(a, x, z, KART.r + 0.2)).toBe(true);
      for (const [x, z] of a.items) expect(free(a, x, z, 1.2)).toBe(true);
      for (const [x, z] of a.pads) expect(free(a, x, z, 1.4)).toBe(true);
      for (const [x, z] of a.ramps) expect(free(a, x, z, RAMP.len / 2 + 0.5)).toBe(true);
    }
    for (let i = 1; i < ARENAS.length; i++) {
      expect(ARENAS[i].aimTol).toBeLessThan(ARENAS[i - 1].aimTol);
      expect(ARENAS[i].botSpeed).toBeGreaterThan(ARENAS[i - 1].botSpeed);
    }
  });

  it('a bot driver wins arena 1 and saves its stars', () => {
    const { f, st } = play(1);
    expect(st.over).toBe(true);
    expect(st.won).toBe(true);
    expect(st.karts[0].hits).toBeGreaterThan(3);
    expect(f.screens.has('Results')).toBe(true);
    expect(JSON.parse(String(f.vars.get('progress'))).s[0]).toBeGreaterThanOrEqual(1);
  });

  it('the same driver also wins arenas 2 and 3', () => {
    expect(play(2).st.won).toBe(true);
    expect(play(3).st.won).toBe(true);
  }, 30000);

  it('a player who never touches the screen scores nothing and loses, while the bots score', () => {
    const { f, st } = play(1, true);
    expect(st.won).toBe(false);
    expect(st.karts[0].hits).toBe(0);
    expect(st.karts.slice(1).reduce((n: number, k: any) => n + k.hits, 0)).toBeGreaterThan(3);
    expect(String(f.vars.get('resultTitle'))).toMatch(/wins$/);
  });

  it('a rocket homes onto a kart ahead and scores; a shield eats one hit', () => {
    const { st, c, frame } = start(1);
    st.countdown = 0;
    const me = st.karts[0], bot = st.karts[1];
    for (const k of st.karts.slice(2)) { k.x = 20; k.z = 20; k.speed = 0; }
    st.boxes = []; st.items = []; st.ramps = []; st.pads = [];
    me.x = 0; me.z = -10; me.yaw = 0; bot.x = 2.5; bot.z = 6; bot.yaw = 90; bot.item = null;
    me.item = 'rocket';
    c.press('use', true); frame(); c.press('use', false);
    for (let i = 0; i < 40 && bot.spin <= 0; i++) { bot.x = 2.5; bot.z = 6; bot.speed = 0; me.speed = 0; frame(); }
    expect(bot.spin).toBeGreaterThan(0);
    expect(me.hits).toBe(1);
    bot.spin = 0; bot.inv = 0; bot.shield = 5; me.item = 'rocket';
    c.press('use', true); frame(); c.press('use', false);
    for (let i = 0; i < 40 && st.rockets.length; i++) { bot.x = 2.5; bot.z = 6; bot.speed = 0; me.speed = 0; frame(); }
    expect(bot.shield).toBe(0);
    expect(me.hits).toBe(1);
  });

  it('a mine catches the next kart over it, unless it flies over off a ramp', () => {
    const { st, frame } = start(1);
    st.countdown = 0;
    const bot = st.karts[1], me = st.karts[0];
    st.boxes = []; st.items = []; st.pads = [];
    for (const k of st.karts.slice(2)) { k.x = 20; k.z = 20; }
    st.ramps = [{ x: 0, z: 0, yaw: 0, f: [0, 1] }];
    me.x = -15; me.z = -15;
    st.mines.push({ id: 900, owner: 0, x: 0, z: 4, arm: 0, act: null, look: 'Mine' });
    // Over the ramp at full speed: airborne past the mine.
    bot.x = 0; bot.z = -6; bot.yaw = 0; bot.speed = KART.speed; bot.item = 'shield';
    let flew = false;
    for (let i = 0; i < 40; i++) { bot.yaw = 0; bot.item = 'shield'; bot.useT = -99; frame(); flew = flew || bot.air; }
    expect(flew).toBe(true);
    expect(st.mines.length).toBe(1);
    // Driving straight into it on the flat.
    st.ramps = [];
    bot.x = 0; bot.z = 0; bot.y = 0; bot.air = false; bot.yaw = 0; bot.inv = 0;
    for (let i = 0; i < 30 && st.mines.length; i++) { bot.yaw = 0; bot.useT = -99; frame(); }
    expect(st.mines.length).toBe(0);
    expect(bot.spin).toBeGreaterThan(0);
    expect(me.hits).toBe(1);
  });

  it('a boosting kart that rams another scores', () => {
    const { st, frame } = start(1);
    st.countdown = 0;
    const me = st.karts[0], bot = st.karts[1];
    st.boxes = []; st.items = []; st.ramps = []; st.pads = [];
    for (const k of st.karts.slice(2)) { k.x = 20; k.z = 20; }
    me.x = 0; me.z = 0; me.yaw = 0; me.boost = 2; me.speed = KART.boost;
    bot.x = 0; bot.z = 4; bot.yaw = 90; bot.useT = -99;
    for (let i = 0; i < 20 && me.hits === 0; i++) { bot.x = 0; bot.z = 4; frame(); }
    expect(me.hits).toBe(1);
    expect(bot.spin).toBeGreaterThan(0);
  });

  it('karts stay inside the fence and turn off walls', () => {
    const { st, frame } = start(1);
    for (let i = 0; i < 30 * 30; i++) {
      frame();
      for (const k of st.karts) expect(Math.abs(k.x) <= ARENA.hw && Math.abs(k.z) <= ARENA.hw).toBe(true);
    }
    // The idle player's kart has kept moving (it slides along walls instead of sticking).
    expect(st.karts[0].speed).toBeGreaterThan(2);
  });

  it('is listed in the action section with library karts, item boxes and tyre walls', () => {
    const ex = EXAMPLES.find((e) => e.id === 'kartclash')!;
    expect(ex.section).toBe('action');
    const p = kartClashProject();
    const urls = p.assets.map((a) => String(a.meta.url));
    for (const m of ['kart-red', 'kart-blue', 'kart-green', 'kart-yellow', 'track-item-box', 'track-tyre-wall', 'track-boost-pad']) expect(urls).toContain(`library/models/${m}.glb`);
    const play = p.scenes.find((s) => s.name === 'Play')!;
    for (const n of ['Kart 1', 'Kart 4', 'Kart 1 shield', 'Rocket', 'Mine', 'Ramp', 'Item box', 'Tyre wall', 'Barrel pile', 'Crate pile']) expect(play.objects.some((o) => o.name === n)).toBe(true);
  });
});

describe('Kart Clash in a game feed', { timeout: 30000 }, () => {
  function startFeed(mode: 'play' | 'preview') {
    const f = fakeGame({ level: 1, progress: '{}' });
    f.feed.mode = mode;
    for (const n of ['Camera', 'Kart 1', 'Kart 2', 'Kart 3', 'Kart 4']) f.named.set(n, new FakeActor(n));
    const c = addControls(f);
    const g = f.game as any, joystick = g.joystick, button = g.touchButton;
    const reads = { n: 0 };
    g.joystick = (...a: unknown[]) => { reads.n++; return joystick(...a); };
    g.touchButton = (...a: unknown[]) => { reads.n++; return button(...a); };
    const s = runScript(KART_BATTLE_SOURCE, 'Kart battle', f, new FakeActor('Battle'));
    s.start();
    const st = s.state.battle;
    const frame = (dt = 1 / 30) => { f.advance(dt); s.update(dt); c.endFrame(); };
    return { f, s, st, c, frame, reads };
  }

  it('the preview: your kart drives, grabs boxes and fires by itself at once; no controls, touches ignored', () => {
    const { f, st, c, frame, reads } = startFeed('preview');
    const me = st.karts[0];
    expect(me.bot).toBe(true);
    expect(st.countdown).toBe(0);
    expect(c.state.shown).toBe(false);
    const x0 = me.x, z0 = me.z;
    for (let i = 0; i < 15; i++) frame();
    expect(Math.hypot(me.x - x0, me.z - z0)).toBeGreaterThan(1);   // moving within half a second
    let used = 0;
    for (let i = 0; i < 30 * 60; i++) { frame(); if (me.item === null && st.rockets.some((r: any) => r.owner === 0)) used++; }
    expect(st.karts.reduce((n: number, k: any) => n + k.hits, 0)).toBeGreaterThan(2);
    expect(used).toBeGreaterThan(0);
    expect(reads.n).toBe(0);
    expect(f.feed.overs).toEqual([]);
  });

  it('a feed run is one arena: the clock ends it on the Results screen, the score is your hits', () => {
    const { f, st, frame } = startFeed('play');
    expect(st.karts[0].bot).toBe(false);
    st.countdown = 0;
    st.karts[0].hits = 4;
    st.t = MATCH_TIME - 0.01;
    frame();
    expect(st.over).toBe(true);
    f.advance(2);
    expect(f.screens).toContain('Results');
  });

  it('the gallery example carries its feed setup (sideways steering, no handle mode)', () => {
    const feed = EXAMPLES.find((e) => e.id === 'kartclash')!.make().settings.feed!;
    expect(feed.play).toEqual({ scene: 'Play', set: { level: 1 } });
    expect(feed.preview).toMatchObject({ scene: 'Play', autoplay: 'none' });
    expect(feed.results).toEqual({ screens: ['Results'] });
    expect(feed.score).toBe('myHits');
    expect(feed.verticalInput).toBe(true); // drag mode since 2026-12-22: the feed holds still while it plays
    const p = kartClashProject();
    expect(p.variables.some((v) => v.name === 'myHits')).toBe(true);
  });
});
