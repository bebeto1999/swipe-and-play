/**
 * Clean & Shine: twelve jobs, each step's tool is open by then; a finger that zig-zags with the right
 * tool cleans every job inside its par time (three stars) through the real mask maths; the wrong tool
 * barely works and the right one is pointed out; a player who never rubs runs out of time; locked
 * tools say when they open; the meter counts up and finished steps wipe clean; the title demo loops.
 */
import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../src/examples';
import { CLEAN_LAYOUT, CLEAN_LEVELS, CLEAN_PLAY_SOURCE, DIRT, TOOLS, cleanShineProject } from '../src/examples/sim/cleanshine';
import { compileScript } from '../src/runtime/scripts';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';
import { projectProblems } from './helpers/project-check';

function job(level: number, demo = false, feed: 'play' | 'preview' | null = null) {
  const f = fakeGame({ level, medals: '', saveTick: 0, coins: 0, bestTimes: '{}', stars: 0, won: false, canNext: false, resultTitle: '' });
  f.feed.mode = feed;
  const dirt = new FakeActor('Dirt', [0, 0, 1]);
  f.named.set('Dirt', dirt);
  for (let i = 1; i <= 4; i++) { f.named.set(`Tool tile ${i}`, new FakeActor(`Tool tile ${i}`)); f.named.set(`Tool tile ${i} lock`, new FakeActor(`Tool tile ${i} lock`)); }
  for (const t of TOOLS) f.named.set(`Tool ${t.id}`, new FakeActor(`Tool ${t.id}`));
  f.named.set('Shine bar', new FakeActor('Shine bar'));
  const s = runScript(CLEAN_PLAY_SOURCE, 'Cleaning', f, new FakeActor('Washer'), { demo });
  s.start();
  const frame = (dt = 1 / 30) => { f.advance(dt); s.update(dt); };
  return { f, s, st: s.state, dirt, frame };
}
const tap = (g: ReturnType<typeof job>, at: [number, number]) => { g.s.on('pointerDown', { x: 0, y: 0, world: [at[0], at[1], 0] }); g.s.on('pointerUp', { x: 0, y: 0 }); };
const pickTool = (g: ReturnType<typeof job>, id: string) => tap(g, [CLEAN_LAYOUT.bar.xs[TOOLS.findIndex((t) => t.id === id)], CLEAN_LAYOUT.bar.y]);
const toolFor = (kind: string) => TOOLS.find((t) => t.for.includes(kind))!;

/** A finger rubbing zig-zag rows over the object at `speed` m/s until the step changes (or the time is up). */
function sweepStep(g: ReturnType<typeof job>, speed = 5.5) {
  const L = CLEAN_LEVELS[g.st.level - 1], kind = L.stages[g.st.stage];
  const r = toolFor(kind).r, [ox, oy] = CLEAN_LAYOUT.obj;
  const rows = Math.max(2, Math.ceil(L.h / (r * 1.15)));
  const stage = g.st.stage;
  for (let pass = 0; pass < 8 && g.st.stage === stage && !g.st.over; pass++) {
    for (let row = 0; row < rows && g.st.stage === stage && !g.st.over; row++) {
      const y = oy - L.h / 2 + ((row + (pass % 2 ? 0 : 0.5)) / rows) * L.h;
      const dir = (row + pass) % 2 ? -1 : 1;
      let x = ox - dir * (L.w / 2 + 0.2);
      g.s.on('pointerDown', { x: 0, y: 0, world: [x, y, 0] });
      while (Math.abs(x - ox) <= L.w / 2 + 0.2 && g.st.stage === stage && !g.st.over) {
        x += dir * speed / 30;
        g.s.on('pointerMove', { x: 0, y: 0, world: [x, y, 0] });
        g.frame();
      }
      g.s.on('pointerUp', { x: 0, y: 0 });
    }
  }
}
function cleanJob(level: number, speed = 5.5, feed: 'play' | 'preview' | null = null) {
  const g = job(level, false, feed);
  const L = CLEAN_LEVELS[level - 1];
  for (let i = 0; i < 20; i++) g.frame();
  while (!g.st.over && g.st.stage < L.stages.length) {
    pickTool(g, toolFor(L.stages[g.st.stage]).id);
    sweepStep(g, speed);
  }
  return g;
}

describe('Clean & Shine jobs', () => {
  it('has twelve jobs; every step has a tool that is open by then, and later jobs have more steps', () => {
    expect(CLEAN_LEVELS.length).toBe(12);
    CLEAN_LEVELS.forEach((L, i) => {
      expect(L.stages.length).toBeGreaterThan(0);
      for (const k of L.stages) {
        expect(DIRT[k as keyof typeof DIRT], k).toBeDefined();
        expect(toolFor(k).unlock, `${L.name}: ${k}`).toBeLessThanOrEqual(i + 1);
      }
      expect(L.par).toBeLessThan(L.time / 2);
      for (const a of L.areas) { expect(a[0]).toBeGreaterThanOrEqual(0); expect(a[0] + a[2]).toBeLessThanOrEqual(1.001); expect(a[1] + a[3]).toBeLessThanOrEqual(1.001); }
      expect(L.w).toBeLessThanOrEqual(7.6);
    });
    expect(CLEAN_LEVELS[11].stages.length).toBeGreaterThan(CLEAN_LEVELS[0].stages.length);
  });

  for (let n = 1; n <= 12; n++) {
    it(`job ${n} (${CLEAN_LEVELS[n - 1].name}): a quick zig-zag with the right tools cleans it under par`, () => {
      const g = cleanJob(n);
      const L = CLEAN_LEVELS[n - 1];
      expect(g.st.over).toBe(true);
      expect(g.st.stage).toBe(L.stages.length);
      expect(g.dirt.maskLeft()).toBe(0);
      expect(g.st.t).toBeLessThanOrEqual(L.par);
      expect(L.par).toBeLessThan(g.st.t * 2.2 + 3);       // par is not a walk in the park
      g.f.advance(2);
      expect(g.f.screens.has('Results')).toBe(true);
      expect(g.f.vars.get('stars')).toBe(3);
      expect(String(g.f.vars.get('medals'))[n - 1]).toBe('3');
    });
  }

  it('a slower rub still finishes job 1 with fewer stars', () => {
    const g = cleanJob(1, 1.4);
    expect(g.st.stage).toBe(1);
    g.f.advance(2);
    expect(Number(g.f.vars.get('stars'))).toBeLessThan(3);
    expect(Number(g.f.vars.get('stars'))).toBeGreaterThan(0);
  });
});

describe('Cleaning script, headless', () => {
  it('lays one dirt layer per step over the object, the first step on top', () => {
    const g = job(9);
    expect(g.dirt.masks).toEqual(['stage3', 'stage2', 'stage1']);
    expect(g.dirt.size).toEqual([CLEAN_LEVELS[8].w, CLEAN_LEVELS[8].h]);
    expect(g.dirt.maskLeft()).toBeCloseTo(1, 6);
    expect(g.f.spawned.some((a) => a.name.startsWith('Art veh-taxi'))).toBe(true);
  });

  it('rubbing counts the meter up with rising notes and shows the tool at the finger; finishing pays coins and saves the best time', () => {
    const g = job(1);
    tap(g, [0, 0]);
    expect(g.f.texts).toContain('Pick a tool first');
    pickTool(g, 'hose');
    expect(g.st.tool).toBe('hose');
    g.s.on('pointerDown', { x: 0, y: 0, world: [-3, 1.35, 0] });
    for (let i = 0; i < 20; i++) { g.s.on('pointerMove', { x: 0, y: 0, world: [-3 + i * 0.3, 1.35, 0] }); g.frame(); }
    expect(Number(g.f.vars.get('pct'))).toBeGreaterThan(5);
    expect(g.f.named.get('Tool hose')!.visible).toBe(true);
    expect(g.f.sounds.some((s) => s.startsWith('note:'))).toBe(true);
    g.s.on('pointerUp', { x: 0, y: 0 });
    expect(g.f.named.get('Tool hose')!.visible).toBe(false);
    const done = cleanJob(1);
    expect(Number(done.f.vars.get('coins'))).toBeGreaterThan(20);
    expect(JSON.parse(String(done.f.vars.get('bestTimes')))['1']).toBeCloseTo(done.st.t, 0);
    expect(done.f.sounds).toContain('cheer');
  });

  it('the wrong tool barely cleans and points to the right one', () => {
    const g = job(3);                                   // grime first: the sponge
    pickTool(g, 'cloth');
    g.s.on('pointerDown', { x: 0, y: 0, world: [-3, 1.35, 0] });
    for (let i = 0; i < 25; i++) { g.s.on('pointerMove', { x: 0, y: 0, world: [-3 + i * 0.25, 1.35, 0] }); g.frame(); }
    expect(g.dirt.maskLeft('stage1')).toBeGreaterThan(0.93);
    expect(g.f.texts).toContain('Try the sponge!');
    pickTool(g, 'sponge');
    g.s.on('pointerDown', { x: 0, y: 0, world: [3, 1.35, 0] });
    for (let i = 0; i < 25; i++) { g.s.on('pointerMove', { x: 0, y: 0, world: [3 - i * 0.25, 1.35, 0] }); g.frame(); }
    expect(g.dirt.maskLeft('stage1')).toBeLessThan(0.9);
  });

  it('a locked tool says when it opens', () => {
    const g = job(1);
    pickTool(g, 'brush');
    expect(g.st.tool).toBeNull();
    expect(g.f.texts.some((t) => t.includes('opens on level 5'))).toBe(true);
  });

  it('a player who never rubs runs out of time', () => {
    const g = job(2);
    for (let i = 0; i < 30 * 65 && !g.st.over; i++) g.frame();
    expect(g.st.over).toBe(true);
    g.f.advance(1);
    expect(g.f.screens.has('Results')).toBe(true);
    expect(g.f.vars.get('won')).toBe(false);
    expect(g.f.vars.get('resultTitle')).toBe('Out of time!');
    expect(String(g.f.vars.get('medals') || '').replace(/0/g, '')).toBe('');
  });

  it('the title demo washes the car by itself and starts again', () => {
    const g = job(5, true);
    expect(g.st.level).toBe(1);
    let cleaned = false;
    for (let i = 0; i < 30 * 40; i++) { g.frame(); if (g.st.over) cleaned = true; }
    expect(cleaned).toBe(true);
    expect(g.f.screens.has('Results')).toBe(false);
    expect(g.f.spawned.filter((a) => a.name.startsWith('Art veh-car-red')).length).toBeGreaterThanOrEqual(2);
  });
});

describe('Clean & Shine project', () => {
  const p = cleanShineProject();
  it('is a valid 2D project', () => {
    expect(projectProblems(p)).toEqual([]);
    expect(p.example).toBe('cleanshine');
    expect(p.scenes.map((s) => s.name)).toEqual(['Title', 'Levels', 'Play']);
  });
  it('has an art template per job, hidden, and the objects the script uses', () => {
    for (const sc of p.scenes.filter((s) => s.name !== 'Levels')) {
      for (const L of CLEAN_LEVELS) { const o = sc.objects.find((x) => x.name === `Art ${L.art}`); expect(o, `${sc.name}: ${L.art}`).toBeDefined(); expect(o!.visible).toBe(false); }
      for (const n of ['Dirt', 'Shine bar', 'Tool tile 4', 'Tool tile 4 lock', ...TOOLS.map((t) => `Tool ${t.id}`)]) expect(sc.objects.filter((o) => o.name === n).length, `${sc.name}: ${n}`).toBe(1);
    }
  });
  it('compiles its scripts', () => {
    for (const s of p.scripts) expect(compileScript(s).error, s.name).toBeUndefined();
  });
});

describe('Clean & Shine in a game feed', () => {
  it('the preview card washes the car by itself on the play screen, again and again, and ignores touches', () => {
    const g = job(5, false, 'preview');
    expect(g.st.demo).toBe(true);
    expect(g.st.level).toBe(1);
    let cleaned = 0, was = false;
    for (let i = 0; i < 30 * 40; i++) {
      g.frame();
      if (g.st.over && !was) cleaned++;
      was = g.st.over;
      if (i % 25 === 0) { tap(g, [CLEAN_LAYOUT.bar.xs[3], CLEAN_LAYOUT.bar.y]); }
    }
    expect(cleaned).toBeGreaterThanOrEqual(2);
    expect(g.st.tool).toBe('hose');                       // the taps on the brush did nothing
    expect(Number(g.f.vars.get('pct'))).toBeGreaterThanOrEqual(0);
    expect(g.f.screens.has('Results')).toBe(false);
    expect(g.f.feed.overs).toEqual([]);
  });

  it('a run is jobs 1 to 4: each clean job pays coins and goes on, the fourth ends the run', () => {
    for (const n of [1, 2, 3, 4]) {
      const g = cleanJob(n, 5.5, 'play');
      g.f.advance(2);
      expect(g.f.vars.get('won')).toBe(true);
      expect(Number(g.f.vars.get('coins'))).toBeGreaterThan(20);
      // The Results screen is the feed's next job or the end of the run (settings.feed.results).
      expect(g.f.screens.has('Results')).toBe(true);
      expect(g.f.vars.get('canNext')).toBe(n < 4);
    }
  });

  it('running out of time ends the run', () => {
    const g = job(1, false, 'play');
    for (let i = 0; i < 30 * 65 && !g.st.over; i++) g.frame();
    g.f.advance(1);
    expect(g.f.vars.get('won')).toBe(false);
    expect(g.f.vars.get('canNext')).toBe(false);
    expect(g.f.screens.has('Results')).toBe(true);
  });

  it('the gallery example carries its feed setup: job 1 at once, its own demo, jobs chain', () => {
    const p = EXAMPLES.find((e) => e.id === 'cleanshine')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play', set: { level: 1 } }, preview: { scene: 'Play', autoplay: 'none' }, results: { screens: ['Results'], next: 'canNext', level: 'level' }, score: 'coins' });
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
