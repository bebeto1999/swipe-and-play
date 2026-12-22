/**
 * Snake Arena: the Snake arena script, run headless. A bot that only uses fingers (one held where it
 * wants to go, a second one to boost, choosing with the same steering brain the rivals use) reaches
 * the target length on the first rounds; a player who never touches the screen never does; orbs
 * grow you, boosting burns length into orbs, a head on a body or the rim is out and bursts into orbs,
 * the clock ends the round; the rounds are well formed.
 */
import { describe, expect, it } from 'vitest';
import { SNAKE, SNAKE_LOOKS, SNAKE_ROUNDS, SNAKE_SOURCE, snakeArenaProject } from '../src/examples/arcade/snakearena';
import { EXAMPLES } from '../src/examples';
import { compileScript } from '../src/runtime/scripts';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

type St = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const W = 390, H = 844;

function start(level: number, vars: Record<string, number | string | boolean> = {}, feedMode: 'play' | 'preview' | null = null) {
  const f = fakeGame({ level, progress: '{}', ...vars });
  f.feed.mode = feedMode;
  for (const n of ['Boost pad', 'Boost pad icon']) f.named.set(n, new FakeActor(n));
  const s = runScript(SNAKE_SOURCE, 'Snake arena', f, new FakeActor('Arena'), { level: 0 });
  s.start();
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  /** A finger held where the snake should go (from the middle of the screen), a second one on the pad to boost. */
  let down = false, boosting = false;
  const steer = (a: number) => {
    const p = { x: W / 2 + Math.cos(a) * 120, y: H / 2 - Math.sin(a) * 120, finger: 0, fingers: boosting ? 2 : 1 };
    s.on(down ? 'fingerMove' : 'fingerDown', p);
    down = true;
  };
  const boost = (on: boolean) => {
    if (on === boosting) return;
    boosting = on;
    s.on(on ? 'fingerDown' : 'fingerUp', { x: W - 40, y: H - 60, finger: 1, fingers: on ? 2 : 1 });
  };
  return { f, s, st: s.state as St, frame, steer, boost };
}

function botPlay(level: number) {
  const g = start(level);
  g.frame();
  for (let i = 0; i < 60 * (SNAKE_ROUNDS[level - 1].time + 2) && !g.st.over; i++) {
    if (i % 3 === 0) {
      const d = g.st.core.steer(g.st.me, 1);
      g.steer(d.ang);
      g.boost(d.boost);
    }
    g.frame();
  }
  return g;
}

describe('Snake Arena rounds', () => {
  it('has eight rounds with more, bigger and cleverer rivals and longer targets', () => {
    expect(SNAKE_ROUNDS.length).toBe(8);
    for (let i = 1; i < SNAKE_ROUNDS.length; i++) {
      const a = SNAKE_ROUNDS[i - 1], b = SNAKE_ROUNDS[i];
      expect(b.target).toBeGreaterThan(a.target);
      expect(b.bots).toBeGreaterThanOrEqual(a.bots);
      expect(b.skill).toBeGreaterThan(a.skill);
      expect(b.mass[1]).toBeGreaterThan(a.mass[1]);
      expect(b.bots).toBeLessThan(SNAKE_LOOKS.length);
    }
    for (const r of SNAKE_ROUNDS) expect(r.par).toBeLessThan(r.time);
  });

  it('starts everyone inside the arena with orbs about and nobody touching', () => {
    for (let level = 1; level <= SNAKE_ROUNDS.length; level++) {
      const g = start(level);
      const snakes: St[] = g.st.snakes;
      expect(snakes.length).toBe(SNAKE_ROUNDS[level - 1].bots + 1);
      for (const s of snakes) {
        expect(s.alive).toBe(true);
        expect(Math.hypot(s.x, s.y)).toBeLessThan(SNAKE.arenaR - 3);
      }
      for (const a of snakes) for (const b of snakes) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(3);
      expect(g.st.orbs.filter((o: St) => o.on).length).toBe(SNAKE.orbs);
      g.frame();
      expect(g.st.over).toBe(false);
    }
  });
});

describe('Snake arena script, headless', () => {
  for (const level of [1, 2, 3, 4]) {
    it(`a bot that only uses its fingers grows to the target in round ${level}`, () => {
      const g = botPlay(level);
      expect(g.st.over).toBe(true);
      expect(g.st.won, `round ${level}: ${g.st.how} ${g.st.by ?? ''} at length ${Math.floor(g.st.me.mass)}, ${g.st.t.toFixed(0)} s`).toBe(true);
      expect(g.st.me.mass).toBeGreaterThanOrEqual(SNAKE_ROUNDS[level - 1].target);
      const progress = JSON.parse(String(g.f.vars.get('progress')));
      expect(progress.s[level - 1]).toBeGreaterThanOrEqual(1);
      expect(g.f.vars.get('canNext')).toBe(true);
      g.f.advance(2);
      expect(g.f.screens.has('Results')).toBe(true);
    }, 30000);
  }

  it('a player who never touches the screen never reaches the target', () => {
    for (const level of [1, 4, 8]) {
      const g = start(level);
      for (let i = 0; i < 60 * 130 && !g.st.over; i++) g.frame();
      expect(g.st.over).toBe(true);
      expect(g.st.won).toBe(false);
    }
  });

  it('turns towards the finger and eats the orbs it meets', () => {
    const g = start(1);
    g.frame();
    const me = g.st.me;
    g.steer(0);
    for (let i = 0; i < 40; i++) g.frame();
    expect(Math.abs(me.ang)).toBeLessThan(0.05);
    // An orb right ahead.
    const o = g.st.orbs.find((x: St) => x.on);
    o.x = me.x + 1.2; o.y = me.y; o.v = 3;
    const mass = me.mass, on = g.st.orbs.filter((x: St) => x.on).length;
    for (let i = 0; i < 30; i++) g.frame();
    expect(me.mass).toBeGreaterThanOrEqual(mass + 3);
    expect(g.st.orbs.filter((x: St) => x.on).length).toBe(on);       // food comes back elsewhere
    expect(g.f.texts).toContain('+3');
  });

  it('boosting is faster, burns length into orbs, and stops when too short', () => {
    const g = start(1);
    g.frame();
    const me = g.st.me;
    me.mass = 30;
    for (const o of g.st.orbs) { o.on = false; }           // nothing to eat on the way
    g.steer(Math.PI / 2);
    const y0 = me.y;
    for (let i = 0; i < 30; i++) g.frame();
    const normal = me.y - y0;
    g.boost(true);
    const y1 = me.y, m1 = me.mass, drops = g.st.orbs.filter((x: St) => x.on && x.drop).length;
    for (let i = 0; i < 30; i++) g.frame();
    expect(me.y - y1).toBeGreaterThan(normal * 1.6);
    expect(me.mass).toBeLessThan(m1 - 2);
    expect(g.st.orbs.filter((x: St) => x.on && x.drop).length).toBeGreaterThan(drops);
    expect(g.f.vars.get('boosting')).toBe(true);
    me.mass = SNAKE.minBoost - 1;
    const y2 = me.y;
    for (let i = 0; i < 30; i++) g.frame();
    expect(me.y - y2).toBeLessThan(normal * 1.1);
    expect(me.mass).toBe(SNAKE.minBoost - 1);
  });

  it('a head on another snake\'s body is out: it bursts into orbs, and you get the credit', () => {
    const g = start(1);
    g.frame();
    const me = g.st.me, rival = g.st.snakes[1];
    me.mass = 40;
    // Lay your body in a line across the rival's way and point the rival at it.
    me.x = 0; me.y = 0; me.ang = me.want = 0;
    me.pts = Array.from({ length: 40 }, (_, i) => [-(i + 1) * me.r * 0.75, 0]);
    rival.x = -6; rival.y = 2; rival.ang = rival.want = -Math.PI / 2; rival.think = 99;
    rival.pts = Array.from({ length: 20 }, (_, i) => [-6, 2 + (i + 1) * 0.3]);
    g.steer(0);
    const before = g.st.orbs.filter((x: St) => x.on && x.drop).length;
    for (let i = 0; i < 60 && rival.alive; i++) g.frame();
    expect(rival.alive).toBe(false);
    expect(me.alive).toBe(true);
    expect(g.st.kills).toBe(1);
    expect(g.f.texts.some((t: string) => t.includes('out!'))).toBe(true);
    expect(g.st.orbs.filter((x: St) => x.on && x.drop).length).toBeGreaterThan(before + 5);
    // It comes back a few seconds later (sooner here).
    expect(rival.respawn).toBeGreaterThan(2);
    rival.respawn = 0.3;
    g.steer(Math.PI);                                     // (and you turn back before the rim)
    for (let i = 0; i < 60 && !rival.alive; i++) g.frame();
    expect(rival.alive).toBe(true);
  });

  it('your head on a rival\'s body ends the round', () => {
    const g = start(1);
    g.frame();
    const me = g.st.me, rival = g.st.snakes[1];
    rival.x = 3; rival.y = 3; rival.ang = rival.want = Math.PI; rival.think = 99; rival.mass = 40;
    rival.pts = Array.from({ length: 40 }, (_, i) => [3 + (i + 1) * 0.3, 3]);
    rival.x = -3;
    rival.pts = Array.from({ length: 40 }, (_, i) => [-3 + (i + 1) * 0.3, 3]);
    me.x = 0; me.y = 0; me.ang = me.want = Math.PI / 2;
    g.steer(Math.PI / 2);
    for (let i = 0; i < 90 && !g.st.over; i++) g.frame();
    expect(g.st.over).toBe(true);
    expect(g.st.won).toBe(false);
    expect(g.f.vars.get('resultTitle')).toBe(`Bumped into ${rival.name}!`);
    g.f.advance(2);
    expect(g.f.screens.has('Results')).toBe(true);
  });

  it('the rim is deadly, and the clock ends the round', () => {
    const g = start(1);
    g.frame();
    g.st.me.x = 0; g.st.me.y = SNAKE.arenaR - 1.5;
    g.steer(Math.PI / 2);
    for (let i = 0; i < 60 && !g.st.over; i++) g.frame();
    expect(g.st.how).toBe('rim');
    expect(g.f.vars.get('resultTitle')).toBe('Hit the rim!');
    const h = start(1);
    h.frame();
    h.st.t = SNAKE_ROUNDS[0].time - 0.05;
    for (let i = 0; i < 10 && !h.st.over; i++) h.frame();
    expect(h.st.how).toBe('time');
    expect(h.f.vars.get('resultTitle')).toBe('Time\'s up!');
  });

  it('keeps the leaderboard and the length bar', () => {
    const g = start(2);
    g.frame();
    g.st.me.mass = 50;                                    // longer than any rival, short of the target
    for (let i = 0; i < 30; i++) g.frame();
    const lb = [1, 2, 3, 4, 5].map((k) => String(g.f.vars.get(`lb${k}`)));
    expect(lb.every((l) => l.length > 0)).toBe(true);
    expect(lb[0]).toContain('You');
    expect(Number(g.f.vars.get('lenBar'))).toBe(Math.round(g.st.me.mass / SNAKE_ROUNDS[1].target * 100));
  });
});

describe('Snake Arena project', () => {
  const p = snakeArenaProject();
  it('is listed in the arcade section as a 2D level game', () => {
    const ex = EXAMPLES.find((e) => e.id === 'snakearena');
    expect(ex?.section).toBe('arcade');
    expect(ex?.mode).toBe('2d');
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Levels', 'Play']);
  });
  it('has the painted floor, the boost pad and the hidden templates', () => {
    const play = p.scenes.find((s) => s.name === 'Play')!;
    expect(play.objects.find((o) => o.name === 'Arena floor')!.behaviours[0].ref).toBe('paintGrid');
    for (const n of ['Segment', 'Orb', 'Eyes']) expect(play.objects.find((o) => o.name === n)?.visible, n).toBe(false);
    for (const n of ['Boost pad', 'Boost pad icon', 'Arena']) expect(play.objects.some((o) => o.name === n), n).toBe(true);
  });
  it('compiles', () => { for (const s of p.scripts) expect(compileScript(s).error).toBeUndefined(); });
});

describe('Snake Arena in a game feed', () => {
  it('the preview card plays round 1 by itself: the snake eats and grows with no touches, and touches are ignored', () => {
    const g = start(1, {}, 'preview');
    let most = 0;
    for (let i = 0; i < 60 * 40 && !g.st.over; i++) {
      if (i % 30 === 0) g.steer(Math.PI);
      g.frame();
      most = Math.max(most, g.st.me.mass);
    }
    expect(g.st.steerAt).toBeNull();
    expect(Object.keys(g.st.fingers)).toEqual([]);
    expect(g.st.eaten).toBeGreaterThan(30);
    expect(most).toBeGreaterThan(SNAKE.startMass + 20);
  });

  it('taps steer as outside a feed: the snake turns towards where the finger went down', () => {
    const g = start(1, {}, 'play');
    g.s.on('fingerDown', { x: W / 2 + 120, y: H / 2, finger: 0, fingers: 1 });
    g.s.on('fingerUp', { x: W / 2 + 120, y: H / 2, finger: 0, fingers: 0 });
    for (let i = 0; i < 60; i++) g.frame();
    expect(Math.abs(g.st.me.ang)).toBeLessThan(0.05);
  });

  it('a feed run is rounds 1 and 2: round 1 cleared goes on (canNext), round 2 ends the run', () => {
    const clear = (g: ReturnType<typeof start>) => { g.st.me.mass = g.st.L.target; g.frame(); expect(g.st.won).toBe(true); return g.f.vars.get('canNext'); };
    expect(clear(start(1, {}, 'play'))).toBe(true);
    expect(clear(start(2, {}, 'play'))).toBe(false);
    expect(clear(start(2))).toBe(true);
  });

  it('the gallery example carries its feed setup: round 1 at once, its own demo, the lengths add up', () => {
    const p = EXAMPLES.find((e) => e.id === 'snakearena')!.make();
    expect(p.settings.feed).toMatchObject({
      play: { scene: 'Play', set: { level: 1 } }, preview: { scene: 'Play', set: { level: 1 }, autoplay: 'none' },
      results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true }, score: 'length',
    });
    expect(p.settings.feed!.verticalInput).toBe(true); // drag mode since 2026-12-22: the feed holds still while it plays
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
