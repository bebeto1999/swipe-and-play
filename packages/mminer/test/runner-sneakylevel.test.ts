/**
 * Sneaky Level: twelve well-formed trick levels; the same fixed-step simulation the play script
 * runs is beaten on every level by a recorded line of button presses (found once by a search and
 * kept here) without a single death, while holding ▶ walks into the trick and standing still never
 * wins; every kind of trap goes off from its trigger (floors fall, spikes pop and slide, ceilings
 * drop, the bridge sinks and comes back, walls appear, the door runs away, ◀ ▶ swap, fake floors are
 * not there); a death respawns the hero at once with the level reset and the counter up; and the
 * play script, run headless and driven only through the thumb pads, wins level 1 with three stars.
 */
import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../src/examples';
import { SNEAKY_CORE, SNEAKY_DEMO_LINES, SNEAKY_FEED_LIVES, SNEAKY_LEVELS, SNEAKY_PLAY_SOURCE, sneakyLevelProject } from '../src/examples/runner/sneakylevel';
import { compileScript } from '../src/runtime/scripts';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';
import { projectProblems } from './helpers/project-check';

interface Part { c: number; r: number; gone: boolean }
interface Trap { kind: string; state: string; ox: number; oy: number; parts: Part[]; idx: number }
interface Run {
  over: boolean; won: boolean; dead: boolean; deaths: number; flipped: boolean; t: number;
  hero: { x: number; y: number; vx: number; vy: number; grounded: boolean };
  lv: { W: number; traps: Trap[]; door: { x: number; y: number; moving: boolean }; start: number[] };
  events: Array<{ e: string }>;
}
interface Input { left?: boolean; right?: boolean; jump?: boolean }
interface Core {
  DT: number; DEATH_PAUSE: number;
  newRun(n: number): Run; stepRun(st: Run, input: Input): void; inputOf(ch: string): Input;
  overlapsSolid(lv: Run['lv'], x: number, y: number, m: number): boolean; hazards(st: Run): unknown[]; starsFor(d: number): number;
}
const core = new Function(`${SNEAKY_CORE}; return { DT, DEATH_PAUSE, newRun, stepRun, inputOf, overlapsSolid, hazards, starsFor };`)() as Core;

/** One letter per 6 steps: r/l run, R/L run and jump, n nothing, N jump. Found by a beam search over these six presses. */
const SOLUTIONS = [
  'rrRRRRrrrRRRRrrrRrrrrrrrRrrrrrrrrrrrrr',
  'rrrrrrrrrrrrrrRRRRrrRrrrRRrrrrrrrrrrrrrrrr',
  'rrrrrrrrrrrrrrRRrrrRrrRrrrRRrnlllLLLlRlRLlLllLLLLllrLrlrlRrrrRrnrRrrnrnrrRNRRrRRrrrrrrrRrrrrr',
  'rRRRRrrrRRRRrrRRrrrrrrrRrrRRrrrrrrrrrrrrrr',
  'rRRRRrrRrrrlRlRlrlrlRLrnrrrrrrRRRrrRrrrRrrrrrrrrrrrrr',
  'rrrRRRRrrrRrrrrrrRRRrRRrrrRrrrrrrrrrrrrrrr',
  'RrrrrrrrrrrrrrrrrrrRrrrrrrrrrrrrrrrrrrrrRnlrlRlrNRrlrlrlrlLrrrNlrrllRRRnNnLlLrLRLlLLlllllllllll',
  'RRRRrrrRrrrRRRrrrlllllllLLLLlllLLLLllllllR',
  'rrrrRrrrRRrrrRRrrRRrnrnrRNRrrnRRRrrr',
  'rrrrRRRRrrrRrrrRRRrrrrrrRRrrrrrrrrRrrrrrrrrr',
  'rrrRRrrrRrrrrrRrrrRrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrr',
  'rrRRRRrrrRRRRrrnRRrrrRrrrrRrrrRrrrRrrrRRRRlLLlllllRRRRlllllll',
];

function replay(n: number, line: string, extraSeconds = 2): Run {
  const st = core.newRun(n);
  for (let i = 0; i < line.length * 6 + extraSeconds * 60 && !st.over; i++) core.stepRun(st, core.inputOf(line[Math.floor(i / 6)] || 'n'));
  return st;
}
function hold(n: number, input: Input, seconds: number): Run {
  const st = core.newRun(n);
  for (let i = 0; i < seconds * 60 && !st.over; i++) core.stepRun(st, input);
  return st;
}
/** Puts the hero at (x, y) standing still, then steps with no buttons. */
function placeAt(st: Run, x: number, y: number) { Object.assign(st.hero, { x, y, vx: 0, vy: 0, grounded: true }); }
const steps = (st: Run, n: number, input: Input = {}) => { for (let i = 0; i < n; i++) core.stepRun(st, input); };

describe('Sneaky Level levels', () => {
  it('has at least twelve rectangular levels, each with one start, one door and traps that own real cells', () => {
    expect(SNEAKY_LEVELS.length).toBeGreaterThanOrEqual(12);
    const kinds = new Set<string>();
    for (const L of SNEAKY_LEVELS) {
      const W = L.map[0].length, all = L.map.join('');
      for (const row of L.map) expect(row.length, `${L.name}: ${row}`).toBe(W);
      expect(all.split('S').length - 1, L.name).toBe(1);
      expect(all.split('E').length - 1, L.name).toBe(1);
      expect(L.map[L.map.length - 1].includes('#'), `${L.name}: a ground row`).toBe(true);
      const letters = new Set(all.replace(/[^a-z]/g, ''));
      const owned = new Set(L.traps.filter((t) => t.cells).map((t) => t.cells!));
      expect([...letters].sort(), `${L.name}: every trap letter has its trap`).toEqual([...owned].sort());
      for (const t of L.traps) {
        kinds.add(t.kind);
        if (t.kind !== 'door' && t.kind !== 'flip') expect(t.cells, `${L.name}: ${t.kind} has cells`).toBeTruthy();
        if (t.kind !== 'fake' && t.kind !== 'vanish') expect(!!(t.zone || t.step || t.near), `${L.name}: ${t.kind} has a trigger`).toBe(true);
        for (const [c, r] of t.to ?? []) {
          const at = (cc: number, rr: number) => L.map[L.map.length - 1 - rr]?.[cc] ?? '.';
          expect(at(c, r), `${L.name}: the door's new cell ${c},${r} is free`).toBe('.');
          expect(at(c, r - 1), `${L.name}: the door's new cell ${c},${r} stands on ground`).toBe('#');
        }
      }
      expect(L.hint.length).toBeGreaterThan(5);
    }
    // Every trick the brief asks for, and then some.
    for (const k of ['fall', 'pop', 'door', 'drop', 'fake', 'slide', 'vanish', 'flip', 'shift', 'appear']) expect(kinds.has(k), k).toBe(true);
    expect(new Set(SNEAKY_LEVELS.map((l) => l.name)).size).toBe(SNEAKY_LEVELS.length);
  });

  SNEAKY_LEVELS.forEach((L, i) => {
    it(`level ${i + 1} (${L.name}) is beaten without a death by a recorded line of presses`, () => {
      const st = replay(i + 1, SOLUTIONS[i]);
      expect(st.won, `${L.name}: at x ${st.hero.x.toFixed(1)}, ${st.deaths} deaths`).toBe(true);
      expect(st.deaths).toBe(0);
    });
  });

  it('holding ▶ never wins and walks into the trick on almost every level; standing still never wins and never dies', () => {
    let died = 0;
    SNEAKY_LEVELS.forEach((L, i) => {
      const run = hold(i + 1, { right: true }, 20);
      expect(run.won, `${L.name}: holding right won`).toBe(false);
      if (run.deaths > 0) died++;
      const idle = hold(i + 1, {}, 10);
      expect(idle.won).toBe(false);
      expect(idle.deaths, `${L.name}: standing still died`).toBe(0);
    });
    expect(died).toBeGreaterThanOrEqual(8);
  });

  it('stars go by deaths: up to 2 three, up to 6 two, else one', () => {
    expect([0, 2, 3, 6, 7, 30].map(core.starsFor)).toEqual([3, 3, 2, 2, 1, 1]);
  });
});

describe('Sneaky Level traps', () => {
  it('a floor falls when you come near, and is not there any more', () => {
    const st = core.newRun(1);
    const fall = st.lv.traps[0];
    expect(core.overlapsSolid(st.lv, 14.5, 0.3, 0)).toBe(true);
    placeAt(st, 12, 1);
    steps(st, 1);
    expect(fall.state).toBe('armed');
    steps(st, 30);
    expect(fall.state).toBe('go');
    expect(fall.oy).toBeLessThan(-0.5);
    expect(core.overlapsSolid(st.lv, 14.5, 0.3, 0)).toBe(false);
  });

  it('hidden spikes pop out of the floor, and spikes slide along it', () => {
    const st = core.newRun(2);
    expect(core.hazards(st).length).toBe(0);
    placeAt(st, 7, 1);
    steps(st, 1);
    expect(core.hazards(st).length).toBe(2);
    const sl = core.newRun(7), spike = sl.lv.traps[0];
    placeAt(sl, 5.5, 1);
    steps(sl, 1);
    placeAt(sl, 1.5, 1);   // set it off, then step back out of its way
    steps(sl, 59);
    expect(spike.ox).toBeCloseTo(-4, 1);
    steps(sl, 3 * 60);
    expect(spike.ox).toBe(-13);
  });

  it('the door runs away when you reach for it, and stops where it is going', () => {
    const st = core.newRun(3);
    expect([st.lv.door.x, st.lv.door.y]).toEqual([17, 1]);
    placeAt(st, 16, 1);
    steps(st, 1);
    expect(st.lv.door.moving).toBe(true);
    steps(st, 90);
    expect(st.lv.door.moving).toBe(false);
    expect([st.lv.door.x, st.lv.door.y]).toEqual([3, 4]);
    // Reaching the door where it was does nothing now.
    placeAt(st, 17.5, 1);
    steps(st, 2);
    expect(st.won).toBe(false);
  });

  it('a ceiling block drops, crushes what is under it, and lands as a block you can stand on', () => {
    const st = core.newRun(4), drop = st.lv.traps[0];
    placeAt(st, 7.2, 1);
    steps(st, 1);
    expect(drop.state).toBe('go');
    steps(st, 40);
    expect(drop.state).toBe('done');
    expect(drop.oy).toBe(-2);
    expect(core.overlapsSolid(st.lv, 8.5, 1.05, 0)).toBe(true);
    // Under it when it falls: crushed.
    const b = core.newRun(4);
    placeAt(b, 8.6, 1);
    b.lv.traps[0].state = 'armed';
    steps(b, 20);
    expect(b.deaths).toBe(1);
  });

  it('the bridge sinks out of reach and comes back; a wall appears; a fake floor drops you; ◀ ▶ swap', () => {
    const br = core.newRun(5), bridge = br.lv.traps[0];
    placeAt(br, 6.6, 1);
    steps(br, 40);
    expect(bridge.oy).toBe(-4);
    steps(br, 120);
    expect(bridge.oy).toBe(0);
    expect(bridge.state).toBe('done');
    const wall = core.newRun(10);
    expect(core.overlapsSolid(wall.lv, 12.5, 1.2, 0)).toBe(false);
    placeAt(wall, 9.8, 1);
    steps(wall, 1);
    expect(core.overlapsSolid(wall.lv, 12.5, 1.2, 0)).toBe(true);
    const fake = core.newRun(6);
    placeAt(fake, 7.5, 1);
    steps(fake, 30);
    expect(fake.hero.y).toBeLessThan(0);
    steps(fake, 60);
    expect(fake.deaths).toBe(1);
    const flip = core.newRun(8);
    placeAt(flip, 10, 1);
    steps(flip, 1);
    expect(flip.flipped).toBe(true);
    const x = flip.hero.x;
    steps(flip, 20, { right: true });
    expect(flip.hero.x).toBeLessThan(x - 0.5);
  });

  it('crumbling blocks go a moment after you stand on them', () => {
    const st = core.newRun(11), crumble = st.lv.traps[0];
    placeAt(st, 6.5, 1);
    steps(st, 2);
    const part = crumble.parts.find((p) => p.c === 6)!;
    expect(part.gone).toBe(false);
    steps(st, 20);
    expect(part.gone).toBe(true);
    steps(st, 60);
    expect(st.deaths).toBe(1);
  });

  it('a death respawns the hero at the start at once, with the level reset and one more on the counter', () => {
    const st = core.newRun(1);
    placeAt(st, 12, 1);
    steps(st, 40);
    expect(st.lv.traps[0].state).toBe('go');
    placeAt(st, 10.5, 1);   // onto the spikes
    steps(st, 1);
    expect(st.dead).toBe(true);
    expect(st.deaths).toBe(1);
    steps(st, Math.ceil(core.DEATH_PAUSE * 60) + 1);
    expect(st.dead).toBe(false);
    expect(st.hero.x).toBe(st.lv.start[0]);
    expect(st.lv.traps[0].state).toBe('idle');
    expect(core.overlapsSolid(st.lv, 14.5, 0.3, 0)).toBe(true);
    // Falling out of the level counts too.
    const fall = hold(1, { right: true }, 3);
    expect(fall.deaths).toBeGreaterThanOrEqual(1);
  });
});

describe('Sneaky level play script, headless', () => {
  const SCREEN = { width: 390, height: 844 };
  const PAD = { L: { x: 50, y: 760 }, R: { x: 144, y: 760 }, J: { x: 312, y: 760 } };

  function start(level: number) {
    const f = fakeGame({ level, medals: '', saveTick: 0, bestDeaths: '[]', deaths: 0, stars: 0, won: false, canNext: false }, SCREEN);
    for (const n of ['Backdrop', 'Pad band', 'Pad left', 'Pad right', 'Pad jump']) f.named.set(n, new FakeActor(n));
    const hero = new FakeActor('Hero', [1.5, 1.55, 0.3]);
    const s = runScript(SNEAKY_PLAY_SOURCE, 'Sneaky level', f, hero, { replay: '' });
    s.start();
    const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
    return { f, s, st: s.state, hero, frame };
  }

  /** Presses and releases the pads (finger 1 moves, finger 2 jumps) to follow a recorded line. */
  function playLine(g: ReturnType<typeof start>, line: string, extra = 120) {
    let move = '', jump = false;
    for (let i = 0; i < line.length * 6 + extra && !g.st.run.over; i++) {
      const ch = line[Math.floor(i / 6)] || 'n';
      const wantMove = ch === 'r' || ch === 'R' ? 'R' : ch === 'l' || ch === 'L' ? 'L' : '';
      const wantJump = ch === 'R' || ch === 'L' || ch === 'N';
      if (wantMove !== move) {
        if (move) g.s.on('fingerUp', { ...PAD[move as 'L'], finger: 1, fingers: jump ? 1 : 0 });
        if (wantMove) g.s.on('fingerDown', { ...PAD[wantMove as 'L'], finger: 1, fingers: jump ? 2 : 1 });
        move = wantMove;
      }
      if (wantJump !== jump) {
        if (wantJump) g.s.on('fingerDown', { ...PAD.J, finger: 2, fingers: move ? 2 : 1 });
        else g.s.on('fingerUp', { ...PAD.J, finger: 2, fingers: move ? 1 : 0 });
        jump = wantJump;
      }
      g.frame();
    }
  }

  it('wins level 1 through the thumb pads (two at once), with three stars saved and the results shown', () => {
    const g = start(1);
    expect(g.f.vars.get('levelName')).toBe('1 · Easy Does It');
    expect(g.f.sounds.filter((x) => x.startsWith('note:')).length).toBe(4);
    playLine(g, SOLUTIONS[0]);
    expect(g.st.run.won).toBe(true);
    expect(g.st.run.deaths).toBe(0);
    g.f.advance(2);
    expect(g.f.screens.has('Results')).toBe(true);
    expect(g.f.vars.get('stars')).toBe(3);
    expect(g.f.vars.get('won')).toBe(true);
    expect(g.f.vars.get('canNext')).toBe(true);
    expect(String(g.f.vars.get('medals'))[0]).toBe('3');
    expect(JSON.parse(String(g.f.vars.get('bestDeaths')))[0]).toBe(0);
    expect(Number(g.f.vars.get('saveTick'))).toBeGreaterThan(0);
    expect(g.f.vars.get('resultTitle')).toBe('Flawless!');
  });

  it('a pad lights while held; a touch above the pads does nothing; holding ▶ dies with a taunt and respawns', () => {
    const g = start(1);
    g.s.on('fingerDown', { x: 195, y: 300, finger: 3, fingers: 1 });
    expect(Object.keys(g.st.fingers).length).toBe(0);
    g.s.on('fingerDown', { ...PAD.R, finger: 1, fingers: 1 });
    g.frame();
    expect(g.f.named.get('Pad right')!.color).toBe('#F7C548');
    expect(g.f.named.get('Pad left')!.color).toBe('#3B2D5C');
    for (let i = 0; i < 60 * 3 && g.st.run.deaths === 0; i++) g.frame();
    expect(g.st.run.deaths).toBe(1);
    expect(g.f.vars.get('deaths')).toBe(1);
    expect(g.hero.visible).toBe(false);
    expect(g.f.texts).toContain('Gotcha!');
    for (let i = 0; i < 40; i++) g.frame();
    expect(g.hero.visible).toBe(true);
    // Lifting every finger lets go of everything.
    g.s.on('fingerUp', { ...PAD.R, finger: 1, fingers: 0 });
    expect(Object.keys(g.st.fingers).length).toBe(0);
  });

  it('the keyboard works too', () => {
    const g = start(2);
    (g.f.game.input.keys as Set<string>).add('ArrowRight');
    for (let i = 0; i < 30; i++) g.frame();
    expect(g.st.run.hero.x).toBeGreaterThan(3);
  });
});

describe('Sneaky Level project', () => {
  const p = sneakyLevelProject();

  it('is a valid 2D project with a title, a level select and the play scene, in the retro theme', () => {
    expect(projectProblems(p).filter((x) => !x.endsWith('showWhen feedMode'))).toEqual([]);   // feedMode is the engine's built-in feed variable
    expect(p.example).toBe('sneakylevel');
    expect(p.name).toBe('Sneaky Level');
    expect(p.mode).toBe('2d');
    expect(p.scenes.map((s) => s.name)).toEqual(['Title', 'Levels', 'Play']);
    expect(p.settings.ui?.theme).toBe('retro');
    expect(p.variables.find((v) => v.name === 'bestDeaths')?.saved).toBe(true);
    for (const s of p.scripts) expect(compileScript(s).error, s.name).toBeUndefined();
  });

  it('has every template the play script spawns, hidden, and the pads and hero in the play scene', () => {
    const play = p.scenes.find((s) => s.name === 'Play')!;
    const names = new Set([...SNEAKY_PLAY_SOURCE.matchAll(/put\(game, "([^"]+)"/g)].map((m) => m[1]).concat(['Brick', 'Stone']));
    for (const n of names) {
      const o = play.objects.find((x) => x.name === n);
      expect(o, n).toBeDefined();
      expect(o!.visible, `${n} is a hidden template`).toBe(false);
    }
    for (const n of ['Hero', 'Backdrop', 'Pad band', 'Pad left', 'Pad right', 'Pad jump']) expect(play.objects.filter((o) => o.name === n).length, n).toBe(1);
    const levels = p.scenes.find((s) => s.name === 'Levels')!;
    expect(levels.objects.filter((o) => /^Tile \d+$/.test(o.name)).length).toBe(SNEAKY_LEVELS.length);
  });
});

// ---------- in a game feed (Swipe & Play) ----------

describe('Sneaky Level in a game feed', () => {
  const SCREEN = { width: 390, height: 844 };
  const PAD = { L: { x: 50, y: 760 }, R: { x: 144, y: 760 }, J: { x: 312, y: 760 } };

  function start(mode: 'play' | 'preview', level = 1, pickLevel?: number) {
    const f = fakeGame({ level, medals: '', saveTick: 0, bestDeaths: '[]', deaths: 0, stars: 0, won: false, canNext: false, lives: SNEAKY_FEED_LIVES }, SCREEN);
    f.feed.mode = mode;
    // The preview picks its level with game.random: make it pick the one asked for.
    if (pickLevel !== undefined) f.game.random = (a = 0, b = 1) => a + ((pickLevel - 0.5) / SNEAKY_DEMO_LINES.length) * (b - a);
    for (const n of ['Backdrop', 'Pad band', 'Pad left', 'Pad right', 'Pad jump']) f.named.set(n, new FakeActor(n));
    const hero = new FakeActor('Hero', [1.5, 1.55, 0.3]);
    const s = runScript(SNEAKY_PLAY_SOURCE, 'Sneaky level', f, hero, { replay: '' });
    s.start();
    const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
    return { f, s, st: s.state, hero, frame };
  }

  it('the demo lines beat levels 1-6 without a death (also after walking into the first trap)', () => {
    expect(SNEAKY_DEMO_LINES).toEqual(SOLUTIONS.slice(0, 6));
    SNEAKY_DEMO_LINES.forEach((line, i) => {
      const st = replay(i + 1, line);
      expect(st.won, `level ${i + 1}`).toBe(true);
      expect(st.deaths, `level ${i + 1}`).toBe(0);
    });
  });

  it('the preview plays a random level by itself to the door (a trap first where holding right dies)', () => {
    for (const k of [1, 2, 3, 4, 5, 6]) {
      const g = start('preview', 1, k);
      expect(g.f.vars.get('level')).toBe(k);
      expect(g.st.demo).toBeTruthy();
      for (let i = 0; i < 60 * 90 && !g.st.run.over; i++) g.frame();
      expect(g.st.run.won, `level ${k}`).toBe(true);
      expect(g.st.run.deaths, `level ${k}`).toBe(g.st.demo.fail ? 1 : 0);
      g.f.advance(2);
      expect(g.f.screens.has('Results')).toBe(true);   // in a feed's preview: the demo starts again
      expect(g.f.feed.overs).toHaveLength(0);
    }
  });

  it('the preview ignores touches on the pads', () => {
    const g = start('preview', 1, 1);
    g.s.on('fingerDown', { ...PAD.L, finger: 1, fingers: 1 });
    g.s.on('fingerDown', { ...PAD.J, finger: 2, fingers: 2 });
    expect(Object.keys(g.st.fingers).length).toBe(0);
    for (let i = 0; i < 60; i++) g.frame();
    expect(g.st.run.hero.x).toBeGreaterThan(2);   // still running right on its own
  });

  it("feed play: a cancelled release only lets go; deaths spend the run's lives and the last one ends the run", () => {
    const g = start('play');
    g.s.on('fingerDown', { ...PAD.R, finger: 1, fingers: 1 });
    expect(g.st.fingers['1']).toBe('R');
    g.s.on('fingerUp', { ...PAD.R, finger: 1, fingers: 0, cancelled: true });
    expect(Object.keys(g.st.fingers).length).toBe(0);
    expect(g.st.run.deaths).toBe(0);
    // Holding ▶ on level 1 walks into the trap again and again.
    g.s.on('fingerDown', { ...PAD.R, finger: 1, fingers: 1 });
    for (let i = 0; i < 60 * 60 && g.st.run.deaths < 1; i++) g.frame();
    expect(g.f.vars.get('lives')).toBe(SNEAKY_FEED_LIVES - 1);
    expect(g.f.feed.overs).toHaveLength(0);
    for (let i = 0; i < 60 * 120 && !g.st.feedOut; i++) g.frame();
    expect(g.st.run.deaths).toBe(SNEAKY_FEED_LIVES);
    expect(g.f.vars.get('lives')).toBe(0);
    g.f.advance(1);
    expect(g.f.feed.overs).toHaveLength(1);
    const d = g.st.run.deaths;
    for (let i = 0; i < 120; i++) g.frame();
    expect(g.st.run.deaths).toBe(d);   // nothing runs after the end
  });

  it('feed play: a won level shows the results with canNext (the feed chains to the next level)', () => {
    const g = start('play');
    for (let i = 0; i < SNEAKY_DEMO_LINES[0].length * 6 + 120 && !g.st.run.over; i++) {
      (g.f.game.input.keys as Set<string>).clear();
      const ch = SNEAKY_DEMO_LINES[0][Math.floor(i / 6)] || 'n';
      if (ch === 'r' || ch === 'R') (g.f.game.input.keys as Set<string>).add('ArrowRight');
      if (ch === 'R' || ch === 'N') (g.f.game.input.keys as Set<string>).add('ArrowUp');
      g.frame();
    }
    expect(g.st.run.won).toBe(true);
    g.f.advance(2);
    expect(g.f.screens.has('Results')).toBe(true);
    expect(g.f.vars.get('canNext')).toBe(true);
    expect(g.f.vars.get('stars')).toBe(3);
    expect(g.f.feed.overs).toHaveLength(0);
  });

  it('the gallery example carries its feed setup', () => {
    const p = EXAMPLES.find((e) => e.id === 'sneakylevel')!.make();
    const feed = p.settings.feed!;
    expect(feed.play).toEqual({ scene: 'Play', set: { level: 1 } });
    expect(feed.preview).toMatchObject({ scene: 'Play', autoplay: 'none' });
    expect(feed.results).toEqual({ screens: ['Results'], next: 'canNext', level: 'level', addUp: true });
    expect(feed.score).toBe('stars');
    expect(p.variables.find((v) => v.name === 'lives')?.value).toBe(SNEAKY_FEED_LIVES);
    const hud = p.screens.find((sc) => sc.name === 'Play HUD')!;
    expect(hud.elements.find((e) => e.text === '♥ {lives}')?.showWhen).toEqual({ name: 'feedMode', op: 'eq', value: 'play' });
    expect(feed.palette).toHaveLength(6);
  });
});
