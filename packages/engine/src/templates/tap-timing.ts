import { LONG_NOTE_SECONDS, createRuleRunner, playablePieces, type RuleCard } from '@sap/templates';
import type { GameInput, Template, TemplateContext, TemplateInstance } from '../template';
import {
  INK,
  NIGHT,
  RED,
  backdrop,
  clamp,
  decay,
  disc,
  hitMap,
  hud,
  inCanvas,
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
 *
 * Painted levels and rule cards (v1.2 step 4, `crlevel`; nothing of this runs for a game without them):
 * - A level with `pieces` has no beat of its own: its notes land `at` seconds after it starts, in their lanes
 *   (`note`; `long`, with hold notes on, lasts `LONG_NOTE_SECONDS`); a built level before a painted one stops
 *   its beat where the painted one starts. The demo player hits every painted note.
 * - Rule cards: `speed` (the tempo x1.15 or x0.87, within the bpm param's range), `sky` (a dusk or night tint
 *   over the backdrop), `sounds` (the sound style), `boss` (the next note is a big one worth `BOSS_POINTS` more).
 * - The editor's seek: `step` advances without drawing, `ghost` costs no life while it fast-forwards.
 */
/** v1.2 step 4: a speed card's tempo change, and what a boss note adds when hit. */
export const CARD_FASTER = 1.15;
export const CARD_SLOWER = 0.87;
export const BOSS_POINTS = 40;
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
  /** v1.2 step 4: a rule card's boss note (big, worth more). */
  boss?: boolean;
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
    // v1.2 step 5: what each frame drew where (the editor's tap to edit).
    const hits = hitMap(ctx.manifest);
    const cheerText = ctx.text('cheer');
    const title = ctx.text('title');
    // v1.2 step 3: the variants.
    const laneCount = LANE_COUNT[ctx.choice('lanes')] ?? 1;
    const holdsOn = ctx.bool('holds');
    const laneYs = LANE_YS[laneCount] ?? [0.6];
    // v1.2 step 4: the painted levels (null: built from the pattern), the rule cards and what they change.
    const painted = ctx.game.levels.map((_, i) => playablePieces(ctx.manifest, ctx.game, i));
    const anyPainted = painted.some((pieces) => pieces !== null);
    const rules = ctx.game.rules ?? [];
    const cards = createRuleRunner(rules);
    const hasCards = rules.length > 0;
    const bpmSpec = ctx.manifest.params.find((q) => q.id === 'bpm');
    const tempoRange = bpmSpec?.type === 'number' ? { min: bpmSpec.min / bpm, max: bpmSpec.max / bpm } : { min: 0.5, max: 2 };
    /** Where each level starts on the run's clock (painted games), the painted notes by landing time, the next to schedule. */
    let levelStarts: number[] = [];
    let paintNotes: Array<{ time: number; lane: number; long: boolean }> = [];
    let paintCursor = 0;
    let tempo = 1;
    let sky = '';
    let bossPending = 0;
    let bosses = 0;
    let cardToast = 0;
    let cardText = '';
    let ghosting = false;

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
      const base = 60 / (tempo === 1 ? bpm : bpm * tempo) / level.speed;
      return level.pattern === 'accelerating' ? base / (1 + 0.5 * progress()) : base;
    };

    const enterLevel = (index: number) => {
      level = levelInfo(ctx, index);
      levelStart = t;
      levelEnd = t + level.seconds;
      random = levelRandom(level);
      // v1.2 step 4: a built level after a painted one picks the beat up a moment in.
      if (anyPainted && painted[index] === null && nextBeatAt < t) nextBeatAt = t + 1;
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

    /** v1.2 step 4: the painted notes due on screen by `horizon`. */
    const schedulePainted = (horizon: number) => {
      for (let next = paintNotes[paintCursor]; next && next.time < horizon; next = paintNotes[paintCursor]) {
        paintCursor += 1;
        const note: Note = { at: next.time, judged: false, hit: false, botAt: preview ? next.time : null };
        if (laneCount > 1) note.lane = next.lane;
        if (next.long) {
          note.end = next.time + LONG_NOTE_SECONDS;
          note.held = 'wait';
        }
        if (bossPending > 0) {
          bossPending -= 1;
          note.boss = true;
        }
        notes.push(note);
      }
    };
    /** The start of the first painted level after `at` on the run's clock (Infinity: none). */
    const nextPaintedStart = (at: number) => {
      for (let i = 0; i < painted.length; i += 1) if (painted[i] !== null && (levelStarts[i] ?? -1) > at) return levelStarts[i] ?? Infinity;
      return Infinity;
    };

    const scheduleNotes = () => {
      let horizon = t + TRAVEL_BEATS * period() + 0.2;
      if (anyPainted) {
        schedulePainted(horizon);
        // A painted level has no beat of its own; a built one keeps its beat out of the next painted level.
        if (painted[level.index] !== null) return;
        horizon = Math.min(horizon, nextPaintedStart(t) - 0.3);
      }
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
          if (bossPending > 0) {
            bossPending -= 1;
            note.boss = true;
          }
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
      // v1.2 step 4: a seek's fast-forward costs no life.
      if (!ghosting) lives -= 1;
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
        if (!ghosting) lives -= 1;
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
        if (nearest.boss) score += BOSS_POINTS * multiplier();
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
      // v1.2 step 4: the cards and their changes start over; a painted game knows where its levels start.
      if (hasCards) {
        cards.reset();
        tempo = 1;
        sky = '';
        bossPending = 0;
        bosses = 0;
        cardToast = 0;
      }
      if (anyPainted) {
        levelStarts = [];
        let at = 0;
        for (let i = 0; i < ctx.game.levels.length; i += 1) {
          levelStarts.push(at);
          at += levelInfo(ctx, i).seconds;
        }
        paintNotes = painted
          .flatMap((pieces, i) => (pieces ?? []).map((piece) => ({ time: (levelStarts[i] ?? 0) + piece.at, lane: piece.lane ?? 0, long: piece.kind === 'long' && holdsOn })))
          .sort((a, b) => a.time - b.time || a.lane - b.lane);
        paintCursor = 0;
      }
      enterLevel(0);
    };

    /** v1.2 step 4: what a card does when it fires. */
    const applyCard = (card: RuleCard) => {
      if (card.effect === 'speed') {
        tempo = clamp(tempo * (card.to === 'slower' ? CARD_SLOWER : CARD_FASTER), tempoRange.min, tempoRange.max);
        cardText = card.to === 'slower' ? 'Slower' : 'Faster!';
      } else if (card.effect === 'sky') {
        sky = card.to ?? '';
        cardText = sky === 'night' ? 'Night falls' : sky === 'dusk' ? 'Dusk' : 'Morning';
      } else if (card.effect === 'sounds') {
        ctx.sound?.style?.(card.to ?? '');
        return;
      } else if (card.effect === 'boss') {
        bossPending += 1;
        bosses += 1;
        cardText = 'Boss note!';
      } else return;
      cardToast = 1.1;
    };

    const draw = () => {
      const { w, h } = backdrop(ctx, images.backdrop, colors.bg);
      hits.clear();
      hits.add({ kind: 'slot', id: 'backdrop' }, 0, 0, w, h);
      // v1.2 step 4: a sky card's tint over the backdrop.
      if (hasCards && (sky === 'dusk' || sky === 'night')) rect(ctx, 0, 0, w, h, sky === 'night' ? 'rgba(8,12,40,0.45)' : 'rgba(255,120,60,0.18)');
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
          hits.add({ kind: 'slot', id: 'target' }, x0, y - 9 * u, Math.abs(tail - head), 18 * u);
          if (note.held !== 'held') hits.add({ kind: 'slot', id: 'target' }, head - 21.5 * u, y - 21.5 * u, 43 * u, 43 * u);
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
        if (note.boss) {
          // v1.2 step 4: a boss note is big and ringed.
          r = 30 * u;
          ring(ctx, x, laneCount > 1 ? laneY(note.lane) : trackY, 38 * u, '#ff4fa3', 4 * u);
        } else if (style === 'pulse') r = 18 * u + 6 * u * Math.max(0, Math.sin(beatPhase * Math.PI * 2));
        if (style === 'bounce') y = (laneCount > 1 ? y : trackY) - Math.abs(Math.sin((dtNote / p) * Math.PI)) * (laneCount > 1 ? 36 : 90) * u;
        const alpha = note.judged ? 0.35 : 1;
        hits.add({ kind: 'slot', id: 'target' }, x - r * 1.2, y - r * 1.2, r * 2.4, r * 2.4);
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
      hits.add({ kind: 'slot', id: 'hero' }, heroX - heroSize / 2, heroY - bob - heroSize / 2, heroSize, heroSize);
      sprite(ctx, images.hero, heroX, heroY - bob, heroSize, heroSize, () => {
        disc(ctx, heroX, heroY - bob, heroSize * 0.42, INK);
        disc(ctx, heroX - heroSize * 0.14, heroY - bob - heroSize * 0.06, heroSize * 0.07, NIGHT);
        disc(ctx, heroX + heroSize * 0.14, heroY - bob - heroSize * 0.06, heroSize * 0.07, NIGHT);
        rect(ctx, heroX - heroSize * 0.12, heroY - bob + heroSize * 0.12, heroSize * 0.24, heroSize * 0.05, NIGHT, 2);
      });

      hud(ctx, { score, lives, maxLives, note: streak >= 5 ? `x${multiplier()} · ${streak} streak` : '', accent: colors.note });
      if (cheer > 0) toast(ctx, cheerPerfect ? cheerText : 'ok', (laneCount > 1 ? h * 0.3 : trackY - 110 * u), (cheerPerfect ? 30 : 22) * u, cheerPerfect ? colors.zone : INK, cheer * 2);
      if (levelToast > 0) toast(ctx, `Level ${level.index + 1}`, h * 0.3, 28 * u, INK, levelToast);
      if (hasCards && cardToast > 0 && ending === 'none') toast(ctx, cardText, h * 0.22, 26 * u, colors.zone, cardToast);
      const card = titleCard(ctx, title, t, preview);
      if (card) hits.add({ kind: 'text', id: 'title' }, card.x, card.y, card.w, card.h);
      // The fix after v2.0 step 25: in the feed card (`hostResult`) the result sticker says how it ended.
      if (ending === 'lost' && !ctx.hostResult) toast(ctx, 'Out of lives', h * 0.4, 30 * u, INK);
      if (ending === 'won' && !ctx.hostResult) toast(ctx, 'Cleared!', h * 0.4, 30 * u, colors.zone);
      // Level progress along the bottom.
      rect(ctx, 0, h - 4 * u, w * progress(), 4 * u, colors.zone);
    };

    const advance = (dt: number, elapsed: number) => {
        t = elapsed;
        flash = decay(flash, dt);
        cheer = decay(cheer, dt);
        pop = decay(pop, dt);
        levelToast = decay(levelToast, dt);
        if (hasCards) cardToast = decay(cardToast, dt);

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
          // v1.2 step 4: the rule cards.
          if (hasCards && ending === 'none') for (const card of cards.check({ time: t, score, coins: 0, level: level.index + 1 })) applyCard(card);
        }
    };

    return {
      start,
      tick(dt, elapsed) {
        advance(dt, elapsed);
        draw();
        if (ending !== 'none') ctx.emit.over(score, { won: ending === 'won' });
      },
      // v1.2 step 4: the editor's seek.
      step(dt, elapsed) {
        advance(dt, elapsed);
        if (ending !== 'none') ctx.emit.over(score, { won: ending === 'won' });
      },
      ghost(on) {
        ghosting = on;
      },
      hitTest: (x, y) => (inCanvas(ctx, x, y) ? hits.at(x, y) : null),
      parts: () => hits.all(),
      handOver() {
        preview = false;
        for (const note of notes) note.botAt = null;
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
        // v1.2 step 4: the painter's and the cards' state.
        time: t,
        painted: paintNotes.length,
        paintedOut: paintCursor,
        cardsFired: cards.fired,
        tempo,
        sky,
        bosses,
      }),
    };
  },
};
