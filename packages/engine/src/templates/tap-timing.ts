import type { GameInput, Template, TemplateContext, TemplateInstance } from '../template';
import {
  INK,
  NIGHT,
  RED,
  backdrop,
  clamp,
  decay,
  disc,
  hud,
  levelInfo,
  levelRandom,
  loadSlots,
  rect,
  ring,
  scale,
  shade,
  sprite,
  titleCard,
  toast,
  type LevelInfo,
} from './shared';

/**
 * Tap Timing: notes ride a track towards the hero and land on the beat; tap when one is in the
 * hit zone. A hit grows the streak (and the multiplier), a miss or a stray tap costs a life.
 * Patterns: `steady` has a note on every beat, `syncopated` rests on some beats (a seeded
 * rhythm), `accelerating` speeds the beat up over the level. The beat style only changes the
 * look: `pulse` (notes throb), `ring` (a ring closes on the hero), `bounce` (notes hop in).
 * Sounds (step 19): `hit` on a hit, `miss` on a miss or a stray tap; the Player adds the `over` sting.
 */
export const LEAD_IN = 1.2;
/** A note is on screen for this many beats before it lands on the hero. */
export const TRAVEL_BEATS = 2;

interface Note {
  /** The second the note lands. */
  at: number;
  judged: boolean;
  hit: boolean;
  /** Preview only: when the demo player taps for this note (null: it lets the note pass). */
  botAt: number | null;
}

interface StyleColors {
  bg: string;
  note: string;
  zone: string;
}
const PULSE_COLORS: StyleColors = { bg: '#1b1033', note: '#ff4fa3', zone: '#b6f542' };
const STYLE_COLORS: Record<string, StyleColors> = {
  pulse: PULSE_COLORS,
  ring: { bg: '#0f2a2a', note: '#ffb347', zone: '#43b0ff' },
  bounce: { bg: '#2a1a0f', note: '#b6f542', zone: '#ff4fa3' },
};

export const tapTiming: Template = {
  id: 'tap-timing',
  create(ctx: TemplateContext): TemplateInstance {
    const bpm = clamp(ctx.num('bpm') || 100, 30, 300);
    const windowS = clamp(ctx.num('hit-window') || 120, 30, 600) / 1000;
    const maxLives = Math.max(1, Math.round(ctx.num('lives') || 3));
    const mirror = ctx.bool('mirror');
    const style = ctx.choice('beat') || 'pulse';
    const colors = STYLE_COLORS[style] ?? PULSE_COLORS;
    const images = loadSlots(ctx, ['hero', 'target', 'backdrop']);
    const cheerText = ctx.text('cheer');
    const title = ctx.text('title');

    let preview = false;
    let t = 0;
    let score = 0;
    let lives = maxLives;
    let streak = 0;
    let level: LevelInfo = levelInfo(ctx, 0);
    let levelStart = 0;
    let levelEnd = 0;
    let notes: Note[] = [];
    let nextBeatAt = 0;
    let beatCount = 0;
    let rhythm: boolean[] = [];
    let random = levelRandom(level);
    let ending: 'none' | 'lost' | 'won' = 'none';
    let flash = 0;
    let cheer = 0;
    let cheerPerfect = false;
    let pop = 0;
    let levelToast = 0;

    const multiplier = () => 1 + Math.min(3, Math.floor(streak / 5));
    const progress = () => (level.seconds > 0 ? clamp((t - levelStart) / level.seconds, 0, 1) : 0);
    /** Seconds per beat right now; the accelerating pattern tightens it over the level. */
    const period = () => {
      const base = 60 / bpm / level.speed;
      return level.pattern === 'accelerating' ? base / (1 + 0.5 * progress()) : base;
    };

    const enterLevel = (index: number) => {
      level = levelInfo(ctx, index);
      levelStart = t;
      levelEnd = t + level.seconds;
      random = levelRandom(level);
      // A syncopated bar: eight beats, at least five of them notes, never two rests in a row.
      rhythm = Array.from({ length: 8 }, () => true);
      if (level.pattern === 'syncopated') {
        let rests = 0;
        for (let i = 1; i < 8 && rests < 3; i += 1) {
          if (rhythm[i - 1] && random() < 0.45) {
            rhythm[i] = false;
            rests += 1;
          }
        }
      }
      if (index > 0) levelToast = 1.2;
    };

    const scheduleNotes = () => {
      const horizon = t + TRAVEL_BEATS * period() + 0.2;
      while (nextBeatAt < horizon) {
        const at = nextBeatAt;
        const plays = rhythm[beatCount % rhythm.length] ?? true;
        if (plays) {
          let botAt: number | null = null;
          if (preview) {
            const roll = random();
            if (roll < 0.86) botAt = at + (random() - 0.5) * windowS * 0.7;
            else if (roll < 0.93) botAt = at + windowS * 0.9;
          }
          notes.push({ at, judged: false, hit: false, botAt });
        }
        nextBeatAt = at + period();
        beatCount += 1;
      }
    };

    const miss = (note: Note | null) => {
      if (note) {
        note.judged = true;
        note.hit = false;
      }
      streak = 0;
      lives -= 1;
      flash = 0.35;
      ctx.sound?.play('miss');
      if (lives <= 0) ending = 'lost';
    };

    const judge = () => {
      if (ending !== 'none') return;
      let nearest: Note | null = null;
      let best = Infinity;
      for (const note of notes) {
        if (note.judged) continue;
        const off = Math.abs(t - note.at);
        if (off < best) {
          best = off;
          nearest = note;
        }
      }
      if (nearest && best <= windowS / 2) {
        nearest.judged = true;
        nearest.hit = true;
        streak += 1;
        const perfect = best <= windowS / 6;
        score += (perfect ? 15 : 10) * multiplier();
        cheer = 0.5;
        cheerPerfect = perfect;
        pop = 0.25;
        ctx.sound?.play('hit');
        ctx.emit.score(score);
      } else if (nearest && best < period() * 0.5) {
        miss(nearest);
      } else {
        miss(null);
      }
    };

    const start = (mode: 'play' | 'preview') => {
      preview = mode === 'preview';
      t = 0;
      score = 0;
      lives = maxLives;
      streak = 0;
      notes = [];
      beatCount = 0;
      nextBeatAt = LEAD_IN;
      ending = 'none';
      flash = 0;
      cheer = 0;
      pop = 0;
      levelToast = 0;
      enterLevel(0);
    };

    const draw = () => {
      const { w, h } = backdrop(ctx, images.backdrop, colors.bg);
      const u = scale(ctx);
      const p = period();
      const span = w * 0.92;
      const trackY = h * 0.6;
      const heroSide = mirror && level.index % 2 === 1 ? 1 : -1;
      const heroX = w / 2 + heroSide * w * 0.24;
      const pxPerSecond = span / (TRAVEL_BEATS * p);
      const beatPhase = ((t - LEAD_IN) % p) / p;
      const bob = Math.max(0, Math.cos(beatPhase * Math.PI * 2)) * 6 * u;

      if (flash > 0) {
        ctx.g.save();
        ctx.g.globalAlpha = flash * 1.4;
        rect(ctx, 0, 0, w, h, RED);
        ctx.g.restore();
      }

      // Track and hit zone.
      rect(ctx, 0, trackY - 3 * u, w, 6 * u, 'rgba(244,241,234,0.18)');
      const zoneW = Math.max(14 * u, windowS * pxPerSecond);
      ctx.g.save();
      ctx.g.globalAlpha = 0.35 + (pop > 0 ? pop : 0);
      rect(ctx, heroX - zoneW / 2, trackY - 44 * u, zoneW, 88 * u, colors.zone, 10 * u);
      ctx.g.restore();

      // Notes ride in from the far side and land on the hero.
      for (const note of notes) {
        const dtNote = note.at - t;
        if (note.judged && note.hit) continue;
        if (dtNote < -0.4) continue;
        const x = heroX - heroSide * dtNote * pxPerSecond;
        if (x < -40 || x > w + 40) continue;
        let y = trackY;
        let r = 18 * u;
        if (style === 'pulse') r = 18 * u + 6 * u * Math.max(0, Math.sin(beatPhase * Math.PI * 2));
        if (style === 'bounce') y = trackY - Math.abs(Math.sin((dtNote / p) * Math.PI)) * 90 * u;
        const alpha = note.judged ? 0.35 : 1;
        ctx.g.save();
        ctx.g.globalAlpha = alpha;
        sprite(ctx, images.target, x, y, r * 2.4, r * 2.4, () => {
          disc(ctx, x, y, r, colors.note);
          disc(ctx, x, y, r * 0.45, shade(colors.note, 0.6));
        });
        ctx.g.restore();
      }

      // Ring style: the next note's ring closes on the hero.
      if (style === 'ring') {
        const next = notes.find((n) => !n.judged && n.at >= t - windowS / 2);
        if (next) {
          const k = clamp((next.at - t) / (TRAVEL_BEATS * p), 0, 1);
          ring(ctx, heroX, trackY, 34 * u + k * 150 * u, colors.zone, 4 * u);
          ring(ctx, heroX, trackY, 34 * u, 'rgba(244,241,234,0.5)', 2 * u);
        }
      }

      // The hero.
      const heroSize = (68 + (pop > 0 ? pop * 60 : 0)) * u;
      sprite(ctx, images.hero, heroX, trackY - bob, heroSize, heroSize, () => {
        disc(ctx, heroX, trackY - bob, heroSize * 0.42, INK);
        disc(ctx, heroX - heroSize * 0.14, trackY - bob - heroSize * 0.06, heroSize * 0.07, NIGHT);
        disc(ctx, heroX + heroSize * 0.14, trackY - bob - heroSize * 0.06, heroSize * 0.07, NIGHT);
        rect(ctx, heroX - heroSize * 0.12, trackY - bob + heroSize * 0.12, heroSize * 0.24, heroSize * 0.05, NIGHT, 2);
      });

      hud(ctx, { score, lives, maxLives, note: streak >= 5 ? `x${multiplier()} · ${streak} streak` : '', accent: colors.note });
      if (cheer > 0) toast(ctx, cheerPerfect ? cheerText : 'ok', trackY - 110 * u, (cheerPerfect ? 30 : 22) * u, cheerPerfect ? colors.zone : INK, cheer * 2);
      if (levelToast > 0) toast(ctx, `Level ${level.index + 1}`, h * 0.3, 28 * u, INK, levelToast);
      titleCard(ctx, title, t, preview);
      if (ending === 'lost') toast(ctx, 'Out of lives', h * 0.4, 30 * u, INK);
      if (ending === 'won') toast(ctx, 'Cleared!', h * 0.4, 30 * u, colors.zone);
      // Level progress along the bottom.
      rect(ctx, 0, h - 4 * u, w * progress(), 4 * u, colors.zone);
    };

    return {
      start,
      tick(dt, elapsed) {
        t = elapsed;
        flash = decay(flash, dt);
        cheer = decay(cheer, dt);
        pop = decay(pop, dt);
        levelToast = decay(levelToast, dt);

        if (ending === 'none') {
          scheduleNotes();
          for (const note of notes) {
            if (note.judged) continue;
            if (preview && note.botAt !== null && t >= note.botAt) {
              note.botAt = null;
              judge();
              if (ending !== 'none') break;
              continue;
            }
            if (t > note.at + windowS / 2) {
              miss(note);
              if (ending !== 'none') break;
            }
          }
          notes = notes.filter((n) => n.at > t - 1);
          if (ending === 'none' && t >= levelEnd) {
            if (level.index + 1 >= ctx.game.levels.length) ending = 'won';
            else enterLevel(level.index + 1);
          }
        }

        draw();
        if (ending !== 'none') ctx.emit.over(score);
      },
      input(event: GameInput) {
        if (event.kind === 'tap') judge();
      },
      inspect: () => ({
        score,
        lives,
        streak,
        level: level.index,
        pattern: level.pattern,
        period: period(),
        pending: notes.filter((n) => !n.judged).length,
        nextNoteAt: notes.find((n) => !n.judged)?.at ?? -1,
        ending,
      }),
    };
  },
};
