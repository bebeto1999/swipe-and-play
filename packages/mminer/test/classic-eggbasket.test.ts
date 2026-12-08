/**
 * Egg Basket, headless: the Egg basket script on the fake game. A bot that holds the basket under
 * the next egg to drop catches them all and climbs levels; a player who never taps breaks three eggs
 * and the game ends with whatever the starting corner caught; taps pick the corner by screen
 * quarter, eggs roll one notch a beat and never drop two on one beat, misses clear at 200 points and
 * Game B starts on a faster beat.
 */
import { describe, expect, it } from 'vitest';
import { CATCH, EGG_AT, EGG_BASKET_SOURCE, MODES, NOTCHES, TUNE, eggBasketProject, levelTune } from '../src/examples/classic/eggbasket';
import { EXAMPLES } from '../src/examples';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

interface Egg { chute: number; notch: number }

function start(mode: 'A' | 'B' = 'A', seed = 7, vars: Record<string, number | string | boolean> = {}) {
  const f = fakeGame({ gameMode: mode, bestA: 0, bestB: 0, ...vars });
  const play = eggBasketProject().scenes.find((s) => s.name === 'Play')!;
  for (const o of play.objects) if (!f.named.has(o.name)) { const a = new FakeActor(o.name, o.position); a.visible = o.visible; f.named.set(o.name, a); }
  const s = runScript(EGG_BASKET_SOURCE, 'Egg basket', f, new FakeActor('Hen house'), { seed });
  s.start();
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  const tapCorner = (c: number) => s.on('pointerDown', { x: 0, y: 0, world: [CATCH[c][0] * 1.5, CATCH[c][1], 0] });
  return { f, s, st: s.state, frame, tapCorner };
}

function botGame(mode: 'A' | 'B', seed: number, seconds: number) {
  const g = start(mode, seed);
  for (let i = 0; i < 60 * seconds && !g.st.over; i++) {
    g.frame();
    const next = (g.st.eggs as Egg[]).slice().sort((a, b) => b.notch - a.notch)[0];
    if (next && next.notch === NOTCHES - 1 && g.st.at !== next.chute) g.tapCorner(next.chute);
  }
  return g;
}

describe('Egg Basket', () => {
  it('is in the gallery under Classic handheld, with ghost notches, four baskets and a pool of eggs', () => {
    const ex = EXAMPLES.find((e) => e.id === 'eggbasket')!;
    expect(ex.section).toBe('classic');
    const p = eggBasketProject();
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Play']);
    const play = p.scenes.find((s) => s.name === 'Play')!;
    for (let c = 1; c <= 4; c++) for (let n = 1; n <= NOTCHES; n++) expect(play.objects.some((o) => o.name === `Egg ghost ${c}-${n}`)).toBe(true);
    for (let c = 1; c <= 4; c++) expect(play.objects.some((o) => o.name === `Basket ${c}`)).toBe(true);
    for (let i = 1; i <= TUNE.pool; i++) expect(play.objects.some((o) => o.name === `Egg ${i}` && !o.visible)).toBe(true);
  });

  it('the chutes slope down toward the middle and end above their catch points', () => {
    EGG_AT.forEach((list, c) => {
      for (let n = 1; n < list.length; n++) { expect(list[n][1]).toBeLessThan(list[n - 1][1]); expect(Math.abs(list[n][0])).toBeLessThan(Math.abs(list[n - 1][0])); }
      expect(Math.sign(list[0][0])).toBe(Math.sign(CATCH[c][0]));
      expect(CATCH[c][1]).toBeLessThan(list[list.length - 1][1]);
      for (const [x] of list) expect(Math.abs(x)).toBeLessThan(4.2);
    });
  });

  for (const [mode, seed] of [['A', 3], ['A', 9], ['B', 4], ['B', 12]] as const) {
    it(`a bot that holds the basket under the next egg catches them all (Game ${mode}, seed ${seed})`, () => {
      const g = botGame(mode, seed, 150);
      expect(g.st.misses).toBe(0);
      expect(g.st.caught).toBeGreaterThan(mode === 'A' ? 70 : 120);
      expect(g.st.score).toBe(g.st.caught);
      expect(g.st.level).toBeGreaterThan(MODES[mode].level + 5);
    });
  }

  it('two eggs never drop on the same beat', () => {
    const g = start('B', 33);
    for (let i = 0; i < 60 * 60 && !g.st.over; i++) {
      g.frame();
      const last = (g.st.eggs as Egg[]).filter((e) => e.notch === NOTCHES - 1);
      expect(last.length).toBeLessThanOrEqual(1);
      if (last[0] && g.st.at !== last[0].chute) g.tapCorner(last[0].chute);
    }
  });

  it('a player who never taps breaks three eggs and the game ends', () => {
    const g = start('A', 5);
    for (let i = 0; i < 60 * 120 && !g.st.over; i++) g.frame();
    expect(g.st.over).toBe(true);
    expect(g.st.misses).toBe(3);
    expect(g.st.score).toBeLessThan(15);
    for (let i = 0; i < 60 * 3; i++) g.frame();
    expect(g.f.screens.has('Results')).toBe(true);
  });

  it('taps pick the corner by screen quarter; an egg rolls one notch a beat into the basket or onto the floor', () => {
    const g = start('A', 6);
    for (let i = 0; i < 80; i++) g.frame();
    for (const [x, y, c] of [[-2, 5, 0], [-2, -4, 1], [2, 5, 2], [2, -4, 3]] as const) { g.s.on('pointerDown', { x: 0, y: 0, world: [x, y, 0] }); expect(g.st.at).toBe(c); }
    expect(g.f.named.get('Basket 4')!.visible).toBe(true);
    expect(g.f.named.get('Basket 1')!.visible).toBe(false);
    g.st.lt = { ...g.st.lt, chance: 0 };
    g.st.eggs.length = 0;
    for (const sl of g.st.pool) sl.used = false;
    g.st.rnd = () => 0.99;   // lays in the last free chute: bottom right
    g.st.lt.chance = 1; g.st.lt.max = 1;
    g.st.core.lay();
    g.st.lt.chance = 0;
    expect((g.st.eggs as Egg[])[0].chute).toBe(3);
    for (let k = 0; k < NOTCHES - 1; k++) { g.st.core.beat(); expect((g.st.eggs as Egg[])[0].notch).toBe(k + 1); }
    g.st.core.beat();
    expect(g.st.score).toBe(1);
    g.st.core.lay();
    g.st.core.holdAt(0);
    for (let k = 0; k < NOTCHES; k++) g.st.core.beat();
    expect(g.st.misses).toBe(1);
    expect(g.f.texts).toContain('CRACK!');
  });

  it('misses clear at 200 points; Game B starts faster; the best is kept per mode', () => {
    const g = start('A', 8);
    for (let i = 0; i < 80; i++) g.frame();
    g.st.misses = 2; g.st.score = 199;
    g.st.lt = { ...g.st.lt, chance: 0 };
    g.st.lt.max = 8; g.st.lt.chance = 1;
    g.st.core.lay();
    g.st.lt.chance = 0;
    g.st.core.holdAt((g.st.eggs as Egg[])[0].chute);
    for (let k = 0; k < NOTCHES; k++) g.st.core.beat();
    expect(g.st.score).toBe(200);
    expect(g.st.misses).toBe(0);
    expect(levelTune(MODES.B.level).beat).toBeLessThan(levelTune(MODES.A.level).beat);
    const b = botGame('B', 4, 20);
    for (let i = 0; i < 60 * 200 && !b.st.over; i++) b.frame();
    expect(b.st.over).toBe(true);
    expect(b.f.vars.get('bestB')).toBe(b.st.score);
    expect(b.f.vars.get('bestA')).toBe(0);
  });
});

describe('Egg Basket in a game feed', () => {
  it('the preview card plays itself: the basket catches eggs with no touches, and touches are ignored', () => {
    const g = start('A', 11);
    g.f.feed.mode = 'preview';
    for (let i = 0; i < 60 * 40 && !g.st.over; i++) {
      g.frame();
      if (i % 45 === 0) { const at = g.st.at; g.tapCorner((at + 1) % 4); expect(g.st.at).toBe(at); }
    }
    expect(g.st.caught).toBeGreaterThan(12);
    expect(g.st.score).toBe(g.st.caught);
  });

  it('in play, three broken eggs end the run on the Results screen (the feed takes it), with no saved best to beat', () => {
    const g = start('A', 5);
    g.f.feed.mode = 'play';
    for (let i = 0; i < 60 * 120 && !g.st.over; i++) g.frame();
    expect(g.st.over).toBe(true);
    for (let i = 0; i < 60 * 3; i++) g.frame();
    expect(g.f.screens.has('Results')).toBe(true);
    expect(g.f.texts).not.toContain('NEW BEST!');
  });

  it('the gallery example carries its feed setup: Play at once in Game A, its own demo, Results end the run, no BEST line', () => {
    const p = EXAMPLES.find((e) => e.id === 'eggbasket')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play' }, preview: { scene: 'Play', autoplay: 'none' }, results: { screens: ['Results'] }, score: 'score' });
    expect(p.settings.feed!.palette).toHaveLength(6);
    expect(p.variables.find((v) => v.name === 'gameMode')!.value).toBe('A');
    const best = p.screens.find((s) => s.name === 'Egg HUD')!.elements.find((e) => e.text === 'BEST {best}')!;
    expect(best.showWhen).toEqual({ name: 'feedMode', op: 'eq', value: '' });
  });
});
