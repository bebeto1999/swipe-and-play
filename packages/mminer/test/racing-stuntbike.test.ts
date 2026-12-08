/**
 * Stunt Bike: a bot on the four buttons (gas, and leaning to keep the bike level) rides every track
 * to the finish; a rider who never touches the buttons runs out of time; barrels, pits and head-first
 * landings send the bike back to the last checkpoint with the clock still running; landed flips take
 * seconds off; stars and saved progress work; the project is complete.
 */
import { describe, expect, it } from 'vitest';
import { BIKE, STUNT_LEVELS, STUNT_SOURCE, stuntBikeProject } from '../src/examples/racing/stuntbike';
import { SIDE_JS } from '../src/examples/racing/side2d';
import { EXAMPLES } from '../src/examples';
import { compileScript } from '../src/runtime/scripts';
import { createWorld2D } from '../src/runtime/vehicle2d';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

const SCREEN = { width: 390, height: 844 };
const BTN = { back: { x: 45, y: 780, finger: 1 }, fwd: { x: 145, y: 780, finger: 2 }, brake: { x: 245, y: 780, finger: 3 }, gas: { x: 345, y: 780, finger: 4 } };
type Btn = keyof typeof BTN;

function start(levelNo: number, vars: Record<string, number | string | boolean> = {}, feed: 'play' | 'preview' | null = null) {
  const f = fakeGame({ level: levelNo, progress: '{}', ...vars }, SCREEN);
  f.feed.mode = feed;
  (f.game as Record<string, unknown>).world2d = createWorld2D;
  for (const n of ['Bike', 'Wheel back', 'Wheel front', 'Lean back', 'Lean forward', 'Brake pedal', 'Gas pedal', 'Sky', 'Far hills', 'Near hills', 'Clouds']) f.named.set(n, new FakeActor(n));
  const s = runScript(STUNT_SOURCE, 'Stunt Bike', f, new FakeActor('Track'), { level: 0 });
  s.start();
  const down = new Set<Btn>();
  const press = (want: Btn[]) => {
    for (const b of [...down]) if (!want.includes(b)) { down.delete(b); s.on('fingerUp', { ...BTN[b], fingers: down.size }); }
    for (const b of want) if (!down.has(b)) { down.add(b); s.on('fingerDown', { ...BTN[b], fingers: down.size }); }
  };
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  return { f, s, st: s.state, frame, press };
}

/** Full gas; in the air lean the bike towards level; on the ground lean forward if it wheelies too far. */
function ride(levelNo: number, opts: { idle?: boolean; maxSeconds?: number; feed?: 'play' } = {}) {
  const g = start(levelNo, {}, opts.feed ?? null);
  const { st } = g;
  for (let i = 0; i < 60 * (opts.maxSeconds ?? 120) && !st.over; i++) {
    g.frame();
    if (opts.idle) continue;
    const b = st.bike;
    const ang = ((b.angle + 180) % 360 + 360) % 360 - 180;
    const air = !b.grounded && !b.bodyTouch;
    const want: Btn[] = ['gas'];
    if (air) { if (ang > 8) want.push('fwd'); else if (ang < -12) want.push('back'); }
    else if (ang > 22) want.push('fwd');
    g.press(want);
  }
  return g;
}

describe('Stunt Bike tracks', () => {
  it('has at least ten tracks with barrels, loops, bridges, gaps and checkpoints, and sane medal times', () => {
    expect(STUNT_LEVELS.length).toBeGreaterThanOrEqual(10);
    const kinds = new Set(STUNT_LEVELS.flatMap((l) => l.pieces.map((p) => (p[0] === 'item' ? String(p[1]) : String(p[0])))));
    for (const k of ['barrel', 'loop', 'bridge', 'gap', 'ramp', 'cp', 'hills', 'step']) expect(kinds.has(k), k).toBe(true);
    for (const l of STUNT_LEVELS) { expect(l.gold).toBeLessThan(l.silver); expect(l.pieces.some((p) => p[0] === 'finish')).toBe(true); }
    expect(new Set(STUNT_LEVELS.map((l) => l.name)).size).toBe(STUNT_LEVELS.length);
  });

  for (let n = 1; n <= STUNT_LEVELS.length; n++) {
    it(`a rider on the buttons finishes track ${n} (${STUNT_LEVELS[n - 1].name})`, () => {
      const { st, f } = ride(n);
      if (process.env.DBG === 'times') console.log('TIME', n, (st.clock - st.bonus).toFixed(1), 'crashes', st.crashes);
      expect(st.over).toBe(true);
      expect(f.vars.get('won'), `${STUNT_LEVELS[n - 1].name}: at x ${st.bike.x.toFixed(1)} of ${st.C.finish}, ${st.crashes} crashes (${f.vars.get('resultTitle')})`).toBe(true);
      expect(st.crashes, 'crashes').toBe(0);
      const progress = JSON.parse(String(f.vars.get('progress')));
      expect(progress.s[n - 1]).toBeGreaterThanOrEqual(2);
      f.advance(2);
      expect(f.screens.has('Results')).toBe(true);
    });
  }

  it('a rider who never presses a button runs out of time', () => {
    const { st, f } = ride(1, { idle: true, maxSeconds: 90 });
    expect(st.over).toBe(true);
    expect(f.vars.get('won')).toBe(false);
    expect(f.vars.get('resultTitle')).toBe("Time's up!");
    expect(JSON.parse(String(f.vars.get('progress'))).s?.[0] ?? 0).toBe(0);
  });
});

describe('Stunt Bike rules, headless', () => {
  it('a barrel blows up and sends the bike back to the last checkpoint; the clock keeps running', () => {
    const n = STUNT_LEVELS.findIndex((l) => l.pieces.some((p) => p[1] === 'barrel')) + 1;
    const g = start(n);
    const r = g.st.barrels[0];
    const cp = g.st.C.cps.find((c: { x: number }) => c.x < r.x);
    if (cp) { g.st.bike.reset(cp.x + 0.5, cp.y + 1.05, 0); for (let i = 0; i < 10; i++) g.frame(); }
    g.st.bike.reset(r.x - 1.2, r.y + 0.6, 0);
    const t0 = g.st.clock;
    for (let i = 0; i < 20; i++) g.frame();
    expect(r.gone).toBe(true);
    expect(g.st.crashes).toBe(1);
    expect(g.f.sounds).toContain('smash');
    for (let i = 0; i < 90; i++) g.frame();
    expect(g.st.clock).toBeGreaterThan(t0 + 1.5);
    expect(Math.abs(g.st.bike.x - g.st.spawn.x)).toBeLessThan(1.5);
    expect(r.gone).toBe(false);   // barrels past the checkpoint come back
    expect(g.st.over).toBe(false);
  });

  it('landing head first is a crash; a landed flip takes a second off', () => {
    const g = start(1);
    for (let i = 0; i < 10; i++) g.frame();
    g.st.bike.reset(g.st.bike.x + 4, 2.4, 180);
    for (let i = 0; i < 90 && g.st.crashes === 0; i++) g.frame();
    expect(g.st.crashes).toBe(1);
    const h = start(1);
    for (let i = 0; i < 10; i++) h.frame();
    // Throw it up spinning backwards: lean back until a full turn is done, then level out.
    h.st.bike.reset(h.st.bike.x + 3, 9, 0);
    h.st.bike.vy = 6;
    for (let i = 0; i < 240 && h.st.flips === 0 && h.st.crashes === 0; i++) {
      const b = h.st.bike;
      h.press(b.airSpin < 300 ? ['back'] : (((b.angle % 360) + 360) % 360) > 180 ? ['back'] : ['fwd']);
      h.frame();
    }
    expect(h.st.crashes).toBe(0);
    expect(h.st.flips).toBe(1);
    expect(h.st.bonus).toBe(1);
    expect(h.f.vars.get('flipText')).toBe('−1 s');
  });

  it('stars follow the clock (minus flips) and progress only goes up', () => {
    const slow = start(1);
    slow.st.clock = STUNT_LEVELS[0].silver + 5;
    slow.st.bike.reset(slow.st.C.finish + 1, 1.1, 0);
    for (let i = 0; i < 30 && !slow.st.over; i++) slow.frame();
    expect(JSON.parse(String(slow.f.vars.get('progress'))).s[0]).toBe(1);
    const flips = start(1, { progress: String(slow.f.vars.get('progress')) });
    flips.st.clock = STUNT_LEVELS[0].gold + 1.5;
    flips.st.bonus = 2;
    flips.st.bike.reset(flips.st.C.finish + 1, 1.1, 0);
    for (let i = 0; i < 30 && !flips.st.over; i++) flips.frame();
    expect(JSON.parse(String(flips.f.vars.get('progress'))).s[0]).toBe(3);
  });
});

describe('Stunt Bike project', () => {
  const p = stuntBikeProject();
  it('is a listed 2D racing game with a menu, a track select and the play scene', () => {
    const ex = EXAMPLES.find((e) => e.id === 'stuntbike');
    expect(ex?.section).toBe('racing');
    expect(ex?.mode).toBe('2d');
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Levels', 'Play']);
  });
  it('has the bike, four buttons and every template the script spawns', () => {
    const play = p.scenes.find((s) => s.name === 'Play')!;
    const spawned = new Set([...STUNT_SOURCE.matchAll(/game\.spawn\("([^"]+)"/g)].map((m) => m[1]));
    for (const m of SIDE_JS.matchAll(/game\.spawn\("([^"]+)"/g)) spawned.add(m[1]);
    for (const n of ['Bush', 'Rock']) spawned.add(n);
    for (const n of spawned) { const o = play.objects.find((x) => x.name === n); expect(o, n).toBeDefined(); expect(o!.visible, n).toBe(false); }
    for (const n of ['Bike', 'Wheel back', 'Wheel front', 'Lean back', 'Lean forward', 'Brake pedal', 'Gas pedal', 'Track']) expect(play.objects.some((o) => o.name === n), n).toBe(true);
    expect(BIKE.wheels.filter((w) => w.drive !== false).length).toBe(1);
  });
  it('compiles its scripts', () => { for (const s of p.scripts) expect(compileScript(s).error, s.name).toBeUndefined(); });
});

describe('Stunt Bike in a game feed', () => {
  it('the preview card rides Grand Prix by itself, loops and jumps included, and touches do nothing', () => {
    const g = start(10);
    g.f.feed.mode = 'preview';
    let i = 0;
    for (; i < 60 * 60 && !g.st.over; i++) {
      g.frame();
      if (i === 60) { g.s.on('fingerDown', { ...BTN.brake, fingers: 1 }); expect(Object.values(g.st.fingers)).not.toContain('brake'); }
    }
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('won')).toBe(true);
    expect(g.st.crashes).toBeLessThanOrEqual(1);
    expect(i / 60).toBeGreaterThan(15);
  });

  it('a won track counts in full for the feed\'s score (the run adds the tracks up) and goes on to the next', () => {
    const g = ride(2, { feed: 'play' });
    expect(g.f.vars.get('won')).toBe(true);
    expect(g.f.vars.get('progressPct')).toBe(100);
    expect(g.f.vars.get('canNext')).toBe(true);
    g.f.advance(2);
    expect(g.f.screens.has('Results')).toBe(true);
  });

  it('the gallery example carries its feed setup: straight into track 1, the tracks chain, its own demo', () => {
    const p = EXAMPLES.find((e) => e.id === 'stuntbike')!.make();
    expect(p.settings.feed).toMatchObject({
      play: { scene: 'Play', set: { level: 1 } }, preview: { scene: 'Play', set: { level: 10 }, autoplay: 'none' },
      results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true }, score: 'progressPct',
    });
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
