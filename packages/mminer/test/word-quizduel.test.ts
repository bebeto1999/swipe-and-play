/**
 * Quiz Duel, headless: the question bank (150+ questions in six categories, four different answers,
 * texts that fit the card and the buttons), a player who always answers right at once beats every
 * rival with three stars, a player who never answers loses, wrong answers score nothing, speed
 * scores more, the last question counts double and the rival picks the category in round two.
 */
import { describe, expect, it } from 'vitest';
import { CARD_TEXT, OPPONENTS, QUIZ_DUEL_SOURCE, QUIZ_LAYOUT, QUIZ_RULES, quizDuelProject } from '../src/examples/word/quizduel';
import { QUIZ_BANK } from '../src/examples/word/quiz-bank';
import { wrapLines } from '../src/examples/word/common';
import { EXAMPLES } from '../src/examples';
import { projectProblems } from './helpers/project-check';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

function start(levelNo: number, seed = 7) {
  const f = fakeGame({ level: levelNo, progress: '{}' });
  const s = runScript(QUIZ_DUEL_SOURCE, 'Quiz duel', f, new FakeActor('Duel'), { level: 0, seed });
  s.start();
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  const wait = (sec: number) => { for (let i = 0; i < Math.round(sec * 60); i++) frame(); };
  return { f, s, st: s.state, frame, wait };
}
type G = ReturnType<typeof start>;

/** Plays a match: picks the first category offered, answers with `choose` after `delay` seconds. */
function play(g: G, choose: (right: number) => number | null, delay = 0.5) {
  for (let guard = 0; guard < 4000 && !g.st.over; guard++) {
    const phase = g.st.core.phase();
    if (phase === 'pick' && !g.st.core.botPicks()) { g.wait(0.3); g.st.core.pick(0); }
    else if (phase === 'question') {
      g.wait(delay);
      const i = choose(g.st.core.right());
      if (i !== null && g.st.core.phase() === 'question') g.st.core.answer(i);
    }
    g.frame();
  }
  g.wait(2);
}

describe('Quiz Duel question bank', () => {
  it('has 150+ questions in six categories', () => {
    expect(QUIZ_BANK.length).toBe(6);
    const total = QUIZ_BANK.reduce((n, c) => n + c.questions.length, 0);
    expect(total).toBeGreaterThanOrEqual(150);
    for (const c of QUIZ_BANK) expect(c.questions.length).toBeGreaterThanOrEqual(QUIZ_RULES.rounds * QUIZ_RULES.perRound);
  });

  it('every question fits the card and has four different short answers', () => {
    const seen = new Set<string>();
    for (const c of QUIZ_BANK) for (const q of c.questions) {
      expect(seen.has(q[0]), q[0]).toBe(false);
      seen.add(q[0]);
      const lines = wrapLines(q[0], CARD_TEXT.perLine, CARD_TEXT.lines);
      expect(lines.length).toBeLessThanOrEqual(CARD_TEXT.lines);
      for (const l of lines) expect(l.length, `${q[0]} → "${l}"`).toBeLessThanOrEqual(CARD_TEXT.perLine + 6);
      expect(new Set(q.slice(1)).size, q[0]).toBe(4);
      for (const a of q.slice(1)) expect(a.length, a).toBeLessThanOrEqual(22);
    }
  });
});

describe('Quiz duel script, headless', () => {
  OPPONENTS.forEach((o, n) => {
    it(`always right at once beats ${o.name} (level ${n + 1}) with three stars`, () => {
      const g = start(n + 1);
      play(g, (r) => r, 0.4);
      expect(g.st.qNo).toBe(9);
      expect(g.st.right).toBe(9);
      expect(g.f.vars.get('won')).toBe(true);
      expect(g.st.you).toBe(8 * 20 + 40);
      expect(JSON.parse(String(g.f.vars.get('progress'))).s[n]).toBe(3);
      expect(g.f.screens.has('Results')).toBe(true);
      expect(g.f.vars.get('canNext')).toBe(n + 1 < OPPONENTS.length);
    });
  });

  it('never answering loses to the rival: the clock runs every question out', () => {
    const g = start(3);
    play(g, () => null);
    expect(g.st.over).toBe(true);
    expect(g.st.you).toBe(0);
    expect(g.st.bot).toBeGreaterThan(0);
    expect(g.f.vars.get('won')).toBe(false);
    expect(g.f.texts).toContain("Time's up!");
    expect(JSON.parse(String(g.f.vars.get('progress'))).s?.[2] ?? 0).toBe(0);
  });

  it('wrong answers score nothing; slower right answers score less', () => {
    const wrong = start(1);
    play(wrong, (r) => (r + 1) % 4);
    expect(wrong.st.you).toBe(0);
    const slow = start(1);
    play(slow, (r) => r, 6.2);
    expect(slow.st.right).toBe(9);
    expect(slow.st.you).toBe(8 * 14 + 28);
  });

  it('the rival picks the category of round two; three different categories over the match', () => {
    const g = start(2);
    const pickers: boolean[] = [];
    for (let guard = 0; guard < 4000 && !g.st.over; guard++) {
      const phase = g.st.core.phase();
      if (phase === 'pick') {
        pickers.push(g.st.core.botPicks());
        if (!g.st.core.botPicks()) g.st.core.pick(1);
        else g.wait(2);
      } else if (phase === 'question') g.st.core.answer(g.st.core.right());
      g.frame();
    }
    expect(pickers.filter((x, i) => i === 0 || x !== pickers[i - 1])).toEqual([false, true, false]);
    expect(new Set(g.st.played).size).toBe(3);
  });

  it('a rival with set accuracy is right about that often', () => {
    let right = 0, asked = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const g = start(5, seed);
      play(g, (r) => r, 0.2);
      asked += 9;
      right += g.st.botRight ?? 0;
    }
    expect(asked).toBe(360);
    expect(right / asked).toBeGreaterThan(OPPONENTS[4].acc - 0.1);
    expect(right / asked).toBeLessThan(OPPONENTS[4].acc + 0.1);
  });

  it('is in the gallery: menu, rival select and play scene with four answer buttons', () => {
    expect(EXAMPLES.find((e) => e.id === 'quizduel')?.section).toBe('word');
    const p = quizDuelProject();
    expect(projectProblems(p)).toEqual([]);
    // Every object a script looks up by a fixed name is in the project.
    const names = new Set(p.scenes.flatMap((sc) => sc.objects.map((o) => o.name)));
    for (const sc of p.scripts) for (const m of sc.source.matchAll(/game\.find\("([^"]+)"\)/g)) expect(names.has(m[1]), `${sc.name} looks up "${m[1]}"`).toBe(true);
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Levels', 'Play']);
    const play = p.scenes.find((s) => s.name === 'Play')!;
    for (let i = 1; i <= 4; i++) expect(play.objects.filter((o) => o.name === `Answer ${i}`).length).toBe(1);
    expect(play.objects.filter((o) => o.name.startsWith('Q line')).length).toBe(CARD_TEXT.lines);
  });
});

describe('Quiz Duel in a game feed', () => {
  it('the preview card picks categories and answers by itself, finishes the match and ignores touches', () => {
    const g = start(4, 11);
    g.f.feed.mode = 'preview';
    let tapped = false;
    for (let i = 0; i < 60 * 120 && !g.st.over; i++) {
      g.frame();
      // A tap on an answer the moment a question shows does nothing (the preview's player answers after 1.8 s or more).
      if (!tapped && g.st.core.phase() === 'question') { tapped = true; g.s.on('pointerDown', { x: 0, y: 0, world: [0, QUIZ_LAYOUT.answerY[0], 0] }); expect(g.st.core.phase()).toBe('question'); }
    }
    expect(tapped).toBe(true);
    expect(g.st.over).toBe(true);
    expect(g.st.qNo).toBe(9);
    expect(g.st.right).toBeGreaterThanOrEqual(4);
    expect(g.st.you).toBeGreaterThan(0);
    g.wait(2);
    expect(g.f.screens.has('Results')).toBe(true);
  });

  it('a run is the first three rivals: a win goes on, the third win or a loss ends it on the results', () => {
    const win = start(1);
    win.f.feed.mode = 'play';
    play(win, (r) => r, 0.4);
    expect(win.f.vars.get('won')).toBe(true);
    expect(win.f.vars.get('canNext')).toBe(true);
    expect(win.f.screens.has('Results')).toBe(true);
    const last = start(3);
    last.f.feed.mode = 'play';
    play(last, (r) => r, 0.4);
    expect(last.f.vars.get('won')).toBe(true);
    expect(last.f.vars.get('canNext')).toBe(false);
    const lose = start(2);
    lose.f.feed.mode = 'play';
    play(lose, () => null);
    expect(lose.f.vars.get('won')).toBe(false);
    expect(lose.f.vars.get('canNext')).toBe(false);
    expect(lose.f.screens.has('Results')).toBe(true);
  });

  it('the gallery example carries its feed setup', () => {
    const p = EXAMPLES.find((e) => e.id === 'quizduel')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play', set: { level: 1 } }, preview: { scene: 'Play', autoplay: 'none' }, results: { screens: ['Results'], next: 'canNext', addUp: true }, score: 'youScore' });
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
