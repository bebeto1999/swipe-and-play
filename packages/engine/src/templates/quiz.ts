import type { QuizContent, QuizQuestion } from '@sap/templates';
import type { GameInput, Template, TemplateContext, TemplateInstance } from '../template';
import {
  INK,
  NIGHT,
  TITLE_CARD_SECONDS,
  backdropCache,
  clamp,
  decay,
  disc,
  drawLines,
  fitText as fitTextOnce,
  fitTextCache,
  hitMap,
  inCanvas,
  levelInfo,
  levelRandom,
  loadSlots,
  rect,
  roundPath,
  scale,
  scoreSticker,
  shuffledIndexes,
  sprite,
  text,
  type FittedText,
} from './shared';

/**
 * Quiz (v1.2 step 2): the title card, then each question in turn on a card under the host, its answers
 * as big buttons (stacked, or two by two) and a timer bar; tap the right answer. A right answer scores
 * `POINTS` plus up to `SPEED_POINTS` for the time left, then the right one shows for the manifest's reveal
 * seconds (a wrong tap or the timer running out shows it too, and costs a life when the game has lives).
 * After the last question (or the last life) the tally shows for `FINAL_SECONDS`, then the game is over
 * with the score. Answers and questions may be shuffled (seeded by the level, so a game plays the same
 * way twice). Sounds: `right`, `wrong`, `tick` for each of the last three seconds; the Player adds `over`.
 * The preview's demo player answers every question after a second or two, mostly right, and loops.
 * Text sizes are capped and fitted (`fitText`): a question takes at most five lines, an answer two (three
 * two by two), smaller type before an ellipsis.
 */
export const POINTS = 100;
export const SPEED_POINTS = 50;
export const FINAL_SECONDS = 2.2;
export const TICK_SECONDS = 3;
/** The demo player's chance of a right answer. */
export const BOT_RIGHT = 0.78;

interface Style {
  card: string;
  cardText: string;
  cardEdge: string | null;
  answers: readonly string[];
  answerText: string;
  answerEdge: string | null;
  badge: string;
  badgeText: string;
  bar: string;
}
const STYLES: Readonly<Record<string, Style>> = {
  show: { card: '#fffaf0', cardText: '#1a1430', cardEdge: null, answers: ['#ff4fa3', '#2f9bff', '#ff9f1c', '#3fbf6a'], answerText: '#ffffff', answerEdge: null, badge: 'rgba(255,255,255,0.9)', badgeText: '#1a1430', bar: '#ffe066' },
  paper: { card: '#f4f1ea', cardText: '#101418', cardEdge: '#101418', answers: ['#ffffff', '#ffffff', '#ffffff', '#ffffff'], answerText: '#101418', answerEdge: '#101418', badge: '#101418', badgeText: '#f4f1ea', bar: '#ff4fa3' },
  neon: { card: 'rgba(12,8,32,0.86)', cardText: '#f4f1ea', cardEdge: '#43e0ff', answers: ['rgba(12,8,32,0.86)', 'rgba(12,8,32,0.86)', 'rgba(12,8,32,0.86)', 'rgba(12,8,32,0.86)'], answerText: '#f4f1ea', answerEdge: '#ff4fa3', badge: '#43e0ff', badgeText: '#0a0518', bar: '#b6f542' },
};
const RIGHT = '#2fbf62';
const WRONG = '#ff4d4d';
const LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Phase = 'intro' | 'ask' | 'reveal' | 'final';

const EMPTY: QuizContent = { kind: 'quiz', questions: [] };

export const quiz: Template = {
  id: 'quiz',
  create(ctx: TemplateContext): TemplateInstance {
    // The words are fitted once per box and size, not every frame (measuring text is the costly part of a frame).
    const fitText: typeof fitTextOnce = fitTextCache();
    const backdrop = backdropCache();
    const content: QuizContent = ctx.game.content?.kind === 'quiz' ? ctx.game.content : EMPTY;
    const spec = ctx.manifest.content?.kind === 'quiz' ? ctx.manifest.content : null;
    const reveal = spec?.reveal ?? 1.5;
    const timer = clamp(ctx.num('timer') || 12, 3, 60);
    const maxLives = Math.max(0, Math.round(ctx.num('lives')));
    const shuffleAnswers = ctx.bool('shuffle');
    const shuffleQuestions = ctx.bool('shuffle-questions');
    const grid = ctx.choice('layout') === 'grid';
    const style = STYLES[ctx.choice('style')] ?? STYLES.show!;
    const title = ctx.text('title') || ctx.game.title;
    const perfectText = ctx.text('perfect');
    const images = loadSlots(ctx, ['backdrop', 'host']);
    // v1.2 step 5: what each frame drew where (the editor's tap to edit).
    const hits = hitMap(ctx.manifest);
    const total = content.questions.length;

    let preview = false;
    let t = 0;
    let phase: Phase = 'intro';
    let phaseAt = 0;
    let order: number[] = [];
    let at = 0;
    let answers: number[] = [];
    let chosen: number | null = null;
    let score = 0;
    let right = 0;
    let lives = maxLives;
    let lost = false;
    let left = timer;
    let tickNext = TICK_SECONDS;
    let bot: { at: number; pick: number } | null = null;
    let overSent = false;
    let pop = 0;
    let joy = 0;
    let shake = 0;
    let random = levelRandom(levelInfo(ctx, 0));
    let boxes: Box[] = [];

    const question = (): QuizQuestion | undefined => content.questions[order[at] ?? -1];
    const rightShown = (): number => answers.indexOf(question()?.correct ?? -1);

    const ask = (index: number) => {
      at = index;
      const q = question();
      const count = q?.answers.length ?? 0;
      answers = shuffleAnswers ? shuffledIndexes(count, random) : Array.from({ length: count }, (_, i) => i);
      chosen = null;
      left = timer;
      tickNext = TICK_SECONDS;
      phase = 'ask';
      phaseAt = t;
      bot = null;
      if (preview && count > 0) {
        const wait = Math.min(timer - 0.4, 1.1 + random() * 1.6);
        const correct = rightShown();
        const wrong = (correct + 1 + Math.floor(random() * Math.max(1, count - 1))) % count;
        bot = { at: t + wait, pick: random() < BOT_RIGHT ? correct : wrong };
      }
    };

    const answer = (shown: number | null) => {
      if (phase !== 'ask') return;
      chosen = shown;
      if (shown !== null && shown === rightShown()) {
        right += 1;
        score += POINTS + Math.round((SPEED_POINTS * left) / timer);
        pop = 0.35;
        joy = 0.6;
        ctx.sound?.play('right');
        ctx.emit.score(score);
      } else {
        shake = 0.5;
        ctx.sound?.play('wrong');
        if (maxLives > 0) {
          lives -= 1;
          if (lives <= 0) lost = true;
        }
      }
      phase = 'reveal';
      phaseAt = t;
    };

    const start = (mode: 'play' | 'preview') => {
      preview = mode === 'preview';
      t = 0;
      random = levelRandom(levelInfo(ctx, 0));
      order = shuffleQuestions ? shuffledIndexes(total, random) : Array.from({ length: total }, (_, i) => i);
      score = 0;
      right = 0;
      lives = maxLives;
      lost = false;
      overSent = false;
      pop = 0;
      joy = 0;
      shake = 0;
      boxes = [];
      if (ctx.intro?.() === false || total === 0) {
        if (total) ask(0);
        else {
          phase = 'final';
          phaseAt = 0;
        }
      } else {
        phase = 'intro';
        phaseAt = 0;
        at = 0;
      }
    };

    /** The size unit: a 360 px phone is 1; capped so type never grows past a phone's. */
    const unit = () => Math.min(scale(ctx), 1.2);

    const drawCard = (x: number, y: number, w: number, h: number, u: number) => {
      rect(ctx, x + 4 * u, y + 5 * u, w, h, 'rgba(16,20,24,0.35)', 18 * u);
      rect(ctx, x, y, w, h, style.card, 18 * u);
      if (style.cardEdge) {
        roundPath(ctx, x, y, w, h, 18 * u);
        ctx.g.strokeStyle = style.cardEdge;
        ctx.g.lineWidth = 3 * u;
        ctx.g.stroke();
      }
    };

    const drawHost = (cx: number, cy: number, size: number, u: number) => {
      const bob = Math.sin(t * 3) * 3 * u - joy * 18 * u;
      const dx = shake > 0 ? Math.sin(t * 60) * 6 * u * shake : 0;
      hits.add({ kind: 'slot', id: 'host' }, cx + dx - size / 2, cy + bob - size / 2, size, size);
      sprite(ctx, images.host, cx + dx, cy + bob, size, size, () => {
        disc(ctx, cx + dx, cy + bob, size * 0.4, '#ffd166');
        disc(ctx, cx + dx - size * 0.13, cy + bob - size * 0.05, size * 0.06, NIGHT);
        disc(ctx, cx + dx + size * 0.13, cy + bob - size * 0.05, size * 0.06, NIGHT);
      });
    };

    const drawIntro = (w: number, h: number, u: number) => {
      const cw = w - 48 * u;
      const fitted = fitText(ctx, title, cw - 40 * u, 2, 30 * u, 20 * u, 900);
      const ch = fitted.lead * fitted.lines.length + 92 * u;
      const cy = h * 0.46;
      if (images.host) drawHost(w / 2, cy - ch / 2 - 64 * u, 112 * u, u);
      drawCard(24 * u, cy - ch / 2, cw, ch, u);
      hits.add({ kind: 'text', id: 'title' }, 24 * u, cy - ch / 2, cw, ch);
      drawLines(ctx, fitted, w / 2, cy - ch / 2 + 24 * u, style.cardText, 'center', 900);
      const line = `${total} question${total === 1 ? '' : 's'}${maxLives > 0 ? `, ${maxLives} ${maxLives === 1 ? 'life' : 'lives'}` : ''}`;
      text(ctx, line, w / 2, cy + ch / 2 - 30 * u, 16 * u, style.cardText, 'center', 700);
      text(ctx, preview ? 'preview' : 'tap the right answer', w / 2, cy + ch / 2 + 30 * u, 14 * u, INK, 'center', 700);
    };

    const drawAsk = (w: number, h: number, u: number) => {
      const q = question();
      if (!q) return;
      const pad = 18 * u;
      // The counter (or the lives) top left; the score sticker top right.
      if (maxLives > 0) {
        for (let i = 0; i < maxLives; i += 1) {
          const x = 26 * u + i * 22 * u;
          if (i < lives) disc(ctx, x, 50 * u, 8 * u, '#ff4fa3');
          else disc(ctx, x, 50 * u, 6 * u, 'rgba(244,241,234,0.45)');
        }
        text(ctx, `${at + 1}/${total}`, 18 * u, 78 * u, 14 * u, INK, 'left', 800);
      } else {
        rect(ctx, 16 * u, 32 * u, 70 * u, 34 * u, 'rgba(16,20,24,0.6)', 17 * u);
        text(ctx, `${at + 1}/${total}`, 51 * u, 49 * u, 16 * u, INK, 'center', 800);
      }
      scoreSticker(ctx, score, pop, u);
      const hostSize = images.host ? 78 * u : 0;
      if (images.host) drawHost(w / 2, 122 * u, hostSize, u);
      // The question card.
      const cardTop = images.host ? 122 * u + hostSize / 2 + 4 * u : 84 * u;
      const cw = w - pad * 2;
      const fitted: FittedText = fitText(ctx, q.text, cw - 36 * u, 5, 22 * u, 15 * u, 800);
      const ch = Math.max(84 * u, fitted.lead * fitted.lines.length + 34 * u);
      drawCard(pad, cardTop, cw, ch, u);
      const asked = order[at] ?? at;
      hits.add({ kind: 'question', index: asked }, pad, cardTop, cw, ch);
      drawLines(ctx, fitted, w / 2, cardTop + (ch - fitted.lead * fitted.lines.length) / 2, style.cardText, 'center', 800);
      // The timer bar.
      const barTop = cardTop + ch + 12 * u;
      const k = phase === 'ask' ? clamp(left / timer, 0, 1) : 0;
      rect(ctx, pad, barTop, cw, 10 * u, 'rgba(16,20,24,0.45)', 5 * u);
      if (k > 0) rect(ctx, pad, barTop, cw * k, 10 * u, left <= TICK_SECONDS ? WRONG : style.bar, 5 * u);
      // The answers.
      const top = barTop + 26 * u;
      const bottom = h - 22 * u;
      const n = answers.length;
      const gap = 12 * u;
      const cols = grid ? 2 : 1;
      const rows = Math.ceil(n / cols);
      const bw = (cw - gap * (cols - 1)) / cols;
      const bh = Math.max(44 * u, Math.min(grid ? 128 * u : 78 * u, (bottom - top - gap * (rows - 1)) / rows));
      const shownRight = rightShown();
      boxes = [];
      answers.forEach((original, shown) => {
        const x = pad + (shown % cols) * (bw + gap);
        const y = top + Math.floor(shown / cols) * (bh + gap);
        boxes.push({ x, y, w: bw, h: bh });
        hits.add({ kind: 'question', index: asked, answer: original }, x, y, bw, bh);
        const revealing = phase !== 'ask';
        const isRight = shown === shownRight;
        const isChosen = shown === chosen;
        const fill = revealing && isRight ? RIGHT : revealing && isChosen ? WRONG : (style.answers[shown % style.answers.length] ?? '#ffffff');
        const dim = revealing && !isRight && !isChosen;
        ctx.g.save();
        ctx.g.globalAlpha = dim ? 0.38 : 1;
        rect(ctx, x + 3 * u, y + 5 * u, bw, bh, 'rgba(16,20,24,0.4)', 16 * u);
        rect(ctx, x, y, bw, bh, fill, 16 * u);
        if (style.answerEdge && !(revealing && (isRight || isChosen))) {
          roundPath(ctx, x, y, bw, bh, 16 * u);
          ctx.g.strokeStyle = style.answerEdge;
          ctx.g.lineWidth = 3 * u;
          ctx.g.stroke();
        }
        const badge = 15 * u;
        const bx = grid ? x + badge + 8 * u : x + badge + 12 * u;
        const by = grid ? y + badge + 8 * u : y + bh / 2;
        const mark = revealing && isRight ? '✓' : revealing && isChosen ? '✕' : (LETTERS[shown] ?? '?');
        disc(ctx, bx, by, badge, revealing && (isRight || isChosen) ? '#ffffff' : style.badge);
        text(ctx, mark, bx, by + 1 * u, 15 * u, revealing && (isRight || isChosen) ? fill : style.badgeText, 'center', 900);
        const textColor = revealing && (isRight || isChosen) ? '#ffffff' : style.answerText;
        const label = q.answers[original] ?? '';
        if (grid) {
          const fittedAnswer = fitText(ctx, label, bw - 20 * u, 3, 18 * u, 13 * u, 800);
          const block = fittedAnswer.lead * fittedAnswer.lines.length;
          drawLines(ctx, fittedAnswer, x + bw / 2, y + Math.max(badge * 2 + 10 * u, (bh - block) / 2 + 8 * u), textColor, 'center', 800);
        } else {
          const tx = bx + badge + 12 * u;
          const fittedAnswer = fitText(ctx, label, x + bw - tx - 14 * u, 2, 19 * u, 14 * u, 800);
          drawLines(ctx, fittedAnswer, tx, y + (bh - fittedAnswer.lead * fittedAnswer.lines.length) / 2, textColor, 'left', 800);
        }
        ctx.g.restore();
      });
    };

    const drawFinal = (w: number, h: number, u: number) => {
      rect(ctx, 0, 0, w, h, 'rgba(16,20,24,0.45)');
      const cw = w - 56 * u;
      const ch = 210 * u;
      const top = h * 0.5 - ch / 2;
      if (images.host) drawHost(w / 2, top - 58 * u, 104 * u, u);
      drawCard(28 * u, top, cw, ch, u);
      text(ctx, lost ? 'Out of lives' : right === total && total > 0 ? perfectText : 'Quiz over', w / 2, top + 36 * u, 18 * u, style.cardText, 'center', 800);
      text(ctx, `${right} / ${total}`, w / 2, top + 92 * u, 50 * u, style.cardText, 'center', 900);
      text(ctx, 'right answers', w / 2, top + 136 * u, 16 * u, style.cardText, 'center', 700);
      text(ctx, `${score} points`, w / 2, top + 174 * u, 18 * u, style.cardText, 'center', 800);
    };

    const draw = () => {
      const { w, h } = backdrop(ctx, images.backdrop, '#2a1f4f');
      hits.clear();
      hits.add({ kind: 'slot', id: 'backdrop' }, 0, 0, w, h);
      const u = unit();
      // A soft shade keeps the words readable on any backdrop.
      rect(ctx, 0, 0, w, h, 'rgba(16,20,24,0.18)');
      if (phase === 'intro') drawIntro(w, h, u);
      else if (phase === 'final') drawFinal(w, h, u);
      else drawAsk(w, h, u);
    };

    return {
      start,
      hitTest: (x, y) => (inCanvas(ctx, x, y) ? hits.at(x, y) : null),
      parts: () => hits.all(),
      tick(dt, elapsed) {
        t = elapsed;
        pop = decay(pop, dt);
        joy = decay(joy, dt);
        shake = decay(shake, dt);
        if (phase === 'intro' && t - phaseAt >= TITLE_CARD_SECONDS) ask(0);
        else if (phase === 'ask') {
          left = Math.max(0, timer - (t - phaseAt));
          if (tickNext > 0 && left <= tickNext && left > 0) {
            ctx.sound?.play('tick');
            tickNext -= 1;
          }
          if (bot && t >= bot.at) answer(bot.pick);
          else if (left <= 0) answer(null);
        } else if (phase === 'reveal' && t - phaseAt >= reveal) {
          if (lost || at + 1 >= total) {
            phase = 'final';
            phaseAt = t;
          } else ask(at + 1);
        }
        draw();
        if (phase === 'final' && t - phaseAt >= FINAL_SECONDS && !overSent) {
          overSent = true;
          ctx.emit.over(score);
        }
      },
      input(event: GameInput) {
        if (event.kind !== 'tap') return;
        if (phase === 'intro') {
          ask(0);
          return;
        }
        if (phase !== 'ask') return;
        const hit = boxes.findIndex((b) => event.x >= b.x && event.x <= b.x + b.w && event.y >= b.y && event.y <= b.y + b.h);
        if (hit >= 0) answer(hit);
      },
      inspect: () => {
        const out: Record<string, number | boolean | string> = { phase, question: at, questions: total, score, right, lives, left: Math.round(left * 10) / 10, correct: rightShown(), answers: boxes.length };
        boxes.forEach((b, i) => {
          out[`answer${i}x`] = Math.round(b.x + b.w / 2);
          out[`answer${i}y`] = Math.round(b.y + b.h / 2);
        });
        return out;
      },
    };
  },
};
