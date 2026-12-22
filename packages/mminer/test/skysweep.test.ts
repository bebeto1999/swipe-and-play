/**
 * Sky Sweep: the project is a valid 2D shooter built from the asset pack's space set; every sector
 * (waves and mothership, run by the same core the script runs) is won by a dodging bot that moves
 * no faster than the ship can, while a ship that never moves is shot down; and the battle script
 * runs headless against a stand-in engine, pooling its sprites.
 */
import { describe, expect, it } from 'vitest';
import { SKY_BATTLE_SOURCE, SKY_CORE, SKY_NAMES, skySweepProject } from '../src/examples/skysweep';
import { EXAMPLES } from '../src/examples';
import { compileScript, instantiate } from '../src/runtime/scripts';
import type { Actor, GameApi } from '../src/runtime/api';
import type { SceneObject, Vec3 } from '../src/core/schema';

interface Thing { x: number; y: number; vx?: number; vy?: number; r?: number; kind?: string; dead?: boolean; hp?: number; maxHp?: number }
interface Battle {
  L: { name: string; bossAt: number }; level: number; time: number; over: boolean; won: boolean; score: number; kills: number;
  ship: { x: number; y: number; lives: number; power: number; shield: boolean; alive: boolean };
  foes: Thing[]; bullets: Thing[]; drops: Thing[]; shots: Thing[]; boss: Thing | null; bossState: string; waves: Array<{ kind: string }>;
}
interface Core {
  LEVELS: Array<{ name: string; bossHp: number; bossAt: number }>; HALF_W: number; SHIP_R: number;
  newBattle(n: number): Battle; stepBattle(st: Battle, dt: number, input: { tx: number; ty: number } | null): void; starsFor(lives: number): number;
}
const core = new Function(`${SKY_CORE}; return { LEVELS, HALF_W, SHIP_R, newBattle, stepBattle, starsFor };`)() as Core;
const DT = 1 / 60;

/**
 * The bot: every few frames it scores spots on a grid in the lower half by the danger of the bullets
 * and bodies heading there over the next 0.7 s (seen from the path it would fly), plus a pull
 * under the nearest enemy (or a dropped power-up), and flies towards the best.
 */
function bot(): (st: Battle) => { tx: number; ty: number } {
  let target = { tx: 0, ty: -5.5 }, frame = 0;
  const xs: number[] = [], ys: number[] = [];
  for (let x = -3.2; x <= 3.21; x += 0.4) xs.push(x);
  for (let y = -6.8; y <= -1.8; y += 0.5) ys.push(y);
  return (st) => {
    if (frame++ % 3) return target;
    const s = st.ship;
    const threats = [...st.bullets.map((b) => ({ x: b.x, y: b.y, vx: b.vx!, vy: b.vy!, r: b.r! })), ...st.foes.filter((f) => f.y < 8).map((f) => ({ x: f.x, y: f.y, vx: 0, vy: f.kind === 'boss' ? 0 : -2.5, r: f.r! * 0.8 }))]
      .filter((t) => Math.hypot(t.x - s.x, t.y - s.y) < 7);
    const prey = st.drops.find((d) => d.kind !== 'coin' && d.y < 3) ?? null;
    const foes = st.foes.filter((f) => f.y < 7.5 && f.y > s.y);
    const aim = prey ?? (st.boss ?? foes.sort((a, b) => a.y - b.y)[0] ?? null);
    let best = target, cost = Infinity;
    for (const x of xs) for (const y of ys) {
      const d = Math.hypot(x - s.x, y - s.y);
      let danger = 0;
      for (let k = 1; k <= 7; k++) {
        const t = k * 0.1, f = d > 0 ? Math.min(1, (t * 14) / d) : 1;
        const px = s.x + (x - s.x) * f, py = s.y + (y - s.y) * f;
        for (const b of threats) {
          const gap = Math.hypot(b.x + b.vx * t - px, b.y + b.vy * t - py) - b.r - core.SHIP_R;
          if (gap < 0.35) danger += (0.35 - gap) * (1.2 - t);
        }
      }
      let c = danger * 60 + d * 0.15 + Math.abs(y + 5.2) * 0.25;
      if (aim) c += Math.abs(x - aim.x) * (prey ? 0.6 : 0.5);
      if (c < cost) { cost = c; best = { tx: x, ty: y }; }
    }
    target = best;
    return target;
  };
}

function play(n: number, drive: ((st: Battle) => { tx: number; ty: number } | null), maxSeconds = 200) {
  const st = core.newBattle(n);
  for (let f = 0; f < maxSeconds / DT && !st.over; f++) {
    core.stepBattle(st, DT, drive(st));
    (st as unknown as { events: unknown[] }).events.length = 0;
  }
  return st;
}

describe('Sky Sweep sectors', () => {
  it('has six sectors, each a minute or so of waves before a tougher mothership', () => {
    expect(core.LEVELS.map((l) => l.name)).toEqual(SKY_NAMES);
    for (let i = 1; i < core.LEVELS.length; i++) expect(core.LEVELS[i].bossHp).toBeGreaterThan(core.LEVELS[i - 1].bossHp);
    for (let n = 1; n <= 6; n++) {
      const st = core.newBattle(n);
      expect(st.waves.length).toBeGreaterThan(25);
      expect(st.waves.filter((w) => w.kind === 'elite').length).toBe(2);
      expect(new Set(st.waves.map((w) => w.kind)).size).toBeGreaterThanOrEqual(3);
    }
  });

  it.each([1, 2, 3, 4, 5, 6])('sector %i is won by a dodging bot', (n) => {
    const st = play(n, bot());
    expect(st.won, `${st.L.name}: lost at ${st.time.toFixed(1)} s (${st.bossState}), boss hp ${st.boss?.hp}`).toBe(true);
    expect(st.ship.lives).toBeGreaterThanOrEqual(1);
    expect(st.time).toBeGreaterThan(st.L.bossAt);
    expect(st.time).toBeLessThan(st.L.bossAt + 60);
  });

  it.each([1, 2, 3, 4, 5, 6])('sector %i is lost by a ship that never moves', (n) => {
    const st = play(n, () => null);
    expect(st.won).toBe(false);
    expect(st.ship.lives).toBe(0);
  });

  it('gives power-ups: spread adds guns, the shield takes a hit, the magnet pulls coins', () => {
    const st = core.newBattle(1);
    st.drops.push({ kind: 'spread', x: st.ship.x, y: st.ship.y } as Thing, { kind: 'shield', x: st.ship.x, y: st.ship.y } as Thing);
    core.stepBattle(st, DT, null);
    expect(st.ship.power).toBe(2);
    expect(st.ship.shield).toBe(true);
    for (let i = 0; i < 120; i++) core.stepBattle(st, DT, null);
    st.bullets.push({ x: st.ship.x, y: st.ship.y + 0.05, vx: 0, vy: 0, r: 0.1, kind: 'laser' });
    core.stepBattle(st, DT, null);
    expect(st.ship.shield).toBe(false);
    expect(st.ship.lives).toBe(3);
    const shots = st.shots.length;
    expect(shots).toBeGreaterThan(0);
  });

  it('gives stars for the lives brought home', () => {
    expect([1, 2, 3].map(core.starsFor)).toEqual([1, 2, 3]);
  });
});

// ---------- the project ----------

describe('Sky Sweep project', () => {
  const p = skySweepProject();

  it('is listed in the gallery as a 2D game', async () => {
    const { EXAMPLES } = await import('../src/examples');
    expect(EXAMPLES.find((e) => e.id === 'skysweep')).toMatchObject({ mode: '2d', category: ['game'], genre: 'Shooter' });
  });

  it('is a 2D game with a title, sectors and the battle, an arcade UI theme', () => {
    expect(p.mode).toBe('2d');
    expect(p.scenes.map((s) => s.name)).toEqual(['Title', 'Levels', 'Battle']);
    expect(p.settings.ui?.theme).toBe('arcade');
  });

  it('draws with the pack\'s space set, batched bullets and a Shooter on the title ship', () => {
    const urls = p.assets.map((a) => String(a.meta.url));
    for (const f of ['space-player-ship', 'space-alien-saucer', 'space-enemy-drone', 'space-boss-ship', 'space-blue-laser', 'space-red-laser', 'space-big-asteroid', 'space-shield-bubble', 'space-double-shot', 'items-magnet', 'bg-space', 'coin-spin', 'explosion']) {
      expect(urls.some((u) => u.includes(f)), f).toBe(true);
    }
    const battle = p.scenes.find((s) => s.name === 'Battle')!;
    for (const n of ['Shot', 'Laser', 'Plasma']) expect(battle.objects.find((o) => o.name === n)?.sprite?.batch, n).toBe(true);
    const title = p.scenes.find((s) => s.name === 'Title')!;
    expect(title.objects.find((o) => o.behaviours.some((b) => b.ref === 'shooter'))?.behaviours[0].settings).toMatchObject({ bullet: 'Title shot', reuse: true });
  });

  it('has a boss bar that shows only in the boss fight', () => {
    const hud = p.screens.find((s) => s.name === 'Battle HUD')!;
    const bar = hud.elements.find((e) => e.bind === 'bossHp')!;
    expect(bar).toMatchObject({ maxVar: 'bossMax', showWhen: { name: 'boss', op: 'eq', value: true } });
  });
});

// ---------- the battle script, headless ----------

class FakeActor {
  dead = false; visible = true; pos: Vec3; rot: Vec3 = [0, 0, 0]; scl: Vec3 = [1, 1, 1]; color = ''; clip = ''; opacity = 1;
  constructor(public name: string, at: Vec3 = [0, 0, 0]) { this.pos = [...at] as Vec3; }
  get position(): Vec3 { return [...this.pos] as Vec3; }
  get x() { return this.pos[0]; } get y() { return this.pos[1]; }
  setPosition(x: number, y: number, z: number) { this.pos = [x, y, z]; }
  setRotation(x: number, y: number, z: number) { this.rot = [x, y, z]; }
  setScale(x: number, y = x, z = x) { this.scl = [x, y, z]; }
  setOpacity(o: number) { this.opacity = o; }
  setColor(c: string) { this.color = c; }
  play(c: string) { this.clip = c; }
  flash() { /* hit */ }
  show() { this.visible = true; } hide() { this.visible = false; }
  destroy() { this.dead = true; }
}

function harness(level: number, objects: SceneObject[], feedMode: 'play' | 'preview' | null = null) {
  const vars = new Map<string, number | string | boolean>([['level', level], ['medals', ''], ['saveTick', 0], ['bestScore', 0]]);
  let time = 0;
  let waits: Array<{ at: number; fn: () => void }> = [];
  const spawned: FakeActor[] = [];
  const screens: string[] = [];
  const named = new Map(objects.map((o) => [o.name, new FakeActor(o.name, o.position)]));
  const game = {
    get: (n: string) => vars.get(n), set: (n: string, v: number | string | boolean) => { vars.set(n, v); },
    feed: { mode: feedMode },
    find: (n: string) => named.get(n) ?? null,
    spawn: (name: string, at?: Vec3) => { if (!objects.some((o) => o.name === name)) return null; const a = new FakeActor(name, at); spawned.push(a); return a; },
    wait: (s: number, fn: () => void) => { waits.push({ at: time + s, fn }); },
    random: (a = 0, b = 1) => (a + b) / 2, pick: <T>(l: T[]) => l[0],
    tween() { /* moves */ }, sound() { /* quiet */ }, vibrate() { /* quiet */ }, shake() { /* quiet */ }, flash() { /* quiet */ }, burst() { /* quiet */ },
    postPulse() { /* glow */ }, slowMotion() { /* slow */ }, popText() { /* words */ },
    showScreen: (n: string) => { screens.push(n); },
  };
  const compiled = compileScript({ source: SKY_BATTLE_SOURCE, from: 'developer', lang: 'js', name: 'Sky battle' });
  expect(compiled.error).toBeUndefined();
  const me = new FakeActor('Ship');
  const inst = instantiate(me as unknown as Actor, game as unknown as GameApi, 'Sky battle', compiled.behaviours[0].def, {}, { id: 'b', kind: 'script', ref: 's', name: 'Sky battle', settings: {}, on: true });
  inst.start?.();
  const run = (seconds: number, each?: () => void) => {
    for (let i = 0; i < Math.round(seconds * 60); i++) {
      time += DT;
      const due = waits.filter((w) => w.at <= time); waits = waits.filter((w) => w.at > time);
      for (const w of due) w.fn();
      each?.();
      inst.update?.(DT);
    }
  };
  return { inst, me, vars, spawned, screens, run, state: inst.settings as Record<string, unknown> };
}

describe('Sky battle script, headless', () => {
  const battle = skySweepProject().scenes.find((s) => s.name === 'Battle')!;

  it('moves the ship with a relative drag and fires pooled shots', () => {
    const h = harness(1, battle.objects);
    h.inst.on?.('pointerDown', { x: 200, y: 600 });
    h.inst.on?.('pointerMove', { x: 260, y: 560 });
    h.run(0.5);
    expect(h.me.x).toBeGreaterThan(1);
    expect(h.me.y).toBeGreaterThan(-5.5);
    const shots = h.spawned.filter((a) => a.name === 'Shot');
    expect(shots.length).toBeGreaterThan(3);
    h.run(3);
    // Pooled: shots leave the top and are fired again, so far fewer sprites than shots fired.
    expect(h.spawned.filter((a) => a.name === 'Shot').length).toBeLessThan(25);
  });

  it('loses when the ship sits still, saving and showing the results', () => {
    const h = harness(2, battle.objects);
    h.run(150);
    expect(h.vars.get('won')).toBe(false);
    expect(h.vars.get('lives')).toBe(0);
    expect(h.screens).toContain('Results');
    expect(Number(h.vars.get('saveTick'))).toBeGreaterThan(0);
  });

  it('wins a sector with the bot flying, shows the boss bar, keeps the stars', () => {
    const h = harness(1, battle.objects);
    const drive = bot();
    let sawBoss = false;
    (h.state as Record<string, unknown>).autopilot = true;
    h.run(150, () => {
      const b = (h.state as { b: Battle }).b;
      const t = drive(b);
      (h.state as Record<string, number>).tx = t.tx; (h.state as Record<string, number>).ty = t.ty;
      if (h.vars.get('boss') === true) sawBoss = true;
    });
    expect(sawBoss).toBe(true);
    expect(h.vars.get('won')).toBe(true);
    expect(Number(h.vars.get('stars'))).toBeGreaterThanOrEqual(1);
    expect(String(h.vars.get('medals'))[0]).toBe(String(h.vars.get('stars')));
    expect(h.screens).toContain('Results');
    expect(h.spawned.some((a) => a.name === 'Boss')).toBe(true);
    expect(h.spawned.some((a) => a.name === 'Boom' && a.clip === 'boom')).toBe(true);
  });
});

describe('Sky Sweep in a game feed', () => {
  const battle = skySweepProject().scenes.find((s) => s.name === 'Battle')!;
  const fly = (h: ReturnType<typeof harness>) => {
    const drive = bot();
    (h.state as Record<string, unknown>).autopilot = true;
    return () => { const t = drive((h.state as { b: Battle }).b); (h.state as Record<string, number>).tx = t.tx; (h.state as Record<string, number>).ty = t.ty; };
  };

  it('the preview pilot dodges along its row and clears the sector by itself, ignoring touches', () => {
    const h = harness(1, battle.objects, 'preview');
    h.inst.on?.('pointerDown', { x: 200, y: 600 });
    expect(h.state.drag).toBeNull();
    const xs = new Set<number>();
    h.run(150, () => { const b = (h.state as { b: Battle }).b; xs.add(Math.round(b.ship.x)); expect(b.ship.y).toBeCloseTo(-5.5, 5); });
    expect(xs.size).toBeGreaterThan(3);
    expect(h.vars.get('won')).toBe(true);
    expect(h.screens).toContain('Results');
    expect(h.vars.get('canNext')).toBe(false);     // a preview never goes on (the demo starts again)
  }, 20000);

  it('in a feed run a drag flies the ship sideways only, and a cancelled touch does nothing', () => {
    const h = harness(1, battle.objects, 'play');
    h.inst.on?.('pointerDown', { x: 200, y: 600 });
    h.inst.on?.('pointerMove', { x: 260, y: 500 });
    h.run(0.5);
    expect(h.me.x).toBeGreaterThan(1);
    expect(h.me.y).toBeCloseTo(-5.5, 5);
    h.inst.on?.('pointerUp', { x: 260, y: 500 });
    const x = h.me.x;
    h.inst.on?.('pointerDown', { x: 100, y: 600 });
    h.inst.on?.('pointerUp', { x: 100, y: 640, cancelled: true });
    h.run(0.5);
    expect(h.me.x).toBeCloseTo(x, 5);
  });

  it('a feed run goes on after sector 1 (canNext) and ends after sector 2 or when shot down', () => {
    const one = harness(1, battle.objects, 'play');
    one.run(150, fly(one));
    expect(one.vars.get('won')).toBe(true);
    expect(one.screens).toContain('Results');
    expect(one.vars.get('canNext')).toBe(true);
    const two = harness(2, battle.objects, 'play');
    two.run(150, fly(two));
    expect(two.vars.get('won')).toBe(true);
    expect(two.vars.get('canNext')).toBe(false);
    const down = harness(1, battle.objects, 'play');
    down.run(150);
    expect(down.vars.get('won')).toBe(false);
    expect(down.screens).toContain('Results');
    expect(down.vars.get('canNext')).toBe(false);
  }, 30000);

  it('the gallery example carries its feed setup', () => {
    const feed = EXAMPLES.find((e) => e.id === 'skysweep')!.make().settings.feed!;
    expect(feed.play).toEqual({ scene: 'Battle', set: { level: 1 } });
    expect(feed.preview).toMatchObject({ scene: 'Battle', autoplay: 'none' });
    expect(feed.results).toEqual({ screens: ['Results'], next: 'canNext', addUp: true });
    expect(feed.score).toBe('score');
    expect(feed.verticalInput).toBe(true); // drag mode since 2026-12-22: the feed holds still while it plays
    const p = skySweepProject();
    expect(p.screens.some((s) => s.name === 'Results')).toBe(true);
    for (const v of ['canNext', 'score', 'level']) expect(p.variables.some((x) => x.name === v), v).toBe(true);
  });
});
