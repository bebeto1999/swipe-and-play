import { getManifest, type QuizContent } from '@sap/templates';
import { describe, expect, it } from 'vitest';
import { harness, run, tap, hold, drag } from '../test/harness';
import { Player } from '../player';
import type { GameInput } from '../template';
import { FINAL_SECONDS, POINTS, SPEED_POINTS, quiz } from './quiz';
import { TITLE_CARD_SECONDS } from './shared';

// Quiz with known questions and no shuffling, so the test knows where the right answer is.
const QUESTIONS: QuizContent['questions'] = [
  { text: 'Which planet is known as the red planet?', answers: ['Venus', 'Mars', 'Jupiter'], correct: 1 },
  { text: 'How many legs does a spider have?', answers: ['Six', 'Eight'], correct: 1 },
  { text: 'Which of these is a fruit?', answers: ['Tomato', 'Carrot', 'Potato', 'Onion'], correct: 0 },
];
const plain = (extra: Record<string, number | boolean | string> = {}, questions = QUESTIONS) => ({
  params: { timer: 10, lives: 0, shuffle: false, 'shuffle-questions': false, layout: 'stack', style: 'show', ...extra },
  content: { kind: 'quiz' as const, questions },
});
/** The centre of the shown answer `i` (from the template's own layout). */
const at = (h: ReturnType<typeof harness>, i: number): GameInput => tap(Number(h.inspect()[`answer${i}x`]), Number(h.inspect()[`answer${i}y`]));
const past = (h: ReturnType<typeof harness>, seconds: number) => h.frames(Math.ceil(seconds * 60));

describe('quiz template', () => {
  it('runs 900 frames in play and in preview without throwing; the preview answers by itself and loops', () => {
    for (const mode of ['play', 'preview'] as const) {
      const h = run(quiz, mode);
      expect(() => h.frames(900)).not.toThrow();
      if (mode === 'preview') {
        expect(h.over).toBe(false);
        expect(h.scores.length, 'the demo player scores').toBeGreaterThan(0);
      }
    }
  });

  it('plays a quiz to a score: right answers score, faster is worth more, the tally ends the game', () => {
    const h = run(quiz, 'play', { overrides: plain() });
    expect(h.inspect().phase).toBe('intro');
    past(h, TITLE_CARD_SECONDS + 0.1);
    expect(h.inspect()).toMatchObject({ phase: 'ask', question: 0, answers: 3, correct: 1 });
    // Right at once: full speed points.
    h.input(at(h, 1));
    expect(h.scores.at(-1)).toBeGreaterThanOrEqual(POINTS + SPEED_POINTS - 1);
    expect(h.inspect().phase).toBe('reveal');
    past(h, 1.6);
    // Wrong: no points, no lives to lose.
    expect(h.inspect()).toMatchObject({ phase: 'ask', question: 1 });
    h.input(at(h, 0));
    const after = h.scores.length;
    past(h, 1.6);
    // Right after five seconds: fewer speed points.
    past(h, 5);
    h.input(at(h, 0));
    expect(h.scores.length).toBe(after + 1);
    const last = (h.scores.at(-1) ?? 0) - (h.scores.at(-2) ?? 0);
    expect(last).toBeGreaterThan(POINTS);
    expect(last).toBeLessThan(POINTS + SPEED_POINTS);
    past(h, 1.6);
    expect(h.inspect()).toMatchObject({ phase: 'final', right: 2 });
    expect(h.over).toBe(false);
    past(h, FINAL_SECONDS + 0.1);
    expect(h.over).toBe(true);
    expect(h.overs).toEqual([h.scores.at(-1)]);
  });

  it('ends on its own without input: every timer runs out, each a wrong answer', () => {
    const h = run(quiz, 'play', { overrides: plain({ timer: 5 }) });
    h.until(60);
    expect(h.over).toBe(true);
    expect(h.overs).toEqual([0]);
    expect(h.t).toBeLessThan(TITLE_CARD_SECONDS + 3 * (5 + 1.5) + FINAL_SECONDS + 1);
  });

  it('with lives, wrong answers cost them and the last one ends the quiz early', () => {
    const h = run(quiz, 'play', { overrides: plain({ lives: 1 }) });
    past(h, TITLE_CARD_SECONDS + 0.1);
    h.input(at(h, 0));
    expect(h.inspect().lives).toBe(0);
    past(h, 1.6);
    expect(h.inspect().phase).toBe('final');
    past(h, FINAL_SECONDS + 0.1);
    expect(h.overs).toEqual([0]);
  });

  it('a tap skips the title card; taps outside the answers and the other inputs change nothing', () => {
    const h = run(quiz, 'play', { overrides: plain() });
    h.frames(2);
    h.input(tap(5, 5));
    h.frames(1);
    expect(h.inspect().phase).toBe('ask');
    const before = h.inspect();
    for (const input of [tap(2, 2), hold('start'), hold('end', 400), drag('start', 0), drag('move', 40), drag('end', 60)]) h.input(input);
    h.frames(1);
    expect(h.inspect()).toMatchObject({ phase: 'ask', question: before.question, score: 0 });
  });

  it('shuffles the answers and the questions with the level seed: the same order every time', () => {
    const shuffled = plain({ shuffle: true, 'shuffle-questions': true });
    const orders = [0, 1].map(() => {
      const h = run(quiz, 'play', { overrides: { ...shuffled, levels: [{ pattern: 'quiz', seed: 42 }] } });
      past(h, TITLE_CARD_SECONDS + 0.1);
      return [h.inspect().correct, h.inspect().answers];
    });
    expect(orders[0]).toEqual(orders[1]);
  });

  it('lays out four long answers two by two inside a small phone screen', () => {
    const long = [{ text: 'A question long enough to need a few lines on a small phone screen, to see the fit?', answers: ['An answer of thirty-two letters!', 'Another answer, quite long too..', 'Short', 'Mid-length answer'], correct: 2 }, QUESTIONS[1]!];
    for (const size of [{ w: 375, h: 667 }, { w: 412, h: 915 }]) {
      for (const layout of ['stack', 'grid']) {
        const h = run(quiz, 'play', { overrides: plain({ layout }, long), size });
        past(h, TITLE_CARD_SECONDS + 0.1);
        const info = h.inspect();
        for (let i = 0; i < 4; i += 1) {
          expect(Number(info[`answer${i}x`])).toBeLessThan(size.w);
          expect(Number(info[`answer${i}y`]), `${layout} ${size.h}: answer ${i}`).toBeLessThan(size.h - 22);
        }
      }
    }
  });

  it('asks for its sounds: right, wrong and the last seconds’ ticks', () => {
    const h = run(quiz, 'play', { overrides: plain({ timer: 5 }) });
    past(h, TITLE_CARD_SECONDS + 0.1);
    h.input(at(h, 1));
    past(h, 1.6);
    past(h, 6);
    expect(h.sounds.slice(0, 1)).toEqual(['right']);
    expect(h.sounds.filter((s) => s === 'tick')).toHaveLength(3);
    expect(h.sounds).toContain('wrong');
  });
});

describe('the quiz under the Player: tap only', () => {
  it('hears a tap, never a vertical swipe (the feed keeps it), and prevents nothing', () => {
    const manifest = getManifest('quiz')!;
    expect(manifest.inputs).toEqual(['tap']);
    const canvas = document.createElement('canvas');
    const heard: GameInput[] = [];
    const h = harness(quiz, { overrides: plain() });
    const player = new Player({ canvas, game: h.game, manifest, template: quiz, onInput: (e) => heard.push(e), raf: () => 0, caf: () => undefined });
    const fire = (type: string, x: number, y: number, ts: number) => {
      const e = new MouseEvent(type, { clientX: x, clientY: y, cancelable: true, bubbles: true });
      Object.defineProperty(e, 'isPrimary', { value: true });
      Object.defineProperty(e, 'pointerId', { value: 1 });
      Object.defineProperty(e, 'timeStamp', { value: ts });
      canvas.dispatchEvent(e);
      return e.defaultPrevented;
    };
    const prevented = [fire('pointerdown', 100, 400, 1000), fire('pointermove', 102, 340, 1040), fire('pointermove', 103, 200, 1080), fire('pointerup', 103, 180, 1100)];
    expect(prevented.every((p) => !p)).toBe(true);
    expect(heard, 'a vertical swipe is the feed’s').toEqual([]);
    fire('pointerdown', 100, 400, 2000);
    fire('pointerup', 101, 401, 2060);
    expect(heard.map((e) => e.kind)).toEqual(['tap']);
    player.destroy();
  });
});
