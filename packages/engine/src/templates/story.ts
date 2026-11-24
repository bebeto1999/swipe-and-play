import type { StoryContent, StoryScene } from '@sap/templates';
import type { GameInput, Template, TemplateContext, TemplateInstance } from '../template';
import {
  INK,
  NIGHT,
  TITLE_CARD_SECONDS,
  backdrop as paintBackdrop,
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
  sprite,
  text,
  type FittedText,
} from './shared';

/**
 * Choice Story (v1.2 step 2): the title card, then the first scene: its place behind, its character in the
 * middle, its words in a text box (letter by letter, or all at once; a tap finishes them), then its two or
 * three choices as pills under it. A tap on a choice turns to the scene it leads to (a short fade). With a
 * timer, a bar runs down over the choices and a choice is made for the player when it ends, so a story
 * always ends by itself. An ending shows its banner (a good one with confetti) and the game is over
 * `ENDING_SECONDS` after its words are out (a tap ends it sooner). The score: `SCENE_POINTS` for every scene
 * seen for the first time in the run, `GOOD_POINTS` for reaching a good ending. Sounds: `choose` on a
 * choice, `good` on a good ending; the Player adds `over`. The preview's demo player reads each scene and
 * picks a choice at random (seeded), and loops. Text is fitted: at most six lines of scene text, two per
 * choice, capped sizes.
 */
export const SCENE_POINTS = 10;
export const GOOD_POINTS = 50;
export const TYPE_RATE = 45;
export const TURN_SECONDS = 0.45;
export const ENDING_SECONDS = 2.6;
/** The demo player's pause after a scene's words are out. */
export const BOT_READ = 1.3;

interface Frame {
  box: string;
  text: string;
  edge: string | null;
  choice: string;
  choiceText: string;
  choiceEdge: string | null;
  family?: string;
  bar: string;
}
const FRAMES: Readonly<Record<string, Frame>> = {
  bubble: { box: '#ffffff', text: '#1a1430', edge: null, choice: '#ff4fa3', choiceText: '#ffffff', choiceEdge: null, bar: '#ffe066' },
  book: { box: '#f6efdc', text: '#2b1d0e', edge: '#2b1d0e', choice: '#fffaf0', choiceText: '#2b1d0e', choiceEdge: '#2b1d0e', family: "Georgia, 'Times New Roman', serif", bar: '#d94f14' },
  screen: { box: 'rgba(10,12,28,0.86)', text: '#f4f1ea', edge: '#43e0ff', choice: 'rgba(10,12,28,0.86)', choiceText: '#f4f1ea', choiceEdge: '#b6f542', bar: '#b6f542' },
};

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

type Phase = 'intro' | 'scene' | 'turn' | 'ending';

const EMPTY: StoryContent = { kind: 'story', scenes: [] };

export const story: Template = {
  id: 'story',
  create(ctx: TemplateContext): TemplateInstance {
    // The words are fitted once per box and size, not every frame (measuring text is the costly part of a frame).
    const fitText: typeof fitTextOnce = fitTextCache();
    // One bitmap per place (a scene turn fades from one to the other).
    const places = new Map<string, ReturnType<typeof backdropCache>>();
    const backdrop = (c: TemplateContext, img: HTMLImageElement | null, color: string, place = '') => {
      let paint = places.get(place);
      if (!paint) places.set(place, (paint = backdropCache()));
      return paint(c, img, color);
    };
    const content: StoryContent = ctx.game.content?.kind === 'story' ? ctx.game.content : EMPTY;
    const timer = clamp(ctx.num('timer'), 0, 60);
    const instant = ctx.choice('typing') === 'instant';
    const frame = FRAMES[ctx.choice('frame')] ?? FRAMES.bubble!;
    const title = ctx.text('title') || ctx.game.title;
    const goodBanner = ctx.text('good-end') || 'A good ending!';
    const endBanner = ctx.text('the-end') || 'The end';
    const slots = [...new Set(content.scenes.flatMap((s) => [s.place, ...(s.who ? [s.who] : [])]))];
    const images = loadSlots(ctx, slots);
    // v1.2 step 5: what each frame drew where (the editor's tap to edit).
    const hits = hitMap(ctx.manifest);
    const byId = new Map(content.scenes.map((s, i) => [s.id, i] as const));

    let preview = false;
    let t = 0;
    let phase: Phase = 'intro';
    let phaseAt = 0;
    let at = 0;
    let from = -1;
    let next = -1;
    let typedAt = 0;
    let typedDone = false;
    let choicesAt = -1;
    let visited = new Set<number>();
    let score = 0;
    let good = false;
    let overSent = false;
    let pop = 0;
    let random = levelRandom(levelInfo(ctx, 0));
    let boxes: Box[] = [];
    let botAt = -1;
    let scenesSeen = 0;

    const scene = (): StoryScene | undefined => content.scenes[at];
    const shownChars = (s: StoryScene) => (instant || typedDone ? s.text.length : Math.floor((t - typedAt) * TYPE_RATE));

    const enter = (index: number) => {
      at = index;
      phase = content.scenes[index]?.ending ? 'ending' : 'scene';
      phaseAt = t;
      typedAt = t;
      typedDone = instant;
      choicesAt = -1;
      botAt = -1;
      boxes = [];
      scenesSeen += 1;
      if (!visited.has(index)) {
        visited.add(index);
        score += SCENE_POINTS;
        const s = content.scenes[index];
        if (s?.ending === 'good') {
          good = true;
          score += GOOD_POINTS;
          ctx.sound?.play('good');
        }
        pop = 0.35;
        ctx.emit.score(score);
      }
    };

    const choose = (choice: number) => {
      const s = scene();
      if (!s || phase !== 'scene' || !s.choices?.[choice]) return;
      const target = byId.get(s.choices[choice].to);
      if (target === undefined) return;
      ctx.sound?.play('choose');
      from = at;
      next = target;
      phase = 'turn';
      phaseAt = t;
      boxes = [];
    };

    const start = (mode: 'play' | 'preview') => {
      preview = mode === 'preview';
      t = 0;
      random = levelRandom(levelInfo(ctx, 0));
      visited = new Set();
      score = 0;
      good = false;
      overSent = false;
      pop = 0;
      from = -1;
      next = -1;
      boxes = [];
      scenesSeen = 0;
      if (ctx.intro?.() === false || !content.scenes.length) {
        if (content.scenes.length) enter(0);
        else {
          phase = 'ending';
          phaseAt = 0;
          typedDone = true;
        }
      } else {
        phase = 'intro';
        phaseAt = 0;
        at = 0;
      }
    };

    const unit = () => Math.min(scale(ctx), 1.2);

    const drawPlace = (index: number, alpha: number) => {
      const s = content.scenes[index];
      if (!s || alpha <= 0) return;
      ctx.g.save();
      ctx.g.globalAlpha = alpha;
      backdrop(ctx, images[s.place] ?? null, '#2b2140', s.place);
      ctx.g.restore();
      // v1.2 step 5: the place on show (the newer one while a turn fades in).
      const { w, h } = ctx.size();
      if (alpha >= 0.5) hits.add({ kind: 'slot', id: s.place }, 0, 0, w, h);
    };

    const drawCharacter = (s: StoryScene, w: number, h: number, u: number, alpha: number) => {
      if (!s.who) return;
      const size = Math.min(w * 0.5, h * 0.25, 200 * u);
      const cx = w / 2;
      const cy = h * 0.33 + Math.sin(t * 2.4) * 4 * u;
      ctx.g.save();
      ctx.g.globalAlpha = alpha;
      // A flat shadow under the feet.
      ctx.g.save();
      ctx.g.translate(cx, h * 0.33 + size * 0.47);
      ctx.g.scale(1, 0.18);
      disc(ctx, 0, 0, size * 0.34, 'rgba(16,20,24,0.3)');
      ctx.g.restore();
      if (alpha >= 0.5) hits.add({ kind: 'slot', id: s.who }, cx - size / 2, cy - size / 2, size, size);
      sprite(ctx, images[s.who] ?? null, cx, cy, size, size, () => {
        disc(ctx, cx, cy, size * 0.38, '#ffd166');
        disc(ctx, cx - size * 0.12, cy - size * 0.05, size * 0.05, NIGHT);
        disc(ctx, cx + size * 0.12, cy - size * 0.05, size * 0.05, NIGHT);
      });
      ctx.g.restore();
    };

    const drawBox = (x: number, y: number, w: number, h: number, u: number, tailX: number | null) => {
      rect(ctx, x + 4 * u, y + 5 * u, w, h, 'rgba(16,20,24,0.32)', 18 * u);
      rect(ctx, x, y, w, h, frame.box, 18 * u);
      if (tailX !== null && frame === FRAMES.bubble) {
        ctx.g.fillStyle = frame.box;
        ctx.g.beginPath();
        ctx.g.moveTo(tailX - 14 * u, y + 1);
        ctx.g.lineTo(tailX, y - 18 * u);
        ctx.g.lineTo(tailX + 14 * u, y + 1);
        ctx.g.closePath();
        ctx.g.fill();
      }
      if (frame.edge) {
        roundPath(ctx, x, y, w, h, 18 * u);
        ctx.g.strokeStyle = frame.edge;
        ctx.g.lineWidth = 3 * u;
        ctx.g.stroke();
      }
    };

    const drawScene = (w: number, h: number, u: number, alpha: number) => {
      const s = scene();
      if (!s) return;
      drawCharacter(s, w, h, u, alpha);
      const pad = 18 * u;
      const bw = w - pad * 2;
      const top = s.who ? h * 0.33 + Math.min(w * 0.5, h * 0.25, 200 * u) * 0.55 + 6 * u : h * 0.3;
      const fitted: FittedText = fitText(ctx, s.text, bw - 36 * u, 6, 20 * u, 14 * u, frame.family ? 600 : 700, frame.family);
      const shown = shownChars(s);
      if (!typedDone && shown >= s.text.length) typedDone = true;
      const visible = typedDone ? fitted : { ...fitted, lines: cutLines(fitted.lines, shown) };
      const bh = fitted.lead * fitted.lines.length + 34 * u;
      ctx.g.save();
      ctx.g.globalAlpha = alpha;
      // The ending's banner rides on the box's top edge.
      drawBox(pad, top, bw, bh, u, s.who ? w / 2 : null);
      if (alpha >= 0.5) hits.add({ kind: 'scene', index: at }, pad, top, bw, bh);
      drawLines(ctx, visible, pad + 18 * u, top + 17 * u, frame.text, 'left', frame.family ? 600 : 700, frame.family);
      if (s.ending) {
        const banner = s.ending === 'good' ? goodBanner : endBanner;
        const px = 20 * u;
        const bannerW = Math.min(bw, banner.length * px * 0.6 + 40 * u);
        ctx.g.save();
        ctx.g.translate(w / 2, top - 6 * u);
        ctx.g.rotate(s.ending === 'good' ? -0.05 : 0.04);
        rect(ctx, -bannerW / 2 - 3 * u, -22 * u, bannerW + 6 * u, 44 * u, '#ffffff', 14 * u);
        rect(ctx, -bannerW / 2, -19 * u, bannerW, 38 * u, s.ending === 'good' ? '#b6f542' : '#f4f1ea', 12 * u);
        text(ctx, banner, 0, 1 * u, px, '#101418', 'center', 900);
        ctx.g.restore();
        if (s.ending === 'good') {
          const r2 = levelRandom(levelInfo(ctx, 0), 17);
          for (let i = 0; i < 26; i += 1) {
            const x = r2() * w;
            const y = ((r2() * h * 0.6 + (t - phaseAt) * (60 + r2() * 80) * u) % (h * 0.62)) + 10 * u;
            rect(ctx, x, y, 8 * u, 4 * u, ['#ff4fa3', '#43e0ff', '#ffe066', '#b6f542'][i % 4] ?? '#ffffff', 2 * u);
          }
        }
      }
      ctx.g.restore();
      // The choices, once the words are out.
      boxes = [];
      if (s.ending || !typedDone || !s.choices?.length) return;
      if (choicesAt < 0) choicesAt = t;
      let y = top + bh + 16 * u;
      const appear = clamp((t - choicesAt) / 0.25, 0, 1);
      s.choices.forEach((choice, index) => {
        const fittedChoice = fitText(ctx, choice.text, bw - 40 * u, 2, 18 * u, 14 * u, 800, frame.family);
        const ch = Math.max(48 * u, fittedChoice.lead * fittedChoice.lines.length + 22 * u);
        boxes.push({ x: pad, y, w: bw, h: ch });
        if (alpha >= 0.5) hits.add({ kind: 'scene', index: at, choice: index }, pad, y, bw, ch);
        ctx.g.save();
        ctx.g.globalAlpha = alpha * appear;
        rect(ctx, pad + 3 * u, y + 4 * u, bw, ch, 'rgba(16,20,24,0.35)', ch / 2);
        rect(ctx, pad, y, bw, ch, frame.choice, ch / 2);
        if (frame.choiceEdge) {
          roundPath(ctx, pad, y, bw, ch, ch / 2);
          ctx.g.strokeStyle = frame.choiceEdge;
          ctx.g.lineWidth = 3 * u;
          ctx.g.stroke();
        }
        drawLines(ctx, fittedChoice, w / 2, y + (ch - fittedChoice.lead * fittedChoice.lines.length) / 2, frame.choiceText, 'center', 800, frame.family);
        ctx.g.restore();
        y += ch + 10 * u;
      });
      if (timer > 0) {
        const k = clamp(1 - (t - choicesAt) / timer, 0, 1);
        rect(ctx, pad, y + 2 * u, bw, 8 * u, 'rgba(16,20,24,0.45)', 4 * u);
        rect(ctx, pad, y + 2 * u, bw * k, 8 * u, k < 0.25 ? '#ff4d4d' : frame.bar, 4 * u);
      }
    };

    const drawIntro = (w: number, h: number, u: number) => {
      const cw = w - 48 * u;
      const fitted = fitText(ctx, title, cw - 40 * u, 2, 30 * u, 20 * u, 900, frame.family);
      const ch = fitted.lead * fitted.lines.length + 70 * u;
      const cy = h * 0.48;
      drawBox(24 * u, cy - ch / 2, cw, ch, u, null);
      hits.add({ kind: 'text', id: 'title' }, 24 * u, cy - ch / 2, cw, ch);
      drawLines(ctx, fitted, w / 2, cy - ch / 2 + 20 * u, frame.text, 'center', 900, frame.family);
      text(ctx, 'a choice story', w / 2, cy + ch / 2 - 24 * u, 15 * u, frame.text, 'center', 700);
      text(ctx, preview ? 'preview' : 'tap a choice to go on', w / 2, cy + ch / 2 + 28 * u, 14 * u, INK, 'center', 700);
    };

    const draw = () => {
      const { w, h } = ctx.size();
      const u = unit();
      hits.clear();
      if (phase === 'turn') {
        const k = clamp((t - phaseAt) / TURN_SECONDS, 0, 1);
        drawPlace(from, 1);
        drawPlace(next, k);
        rect(ctx, 0, 0, w, h, 'rgba(16,20,24,0.12)');
        drawScene(w, h, u, 1 - k);
      } else {
        drawPlace(at, 1);
        if (!content.scenes.length) paintBackdrop(ctx, null, '#2b2140');
        rect(ctx, 0, 0, w, h, 'rgba(16,20,24,0.12)');
        if (phase === 'intro') drawIntro(w, h, u);
        else drawScene(w, h, u, 1);
      }
      if (phase !== 'intro') scoreSticker(ctx, score, pop, u);
    };

    return {
      start,
      hitTest: (x, y) => (inCanvas(ctx, x, y) ? hits.at(x, y) : null),
      parts: () => hits.all(),
      tick(dt, elapsed) {
        t = elapsed;
        pop = decay(pop, dt);
        if (phase === 'intro' && t - phaseAt >= TITLE_CARD_SECONDS) enter(0);
        else if (phase === 'turn' && t - phaseAt >= TURN_SECONDS) enter(next);
        draw();
        const s = scene();
        if (phase === 'scene' && s && typedDone && choicesAt >= 0) {
          const count = s.choices?.length ?? 0;
          if (preview && botAt < 0) botAt = t + BOT_READ;
          if (preview && t >= botAt && count) choose(Math.floor(random() * count));
          else if (timer > 0 && t - choicesAt >= timer && count) choose(Math.floor(random() * count));
        }
        if (phase === 'ending' && typedDone && !overSent) {
          if (botAt < 0) botAt = t;
          if (t - botAt >= (preview ? 2 : ENDING_SECONDS)) {
            overSent = true;
            ctx.emit.over(score);
          }
        }
      },
      input(event: GameInput) {
        if (event.kind !== 'tap') return;
        if (phase === 'intro') {
          enter(0);
          return;
        }
        if (phase === 'ending') {
          if (!typedDone) typedDone = true;
          else if (!overSent && t - botAt >= 0.8) {
            overSent = true;
            ctx.emit.over(score);
          }
          return;
        }
        if (phase !== 'scene') return;
        if (!typedDone) {
          typedDone = true;
          return;
        }
        const hit = boxes.findIndex((b) => event.x >= b.x && event.x <= b.x + b.w && event.y >= b.y && event.y <= b.y + b.h);
        if (hit >= 0) choose(hit);
      },
      inspect: () => {
        const s = scene();
        const out: Record<string, number | boolean | string> = { phase, scene: s?.id ?? '', scenes: scenesSeen, score, good, ending: s?.ending ?? '', typed: typedDone, choices: boxes.length };
        boxes.forEach((b, i) => {
          out[`choice${i}x`] = Math.round(b.x + b.w / 2);
          out[`choice${i}y`] = Math.round(b.y + b.h / 2);
        });
        return out;
      },
    };
  },
};

/** The fitted lines cut to the first `count` characters (the typewriter): whole lines, then part of the next. */
function cutLines(lines: readonly string[], count: number): string[] {
  const out: string[] = [];
  let left = Math.max(0, count);
  for (const line of lines) {
    if (left <= 0) break;
    out.push(line.slice(0, left));
    left -= line.length + 1;
  }
  return out;
}
