/**
 * Bull Run, headless: the Bull run script on the fake game. A bot that taps every charging bull
 * scares the herd and scores; a player who never taps is tossed three times and scores nothing; big
 * bulls need two taps, calm bulls get angry when tapped (a miss), close calls pay a bonus, combos
 * multiply, the herd speeds up, Game B runs four rows and the best is kept per mode.
 */
import { describe, expect, it } from 'vitest';
import { BULL_RUN_SOURCE, MODES, PLAYER, ROW_Y, TUNE, bullRunProject, levelTune } from '../src/examples/classic/bullrun';
import { EXAMPLES } from '../src/examples';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

interface Bull { x: number; y: number; state: string; big: boolean; taps: number; row: number }

function start(mode: 'A' | 'B' = 'A', seed = 7, vars: Record<string, number | string | boolean> = {}) {
  const f = fakeGame({ gameMode: mode, bestA: 0, bestB: 0, ...vars });
  const play = bullRunProject().scenes.find((s) => s.name === 'Play')!;
  for (const o of play.objects) if (!f.named.has(o.name)) { const a = new FakeActor(o.name, o.position); a.visible = o.visible; f.named.set(o.name, a); }
  const s = runScript(BULL_RUN_SOURCE, 'Bull run', f, new FakeActor('Square'), { seed });
  s.start();
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  const tap = (x: number, y: number) => s.on('fingerDown', { x: 0, y: 0, world: [x, y, 0], finger: 0, fingers: 1 });
  return { f, s, st: s.state, frame, tap };
}

/** Taps each angry bull once it is in reach of a thumb, a little off centre and not too fast. */
function botGame(mode: 'A' | 'B', seed: number, seconds: number) {
  const g = start(mode, seed);
  let cool = 0;
  for (let i = 0; i < 60 * seconds && !g.st.over; i++) {
    g.frame();
    cool -= 1 / 60;
    if (cool > 0) continue;
    const angry = (g.st.bulls as Bull[]).filter((b) => b.state === 'charge' || b.state === 'stun').sort((a, b) => a.y - b.y);
    const b = angry[0];
    if (b && b.y - PLAYER.y < 5.5) { g.tap(b.x + 0.4, b.y - 0.3); cool = 0.18; }
  }
  return g;
}

const ready = (g: ReturnType<typeof start>) => { for (let i = 0; i < 80; i++) g.frame(); g.st.herdIn = 99; };

describe('Bull Run', () => {
  it('is in the gallery under Classic handheld with a menu, a play scene, bull templates and a saved best', () => {
    const ex = EXAMPLES.find((e) => e.id === 'bullrun')!;
    expect(ex.section).toBe('classic');
    const p = bullRunProject();
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Play']);
    const play = p.scenes.find((s) => s.name === 'Play')!;
    for (const n of ['Bull side R', 'Bull side L', 'Bull front', 'Big bull front']) expect(play.objects.some((o) => o.name === n && !o.visible), n).toBe(true);
    for (const n of ['Runner', 'Runner shoo', 'Score 0 a', 'Life 1', 'Miss 3']) expect(play.objects.some((o) => o.name === n), n).toBe(true);
    expect(p.variables.find((v) => v.name === 'bestB')?.saved).toBe(true);
  });

  for (const [mode, seed] of [['A', 3], ['A', 8], ['B', 4], ['B', 15]] as const) {
    it(`a bot that taps the charging bulls scores and climbs levels (Game ${mode}, seed ${seed})`, () => {
      const g = botGame(mode, seed, 120);
      expect(g.st.scares).toBeGreaterThan(25);
      expect(g.st.score).toBeGreaterThan(600);
      expect(g.st.level).toBeGreaterThanOrEqual(MODES[mode].level + 3);
      expect(g.st.lives).toBeGreaterThan(0);
      expect(g.f.vars.get('score')).toBe(g.st.score);
    });
  }

  it('a player who never taps is tossed three times and scores nothing', () => {
    const g = start('A', 9);
    for (let i = 0; i < 60 * 180 && !g.st.over; i++) g.frame();
    expect(g.st.over).toBe(true);
    expect(g.st.score).toBe(0);
    expect(g.f.texts.filter((t) => t === 'OUCH!').length).toBe(3);
    for (let i = 0; i < 60 * 3; i++) g.frame();
    expect(g.f.screens.has('Results')).toBe(true);
    expect(g.f.vars.get('resultTitle')).toBe('GAME OVER');
  });

  it('a bull notices you, snorts, then charges; a tap sends it away for points', () => {
    const g = start('A', 2);
    ready(g);
    const b = g.st.core.spawnBull(1, 1) as Bull & { noticeX: number | null };
    b.noticeX = -1;
    let saw = '';
    for (let i = 0; i < 60 * 4 && b.state !== 'charge'; i++) { g.frame(); if (b.state === 'notice') saw = 'notice'; }
    expect(saw).toBe('notice');
    expect(g.f.texts).toContain('!');
    expect(b.state).toBe('charge');
    for (let i = 0; i < 30; i++) g.frame();
    expect(b.y).toBeLessThan(ROW_Y[1]);
    g.tap(b.x, b.y);
    expect(b.state).toBe('flee');
    expect(g.st.score).toBe(TUNE.points);
    for (let i = 0; i < 60 * 2; i++) g.frame();
    expect(g.st.bulls.length).toBe(0);
  });

  it('big bulls need two taps; a late scare is a CLOSE! bonus; scares in a row multiply', () => {
    const g = start('A', 5);
    ready(g);
    const b = g.st.core.spawnBull(0, -1) as Bull;
    b.big = true; b.state = 'charge'; b.x = 0.5; b.y = PLAYER.y + 1.6;
    g.tap(b.x, b.y);
    expect(b.state).toBe('stun');
    expect(g.st.score).toBe(0);
    g.tap(b.x, b.y);
    expect(b.state).toBe('flee');
    expect(g.st.score).toBe(TUNE.bigPoints + TUNE.closeBonus);
    expect(g.f.texts).toContain('CLOSE!');
    const c = g.st.core.spawnBull(0, 1) as Bull;
    c.state = 'charge'; c.x = -1; c.y = 3;
    g.tap(c.x, c.y);
    expect(g.st.score).toBe(TUNE.bigPoints + TUNE.closeBonus + TUNE.points * 2);
    expect(g.f.texts).toContain('COMBO x2');
  });

  it('tapping a calm bull makes it charge: a miss; three misses cost a life', () => {
    const g = start('A', 6);
    ready(g);
    for (let k = 0; k < 3; k++) {
      const b = g.st.core.spawnBull(0, 1) as Bull;
      b.x = -2 + k * 2; b.y = ROW_Y[0];
      g.tap(b.x, b.y);
      expect(b.state).toBe('charge');
      expect(g.f.texts.filter((t) => t === 'ANGRY!').length).toBe(k + 1);
      g.tap(b.x, b.y);   // and scare it off again
    }
    expect(g.st.lives).toBe(TUNE.lives - 1);
    expect(g.st.misses).toBe(0);
    // A tap on empty cobbles does nothing.
    g.tap(3, -1);
    expect(g.st.misses).toBe(0);
  });

  it('the herd ramps up and Game B runs four rows; the best is kept per mode', () => {
    expect(levelTune(8).charge).toBeGreaterThan(levelTune(1).charge);
    expect(levelTune(8).chargers).toBeGreaterThan(levelTune(1).chargers);
    expect(levelTune(1).big).toBe(0);
    const a = start('A', 2), b = start('B', 2, { bestB: 75 });
    expect(a.st.rows).toBe(3); expect(b.st.rows).toBe(4);
    expect(b.f.vars.get('best')).toBe(75);
    const rows = new Set<number>();
    for (let i = 0; i < 60 * 40; i++) { b.frame(); for (const x of b.st.bulls as Bull[]) rows.add(x.row); b.st.lives = 3; }
    expect(rows.has(3)).toBe(true);
    const g = botGame('A', 11, 40);
    for (let i = 0; i < 60 * 300 && !g.st.over; i++) g.frame();
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('bestA')).toBe(g.st.score);
    expect(g.f.vars.get('bestB')).toBe(0);
  });
});

describe('Bull Run in a game feed', () => {
  it('the preview card plays itself: charging bulls are scared off with no touches, and touches are ignored', () => {
    const g = start('A', 11);
    g.f.feed.mode = 'preview';
    for (let i = 0; i < 60 * 40 && !g.st.over; i++) {
      g.frame();
      // A tap on a calm bull would anger it (a miss): in the preview touches do nothing.
      if (i % 30 === 0) for (const b of g.st.bulls as Bull[]) if (b.state === 'run') g.tap(b.x, b.y);
    }
    expect(g.st.scares).toBeGreaterThanOrEqual(6);
    expect(g.st.score).toBeGreaterThan(150);
    expect(g.st.misses).toBe(0);
  });

  it('in play, the last life ends the run on the Results screen (the feed takes it), with no saved best to beat', () => {
    const g = start('A', 5);
    g.f.feed.mode = 'play';
    for (let i = 0; i < 60 * 180 && !g.st.over; i++) g.frame();
    expect(g.st.over).toBe(true);
    for (let i = 0; i < 60 * 3; i++) g.frame();
    expect(g.f.screens.has('Results')).toBe(true);
    expect(g.f.texts).not.toContain('NEW BEST!');
  });

  it('the gallery example carries its feed setup: Play at once in Game A, its own demo, Results end the run, no BEST line', () => {
    const p = EXAMPLES.find((e) => e.id === 'bullrun')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play' }, preview: { scene: 'Play', autoplay: 'none' }, results: { screens: ['Results'] }, score: 'score' });
    expect(p.settings.feed!.palette).toHaveLength(6);
    const best = p.screens.find((s) => s.name === 'Bull HUD')!.elements.find((e) => e.text === 'BEST {best}')!;
    expect(best.showWhen).toEqual({ name: 'feedMode', op: 'eq', value: '' });
  });
});
