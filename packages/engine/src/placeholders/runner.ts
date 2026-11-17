import type { Template, TemplateInstance } from '../template';
import { PALETTE, box, clear, disc, hud, label, levelSeconds } from './shared';

/** Placeholder for runner: a block runs, obstacles scroll in, tap jumps, hold floats. */
export const runnerPlaceholder: Template = {
  id: 'runner',
  create(ctx): TemplateInstance {
    const speed = Math.max(1, ctx.num('speed')) * 60;
    const gravity = Math.max(0.1, ctx.num('gravity')) * 1800;
    const coins = ctx.bool('coins');
    const theme = ctx.choice('theme');
    const sky = theme === 'night' ? PALETTE.night : theme === 'dusk' ? '#3a2850' : PALETTE.sky;
    let preview = false;
    let score = 0;
    let distance = 0;
    let y = 0;
    let vy = 0;
    let holding = false;
    let spawnIn = 0;
    let level = 0;
    let levelEnd = 0;
    let t = 0;
    let obstacles: Array<{ x: number; coin: boolean }> = [];

    const groundY = () => ctx.size().h * 0.72;
    const jump = () => {
      if (y <= 0) vy = -Math.sqrt(2 * gravity * 150);
    };
    const nextLevel = (first: boolean) => {
      level = first ? 0 : level + 1;
      if (!first && level >= ctx.game.levels.length) {
        ctx.emit.over(score);
        return;
      }
      levelEnd = t + levelSeconds(ctx, level);
    };

    return {
      start(mode) {
        preview = mode === 'preview';
        score = 0;
        distance = 0;
        y = 0;
        vy = 0;
        holding = false;
        spawnIn = 1;
        obstacles = [];
        t = 0;
        nextLevel(true);
      },
      tick(dt, elapsed) {
        t = elapsed;
        const { w, h } = clear(ctx, sky);
        const gy = groundY();
        const px = w * 0.2;
        distance += speed * dt;
        spawnIn -= dt;
        if (spawnIn <= 0) {
          obstacles.push({ x: w + 40, coin: coins && Math.random() < 0.35 });
          spawnIn = 0.9 + Math.random() * 0.8;
        }
        const g = holding && vy < 0 ? gravity * 0.45 : gravity;
        vy += g * dt;
        y = Math.max(0, y - vy * dt);
        if (y === 0 && vy > 0) vy = 0;
        if (preview) {
          const near = obstacles.find((o) => !o.coin && o.x > px && o.x - px < speed * 0.45);
          if (near) jump();
        }
        for (const o of obstacles) o.x -= speed * dt;
        obstacles = obstacles.filter((o) => o.x > -60);
        for (const o of obstacles) {
          const hit = Math.abs(o.x - px) < 34;
          if (o.coin) {
            if (hit && y > 40) {
              o.x = -100;
              score += 5;
              ctx.emit.score(score);
            }
          } else if (hit && y < 36) {
            ctx.emit.over(score);
            return;
          }
        }
        const run = Math.floor(distance / 60);
        if (run !== score && obstacles.every((o) => o.coin || Math.abs(o.x - px) >= 34)) {
          score = Math.max(score, run);
          ctx.emit.score(score);
        }
        if (t >= levelEnd) nextLevel(false);

        box(ctx, 0, gy, w, h - gy, theme === 'night' ? '#1e2a1a' : '#3c9a3c');
        box(ctx, px - 20, gy - 40 - y, 40, 40, PALETTE.sand);
        for (const o of obstacles) {
          if (o.coin) disc(ctx, o.x, gy - 90, 14, PALETTE.lime);
          else box(ctx, o.x - 16, gy - 32, 32, 32, PALETTE.pink);
        }
        hud(ctx, score);
        label(ctx, ctx.text('title'), w / 2, h - 40, 18);
      },
      input(event) {
        if (event.kind === 'tap') jump();
        if (event.kind === 'hold') {
          holding = event.phase === 'start';
          if (holding) jump();
        }
      },
    };
  },
};
