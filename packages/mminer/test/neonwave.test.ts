/**
 * Neon Wave: the project is a valid 2D game with post effects; the hand-built level can be flown
 * from start to finish (a search over hold / let-go every frame, using the same collider shapes the
 * engine uses: turned boxes for the slopes and spikes), and the winning line also stays clean through
 * the engine's own physics; the camera follow, trail, crash pulse and new-best cheer are settings and
 * rules; and the flight script, run headless against a stand-in engine, zig-zags, scrolls the
 * backdrop, counts progress and stops on a crash.
 */
import { describe, expect, it } from 'vitest';
import { DART_RADIUS, FINISH_Y, SAW_CORE, SPIKE_CORE, WAVE_FLIGHT_SOURCE, WAVE_SPEED, neonLevel, neonWaveProject, type NeonPiece } from '../src/examples/neonwave';
import { EXAMPLES } from '../src/examples';
import { compileScript, instantiate } from '../src/runtime/scripts';
import type { Actor, GameApi } from '../src/runtime/api';
import type { Vec3 } from '../src/core/schema';
import { PhysicsWorld, setBodyRotation } from '../src/runtime/physics';
import { colliderFor } from '../src/runtime/world';
import { body } from './helpers/physics-level';
import { compareValues } from '../src/runtime/rules';
import { showWhenHolds } from '../src/runtime/overlays';

// ---------- the level is beatable ----------

/** True when a circle of radius r at (x, y) touches a box of half size hx, hy centred at (cx, cy), turned rot degrees. */
function circleBox(x: number, y: number, r: number, cx: number, cy: number, hx: number, hy: number, rot = 0): boolean {
  const a = -rot * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  const lx = (x - cx) * c - (y - cy) * s, ly = (x - cx) * s + (y - cy) * c;   // into the box's own frame
  const qx = Math.max(-hx, Math.min(hx, lx)), qy = Math.max(-hy, Math.min(hy, ly));
  return Math.hypot(qx - lx, qy - ly) < r;
}

/** True when a dart of radius r at (x, y) at time t touches a hazard (the engine's shapes: turned boxes and circles). */
function hits(level: NeonPiece[], x: number, y: number, t: number, r: number): boolean {
  for (const p of level) {
    if (Math.abs(p.y - y) > (p.kind === 'block' ? Math.max(p.w, p.h) / 2 : 0) + 3) continue;
    if (p.kind === 'saw') {
      const py = p.y + (p.bob ? Math.sin(t * (p.bobSpeed ?? 0.5) * Math.PI * 2) * p.bob : 0);
      if (Math.hypot(p.x - x, py - y) < p.r * SAW_CORE + r) return true;
      continue;
    }
    if (p.kind === 'block') { if (circleBox(x, y, r, p.x, p.y, p.w / 2, p.h / 2, p.rot ?? 0)) return true; continue; }
    const core = (p.s * Math.SQRT2 / 2) * SPIKE_CORE;
    if (circleBox(x, y, r, p.x, p.y, core, core, 45)) return true;
  }
  return false;
}

/**
 * Breadth-first search over hold / let go on every frame, with a human limit: after switching, the
 * finger stays put for at least `minHold` frames. Returns how far the best line got and one winning
 * input string ('H' = held, '.' = let go), or null inputs when every line crashes.
 */
function solve(level: NeonPiece[], r: number, minHold = 1, fps = 60): { y: number; inputs: string | null } {
  const step = WAVE_SPEED / fps;
  const total = Math.ceil((FINISH_Y + 0.5) / step);
  type S = { n: number; d: number; c: number; path: string };
  let layer = new Map<string, S>([['0,-1,99', { n: 0, d: -1, c: 99, path: '' }]]);
  let f = 0;
  for (; f < total && layer.size; f++) {
    const next = new Map<string, S>();
    for (const s of layer.values()) {
      for (const d of s.c >= minHold ? [1, -1] : [s.d]) {
        const m = s.n + d, c = d === s.d ? Math.min(minHold, s.c + 1) : 1, key = `${m},${d},${c}`;
        if (next.has(key)) continue;
        if (!hits(level, m * step, (f + 1) * step, (f + 1) / fps, r)) next.set(key, { n: m, d, c, path: s.path + (d > 0 ? 'H' : '.') });
      }
    }
    layer = next;
  }
  return { y: f * step, inputs: layer.size ? [...layer.values()][0].path : null };
}

describe('Neon Wave level', () => {
  const level = neonLevel();

  it('is about 50 seconds long', () => {
    const seconds = FINISH_Y / WAVE_SPEED;
    expect(seconds).toBeGreaterThan(40);
    expect(seconds).toBeLessThan(60);
  });

  it('can be flown from the start to the finish line', () => {
    const r = solve(level, DART_RADIUS);
    expect(r.inputs, `the best line crashes at y = ${r.y.toFixed(1)}`).not.toBeNull();
  });

  it('can be flown at human speed: never switching faster than every 0.15 s', () => {
    const r = solve(level, DART_RADIUS, 9);
    expect(r.inputs, `the best human-paced line crashes at y = ${r.y.toFixed(1)}`).not.toBeNull();
  });

  it('asks for some skill: a slightly fatter dart with a 0.2 s reaction limit, or a much fatter one, does not make it', () => {
    expect(solve(level, DART_RADIUS + 0.06, 12).inputs).toBeNull();
    expect(solve(level, 0.35, 6).inputs).toBeNull();
  });

  it("flies the same through the engine's own colliders: the winning line stays clean, holding on crashes", () => {
    // Every hazard of the built Level scene as the runtime makes it: turned boxes, spike squares, saw circles.
    const lvl = neonWaveProject().scenes.find((s) => s.name === 'Level')!;
    const entered: string[] = [];
    const world = new PhysicsWorld({ enter: (_b, t) => { entered.push(t.id); } });
    world.floorY = null;
    const bobbing: Array<{ b: ReturnType<typeof body>; y: number; height: number; speed: number }> = [];
    for (const o of lvl.objects) {
      if (!o.tags.includes('hazard')) continue;
      const c = colliderFor(o);
      const b = body(o.id, { type: 'trigger', shape: c.shape, pos: [...o.position] as Vec3, half: c.half, radius: c.radius, lockZ: true });
      const a = (o.rotation[2] * Math.PI) / 180;
      setBodyRotation(b, 0, 0, Math.sin(a / 2), Math.cos(a / 2));
      world.add(b);
      const hover = o.behaviours.find((x) => x.ref === 'bob');
      if (hover) bobbing.push({ b, y: o.position[1], height: Number(hover.settings.height), speed: Number(hover.settings.speed) });
    }
    const dart = body('dart', { type: 'kinematic', shape: 'sphere', radius: DART_RADIUS, lockZ: true });
    world.add(dart);
    const step = WAVE_SPEED / 60;
    const fly = (dirAt: (f: number) => number): number | null => {
      entered.length = 0;
      let x = 0;
      for (let f = 0; f * step < FINISH_Y; f++) {
        x += dirAt(f) * step;
        dart.pos = [x, (f + 1) * step, 0];
        for (const s of bobbing) s.b.pos[1] = s.y + Math.sin(((f + 1) / 60) * s.speed * Math.PI * 2) * s.height;
        world.step(1 / 60);
        if (entered.length) return dart.pos[1];
      }
      return null;
    };
    // A line found with a slightly fatter dart, so it never just grazes a wall.
    const line = solve(level, DART_RADIUS + 0.01, 9).inputs!;
    expect(line).not.toBeNull();
    expect(fly((f) => (line[f] === 'H' ? 1 : -1)), 'the winning line touches a hazard in the engine').toBeNull();
    expect(fly(() => 1)).toBeLessThan(10);
  });

  it('is not trivial: just holding, or just letting go, crashes early', () => {
    const step = WAVE_SPEED / 60;
    for (const d of [1, -1]) {
      let f = 1;
      while (!hits(level, d * f * step, f * step, f / 60, DART_RADIUS)) f++;
      expect(f * step).toBeLessThan(10);
    }
  });
});

// ---------- the project ----------

describe('Neon Wave project', () => {
  const p = neonWaveProject();

  it('is a 2D game with a title, the level and a complete screen, all with bloom', () => {
    expect(p.mode).toBe('2d');
    expect(EXAMPLES.some((e) => e.id === 'neonwave' && e.mode === '2d')).toBe(true);
    expect(p.scenes.map((s) => s.name)).toEqual(['Title', 'Level', 'Complete']);
    for (const s of p.scenes) {
      expect(s.post?.enabled && s.post.bloom > 0, `${s.name} has bloom`).toBe(true);
      expect(s.floorY).toBeNull();
      expect(s.objects.find((o) => o.camera?.main)!.camera!.ortho).toBe(true);
    }
  });

  it('builds the level from tagged trigger sprites, real 45-degree slopes and spinning saw groups, all batched', () => {
    const lvl = p.scenes.find((s) => s.name === 'Level')!;
    const hazards = lvl.objects.filter((o) => o.tags.includes('hazard'));
    expect(hazards.length).toBeGreaterThan(100);
    for (const h of hazards) expect(h.physics?.body, h.name).toBe('trigger');
    // The squeeze is made of turned bars (rotated box colliders), not stair steps.
    const slopes = lvl.objects.filter((o) => o.tags.includes('block') && Math.abs(o.rotation[2]) > 1);
    expect(slopes.length).toBeGreaterThan(20);
    for (const b of slopes) expect([45, 135]).toContain(Math.round(b.rotation[2]));
    // Spikes collide on their own turned square (not a smaller axis-aligned box).
    const spikes = lvl.objects.filter((o) => o.tags.includes('spike'));
    for (const s of spikes) {
      expect(s.rotation[2]).toBe(45);
      expect(s.physics!.size![0]).toBeCloseTo((s.sprite!.width / 2) * SPIKE_CORE, 5);
    }
    // Every level sprite draws with its look-alikes.
    for (const o of lvl.objects.filter((x) => x.sprite && (x.tags.includes('hazard') || /^(Edge|Saw|Backdrop square)/.test(x.name)))) expect(o.sprite!.batch, o.name).toBe(true);
    const saws = lvl.objects.filter((o) => o.tags.includes('saw'));
    expect(saws.length).toBeGreaterThanOrEqual(15);
    for (const s of saws) {
      expect(s.kind).toBe('group');
      expect(s.behaviours.some((b) => b.ref === 'spin')).toBe(true);
      expect(lvl.objects.filter((o) => o.parent === s.id).length).toBe(5);
    }
    const player = lvl.objects.find((o) => o.name === 'Player')!;
    expect(player.physics?.body).toBe('kinematic');
    expect(player.physics?.radius).toBe(DART_RADIUS);
    expect(player.behaviours[0].kind).toBe('script');
    expect(player.behaviours.find((b) => b.ref === 'trail')?.kind).toBe('builtin');
    expect(lvl.objects.find((o) => o.name === 'Trail')).toBeUndefined();
    expect(lvl.objects.find((o) => o.name === 'Finish')?.physics?.body).toBe('trigger');
  });

  it('lets the camera follow the dart up and down only, over a plain clear colour', () => {
    for (const s of p.scenes.filter((x) => x.name !== 'Complete')) {
      const cam = s.objects.find((o) => o.camera?.main)!;
      const player = s.objects.find((o) => o.name === 'Player')!;
      expect(cam.camera).toMatchObject({ follow: player.id, followX: false, followZ: false });
      expect(cam.position[1] - player.position[1]).toBeCloseTo(3.6, 5);
    }
    for (const s of p.scenes) {
      expect(s.objects.find((o) => o.name === 'Night'), `${s.name} needs no dark sprite behind it`).toBeUndefined();
      expect(s.objects.find((o) => o.camera?.main)!.camera!.clearColor).toBe(s.lookOverrides?.sky);
    }
  });

  it('crashes, restarts and finishes with rules', () => {
    const lvl = p.scenes.find((s) => s.name === 'Level')!;
    const crash = lvl.rules.find((r) => r.name === 'Crash')!;
    expect(crash.when[0]).toMatchObject({ type: 'enter', params: { a: 'Player', b: 'tag:hazard' } });
    expect(crash.then.map((a) => a.type)).toEqual(expect.arrayContaining(['burst', 'hide', 'shake', 'postPulse', 'maxVar', 'save', 'startTimer']));
    expect(lvl.rules.find((r) => r.name === 'Try again')!.then[0].type).toBe('restartScene');
    expect(lvl.rules.find((r) => r.name === 'New attempt')!.then[0]).toMatchObject({ type: 'addVar', params: { name: 'attempts' } });
    expect(lvl.rules.find((r) => r.name === 'Finish line')!.then.map((a) => a.type)).toContain('startTimer');
  });

  it('cheers a new best with a rule that runs before the crash rule keeps the best', () => {
    const lvl = p.scenes.find((s) => s.name === 'Level')!;
    const best = lvl.rules.findIndex((r) => r.name === 'New best'), crash = lvl.rules.findIndex((r) => r.name === 'Crash');
    expect(best).toBeGreaterThanOrEqual(0);
    expect(best).toBeLessThan(crash);
    expect(lvl.rules[best].when).toEqual(expect.arrayContaining([{ type: 'varVsVar', params: { name: 'progress', op: 'gt', other: 'best' } }]));
    expect(lvl.rules[best].then[0]).toMatchObject({ type: 'popText', params: { text: 'New best {progress}%' } });
  });

  it('only uses the engine API in its script (it would also compile as an AI script)', () => {
    const c = compileScript({ source: WAVE_FLIGHT_SOURCE, from: 'ai', lang: 'js', name: 'Wave flight' });
    expect(c.error).toBeUndefined();
  });
});

// ---------- the flight script, headless ----------

class FakeActor {
  pos: Vec3; rot: Vec3 = [0, 0, 0]; dead = false; tags: string[];
  constructor(public name: string, at: Vec3 = [0, 0, 0], tags: string[] = []) { this.pos = [...at] as Vec3; this.tags = tags; }
  get position(): Vec3 { return [...this.pos] as Vec3; }
  get x() { return this.pos[0]; } get y() { return this.pos[1]; }
  setPosition(x: number, y: number, z: number) { this.pos = [x, y, z]; }
  setRotation(x: number, y: number, z: number) { this.rot = [x, y, z]; }
  hasTag(t: string) { return this.tags.includes(t); }
}

function flight(settings: Record<string, number | string | boolean> = {}) {
  const compiled = compileScript({ source: WAVE_FLIGHT_SOURCE, from: 'developer', lang: 'js', name: 'Wave flight' });
  expect(compiled.error).toBeUndefined();
  const vars = new Map<string, number | string | boolean>([['best', 10]]);
  const camera = new FakeActor('Camera', [0, 3.6, 10]);
  const backdrop = new FakeActor('Backdrop', [0, 0, -2]);
  const input = { pointer: { x: 0, y: 0, down: false }, keys: new Set<string>() };
  // No spawn, popText or postPulse here: the trail, the camera and the crash effects are not the script's job any more.
  const game = {
    camera, input,
    get: (n: string) => vars.get(n), set: (n: string, v: number | string | boolean) => { vars.set(n, v); },
    find: (n: string) => (n === 'Backdrop' ? backdrop : null),
  };
  const me = new FakeActor('Player', [0, 0, 0], ['player']);
  const inst = instantiate(me as unknown as Actor, game as unknown as GameApi, 'Wave flight', compiled.behaviours[0].def, { speed: WAVE_SPEED, finishY: FINISH_Y, demo: false, loopAt: 0, ...settings }, { id: 'b', kind: 'script', ref: 's', name: 'Wave flight', settings: {}, on: true });
  inst.start?.();
  // The engine's camera follow keeps the camera 3.6 m above the dart after the behaviours ran.
  const run = (seconds: number) => { for (let i = 0; i < Math.round(seconds * 60); i++) { inst.update?.(1 / 60); camera.setPosition(0, me.y + 3.6, 10); } };
  return { inst, me, vars, input, camera, backdrop, run };
}

describe('Wave flight script, headless', () => {
  it('drifts up-left when let go and up-right while held, at 45 degrees, facing the way it flies', () => {
    const f = flight();
    f.run(1);
    expect(f.me.y).toBeCloseTo(WAVE_SPEED, 1);
    expect(f.me.x).toBeCloseTo(-WAVE_SPEED, 1);
    expect(f.me.rot[2]).toBe(45);
    f.input.pointer.down = true;
    f.run(1);
    expect(f.me.x).toBeCloseTo(0, 1);
    expect(f.me.rot[2]).toBe(-45);
  });

  it('scrolls the backdrop at about half the camera speed and counts progress', () => {
    const f = flight();
    f.run(2);
    expect(f.backdrop.y).toBeCloseTo((f.me.y - WAVE_SPEED / 60 + 3.6) * 0.55, 5);   // one frame behind the camera
    expect(f.vars.get('progress')).toBe(Math.floor(f.me.y / FINISH_Y * 100));
  });

  it('stops when the rules crash it', () => {
    const f = flight();
    f.run(1);
    f.vars.set('crashed', true);
    const y = f.me.y;
    f.run(1);
    expect(f.me.y).toBe(y);
  });

  it('flies straight up after the finish and holds 100 %', () => {
    const f = flight();
    f.run(0.5);
    f.vars.set('won', true); f.vars.set('progress', 100);
    const x = f.me.x;
    f.run(1);
    expect(f.me.x).toBe(x);
    expect(f.vars.get('progress')).toBe(100);
  });

  it('flies by itself between the walls on the title screen and loops', () => {
    const f = flight({ demo: true, loopAt: 40 });
    let maxX = 0;
    for (let i = 0; i < 60 * 12; i++) { f.inst.update?.(1 / 60); maxX = Math.max(maxX, Math.abs(f.me.x)); }
    expect(maxX).toBeLessThan(1.5);
    expect(f.me.y).toBeLessThan(41);
  });
});

describe('Neon Wave in a game feed', () => {
  const p = neonWaveProject();
  const lvl = p.scenes.find((s) => s.name === 'Level')!;
  const rule = (name: string) => lvl.rules.find((r) => r.name === name)!;
  const holds = (name: string, feedMode: string) => rule(name).when.filter((c) => c.type === 'varCompare' && c.params.name === 'feedMode').every((c) => compareValues(feedMode, String(c.params.op), c.params.value as string));

  it('one attempt is the run: a crash or the finish ends it in a feed, and restarts or celebrates outside one', () => {
    expect(rule('Run over').then.map((a) => a.type)).toEqual(['endRun']);
    expect(rule('Run complete').then.map((a) => a.type)).toEqual(['endRun']);
    for (const mode of ['play', 'preview']) {
      expect(holds('Run over', mode)).toBe(true); expect(holds('Try again', mode)).toBe(false);
      expect(holds('Run complete', mode)).toBe(true); expect(holds('Level cleared', mode)).toBe(false);
    }
    expect(holds('Try again', '')).toBe(true); expect(holds('Run over', '')).toBe(false);
    expect(holds('Level cleared', '')).toBe(true); expect(holds('Run complete', '')).toBe(false);
  });

  it('the preview is the title\'s own flying dart, with the Play button and the saved best hidden', () => {
    const title = p.screens.find((s) => s.name === 'Title screen')!;
    const play = title.elements.find((e) => e.type === 'button' && e.text === 'Play')!;
    const vars = (mode: string) => (n: string) => (n === 'feedMode' ? mode : undefined);
    expect(showWhenHolds(play.showWhen, vars(''))).toBe(true);
    expect(showWhenHolds(play.showWhen, vars('preview'))).toBe(false);
    const f = EXAMPLES.find((e) => e.id === 'neonwave')!.make().settings.feed!;
    expect(f).toMatchObject({ play: { scene: 'Level' }, preview: { scene: 'Title', autoplay: 'none' }, score: 'progress', category: 'runner' });
  });
});
