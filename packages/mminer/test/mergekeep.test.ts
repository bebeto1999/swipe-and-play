/**
 * Merge Keep: the project is a valid portrait 2D game built from the asset pack, and its developer
 * script plays headless against a stand-in engine: summoning, merging by drag, moving and swapping,
 * monsters walking the path with attached HP bars, towers shooting them (hit flashes, status tints),
 * level stars as one attached text, coins, waves and the keep falling.
 */
import { describe, expect, it } from 'vitest';
import { mergeKeepProject, MERGE_KEEP_SOURCE, MERGE_KEEP_COLS, MERGE_KEEP_ROWS } from '../src/examples/mergekeep';
import { EXAMPLES } from '../src/examples';
import { compileScript, instantiate } from '../src/runtime/scripts';
import type { Actor, GameApi } from '../src/runtime/api';
import type { SceneObject, Vec3 } from '../src/core/schema';

// ---------- a stand-in engine ----------

class FakeActor {
  dead = false; opacity = 1; clip = ''; color = ''; text = ''; flashes = 0;
  pos: Vec3; scl: Vec3 = [1, 1, 1]; rot: Vec3 = [0, 0, 0];
  tags: string[];
  parent: FakeActor | null = null;
  children: FakeActor[] = [];
  [k: string]: unknown;
  constructor(public name: string, at: Vec3 = [0, 0, 0], tags: string[] = []) { this.pos = [...at] as Vec3; this.tags = tags; }
  get position(): Vec3 { return [...this.pos] as Vec3; }
  get x() { return this.pos[0]; } get y() { return this.pos[1]; } get z() { return this.pos[2]; }
  attachTo(o: FakeActor | null) { this.parent = o; if (o) o.children.push(this); return true; }
  setText(t: string) { this.text = String(t); }
  flash() { this.flashes++; }
  get scale(): Vec3 { return [...this.scl] as Vec3; }
  get currentClip() { return this.clip; }
  hasTag(t: string) { return this.tags.includes(t); }
  setPosition(x: number, y: number, z: number) { this.pos = [x, y, z]; }
  setScale(x: number, y = x, z = x) { this.scl = [x, y, z]; }
  setRotation(x: number, y: number, z: number) { this.rot = [x, y, z]; }
  setOpacity(a: number) { this.opacity = a; }
  setColor(c: string) { this.color = c; }
  play(c: string) { this.clip = c; }
  destroy() { this.dead = true; for (const c of this.children) c.destroy(); }
}

function fakeGame(objects: SceneObject[]) {
  const vars = new Map<string, number | string | boolean>();
  let time = 0;
  let waits: Array<{ at: number; fn: () => void }> = [];
  const actors: FakeActor[] = objects.filter((o) => o.visible).map((o) => new FakeActor(o.name, o.position, o.tags));
  const spawned: FakeActor[] = [];
  const texts: string[] = [];
  const sounds: string[] = [];
  // The game feed as the script sees it (game.feed): null outside a feed; over() calls are counted.
  const feed = { mode: null as 'play' | 'preview' | null, overs: 0 };
  const game = {
    screen: { width: 390, height: 844 },
    feed: { get mode() { return feed.mode; }, over: () => { if (feed.mode) feed.overs++; }, level() { /* none */ }, score() { /* none */ }, event() { /* none */ } },
    get: (n: string) => vars.get(n),
    set: (n: string, v: number | string | boolean) => { vars.set(n, v); },
    add: (n: string, d: number) => { const v = Number(vars.get(n) ?? 0) + d; vars.set(n, v); return v; },
    pick: <T>(list: T[]) => list[0], random: (a = 0, b = 1) => (a + b) / 2,
    find: (n: string) => actors.find((a) => a.name === n && !a.dead) ?? null,
    byTag: (t: string) => actors.filter((a) => a.hasTag(t) && !a.dead),
    spawn: (name: string, at?: Vec3) => {
      const tpl = objects.find((o) => o.name === name);
      if (!tpl) throw new Error(`no template ${name}`);
      const a = new FakeActor(name, at ?? tpl.position, tpl.tags);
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
    sound: (n: string) => { sounds.push(n); }, vibrate() { /* quiet */ }, shake() { /* quiet */ }, flash() { /* quiet */ },
    burst() { /* quiet */ }, popText: (t: string) => { texts.push(String(t)); },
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
  return { game: game as unknown as GameApi, vars, actors, spawned, texts, sounds, advance, feed };
}

interface Tower { el: string; lvl: number; a: FakeActor; label: FakeActor; slot: Slot }
interface Slot { x: number; y: number; tower: Tower | null }
interface Enemy { a: FakeActor; hp: number; max: number; d: number; dead: boolean; x: number; y: number; kind: string; back: FakeActor | null; fill: FakeActor | null; slow: number; poison: number }
interface State { slots: Slot[]; enemies: Enemy[]; wave: number; over: boolean; total: number; queue: string[]; inWave: boolean; breakT: number; picked: Tower | null }

function startGame(feedMode: 'play' | 'preview' | null = null) {
  const p = mergeKeepProject();
  const battle = p.scenes.find((s) => s.name === 'Battle')!;
  const compiled = compileScript({ source: MERGE_KEEP_SOURCE, from: 'developer', lang: 'js', name: 'Merge Keep' });
  expect(compiled.error).toBeUndefined();
  const f = fakeGame(battle.objects);
  f.feed.mode = feedMode;
  const keep = f.actors.find((a) => a.name === 'Keep')!;
  const inst = instantiate(keep as unknown as Actor, f.game, 'Merge Keep', compiled.behaviours[0].def, { coinsAtStart: 40 }, { id: 'b', kind: 'script', ref: 's', name: 'Merge Keep', settings: {}, on: true });
  inst.start?.();
  f.advance(1);
  const st = inst.settings as unknown as State;
  const run = (seconds: number, dt = 1 / 30) => { for (let t = 0; t < seconds; t += dt) { inst.update?.(dt); f.advance(dt); } };
  const drag = (from: Slot, to: Slot | [number, number]) => {
    const [tx, ty] = Array.isArray(to) ? to : [to.x, to.y];
    inst.on?.('pointerDown', { x: 0, y: 0, world: [from.x, from.y, 0] });
    inst.on?.('pointerMove', { x: 0, y: 0, world: [(from.x + tx) / 2, (from.y + ty) / 2, 0] });
    inst.on?.('pointerMove', { x: 0, y: 0, world: [tx, ty, 0] });
    inst.on?.('pointerUp', { x: 0, y: 0, world: [tx, ty, 0] });
  };
  return { p, f, st, inst, keep, run, drag };
}

// ---------- the project ----------

describe('Merge Keep project', () => {
  const p = mergeKeepProject();

  it('is a portrait 2D game with a title, the battle and a game over scene', () => {
    expect(p.mode).toBe('2d');
    expect(p.settings.orientation).toBe('portrait');
    expect(p.scenes.map((s) => s.name)).toEqual(['Title', 'Battle', 'Game over']);
    expect(p.scenes.find((s) => s.id === p.start)!.name).toBe('Title');
    for (const s of p.scenes) {
      const cam = s.objects.find((o) => o.camera?.main)!;
      expect(cam.camera!.ortho).toBe(true);
      expect(cam.camera!.orthoHeight).toBe(s.name === 'Battle' ? 8.3 : 8);
    }
  });

  it('lays a dirt path, 16 stone pads and the keep, all from the asset pack', () => {
    const battle = p.scenes.find((s) => s.name === 'Battle')!;
    expect(battle.objects.filter((o) => o.tags.includes('pad')).length).toBe(MERGE_KEEP_COLS.length * MERGE_KEEP_ROWS.length);
    expect(battle.objects.filter((o) => o.tags.includes('path')).length).toBeGreaterThan(25);
    for (const o of battle.objects.filter((x) => x.kind === 'sprite' && x.sprite?.asset)) {
      const a = p.assets.find((x) => x.id === o.sprite!.asset)!;
      expect(a, `${o.name} has no asset`).toBeDefined();
      expect(String(a.meta.url)).toMatch(/^library\//);
    }
    const keep = battle.objects.find((o) => o.name === 'Keep')!;
    expect(keep.behaviours[0].kind).toBe('script');
    // Monsters are the pack's animated strips with named clips.
    const slime = battle.objects.find((o) => o.name === 'Slime')!;
    expect(slime.visible).toBe(false);
    expect(slime.sprite!.clips!.map((c) => c.name)).toEqual(['hop', 'defeat']);
    for (const n of ['Fire tower', 'Frost tower', 'Storm tower', 'Venom tower', 'Level', 'Bat', 'Bee', 'Coin', 'Puff', 'Bar back', 'Bar fill']) {
      expect(battle.objects.find((o) => o.name === n)?.visible, n).toBe(false);
    }
    // Tower levels are one world text (gold stars), not a sprite per star.
    expect(battle.objects.find((o) => o.name === 'Level')!.kind).toBe('text');
    expect(battle.objects.find((o) => o.name === 'Star')).toBeUndefined();
  });

  it('summons from a HUD button and ends the game with rules', () => {
    const hud = p.screens.find((s) => s.name === 'Battle HUD')!;
    const btn = hud.elements.find((e) => e.type === 'button')!;
    expect(btn.actions![0]).toMatchObject({ type: 'callScript', params: { target: 'Keep', method: 'buy' } });
    // The price lives in the button's label (it updates by itself), not on a line of its own.
    expect(btn.text).toBe('Summon ({towerCost})');
    expect(hud.elements.filter((e) => (e.text ?? '').includes('{towerCost}')).length).toBe(1);
    expect(hud.elements.some((e) => e.type === 'bar' && e.bind === 'baseHp')).toBe(true);
    const battle = p.scenes.find((s) => s.name === 'Battle')!;
    const falls = battle.rules.find((r) => r.name === 'Keep falls')!;
    expect(falls.when[0]).toMatchObject({ type: 'varCompare', params: { name: 'baseHp', op: 'lte', value: 0 } });
    const over = battle.rules.find((r) => r.name === 'Game over')!;
    expect(over.then.map((a) => a.type)).toEqual(['maxVar', 'save', 'goToScene']);
    expect(p.variables.find((v) => v.name === 'bestWave')!.saved).toBe(true);
  });
});

// ---------- the script ----------

describe('Merge Keep script, headless', () => {
  it('starts with two twin towers and merges them by dragging one onto the other', () => {
    const { f, st, drag } = startGame();
    const a = st.slots[5], b = st.slots[6];
    expect(a.tower && b.tower).toBeTruthy();
    expect(a.tower!.el).toBe(b.tower!.el);
    const kept = b.tower!;
    drag(a, b);
    expect(a.tower).toBeNull();
    expect(b.tower).toBe(kept);
    expect(kept.lvl).toBe(2);
    expect(kept.label.text).toBe('★★');
    expect(kept.label.parent).toBe(kept.a);
    expect(f.spawned.filter((x) => x.name === 'Level' && !x.dead).length).toBe(1);   // the merged-away tower took its label with it
    expect(f.vars.get('merges')).toBe(1);
    expect(f.texts).toContain('Level 2!');
  });

  it('summons for coins, raises the price and refuses when broke', () => {
    const { f, st, keep } = startGame();
    expect(f.vars.get('coins')).toBe(40);
    const buy = keep.buy as () => boolean;
    expect(buy()).toBe(true);
    expect(f.vars.get('coins')).toBe(30);
    expect(f.vars.get('towerCost')).toBe(13);
    expect(st.slots.filter((s) => s.tower).length).toBe(3);
    f.vars.set('coins', 5);
    expect(buy()).toBe(false);
    expect(f.texts.some((t) => t.startsWith('Need'))).toBe(true);
  });

  it('summons into an empty pad when it is tapped, moves and swaps towers', () => {
    const { f, st, inst, drag } = startGame();
    const empty = st.slots[0];
    inst.on?.('pointerDown', { x: 0, y: 0, world: [empty.x, empty.y, 0] });
    inst.on?.('pointerUp', { x: 0, y: 0, world: [empty.x, empty.y, 0] });
    expect(empty.tower).not.toBeNull();
    expect(f.vars.get('coins')).toBe(30);
    // Move onto an empty pad.
    const t = empty.tower!;
    drag(empty, st.slots[15]);
    expect(st.slots[15].tower).toBe(t);
    expect(empty.tower).toBeNull();
    // Make a level 2 tower and swap it with a level 1.
    st.slots[6].tower!.lvl = 2;
    const two = st.slots[6].tower!, one = st.slots[5].tower!;
    drag(st.slots[5], st.slots[6]);
    expect(st.slots[6].tower).toBe(one);
    expect(st.slots[5].tower).toBe(two);
    expect(one.lvl).toBe(1);
    // Dropping off the pads puts it back.
    drag(st.slots[5], [9, 9]);
    expect(st.slots[5].tower).toBe(two);
    expect(two.a.position[0]).toBeCloseTo(st.slots[5].x);
  });

  it('sends waves down the path; towers shoot monsters for coins', () => {
    const { f, st, run } = startGame();
    run(4);
    expect(st.wave).toBe(1);
    expect(f.vars.get('wave')).toBe(1);
    expect(f.spawned.some((a) => a.name === 'Slime')).toBe(true);
    const coins0 = Number(f.vars.get('coins'));
    run(40);
    expect(Number(f.vars.get('kills'))).toBeGreaterThan(0);
    expect(Number(f.vars.get('coins'))).toBeGreaterThan(coins0);
    expect(f.spawned.some((a) => a.name === 'Fire bolt')).toBe(true); // pick() always chooses Fire here
    expect(f.texts).toContain('Wave 1');
  });

  it('loses keep HP to monsters that get through and stops when it falls', () => {
    const { f, st, run } = startGame();
    for (const s of st.slots) if (s.tower) { s.tower.a.destroy(); s.tower = null; }
    run(60);
    expect(Number(f.vars.get('baseHp'))).toBeLessThan(20);
    for (let i = 0; i < 20 && !st.over; i++) run(30);
    expect(st.over).toBe(true);
    expect(f.vars.get('baseHp')).toBe(0);
    expect(st.wave).toBeGreaterThanOrEqual(2);
  });

  it('gives each monster an HP bar riding on it; hits flash it and shrink the bar; frost tints it blue', () => {
    const { st, run } = startGame();
    run(4);
    const e = st.enemies[0];
    expect(e.back!.parent).toBe(e.a);
    expect(e.fill!.parent).toBe(e.a);
    run(30);
    const hit = st.enemies.find((m) => m.hp < m.max) ?? e;
    expect(hit.a.flashes).toBeGreaterThan(0);
    expect(hit.fill!.scl[0]).toBeLessThan(1);
    // A frost hit tints the monster; it goes back to white when the slow wears off.
    const { st: st2, inst } = startGame();
    for (const s of st2.slots) if (s.tower) s.tower.el = 'frost';
    const r2 = (sec: number) => { for (let t = 0; t < sec; t += 1 / 30) inst.update?.(1 / 30); };
    r2(4);
    let tinted = false;
    for (let i = 0; i < 400 && !tinted; i++) { r2(1 / 30); tinted = st2.enemies.some((m) => m.slow > 0 && m.a.color === '#8FDCFF'); }
    expect(tinted).toBe(true);
  });

  it('walks monsters along the whole path from the top to the keep', () => {
    const { st } = startGame();
    expect(st.total).toBeCloseTo(5.4 + 5.8 + 4 + 5.8 + 3 + 2.9 + 1.4, 1);
  });
});

describe('Merge Keep in a game feed', () => {
  const tap = (inst: ReturnType<typeof startGame>['inst'], slot: Slot, cancelled = false) => {
    inst.on?.('pointerDown', { x: 0, y: 0, world: [slot.x, slot.y, 0] });
    inst.on?.('pointerUp', { x: 0, y: 0, world: [slot.x, slot.y, 0], ...(cancelled ? { cancelled: true } : {}) });
  };

  it('the preview card plays itself: the bot summons and merges towers that hold off the waves, and touches are ignored', () => {
    const { f, st, inst, keep, run } = startGame('preview');
    const empty = st.slots[0];
    tap(inst, empty);
    expect(empty.tower).toBeNull();
    expect((keep.buy as () => boolean)()).toBe(false);
    run(90);
    expect(Number(f.vars.get('merges'))).toBeGreaterThan(0);
    expect(st.slots.filter((s) => s.tower).length).toBeGreaterThan(2);
    expect(Number(f.vars.get('kills'))).toBeGreaterThan(5);
    expect(st.wave).toBeGreaterThanOrEqual(2);
    expect(f.feed.overs).toBe(0);
  });

  it('in play a tap picks a tower up and a tap on its twin merges it (rows are reached without vertical drags)', () => {
    const { f, st, inst } = startGame('play');
    const a = st.slots[5], b = st.slots[6];
    tap(inst, a);
    expect(st.picked).toBe(a.tower);
    tap(inst, b);
    expect(st.picked).toBeNull();
    expect(a.tower).toBeNull();
    expect(b.tower!.lvl).toBe(2);
    expect(f.vars.get('merges')).toBe(1);
    // Picked, then a tap on a free pad in another row: it moves there.
    const t = b.tower!;
    tap(inst, b);
    tap(inst, st.slots[13]);
    expect(st.slots[13].tower).toBe(t);
    expect(b.tower).toBeNull();
    // A tap on a free pad with nothing picked still summons.
    tap(inst, st.slots[0]);
    expect(st.slots[0].tower).not.toBeNull();
  });

  it('a release the feed took (a vertical swipe to the next game) neither summons nor moves a tower', () => {
    const { f, st, inst } = startGame('play');
    tap(inst, st.slots[0], true);
    expect(st.slots[0].tower).toBeNull();
    expect(f.vars.get('coins')).toBe(40);
    const t = st.slots[5].tower!;
    inst.on?.('pointerDown', { x: 0, y: 0, world: [st.slots[5].x, st.slots[5].y, 0] });
    inst.on?.('pointerMove', { x: 0, y: 0, world: [st.slots[5].x, st.slots[5].y + 1, 0] });
    inst.on?.('pointerUp', { x: 0, y: 0, world: [st.slots[1].x, st.slots[1].y, 0], cancelled: true });
    expect(st.slots[5].tower).toBe(t);
    expect(t.a.position[0]).toBeCloseTo(st.slots[5].x);
    expect(st.picked).toBeNull();
  });

  it('a feed run is eight waves: holding the eighth ends it once; the fallen keep ends it by rule', () => {
    const { f, st, run } = startGame('play');
    for (const s of st.slots) if (s.tower) s.tower.lvl = 6;
    for (let i = 0; i < 40 && f.feed.overs === 0; i++) run(15);
    expect(st.wave).toBe(8);
    expect(st.over).toBe(true);
    expect(f.feed.overs).toBe(1);
    expect(f.texts).toContain('The keep held!');
    const battle = mergeKeepProject().scenes.find((s) => s.name === 'Battle')!;
    const fell = battle.rules.find((r) => r.name === 'Fallen in a feed')!;
    expect(fell.when.map((c) => c.type)).toEqual(['timerDone', 'varCompare']);
    expect(fell.then.map((a) => a.type)).toEqual(['endRun']);
    expect(battle.rules.find((r) => r.name === 'Game over')!.when[1]).toMatchObject({ params: { name: 'feedMode', op: 'eq', value: '' } });
  });

  it('outside a feed the run goes on past wave eight', () => {
    const { f, st, run } = startGame();
    for (const s of st.slots) if (s.tower) s.tower.lvl = 6;
    for (let i = 0; i < 40 && st.wave < 9; i++) run(15);
    expect(st.wave).toBe(9);
    expect(st.over).toBe(false);
    expect(f.feed.overs).toBe(0);
  });

  it('the gallery example carries its feed setup: straight into the battle, its own demo, the monsters defeated as the score', () => {
    const p = EXAMPLES.find((e) => e.id === 'mergekeep')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Battle' }, preview: { scene: 'Battle', autoplay: 'none' }, score: 'kills' });
    expect(p.settings.feed!.verticalInput).toBe(true); // drag mode since 2026-12-22: the feed holds still while it plays
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
