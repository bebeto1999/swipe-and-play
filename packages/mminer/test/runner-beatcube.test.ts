/**
 * Beat Cube: six well-formed levels on the beat grid; in the same simulation the play script runs,
 * a search finds taps that clear every level with all three coins while a player who never taps
 * crashes in the first fifth; jumping turns the cube a quarter turn, holding jumps again on every
 * landing, pads launch, rings give an air jump, portals flip gravity, block tops carry and block
 * sides kill, practice checkpoints bring you back; and the play script runs a level headless
 * against a stand-in engine with the music playing and the results saved.
 */
import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../src/examples';
import { BEAT_CORE, BEAT_DEMO_TAPS, BEAT_PLAY_SOURCE, CELLS_PER_BEAT, LEVELS, ROWS, TITLE_HOP_SOURCE, beatCubeProject } from '../src/examples/runner/beatcube';
import { compileScript } from '../src/runtime/scripts';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';
import { projectProblems } from './helpers/project-check';

interface Cube { x: number; y: number; vy: number; g: number; grounded: boolean; rot: number }
interface Run {
  L: { name: string; bpm: number; map: string[] }; level: number; practice: boolean; speed: number; t: number; frame: number; cube: Cube; pressBuf: number;
  over: boolean; won: boolean; dead: boolean; deaths: number; coins: number; pct: number; cp: { x: number } | null;
  lv: { W: number; coins: Array<{ x: number; got: boolean }>; orbs: Array<{ x: number; y: number; used: boolean }>; spikes: unknown[]; pads: unknown[]; portals: unknown[] };
  events: Array<{ e: string; [k: string]: unknown }>;
}
interface Core {
  LEVELS: Array<{ name: string; bpm: number; map: string[] }>; DT: number;
  newRun(n: number, practice?: boolean): Run; stepRun(st: Run, input: { down?: boolean; press?: boolean }): void; cloneRun(st: Run): Run;
  starsFor(won: boolean, practice: boolean, coins: number, total: number): number;
}
const core = new Function(`${BEAT_CORE}; return { LEVELS, DT, newRun, stepRun, cloneRun, starsFor };`)() as Core;

/** A test level made of rows (top row first, padded to seven rows); returns its number. */
function testLevel(rows: string[], bpm = 120): number {
  const full = [...Array(ROWS - rows.length).fill(''), ...rows];
  const W = Math.max(...full.map((r) => r.length));
  core.LEVELS.push({ name: 'test', bpm, map: full.map((r) => r.padEnd(W, '.')) });
  return core.LEVELS.length;
}

// ---------- a search for taps that clear a level ----------

function orbNear(st: Run) { return !st.cube.grounded && st.lv.orbs.some((o) => !o.used && Math.hypot(o.x - st.cube.x, o.y - st.cube.y) < 0.95); }
function key(st: Run) {
  return `${st.frame}|${Math.round(st.cube.y * 50)}|${Math.round(st.cube.vy * 10)}|${st.cube.g}|${st.coins}|${Math.round(st.pressBuf * 60)}|${st.lv.orbs.map((o) => (o.used ? 1 : 0)).join('')}`;
}

/** Depth-first: run on without tapping, and at every moment a tap could matter keep "tap now" to try if that fails. Returns the frames to tap at. */
function solve(levelNo: number, allCoins: boolean): number[] | null {
  const stack: Array<{ st: Run; taps: number[] }> = [{ st: core.newRun(levelNo, false), taps: [] }];
  const seen = new Set<string>();
  let work = 0;
  while (stack.length) {
    const { st, taps } = stack.pop()!;
    let ok = true;
    while (!st.over) {
      if (st.cube.grounded || orbNear(st)) {
        const k = key(st);
        if (seen.has(k)) { ok = false; break; }
        seen.add(k);
        const alt = core.cloneRun(st);
        core.stepRun(alt, { press: true });
        stack.push({ st: alt, taps: [...taps, alt.frame] });
      }
      core.stepRun(st, {});
      st.events.length = 0;
      if (++work > 3e6) throw new Error('search too long');
      // Going for every coin: a coin left behind is a dead end.
      if (allCoins && st.lv.coins.some((c) => !c.got && c.x < st.cube.x - 1.2)) { ok = false; break; }
    }
    if (ok && st.won && (!allCoins || st.coins === st.lv.coins.length)) return taps;
  }
  return null;
}

function replay(levelNo: number, taps: number[], practice = false) {
  const st = core.newRun(levelNo, practice);
  const set = new Set(taps);
  const events: Array<{ e: string }> = [];
  while (!st.over) { core.stepRun(st, { press: set.has(st.frame + 1) }); events.push(...st.events); st.events.length = 0; }
  return { st, events };
}

describe('Beat Cube levels', () => {
  it('has six levels getting faster and longer, each with three coins', () => {
    expect(LEVELS.length).toBeGreaterThanOrEqual(6);
    for (let i = 1; i < LEVELS.length; i++) expect(LEVELS[i].bpm).toBeGreaterThan(LEVELS[i - 1].bpm);
    for (const L of LEVELS) {
      expect(L.map.length).toBe(ROWS);
      expect(new Set(L.map.map((r) => r.length)).size, L.name).toBe(1);
      expect(L.map[0].length % CELLS_PER_BEAT).toBe(0);
      expect(L.map.join('').split('c').length - 1, `${L.name} coins`).toBe(3);
      expect(L.map.join('')).toMatch(/^[.#^vJjOUDc]+$/);
      expect(L.song.lead.length % 8).toBe(0);
    }
    // Level 1 is gentle: no portals, no rings.
    expect(LEVELS[0].map.join('')).not.toMatch(/[UDO]/);
    expect(LEVELS.some((L) => /U/.test(L.map.join('')))).toBe(true);
    expect(LEVELS.some((L) => /O/.test(L.map.join('')))).toBe(true);
  });

  it('puts every obstacle on the beat grid (a beat or a half beat) and every spike on something solid', () => {
    for (const L of LEVELS) {
      const at = (c: number, r: number) => (L.map[ROWS - 1 - r] ?? '')[c] ?? '.';
      const W = L.map[0].length;
      for (let r = 0; r < ROWS; r++) for (let c = 0; c < W; c++) {
        const ch = at(c, r);
        if (ch === '.' || ch === 'c') continue;
        // The first cell of a run of the same thing starts on a beat or a half beat.
        if (at(c - 1, r) !== ch) expect(c % 2, `${L.name}: "${ch}" at column ${c}, row ${r}`).toBe(0);
        if (ch === '^' || ch === 'J') expect(r === 0 || at(c, r - 1) === '#', `${L.name}: ${ch} at ${c},${r} stands on nothing`).toBe(true);
        if (ch === 'v' || ch === 'j') expect(r === ROWS - 1 || at(c, r + 1) === '#', `${L.name}: ${ch} at ${c},${r} hangs from nothing`).toBe(true);
      }
      // A clear run-in before the first obstacle and after the last.
      for (let r = 0; r < ROWS; r++) { expect(L.map[r].slice(0, 8)).toBe('........'); expect(L.map[r].slice(-8)).toBe('........'); }
    }
  });

  for (let n = 1; n <= LEVELS.length; n++) {
    it(`level ${n} (${LEVELS[n - 1].name}) can be cleared with all three coins, and doing nothing crashes early`, () => {
      const taps = solve(n, true);
      expect(taps, `no way through level ${n}`).not.toBeNull();
      const { st } = replay(n, taps!);
      expect(st.won).toBe(true);
      expect(st.coins).toBe(3);
      expect(st.pct).toBe(100);
      expect(core.starsFor(st.won, false, st.coins, 3)).toBe(3);
      // A player who never taps.
      const lazy = core.newRun(n, false);
      while (!lazy.over) core.stepRun(lazy, {});
      expect(lazy.won).toBe(false);
      expect(lazy.pct, `level ${n}: the lazy player got to ${lazy.pct}%`).toBeLessThan(20);
    });
  }
});

describe('Beat Cube mechanics', () => {
  const run = (n: number, frames: number, input: (st: Run) => { down?: boolean; press?: boolean } = () => ({}), practice = false) => {
    const st = core.newRun(n, practice);
    const events: Array<{ e: string; [k: string]: unknown }> = [];
    for (let i = 0; i < frames && !st.over; i++) { core.stepRun(st, input(st)); events.push(...st.events); st.events.length = 0; }
    return { st, events };
  };

  it('moves four cells per beat, and a jump turns the cube a quarter turn and lands it square', () => {
    const n = testLevel(['................................................']);
    const { st } = run(n, 60);
    expect(st.cube.x - 0.5).toBeCloseTo(120 / 60 * 4, 5);    // one second at 120 BPM = two beats = eight cells
    const j = run(n, 40, (s) => ({ press: s.frame === 2 }));
    expect(j.events.filter((e) => e.e === 'jump').length).toBe(1);
    expect(j.events.some((e) => e.e === 'land')).toBe(true);
    expect(j.st.cube.grounded).toBe(true);
    expect(j.st.cube.rot).toBe(-90);
    expect(j.st.cube.y).toBeCloseTo(0.5, 6);
    // Peak height a little under two cells.
    let peak = 0;
    const s = core.newRun(n, false); core.stepRun(s, { press: true });
    while (!s.cube.grounded) { core.stepRun(s, {}); peak = Math.max(peak, s.cube.y - 0.5); }
    expect(peak).toBeGreaterThan(1.6); expect(peak).toBeLessThan(2);
  });

  it('holding jumps again on every landing; a press just before landing is remembered', () => {
    const n = testLevel(['................................................................................']);
    const h = run(n, 120, () => ({ down: true }));
    expect(h.events.filter((e) => e.e === 'jump').length).toBeGreaterThanOrEqual(4);
    // Press in the air, a few frames before landing: it jumps the moment it lands.
    const s = core.newRun(n, false); core.stepRun(s, { press: true });
    while (s.cube.vy > -10) core.stepRun(s, {});
    while (s.cube.y > 0.75) core.stepRun(s, {});
    core.stepRun(s, { press: true }); s.events.length = 0;
    for (let i = 0; i < 8; i++) core.stepRun(s, {});
    expect(s.cube.vy).toBeGreaterThan(5);
  });

  it('block tops carry the cube; running into a block side or a spike ends the run', () => {
    const top = testLevel(['........................', '........########........']);
    const ride = run(top, 200, (s) => ({ press: Math.abs(s.cube.x - 6.4) < 0.07 }));
    expect(ride.st.won, JSON.stringify(ride.events.filter((e) => e.e === 'die'))).toBe(true);
    expect(ride.events.some((e) => e.e === 'land' && Math.abs((e.y as number) - 1.5) < 1e-6)).toBe(true);
    const side = run(top, 200);
    expect(side.st.dead).toBe(true);
    expect(side.events.find((e) => e.e === 'die')?.why).toBe('wall');
    const sp = testLevel(['........^...............']);
    const spiked = run(sp, 200);
    expect(spiked.events.find((e) => e.e === 'die')?.why).toBe('spike');
  });

  it('a pad launches the cube high without a tap; a tap inside a ring jumps again in the air', () => {
    const pad = testLevel(['........................', '........................', '........................', '........J...............']);
    let peak = 0;
    const p = run(pad, 120, () => ({}));
    expect(p.events.some((e) => e.e === 'pad')).toBe(true);
    const q = core.newRun(pad, false);
    for (let i = 0; i < 120 && !q.over; i++) { core.stepRun(q, {}); peak = Math.max(peak, q.cube.y - 0.5); }
    expect(peak).toBeGreaterThan(2.6);
    const ring = testLevel(['................................', '..............O.................', '................................', '................................']);
    const r = core.newRun(ring, false);
    // Jump so the cube passes through the ring, tapping there.
    let used = false, top = 0, jumped = false;
    for (let i = 0; i < 160 && !r.over; i++) {
      const near = r.lv.orbs.some((o) => Math.hypot(o.x - r.cube.x, o.y - r.cube.y) < 0.9);
      const go = !jumped && r.cube.x >= 12.4;
      if (go) jumped = true;
      core.stepRun(r, { press: go || (near && !used) });
      if (r.events.some((e) => e.e === 'orb')) used = true;
      r.events.length = 0;
      top = Math.max(top, r.cube.y - 0.5);
    }
    expect(used).toBe(true);
    expect(top).toBeGreaterThan(3);
  });

  it('a portal flips gravity: the cube falls up to the ceiling, runs there, jumps down, and the other portal brings it back', () => {
    const n = testLevel([
      '................................................',
      '..........................D.....................',
      '................................................',
      '................................................',
      '................................................',
      '................................................',
      '......U.........................................',
    ]);
    const { st, events } = run(n, 90);
    expect(events.some((e) => e.e === 'portal' && e.g === -1)).toBe(true);
    expect(st.cube.g).toBe(-1);
    expect(st.cube.grounded).toBe(true);
    expect(st.cube.y).toBeCloseTo(ROWS - 0.5, 6);
    // A jump on the ceiling goes down.
    core.stepRun(st, { press: true });
    expect(st.cube.vy).toBeLessThan(0);
    for (let i = 0; i < 140 && !st.over; i++) core.stepRun(st, {});
    expect(st.cube.g).toBe(1);
    expect(st.over).toBe(false);
    // Ceiling spikes kill on the ceiling.
    const m = testLevel(['..........v.....................', '................................', '................................', '................................', '................................', '................................', '..U.............................']);
    const k = run(m, 120);
    expect(k.events.find((e) => e.e === 'die')?.why).toBe('spike');
  });

  it('practice drops checkpoints where it is safe and brings the cube back to the last one; rings and coins past it come back', () => {
    const n = testLevel(['............................................', '................................c...........', '................................^...........']);
    const { st, events } = run(n, 400, () => ({}), true);
    const cps = events.filter((e) => e.e === 'checkpoint');
    expect(cps.length).toBeGreaterThanOrEqual(2);
    expect(events.some((e) => e.e === 'die')).toBe(true);
    const back = events.find((e) => e.e === 'respawn')!;
    expect(back.x).toBeCloseTo(cps[cps.length - 1].x as number, 6);
    expect(st.over).toBe(false);                       // practice never ends on a crash
    expect(st.deaths).toBeGreaterThanOrEqual(2);
    // No checkpoint right in front of the spike.
    for (const c of cps) expect(32 - (c.x as number)).toBeGreaterThan(2.4);
    // Normal mode: the first crash ends it.
    const normal = run(n, 400);
    expect(normal.st.over).toBe(true);
    expect(normal.st.cp).toBeNull();
  });

  it('progress counts to 100 at the end; stars: practice clear 1, clear 2, clear with all coins 3', () => {
    const n = testLevel(['................................']);
    const st = core.newRun(n, false);
    for (let i = 0; i < 60; i++) core.stepRun(st, {});
    expect(st.pct).toBe(Math.floor(st.cube.x / 32 * 100));
    while (!st.over) core.stepRun(st, {});
    expect(st.pct).toBe(100);
    expect(core.starsFor(true, true, 3, 3)).toBe(1);
    expect(core.starsFor(true, false, 2, 3)).toBe(2);
    expect(core.starsFor(true, false, 3, 3)).toBe(3);
    expect(core.starsFor(false, false, 3, 3)).toBe(0);
  });
});

describe('Beat run script, headless', () => {
  function play(levelNo: number, opts: { replay?: string; practice?: boolean; progress?: string } = {}) {
    const f = fakeGame({ level: levelNo, progress: opts.progress ?? '{}', practice: !!opts.practice, attempts: 0, attemptLevel: 0 });
    for (const n of ['Backdrop']) f.named.set(n, new FakeActor(n));
    const me = new FakeActor('Cube', [0.5, 0.5, 0.5]);
    const s = runScript(BEAT_PLAY_SOURCE, 'Beat run', f, me, { replay: opts.replay ?? '' });
    s.start();
    const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
    return { f, s, st: s.state, me, frame };
  }

  it('plays level 1 to the end from a recorded run: music on the beat, coins, results and saved stars', () => {
    const taps = solve(1, true)!;
    const g = play(1, { replay: taps.join(',') });
    expect(g.f.spawned.some((a) => a.name.startsWith('Block'))).toBe(true);
    expect(g.f.spawned.filter((a) => a.name.startsWith('Coin')).length).toBe(3);
    for (let i = 0; i < 60 * 60 && !g.st.ended; i++) g.frame();
    expect(g.st.run.won).toBe(true);
    expect(g.f.vars.get('pct')).toBe(100);
    expect(g.f.vars.get('coins')).toBe(3);
    expect(g.f.vars.get('won')).toBe(true);
    expect(g.f.vars.get('canNext')).toBe(true);
    expect(g.f.vars.get('resultStars')).toBe('★★★');
    // The song: kicks and bass and lead as pitched notes, snares and hats as presets.
    const notes = g.f.sounds.filter((x) => x.startsWith('note:'));
    expect(notes.length).toBeGreaterThan(100);
    expect(g.f.sounds).toContain('hit');
    expect(g.f.sounds).toContain('coin');
    g.f.advance(2);
    expect(g.f.screens.has('Results')).toBe(true);
    const progress = JSON.parse(String(g.f.vars.get('progress')));
    expect(progress.s[0]).toBe(3);
    expect(progress.v[0]).toBe(100);
    expect(g.f.vars.get('attempts')).toBe(1);
    // The camera keeps the cube a fifth in from the left.
    expect(g.f.game.camera!.x - g.me.x).toBeCloseTo(2.35, 5);
  });

  it('a crash shows the %, keeps the best and restarts at once; the next try counts as attempt 2', () => {
    const g = play(1);
    for (let i = 0; i < 60 * 20 && !g.st.ended; i++) g.frame();
    expect(g.st.run.won).toBe(false);
    const pct = g.st.run.pct;
    expect(pct).toBeGreaterThan(0);
    expect(String(g.f.vars.get('resultTitle'))).toContain(pct + '%');
    expect(g.f.vars.get('resultLine1')).toBe('NEW BEST ' + pct + '%');
    expect(g.me.visible).toBe(false);
    // Straight into the next attempt (no results screen after a crash).
    g.f.advance(1.1);
    expect(g.f.screens.has('Results')).toBe(false);
    expect(g.f.scene.restarts).toBe(1);
    const progress = String(g.f.vars.get('progress'));
    expect(JSON.parse(progress).v[0]).toBe(pct);
    // Again: attempt 2, the best is shown and a worse run is not a new best.
    const h = fakeGame({ level: 1, progress, practice: false, attempts: 1, attemptLevel: 1 });
    const me = new FakeActor('Cube');
    const s = runScript(BEAT_PLAY_SOURCE, 'Beat run', h, me, {});
    s.start();
    expect(h.vars.get('attempts')).toBe(2);
    expect(h.vars.get('best')).toBe(pct);
  });

  it('in practice a crash brings the cube back after a moment and counts an attempt; a practice clear is one star', () => {
    const g = play(1, { practice: true });
    let respawned = false;
    for (let i = 0; i < 60 * 8; i++) { g.frame(); if (g.st.freeze > 0) respawned = true; }
    expect(respawned).toBe(true);
    expect(g.st.ended).toBe(false);
    expect(Number(g.f.vars.get('attempts'))).toBeGreaterThan(1);
    expect(g.f.spawned.some((a) => a.name.startsWith('Checkpoint'))).toBe(true);
    const taps = solve(1, false)!;
    const p = play(1, { practice: true, replay: taps.join(',') });
    for (let i = 0; i < 60 * 60 && !p.st.ended; i++) p.frame();
    expect(p.st.run.won).toBe(true);
    expect(JSON.parse(String(p.f.vars.get('progress'))).s[0]).toBe(1);
    expect(p.f.vars.get('resultTitle')).toBe('Practice clear!');
  });

  it('holding a finger down keeps jumping; the hop script on the title compiles', () => {
    const g = play(1);
    g.s.on('pointerDown', { x: 100, y: 500 });
    for (let i = 0; i < 90; i++) g.frame();
    expect(g.f.sounds.filter((x) => x === 'jump').length).toBeGreaterThanOrEqual(2);
    expect(compileScript({ source: TITLE_HOP_SOURCE, from: 'developer', lang: 'js', name: 'Title hop' }).error).toBeUndefined();
  });
});

describe('Beat Cube project', () => {
  const p = beatCubeProject();

  it('is a valid 2D project in the neon theme with a menu, a level select and the play scene', () => {
    expect(projectProblems(p)).toEqual([]);
    expect(p.example).toBe('beatcube');
    expect(p.name).toBe('Beat Cube');
    expect(p.mode).toBe('2d');
    expect(p.settings.ui?.theme).toBe('neon');
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Levels', 'Play']);
    expect(p.variables.find((v) => v.name === 'progress')?.saved).toBe(true);
    expect(p.variables.find((v) => v.name === 'practice')?.saved).toBe(true);
  });

  it('has every template the play script spawns, hidden, and the cube runs the script', () => {
    const play = p.scenes.find((s) => s.name === 'Play')!;
    const names = new Set([...BEAT_PLAY_SOURCE.matchAll(/game\.spawn\("([^"]+)"/g)].map((m) => m[1]));
    names.add('Bar line'); names.add('Portal up'); names.add('Portal down');
    for (const n of names) {
      const o = play.objects.find((x) => x.name === n);
      expect(o, n).toBeDefined();
      expect(o!.visible, `${n} is a hidden template`).toBe(false);
    }
    const cube = play.objects.find((o) => o.name === 'Cube')!;
    expect(cube.behaviours.some((b) => b.name === 'Beat run')).toBe(true);
    for (const s of p.scripts) expect(compileScript(s).error, s.name).toBeUndefined();
  });
});

// ---------- in a game feed (Swipe & Play) ----------

describe('Beat Cube in a game feed', () => {
  function start(mode: 'play' | 'preview', opts: { pick?: number; replay?: string } = {}) {
    const f = fakeGame({ level: 1, progress: '{}', practice: false, attempts: 0, attemptLevel: 0 });
    f.feed.mode = mode;
    // The preview picks its level with game.random: make it pick the one asked for.
    if (opts.pick !== undefined) { const k = opts.pick; f.game.random = (a = 0, b = 1) => a + ((k - 0.5) / BEAT_DEMO_TAPS.length) * (b - a); }
    f.named.set('Backdrop', new FakeActor('Backdrop'));
    const me = new FakeActor('Cube', [0.5, 0.5, 0.5]);
    const s = runScript(BEAT_PLAY_SOURCE, 'Beat run', f, me, { replay: opts.replay ?? '' });
    s.start();
    const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
    return { f, s, st: s.state, me, frame };
  }

  it('the demo taps clear levels 1-6', () => {
    expect(BEAT_DEMO_TAPS).toHaveLength(6);
    BEAT_DEMO_TAPS.forEach((taps, i) => expect(replay(i + 1, taps).st.won, `level ${i + 1}`).toBe(true));
  });

  it('the preview plays a random level by itself to the end, in normal mode', () => {
    for (const k of [1, 4]) {
      const g = start('preview', { pick: k });
      expect(g.f.vars.get('level')).toBe(k);
      expect(g.f.vars.get('practice')).toBe(false);
      for (let i = 0; i < 60 * 60 && !g.st.ended; i++) g.frame();
      expect(g.st.run.won, `level ${k}`).toBe(true);
      g.f.advance(2);
      expect(g.f.screens.has('Results')).toBe(true);   // in a feed's preview: the demo starts again
      expect(g.f.scene.restarts).toBe(0);
    }
  });

  it('the preview ignores touches and keys', () => {
    const g = start('preview', { pick: 1 });
    g.s.on('pointerDown', { x: 100, y: 500 });
    g.s.on('keyDown', ' ');
    expect(g.st.down).toBe(false);
    expect(g.st.press).toBe(false);
  });

  it('feed play: a cancelled release only lets go; a crash ends the run with the % (no retry)', () => {
    const g = start('play');
    g.s.on('pointerDown', { x: 100, y: 500 });
    expect(g.st.down).toBe(true);
    g.s.on('pointerUp', { x: 100, y: 500, cancelled: true });
    expect(g.st.down).toBe(false);
    for (let i = 0; i < 60 * 20 && !g.st.ended; i++) g.frame();
    expect(g.st.run.won).toBe(false);
    expect(g.f.feed.overs).toHaveLength(0);
    g.f.advance(1.1);
    expect(g.f.feed.overs).toHaveLength(1);
    expect(g.f.scene.restarts).toBe(0);
    expect(g.f.screens.has('Results')).toBe(false);
    expect(Number(g.f.vars.get('pct'))).toBe(g.st.run.pct);
  });

  it('feed play: a cleared level shows the results with canNext (the feed chains to the next level)', () => {
    const g = start('play', { replay: BEAT_DEMO_TAPS[0].join(',') });
    for (let i = 0; i < 60 * 60 && !g.st.ended; i++) g.frame();
    expect(g.st.run.won).toBe(true);
    g.f.advance(2);
    expect(g.f.screens.has('Results')).toBe(true);
    expect(g.f.vars.get('canNext')).toBe(true);
    expect(g.f.vars.get('pct')).toBe(100);
    expect(g.f.feed.overs).toHaveLength(0);
  });

  it('the gallery example carries its feed setup', () => {
    const p = EXAMPLES.find((e) => e.id === 'beatcube')!.make();
    const feed = p.settings.feed!;
    expect(feed.play).toEqual({ scene: 'Play', set: { level: 1, practice: false } });
    expect(feed.preview).toMatchObject({ scene: 'Play', autoplay: 'none' });
    expect(feed.results).toEqual({ screens: ['Results'], next: 'canNext', level: 'level', addUp: true });
    expect(feed.score).toBe('pct');
    expect(p.scenes.some((sc) => sc.name === 'Play')).toBe(true);
    expect(p.screens.some((sc) => sc.name === 'Results')).toBe(true);
    expect(feed.palette).toHaveLength(6);
  });
});
