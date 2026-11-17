import type { Template, TemplateInstance } from '../template';
import { PALETTE, box, clear, disc, hud, label, levelSeconds } from './shared';

/** Placeholder for flick: drag sideways to aim, let go to shoot the puck at the goal; tilt steers. */
export const flickPlaceholder: Template = {
  id: 'flick',
  create(ctx): TemplateInstance {
    const friction = Math.min(0.99, Math.max(0, ctx.num('friction')));
    const power = Math.max(0.5, ctx.num('power'));
    const wallCount = Math.max(0, Math.round(ctx.num('walls')));
    const tiltAssist = ctx.bool('tilt-assist');
    const table = ctx.choice('table');
    const felt = table === 'ice' ? '#cfeaff' : table === 'sand' ? '#e8c98a' : '#2d7a4a';
    let preview = false;
    let score = 0;
    let t = 0;
    let level = 0;
    let levelEnd = 0;
    let puck = { x: 0, y: 0, vx: 0, vy: 0, moving: false };
    let goalX = 0;
    let tilt = 0;
    let aim = 0;
    let walls: Array<{ x: number; y: number }> = [];
    let win = 0;

    const reset = () => {
      const { w, h } = ctx.size();
      puck = { x: w / 2, y: h * 0.82, vx: 0, vy: 0, moving: false };
      goalX = w * (0.2 + Math.random() * 0.6);
      walls = Array.from({ length: wallCount }, (_, i) => ({ x: w * ((i + 1) / (wallCount + 1)), y: h * (0.35 + 0.1 * (i % 3)) }));
    };
    const shoot = (sideways: number) => {
      if (puck.moving) return;
      puck.vx = sideways * power * 2.2;
      puck.vy = -power * 260;
      puck.moving = true;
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
        t = 0;
        aim = 0;
        tilt = 0;
        reset();
        nextLevel(true);
      },
      tick(dt, elapsed) {
        t = elapsed;
        win = Math.max(0, win - dt);
        const { w, h } = clear(ctx, felt);
        if (preview && !puck.moving && Math.random() < 0.02) shoot((goalX - puck.x) / 2 + (Math.random() - 0.5) * 80);
        if (puck.moving) {
          if (tiltAssist) puck.vx += tilt * 400 * dt;
          const keep = Math.pow(1 - friction, dt * 60);
          puck.vx *= keep;
          puck.vy *= keep;
          puck.x += puck.vx * dt;
          puck.y += puck.vy * dt;
          if (puck.x < 20 || puck.x > w - 20) puck.vx = -puck.vx;
          for (const wall of walls) {
            if (Math.abs(puck.x - wall.x) < 28 && Math.abs(puck.y - wall.y) < 40) puck.vx = -puck.vx * 0.8;
          }
          const inGoal = puck.y < h * 0.14 && Math.abs(puck.x - goalX) < 50;
          if (inGoal) {
            score += 1;
            win = 0.6;
            ctx.emit.score(score);
            reset();
          } else if (puck.y < -30 || Math.hypot(puck.vx, puck.vy) < 8) {
            reset();
          }
        }
        if (t >= levelEnd) nextLevel(false);

        box(ctx, goalX - 50, h * 0.08, 100, 14, PALETTE.lime);
        for (const wall of walls) box(ctx, wall.x - 8, wall.y - 40, 16, 80, PALETTE.night);
        if (!puck.moving && aim !== 0) {
          ctx.g.strokeStyle = PALETTE.ink;
          ctx.g.lineWidth = 2;
          ctx.g.beginPath();
          ctx.g.moveTo(puck.x, puck.y);
          ctx.g.lineTo(puck.x + aim * 0.6, puck.y - 120);
          ctx.g.stroke();
        }
        disc(ctx, puck.x, puck.y, 20, PALETTE.pink);
        hud(ctx, score);
        label(ctx, ctx.text('title'), w / 2, h - 40, 18);
        if (win > 0) label(ctx, ctx.text('win'), w / 2, h * 0.3, 32, PALETTE.ink);
      },
      input(event) {
        if (event.kind === 'hdrag') {
          aim = event.total;
          if (event.phase === 'end') {
            shoot(event.total);
            aim = 0;
          }
        } else if (event.kind === 'tilt') {
          tilt = event.x;
        }
      },
    };
  },
};
