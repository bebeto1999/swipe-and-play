import { createRuleRunner, playablePieces, type PaintPiece, type RuleCard } from '@sap/templates';
import type { GameInput, Template, TemplateContext, TemplateInstance } from '../template';
import {
  INK,
  NIGHT,
  clamp,
  clear,
  decay,
  disc,
  gradientRect,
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
 * Runner: the character runs on its own; tap to jump, hold to jump higher and glide down.
 * The track is built ahead from the level's pattern (`flat`: crates in singles and pairs,
 * `hills`: the ground steps up and down with crates on top, `gaps`: holes you must clear),
 * speed ramps up inside each level and again with the level's own speed. Coins sit in arcs over
 * the hazards. A crash or a fall ends the run; clearing the last level is a finish.
 * Sounds (step 19): `jump` on take-off, `pickup` for coins, `crash` on a crash or a fall; the Player
 * adds the `over` sting.
 * Rewarded continue (step 34): after a crash or a fall (never after a finish) the run can take an extra
 * life (`reward('continue')`, the host's `sap:reward` once the player watched a rewarded ad): the runner
 * is back on its feet where it ended (out of a hole: on the ground past it), score, level and clock
 * kept, and blinks through crates for `SHIELD_SECONDS` so the same crate does not end it again.
 *
 * Variants (v1.2 step 3, `crvarnt`; manifest params whose defaults are the runner above, unchanged to the
 * last random draw: `golden.test.ts`):
 * - `move`: `jump` (the default); `duck`: a tap on the LOWER half of the screen ducks for `DUCK_SECONDS`
 *   (a hold there keeps the runner down until the finger lifts), the top half still jumps, and the track
 *   adds hanging bars (`BAR_GAP` above the ground, down from the sky: duck under, never over); `double-jump`:
 *   a second tap in the air jumps again, once per jump, and the gaps pattern adds wide holes one jump
 *   cannot clear. No vertical swipe anywhere: the duck is a tap or a hold, by where the thumb lands.
 * - `obstacles`: `crates` (the default); `rows` (three to five crates in a row); `towers` (crates stacked
 *   two high).
 * - `powerup`: `none` (the default) or one kind on the track every `POWER_EVERY` seconds or so: `shield`
 *   (a bubble that takes one crash), `magnet` (coins fly in for `MAGNET_SECONDS`), `slow` (the run slows
 *   to `SLOW_FACTOR` for `SLOW_SECONDS`); `POWER_POINTS` for the pickup.
 * The preview's demo player ducks the bars, jumps twice over the wide holes and holds over rows and towers.
 *
 * Painted levels and rule cards (v1.2 step 4, `crlevel`; `@sap/templates` paint.ts and cards.ts; nothing of this
 * runs for a game without them, so every older game plays as before: `golden.test.ts`):
 * - A level with `pieces` is laid out from them instead of its pattern: each piece sits where the runner
 *   reaches it `at` seconds into the level at the level's own pace (the world x of every level's start is
 *   known from the speeds, `reach`), on flat ground; crates, a row of four, a tower, a bar (with duck), a gap
 *   one jump clears, a wide gap (with double jump), a low arc of coins (taken by running under it), the three power-ups. The demo player sees
 *   every painted hazard (it never skips one), so a preview survives a painted level.
 * - Rule cards: `speed` (x1.25 or x0.8, within the speed param's own range), `sky` (the time of day),
 *   `sounds` (the sound style), `boss` (a big crate built into the next stretch of track, held over by the
 *   demo player), `power` (the power-up at once). The run counts coins taken for the coin trigger.
 * - The editor's seek (`Player.seek`): `step` advances without drawing, `ghost` carries the runner over
 *   holes and through crates while it fast-forwards, `handOver` gives the run to the player.
 */
/** v1.2 step 4: a rule card's speed change, and a boss crate's size. */
export const CARD_FASTER = 1.25;
export const CARD_SLOWER = 0.8;
export const BOSS_W = 64;
export const BOSS_H = 60;
const RUNNER_X = 0.22;
/** After a continue, the runner passes through crates this long (it blinks meanwhile). */
export const SHIELD_SECONDS = 1.5;
/** How long the "Extra life" toast stays after a continue. */
const REVIVE_TOAST_SECONDS = 1.2;
const GROUND_Y = 0.74;
const JUMP_HEIGHT = 105;
const RUNNER_W = 28;
const RUNNER_H = 40;
/** v1.2 step 3, `move: duck`: a tap on the lower half ducks this long; the ducking runner is `DUCK_H` tall. */
export const DUCK_SECONDS = 0.6;
export const DUCK_H = 22;
/** Where the lower half starts, as a share of the canvas height: a tap below it ducks. */
export const DUCK_ZONE = 0.5;
/** A hanging bar's lower edge, this far above the ground: a standing runner hits it, a ducking one passes. */
export const BAR_GAP = 28;
/** `move: double-jump`: the second jump's strength against the first. */
const AIR_JUMP = 0.9;
/** `powerup`: one on the track about every this many seconds of running, worth this much when taken. */
export const POWER_EVERY = 7;
export const POWER_POINTS = 10;
export const MAGNET_SECONDS = 6;
export const SLOW_SECONDS = 4;
export const SLOW_FACTOR = 0.6;
/** How long a taken shield bubble waits for a crash before it pops by itself. */
export const SHIELD_BUBBLE_SECONDS = 12;
const POWER_KINDS = ['shield', 'magnet', 'slow'] as const;
type PowerKind = (typeof POWER_KINDS)[number];

interface Segment {
  x0: number;
  x1: number;
  /** Height above the base line, in pixels. */
  h: number;
}
interface Obstacle {
  x: number;
  w: number;
  h: number;
  /** Screen y of the ground under it. */
  base: number;
  /** v1.2 step 3: a hanging bar (its lower edge at `base - BAR_GAP`, solid up to the sky), or a tower (`stack` crates high). */
  bar?: boolean;
  stack?: number;
  /** v1.2 step 4: a rule card's boss crate. */
  boss?: boolean;
}
/** v1.2 step 3: a power-up on the track. */
interface PowerUp {
  x: number;
  kind: PowerKind;
  taken: boolean;
}
/** v1.2 step 3: a power-up floats this high over the ground: a running runner takes it, a jump over it too. */
const POWER_LIFT = 44;
interface Hole {
  x0: number;
  x1: number;
}
interface Coin {
  x: number;
  /** Screen y. */
  y: number;
  taken: boolean;
}
/** What the preview's demo player does about one hazard. */
interface Hazard {
  x: number;
  hold: boolean;
  lead: number;
  skip: boolean;
  /** v1.2 step 3: duck under it (a bar), or jump twice over it (a wide hole); a crate cluster's width and height. */
  duck?: boolean;
  double?: boolean;
  width?: number;
  height?: number;
}

interface Theme {
  sky: string;
  horizon: string;
  far: string;
  near: string;
  ground: string;
  grass: string;
  stars: boolean;
}
const DAY: Theme = { sky: '#5cc1ff', horizon: '#bfe9ff', far: '#7fcf8a', near: '#4aa85c', ground: '#8a5a2b', grass: '#3c9a3c', stars: false };
const THEMES: Record<string, Theme> = {
  day: DAY,
  dusk: { sky: '#3a2850', horizon: '#ff8c5a', far: '#5a3a70', near: '#2e1d3f', ground: '#4a2a3a', grass: '#8a4a6a', stars: false },
  night: { sky: '#0b1020', horizon: '#1b2a4a', far: '#141c33', near: '#0e1426', ground: '#1e2a1a', grass: '#2f5a2f', stars: true },
};

export const runner: Template = {
  id: 'runner',
  rewards: ['continue'],
  create(ctx: TemplateContext): TemplateInstance {
    const speedParam = clamp(ctx.num('speed') || 6, 1, 20);
    // v1.2 step 4: a speed card moves the run within the speed param's own range.
    const speedSpec = ctx.manifest.params.find((q) => q.id === 'speed');
    const speedRange = speedSpec?.type === 'number' ? { min: speedSpec.min / speedParam, max: speedSpec.max / speedParam } : { min: 0.5, max: 2 };
    const gravity = clamp(ctx.num('gravity') || 1, 0.3, 3) * 1500;
    const coinsOn = ctx.bool('coins');
    const firstTheme = THEMES[ctx.choice('theme')] ?? DAY;
    let theme = firstTheme;
    // v1.2 step 3: the variants (an unknown value plays as the default).
    const move = ctx.choice('move');
    const ducks = move === 'duck';
    const doubles = move === 'double-jump';
    const obstacleStyle = ctx.choice('obstacles');
    const powerChoice = ctx.choice('powerup');
    const powerKind: PowerKind | null = (POWER_KINDS as readonly string[]).includes(powerChoice) ? (powerChoice as PowerKind) : null;
    // v1.2 step 4: the painted levels (null: built from the pattern) and the rule cards.
    const painted = ctx.game.levels.map((_, i) => playablePieces(ctx.manifest, ctx.game, i));
    const anyPainted = painted.some((pieces) => pieces !== null);
    const rules = ctx.game.rules ?? [];
    const cards = createRuleRunner(rules);
    const hasCards = rules.length > 0;
    const isPower = (kind: string): kind is PowerKind => (POWER_KINDS as readonly string[]).includes(kind);
    /** Power-ups can be on the track or granted: the variant's, a painted one or a card's. */
    const powersOn = powerKind !== null || painted.some((pieces) => pieces?.some((piece) => isPower(piece.kind))) || rules.some((card) => card.effect === 'power');
    /** Seconds a tap jump stays in the air; holes and the demo player's timing scale with it. */
    const jumpAir = 2 * Math.sqrt((2 * JUMP_HEIGHT) / gravity);
    const images = loadSlots(ctx, ['runner', 'obstacle', 'coin', 'ground']);
    // v1.2 step 5: what each frame drew where (the editor's tap to edit).
    const hits = hitMap(ctx.manifest);
    const title = ctx.text('title');
    const gameOverText = ctx.text('gameover');
    const stars = Array.from({ length: 40 }, (_, i) => ({ x: ((i * 7919) % 1000) / 1000, y: ((i * 104729) % 1000) / 1000, r: 0.6 + ((i * 31) % 10) / 10 }));

    let preview = false;
    let t = 0;
    let dist = 0;
    let py = 0;
    let vy = 0;
    let grounded = true;
    let coyote = 0;
    let buffered = 0;
    let holding = false;
    let botHold = 0;
    let level: LevelInfo = levelInfo(ctx, 0);
    let levelStart = 0;
    let levelEnd = 0;
    let random = levelRandom(level);
    let segments: Segment[] = [];
    let obstacles: Obstacle[] = [];
    let holes: Hole[] = [];
    let coins: Coin[] = [];
    let hazards: Hazard[] = [];
    let genX = 0;
    let coinPoints = 0;
    let score = 0;
    let lastEmit = -1;
    let ending: 'none' | 'crash' | 'fall' | 'won' = 'none';
    let levelToast = 0;
    let legPhase = 0;
    /** Step 34: seconds of passing through crates left after a continue, the toast, and how many continues this run took. */
    let shield = 0;
    let reviveToast = 0;
    let continues = 0;
    /** v1.2 step 3: ducking (seconds left of a tap's duck; a hold on the lower half), air jumps used, power-ups. */
    let duckLeft = 0;
    let duckHeld = false;
    let airJumps = 0;
    let botDuck = 0;
    let botDouble = false;
    let powerUps: PowerUp[] = [];
    let nextPowerX = 0;
    let bubble = 0;
    let magnet = 0;
    let slow = 0;
    let powerToast = 0;
    let powerText = '';
    /** v1.2 step 4: where each level starts on the track (painted games), the painted pieces in track order, the next one to build. */
    let levelXs: number[] = [];
    let paintQueue: Array<PaintPiece & { x: number; level: number }> = [];
    let paintCursor = 0;
    let speedMul = 1;
    let coinsTaken = 0;
    let bossPending = 0;
    let bossesBuilt = 0;
    let cardToast = 0;
    let cardText = '';
    let ghosting = false;

    const size = () => ctx.size();
    const baseY = () => size().h * GROUND_Y;
    const progress = () => (level.seconds > 0 ? clamp((t - levelStart) / level.seconds, 0, 1) : 0);
    const speed = () => {
      const v = speedParam * 62 * level.speed * (1 + 0.25 * progress());
      return speedMul === 1 ? v : v * speedMul;
    };
    /** v1.2 step 4: how far the runner goes in the first `a` seconds of a level at its own pace (the integral of `speed`). */
    const reach = (info: LevelInfo, a: number) => speedParam * 62 * info.speed * (a + (0.125 * a * a) / Math.max(1e-6, info.seconds));
    /** v1.2 step 3: the speed the runner moves at (slow-mo slows it; the track is still built at `speed()`). */
    const runSpeed = () => (slow > 0 ? speed() * SLOW_FACTOR : speed());
    const ducking = () => ducks && (duckLeft > 0 || duckHeld);
    const runnerX = () => dist + size().w * RUNNER_X;

    /** Height of the ground above the base line at world x, ramped over the first 70 px of a segment. */
    const heightAt = (x: number): number | null => {
      for (let i = 0; i < segments.length; i += 1) {
        const s = segments[i];
        if (!s || x < s.x0 || x >= s.x1) continue;
        const prev = i > 0 ? segments[i - 1] : undefined;
        if (prev && prev.x1 === s.x0 && x < s.x0 + 70) return prev.h + (s.h - prev.h) * ((x - s.x0) / 70);
        return s.h;
      }
      return null;
    };
    const groundY = (x: number): number | null => {
      const h = heightAt(x);
      return h === null ? null : baseY() - h;
    };

    const addSegment = (length: number, h: number) => {
      const last = segments[segments.length - 1];
      if (last && last.x1 === genX && last.h === h) last.x1 += length;
      else segments.push({ x0: genX, x1: genX + length, h });
      genX += length;
    };
    const addObstacles = (given: number, tall: boolean) => {
      const w = 30;
      // v1.2 step 3: rows of three to five, towers two crates high (the default draws nothing more).
      const count = obstacleStyle === 'rows' ? Math.max(given, 3 + Math.floor(random() * 3)) : given;
      const stack = obstacleStyle === 'towers' ? 2 : 1;
      const h = stack === 2 ? 64 : tall ? 50 : 34;
      const x0 = genX + 20;
      const base = baseY() - (heightAt(genX - 1) ?? 0);
      for (let i = 0; i < count; i += 1) obstacles.push(stack === 2 ? { x: x0 + i * (w + 2), w, h, base, stack } : { x: x0 + i * (w + 2), w, h, base });
      hazards.push({ x: x0 - w / 2, hold: tall || count > 1 || stack > 1, lead: jumpAir * (0.4 + random() * 0.1), skip: random() < 0.04, width: count * (w + 2) - 2, height: h });
      return x0 + count * (w + 2);
    };
    /** v1.2 step 3, `move: duck`: a hanging bar to duck under. */
    const addBar = () => {
      const w = 34;
      const x0 = genX + 20;
      const base = baseY() - (heightAt(genX - 1) ?? 0);
      obstacles.push({ x: x0, w, h: BAR_GAP, base, bar: true });
      hazards.push({ x: x0 - w / 2, hold: false, lead: 0.32, skip: random() < 0.04, duck: true });
      return x0 + w;
    };
    /** v1.2 step 3: a power-up early on the piece about to be built (its first stretch is open ground), about every `POWER_EVERY` seconds. */
    const addPower = (v: number) => {
      if (!powerKind || genX < nextPowerX) return;
      powerUps.push({ x: genX + v * 0.6, kind: powerKind, taken: false });
      nextPowerX = genX + v * (POWER_EVERY * (0.8 + random() * 0.4));
    };
    /** Where a power-up floats: over the ground under it (or the base line). */
    const powerY = (x: number) => (groundY(x) ?? baseY()) - POWER_LIFT;
    const addCoinArc = (x: number, span: number, top: number) => {
      if (!coinsOn) return;
      const n = 3 + Math.floor(random() * 2);
      for (let i = 0; i < n; i += 1) {
        const k = n === 1 ? 0.5 : i / (n - 1);
        const cx = x + k * span;
        const ground = baseY() - (heightAt(cx) ?? 0);
        coins.push({ x: cx, y: ground - top - Math.sin(k * Math.PI) * 40, taken: false });
      }
    };

    /** v1.2 step 4: a boss crate (a rule card), on the ground of the stretch being built. */
    const addBoss = () => {
      bossPending -= 1;
      bossesBuilt += 1;
      const ground = segments[segments.length - 1]?.h ?? 0;
      addSegment(40, ground);
      const x0 = genX;
      const base = baseY() - ground;
      obstacles.push({ x: x0, w: BOSS_W, h: BOSS_H, base, boss: true });
      hazards.push({ x: x0 - BOSS_W / 2, hold: true, lead: jumpAir * 0.5, skip: false, width: BOSS_W, height: BOSS_H });
      addSegment(BOSS_W + 60, ground);
    };
    /** v1.2 step 4: the painted level whose stretch of track holds `x` (-1: none), and the next painted level's start after `x`. */
    const paintedSpanAt = (x: number) => painted.findIndex((pieces, i) => pieces !== null && x >= (levelXs[i] ?? Infinity) && x < (levelXs[i + 1] ?? -Infinity));
    const nextPaintedStart = (x: number): number | null => {
      for (let i = 0; i < painted.length; i += 1) if (painted[i] !== null && (levelXs[i] ?? -Infinity) > x) return levelXs[i] ?? null;
      return null;
    };
    /** One painted piece at `genX` (where the runner reaches it), at the pace of its level there. */
    const addPainted = (piece: PaintPiece & { level: number }) => {
      const info = levelInfo(ctx, piece.level);
      const v = speedParam * 62 * info.speed * (1 + (0.25 * piece.at) / Math.max(1e-6, info.seconds));
      const base = baseY();
      const x0 = genX;
      const crates = (count: number, h: number, stack: number) => {
        const w = 30;
        for (let i = 0; i < count; i += 1) obstacles.push(stack === 2 ? { x: x0 + i * (w + 2), w, h, base, stack } : { x: x0 + i * (w + 2), w, h, base });
        hazards.push({ x: x0 - w / 2, hold: count > 1 || stack > 1, lead: jumpAir * 0.45, skip: false, width: count * (w + 2) - 2, height: h });
        addSegment(count * (w + 2) + 40, 0);
      };
      if (piece.kind === 'crate') crates(1, 34, 1);
      else if (piece.kind === 'row') crates(4, 34, 1);
      else if (piece.kind === 'tower') crates(1, 64, 2);
      else if (piece.kind === 'bar') {
        obstacles.push({ x: x0, w: 34, h: BAR_GAP, base, bar: true });
        hazards.push({ x: x0 - 17, hold: false, lead: 0.32, skip: false, duck: true });
        addSegment(34 + 40, 0);
      } else if (piece.kind === 'gap' || piece.kind === 'wide-gap') {
        const wide = piece.kind === 'wide-gap';
        const hole = v * jumpAir * (wide ? 1.15 : 0.42);
        holes.push({ x0, x1: x0 + hole });
        hazards.push(wide ? { x: x0, hold: false, lead: jumpAir * 0.12, skip: false, double: true } : { x: x0, hold: false, lead: jumpAir * 0.32, skip: false });
        genX += hole;
        addSegment(v * 0.4, 0);
      } else if (piece.kind === 'coins') {
        for (let i = 0; i < 4; i += 1) coins.push({ x: x0 + i * 36, y: base - 30 - Math.sin((i / 3) * Math.PI) * 24, taken: false });
        addSegment(24, 0);
      } else if (isPower(piece.kind)) {
        powerUps.push({ x: x0, kind: piece.kind, taken: false });
        addSegment(24, 0);
      } else addSegment(24, 0);
    };
    /** The next stretch of a painted level: ground up to its next piece, the piece, or ground to the level's end. */
    const addPaintedStretch = (span: number) => {
      const end = levelXs[span + 1] ?? genX + 100;
      const next = paintQueue[paintCursor];
      // Open ground in stretches of a second or so, so a boss a card asks for comes soon.
      const most = Math.max(40, speed());
      if (!next || next.level !== span) {
        addSegment(Math.max(1, Math.min(most, end - genX)), 0);
        return;
      }
      if (next.x > genX + 1) {
        addSegment(Math.min(most, next.x - genX), 0);
        return;
      }
      paintCursor += 1;
      addPainted(next);
    };

    const addPiece = () => {
      const v = speed();
      // v1.2 step 4: a boss a card asked for, and the painted levels' stretches (neither in a game without them).
      if (bossPending > 0) {
        addBoss();
        return;
      }
      if (anyPainted) {
        const span = paintedSpanAt(genX);
        if (span >= 0) {
          addPaintedStretch(span);
          return;
        }
        const next = nextPaintedStart(genX);
        if (next !== null && next - genX < v * 2.6) {
          addSegment(next - genX, 0);
          return;
        }
      }
      addPower(v);
      const run = v * (0.85 + random() * 0.75);
      // v1.2 step 3, `move: duck`: a third of the pieces on flat ground or hills are a bar to duck under.
      if (ducks && level.pattern !== 'gaps' && random() < 0.34) {
        const ground = segments[segments.length - 1]?.h ?? 0;
        addSegment(run, ground);
        const end = addBar();
        addSegment(end - genX + 40, ground);
        return;
      }
      if (level.pattern === 'hills') {
        const last = segments[segments.length - 1];
        const step = [-36, 0, 36][Math.floor(random() * 3)] ?? 0;
        const h = clamp((last?.h ?? 0) + step, 0, 72);
        const length = v * (0.7 + random() * 0.6);
        addSegment(length, h);
        if (random() < 0.55) {
          const end = addObstacles(random() < 0.25 ? 2 : 1, random() < 0.3);
          const width = end - genX + 40;
          addSegment(width, h);
          addCoinArc(genX - width - 20, width + 40, 70);
        } else if (h > 0 && random() < 0.5) addCoinArc(genX - length * 0.6, length * 0.4, 50);
        return;
      }
      if (level.pattern === 'gaps') {
        addSegment(run, 0);
        if (random() < 0.25) {
          const end = addObstacles(1, false);
          addSegment(end - genX + 40, 0);
        }
        // A hole is at most 55% of a tap jump's distance; the wider ones want a hold.
        // v1.2 step 3, `move: double-jump`: half the holes are wide, beyond one jump (a second one clears them).
        const wide = doubles && random() < 0.5;
        const hole = wide ? v * jumpAir * (1.05 + random() * 0.25) : v * jumpAir * (0.3 + random() * 0.25);
        holes.push({ x0: genX, x1: genX + hole });
        if (wide) hazards.push({ x: genX, hold: false, lead: jumpAir * 0.12, skip: random() < 0.04, double: true });
        else hazards.push({ x: genX, hold: hole > v * jumpAir * 0.42, lead: jumpAir * (0.28 + random() * 0.08), skip: random() < 0.04 });
        addCoinArc(genX - 20, hole + 40, 80);
        genX += hole;
        addSegment(v * 0.5, 0);
        return;
      }
      // flat
      addSegment(run, 0);
      const count = random() < 0.3 ? 2 : random() < 0.08 && level.index > 0 ? 3 : 1;
      const end = addObstacles(count, random() < 0.35);
      const width = end - genX + 40;
      addSegment(width, 0);
      if (random() < 0.5) addCoinArc(genX - width - 30, width + 60, 95);
    };

    const buildAhead = () => {
      const { w } = size();
      while (genX < dist + w + 400) addPiece();
      const cut = dist - 200;
      segments = segments.filter((s) => s.x1 > cut);
      obstacles = obstacles.filter((o) => o.x + o.w > cut);
      holes = holes.filter((g) => g.x1 > cut);
      coins = coins.filter((c) => c.x > cut && !c.taken);
      hazards = hazards.filter((z) => z.x > cut);
      if (powersOn) powerUps = powerUps.filter((p) => p.x > cut && !p.taken);
    };

    const enterLevel = (index: number) => {
      level = levelInfo(ctx, index);
      levelStart = t;
      levelEnd = t + level.seconds;
      random = levelRandom(level);
      if (index > 0) levelToast = 1.2;
    };

    const jump = () => {
      if (ending !== 'none') return;
      if (grounded || coyote > 0) {
        vy = -Math.sqrt(2 * gravity * JUMP_HEIGHT);
        grounded = false;
        coyote = 0;
        buffered = 0;
        if (doubles) airJumps = 0;
        if (ducks) duckLeft = 0;
        ctx.sound?.play('jump');
      } else if (doubles && airJumps < 1) {
        // v1.2 step 3: the second jump, once per jump.
        vy = -Math.sqrt(2 * gravity * JUMP_HEIGHT) * AIR_JUMP;
        airJumps += 1;
        buffered = 0;
        ctx.sound?.play('jump');
      } else buffered = 0.12;
    };
    /** v1.2 step 3, `move: duck`: down for `DUCK_SECONDS`; in the air it drops the runner faster. */
    const duck = () => {
      if (ending !== 'none' || !ducks) return;
      duckLeft = DUCK_SECONDS;
      buffered = 0;
      if (!grounded && vy < 300) vy = 300;
    };

    /** v1.2 step 4: what a card does when it fires. */
    const applyCard = (card: RuleCard) => {
      if (card.effect === 'speed') {
        speedMul = clamp(speedMul * (card.to === 'slower' ? CARD_SLOWER : CARD_FASTER), speedRange.min, speedRange.max);
        cardText = card.to === 'slower' ? 'Slower' : 'Faster!';
      } else if (card.effect === 'sky') {
        theme = THEMES[card.to ?? ''] ?? theme;
        cardText = card.to === 'night' ? 'Night falls' : card.to === 'dusk' ? 'Dusk' : 'Morning';
      } else if (card.effect === 'sounds') {
        ctx.sound?.style?.(card.to ?? '');
        return;
      } else if (card.effect === 'boss') {
        bossPending += 1;
        cardText = 'Boss ahead!';
      } else if (card.effect === 'power' && isPower(card.to ?? '')) {
        if (card.to === 'shield') bubble = SHIELD_BUBBLE_SECONDS;
        else if (card.to === 'magnet') magnet = MAGNET_SECONDS;
        else slow = SLOW_SECONDS;
        cardText = card.to === 'shield' ? 'Shield' : card.to === 'magnet' ? 'Magnet' : 'Slow-mo';
        ctx.sound?.play('pickup');
      } else return;
      cardToast = 1.1;
    };

    const start = (mode: 'play' | 'preview') => {
      preview = mode === 'preview';
      t = 0;
      dist = 0;
      py = baseY();
      vy = 0;
      grounded = true;
      coyote = 0;
      buffered = 0;
      holding = false;
      botHold = 0;
      segments = [];
      obstacles = [];
      holes = [];
      coins = [];
      hazards = [];
      coinPoints = 0;
      score = 0;
      lastEmit = -1;
      ending = 'none';
      levelToast = 0;
      shield = 0;
      reviveToast = 0;
      continues = 0;
      duckLeft = 0;
      duckHeld = false;
      airJumps = 0;
      botDuck = 0;
      botDouble = false;
      powerUps = [];
      bubble = 0;
      magnet = 0;
      slow = 0;
      powerToast = 0;
      // v1.2 step 4: the cards, the theme and the pace start over; a painted game lays out where its levels start.
      if (hasCards) {
        cards.reset();
        speedMul = 1;
        theme = firstTheme;
        bossPending = 0;
        bossesBuilt = 0;
        cardToast = 0;
      }
      coinsTaken = 0;
      if (anyPainted) {
        levelXs = [];
        let x = size().w * RUNNER_X;
        for (let i = 0; i < ctx.game.levels.length; i += 1) {
          levelXs.push(x);
          const info = levelInfo(ctx, i);
          x += reach(info, info.seconds);
        }
        levelXs.push(x);
        paintQueue = painted.flatMap((pieces, i) => (pieces ?? []).map((piece) => ({ ...piece, level: i, x: (levelXs[i] ?? 0) + reach(levelInfo(ctx, i), piece.at) })));
        paintCursor = 0;
      }
      enterLevel(0);
      genX = 0;
      // A clear start: the runner is on screen and the first hazard is nearly two seconds away.
      addSegment(size().w * RUNNER_X + speed() * 1.8, 0);
      // v1.2 step 3: the first power-up after a few seconds of running.
      nextPowerX = speed() * 4;
      buildAhead();
    };

    const bot = () => {
      // v1.2 step 3: the second jump near the top of the first, over a wide hole.
      if (botDouble && !grounded && vy > -60) {
        botDouble = false;
        jump();
        return;
      }
      if (!grounded) return;
      const wx = runnerX();
      const next = hazards.find((z) => z.x > wx - 10);
      if (!next || next.skip) return;
      const v = slow > 0 ? runSpeed() : speed();
      if (next.duck) {
        // Duck when the bar is close, and stay down until it has passed.
        if (next.x - wx < v * next.lead && botDuck <= 0) botDuck = (34 + RUNNER_W + 20) / v + next.lead;
        return;
      }
      if (next.x - wx < v * next.lead) {
        jump();
        if (next.hold) botHold = 0.45;
        if (next.double) botDouble = true;
      }
    };

    const physics = (dt: number) => {
      const v = slow > 0 ? runSpeed() : speed();
      dist += v * dt;
      legPhase += (v * dt) / 18;
      const wx = runnerX();
      // v1.2 step 4: while a seek fast-forwards (`ghost`), the runner runs over holes as if on the ground.
      const gy = groundY(wx) ?? (ghosting ? baseY() : null);
      if (preview) {
        botHold = decay(botHold, dt);
        holding = botHold > 0;
        if (ducks) {
          botDuck = decay(botDuck, dt);
          duckHeld = botDuck > 0;
        }
        bot();
      }
      coyote = grounded ? 0.1 : decay(coyote, dt);
      buffered = decay(buffered, dt);
      let g = gravity;
      if (holding && vy < 0) g *= 0.5;
      const prev = py;
      vy += g * dt;
      if (holding && vy > 0) vy = Math.min(vy, 120);
      py += vy * dt;
      if (gy !== null) {
        if (vy >= 0 && py >= gy - 1 && prev <= gy + 60) {
          py = gy;
          vy = 0;
          grounded = true;
        } else if (grounded && Math.abs(py - gy) <= 14) py = gy;
        else grounded = false;
      } else grounded = false;
      if (buffered > 0 && grounded) jump();

      if (gy === null && py > baseY() + 50) {
        ending = 'fall';
        ctx.sound?.play('crash');
        return;
      }
      const left = wx - RUNNER_W / 2 + 4;
      const right = wx + RUNNER_W / 2 - 4;
      const top = ducks && ducking() ? py - DUCK_H + 6 : py - RUNNER_H + 6;
      // Step 34: just after a continue the runner passes through crates (it blinks).
      if (shield <= 0 && !ghosting) for (const o of obstacles) {
        if (o.x + o.w < left || o.x > right) continue;
        // v1.2 step 3: a bar is solid from its lower edge up to the sky.
        if (o.bar ? top < o.base - o.h : py > o.base - o.h + 4 && top < o.base) {
          if (bubble > 0) {
            // v1.2 step 3: the shield bubble takes the crash and pops; the runner blinks past.
            bubble = 0;
            shield = SHIELD_SECONDS * 0.6;
            powerToast = 0.9;
            powerText = 'Saved!';
            ctx.sound?.play('crash');
            break;
          }
          ending = 'crash';
          ctx.sound?.play('crash');
          return;
        }
      }
      if (powersOn) {
        for (const p of powerUps) {
          if (p.taken || Math.abs(p.x - wx) > 26 || Math.abs(powerY(p.x) - (py - RUNNER_H / 2)) > 46) continue;
          p.taken = true;
          coinPoints += POWER_POINTS;
          if (p.kind === 'shield') bubble = SHIELD_BUBBLE_SECONDS;
          else if (p.kind === 'magnet') magnet = MAGNET_SECONDS;
          else slow = SLOW_SECONDS;
          powerToast = 1;
          powerText = p.kind === 'shield' ? 'Shield' : p.kind === 'magnet' ? 'Magnet' : 'Slow-mo';
          ctx.sound?.play('pickup');
        }
        if (magnet > 0) {
          // v1.2 step 3: the magnet pulls in the coins ahead of the runner.
          const ry = py - RUNNER_H / 2;
          const k = Math.min(1, dt * 7);
          for (const c of coins) {
            if (c.taken || c.x < wx - 40 || c.x > wx + 220) continue;
            c.x += (wx - c.x) * k;
            c.y += (ry - c.y) * k;
          }
        }
      }
      let coinTaken = false;
      for (const c of coins) {
        if (c.taken) continue;
        if (Math.abs(c.x - wx) < 24 && Math.abs(c.y - (py - RUNNER_H / 2)) < 34) {
          c.taken = true;
          coinPoints += 5;
          coinTaken = true;
          coinsTaken += 1;
        }
      }
      if (coinTaken) ctx.sound?.play('pickup');
      const next = Math.floor(dist / 40) + coinPoints;
      if (next !== score) {
        score = next;
        if (coinTaken || t - lastEmit >= 0.25) {
          lastEmit = t;
          ctx.emit.score(score);
        }
      }
    };

    const drawGround = (w: number, h: number) => {
      const step = 16;
      const img = images.ground;
      let path: Array<[number, number]> = [];
      const flush = () => {
        if (path.length < 2) {
          path = [];
          return;
        }
        ctx.g.fillStyle = theme.ground;
        ctx.g.beginPath();
        const first = path[0];
        const last = path[path.length - 1];
        if (!first || !last) return;
        ctx.g.moveTo(first[0], h);
        for (const [x, y] of path) ctx.g.lineTo(x, y);
        ctx.g.lineTo(last[0], h);
        ctx.g.closePath();
        ctx.g.fill();
        ctx.g.strokeStyle = theme.grass;
        ctx.g.lineWidth = 8;
        ctx.g.beginPath();
        for (const [i, [x, y]] of path.entries()) {
          if (i === 0) ctx.g.moveTo(x, y);
          else ctx.g.lineTo(x, y);
        }
        ctx.g.stroke();
        if (img && img.width > 0 && img.height > 0) {
          // The strip is tiled at its own aspect: `tile` px tall, as wide as that makes it (a 720x160
          // library strip repeats every 720 px), sliced into the ground's 16 px columns.
          const tile = 160;
          const tileW = (tile * img.width) / img.height;
          for (let i = 0; i < path.length - 1; i += 1) {
            const a = path[i];
            if (!a) continue;
            const sx = ((((dist + a[0]) % tileW) + tileW) % tileW / tileW) * img.width;
            const sw = (step / tileW) * img.width;
            ctx.g.drawImage(img, sx, 0, Math.min(sw, img.width - sx), img.height, a[0], a[1], step + 1, tile);
          }
        }
        path = [];
      };
      for (let x = 0; x <= w + step; x += step) {
        const gy = groundY(dist + x);
        if (gy === null) flush();
        else {
          path.push([x, gy]);
          hits.add({ kind: 'slot', id: 'ground' }, x - step / 2, gy - 4, step, h - gy + 4);
        }
      }
      flush();
    };

    /** v1.2 step 3: a power-up's icon (drawn by the engine: no library slot). */
    const drawPower = (kind: PowerKind, x: number, y: number, r: number) => {
      disc(ctx, x, y, r, 'rgba(16,20,24,0.55)');
      disc(ctx, x, y, r - 3, kind === 'shield' ? '#43b0ff' : kind === 'magnet' ? '#ff4fa3' : '#b6f542');
      if (kind === 'shield') ring(ctx, x, y, r * 0.5, INK, 3);
      else if (kind === 'magnet') {
        rect(ctx, x - r * 0.45, y - r * 0.45, r * 0.25, r * 0.8, INK, 2);
        rect(ctx, x + r * 0.2, y - r * 0.45, r * 0.25, r * 0.8, INK, 2);
        rect(ctx, x - r * 0.45, y + r * 0.15, r * 0.9, r * 0.25, INK, 2);
      } else {
        ctx.g.fillStyle = NIGHT;
        ctx.g.beginPath();
        ctx.g.moveTo(x - r * 0.4, y - r * 0.5);
        ctx.g.lineTo(x + r * 0.4, y - r * 0.5);
        ctx.g.lineTo(x - r * 0.4, y + r * 0.5);
        ctx.g.lineTo(x + r * 0.4, y + r * 0.5);
        ctx.g.closePath();
        ctx.g.fill();
      }
    };

    const draw = () => {
      const { w, h } = clear(ctx, theme.sky);
      const u = scale(ctx);
      const base = baseY();
      // v1.2 step 5: the sky (its time of day) is everything the ground and the things on it leave.
      hits.clear();
      hits.add({ kind: 'part', id: 'sky' }, 0, 0, w, h);
      // Horizon band, stars and two parallax ridges.
      gradientRect(ctx, 0, base - 220, w, 220, theme.sky, theme.horizon);
      if (theme.stars) for (const s of stars) disc(ctx, s.x * w, s.y * base * 0.8, s.r, 'rgba(244,241,234,0.8)');
      for (const [k, color, amp] of [
        [0.25, theme.far, 70],
        [0.5, theme.near, 45],
      ] as const) {
        ctx.g.fillStyle = color;
        ctx.g.beginPath();
        ctx.g.moveTo(0, base);
        for (let x = 0; x <= w; x += 20) {
          const wx = dist * k + x;
          ctx.g.lineTo(x, base - 30 - amp * (0.5 + 0.5 * Math.sin(wx / 90)) - amp * 0.3 * Math.sin(wx / 37));
        }
        ctx.g.lineTo(w, base);
        ctx.g.closePath();
        ctx.g.fill();
      }
      drawGround(w, h);

      for (const o of obstacles) {
        const sx = o.x - dist;
        if (sx + o.w < 0 || sx > w) continue;
        const cx = sx + o.w / 2;
        if (o.bar) hits.add({ kind: 'slot', id: 'obstacle' }, sx, o.base - o.h - 28, o.w, 28);
        else hits.add({ kind: 'slot', id: 'obstacle' }, sx, o.base - o.h, o.w, o.h);
        if (o.bar) {
          // v1.2 step 3: a bar hangs from the sky on two ropes, a crate at its lower edge.
          const lower = o.base - o.h;
          rect(ctx, sx + 6, 0, 3, lower - 26, 'rgba(16,20,24,0.7)');
          rect(ctx, sx + o.w - 9, 0, 3, lower - 26, 'rgba(16,20,24,0.7)');
          sprite(ctx, images.obstacle, cx, lower - 14, o.w, 28, () => {
            rect(ctx, sx, lower - 28, o.w, 28, '#ffb347', 4);
            rect(ctx, sx + 4, lower - 24, o.w - 8, 20, shade('#ffb347', -0.35), 2);
          });
          continue;
        }
        if (o.boss) {
          // v1.2 step 4: a rule card's boss: the obstacle's picture, big, under a pink ring.
          ring(ctx, cx, o.base - o.h / 2, o.h * 0.62, '#ff4fa3', 4);
          sprite(ctx, images.obstacle, cx, o.base - o.h / 2, o.w, o.h, () => {
            rect(ctx, sx, o.base - o.h, o.w, o.h, '#ff4fa3', 6);
            rect(ctx, sx + 6, o.base - o.h + 6, o.w - 12, o.h - 12, shade('#ff4fa3', -0.35), 3);
            disc(ctx, cx - 12, o.base - o.h + 22, 5, NIGHT);
            disc(ctx, cx + 12, o.base - o.h + 22, 5, NIGHT);
          });
          continue;
        }
        if (o.stack === 2) {
          // v1.2 step 3: a tower, two crates high.
          for (const top of [o.base - o.h, o.base - o.h / 2]) {
            sprite(ctx, images.obstacle, cx, top + o.h / 4, o.w, o.h / 2, () => {
              rect(ctx, sx, top, o.w, o.h / 2, '#ff4fa3', 4);
              rect(ctx, sx + 4, top + 4, o.w - 8, o.h / 2 - 8, shade('#ff4fa3', -0.35), 2);
            });
          }
          continue;
        }
        const cy = o.base - o.h / 2;
        sprite(ctx, images.obstacle, cx, cy, o.w, o.h, () => {
          rect(ctx, sx, o.base - o.h, o.w, o.h, '#ff4fa3', 4);
          rect(ctx, sx + 4, o.base - o.h + 4, o.w - 8, o.h - 8, shade('#ff4fa3', -0.35), 2);
        });
      }
      for (const c of coins) {
        if (c.taken) continue;
        const sx = c.x - dist;
        if (sx < -20 || sx > w + 20) continue;
        const spin = Math.abs(Math.cos(t * 5 + c.x / 40));
        hits.add({ kind: 'slot', id: 'coin' }, sx - 12, c.y - 12, 24, 24);
        ctx.g.save();
        ctx.g.translate(sx, c.y);
        ctx.g.scale(Math.max(0.15, spin), 1);
        sprite(ctx, images.coin, 0, 0, 24, 24, () => {
          disc(ctx, 0, 0, 11, '#f7c873');
          disc(ctx, 0, 0, 6, '#e0a640');
        });
        ctx.g.restore();
      }

      for (const p of powerUps) {
        if (p.taken) continue;
        const sx = p.x - dist;
        if (sx < -30 || sx > w + 30) continue;
        const py0 = powerY(p.x) + Math.sin(t * 4 + p.x / 50) * 4;
        hits.add({ kind: 'part', id: 'power' }, sx - 15, py0 - 15, 30, 30);
        drawPower(p.kind, sx, py0, 15);
      }

      // The runner.
      const rx = w * RUNNER_X;
      // v1.2 step 3: a ducking runner is squashed to `DUCK_H`; the shield bubble rings it.
      const low = ducks && ducking();
      const squash = low ? DUCK_H / RUNNER_H : grounded ? 1 : 0.92;
      const cy = low ? py - DUCK_H / 2 : py - RUNNER_H / 2;
      if (bubble > 0) ring(ctx, rx, py - RUNNER_H / 2, 30, 'rgba(67,176,255,0.85)', 4);
      hits.add({ kind: 'slot', id: 'runner' }, rx - (low ? 26 : 23), cy - (46 * squash) / 2, low ? 52 : 46, 46 * squash);
      // Step 34: the shield after a continue blinks the runner.
      ctx.g.save();
      if (shield > 0 && Math.floor(shield * 8) % 2 === 1) ctx.g.globalAlpha = 0.4;
      if (low)
        sprite(ctx, images.runner, rx, cy, 52, 46 * squash, () => {
          rect(ctx, rx - RUNNER_W / 2 - 3, py - DUCK_H, RUNNER_W + 6, DUCK_H, '#f7c873', 8);
          disc(ctx, rx + 8, py - DUCK_H + 8, 3, NIGHT);
        });
      else sprite(ctx, images.runner, rx, cy, 46, 46 * squash, () => {
        const swing = Math.sin(legPhase) * (grounded ? 8 : 2);
        rect(ctx, rx - 10 + swing, py - 12, 7, 12, NIGHT, 2);
        rect(ctx, rx + 3 - swing, py - 12, 7, 12, NIGHT, 2);
        rect(ctx, rx - RUNNER_W / 2, py - RUNNER_H, RUNNER_W, RUNNER_H - 8, '#f7c873', 8);
        disc(ctx, rx + 6, py - RUNNER_H + 12, 3, NIGHT);
        rect(ctx, rx + 2, py - RUNNER_H + 20, 9, 2, NIGHT);
      });
      ctx.g.restore();

      if (ending === 'crash' || ending === 'fall') {
        ctx.g.save();
        ctx.g.globalAlpha = 0.4;
        rect(ctx, 0, 0, w, h, NIGHT);
        ctx.g.restore();
        // The fix after v2.0 step 25: in the feed card (`hostResult`) the result sticker says it; the dim stays.
        if (!ctx.hostResult) toast(ctx, gameOverText, h * 0.38, 34 * u, INK);
      }
      if (ending === 'won' && !ctx.hostResult) toast(ctx, 'Finish!', h * 0.38, 34 * u, '#b6f542');
      hud(ctx, { score, note: level.index > 0 ? `level ${level.index + 1}` : '', accent: '#f7c873' });
      if (levelToast > 0) toast(ctx, `Level ${level.index + 1}`, h * 0.3, 28 * u, INK, levelToast);
      if (reviveToast > 0 && ending === 'none') toast(ctx, 'Extra life', h * 0.38, 30 * u, '#b6f542', reviveToast);
      if (hasCards && cardToast > 0 && ending === 'none') toast(ctx, cardText, h * 0.24, 26 * u, '#b6f542', cardToast);
      if (powersOn) {
        if (powerToast > 0 && ending === 'none') toast(ctx, powerText, h * 0.3, 26 * u, '#b6f542', powerToast);
        // v1.2 step 3: the power-up running now, a small icon at the top right.
        const running = magnet > 0 ? 'magnet' : slow > 0 ? 'slow' : bubble > 0 ? 'shield' : null;
        if (running && ending === 'none') drawPower(running, w - 30 * u, 84 * u, 13 * u);
      }
      const card = titleCard(ctx, title, t, preview);
      if (card) hits.add({ kind: 'text', id: 'title' }, card.x, card.y, card.w, card.h);
      rect(ctx, 0, h - 4 * u, w * progress(), 4 * u, '#f7c873');
    };

    const advance = (dt: number, elapsed: number) => {
      t = elapsed;
      levelToast = decay(levelToast, dt);
      shield = decay(shield, dt);
      reviveToast = decay(reviveToast, dt);
      if (ducks) duckLeft = decay(duckLeft, dt);
      if (powersOn) {
        bubble = decay(bubble, dt);
        magnet = decay(magnet, dt);
        slow = decay(slow, dt);
        powerToast = decay(powerToast, dt);
      }
      if (hasCards) cardToast = decay(cardToast, dt);
      if (ending === 'none') {
        buildAhead();
        physics(dt);
        if (ending === 'none' && t >= levelEnd) {
          if (level.index + 1 >= ctx.game.levels.length) ending = 'won';
          else enterLevel(level.index + 1);
        }
        // v1.2 step 4: the rule cards, after the frame's physics.
        if (hasCards && ending === 'none') for (const card of cards.check({ time: t, score, coins: coinsTaken, level: level.index + 1 })) applyCard(card);
      }
    };

    return {
      start,
      tick(dt, elapsed) {
        advance(dt, elapsed);
        draw();
        if (ending !== 'none') ctx.emit.over(score, { won: ending === 'won' });
      },
      // v1.2 step 4: the editor's seek (see the module comment).
      step(dt, elapsed) {
        advance(dt, elapsed);
        if (ending !== 'none') ctx.emit.over(score, { won: ending === 'won' });
      },
      ghost(on) {
        ghosting = on;
        if (on) return;
        // Back on the track: out of a hole the ghost crossed, and a blink through what it stands in.
        const wx = runnerX();
        const hole = holes.find((g) => wx >= g.x0 - RUNNER_W && wx < g.x1 + RUNNER_W);
        if (hole) dist += Math.max(0, hole.x1 + RUNNER_W - wx);
        if (groundY(runnerX()) !== null && py >= (groundY(runnerX()) ?? 0) - 1) {
          py = groundY(runnerX()) ?? baseY();
          vy = 0;
          grounded = true;
        }
        shield = Math.max(shield, SHIELD_SECONDS * 0.6);
      },
      hitTest: (x, y) => (inCanvas(ctx, x, y) ? hits.at(x, y) : null),
      parts: () => hits.all(),
      handOver() {
        preview = false;
        botHold = 0;
        holding = false;
        botDuck = 0;
        duckHeld = false;
        botDouble = false;
      },
      input(event: GameInput) {
        // v1.2 step 3, `move: duck`: the lower half of the screen ducks (a tap: for a moment; a hold: until it lifts).
        const low = ducks && event.kind !== 'tilt' && event.y > size().h * DUCK_ZONE;
        if (event.kind === 'tap') {
          if (low) duck();
          else jump();
        } else if (event.kind === 'hold') {
          if (low || (ducks && duckHeld && event.phase === 'end')) {
            duckHeld = event.phase === 'start';
            if (duckHeld) duck();
            return;
          }
          holding = event.phase === 'start';
          if (holding) jump();
        }
      },
      inspect: () => {
        const wx = runnerX();
        const next = hazards.find((z) => z.x > wx - 10);
        return {
          score,
          level: level.index,
          pattern: level.pattern,
          speed: speed(),
          grounded,
          height: baseY() - py,
          nextHazardIn: next ? (next.x - wx) / speed() : -1,
          nextHazardHold: next?.hold ?? false,
          ending,
          continues,
          shield,
          // v1.2 step 3: the variants' state.
          move: ducks ? 'duck' : doubles ? 'double-jump' : 'jump',
          ducking: ducking(),
          airJumps,
          nextHazardDuck: next?.duck ?? false,
          nextHazardDouble: next?.double ?? false,
          nextHazardWidth: next?.width ?? 0,
          nextHazardHeight: next?.height ?? 0,
          runSpeed: runSpeed(),
          powerups: powerUps.filter((p) => !p.taken).length,
          nextPowerIn: ((p) => (p ? (p.x - wx) / speed() : -1))(powerUps.find((p) => !p.taken && p.x > wx)),
          bubble,
          magnet,
          slow,
          duckZoneY: size().h * DUCK_ZONE,
          // v1.2 step 4: the painter's and the cards' state.
          time: t,
          painted: paintQueue.length,
          paintedBuilt: paintCursor,
          cardsFired: cards.fired,
          sky: theme === firstTheme ? ctx.choice('theme') || 'day' : (Object.keys(THEMES).find((k) => THEMES[k] === theme) ?? ''),
          speedMul,
          coinsTaken,
          bosses: bossesBuilt,
        };
      },
      // Step 34: a crash or a fall can take an extra life; a finish cannot.
      rewards: () => (ending === 'crash' || ending === 'fall' ? ['continue'] : []),
      reward(kind) {
        if (kind !== 'continue' || (ending !== 'crash' && ending !== 'fall')) return false;
        if (ending === 'fall') {
          // Out of the hole it fell in: on the ground just past it.
          const wx = runnerX();
          const hole = holes.find((g) => g.x1 > wx - RUNNER_W);
          if (hole) dist += Math.max(0, hole.x1 + RUNNER_W - wx);
        }
        py = groundY(runnerX()) ?? baseY();
        vy = 0;
        grounded = true;
        coyote = 0;
        buffered = 0;
        holding = false;
        ending = 'none';
        shield = SHIELD_SECONDS;
        reviveToast = REVIVE_TOAST_SECONDS;
        continues += 1;
        return true;
      },
    };
  },
};
