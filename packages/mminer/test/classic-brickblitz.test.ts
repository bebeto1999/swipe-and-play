/**
 * Brick Blitz, headless: the Brick blitz script on the fake game. The 24 boards are well formed and
 * every breakable brick can be reached; a bot that slides the paddle under the next ball clears
 * boards and records stars; a player who never moves loses three balls and the game ends; silver
 * bricks take two hits, armoured three, gold never breaks; the capsules widen, split, slow, arm and
 * add a ball; quick runs of bricks pay a chain bonus.
 */
import { describe, expect, it } from 'vitest';
import { BALL_R, BOARDS, BRICK, BRICK_BLITZ_SOURCE, COLS, FIELD, KINDS, PADDLE, POWERS, ROWS, TUNE, brickBlitzProject } from '../src/examples/classic/brickblitz';
import { EXAMPLES } from '../src/examples';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

interface Ball { x: number; y: number; vx: number; vy: number }

function start(level = 1, seed = 7) {
  const f = fakeGame({ level, progress: '{}', score: 0 });
  const play = brickBlitzProject().scenes.find((s) => s.name === 'Play')!;
  for (const o of play.objects) if (!f.named.has(o.name)) { const a = new FakeActor(o.name, o.position); a.visible = o.visible; f.named.set(o.name, a); }
  const s = runScript(BRICK_BLITZ_SOURCE, 'Brick blitz', f, new FakeActor('Board'), { level, seed });
  s.start();
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  const moveTo = (x: number) => s.on('pointerMove', { x: 0, y: 0, world: [x, PADDLE.y, 0] });
  return { f, s, st: s.state, frame, moveTo };
}

/** Where a ball will cross the paddle line, bouncing off the side walls (bricks ignored). */
function landing(b: Ball): { x: number; t: number } {
  const line = PADDLE.y + PADDLE.h / 2 + BALL_R;
  const t = (b.y - line) / -b.vy;
  const lo = FIELD.left + BALL_R, w = FIELD.right - BALL_R - lo;
  let u = (b.x - lo + b.vx * t) % (2 * w);
  if (u < 0) u += 2 * w;
  return { x: lo + (u > w ? 2 * w - u : u), t };
}

/** Bot: slide under the ball that lands first, hitting it a little off centre (side varies per bounce). */
function botGame(level: number, seed: number, seconds: number) {
  const g = start(level, seed);
  let aim = 0.3, last: Ball | null = null, lastVy = 0;
  for (let i = 0; i < 60 * seconds && !g.st.over; i++) {
    const down = (g.st.balls as Ball[]).filter((b) => b.vy < 0);
    if (down.length) {
      const first = down.map((b) => ({ b, ...landing(b) })).sort((a, b) => a.t - b.t)[0];
      if (first.b !== last || lastVy >= 0) { aim = (g.st.rnd() * 2 - 1) * 0.55; last = first.b; }
      lastVy = first.b.vy;
      g.moveTo(first.x - aim * PADDLE.w / 2);
    } else lastVy = 1;
    if (g.st.serving) g.s.on('pointerUp', { x: 0, y: 0, world: [g.st.px, PADDLE.y, 0] });
    g.frame();
  }
  return g;
}

/** Every breakable brick touches open space through cells that are not gold. */
function reachable(map: string[]): boolean {
  const at = (r: number, c: number) => (r < 0 || c < 0 || c >= COLS ? '#' : r >= map.length ? '.' : map[r][c] ?? '.');
  const seen = new Set<string>();
  const queue: [number, number][] = [];
  for (let c = 0; c < COLS; c++) queue.push([map.length, c]);
  while (queue.length) {
    const [r, c] = queue.pop()!;
    const k = `${r},${c}`;
    if (seen.has(k) || r > map.length) continue;
    const ch = at(r, c);
    if (ch === '#' || ch === 'G') continue;
    seen.add(k);
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) queue.push([r + dr, c + dc]);
  }
  for (let r = 0; r < map.length; r++) for (let c = 0; c < COLS; c++) if (KINDS[map[r][c]]?.hits && !seen.has(`${r},${c}`)) return false;
  return true;
}

describe('Brick Blitz', () => {
  it('is in the gallery under Classic handheld with a level picker, 24 board tiles and a full brick grid', () => {
    const ex = EXAMPLES.find((e) => e.id === 'brickblitz')!;
    expect(ex.section).toBe('classic');
    const p = brickBlitzProject();
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Levels', 'Play']);
    const levels = p.scenes.find((s) => s.name === 'Levels')!;
    for (let i = 1; i <= BOARDS.length; i++) expect(levels.objects.some((o) => o.name === `Level ${i}`), `tile ${i}`).toBe(true);
    const play = p.scenes.find((s) => s.name === 'Play')!;
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) expect(play.objects.some((o) => o.name === `Brick ${r}-${c}`)).toBe(true);
    for (const n of ['Paddle', 'Held ball', 'Ball 6', 'Capsule 3', 'Laser 8', 'Score 4 a']) expect(play.objects.some((o) => o.name === n), n).toBe(true);
  });

  it('has 24 well-formed boards, each with breakable bricks that the ball can reach', () => {
    expect(BOARDS.length).toBeGreaterThanOrEqual(20);
    expect(new Set(BOARDS.map((b) => b.name)).size).toBe(BOARDS.length);
    for (const b of BOARDS) {
      expect(b.map.length, b.name).toBeLessThanOrEqual(ROWS);
      for (const line of b.map) { expect(line.length, b.name).toBe(COLS); for (const ch of line) expect(ch === '.' || ch in KINDS, `${b.name} '${ch}'`).toBe(true); }
      expect(b.map.join('').split('').filter((ch) => KINDS[ch]?.hits).length, b.name).toBeGreaterThan(10);
      expect(reachable(b.map), b.name).toBe(true);
    }
    // The bricks sit inside the field and above the paddle.
    expect(BRICK.top - (ROWS - 1) * BRICK.h - BRICK.h / 2).toBeGreaterThan(PADDLE.y + 4);
    expect(BRICK.top + BRICK.h / 2).toBeLessThanOrEqual(FIELD.top);
  });

  for (const [level, seed] of [[1, 3], [2, 5], [8, 4], [16, 2], [24, 9]] as const) {
    it(`a bot that slides under the ball clears board ${level} (${BOARDS[level - 1].name})`, () => {
      const g = botGame(level, seed, 900);
      expect(g.st.left).toBe(0);
      expect(g.f.vars.get('won')).toBe(true);
      expect(g.st.score).toBeGreaterThan(1000);
      const d = JSON.parse(String(g.f.vars.get('progress')));
      expect(d.s[level - 1]).toBeGreaterThanOrEqual(1);
      expect(g.f.vars.get('canNext')).toBe(level < BOARDS.length);
      for (let i = 0; i < 60 * 2; i++) g.frame();
      expect(g.f.screens.has('Results')).toBe(true);
    });
  }

  it('every board can be cleared by the bot', () => {
    const slow: string[] = [];
    for (let level = 1; level <= BOARDS.length; level++) {
      const g = botGame(level, 11 + level, 900);
      if (g.st.left !== 0) slow.push(`${level} ${BOARDS[level - 1].name}: ${g.st.left} left, lives ${g.st.lives}`);
    }
    expect(slow).toEqual([]);
  }, 120_000);

  it('a player who never moves loses three balls and the game ends', () => {
    const g = start(1, 5);
    for (let i = 0; i < 60 * 240 && !g.st.over; i++) g.frame();
    expect(g.st.over).toBe(true);
    expect(g.st.lives).toBe(0);
    expect(g.st.left).toBeGreaterThan(0);
    for (let i = 0; i < 60 * 2; i++) g.frame();
    expect(g.f.screens.has('Results')).toBe(true);
    expect(g.f.vars.get('resultTitle')).toBe('GAME OVER');
    expect(g.f.vars.get('won')).toBe(false);
    expect(String(g.f.vars.get('progress'))).toBe('{}');
  });

  it('silver takes two hits, armour three, gold never breaks; a run of bricks pays a chain bonus', () => {
    const silver = start(3, 1);   // row 0 is silver
    silver.st.rnd = () => 0.99;   // no capsules
    silver.st.core.hitBrick(0, 0);
    expect(silver.st.grid[0][0]).not.toBeNull();
    expect(silver.st.score).toBe(0);
    silver.st.core.hitBrick(0, 0);
    expect(silver.st.grid[0][0]).toBeNull();
    expect(silver.st.score).toBe(KINDS.S.points);

    const armour = start(8, 1);   // row 1, col 1 is armoured
    armour.st.rnd = () => 0.99;
    armour.st.core.hitBrick(1, 1); armour.st.core.hitBrick(1, 1);
    expect(armour.st.grid[1][1]).not.toBeNull();
    armour.st.core.hitBrick(1, 1);
    expect(armour.st.grid[1][1]).toBeNull();

    const gold = start(6, 1);     // column 0 is gold
    const left = gold.st.left;
    for (let i = 0; i < 10; i++) gold.st.core.hitBrick(0, 0);
    expect(gold.st.grid[0][0]).not.toBeNull();
    expect(gold.st.left).toBe(left);
    expect(gold.st.score).toBe(0);

    const chain = start(1, 1);
    chain.st.rnd = () => 0.99;
    chain.st.chain = 0;
    for (let c = 0; c < 4; c++) chain.st.core.hitBrick(1, c);   // four red bricks in one run
    expect(chain.st.score).toBe(4 * KINDS['1'].points + (1 + 2 + 3) * TUNE.chain);
  });

  it('capsules: wide paddle, multi-ball, slow ball, lasers that break bricks, and an extra ball', () => {
    const g = start(1, 2);
    g.st.rnd = () => 0.99;
    g.st.core.serve();
    expect(g.st.balls.length).toBe(1);
    g.st.core.take('W');
    expect(g.st.wide).toBe(POWERS.W.secs);
    g.frame();
    expect(g.f.named.get('Paddle')!.scale[0]).toBeCloseTo(PADDLE.wide);
    g.st.core.take('M');
    expect(g.st.balls.length).toBe(3);
    const fast = Math.hypot(g.st.balls[0].vx, g.st.balls[0].vy);
    g.st.core.take('S');
    expect(Math.hypot(g.st.balls[0].vx, g.st.balls[0].vy)).toBeLessThan(fast * 0.8);
    const lives = g.st.lives;
    g.st.core.take('E');
    expect(g.st.lives).toBe(lives + 1);
    const left = g.st.left;
    g.st.core.take('L');
    for (let i = 0; i < 60 && g.st.left === left; i++) g.frame();
    expect(g.st.left).toBeLessThan(left);
    expect(g.st.lasers.length + g.st.laserPool.filter((s: { used: boolean }) => !s.used).length).toBe(TUNE.lasers);
  });

  it('a capsule drops from a broken brick and the paddle catches it', () => {
    const g = start(1, 2);
    g.st.rnd = () => 0.01;   // always drop; first kind
    g.st.core.hitBrick(5, 6);
    expect(g.st.caps.length).toBe(1);
    g.moveTo(g.st.caps[0].x);
    for (let i = 0; i < 60 * 6 && g.st.caps.length; i++) g.frame();
    expect(g.st.caps.length).toBe(0);
    expect(g.st.wide).toBeGreaterThan(0);
  });
});

describe('Brick Blitz in a game feed', () => {
  const clearBoard = (g: ReturnType<typeof start>) => {
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) while (g.st.grid[r][c] && KINDS[g.st.grid[r][c].ch].hits > 0) g.st.core.hitBrick(r, c);
  };

  it('the preview card plays itself: it launches, keeps the ball up and breaks bricks with no touches, and touches are ignored', () => {
    const g = start(1, 11);
    g.f.feed.mode = 'preview';
    const bricks = g.st.left;
    for (let i = 0; i < 60 * 40 && !g.st.over; i++) {
      g.frame();
      if (i % 50 === 0) {
        const tx = g.st.tx;
        g.s.on('pointerDown', { x: 0, y: 0, world: [-3.5, PADDLE.y, 0] });
        g.s.on('pointerMove', { x: 0, y: 0, world: [3.5, PADDLE.y, 0] });
        expect(g.st.tx).toBe(tx);
      }
    }
    expect(g.st.lost).toBe(0);
    expect(bricks - g.st.left).toBeGreaterThan(12);
    expect(g.st.score).toBeGreaterThan(300);
  });

  it('a release the feed took (a vertical swipe to the next game) launches nothing', () => {
    const g = start(1, 12);
    g.f.feed.mode = 'play';
    for (let i = 0; i < 30; i++) g.frame();
    g.s.on('pointerDown', { x: 0, y: 0, world: [0, PADDLE.y, 0] });
    g.s.on('pointerUp', { x: 0, y: 0, world: [0, PADDLE.y, 0], cancelled: true });
    expect(g.st.serving).toBe(true);
    expect(g.st.balls.length).toBe(0);
    g.s.on('pointerDown', { x: 0, y: 0, world: [0, PADDLE.y, 0] });
    g.s.on('pointerUp', { x: 0, y: 0, world: [0, PADDLE.y, 0] });
    expect(g.st.balls.length).toBe(1);
  });

  it('a feed run is the first two boards: board 1 goes on to the next, board 2 ends the run; the plain game goes on', () => {
    for (const [level, mode, next] of [[1, 'play', true], [2, 'play', false], [2, null, true]] as const) {
      const g = start(level, 13);
      g.f.feed.mode = mode;
      for (let i = 0; i < 30; i++) g.frame();
      clearBoard(g);
      expect(g.st.over).toBe(true);
      for (let i = 0; i < 90; i++) g.frame();
      expect(g.f.vars.get('won')).toBe(true);
      expect(g.f.vars.get('canNext')).toBe(next);
      expect(g.f.screens.has('Results')).toBe(true);
    }
  });

  it('the gallery example carries its feed setup: board 1 at once, its own demo, boards chain with their points added up', () => {
    const p = EXAMPLES.find((e) => e.id === 'brickblitz')!.make();
    expect(p.settings.feed).toMatchObject({
      play: { scene: 'Play', set: { level: 1 } }, preview: { scene: 'Play', set: { level: 1 }, autoplay: 'none' },
      results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true }, score: 'score', length: 'medium',
    });
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
