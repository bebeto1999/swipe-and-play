/**
 * Number Place, headless: the generator's puzzles are valid with exactly one solution (checked by an
 * independent solver here) and keep fewer clues as the difficulty rises; a bot tapping cells and the
 * pad fills the grid and wins with three stars; three wrong numbers lose; notes, undo, erase and
 * hints behave; doing nothing solves nothing.
 */
import { describe, expect, it } from 'vitest';
import { DIFFICULTY, FEED_CLUES, HINTS, NUMBER_PLACE_SOURCE, numberPlaceProject } from '../src/examples/word/numberplace';
import { EXAMPLES } from '../src/examples';
import { projectProblems } from './helpers/project-check';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

/** Counts solutions (up to `limit`) by plain backtracking: an independent check of the script's solver. */
function countSolutions(g: number[], limit = 2): number {
  const a = g.slice();
  let n = 0;
  const ok = (i: number, d: number) => {
    const r = Math.floor(i / 9), c = i % 9;
    for (let k = 0; k < 9; k++) if (a[r * 9 + k] === d || a[k * 9 + c] === d) return false;
    const br = r - (r % 3), bc = c - (c % 3);
    for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) if (a[(br + y) * 9 + bc + x] === d) return false;
    return true;
  };
  const go = (): boolean => {
    const i = a.indexOf(0);
    if (i < 0) { n++; return n >= limit; }
    for (let d = 1; d <= 9; d++) if (ok(i, d)) { a[i] = d; if (go()) return true; a[i] = 0; }
    return false;
  };
  go();
  return n;
}

function validSolution(s: number[]): boolean {
  for (let k = 0; k < 9; k++) {
    const row = new Set<number>(), col = new Set<number>(), box = new Set<number>();
    for (let j = 0; j < 9; j++) {
      row.add(s[k * 9 + j]); col.add(s[j * 9 + k]);
      box.add(s[(Math.floor(k / 3) * 3 + Math.floor(j / 3)) * 9 + (k % 3) * 3 + (j % 3)]);
    }
    if (row.size !== 9 || col.size !== 9 || box.size !== 9 || row.has(0)) return false;
  }
  return true;
}

function start(difficulty: keyof typeof DIFFICULTY, seed = 21) {
  const f = fakeGame({ difficulty, solved: 0, best: '{}' });
  const s = runScript(NUMBER_PLACE_SOURCE, 'Number place', f, new FakeActor('Sudoku'), { seed });
  s.start();
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  const wait = (sec: number) => { for (let i = 0; i < Math.round(sec * 60); i++) frame(); };
  const tap = (xy: number[]) => s.on('pointerDown', { x: 0, y: 0, world: [xy[0], xy[1], 0] });
  return { f, s, st: s.state, frame, wait, tap };
}

describe('Number Place generator', () => {
  for (const d of ['easy', 'medium', 'hard'] as const) {
    it(`${d} puzzles are valid, have one solution and the right number of clues`, () => {
      const clues: number[] = [];
      for (const seed of [1, 2, 3, 4]) {
        const { st } = start(d, seed);
        expect(validSolution(st.solution)).toBe(true);
        st.puzzle.forEach((v: number, i: number) => { if (v) expect(v).toBe(st.solution[i]); });
        expect(countSolutions(st.puzzle)).toBe(1);
        const n = st.puzzle.filter((v: number) => v > 0).length;
        expect(n).toBeGreaterThanOrEqual(DIFFICULTY[d].clues);
        clues.push(n);
      }
      const avg = clues.reduce((a, b) => a + b, 0) / clues.length;
      expect(avg).toBeLessThanOrEqual(DIFFICULTY[d].clues + 4);
    });
  }

  it('different seeds give different puzzles', () => {
    expect(start('easy', 1).st.puzzle.join('')).not.toBe(start('easy', 2).st.puzzle.join(''));
  });
});

describe('Number place script, headless', () => {
  it('a bot tapping cells and the pad solves an easy puzzle with three stars', () => {
    const g = start('easy');
    for (let i = 0; i < 81 && !g.st.over; i++) {
      if (g.st.given[i]) continue;
      g.tap(g.st.core.cellPos(i));
      g.tap(g.st.core.padPos(g.st.solution[i]));
      g.frame();
    }
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('won')).toBe(true);
    expect(g.f.vars.get('resultStars')).toBe('★★★');
    expect(g.f.vars.get('solved')).toBe(1);
    expect(JSON.parse(String(g.f.vars.get('best'))).easy).toBeGreaterThanOrEqual(0);
    g.wait(2);
    expect(g.f.screens.has('Results')).toBe(true);
  });

  it('solves medium and hard the same way', () => {
    for (const d of ['medium', 'hard'] as const) {
      const g = start(d, 5);
      for (let i = 0; i < 81; i++) if (!g.st.given[i]) { g.st.core.select(i); g.st.core.place(g.st.solution[i]); }
      expect(g.f.vars.get('won'), d).toBe(true);
    }
  });

  it('three wrong numbers end the game', () => {
    const g = start('easy');
    const empty = g.st.val.findIndex((v: number) => v === 0);
    g.st.core.select(empty);
    const wrong = [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((d) => d !== g.st.solution[empty]);
    g.st.core.place(wrong[0]);
    expect(g.f.vars.get('mistakes')).toBe(1);
    expect(g.st.val[empty]).toBe(0);
    g.st.core.place(wrong[1]);
    g.st.core.place(wrong[2]);
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('won')).toBe(false);
    expect(g.f.vars.get('resultTitle')).toBe('Out of mistakes');
  });

  it('a given number cannot be changed', () => {
    const g = start('easy');
    const given = g.st.given.indexOf(true);
    g.st.core.select(given);
    g.st.core.place(g.st.solution[given] % 9 + 1);
    expect(g.st.val[given]).toBe(g.st.solution[given]);
    expect(g.f.vars.get('mistakes')).toBe(0);
  });

  it('notes pencil in, a placed number clears its peers\' notes, undo and erase restore', () => {
    const g = start('easy');
    const empties = g.st.val.map((v: number, i: number) => (v ? -1 : i)).filter((i: number) => i >= 0);
    const a = empties[0];
    const d = g.st.solution[a];
    // A peer of a in the same row that is empty too.
    const b = empties.find((i: number) => i !== a && Math.floor(i / 9) === Math.floor(a / 9))!;
    g.tap(g.st.core.toolPos('notes'));
    expect(g.st.notesMode).toBe(true);
    g.st.core.select(b);
    g.st.core.place(d);
    g.st.core.place(g.st.solution[b]);
    expect(Object.keys(g.st.notes[b]).map(Number).sort()).toEqual([d, g.st.solution[b]].sort());
    g.tap(g.st.core.toolPos('notes'));
    g.st.core.select(a);
    g.st.core.place(d);
    expect(g.st.val[a]).toBe(d);
    expect(g.st.notes[b][d]).toBeUndefined();
    expect(g.st.notes[b][g.st.solution[b]]).toBeTruthy();
    g.tap(g.st.core.toolPos('undo'));
    expect(g.st.val[a]).toBe(0);
    g.st.core.select(b);
    g.tap(g.st.core.toolPos('erase'));
    expect(Object.keys(g.st.notes[b]).length).toBe(0);
    g.tap(g.st.core.toolPos('undo'));
    expect(Object.keys(g.st.notes[b]).length).toBe(1);
  });

  it('hints fill the selected cell and run out', () => {
    const g = start('medium');
    const empty = g.st.val.findIndex((v: number) => v === 0);
    g.st.core.select(empty);
    g.tap(g.st.core.toolPos('hint'));
    expect(g.st.val[empty]).toBe(g.st.solution[empty]);
    expect(g.f.vars.get('hintsLeft')).toBe(HINTS - 1);
    for (let k = 0; k < HINTS; k++) g.st.core.tool('hint');
    expect(g.f.vars.get('hintsLeft')).toBe(0);
    expect(g.f.texts).toContain('No hints left');
  });

  it('doing nothing solves nothing, while the clock runs', () => {
    const g = start('easy');
    g.wait(65.5);
    expect(g.st.over).toBe(false);
    expect(g.f.vars.get('clock')).toBe('1:05');
  });

  it('is in the gallery with a pad and tools that fit the screen', () => {
    expect(EXAMPLES.find((e) => e.id === 'numberplace')?.section).toBe('word');
    const p = numberPlaceProject();
    expect(projectProblems(p)).toEqual([]);
    // Every object a script looks up by a fixed name is in the project.
    const names = new Set(p.scenes.flatMap((sc) => sc.objects.map((o) => o.name)));
    for (const sc of p.scripts) for (const m of sc.source.matchAll(/game\.find\("([^"]+)"\)/g)) expect(names.has(m[1]), `${sc.name} looks up "${m[1]}"`).toBe(true);
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Play']);
    const play = p.scenes.find((s) => s.name === 'Play')!;
    for (let d = 1; d <= 9; d++) expect(play.objects.some((o) => o.name === `Pad ${d}`)).toBe(true);
    for (const o of play.objects.filter((x) => !x.parent && x.sprite && x.visible !== false)) {
      if (o.name === 'Board') continue;
      expect(Math.abs(o.position[0]) + o.sprite!.width / 2, o.name).toBeLessThanOrEqual(3.9);
    }
  });
});

describe('Number Place in a game feed', () => {
  function feedStart(mode: 'play' | 'preview', seed = 21) {
    const f = fakeGame({ difficulty: 'easy', solved: 0, best: '{}' });
    f.feed.mode = mode;
    const s = runScript(NUMBER_PLACE_SOURCE, 'Number place', f, new FakeActor('Sudoku'), { seed });
    s.start();
    const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
    const wait = (sec: number) => { for (let i = 0; i < Math.round(sec * 60); i++) frame(); };
    const tap = (xy: number[]) => s.on('pointerDown', { x: 0, y: 0, world: [xy[0], xy[1], 0] });
    return { f, s, st: s.state, frame, wait, tap };
  }

  it('the preview card fills the puzzle in by itself and ignores touches', () => {
    const g = feedStart('preview');
    const open = g.st.given.filter((x: boolean) => !x).length;
    g.tap(g.st.core.cellPos(g.st.given.indexOf(false)));
    expect(g.st.sel).toBe(-1);
    for (let i = 0; i < 60 * 90 && !g.st.over; i++) g.frame();
    expect(g.st.over).toBe(true);
    expect(Number(g.f.vars.get('placed'))).toBeGreaterThanOrEqual(Math.min(open, 10));
    g.wait(2);
    expect(g.f.screens.has('Results')).toBe(true);
  });

  it('in play the puzzle is smaller; the score is the numbers placed; solving it ends the run', () => {
    const g = feedStart('play');
    const open = g.st.given.filter((x: boolean) => !x).length;
    expect(81 - open).toBeGreaterThanOrEqual(FEED_CLUES);
    expect(81 - open).toBeGreaterThan(DIFFICULTY.easy.clues);
    let n = 0;
    for (let i = 0; i < 81 && !g.st.over; i++) {
      if (g.st.given[i]) continue;
      g.tap(g.st.core.cellPos(i));
      g.tap(g.st.core.padPos(g.st.solution[i]));
      g.frame();
      expect(g.f.vars.get('placed')).toBe(++n);
    }
    expect(g.f.vars.get('won')).toBe(true);
    g.wait(2);
    expect(g.f.screens.has('Results')).toBe(true);
  });

  it('three mistakes end the run too', () => {
    const g = feedStart('play', 4);
    const empty = g.st.val.findIndex((v: number) => v === 0);
    g.st.core.select(empty);
    for (const d of [1, 2, 3, 4, 5, 6, 7, 8, 9].filter((x) => x !== g.st.solution[empty]).slice(0, 3)) g.st.core.place(d);
    expect(g.f.vars.get('won')).toBe(false);
    expect(g.f.vars.get('placed')).toBe(0);
    g.wait(2);
    expect(g.f.screens.has('Results')).toBe(true);
  });

  it('the gallery example carries its feed setup', () => {
    const p = EXAMPLES.find((e) => e.id === 'numberplace')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play', set: { difficulty: 'easy' } }, preview: { scene: 'Play', autoplay: 'none' }, results: { screens: ['Results'] }, score: 'placed' });
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
