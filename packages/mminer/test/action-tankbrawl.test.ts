/**
 * Tank Brawl: mazes are well formed (closed border, four spawns, every open cell reachable), and the
 * match script, played headless through its two sticks, behaves: a bot that drives the maze, leads
 * its shots and dodges wins arena 1 and saves stars, a player who never touches the screen loses
 * every round, shells bounce twice then pop (and can catch their owner after a bounce), three hits
 * destroy a tank, power-ups work, rounds and the match end properly.
 */
import { describe, expect, it } from 'vitest';
import { ROUNDS_TO_WIN, SHELL, TANK, TANK_ARENAS, TANK_MATCH_SOURCE, tankBrawlProject } from '../src/examples/action/tankbrawl';
import { EXAMPLES } from '../src/examples';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';
import { addControls } from './helpers/action-kit';

/* eslint-disable @typescript-eslint/no-explicit-any */

function start(arena: number) {
  const f = fakeGame({ level: arena, progress: '{}' });
  f.named.set('Camera', new FakeActor('Camera', [0, 0, 10]));
  f.named.set('Floor', new FakeActor('Floor'));
  for (let i = 1; i <= 4; i++) for (const n of ['', ' turret', ' shield', ' hp']) f.named.set(`Tank ${i}${n}`, new FakeActor(`Tank ${i}${n}`));
  const c = addControls(f);
  const s = runScript(TANK_MATCH_SOURCE, 'Tank match', f, new FakeActor('Match'));
  s.start();
  const st = s.state.match;
  const frame = (dt = 1 / 30) => { f.advance(dt); s.update(dt); c.endFrame(); };
  return { f, s, st, c, frame };
}

type Maze = { W: number; H: number; cells: boolean[] };
const cellOf = (m: Maze, x: number, y: number) => ({ c: Math.round(x + (m.W - 1) / 2), r: Math.round((m.H - 1) / 2 - y) });
const wallAt = (m: Maze, c: number, r: number) => c < 0 || r < 0 || c >= m.W || r >= m.H || m.cells[r * m.W + c];
const wallAtPoint = (m: Maze, x: number, y: number) => { const q = cellOf(m, x, y); return wallAt(m, q.c, q.r); };
function clear(m: Maze, x0: number, y0: number, x1: number, y1: number, pad = 0) {
  const d = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(d / 0.15);
  const px = -(y1 - y0) / (d || 1) * pad, py = (x1 - x0) / (d || 1) * pad;
  for (let i = 1; i < n; i++) for (const s of pad ? [-1, 0, 1] : [0]) if (wallAtPoint(m, x0 + (x1 - x0) * i / n + px * s, y0 + (y1 - y0) * i / n + py * s)) return false;
  return true;
}
function next(m: Maze, x0: number, y0: number, x1: number, y1: number) {
  const a = cellOf(m, x0, y0), b = cellOf(m, x1, y1);
  const key = (c: number, r: number) => r * m.W + c, prev = new Map<number, number>([[key(a.c, a.r), -1]]), q: Array<[number, number]> = [[a.c, a.r]];
  while (q.length) {
    const [c, r] = q.shift()!;
    if (c === b.c && r === b.r) {
      let k = key(c, r), last = k;
      while (prev.get(k) !== -1) { last = k; k = prev.get(k)!; }
      return { x: (last % m.W) - (m.W - 1) / 2, y: (m.H - 1) / 2 - Math.floor(last / m.W) };
    }
    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nc = c + dc, nr = r + dr, k = key(nc, nr);
      if (wallAt(m, nc, nr) || prev.has(k)) continue;
      prev.set(k, key(c, r)); q.push([nc, nr]);
    }
  }
  return null;
}

/** The bot: paths through the maze to the nearest rival, leads its shots when it has a clear line, dodges shells, grabs power-ups. */
function play(arena: number, idle = false, seconds = 600) {
  const g = start(arena);
  const { st, c, frame } = g;
  const m: Maze = st.maze;
  let strafe = 1, strafeT = 0;
  for (let i = 0; i < seconds * 30 && !st.over; i++) {
    const me = st.tanks[0];
    if (idle || !me.alive || st.phase !== 'fight') { c.release('drive'); c.release('aim'); frame(); continue; }
    let mx = 0, my = 0, ax = 0, ay = 0;
    const rivals = st.tanks.filter((t: any) => t !== me && t.alive).sort((a: any, b: any) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y));
    const T = rivals.find((t: any) => clear(m, me.x, me.y, t.x, t.y, 0.12)) || null;
    strafeT -= 1 / 30;
    if (strafeT <= 0) { strafe = -strafe; strafeT = 0.7 + (i % 5) * 0.15; }
    const power = st.powers.find((p: any) => Math.hypot(p.x - me.x, p.y - me.y) < 4 && clear(m, me.x, me.y, p.x, p.y));
    if (T) {
      const d = Math.hypot(T.x - me.x, T.y - me.y), lead = d / SHELL.speed;
      const vx = (T.x - (T.px ?? T.x)) * 30, vy = (T.y - (T.py ?? T.y)) * 30;
      const tx = T.x + vx * lead * 0.8, ty = T.y + vy * lead * 0.8;
      ax = tx - me.x; ay = ty - me.y;
      const dx = (T.x - me.x) / d, dy = (T.y - me.y) / d;
      mx = -dy * strafe * 0.6; my = dx * strafe * 0.6;
      if (d > 5.5) { mx += dx; my += dy; } else if (d < 2.5) { mx -= dx; my -= dy; }
      if (power) { mx = power.x - me.x; my = power.y - me.y; }
    } else {
      const goal = power || rivals[0];
      if (goal) { const n = next(m, me.x, me.y, goal.x, goal.y); if (n) { mx = n.x - me.x; my = n.y - me.y; } }
    }
    // Under fire from two or more (or nearly dead): back off to a spot fewer rivals can see.
    const watchers = rivals.filter((t: any) => Math.hypot(t.x - me.x, t.y - me.y) < 11 && clear(m, t.x, t.y, me.x, me.y));
    if (watchers.length >= 2 || (me.hp <= 1 && watchers.length >= 1 && !power)) {
      let best = -1e9;
      for (let k = 0; k < 8; k++) {
        const a = k * Math.PI / 4, px = me.x + Math.cos(a) * 1.2, py = me.y + Math.sin(a) * 1.2;
        if (wallAtPoint(m, px, py) || !clear(m, me.x, me.y, px, py)) continue;
        const seen = watchers.filter((t: any) => clear(m, t.x, t.y, px, py)).length;
        const score = -seen * 10 + watchers.reduce((n: number, t: any) => n + Math.min(8, Math.hypot(t.x - px, t.y - py)), 0) * 0.3;
        if (score > best) { best = score; mx = Math.cos(a); my = Math.sin(a); }
      }
    }
    // Dodge shells about to pass close (own shells too once they bounced).
    for (const s of st.shells) {
      if (s.owner === 0 && s.bounces === 0) continue;
      const rx = me.x - s.x, ry = me.y - s.y, v2 = s.vx * s.vx + s.vy * s.vy, k = (rx * s.vx + ry * s.vy) / v2;
      if (k <= 0 || k > 0.6) continue;
      const cx = s.x + s.vx * k - me.x, cy = s.y + s.vy * k - me.y, l = Math.hypot(cx, cy) || 1;
      if (l < 0.85) { mx = -cx / l; my = -cy / l; }
    }
    for (const t of st.tanks) { t.px = t.x; t.py = t.y; }
    const ml = Math.hypot(mx, my); if (ml > 1e-3) c.stick('drive', mx / ml, my / ml); else c.release('drive');
    const al = Math.hypot(ax, ay); if (T && al > 1e-3 && al < 7 && clear(m, me.x, me.y, me.x + ax, me.y + ay, 0.1)) c.stick('aim', ax / al, ay / al); else c.release('aim');
    frame();
  }
  for (let i = 0; i < 60; i++) frame();
  return g;
}

describe('Tank Brawl', { timeout: 20000 }, () => {
  it('mazes are well formed: closed border, four spawns, every open cell reachable', () => {
    for (const a of TANK_ARENAS) {
      const H = a.grid.length, W = a.grid[0].length;
      for (const row of a.grid) expect(row.length).toBe(W);
      expect(a.grid[0]).toMatch(/^#+$/); expect(a.grid[H - 1]).toMatch(/^#+$/);
      for (const row of a.grid) { expect(row[0]).toBe('#'); expect(row[W - 1]).toBe('#'); }
      const open: Array<[number, number]> = [];
      a.grid.forEach((row, r) => [...row].forEach((ch, c) => { if (ch !== '#') open.push([c, r]); }));
      expect(a.grid.join('').split('S').length - 1).toBe(4);
      const seen = new Set<string>([`${open[0][0]},${open[0][1]}`]), q = [open[0]];
      while (q.length) { const [c, r] = q.shift()!; for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = `${c + dc},${r + dr}`; if (a.grid[r + dr]?.[c + dc] && a.grid[r + dr][c + dc] !== '#' && !seen.has(k)) { seen.add(k); q.push([c + dc, r + dr]); } } }
      expect(seen.size).toBe(open.length);
    }
    for (let i = 1; i < TANK_ARENAS.length; i++) { expect(TANK_ARENAS[i].bots).toBeGreaterThanOrEqual(TANK_ARENAS[i - 1].bots); expect(TANK_ARENAS[i].aimErr).toBeLessThan(TANK_ARENAS[i - 1].aimErr); }
  });

  it('a bot that paths, leads its shots and dodges wins arena 1 and saves its stars', () => {
    const { f, st } = play(1);
    expect(st.over).toBe(true);
    expect(st.won).toBe(true);
    expect(st.tanks[0].wins).toBe(ROUNDS_TO_WIN);
    expect(f.screens.has('Results')).toBe(true);
    expect(JSON.parse(String(f.vars.get('progress'))).s[0]).toBeGreaterThanOrEqual(1);
    expect(f.vars.get('canNext')).toBe(true);
  });

  it('the same bot also wins arenas 2 and 3', () => {
    expect(play(2).st.won).toBe(true);
    expect(play(3).st.won).toBe(true);
  }, 30000);

  it('a player who never touches the screen loses every round', () => {
    const { f, st } = play(1, true);
    expect(st.over).toBe(true);
    expect(st.won).toBe(false);
    expect(st.tanks[0].wins).toBe(0);
    expect(st.tanks[0].kills).toBe(0);
    expect(String(f.vars.get('resultTitle'))).toMatch(/wins$/);
  });

  it('a shell bounces twice off walls, then pops; after a bounce it can hit its owner', () => {
    const { st, frame } = start(1);
    while (st.phase !== 'fight') frame();
    for (const t of st.tanks.slice(1)) { t.alive = false; }
    st.tanks[1].alive = true; st.tanks[1].x = 5; st.tanks[1].y = 10; // keep the round going, out of the way
    const me = st.tanks[0];
    me.x = 0; me.y = -5; me.hp = 3;
    st.shells.push({ id: 999, owner: 0, x: 2, y: -5, vx: SHELL.speed, vy: 0, life: 9, bounces: 0, age: 0, act: null, look: 'Shell' });
    let maxB = 0;
    for (let i = 0; i < 30 * 3 && st.shells.length; i++) { me.x = 0; me.y = -5; frame(); for (const s of st.shells) maxB = Math.max(maxB, s.bounces); }
    // Off the right wall, back along the row, into your own tank.
    expect(maxB).toBeGreaterThanOrEqual(1);
    expect(me.hp).toBe(2);
    st.shells.push({ id: 1000, owner: 1, x: 0, y: 0, vx: SHELL.speed * 0.7, vy: SHELL.speed * 0.7, life: 99, bounces: 0, age: 0, act: null, look: 'Shell' });
    me.x = -6; me.y = -11;
    let bounces = 0;
    for (let i = 0; i < 30 * 20 && st.shells.length; i++) { me.x = -6; me.y = -11; st.tanks[1].x = 5; st.tanks[1].y = 10; frame(); if (st.shells[0]) bounces = st.shells[0].bounces; }
    expect(st.shells.length).toBe(0);
    expect(bounces).toBeLessThanOrEqual(SHELL.bounces);
  });

  it('three hits destroy a tank and win the round; power-ups give triple shot, shield, speed', () => {
    const { st, frame } = start(1);
    while (st.phase !== 'fight') frame();
    const me = st.tanks[0], bot = st.tanks[1];
    st.powers.push({ id: 50, kind: 'triple', x: me.x, y: me.y, act: null, look: '' });
    st.powers.push({ id: 51, kind: 'shield', x: bot.x, y: bot.y, act: null, look: '' });
    frame();
    expect(me.triple).toBeGreaterThan(0);
    expect(bot.shield).toBe(2);
    bot.shield = 0;
    for (let k = 0; k < TANK.hp; k++) st.shells.push({ id: 60 + k, owner: 0, x: bot.x - 0.3, y: bot.y, vx: 1, vy: 0, life: 1, bounces: 0, age: 0, act: null, look: 'Shell' });
    frame();
    expect(bot.alive).toBe(false);
    expect(me.kills).toBe(1);
    for (let i = 0; i < 30 * 3; i++) frame();
    expect(me.wins).toBe(1);
    expect(st.round).toBe(2);
    expect(bot.alive).toBe(true);
  });

  it('is listed in the action section, with four tanks and the pooled templates', () => {
    const ex = EXAMPLES.find((e) => e.id === 'tankbrawl')!;
    expect(ex.section).toBe('action');
    expect(ex.mode).toBe('2d');
    const p = tankBrawlProject();
    const play = p.scenes.find((s) => s.name === 'Play')!;
    for (const n of ['Tank 1', 'Tank 3 turret', 'Tank 2 shield', 'Tank 3 hp', 'Wall block', 'Shell', 'Boom', 'Triple shot', 'Shield pickup', 'Speed pickup', 'Floor']) expect(play.objects.some((o) => o.name === n)).toBe(true);
  });
});

describe('Tank Brawl in a game feed', { timeout: 30000 }, () => {
  function startFeed(mode: 'play' | 'preview') {
    const f = fakeGame({ level: 1, progress: '{}' });
    f.feed.mode = mode;
    f.named.set('Camera', new FakeActor('Camera', [0, 0, 10]));
    f.named.set('Floor', new FakeActor('Floor'));
    for (let i = 1; i <= 4; i++) for (const n of ['', ' turret', ' shield', ' hp']) f.named.set(`Tank ${i}${n}`, new FakeActor(`Tank ${i}${n}`));
    const c = addControls(f);
    const g = f.game as any, joystick = g.joystick;
    const reads = { n: 0 };
    g.joystick = (...a: unknown[]) => { reads.n++; return joystick(...a); };
    const s = runScript(TANK_MATCH_SOURCE, 'Tank match', f, new FakeActor('Match'));
    s.start();
    const st = s.state.match;
    const frame = (dt = 1 / 30) => { f.advance(dt); s.update(dt); c.endFrame(); };
    return { f, s, st, c, frame, reads };
  }

  it('the preview: your tank drives and fires by itself from the first second, rounds go on; no controls', () => {
    const { f, st, c, frame, reads } = startFeed('preview');
    const me = st.tanks[0];
    expect(me.bot).toBe(true);
    expect(c.state.shown).toBe(false);
    for (let i = 0; i < 20; i++) frame();
    expect(st.phase).toBe('fight');                 // no long wait before the first round
    let path = 0, px = me.x, py = me.y, fired = 0;
    for (let i = 0; i < 30 * 60 && !st.over; i++) {
      frame();
      if (me.alive) { path += Math.hypot(me.x - px, me.y - py); fired += st.shells.filter((x: any) => x.owner === 0 && x.age === 0).length; }
      px = me.x; py = me.y;
    }
    expect(path).toBeGreaterThan(10);
    expect(st.round).toBeGreaterThan(1);
    expect(st.tanks.reduce((n: number, t: any) => n + t.kills, 0)).toBeGreaterThan(0);
    expect(reads.n).toBe(0);
    expect(f.feed.overs).toEqual([]);
  });

  it('a feed run is first to two rounds, then the Results screen; the score is the tanks you destroyed', () => {
    const { f, st, frame } = startFeed('play');
    expect(st.toWin).toBe(2);
    expect(f.vars.get('kills')).toBe(0);
    const me = st.tanks[0], rival = st.tanks[1];
    expect(String(f.vars.get('rounds'))).toContain('○○');
    for (let round = 1; round <= 2; round++) {
      while (st.phase !== 'fight') frame();
      // Your shell finds the rival three times.
      st.shells.length = 0;
      for (let k = 0; k < 3 && rival.alive; k++) st.shells.push({ id: 900 + k, owner: 0, x: rival.x, y: rival.y, vx: 0, vy: 0, life: 1, bounces: 0, age: 1, act: null, look: 'Shell' });
      for (let k = 0; k < 4; k++) { st.shells.forEach((x: any) => { x.x = rival.x; x.y = rival.y; }); frame(); }
      expect(rival.alive).toBe(false);
    }
    expect(me.wins).toBe(2);
    for (let i = 0; i < 30 * 4 && !st.over; i++) frame();
    expect(st.over).toBe(true);
    expect(st.won).toBe(true);
    expect(f.vars.get('kills')).toBe(2);
    f.advance(2);
    expect(f.screens).toContain('Results');
  });

  it('outside a feed the match is still first to three', () => {
    const { st } = start(1);
    expect(st.toWin).toBeUndefined();
    expect(ROUNDS_TO_WIN).toBe(3);
  });

  it('the gallery example carries its feed setup (handle mode: the twin sticks need every direction)', () => {
    const feed = EXAMPLES.find((e) => e.id === 'tankbrawl')!.make().settings.feed!;
    expect(feed.play).toEqual({ scene: 'Play', set: { level: 1 } });
    expect(feed.preview).toMatchObject({ scene: 'Play', autoplay: 'none' });
    expect(feed.results).toEqual({ screens: ['Results'] });
    expect(feed.score).toBe('kills');
    expect(feed.verticalInput).toBe(true);
    expect(tankBrawlProject().variables.some((v) => v.name === 'kills')).toBe(true);
  });
});
