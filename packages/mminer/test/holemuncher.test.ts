/**
 * Hole Muncher: the project is a valid 3D game, and its developer script plays headless against a
 * stand-in engine built from the Play scene's own objects: drag the hole, eat balls, topple a
 * tower, grow, refuse a big ball, run out of time, clear the floor.
 */
import { describe, expect, it } from 'vitest';
import { holeMuncherProject, HOLE_MUNCHER_SOURCE } from '../src/examples/holemuncher';
import { EXAMPLES } from '../src/examples';
import { compileScript, instantiate } from '../src/runtime/scripts';
import type { Actor, GameApi } from '../src/runtime/api';
import type { SceneObject, Vec3 } from '../src/core/schema';

// ---------- a stand-in engine, just enough for the script ----------

class FakeActor {
  dead = false; hidden = false;
  pos: Vec3; scl: Vec3; rot: Vec3 = [0, 0, 0];
  constructor(public name: string, at: Vec3, scale: Vec3 = [1, 1, 1], public tags: string[] = []) { this.pos = [...at] as Vec3; this.scl = [...scale] as Vec3; }
  get position(): Vec3 { return [...this.pos] as Vec3; }
  get scale(): Vec3 { return [...this.scl] as Vec3; }
  get x() { return this.pos[0]; } get y() { return this.pos[1]; } get z() { return this.pos[2]; }
  distanceTo(p: Vec3) { return Math.hypot(this.pos[0] - p[0], this.pos[1] - p[1], this.pos[2] - p[2]); }
  get entity() { return {}; }
  setPosition(x: number, y: number, z: number) { this.pos = [x, y, z]; }
  setScale(x: number, y = x, z = x) { this.scl = [x, y, z]; }
  setRotation(x: number, y: number, z: number) { this.rot = [x, y, z]; }
  destroy() { this.dead = true; }
  hide() { this.hidden = true; } show() { this.hidden = false; }
}

/** The game feed as the script sees it (game.feed): mode 'play' or 'preview' in a feed, null outside one. */
interface FeedStub { mode: 'play' | 'preview' | null; overs: Array<number | undefined> }

function fakeGame(objects: SceneObject[], vars: Map<string, number | string | boolean>, feed: FeedStub = { mode: null, overs: [] }) {
  let time = 0;
  let waits: Array<{ at: number; fn: () => void }> = [];
  const actors = objects.map((o) => new FakeActor(o.name, o.position, o.scale, o.tags));
  const spawned: FakeActor[] = [];
  const screens: string[] = [];
  const texts: string[] = [];
  const fits: Array<[number, number]> = [];
  const pulses: number[] = [];
  const camObj = objects.find((o) => o.kind === 'camera');
  const game = {
    camera: camObj ? new FakeActor('Camera', camObj.position) : null, screen: { width: 390, height: 844 },
    fitWidth: (w: number, d: number) => { fits.push([w, d]); },
    postPulse: (o: { bloom?: number }) => { pulses.push(o.bloom ?? 0); },
    get: (n: string) => vars.get(n),
    set: (n: string, v: number | string | boolean) => { vars.set(n, v); },
    add: (n: string, d: number) => { const v = Number(vars.get(n) ?? 0) + d; vars.set(n, v); return v; },
    pick: <T>(l: T[]) => l[0], random: (a = 0, b = 1) => (a + b) / 2, chance: () => false,
    find: (n: string) => actors.find((a) => a.name === n) ?? null,
    byTag: (t: string) => actors.filter((a) => a.tags.includes(t)),
    spawn: (name: string, at?: Vec3) => {
      const tpl = objects.find((o) => o.name === name);
      if (!tpl) return null;
      const a = new FakeActor(name, at ?? tpl.position, tpl.scale, tpl.tags);
      spawned.push(a);
      return a;
    },
    wait: (s: number, fn: () => void) => { waits.push({ at: time + s, fn }); },
    tween: (a: FakeActor, to: { position?: Vec3; scale?: number | Vec3; rotation?: Vec3 }, _s: number, opts: { then?: () => void } = {}) => {
      if (to.position) a.setPosition(...to.position);
      if (to.scale !== undefined) { const s = typeof to.scale === 'number' ? [to.scale, to.scale, to.scale] as Vec3 : to.scale; a.setScale(...s); }
      if (to.rotation) a.setRotation(...to.rotation);
      opts.then?.();
    },
    sound() { /* quiet */ }, vibrate() { /* quiet */ }, shake() { /* quiet */ }, flash() { /* quiet */ }, burst() { /* quiet */ },
    popText: (t: string) => { texts.push(String(t)); },
    showScreen: (n: string) => { screens.push(n); },
    feed: { get mode() { return feed.mode; }, score() { /* quiet */ }, level() { /* quiet */ }, over: (s?: number) => { if (feed.mode) feed.overs.push(s); }, event() { /* quiet */ } },
  };
  const advance = (seconds: number) => {
    const end = time + seconds;
    while (true) {
      const next = waits.filter((w) => w.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      time = next.at;
      waits = waits.filter((w) => w !== next);
      next.fn();
    }
    time = end;
  };
  return { game: game as unknown as GameApi, actors, spawned, screens, texts, fits, pulses, advance };
}

interface Ball { a: FakeActor; x: number; y: number; z: number; r: number; alive: boolean; busy: boolean; sup: number[]; above: number[] }
interface HoleState { balls: Ball[]; total: number; eaten: number; radius: number; size: number; hx: number; hz: number; tx: number; tz: number; timeLeft: number; over: boolean; started: boolean; nextGrow: number; drag?: unknown }

function startLevel(level = 1, feedMode: FeedStub['mode'] = null) {
  const p = holeMuncherProject();
  const play = p.scenes.find((s) => s.name === 'Play')!;
  const vars = new Map<string, number | string | boolean>(p.variables.map((v) => [v.name, v.value]));
  vars.set('level', level);
  const f = fakeGame(play.objects, vars, { mode: feedMode, overs: [] });
  const compiled = compileScript({ source: HOLE_MUNCHER_SOURCE, from: 'developer', lang: 'js', name: 'Hole Muncher' });
  expect(compiled.error).toBeUndefined();
  const holeObj = play.objects.find((o) => o.name === 'Hole')!;
  const hole = f.actors.find((a) => a.name === 'Hole')!;
  const ref = holeObj.behaviours[0];
  const inst = instantiate(hole as unknown as Actor, f.game, 'Hole Muncher', compiled.behaviours[0].def, ref.settings, ref);
  inst.start?.();
  const st = inst.settings as unknown as HoleState;
  const tick = (seconds: number) => { for (let t = 0; t < seconds; t += 1 / 60) { inst.update?.(1 / 60); f.advance(1 / 60); } };
  /** Puts the hole straight at (x, z), as if dragged there. */
  const moveTo = (x: number, z: number) => { st.tx = x; st.tz = z; st.hx = x; st.hz = z; };
  tick(1); // the intro, then "Go!"
  return { p, f, st, inst, vars, tick, moveTo, hole };
}

// ---------- tests ----------

describe('Hole Muncher project', () => {
  it('is a 3D example with a menu, a play scene, a hole and batched ball templates without physics', () => {
    const p = holeMuncherProject();
    expect(EXAMPLES.some((e) => e.id === 'holemuncher')).toBe(true);
    expect(p.mode).toBe('3d');
    expect(p.scenes.map((s) => s.name)).toEqual(['Main menu', 'Play']);
    const play = p.scenes.find((s) => s.name === 'Play')!;
    const hole = play.objects.find((o) => o.name === 'Hole')!;
    expect(hole.behaviours[0].kind).toBe('script');
    expect(hole.render?.material?.unlit).toBe(true);
    const balls = play.objects.filter((o) => o.tags.includes('ball'));
    expect(balls.length).toBe(6);
    for (const b of balls) { expect(b.visible).toBe(false); expect(b.physics?.body).toBe('none'); expect(b.render?.primitive).toBe('sphere'); expect(b.render?.batch, `${b.name} batches with its look-alikes`).toBe(true); }
    // The rim hangs under the hole, so it moves and grows with it without script.
    const rim = play.objects.find((o) => o.name === 'Hole rim')!;
    expect(rim.parent).toBe(hole.id);
    expect(rim.scale[0]).toBeGreaterThan(1);
    expect(play.objects.filter((o) => o.name.startsWith('Plank')).length).toBeGreaterThanOrEqual(8);
    expect(p.screens.map((s) => s.name)).toEqual(expect.arrayContaining(['Hole HUD', 'Results', 'Pause', 'Hint']));
    expect(p.screens.find((s) => s.name === 'Hole HUD')!.elements.some((e) => e.type === 'bar' && e.bind === 'eaten' && e.maxVar === 'total')).toBe(true);
    expect(play.post?.enabled).toBe(true);
    expect(play.post!.bloom).toBeLessThan(0.4); // a soft glow, not neon
  });

  it('shows the right parts of the one results screen for a pass and a fail', () => {
    const p = holeMuncherProject();
    const results = p.screens.find((s) => s.name === 'Results')!;
    const shown = (stars: number) => results.elements.filter((e) => !e.showWhen || (e.showWhen.op === 'gt' ? stars > Number(e.showWhen.value) : stars === Number(e.showWhen.value))).map((e) => e.text);
    for (const e of results.elements) if (e.showWhen) expect(e.showWhen.name).toBe('starCount');
    expect(shown(2)).toEqual(expect.arrayContaining(['Next level', 'Replay', 'Menu']));
    expect(shown(2)).not.toContain('Try again');
    expect(shown(0)).toEqual(expect.arrayContaining(['Try again', 'Menu']));
    expect(shown(0)).not.toContain('Next level');
    expect(shown(0).filter((t) => t === '{stars}').length).toBe(1);
    expect(shown(3).filter((t) => t === '{stars}').length).toBe(1);
  });
});

describe('Hole Muncher script, headless', () => {
  it('lays out a few hundred balls at most, and level 1 is the gentlest', () => {
    const levels = [1, 2, 3].map((l) => startLevel(l).st);
    for (const st of levels) expect(st.eaten, 'nothing sits over the hole at the start').toBe(0);
    const counts = levels.map((st) => st.total);
    expect(counts[0]).toBeGreaterThan(100);
    expect(counts[0]).toBeLessThan(counts[2]);
    expect(Math.max(...counts)).toBeLessThanOrEqual(300);
    const { f, st } = startLevel(1);
    expect(f.spawned.length).toBe(st.total);
    // A portrait phone: the camera fits the floor's width.
    expect(f.fits.length).toBe(1);
    expect(f.fits[0][0]).toBeCloseTo(10.6, 5);
    expect(f.fits[0][1]).toBeGreaterThan(10);
    expect(st.started).toBe(true);
    expect(st.eaten).toBe(0); // nothing sits over the hole at the start
  });

  it('moves the hole with a relative drag and keeps it on the floor', () => {
    const { st, inst, tick } = startLevel();
    inst.on?.('pointerDown', { x: 0, y: 0, world: [2, 0, 2] });
    inst.on?.('pointerMove', { x: 0, y: 0, world: [1, 0, 1] });
    expect(st.tx).toBeCloseTo(-1.25, 5);
    expect(st.tz).toBeCloseTo(3.8 - 1.25, 5);
    inst.on?.('pointerMove', { x: 0, y: 0, world: [-40, 0, -40] });
    expect(st.tx).toBeGreaterThan(-4.5);
    expect(st.tz).toBeGreaterThan(-7.5);
    inst.on?.('pointerUp', { x: 0, y: 0 });
    tick(0.5);
    expect(st.hx).toBeCloseTo(st.tx, 2);
  });

  it('eats a ball under the hole, and a whole tower when its base goes', () => {
    const { st, vars, tick, moveTo } = startLevel();
    const tower = st.balls.filter((b) => Math.abs(b.x + 3.6) < 0.01 && Math.abs(b.z - 3.4) < 0.01);
    expect(tower.length).toBe(5);
    moveTo(-3.6, 3.4);
    tick(1.5);
    expect(tower.every((b) => !b.alive)).toBe(true);
    expect(tower.every((b) => b.a.dead)).toBe(true);
    expect(vars.get('eaten')).toBe(st.eaten);
    expect(st.eaten).toBeGreaterThanOrEqual(5);
    expect(vars.get('total')).toBe(st.total); // the fill bar shows eaten out of total
  });

  it('knocks the upper balls of a heap onto the floor when the hole takes a corner', () => {
    const { st, tick, moveTo } = startLevel();
    // The near-left corner of the left heap (4 layers at x -2.5, z -1.6).
    const corner = st.balls.find((b) => Math.abs(b.x - (-2.5 - 0.69)) < 0.01 && Math.abs(b.z - (-1.6 + 0.69)) < 0.01 && b.y < 0.3)!;
    expect(corner).toBeDefined();
    const top = st.balls.find((b) => b.sup.includes(st.balls.indexOf(corner)))!;
    moveTo(corner.x - 0.2, corner.z + 0.2);
    tick(1.5);
    expect(corner.alive).toBe(false);
    // The ball that sat on it either tipped in or tumbled down to the floor.
    expect(top.alive === false || Math.abs(top.y - 0.22) < 1e-6).toBe(true);
  });

  it('grows in steps and refuses a big ball until it is big enough', () => {
    const { st, f, tick, moveTo } = startLevel(2);
    const big = st.balls.find((b) => b.r > 0.5)!;
    moveTo(big.x, big.z);
    tick(0.5);
    expect(big.alive).toBe(true);
    expect(f.texts).toContain('Too big!');
    const r0 = st.radius;
    // Feed it enough small balls to grow twice.
    let n = 0;
    for (const b of st.balls) { if (b.r > 0.3 || !b.alive || b.sup.length || b.above.length) continue; moveTo(b.x, b.z); tick(0.05); if (++n > 40) break; }
    expect(st.size).toBeGreaterThanOrEqual(2);
    expect(st.radius).toBeGreaterThan(r0);
    expect(f.texts.some((t) => t.startsWith('Size '))).toBe(true);
    expect(f.pulses.length, 'growing pulses the bloom').toBeGreaterThanOrEqual(2);
    moveTo(big.x, big.z);
    tick(0.5);
    expect(big.alive).toBe(false);
  });

  it('ends on time with stars for what was eaten', () => {
    const { st, f, vars, tick } = startLevel();
    tick(62);
    expect(st.over).toBe(true);
    expect(vars.get('starCount')).toBe(0);
    expect(vars.get('stars')).toBe('☆ ☆ ☆');
    tick(2);
    expect(f.screens).toEqual(['Results']);
  });

  it('gives three stars and the level-clear screen for an empty floor', () => {
    const { st, f, vars, tick, moveTo } = startLevel();
    st.radius = 1.6; // a fully grown hole sweeping the floor
    for (let z = 5; z >= -7.5 && !st.over; z -= 0.6) for (let x = -4.4; x <= 4.4 && !st.over; x += 0.6) { moveTo(x, z); tick(0.05); }
    for (const b of st.balls) if (b.alive) { moveTo(b.x, b.z); tick(0.3); }
    expect(st.eaten).toBe(st.total);
    expect(vars.get('starCount')).toBe(3);
    expect(vars.get('stars')).toBe('★ ★ ★');
    expect(vars.get('bestStars')).toBe(3);
    tick(2);
    expect(f.screens).toEqual(['Results']);
  });
});

describe('Hole Muncher in a game feed', () => {
  it('the preview card plays itself: the hole glides from ball to ball and eats with no touches, and touches are ignored', () => {
    const { st, inst, tick } = startLevel(1, 'preview');
    const x0 = st.hx, z0 = st.hz;
    for (let k = 0; k < 40; k++) {
      tick(0.5);
      inst.on?.('pointerDown', { x: 0, y: 0, world: [4, 0, -7] });
      inst.on?.('pointerMove', { x: 0, y: 0, world: [-4, 0, 5] });
      inst.on?.('pointerUp', { x: 0, y: 0, world: [-4, 0, 5] });
    }
    expect(st.drag).toBeNull();
    expect(Math.hypot(st.hx - x0, st.hz - z0)).toBeGreaterThan(1);
    expect(st.eaten).toBeGreaterThan(st.total * 0.4);
    expect(st.size).toBeGreaterThanOrEqual(3);
  });

  it('a tap sends the hole gliding to that spot; a release the feed took (an upward swipe) does not', () => {
    const { st, inst, tick } = startLevel(1, 'play');
    inst.on?.('pointerDown', { x: 0, y: 0, world: [-3, 0, -2] });
    inst.on?.('pointerUp', { x: 0, y: 0, world: [-3, 0, -5], cancelled: true });
    tick(1);
    expect(st.hx).toBeCloseTo(0, 5);
    expect(st.hz).toBeCloseTo(3.8, 5);
    inst.on?.('pointerDown', { x: 0, y: 0, world: [-3, 0, -2] });
    inst.on?.('pointerUp', { x: 0, y: 0, world: [-3, 0, -2] });
    tick(0.3);
    expect(st.hz).toBeLessThan(3.8 - 1);
    expect(st.hz).toBeGreaterThan(-2);   // it glides, it does not jump
    tick(2);
    expect(st.hx).toBeCloseTo(-3, 1);
    expect(st.hz).toBeCloseTo(-2, 1);
    // A drag still moves it from where the finger is, as outside a feed.
    inst.on?.('pointerDown', { x: 0, y: 0, world: [0, 0, 0] });
    inst.on?.('pointerMove', { x: 0, y: 0, world: [1, 0, 0] });
    inst.on?.('pointerUp', { x: 0, y: 0, world: [1, 0, 0] });
    expect(st.tx).toBeCloseTo(-3 + 1.25, 1);
  });

  it('a passed level goes on (canNext) up to level 3, then the run is over; a failed one ends it', () => {
    const run = (level: number, clear: boolean) => {
      const g = startLevel(level, 'play');
      if (clear) { g.st.radius = 1.6; for (const b of g.st.balls) if (b.alive) { g.moveTo(b.x, b.z); g.tick(0.3); } }
      g.tick(64);
      expect(g.st.over).toBe(true);
      expect(g.f.screens).toEqual(['Results']);
      return g.vars.get('canNext');
    };
    expect(run(1, true)).toBe(true);
    expect(run(2, true)).toBe(true);
    expect(run(3, true)).toBe(false);
    expect(run(1, false)).toBe(false);
  });

  it('the gallery example carries its feed setup: level 1 at once, its own demo, the levels add up', () => {
    const p = EXAMPLES.find((e) => e.id === 'holemuncher')!.make();
    expect(p.settings.feed).toMatchObject({
      play: { scene: 'Play', set: { level: 1 } }, preview: { scene: 'Play', autoplay: 'none' },
      results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true }, score: 'eaten',
    });
    expect(p.settings.feed!.verticalInput).toBe(true); // drag mode since 2026-12-22: the feed holds still while it plays
    expect(p.settings.feed!.palette).toHaveLength(6);
    expect(p.variables.some((v) => v.name === 'canNext' && v.value === false)).toBe(true);
  });
});
