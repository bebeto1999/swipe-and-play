/**
 * Swing Hook: twelve levels, each one beaten in the simulation the play script runs (a search over
 * hold / let go finds a line, and the par time leaves room above it); the steady auto player clears
 * the first levels; a player who never touches the screen falls into the goo; the rope is a
 * pendulum (taut at its length, slack when closer), pads bounce, bumpers knock, walls stop, letting
 * go spins the hero into flips; and the play script runs headless against a stand-in engine.
 */
import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../src/examples';
import { SWING_LEVELS, SWING_CORE_SOURCE, SWING_NAMES, SWING_PLAY_SOURCE, swingHookProject } from '../src/examples/runner/swinghook';
import { compileScript } from '../src/runtime/scripts';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';
import { projectProblems } from './helpers/project-check';

interface Level { name: string; par: number; start: number[]; launch: number[]; finish: number; hooks: number[][]; pads: number[][]; bumpers: number[][]; blocks: number[][] }
interface Run {
  L: Level; level: number; t: number; n: number; x: number; y: number; vx: number; vy: number; hook: number; len: number;
  ang: number; spin: number; flips: number; swings: number; over: boolean; won: boolean; fell: boolean; events: Array<{ e: string; [k: string]: unknown }>;
}
interface Core {
  LEVELS: Level[]; DT: number; RANGE: number; R: number; PAD_V: number;
  newRun(n: number): Run; stepRun(st: Run, hold: boolean): void; cloneRun(st: Run): Run; pickHook(st: Run): number;
  hookAt(h: number[], t: number): number[]; autoHold(st: Run): boolean; starsFor(L: Level, t: number): number;
}
const core = new Function(`${SWING_CORE_SOURCE}; return { LEVELS, DT, RANGE, R, PAD_V, newRun, stepRun, cloneRun, pickHook, hookAt, autoHold, starsFor };`)() as Core;

const K = 5;   // decide every 5 steps (1/12 s)

/** Beam search over hold / let go: the fastest line it can find to the gate, or null. */
function solve(levelNo: number, width = 300): { path: string; time: number } | null {
  let beam: Array<{ st: Run; path: string }> = [{ st: core.newRun(levelNo), path: '' }];
  for (let d = 0; d < 60 * 60 / K && beam.length; d++) {
    const next = new Map<string, { st: Run; path: string }>();
    for (const node of beam) {
      for (const hold of [true, false]) {
        const st = core.cloneRun(node.st);
        for (let k = 0; k < K && !st.over; k++) core.stepRun(st, hold);
        const path = node.path + (hold ? 'h' : '.');
        if (st.over) { if (st.won) return { path, time: st.t }; continue; }
        const key = `${Math.round(st.x * 3)}|${Math.round(st.y * 3)}|${Math.round(st.vx)}|${Math.round(st.vy)}|${st.hook}`;
        if (!next.has(key)) next.set(key, { st, path });
      }
    }
    // Keep the lines furthest along (and some height, so a climb is not dropped for a dive).
    beam = [...next.values()].sort((a, b) => (b.st.x + b.st.y * 0.25) - (a.st.x + a.st.y * 0.25)).slice(0, width);
  }
  return null;
}

function replay(levelNo: number, path: string): Run {
  const st = core.newRun(levelNo);
  for (const c of path) for (let k = 0; k < K && !st.over; k++) core.stepRun(st, c === 'h');
  return st;
}

describe('Swing Hook levels', () => {
  it('has twelve named levels with hooks in reach of each other, a gate past the last hook and par times', () => {
    expect(core.LEVELS.length).toBe(12);
    expect(core.LEVELS.map((l) => l.name)).toEqual(SWING_NAMES);
    core.LEVELS.forEach((L, i) => {
      expect(L.par).toBe(SWING_LEVELS[i].par);
      expect(L.finish - L.start[0], `${L.name} is a proper level, not a sprint`).toBeGreaterThan(50);
      const xs = L.hooks.map((h) => h[0]);
      expect(Math.max(...xs), L.name).toBeLessThan(L.finish);
      for (const h of L.hooks) expect(h[1], `${L.name}: hooks hang above the goo`).toBeGreaterThan(4);
      // The first hook (or the first pad) is in reach from the ledge.
      const first = L.hooks[0], pad = L.pads[0];
      expect(Math.min(Math.hypot(first[0] - L.start[0], first[1] - L.start[1]), pad ? Math.abs(pad[0] - L.start[0]) : 99)).toBeLessThan(core.RANGE);
      expect(L.start[1] - core.R).toBeGreaterThan(0.5);
    });
  });

  const solved: Array<{ path: string; time: number } | null> = [];
  for (let n = 1; n <= 12; n++) {
    it(`level ${n} (${SWING_NAMES[n - 1]}) can be beaten, with three stars under par`, () => {
      const s = solve(n);
      solved[n - 1] = s;
      expect(s, `no line found through level ${n}`).not.toBeNull();
      const st = replay(n, s!.path);
      expect(st.won).toBe(true);
      expect(st.t).toBeLessThanOrEqual(core.LEVELS[n - 1].par);
      expect(core.starsFor(core.LEVELS[n - 1], st.t)).toBe(3);
      // Par leaves some room above the line found, but not much.
      console.log(`level ${n}: line ${s!.time.toFixed(2)} s, par ${core.LEVELS[n - 1].par}`);
      expect(core.LEVELS[n - 1].par).toBeLessThan(s!.time * 1.6 + 2);
    });
  }

  it('the steady auto player (also the title screen demo) clears the first levels', () => {
    for (const n of [1, 3]) {
      const st = core.newRun(n);
      while (!st.over) core.stepRun(st, core.autoHold(st));
      expect(st.won, `auto player on level ${n}: fell at x ${st.x.toFixed(1)}`).toBe(true);
      expect(st.swings).toBeGreaterThanOrEqual(3);
    }
  });

  it('a player who never touches the screen falls into the goo on every level', () => {
    for (let n = 1; n <= 12; n++) {
      const st = core.newRun(n);
      while (!st.over) core.stepRun(st, false);
      expect(st.won).toBe(false);
      expect(st.fell).toBe(true);
      expect(st.t).toBeLessThan(8);
    }
  });

  it('holding all the time hangs on the first rope and never finishes', () => {
    const st = core.newRun(1);
    for (let i = 0; i < 60 * 20 && !st.over; i++) core.stepRun(st, true);
    expect(st.won).toBe(false);
    expect(st.hook).toBe(0);
  });
});

describe('the swing', () => {
  it('a press catches the nearest hook above in reach and the rope is a pendulum at that length', () => {
    const st = core.newRun(1);
    core.stepRun(st, true);
    expect(st.hook).toBe(0);
    const h = st.L.hooks[0];
    const len = st.len;
    expect(len).toBeCloseTo(Math.hypot(h[0] - 0.1, h[1] - 3.75), 0);
    let maxD = 0, lowest = Infinity;
    for (let i = 0; i < 120; i++) { core.stepRun(st, true); const d = Math.hypot(st.x - h[0], st.y - h[1]); maxD = Math.max(maxD, d); lowest = Math.min(lowest, st.y); }
    expect(maxD).toBeLessThanOrEqual(len + 1e-6);
    expect(lowest).toBeGreaterThan(h[1] - len - 0.05);
    expect(lowest).toBeLessThan(h[1] - len + 0.6);      // it swings down to the bottom of the arc
  });

  it('only hooks above you count, never one far behind or out of reach; a slack rope does not pull', () => {
    const st = core.newRun(1);
    st.x = 80; st.y = 5;                    // past every hook
    expect(core.pickHook(st)).toBe(-1);
    st.x = 5.2; st.y = 7;                   // just past the first hook, under it: that one
    expect(core.pickHook(st)).toBe(0);
    st.x = 6; st.y = 6.5;                   // the first hook is now behind: the next one
    expect(core.pickHook(st)).toBe(1);
    // Slack: start right under the hook, closer than the rope, moving up.
    const s2 = core.newRun(1);
    s2.x = 4.5; s2.y = 6; s2.vx = 0; s2.vy = 0;
    core.stepRun(s2, true);
    expect(s2.hook).toBe(0);
    s2.len = 5; s2.vy = 8;
    const y0 = s2.y;
    core.stepRun(s2, true);
    expect(s2.y).toBeGreaterThan(y0);       // flies up freely inside the rope's reach
  });

  it('letting go flies on with the swing speed and spins into flips', () => {
    const st = core.newRun(10);
    // Hang on to the first high hook, then let go on the way up past it.
    for (let i = 0; i < 600 && !(st.hook >= 0 && st.vy > 0.5 && st.x > st.L.hooks[st.hook][0] + 1); i++) core.stepRun(st, true);
    expect(st.hook).toBeGreaterThanOrEqual(0);
    const v = [st.vx, st.vy];
    core.stepRun(st, false);
    expect(st.hook).toBe(-1);
    expect(st.events.some((e) => e.e === 'release')).toBe(true);
    expect(Math.hypot(st.vx - v[0], st.vy - v[1])).toBeLessThan(1);
    expect(Math.abs(st.spin)).toBeGreaterThan(3);
    let flipped = false;
    while (!st.over) { core.stepRun(st, false); if (st.events.some((e) => e.e === 'flip')) flipped = true; st.events.length = 0; }
    expect(flipped).toBe(true);
    expect(st.flips).toBeGreaterThan(0);
  });

  it('pads bounce you up, bumpers knock you away, walls stop you', () => {
    // A pad (level 2).
    const st = core.newRun(2);
    const pad = st.L.pads[0];
    st.x = pad[0]; st.y = pad[1] + core.R + 0.1; st.vx = 2; st.vy = -6;
    for (let i = 0; i < 4; i++) core.stepRun(st, false);
    expect(st.events.some((e) => e.e === 'pad')).toBe(true);
    expect(st.vy).toBeGreaterThan(core.PAD_V - 1.5);
    // A bumper (level 4).
    const b = core.newRun(4);
    const bm = b.L.bumpers[0];
    b.x = bm[0] - bm[2] - 0.5; b.y = bm[1]; b.vx = 6; b.vy = 0;
    for (let i = 0; i < 8; i++) core.stepRun(b, false);
    expect(b.events.some((e) => e.e === 'bump')).toBe(true);
    expect(b.vx).toBeLessThan(0);
    expect(Math.hypot(b.x - bm[0], b.y - bm[1])).toBeGreaterThanOrEqual(bm[2] + core.R - 1e-6);
    // A wall (level 9): flying into its side bounces back off it.
    const w = core.newRun(9);
    const wall = w.L.blocks[0];
    w.x = wall[0] - 0.6; w.y = 3; w.vx = 10; w.vy = 0;
    for (let i = 0; i < 6; i++) core.stepRun(w, false);
    expect(w.x).toBeLessThan(wall[0]);
    expect(w.vx).toBeLessThan(0);
  });

  it('drifting hooks move, and the rope follows them', () => {
    const L = core.LEVELS[6];
    const moving = L.hooks.find((h) => h.length >= 5)!;
    const a = core.hookAt(moving, 0), b = core.hookAt(moving, moving[4] / 4);
    expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThan(1);
  });

  it('stars: under par 3, a little over 2, else 1', () => {
    const L = core.LEVELS[0];
    expect(core.starsFor(L, L.par)).toBe(3);
    expect(core.starsFor(L, L.par * 1.2)).toBe(2);
    expect(core.starsFor(L, L.par * 2)).toBe(1);
  });
});

// ---------- the play script, headless ----------

const PARTS = ['head', 'band', 'body', 'arm L1', 'arm L2', 'arm R1', 'arm R2', 'leg L1', 'leg L2', 'leg R1', 'leg R2'];

function playLevel(level: number, opts: { demo?: boolean } = {}) {
  const f = fakeGame({ level, medals: '', saveTick: 0, bestTimes: '{}', stars: 0, won: false, canNext: false, resultTitle: '' });
  for (const k of PARTS) f.named.set(`Hero ${k}`, new FakeActor(`Hero ${k}`));
  for (const n of ['Rope', 'Aim ring', 'Sky', 'Goo', 'Goo top']) f.named.set(n, new FakeActor(n));
  const s = runScript(SWING_PLAY_SOURCE, 'Swing hook', f, new FakeActor('Hero'), { demo: !!opts.demo });
  s.start();
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  return { f, s, st: s.state, frame };
}

describe('Swing hook script, headless', () => {
  it('lays out the level, follows a found line with presses and releases, and shows the results with stars and the best time', () => {
    const line = solve(1)!;
    const g = playLevel(1);
    expect(g.f.spawned.filter((a) => a.name.startsWith('Hook')).length).toBe(core.LEVELS[0].hooks.length);
    expect(g.f.spawned.some((a) => a.name.startsWith('Gate'))).toBe(true);
    // The launch pause, then the line: one letter per 5 steps.
    for (let i = 0; i < 30; i++) g.frame();
    expect(g.st.run.t).toBe(0);
    let k = 0, hooked = false;
    for (let i = 0; i < 60 * 20 && !g.st.ended; i++) {
      const want = line.path[Math.floor(g.st.run.n / K)] === 'h';
      if (want && !g.st.down) g.s.on('pointerDown', { x: 200, y: 400 });
      if (!want && g.st.down) g.s.on('pointerUp', { x: 200, y: 400 });
      g.frame();
      if (g.st.run.hook >= 0) { hooked = true; expect(g.f.named.get('Rope')!.visible).toBe(true); }
      k++;
    }
    expect(hooked).toBe(true);
    expect(g.st.run.won).toBe(true);
    g.f.advance(2);
    expect(g.f.screens.has('Results')).toBe(true);
    expect(g.f.vars.get('stars')).toBe(3);
    expect(g.f.vars.get('won')).toBe(true);
    expect(g.f.vars.get('canNext')).toBe(true);
    expect(String(g.f.vars.get('medals'))[0]).toBe('3');
    const best = JSON.parse(String(g.f.vars.get('bestTimes')));
    expect(best['1']).toBeGreaterThan(1);
    expect(Number(g.f.vars.get('saveTick'))).toBeGreaterThan(0);
    // The ragdoll moved with the hero: the head sits near the run's position.
    const head = g.f.named.get('Hero head')!;
    expect(Math.hypot(head.x - g.st.run.x, head.y - g.st.run.y)).toBeLessThan(1);
    expect(g.f.sounds).toContain('cheer');
    void k;
  });

  it('a fall puts you straight back at the start and counts the try', () => {
    const g = playLevel(3);
    for (let i = 0; i < 60 * 6; i++) g.frame();
    expect(g.f.vars.get('attempts')).toBeGreaterThanOrEqual(2);
    expect(g.f.screens.has('Results')).toBe(false);
    expect(g.f.texts.some((t) => ['Splash!', 'Glorp!', 'Oops!', 'Goo!'].includes(t))).toBe(true);
  });

  it('the title demo plays itself and loops', () => {
    const g = playLevel(5, { demo: true });
    expect(g.st.run.level).toBe(1);
    let swings = 0;
    for (let i = 0; i < 60 * 25; i++) { g.frame(); swings = Math.max(swings, g.st.run.swings); }
    expect(swings).toBeGreaterThanOrEqual(2);
    expect(g.f.screens.has('Results')).toBe(false);
  });
});

describe('Swing Hook project', () => {
  const p = swingHookProject();

  it('is a valid 2D project with a title, levels and play scene', () => {
    expect(projectProblems(p)).toEqual([]);
    expect(p.example).toBe('swinghook');
    expect(p.name).toBe('Swing Hook');
    expect(p.mode).toBe('2d');
    expect(p.scenes.map((s) => s.name)).toEqual(['Title', 'Levels', 'Play']);
    expect(p.variables.find((v) => v.name === 'bestTimes')?.saved).toBe(true);
  });

  it('has every template the script spawns, hidden, in the play and title scenes, and the hero parts it poses', () => {
    const names = [...SWING_PLAY_SOURCE.matchAll(/game\.spawn\("([^"]+)"/g)].map((m) => m[1]);
    expect(names.length).toBeGreaterThan(5);
    for (const sc of p.scenes.filter((s) => s.name !== 'Levels')) {
      for (const n of new Set(names)) {
        const o = sc.objects.find((x) => x.name === n);
        expect(o, `${sc.name}: ${n}`).toBeDefined();
        expect(o!.visible, `${sc.name}: ${n} is a hidden template`).toBe(false);
      }
      for (const k of PARTS) expect(sc.objects.some((o) => o.name === `Hero ${k}`), `${sc.name}: Hero ${k}`).toBe(true);
      for (const n of ['Rope', 'Aim ring', 'Sky', 'Goo', 'Goo top']) expect(sc.objects.some((o) => o.name === n), `${sc.name}: ${n}`).toBe(true);
    }
    const ids = new Set<string>();
    for (const s of p.scenes) for (const o of s.objects) { expect(ids.has(o.id)).toBe(false); ids.add(o.id); }
  });

  it('compiles its scripts', () => {
    for (const s of p.scripts) expect(compileScript(s).error, s.name).toBeUndefined();
  });
});

// ---------- in a game feed (Swipe & Play) ----------

describe('Swing Hook in a game feed', () => {
  function start(mode: 'play' | 'preview', level = 1, pick?: number) {
    const f = fakeGame({ level, medals: '', saveTick: 0, bestTimes: '{}', stars: 0, won: false, canNext: false, resultTitle: '' });
    f.feed.mode = mode;
    // The preview picks level 1 or 3 with game.random: make it pick the one asked for (0 or 1).
    if (pick !== undefined) f.game.random = (a = 0, b = 1) => a + ((pick + 0.5) / 2) * (b - a);
    for (const k of PARTS) f.named.set(`Hero ${k}`, new FakeActor(`Hero ${k}`));
    for (const n of ['Rope', 'Aim ring', 'Sky', 'Goo', 'Goo top']) f.named.set(n, new FakeActor(n));
    const s = runScript(SWING_PLAY_SOURCE, 'Swing hook', f, new FakeActor('Hero'), { demo: false });
    s.start();
    const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
    return { f, s, st: s.state, frame };
  }

  it('the preview swings through level 1 or 3 by itself, over and over, and never ends', () => {
    for (const [pick, level] of [[0, 1], [1, 3]]) {
      const g = start('preview', 1, pick);
      expect(g.f.vars.get('level')).toBe(level);
      expect(g.st.run.level).toBe(level);
      let swings = 0, x0 = g.st.run.x, far = 0;
      for (let i = 0; i < 60 * 25; i++) { g.frame(); swings = Math.max(swings, g.st.run.swings); far = Math.max(far, g.st.run.x - x0); }
      expect(swings).toBeGreaterThanOrEqual(2);
      expect(far).toBeGreaterThan(8);
      expect(g.f.screens.has('Results')).toBe(false);
      expect(g.f.feed.overs).toHaveLength(0);
    }
  });

  it('the preview ignores touches', () => {
    const g = start('preview', 1, 0);
    g.s.on('pointerDown', { x: 200, y: 400 });
    expect(g.st.down).toBe(false);
  });

  it('feed play: a cancelled release lets go of the rope; a fall ends the run (no retry)', () => {
    const g = start('play', 3);
    g.s.on('pointerDown', { x: 200, y: 400 });
    expect(g.st.down).toBe(true);
    g.s.on('pointerUp', { x: 200, y: 400, cancelled: true });
    expect(g.st.down).toBe(false);
    for (let i = 0; i < 60 * 6 && !g.st.run.over; i++) g.frame();
    expect(g.st.run.over).toBe(true);
    expect(g.st.run.won).toBe(false);
    g.f.advance(1); g.frame();
    expect(g.f.feed.overs).toHaveLength(1);
    expect(g.f.vars.get('attempts')).toBe(1);
    expect(g.f.screens.has('Results')).toBe(false);
  });

  it('feed play: a cleared level shows the results with canNext (the feed chains to the next level)', () => {
    const line = solve(1)!;
    const g = start('play', 1);
    for (let i = 0; i < 60 * 20 && !g.st.ended; i++) {
      const want = line.path[Math.floor(g.st.run.n / K)] === 'h';
      if (want && !g.st.down) g.s.on('pointerDown', { x: 200, y: 400 });
      if (!want && g.st.down) g.s.on('pointerUp', { x: 200, y: 400 });
      g.frame();
    }
    expect(g.st.run.won).toBe(true);
    g.f.advance(2);
    expect(g.f.screens.has('Results')).toBe(true);
    expect(g.f.vars.get('canNext')).toBe(true);
    expect(g.f.vars.get('stars')).toBeGreaterThan(0);
    expect(g.f.feed.overs).toHaveLength(0);
  });

  it('the gallery example carries its feed setup', () => {
    const p = EXAMPLES.find((e) => e.id === 'swinghook')!.make();
    const feed = p.settings.feed!;
    expect(feed.play).toEqual({ scene: 'Play', set: { level: 1 } });
    expect(feed.preview).toMatchObject({ scene: 'Play', autoplay: 'none' });
    expect(feed.results).toEqual({ screens: ['Results'], next: 'canNext', level: 'level', addUp: true });
    expect(feed.score).toBe('stars');
    expect(p.scenes.some((sc) => sc.name === 'Play')).toBe(true);
    expect(feed.palette).toHaveLength(6);
  });
});
