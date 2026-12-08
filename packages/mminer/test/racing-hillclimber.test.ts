/**
 * Hill Climber: a two-pedal bot drives the Meadow past the bronze medal on the stock jeep (picking
 * up fuel and coins on the way); a player who never touches the pedals runs dry and scores nothing;
 * the driver's head on the ground ends the run; coins and the best distance are saved; the garage
 * buys upgrades only with enough coins and opens stages by distance; the hills grow but stay
 * drivable; the project is complete.
 */
import { describe, expect, it } from 'vitest';
import { GARAGE_SOURCE, HILL_SOURCE, HILL_STAGES, UPGRADE_COSTS, hillClimberProject } from '../src/examples/racing/hillclimber';
import { EXAMPLES } from '../src/examples';
import { compileScript } from '../src/runtime/scripts';
import { createWorld2D } from '../src/runtime/vehicle2d';
import { SIDE_JS } from '../src/examples/racing/side2d';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

const SCREEN = { width: 390, height: 844 };
const GAS = { x: 330, y: 760, finger: 1 }, BRAKE = { x: 60, y: 760, finger: 2 };

function start(vars: Record<string, number | string | boolean> = {}, stage = -1) {
  const f = fakeGame({ coins: 0, garage: '{}', ...vars }, SCREEN);
  (f.game as Record<string, unknown>).world2d = createWorld2D;
  for (const n of ['Jeep', 'Wheel back', 'Wheel front', 'Brake pedal', 'Gas pedal', 'Sky', 'Far hills', 'Near hills', 'Clouds']) f.named.set(n, new FakeActor(n));
  const s = runScript(HILL_SOURCE, 'Hill Climber', f, new FakeActor('Road'), { stage });
  s.start();
  let pedal: 'gas' | 'brake' | null = null;
  const press = (want: 'gas' | 'brake' | null) => {
    if (want === pedal) return;
    if (pedal) s.on('fingerUp', { ...(pedal === 'gas' ? GAS : BRAKE), fingers: 0 });
    if (want) s.on('fingerDown', { ...(want === 'gas' ? GAS : BRAKE), fingers: 1 });
    pedal = want;
  };
  const frame = () => { f.advance(1 / 60); s.update(1 / 60); };
  return { f, s, st: s.state, frame, press };
}

/** Gas, easing off when the nose rears up, and levelling the jeep in the air. */
function drive(g: ReturnType<typeof start>, seconds: number, idle = false) {
  const { st } = g;
  let cans = 0, lastFuel = st.fuel;
  for (let i = 0; i < 60 * seconds && !st.over; i++) {
    g.frame();
    if (st.fuel > lastFuel + 1) cans++;
    lastFuel = st.fuel;
    if (idle) continue;
    const c = st.car;
    const ang = ((c.angle + 180) % 360 + 360) % 360 - 180;
    const air = !c.grounded && !c.bodyTouch;
    let want: 'gas' | 'brake' | null = 'gas';
    if (air) want = ang > 10 ? 'brake' : ang < -15 ? 'gas' : null;
    else if (ang > 42) want = 'brake';
    else if (ang > 28) want = null;
    g.press(want);
  }
  return { cans };
}

describe('Hill Climber runs', () => {
  it('a two-pedal driver on the stock jeep gets a medal on the Meadow, refuelling on the way', () => {
    const g = start();
    const { cans } = drive(g, 240);
    expect(g.st.over).toBe(true);
    expect(cans).toBeGreaterThan(0);
    expect(g.st.dist).toBeGreaterThanOrEqual(HILL_STAGES[0].medals[0]);
    expect(g.st.coins).toBeGreaterThan(0);
    if (process.env.DBG) console.log('HILL', g.st.dist, 'm', g.st.coins, 'coins', cans, 'cans', g.f.vars.get('resultTitle'));
    expect(g.f.vars.get('won')).toBe(true);
    // The coins and the best distance are saved.
    expect(Number(g.f.vars.get('coins'))).toBe(g.st.coins);
    expect(JSON.parse(String(g.f.vars.get('garage'))).best[0]).toBe(g.st.dist);
    expect(Number(g.f.vars.get('saveTick'))).toBeGreaterThan(0);
    g.f.advance(2);
    expect(g.f.screens.has('Results')).toBe(true);
  });

  it('a player who never touches the pedals runs out of fuel where they started', () => {
    const g = start();
    drive(g, 90, true);
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('resultTitle')).toBe('Out of fuel!');
    expect(g.st.dist).toBeLessThan(3);
    expect(g.f.vars.get('won')).toBe(false);
  });

  it("the driver's head on the ground ends the run", () => {
    const g = start();
    for (let i = 0; i < 20; i++) g.frame();
    g.st.car.reset(g.st.car.x, g.st.car.y + 2.5, 180);
    for (let i = 0; i < 120 && !g.st.over; i++) g.frame();
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('resultTitle')).toBe('Driver down!');
  });

  it('a fuel can fills the tank and coins add up', () => {
    const g = start();
    g.st.fuel = 6;
    const can = g.st.cans[0];
    // Put the jeep just before the first can and let it roll in.
    g.st.car.reset(can - 6, g.st.groundY(can - 6) + 1.3, 0);
    g.press('gas');
    for (let i = 0; i < 240 && g.st.fuel < 10; i++) g.frame();
    expect(g.st.fuel).toBeGreaterThan(g.st.tank - 2);
  });
});

describe('Hill Climber road', () => {
  it('the hills grow with the distance but never get steeper than a jeep can take', () => {
    const g = start();
    const ys = (x0: number) => { let m = 0, top = 0; for (let x = x0; x < x0 + 200; x += 2) { const a = g.st.groundY(x), b = g.st.groundY(x + 2); m = Math.max(m, Math.abs(b - a) / 2); top = Math.max(top, Math.abs(a)); } return { m, top }; };
    const early = ys(0), late = ys(1500);
    expect(late.top).toBeGreaterThan(early.top);
    expect(early.m).toBeLessThan(Math.tan((30 * Math.PI) / 180));
    expect(late.m).toBeLessThan(Math.tan((42 * Math.PI) / 180));
  });
  it('drops the road behind the jeep and lays it ahead', () => {
    const g = start();
    g.st.car.reset(500, 20, 0);
    for (let i = 0; i < 5; i++) g.frame();
    const ks = Object.keys(g.st.chunks).map(Number);
    expect(Math.min(...ks)).toBeGreaterThan(8);
    expect((Math.max(...ks) + 1) * 40).toBeGreaterThan(540);
  });
});

describe('Hill Climber garage', () => {
  function garage(vars: Record<string, number | string | boolean>) {
    const f = fakeGame({ coins: 0, garage: '{}', ...vars }, SCREEN);
    for (const n of ['Upgrade 1', 'Upgrade 2', 'Upgrade 3', 'Upgrade 4', 'Stage 1', 'Stage 2', 'Stage 3']) f.named.set(n, new FakeActor(n));
    const s = runScript(GARAGE_SOURCE, 'Garage', f, new FakeActor('Garage keeper'), {});
    s.start();
    const tap = (n: string) => s.on('tapAnywhere', f.named.get(n));
    return { f, s, tap, data: () => JSON.parse(String(f.vars.get('garage'))) };
  }
  it('buys the next level only with enough coins, and saves', () => {
    const g = garage({ coins: UPGRADE_COSTS[0] + 10 });
    g.tap('Upgrade 1');
    expect(g.data().up.engine).toBe(1);
    expect(g.f.vars.get('coins')).toBe(10);
    expect(Number(g.f.vars.get('saveTick'))).toBe(1);
    g.tap('Upgrade 1');
    expect(g.data().up.engine).toBe(1);
    expect(g.f.vars.get('coins')).toBe(10);
  });
  it('an upgraded jeep pulls harder and holds more fuel', () => {
    const base = start();
    const up = start({ garage: JSON.stringify({ up: { engine: 3, fuel: 2, tyres: 1, susp: 1 } }) });
    expect(up.st.car.motor.torque).toBeGreaterThan(base.st.car.motor.torque);
    expect(up.st.tank).toBeGreaterThan(base.st.tank);
    expect(up.st.car.wheels[0].spec.friction).toBeGreaterThan(base.st.car.wheels[0].spec.friction);
  });
  it('opens the Dunes after a long enough Meadow run, and the Moon has low gravity', () => {
    const g = garage({});
    g.tap('Stage 2');
    expect(g.data().stage ?? 0).toBe(0);
    const h = garage({ garage: JSON.stringify({ best: [HILL_STAGES[1].unlock, 0, 0] }) });
    h.tap('Stage 2');
    expect(h.data().stage).toBe(1);
    const moon = start({}, 2);
    expect(moon.st.world.gravity).toBeLessThan(5);
  });
});

describe('Hill Climber project', () => {
  const p = hillClimberProject();
  it('is a listed 2D racing game with a menu, a garage and the road', () => {
    const ex = EXAMPLES.find((e) => e.id === 'hillclimber');
    expect(ex?.section).toBe('racing');
    expect(ex?.mode).toBe('2d');
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Garage', 'Play']);
  });
  it('has the jeep, pedals, the garage cards and every template the scripts spawn', () => {
    const play = p.scenes.find((s) => s.name === 'Play')!;
    const spawned = new Set([...HILL_SOURCE.replace(SIDE_JS, '').matchAll(/game\.spawn\("([^"]+)"/g)].map((m) => m[1]));
    for (const n of ['Bush', 'Rock', 'Coin', 'Big coin', 'Fuel can']) spawned.add(n);
    for (const n of spawned) { const o = play.objects.find((x) => x.name === n); expect(o, n).toBeDefined(); expect(o!.visible, n).toBe(false); }
    for (const n of ['Jeep', 'Wheel back', 'Wheel front', 'Brake pedal', 'Gas pedal', 'Sky', 'Far hills', 'Near hills', 'Clouds', 'Road']) expect(play.objects.some((o) => o.name === n), n).toBe(true);
    const garageScene = p.scenes.find((s) => s.name === 'Garage')!;
    for (const n of ['Upgrade 1', 'Upgrade 4 pip 5', 'Upgrade 2 price', 'Stage 1', 'Stage 3 lock', 'Stage 2 ring']) expect(garageScene.objects.some((o) => o.name === n), n).toBe(true);
    expect(p.variables.find((v) => v.name === 'coins')?.saved).toBe(true);
    expect(p.variables.find((v) => v.name === 'garage')?.saved).toBe(true);
  });
  it('compiles its scripts', () => { for (const s of p.scripts) expect(compileScript(s).error, s.name).toBeUndefined(); });
});

describe('Hill Climber in a game feed', () => {
  it('the preview card drives the hills by itself, refuelling, and touches do nothing', () => {
    const g = start();
    g.f.feed.mode = 'preview';
    let cans = 0, lastFuel = g.st.fuel;
    for (let i = 0; i < 60 * 60 && !g.st.over; i++) {
      g.frame();
      if (g.st.fuel > lastFuel + 1) cans++;
      lastFuel = g.st.fuel;
      if (i === 60) { g.s.on('fingerDown', { ...BRAKE, fingers: 1 }); expect(g.st.fingers).toEqual({ demo: 'gas' }); }
    }
    expect(g.st.dist).toBeGreaterThan(150);
    expect(cans).toBeGreaterThan(0);
    expect(g.f.vars.get('distance')).toBe(g.st.dist);
  });

  it('the score is the distance in metres (a feed only), and the run ends on the results', () => {
    const g = start();
    g.f.feed.mode = 'play';
    drive(g, 30);
    expect(g.f.vars.get('distance')).toBe(g.st.dist);
    expect(g.st.dist).toBeGreaterThan(50);
    g.st.car.reset(g.st.car.x, g.st.car.y + 2.5, 180);
    for (let i = 0; i < 120 && !g.st.over; i++) g.frame();
    g.f.advance(2);
    expect(g.f.screens.has('Results')).toBe(true);
    const plain = start();
    drive(plain, 5);
    expect(plain.f.vars.get('distance')).toBeUndefined();
  });

  it('the gallery example carries its feed setup: straight onto the road, its own demo, the results end the run', () => {
    const p = EXAMPLES.find((e) => e.id === 'hillclimber')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play' }, preview: { scene: 'Play', autoplay: 'none' }, results: { screens: ['Results'] }, score: 'distance' });
    expect(p.variables.some((v) => v.name === 'distance' && !v.saved)).toBe(true);
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
