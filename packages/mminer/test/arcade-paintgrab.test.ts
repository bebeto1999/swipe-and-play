/**
 * Paint Grab: the Paint arena script, run headless over a real CellGrid (the logic of the Paint grid
 * built-in). A bot that only drags (out, sideways, back home, and home early when a rival comes
 * close) paints the target share on the first levels; a player who never touches the screen never
 * gets there; claiming closes in land, crossing a trail cuts its owner, a rival on your trail or you
 * on your own ends the round, enclosing a rival's trail boxes it in; the levels are well formed.
 */
import { describe, expect, it } from 'vitest';
import { PAINT, PAINT_LEVELS, PAINT_SOURCE, PAINT_UNITS, paintGrabProject, paintPalette } from '../src/examples/arcade/paintgrab';
import { EXAMPLES } from '../src/examples';
import { compileScript } from '../src/runtime/scripts';
import { CellGrid, cellGridMethods } from '../src/runtime/cell-grid';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

type St = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const N = PAINT.n;

function start(level: number, vars: Record<string, number | string | boolean> = {}, feedMode: 'play' | 'preview' | null = null) {
  const f = fakeGame({ level, progress: '{}', ...vars });
  f.feed.mode = feedMode;
  const grid = new CellGrid(N, N);
  const size = N * PAINT.cs;
  const board = Object.assign(new FakeActor('Board'), cellGridMethods(grid, () => ({ x: 0, y: 0, w: size, h: size })));
  f.named.set('Board', board);
  for (const n of ['Player', 'Player name']) f.named.set(n, new FakeActor(n));
  const s = runScript(PAINT_SOURCE, 'Paint arena', f, new FakeActor('Arena'), { level: 0 });
  s.start();
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  // A finger held down in the middle of the screen; steering moves it 60 px the wanted way.
  s.on('pointerDown', { x: 200, y: 600 });
  const steer = (a: number) => s.on('pointerMove', { x: 200 + Math.cos(a) * 60, y: 600 - Math.sin(a) * 60 });
  return { f, s, st: s.state as St, grid, frame, steer };
}

/** The player's bot: loops out and back like the rivals do, picking the most open way out. */
function botPlay(level: number, seconds = 240) {
  const g = start(level);
  const { st, grid } = g;
  const me = st.me;
  const plan = { phase: 'home', d0: 0, side: 1, dist: 0, last: [me.x, me.y] as number[], home: null as number[] | null };
  const own = (x: number, y: number) => grid.get(Math.floor(x), Math.floor(y)) === me.id;
  const inside = (x: number, y: number, m: number) => x > m && y > m && x < N - m && y < N - m;
  for (let i = 0; i < 60 * seconds && !st.over; i++) {
    const moved = Math.hypot(me.x - plan.last[0], me.y - plan.last[1]);
    plan.last = [me.x, me.y];
    plan.dist += moved;
    // A rival close to the square or to any part of its trail, or one that has shown its "!": go home.
    const near = st.units.some((o: St) => o !== me && o.alive && (Math.hypot(o.x - me.x, o.y - me.y) < 6
      || (o.brain.phase === 'chase' && o.brain.prey === me)
      || me.trail.some((t: St, k: number) => k % 2 === 0 && Math.hypot(o.x - t.c - 0.5, o.y - t.r - 0.5) < 5)));
    let want = me.want;
    if (!me.out) {
      if (plan.phase !== 'leave') {
        // The way out with the most unpainted floor ahead.
        let best = -1;
        for (let k = 0; k < 16; k++) {
          const a = k * Math.PI / 8;
          let free = 0;
          for (let d = 1; d <= 14; d++) {
            const x = me.x + Math.cos(a) * d, y = me.y + Math.sin(a) * d;
            if (!inside(x, y, 1.5)) { if (d === 1) free = -1; break; }
            if (!own(x, y)) free += grid.get(Math.floor(x), Math.floor(y)) === 0 ? 1 : 0.3;
          }
          if (free > best) { best = free; plan.d0 = a; }
        }
        const sx = me.x + Math.cos(plan.d0 + Math.PI / 2) * 8, sy = me.y + Math.sin(plan.d0 + Math.PI / 2) * 8;
        plan.side = inside(sx, sy, 2) ? 1 : -1;
        plan.phase = 'leave';
      }
      want = plan.d0;
    } else {
      const leg = 6 + Math.min(4, st.pct / 6);
      if (plan.phase === 'leave') { plan.phase = 'out'; plan.dist = 0; }
      const ahead = !inside(me.x + Math.cos(me.ang) * 2, me.y + Math.sin(me.ang) * 2, 1);
      if (plan.phase === 'out' && (plan.dist >= leg || ahead)) { plan.phase = 'side'; plan.dist = 0; }
      else if (plan.phase === 'side' && (plan.dist >= leg || ahead)) { plan.phase = 'back'; plan.dist = 0; }
      else if (plan.phase === 'back' && (plan.dist >= leg + 2 || ahead)) plan.phase = 'home';
      if (near) plan.phase = 'home';
      if (plan.phase === 'out') want = plan.d0;
      else if (plan.phase === 'side') want = plan.d0 + plan.side * Math.PI / 2;
      else if (plan.phase === 'back') want = plan.d0 + Math.PI;
      else {
        // Home by the nearest own cell in a straight line that does not cross the trail.
        const h: number[] = i % 5 === 0 || !plan.home ? st.core.homeTarget(me) : plan.home;
        plan.home = h;
        want = Math.atan2(h[1] - me.y, h[0] - me.x);
      }
    }
    if (!me.out) plan.home = null;
    if (Math.abs(want - me.want) > 1e-6) g.steer(want);
    g.frame();
  }
  return g;
}

describe('Paint Grab levels', () => {
  it('has eight levels with more rivals, bigger targets and bolder rivals', () => {
    expect(PAINT_LEVELS.length).toBe(8);
    for (let i = 1; i < PAINT_LEVELS.length; i++) {
      const a = PAINT_LEVELS[i - 1], b = PAINT_LEVELS[i];
      expect(b.target).toBeGreaterThan(a.target);
      expect(b.bots).toBeGreaterThanOrEqual(a.bots);
      expect(b.aggr).toBeGreaterThan(a.aggr);
      expect(b.bots).toBeLessThan(PAINT_UNITS.length);
    }
    expect(PAINT_LEVELS[0].aggr).toBe(0);
    // Palette: clear, seven lands, clear, seven trails.
    expect(paintPalette().split(',').length).toBe(16);
  });

  it('starts everyone on their own patch, apart from each other', () => {
    for (let level = 1; level <= PAINT_LEVELS.length; level++) {
      const g = start(level);
      const units: St[] = g.st.units;
      expect(units.length).toBe(PAINT_LEVELS[level - 1].bots + 1);
      for (const u of units) {
        expect(g.grid.get(Math.floor(u.x), Math.floor(u.y))).toBe(u.id);
        expect(g.grid.count(u.id)).toBe(u.bot ? (2 * PAINT.botHome + 1) ** 2 : (2 * PAINT.home + 1) ** 2);
      }
      for (const a of units) for (const b of units) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(8);
      expect(g.f.vars.get('target')).toBe(PAINT_LEVELS[level - 1].target);
    }
  });
});

describe('Paint arena script, headless', () => {
  for (const level of [1, 2, 3, 4]) {
    it(`a bot that only drags paints the target on level ${level}`, () => {
      const g = botPlay(level);
      expect(g.st.over).toBe(true);
      expect(g.st.won, `level ${level}: ${g.st.how} at ${g.st.pct.toFixed(1)}%`).toBe(true);
      expect(g.st.pct).toBeGreaterThanOrEqual(PAINT_LEVELS[level - 1].target);
      const progress = JSON.parse(String(g.f.vars.get('progress')));
      expect(progress.s[level - 1]).toBeGreaterThanOrEqual(1);
      expect(g.f.vars.get('canNext')).toBe(true);
      g.f.advance(2);
      expect(g.f.screens.has('Results')).toBe(true);
    }, 30000);
  }

  it('a player who never touches the screen never paints the target', () => {
    for (const level of [1, 4, 8]) {
      const g = start(level);
      for (let i = 0; i < 60 * 90 && !g.st.over; i++) g.frame();
      expect(g.st.won).toBe(false);
      expect(g.st.pct).toBeLessThan(PAINT_LEVELS[level - 1].target);
    }
  });

  it('a loop out and back home claims the trail and what it closes in', () => {
    const g = start(1);
    const me = g.st.me;
    const before = g.grid.count(me.id);
    // Up past the top of the home, a little right, then back down into it.
    const legs: Array<[number, number]> = [[Math.PI / 2, 8], [0, 2.2], [-Math.PI / 2, 9]];
    for (const [a, d] of legs) {
      g.steer(a);
      const y0 = me.y, x0 = me.x;
      for (let i = 0; i < 600 && Math.hypot(me.x - x0, me.y - y0) < d && !g.st.over; i++) g.frame();
    }
    for (let i = 0; i < 120 && me.out; i++) g.frame();
    expect(g.st.over).toBe(false);
    expect(me.out).toBe(false);
    expect(me.trail.length).toBe(0);
    expect(g.grid.count(me.id + 8)).toBe(0);
    expect(g.grid.count(me.id)).toBeGreaterThan(before + 20);
    expect(g.f.vars.get('claims')).toBe(1);
    expect(Number(g.f.vars.get('pct'))).toBeCloseTo(g.grid.count(me.id) / (N * N) * 100, 0);
    expect(String(g.f.vars.get('lb1'))).toContain('You');
  });

  it('crossing a rival\'s trail cuts it: its land goes and it comes back later', () => {
    const g = start(1);
    const me = g.st.me, rival = g.st.units[1];
    // Lay a rival trail across the player's way.
    const c = Math.floor(me.x), r = Math.floor(me.y) + PAINT.home + 2;
    rival.out = true; rival.speed = 0;                  // it waits where it is
    for (let k = -2; k <= 2; k++) { rival.trail.push({ c: c + k, r, prev: 0 }); g.grid.set(c + k, r, rival.id + 8); }
    g.steer(Math.PI / 2);
    for (let i = 0; i < 120 && rival.alive; i++) g.frame();
    expect(rival.alive).toBe(false);
    expect(g.st.over).toBe(false);
    expect(g.grid.count(rival.id)).toBe(0);
    expect(g.grid.count(rival.id + 8)).toBe(0);
    expect(g.st.kills).toBe(1);
    expect(g.f.texts).toContain('CUT!');
    for (let i = 0; i < 60 * 6 && !rival.alive; i++) g.frame();
    expect(rival.alive).toBe(true);
    expect(g.grid.count(rival.id)).toBe((2 * PAINT.botHome + 1) ** 2);
  });

  it('a rival on your trail ends the round', () => {
    const g = start(5);
    const me = g.st.me, rival = g.st.units[1];
    g.steer(Math.PI / 2);
    for (let i = 0; i < 60 && me.trail.length < 3; i++) g.frame();
    expect(me.out).toBe(true);
    const t = me.trail[0];
    // Put the rival right next to that cell and walk it in.
    rival.x = t.c - 0.6; rival.y = t.r + 0.5; rival.c = t.c - 1; rival.r = t.r; rival.ang = rival.want = 0; rival.brain.phase = 'chase'; rival.brain.chase = [t.c, t.r]; rival.brain.timer = 3; rival.brain.mean = true; rival.brain.prey = me;
    for (let i = 0; i < 30 && !g.st.over; i++) g.frame();
    expect(g.st.over).toBe(true);
    expect(g.st.won).toBe(false);
    expect(g.f.vars.get('resultTitle')).toBe('Cut off!');
    g.f.advance(2);
    expect(g.f.screens.has('Results')).toBe(true);
  });

  it('your own trail is a wall', () => {
    const g = start(1);
    const me = g.st.me;
    // A small square loop outside the home that closes on its own trail.
    const legs: Array<[number, number]> = [[Math.PI / 2, 8], [0, 3], [-Math.PI / 2, 3], [Math.PI, 5]];
    for (const [a, d] of legs) {
      g.steer(a);
      const y0 = me.y, x0 = me.x;
      for (let i = 0; i < 600 && Math.hypot(me.x - x0, me.y - y0) < d && !g.st.over; i++) g.frame();
    }
    expect(g.st.over).toBe(true);
    expect(g.st.how).toBe('self');
  });

  it('closing a loop round a rival\'s trail boxes it in', () => {
    const g = start(1);
    const me = g.st.me, rival = g.st.units[1];
    const c = Math.floor(me.x) + 1, r = Math.floor(me.y) + PAINT.home + 3;
    rival.out = true; rival.speed = 0;
    rival.trail.push({ c, r, prev: 0 });
    g.grid.set(c, r, rival.id + 8);
    const legs: Array<[number, number]> = [[Math.PI / 2, 8], [0, 2.2], [-Math.PI / 2, 9]];
    for (const [a, d] of legs) {
      g.steer(a);
      const y0 = me.y, x0 = me.x;
      for (let i = 0; i < 600 && Math.hypot(me.x - x0, me.y - y0) < d && !g.st.over; i++) g.frame();
    }
    for (let i = 0; i < 120 && me.out; i++) g.frame();
    expect(rival.alive).toBe(false);
    expect(g.f.texts).toContain('BOXED IN!');
    expect(g.grid.get(c, r)).toBe(me.id);
  });
});

describe('Paint Grab project', () => {
  const p = paintGrabProject();
  it('is listed in the arcade section as a 2D level game', () => {
    const ex = EXAMPLES.find((e) => e.id === 'paintgrab');
    expect(ex?.section).toBe('arcade');
    expect(ex?.mode).toBe('2d');
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Levels', 'Play']);
  });
  it('has the Board and Floor paint grids, the player and hidden rival templates', () => {
    const play = p.scenes.find((s) => s.name === 'Play')!;
    const board = play.objects.find((o) => o.name === 'Board')!;
    expect(board.behaviours[0].ref).toBe('paintGrid');
    expect(board.behaviours[0].settings).toMatchObject({ cols: N, rows: N, colors: paintPalette() });
    expect(board.sprite!.width).toBeCloseTo(N * PAINT.cs, 6);
    expect(play.objects.find((o) => o.name === 'Floor')!.behaviours[0].ref).toBe('paintGrid');
    for (const n of ['Rival', 'Rival name']) expect(play.objects.find((o) => o.name === n)?.visible, n).toBe(false);
    for (const n of ['Player', 'Player name', 'Arena']) expect(play.objects.some((o) => o.name === n), n).toBe(true);
  });
  it('compiles', () => { for (const s of p.scripts) expect(compileScript(s).error).toBeUndefined(); });
});

describe('Paint Grab in a game feed', () => {
  it('the preview card plays level 1 by itself: it loops out and paints with no touches, and touches are ignored', () => {
    const g = start(1, {}, 'preview');
    let claims = 0;
    for (let i = 0; i < 60 * 60 && !g.st.over; i++) {
      if (i % 30 === 0) { g.s.on('pointerDown', { x: 200, y: 600 }); g.steer(Math.PI); g.s.on('pointerUp', { x: 140, y: 600 }); }
      g.frame();
      claims = g.st.claims;
    }
    expect(g.st.stick).toBeNull();
    expect(claims).toBeGreaterThan(3);
    expect(g.st.pct).toBeGreaterThan(12);
    expect(g.f.vars.get('painted')).toBe(Math.floor(g.st.pct));
  });

  it('a tap points the square at that spot; a release the feed took (a vertical swipe) does not', () => {
    const g = start(1, {}, 'play');
    g.s.on('pointerUp', { x: 200, y: 600 });
    const me = g.st.me, x = (me.x - N / 2) * PAINT.cs, y = (me.y - N / 2) * PAINT.cs;
    g.s.on('pointerDown', { x: 200, y: 600 });
    g.s.on('pointerUp', { x: 200, y: 560, world: [x + 3, y, 0], cancelled: true });
    expect(me.want).toBeCloseTo(Math.PI / 2, 5);
    g.s.on('pointerDown', { x: 300, y: 600 });
    g.s.on('pointerUp', { x: 300, y: 600, world: [x + 3, y, 0] });
    expect(me.want).toBeCloseTo(0, 5);
    g.s.on('pointerDown', { x: 300, y: 600 });
    g.s.on('pointerUp', { x: 300, y: 600, world: [x - 2, y - 2, 0] });
    expect(me.want).toBeCloseTo(-3 * Math.PI / 4, 5);
    expect(g.f.vars.get('steerHint')).toMatch(/^Tap where to go/);
  });

  it('a feed run is the first three levels: a cleared one goes on (canNext) up to level 3', () => {
    /** Paints most of the floor yours, then steps back onto your land with a trail out: the claim clears the level. */
    const clear = (g: ReturnType<typeof start>) => {
      g.st.board.fillCells(0, 0, N - 1, Math.ceil(N * 0.6), g.st.me.id);
      g.st.me.out = true; g.st.me.c = -1;
      g.frame();
      expect(g.st.won).toBe(true);
      return g.f.vars.get('canNext');
    };
    expect(clear(start(1, {}, 'play'))).toBe(true);
    expect(clear(start(2, {}, 'play'))).toBe(true);
    expect(clear(start(3, {}, 'play'))).toBe(false);
    // Outside a feed the levels go on to the eighth.
    expect(clear(start(3))).toBe(true);
  });

  it('the gallery example carries its feed setup: level 1 at once, its own demo, the painted % adds up', () => {
    const p = EXAMPLES.find((e) => e.id === 'paintgrab')!.make();
    expect(p.settings.feed).toMatchObject({
      play: { scene: 'Play', set: { level: 1 } }, preview: { scene: 'Play', set: { level: 1 }, autoplay: 'none' },
      results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true }, score: 'painted',
    });
    expect(p.settings.feed!.verticalInput).toBe(true); // drag mode since 2026-12-22: the feed holds still while it plays
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
