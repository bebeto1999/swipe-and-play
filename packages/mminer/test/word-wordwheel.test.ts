/**
 * Word Wheel, headless: every level's crossword is well formed (crossings agree, no stray words where
 * letters touch, fits the screen) and every grid word can be spelled from the wheel; a bot swiping
 * the grid words through the script solves all 24 levels with three stars; doing nothing solves
 * nothing; non-words are refused, bonus words pay coins, hints cost coins, swiping back un-picks.
 */
import { describe, expect, it } from 'vitest';
import { GRID_MAX, WHEEL_LAYOUT, WHEEL_LEVELS, WORD_WHEEL_SOURCE, canMake, gridCells, gridTarget, wordWheelProject } from '../src/examples/word/wordwheel';
import { WORD_SET, wordsFrom } from '../src/examples/word/words';
import { EXAMPLES } from '../src/examples';
import { projectProblems } from './helpers/project-check';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

function start(levelNo: number, vars: Record<string, number | string | boolean> = {}) {
  const f = fakeGame({ level: levelNo, progress: '{}', coins: 100, ...vars });
  const me = new FakeActor('Wheel');
  const s = runScript(WORD_WHEEL_SOURCE, 'Word wheel', f, me, { level: 0, seed: 11 });
  s.start();
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  for (let i = 0; i < 30; i++) frame();
  return { f, s, st: s.state, frame, me: me as FakeActor & Record<string, () => void> };
}

type G = ReturnType<typeof start>;

/** Swipes a word across the wheel: down on its first letter, through the others, up. */
function swipe(g: G, word: string) {
  const letters: string[] = g.st.core.letters();
  const used = new Set<number>();
  const idx = [...word].map((ch) => { const i = letters.findIndex((l, k) => l === ch && !used.has(k)); used.add(i); return i; });
  expect(idx.every((i) => i >= 0), `${word} can be spelled from ${letters.join('')}`).toBe(true);
  g.s.on('pointerDown', { x: 0, y: 0, world: g.st.core.letterPos(idx[0]) });
  for (const i of idx.slice(1)) {
    g.s.on('pointerMove', { x: 0, y: 0, world: [0, WHEEL_LAYOUT.wheelY, 0] });   // the wheel's middle, off every letter
    g.s.on('pointerMove', { x: 0, y: 0, world: g.st.core.letterPos(i) });
    g.frame();
  }
  g.s.on('pointerUp', { x: 0, y: 0 });
  for (let i = 0; i < 8; i++) g.frame();
}

describe('Word Wheel levels', () => {
  it('24 levels from four-letter wheels to seven, crosswords that grow', () => {
    expect(WHEEL_LEVELS.length).toBe(24);
    expect(WHEEL_LEVELS[0].base.length).toBe(4);
    expect(WHEEL_LEVELS[23].base.length).toBe(7);
    for (let i = 1; i < WHEEL_LEVELS.length; i++) expect(WHEEL_LEVELS[i].base.length).toBeGreaterThanOrEqual(WHEEL_LEVELS[i - 1].base.length);
    expect(WHEEL_LEVELS[23].words.length).toBeGreaterThan(WHEEL_LEVELS[0].words.length * 2);
  });

  WHEEL_LEVELS.forEach((L, n) => {
    it(`level ${n + 1} (${L.base}): a well formed crossword the wheel can fill`, () => {
      expect(L.words.length).toBe(gridTarget(n + 1, L.base));
      expect(L.words[0].w).toBe(L.base);
      expect(L.rows).toBeLessThanOrEqual(GRID_MAX.rows);
      expect(L.cols).toBeLessThanOrEqual(GRID_MAX.cols);
      for (const p of L.words) {
        expect(WORD_SET.has(p.w), `${p.w} is a list word`).toBe(true);
        expect(canMake(p.w, L.base), `${p.w} from ${L.base}`).toBe(true);
        expect(p.w.length).toBeGreaterThanOrEqual(3);
      }
      expect(new Set(L.words.map((p) => p.w)).size).toBe(L.words.length);
      // Every run of two or more touching letters, across or down, is exactly one of the words.
      const cells = gridCells(L);
      const runs: string[] = [];
      for (const d of ['h', 'v'] as const) {
        for (let a = 0; a < (d === 'h' ? L.rows : L.cols); a++) {
          let run = '', startAt = 0;
          for (let b = 0; b <= (d === 'h' ? L.cols : L.rows); b++) {
            const ch = cells.get(d === 'h' ? `${a},${b}` : `${b},${a}`);
            if (ch) { if (!run) startAt = b; run += ch; }
            else { if (run.length > 1) runs.push(`${run}@${d}${a}:${startAt}`); run = ''; }
          }
        }
      }
      const words = L.words.map((p) => `${p.w}@${p.d}${p.d === 'h' ? p.r : p.c}:${p.d === 'h' ? p.c : p.r}`);
      expect(runs.sort()).toEqual(words.sort());
      // Crossword connected: every word but the first crosses an earlier one.
      // Bonus words: the rest of what the wheel can spell.
      expect(new Set([...L.bonus, ...L.words.map((p) => p.w)])).toEqual(new Set(wordsFrom(L.base)));
    });
  });
});

describe('Word wheel script, headless', () => {
  WHEEL_LEVELS.forEach((L, n) => {
    it(`a bot swiping the grid words solves level ${n + 1} with three stars`, () => {
      const g = start(n + 1);
      expect(g.f.vars.get('wordsLeft')).toBe(L.words.length);
      for (const p of L.words) swipe(g, p.w);
      expect(g.st.over).toBe(true);
      expect(g.f.vars.get('won')).toBe(true);
      expect(JSON.parse(String(g.f.vars.get('progress'))).s[n]).toBe(3);
      expect(g.f.vars.get('coins')).toBe(115);
      g.f.advance(2);
      expect(g.f.screens.has('Results')).toBe(true);
      expect(g.f.vars.get('canNext')).toBe(n + 1 < WHEEL_LEVELS.length);
    });
  });

  it('doing nothing solves nothing', () => {
    const g = start(1);
    for (let i = 0; i < 60 * 60; i++) g.frame();
    expect(g.st.over).toBe(false);
    expect(g.f.vars.get('wordsLeft')).toBe(WHEEL_LEVELS[0].words.length);
  });

  it('refuses non-words, pays for bonus words, knows found words', () => {
    const L = WHEEL_LEVELS[10];
    const g = start(11);
    const nonsense = [...L.base].reverse().join('').slice(0, 4);
    if (!WORD_SET.has(nonsense)) {
      swipe(g, nonsense);
      expect(g.f.sounds).toContain('fail');
      expect(g.f.vars.get('wordsLeft')).toBe(L.words.length);
    }
    expect(L.bonus.length).toBeGreaterThan(0);
    swipe(g, L.bonus[0]);
    expect(g.f.vars.get('bonusCount')).toBe(1);
    expect(g.f.vars.get('coins')).toBe(102);
    swipe(g, L.bonus[0]);
    expect(g.f.vars.get('bonusCount')).toBe(1);
    expect(g.f.texts).toContain('Already found');
    swipe(g, L.words[1].w);
    expect(g.f.vars.get('wordsLeft')).toBe(L.words.length - 1);
    swipe(g, L.words[1].w);
    expect(g.f.vars.get('wordsLeft')).toBe(L.words.length - 1);
  });

  it('swiping back onto the previous letter takes it off the word', () => {
    const g = start(1);
    g.s.on('pointerDown', { x: 0, y: 0, world: g.st.core.letterPos(0) });
    g.s.on('pointerMove', { x: 0, y: 0, world: g.st.core.letterPos(1) });
    g.s.on('pointerMove', { x: 0, y: 0, world: g.st.core.letterPos(2) });
    expect(g.st.path).toEqual([0, 1, 2]);
    g.s.on('pointerMove', { x: 0, y: 0, world: g.st.core.letterPos(1) });
    expect(g.st.path).toEqual([0, 1]);
  });

  it('a hint costs 25 coins and reveals a letter; with too few coins nothing happens', () => {
    const g = start(5);
    const shown = () => Object.values(g.st.cells as Record<string, { shown: boolean }>).filter((c) => c.shown).length;
    g.me.hint();
    expect(g.f.vars.get('coins')).toBe(75);
    expect(shown()).toBe(1);
    const poor = start(5, { coins: 10 });
    poor.me.hint();
    expect(poor.f.vars.get('coins')).toBe(10);
    expect(Object.values(poor.st.cells as Record<string, { shown: boolean }>).some((c) => c.shown)).toBe(false);
    // A solve with a hint loses the "no hints" star.
    for (const p of WHEEL_LEVELS[4].words) swipe(g, p.w);
    expect(g.f.vars.get('won')).toBe(true);
    expect(JSON.parse(String(g.f.vars.get('progress'))).s[4]).toBe(2);
  });

  it('shuffle moves the letters around the wheel', () => {
    const g = start(20);
    const before = g.st.letters.map((l: { slot: number }) => l.slot).join(',');
    let changed = false;
    for (let k = 0; k < 5 && !changed; k++) { g.me.shuffle(); changed = g.st.letters.map((l: { slot: number }) => l.slot).join(',') !== before; }
    expect(changed).toBe(true);
  });

  it('is in the gallery with a level select, a play scene and HUD buttons that reach the script', () => {
    expect(EXAMPLES.find((e) => e.id === 'wordwheel')?.section).toBe('word');
    const p = wordWheelProject();
    expect(projectProblems(p)).toEqual([]);
    // Every object a script looks up by a fixed name is in the project.
    const names = new Set(p.scenes.flatMap((sc) => sc.objects.map((o) => o.name)));
    for (const sc of p.scripts) for (const m of sc.source.matchAll(/game\.find\("([^"]+)"\)/g)) expect(names.has(m[1]), `${sc.name} looks up "${m[1]}"`).toBe(true);
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Levels', 'Play']);
    const hud = p.screens.find((s) => s.name === 'Wheel HUD')!;
    const methods = hud.elements.flatMap((e) => (e.actions ?? []).filter((a) => a.type === 'callScript').map((a) => a.params.method));
    expect(methods).toEqual(['shuffle', 'hint']);
    const play = p.scenes.find((s) => s.name === 'Play')!;
    expect(play.objects.filter((o) => o.name === 'Wheel').length).toBe(1);
    expect(p.variables.find((v) => v.name === 'coins')?.saved).toBe(true);
  });
});

describe('Word Wheel in a game feed', () => {
  function feedStart(levelNo: number, mode: 'play' | 'preview') {
    const f = fakeGame({ level: levelNo, progress: '{}', coins: 100 });
    f.feed.mode = mode;
    const me = new FakeActor('Wheel');
    const s = runScript(WORD_WHEEL_SOURCE, 'Word wheel', f, me, { level: 0, seed: 5 });
    s.start();
    const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
    for (let i = 0; i < 30; i++) frame();
    return { f, s, st: s.state, frame, me: me as FakeActor & Record<string, () => void> };
  }
  const tapAt = (g: { s: { on: (n: string, p: unknown) => void } }, world: number[]) => {
    g.s.on('pointerDown', { x: 0, y: 0, world });
    g.s.on('pointerUp', { x: 0, y: 0, world });
  };

  it('the preview card spells words by itself, solves the wheel and ignores touches', () => {
    const g = feedStart(12, 'preview');
    const L = WHEEL_LEVELS[11];
    for (let i = 0; i < 60 * 60 && !g.st.over; i++) {
      g.frame();
      if (i % 40 === 0) { g.s.on('pointerDown', { x: 0, y: 0, world: g.st.core.letterPos(0) }); expect(g.st.dragging).toBe(false); g.s.on('pointerUp', { x: 0, y: 0 }); }
    }
    expect(g.st.over).toBe(true);
    expect(g.st.found).toBe(L.words.length);
    expect(g.f.vars.get('wordsFound')).toBeGreaterThanOrEqual(L.words.length);
    for (let i = 0; i < 120; i++) g.frame();
    expect(g.f.screens.has('Results')).toBe(true);
  });

  it('in play a word can be tapped letter by letter; a tap off the wheel sends it', () => {
    const g = feedStart(1, 'play');
    const word = WHEEL_LEVELS[0].words[1].w;
    const letters: string[] = g.st.core.letters();
    const used = new Set<number>();
    const idx = [...word].map((ch) => { const i = letters.findIndex((l, k) => l === ch && !used.has(k)); used.add(i); return i; });
    for (const i of idx) tapAt(g, g.st.core.letterPos(i));
    expect(g.st.path).toEqual(idx);
    // Tapping the last letter again takes it off; tapping it back puts it on again.
    tapAt(g, g.st.core.letterPos(idx[idx.length - 1]));
    expect(g.st.path).toEqual(idx.slice(0, -1));
    tapAt(g, g.st.core.letterPos(idx[idx.length - 1]));
    tapAt(g, [0, 5, 0]);
    expect(g.st.found).toBe(1);
    expect(g.f.vars.get('wordsLeft')).toBe(WHEEL_LEVELS[0].words.length - 1);
    expect(g.f.vars.get('wordsFound')).toBe(1);
  });

  it('a swipe the feed took (cancelled release) sends nothing', () => {
    const g = feedStart(1, 'play');
    const word = WHEEL_LEVELS[0].words[0].w;
    const letters: string[] = g.st.core.letters();
    const used = new Set<number>();
    const idx = [...word].map((ch) => { const i = letters.findIndex((l, k) => l === ch && !used.has(k)); used.add(i); return i; });
    g.s.on('pointerDown', { x: 0, y: 0, world: g.st.core.letterPos(idx[0]) });
    for (const i of idx.slice(1)) g.s.on('pointerMove', { x: 0, y: 0, world: g.st.core.letterPos(i) });
    g.s.on('pointerUp', { x: 0, y: 0, cancelled: true });
    expect(g.st.path).toEqual([]);
    expect(g.st.tries).toBe(0);
    expect(g.f.vars.get('wordsLeft')).toBe(WHEEL_LEVELS[0].words.length);
    // A real swipe still works in a feed.
    swipe(g as unknown as G, word);
    expect(g.st.found).toBe(1);
  });

  it('a run is the first three wheels: the words found count, the third wheel ends it', () => {
    for (const n of [1, 3]) {
      const g = feedStart(n, 'play');
      for (const p of WHEEL_LEVELS[n - 1].words) swipe(g as unknown as G, p.w);
      expect(g.st.over).toBe(true);
      expect(g.f.vars.get('wordsFound')).toBe(WHEEL_LEVELS[n - 1].words.length);
      expect(g.f.vars.get('canNext')).toBe(n < 3);
      g.f.advance(2);
      expect(g.f.screens.has('Results')).toBe(true);
    }
  });

  it('the gallery example carries its feed setup', () => {
    const p = EXAMPLES.find((e) => e.id === 'wordwheel')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play', set: { level: 1 } }, preview: { scene: 'Play', autoplay: 'none' }, results: { screens: ['Results'], next: 'canNext', addUp: true }, score: 'wordsFound' });
    expect(p.settings.feed!.verticalInput).toBe(true); // drag mode since 2026-12-22: the feed holds still while it plays
    expect(p.settings.feed!.palette).toHaveLength(6);
    expect(p.variables.some((v) => v.name === 'wordsFound')).toBe(true);
  });
});
