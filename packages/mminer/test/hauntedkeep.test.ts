/**
 * Haunted Keep: the project is a dark portrait 2D game (lit primitives and lit sprites, torch lights,
 * post effects), its rules repair and reinforce the door, warn about it and end the night, and its
 * developer script plays headless against a stand-in engine with the real rule engine beside it: the
 * fiend walks to the door (HP bar and level riding on it) and batters it, crossbows are built,
 * upgraded and shoot, hits flash, nights go up in level, the door can break, torches flicker.
 */
import { describe, expect, it } from 'vitest';
import { hauntedKeepProject, HAUNTED_KEEP_SOURCE, HAUNTED_NIGHTS, HAUNTED_FEED_NIGHTS } from '../src/examples/hauntedkeep';
import { EXAMPLES } from '../src/examples';
import { compileScript, instantiate } from '../src/runtime/scripts';
import { RuleEngine, applyVarAction } from '../src/runtime/rules';
import type { Actor, GameApi } from '../src/runtime/api';
import type { Action, SceneObject, Vec3 } from '../src/core/schema';

// ---------- a stand-in engine ----------

let nextId = 0;
class FakeActor {
  id = `a${nextId++}`;
  dead = false; opacity = 1; clip = ''; hidden = false; text = ''; flashes = 0;
  pos: Vec3; scl: Vec3; rot: Vec3 = [0, 0, 0];
  tags: string[];
  lightNow: { intensity: number } | null = null;
  parent: FakeActor | null = null;
  [k: string]: unknown;
  constructor(public name: string, obj: SceneObject, at?: Vec3) {
    this.pos = [...(at ?? obj.position)] as Vec3;
    this.scl = [...obj.scale] as Vec3;
    this.tags = obj.tags;
    if (obj.light) this.lightNow = { intensity: obj.light.intensity };
  }
  get light() { return this.lightNow ? { ...this.lightNow } : null; }
  setLight(o: { intensity?: number }) { if (this.lightNow && o.intensity !== undefined) this.lightNow.intensity = o.intensity; }
  get position(): Vec3 { return [...this.pos] as Vec3; }
  get x() { return this.pos[0]; } get y() { return this.pos[1]; } get z() { return this.pos[2]; }
  attachTo(o: FakeActor | null) { this.parent = o; return true; }
  setText(t: string) { this.text = String(t); }
  flash() { this.flashes++; }
  get scale(): Vec3 { return [...this.scl] as Vec3; }
  get currentClip() { return this.clip; }
  hasTag(t: string) { return this.tags.includes(t); }
  setPosition(x: number, y: number, z: number) { this.pos = [x, y, z]; }
  setScale(x: number, y = x, z = x) { this.scl = [x, y, z]; }
  setRotation(x: number, y: number, z: number) { this.rot = [x, y, z]; }
  setOpacity(a: number) { this.opacity = a; }
  play(c: string) { this.clip = c; }
  hide() { this.hidden = true; }
  destroy() { this.dead = true; }
}

/** feed: the game feed's mode (game.feed.mode and the built-in feedMode variable: '' outside a feed). */
function fakeGame(objects: SceneObject[], feed: 'play' | 'preview' | null = null) {
  const vars = new Map<string, number | string | boolean>([['feedMode', feed ?? '']]);
  let time = 0;
  let waits: Array<{ at: number; fn: () => void }> = [];
  const actors: FakeActor[] = objects.filter((o) => o.visible).map((o) => new FakeActor(o.name, o));
  const spawned: FakeActor[] = [];
  const texts: string[] = [];
  const game = {
    screen: { width: 390, height: 844 },
    get: (n: string) => vars.get(n),
    set: (n: string, v: number | string | boolean) => { vars.set(n, v); },
    add: (n: string, d: number) => { const v = Number(vars.get(n) ?? 0) + d; vars.set(n, v); return v; },
    pick: <T>(list: T[]) => list[0], random: (a = 0, b = 1) => (a + b) / 2,
    find: (n: string) => actors.find((a) => a.name === n && !a.dead) ?? null,
    byTag: (t: string) => actors.filter((a) => a.hasTag(t) && !a.dead),
    spawn: (name: string, at?: Vec3) => {
      const tpl = objects.find((o) => o.name === name);
      if (!tpl) throw new Error(`no template ${name}`);
      const a = new FakeActor(name, tpl, at);
      spawned.push(a); actors.push(a);
      return a;
    },
    wait: (s: number, fn: () => void) => { waits.push({ at: time + s, fn }); },
    tween: (a: FakeActor, to: { position?: Vec3; scale?: number | Vec3; rotation?: Vec3 }, _s: number, opts: { then?: () => void } = {}) => {
      if (to.position) a.setPosition(...to.position);
      if (to.scale !== undefined) { const s = typeof to.scale === 'number' ? [to.scale, to.scale, to.scale] as Vec3 : to.scale; a.setScale(...s); }
      if (to.rotation) a.setRotation(...to.rotation);
      opts.then?.();
    },
    sound() { /* quiet */ }, vibrate() { /* quiet */ }, shake() { /* quiet */ }, flash() { /* quiet */ },
    burst() { /* quiet */ }, popText: (t: string) => { texts.push(String(t)); }, postPulse() { /* quiet */ },
    feed: { mode: feed, score() { /* recorded by the rules below */ }, level() { /* none */ }, over() { /* none */ }, event() { /* none */ } },
  };
  const advance = (seconds: number) => {
    const end = time + seconds;
    for (;;) {
      const next = waits.filter((w) => w.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      time = next.at;
      waits = waits.filter((w) => w !== next);
      next.fn();
    }
    time = end;
  };
  return { game: game as unknown as GameApi, vars, actors, spawned, texts, advance, now: () => time };
}

interface Fiend { a: FakeActor; hp: number; max: number; lvl: number; state: string; y: number; dmg: number; back: FakeActor; fill: FakeActor; label: FakeActor }
interface Turret { a: FakeActor; lvl: number; stars: FakeActor[] }
interface State { mon: Fiend | null; night: number; nights?: number; turrets: Turret[]; over: boolean; won: boolean; torches: Array<{ light: FakeActor; base: number }> }

function startNight(feed: 'play' | 'preview' | null = null) {
  const p = hauntedKeepProject();
  const night = p.scenes.find((s) => s.name === 'Night')!;
  const compiled = compileScript({ source: HAUNTED_KEEP_SOURCE, from: 'developer', lang: 'js', name: 'Haunted Keep' });
  expect(compiled.error).toBeUndefined();
  const f = fakeGame(night.objects, feed);
  /** What the rules did that the stand-in only records: scenes gone to and runs ended (the End the run action). */
  const done = { scenes: [] as string[], overs: 0 };
  const keeper = f.actors.find((a) => a.name === 'Keeper')!;
  const inst = instantiate(keeper as unknown as Actor, f.game, 'Haunted Keep', compiled.behaviours[0].def, { coinsAtStart: 60 }, { id: 'b', kind: 'script', ref: 's', name: 'Haunted Keep', settings: {}, on: true });
  inst.start?.();
  // The Night scene's rules run on the real rule engine against the same variables and actors.
  const fill = (t: string) => t.replace(/\{(\w+)\}/g, (_m, k: string) => String(f.vars.get(k) ?? ''));
  const engine = new RuleEngine({
    get time() { return f.now(); },
    find: (n) => (f.actors.find((a) => a.name === n && !a.dead) ?? null) as unknown as Actor,
    matchActor: (ref, a) => !!a && (ref.startsWith('tag:') ? a.hasTag(ref.slice(4)) : a.name === ref),
    getVar: (n) => f.vars.get(n),
    runActions: (actions: Action[]) => {
      for (const a of actions) {
        const pr = a.params, name = String(pr.name ?? '');
        if (a.type === 'setVar') f.vars.set(name, pr.value);
        else if (a.type === 'addVar') f.vars.set(name, Number(f.vars.get(name) ?? 0) + Number(pr.value ?? 1));
        else if (a.type === 'popText') f.texts.push(fill(String(pr.text)));
        else if (a.type === 'callScript') (f.actors.find((x) => x.name === pr.target)![String(pr.method)] as () => void)();
        else if (a.type === 'startTimer') f.game.wait(Number(pr.seconds ?? 1), () => engine.event('timerDone', { timer: name }));
        else if (a.type === 'goToScene') done.scenes.push(String(pr.scene));
        else if (a.type === 'endRun') done.overs++;
        else applyVarAction(a, (n) => f.vars.get(n), (n, v) => f.vars.set(n, v));
      }
    },
    log: () => undefined,
  }, night.rules);
  engine.start();
  const st = inst.settings as unknown as State;
  const run = (seconds: number, dt = 1 / 30) => { for (let t = 0; t < seconds; t += dt) { inst.update?.(dt); f.advance(dt); engine.update(); } };
  const tap = (a: FakeActor | null | undefined) => { engine.event('tap', { tapped: a as unknown as Actor }); inst.on?.('tapAnywhere', a); };
  const tile = (name: string) => f.actors.find((a) => a.name === name)!;
  const door = () => ({ hp: Number(f.vars.get('doorHp')), max: Number(f.vars.get('doorMax')) });
  return { p, f, st, inst, run, tap, tile, door, done };
}

// ---------- the project ----------

describe('Haunted Keep project', () => {
  const p = hauntedKeepProject();
  const night = p.scenes.find((s) => s.name === 'Night')!;

  it('is a portrait 2D game with four scenes, all dark with vignette', () => {
    expect(p.mode).toBe('2d');
    expect(p.settings.orientation).toBe('portrait');
    expect(p.scenes.map((s) => s.name)).toEqual(['Title', 'Night', 'Lost', 'Dawn']);
    for (const s of p.scenes) {
      expect(s.post?.enabled, s.name).toBe(true);
      expect(s.post!.vignette).toBeGreaterThan(0.4);
    }
    expect(night.post!.vignette).toBeGreaterThanOrEqual(0.8);
    expect(night.lookOverrides!.sky).toBe('#05040A');
  });

  it('builds the room from lit, textured primitives with torch lights and ember emitters', () => {
    const floor = night.objects.filter((o) => o.tags.includes('floor'));
    expect(floor.length).toBe(29);
    for (const o of [...floor, ...night.objects.filter((x) => x.tags.includes('wall'))]) {
      expect(o.kind).toBe('primitive');
      expect(o.render!.material!.texture).toBeTruthy();
      expect(o.render!.material!.unlit).toBeFalsy();
    }
    const lights = night.objects.filter((o) => o.tags.includes('torch'));
    expect(lights.length).toBe(6);
    for (const l of lights) expect(l.light!.type).toBe('point');
    const flames = night.objects.filter((o) => o.tags.includes('flame'));
    expect(flames.length).toBe(6);
    for (const fl of flames) expect(fl.behaviours[0]).toMatchObject({ kind: 'builtin', ref: 'particles' });
    expect(night.objects.find((o) => o.name === 'Door')!.kind).toBe('sprite');
  });

  it('lights the door, crossbows, fiends and hero with the torches; flames, bolts and bars stay bright', () => {
    for (const n of ['Door', 'Crossbow', 'Bat fiend', 'Slime ghoul', 'Hero']) expect(night.objects.find((o) => o.name === n)!.sprite!.lit, n).toBe(true);
    for (const n of ['Bolt', 'Bar back', 'Bar fill', 'Torch 1']) expect(night.objects.find((o) => o.name === n)!.sprite!.lit, n).toBeFalsy();
    for (const s of p.scenes) for (const o of s.objects.filter((x) => x.name === 'Hero' || x.name === 'Ghoul' || x.name === 'Title bat')) expect(o.sprite!.lit, `${s.name} ${o.name}`).toBe(true);
  });

  it('shows the door HP bar against its own max (no percent variable for the bar)', () => {
    const bar = p.screens.find((s) => s.name === 'Night HUD')!.elements.find((e) => e.type === 'bar')!;
    expect(bar).toMatchObject({ bind: 'doorHp', maxVar: 'doorMax' });
  });

  it('repairs and reinforces the door with rules, reinforcing checked before repairing', () => {
    const names = night.rules.map((r) => r.name);
    const order = ['Reinforcing needs coins', 'Repair needs coins', 'Reinforce the door', 'Repair the door'].map((n) => names.indexOf(n));
    expect(order.every((i) => i >= 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
    const repair = night.rules.find((r) => r.name === 'Repair the door')!;
    expect(repair.when[0]).toMatchObject({ type: 'tap', params: { target: 'Door' } });
    expect(repair.then.map((a) => a.type)).toEqual(expect.arrayContaining(['calcVar', 'clampVar']));
    expect(HAUNTED_KEEP_SOURCE).not.toMatch(/tapDoor|syncDoor|\.entity\.light/);
  });

  it('warns about the door once each time it drops under 80, 50 and 25 percent', () => {
    const vars = new Map<string, number | string | boolean>([['doorPct', 100], ['doorHp', 100]]);
    const done: Action[] = [];
    const engine = new RuleEngine({
      time: 0, find: () => null, matchActor: () => false, getVar: (n) => vars.get(n),
      runActions: (actions) => { done.push(...actions); }, log: () => undefined,
    }, night.rules);
    engine.start();
    const texts = () => done.filter((a) => a.type === 'popText').map((a) => String(a.params.text));
    engine.update();
    expect(texts()).toEqual([]);
    vars.set('doorPct', 79); engine.update(); engine.update();
    expect(texts()).toEqual(["The door's HP is less than 80%!"]);
    vars.set('doorPct', 40); engine.update();
    expect(texts()).toHaveLength(2);
    vars.set('doorPct', 90); engine.update();
    vars.set('doorPct', 70); engine.update();
    expect(texts()).toHaveLength(3);
    vars.set('doorPct', 0); vars.set('doorHp', 0); engine.update();
    expect(done.some((a) => a.type === 'startTimer' && a.params.name === 'lost')).toBe(true);
  });

  it('wins after the last night and loses when the door breaks, saving the best night', () => {
    const won = night.rules.find((r) => r.name === 'All nights survived')!;
    expect(won.when[0].params).toMatchObject({ name: 'wavesCleared', op: 'gte', value: HAUNTED_NIGHTS });
    for (const n of ['Won', 'Lost']) expect(night.rules.find((r) => r.name === n)!.then.map((a) => a.type)).toEqual(['maxVar', 'save', 'goToScene']);
    const coins = night.rules.find((r) => r.name === 'Coins over time')!;
    expect(coins.when.map((c) => c.type)).toEqual(['every', 'varCompare']);
  });
});

// ---------- the script ----------

describe('Haunted Keep script, headless', () => {
  it('builds a crossbow on a tapped floor tile and upgrades it when tapped again', () => {
    const { f, st, tap, tile } = startNight();
    expect(f.vars.get('coins')).toBe(60);
    tap(tile('Floor 2-2'));
    expect(st.turrets.length).toBe(1);
    expect(f.vars.get('coins')).toBe(30);
    expect(f.vars.get('turretCost')).toBe(42);
    tap(tile('Floor 2-3')); // 30 < 42: refused
    expect(st.turrets.length).toBe(1);
    f.vars.set('coins', 200);
    tap(st.turrets[0].a);
    expect(st.turrets[0].lvl).toBe(2);
    expect(st.turrets[0].stars.length).toBe(2);
    expect(f.vars.get('coins')).toBe(165);
    tap(tile('Floor 2-2')); // the tile under it upgrades too
    expect(st.turrets[0].lvl).toBe(3);
    tap(tile('Hiding spot')); // not a floor tile you can build on
    expect(st.turrets.length).toBe(1);
  });

  it('sends a level 1 fiend to the door, with its HP bar and level riding on it, and it batters the door', () => {
    const { f, st, run, door } = startNight();
    run(4);
    expect(st.mon).not.toBeNull();
    expect(st.mon!.lvl).toBe(1);
    expect(f.vars.get('monsterLevel')).toBe(1);
    for (const r of [st.mon!.back, st.mon!.fill, st.mon!.label]) expect(r.parent).toBe(st.mon!.a);
    expect(st.mon!.label.text).toBe('Lv 1');
    run(6);
    expect(st.mon!.state).toBe('attack');
    expect(door().hp).toBeLessThan(100);
    expect(Number(f.vars.get('doorPct'))).toBeLessThan(100);   // kept in step by the "Door percent" rule
    expect(f.texts.some((t) => t.startsWith('-'))).toBe(true);
  });

  it('repairs the door when tapped, and reinforces it when whole (rules)', () => {
    const { f, run, tap, door } = startNight();
    const d = f.actors.find((a) => a.name === 'Door')!;
    f.vars.set('coins', 0);
    tap(d); // whole door, no coins: refused
    expect(door().max).toBe(100);
    expect(f.texts).toContain('Reinforcing needs 60 coins');
    f.vars.set('coins', 500);
    tap(d);
    expect(door()).toEqual({ hp: 160, max: 160 });
    expect(f.vars.get('doorUpCost')).toBe(96);
    expect(f.vars.get('coins')).toBe(440);
    expect(f.texts).toContain('Door reinforced: 160 HP');
    run(16);
    const before = door().hp;
    expect(before).toBeLessThan(160);
    tap(d);
    expect(door().hp).toBe(Math.min(160, before + 64));
    expect(f.vars.get('repairCost')).toBe(25);
    expect(f.texts).toContain(`+${Math.min(160 - before, 64)} door HP`);
    // One tap is one action: a repair that fills the door does not also reinforce it.
    f.vars.set('doorHp', 150);
    tap(d);
    expect(door()).toEqual({ hp: 160, max: 160 });
  });

  it('flashes the fiend on every hit and shrinks its bar', () => {
    const { f, st, run, tap, tile } = startNight();
    f.vars.set('coins', 1000);
    for (const n of ['Floor 1-1', 'Floor 1-3', 'Floor 1-5']) tap(tile(n));
    let m: Fiend | null = null;
    for (let i = 0; i < 60 && !(m && m.hp < m.max); i++) { run(0.25); m = st.mon; }
    expect(m!.a.flashes).toBeGreaterThan(0);
    expect(m!.fill.scl[0]).toBeLessThan(1);
  });

  it('crossbows shoot the fiend down, pay out and the next night is a level higher', () => {
    const { f, st, run, tap, tile } = startNight();
    f.vars.set('coins', 1000);
    for (const n of ['Floor 1-1', 'Floor 1-3', 'Floor 1-5', 'Floor 2-2', 'Floor 2-4']) tap(tile(n));
    expect(st.turrets.length).toBe(5);
    run(20);
    expect(f.spawned.some((a) => a.name === 'Bolt')).toBe(true);
    expect(Number(f.vars.get('wavesCleared'))).toBeGreaterThanOrEqual(1);
    run(8);
    expect(st.night).toBeGreaterThanOrEqual(2);
    expect(f.vars.get('monsterLevel')).toBe(st.night);
  });

  it('lets the fiend in when the door breaks', () => {
    const { f, st, run } = startNight();
    for (let i = 0; i < 12 && !st.over; i++) run(10);
    expect(st.over).toBe(true);
    expect(st.won).toBe(false);
    expect(f.vars.get('doorHp')).toBe(0);
    expect(f.vars.get('playing')).toBe(false);
    expect(st.mon!.label.dead).toBe(true);
    expect(st.mon!.state).toBe('in');
  });

  it('flickers the torch lights around their set intensity (setLight)', () => {
    const { st, run } = startNight();
    expect(st.torches.length).toBe(6);
    const seen = new Set<number>();
    for (let i = 0; i < 10; i++) { run(0.1); seen.add(Math.round((st.torches[0].light.light!.intensity) * 100)); }
    expect(seen.size).toBeGreaterThan(3);
    for (const v of seen) { expect(v / 100).toBeGreaterThan(st.torches[0].base * 0.5); expect(v / 100).toBeLessThan(st.torches[0].base * 1.3); }
  });
});

// ---------- in a game feed ----------

describe('Haunted Keep in a game feed', () => {
  it('the preview card plays itself: the keeper builds, upgrades and holds the door, and ignores taps', () => {
    const { f, st, run, tap, tile } = startNight('preview');
    const d = f.actors.find((a) => a.name === 'Door')!;
    run(1);
    tap(tile('Floor 6-1'));
    tap(d);
    expect(st.turrets.some((t) => t.a.x === tile('Floor 6-1').x && t.a.y === tile('Floor 6-1').y)).toBe(false);
    expect(f.texts).not.toContain('Reinforcing needs 60 coins');
    run(60);
    expect(st.turrets.length).toBeGreaterThanOrEqual(2);
    expect(Number(f.vars.get('wavesCleared'))).toBeGreaterThanOrEqual(2);
    expect(st.turrets.some((t) => t.lvl > 1), 'it upgrades too').toBe(true);
  });

  it(`a feed run is ${HAUNTED_FEED_NIGHTS} nights (the last fiend is the Night Lord), then dawn ends the run, with no Dawn scene`, () => {
    const { f, st, run, tap, tile, done } = startNight('play');
    expect(st.nights).toBe(HAUNTED_FEED_NIGHTS);
    f.vars.set('coins', 5000);
    for (const n of ['Floor 1-1', 'Floor 1-2', 'Floor 1-3', 'Floor 1-4', 'Floor 1-5', 'Floor 2-2', 'Floor 2-4']) tap(tile(n));
    for (const t of st.turrets) for (let k = 0; k < 4; k++) tap(t.a);
    let lord = false;
    for (let i = 0; i < 120 && !st.over; i++) { run(1); if (st.mon?.lvl === HAUNTED_FEED_NIGHTS && f.spawned.some((a) => a.name === 'Fiend level' && a.text.startsWith('Night Lord'))) lord = true; }
    expect(st.won).toBe(true);
    expect(lord).toBe(true);
    expect(Number(f.vars.get('wavesCleared'))).toBe(HAUNTED_FEED_NIGHTS);
    run(4);
    expect(done.overs).toBe(1);
    expect(done.scenes).toEqual([]);
  });

  it('a broken door ends the feed run (no Lost scene); outside a feed it still goes to the Lost scene', () => {
    for (const feed of ['play', null] as const) {
      const { st, run, done } = startNight(feed);
      for (let i = 0; i < 14 && !st.over; i++) run(10);
      expect(st.won).toBe(false);
      run(4);
      expect(done.overs).toBe(feed ? 1 : 0);
      expect(done.scenes).toEqual(feed ? [] : ['Lost']);
    }
  });

  it('the gallery example carries its feed setup: the night at once, its own keeper in the preview, nights as the score', () => {
    const p = EXAMPLES.find((e) => e.id === 'hauntedkeep')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Night' }, preview: { scene: 'Night', autoplay: 'none' }, score: 'wavesCleared' });
    expect(p.settings.feed!.palette).toHaveLength(6);
    const hud = p.screens.find((s) => s.name === 'Night HUD')!;
    expect(hud.elements.filter((e) => /^Night \{night\}/.test(String(e.text))).map((e) => [e.text, e.showWhen?.op])).toEqual([['Night {night}/10', 'eq'], [`Night {night}/${HAUNTED_FEED_NIGHTS}`, 'ne']]);
  });
});
