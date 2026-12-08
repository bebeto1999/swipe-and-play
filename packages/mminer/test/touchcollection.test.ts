/**
 * Midnight Parcel (the mini-game collection): the project is a valid 2D collection example; every
 * chapter's script runs headless against a stand-in engine built from its own scene (with the real
 * Chapter director beside it), can be won by a simple bot that plays it by touch, and can be lost;
 * the story chain advances (win → story card → next chapter), stars and best scores are saved and
 * unlock the map, and a second loss in a row offers a skip.
 */
import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../src/examples';
import { CHAPTERS, midnightParcelProject } from '../src/examples/touchcollection';
import { CANDLE_X, LANES, SAIL, SCOOTER_Y, WHEEL } from '../src/examples/touchcollection/games-a';
import { BOSS, GROOVE, TUNNEL, heartPath, pierPlanks } from '../src/examples/touchcollection/games-b';
import { compileScript, instantiate } from '../src/runtime/scripts';
import type { Actor, BehaviourInstance, GameApi } from '../src/runtime/api';
import type { Project, SceneObject, Vec3 } from '../src/core/schema';

type Val = number | string | boolean;

// ---------- a stand-in engine built from a scene ----------

class FakeActor {
  dead = false; visible: boolean; color = ''; opacity = 1; text: string; clip = '';
  pos: Vec3; scl: Vec3; rot: Vec3;
  constructor(public name: string, o: SceneObject, public tags: string[] = o.tags) {
    this.pos = [...o.position] as Vec3; this.scl = [...o.scale] as Vec3; this.rot = [...o.rotation] as Vec3;
    this.visible = o.visible; this.text = o.text?.text ?? '';
  }
  get position(): Vec3 { return [...this.pos] as Vec3; }
  get scale(): Vec3 { return [...this.scl] as Vec3; }
  get rotation(): Vec3 { return [...this.rot] as Vec3; }
  get x() { return this.pos[0]; } get y() { return this.pos[1]; } get z() { return this.pos[2]; }
  hasTag(t: string) { return this.tags.includes(t); }
  setPosition(x: number, y: number, z: number) { this.pos = [x, y, z]; }
  setScale(x: number, y = x, z = x) { this.scl = [x, y, z]; }
  setRotation(x: number, y: number, z: number) { this.rot = [x, y, z]; }
  setColor(c: string) { this.color = c; }
  setOpacity(a: number) { this.opacity = a; }
  setText(t: string) { this.text = t; }
  show() { this.visible = true; } hide() { this.visible = false; }
  flash() { /* quiet */ }
  play(clip: string) { this.clip = clip; }
  destroy() { this.dead = true; }
}

/** Seeded random numbers so every run plays the same. */
function rng(seed: number) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; }; }

interface Sim {
  game: GameApi; vars: Map<string, Val>; actors: FakeActor[]; insts: Array<{ inst: BehaviourInstance; name: string; actor: FakeActor }>;
  time(): number; tick(n?: number): void; pointer(type: 'pointerDown' | 'pointerMove' | 'pointerUp', x: number, y: number): void;
  state(name: string): Record<string, unknown> & any; screens: string[]; scenes: string[]; popped: string[];
}

/** The game feed as the scripts see it (game.feed), recording its calls. */
interface FeedStub { mode: 'play' | 'preview' | null; overs: number; levels: number[] }

function simulate(p: Project, sceneName: string, vars: Map<string, Val>, seed = 7, feed?: FeedStub): Sim {
  const scene = p.scenes.find((s) => s.name === sceneName)!;
  expect(scene, `scene ${sceneName}`).toBeDefined();
  const rand = rng(seed);
  let time = 0;
  let waits: Array<{ at: number; fn: () => void }> = [];
  const actors = scene.objects.map((o) => new FakeActor(o.name, o));
  const screens: string[] = [], scenes: string[] = [], popped: string[] = [];
  let spawnCount = 0;
  const camObj = scene.objects.find((o) => o.camera?.main)!;
  const camera = actors[scene.objects.indexOf(camObj)];
  const game = {
    get time() { return time; },
    get camera() { return camera; },
    screen: { width: 390, height: 844 },
    get: (n: string) => vars.get(n),
    set: (n: string, v: Val) => { vars.set(n, v); },
    add: (n: string, d: number) => { const v = Number(vars.get(n) ?? 0) + d; vars.set(n, v); return v; },
    random: (a = 0, b = 1) => a + rand() * (b - a),
    chance: (q: number) => rand() < q,
    pick: <T>(l: T[]) => l[Math.floor(rand() * l.length)],
    find: (n: string) => actors.find((a) => a.name === n && !a.dead) ?? null,
    byTag: (t: string) => actors.filter((a) => !a.dead && a.tags.includes(t)),
    spawn: (name: string, at?: Vec3) => {
      const tpl = scene.objects.find((o) => o.name === name);
      if (!tpl) return null;
      const a = new FakeActor(`${name} ${++spawnCount}`, tpl, tpl.tags);
      a.visible = true;
      if (at) a.pos = [...at] as Vec3;
      actors.push(a);
      return a;
    },
    wait: (s: number, fn: () => void) => { waits.push({ at: time + s, fn }); },
    tween: (a: FakeActor, to: { position?: Vec3; scale?: number | Vec3; rotation?: Vec3 }, s = 0.3, o: { then?: () => void } = {}) => {
      waits.push({ at: time + s, fn: () => {
        if (to.position) a.setPosition(...to.position);
        if (to.scale !== undefined) { const v = typeof to.scale === 'number' ? [to.scale, to.scale, to.scale] as Vec3 : to.scale; a.setScale(...v); }
        if (to.rotation) a.setRotation(...to.rotation);
        o.then?.();
      } });
    },
    sound() { /* quiet */ }, vibrate() { /* quiet */ }, shake() { /* quiet */ }, flash() { /* quiet */ }, burst() { /* quiet */ },
    postPulse() { /* quiet */ }, setPost() { /* quiet */ },
    popText: (t: string) => { popped.push(String(t)); },
    showScreen: (n: string) => { screens.push(n); }, hideScreen() { /* quiet */ },
    goToScene: (n: string) => { scenes.push(n); }, restartScene: () => { scenes.push(sceneName); },
    log() { /* quiet */ },
    ...(feed ? { feed: { get mode() { return feed.mode; }, over() { feed.overs++; }, level(n: number) { feed.levels.push(n); }, score() { /* live score */ }, event() { /* events */ } } } : {}),
  } as unknown as GameApi;
  const compiled = new Map<string, ReturnType<typeof compileScript>>();
  const insts: Sim['insts'] = [];
  scene.objects.forEach((o, i) => {
    for (const ref of o.behaviours) {
      if (ref.kind !== 'script') continue;
      const script = p.scripts.find((s) => s.id === ref.ref)!;
      if (!compiled.has(script.id)) compiled.set(script.id, compileScript(script));
      const c = compiled.get(script.id)!;
      expect(c.error, `${script.name}: ${c.error}`).toBeUndefined();
      const inst = instantiate(actors[i] as unknown as Actor, game, script.name, c.behaviours[0].def, ref.settings, ref);
      insts.push({ inst, name: script.name, actor: actors[i] });
    }
  });
  for (const { inst } of insts) inst.start?.();
  const dt = 1 / 60;
  const tick = (n = 1) => {
    for (let k = 0; k < n; k++) {
      for (const { inst } of insts) inst.update?.(dt);
      time += dt;
      for (;;) {
        const due = waits.filter((w) => w.at <= time).sort((a, b) => a.at - b.at)[0];
        if (!due) break;
        waits = waits.filter((w) => w !== due);
        due.fn();
      }
    }
  };
  const pointer: Sim['pointer'] = (type, x, y) => { for (const { inst } of insts) inst.on?.(type, { x: 0, y: 0, world: [x, y, 0] }); };
  const state = (name: string) => insts.find((i) => i.name === name)!.inst.settings as Record<string, unknown> & any;
  return { game, vars, actors, insts, time: () => time, tick, pointer, state, screens, scenes, popped };
}

function freshVars(p: Project): Map<string, Val> { return new Map(p.variables.map((v) => [v.name, v.value])); }

// ---------- bots: one per chapter, playing only by touch ----------

type Bot = (sim: Sim, st: any, frame: number) => void;

/** Queues pointer events, one per frame (strokes are down → move → up over three frames). */
function strokes(sim: Sim) {
  const q: Array<() => void> = [];
  return {
    busy: () => q.length > 0,
    stroke(x0: number, y0: number, x1: number, y1: number) { q.push(() => sim.pointer('pointerDown', x0, y0), () => sim.pointer('pointerMove', (x0 + x1) / 2, (y0 + y1) / 2), () => sim.pointer('pointerMove', x1, y1), () => sim.pointer('pointerUp', x1, y1)); },
    tap(x: number, y: number) { q.push(() => { sim.pointer('pointerDown', x, y); sim.pointer('pointerUp', x, y); }); },
    run() { q.shift()?.(); },
  };
}

function jarBot(): Bot {
  return (sim, st, f) => {
    if (f % 5) return;
    const free = st.bodies.filter((b: any) => !b.gone && !b.flying && !st.bodies.some((o: any) => o !== b && !o.gone && !o.flying && o.y > b.y + 0.2 && Math.abs(o.x - b.x) < (o.r + b.r) * 0.85));
    if (!free.length) return;
    const k = st.key;
    const pickOne = free.includes(k) ? k : free.sort((a: any, b: any) => Math.abs(a.x - k.x) - Math.abs(b.x - k.x))[0];
    sim.pointer('pointerDown', pickOne.x, pickOne.y); sim.pointer('pointerUp', pickOne.x, pickOne.y);
  };
}

function catBot(): Bot {
  let s: ReturnType<typeof strokes> | null = null;
  return (sim, st) => {
    s ??= strokes(sim);
    if (!s.busy()) {
      const bug = st.bugs.filter((b: any) => !b.flicked && !b.gone).sort((a: any, b: any) => Math.hypot(a.x + 1.45, a.y + 2.45) - Math.hypot(b.x + 1.45, b.y + 2.45))[0];
      if (bug && Math.hypot(bug.x + 1.45, bug.y + 2.45) < 4) s.stroke(bug.x - 0.8, bug.y, bug.x + 0.8, bug.y);
    }
    s.run();
  };
}

function candleBot(): Bot {
  let s: ReturnType<typeof strokes> | null = null;
  return (sim, st, f) => {
    s ??= strokes(sim);
    if (!s.busy() && f % 8 === 0) {
      const c = st.candles.find((x: any) => x.lit);
      if (c) s.stroke(c.x, -4.2, c.x, -2.0);
    }
    s.run();
  };
}

/** Steers into the free lane (or, to lose, into the traffic). */
function wheelBot(crash = false): Bot {
  let a = Math.PI / 2;
  return (sim, st, f) => {
    const at = () => [WHEEL.x + Math.cos(a) * WHEEL.r, WHEEL.y + Math.sin(a) * WHEEL.r] as const;
    if (f === 0) { const [x, y] = at(); sim.pointer('pointerDown', x, y); return; }
    const row = st.rows.filter((r: any) => r.y > SCOOTER_Y - 0.6 && r.items.some((i: any) => i.kind !== 'coin' && !i.hit)).sort((p: any, q: any) => p.y - q.y)[0];
    let target = st.x;
    if (row) {
      const lane = crash ? row.items.find((i: any) => i.kind !== 'coin' && !i.hit)!.x : LANES[row.gap];
      target = lane;
    }
    const want = Math.max(-180, Math.min(180, Math.max(-7, Math.min(7, (target - st.x) * 5)) / 7 * 180));
    const delta = Math.max(-25, Math.min(25, want - st.w));
    a -= (delta * Math.PI) / 180;
    const [x, y] = at();
    sim.pointer('pointerMove', x, y);
  };
}

function wireBot(): Bot {
  let held = 0;
  return (sim, st) => {
    const u = st.th + 0.35 * st.om;
    const want = u > 0.5 ? -1 : u < -0.5 ? 1 : 0;
    if (want === held) return;
    if (want === 0) sim.pointer('pointerUp', 0, -6);
    else sim.pointer(held === 0 ? 'pointerDown' : 'pointerMove', want * 2, -6);
    held = want;
  };
}

function sailBot(): Bot {
  let pending: null | { x: number; y: number; at: number } = null;
  return (sim, st, f) => {
    if (pending) { if (f >= pending.at) { sim.pointer('pointerUp', pending.x, pending.y); pending = null; } return; }
    if (f % 6) return;
    const g = st.gate < SAIL.gates.length ? SAIL.gates[st.gate] : null;
    const tx = g ? g.x : SAIL.dock.x, ty = g ? g.y + 0.6 : SAIL.dock.y;
    const dx = tx - st.x, dy = ty - st.y, d = Math.hypot(dx, dy) || 1;
    const sp = Math.min(4, 1.2 + d);
    const vx = (dx / d) * sp - st.vx, vy = (dy / d) * sp - st.vy, l = Math.hypot(vx, vy);
    if (l < 1.2) return;
    const L = Math.max(0.45, (l * 0.1) / 0.18);
    sim.pointer('pointerDown', 0, 0);
    pending = { x: (vx / l) * L, y: (vy / l) * L, at: f + 6 };
  };
}

function grooveBot(): Bot {
  return (sim, st) => {
    for (const n of st.notes) {
      if (n.done) continue;
      const y = GROOVE.hitY + (n.at - st.song) * GROOVE.speed;
      if (Math.abs(y - GROOVE.hitY) < 0.12) sim.pointer('pointerDown', GROOVE.lanes[n.lane], GROOVE.hitY);
    }
  };
}

function mazeBot(): Bot {
  const P = heartPath();
  let k = 0;
  return (sim, st, f) => {
    if (f === 0) { sim.pointer('pointerDown', P[0][0], P[0][1]); return; }
    k = Math.min(P.length - 1, k + 1);
    sim.pointer('pointerMove', P[k][0], P[k][1]);
    void st;
  };
}

function tunnelBot(crash = false): Bot {
  return (sim, st) => {
    const ring = st.rings.filter((r: any) => r.live && !r.judged).sort((a: any, b: any) => b.r - a.r)[0];
    if (!ring) return;
    const step = 360 / TUNNEL.seg;
    const deg = (ring.gap + ring.len / 2) * step + (crash ? 180 : 0);
    const a = (deg * Math.PI) / 180;
    sim.pointer('pointerMove', TUNNEL.cx + Math.cos(a) * 2, TUNNEL.cy + Math.sin(a) * 2);
  };
}

function shooterBot(): Bot {
  let fx = 0, sx = 0;
  return (sim, st, f) => {
    if (f === 0) { fx = 0; sx = st.x; sim.pointer('pointerDown', 0, -5); return; }
    const foes = st.enemies.filter((e: any) => !e.dead && e.y > st.y + 1).sort((a: any, b: any) => a.y - b.y);
    const shot = st.shots.find((s: any) => Math.abs(s.x - st.x) < 0.7 && s.y > st.y && s.y < st.y + 3);
    let target = foes[0] ? foes[0].x : 0;
    if (shot) target = st.x + (shot.x > st.x ? -1.2 : 1.2);
    sim.pointer('pointerMove', fx + (target - sx) / 1.2, -5);
  };
}

function duckBot(): Bot {
  const planks = pierPlanks();
  return (sim, st) => {
    const L = st.lead;
    if (L.air) return;
    const edge = planks.find(([, b]) => b >= L.x);
    if (edge && edge[1] - L.x <= 0.18 && edge[1] < 90) sim.pointer('pointerDown', 0, 0);
  };
}

function bossBot(): Bot {
  let s: ReturnType<typeof strokes> | null = null;
  return (sim, st, f) => {
    s ??= strokes(sim);
    if (!s.busy() && st.started) {
      const ph = ['eyes', 'rain', 'sparks'][st.phase];
      if (ph === 'eyes' && f % 6 === 0) {
        const e = st.eyes.find((x: any) => x.shut <= 0);
        if (e) s.tap(st.cx + e.ox, BOSS.cloudY + e.oy);
      } else if (ph === 'rain') {
        const d = st.drops.filter((x: any) => !x.back).sort((a: any, b: any) => a.y - b.y)[0];
        if (d) s.stroke(d.x, d.y - 0.9, d.x, d.y + 0.5);
      } else if (ph === 'sparks') {
        const sp = st.sparks.filter((x: any) => !x.back).sort((a: any, b: any) => a.y - b.y)[0];
        if (sp) s.stroke(sp.x - 0.8, sp.y, sp.x + 0.8, sp.y);
      }
    }
    s.run();
  };
}

const WIN_BOTS: Record<number, () => Bot> = {
  1: jarBot, 2: catBot, 3: candleBot, 4: () => wheelBot(false), 5: wireBot, 6: sailBot,
  7: grooveBot, 8: mazeBot, 9: () => tunnelBot(false), 10: shooterBot, 11: duckBot, 12: bossBot,
};
/** Chapters an idle player does not lose get a bot that plays badly on purpose. */
const LOSE_BOTS: Partial<Record<number, () => Bot>> = { 4: () => wheelBot(true), 9: () => tunnelBot(true) };

/** Plays a chapter until it ends (or the clock is long gone); returns the sim. */
function play(n: number, bot: Bot | null, vars?: Map<string, Val>, seed = 7) {
  const p = midnightParcelProject();
  const v = vars ?? freshVars(p);
  const sim = simulate(p, `Ch${n}`, v, seed);
  const c = CHAPTERS[n - 1];
  const st = sim.state(c.scriptName);
  let f = 0;
  sim.tick(90); // the instruction banner, then GO
  expect(v.get('phase')).toBe('play');
  const limit = Math.ceil((c.time + 4) * 60);
  while (f < limit && v.get('phase') === 'play') { bot?.(sim, st, f); sim.tick(); f++; }
  sim.tick(300); // the result moment, the Result screen, story auto-advance
  return { p, sim, st, vars: v };
}

// ---------- tests ----------

describe('Midnight Parcel: the project', () => {
  const p = midnightParcelProject();

  it('is listed as a 2D mini-game collection', () => {
    const ex = EXAMPLES.find((e) => e.id === 'collection')!;
    expect(ex).toBeDefined();
    expect(ex.category).toEqual(['collection']);
    expect(ex.genre).toBe('Mini-games');
    expect(ex.mode).toBe('2d');
    expect(p.example).toBe('collection');
  });

  it('has a title, a chapter map, a story card, twelve chapter scenes and an ending', () => {
    expect(p.scenes.map((s) => s.name)).toEqual(['Title', 'Map', 'Story', ...CHAPTERS.map((c) => `Ch${c.n}`), 'Ending']);
    expect(p.scenes.find((s) => s.id === p.start)?.name).toBe('Title');
    expect(CHAPTERS.length).toBeGreaterThanOrEqual(10);
    expect(new Set(CHAPTERS.map((c) => c.gesture)).size).toBe(CHAPTERS.length);
    for (const c of CHAPTERS) {
      const s = p.scenes.find((x) => x.name === `Ch${c.n}`)!;
      expect(c.time, c.name).toBeGreaterThanOrEqual(10);
      expect(c.time, c.name).toBeLessThanOrEqual(50);
      const dir = s.objects.find((o) => o.name === 'Director')!;
      expect(dir.behaviours[0].name).toBe('Chapter director');
      expect(dir.behaviours[0].settings).toMatchObject({ chapter: c.n, time: c.time, survive: c.survive, intro: c.intro });
      expect(s.objects.find((o) => o.name === 'Game')!.behaviours[0].name).toBe(c.scriptName);
      expect(s.post?.enabled, `${c.name} has post effects`).toBe(true);
      expect(s.rules.some((r) => r.then.some((a) => a.type === 'save'))).toBe(true);
    }
  });

  it('uses a neon UI theme, library art and saved stars and best scores', () => {
    expect(p.settings.ui?.theme).toBe('neon');
    expect(p.assets.length).toBeGreaterThan(8);
    for (const a of p.assets) expect(String(a.meta.url)).toMatch(/^library\//);
    for (const c of CHAPTERS) {
      expect(p.variables.find((v) => v.name === `s${c.n}`)?.saved).toBe(true);
      expect(p.variables.find((v) => v.name === `b${c.n}`)?.saved).toBe(true);
    }
    expect(p.variables.find((v) => v.name === 'unlocked')?.saved).toBe(true);
  });
});

describe.each(CHAPTERS.map((c) => [c.n, c.name] as const))('chapter %i · %s', (n) => {
  it('can be won by touch, with stars, best score and the next chapter unlocked', () => {
    const { vars, sim } = play(n, WIN_BOTS[n]());
    expect(vars.get('outcome'), `why: ${String(vars.get('why'))}`).toBe('win');
    expect(Number(vars.get(`s${n}`))).toBeGreaterThanOrEqual(1);
    expect(Number(vars.get(`b${n}`))).toBeGreaterThan(0);
    expect(Number(vars.get('unlocked'))).toBe(Math.min(12, n + 1));
    expect(vars.get('nav')).toBe(n === 12 ? 'finale' : 'next');
    expect(sim.screens).toContain('Result');
  });

  it('can be lost', () => {
    const lose = LOSE_BOTS[n];
    const { vars, sim } = play(n, lose ? lose() : null);
    expect(vars.get('outcome')).toBe('lose');
    expect(String(vars.get('why')).length).toBeGreaterThan(0);
    expect(Number(vars.get(`s${n}`))).toBe(0);
    expect(sim.screens).toContain('Result');
  });
});

describe('Midnight Parcel: the chain', () => {
  it('rolls on in story mode: win → story card of the next chapter → its scene', () => {
    const p = midnightParcelProject();
    const vars = freshVars(p);
    vars.set('story', true);
    const { sim } = play(1, WIN_BOTS[1](), vars);
    expect(vars.get('chapter')).toBe(2);
    expect(sim.scenes).toContain('Story');
    const card = simulate(p, 'Story', vars);
    expect(vars.get('cardTitle')).toBe('Chapter 2 · Cat Nap');
    expect(vars.get('cardClock')).toBe('11:49 PM');
    card.pointer('pointerDown', 0, 0);
    expect(card.scenes).toEqual([]);  // too early: the card is still popping in
    card.tick(70);
    card.pointer('pointerDown', 0, 0);
    expect(card.scenes).toEqual(['Ch2']);
  });

  it('waits for the buttons outside story mode', () => {
    const p = midnightParcelProject();
    const vars = freshVars(p);
    vars.set('story', false);
    const { sim } = play(3, WIN_BOTS[3](), vars);
    expect(vars.get('outcome')).toBe('win');
    expect(sim.scenes).toEqual([]);
    expect(vars.get('chapter')).toBe(3);
  });

  it('shows stars and locks on the map, and plays an open stop', () => {
    const p = midnightParcelProject();
    const vars = freshVars(p);
    vars.set('s1', 3); vars.set('s2', 1); vars.set('unlocked', 3);
    const map = simulate(p, 'Map', vars);
    expect(vars.get('totalStars')).toBe(4);
    expect(vars.get('chapter')).toBe(3);
    const actor = (n: string) => map.actors.find((a) => a.name === n)!;
    expect(actor('Stop 1 face').color).toBe('#FFC23D');
    expect(actor('Stop 2 face').color).toBe('#29E7FF');
    expect(actor('Stop 1 stars').text).toBe('★★★');
    expect(actor('Stop 4 lock').visible).toBe(true);
    expect(actor('Stop 3 lock').visible).toBe(false);
    map.tick(60);
    const stop = (n: number) => actor(`Stop ${n}`);
    map.pointer('pointerDown', stop(4).x, stop(4).y);
    map.tick(30);
    expect(map.scenes).toEqual([]);
    map.pointer('pointerDown', stop(2).x, stop(2).y);
    map.tick(30);
    expect(map.scenes).toEqual(['Story']);
    expect(vars.get('chapter')).toBe(2);
    expect(vars.get('story')).toBe(false);
  });

  it('offers a skip after a second loss in a row and keeps the better stars', { timeout: 30000 }, () => {
    const p = midnightParcelProject();
    const vars = freshVars(p);
    play(1, null, vars);
    expect(vars.get('nav')).toBe('');
    expect(vars.get('fails')).toBe(1);
    play(1, null, vars);
    expect(vars.get('nav')).toBe('skip');
    expect(vars.get('unlocked')).toBe(2);
    play(1, WIN_BOTS[1](), vars);
    expect(vars.get('fails')).toBe(0);
    const stars = Number(vars.get('s1'));
    vars.set('s1', 3);
    play(1, WIN_BOTS[1](), vars);
    expect(Number(vars.get('s1'))).toBe(3);
    expect(stars).toBeGreaterThanOrEqual(1);
  });

  it('starts the story at the first chapter without stars and adds up the stars at the end', () => {
    const p = midnightParcelProject();
    const vars = freshVars(p);
    vars.set('s1', 2); vars.set('s2', 3); vars.set('unlocked', 3);
    simulate(p, 'Title', vars);
    expect(vars.get('chapter')).toBe(3);
    expect(vars.get('totalStars')).toBe(5);
    simulate(p, 'Ending', vars);
    expect(vars.get('totalStars')).toBe(5);
  });

  it('uses each candle, lane and gate the scene shows', () => {
    const p = midnightParcelProject();
    const ch3 = p.scenes.find((s) => s.name === 'Ch3')!;
    expect(CANDLE_X.every((_, i) => ch3.objects.some((o) => o.name === `Flame ${i + 1}`))).toBe(true);
    const ch6 = p.scenes.find((s) => s.name === 'Ch6')!;
    expect(SAIL.gates.every((_, i) => ch6.objects.some((o) => o.name === `Buoy ${i + 1}L`))).toBe(true);
    const ch8 = p.scenes.find((s) => s.name === 'Ch8')!;
    expect(ch8.objects.filter((o) => o.name.startsWith('Path ')).length).toBe(heartPath().length - 1);
  });
});

// ---------- in a game feed (Swipe & Play) ----------

describe('Midnight Parcel in a game feed', () => {
  const p = midnightParcelProject();
  /** The variables a feed run starts with (the entry's play.set on fresh values). */
  const runVars = () => { const v = freshVars(p); v.set('story', false); v.set('feedStage', 1); v.set('feedBank', 0); v.set('runScore', 0); return v; };
  /** Plays a chapter in a feed until it moves on to another scene or shows the Result screen. */
  function feedChapter(n: number, vars: Map<string, Val>, feed: FeedStub, bot: Bot | null) {
    const sim = simulate(p, `Ch${n}`, vars, 7, feed);
    const st = sim.state(CHAPTERS[n - 1].scriptName);
    sim.tick(90);
    const limit = Math.ceil((CHAPTERS[n - 1].time + 4) * 60);
    for (let f = 0; f < limit && vars.get('phase') === 'play'; f++) { bot?.(sim, st, f); sim.tick(); }
    for (let i = 0; i < 240 && !sim.scenes.length && !sim.screens.includes('Result'); i++) sim.tick();
    return { sim, st };
  }

  it('a run is Jar Jam, Wobble Wire, Groove Gate and Duck Parade in a row: level events between, the points add up, the last one ends at the Result screen', { timeout: 30000 }, () => {
    const feed: FeedStub = { mode: 'play', overs: 0, levels: [] };
    const vars = runVars();
    let bank = 0;
    for (const [i, n, next] of [[0, 1, 5], [1, 5, 7], [2, 7, 11]]) {
      const { sim } = feedChapter(n, vars, feed, WIN_BOTS[n]());
      expect(vars.get('outcome'), `chapter ${n}`).toBe('win');
      expect(sim.scenes, `chapter ${n}`).toEqual([`Ch${next}`]);
      expect(sim.screens).not.toContain('Result');   // on before the Result screen
      expect(feed.levels).toEqual([1, 2, 3].slice(0, i + 1));
      expect(Number(vars.get('score'))).toBeGreaterThan(0);
      bank += Number(vars.get('score'));
      expect(vars.get('feedBank')).toBe(bank);
      expect(vars.get('feedStage')).toBe(i + 2);
    }
    const { sim } = feedChapter(11, vars, feed, WIN_BOTS[11]());
    expect(vars.get('outcome')).toBe('win');
    expect(sim.scenes).toEqual([]);
    expect(sim.screens).toContain('Result');        // the feed's results screen: the run is over
    expect(feed.levels).toEqual([1, 2, 3]);
    expect(vars.get('runScore')).toBe(bank + Number(vars.get('score')));
  });

  it('a lost chapter ends the run at the Result screen with the points so far', () => {
    const feed: FeedStub = { mode: 'play', overs: 0, levels: [] };
    const vars = runVars();
    vars.set('feedStage', 2); vars.set('feedBank', 120);
    const { sim } = feedChapter(5, vars, feed, null);
    expect(vars.get('outcome')).toBe('lose');
    expect(sim.scenes).toEqual([]);
    expect(sim.screens).toContain('Result');
    expect(feed.levels).toEqual([]);
    expect(vars.get('runScore')).toBe(120 + Number(vars.get('score')));
  });

  it('the preview digs out the key in Jar Jam by itself and ignores touches; it never chains', () => {
    const feed: FeedStub = { mode: 'preview', overs: 0, levels: [] };
    const vars = freshVars(p);
    vars.set('story', false);
    const sim = simulate(p, 'Ch1', vars, 7, feed);
    const st = sim.state('Jar Jam');
    sim.tick(90);
    expect(vars.get('phase')).toBe('play');
    const flying = () => st.bodies.filter((b: any) => b.flying).length;
    const n0 = flying();
    sim.pointer('pointerDown', st.key.x, st.key.y);
    sim.pointer('pointerDown', st.bodies[st.bodies.length - 1].x, st.bodies[st.bodies.length - 1].y);
    expect(flying()).toBe(n0);
    for (let f = 0; f < 34 * 60 && vars.get('phase') === 'play'; f++) sim.tick();
    expect(vars.get('outcome')).toBe('win');
    sim.tick(120);
    expect(sim.screens).toContain('Result');        // in a feed's preview: the demo starts again
    expect(sim.scenes).toEqual([]);
    expect(feed.levels).toEqual([]);
  });

  it('the chain script sits in its four chapters only and does nothing outside a feed', () => {
    for (const sc of p.scenes) {
      const has = sc.objects.some((o) => o.name === 'Feed run');
      expect(has, sc.name).toBe(['Ch1', 'Ch5', 'Ch7', 'Ch11'].includes(sc.name));
    }
    const vars = freshVars(p);
    vars.set('story', false);
    const { sim } = play(1, WIN_BOTS[1](), vars);
    expect(sim.scenes).toEqual([]);
    expect(vars.get('runScore')).toBe(0);
    expect(vars.get('feedStage')).toBe(1);
  });

  it('the gallery example carries its feed setup', () => {
    const q = EXAMPLES.find((e) => e.id === 'collection')!.make();
    const feed = q.settings.feed!;
    expect(feed.play?.scene).toBe('Ch1');
    expect(feed.play?.set).toMatchObject({ story: false, feedStage: 1, feedBank: 0, runScore: 0 });
    expect(feed.preview).toMatchObject({ scene: 'Ch1', autoplay: 'none' });
    expect(feed.results).toEqual({ screens: ['Result'] });
    expect(feed.score).toBe('runScore');
    expect(q.screens.some((sc) => sc.name === 'Result')).toBe(true);
    for (const v of ['feedStage', 'feedBank', 'runScore']) expect(q.variables.some((x) => x.name === v), v).toBe(true);
    expect(feed.palette).toHaveLength(6);
  });
});
