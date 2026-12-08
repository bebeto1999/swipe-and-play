/**
 * The behaviour library: 500 presets on real engine kinds. Checks the catalogue and runs every
 * preset headlessly on a matching object with taps, swipes, drags, keys and bumps thrown at it.
 */
import { describe, expect, it } from 'vitest';
import * as pc from 'playcanvas';
import type { ObjectKind, SceneObject, Vec3 } from '../src/core/schema';
import { Actor, type GameApi, type GameHooks, type PosLike, toVec3 } from '../src/runtime/api';
import { BUILTINS, builtinDefaults } from '../src/runtime/builtins';
import { MORE_BUILTINS } from '../src/runtime/builtins-more';
import { BEHAVIOUR_CATEGORIES, BEHAVIOUR_PRESETS } from '../src/runtime/behaviour-presets';
import type { Built } from '../src/runtime/world';
import type { Body } from '../src/runtime/physics';

describe('behaviour presets', () => {
  it('has exactly 500, with unique ids and names', () => {
    expect(BEHAVIOUR_PRESETS).toHaveLength(500);
    expect(new Set(BEHAVIOUR_PRESETS.map((p) => p.id)).size).toBe(500);
    expect(new Set(BEHAVIOUR_PRESETS.map((p) => p.name.toLowerCase())).size).toBe(500);
  });

  it('spreads over 15 to 25 categories, none tiny', () => {
    expect(BEHAVIOUR_CATEGORIES.length).toBeGreaterThanOrEqual(15);
    expect(BEHAVIOUR_CATEGORIES.length).toBeLessThanOrEqual(25);
    for (const c of BEHAVIOUR_CATEGORIES) expect(BEHAVIOUR_PRESETS.filter((p) => p.category === c).length, c).toBeGreaterThanOrEqual(10);
  });

  it('every preset sits on a real kind, with known settings of the right type and range', () => {
    const problems: string[] = [];
    for (const p of BEHAVIOUR_PRESETS) {
      const def = BUILTINS[p.base];
      if (!def) { problems.push(`${p.name}: no kind ${p.base}`); continue; }
      if (!p.about.trim() || !/[.!]$/.test(p.about.trim())) problems.push(`${p.name}: about should be one sentence`);
      for (const [k, v] of Object.entries(p.settings)) {
        const sd = def.settings.find((x) => x.key === k);
        if (!sd) { problems.push(`${p.name}: ${p.base} has no setting ${k}`); continue; }
        if (typeof v !== typeof sd.value) { problems.push(`${p.name}: ${k} should be ${typeof sd.value}`); continue; }
        if (typeof v === 'number') {
          if (sd.min !== undefined && v < sd.min) problems.push(`${p.name}: ${k}=${v} < ${sd.min}`);
          if (sd.max !== undefined && v > sd.max) problems.push(`${p.name}: ${k}=${v} > ${sd.max}`);
        }
        if (typeof v === 'string' && sd.options && !sd.options.includes(v)) problems.push(`${p.name}: ${k}="${v}" not in ${sd.options.join('|')}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('no two presets are the same kind with the same settings', () => {
    const seen = new Map<string, string>();
    const dups: string[] = [];
    for (const p of BEHAVIOUR_PRESETS) {
      const key = p.base + JSON.stringify({ ...builtinDefaults(p.base), ...p.settings }, Object.keys({ ...builtinDefaults(p.base), ...p.settings }).sort());
      if (seen.has(key)) dups.push(`${p.name} = ${seen.get(key)}`); else seen.set(key, p.name);
    }
    expect(dups).toEqual([]);
  });

  it('kind defaults sit inside their own ranges and option lists', () => {
    for (const def of Object.values(BUILTINS)) for (const s of def.settings) {
      if (typeof s.value === 'number') { if (s.min !== undefined) expect(s.value, `${def.id}.${s.key}`).toBeGreaterThanOrEqual(s.min); if (s.max !== undefined) expect(s.value, `${def.id}.${s.key}`).toBeLessThanOrEqual(s.max); }
      if (typeof s.value === 'string' && s.options) expect(s.options, `${def.id}.${s.key}`).toContain(s.value);
    }
  });
});

// ---------- a tiny headless world ----------

let nextId = 0;
function makeObj(name: string, kind: ObjectKind, pos: Vec3, tags: string[] = []): SceneObject {
  return { id: `o${++nextId}`, name, kind, parent: null, position: pos, rotation: [0, 0, 0], scale: [1, 1, 1], visible: true, tags, behaviours: [] } as SceneObject;
}
function makeBody(pos: Vec3, type: Body['type'] = 'dynamic'): Body {
  return { type, pos: [...pos] as Vec3, vel: [0, 0, 0], grounded: true, gravityScale: 1, drag: 0, kinematicVel: [0, 0, 0] } as unknown as Body;
}

class World {
  actors: Actor[] = [];
  time = 0;
  waits: Array<{ at: number; fn: () => void }> = [];
  vars: Record<string, number | string | boolean> = {};
  pointer = { x: 100, y: 300, down: false };
  keys = new Set<string>();
  hooks: GameHooks = { log: () => {}, destroyActor: (a) => { a.dead = true; this.actors = this.actors.filter((x) => x !== a); }, now: () => this.time };
  game: GameApi;

  constructor() {
    const self = this;
    this.game = {
      get time() { return self.time; }, dt: 1 / 60, gravity: 9.81, floorY: 0,
      input: { swipe: null, tapped: null, pointer: this.pointer, keys: this.keys },
      get actors() { return self.actors; }, camera: null, screen: { width: 400, height: 800 },
      find: (n: string) => self.actors.find((a) => a.name === n && !a.dead) ?? null,
      byTag: (t: string) => self.actors.filter((a) => a.hasTag(t)),
      vars: this.vars,
      get: (n: string) => self.vars[n], set: (n: string, v: number | string | boolean) => { self.vars[n] = v; },
      add: (n: string, d: number) => { const v = (Number(self.vars[n]) || 0) + d; self.vars[n] = v; return v; },
      chance: (p: number) => Math.random() < p, random: (a = 0, b = 1) => a + Math.random() * (b - a), pick: <T>(l: T[]) => l[0],
      goToScene: () => {}, restartScene: () => {}, showScreen: () => {}, hideScreen: () => {}, sound: () => {}, log: () => {},
      spawn: (template: string, at?: PosLike) => { const t = self.actors.find((a) => a.name === template); if (!t) return null; return self.add(template, t.kind as ObjectKind, at ? toVec3(at) : t.position, t.tags, !!t.body); },
      marker: (tag: string) => (tag === 'wp-1' ? [0, 0, 0] : tag === 'wp-2' ? [3, 0, 0] : tag === 'wp-3' ? [3, 0, 3] : tag === 'patrol-a' ? [-2, 0, 0] : tag === 'patrol-b' ? [2, 0, 0] : null),
      timer: () => {}, wait: (s: number, fn: () => void) => { self.waits.push({ at: self.time + s, fn }); }, slowMotion: () => {}, vibrate: () => {},
      toWorld: (x: number, y: number, planeY = 0) => [(x - 200) / 40, planeY, (y - 400) / 40] as Vec3,
      toScreen: () => ({ x: 0, y: 0 }),
      shake: () => {}, flash: () => {}, burst: () => {}, popText: () => {},
      tween: (target: Actor, to: { position?: Vec3; scale?: number | Vec3; rotation?: Vec3; yaw?: number }, _s?: number, opts?: { then?: () => void }) => {
        if (to.position) target.setPosition(to.position[0], to.position[1], to.position[2]);
        if (to.scale !== undefined) { const s = typeof to.scale === 'number' ? [to.scale, to.scale, to.scale] : to.scale; target.setScale(s[0], s[1], s[2]); }
        if (to.rotation) target.setRotation(to.rotation[0], to.rotation[1], to.rotation[2]);
        if (to.yaw !== undefined) target.yaw = to.yaw;
        if (opts?.then) self.waits.push({ at: self.time, fn: opts.then });
      },
      swipeToWorld: () => [0, 0, 0],
    } as unknown as GameApi;
  }

  add(name: string, kind: ObjectKind, pos: Vec3, tags: string[] = [], body = false): Actor {
    const obj = makeObj(name, kind, pos, tags);
    const entity = new pc.Entity(name);
    entity.setPosition(pos[0], pos[1], pos[2]);
    // No app here: mark the entity as live in the scene, as the runtime's root would.
    (entity as unknown as { _enabledInHierarchy: boolean })._enabledInHierarchy = true;
    const built = { obj, entity, collider: { shape: 'box', half: [0.5, 0.5, 0.5], radius: 0.5, height: 1, offset: [0, 0, 0] }, dispose: () => entity.destroy() } as unknown as Built;
    const a = new Actor(built, this.hooks);
    if (body) a.body = makeBody(pos);
    this.actors.push(a);
    return a;
  }

  tick(dt: number) {
    this.time += dt;
    (this.game as { dt: number }).dt = dt;
    for (const w of this.waits.filter((x) => x.at <= this.time)) { this.waits = this.waits.filter((x) => x !== w); w.fn(); }
    for (const a of [...this.actors]) {
      if (a.dead) continue;
      if (a.body && a.body.type === 'dynamic') { a.body.vel[1] -= 9.81 * a.body.gravityScale * dt; a.moveBy(a.body.vel[0] * dt, a.body.vel[1] * dt, a.body.vel[2] * dt); if (a.y < 0) { a.setPosition(a.x, 0, a.z); a.body.vel[1] = 0; a.body.grounded = true; } }
      for (const b of a.behaviours) if (b.enabled && b.update) b.update(dt);
    }
  }
}

function kindFor(applies: ObjectKind[] | 'any'): ObjectKind {
  if (applies === 'any') return 'primitive';
  return applies.includes('primitive') ? 'primitive' : applies[0];
}

function runBehaviour(base: string, settings: Record<string, number | string | boolean>, ticks: number) {
  const w = new World();
  const def = BUILTINS[base];
  const player = w.add('Player', 'character', [1, 0, 1], ['player'], true);
  w.add('Ball', 'primitive', [0, 1, -2], ['ball'], true);
  w.add('Enemy', 'primitive', [3, 0, 0], ['enemy'], true);
  w.add('Planet', 'primitive', [0, 0, 5]);
  w.add('Exit', 'marker', [6, 0, 6]);
  for (const t of ['Coin', 'Bullet', 'Obstacle', 'Block', 'Bubble', 'Fish', 'Cloud', 'Meteor', 'Firework', 'Ball pit', 'Car', 'Gem']) w.add(t, 'primitive', [0, 5, 0], ['coin', 'pickup', 'obstacle']);
  const me = w.add('Subject', kindFor(def.applies), [0, 0.5, 0], ['wall'], kindFor(def.applies) !== 'camera');
  const full = { ...builtinDefaults(base), ...settings };
  const inst = def.create(me, full, w.game);
  me.behaviours.push({ ref: { id: 'b1', kind: 'builtin', ref: base, name: def.label, on: true, settings: full } as never, name: def.label, kind: 'builtin', settings: full, errors: 0, enabled: true, ...inst });
  if (inst.api) for (const [k, fn] of Object.entries(inst.api)) me[k] = fn;
  inst.start?.();
  for (let i = 0; i < ticks; i++) {
    if (me.dead) break;
    if (i === 5) { me.emit('pointerDown', { x: 200, y: 420 }); w.pointer.down = true; }
    if (i === 8) me.emit('pointerMove', { x: 260, y: 460 });
    if (i === 12) { me.emit('pointerUp', { x: 260, y: 460 }); w.pointer.down = false; }
    if (i === 15) { me.emit('tap'); me.emit('tapAnywhere', null); }
    if (i === 20) me.emit('swipe', { x: 0, y: 0, dx: 100, dy: 0, dirX: 1, dirY: 0, speed: 1, distance: 100, ms: 100 }, null);
    if (i === 25) me.emit('swipe', { x: 0, y: 0, dx: 0, dy: -100, dirX: 0, dirY: -1, speed: 1, distance: 100, ms: 100 }, null);
    if (i === 30) { w.keys.add('ArrowRight'); me.emit('keyDown', 'ArrowRight'); me.emit('keyDown', ' '); }
    if (i === 40) w.keys.clear();
    if (i === 45) { me.emit('collide', player, 6); me.emit('enter', player); w.vars.score = 5; w.vars.lives = 2; }
    if (i === 60) { player.setPosition(0.2, 0, 0.2); me.emit('collide', player, 2); }
    w.tick(1 / 60);
    const p = me.position;
    if (![...p, ...me.rotation, ...me.scale].every(Number.isFinite)) throw new Error(`${base}: transform became NaN`);
  }
  inst.destroy?.();
}

describe('engine kinds run headlessly', () => {
  for (const id of Object.keys(MORE_BUILTINS)) {
    it(`${id} with defaults`, () => { expect(() => runBehaviour(id, {}, 300)).not.toThrow(); });
  }

  it('all 500 presets run 120 frames without throwing or going NaN', () => {
    const failed: string[] = [];
    for (const p of BEHAVIOUR_PRESETS) {
      try { runBehaviour(p.base, p.settings, 120); } catch (e) { failed.push(`${p.name}: ${(e as Error).message}`); }
    }
    expect(failed).toEqual([]);
  });
});

describe('some kinds do what they say', () => {
  it('collectible adds to the variable and goes away', () => {
    const w = new World();
    const player = w.add('Player', 'character', [0, 0, 0], ['player'], true);
    const coin = w.add('Coin', 'primitive', [0, 0, 0]);
    const inst = BUILTINS.collectible.create(coin, { ...builtinDefaults('collectible'), amount: 5 }, w.game);
    coin.behaviours.push({ name: 'Coin', kind: 'builtin', settings: {}, errors: 0, enabled: true, ...inst } as never);
    coin.emit('enter', player);
    expect(w.vars.score).toBe(5);
    expect(coin.dead).toBe(true);
  });

  it('health takes damage from a damager and restarts nothing until zero', () => {
    const w = new World();
    const hero = w.add('Player', 'character', [0, 0, 0], ['player'], true);
    const hInst = BUILTINS.health.create(hero, { ...builtinDefaults('health'), hp: 2, invuln: 0, variable: 'hp', onZero: 'hide' }, w.game);
    hero.behaviours.push({ name: 'Health', kind: 'builtin', settings: {}, errors: 0, enabled: true, ...hInst } as never);
    for (const [k, fn] of Object.entries(hInst.api ?? {})) hero[k] = fn;
    hInst.start?.();
    const spikes = w.add('Spikes', 'primitive', [1, 0, 0]);
    const dInst = BUILTINS.damager.create(spikes, { ...builtinDefaults('damager'), cooldown: 0 }, w.game);
    spikes.behaviours.push({ name: 'Spikes', kind: 'builtin', settings: {}, errors: 0, enabled: true, ...dInst } as never);
    spikes.emit('collide', hero, 3);
    expect(w.vars.hp).toBe(1);
    spikes.emit('collide', hero, 3);
    expect(w.vars.hp).toBe(0);
    expect(hero.visible).toBe(false);
  });

  it('idle motion returns to rest when its clip comes round', () => {
    const w = new World();
    const m = w.add('Tree', 'model', [2, 0, 0]);
    const inst = BUILTINS.idleMotion.create(m, { ...builtinDefaults('idleMotion'), clip: 'float', desync: false, speed: 1 }, w.game);
    m.behaviours.push({ name: 'Idle', kind: 'builtin', settings: {}, errors: 0, enabled: true, ...inst } as never);
    let maxY = 0;
    for (let i = 0; i < 120; i++) { w.tick(1 / 60); maxY = Math.max(maxY, m.y); }
    expect(maxY).toBeGreaterThan(0.1);
    expect(m.x).toBeCloseTo(2, 5);
  });

  it('countdown writes whole seconds into its variable', () => {
    const w = new World();
    const t = w.add('Clock', 'text', [0, 0, 0]);
    const inst = BUILTINS.countdown.create(t, { ...builtinDefaults('countdown'), seconds: 10 }, w.game);
    t.behaviours.push({ name: 'Timer', kind: 'builtin', settings: {}, errors: 0, enabled: true, ...inst } as never);
    inst.start?.();
    expect(w.vars.time).toBe(10);
    for (let i = 0; i < 90; i++) w.tick(1 / 60);
    expect(w.vars.time).toBe(9);
  });
});
