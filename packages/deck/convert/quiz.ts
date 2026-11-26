import type { QuizContent } from '@sap/templates';
import type { AskQuestion, Card, Count, Thing } from '../src/schema';
import type { TimerWord } from '../src/vocabulary';
import { artOf, header, levelClocks, levelRandom, packOf, type ConvertInput, type ConvertNote, type Converted } from './common';

/**
 * Quiz (v2.0 step 13): one Ask card (tap style) with the questions in the order a v1 play deals them (`dealQuiz`: the
 * level's random stream shuffles the questions, then each question's answers, as the engine does), the host as the
 * asker, the clock the nearest timer word, every question played (`pass: 0`, the seam this step adds: v1 plays them
 * all and ends with the score), a wrong answer or the clock costing a life when the game has lives.
 */

/** The engine's shuffle (`shared.ts` `shuffledIndexes`). */
function shuffled(count: number, random: () => number): number[] {
  const out = Array.from({ length: count }, (_, i) => i);
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j] as number, out[i] as number];
  }
  return out;
}

/** The questions as a v1 play deals them: in play order, each with its answers in the order shown and the right one's index. */
export function dealQuiz(input: ConvertInput): AskQuestion[] {
  const { game } = input;
  const content = game.content?.kind === 'quiz' ? (game.content as QuizContent) : { kind: 'quiz' as const, questions: [] };
  const level = levelClocks(input)[0] ?? { seed: 1, index: 0 };
  const random = levelRandom(level);
  const total = content.questions.length;
  const order = game.params['shuffle-questions'] === true ? shuffled(total, random) : Array.from({ length: total }, (_, i) => i);
  return order.flatMap((index) => {
    const q = content.questions[index];
    if (!q) return [];
    const shown = game.params.shuffle === true ? shuffled(q.answers.length, random) : q.answers.map((_, i) => i);
    return [{ text: q.text, answers: shown.map((i) => q.answers[i] ?? ''), right: shown.indexOf(q.correct) }];
  });
}

/** v1's seconds a question as the nearest clock word (quick 6 s, calm 12 s). */
export const timerWord = (seconds: number): TimerWord => (seconds <= 8 ? 'quick' : 'calm');

export function quiz(input: ConvertInput): Converted {
  const { game } = input;
  const notes: ConvertNote[] = [];
  const lives = Math.max(0, Math.round(typeof game.params.lives === 'number' ? game.params.lives : 0));
  const timer = Math.min(60, Math.max(3, (typeof game.params.timer === 'number' ? game.params.timer : 12) || 12));
  const counts: Count[] = [{ id: 'score', label: 'Score', start: 0, role: 'score' }, ...(lives > 0 ? [{ id: 'lives', label: 'Lives', start: lives, role: 'lives' as const, max: lives }] : [])];
  const things: Thing[] = [{ id: 'host', name: 'Host', look: { art: artOf(game, 'host', 'pack:hero'), size: 'big' }, body: { is: 'ghost' } }];
  const card: Card = {
    id: 'quiz',
    kind: 'ask',
    name: 'The quiz',
    style: 'tap',
    questions: dealQuiz(input),
    timer: timerWord(timer),
    pass: 0,
    asker: 'host',
    put: [{ of: 'host', x: 132, y: 40 }],
  };
  if (timer !== (timerWord(timer) === 'quick' ? 6 : 12)) notes.push({ key: 'quiz.timer', text: `The clock is ${timerWord(timer)} (${timerWord(timer) === 'quick' ? 6 : 12} s a question; v1: ${timer} s).` });
  notes.push({ key: 'quiz.score', text: 'A right answer scores 1 (v1: 100 plus up to 50 for speed).' });
  if (game.texts.perfect) notes.push({ key: 'quiz.words', text: 'The perfect-score line is the runtime’s own end card.' });
  return { deck: { ...header(game, { pack: packOf(game, ['host', 'backdrop']) }), counts, things, cards: [card] }, notes };
}
