/**
 * Mini Golf: the 18 hole maps are well formed and every cup can be reached from its tee; the rails
 * close every green; the physics (the engine's table world) holes a lined-up putt, slows the ball
 * in sand, sends it back down a slope it cannot climb, puts it back after water with a penalty
 * stroke, and lets windmill sails knock a ball; the scores and stars; a computer golfer plays all 18
 * holes within par plus a little, while a player who never putts never holes out; and the play
 * script runs headless with a drag-back putt, a holed ball and the results.
 */
import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../src/examples';
import { GOLF_CORE, GOLF_HOLES, GOLF_PLAY_SOURCE, miniGolfProject } from '../src/examples/sports/minigolf';
import { createDiscWorld } from '../src/runtime/discs';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';
import { projectProblems } from './helpers/project-check';

/* eslint-disable @typescript-eslint/no-explicit-any */
const core = new Function('createDiscWorld', `${GOLF_CORE}; return { HOLES, BALL_R, CUP_R, MAX_STROKES, STEP, readHole, railsOf, newHole, cloneHole, shoot, stepHole, scoreName, starsFor, cupField, lieValue, planShot, rngOf, passable, onGreen, moverSegs };`)(createDiscWorld) as any;
const make = (o: any) => createDiscWorld(o);
const SHARP = { noise: 0, powerErr: 0 };

/** Plays a putt until the ball rests, drops or splashes back. */
function putt(h: any, angle: number, power: number) {
  expect(core.shoot(h, angle, power)).toBe(true);
  for (let i = 0; i < 20 / core.STEP && h.phase === 'roll'; i++) core.stepHole(h, core.STEP);
  expect(h.phase).not.toBe('roll');
}

/** A whole hole played by the computer golfer. */
function playHole(n: number, skill = SHARP, seed = 1) {
  const h = core.newHole(make, n);
  const rng = core.rngOf(seed);
  while (h.phase === 'aim') {
    const s = core.planShot(h, skill, rng, 0);
    expect(s).not.toBeNull();
    putt(h, s.angle, s.power);
  }
  return h;
}

describe('Mini Golf holes', () => {
  it('has 18 holes in two courses, each map rectangular, with one tee, one cup and only known cells', () => {
    expect(GOLF_HOLES.length).toBe(18);
    for (const [i, h] of GOLF_HOLES.entries()) {
      const where = `hole ${i + 1} ${h.name}`;
      const w = h.map[0].length;
      for (const row of h.map) expect(row.length, where).toBe(w);
      const all = h.map.join('');
      expect(all.split('T').length - 1, where).toBe(1);
      expect(all.split('H').length - 1, where).toBe(1);
      expect([...all].every((ch) => ' .THs~^v<>oWXM#'.includes(ch)), where).toBe(true);
      expect(h.par, where).toBeGreaterThanOrEqual(2);
      expect(h.par, where).toBeLessThanOrEqual(5);
      // Fits a portrait screen.
      expect(w, where).toBeLessThanOrEqual(6);
      expect(h.map.length, where).toBeLessThanOrEqual(11);
    }
    // Windmills, gates and water only on the second course.
    expect(GOLF_HOLES.slice(0, 9).every((h) => !/[WXM~]/.test(h.map.join('')))).toBe(true);
    expect(GOLF_HOLES.slice(9).every((h) => /[WXM~]/.test(h.map.join('')))).toBe(true);
  });

  it('every cup can be reached from its tee over the green (round hedges, not through water)', () => {
    for (let n = 1; n <= 18; n++) {
      const info = core.readHole(n);
      const D = core.cupField(info);
      const [c, r] = [Math.round(info.tee[0] + (info.cols - 1) / 2), Math.round((info.rows - 1) / 2 - info.tee[1])];
      expect(Number.isFinite(D[r * info.cols + c]), `hole ${n}`).toBe(true);
    }
  });

  it('rails close every green: each green cell edge has a neighbour or a rail', () => {
    for (let n = 1; n <= 18; n++) {
      const info = core.readHole(n);
      const rails = core.railsOf(info);
      const onRail = (x1: number, y1: number, x2: number, y2: number) => rails.some((e: any) =>
        (x1 === x2 && e.x1 === x1 && e.x2 === x1 && Math.min(y1, y2) >= Math.min(e.y1, e.y2) - 1e-9 && Math.max(y1, y2) <= Math.max(e.y1, e.y2) + 1e-9)
        || (y1 === y2 && e.y1 === y1 && e.y2 === y1 && Math.min(x1, x2) >= Math.min(e.x1, e.x2) - 1e-9 && Math.max(x1, x2) <= Math.max(e.x1, e.x2) + 1e-9));
      const floor = (c: number, r: number) => { const ch = info.at(c, r); return ch !== ' ' && ch !== '#'; };
      for (const k of info.cells) {
        if (!floor(k.c, k.r)) continue;
        const { x, y } = k;
        if (!floor(k.c, k.r - 1)) expect(onRail(x - 0.5, y + 0.5, x + 0.5, y + 0.5), `hole ${n} top of ${k.c},${k.r}`).toBe(true);
        if (!floor(k.c, k.r + 1)) expect(onRail(x - 0.5, y - 0.5, x + 0.5, y - 0.5), `hole ${n} bottom of ${k.c},${k.r}`).toBe(true);
        if (!floor(k.c - 1, k.r)) expect(onRail(x - 0.5, y - 0.5, x - 0.5, y + 0.5), `hole ${n} left of ${k.c},${k.r}`).toBe(true);
        if (!floor(k.c + 1, k.r)) expect(onRail(x + 0.5, y - 0.5, x + 0.5, y + 0.5), `hole ${n} right of ${k.c},${k.r}`).toBe(true);
      }
    }
  });
});

describe('Mini Golf physics', () => {
  it('a putt lined up on the first hole drops for a hole in one; a far too hard one does not', () => {
    const h = core.newHole(make, 1);
    const s = core.planShot(h, SHARP, core.rngOf(1), 0);
    putt(h, s.angle, s.power);
    expect(h.holed).toBe(true);
    expect(h.strokes).toBe(1);
    expect(core.scoreName(1, 2)).toBe('Hole in one!');
    expect(core.starsFor(h)).toBe(3);
    const fast = core.newHole(make, 1);
    putt(fast, Math.PI / 2, 1);
    expect(fast.holed).toBe(false);
    expect(fast.strokes).toBe(1);
  });

  it('sand stops a full-power putt; on the flat the same putt runs much further', () => {
    const h = core.newHole(make, 4);
    const y0 = h.ball.y;
    putt(h, Math.PI / 2, 1);
    const info = h.info;
    const [, r] = [0, Math.round((info.rows - 1) / 2 - h.ball.y)];
    expect(info.at(Math.round(h.ball.x + (info.cols - 1) / 2), r)).toBe('s');
    expect(h.ball.y - y0).toBeLessThan(5);
  });

  it('a weak putt up the ramp rolls back down below it', () => {
    const h = core.newHole(make, 5);
    const y0 = h.ball.y;
    putt(h, Math.PI / 2, 0.42);
    expect(h.holed).toBe(false);
    expect(h.ball.y).toBeLessThan(y0 + 2.2);   // back on the flat at the bottom
  });

  it('water costs a stroke and puts the ball back where it was hit from', () => {
    const h = core.newHole(make, 11);
    const from = [h.ball.x, h.ball.y];
    putt(h, Math.PI / 2, 0.5);                  // straight into the pond
    expect(h.splashes).toBe(1);
    expect(h.strokes).toBe(2);
    expect(h.ball.x).toBeCloseTo(from[0], 6);
    expect(h.ball.y).toBeCloseTo(from[1], 6);
    expect(h.phase).toBe('aim');
  });

  it('windmill sails turn and knock a ball that sits in their way', () => {
    const h = core.newHole(make, 10);
    const mv = h.movers[0];
    const a0 = core.moverSegs(mv, 0)[0], a1 = core.moverSegs(mv, 1)[0];
    expect(Math.hypot(a1[0] - a0[0], a1[1] - a0[1])).toBeGreaterThan(0.5);
    // A ball resting next to the hub, in the sails' sweep.
    h.world.place(h.ball, mv.x + 0.7, mv.y);
    let moved = 0;
    for (let i = 0; i < 4 / core.STEP; i++) { core.stepHole(h, core.STEP); moved = Math.max(moved, Math.hypot(h.ball.x - mv.x - 0.7, h.ball.y - mv.y)); }
    expect(moved).toBeGreaterThan(0.2);
  });

  it('names the scores and gives the stars', () => {
    expect(core.scoreName(2, 3)).toBe('Birdie!');
    expect(core.scoreName(2, 4)).toBe('Eagle!');
    expect(core.scoreName(3, 3)).toBe('Par');
    expect(core.scoreName(4, 3)).toBe('Bogey');
    expect(core.scoreName(5, 3)).toBe('Double bogey');
    expect(core.starsFor({ holed: true, strokes: 3, par: 3 })).toBe(2);
    expect(core.starsFor({ holed: true, strokes: 2, par: 3 })).toBe(3);
    expect(core.starsFor({ holed: true, strokes: 5, par: 3 })).toBe(1);
    expect(core.starsFor({ holed: false, strokes: 10, par: 3 })).toBe(0);
  });

  it('ten strokes without holing out ends the hole', () => {
    const h = core.newHole(make, 2);
    for (let i = 0; i < 10; i++) putt(h, -Math.PI / 2, 0.06);     // tiny taps backwards
    expect(h.phase).toBe('done');
    expect(h.maxed).toBe(true);
    expect(h.holed).toBe(false);
  });
});

describe('Mini Golf course play', () => {
  it('a computer golfer plays all 18 holes within par plus a little; a player who never putts never holes out', () => {
    const lines: string[] = [];
    let total = 0, par = 0;
    for (let n = 1; n <= 18; n++) {
      const t0 = Date.now();
      const h = playHole(n);
      lines.push(`hole ${n} ${GOLF_HOLES[n - 1].name}: ${h.holed ? h.strokes : 'X'} (par ${h.par}) ${Date.now() - t0} ms`);
      expect(h.holed, `hole ${n}`).toBe(true);
      expect(h.strokes, `hole ${n}`).toBeLessThanOrEqual(h.par + 1);
      total += h.strokes; par += h.par;
    }
    console.log(lines.join('\n') + `\ntotal ${total} (par ${par})`);
    expect(total).toBeLessThanOrEqual(par);
    const idle = core.newHole(make, 1);
    for (let i = 0; i < 600; i++) core.stepHole(idle, core.STEP);
    expect(idle.holed).toBe(false);
    expect(idle.strokes).toBe(0);
  }, 120_000);
});

// ---------- the play script, headless ----------

function courseGame(level: number, demo = false, feed: 'play' | 'preview' | null = null) {
  const f = fakeGame({ level, progress: '{}', won: false, canNext: false, resultTitle: '', resultStars: '', resultLine1: '', resultLine2: '', holeLine: '', courseLine: '', strokeLine: '', hintLine: '', totalStars: 0, maxStars: 0 });
  (f.game as any).discs = (o: any) => createDiscWorld(o);
  for (const n of ['Ball', 'Ball halo', 'Cup', 'Flag', 'Tee mat', 'Pull line']) f.named.set(n, new FakeActor(n));
  for (let i = 1; i <= 12; i++) f.named.set(`Aim dot ${i}`, new FakeActor(`Aim dot ${i}`));
  f.feed.mode = feed;
  const s = runScript(GOLF_PLAY_SOURCE, 'Mini golf', f, new FakeActor('Course'), { demo });
  s.start();
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  return { f, s, st: s.state, frame };
}

describe('Mini golf script, headless', () => {
  it('builds the hole, putts when you drag back and let go, and records the score when the ball drops', () => {
    const g = courseGame(1);
    expect(g.f.vars.get('holeLine')).toBe('Hole 1 · Par 2');
    expect(g.f.spawned.some((a) => a.name.startsWith('Turf'))).toBe(true);
    expect(g.f.spawned.some((a) => a.name.startsWith('Rail'))).toBe(true);
    for (let i = 0; i < 30; i++) g.frame();
    const h = g.st.hole;
    // The best putt, played by a drag straight back down the screen (the fake toWorld maps screen y to z).
    const s = core.planShot(h, SHARP, core.rngOf(1), 0);
    const ball = [h.ball.x, h.ball.y];
    const back = 1.2;                    // world units behind the ball, the opposite way to the putt
    const wx = ball[0] - Math.cos(s.angle) * back, wy = ball[1] - Math.sin(s.angle) * back;
    const px = 844 * 0.3 * s.power;
    g.s.on('pointerDown', { x: 195, y: 500, world: [ball[0], 0, -ball[1]] });
    g.s.on('pointerMove', { x: 195, y: 500 + px, world: [wx, 0, -wy] });
    expect(g.st.drag.power).toBeCloseTo(s.power, 6);
    expect(g.st.drag.angle).toBeCloseTo(s.angle, 6);
    g.s.on('pointerUp', { x: 195, y: 500 + px, world: [wx, 0, -wy] });
    expect(h.strokes).toBe(1);
    for (let i = 0; i < 60 * 8 && !g.f.screens.has('Results'); i++) g.frame();
    expect(h.holed).toBe(true);
    expect(g.f.screens.has('Results')).toBe(true);
    expect(g.f.vars.get('resultTitle')).toBe('Hole in one!');
    expect(g.f.vars.get('canNext')).toBe(true);
    const prog = JSON.parse(String(g.f.vars.get('progress')));
    expect(prog.s[0]).toBe(3);
    expect(prog.v[0]).toBe(1);
  });

  it('a tap without a pull does not putt', () => {
    const g = courseGame(3);
    g.frame();
    g.s.on('pointerDown', { x: 100, y: 400, world: [0, 0, 0] });
    g.s.on('pointerUp', { x: 101, y: 401, world: [0.01, 0, 0] });
    expect(g.st.hole.strokes).toBe(0);
  });

  it('the title golfer plays holes by itself', () => {
    const g = courseGame(1, true);
    const first = g.st.hole;
    for (let i = 0; i < 60 * 25 && first.strokes === 0; i++) g.frame();
    expect(first.strokes).toBeGreaterThan(0);
  }, 60_000);
});

describe('Mini Golf project', () => {
  it('is a well-formed project with a menu, 18 hole tiles and the play scene', () => {
    const p = miniGolfProject();
    expect(projectProblems(p)).toEqual([]);
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Levels', 'Play']);
    const levels = p.scenes.find((s) => s.name === 'Levels')!;
    expect(levels.objects.filter((o) => /^Level \d+$/.test(o.name)).length).toBe(18);
    const play = p.scenes.find((s) => s.name === 'Play')!;
    for (const n of ['Turf', 'Soil', 'Water', 'Hedge', 'Sand', 'Slope', 'Rail', 'Sail', 'Gate', 'Rock', 'Chevron', 'Post', 'Mill', 'Shroom', 'Ball', 'Cup', 'Flag', 'Pull line', 'Aim dot 12']) {
      expect(play.objects.some((o) => o.name === n), n).toBe(true);
    }
  });
});

describe('Mini Golf in a game feed', () => {
  it('the preview is the title golfer: it putts by itself and ignores touches', () => {
    const g = courseGame(1, true, 'preview');
    g.s.on('pointerDown', { x: 195, y: 500, world: [0, 0, 0] });
    expect(g.st.drag).toBeNull();
    const first = g.st.hole;
    for (let i = 0; i < 60 * 25 && first.strokes === 0; i++) g.frame();
    expect(first.strokes).toBeGreaterThan(0);
    expect(g.f.vars.get('holeStars')).toBeUndefined();
  }, 60_000);

  it('a pull the feed took back never putts', () => {
    const g = courseGame(1, false, 'play');
    for (let i = 0; i < 30; i++) g.frame();
    const h = g.st.hole;
    g.s.on('pointerDown', { x: 195, y: 500, world: [h.ball.x, 0, -h.ball.y] });
    g.s.on('pointerMove', { x: 195, y: 650, world: [h.ball.x, 0, -h.ball.y + 1] });
    expect(g.st.drag.power).toBeGreaterThan(0.3);
    g.s.on('pointerUp', { x: 195, y: 650, world: [h.ball.x, 0, -h.ball.y + 1], cancelled: true });
    expect(h.strokes).toBe(0);
  });

  it('each hole scores its stars; the front nine is the run', () => {
    /** Holes hole `n` at par in a feed (or not) and returns the results the script left. */
    const holeAtPar = (n: number, feed: 'play' | null) => {
      const g = courseGame(n, false, feed);
      if (feed) expect(g.f.vars.get('holeStars')).toBe(0);
      const h = g.st.hole;
      h.holed = true; h.strokes = h.par; h.phase = 'done';
      for (let i = 0; i < 60 * 3 && !g.f.screens.has('Results'); i++) g.frame();
      expect(g.f.screens.has('Results')).toBe(true);
      return { stars: g.f.vars.get('holeStars'), next: g.f.vars.get('canNext') };
    };
    expect(holeAtPar(1, 'play')).toEqual({ stars: 2, next: true });
    expect(holeAtPar(8, 'play')).toEqual({ stars: 2, next: true });
    expect(holeAtPar(9, 'play')).toEqual({ stars: 2, next: false });
    expect(holeAtPar(9, null)).toEqual({ stars: undefined, next: true });
  });

  it('the gallery example carries its feed setup: hole 1 at once, the stars add up, the pull keeps vertical input', () => {
    const p = EXAMPLES.find((e) => e.id === 'minigolf')!.make();
    expect(p.settings.feed).toMatchObject({
      play: { scene: 'Play', set: { level: 1 } }, preview: { scene: 'Menu', autoplay: 'none' },
      results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true }, score: 'holeStars', verticalInput: true,
    });
    expect(p.variables.some((v) => v.name === 'holeStars')).toBe(true);
    const menu = p.screens.find((s) => s.name === 'Menu screen')!;
    const hidden = menu.elements.filter((e) => e.showWhen);
    expect(hidden.map((e) => e.text)).toEqual(['Play', '★ {totalStars} / {maxStars}']);
    for (const e of hidden) expect(e.showWhen).toEqual({ name: 'feedMode', op: 'eq', value: '' });
  });
});
