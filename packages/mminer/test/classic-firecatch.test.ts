/**
 * Fire Catch, headless: the Fire catch script on the fake game. A bot that runs the sheet to the
 * spot the next jumper reaches saves everyone and climbs levels; a player who never moves misses
 * three jumpers at the first spot and scores nothing; the path is well formed, no two jumpers ever
 * reach a spot on the same beat (so every jumper can be saved), bounces and rescues score, misses
 * clear at 200 points, and Game B starts on a faster beat.
 */
import { describe, expect, it } from 'vitest';
import { FIRE_CATCH_SOURCE, MODES, PATH, SAFE_STEP, SPOTS, TUNE, fireCatchProject, levelTune } from '../src/examples/classic/firecatch';
import { EXAMPLES } from '../src/examples';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

interface Jumper { step: number }

function start(mode: 'A' | 'B' = 'A', seed = 7, vars: Record<string, number | string | boolean> = {}) {
  const f = fakeGame({ gameMode: mode, bestA: 0, bestB: 0, ...vars });
  const play = fireCatchProject().scenes.find((s) => s.name === 'Play')!;
  for (const o of play.objects) if (!f.named.has(o.name)) { const a = new FakeActor(o.name, o.position); a.visible = o.visible; f.named.set(o.name, a); }
  const s = runScript(FIRE_CATCH_SOURCE, 'Fire catch', f, new FakeActor('Fire'), { seed });
  s.start();
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  const tapSpot = (i: number) => s.on('pointerDown', { x: 0, y: 0, world: [SPOTS[i], 0, 0] });
  return { f, s, st: s.state, frame, tapSpot };
}

/** The spot the next jumper will reach, and in how many beats. */
function nextSpot(jumpers: Jumper[]): { spot: number; beats: number } | null {
  let best: { spot: number; beats: number } | null = null;
  for (const j of jumpers) for (let k = j.step + 1; k < PATH.length; k++) {
    const sp = PATH[k].spot;
    if (sp === null) continue;
    if (!best || k - j.step < best.beats) best = { spot: sp, beats: k - j.step };
    break;
  }
  return best;
}

function botGame(mode: 'A' | 'B', seed: number, seconds: number) {
  const g = start(mode, seed);
  for (let i = 0; i < 60 * seconds && !g.st.over; i++) {
    g.frame();
    const n = nextSpot(g.st.jumpers);
    if (n && n.beats === 1 && g.st.spot !== n.spot) g.tapSpot(n.spot);
  }
  return g;
}

describe('Fire Catch', () => {
  it('is in the gallery under Classic handheld, with ghosts for every spot and a pool of jumpers', () => {
    const ex = EXAMPLES.find((e) => e.id === 'firecatch')!;
    expect(ex.section).toBe('classic');
    const p = fireCatchProject();
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Play']);
    const play = p.scenes.find((s) => s.name === 'Play')!;
    for (let i = 1; i <= PATH.length; i++) expect(play.objects.some((o) => o.name === `Jumper ghost ${i}`), `ghost ${i}`).toBe(true);
    for (let i = 1; i <= TUNE.pool; i++) expect(play.objects.some((o) => o.name === `Jumper ${i}` && !o.visible)).toBe(true);
    for (const n of ['Crew', 'Crew ghost 3', 'Ambulance', 'Hurt', 'Miss 1', 'Score 4 a']) expect(play.objects.some((o) => o.name === n), n).toBe(true);
  });

  it('the path falls from the window and bounces at the three spots, left to right, in order', () => {
    const spots = PATH.map((p, i) => [p.spot, i] as const).filter(([s]) => s !== null);
    expect(spots).toEqual([[0, 4], [1, 8], [2, 12]]);
    expect(SAFE_STEP).toBe(PATH.length);
    for (let i = 1; i < PATH.length; i++) if (i > 4) expect(PATH[i].x).toBeGreaterThan(PATH[i - 1].x);
    for (const p of PATH) { expect(Math.abs(p.x)).toBeLessThan(4.2); expect(p.y).toBeLessThan(5.5); }
  });

  for (const [mode, seed] of [['A', 3], ['A', 9], ['B', 4], ['B', 12]] as const) {
    it(`a bot that runs to the next spot saves everyone (Game ${mode}, seed ${seed})`, () => {
      const g = botGame(mode, seed, 150);
      expect(g.st.misses).toBe(0);
      expect(g.st.over).toBe(false);
      expect(g.st.saved).toBeGreaterThan(mode === 'A' ? 25 : 40);
      expect(g.st.score).toBe(g.st.saved * (TUNE.saved + 3 * TUNE.bounce) + g.st.jumpers.reduce((n: number, j: Jumper) => n + (j.step >= 12 ? 3 : j.step >= 8 ? 2 : j.step >= 4 ? 1 : 0), 0));
      expect(g.st.level).toBeGreaterThan(MODES[mode].level + 2);
    });
  }

  it('no two jumpers ever reach a spot on the same beat', () => {
    const g = start('B', 21);
    let checked = 0;
    for (let i = 0; i < 60 * 120 && !g.st.over; i++) {
      g.frame();
      const at = (g.st.jumpers as Jumper[]).filter((j) => PATH[j.step]?.spot !== null);
      expect(at.length).toBeLessThanOrEqual(1);
      checked += at.length;
      const n = nextSpot(g.st.jumpers);
      if (n && n.beats === 1) g.tapSpot(n.spot);
    }
    expect(checked).toBeGreaterThan(100);
  });

  it('a player who never moves misses three jumpers and scores nothing', () => {
    const g = start('A', 5);
    for (let i = 0; i < 60 * 120 && !g.st.over; i++) g.frame();
    expect(g.st.over).toBe(true);
    expect(g.st.score).toBe(0);
    expect(g.st.misses).toBe(3);
    for (let i = 0; i < 60 * 3; i++) g.frame();
    expect(g.f.screens.has('Results')).toBe(true);
    expect(g.f.vars.get('resultTitle')).toBe('GAME OVER');
  });

  it('taps on the left, middle and right move the sheet; a bounce scores; a miss stops the game a moment', () => {
    const g = start('A', 6);
    for (let i = 0; i < 80; i++) g.frame();
    g.st.lt = { ...g.st.lt, chance: 0 };
    g.s.on('pointerDown', { x: 0, y: 0, world: [-3.5, 0, 0] });
    expect(g.st.spot).toBe(0);
    g.s.on('pointerDown', { x: 0, y: 0, world: [3.5, 0, 0] });
    expect(g.st.spot).toBe(2);
    g.s.on('pointerDown', { x: 0, y: 0, world: [-0.7, 0, 0] });
    expect(g.st.spot).toBe(1);
    g.st.core.spawn();
    g.tapSpot(0);
    for (let k = 0; k < 4; k++) g.st.core.beat();
    expect(g.st.score).toBe(TUNE.bounce);
    for (let k = 0; k < 4; k++) g.st.core.beat();   // the sheet is still on the left: a miss in the middle
    expect(g.st.misses).toBe(1);
    expect(g.st.freeze).toBeGreaterThan(0);
    expect(g.f.texts).toContain('OUCH!');
  });

  it('misses clear at 200 points; Game B starts on a faster beat; the best is kept per mode', () => {
    const g = start('A', 8);
    for (let i = 0; i < 80; i++) g.frame();
    g.st.misses = 2; g.st.score = 199;
    g.st.lt = { ...g.st.lt, chance: 0 };
    g.st.core.spawn();
    g.tapSpot(0);
    for (let k = 0; k < 4; k++) g.st.core.beat();
    expect(g.st.score).toBe(200);
    expect(g.st.misses).toBe(0);
    expect(levelTune(MODES.B.level).beat).toBeLessThan(levelTune(MODES.A.level).beat);
    const b = botGame('B', 4, 30);
    b.st.spot = -1;
    for (let i = 0; i < 60 * 200 && !b.st.over; i++) b.frame();
    expect(b.st.over).toBe(true);
    expect(b.f.vars.get('bestB')).toBe(b.st.score);
    expect(b.f.vars.get('bestA')).toBe(0);
  });
});

describe('Fire Catch in a game feed', () => {
  it('the preview card plays itself: the sheet runs to each landing with no touches, and touches are ignored', () => {
    const g = start('A', 11);
    g.f.feed.mode = 'preview';
    for (let i = 0; i < 60 * 40 && !g.st.over; i++) {
      g.frame();
      if (i % 45 === 0) {
        const spot = g.st.spot;
        g.tapSpot((spot + 1) % 3);
        g.s.on('swipe', { dirX: 1, dirY: 0 });
        expect(g.st.spot).toBe(spot);
      }
    }
    expect(g.st.saved).toBeGreaterThanOrEqual(5);
    expect(g.st.score).toBeGreaterThan(25);
  });

  it('in play, three missed jumpers end the run on the Results screen (the feed takes it), with no saved best to beat', () => {
    const g = start('A', 5);
    g.f.feed.mode = 'play';
    for (let i = 0; i < 60 * 120 && !g.st.over; i++) g.frame();
    expect(g.st.over).toBe(true);
    for (let i = 0; i < 60 * 3; i++) g.frame();
    expect(g.f.screens.has('Results')).toBe(true);
    expect(g.f.texts).not.toContain('NEW BEST!');
  });

  it('the gallery example carries its feed setup: Play at once in Game A, its own demo, Results end the run, no BEST line', () => {
    const p = EXAMPLES.find((e) => e.id === 'firecatch')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play' }, preview: { scene: 'Play', autoplay: 'none' }, results: { screens: ['Results'] }, score: 'score' });
    expect(p.settings.feed!.palette).toHaveLength(6);
    const best = p.screens.find((s) => s.name === 'Fire HUD')!.elements.find((e) => e.text === 'BEST {best}')!;
    expect(best.showWhen).toEqual({ name: 'feedMode', op: 'eq', value: '' });
  });
});
