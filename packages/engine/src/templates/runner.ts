import type { GameInput, Template, TemplateContext, TemplateInstance } from '../template';
import {
  INK,
  NIGHT,
  clamp,
  clear,
  decay,
  disc,
  gradientRect,
  hud,
  levelInfo,
  levelRandom,
  loadSlots,
  rect,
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
 */
const RUNNER_X = 0.22;
/** After a continue, the runner passes through crates this long (it blinks meanwhile). */
export const SHIELD_SECONDS = 1.5;
/** How long the "Extra life" toast stays after a continue. */
const REVIVE_TOAST_SECONDS = 1.2;
const GROUND_Y = 0.74;
const JUMP_HEIGHT = 105;
const RUNNER_W = 28;
const RUNNER_H = 40;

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
}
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
    const gravity = clamp(ctx.num('gravity') || 1, 0.3, 3) * 1500;
    const coinsOn = ctx.bool('coins');
    const theme = THEMES[ctx.choice('theme')] ?? DAY;
    /** Seconds a tap jump stays in the air; holes and the demo player's timing scale with it. */
    const jumpAir = 2 * Math.sqrt((2 * JUMP_HEIGHT) / gravity);
    const images = loadSlots(ctx, ['runner', 'obstacle', 'coin', 'ground']);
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

    const size = () => ctx.size();
    const baseY = () => size().h * GROUND_Y;
    const progress = () => (level.seconds > 0 ? clamp((t - levelStart) / level.seconds, 0, 1) : 0);
    const speed = () => speedParam * 62 * level.speed * (1 + 0.25 * progress());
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
    const addObstacles = (count: number, tall: boolean) => {
      const w = 30;
      const h = tall ? 50 : 34;
      const x0 = genX + 20;
      const base = baseY() - (heightAt(genX - 1) ?? 0);
      for (let i = 0; i < count; i += 1) obstacles.push({ x: x0 + i * (w + 2), w, h, base });
      hazards.push({ x: x0 - w / 2, hold: tall || count > 1, lead: jumpAir * (0.4 + random() * 0.1), skip: random() < 0.04 });
      return x0 + count * (w + 2);
    };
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

    const addPiece = () => {
      const v = speed();
      const run = v * (0.85 + random() * 0.75);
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
        const hole = v * jumpAir * (0.3 + random() * 0.25);
        holes.push({ x0: genX, x1: genX + hole });
        hazards.push({ x: genX, hold: hole > v * jumpAir * 0.42, lead: jumpAir * (0.28 + random() * 0.08), skip: random() < 0.04 });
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
        ctx.sound?.play('jump');
      } else buffered = 0.12;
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
      enterLevel(0);
      genX = 0;
      // A clear start: the runner is on screen and the first hazard is nearly two seconds away.
      addSegment(size().w * RUNNER_X + speed() * 1.8, 0);
      buildAhead();
    };

    const bot = () => {
      if (!grounded) return;
      const wx = runnerX();
      const next = hazards.find((z) => z.x > wx - 10);
      if (!next || next.skip) return;
      if (next.x - wx < speed() * next.lead) {
        jump();
        if (next.hold) botHold = 0.45;
      }
    };

    const physics = (dt: number) => {
      const v = speed();
      dist += v * dt;
      legPhase += (v * dt) / 18;
      const wx = runnerX();
      const gy = groundY(wx);
      if (preview) {
        botHold = decay(botHold, dt);
        holding = botHold > 0;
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
      const top = py - RUNNER_H + 6;
      // Step 34: just after a continue the runner passes through crates (it blinks).
      if (shield <= 0) for (const o of obstacles) {
        if (o.x + o.w < left || o.x > right) continue;
        if (py > o.base - o.h + 4 && top < o.base) {
          ending = 'crash';
          ctx.sound?.play('crash');
          return;
        }
      }
      let coinTaken = false;
      for (const c of coins) {
        if (c.taken) continue;
        if (Math.abs(c.x - wx) < 24 && Math.abs(c.y - (py - RUNNER_H / 2)) < 34) {
          c.taken = true;
          coinPoints += 5;
          coinTaken = true;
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
        else path.push([x, gy]);
      }
      flush();
    };

    const draw = () => {
      const { w, h } = clear(ctx, theme.sky);
      const u = scale(ctx);
      const base = baseY();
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
        ctx.g.save();
        ctx.g.translate(sx, c.y);
        ctx.g.scale(Math.max(0.15, spin), 1);
        sprite(ctx, images.coin, 0, 0, 24, 24, () => {
          disc(ctx, 0, 0, 11, '#f7c873');
          disc(ctx, 0, 0, 6, '#e0a640');
        });
        ctx.g.restore();
      }

      // The runner.
      const rx = w * RUNNER_X;
      const squash = grounded ? 1 : 0.92;
      const cy = py - RUNNER_H / 2;
      // Step 34: the shield after a continue blinks the runner.
      ctx.g.save();
      if (shield > 0 && Math.floor(shield * 8) % 2 === 1) ctx.g.globalAlpha = 0.4;
      sprite(ctx, images.runner, rx, cy, 46, 46 * squash, () => {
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
        toast(ctx, gameOverText, h * 0.38, 34 * u, INK);
      }
      if (ending === 'won') toast(ctx, 'Finish!', h * 0.38, 34 * u, '#b6f542');
      hud(ctx, { score, note: level.index > 0 ? `level ${level.index + 1}` : '', accent: '#f7c873' });
      if (levelToast > 0) toast(ctx, `Level ${level.index + 1}`, h * 0.3, 28 * u, INK, levelToast);
      if (reviveToast > 0 && ending === 'none') toast(ctx, 'Extra life', h * 0.38, 30 * u, '#b6f542', reviveToast);
      titleCard(ctx, title, t, preview);
      rect(ctx, 0, h - 4 * u, w * progress(), 4 * u, '#f7c873');
    };

    return {
      start,
      tick(dt, elapsed) {
        t = elapsed;
        levelToast = decay(levelToast, dt);
        shield = decay(shield, dt);
        reviveToast = decay(reviveToast, dt);
        if (ending === 'none') {
          buildAhead();
          physics(dt);
          if (ending === 'none' && t >= levelEnd) {
            if (level.index + 1 >= ctx.game.levels.length) ending = 'won';
            else enterLevel(level.index + 1);
          }
        }
        draw();
        if (ending !== 'none') ctx.emit.over(score);
      },
      input(event: GameInput) {
        if (event.kind === 'tap') jump();
        else if (event.kind === 'hold') {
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
