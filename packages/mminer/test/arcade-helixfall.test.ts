/**
 * Helix Fall: the Helix tower script, run headless. Fifteen levels that are well formed (a gap on
 * every floor, no red on the first floors of level 1, taller towers and more red later); a bot that
 * only drags sideways turns each gap under the ball and clears every level with three stars; a
 * player who never touches the screen never clears a level; red ends a level, the fireball smashes
 * whatever it lands on (red too), dragging turns the tower, results and progress are recorded.
 */
import { describe, expect, it } from 'vitest';
import { HELIX, HELIX_LEVELS, HELIX_SOURCE, helixFallProject } from '../src/examples/arcade/helixfall';
import { EXAMPLES } from '../src/examples';
import { compileScript } from '../src/runtime/scripts';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

const SECT = 360 / HELIX.sectors;

function start(level: number, vars: Record<string, number | string | boolean> = {}) {
  const f = fakeGame({ level, progress: '{}', ...vars });
  for (const n of ['Ball', 'Sun light', 'Backdrop', 'Glow', 'Goal', 'Goal ring', 'Pole']) f.named.set(n, new FakeActor(n));
  const s = runScript(HELIX_SOURCE, 'Helix tower', f, new FakeActor('Tower'), { level: 0 });
  s.start();
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  return { f, s, st: s.state, frame };
}

const sectorAt = (deg: number) => Math.floor((((deg % 360) + 360) % 360) / SECT) % HELIX.sectors;

/** Drags so the centre of the next floor's nearest gap comes under the ball (at most 70 px a frame). */
function steer(g: ReturnType<typeof start>, x: { v: number }) {
  const { st, s } = g;
  if (st.next >= st.floors.length) return;
  const kinds: string[] = st.floors[st.next];
  let best = 999;
  for (let i = 0; i < kinds.length; i++) {
    if (kinds[i] !== 'gap') continue;
    let d = (i + 0.5) * SECT - (((st.ang % 360) + 360) % 360);
    while (d > 180) d -= 360; while (d < -180) d += 360;
    if (Math.abs(d) < Math.abs(best)) best = d;
  }
  if (Math.abs(best) < 2) return;
  const dx = Math.max(-70, Math.min(70, -best / HELIX.sens));
  x.v += dx;
  s.on('pointerMove', { x: x.v, y: 500 });
}

function play(level: number, bot: boolean, seconds = 60) {
  const g = start(level);
  const x = { v: 195 };
  g.s.on('pointerDown', { x: x.v, y: 500 });
  for (let i = 0; i < 60 * seconds && !g.st.over; i++) { if (bot) steer(g, x); g.frame(); }
  return g;
}

describe('Helix Fall levels', () => {
  it('has fifteen levels that grow taller and redder, each floor with a gap and level 1 gentle at the top', () => {
    const levels = Array.from({ length: HELIX_LEVELS }, (_, i) => start(i + 1).st.floors as string[][]);
    expect(levels.length).toBe(15);
    for (const [i, floors] of levels.entries()) {
      for (const kinds of floors) {
        expect(kinds.length).toBe(HELIX.sectors);
        expect(kinds.filter((k) => k === 'gap').length, `level ${i + 1}`).toBeGreaterThanOrEqual(2);
        expect(kinds.filter((k) => k === 'solid').length).toBeGreaterThan(6);
      }
      if (i > 0) expect(floors.length).toBeGreaterThan(levels[i - 1].length);
    }
    for (const kinds of levels[0].slice(0, 3)) expect(kinds).not.toContain('red');
    const reds = (fl: string[][]) => fl.flat().filter((k) => k === 'red').length / fl.length;
    expect(reds(levels[14])).toBeGreaterThan(reds(levels[0]) * 2);
    // Same layout every time.
    expect(start(4).st.floors).toEqual(levels[3]);
  });
});

describe('Helix tower script, headless', () => {
  for (let n = 1; n <= HELIX_LEVELS; n++) {
    it(`a bot that only drags sideways clears level ${n} with three stars`, () => {
      const g = play(n, true);
      expect(g.st.over).toBe(true);
      expect(g.st.won, `level ${n}: ${g.st.passed}/${g.st.floors.length}`).toBe(true);
      expect(g.st.passed).toBe(g.st.floors.length);
      expect(g.f.vars.get('progressPct')).toBe(100);
      const progress = JSON.parse(String(g.f.vars.get('progress')));
      expect(progress.s[n - 1]).toBe(3);
      expect(g.f.vars.get('canNext')).toBe(n < HELIX_LEVELS);
      g.f.advance(2);
      expect(g.f.screens.has('Results')).toBe(true);
    });
  }

  it('a player who never touches the screen never clears a level', () => {
    for (const n of [1, 5, 12]) {
      const g = start(n);
      for (let i = 0; i < 60 * 40 && !g.st.over; i++) g.frame();
      expect(g.st.won).toBe(false);
      expect(g.st.passed).toBeLessThan(g.st.floors.length);
    }
  });

  it('dragging right turns the tower under the ball; a solid floor bounces the ball', () => {
    const g = start(1);
    g.s.on('pointerDown', { x: 100, y: 500 });
    g.s.on('pointerMove', { x: 140, y: 500 });
    expect(g.st.ang).toBeCloseTo(-40 * HELIX.sens, 6);
    g.s.on('pointerUp', { x: 140, y: 500 });
    g.s.on('pointerMove', { x: 300, y: 500 });                 // no finger down: nothing turns
    expect(g.st.ang).toBeCloseTo(-40 * HELIX.sens, 6);
    // Make the floor under the ball solid and let it land.
    g.st.floors[0][sectorAt(g.st.ang)] = 'solid';
    for (let i = 0; i < 60 && g.st.bounces === 0; i++) g.frame();
    expect(g.st.bounces).toBe(1);
    expect(g.st.vy).toBeGreaterThan(0);
    expect(g.st.combo).toBe(0);
    expect(g.f.spawned.some((a) => a.name.startsWith('Splat'))).toBe(true);
  });

  it('landing on red ends the level', () => {
    const g = start(3);
    g.st.floors[0][sectorAt(g.st.ang)] = 'red';
    for (let i = 0; i < 60; i++) g.frame();
    expect(g.st.over).toBe(true);
    expect(g.st.won).toBe(false);
    expect(g.f.vars.get('resultTitle')).toBe('Hit the red!');
    g.f.advance(2);
    expect(g.f.screens.has('Results')).toBe(true);
    expect(JSON.parse(String(g.f.vars.get('progress') || '{}')).s?.[2] ?? 0).toBe(0);
  });

  it('three floors in a row light the fireball, which smashes the next platform, red or not', () => {
    const g = start(6);
    // Open the first three floors under the ball, make the fourth red.
    const at = sectorAt(g.st.ang);
    for (let k = 0; k < 3; k++) g.st.floors[k][at] = 'gap';
    g.st.floors[3][at] = 'red';
    for (let i = 0; i < 60 * 3 && g.st.next < 4; i++) g.frame();
    expect(g.st.over).toBe(false);
    expect(g.st.smashes).toBe(1);
    expect(g.st.next).toBe(4);
    expect(g.st.fire).toBe(false);                           // spent on the smash
    expect(g.f.texts).toContain('FIRE!');
    expect(g.f.sounds).toContain('smash');
    // Points grow with the drop: level × drop count.
    expect(g.st.score).toBe(6 * 1 + 6 * 2 + 6 * 3 + (6 * 4 + 12));
  });

  it('opens the next level and shows the level number', () => {
    const g = play(1, true);
    expect(g.f.vars.get('nextLevel')).toBe(2);
    const again = start(2, { progress: String(g.f.vars.get('progress')) });
    expect(again.st.level).toBe(2);
    expect(again.f.vars.get('floorsTotal')).toBe(again.st.floors.length);
  });
});

describe('Helix Fall project', () => {
  const p = helixFallProject();
  it('is listed in the arcade section as a 3D level game', () => {
    const ex = EXAMPLES.find((e) => e.id === 'helixfall');
    expect(ex?.section).toBe('arcade');
    expect(ex?.mode).toBe('3d');
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Levels', 'Play']);
  });
  it('has every object and template the script uses', () => {
    const play = p.scenes.find((s) => s.name === 'Play')!;
    for (const n of ['Segment', 'Danger segment', 'Splat']) expect(play.objects.find((o) => o.name === n)?.visible, n).toBe(false);
    for (const n of ['Ball', 'Sun light', 'Backdrop', 'Glow', 'Goal', 'Goal ring', 'Pole', 'Tower']) expect(play.objects.some((o) => o.name === n), n).toBe(true);
    expect(play.objects.find((o) => o.name === 'Ball')!.behaviours[0].ref).toBe('trail');
  });
  it('compiles', () => { for (const s of p.scripts) expect(compileScript(s).error).toBeUndefined(); });
});

describe('Helix Fall in a game feed', () => {
  it('the preview card turns the tower by itself and clears level 1, ignoring touches', () => {
    const g = start(1);
    g.f.feed.mode = 'preview';
    for (let i = 0; i < 60 * 60 && !g.st.over; i++) {
      g.frame();
      if (i % 25 === 0) { g.s.on('pointerDown', { x: 100, y: 400 }); g.s.on('pointerMove', { x: 300, y: 400 }); g.s.on('pointerUp', { x: 300, y: 400 }); }
    }
    expect(g.st.over).toBe(true);
    expect(g.st.won).toBe(true);
    expect(g.f.vars.get('canNext')).toBe(true);
  });

  it('the gallery example chains its levels in a feed run and adds the points up', () => {
    const f = EXAMPLES.find((e) => e.id === 'helixfall')!.make().settings.feed!;
    expect(f).toMatchObject({ play: { scene: 'Play', set: { level: 1 } }, results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true }, score: 'score' });
  });
});
