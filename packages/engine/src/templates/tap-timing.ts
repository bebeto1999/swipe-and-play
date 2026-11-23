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
 *
 * Variants (v1.2 step 3, `crvarnt`; manifest params whose defaults are the game above, unchanged to the last
 * random draw: `golden.test.ts`):
 * - `lanes`: `one` (the default: tap anywhere); `two` or `three`: the notes ride in stacked lanes and a tap
 *   judges only the notes of the lane it lands in (the lane nearest the touch, by height): a tap in the
 *   wrong lane is a stray tap.
 * - `holds`: some notes are long (`HOLD_BEATS` beats or more, never under `HOLD_MIN_SECONDS`): press on the
 *   beat and keep the finger down to the note's end. The input layer reports a hold `HOLD_LAG` after the
 *   press, so the press time is the hold's arrival less `HOLD_LAG`; a tap on a long note is a miss, and so is
 *   letting go before its end. A hold that starts on no long note costs a life like a stray tap; without
 *   `holds` a hold is ignored, exactly as the tap-only game never heard one.
 * The preview's demo player taps in the notes' lanes and holds the long notes to their end.
 */
/** v1.2 step 3: how long the input layer waits before a press becomes a hold (`attachInput`'s `holdMs`). */
export const HOLD_LAG = 0.35;
/** A long note lasts this many beats at least, and never less than `HOLD_MIN_SECONDS`. */
export const HOLD_BEATS = 2;
export const HOLD_MIN_SECONDS = 0.75;
/** Where the lanes ride, as shares of the canvas height, by lane count (one lane: the track of before). */
export const LANE_YS: Readonly<Record<number, readonly number[]>> = { 1: [0.6], 2: [0.48, 0.7], 3: [0.42, 0.6, 0.78] };
const LANE_COUNT: Readonly<Record<string, number>> = { one: 1, two: 2, three: 3 };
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
  /** v1.2 step 3: the lane the note rides in (0 with one lane). */
  lane?: number;
  /** v1.2 step 3, a long note: the second it ends and where its hold stands. */
  end?: number;
  held?: 'wait' | 'held' | 'done' | 'broken';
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
    // v1.2 step 3: the variants.
    const laneCount = LANE_COUNT[ctx.choice('lanes')] ?? 1;
    const holdsOn = ctx.bool('holds');
    const laneYs = LANE_YS[laneCount] ?? [0.6];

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
    /** v1.2 step 3: the lane the hero stands in, the long note held now, the beats left resting after one. */
    let heroLane = 0;
    let activeHold: Note | null = null;
    let restUntil = 0;
    let botRelease = -1;
    let holdsDone = 0;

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
        // v1.2 step 3: the beats under a long note (and one after it) rest.
        if (plays && !(holdsOn && at < restUntil - 1e-6)) {
          let botAt: number | null = null;
          if (preview) {
            const roll = random();
            if (roll < 0.86) botAt = at + (random() - 0.5) * windowS * 0.7;
            else if (roll < 0.93) botAt = at + windowS * 0.9;
          }
          const note: Note = { at, judged: false, hit: false, botAt };
          if (laneCount > 1) note.lane = Math.floor(random() * laneCount);
          if (holdsOn && beatCount > 0 && random() < 0.3) {
            const p = period();
            const beats = Math.max(HOLD_BEATS, Math.ceil(HOLD_MIN_SECONDS / p));
            note.end = at + beats * p;
            note.held = 'wait';
            restUntil = note.end + p;
          }
          notes.push(note);
        }
        nextBeatAt = at + period();
        beatCount += 1;
      }
    };

    const miss = (note: Note | null) => {
      if (note) {
        note.judged = true;
        note.hit = false;
        if (note.held) note.held = 'broken';
        if (activeHold === note) activeHold = null;
      }
      streak = 0;
      lives -= 1;
      flash = 0.35;
      ctx.sound?.play('miss');
      if (lives <= 0) ending = 'lost';
    };

    /** The lane a touch at height `y` is in: the lane nearest it. */
    const laneAt = (y: number): number => {
      const { h } = ctx.size();
      let lane = 0;
      laneYs.forEach((k, i) => {
        if (Math.abs(k * h - y) < Math.abs((laneYs[lane] ?? 0) * h - y)) lane = i;
      });
      return lane;
    };

    /** v1.2 step 3: a hold that began `HOLD_LAG` ago, on the long note in its lane near that moment. */
    const startHold = (lane: number | null, pressAt: number, note?: Note) => {
      if (ending !== 'none' || activeHold) return;
      const target =
        note ??
        notes.find((n) => !n.judged && n.held === 'wait' && (lane === null || (n.lane ?? 0) === lane) && Math.abs(pressAt - n.at) <= windowS / 2 + 0.02);
      if (!target) {
        // A hold on no long note: a stray press, like a stray tap.
        if (!notes.some((n) => !n.judged && n.held === 'wait' && Math.abs(pressAt - n.at) < period() * 0.5)) miss(null);
        return;
      }
      // Pressed too far from the beat: the long note is missed (the demo player's late press too).
      if (Math.abs(pressAt - target.at) > windowS / 2 + 0.02) {
        miss(target);
        return;
      }
      target.judged = true;
      target.hit = true;
      target.held = 'held';
      activeHold = target;
      heroLane = target.lane ?? 0;
      streak += 1;
      const perfect = Math.abs(pressAt - target.at) <= windowS / 6;
      score += (perfect ? 15 : 10) * multiplier();
      pop = 0.25;
      ctx.sound?.play('hit');
      ctx.emit.score(score);
    };
    /** The finger left the long note: done when it held to the end (within the window), else broken. */
    const endHold = () => {
      const note = activeHold;
      if (!note || note.end === undefined) return;
      activeHold = null;
      if (t >= note.end - windowS / 2) {
        note.held = 'done';
        holdsDone += 1;
        streak += 1;
        score += 10 * multiplier();
        cheer = 0.5;
        cheerPerfect = true;
        pop = 0.25;
        ctx.sound?.play('hit');
        ctx.emit.score(score);
      } else {
        note.held = 'broken';
        streak = 0;
        lives -= 1;
        flash = 0.35;
        ctx.sound?.play('miss');
        if (lives <= 0) ending = 'lost';
      }
    };

    const judge = (lane: number | null = null) => {
      if (ending !== 'none') return;
      let nearest: Note | null = null;
      let best = Infinity;
      for (const note of notes) {
        if (note.judged) continue;
        if (lane !== null && (note.lane ?? 0) !== lane) continue;
        const off = Math.abs(t - note.at);
        if (off < best) {
          best = off;
          nearest = note;
        }
      }
      // v1.2 step 3: a long note wants the hold; a tap on it is a miss.
      if (nearest && nearest.held === 'wait' && best <= windowS / 2) {
        miss(nearest);
        return;
      }
      if (nearest && best <= windowS / 2) {
        if (laneCount > 1) heroLane = nearest.lane ?? 0;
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
      heroLane = 0;
      activeHold = null;
      restUntil = 0;
      botRelease = -1;
      holdsDone = 0;
      enterLevel(0);
    };

    const draw = () => {
      const { w, h } = backdrop(ctx, images.backdrop, colors.bg);
      const u = scale(ctx);
      const p = period();
      const span = w * 0.92;
      const trackY = h * 0.6;
      // v1.2 step 3: one track per lane (one lane: the track above); the hero stands in the last lane it hit.
      const laneY = (lane: number | undefined) => (laneCount > 1 ? h * (laneYs[lane ?? 0] ?? 0.6) : trackY);
      const heroY = laneY(heroLane);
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
      const zoneW = Math.max(14 * u, windowS * pxPerSecond);
      if (laneCount > 1) {
        for (let lane = 0; lane < laneCount; lane += 1) {
          const y = laneY(lane);
          rect(ctx, 0, y - 3 * u, w, 6 * u, 'rgba(244,241,234,0.18)');
          ctx.g.save();
          ctx.g.globalAlpha = lane === heroLane ? 0.35 + (pop > 0 ? pop : 0) : 0.22;
          rect(ctx, heroX - zoneW / 2, y - 34 * u, zoneW, 68 * u, colors.zone, 10 * u);
          ctx.g.restore();
        }
      } else {
        rect(ctx, 0, trackY - 3 * u, w, 6 * u, 'rgba(244,241,234,0.18)');
        ctx.g.save();
        ctx.g.globalAlpha = 0.35 + (pop > 0 ? pop : 0);
        rect(ctx, heroX - zoneW / 2, trackY - 44 * u, zoneW, 88 * u, colors.zone, 10 * u);
        ctx.g.restore();
      }

      // Notes ride in from the far side and land on the hero.
      for (const note of notes) {
        const dtNote = note.at - t;
        if (note.end !== undefined) {
          // v1.2 step 3: a long note is a bar from its start to its end; the held part shines.
          if (note.held === 'done' || note.end - t < -0.4) continue;
          const y = laneY(note.lane);
          const head = note.held === 'held' ? heroX : heroX - heroSide * dtNote * pxPerSecond;
          const tail = heroX - heroSide * (note.end - t) * pxPerSecond;
          const x0 = Math.min(head, tail);
          ctx.g.save();
          ctx.g.globalAlpha = note.held === 'broken' ? 0.3 : 1;
          rect(ctx, x0, y - 9 * u, Math.abs(tail - head), 18 * u, note.held === 'held' ? colors.zone : shade(colors.note, -0.2), 9 * u);
          disc(ctx, tail, y, 9 * u, shade(colors.note, 0.4));
          if (note.held !== 'held') {
            sprite(ctx, images.target, head, y, 43 * u, 43 * u, () => {
              disc(ctx, head, y, 18 * u, colors.note);
              disc(ctx, head, y, 8 * u, shade(colors.note, 0.6));
            });
          }
          ctx.g.restore();
          continue;
        }
        if (note.judged && note.hit) continue;
        if (dtNote < -0.4) continue;
        const x = heroX - heroSide * dtNote * pxPerSecond;
        if (x < -40 || x > w + 40) continue;
        let y = laneCount > 1 ? laneY(note.lane) : trackY;
        let r = 18 * u;
        if (style === 'pulse') r = 18 * u + 6 * u * Math.max(0, Math.sin(beatPhase * Math.PI * 2));
        if (style === 'bounce') y = (laneCount > 1 ? y : trackY) - Math.abs(Math.sin((dtNote / p) * Math.PI)) * (laneCount > 1 ? 36 : 90) * u;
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
          const ry = laneCount > 1 ? laneY(next.lane) : trackY;
          ring(ctx, heroX, ry, 34 * u + k * (laneCount > 1 ? 70 : 150) * u, colors.zone, 4 * u);
          ring(ctx, heroX, ry, 34 * u, 'rgba(244,241,234,0.5)', 2 * u);
        }
      }

      // The hero.
      const heroSize = ((laneCount > 1 ? 52 : 68) + (pop > 0 ? pop * 60 : 0)) * u;
      sprite(ctx, images.hero, heroX, heroY - bob, heroSize, heroSize, () => {
        disc(ctx, heroX, heroY - bob, heroSize * 0.42, INK);
        disc(ctx, heroX - heroSize * 0.14, heroY - bob - heroSize * 0.06, heroSize * 0.07, NIGHT);
        disc(ctx, heroX + heroSize * 0.14, heroY - bob - heroSize * 0.06, heroSize * 0.07, NIGHT);
        rect(ctx, heroX - heroSize * 0.12, heroY - bob + heroSize * 0.12, heroSize * 0.24, heroSize * 0.05, NIGHT, 2);
      });

      hud(ctx, { score, lives, maxLives, note: streak >= 5 ? `x${multiplier()} · ${streak} streak` : '', accent: colors.note });
      if (cheer > 0) toast(ctx, cheerPerfect ? cheerText : 'ok', (laneCount > 1 ? h * 0.3 : trackY - 110 * u), (cheerPerfect ? 30 : 22) * u, cheerPerfect ? colors.zone : INK, cheer * 2);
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
          // v1.2 step 3: a long note held past its end is done; the demo player lets go at the end.
          if (activeHold?.end !== undefined && (t >= activeHold.end + windowS / 2 || (preview && botRelease >= 0 && t >= botRelease))) {
            botRelease = -1;
            endHold();
          }
          for (const note of notes) {
            if (note.judged) continue;
            if (preview && note.botAt !== null && t >= note.botAt) {
              const at = note.botAt;
              note.botAt = null;
              if (note.held === 'wait') {
                startHold(note.lane ?? null, at, note);
                if (note.end !== undefined) botRelease = note.end + 0.02;
              } else judge(laneCount > 1 ? (note.lane ?? 0) : null);
              if (ending !== 'none') break;
              continue;
            }
            // A long note waits for the hold's report, `HOLD_LAG` after the press.
            if (t > note.at + windowS / 2 + (note.held === 'wait' ? HOLD_LAG + 0.05 : 0)) {
              miss(note);
              if (ending !== 'none') break;
            }
          }
          notes = notes.filter((n) => (n.end ?? n.at) > t - 1);
          if (ending === 'none' && t >= levelEnd) {
            if (level.index + 1 >= ctx.game.levels.length) ending = 'won';
            else enterLevel(level.index + 1);
          }
        }

        draw();
        if (ending !== 'none') ctx.emit.over(score);
      },
      input(event: GameInput) {
        if (event.kind === 'tap') judge(laneCount > 1 ? laneAt(event.y) : null);
        else if (event.kind === 'hold' && holdsOn) {
          if (event.phase === 'start') startHold(laneCount > 1 ? laneAt(event.y) : null, t - HOLD_LAG);
          else endHold();
        }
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
        // v1.2 step 3: the variants' state, and where each lane's hit zone is (for a finger in the e2e).
        lanes: laneCount,
        nextNoteLane: notes.find((n) => !n.judged)?.lane ?? 0,
        nextNoteHold: ((n) => (n?.end !== undefined ? n.end - n.at : 0))(notes.find((n) => !n.judged)),
        holding: activeHold !== null,
        heldDone: holdsDone,
        heroLane,
        heroX: ctx.size().w / 2 + (mirror && level.index % 2 === 1 ? 1 : -1) * ctx.size().w * 0.24,
        ...Object.fromEntries(laneYs.map((k, i) => [`lane${i}y`, (laneCount > 1 ? k : 0.6) * ctx.size().h])),
      }),
    };
  },
};
