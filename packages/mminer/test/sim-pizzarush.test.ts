/**
 * Pizza Rush: the shop rules with positions. A bot chef (walking with a joystick vector, like a
 * finger would) meets the day-1 goal with stars, pays for upgrades day after day and keeps up as the
 * days get busier; a chef who never moves serves nobody; ovens, the tray, the counter, serving,
 * cash piles, pads, tables, the helper, the drive-thru and patience follow the rules; the play
 * script turns a drag into walking, shows boxes and customers, ends the day with results and saves
 * the shop; the title demo runs on its own without saving.
 */
import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../src/examples';
import { PIZZA_CORE, PIZZA_LAYOUT, PIZZA_PLAY_SOURCE, PIZZA_UNLOCKS, pizzaRushProject } from '../src/examples/sim/pizzarush';
import { compileScript } from '../src/runtime/scripts';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';
import { projectProblems } from './helpers/project-check';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type S = any;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const core: Record<string, (...a: any[]) => any> = new Function(`${PIZZA_CORE}; return { newSave, loadSave, newDay, saveOf, afterDay, step, autoChef, has, capOf, goalOf, starsFor, nextUnlock, queueSpot, collide, steer, dist };`)();
const L = PIZZA_LAYOUT;

/** Plays a whole day with the bot chef; returns the finished state. */
function botDay(save: S, seed = 1) {
  const s = core.newDay(save, seed);
  for (let i = 0; i < 160 * 20 && !s.over; i++) { core.step(s, 0.05, core.autoChef(s)); s.events = []; }
  return s;
}
/** Walks the chef to a point (like holding the joystick toward it). */
function walkTo(s: S, x: number, z: number, max = 10) {
  for (let t = 0; t < max; t += 0.05) {
    const dx = x - s.me.x, dz = z - s.me.z, d = Math.hypot(dx, dz);
    if (d < 0.1) break;
    core.step(s, 0.05, { dx: dx / Math.max(d, 0.5), dz: dz / Math.max(d, 0.5) });
  }
}
const stand = (s: S, seconds: number) => core.step(s, seconds, { dx: 0, dz: 0 });

describe('Pizza Rush rules', () => {
  it('a bot chef beats day 1 with stars, then keeps buying and winning as the days get busier', () => {
    let save = core.newSave();
    const log: Array<[number, number, number, number]> = [];
    for (let d = 0; d < 8; d++) {
      const s = botDay(save, 100 + d);
      expect(s.over).toBe(true);
      log.push([s.day, s.served, s.goal, s.stars]);
      if (d === 0) { expect(s.stars).toBeGreaterThanOrEqual(2); expect(s.served).toBeGreaterThanOrEqual(s.goal); }
      save = core.afterDay(s);
    }
    // Most days are won, the shop grows, and the days really did get harder.
    expect(log.filter((l) => l[3] > 0).length).toBeGreaterThanOrEqual(6);
    expect(save.next).toBeGreaterThanOrEqual(7);
    expect(save.day).toBeGreaterThanOrEqual(7);
    expect(core.goalOf(7)).toBeGreaterThan(core.goalOf(1));
  });

  it('a chef who never moves serves nobody, and the queue gives up', () => {
    const s = core.newDay(core.newSave(), 3);
    stand(s, 160);
    expect(s.over).toBe(true);
    expect(s.served).toBe(0);
    expect(s.stars).toBe(0);
    expect(s.lost).toBeGreaterThan(0);
    expect(core.afterDay(s).day).toBe(1);
  });

  it('the oven bakes up to five; the chef takes them onto a tray of four', () => {
    const s = core.newDay(core.newSave(), 1);
    stand(s, 3.3);
    expect(s.ovens[0].stack.length).toBe(1);
    expect(s.ovens[1].stack.length).toBe(0);
    stand(s, 20);
    expect(s.ovens[0].stack.length).toBe(5);
    walkTo(s, L.ovens[0].x, L.pickupZ + 0.3);
    stand(s, 1);
    expect(s.me.stack.length).toBe(4);
    expect(s.ovens[0].stack.length).toBe(1);
    expect(core.capOf(s)).toBe(4);
  });

  it('the counter takes the tray; customers are served only while the chef is at the counter', () => {
    const s = core.newDay(core.newSave(), 1);
    stand(s, 16);
    walkTo(s, L.ovens[0].x, L.pickupZ + 0.3); stand(s, 0.6);
    expect(s.me.stack.length).toBe(4);
    // Walk away from the counter first: the queue waits.
    walkTo(s, 4, -6); stand(s, 6);
    expect(s.queue.length).toBeGreaterThan(0);
    expect(s.served).toBe(0);
    walkTo(s, L.pad.x, L.pad.z); stand(s, 4);
    expect(s.me.stack.length).toBe(0);
    expect(s.served).toBeGreaterThanOrEqual(1);
    expect(s.piles[0].amt).toBeGreaterThanOrEqual(5);
    // Walking over the till pile picks the cash up.
    const amt = s.piles[0].amt;
    walkTo(s, L.pile.x, L.pile.z); stand(s, 0.2);
    expect(s.cash).toBe(amt);
    expect(s.piles[0].amt).toBe(0);
  });

  it('standing on the pad pays for the next thing in order', () => {
    const s = core.newDay({ day: 1, cash: 100, next: 0, paid: 0, best: {} }, 1);
    expect(core.nextUnlock(s).id).toBe('oven2');
    const pad = PIZZA_UNLOCKS[0].pad;
    walkTo(s, pad[0], pad[1]); stand(s, 0.6);
    expect(s.paid).toBeGreaterThan(0);
    expect(s.paid).toBeLessThan(30);
    stand(s, 3);
    expect(core.has(s, 'oven2')).toBe(true);
    expect(s.cash).toBe(70);
    expect(core.nextUnlock(s).id).toBe('table1');
    stand(s, 3.5);
    // Oven 2 bakes (and the chef, standing close, takes it straight away).
    expect(s.ovens[1].stack.length + s.me.stack.length).toBeGreaterThanOrEqual(1);
    // Partly paid pads keep their progress in the save.
    const t1 = PIZZA_UNLOCKS[1].pad;
    s.me.x = t1[0]; s.me.z = t1[1]; s.cash = 10;
    stand(s, 2);
    expect(s.paid).toBe(10);
    expect(core.saveOf(s)).toMatchObject({ next: 1, paid: 10, cash: 0 });
  });

  it('with a table, a served customer sits, eats and leaves a tip there', () => {
    const s = core.newDay({ day: 1, cash: 0, next: 2, paid: 0, best: {} }, 1);
    s.counter = [101, 102, 103];
    s.pid = 200;
    walkTo(s, L.pad.x, L.pad.z);
    for (let i = 0; i < 400 && !s.tables[0].who; i++) stand(s, 0.05);
    expect(s.tables[0].who).toBeGreaterThan(0);
    const c = s.cust.find((x: S) => x.id === s.tables[0].who);
    for (let i = 0; i < 400 && c.state !== 'leave'; i++) stand(s, 0.05);
    expect(s.piles[2].amt).toBe(2 * c.want);
    expect(s.tables[0].who).toBe(0);
  });

  it('the helper carries pizzas to the counter by himself; the cashier serves without the chef', () => {
    const s = core.newDay({ day: 2, cash: 0, next: 8, paid: 0, best: {} }, 2);
    expect(core.has(s, 'helper') && core.has(s, 'cashier')).toBe(true);
    s.me.x = 4.5; s.me.z = -6.5;
    stand(s, 40);
    expect(s.served).toBeGreaterThan(0);
    expect(s.piles[0].amt).toBeGreaterThan(0);
  });

  it('drive-thru cars buy from the window sill and pay at the drive pile', () => {
    const s = core.newDay({ day: 2, cash: 0, next: 6, paid: 0, best: {} }, 2);
    s.window = [1, 2, 3, 4, 5, 6]; s.pid = 50;
    s.me.x = 4.5; s.me.z = -6.5;
    for (let i = 0; i < 600 && !s.piles[1].amt; i++) stand(s, 0.05);
    expect(s.piles[1].amt).toBeGreaterThanOrEqual(16);
    expect(s.window.length).toBeLessThan(6);
  });

  it('walls and furniture stop the chef; the counter is walked round', () => {
    const s = core.newDay(core.newSave(), 1);
    walkTo(s, 0, 0, 4);
    // Straight down from the kitchen the counter is in the way.
    expect(s.me.z).toBeLessThan(L.counter.z);
    const p = { x: 0, z: -3, moving: true };
    core.collide(s, p);
    expect(Math.abs(p.z - L.counter.z)).toBeGreaterThan(0.4);
    // steer() leads round the end of the counter.
    for (let t = 0; t < 12 && core.dist(s.me.x, s.me.z, 0, 0) > 0.2; t += 0.05) { const v = core.steer(s, s.me, 0, 0); core.step(s, 0.05, { dx: v[0], dz: v[1] }); }
    expect(core.dist(s.me.x, s.me.z, 0, 0)).toBeLessThan(0.3);
    const q = { x: 99, z: -99 }; core.collide(s, q);
    expect(q.x).toBeLessThan(L.room.x1); expect(q.z).toBeGreaterThan(L.room.z0);
  });

  it('stars: goal, x1.35, x1.7; saves load safely', () => {
    expect(core.starsFor(7, 8)).toBe(0);
    expect(core.starsFor(8, 8)).toBe(1);
    expect(core.starsFor(11, 8)).toBe(2);
    expect(core.starsFor(14, 8)).toBe(3);
    expect(core.loadSave('{"day":4,"cash":77,"next":3,"paid":5}')).toMatchObject({ day: 4, cash: 77, next: 3, paid: 5 });
    expect(core.loadSave('junk')).toMatchObject({ day: 1, cash: 0, next: 0 });
    expect(core.loadSave('{"next":999}').next).toBe(PIZZA_UNLOCKS.length);
  });
});

// ---------- the play script, headless ----------

const project = pizzaRushProject();
function shopGame(vars: Record<string, string | number | boolean> = {}, demo = false, feed: 'play' | 'preview' | null = null) {
  const f = fakeGame({ shop: '', served: 0, cash: '$0', dayLine: '', servedLine: '', dayPct: 100, nextLine: '', stars: 0, won: false, starLine: '', resultTitle: '', resultLine: '', bestLine: '', ...vars });
  const scene = project.scenes.find((s) => s.name === (demo ? 'Title' : 'Play'))!;
  for (const o of scene.objects) if (o.kind !== 'camera' && !f.named.has(o.name)) { const a = new FakeActor(o.name, o.position, o.tags ?? []); a.visible = o.visible !== false; f.named.set(o.name, a); }
  f.feed.mode = feed;
  const s = runScript(PIZZA_PLAY_SOURCE, 'Shop', f, new FakeActor('Manager'), { demo });
  s.start();
  const frame = (dt = 1 / 20) => { f.clock.now += dt; f.advance(dt); s.update(dt); };
  const run = (seconds: number) => { for (let t = 0; t < seconds; t += 1 / 20) frame(); };
  return { f, s, st: s.state, frame, run };
}

describe('Shop script, headless', () => {
  it('a drag walks the chef; boxes, the HUD and the pad show what is going on', () => {
    const g = shopGame();
    expect(g.f.vars.get('dayLine')).toBe('Day 1');
    expect(g.f.vars.get('servedLine')).toBe('0 / 8 served');
    expect(String(g.f.vars.get('nextLine'))).toBe('Next: Oven 2 $30');
    expect(g.f.named.get('Oven 2')!.visible).toBe(false);
    expect(g.f.named.get('Pad label')!.text).toBe('Oven 2 $30');
    const x0 = g.st.s.me.x;
    g.s.on('pointerDown', { x: 200, y: 600 });
    g.s.on('pointerMove', { x: 290, y: 600 });
    expect(g.f.named.get('Stick base')!.visible).toBe(true);
    g.run(0.5);
    expect(g.st.s.me.x).toBeGreaterThan(x0 + 1.5);
    expect(Math.abs(g.st.s.me.yaw - 90)).toBeLessThan(1);
    expect(g.f.named.get('Chef')!.x).toBeCloseTo(g.st.s.me.x, 5);
    g.s.on('pointerUp', { x: 290, y: 600 });
    expect(g.f.named.get('Stick base')!.visible).toBe(false);
    const x1 = g.st.s.me.x;
    g.run(0.5);
    expect(g.st.s.me.x).toBe(x1);
    // Ovens bake: one box actor per pizza.
    g.run(4);
    expect(g.f.spawned.filter((a) => a.name.startsWith('Pizza box') && !a.dead).length).toBe(g.st.s.ovens[0].stack.length);
    // The camera follows from above and behind.
    expect(g.f.named.get('Camera')!.y).toBe(16);
  });

  it('customers come in with an order over their head and leave when served', () => {
    const g = shopGame();
    g.run(4);
    const people = g.f.spawned.filter((a) => a.name.startsWith('Customer') && !a.dead);
    expect(people.length).toBeGreaterThanOrEqual(1);
    expect(g.f.spawned.some((a) => a.name.startsWith('Want label') && /^x[123]$/.test(a.text))).toBe(true);
  });

  it('buying from the pad shows the new oven with a pop and saves the shop', () => {
    const g = shopGame({ shop: JSON.stringify({ day: 1, cash: 50, next: 0, paid: 0, best: {} }) });
    const s = g.st.s;
    s.me.x = PIZZA_UNLOCKS[0].pad[0]; s.me.z = PIZZA_UNLOCKS[0].pad[1];
    g.run(3);
    expect(g.f.named.get('Oven 2')!.visible).toBe(true);
    expect(g.f.texts).toContain('Oven 2!');
    expect(g.f.sounds).toContain('cheer');
    expect(JSON.parse(String(g.f.vars.get('shop')))).toMatchObject({ next: 1, cash: 20 });
    expect(g.f.named.get('Pad label')!.text).toBe('A table $40');
    expect(g.f.clock.saves).toBeGreaterThan(0);
  });

  it('the day ends with results: the bot wins day 1 and the next day is saved; standing still fails it', () => {
    const g = shopGame();
    // Let the bot drive the chef through the real script (as if a finger followed it).
    for (let i = 0; i < 155 * 20 && !g.st.s.over; i++) { g.st.input = core.autoChef(g.st.s); g.frame(); }
    g.run(1);
    expect(g.f.screens.has('Results')).toBe(true);
    expect(g.f.vars.get('won')).toBe(true);
    expect(g.f.vars.get('resultTitle')).toBe('Day 1 done!');
    expect(String(g.f.vars.get('starLine'))).toMatch(/^★+☆*$/);
    expect(JSON.parse(String(g.f.vars.get('shop'))).day).toBe(2);

    const idle = shopGame();
    idle.run(152);
    expect(idle.f.screens.has('Results')).toBe(true);
    expect(idle.f.vars.get('won')).toBe(false);
    expect(idle.f.vars.get('resultTitle')).toBe('Closing time!');
    expect(JSON.parse(String(idle.f.vars.get('shop'))).day).toBe(1);
  });

  it('the title demo runs the shop by itself and never saves', () => {
    const g = shopGame({ shop: 'mine' }, true);
    g.run(40);
    expect(g.st.s.served).toBeGreaterThan(0);
    expect(g.f.vars.get('shop')).toBe('mine');
    expect(g.f.clock.saves).toBe(0);
  });
});

describe('Pizza Rush project', () => {
  it('is a valid 3D project', () => {
    expect(projectProblems(project)).toEqual([]);
    expect(project.example).toBe('pizzarush');
    expect(project.scenes.map((s) => s.name)).toEqual(['Title', 'Play']);
  });
  it('has the templates and every unlockable, hidden until bought', () => {
    for (const sc of project.scenes) {
      for (const n of ['Pizza box', 'Customer 1', 'Customer 4', 'Want label', 'Car red', 'Car taxi']) { const o = sc.objects.find((x) => x.name === n); expect(o, `${sc.name}: ${n}`).toBeDefined(); expect(o!.visible).toBe(false); }
      for (const u of PIZZA_UNLOCKS.filter((x) => !['tray', 'shoes'].includes(x.id))) {
        const tagged = sc.objects.filter((o) => o.tags?.includes(`unlock ${u.id}`));
        expect(tagged.length, `${sc.name}: ${u.id}`).toBeGreaterThan(0);
        for (const o of tagged) expect(o.visible).toBe(false);
      }
      for (const n of ['Chef', 'Camera', 'Pad', 'Pad label', 'Pad fill', 'Stick base', 'Stick knob', 'Cash 1', 'Cash 6', 'Oven 1']) expect(sc.objects.filter((o) => o.name === n).length, `${sc.name}: ${n}`).toBe(1);
    }
  });
  it('compiles its scripts', () => {
    for (const s of project.scripts) expect(compileScript(s).error, s.name).toBeUndefined();
  });
});

describe('Pizza Rush in a game feed', () => {
  const tapFloor = (g: ReturnType<typeof shopGame>, x: number, z: number, extra: Record<string, unknown> = {}) => {
    g.s.on('pointerDown', { x: 200, y: 500, world: [x, 0, z] });
    g.s.on('pointerUp', { x: 200, y: 500, world: [x, 0, z], ...extra });
  };

  it('the preview card runs the demo shop by itself on the play screen, shows its numbers and ignores touches', () => {
    const g = shopGame({}, false, 'preview');
    expect(g.st.demo).toBe(true);
    expect(g.st.s.day).toBe(3);
    const x0 = g.st.s.me.x;
    for (let i = 0; i < 40 * 20; i++) {
      g.frame();
      if (i % 40 === 0) { g.s.on('pointerDown', { x: 200, y: 600 }); g.s.on('pointerMove', { x: 300, y: 600 }); g.s.on('pointerUp', { x: 300, y: 600 }); }
    }
    expect(g.st.s.served).toBeGreaterThan(0);
    expect(Number(g.f.vars.get('served'))).toBeGreaterThan(0);
    expect(g.st.s.me.x).not.toBe(x0);
    expect(g.st.stick).toBeNull();
    expect(g.st.goal).toBeNull();
    expect(g.f.clock.saves).toBe(0);
    expect(g.f.feed.overs).toEqual([]);
  });

  it('a tap walks the chef to that spot (round the counter); a release the feed took does nothing', () => {
    const g = shopGame({}, false, 'play');
    const me = g.st.s.me;
    tapFloor(g, 3.5, -1.0);
    expect(g.st.goal).toMatchObject({ x: 3.5, z: -1.0 });
    g.run(5);
    expect(Math.hypot(me.x - 3.5, me.z + 1.0)).toBeLessThan(0.3);
    expect(g.st.goal).toBeNull();
    // A vertical swipe the feed took: no walk.
    tapFloor(g, -3, 2, { cancelled: true });
    expect(g.st.goal).toBeNull();
    const at = [me.x, me.z];
    g.run(1);
    expect([me.x, me.z]).toEqual(at);
    // Outside a feed a tap stays a tap: nothing walks.
    const plain = shopGame();
    tapFloor(plain, 3.5, -1.0);
    expect(plain.st.goal).toBeNull();
  });

  it("the day is the run: closing time shows the results (the feed's end), scored by customers served", () => {
    const g = shopGame({}, false, 'play');
    for (let i = 0; i < 155 * 20 && !g.st.s.over; i++) { g.st.input = core.autoChef(g.st.s); g.frame(); }
    g.run(1);
    expect(g.f.screens.has('Results')).toBe(true);
    expect(g.f.vars.get('served')).toBe(g.st.s.served);
    expect(g.st.s.served).toBeGreaterThanOrEqual(g.st.s.goal);
  });

  it("the gallery example carries its feed setup: Play at once, its own demo, the day's results end the run", () => {
    const p = EXAMPLES.find((e) => e.id === 'pizzarush')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play' }, preview: { scene: 'Play', autoplay: 'none' }, results: { screens: ['Results'] }, score: 'served' });
    expect(p.settings.feed!.verticalInput).toBe(true); // drag mode since 2026-12-22: the feed holds still while it plays
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
