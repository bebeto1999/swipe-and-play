/**
 * Pin Pull: every level is well formed (balls start clear of walls, pins and each other, inside
 * the play area, with gold to win); a bot drags the pins of each level's solution out through the
 * real script and fills the pot; doing nothing wins nothing; pulling in the wrong order loses (lava
 * on gold, lava in the pot, gold sent away); water cools a whole lava pile into stone; gold turns
 * grey balls gold; a tap pulls a pin and a sideways drag does not; the project is well formed.
 */
import { describe, expect, it, vi } from 'vitest';
import { BOUNDS, PIN_LEVELS, PIN_PULL_SOURCE, PIN_T, R, WALL, pinPullProject, potSegs, type Seg } from '../src/examples/puzzle/pinpull';
import { EXAMPLES } from '../src/examples';
import { compileScript } from '../src/runtime/scripts';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

type Ball = { k: string; x: number; y: number };
type Pin = { g: number[]; dx: number; dy: number; out: boolean };

function segDist(g: number[], px: number, py: number): number {
  const dx = g[2] - g[0], dy = g[3] - g[1], L2 = dx * dx + dy * dy;
  const t = Math.max(0, Math.min(1, L2 > 0 ? ((px - g[0]) * dx + (py - g[1]) * dy) / L2 : 0));
  return Math.hypot(px - (g[0] + dx * t), py - (g[1] + dy * t));
}

function boot(level: number) {
  const f = fakeGame({ level, progress: '{}' });
  const me = new FakeActor('Level');
  const s = runScript(PIN_PULL_SOURCE, 'Pin pull', f, me, { level: 0 });
  s.start();
  const st = s.state;
  const tick = (sec: number) => { for (let i = 0; i < Math.round(sec * 60); i++) { f.advance(1 / 60); s.update(1 / 60); } };
  tick(1);
  const pins = () => st.pins as Pin[];
  const balls = () => st.balls as Ball[];
  /** Grabs a pin's handle and drags it out along its length, like a finger. */
  const drag = (i: number) => {
    const p = pins()[i];
    const hx = p.g[2] + p.dx * 0.2, hy = p.g[3] + p.dy * 0.2;
    s.on('pointerDown', { x: 0, y: 0, world: [hx, hy, 0] });
    s.on('pointerMove', { x: 0, y: 0, world: [hx + p.dx * 0.2, hy + p.dy * 0.2, 0] });
    s.on('pointerMove', { x: 0, y: 0, world: [hx + p.dx * 0.6, hy + p.dy * 0.6, 0] });
    s.on('pointerUp', { x: 0, y: 0, world: [hx + p.dx * 0.6, hy + p.dy * 0.6, 0] });
  };
  /** Runs until everything is at rest (or the level ends). */
  const settle = () => { for (let t = 0; t < 10 && !st.over; t += 0.1) { tick(0.1); if (st.calm > 0.7) break; } };
  const play = (order: number[]) => { for (const i of order) { if (st.over) break; drag(i); settle(); } tick(2); };
  return { f, s, st, me, tick, pins, balls, drag, settle, play };
}

describe('Pin Pull levels', () => {
  it('has at least twelve levels, growing from one pin to four or more', () => {
    expect(PIN_LEVELS.length).toBeGreaterThanOrEqual(12);
    expect(PIN_LEVELS[0].pins.length).toBe(1);
    expect(Math.max(...PIN_LEVELS.map((L) => L.pins.length))).toBeGreaterThanOrEqual(4);
    for (const k of ['lava', 'water', 'grey']) expect(PIN_LEVELS.some((L) => L.balls.some((b) => b.k === k)), k).toBe(true);
  });

  for (const [i, L] of PIN_LEVELS.entries()) {
    it(`${i + 1} ${L.name}: balls start clear of everything, and the solution uses each pin once`, () => {
      expect(L.balls.some((b) => b.k === 'gold')).toBe(true);
      const solid: Array<{ g: Seg; t: number }> = [...L.walls.map((g) => ({ g, t: WALL })), ...L.pins.map((p) => ({ g: [p.tip[0], p.tip[1], p.end[0], p.end[1]] as Seg, t: PIN_T })), ...potSegs().map((g) => ({ g, t: 0.1 }))];
      for (const b of L.balls) {
        expect(b.x > BOUNDS.left + R && b.x < BOUNDS.right - R && b.y < 6).toBe(true);
        for (const o of solid) expect(segDist(o.g, b.x, b.y)).toBeGreaterThan(R + o.t);
      }
      for (let a = 0; a < L.balls.length; a++) for (let c = a + 1; c < L.balls.length; c++) expect(Math.hypot(L.balls[a].x - L.balls[c].x, L.balls[a].y - L.balls[c].y)).toBeGreaterThan(2 * R);
      expect(new Set(L.solution).size).toBe(L.solution.length);
      for (const p of L.solution) expect(p >= 0 && p < L.pins.length).toBe(true);
      // Pin handles stay on screen.
      for (const p of L.pins) expect(Math.abs(p.end[0])).toBeLessThan(3.4);
    });
  }
});

describe('Pin Pull script, headless', () => {
  for (const [i, L] of PIN_LEVELS.entries()) {
    it(`a bot drags the pins of level ${i + 1} (${L.name}) in the solution order and fills the pot`, () => {
      const b = boot(i + 1);
      b.play(L.solution);
      expect(b.st.over).toBe(true);
      expect(b.f.vars.get('won')).toBe(true);
      expect(b.st.potGold).toBeGreaterThanOrEqual(b.st.need);
      expect(String(b.f.vars.get('resultStars'))).toMatch(/^★★/);
      expect(b.f.screens.has('Results')).toBe(true);
      const progress = JSON.parse(String(b.f.vars.get('progress')));
      expect(progress.s[i]).toBeGreaterThanOrEqual(2);
      expect(b.f.vars.get('canNext')).toBe(i + 1 < PIN_LEVELS.length);
    });
  }

  it('level 1 is won with a full pot and three stars', () => {
    const b = boot(1);
    b.play([0]);
    expect(b.f.vars.get('resultStars')).toBe('★★★');
    expect(b.f.vars.get('gold')).toBe(b.st.total);
    expect(b.f.sounds).toContain('coin');
  });

  it('wins nothing when nobody pulls a pin', () => {
    const b = boot(1);
    b.tick(20);
    expect(b.st.over).toBe(false);
    expect(b.f.vars.get('won')).toBe(false);
    expect(b.st.potGold).toBe(0);
  });

  const lose = (n: string) => PIN_LEVELS.findIndex((L) => L.name === n) + 1;
  it('lava let into the pot loses', () => {
    const b = boot(lose('Pick One'));
    b.play([0]);
    expect(b.f.vars.get('won')).toBe(false);
    expect(b.f.vars.get('resultTitle')).toBe('Lava in the pot!');
    expect(b.f.screens.has('Results')).toBe(true);
  });

  it('lava dropped on gold burns it and loses', () => {
    const b = boot(lose('Lava Above'));
    b.play([0]);
    expect(b.f.vars.get('resultTitle')).toBe('Burnt!');
    expect(b.balls().some((x) => x.k === 'burnt')).toBe(true);
  });

  it('gold sent down the ramp or the detour is lost', () => {
    const a = boot(lose('Wrong Way'));
    a.play([1, 0]);
    expect(a.f.vars.get('won')).toBe(false);
    const d = boot(lose('Detour'));
    d.play([0, 2, 1]);
    expect(d.f.vars.get('won')).toBe(false);
  });

  it('every level with two pins or more (but the grey-ball lesson) can be lost by pulling the wrong one first', () => {
    for (const [i, L] of PIN_LEVELS.entries()) {
      if (L.pins.length < 2 || L.name === 'Shine On') continue;   // Shine On teaches grey balls: any order works
      const wrong = L.pins.map((_, k) => k).filter((k) => k !== L.solution[0]);
      const lost = wrong.some((k) => { const b = boot(i + 1); b.play([k, ...L.solution.filter((x) => x !== k)]); return b.f.vars.get('won') === false; });
      expect(lost, L.name).toBe(true);
    }
  });

  it('water on lava turns the whole lava pile to stone', () => {
    const b = boot(lose('Cool Down'));
    const lavaBefore = b.balls().filter((x) => x.k === 'lava').length;
    expect(lavaBefore).toBeGreaterThan(5);
    b.drag(0);
    b.settle();
    expect(b.st.over).toBe(false);
    expect(b.balls().filter((x) => x.k === 'lava').length).toBe(0);
    expect(b.balls().filter((x) => x.k === 'stone').length).toBeGreaterThan(lavaBefore);
  });

  it('gold turns the grey balls it touches into gold', () => {
    const b = boot(lose('Shine On'));
    b.play(PIN_LEVELS[lose('Shine On') - 1].solution);
    expect(b.balls().filter((x) => x.k === 'grey').length).toBe(0);
    expect(b.st.potGold).toBeGreaterThan(b.balls().length * 0.8);
  });

  it('a tap pulls a pin; a drag across it does not', () => {
    const b = boot(1);
    const p = b.pins()[0];
    const mx = (p.g[0] + p.g[2]) / 2, my = (p.g[1] + p.g[3]) / 2;
    b.s.on('pointerDown', { x: 0, y: 0, world: [mx, my, 0] });
    b.s.on('pointerMove', { x: 0, y: 0, world: [mx - p.dy * 1, my + p.dx * 1, 0] });
    b.s.on('pointerUp', { x: 0, y: 0, world: [mx - p.dy * 1, my + p.dx * 1, 0] });
    expect(p.out).toBe(false);
    b.s.on('pointerDown', { x: 0, y: 0, world: [mx, my, 0] });
    b.s.on('pointerUp', { x: 0, y: 0, world: [mx, my, 0] });
    expect(p.out).toBe(true);
    expect(b.f.vars.get('pinsLeft')).toBe(0);
  });

  it('a tap far from any pin does nothing', () => {
    const b = boot(1);
    b.s.on('pointerDown', { x: 0, y: 0, world: [-3, -2, 0] });
    b.s.on('pointerUp', { x: 0, y: 0, world: [-3, -2, 0] });
    expect(b.pins()[0].out).toBe(false);
  });

  it('Hint points at the next pin of the solution', () => {
    const b = boot(lose('Cool Down'));
    (b.me as unknown as { hint(): void }).hint();
    expect(b.f.texts).toContain('Pull this one');
  });
});

describe('Pin Pull project', () => {
  const p = pinPullProject();

  it('is a listed 2D game with a title, a level select of every level and the play scene', () => {
    const ex = EXAMPLES.find((e) => e.id === 'pinpull');
    expect(ex?.section).toBe('puzzle');
    expect(ex?.mode).toBe('2d');
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Levels', 'Play']);
    const levels = p.scenes.find((s) => s.name === 'Levels')!;
    for (let i = 1; i <= PIN_LEVELS.length; i++) expect(levels.objects.some((o) => o.name === `Level ${i}`)).toBe(true);
    expect(p.variables.find((v) => v.name === 'progress')?.saved).toBe(true);
    for (const n of ['Pin HUD', 'Pause', 'Results', 'Title screen']) expect(p.screens.some((s) => s.name === n), n).toBe(true);
  });

  it('has hidden templates for everything the script spawns, and a Hint button that reaches the script', () => {
    const play = p.scenes.find((s) => s.name === 'Play')!;
    const spawned = new Set([...PIN_PULL_SOURCE.matchAll(/game\.spawn\("([^"]+)"/g)].map((m) => m[1]));
    expect([...spawned].sort()).toEqual(['Ball', 'Pin', 'Pin handle', 'Wall']);
    for (const n of spawned) expect(play.objects.find((o) => o.name === n)?.visible, n).toBe(false);
    const hud = p.screens.find((s) => s.name === 'Pin HUD')!;
    expect(hud.elements.some((e) => e.actions?.some((a) => a.type === 'callScript' && a.params.target === 'Level' && a.params.method === 'hint'))).toBe(true);
    expect(play.objects.some((o) => o.name === 'Level' && o.behaviours.length === 1)).toBe(true);
    for (const s of p.scripts) expect(compileScript(s).error, s.name).toBeUndefined();
  });
});

describe('Pin Pull in a game feed', () => {
  function bootIn(mode: 'play' | 'preview', level: number) {
    const f = fakeGame({ level, progress: '{}' });
    f.feed.mode = mode;
    const s = runScript(PIN_PULL_SOURCE, 'Pin pull', f, new FakeActor('Level'), { level: 0 });
    s.start();
    const tick = (sec: number) => { for (let i = 0; i < Math.round(sec * 60); i++) { f.advance(1 / 60); s.update(1 / 60); } };
    return { f, s, st: s.state, tick };
  }

  for (const level of [2, 3, 4, 5]) it(`the preview card plays itself: it pulls level ${level}'s pins in order and wins it, touches do nothing`, () => {
    // The preview picks one of levels 2 to 5 at random: pick this one.
    const pickLevel = vi.spyOn(Math, 'random').mockReturnValue((level - 2) / 4 + 0.01);
    const b = bootIn('preview', 1);
    pickLevel.mockRestore();
    expect(b.st.levelNo).toBe(level);
    const p = b.st.pins[0];
    b.s.on('pointerDown', { x: 0, y: 0, world: [p.g[2] + p.dx * 0.2, p.g[3] + p.dy * 0.2, 0] });
    b.s.on('pointerUp', { x: 0, y: 0, world: [p.g[2] + p.dx * 0.2, p.g[3] + p.dy * 0.2, 0] });
    expect(b.st.pulled).toEqual([]);
    for (let t = 0; t < 30 && !b.st.over; t++) b.tick(1);
    expect(b.st.pulled).toEqual(b.st.L.solution);
    expect(b.f.vars.get('won')).toBe(true);
    b.tick(2);
    expect(b.f.screens.has('Results')).toBe(true);
  });

  it('a release the feed took (a vertical swipe off a pin) pulls nothing; a tap still does', () => {
    const b = bootIn('play', 1);
    b.tick(1);
    const p = b.st.pins[0], w = [p.g[2] + p.dx * 0.2, p.g[3] + p.dy * 0.2, 0];
    b.s.on('pointerDown', { x: 0, y: 0, world: w });
    b.s.on('pointerUp', { x: 0, y: 0, world: w, cancelled: true });
    b.tick(0.5);
    expect(b.st.pulled).toEqual([]);
    b.s.on('pointerDown', { x: 0, y: 0, world: w });
    b.s.on('pointerUp', { x: 0, y: 0, world: w });
    expect(b.st.pulled).toEqual([0]);
  });

  it('the gallery example carries its feed setup: level 1 at once, its own demo, the levels chain and the gold adds up', () => {
    const p = EXAMPLES.find((e) => e.id === 'pinpull')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play', set: { level: 1 } }, preview: { scene: 'Play', autoplay: 'none' }, results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true }, score: 'gold' });
    const restart = p.screens.find((s) => s.name === 'Pin HUD')!.elements.find((e) => e.text === '↻ Restart')!;
    expect(restart.showWhen).toEqual({ name: 'feedMode', op: 'eq', value: '' });
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
