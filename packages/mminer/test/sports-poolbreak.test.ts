/**
 * Pool Break: the table and the rack are well formed; the physics (the engine's table world) pots
 * a straight shot the computer lines up; the 8-ball rules (open table, groups, fouls and ball in
 * hand, the 8 last, the 8 on the break respotted); a sharp bot beats the first opponent from the
 * break; a player who never shoots never wins; the opponents get better down the ladder; and the
 * play script runs headless with touches on the power handle.
 */
import { describe, expect, it } from 'vitest';
import { POOL_CORE, POOL_OPPONENTS, POOL_PLAY_SOURCE, poolBreakProject } from '../src/examples/sports/poolbreak';
import { EXAMPLES } from '../src/examples';
import { createDiscWorld } from '../src/runtime/discs';
import { compileScript } from '../src/runtime/scripts';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';
import { projectProblems } from './helpers/project-check';

/* eslint-disable @typescript-eslint/no-explicit-any */
const core = new Function('createDiscWorld', `${POOL_CORE}; return { W, L, R, POCKETS, HEAD_Y, FOOT_Y, OPPONENTS, newMatch, shoot, stepMatch, judge, placeCue, canPlace, targetsFor, onEight, leftOf, groupOf, planShot, planStart, planStep, planFinish, potShot, starsFor, rngOf, speedOf };`)(createDiscWorld) as any;
const make = (o: any) => createDiscWorld(o);
const SHARP = { noise: 0, tries: 12, powerErr: 0 };

/** Runs a shot until the balls stop and the rules have spoken. */
function play(m: any, shot: { angle: number; power: number; spin?: any; place?: number[] | null }) {
  if (shot.place) core.placeCue(m, shot.place[0], shot.place[1]);
  expect(core.shoot(m, shot.angle, shot.power, shot.spin)).toBe(true);
  for (let i = 0; i < 120 * 60 && m.phase === 'roll'; i++) core.stepMatch(m, 1 / 120);
  expect(m.phase).not.toBe('roll');
}

/** A whole match: the player uses `pSkill` (or nothing), the computer its ladder skill. */
function match(level: number, seed: number, pSkill: any | null, maxShots = 160) {
  const m = core.newMatch(make, { level, seed });
  const rng = core.rngOf(seed * 7 + 3);
  let shots = 0;
  while (!m.winner && shots < maxShots) {
    if (m.turn === 'p') {
      if (!pSkill) break;
      play(m, core.planShot(m, 'p', pSkill, rng));
    } else play(m, core.planShot(m, 'c', m.opp, rng));
    shots++;
  }
  return m;
}

describe('Pool Break table and rack', () => {
  it('racks fifteen balls in a tight triangle on the foot spot with the 8 in the middle and mixed back corners', () => {
    const m = core.newMatch(make, { seed: 5 });
    const balls = Object.values(m.balls) as any[];
    expect(balls.length).toBe(15);
    expect(m.balls[1].y).toBeCloseTo(core.FOOT_Y, 2);
    const rowOf = (b: any) => Math.round((b.y - core.FOOT_Y) / (core.R * Math.sqrt(3))) + 0;
    expect(balls.map(rowOf).sort()).toEqual([0, 1, 1, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 4]);
    const eight = m.balls[8];
    expect(Math.abs(eight.x)).toBeLessThan(0.003);
    expect(rowOf(eight)).toBe(2);
    const back = balls.filter((b) => rowOf(b) === 4).sort((a, b) => a.x - b.x);
    expect(core.groupOf(back[0].data.n)).not.toBe(core.groupOf(back[4].data.n));
    for (const a of balls) for (const b of balls) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(2 * core.R);
    expect(m.cue.y).toBeCloseTo(core.HEAD_Y, 6);
    expect(m.inHand && m.kitchen).toBe(true);
    // Six pockets: four corners, two sides.
    expect(core.POCKETS.length).toBe(6);
  });

  it('on the break the cue ball moves only behind the head string, and never onto another ball', () => {
    const m = core.newMatch(make, { seed: 5 });
    expect(core.placeCue(m, 0.2, core.HEAD_Y - 0.1)).toBe(true);
    expect(core.placeCue(m, 0.2, 0.2)).toBe(false);
    expect(core.placeCue(m, 0.9, core.HEAD_Y)).toBe(false);
    expect(m.cue.x).toBeCloseTo(0.2, 9);
  });

  it('a lined-up straight shot pots the ball and keeps the turn', () => {
    const m = core.newMatch(make, { seed: 2 });
    // Clear the table but one ball, straight up the right rail to the top-right corner.
    for (let n = 1; n <= 15; n++) if (n !== 3) m.world.place(m.balls[n], 0, 0), m.balls[n].sunk = true;
    m.brk = false; m.kitchen = false; m.inHand = false;
    m.world.place(m.balls[3], 0.25, 0.5);
    m.world.place(m.cue, 0.05, 0.1);
    const s = core.potShot(m, m.world, 3, 5, m.cue.x, m.cue.y);
    expect(s).not.toBeNull();
    play(m, s);
    expect(m.balls[3].sunk).toBe(true);
    expect(m.cue.sunk).toBe(false);
    expect(m.turn).toBe('p');
    expect(m.groups.p).toBe('solids');
    expect(m.groups.c).toBe('stripes');
  });
});

describe('8-ball rules', () => {
  const setup = (keep: number[]) => {
    const m = core.newMatch(make, { seed: 3 });
    for (let n = 1; n <= 15; n++) if (!keep.includes(n)) m.balls[n].sunk = true;
    m.brk = false; m.kitchen = false; m.inHand = false;
    return m;
  };

  it('a scratch is a foul: the other player gets ball in hand', () => {
    const m = setup([2, 10]);
    m.world.place(m.balls[2], 0, 0.3);
    m.world.place(m.cue, core.POCKETS[5][0] - 0.3, core.POCKETS[5][1] - 0.3);
    // Fire the cue ball straight into the corner pocket.
    play(m, { angle: Math.PI / 4, power: 0.5 });
    expect(m.cue.sunk).toBe(false);          // back on the table for the ball in hand
    expect(m.turn).toBe('c');
    expect(m.inHand).toBe(true);
    expect(m.fouls.p).toBe(1);
    expect(m.lastFoul).toBe('Scratch');
  });

  it('hitting nothing, or the wrong group first, is a foul; missing a legal ball just passes the turn', () => {
    const m = setup([2, 10]);
    m.groups = { p: 'solids', c: 'stripes' };
    m.world.place(m.balls[2], -0.3, 0.6);
    m.world.place(m.balls[10], 0.3, 0.6);
    m.world.place(m.cue, 0.3, -0.2);
    play(m, { angle: Math.PI / 2, power: 0.35 });     // straight at the 10: a stripe, not yours
    expect(m.lastFoul).toBe('Wrong ball first');
    expect(m.turn).toBe('c'); expect(m.inHand).toBe(true);
    const n = setup([2]);
    n.world.place(n.balls[2], -0.3, 0.6);
    n.world.place(n.cue, 0.3, -0.2);
    play(n, { angle: -Math.PI / 2, power: 0.3 });     // away from every ball
    expect(n.lastFoul).toBe('No ball hit');
    const k = setup([2, 10]);
    k.groups = { p: 'solids', c: 'stripes' };
    k.world.place(k.balls[2], 0, 0.3);
    k.world.place(k.cue, 0, -0.3);
    play(k, { angle: Math.PI / 2, power: 0.45 });     // a legal hit, nothing potted, a cushion reached
    expect(k.fouls.p).toBe(0);
    expect(k.turn).toBe('c'); expect(k.inHand).toBe(false);
  });

  it('the 8 wins after your group is cleared and loses before', () => {
    const early = setup([2, 8]);
    early.groups = { p: 'solids', c: 'stripes' };
    early.world.place(early.balls[8], 0.25, 0.5);
    early.world.place(early.balls[2], -0.35, -0.7);
    early.world.place(early.cue, 0.05, 0.1);
    const s = core.potShot(early, early.world, 8, 5, early.cue.x, early.cue.y);
    play(early, s);
    expect(early.balls[8].sunk).toBe(true);
    expect(early.winner).toBe('c');
    const late = setup([8]);
    late.groups = { p: 'solids', c: 'stripes' };
    expect(core.onEight(late, 'p')).toBe(true);
    expect(core.targetsFor(late, 'p')).toEqual([8]);
    late.world.place(late.balls[8], 0.25, 0.5);
    late.world.place(late.cue, 0.05, 0.1);
    play(late, core.potShot(late, late.world, 8, 5, late.cue.x, late.cue.y));
    expect(late.winner).toBe('p');
    expect(core.starsFor(late)).toBeGreaterThanOrEqual(2);
  });

  it('the 8 potted on the break comes back to the foot spot', () => {
    const m = core.newMatch(make, { seed: 9 });
    m.shot = { who: 'p', first: 1, pocketed: [8], cueSunk: false, railAfter: true, rails: 3, brk: true, onEight: false };
    m.balls[8].sunk = true;
    core.judge(m);
    expect(m.balls[8].sunk).toBe(false);
    expect(m.balls[8].x).toBeCloseTo(0, 6);
    expect(m.winner).toBeNull();
    expect(m.turn).toBe('p');            // a ball went down on the break: shoot again
  });
});

describe('Pool Break matches', () => {
  it('the break scatters the rack, and the computer pots balls from it', () => {
    const m = core.newMatch(make, { seed: 11 });
    const before = (Object.values(m.balls) as any[]).map((b) => [b.x, b.y]);
    play(m, core.planShot(m, 'p', SHARP, core.rngOf(1)));
    const moved = (Object.values(m.balls) as any[]).filter((b, i) => b.sunk || Math.hypot(b.x - before[i][0], b.y - before[i][1]) > 0.1).length;
    expect(moved).toBeGreaterThanOrEqual(6);
  });

  it('a sharp bot beats the first opponent from the break, and a player who never shoots never wins', () => {
    let wins = 0;
    const lines: string[] = [];
    for (const seed of [1, 2, 3]) {
      const m = match(1, seed, SHARP);
      lines.push(`seed ${seed}: winner ${m.winner} (${m.why}), shots ${m.shots.p}/${m.shots.c}, fouls ${m.fouls.p}/${m.fouls.c}`);
      if (m.winner === 'p') wins++;
    }
    console.log(lines.join('\n'));
    expect(wins).toBeGreaterThanOrEqual(2);
    const idle = match(1, 4, null);
    expect(idle.winner).toBeNull();
  });

  it('the opponents get sharper down the ladder', () => {
    for (let i = 1; i < POOL_OPPONENTS.length; i++) {
      expect(POOL_OPPONENTS[i].noise).toBeLessThan(POOL_OPPONENTS[i - 1].noise);
      expect(POOL_OPPONENTS[i].tries).toBeGreaterThanOrEqual(POOL_OPPONENTS[i - 1].tries);
    }
  });
});

// ---------- the play script, headless ----------

function tableGame(level: number, demo = false, feed: 'play' | 'preview' | null = null) {
  const f = fakeGame({ level, progress: '{}', won: false, canNext: false, resultTitle: '', resultStars: '', resultLine1: '', resultLine2: '', turnLine: '', youLine: '', cpuLine: '', oppName: '', myTurn: false, totalStars: 0, maxStars: 0 });
  (f.game as any).discs = (o: any) => createDiscWorld(o);
  const names = ['Cue', 'Aim line', 'Aim line 2', 'Aim line 3', 'Ghost ball', 'Hand ring', 'Power track', 'Power fill', 'Power handle', 'Spin ball', 'Spin dot', 'Icon 8', 'Cue ball'];
  for (let n = 1; n <= 15; n++) names.push(`Ball ${n}`);
  for (let k = 1; k <= 7; k++) names.push(`Icon you ${k}`, `Icon them ${k}`);
  for (const n of names) f.named.set(n, new FakeActor(n));
  f.feed.mode = feed;
  const s = runScript(POOL_PLAY_SOURCE, 'Pool table', f, new FakeActor('Table'), { demo });
  s.start();
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  return { f, s, st: s.state, frame };
}

describe('Pool table script, headless', () => {
  it('aims where you drag, shoots when you let go of the power handle, and the computer answers', () => {
    const g = tableGame(1);
    const m = g.st.match;
    g.frame();
    expect(g.f.vars.get('turnLine')).toContain('break');
    // Aim: drag on the cloth straight up the table.
    g.s.on('pointerDown', { x: 195, y: 300, world: [m.cue.x, 0.5, 0] });
    g.s.on('pointerUp', { x: 195, y: 300, world: [m.cue.x, 0.5, 0] });
    expect(g.st.angle).toBeCloseTo(Math.PI / 2, 3);
    g.frame();
    expect(g.f.named.get('Cue')!.visible).toBe(true);
    expect(g.f.named.get('Aim line')!.visible).toBe(true);
    // Pull the handle all the way back and let go.
    g.s.on('pointerDown', { x: 300, y: 780, world: [0.56, -1.2, 0] });
    g.s.on('pointerMove', { x: 100, y: 780, world: [-0.3, -1.2, 0] });
    expect(g.st.power).toBe(1);
    g.s.on('pointerUp', { x: 100, y: 780, world: [-0.3, -1.2, 0] });
    for (let i = 0; i < 10; i++) g.frame();
    expect(m.shots.p).toBe(1);
    expect(g.f.sounds).toContain('hit');
    // Let the balls stop and the computer take its turns, for a while.
    for (let i = 0; i < 60 * 40 && !m.winner; i++) { g.frame(); if (m.turn === 'p' && m.phase === 'aim') break; }
    expect(m.shots.c + m.shots.p).toBeGreaterThan(1);
    expect(String(g.f.vars.get('youLine'))).toContain('You');
  });

  it('shows the results with stars when you sink the 8 to win', () => {
    const g = tableGame(2);
    const m = g.st.match;
    for (let n = 1; n <= 15; n++) if (n !== 8) m.balls[n].sunk = true;
    m.groups = { p: 'solids', c: 'stripes' };
    m.brk = false; m.kitchen = false; m.inHand = false;
    m.world.place(m.balls[8], 0.25, 0.5);
    m.world.place(m.cue, 0.05, 0.1);
    const s = core.potShot(m, m.world, 8, 5, m.cue.x, m.cue.y);
    g.st.angle = s.angle;
    g.s.on('pointerDown', { x: 300, y: 780, world: [0.56, -1.2, 0] });
    g.s.on('pointerMove', { x: 200, y: 780, world: [0.56 - s.power * 0.78, -1.2, 0] });
    g.s.on('pointerUp', { x: 200, y: 780, world: [0.56 - s.power * 0.78, -1.2, 0] });
    for (let i = 0; i < 60 * 12 && !m.winner; i++) g.frame();
    expect(m.winner).toBe('p');
    g.f.advance(2); g.frame();
    expect(g.f.screens.has('Results')).toBe(true);
    expect(g.f.vars.get('won')).toBe(true);
    expect(g.f.vars.get('canNext')).toBe(true);
    const prog = JSON.parse(String(g.f.vars.get('progress')));
    expect(prog.s[1]).toBeGreaterThanOrEqual(2);
  });

  it('the title demo plays both sides by itself', () => {
    const g = tableGame(1, true);
    for (let i = 0; i < 60 * 20; i++) g.frame();
    expect(g.st.match.shots.p + g.st.match.shots.c).toBeGreaterThanOrEqual(2);
    expect(g.f.screens.has('Results')).toBe(false);
  });
});

describe('Pool Break project', () => {
  const p = poolBreakProject();
  it('is a valid 2D project with a menu, an opponent ladder and the table', () => {
    expect(projectProblems(p)).toEqual([]);
    expect(p.example).toBe('poolbreak');
    expect(p.mode).toBe('2d');
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Levels', 'Play']);
    for (const s of p.scripts) expect(compileScript(s).error, s.name).toBeUndefined();
  });
  it('has every object the play script looks for, in the menu and the play scene', () => {
    const found = [...POOL_PLAY_SOURCE.matchAll(/f\("([^"]+)"\)/g)].map((x) => x[1]);
    expect(found.length).toBeGreaterThan(8);
    for (const sc of p.scenes.filter((s) => s.name !== 'Levels')) {
      for (const n of found) expect(sc.objects.some((o) => o.name === n), `${sc.name}: ${n}`).toBe(true);
      for (let n = 1; n <= 15; n++) expect(sc.objects.filter((o) => o.name === `Ball ${n}`).length).toBe(1);
      expect(sc.objects.some((o) => o.name === 'Cue ball')).toBe(true);
    }
  });
});

describe('Pool Break in a game feed', () => {
  it('the preview is the title table: both sides play by themselves and touches do nothing', () => {
    const g = tableGame(1, true, 'preview');
    g.s.on('pointerDown', { x: 300, y: 780, world: [0.56, -1.2, 0] });
    expect(g.st.drag).toBeNull();
    for (let i = 0; i < 60 * 20; i++) g.frame();
    expect(g.st.match.shots.p + g.st.match.shots.c).toBeGreaterThanOrEqual(2);
    expect(g.f.screens.has('Results')).toBe(false);
    expect(g.f.vars.get('potted')).toBeUndefined();
  }, 60_000);

  it('a touch the feed took off the power handle never shoots', () => {
    const g = tableGame(1, false, 'play');
    const m = g.st.match;
    g.frame();
    g.s.on('pointerDown', { x: 300, y: 780, world: [0.56, -1.2, 0] });
    g.s.on('pointerMove', { x: 100, y: 780, world: [-0.3, -1.2, 0] });
    g.s.on('pointerUp', { x: 300, y: 700, world: [0.56, -0.9, 0], cancelled: true });
    for (let i = 0; i < 10; i++) g.frame();
    expect(m.shots.p).toBe(0);
    expect(m.phase).toBe('aim');
    // A real release still shoots.
    g.s.on('pointerDown', { x: 300, y: 780, world: [0.56, -1.2, 0] });
    g.s.on('pointerMove', { x: 100, y: 780, world: [-0.3, -1.2, 0] });
    g.s.on('pointerUp', { x: 100, y: 780, world: [-0.3, -1.2, 0] });
    for (let i = 0; i < 10; i++) g.frame();
    expect(m.shots.p).toBe(1);
  });

  it('in play the score is your balls down, the 8 on a win adds one, and the results screen ends the run', () => {
    const g = tableGame(1, false, 'play');
    const m = g.st.match;
    for (const n of [1, 2, 3]) m.balls[n].sunk = true;
    m.groups = { p: 'solids', c: 'stripes' };
    g.frame();
    expect(g.f.vars.get('potted')).toBe(3);
    for (let n = 1; n <= 15; n++) if (n !== 8) m.balls[n].sunk = true;
    m.brk = false; m.kitchen = false; m.inHand = false;
    m.world.place(m.balls[8], 0.25, 0.5);
    m.world.place(m.cue, 0.05, 0.1);
    const s = core.potShot(m, m.world, 8, 5, m.cue.x, m.cue.y);
    g.st.angle = s.angle;
    g.s.on('pointerDown', { x: 300, y: 780, world: [0.56, -1.2, 0] });
    g.s.on('pointerMove', { x: 200, y: 780, world: [0.56 - s.power * 0.78, -1.2, 0] });
    g.s.on('pointerUp', { x: 200, y: 780, world: [0.56 - s.power * 0.78, -1.2, 0] });
    for (let i = 0; i < 60 * 12 && !m.winner; i++) g.frame();
    expect(m.winner).toBe('p');
    g.f.advance(2); g.frame();
    expect(g.f.vars.get('potted')).toBe(8);
    expect(g.f.screens.has('Results')).toBe(true);
  }, 60_000);

  it('outside a feed the potted score is left alone', () => {
    const g = tableGame(1);
    g.st.match.groups = { p: 'solids', c: 'stripes' };
    g.st.match.balls[1].sunk = true;
    g.frame();
    expect(g.f.vars.get('potted')).toBeUndefined();
  });

  it('the gallery example carries its feed setup: one rack at the first table, the title demo as preview', () => {
    const p = EXAMPLES.find((e) => e.id === 'poolbreak')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play', set: { level: 1 } }, preview: { scene: 'Menu', autoplay: 'none' }, results: { screens: ['Results'] }, score: 'potted' });
    expect(p.settings.feed!.results!.next).toBeUndefined();
    expect(p.settings.feed!.verticalInput).toBe(true); // drag mode since 2026-12-22: the feed holds still while it plays
    expect(p.variables.some((v) => v.name === 'potted')).toBe(true);
    const menu = p.screens.find((s) => s.name === 'Menu screen')!;
    const hidden = menu.elements.filter((e) => e.showWhen);
    expect(hidden.map((e) => e.text)).toEqual(['Play', '★ {totalStars} / {maxStars}']);
    for (const e of hidden) expect(e.showWhen).toEqual({ name: 'feedMode', op: 'eq', value: '' });
  });
});
