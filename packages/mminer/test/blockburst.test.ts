/**
 * Block Burst 3D: the project is a valid 3D game with post effects, and its developer script plays
 * headless against a stand-in engine (drag pieces, clear a line, run out of moves). Post settings
 * are off by default, and projects saved before they existed still load.
 */
import { describe, expect, it } from 'vitest';
import { blockBurstProject, BLOCK_BURST_SOURCE } from '../src/examples/blockburst';
import { EXAMPLES } from '../src/examples';
import { POST_DEFAULTS, POST_PRESETS, newProject, newScene, resolvePost } from '../src/core/defaults';
import { compileScript, instantiate } from '../src/runtime/scripts';
import type { Actor, GameApi } from '../src/runtime/api';
import type { Scene, Vec3 } from '../src/core/schema';

// ---------- a stand-in engine, just enough for the script ----------

function fakeMaterial() {
  return { emissive: { set() { /* glow */ } }, diffuseMap: null as unknown, emissiveMap: null as unknown, update() { /* noop */ } };
}

class FakeActor {
  dead = false;
  pos: Vec3; scl: Vec3 = [1, 1, 1]; rot: Vec3 = [0, 0, 0]; color = '#FFFFFF';
  built: { visual: null; entity: { render: { meshInstances: Array<{ material: ReturnType<typeof fakeMaterial> }> }; camera?: { fov: number } }; obj: { render: { material: { color: string } } } };
  constructor(public name: string, at: Vec3 = [0, 0, 0], camera = false) {
    this.pos = [...at] as Vec3;
    this.built = { visual: null, entity: { render: { meshInstances: [{ material: fakeMaterial() }] }, ...(camera ? { camera: { fov: 50 } } : {}) }, obj: { render: { material: { color: '#22D3EE' } } } };
  }
  get entity() { return this.built.entity; }
  get position(): Vec3 { return [...this.pos] as Vec3; }
  setPosition(x: number, y: number, z: number) { this.pos = [x, y, z]; }
  setScale(x: number, y = x, z = x) { this.scl = [x, y, z]; }
  setRotation(x: number, y: number, z: number) { this.rot = [x, y, z]; }
  setColor(hex: string) { this.color = hex; }
  destroy() { this.dead = true; }
}

function fakeGame(pick: <T>(list: T[]) => T, mode: 'play' | 'preview' | null = null) {
  /** The game feed as the script sees it (game.feed): null outside a feed; over() calls are counted. */
  const feed = { mode, overs: 0 };
  const vars = new Map<string, number | string | boolean>([['bestScore', 0]]);
  let time = 0;
  let waits: Array<{ at: number; fn: () => void }> = [];
  const spawned: FakeActor[] = [];
  const scenes: string[] = [];
  const pulses: unknown[] = [];
  const camera = new FakeActor('Camera', [0, 19.5, 11.6], true);
  const game = {
    camera, screen: { width: 390, height: 844 },
    get: (n: string) => vars.get(n),
    set: (n: string, v: number | string | boolean) => { vars.set(n, v); },
    add: (n: string, d: number) => { const v = Number(vars.get(n) ?? 0) + d; vars.set(n, v); return v; },
    pick, random: (a = 0, b = 1) => (a + b) / 2,
    spawn: (name: string, at?: Vec3) => { const a = new FakeActor(name, at); spawned.push(a); return a; },
    byTag: (tag: string) => (tag === 'rim' ? [new FakeActor('Rim')] : []),
    wait: (s: number, fn: () => void) => { waits.push({ at: time + s, fn }); },
    tween: (a: FakeActor, to: { position?: Vec3; scale?: number | Vec3; rotation?: Vec3 }, _s: number, opts: { then?: () => void } = {}) => {
      if (to.position) a.setPosition(...to.position);
      if (to.scale !== undefined) { const s = typeof to.scale === 'number' ? [to.scale, to.scale, to.scale] as Vec3 : to.scale; a.setScale(...s); }
      if (to.rotation) a.setRotation(...to.rotation);
      opts.then?.();
    },
    sound() { /* quiet */ }, vibrate() { /* quiet */ }, shake() { /* quiet */ }, flash() { /* quiet */ },
    burst() { /* quiet */ }, popText() { /* quiet */ },
    postPulse: (add: unknown) => { pulses.push(add); },
    setPost: (p: unknown) => { pulses.push(p); },
    goToScene: (name: string) => { scenes.push(name); },
    feed: { get mode() { return feed.mode; }, over: () => { feed.overs++; }, level() { /* levels */ }, score() { /* live score */ }, event() { /* events */ } },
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
  return { game: game as unknown as GameApi, vars, spawned, scenes, pulses, advance, feed };
}

interface PieceState { slot: number; shape: number[][]; blocks: FakeActor[]; w: number; h: number; dim: boolean; color: string }
interface BurstState { grid: Array<Array<{ block: FakeActor; color: string } | null>>; tray: Array<PieceState | null>; lift: number; over: boolean; target: number[] | null }

function startGame(pick: <T>(list: T[]) => T, mode: 'play' | 'preview' | null = null) {
  const compiled = compileScript({ source: BLOCK_BURST_SOURCE, from: 'developer', lang: 'js', name: 'Block Burst' });
  expect(compiled.error).toBeUndefined();
  const f = fakeGame(pick, mode);
  const board = new FakeActor('Board', [0, -0.32, -1.5]);
  const inst = instantiate(board as unknown as Actor, f.game, 'Block Burst', compiled.behaviours[0].def, { lift: 1.8 }, { id: 'b', kind: 'script', ref: 's', name: 'Block Burst', settings: {}, on: true });
  inst.start?.();
  f.advance(2);
  const st = inst.settings as unknown as BurstState;
  /** Drags the piece in a tray slot so its first block lands on cell (c, r). */
  const drag = (slot: number, c: number, r: number) => {
    inst.on?.('pointerDown', { x: 0, y: 0, world: [[-2.9, 0, 2.9][slot], 0, 4.4] });
    inst.on?.('pointerMove', { x: 0, y: 0, world: [-3.5 + c, 0, -5 + r + st.lift] });
    const target = st.target;
    inst.on?.('pointerUp', { x: 0, y: 0 });
    f.advance(1.5);
    return target;
  };
  return { f, st, inst, drag };
}

// ---------- tests ----------

describe('post effects in the project format', () => {
  it('are off by default and for scenes saved before they existed', () => {
    expect(POST_DEFAULTS.enabled).toBe(false);
    const s = newScene('Old', '3d');
    expect(s.post).toBeUndefined();
    expect(resolvePost(s)).toBeNull();
    const legacy = JSON.parse(JSON.stringify(newProject('Legacy', '3d'))) as { scenes: Array<Partial<Scene>> };
    for (const sc of legacy.scenes) { delete sc.post; expect(resolvePost(sc as Scene)).toBeNull(); }
    expect(resolvePost({ post: { ...POST_DEFAULTS, bloom: 1 } })).toBeNull(); // present but not enabled
  });

  it('fill missing fields from the defaults when switched on', () => {
    const partial = { post: { enabled: true, bloom: 0.9 } as unknown as Scene['post'] };
    const r = resolvePost(partial)!;
    expect(r.bloom).toBe(0.9);
    expect(r.vignette).toBe(POST_DEFAULTS.vignette);
    expect(r.saturation).toBe(POST_DEFAULTS.saturation);
  });

  it('presets give every setting', () => {
    for (const p of Object.values(POST_PRESETS)) {
      for (const k of ['bloom', 'bloomThreshold', 'vignette', 'saturation', 'contrast', 'brightness', 'fringing', 'sharpen'] as const) expect(typeof p.settings[k]).toBe('number');
    }
  });

  it('are opt-in per example scene: Block Burst turns them on everywhere, and what is on resolves', () => {
    for (const ex of EXAMPLES) {
      const p = ex.make();
      const on = p.scenes.filter((s) => s.post?.enabled).length;
      if (ex.id === 'blockburst') expect(on).toBe(p.scenes.length);
      for (const s of p.scenes) expect(resolvePost(s) !== null, `${ex.id} · ${s.name}`).toBe(!!s.post?.enabled);
    }
  });
});

describe('Block Burst 3D project', () => {
  it('is a 3D game with a board, templates, neon rims and a perspective camera', () => {
    const p = blockBurstProject();
    expect(p.mode).toBe('3d');
    expect(p.scenes.map((s) => s.name)).toEqual(['Main menu', 'Play', 'Game over']);
    const play = p.scenes.find((s) => s.name === 'Play')!;
    const names = play.objects.map((o) => o.name);
    for (const n of ['Board', 'Cell', 'Block', 'Tray', 'Camera', 'Sun light']) expect(names).toContain(n);
    expect(play.objects.filter((o) => o.tags.includes('rim')).length).toBeGreaterThanOrEqual(4);
    const cam = play.objects.find((o) => o.camera?.main)!;
    expect(cam.camera!.ortho).toBe(false);
    expect(cam.camera!.far).toBeGreaterThan(400); // past the sky dome
    const board = play.objects.find((o) => o.name === 'Board')!;
    expect(board.behaviours[0].kind).toBe('script');
    expect(play.objects.find((o) => o.name === 'Block')!.render!.material!.texture).toBeTruthy();
    expect(play.post?.enabled && play.post.bloom > 0).toBe(true);
    // The old flat 2D version is gone.
    expect(p.scenes.every((s) => (s.mode ?? p.mode) === '3d')).toBe(true);
  });
});

describe('Block Burst 3D script, headless', () => {
  it('deals three pieces, places them and bursts a full row', () => {
    const { f, st, drag } = startGame((list) => list[0]); // every piece is a single block
    expect(st.tray.every(Boolean)).toBe(true);
    for (let c = 0; c < 8; c++) {
      const slot = st.tray.findIndex(Boolean);
      expect(drag(slot, c, 0)).toEqual([c, 0]);
      if (c < 7) expect(st.grid[0][c]).not.toBeNull();
    }
    expect(st.grid[0].every((x) => x === null)).toBe(true);
    expect(f.vars.get('lines')).toBe(1);
    expect(Number(f.vars.get('score'))).toBeGreaterThanOrEqual(8 + 10);
    expect(f.pulses.length).toBeGreaterThan(0); // the bloom pulse
  });

  it('sends a piece back to the tray when dropped off the board', () => {
    const { st, drag } = startGame((list) => list[0]);
    expect(drag(1, 20, 20)).toBeNull();
    expect(st.tray[1]).not.toBeNull();
  });

  it('ends the game when no piece fits and saves the best score', () => {
    const { f, st, drag } = startGame((list) => list[0]);
    // Two lone free cells in every row and column: no line is full, no 2-block piece fits.
    const free = new Set<number>();
    for (let r = 0; r < 8; r++) { free.add(r * 8 + (3 * r) % 8); free.add(r * 8 + (3 * r + 4) % 8); }
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (!free.has(r * 8 + c)) st.grid[r][c] = { block: new FakeActor('Block'), color: '#4F7CFF' };
    const make = (piece: PieceState, shape: number[][]) => { piece.shape = shape; piece.blocks = shape.map(() => new FakeActor('Block')); piece.w = Math.max(...shape.map((s) => s[0])) + 1; piece.h = Math.max(...shape.map((s) => s[1])) + 1; };
    make(st.tray[1]!, [[0, 0], [1, 0]]);
    make(st.tray[2]!, [[0, 0], [0, 1]]);
    expect(drag(0, 0, 0)).toEqual([0, 0]);
    expect(st.over).toBe(true);
    f.advance(3);
    expect(f.scenes).toEqual(['Game over']);
    expect(f.vars.get('bestScore')).toBe(f.vars.get('score'));
    expect(f.vars.get('newBest')).toBe(true);
  });

  it('runs its per-frame update while dragging without errors', () => {
    const { st, inst } = startGame((list) => list[0]);
    inst.on?.('pointerDown', { x: 0, y: 0, world: [-2.9, 0, 4.4] });
    inst.on?.('pointerMove', { x: 0, y: 0, world: [0, 0, 0] });
    expect(st.target).not.toBeNull();
    for (let i = 0; i < 30; i++) inst.update?.(1 / 60);
  });
});

describe('Block Burst in a game feed', () => {
  let k = 0;
  const cycle = <T>(list: T[]) => list[(k++ * 7) % list.length];
  /** Frames of 1/60 s: the script's update and the waits that come due. */
  const run = (g: ReturnType<typeof startGame>, seconds: number) => { for (let i = 0; i < Math.round(seconds * 60); i++) { g.inst.update?.(1 / 60); g.f.advance(1 / 60); } };
  const tap = (g: ReturnType<typeof startGame>, w: number[], cancelled = false) => {
    g.inst.on?.('pointerDown', { x: 0, y: 0, world: w });
    g.inst.on?.('pointerUp', { x: 0, y: 0, world: w, ...(cancelled ? { cancelled: true } : {}) });
  };
  const filled = (st: BurstState) => st.grid.flat().filter(Boolean).length;

  it('the preview card plays itself: pieces land and lines clear with no touches, and touches are ignored', () => {
    const g = startGame(cycle, 'preview');
    const st = g.st as BurstState & { bot: unknown; botWait: number; drag: unknown };
    st.botWait = 99;
    tap(g, [-2.9, 0, 4.4]);
    expect(st.drag).toBeNull();
    st.botWait = 0;
    let placed = 0, last = filled(st), lines = 0;
    for (let s = 0; s < 40 * 4 && !st.over; s++) {
      run(g, 0.25);
      const now = filled(st);
      if (now > last) placed++;
      if (now < last) lines++;
      last = now;
    }
    expect(placed).toBeGreaterThan(15);
    expect(lines).toBeGreaterThan(1);
  });

  it('a tap picks a piece and a tap on the board puts it there; a release the feed took puts it back', () => {
    const g = startGame(cycle, 'play');
    const st = g.st as BurstState & { drag: PieceState | null };
    const piece = st.tray[1]!;
    tap(g, [0, 0, 4.4], true);
    expect(st.drag).toBeNull();
    tap(g, [0, 0, 4.4]);
    expect(st.drag).toBe(piece);
    // Centred on cell (3, 2).
    tap(g, [-3.5 + 3 + (piece.w - 1) / 2, 0, -5 + 2 + (piece.h - 1) / 2]);
    g.f.advance(1.5);
    expect(st.drag).toBeNull();
    for (const [x, y] of piece.shape) expect(st.grid[2 + y][3 + x]).toBeTruthy();
  });

  it('no moves left ends the run through the feed instead of the Game over scene', () => {
    const { f, st, drag } = startGame((list) => list[0], 'play');
    // Two lone free cells in every row and column: no line is full, no 2-block piece fits.
    const free = new Set<number>();
    for (let r = 0; r < 8; r++) { free.add(r * 8 + (3 * r) % 8); free.add(r * 8 + (3 * r + 4) % 8); }
    for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (!free.has(r * 8 + c)) st.grid[r][c] = { block: new FakeActor('Block'), color: '#4F7CFF' };
    const make = (piece: PieceState, shape: number[][]) => { piece.shape = shape; piece.blocks = shape.map(() => new FakeActor('Block')); piece.w = Math.max(...shape.map((s) => s[0])) + 1; piece.h = Math.max(...shape.map((s) => s[1])) + 1; };
    make(st.tray[1]!, [[0, 0], [1, 0]]);
    make(st.tray[2]!, [[0, 0], [0, 1]]);
    expect(drag(0, 0, 0)).toEqual([0, 0]);
    expect(st.over).toBe(true);
    f.advance(3);
    expect(f.feed.overs).toBe(1);
    expect(f.scenes).toEqual([]);
  });

  it('the gallery example carries its feed setup: Play at once, its own demo, the script ends the run', () => {
    const p = EXAMPLES.find((e) => e.id === 'blockburst')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play' }, preview: { scene: 'Play', autoplay: 'none' }, score: 'score' });
    expect(BLOCK_BURST_SOURCE).toMatch(/game\.feed\.over\(\)/);
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
