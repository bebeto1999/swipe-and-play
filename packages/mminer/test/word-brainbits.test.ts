/**
 * Brain Bits, headless: each of the five mini-games played well scores and raises its skill, played
 * badly or not at all scores nothing; the daily workout picks three games by the date and runs them
 * one after another into the summary, counting the workout and the day streak; the Brain score is
 * the average of the skills and grows.
 */
import { describe, expect, it } from 'vitest';
import {
  BRAIN_GAMES, BRAIN_MENU_SOURCE, BB_LAYOUT, BB_MENU_LAYOUT, COLOUR_CLASH_SOURCE, MEMORY_GRID_SOURCE, PATTERN_RECALL_SOURCE, QUICK_SUMS_SOURCE,
  SPEED_SORT_SOURCE, WORKOUT_SOURCE, brainBitsProject,
} from '../src/examples/word/brainbits';
import { EXAMPLES } from '../src/examples';
import { projectProblems } from './helpers/project-check';
import { FakeActor, fakeGame, runScript, type FakeGame } from './helpers/fake-game';

const DAY = 20800;
const MENU_SOURCE = BRAIN_MENU_SOURCE.replace('__MENU_LAYOUT__', JSON.stringify(BB_MENU_LAYOUT));

function run(source: string, name: string, f: FakeGame, settings: Record<string, number> = {}) {
  const me = new FakeActor('Coach') as FakeActor & Record<string, () => void>;
  const s = runScript(source, name, f, me, { seed: 9, day: DAY, ...settings });
  s.start();
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  const wait = (sec: number) => { for (let i = 0; i < Math.round(sec * 60); i++) frame(); };
  return { f, s, st: s.state, me, frame, wait };
}
const fresh = (vars: Record<string, number | string | boolean> = {}) => fakeGame({ brain: '{}', inSession: false, session: '', sessionStep: 0, sessionScores: '', ...vars });
const brainOf = (f: FakeGame) => JSON.parse(String(f.vars.get('brain')));

type Play = (g: ReturnType<typeof run>, good: boolean) => void;
const PLAYERS: Record<string, { source: string; name: string; play: Play; good: number }> = {
  color: {
    source: COLOUR_CLASH_SOURCE, name: 'Colour clash', good: 600,
    play: (g, good) => { g.wait(1.7); while (!g.st.over) { const m = g.st.core.match(); g.st.core.answer(good ? m : !m); g.wait(0.6); } },
  },
  sums: {
    source: QUICK_SUMS_SOURCE, name: 'Quick sums', good: 500,
    play: (g, good) => { g.wait(1.7); while (!g.st.over) { const r = g.st.core.right(); g.st.core.pick(good ? r : (r + 1) % 4); g.wait(0.9); } },
  },
  grid: {
    source: MEMORY_GRID_SOURCE, name: 'Memory grid', good: 400,
    play: (g, good) => {
      for (let guard = 0; guard < 20000 && !g.st.over; guard++) {
        if (g.st.core.phase() === 'recall') {
          const lit: number[] = g.st.core.lit();
          if (good) for (const k of lit) g.st.core.tap(k);
          else { const miss = [...Array(g.st.core.size()).keys()].find((k) => !lit.includes(k))!; g.st.core.tap(miss); }
        }
        g.frame();
      }
    },
  },
  sort: {
    source: SPEED_SORT_SOURCE, name: 'Speed sort', good: 600,
    play: (g, good) => { g.wait(1.7); while (!g.st.over) { const l = g.st.core.goesLeft(); g.st.core.sort(good ? l : !l); g.wait(0.5); } },
  },
  simon: {
    source: PATTERN_RECALL_SOURCE, name: 'Pattern recall', good: 300,
    play: (g, good) => {
      for (let guard = 0; guard < 40000 && !g.st.over; guard++) {
        if (g.st.core.phase() === 'play') {
          const seq: number[] = g.st.core.seq();
          if (good) for (const p of seq) g.st.core.press(p);
          else g.st.core.press((seq[0] + 1) % 4);
        }
        g.frame();
      }
    },
  },
};

describe('Brain Bits mini-games, headless', () => {
  for (const G of BRAIN_GAMES) {
    const P = PLAYERS[G.id];
    it(`${G.name}: playing well scores and raises ${G.skill}`, () => {
      const g = run(P.source, P.name, fresh());
      P.play(g, true);
      expect(g.st.over).toBe(true);
      expect(g.st.score).toBeGreaterThanOrEqual(P.good);
      const b = brainOf(g.f);
      expect(b.skills[G.id]).toBeGreaterThan(100);
      expect(b.best[G.id]).toBe(g.st.score);
      expect(g.f.vars.get('brainScore')).toBe(Math.round(b.skills[G.id] / 5));
      g.wait(1.5);
      expect(g.f.screens.has('Results')).toBe(true);
      expect(String(g.f.vars.get('resultStars'))).toMatch(/★★/);
    });

    it(`${G.name}: playing badly or not at all scores nothing`, () => {
      const bad = run(P.source, P.name, fresh());
      P.play(bad, false);
      expect(bad.st.over).toBe(true);
      expect(bad.st.score).toBe(0);
      expect(brainOf(bad.f).skills[G.id]).toBe(0);
      if (G.id === 'grid' || G.id === 'simon') return;   // round games wait for the player
      const idle = run(P.source, P.name, fresh());
      idle.wait(60);
      expect(idle.st.over).toBe(true);
      expect(idle.st.score).toBe(0);
    });
  }

  it('the round games do not end while the player waits', () => {
    for (const id of ['grid', 'simon']) {
      const g = run(PLAYERS[id].source, PLAYERS[id].name, fresh());
      g.wait(60);
      expect(g.st.over).toBe(false);
      expect(g.st.score).toBe(0);
    }
  });

  it('a skill grows with a better score and only nudges up with a worse one', () => {
    const f = fresh({ brain: JSON.stringify({ skills: { color: 500 }, best: { color: 700 } }) });
    const g = run(COLOUR_CLASH_SOURCE, 'Colour clash', f);
    PLAYERS.color.play(g, true);
    const after = brainOf(f).skills.color;
    expect(after).toBeGreaterThan(500);
    const f2 = fresh({ brain: JSON.stringify({ skills: { color: 900 } }) });
    const g2 = run(COLOUR_CLASH_SOURCE, 'Colour clash', f2, { seconds: 5 });
    PLAYERS.color.play(g2, true);
    expect(brainOf(f2).skills.color).toBe(902);
  });

  it('sums get harder as the level rises and the four answers are different', () => {
    const g = run(QUICK_SUMS_SOURCE, 'Quick sums', fresh());
    for (let lv = 1; lv <= 6; lv++) for (let seed = 1; seed < 30; seed++) {
      const p = g.st.core.problem(lv, seed);
      expect(new Set(p.choices).size).toBe(4);
      expect(p.choices).toContain(p.ans);
      expect(p.ans).toBeGreaterThanOrEqual(0);
      expect(Number.isInteger(p.ans)).toBe(true);
    }
    expect(g.st.core.problem(1, 3).ans).toBeLessThanOrEqual(18);
  });
});

describe('Brain Bits workout', () => {
  it('today\'s workout is three different games, the same all day', () => {
    const f = fresh();
    const m = run(MENU_SOURCE, 'Brain menu', f);
    const today = m.st.core.today();
    expect(new Set(today).size).toBe(3);
    expect(run(MENU_SOURCE, 'Brain menu', fresh()).st.core.today()).toEqual(today);
    const days = new Set<string>();
    for (let d = 0; d < 10; d++) days.add(run(MENU_SOURCE, 'Brain menu', fresh(), { day: DAY + d }).st.core.today().join());
    expect(days.size).toBeGreaterThan(3);
  });

  it('runs three games in a row into the summary and counts the workout and streak', () => {
    const f = fresh({ brain: JSON.stringify({ lastDay: DAY - 1, streak: 4 }) });
    const menu = run(MENU_SOURCE, 'Brain menu', f);
    const today: string[] = menu.st.core.today();
    menu.me.startWorkout();
    expect(f.vars.get('inSession')).toBe(true);
    expect(f.scene.go).toBe(BRAIN_GAMES.find((g) => g.id === today[0])!.scene);
    today.forEach((id, k) => {
      const P = PLAYERS[id];
      const g = run(P.source, P.name, f);
      P.play(g, true);
      expect(f.vars.get('sessionStep')).toBe(k + 1);
      f.scene.go = null;
      g.me.next();
      expect(f.scene.go).toBe(k < 2 ? BRAIN_GAMES.find((x) => x.id === today[k + 1])!.scene : 'Workout');
      if (k < 2) expect(String(f.vars.get('nextLabel'))).toContain('Next:');
      else expect(f.vars.get('nextLabel')).toBe('Workout results ▶');
    });
    const b = brainOf(f);
    expect(b.sessions).toBe(1);
    expect(b.streak).toBe(5);
    expect(b.lastDay).toBe(DAY);
    expect(String(f.vars.get('sessionScores')).split(',').length).toBe(3);
    const w = run(WORKOUT_SOURCE, 'Workout summary', f);
    void w;
    expect(Number(f.vars.get('brainScore'))).toBeGreaterThan(0);
    expect(String(f.vars.get('brainGain'))).toMatch(/^\+\d+/);
    expect(f.vars.get('dayStreak')).toBe(5);
  });

  it('free play from a menu card plays one game outside the workout', () => {
    const f = fresh();
    const m = run(MENU_SOURCE, 'Brain menu', f);
    m.s.on('pointerDown', { x: 0, y: 0, world: [0, BB_MENU_LAYOUT.cardY0 - 2 * BB_MENU_LAYOUT.cardPitch, 0] });
    m.wait(0.3);
    expect(f.scene.go).toBe(BRAIN_GAMES[2].scene);
    expect(f.vars.get('inSession')).toBe(false);
    const g = run(PLAYERS.grid.source, PLAYERS.grid.name, f);
    PLAYERS.grid.play(g, true);
    expect(brainOf(f).sessions).toBe(0);
    f.scene.go = null;
    g.me.next();
    expect(f.scene.go).toBe('Menu');
  });

  it('is in the gallery with a scene per game, a menu and a workout summary', () => {
    expect(EXAMPLES.find((e) => e.id === 'brainbits')?.section).toBe('word');
    const p = brainBitsProject();
    expect(projectProblems(p)).toEqual([]);
    // Every object a script looks up by a fixed name is in the project.
    const names = new Set(p.scenes.flatMap((sc) => sc.objects.map((o) => o.name)));
    for (const sc of p.scripts) for (const m of sc.source.matchAll(/game\.find\("([^"]+)"\)/g)) expect(names.has(m[1]), `${sc.name} looks up "${m[1]}"`).toBe(true);
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', ...BRAIN_GAMES.map((g) => g.scene), 'Workout']);
    for (const g of BRAIN_GAMES) expect(p.scenes.find((s) => s.name === g.scene)!.objects.filter((o) => o.name === 'Coach').length).toBe(1);
  });
});

describe('Brain Bits in a game feed', () => {
  it('the preview card plays Colour Clash by itself, mostly right, and ignores touches', () => {
    const f = fresh();
    f.feed.mode = 'preview';
    const g = run(COLOUR_CLASH_SOURCE, 'Colour clash', f);
    g.wait(3);
    const answered = g.st.right + g.st.wrong;
    expect(answered).toBeGreaterThan(0);
    g.s.on('pointerDown', { x: 0, y: 0, world: [BB_LAYOUT.yesX, BB_LAYOUT.btnY, 0] });
    g.s.on('keyDown', 'ArrowLeft');
    expect(g.st.right + g.st.wrong).toBe(answered);
    g.wait(46);
    expect(g.st.over).toBe(true);
    expect(g.st.right).toBeGreaterThan(g.st.wrong * 3);
    expect(g.st.score).toBeGreaterThan(300);
    g.wait(1.5);
    expect(g.f.screens.has('Results')).toBe(true);
  });

  it('in play the run is one 45-second round that ends on the results', () => {
    const f = fresh();
    f.feed.mode = 'play';
    const g = run(COLOUR_CLASH_SOURCE, 'Colour clash', f);
    g.wait(20);
    expect(g.st.right + g.st.wrong).toBe(0);
    g.s.on('pointerDown', { x: 0, y: 0, world: [g.st.core.match() ? BB_LAYOUT.yesX : BB_LAYOUT.noX, BB_LAYOUT.btnY, 0] });
    expect(g.f.vars.get('score')).toBe(10);
    g.wait(28);
    expect(g.st.over).toBe(true);
    expect(g.f.screens.has('Results')).toBe(true);
  });

  it('the gallery example carries its feed setup', () => {
    const p = EXAMPLES.find((e) => e.id === 'brainbits')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Colour Clash' }, preview: { scene: 'Colour Clash', autoplay: 'none' }, results: { screens: ['Results'] }, score: 'score', length: 'short' });
    expect(p.scenes.some((s) => s.name === 'Colour Clash')).toBe(true);
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
