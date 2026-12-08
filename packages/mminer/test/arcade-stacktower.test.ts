/**
 * Stack Tower: the Stack builder, run headless. A bot that taps when the slab lines up stacks past
 * the gold mark with perfect drops; a player who never taps scores nothing; a sloppy drop slices the
 * slab to the overlap and drops the overhang; a miss ends the run with best and medal; perfect
 * combos grow the slab back; the slab speeds up and alternates sides.
 */
import { describe, expect, it } from 'vitest';
import { STACK, STACK_SOURCE, stackTowerProject } from '../src/examples/arcade/stacktower';
import { EXAMPLES } from '../src/examples';
import { compileScript } from '../src/runtime/scripts';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

function start(vars: Record<string, number | string | boolean> = {}) {
  const f = fakeGame({ best: 0, score: 0, ...vars });
  for (const n of ['Base slab', 'Backdrop']) f.named.set(n, new FakeActor(n));
  const s = runScript(STACK_SOURCE, 'Stack builder', f, new FakeActor('Tower'));
  s.start();
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  const tap = () => s.on('pointerDown', { x: 195, y: 500, world: [0, 0, 0] });
  return { f, s, st: s.state, frame, tap };
}

/** Waits until the sliding slab is within `within` metres of the one below, then taps. */
function dropAt(g: ReturnType<typeof start>, within: number) {
  for (let i = 0; i < 60 * 8; i++) {
    g.frame();
    if (g.st.cur && Math.abs(g.st.cur.off) <= within) { g.tap(); return true; }
  }
  return false;
}

describe('Stack Tower, headless', () => {
  it('a bot that taps when the slab lines up builds past the gold mark with perfect drops', () => {
    const g = start();
    for (let i = 0; i < 60; i++) expect(dropAt(g, 0.06)).toBe(true);
    expect(g.st.score).toBe(60);
    expect(g.f.vars.get('score')).toBe(60);
    expect(g.st.perfects).toBe(60);
    expect(g.st.over).toBe(false);
    // Perfect drops keep the slab at full size.
    const top = g.st.slabs[g.st.slabs.length - 1];
    expect(top.w).toBeCloseTo(STACK.start, 5);
    expect(g.f.sounds.filter((x) => x === 'combo').length).toBe(60);
    // Then a miss ends it: best and gold.
    while (g.st.cur && Math.abs(g.st.cur.off) < STACK.start + 0.2) g.frame();
    g.tap();
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('best')).toBe(60);
    expect(g.f.vars.get('resultStars')).toBe('★★★');
    expect(g.f.vars.get('newBest')).toBe(true);
    g.f.advance(1.5);
    expect(g.f.screens.has('Results')).toBe(true);
  });

  it('a player who never taps scores nothing (the slab just slides back and forth)', () => {
    const g = start();
    for (let i = 0; i < 60 * 30; i++) g.frame();
    expect(g.st.score).toBe(0);
    expect(g.st.over).toBe(false);
    expect(Math.abs(g.st.cur.off)).toBeLessThanOrEqual(STACK.range + 1e-6);
  });

  it('slices a sloppy drop to the overlap and drops the overhang', () => {
    const g = start();
    // Let the slab slide to 0.8 m off, then drop.
    for (let i = 0; i < 600 && !(g.st.cur.dir > 0 && g.st.cur.off > -0.85 && g.st.cur.off < -0.75); i++) g.frame();
    const off = g.st.cur.off, axis = g.st.cur.axis;
    g.tap();
    const top = g.st.slabs[1];
    const size = axis === 'x' ? top.w : top.d;
    expect(size).toBeCloseTo(STACK.start - Math.abs(off), 5);
    expect(axis === 'x' ? top.x : top.z).toBeCloseTo(off / 2, 5);
    expect(g.st.combo).toBe(0);
    expect(g.st.slices).toBe(1);
    expect(g.f.spawned.some((a) => a.name.startsWith('Slice'))).toBe(true);
    // The next slab comes the other way, on the other axis, at the new size.
    expect(g.st.cur.axis).not.toBe(axis);
    expect(Math.sign(g.st.cur.off)).not.toBe(0);
    expect(g.st.cur.w).toBeCloseTo(top.w, 5);
  });

  it('a slab that misses the tower ends the run with no medal below the bronze mark', () => {
    const g = start({ best: 7 });
    expect(dropAt(g, 0.02)).toBe(true);
    while (Math.abs(g.st.cur.off) < STACK.start + 0.1) g.frame();
    g.tap();
    expect(g.st.over).toBe(true);
    expect(g.st.score).toBe(1);
    expect(g.f.vars.get('best')).toBe(7);
    expect(g.f.vars.get('resultStars')).toBe('☆☆☆');
    expect(g.f.vars.get('newBest')).toBe(false);
    g.tap();                                      // taps after the end do nothing
    expect(g.st.score).toBe(1);
  });

  it('three perfect drops in a row grow a sliced slab back', () => {
    const g = start();
    for (let i = 0; i < 600 && !(g.st.cur.off > 0.95 && g.st.cur.off < 1.05); i++) g.frame();
    g.tap();
    const small = g.st.slabs[1];
    const before = small.w * small.d;
    for (let i = 0; i < 4; i++) dropAt(g, 0.02);
    const top = g.st.slabs[g.st.slabs.length - 1];
    expect(g.st.combo).toBe(4);
    expect(top.w * top.d).toBeGreaterThan(before + 0.3);
    expect(g.f.texts.some((t) => t.startsWith('Perfect ×'))).toBe(true);
  });

  it('a random tapper loses sooner or later, and the slabs speed up', () => {
    const g = start();
    let taps = 0;
    for (let i = 0; i < 60 * 120 && !g.st.over; i++) { g.frame(); if ((i + 1) % 37 === 0) { g.tap(); taps++; } }
    expect(g.st.over).toBe(true);
    expect(taps).toBeGreaterThan(1);
    const slow = STACK.speed0, fast = STACK.speed0 + STACK.speedCap * STACK.speedUp;
    expect(fast).toBeGreaterThan(slow * 2);
  });
});

describe('Stack Tower project', () => {
  const p = stackTowerProject();
  it('is listed in the arcade section as a 3D game', () => {
    const ex = EXAMPLES.find((e) => e.id === 'stacktower');
    expect(ex?.section).toBe('arcade');
    expect(ex?.mode).toBe('3d');
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Play']);
    expect(p.screens.map((s) => s.name)).toEqual(expect.arrayContaining(['Menu screen', 'Stack HUD', 'Pause', 'Results']));
  });
  it('has every template the script spawns, hidden', () => {
    const play = p.scenes.find((s) => s.name === 'Play')!;
    for (const n of new Set([...STACK_SOURCE.matchAll(/game\.spawn\("([^"]+)"/g)].map((m) => m[1]))) {
      const o = play.objects.find((x) => x.name === n);
      expect(o, n).toBeDefined();
      expect(o!.visible).toBe(false);
    }
    for (const n of ['Base slab', 'Backdrop', 'Tower']) expect(play.objects.some((o) => o.name === n), n).toBe(true);
    expect(p.variables.find((v) => v.name === 'best')?.saved).toBe(true);
  });
  it('compiles', () => { for (const s of p.scripts) expect(compileScript(s).error).toBeUndefined(); });
});

describe('Stack Tower in a game feed', () => {
  it('the preview card stacks by itself, slicing now and then, and ignores taps', () => {
    const g = start();
    g.f.feed.mode = 'preview';
    let slices = 0;
    for (let i = 0; i < 60 * 30 && !g.st.over; i++) {
      g.frame();
      if (i % 20 === 0) g.tap();
      slices = g.st.slices;
    }
    expect(g.st.score).toBeGreaterThan(12);
    expect(slices).toBeGreaterThan(0);
  });

  it('in play a miss ends the run on the Results screen (the feed takes it as the end)', () => {
    const g = start();
    g.f.feed.mode = 'play';
    expect(dropAt(g, 0.06)).toBe(true);
    while (g.st.cur && Math.abs(g.st.cur.off) < STACK.start + 0.2) g.frame();
    g.tap();
    for (let i = 0; i < 120; i++) g.frame();
    expect(g.st.over).toBe(true);
    expect(g.f.screens.has('Results')).toBe(true);
  });

  it('the gallery example carries its feed setup', () => {
    const f = EXAMPLES.find((e) => e.id === 'stacktower')!.make().settings.feed!;
    expect(f).toMatchObject({ play: { scene: 'Play' }, preview: { scene: 'Play', autoplay: 'none' }, results: { screens: ['Results'] }, score: 'score', category: 'timing' });
  });
});
