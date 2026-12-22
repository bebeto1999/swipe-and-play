/**
 * Last Squad: the project is a valid 3D game wired the way the squad script expects (gate pairs
 * whose Gate settings match their labels, wave markers, a boss, a following camera, library hero
 * models), and the battle plays headless against a stand-in engine built from the Battle scene.
 */
import { describe, expect, it } from 'vitest';
import { lastSquadProject, LAST_SQUAD_SOURCE, GATE_SOURCE, WAVE_SOURCE, TEAM_COLOUR_SOURCE } from '../src/examples/lastsquad';
import { EXAMPLES } from '../src/examples';
import { compileScript, instantiate } from '../src/runtime/scripts';
import type { Actor, GameApi } from '../src/runtime/api';
import type { SceneObject, Vec3 } from '../src/core/schema';

// ---------- a stand-in engine, just enough for the scripts ----------

class FakeActor {
  dead = false; hidden = false; clip = ''; ready = true; flashes = 0; text = ''; color = '';
  material: Record<string, unknown> = {};
  pos: Vec3; scl: Vec3; rot: Vec3;
  constructor(public obj: SceneObject, at?: Vec3) {
    this.pos = [...(at ?? obj.position)] as Vec3; this.scl = [...obj.scale] as Vec3; this.rot = [...obj.rotation] as Vec3;
  }
  get name() { return this.obj.name; }
  get tags() { return this.obj.tags; }
  get position(): Vec3 { return [...this.pos] as Vec3; }
  get scale(): Vec3 { return [...this.scl] as Vec3; }
  get x() { return this.pos[0]; } get y() { return this.pos[1]; } get z() { return this.pos[2]; }
  get clips() { return this.obj.kind === 'model' && this.ready ? ['idle', 'walk', 'run'] : []; }
  get entity() { return {}; }
  setPosition(x: number, y: number, z: number) { this.pos = [x, y, z]; }
  setScale(x: number, y = x, z = x) { this.scl = [x, y, z]; }
  setRotation(x: number, y: number, z: number) { this.rot = [x, y, z]; }
  flatDistanceTo(p: Vec3) { return Math.hypot(p[0] - this.pos[0], p[2] - this.pos[2]); }
  play(clip: string) { this.clip = clip; }
  setColor(c: string) { this.color = c; }
  setMaterial(m: Record<string, unknown>) { this.material = m; }
  setText(t: string) { this.text = t; }
  flash() { this.flashes++; }
  setting(behaviour: string, key: string) { return this.obj.behaviours.find((b) => b.name === behaviour)?.settings[key]; }
  destroy() { this.dead = true; }
  hide() { this.hidden = true; } show() { this.hidden = false; }
}

function fakeGame(objects: SceneObject[], vars: Map<string, number | string | boolean>, feedMode: 'play' | 'preview' | null = null) {
  let time = 0;
  let waits: Array<{ at: number; fn: () => void }> = [];
  const actors = objects.map((o) => new FakeActor(o));
  const spawned: FakeActor[] = [];
  const screens: string[] = [];
  const texts: string[] = [];
  const fits: Array<[number, number]> = [];
  const game = {
    camera: null, screen: { width: 390, height: 844 },
    feed: { mode: feedMode },
    fitWidth: (w: number, d: number) => { fits.push([w, d]); },
    postPulse() { /* glow */ },
    get: (n: string) => vars.get(n),
    set: (n: string, v: number | string | boolean) => { vars.set(n, v); },
    add: (n: string, d: number) => { const v = Number(vars.get(n) ?? 0) + d; vars.set(n, v); return v; },
    pick: <T>(l: T[]) => l[Math.floor(l.length / 2)], random: (a = 0, b = 1) => (a + b) / 2, chance: () => false,
    find: (n: string) => actors.find((a) => a.name === n) ?? null,
    byTag: (t: string) => actors.filter((a) => a.tags.includes(t)),
    spawn: (name: string, at?: Vec3) => {
      const tpl = objects.find((o) => o.name === name);
      if (!tpl) return null;
      const a = new FakeActor(tpl, at);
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
    sound() { /* quiet */ }, vibrate() { /* quiet */ }, shake() { /* quiet */ }, flash() { /* quiet */ }, burst() { /* quiet */ }, slowMotion() { /* quiet */ },
    popText: (t: string) => { texts.push(String(t)); },
    showScreen: (n: string) => { screens.push(n); },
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
  return { game: game as unknown as GameApi, actors, spawned, screens, texts, fits, advance };
}

interface Soldier { a: FakeActor; anim: string }
interface Enemy { a: FakeActor; x: number; z: number; hp: number; dead: boolean; running: boolean }
interface SquadState {
  soldiers: Soldier[]; enemies: Enemy[]; pool: Array<{ a: FakeActor; on: boolean }>; ax: number; az: number; tx: number;
  phase: string; bossHp: number; bossMax: number; stopZ: number; pairs: Array<Array<{ amount: number; x: number; z: number; used: boolean }>>;
}

function startBattle(stage = 1, feedMode: 'play' | 'preview' | null = null) {
  const p = lastSquadProject();
  const battle = p.scenes.find((s) => s.name === 'Battle')!;
  const vars = new Map<string, number | string | boolean>(p.variables.map((v) => [v.name, v.value]));
  vars.set('stage', stage);
  const f = fakeGame(battle.objects, vars, feedMode);
  const compiled = compileScript({ source: LAST_SQUAD_SOURCE, from: 'developer', lang: 'js', name: 'Last Squad' });
  expect(compiled.error).toBeUndefined();
  const squadObj = battle.objects.find((o) => o.name === 'Squad')!;
  const squad = f.actors.find((a) => a.name === 'Squad')!;
  const ref = squadObj.behaviours[0];
  const inst = instantiate(squad as unknown as Actor, f.game, 'Last Squad', compiled.behaviours[0].def, ref.settings, ref);
  inst.start?.();
  const st = inst.settings as unknown as SquadState;
  const tick = (seconds: number) => { for (let t = 0; t < seconds; t += 1 / 60) { inst.update?.(1 / 60); f.advance(1 / 60); } };
  /** Holds the squad on one side of the bridge (as if dragged there). */
  const steer = (x: number) => {
    inst.on?.('pointerDown', { x: 0, y: 0, world: [0, 0, 0] });
    inst.on?.('pointerMove', { x: 0, y: 0, world: [x / 1.4 - st.tx / 1.4, 0, 0] });
    inst.on?.('pointerUp', { x: 0, y: 0 });
  };
  return { p, battle, f, st, inst, vars, tick, steer };
}

// ---------- tests ----------

describe('Last Squad project', () => {
  const p = lastSquadProject();
  const battle = p.scenes.find((s) => s.name === 'Battle')!;

  it('is a 3D example with a menu and a battle on a long bridge', () => {
    expect(EXAMPLES.some((e) => e.id === 'lastsquad')).toBe(true);
    expect(p.mode).toBe('3d');
    expect(p.scenes.map((s) => s.name)).toEqual(['Main menu', 'Battle']);
    expect(battle.objects.find((o) => o.name === 'Deck')!.scale[2]).toBeGreaterThan(100);
    expect(battle.post?.enabled).toBe(true);
    expect(battle.post!.bloom).toBeLessThan(0.5);
  });

  it('uses the library rigged hero for soldiers, enemies and the boss, tinted', () => {
    const hero = p.assets.find((a) => a.meta.url === 'library/pack/hero-rigged.glb');
    expect(hero).toBeDefined();
    for (const name of ['Soldier', 'Enemy', 'Boss']) {
      const o = battle.objects.find((x) => x.name === name)!;
      expect(o.kind).toBe('model');
      expect(o.render?.asset).toBe(hero!.id);
      expect(o.render?.material?.color).toMatch(/^#/);
    }
    expect(battle.objects.find((o) => o.name === 'Soldier')!.visible).toBe(false);
    expect(battle.objects.find((o) => o.name === 'Enemy')!.visible).toBe(false);
  });

  it('colours a team through the public API once the model is ready (no reaching into materials)', () => {
    expect(TEAM_COLOUR_SOURCE).not.toMatch(/built|meshInstances|diffuse|findComponents/);
    const compiled = compileScript({ source: TEAM_COLOUR_SOURCE, from: 'ai', lang: 'js', name: 'Team colour' });
    expect(compiled.error, 'the team colour script stays inside the AI API').toBeUndefined();
    const soldier = battle.objects.find((o) => o.name === 'Soldier')!;
    const ref = soldier.behaviours.find((b) => b.name === 'Team colour')!;
    const a = new FakeActor(soldier);
    const inst = instantiate(a as unknown as Actor, {} as GameApi, 'Team colour', compiled.behaviours[0].def, ref.settings, ref);
    inst.start?.();
    expect(a.material).toEqual({});
    inst.on?.('ready');
    expect(a.material).toMatchObject({ glow: soldier.render!.material!.color, glowStrength: 0.45 });
  });

  it('shows live counters in the world, attached to the squad and the boss', () => {
    const squad = battle.objects.find((o) => o.name === 'Squad')!;
    const boss = battle.objects.find((o) => o.name === 'Boss')!;
    const squadLabel = battle.objects.find((o) => o.name === 'Squad count')!;
    const bossLabel = battle.objects.find((o) => o.name === 'Boss hp label')!;
    expect(squadLabel.kind).toBe('text');
    expect(squadLabel.text!.text).toBe('{squad}');
    expect(squadLabel.parent).toBe(squad.id);
    expect(bossLabel.text!.text).toBe('{bossHp}');
    expect(bossLabel.parent).toBe(boss.id);
    const bar = p.screens.find((s) => s.name === 'Boss bar')!.elements.find((e) => e.type === 'bar')!;
    expect(bar).toMatchObject({ bind: 'bossHp', maxVar: 'bossMax' });
    // Tracers and the repeated scenery batch with their look-alikes.
    expect(battle.objects.find((o) => o.name === 'Bullet')!.render?.batch).toBe(true);
    expect(battle.objects.filter((o) => o.name.startsWith('Lamp') && o.render?.batch).length).toBeGreaterThanOrEqual(12);
  });

  it('pairs its gates, and each label says the number in the Gate settings', () => {
    const gates = battle.objects.filter((o) => o.tags.includes('gate'));
    expect(gates.length).toBe(8);
    for (const g of gates) {
      const amount = Number(g.behaviours.find((b) => b.name === 'Gate')!.settings.amount);
      const label = battle.objects.find((o) => o.name === `${g.name} label`)!;
      expect(label.text!.text).toBe(amount >= 0 ? `+${amount}` : `${amount}`);
    }
    expect(battle.objects.filter((o) => o.tags.includes('wave')).length).toBe(4);
    for (const src of [GATE_SOURCE, WAVE_SOURCE]) expect(compileScript({ source: src, from: 'developer', lang: 'js', name: 'x' }).error).toBeUndefined();
  });

  it('lets the Gate setting alone change a gate: colour and label follow it', () => {
    const vars = new Map<string, number | string | boolean>();
    const f = fakeGame(battle.objects, vars);
    const compiled = compileScript({ source: GATE_SOURCE, from: 'developer', lang: 'js', name: 'Gate' });
    const panel = battle.objects.find((o) => o.name === 'Gate 1 L')!;
    const a = f.actors.find((x) => x.name === 'Gate 1 L')!;
    const label = f.actors.find((x) => x.name === 'Gate 1 L label')!;
    const inst = instantiate(a as unknown as Actor, f.game, 'Gate', compiled.behaviours[0].def, { amount: -7 }, panel.behaviours[0]);
    inst.start?.();
    expect(label.text).toBe('-7');
    expect(a.color).toBe('#FF4D5E');
  });

  it('has a camera that follows the camera target', () => {
    const cam = battle.objects.find((o) => o.camera?.main)!;
    const target = battle.objects.find((o) => o.name === 'Camera target')!;
    expect(cam.camera!.follow).toBe(target.id);
  });
});

describe('Last Squad script, headless', () => {
  it('starts with a small squad that marches, runs and steers within the bridge', () => {
    const { st, f, vars, tick, steer } = startBattle();
    expect(st.soldiers.length).toBe(4);
    expect(vars.get('squad')).toBe(4);
    expect(st.pool.length).toBe(30);
    tick(1);
    expect(st.az).toBeLessThan(-4);
    expect(st.soldiers.every((s) => s.a.clip === 'run')).toBe(true);
    expect(f.fits).toEqual([[7.8, 12.4]]); // a portrait phone fits the bridge's width
    expect(f.actors.find((a) => a.name === 'Camera target')!.z).toBeCloseTo(st.az, 5);
    steer(40);
    expect(st.tx).toBeLessThan(2.9);
    expect(st.tx).toBeGreaterThan(1.5);
  });

  it('adds soldiers through a blue gate and removes them through a red one', () => {
    const { st, f, tick, steer } = startBattle();
    steer(-2);           // left: +6
    tick(3.3);           // past the first gate at z -16
    expect(st.soldiers.length).toBe(10);
    expect(f.texts).toContain('+6');
    expect(st.pairs[0].every((g) => g.used)).toBe(true);
    // Fire and the first wave: soldiers shoot, enemies come and fall.
    tick(1);
    expect(st.pool.some((b) => b.on)).toBe(true);
    tick(2.5);
    expect(Number(f.game.get('kills'))).toBeGreaterThan(0);
    expect(st.az).toBeGreaterThan(-42);
    // Second gate on the left is -4.
    const before = st.soldiers.length;
    steer(-2);
    tick(1.5);
    expect(st.az).toBeLessThan(-42);
    expect(st.soldiers.length).toBeLessThanOrEqual(before - 4);
    expect(f.texts).toContain('-4');
  });

  it('loses a soldier for each enemy that reaches the squad, and is lost when none are left', () => {
    const { st, f, tick } = startBattle();
    st.soldiers.splice(1).forEach((s) => s.a.destroy());
    st.pool.forEach((b) => { b.on = true; }); // no free bullets: the squad cannot shoot back
    const enemy = f.game.spawn('Enemy', [st.ax, 0, st.az - 3]) as unknown as FakeActor;
    st.enemies.push({ a: enemy, x: st.ax, z: st.az - 3, hp: 99, dead: false, running: true });
    tick(1);
    expect(st.soldiers.length).toBe(0);
    expect(st.phase).toBe('lost');
    tick(2);
    expect(f.screens).toContain('Defeated');
  });

  it('stops at the boss, shows his bar, and wins with stars when he falls', () => {
    const { st, f, vars, tick } = startBattle();
    st.az = st.stopZ + 0.5;
    for (const pr of st.pairs) for (const g of pr) g.used = true;
    while (st.soldiers.length < 30) { const a = f.game.spawn('Soldier', [0, 0, st.az]) as unknown as FakeActor; st.soldiers.push({ a, anim: '' }); }
    // A soldier whose model is still loading waits for it before it plays a clip.
    st.soldiers[0].a.ready = false;
    tick(0.2);
    expect(st.soldiers[0].a.clip).toBe('');
    st.soldiers[0].a.ready = true;
    tick(0.05);
    expect(st.phase).toBe('boss');
    expect(f.screens).toContain('Boss bar');
    expect(st.soldiers.every((s) => s.a.clip === 'idle')).toBe(true);
    tick(12);
    expect(st.bossHp).toBe(0);
    const boss = f.actors.find((a) => a.name === 'Boss')!;
    expect(boss.flashes, 'the giant flashes when hit').toBeGreaterThan(5);
    expect(vars.get('bossMax')).toBe(st.bossMax);
    expect(f.actors.find((a) => a.name === 'Boss hp label')!.hidden).toBe(true);
    expect(st.phase).toBe('won');
    expect(f.texts.some((t) => /^-\d+$/.test(t))).toBe(true); // damage numbers
    expect(String(vars.get('stars'))).toMatch(/★/);
    tick(3);
    expect(f.screens).toContain('Victory');
  });

  it('makes later stages harder', () => {
    const one = startBattle(1).st, three = startBattle(3).st;
    expect(three.bossMax).toBeGreaterThan(one.bossMax);
  });
});

describe('Last Squad in a game feed', () => {
  /** Puts the squad in front of a worn-out giant with a full crowd, every gate behind it. */
  const atTheGiant = (b: ReturnType<typeof startBattle>) => {
    const { st, f } = b;
    st.az = st.stopZ + 0.5;
    for (const pr of st.pairs) for (const g of pr) g.used = true;
    while (st.soldiers.length < 30) { const a = f.game.spawn('Soldier', [0, 0, st.az]) as unknown as FakeActor; st.soldiers.push({ a, anim: '' }); }
    st.bossHp = 300;
  };

  it('the preview steers itself through the better gates and topples the giant, ignoring touches', () => {
    const { st, f, inst, tick } = startBattle(1, 'preview');
    // A touch on the card is the feed's (it turns into Play): the squad does not follow it.
    inst.on?.('pointerDown', { x: 0, y: 0, world: [0, 0, 0] });
    inst.on?.('pointerMove', { x: 0, y: 0, world: [3, 0, 0] });
    expect((st as unknown as { drag: unknown }).drag).toBeNull();
    inst.on?.('pointerUp', { x: 0, y: 0 });
    tick(3.3);
    expect(st.soldiers.length).toBe(10);          // through the +6, not the +2
    let t = 0;
    while (st.phase !== 'won' && t < 60) { tick(1); t++; }
    expect(f.texts).toEqual(expect.arrayContaining(['+6', '+10', '+12']));
    expect(f.texts.filter((x) => /^-\d+$/.test(x) && ['-4', '-6', '-8'].includes(x))).toEqual([]);
    expect(st.phase).toBe('won');
    expect(t).toBeLessThan(50);
    tick(3);
    expect(f.screens).toContain('Victory');
    expect(f.game.get('canNext')).toBe(false);    // a preview never goes on to stage 2 (the demo starts again)
  });

  it('a cancelled touch (the feed took the swipe) does not steer', () => {
    const { st, inst } = startBattle(1, 'play');
    const tx = st.tx;
    inst.on?.('pointerDown', { x: 0, y: 0, world: [0, 0, 0] });
    inst.on?.('pointerUp', { x: 0, y: 0, cancelled: true });
    inst.on?.('pointerMove', { x: 0, y: 0, world: [3, 0, 0] });
    expect(st.tx).toBe(tx);
  });

  it('a won stage goes on (canNext) until the third; a lost squad ends the run', () => {
    for (const [stage, next] of [[1, true], [2, true], [3, false]] as const) {
      const b = startBattle(stage, 'play');
      atTheGiant(b);
      b.tick(30);
      expect(b.st.phase).toBe('won');
      expect(b.f.screens).toContain('Victory');
      expect(b.f.game.get('canNext'), `stage ${stage}`).toBe(next);
    }
    const lost = startBattle(2, 'play');
    lost.vars.set('canNext', true);               // left over from the stage before
    lost.inst.start?.();
    expect(lost.vars.get('canNext')).toBe(false);
    // Outside a feed the plain game never touches it.
    const plain = startBattle(1);
    atTheGiant(plain);
    plain.vars.set('canNext', 'untouched');
    plain.tick(30);
    expect(plain.st.phase).toBe('won');
    expect(plain.vars.get('canNext')).toBe('untouched');
  });

  it('the gallery example carries its feed setup', () => {
    const feed = EXAMPLES.find((e) => e.id === 'lastsquad')!.make().settings.feed!;
    expect(feed.play).toEqual({ scene: 'Battle', set: { stage: 1 } });
    expect(feed.preview).toMatchObject({ scene: 'Battle', autoplay: 'none' });
    expect(feed.results).toEqual({ screens: ['Victory', 'Defeated'], next: 'canNext', level: 'stage', addUp: true });
    expect(feed.score).toBe('kills');
    expect(feed.verticalInput).toBe(true); // drag mode since 2026-12-22: the feed holds still while it plays
    const p = lastSquadProject();
    for (const v of ['canNext', 'stage', 'kills']) expect(p.variables.some((x) => x.name === v), v).toBe(true);
    expect(p.scenes.some((s) => s.name === 'Battle')).toBe(true);
    expect(p.screens.filter((s) => ['Victory', 'Defeated'].includes(s.name))).toHaveLength(2);
  });
});
