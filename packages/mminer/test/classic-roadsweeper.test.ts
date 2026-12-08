/**
 * Road Sweeper, headless: the Road sweeper script on the fake game. A bot that waits for a gap in
 * the traffic and taps the most urgent mess cleans the road and scores; a player who never touches
 * the screen scores nothing and loses every life to skids; sweeping, combos, coins, squashes, skids,
 * the level ramp, Game B's third lane and the saved best behave.
 */
import { describe, expect, it } from 'vitest';
import { COLS, LANE_Y, HOME_Y, MESS, MODES, ROAD_SWEEPER_SOURCE, TUNE, roadSweeperProject } from '../src/examples/classic/roadsweeper';
import { EXAMPLES } from '../src/examples';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

function start(mode: 'A' | 'B' = 'A', seed = 7, vars: Record<string, number | string | boolean> = {}) {
  const f = fakeGame({ gameMode: mode, bestA: 0, bestB: 0, ...vars });
  const p = roadSweeperProject();
  const play = p.scenes.find((s) => s.name === 'Play')!;
  for (const o of play.objects) if (!f.named.has(o.name)) { const a = new FakeActor(o.name, o.position); a.visible = o.visible; f.named.set(o.name, a); }
  const s = runScript(ROAD_SWEEPER_SOURCE, 'Road sweeper', f, new FakeActor('Road'), { seed });
  s.start();
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  const tap = (col: number, row: number) => s.on('pointerDown', { x: 0, y: 0, world: [COLS[col], row === 0 ? HOME_Y : LANE_Y[row - 1], 0] });
  return { f, s, st: s.state, frame, tap };
}

interface Mess { col: number; lane: number; kind: keyof typeof MESS; left: number }

/**
 * A careful player: heads for the mess a car will reach first, steps into a lane only when the car
 * coming along it is far enough away for the rest of the trip, waits between lanes, steps back when a
 * car comes and walks home when the road is clean.
 */
function bot(g: ReturnType<typeof start>, mem: { goal?: Mess | null }) {
  const st = g.st, sw = st.sw;
  if (sw.flat > 0 || st.ready > 0 || st.freeze > 0) return;
  const arr = (c: number, l: number) => (l === 0 ? Infinity : st.core.arrival(c, l));
  if (sw.sweepT > 0) { if (arr(sw.col, sw.row) < 0.25) { g.tap(sw.col, sw.row - 1); mem.goal = null; } return; }
  if (sw.moveCd > 0) return;
  if (mem.goal && !st.mess.includes(mem.goal)) mem.goal = null;
  if (!mem.goal) {
    const list = (st.mess as Mess[]).map((m) => ({ m, t: arr(m.col, m.lane) })).filter((x) => x.t > 0.6).sort((a, b) => a.t - b.t);
    mem.goal = list.length ? list[0].m : null;
  }
  const goal = mem.goal;
  const hold = () => {
    if (sw.row === 0) return;
    if (arr(sw.col, sw.row) < TUNE.step * 2 + 0.15) {
      if (arr(sw.col, sw.row - 1) > 0.35) g.tap(sw.col, sw.row - 1);
      else if (sw.row < st.lanes && arr(sw.col, sw.row + 1) > 0.5) g.tap(sw.col, sw.row + 1);
    } else if (sw.target) g.tap(sw.col, sw.row);
  };
  if (!goal) { if (sw.row > 0) { if (arr(sw.col, sw.row - 1) > 0.4) g.tap(sw.col, sw.row - 1); else hold(); } return; }
  if (sw.col !== goal.col) {
    if (sw.row === 0) { if (!sw.target || sw.target[0] !== goal.col) g.tap(goal.col, 0); }
    else if (arr(sw.col, sw.row - 1) > 0.4) g.tap(sw.col, sw.row - 1); else hold();
    return;
  }
  if (sw.row === goal.lane) { if (!sw.target) g.tap(goal.col, goal.lane); return; }
  const next = sw.row + 1;
  const need = (goal.lane - next) * TUNE.step + MESS[goal.kind].sweeps * TUNE.sweep + (goal.lane - next + 1) * TUNE.step + 0.3;
  if (arr(goal.col, next) > need) g.tap(goal.col, next); else hold();
}

function botGame(mode: 'A' | 'B', seed: number, seconds = 100) {
  const g = start(mode, seed);
  const mem = {};
  for (let i = 0; i < 60 * seconds && !g.st.over; i++) { g.frame(); bot(g, mem); }
  return g;
}

describe('Road Sweeper', () => {
  it('is in the gallery under Classic handheld: a 2D game with a menu, a play scene, templates and a saved best', () => {
    const ex = EXAMPLES.find((e) => e.id === 'roadsweeper')!;
    expect(ex.section).toBe('classic');
    expect(ex.mode).toBe('2d');
    const p = roadSweeperProject();
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Play']);
    const play = p.scenes.find((s) => s.name === 'Play')!;
    for (const n of ['Car hatch R', 'Car van L', 'Car truck R', 'Mess litter', 'Mess oil', 'Mess coin']) expect(play.objects.some((o) => o.name === n && !o.visible), n).toBe(true);
    for (const n of ['Sweeper', 'Score 0 a', 'Score 4 g', 'Life 3', 'Miss 1']) expect(play.objects.some((o) => o.name === n), n).toBe(true);
    for (const v of ['bestA', 'bestB', 'gameMode']) expect(p.variables.find((x) => x.name === v)?.saved).toBe(true);
    expect(p.screens.map((s) => s.name)).toEqual(expect.arrayContaining(['Menu screen', 'Pause', 'Results', 'Road HUD']));
  });

  for (const [mode, seed] of [['A', 3], ['A', 11], ['B', 21], ['B', 2]] as const) {
    it(`a bot that waits for gaps cleans the road and scores (Game ${mode}, seed ${seed})`, () => {
      const g = botGame(mode, seed);
      expect(g.st.cleaned, `score ${g.st.score}`).toBeGreaterThan(18);
      expect(g.st.score).toBeGreaterThan(500);
      expect(g.st.level).toBeGreaterThanOrEqual(MODES[mode].level + 2);
      expect(g.f.texts.filter((t) => t === 'SQUASH!').length).toBeLessThan(2);
      expect(g.f.vars.get('score')).toBe(g.st.score);
    });
  }

  it('a player who never touches the screen scores nothing and loses every life to skids', () => {
    const g = start('A', 9);
    for (let i = 0; i < 60 * 240 && !g.st.over; i++) g.frame();
    expect(g.st.over).toBe(true);
    expect(g.st.score).toBe(0);
    expect(g.st.lives).toBe(0);
    for (let i = 0; i < 60 * 3; i++) g.frame();
    expect(g.f.screens.has('Results')).toBe(true);
    expect(g.f.vars.get('resultTitle')).toBe('GAME OVER');
    expect(g.f.vars.get('resultStars')).toBe('☆☆☆');
  });

  it('the sweeper walks along the kerb, steps out, sweeps (two sweeps for oil) and hops back', () => {
    const g = start('A', 4);
    for (let i = 0; i < 80; i++) g.frame();
    g.st.cars.length = 0; g.st.laneIn = [99, 99, 99];
    g.st.messIn = 99;
    g.st.core.addMess('oil', 4, 2);
    g.tap(4, 2);
    let steps = 0;
    for (let i = 0; i < 60 * 3 && g.st.mess.length; i++) { g.frame(); if (g.st.sw.row > 0) steps++; }
    expect(g.st.mess.length).toBe(0);
    expect(g.st.score).toBe(MESS.oil.points);
    for (let i = 0; i < 60; i++) g.frame();
    expect([g.st.sw.col, g.st.sw.row]).toEqual([4, 0]);
    // It took at least the two sweeps.
    expect(steps / 60).toBeGreaterThan(2 * TUNE.sweep);
    // Taps on the far lane are clamped to the lanes of Game A.
    g.tap(1, 3);
    expect(g.st.sw.target).toEqual([1, 2]);
  });

  it('quick cleans build a combo and a coin is a bonus', () => {
    const g = start('A', 6);
    for (let i = 0; i < 80; i++) g.frame();
    g.st.cars.length = 0; g.st.laneIn = [99, 99, 99]; g.st.messIn = 99;
    g.st.core.addMess('litter', 2, 1);
    g.st.core.addMess('banana', 3, 1);
    g.st.core.addMess('coin', 1, 1);
    g.tap(2, 1);
    for (let i = 0; i < 60 && g.st.mess.length === 3; i++) g.frame();
    g.tap(3, 1);
    for (let i = 0; i < 90 && g.st.mess.length === 2; i++) g.frame();
    g.tap(1, 1);
    for (let i = 0; i < 90 && g.st.mess.length === 1; i++) g.frame();
    expect(g.st.mess.length).toBe(0);
    expect(g.st.score).toBe(MESS.litter.points + MESS.banana.points * 2 + MESS.coin.points * 3);
    expect(g.f.texts).toContain('COMBO x3');
    expect(g.st.cleaned).toBe(2);
  });

  it('a car squashes a sweeper standing in its lane: a life, and he comes back to the kerb', () => {
    const g = start('A', 8);
    for (let i = 0; i < 80; i++) g.frame();
    g.st.cars.length = 0; g.st.laneIn = [99, 99, 99]; g.st.messIn = 99;
    g.tap(2, 1);
    for (let i = 0; i < 20; i++) g.frame();
    // Nothing to sweep there: he waits in the lane.
    expect(g.st.sw.row).toBe(1);
    expect(g.st.sw.target).toBe(null);
    g.st.laneIn[0] = 0;   // a car now, in lane 1
    for (let i = 0; i < 60 * 4 && g.st.lives === TUNE.lives; i++) g.frame();
    expect(g.st.lives).toBe(TUNE.lives - 1);
    expect(g.f.texts).toContain('SQUASH!');
    for (let i = 0; i < 60 * 2; i++) g.frame();
    expect([g.st.sw.col, g.st.sw.row]).toEqual([2, 0]);
  });

  it('a car over mess skids: a miss; three misses cost a life; misses clear at 300 points', () => {
    const g = start('A', 12);
    for (let i = 0; i < 80; i++) g.frame();
    g.st.messIn = 99;
    for (let k = 0; k < 3; k++) {
      g.st.core.addMess('litter', k, 1);
      for (let i = 0; i < 60 * 8 && g.st.mess.length; i++) g.frame();
      expect(g.st.mess.length).toBe(0);
    }
    expect(g.f.texts.filter((t) => t === 'SKID!').length).toBe(3);
    expect(g.st.lives).toBe(TUNE.lives - 1);
    expect(g.st.misses).toBe(0);
    g.st.misses = 2;
    g.st.score = 295;
    g.st.cars.length = 0; g.st.laneIn = [99, 99, 99];
    g.st.core.addMess('litter', 2, 1);
    g.tap(2, 1);
    for (let i = 0; i < 60 * 2; i++) g.frame();
    expect(g.st.score).toBeGreaterThanOrEqual(300);
    expect(g.st.misses).toBe(0);
  });

  it('new mess always leaves time before a car gets there', () => {
    const g = start('B', 14);
    const seen = new Set<unknown>();
    for (let i = 0; i < 60 * 60; i++) {
      g.frame();
      for (const m of g.st.mess as Mess[]) if (!seen.has(m)) {
        seen.add(m);
        expect(g.st.core.arrival(m.col, m.lane)).toBeGreaterThan(g.st.grace - 0.05);
      }
      g.st.lives = 3;
    }
    expect(seen.size).toBeGreaterThan(15);
  });

  it('Game B drives three lanes and starts faster; the best is kept per mode', () => {
    const a = start('A', 2), b = start('B', 2, { bestB: 120 });
    expect(a.st.lanes).toBe(2); expect(b.st.lanes).toBe(3);
    expect(b.st.speed).toBeGreaterThan(a.st.speed);
    expect(b.f.vars.get('best')).toBe(120);
    for (let i = 0; i < 60 * 30; i++) b.frame();
    expect((b.st.cars as Array<{ lane: number }>).some((c) => c.lane === 3) || b.st.mess.some((m: Mess) => m.lane === 3)).toBe(true);
    const g = botGame('B', 5, 60);
    for (let i = 0; i < 60 * 400 && !g.st.over; i++) g.frame();
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('bestB')).toBe(g.st.score);
    expect(g.f.vars.get('bestA')).toBe(0);
  });
});

describe('Road Sweeper in a game feed', () => {
  it('the preview card plays itself: the sweeper cleans the road with no touches and is never squashed, and touches are ignored', () => {
    for (const seed of [11, 8]) {
      const g = start('A', seed);
      g.f.feed.mode = 'preview';
      for (let i = 0; i < 60 * 40 && !g.st.over; i++) {
        g.frame();
        if (i % 40 === 0) {
          const t = g.st.sw.target;
          g.tap(4, 2);
          g.s.on('pointerMove', { x: 0, y: 0, world: [COLS[0], LANE_Y[1], 0] });
          expect(g.st.sw.target).toEqual(t);
        }
      }
      expect(g.st.cleaned).toBeGreaterThanOrEqual(5);
      expect(g.st.score).toBeGreaterThan(150);
      expect(g.f.texts).not.toContain('SQUASH!');
    }
  });

  it('in play, the last life ends the run on the Results screen (the feed takes it), with no saved best to beat', () => {
    const g = start('A', 5);
    g.f.feed.mode = 'play';
    for (let i = 0; i < 60 * 240 && !g.st.over; i++) g.frame();
    expect(g.st.over).toBe(true);
    for (let i = 0; i < 60 * 3; i++) g.frame();
    expect(g.f.screens.has('Results')).toBe(true);
    expect(g.f.texts).not.toContain('NEW BEST!');
  });

  it('the gallery example carries its feed setup: Play at once in Game A, its own demo, Results end the run, no BEST line', () => {
    const p = EXAMPLES.find((e) => e.id === 'roadsweeper')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play' }, preview: { scene: 'Play', autoplay: 'none' }, results: { screens: ['Results'] }, score: 'score' });
    expect(p.settings.feed!.palette).toHaveLength(6);
    const best = p.screens.find((s) => s.name === 'Road HUD')!.elements.find((e) => e.text === 'BEST {best}')!;
    expect(best.showWhen).toEqual({ name: 'feedMode', op: 'eq', value: '' });
  });
});
