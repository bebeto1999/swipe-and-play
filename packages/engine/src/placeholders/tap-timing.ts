import type { Template, TemplateInstance } from '../template';
import { PALETTE, clear, disc, hud, label, levelSeconds } from './shared';

/** Placeholder for tap-timing: a ring closes on each beat; tap when it meets the target. */
export const tapTimingPlaceholder: Template = {
  id: 'tap-timing',
  create(ctx): TemplateInstance {
    const period = 60 / Math.max(1, ctx.num('bpm'));
    const window = ctx.num('hit-window') / 1000;
    const maxLives = Math.max(1, ctx.num('lives'));
    let preview = false;
    let score = 0;
    let lives = maxLives;
    let t = 0;
    let level = 0;
    let levelEnd = 0;
    let beatIndex = 0;
    let judged = -1;
    let flash = 0;
    let cheer = 0;

    const nextLevel = (first: boolean) => {
      level = first ? 0 : level + 1;
      if (!first && level >= ctx.game.levels.length) {
        ctx.emit.over(score);
        return;
      }
      levelEnd = t + levelSeconds(ctx, level);
    };

    const judge = () => {
      const nearest = Math.round(t / period);
      if (nearest === judged) return;
      judged = nearest;
      const off = Math.abs(t - nearest * period);
      if (off <= window / 2) {
        score += 1;
        cheer = 0.4;
        ctx.emit.score(score);
      } else {
        lives -= 1;
        flash = 0.3;
        if (lives <= 0) ctx.emit.over(score);
      }
    };

    return {
      start(mode) {
        preview = mode === 'preview';
        score = 0;
        lives = maxLives;
        t = 0;
        beatIndex = 0;
        judged = -1;
        nextLevel(true);
      },
      tick(dt, elapsed) {
        t = elapsed;
        flash = Math.max(0, flash - dt);
        cheer = Math.max(0, cheer - dt);
        const beat = Math.floor(t / period);
        if (beat !== beatIndex) {
          beatIndex = beat;
          if (preview && Math.random() < 0.85) judge();
        }
        if (t >= levelEnd) nextLevel(false);

        const { w, h } = clear(ctx, flash > 0 ? PALETTE.red : PALETTE.night);
        const mirror = ctx.bool('mirror') && level % 2 === 1;
        const cx = mirror ? w * 0.65 : w * 0.5;
        const cy = h * 0.55;
        const phase = (t % period) / period;
        disc(ctx, cx, cy, 44, PALETTE.pink);
        disc(ctx, cx, cy, 44 + (1 - phase) * 140, PALETTE.lime, true);
        hud(ctx, score, lives);
        label(ctx, ctx.text('title'), w / 2, h - 40, 18, PALETTE.ink);
        if (cheer > 0) label(ctx, ctx.text('cheer'), cx, cy - 90, 28, PALETTE.lime);
      },
      input(event) {
        if (event.kind === 'tap') judge();
      },
    };
  },
};
