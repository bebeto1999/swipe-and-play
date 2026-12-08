/**
 * Five Letters, headless: the colouring rule (including repeated letters), the word lists, the daily
 * word (same all day, changes the next), a solver bot that wins and fills the stats, refused guesses
 * that shake without costing a row, six misses that lose and reset the streak, a saved daily game that
 * comes back after leaving, and taps on the keyboard that type.
 */
import { describe, expect, it } from 'vitest';
import { FIVE_LETTERS_SOURCE, STATS_BOARD_SOURCE, fiveLettersProject, keyLayout, scoreGuess } from '../src/examples/word/fiveletters';
import { ANSWERS, WORDS_BY_LENGTH } from '../src/examples/word/words';
import { EXAMPLES } from '../src/examples';
import { projectProblems } from './helpers/project-check';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

const VALID = new Set(WORDS_BY_LENGTH[5]);
const DAY = 20800;

function start(vars: Record<string, number | string | boolean> = {}, settings: Record<string, number> = { day: DAY, seed: 3 }) {
  const f = fakeGame({ mode: 'daily', played: 0, wins: 0, streak: 0, maxStreak: 0, dist: '0,0,0,0,0,0', dailyDay: 0, dailyGuesses: '', ...vars });
  const s = runScript(FIVE_LETTERS_SOURCE, 'Five letters', f, new FakeActor('Board'), settings);
  s.start();
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  const wait = (sec: number) => { for (let i = 0; i < sec * 60; i++) frame(); };
  return { f, s, st: s.state, frame, wait };
}
type G = ReturnType<typeof start>;

/** Types a word and Enter, then waits for the row to turn over. */
function guess(g: G, w: string) { g.st.core.word(w); g.wait(1.6); }

/** A solver: guesses an answer that fits every colour seen so far. */
function solve(g: G): number {
  let cands = ANSWERS.slice();
  for (let n = 0; n < 6 && !g.st.over; n++) {
    const w = n === 0 ? 'slate' : cands[0];
    guess(g, w);
    const res = scoreGuess(w, g.st.answer).join('');
    cands = cands.filter((c) => scoreGuess(w, c).join('') === res && c !== w);
  }
  return g.st.guesses.length;
}

describe('Five Letters rules and words', () => {
  it('colours letters like the classic game, repeated letters included', () => {
    expect(scoreGuess('crane', 'crane')).toEqual([2, 2, 2, 2, 2]);
    expect(scoreGuess('apple', 'paper')).toEqual([1, 1, 2, 0, 1]);
    expect(scoreGuess('speed', 'abide')).toEqual([0, 0, 1, 0, 1]);
    expect(scoreGuess('geese', 'eerie')).toEqual([0, 2, 1, 0, 2]);
    expect(scoreGuess('kayak', 'banjo')).toEqual([0, 2, 0, 0, 0]);
  });

  it('answers are everyday words inside a big list of accepted guesses', () => {
    expect(ANSWERS.length).toBeGreaterThanOrEqual(500);
    expect(VALID.size).toBeGreaterThanOrEqual(1500);
    for (const a of ANSWERS) { expect(VALID.has(a), a).toBe(true); expect(a).toMatch(/^[a-z]{5}$/); }
    expect(VALID.has('slate')).toBe(true);
  });

  it('the daily word stays all day and changes the next day', () => {
    const a = start(), b = start(), c = start({}, { day: DAY + 1, seed: 3 });
    expect(a.st.answer).toBe(b.st.answer);
    expect(c.st.answer).not.toBe(a.st.answer);
    const seen = new Set<string>();
    for (let d = 0; d < 60; d++) seen.add(start({}, { day: DAY + d, seed: 1 }).st.answer);
    expect(seen.size).toBe(60);
    expect(a.f.vars.get('modeLabel')).toBe(`Daily #${DAY - 20788 + 1}`);
  });
});

describe('Five letters script, headless', () => {
  it('a solver bot finds the daily word and the stats record it', () => {
    const g = start();
    const n = solve(g);
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('won')).toBe(true);
    expect(n).toBeLessThanOrEqual(6);
    expect(g.f.vars.get('played')).toBe(1);
    expect(g.f.vars.get('wins')).toBe(1);
    expect(g.f.vars.get('streak')).toBe(1);
    expect(g.f.vars.get('maxStreak')).toBe(1);
    const dist = String(g.f.vars.get('dist')).split(',').map(Number);
    expect(dist[n - 1]).toBe(1);
    expect(g.f.vars.get('resultLine1')).toBe(`Solved in ${n} / 6`);
    g.wait(2);
    expect(g.f.screens.has('Results')).toBe(true);
    expect(g.f.vars.get('dailyGuesses')).toBe(g.st.guesses.join(','));
  });

  it('the solver wins nearly every practice game within six', () => {
    let wins = 0;
    for (let seed = 1; seed <= 30; seed++) {
      const g = start({ mode: 'practice' }, { day: DAY, seed });
      solve(g);
      if (g.f.vars.get('won')) wins++;
    }
    expect(wins).toBeGreaterThanOrEqual(27);
  });

  it('refuses short guesses and non-words without using a row', () => {
    const g = start();
    g.st.core.word('cat');
    g.wait(0.5);
    expect(g.f.texts).toContain('Not enough letters');
    for (let i = 0; i < 3; i++) g.st.core.type('back');
    g.st.core.word('zxqvb');
    g.wait(0.5);
    expect(g.f.texts).toContain('Not in word list');
    expect(g.st.row).toBe(0);
    expect(g.st.guesses).toEqual([]);
    expect(g.st.shakes).toBe(2);
  });

  it('doing nothing finishes nothing', () => {
    const g = start();
    g.wait(60);
    expect(g.st.over).toBe(false);
    expect(g.f.vars.get('played')).toBe(0);
    expect(g.f.screens.has('Results')).toBe(false);
  });

  it('six misses lose, show the word and reset the streak', () => {
    const g = start({ streak: 4, maxStreak: 6, played: 10, wins: 9 });
    const wrong = ANSWERS.filter((w) => w !== g.st.answer).slice(0, 6);
    for (const w of wrong) guess(g, w);
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('won')).toBe(false);
    expect(g.f.vars.get('streak')).toBe(0);
    expect(g.f.vars.get('maxStreak')).toBe(6);
    expect(g.f.vars.get('played')).toBe(11);
    expect(g.f.vars.get('resultLine1')).toBe(`The word was ${g.st.answer.toUpperCase()}`);
    expect(g.f.texts).toContain(g.st.answer.toUpperCase());
  });

  it('the daily game comes back after leaving, and a finished day cannot be played twice', () => {
    const g = start();
    const wrong = ANSWERS.filter((w) => w !== g.st.answer).slice(0, 2);
    for (const w of wrong) guess(g, w);
    const saved = String(g.f.vars.get('dailyGuesses'));
    expect(saved).toBe(wrong.join(','));
    const again = start({ dailyDay: DAY, dailyGuesses: saved });
    expect(again.st.row).toBe(2);
    expect(again.st.over).toBe(false);
    guess(again, again.st.answer);
    expect(again.f.vars.get('won')).toBe(true);
    const third = start({ dailyDay: DAY, dailyGuesses: String(again.f.vars.get('dailyGuesses')), played: 1 });
    expect(third.st.over).toBe(true);
    expect(third.f.vars.get('played')).toBe(1);
    third.wait(1);
    expect(third.f.screens.has('Results')).toBe(true);
  });

  it('tapping the on-screen keys types, deletes and enters', () => {
    const g = start();
    const keys = keyLayout();
    const tap = (k: string) => { const at = keys.find((x) => x.key === k)!; g.s.on('pointerDown', { x: 0, y: 0, world: [at.x, at.y, 0] }); };
    for (const ch of 'slatx') tap(ch);
    expect(g.st.current).toBe('slatx');
    tap('q');
    expect(g.st.current).toBe('slatx');
    tap('back');
    tap('e');
    expect(g.st.current).toBe('slate');
    tap('enter');
    g.wait(1.6);
    expect(g.st.guesses).toEqual(['slate']);
    g.s.on('keyDown', 'C');
    g.s.on('keyDown', 'Backspace');
    expect(g.st.current).toBe('');
  });

  it('the stats board sizes the bars from the saved chart', () => {
    const f = fakeGame({ played: 5, wins: 4, streak: 2, maxStreak: 3, dist: '0,1,2,1,0,0', lastRow: 3 });
    for (let i = 1; i <= 6; i++) f.named.set(`Bar ${i}`, new FakeActor(`Bar ${i}`, [0, 2.2 - i, 0]));
    const s = runScript(STATS_BOARD_SOURCE, 'Stats board', f, new FakeActor('Stats board'), { barLeft: -2.6, barMax: 5.6 });
    s.start();
    f.advance(2);
    const w = (i: number) => f.named.get(`Bar ${i}`)!.scale[0];
    expect(w(3)).toBeCloseTo(5.6);
    expect(w(2)).toBeGreaterThan(w(1));
    expect(f.named.get('Bar 3')!.color).toBe('#3FAF6A');
  });

  it('is in the gallery with a keyboard that fits the screen', () => {
    expect(EXAMPLES.find((e) => e.id === 'fiveletters')?.section).toBe('word');
    const p = fiveLettersProject();
    // feedMode is the engine's own variable (set in a game feed), not one the project declares.
    expect(projectProblems(p).filter((x) => !x.endsWith('showWhen feedMode'))).toEqual([]);
    // Every object a script looks up by a fixed name is in the project.
    const names = new Set(p.scenes.flatMap((sc) => sc.objects.map((o) => o.name)));
    for (const sc of p.scripts) for (const m of sc.source.matchAll(/game\.find\("([^"]+)"\)/g)) expect(names.has(m[1]), `${sc.name} looks up "${m[1]}"`).toBe(true);
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Play', 'Stats']);
    const play = p.scenes.find((s) => s.name === 'Play')!;
    expect(play.objects.filter((o) => o.name.startsWith('Key ') && !o.name.includes('lip') && !o.name.includes('label')).length).toBe(28);
    for (const k of keyLayout()) { expect(Math.abs(k.x) + k.w / 2).toBeLessThan(3.9); }
  });
});

describe('Five Letters in a game feed', () => {
  function feedStart(mode: 'play' | 'preview', seed = 3) {
    const f = fakeGame({ mode: 'practice', played: 0, wins: 0, streak: 0, maxStreak: 0, dist: '0,0,0,0,0,0', dailyDay: 0, dailyGuesses: '' });
    f.feed.mode = mode;
    const s = runScript(FIVE_LETTERS_SOURCE, 'Five letters', f, new FakeActor('Board'), { day: DAY, seed });
    s.start();
    const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
    const wait = (sec: number) => { for (let i = 0; i < sec * 60; i++) frame(); };
    return { f, s, st: s.state, frame, wait };
  }
  const keyAt = (k: string) => { const at = keyLayout().find((x) => x.key === k)!; return [at.x, at.y, 0]; };

  it('the preview card guesses words that fit the colours by itself, finds the word and ignores touches', () => {
    for (const seed of [3, 4, 5]) {
      const g = feedStart('preview', seed);
      g.s.on('pointerDown', { x: 0, y: 0, world: keyAt('q') });
      g.s.on('keyDown', 'a');
      expect(g.st.current).toBe('');
      for (let i = 0; i < 60 * 60 && !g.st.over; i++) g.frame();
      expect(g.st.over).toBe(true);
      expect(g.st.guesses.length).toBeGreaterThan(1);
      for (const w of g.st.guesses) expect(VALID.has(w)).toBe(true);
      // Every guess after the first fits the colours of the ones before it.
      g.st.guesses.forEach((w: string, n: number) => { for (const old of g.st.guesses.slice(0, n)) expect(scoreGuess(old, w)).toEqual(scoreGuess(old, g.st.answer)); });
      g.wait(3);
      expect(g.f.screens.has('Results')).toBe(true);
    }
  });

  it('in play one word is the run: a win scores 7 minus the guesses, a loss 0, then the results end it', () => {
    const g = feedStart('play');
    const n = solve(g);
    g.wait(3);
    expect(g.f.vars.get('won')).toBe(true);
    expect(g.f.vars.get('score')).toBe(7 - n);
    expect(g.f.screens.has('Results')).toBe(true);
    const lose = feedStart('play', 8);
    const wrong = ANSWERS.filter((w) => w !== lose.st.answer).slice(0, 6);
    for (const w of wrong) guess(lose, w);
    lose.wait(3);
    expect(lose.f.vars.get('won')).toBe(false);
    expect(lose.f.vars.get('score')).toBe(0);
    expect(lose.f.screens.has('Results')).toBe(true);
  });

  it('hides the menu button and the saved streak in a feed; the gallery example carries its feed setup', () => {
    const p = EXAMPLES.find((e) => e.id === 'fiveletters')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play', set: { mode: 'practice' } }, preview: { scene: 'Play', autoplay: 'none' }, results: { screens: ['Results'] }, score: 'score' });
    expect(p.settings.feed!.palette).toHaveLength(6);
    const hud = p.screens.find((s) => s.name === 'Five HUD')!;
    for (const text of ['◀', '🔥 {streak}']) expect(hud.elements.find((e) => e.text === text)!.showWhen).toEqual({ name: 'feedMode', op: 'eq', value: '' });
  });
});
