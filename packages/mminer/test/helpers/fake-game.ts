/**
 * A stand-in engine for running example scripts headless: actors that remember their transform,
 * colour, text and visibility, a game API that records sounds, pop texts and screens, waits that
 * run when the clock passes them and tweens that land at once.
 */
import { compileScript, instantiate } from '../../src/runtime/scripts';
import type { Actor, GameApi } from '../../src/runtime/api';
import type { Vec3 } from '../../src/core/schema';
import { MaskSet, type MaskOptions } from '../../src/runtime/mask';

export class FakeActor {
  pos: Vec3; rot: Vec3 = [0, 0, 0]; scl: Vec3 = [1, 1, 1];
  visible = true; color = ''; opacity = 1; text = ''; dead = false; clip = ''; flashes = 0;
  tags: string[];
  constructor(public name: string, at: Vec3 = [0, 0, 0], tags: string[] = []) { this.pos = [...at] as Vec3; this.tags = tags; }
  get position(): Vec3 { return [...this.pos] as Vec3; }
  set position(v: Vec3) { this.pos = [...v] as Vec3; }
  get x() { return this.pos[0]; } get y() { return this.pos[1]; } get z() { return this.pos[2]; }
  get scale(): Vec3 { return [...this.scl] as Vec3; }
  get rotation(): Vec3 { return [...this.rot] as Vec3; }
  get yaw() { return this.rot[1]; } set yaw(v: number) { this.rot[1] = v; }
  setPosition(x: number, y: number, z: number) { this.pos = [x, y, z]; }
  /** Hierarchy is not simulated: local transforms are kept apart from the world ones. */
  lpos: Vec3 = [0, 0, 0]; lrot: Vec3 = [0, 0, 0];
  get localPosition(): Vec3 { return [...this.lpos] as Vec3; }
  setLocalPosition(x: number, y: number, z: number) { this.lpos = [x, y, z]; }
  get localRotation(): Vec3 { return [...this.lrot] as Vec3; }
  setLocalRotation(x: number, y: number, z: number) { this.lrot = [x, y, z]; }
  moveBy(dx: number, dy: number, dz: number) { this.pos = [this.pos[0] + dx, this.pos[1] + dy, this.pos[2] + dz]; }
  setRotation(x: number, y: number, z: number) { this.rot = [x, y, z]; }
  quat: [number, number, number, number] = [0, 0, 0, 1];
  setQuaternion(x: number, y: number, z: number, w: number) { this.quat = [x, y, z, w]; }
  setScale(x: number, y?: number, z?: number) { this.scl = [x, y ?? x, z ?? x]; }
  show() { this.visible = true; }
  hide() { this.visible = false; }
  setColor(c: string) { this.color = c; }
  setOpacity(a: number) { this.opacity = a; }
  setText(t: string | number) { this.text = String(t); }
  setMaterial() { /* looks only */ }
  setLight() { /* looks only */ }
  flash() { this.flashes++; }
  play(clip: string) { this.clip = clip; }
  destroy() { this.dead = true; this.visible = false; }
  hasTag(t: string) { return this.tags.includes(t); }
  clearTrail() { /* looks only */ }
  attachTo() { /* hierarchy is not simulated */ }
  faceTowards() { /* looks only */ }
  distanceTo(p: FakeActor | Vec3) { const q = Array.isArray(p) ? p : p.position; return Math.hypot(q[0] - this.x, q[1] - this.y, q[2] - this.z); }
  /** Sprite size (width, height) for the paintable masks below; tests set it like the scene's sprite. */
  size: [number, number] = [1, 1];
  maskSet: MaskSet | null = null;
  private maskFrame() {
    const self = this;
    return { get width() { return self.size[0]; }, get height() { return self.size[1]; }, toLocal: (p: Vec3): [number, number] => [(p[0] - self.pos[0]) / (self.scl[0] || 1), (p[1] - self.pos[1]) / (self.scl[1] || 1)], scale: (): [number, number] => [self.scl[0], self.scl[1]] };
  }
  setMask(o: MaskOptions = {}) { if (Number(o.width) > 0 && Number(o.height) > 0) this.size = [Number(o.width), Number(o.height)]; (this.maskSet ??= new MaskSet(this.maskFrame())).set(o); return String(o.layer ?? 'dirt'); }
  rubMask(p: Vec3 | FakeActor, r: number, strength = 1, layer?: string) { return this.maskSet ? this.maskSet.brush(Array.isArray(p) ? p : p.position, r, strength, true, layer) : 0; }
  paintMask(p: Vec3 | FakeActor, r: number, strength = 1, layer?: string) { return this.maskSet ? this.maskSet.brush(Array.isArray(p) ? p : p.position, r, strength, false, layer) : 0; }
  maskLeft(layer?: string) { return this.maskSet ? this.maskSet.left(layer) : 0; }
  clearMask(layer?: string) { this.maskSet?.clear(layer); }
  removeMask(layer?: string) { this.maskSet?.remove(layer); }
  get masks() { return this.maskSet ? this.maskSet.names() : []; }
}

export interface FakeGame {
  game: GameApi & Record<string, unknown>;
  vars: Map<string, number | string | boolean>;
  named: Map<string, FakeActor>;
  spawned: FakeActor[];
  sounds: string[];
  texts: string[];
  screens: Set<string>;
  scene: { go: string | null; restarts: number };
  /** The game feed as the scripts see it (game.feed): set `mode` to 'play' or 'preview' to run in a feed; the calls are recorded. */
  feed: { mode: 'play' | 'preview' | null; overs: Array<number | undefined>; levels: Array<{ n: number; score?: number }>; scores: number[]; events: string[] };
  /** Moves the clock on and runs the waits that came due. */
  advance(dt: number): void;
  /** The wall clock (game.now, seconds), the away time a launch reports and how often game.save ran. */
  clock: { now: number; away: number; savedAt: number; saves: number };
  readonly time: number;
}

export function fakeGame(vars: Record<string, number | string | boolean> = {}, screen = { width: 390, height: 844 }): FakeGame {
  const v = new Map<string, number | string | boolean>(Object.entries(vars));
  const named = new Map<string, FakeActor>();
  const spawned: FakeActor[] = [];
  const sounds: string[] = [], texts: string[] = [];
  const screens = new Set<string>();
  const scene = { go: null as string | null, restarts: 0 };
  const feed = { mode: null as 'play' | 'preview' | null, overs: [] as Array<number | undefined>, levels: [] as Array<{ n: number; score?: number }>, scores: [] as number[], events: [] as string[] };
  let time = 0;
  let waits: Array<{ at: number; fn: () => void }> = [];
  const clock = { now: 1_800_000_000, away: 0, savedAt: 0, saves: 0 };
  const camera = new FakeActor('Camera', [0, 0, 10]);
  named.set('Camera', camera);
  const game = {
    get time() { return time; },
    get dt() { return 1 / 60; },
    screen,
    camera,
    input: { pointer: { x: 0, y: 0, down: false }, keys: new Set<string>(), swipe: null },
    get actors() { return [...named.values(), ...spawned]; },
    vars: new Proxy({}, { get: (_t, k) => v.get(String(k)), set: (_t, k, val) => { v.set(String(k), val); return true; } }),
    get: (n: string) => v.get(n),
    set: (n: string, val: number | string | boolean) => { v.set(n, val); },
    add: (n: string, d: number) => { const x = Number(v.get(n) ?? 0) + d; v.set(n, x); return x; },
    find: (n: string) => named.get(n) ?? spawned.find((a) => a.name === n && !a.dead) ?? null,
    byTag: (t: string) => [...named.values(), ...spawned].filter((a) => a.hasTag(t) && !a.dead),
    spawn: (name: string, at?: Vec3) => { const a = new FakeActor(`${name} ${spawned.length + 1}`, at ?? [0, 0, 0]); spawned.push(a); return a; },
    wait: (s: number, fn: () => void) => { waits.push({ at: time + s, fn }); },
    timer: () => undefined,
    tween: (a: FakeActor, to: { position?: Vec3; scale?: number | Vec3; rotation?: Vec3; yaw?: number }, _s: number, o: { then?: () => void } = {}) => {
      if (!a) return;
      if (to.position) a.pos = [...to.position] as Vec3;
      if (to.scale !== undefined) a.scl = typeof to.scale === 'number' ? [to.scale, to.scale, to.scale] : [...to.scale] as Vec3;
      if (to.rotation) a.rot = [...to.rotation] as Vec3;
      if (to.yaw !== undefined) a.rot[1] = to.yaw;
      o.then?.();
    },
    sound: (n: string) => { sounds.push(n); },
    note: (pitch: string | number) => { sounds.push(`note:${pitch}`); },
    popText: (t: string) => { texts.push(String(t)); },
    burst: () => undefined, shake: () => undefined, flash: () => undefined, vibrate: () => undefined,
    postPulse: () => undefined, setPost: () => undefined, fitWidth: () => undefined, slowMotion: () => undefined, log: () => undefined,
    showScreen: (n: string) => { screens.add(n); },
    hideScreen: (n: string) => { screens.delete(n); },
    goToScene: (n: string) => { scene.go = n; },
    restartScene: () => { scene.restarts++; },
    random: (a = 0, b = 1) => a + Math.random() * (b - a),
    pick: <T>(list: T[]) => list[Math.floor(Math.random() * list.length)],
    chance: (p: number) => Math.random() < p,
    marker: () => null,
    toScreen: () => ({ x: screen.width / 2, y: screen.height / 2 }),
    toWorld: (x: number, y: number) => [x, 0, y] as Vec3,
    pickAt: () => null,
    now: () => clock.now,
    get savedAt() { return clock.savedAt; },
    get secondsAway() { return clock.away; },
    save: () => { clock.saves++; clock.savedAt = clock.now; },
    feed: {
      get mode() { return feed.mode; },
      score: (n: number) => { if (feed.mode) feed.scores.push(n); },
      level: (n: number, score?: number) => { if (feed.mode === 'play') feed.levels.push({ n, score }); },
      over: (score?: number) => { if (feed.mode) feed.overs.push(score); },
      event: (name: string) => { if (feed.mode) feed.events.push(name); },
    },
  };
  return {
    game: game as unknown as GameApi & Record<string, unknown>, vars: v, named, spawned, sounds, texts, screens, scene,
    clock, feed,
    advance(dt: number) {
      time += dt;
      for (;;) {
        const due = waits.filter((w) => w.at <= time);
        if (!due.length) break;
        waits = waits.filter((w) => w.at > time);
        for (const w of due) w.fn();
      }
    },
    get time() { return time; },
  };
}

/** Compiles a developer script and puts it on a fake actor; returns the instance and its `this`. */
export function runScript(source: string, name: string, f: FakeGame, me: FakeActor, settings: Record<string, number | string | boolean> = {}) {
  const compiled = compileScript({ source, from: 'developer', lang: 'js', name });
  if (compiled.error) throw new Error(compiled.error);
  const def = compiled.behaviours.find((b) => b.name === name)?.def ?? compiled.behaviours[0].def;
  const inst = instantiate(me as unknown as Actor, f.game, name, def, settings, { id: 'b', kind: 'script', ref: 's', name, settings: {}, on: true });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const state = inst.settings as any;
  return { inst, state, start: () => inst.start?.(), update: (dt: number) => inst.update?.(dt), on: (e: string, ...a: unknown[]) => inst.on?.(e, ...a) };
}
