/**
 * Heart Maze: every level parses, has a route from the start to the heart (keys before their
 * gates, one-way doors respected) and every gem can be reached; a bot that plans its timing around
 * doors, sparks and sliders clears each level by dragging through the real script at human speed;
 * standing still runs the clock out; a spark burns the tip, costs a heart and cuts the line back.
 */
import { describe, expect, it, vi } from 'vitest';
import { CUT_BACK, HEART_MAZE_SOURCE, INTRO, MAZE_LEVELS, MAZE_OY, MAZE_SPECS, buildMaze, heartMazeProject, mazeAscii, type Cell, type MazeLevel } from '../src/examples/heartmaze';
import { EXAMPLES } from '../src/examples';
import { compileScript } from '../src/runtime/scripts';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

// ---------- a static route ----------

const DIRS: Cell[] = [[1, 0], [-1, 0], [0, 1], [0, -1]];
function border(L: MazeLevel, c: number, r: number, dc: number, dr: number): string {
  if (dc === 1) return L.vb[r][c];
  if (dc === -1) return L.vb[r][c - 1];
  if (dr === 1) return L.hb[r][c];
  return L.hb[r - 1][c];
}
function crossable(L: MazeLevel, c: number, r: number, dc: number, dr: number, keys: Set<string>): boolean {
  const nc = c + dc, nr = r + dr;
  if (nc < 0 || nr < 0 || nc >= L.cols || nr >= L.rows) return false;
  const b = border(L, c, r, dc, dr);
  if (b === '#') return false;
  if (b === '>' && dc !== 1) return false;
  if (b === '<' && dc !== -1) return false;
  if (b === 'v' && dr !== 1) return false;
  if (b === '^' && dr !== -1) return false;
  if ('abc'.includes(b) && b !== ' ' && !keys.has(b)) return false;
  return true;
}

/**
 * Cheapest line from the start to `goal` (keys picked up on the way open their gates), or null.
 * Cells a slider runs through cost extra: it is a corridor you cross, not one you walk along.
 */
function route(L: MazeLevel, goal: Cell): Cell[] | null {
  const track = new Set<string>();
  for (const b of L.blocks) for (let i = 1; i < b.path.length; i++) {
    const [c0, r0] = b.path[i - 1], [c1, r1] = b.path[i];
    for (let k = 0; k <= Math.abs(c1 - c0) + Math.abs(r1 - r0); k++) track.add(`${c0 + Math.sign(c1 - c0) * k},${r0 + Math.sign(r1 - r0) * k}`);
  }
  const keyAt = new Map(L.keys.map((k) => [`${k.at[0]},${k.at[1]}`, k.key]));
  type S = { c: number; r: number; keys: string; prev: S | null; cost: number };
  const first: S = { c: L.start[0], r: L.start[1], keys: keyAt.get(`${L.start[0]},${L.start[1]}`) ?? '', prev: null, cost: 0 };
  const seen = new Set<string>();
  const queue = [first];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const s = queue.shift()!;
    const sid = `${s.c},${s.r},${s.keys}`;
    if (seen.has(sid)) continue;
    seen.add(sid);
    if (s.c === goal[0] && s.r === goal[1]) {
      const out: Cell[] = [];
      for (let x: S | null = s; x; x = x.prev) out.unshift([x.c, x.r]);
      return out;
    }
    for (const [dc, dr] of DIRS) {
      if (!crossable(L, s.c, s.r, dc, dr, new Set(s.keys))) continue;
      const nc = s.c + dc, nr = s.r + dr;
      const k = keyAt.get(`${nc},${nr}`);
      const keys = k && !s.keys.includes(k) ? [...s.keys, k].sort().join('') : s.keys;
      if (seen.has(`${nc},${nr},${keys}`)) continue;
      queue.push({ c: nc, r: nr, keys, prev: s, cost: s.cost + (track.has(`${nc},${nr}`) ? 10 : 1) });
    }
  }
  return null;
}

// ---------- timing the route around doors, sparks and sliders ----------

const TICK = 1 / 8;   // at most 8 cells a second: a quick but human drag

type Core = {
  hurtAt(c: number, r: number, t: number): string;
  doorOpenAt(c: number, r: number, dc: number, dr: number, t: number): boolean;
  sliderOn(c: number, r: number, t: number): boolean;
};

/** Earliest schedule (tick of each step) along the route that never lets a spark or slider touch the tip. */
function schedule(L: MazeLevel, path: Cell[], core: Core): number[] | null {
  const ticks = Math.floor((L.time - 0.5) / TICK);
  const safe = (c: number, r: number, t0: number, t1: number) => {
    for (let t = t0 - 0.06; t <= t1 + 0.06; t += 1 / 120) if (core.hurtAt(c, r, Math.max(0, t))) return false;
    return true;
  };
  // parent[k][i]: how we got to step i at tick k (-1 = waited, 1 = moved)
  let layer = new Map<number, number[]>([[0, []]]);
  for (let k = 0; k < ticks; k++) {
    const t = INTRO + 0.05 + k * TICK;
    const next = new Map<number, number[]>();
    for (const [i, moves] of layer) {
      // Wait here for one tick.
      if (safe(path[i][0], path[i][1], t, t + TICK) && !next.has(i)) next.set(i, moves);
      // Or take the next step now.
      if (i + 1 < path.length) {
        const [c, r] = path[i], [nc, nr] = path[i + 1];
        const dc = nc - c, dr = nr - r;
        if (core.doorOpenAt(c, r, dc, dr, t) && !core.sliderOn(nc, nr, t) && safe(nc, nr, t, t + TICK)) {
          if (i + 1 === path.length - 1) return [...moves, k];
          if (!next.has(i + 1)) next.set(i + 1, [...moves, k]);
        }
      }
    }
    layer = next;
  }
  return null;
}

/** Plays a level through the real script: press on the start, then drag cell by cell on the schedule. */
function play(levelNo: number, drive: 'bot' | 'idle' = 'bot') {
  const f = fakeGame({ level: levelNo, progress: '{}' });
  for (const n of ['Board', 'Board frame', 'Heart', 'Start pad', 'Pen']) f.named.set(n, new FakeActor(n));
  const me = new FakeActor('Maze');
  const s = runScript(HEART_MAZE_SOURCE, 'Heart maze', f, me, { level: 0 });
  s.start();
  const st = s.state;
  const L: MazeLevel = st.L;
  const at = (c: number, r: number) => ({ x: 0, y: 0, world: [c - (L.cols - 1) / 2, MAZE_OY + ((L.rows - 1) / 2 - r), 0] });
  const path = route(L, L.heart)!;
  const plan = drive === 'bot' ? schedule(L, path, st.core) : [];
  let step = 0, pressed = false;
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  for (let i = 0; i < 60 * (L.time + 4) && !st.over; i++) {
    frame();
    if (drive === 'idle' || st.t < INTRO) continue;
    const k = Math.floor((st.t - INTRO - 0.05) / TICK);
    if (!pressed) { s.on('pointerDown', at(...path[0])); pressed = true; }
    while (plan && step < plan.length && k >= plan[step] && !st.over) { s.on('pointerMove', at(...path[step + 1])); step++; }
  }
  return { f, st, L, path, plan };
}

describe('Heart Maze levels', () => {
  it('has twelve hand-made levels that grow and add one idea at a time', () => {
    expect(MAZE_LEVELS.length).toBeGreaterThanOrEqual(10);
    const size = MAZE_LEVELS.map((L) => L.cols * L.rows);
    expect(size[size.length - 1]).toBeGreaterThan(size[0] * 3);
    const firstWith = (has: (L: MazeLevel) => boolean) => MAZE_LEVELS.findIndex(has);
    const order = [
      firstWith((L) => /[<>v^]/.test(L.vb.join('') + L.hb.join(''))),
      firstWith((L) => L.sparks.length > 0),
      firstWith((L) => L.keys.length > 0),
      firstWith((L) => L.doors.length > 0),
      firstWith((L) => L.blocks.length > 0),
    ];
    for (const i of order) expect(i).toBeGreaterThan(0);
    expect(new Set(order).size).toBe(order.length);   // each mechanic arrives in its own level
    const last = MAZE_LEVELS[MAZE_LEVELS.length - 1];
    expect(last.sparks.length + last.blocks.length + last.doors.length + last.keys.length).toBeGreaterThanOrEqual(6);
  });

  it('rejects a feature that is not on a corridor', () => {
    expect(() => buildMaze({ ...MAZE_SPECS[0], gems: [[5, 5]] })).toThrow();
    expect(() => buildMaze({ ...MAZE_SPECS[0], paths: [[[0, 0], [1, 1]]] })).toThrow();
  });

  for (const L of MAZE_LEVELS) {
    it(`${L.name}: the heart and every gem can be reached`, () => {
      const r = route(L, L.heart);
      expect(r, mazeAscii(L).join('\n')).not.toBeNull();
      const cells = new Set(r!.map((c) => c.join(',')));
      expect(cells.size, 'the route never crosses itself').toBe(r!.length);
      for (const g of L.gems) expect(route(L, g), `gem ${g}`).not.toBeNull();
      // Par asks for a brisk but human pace (about 1.2 to 4 cells a second along the shortest route).
      expect(L.par).toBeGreaterThan(r!.length / 4);
      expect(L.par).toBeLessThan(L.time);
    });
  }
});

describe('Heart Maze script, headless', () => {
  for (let n = 1; n <= MAZE_LEVELS.length; n++) {
    it(`a timing bot clears level ${n} (${MAZE_LEVELS[n - 1].name}) without being hurt`, () => {
      const { f, st, plan } = play(n);
      expect(plan, 'no safe timing along the route').not.toBeNull();
      expect(st.over).toBe(true);
      expect(f.vars.get('won')).toBe(true);
      expect(st.lives).toBe(3);
      const progress = JSON.parse(String(f.vars.get('progress')));
      expect(progress.s[n - 1]).toBeGreaterThanOrEqual(1);
      f.advance(2);
      expect(f.screens.has('Results')).toBe(true);
      expect(f.vars.get('canNext')).toBe(n < MAZE_LEVELS.length);
    });
  }

  it('loses when the clock runs out', () => {
    const { f, st } = play(1, 'idle');
    expect(st.over).toBe(true);
    expect(f.vars.get('won')).toBe(false);
    expect(f.vars.get('resultTitle')).toBe('Out of time');
    expect(JSON.parse(String(f.vars.get('progress') ?? '{}')).s ?? []).toEqual([]);
  });

  it('a spark on the tip costs a heart and cuts the line back; three hits lose the level', () => {
    // Spark Alley: the spark runs up and down column 2. Stand the tip on its track until it has come by three times.
    const n = MAZE_LEVELS.findIndex((L) => L.sparks.length > 0) + 1;
    const g = fakeGame({ level: n, progress: '{}' });
    for (const nm of ['Board', 'Board frame', 'Heart', 'Start pad', 'Pen']) g.named.set(nm, new FakeActor(nm));
    const s = runScript(HEART_MAZE_SOURCE, 'Heart maze', g, new FakeActor('Maze'));
    s.start();
    const L: MazeLevel = s.state.L;
    const at = (c: number, r: number) => ({ x: 0, y: 0, world: [c - (L.cols - 1) / 2, MAZE_OY + ((L.rows - 1) / 2 - r), 0] });
    for (let i = 0; i < 60; i++) { g.advance(1 / 60); s.update(1 / 60); }
    s.on('pointerDown', at(0, 0));
    s.on('pointerMove', at(2, 0));
    expect(s.state.line.length).toBe(3);
    let hits = 0, lastLives = 3;
    for (let i = 0; i < 60 * 40 && !s.state.over; i++) {
      g.advance(1 / 60); s.update(1 / 60);
      if (s.state.lives < lastLives) {
        hits++; lastLives = s.state.lives;
        expect(s.state.line.length).toBe(Math.max(1, 3 - CUT_BACK));
        if (!s.state.over) { s.on('pointerDown', at(0, 0)); s.on('pointerMove', at(2, 0)); }
      }
    }
    expect(hits).toBe(3);
    expect(g.texts.some((t) => t.startsWith('Zap!'))).toBe(true);
    expect(g.vars.get('won')).toBe(false);
    expect(g.vars.get('resultTitle')).toBe('Heartbroken');
  });

  it('draws back along the line to rub it out, and never through walls, gates or against arrows', () => {
    const g = fakeGame({ level: 3, progress: '{}' });   // One Way Street
    for (const nm of ['Board', 'Board frame', 'Heart', 'Start pad', 'Pen']) g.named.set(nm, new FakeActor(nm));
    const s = runScript(HEART_MAZE_SOURCE, 'Heart maze', g, new FakeActor('Maze'));
    s.start();
    const L: MazeLevel = s.state.L;
    const at = (c: number, r: number) => ({ x: 0, y: 0, world: [c - (L.cols - 1) / 2, MAZE_OY + ((L.rows - 1) / 2 - r), 0] });
    for (let i = 0; i < 60; i++) { g.advance(1 / 60); s.update(1 / 60); }
    s.on('pointerDown', at(0, 0));
    s.on('pointerMove', at(0, 1));             // the arrow below the start points up: no way down
    expect(s.state.line).toEqual([[0, 0]]);
    s.on('pointerMove', at(4, 0));
    expect(s.state.line.length).toBe(5);
    s.on('pointerMove', at(2, 0));             // back along the line
    expect(s.state.line.length).toBe(3);
    s.on('pointerUp', at(2, 0));
    s.on('pointerDown', at(1, 0));             // press on the line: it shortens to there and carries on
    expect(s.state.line.length).toBe(2);
    expect(g.vars.get('lineLength')).toBe(1);
  });

  it('gems stay collected after the line is pulled back out of their pocket', () => {
    const g = fakeGame({ level: 2, progress: '{}' });   // Little Detour: a gem at the end of a pocket
    for (const nm of ['Board', 'Board frame', 'Heart', 'Start pad', 'Pen']) g.named.set(nm, new FakeActor(nm));
    const s = runScript(HEART_MAZE_SOURCE, 'Heart maze', g, new FakeActor('Maze'));
    s.start();
    const L: MazeLevel = s.state.L;
    const at = (c: number, r: number) => ({ x: 0, y: 0, world: [c - (L.cols - 1) / 2, MAZE_OY + ((L.rows - 1) / 2 - r), 0] });
    for (let i = 0; i < 60; i++) { g.advance(1 / 60); s.update(1 / 60); }
    const pocket = route(L, [4, 0])!;
    s.on('pointerDown', at(0, 0));
    for (const c of pocket.slice(1)) s.on('pointerMove', at(...c));
    expect(g.vars.get('gems')).toBe(1);
    for (const c of pocket.slice(0, -1).reverse()) s.on('pointerMove', at(...c));
    expect(s.state.line.length).toBe(1);
    expect(g.vars.get('gems')).toBe(1);
  });
});

describe('Heart Maze project', () => {
  const p = heartMazeProject();

  it('is a listed 2D game with a menu, a level select and the play scene, in the candy theme', () => {
    const ex = EXAMPLES.find((e) => e.id === 'heartmaze');
    expect(ex?.category).toEqual(['game']);
    expect(ex?.mode).toBe('2d');
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Levels', 'Play']);
    expect(p.settings.ui?.theme).toBe('candy');
    for (const s of p.scenes) expect(s.post?.enabled).toBe(true);
    expect(p.variables.find((v) => v.name === 'progress')?.saved).toBe(true);
    expect(p.variables.find((v) => v.name === 'level')?.saved).toBe(true);
  });

  it('has a tile for every level and the templates the script spawns', () => {
    const levels = p.scenes.find((s) => s.name === 'Levels')!;
    for (let i = 1; i <= MAZE_LEVELS.length; i++) {
      for (const part of ['', ' stars', ' info', ' lock']) expect(levels.objects.some((o) => o.name === `Level ${i}${part}`), `Level ${i}${part}`).toBe(true);
    }
    const play = p.scenes.find((s) => s.name === 'Play')!;
    const spawned = [...HEART_MAZE_SOURCE.matchAll(/game\.spawn\((?:[^"]*\? )?"([^"]+)"(?: : "([^"]+)")?/g)].flatMap((m) => [m[1], m[2]]).filter(Boolean);
    expect(spawned.length).toBeGreaterThan(8);
    for (const n of new Set(spawned)) {
      const o = play.objects.find((x) => x.name === n);
      expect(o, n).toBeDefined();
      expect(o!.visible, `${n} is a hidden template`).toBe(false);
    }
    for (const n of ['Board', 'Board frame', 'Heart', 'Start pad', 'Pen']) expect(play.objects.some((o) => o.name === n), n).toBe(true);
  });

  it('pauses, shows results and saves progress with screens and rules', () => {
    expect(p.screens.find((s) => s.name === 'Pause')?.pausesGame).toBe(true);
    const results = p.screens.find((s) => s.name === 'Results')!;
    expect(results.elements.some((e) => e.text?.includes('Next level'))).toBe(true);
    const play = p.scenes.find((s) => s.name === 'Play')!;
    expect(play.rules.some((r) => r.when[0].type === 'varChanged' && r.then[0].type === 'save')).toBe(true);
  });

  it('compiles its scripts', () => {
    for (const s of p.scripts) expect(compileScript(s).error, s.name).toBeUndefined();
  });
});

describe('Level picker (shared by the three level games)', () => {
  it('colours tiles from the saved progress, opens the next level and starts the one you tap', async () => {
    const { LEVEL_PICKER_SOURCE } = await import('../src/examples/arcadekit');
    const f = fakeGame({ level: 1, progress: JSON.stringify({ s: [3, 1], b: ['7.1 s', '20.0 s'], v: [7.1, 20] }) });
    for (let i = 1; i <= 4; i++) for (const part of ['', ' stars', ' info', ' lock', ' label']) f.named.set(`Level ${i}${part}`, new FakeActor(`Level ${i}${part}`));
    const s = runScript(LEVEL_PICKER_SOURCE, 'Level picker', f, new FakeActor('Level picker'), { count: 4, playScene: 'Play' });
    s.start();
    f.advance(1);
    expect(f.named.get('Level 1 stars')!.text).toBe('★★★');
    expect(f.named.get('Level 2 info')!.text).toBe('20.0 s');
    expect(f.named.get('Level 3 info')!.text).toBe('Play!');
    expect(f.named.get('Level 3 lock')!.visible).toBe(false);
    expect(f.named.get('Level 4 lock')!.visible).toBe(true);
    expect(f.vars.get('totalStars')).toBe(4);
    s.on('tapAnywhere', f.named.get('Level 4 label'));
    f.advance(1);
    expect(f.scene.go).toBeNull();
    s.on('tapAnywhere', f.named.get('Level 3 label'));
    f.advance(1);
    expect(f.vars.get('level')).toBe(3);
    expect(f.scene.go).toBe('Play');
  });
});

describe('Heart Maze in a game feed', () => {
  function bootIn(mode: 'play' | 'preview', level: number, vars: Record<string, number | string | boolean> = {}) {
    const f = fakeGame({ level, progress: '{}', totalStars: 0, ...vars });
    f.feed.mode = mode;
    for (const n of ['Board', 'Board frame', 'Heart', 'Start pad', 'Pen']) f.named.set(n, new FakeActor(n));
    const s = runScript(HEART_MAZE_SOURCE, 'Heart maze', f, new FakeActor('Maze'), { level: 0 });
    s.start();
    const tick = (sec: number) => { for (let i = 0; i < Math.round(sec * 60); i++) { f.advance(1 / 60); s.update(1 / 60); } };
    return { f, s, st: s.state, tick };
  }

  for (const level of [2, 3, 4]) it(`the preview card plays itself: it draws maze ${level} to the heart, gems and all, and ignores touches`, () => {
    // The preview picks one of mazes 2 to 4 at random: pick this one.
    const pickLevel = vi.spyOn(Math, 'random').mockReturnValue((level - 2) / 3 + 0.01);
    const b = bootIn('preview', 1);
    pickLevel.mockRestore();
    expect(b.st.levelNo).toBe(level);
    const L: MazeLevel = b.st.L;
    b.tick(INTRO + 0.1);
    b.s.on('pointerDown', { x: 0, y: 0, world: [-(L.cols - 1) / 2, MAZE_OY + (L.rows - 1) / 2, 0] });
    expect(b.st.drawing).toBe(false);
    for (let t = 0; t < 30 && !b.st.over; t++) b.tick(1);
    expect(b.f.vars.get('won')).toBe(true);
    expect(b.st.gems).toBe(b.st.gemTotal);
    b.tick(2);
    expect(b.f.screens.has('Results')).toBe(true);
  });

  it('in a run the stars add up level after level (the score); every level but the last goes on', () => {
    const b = bootIn('play', 1, { totalStars: 5 });
    const L: MazeLevel = b.st.L;
    const at = (c: number, r: number) => ({ x: 0, y: 0, world: [c - (L.cols - 1) / 2, MAZE_OY + ((L.rows - 1) / 2 - r), 0] });
    b.tick(INTRO + 0.1);
    const path = route(L, L.heart)!;
    b.s.on('pointerDown', at(...path[0]));
    for (const c of path.slice(1)) b.s.on('pointerMove', at(...c));
    expect(b.f.vars.get('won')).toBe(true);
    expect(b.f.vars.get('totalStars')).toBeGreaterThan(5);
    expect(b.f.vars.get('canNext')).toBe(true);
  });

  it('the gallery example carries its feed setup: level 1 at once, its own demo, the levels chain, handle mode for the drawing', () => {
    const p = EXAMPLES.find((e) => e.id === 'heartmaze')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play', set: { level: 1 } }, preview: { scene: 'Play', autoplay: 'none' }, results: { screens: ['Results'], next: 'canNext', level: 'level' }, score: 'totalStars', verticalInput: true });
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
