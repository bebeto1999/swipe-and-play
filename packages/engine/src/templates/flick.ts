import { createRuleRunner, type RuleCard } from '@sap/templates';
import type { GameInput, Template, TemplateContext, TemplateInstance } from '../template';
import {
  INK,
  clamp,
  decay,
  disc,
  gradientRect,
  hitMap,
  inCanvas,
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
 * Flick: drag sideways to aim the puck, let go to launch it. While the finger is down a power
 * meter sweeps up and down; the release moment sets the power. The puck flies under gravity,
 * bounces off the floor, the sides and the walls (a bank shot is worth more) and scores when it
 * drops through a goal. Each level has a few goals and a limited number of shots; clearing a
 * level banks the shots left, running out of shots or time ends the game. Patterns: `open`
 * (one goal, few walls), `corridor` (two goals behind pillars), `maze` (three goals among bars).
 * Sounds (step 19): `launch` on the flick, `bounce` off walls and hard floor landings, `score` per
 * goal, `miss` when a shot ends without one; the Player adds the `over` sting.
 *
 * Variants (v1.2 step 3, `crvarnt`; manifest params whose defaults are the game above, unchanged to the last
 * random draw: `golden.test.ts`):
 * - `moving`: each goal slides from side to side (its own reach and pace, drawn per level); a goal that is
 *   hit stays where it was hit.
 * - `wind`: a sideways push on the puck in flight, its side and strength drawn per level, gusting a little
 *   (`WIND_MIN` to `WIND_MAX` px/s²); streaks and an arrow show it, and the aiming arc bends with it. Wind is
 *   only ever horizontal, so it never asks for a vertical drag: the player answers it with the same
 *   sideways aim and the power meter.
 * The preview's demo player leads a moving goal and aims against the wind.
 *
 * Rule cards (v1.2 step 4, `crlevel`; nothing of this runs for a game without them): `sky` (a dusk or night
 * tint over the table), `sounds` (the sound style), `boss` (a big wall rises beside the next goal for the rest
 * of the level), `wind` (from now on calm, or blowing left or right at `CARD_WIND`; the demo player aims with
 * it). No painted levels: a flick level is a table laid out at once, not a timeline.
 */
/** v1.2 step 4: a wind card's push (px/s²), between the variant's `WIND_MIN` and `WIND_MAX`. */
export const CARD_WIND = 175;
/** v1.2 step 3, `wind`: the push's strength, in px/s² sideways. */
export const WIND_MIN = 110;
export const WIND_MAX = 240;
/** `moving`: how far a goal slides each way (shares of the width) and how fast (radians a second). */
const SLIDE_MIN = 0.1;
const SLIDE_MAX = 0.2;
export const MAX_ANGLE = (75 * Math.PI) / 180;
export const METER_PERIOD = 1.2;
export const GRAVITY = 900;
const PUCK_R = 14;
const GOAL_W = 60;
/** A floor landing faster than this (px/s) clicks; the rolling settle stays quiet. */
const FLOOR_BOUNCE_SOUND_SPEED = 160;

interface Wall {
  x: number;
  y: number;
  w: number;
  h: number;
}
interface Goal {
  x: number;
  y: number;
  hit: boolean;
  /** v1.2 step 3, `moving`: where it slides about, how far, how fast and from where in its swing. */
  home?: number;
  reach?: number;
  pace?: number;
  phase?: number;
}
interface TableLook {
  top: string;
  bottom: string;
  floor: string;
  wall: string;
  restitution: number;
  frictionMul: number;
}
const FELT: TableLook = { top: '#2f8a52', bottom: '#1f5e38', floor: '#173f27', wall: '#f4f1ea', restitution: 0.55, frictionMul: 1 };
const TABLES: Record<string, TableLook> = {
  felt: FELT,
  ice: { top: '#7fc4e8', bottom: '#3f86b8', floor: '#2b5e86', wall: '#101418', restitution: 0.72, frictionMul: 0.35 },
  sand: { top: '#e3b878', bottom: '#b98646', floor: '#8a5f2e', wall: '#5a3a1a', restitution: 0.3, frictionMul: 2.2 },
};

/** The power meter's value `tau` seconds into a press: 0 to 1 in the first 0.6 s, back down, again. */
export function meterAt(tau: number): number {
  const k = ((tau % METER_PERIOD) + METER_PERIOD) % METER_PERIOD;
  const half = METER_PERIOD / 2;
  return k < half ? k / half : 1 - (k - half) / half;
}

/** The launch angle (from straight up, right is positive) for a horizontal drag of `total` px on a canvas `w` wide. */
export function angleFor(total: number, w: number): number {
  return clamp(total / (w * 0.4), -1, 1) * MAX_ANGLE;
}

/** The drag `total` that aims at `angle`: the inverse of angleFor. */
export function dragFor(angle: number, w: number): number {
  return clamp(angle / MAX_ANGLE, -1, 1) * w * 0.4;
}

/** Launch speed in px/s for a game's power and a meter value, scaled so the arc fits the screen height. */
export function launchSpeed(power: number, meter: number, h: number): number {
  return (420 + 160 * power) * (0.55 + 0.45 * meter) * Math.sqrt(h / 640);
}

/**
 * The angle that drops a puck launched at `speed` from `from` onto `to` on its way down, ignoring
 * drag and walls; null when no angle reaches that height. Used by the preview's demo player and
 * by the tests.
 */
export function solveAngle(speed: number, from: { x: number; y: number }, to: { x: number; y: number }, wind = 0): number | null {
  let best: number | null = null;
  let bestError = Infinity;
  for (let deg = -75; deg <= 75; deg += 0.5) {
    const a = (deg * Math.PI) / 180;
    const vy = -speed * Math.cos(a);
    const disc = vy * vy - 2 * GRAVITY * (from.y - to.y);
    if (disc < 0) continue;
    const t = (-vy + Math.sqrt(disc)) / GRAVITY;
    if (t <= 0) continue;
    // v1.2 step 3: a sideways push `wind` (px/s²) bends the arc; without it the sum is the one of before.
    const x = wind !== 0 ? from.x + speed * Math.sin(a) * t + 0.5 * wind * t * t : from.x + speed * Math.sin(a) * t;
    const error = Math.abs(x - to.x);
    if (error < bestError) {
      bestError = error;
      best = a;
    }
  }
  return best;
}

export const flick: Template = {
  id: 'flick',
  create(ctx: TemplateContext): TemplateInstance {
    const friction = clamp(ctx.num('friction') || 0.05, 0.005, 0.5);
    const power = clamp(ctx.num('power') || 3, 0.5, 8);
    const wallCount = clamp(Math.round(ctx.num('walls')), 0, 12);
    const tiltAssist = ctx.bool('tilt-assist');
    const table = TABLES[ctx.choice('table')] ?? FELT;
    // v1.2 step 3: the variants.
    const moving = ctx.bool('moving');
    const windOn = ctx.bool('wind');
    // v1.2 step 4: the rule cards; a wind card takes over the wind (`windActive`, `cardWind`).
    const rules = ctx.game.rules ?? [];
    const cards = createRuleRunner(rules);
    const hasCards = rules.length > 0;
    let windActive = windOn;
    let cardWind: number | null = null;
    let sky = '';
    let bosses = 0;
    let cardToast = 0;
    let cardText = '';
    const images = loadSlots(ctx, ['puck', 'goal', 'wall']);
    // v1.2 step 5: what each frame drew where (the editor's tap to edit).
    const hits = hitMap(ctx.manifest);
    const title = ctx.text('title');
    const winText = ctx.text('win');

    let preview = false;
    let t = 0;
    let score = 0;
    let level: LevelInfo = levelInfo(ctx, 0);
    let levelStart = 0;
    let levelEnd = 0;
    let random = levelRandom(level);
    let walls: Wall[] = [];
    let goals: Goal[] = [];
    let shots = 0;
    let puck = { x: 0, y: 0, vx: 0, vy: 0, spin: 0 };
    let phase: 'ready' | 'aiming' | 'flying' | 'settling' | 'clear' = 'ready';
    let aimStart = 0;
    let aimTotal = 0;
    let flightStart = 0;
    let settle = 0;
    let bank = 0;
    let wallCooldown = 0;
    let tilt = 0;
    let trail: Array<{ x: number; y: number }> = [];
    let ending: 'none' | 'lost-shots' | 'lost-time' | 'won' = 'none';
    let cheer = 0;
    let cheerText = '';
    let levelToast = 0;
    let clearAt = 0;
    let goalsThisShot = 0;
    let bot = { at: 0, angle: 0, release: 0 };
    /** v1.2 step 3: this level's wind (px/s², + pushes right) and its gust phase. */
    let windBase = 0;
    let gust = 0;
    /** The push right now: the level's wind, gusting between 75% and 100% of it. */
    const windNow = () => (windActive ? (cardWind ?? windBase) * (0.875 + 0.125 * Math.sin(t * 0.9 + gust)) : 0);
    /** Where a goal is at time `at`: its home, slid by its swing (a hit goal or a still one: where it is). */
    const goalX = (goal: Goal, at: number) => (goal.home === undefined || goal.hit ? goal.x : goal.home + (goal.reach ?? 0) * Math.sin((goal.pace ?? 0) * at + (goal.phase ?? 0)));

    const size = () => ctx.size();
    const floorY = () => size().h * 0.86;
    const launch = () => ({ x: size().w / 2, y: floorY() - PUCK_R - 6 });
    const progress = () => (level.seconds > 0 ? clamp((t - levelStart) / level.seconds, 0, 1) : 0);
    const targetsLeft = () => goals.filter((g) => !g.hit).length;

    const farFrom = (x: number, y: number, points: ReadonlyArray<{ x: number; y: number }>, d: number) =>
      points.every((p) => Math.hypot(p.x - x, p.y - y) >= d);

    const layout = () => {
      const { w, h } = size();
      const l = launch();
      goals = [];
      walls = [];
      const goalCount = level.pattern === 'maze' ? 3 : level.pattern === 'corridor' ? 2 : 1;
      for (let i = 0; i < goalCount; i += 1) {
        for (let tries = 0; tries < 30; tries += 1) {
          const x = w * (0.18 + random() * 0.64);
          const y = h * (0.2 + random() * 0.3);
          if (farFrom(x, y, goals, 90)) {
            goals.push({ x, y, hit: false });
            break;
          }
        }
      }
      if (level.pattern === 'corridor') {
        for (const k of [0.33, 0.67]) walls.push({ x: w * k - 9, y: h * 0.4, w: 18, h: h * 0.3 });
      }
      if (level.pattern === 'maze') {
        for (let i = 0; i < 3; i += 1) walls.push({ x: w * (i % 2 === 0 ? 0.12 : 0.55) + i * 12, y: h * (0.34 + i * 0.12), w: w * 0.3, h: 14 });
      }
      for (let i = 0; i < wallCount; i += 1) {
        for (let tries = 0; tries < 30; tries += 1) {
          const vertical = random() < 0.5;
          const ww = vertical ? 16 : 70 + random() * 50;
          const wh = vertical ? 80 + random() * 60 : 14;
          const x = w * 0.08 + random() * (w * 0.84 - ww);
          const y = h * 0.25 + random() * (h * 0.45 - wh);
          const cx = x + ww / 2;
          const cy = y + wh / 2;
          if (farFrom(cx, cy, goals, 60 + ww / 2) && Math.hypot(cx - l.x, cy - l.y) > 110 && walls.every((o) => cx < o.x - 20 || cx > o.x + o.w + 20 || cy < o.y - 20 || cy > o.y + o.h + 20)) {
            walls.push({ x, y, w: ww, h: wh });
            break;
          }
        }
      }
      shots = goalCount + 2;
      // v1.2 step 3: drawn after the table, so a game without them lays the same table as before.
      if (moving) {
        for (const goal of goals) {
          const reach = w * (SLIDE_MIN + random() * (SLIDE_MAX - SLIDE_MIN));
          goal.home = clamp(goal.x, w * 0.12 + reach, w * 0.88 - reach);
          goal.reach = reach;
          goal.pace = 0.8 + random() * 0.7;
          goal.phase = random() * Math.PI * 2;
          goal.x = goalX(goal, t);
        }
      }
      if (windOn) {
        windBase = (random() < 0.5 ? -1 : 1) * (WIND_MIN + random() * (WIND_MAX - WIND_MIN));
        gust = random() * Math.PI * 2;
      }
    };

    const resetPuck = () => {
      const l = launch();
      puck = { x: l.x, y: l.y, vx: 0, vy: 0, spin: 0 };
      trail = [];
      bank = 0;
      phase = 'ready';
      aimTotal = 0;
      bot = { at: t + 0.25, angle: 0, release: 0 };
    };

    const enterLevel = (index: number) => {
      level = levelInfo(ctx, index);
      levelStart = t;
      levelEnd = t + level.seconds;
      random = levelRandom(level);
      layout();
      resetPuck();
      if (index > 0) levelToast = 1.2;
    };

    const beginAim = () => {
      if (phase !== 'ready' || ending !== 'none') return;
      phase = 'aiming';
      aimStart = t;
      aimTotal = 0;
    };
    const fire = (angle: number, meter: number) => {
      const s = launchSpeed(power, meter, size().h);
      puck.vx = s * Math.sin(angle);
      puck.vy = -s * Math.cos(angle);
      phase = 'flying';
      flightStart = t;
      shots -= 1;
      trail = [];
      goalsThisShot = 0;
      ctx.sound?.play('launch');
    };
    const release = () => {
      if (phase !== 'aiming') return;
      fire(angleFor(aimTotal, size().w), meterAt(t - aimStart));
    };

    /**
     * v1.2 step 3: the angle whose flight (gravity, the wind `push`, the table's drag; walls left out) comes down
     * through `to`, and how long it flies; null when none reaches that height.
     */
    const flyInHead = (speed: number, from: { x: number; y: number }, to: { x: number; y: number }, push: number): { angle: number; seconds: number; error: number } | null => {
      const dt = 1 / 60;
      const drag = Math.exp(-friction * table.frictionMul * 1.5 * dt);
      let best: { angle: number; seconds: number; error: number } | null = null;
      let bestError = Infinity;
      for (let deg = -75; deg <= 75; deg += 1) {
        const a = (deg * Math.PI) / 180;
        let x = from.x;
        let y = from.y;
        let vx = speed * Math.sin(a);
        let vy = -speed * Math.cos(a);
        let above = false;
        for (let k = 1; k < 600; k += 1) {
          vy += GRAVITY * dt;
          vx += push * dt;
          vx *= drag;
          vy *= drag;
          x += vx * dt;
          y += vy * dt;
          if (y < to.y) above = true;
          // Through the goal's height on the way down (a puck that never rises above it does not count).
          if (above && vy > 0 && y >= to.y) {
            const error = Math.abs(x - to.x);
            if (error < bestError) {
              bestError = error;
              best = { angle: a, seconds: k * dt, error };
            }
            break;
          }
        }
      }
      return best;
    };

    /** The demo player: picks a goal, solves the arc, aims visibly, releases on the meter. */
    const planShot = () => {
      const { w, h } = size();
      const l = launch();
      const target = goals.find((g) => !g.hit) ?? goals[0];
      let meter = 0.65 + random() * 0.35;
      let angle = target && !windActive && !moving ? solveAngle(launchSpeed(power, meter, h), l, { x: target.x, y: target.y + 6 }) : null;
      // v1.2 step 3: with wind or a moving goal the demo player flies the shot in its head (wind and drag
      // included), leads a moving goal to where it will be when the puck comes down, and presses harder
      // when its first power cannot get there.
      if (target && (windActive || moving)) {
        for (const power0 of [meter, 0.9, 1, 0.78]) {
          const speed = launchSpeed(power, power0, h);
          const release = (METER_PERIOD / 2) * power0;
          let aimX = target.x;
          let shot = flyInHead(speed, l, { x: aimX, y: target.y + 6 }, windNow());
          for (let i = 0; i < 4 && shot && moving && target.home !== undefined; i += 1) {
            const next = goalX(target, t + release + shot.seconds);
            if (Math.abs(next - aimX) < 3) break;
            aimX = next;
            shot = flyInHead(speed, l, { x: aimX, y: target.y + 6 }, windNow());
          }
          if (shot && shot.error < GOAL_W / 3) {
            angle = shot.angle;
            meter = power0;
            break;
          }
        }
      }
      if (angle === null) angle = clamp(target ? (target.x - l.x) / w : 0, -1, 1) * MAX_ANGLE * 0.5;
      const wobble = random() < 0.14 ? 10 : 3;
      angle = clamp(angle + ((random() - 0.5) * 2 * wobble * Math.PI) / 180, -MAX_ANGLE, MAX_ANGLE);
      bot = { at: t, angle, release: (METER_PERIOD / 2) * meter };
      beginAim();
    };

    const collideWalls = () => {
      const { w } = size();
      let hitWall = false;
      if (puck.x - PUCK_R < 0) {
        puck.x = PUCK_R;
        puck.vx = Math.abs(puck.vx) * table.restitution;
        hitWall = true;
      } else if (puck.x + PUCK_R > w) {
        puck.x = w - PUCK_R;
        puck.vx = -Math.abs(puck.vx) * table.restitution;
        hitWall = true;
      }
      if (puck.y - PUCK_R < 0) {
        puck.y = PUCK_R;
        puck.vy = Math.abs(puck.vy) * table.restitution;
        hitWall = true;
      }
      for (const wall of walls) {
        const cx = clamp(puck.x, wall.x, wall.x + wall.w);
        const cy = clamp(puck.y, wall.y, wall.y + wall.h);
        let dx = puck.x - cx;
        let dy = puck.y - cy;
        let d = Math.hypot(dx, dy);
        if (d >= PUCK_R) continue;
        if (d === 0) {
          // The centre is inside: leave by the nearest face.
          const toLeft = puck.x - wall.x;
          const toRight = wall.x + wall.w - puck.x;
          const toTop = puck.y - wall.y;
          const toBottom = wall.y + wall.h - puck.y;
          const min = Math.min(toLeft, toRight, toTop, toBottom);
          dx = min === toLeft ? -1 : min === toRight ? 1 : 0;
          dy = dx === 0 ? (min === toTop ? -1 : 1) : 0;
          d = 1;
        }
        const nx = dx / d;
        const ny = dy / d;
        puck.x = cx + nx * PUCK_R;
        puck.y = cy + ny * PUCK_R;
        const vn = puck.vx * nx + puck.vy * ny;
        if (vn < 0) {
          puck.vx -= (1 + table.restitution) * vn * nx;
          puck.vy -= (1 + table.restitution) * vn * ny;
          hitWall = true;
        }
      }
      if (hitWall && wallCooldown <= 0) {
        bank = Math.min(3, bank + 1);
        wallCooldown = 0.15;
        ctx.sound?.play('bounce');
      }
    };

    const flight = (dt: number) => {
      const floor = floorY();
      const drag = Math.exp(-friction * table.frictionMul * 1.5 * dt);
      puck.vy += GRAVITY * dt;
      if (tiltAssist) puck.vx += tilt * 350 * dt;
      if (windActive) puck.vx += windNow() * dt;
      puck.vx *= drag;
      puck.vy *= drag;
      puck.x += puck.vx * dt;
      puck.y += puck.vy * dt;
      puck.spin += (puck.vx * dt) / PUCK_R;
      wallCooldown = decay(wallCooldown, dt);
      collideWalls();
      let rolling = false;
      if (puck.y + PUCK_R >= floor) {
        puck.y = floor - PUCK_R;
        if (puck.vy > 0) {
          if (puck.vy > FLOOR_BOUNCE_SOUND_SPEED) ctx.sound?.play('bounce');
          puck.vy = -puck.vy * table.restitution;
          puck.vx *= clamp(1 - friction * table.frictionMul * 3, 0.5, 1);
          if (Math.abs(puck.vy) < 40) puck.vy = 0;
        }
        if (puck.vy === 0) {
          rolling = true;
          puck.vx *= Math.exp(-friction * table.frictionMul * 8 * dt);
        }
      }
      for (const goal of goals) {
        if (goal.hit || puck.vy <= 0) continue;
        // (v1.2 step 3: a moving goal's x is where it slid to this tick.)
        if (Math.abs(puck.x - goal.x) < GOAL_W / 2 && Math.abs(puck.y - goal.y) < 16) {
          goal.hit = true;
          goalsThisShot += 1;
          ctx.sound?.play('score');
          const points = 10 * (1 + bank);
          score += points;
          cheer = 0.9;
          cheerText = bank > 0 ? `${winText} bank x${bank + 1}` : winText;
          ctx.emit.score(score);
        }
      }
      trail.push({ x: puck.x, y: puck.y });
      if (trail.length > 8) trail.shift();
      const stopped = rolling && Math.abs(puck.vx) < 12;
      const timedOut = t - flightStart > 7;
      if (stopped || timedOut || (targetsLeft() === 0 && t - flightStart > 0.4)) {
        phase = 'settling';
        settle = 0.35;
      }
    };

    const afterShot = () => {
      if (goalsThisShot === 0) ctx.sound?.play('miss');
      if (targetsLeft() === 0) {
        const bonus = shots * 5;
        if (bonus > 0) {
          score += bonus;
          ctx.emit.score(score);
        }
        phase = 'clear';
        clearAt = t + 0.8;
        cheer = 0.8;
        cheerText = bonus > 0 ? `Cleared! +${bonus}` : 'Cleared!';
        return;
      }
      if (shots <= 0) {
        ending = 'lost-shots';
        return;
      }
      resetPuck();
    };

    const start = (mode: 'play' | 'preview') => {
      preview = mode === 'preview';
      t = 0;
      score = 0;
      ending = 'none';
      cheer = 0;
      levelToast = 0;
      tilt = 0;
      enterLevel(0);
    };

    /** v1.2 step 4: what a card does when it fires. */
    const applyCard = (card: RuleCard) => {
      if (card.effect === 'sky') {
        sky = card.to ?? '';
        cardText = sky === 'night' ? 'Night falls' : sky === 'dusk' ? 'Dusk' : 'Morning';
      } else if (card.effect === 'sounds') {
        ctx.sound?.style?.(card.to ?? '');
        return;
      } else if (card.effect === 'wind') {
        windActive = card.to !== 'calm';
        cardWind = card.to === 'left' ? -CARD_WIND : card.to === 'right' ? CARD_WIND : 0;
        cardText = card.to === 'calm' ? 'The wind drops' : 'Wind!';
      } else if (card.effect === 'boss') {
        // A tall wall beside the next goal, on the side nearer the middle, for the rest of the level.
        const { w, h } = size();
        const goal = goals.find((g) => !g.hit) ?? goals[0];
        if (!goal) return;
        const side = goal.x < w / 2 ? 1 : -1;
        const x = clamp(goal.x + side * 64 - 9, w * 0.04, w * 0.96 - 18);
        walls.push({ x, y: clamp(goal.y - 40, h * 0.12, h * 0.6), w: 18, h: h * 0.22 });
        bosses += 1;
        cardText = 'Boss wall!';
      } else return;
      cardToast = 1.1;
    };

    const draw = () => {
      const { w, h } = size();
      const u = scale(ctx);
      const floor = floorY();
      const l = launch();
      gradientRect(ctx, 0, 0, w, h, table.top, table.bottom);
      hits.clear();
      hits.add({ kind: 'part', id: 'table' }, 0, 0, w, h);
      rect(ctx, 0, floor, w, h - floor, table.floor);
      rect(ctx, 0, floor - 3, w, 3, 'rgba(244,241,234,0.35)');
      // Launch pad and the shot clock.
      rect(ctx, l.x - 30 * u, floor - 6, 60 * u, 6, shade(table.floor, 0.3), 3);
      rect(ctx, 0, h - 4 * u, w * (1 - progress()), 4 * u, INK);
      // v1.2 step 4: a sky card's tint over the table.
      if (hasCards && (sky === 'dusk' || sky === 'night')) rect(ctx, 0, 0, w, h, sky === 'night' ? 'rgba(8,12,40,0.42)' : 'rgba(255,120,60,0.16)');
      if (windActive) {
        // v1.2 step 3: wind streaks drift across the table and an arrow under the score says which way.
        const push = windNow();
        const dir = push < 0 ? -1 : 1;
        for (let i = 0; i < 9; i += 1) {
          const lane = h * (0.16 + i * 0.075);
          const x = ((((i * 97 + t * Math.abs(push) * 0.9) % (w + 80)) + (w + 80)) % (w + 80)) - 40;
          rect(ctx, dir > 0 ? x : w - x, lane, 26 * u, 2, 'rgba(244,241,234,0.22)', 1);
        }
        const ax = w / 2;
        const ay = 74 * u;
        const len = (18 + (Math.abs(push) / WIND_MAX) * 22) * u;
        rect(ctx, ax - len, ay - 2 * u, len * 2, 4 * u, 'rgba(244,241,234,0.85)', 2);
        ctx.g.fillStyle = 'rgba(244,241,234,0.85)';
        ctx.g.beginPath();
        ctx.g.moveTo(ax + dir * (len + 9 * u), ay);
        ctx.g.lineTo(ax + dir * len, ay - 7 * u);
        ctx.g.lineTo(ax + dir * len, ay + 7 * u);
        ctx.g.closePath();
        ctx.g.fill();
      }

      for (const wall of walls) {
        // A wall picture is stretched to the wall with its long axis along the wall's: a lying wall
        // gets the (upright) picture turned a quarter, not squashed flat.
        const img = images.wall;
        hits.add({ kind: 'slot', id: 'wall' }, wall.x, wall.y, wall.w, wall.h);
        if (img && img.width > 0 && img.height > 0) {
          if (wall.w > wall.h === img.width > img.height) ctx.g.drawImage(img, wall.x, wall.y, wall.w, wall.h);
          else {
            ctx.g.save();
            ctx.g.translate(wall.x + wall.w / 2, wall.y + wall.h / 2);
            ctx.g.rotate(Math.PI / 2);
            ctx.g.drawImage(img, -wall.h / 2, -wall.w / 2, wall.h, wall.w);
            ctx.g.restore();
          }
        } else {
          rect(ctx, wall.x, wall.y, wall.w, wall.h, table.wall, 4);
          rect(ctx, wall.x + 2, wall.y + 2, wall.w - 4, 3, shade(table.wall, 0.35), 1);
        }
      }
      for (const goal of goals) {
        ctx.g.save();
        ctx.g.globalAlpha = goal.hit ? 0.35 : 1;
        hits.add({ kind: 'slot', id: 'goal' }, goal.x - 32 * u, goal.y - 32 * u, 64 * u, 64 * u);
        sprite(ctx, images.goal, goal.x, goal.y, 64 * u, 64 * u, () => {
          rect(ctx, goal.x - GOAL_W / 2 - 6, goal.y - 36, 6, 42, '#f7c873', 2);
          rect(ctx, goal.x + GOAL_W / 2, goal.y - 36, 6, 42, '#f7c873', 2);
          ring(ctx, goal.x, goal.y, GOAL_W / 2, '#ff4fa3', 5);
          rect(ctx, goal.x - GOAL_W / 2, goal.y, GOAL_W, 22, 'rgba(244,241,234,0.25)', 6);
        });
        if (goal.hit) disc(ctx, goal.x, goal.y, 8 * u, '#b6f542');
        ctx.g.restore();
      }

      // Aim: a dotted arc at the current power and the meter beside the pad.
      if (phase === 'aiming') {
        const meter = meterAt(t - aimStart);
        const angle = angleFor(aimTotal, w);
        const s = launchSpeed(power, meter, h);
        let x = l.x;
        let y = l.y;
        let vx = s * Math.sin(angle);
        let vy = -s * Math.cos(angle);
        const push = windNow();
        for (let i = 0; i < 14; i += 1) {
          const step = 0.05;
          vy += GRAVITY * step;
          // v1.2 step 3: the arc bends with the wind.
          if (push !== 0) vx += push * step;
          x += vx * step;
          y += vy * step;
          disc(ctx, x, y, (4 - i * 0.2) * u, `rgba(244,241,234,${0.9 - i * 0.05})`);
        }
        const barH = 90 * u;
        rect(ctx, l.x + 60 * u, l.y - barH, 10 * u, barH, 'rgba(16,20,24,0.45)', 5);
        rect(ctx, l.x + 60 * u, l.y - barH * meter, 10 * u, barH * meter, meter > 0.85 ? '#b6f542' : '#ff4fa3', 5);
      }

      for (const [i, p] of trail.entries()) disc(ctx, p.x, p.y, PUCK_R * (0.3 + (0.5 * i) / trail.length), `rgba(244,241,234,${0.08 + (0.1 * i) / trail.length})`);
      hits.add({ kind: 'slot', id: 'puck' }, puck.x - PUCK_R, puck.y - PUCK_R, PUCK_R * 2, PUCK_R * 2);
      ctx.g.save();
      ctx.g.translate(puck.x, puck.y);
      ctx.g.rotate(puck.spin);
      sprite(ctx, images.puck, 0, 0, PUCK_R * 2, PUCK_R * 2, () => {
        disc(ctx, 0, 0, PUCK_R, '#ff4fa3');
        rect(ctx, -PUCK_R, -3, PUCK_R * 2, 6, shade('#ff4fa3', -0.4));
        disc(ctx, -4, -5, 3, 'rgba(255,255,255,0.7)');
      });
      ctx.g.restore();

      hud(ctx, { score, note: `${shots} shot${shots === 1 ? '' : 's'} · ${targetsLeft()} to go`, accent: '#b6f542' });
      if (cheer > 0) toast(ctx, cheerText, h * 0.6, 28 * u, '#b6f542', cheer * 1.5);
      if (levelToast > 0) toast(ctx, `Level ${level.index + 1}`, h * 0.3, 28 * u, INK, levelToast);
      if (hasCards && cardToast > 0 && ending === 'none') toast(ctx, cardText, h * 0.22, 26 * u, '#b6f542', cardToast);
      const card = titleCard(ctx, title, t, preview);
      if (card) hits.add({ kind: 'text', id: 'title' }, card.x, card.y, card.w, card.h);
      // The fix after v2.0 step 25: in the feed card (`hostResult`) the result sticker says how it ended.
      if (ending === 'lost-shots' && !ctx.hostResult) toast(ctx, 'Out of shots', h * 0.4, 30 * u, INK);
      if (ending === 'lost-time' && !ctx.hostResult) toast(ctx, 'Time!', h * 0.4, 30 * u, INK);
      if (ending === 'won' && !ctx.hostResult) toast(ctx, 'All cleared!', h * 0.4, 30 * u, '#b6f542');
      if (phase === 'ready' && !preview && t > 2.6) {
        const k = 0.5 + 0.5 * Math.sin(t * 4);
        rect(ctx, l.x - 70 * u + 40 * u * (k - 0.5), l.y - 46 * u, 60 * u, 3, `rgba(244,241,234,${0.4 + 0.4 * k})`, 2);
        toast(ctx, 'drag sideways, let go', l.y - 60 * u, 13 * u, 'rgba(244,241,234,0.85)');
      }
    };

    return {
      hitTest: (x, y) => (inCanvas(ctx, x, y) ? hits.at(x, y) : null),
      parts: () => hits.all(),
      start(mode) {
        // v1.2 step 4: the cards and what they changed start over with the run.
        if (hasCards) {
          cards.reset();
          windActive = windOn;
          cardWind = null;
          sky = '';
          bosses = 0;
          cardToast = 0;
        }
        start(mode);
      },
      tick(dt, elapsed) {
        t = elapsed;
        cheer = decay(cheer, dt);
        levelToast = decay(levelToast, dt);
        if (hasCards) cardToast = decay(cardToast, dt);
        // v1.2 step 3: moving goals slide on (a hit one stays put).
        if (moving) for (const goal of goals) goal.x = goalX(goal, t);
        if (ending === 'none') {
          if (preview) {
            if (phase === 'ready' && t >= bot.at) planShot();
            if (phase === 'aiming') {
              const tau = t - aimStart;
              aimTotal = dragFor(bot.angle, size().w) * clamp(tau / Math.max(0.2, bot.release), 0, 1);
              if (tau >= bot.release) fire(bot.angle, meterAt(bot.release));
            }
          }
          if (phase === 'flying') flight(dt);
          else if (phase === 'settling') {
            settle = decay(settle, dt);
            if (settle <= 0) afterShot();
          } else if (phase === 'clear' && t >= clearAt) {
            if (level.index + 1 >= ctx.game.levels.length) ending = 'won';
            else enterLevel(level.index + 1);
          }
          if (ending === 'none' && t >= levelEnd && targetsLeft() > 0) ending = 'lost-time';
          // v1.2 step 4: the rule cards.
          if (hasCards && ending === 'none') for (const card of cards.check({ time: t, score, coins: 0, level: level.index + 1 })) applyCard(card);
        }
        draw();
        if (ending !== 'none') ctx.emit.over(score, { won: ending === 'won' });
      },
      input(event: GameInput) {
        if (event.kind === 'hdrag') {
          if (event.phase === 'start') beginAim();
          if (phase === 'aiming') aimTotal = event.total;
          if (event.phase === 'end') release();
        } else if (event.kind === 'tilt') tilt = event.x;
      },
      inspect: () => {
        const l = launch();
        const target = goals.find((g) => !g.hit);
        return {
          score,
          shots,
          targetsLeft: targetsLeft(),
          level: level.index,
          pattern: level.pattern,
          phase,
          launchX: l.x,
          launchY: l.y,
          targetX: target?.x ?? -1,
          targetY: target?.y ?? -1,
          walls: walls.length,
          ending,
          // v1.2 step 3: the variants' state.
          moving,
          wind: windNow(),
          // v1.2 step 4: the cards' state.
          time: t,
          cardsFired: cards.fired,
          sky,
          bosses,
          puckX: puck.x,
          puckY: puck.y,
          puckVX: puck.vx,
        };
      },
    };
  },
};
