/**
 * Burger Stack: ten days of well-formed orders; a tidy cook (the bot) gets through every day with
 * stars, a cook who never taps closes the shop with nothing earned; patties go raw → ready → over →
 * burnt on the grill; exact burgers pay a tip, nearly right ones pay without, wrong ones and long
 * waits cost a heart; upgrades make the grill hotter, customers more patient and tips bigger; and the
 * play script runs a day headless from taps on the bins, grill and SERVE.
 */
import { describe, expect, it } from 'vitest';
import { EXAMPLES } from '../src/examples';
import { BURGER_CORE, BURGER_DAYS, BURGER_LAYOUT, BURGER_NAMES, BURGER_PLAY_SOURCE, burgerStackProject } from '../src/examples/sim/burgerstack';
import { compileScript } from '../src/runtime/scripts';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';
import { projectProblems } from './helpers/project-check';

interface Item { k: string; q?: string }
interface Cust { k: number; order: string[]; patience: number; max: number }
interface St {
  level: number; orders: string[][]; cust: Cust | null; stack: Item[]; grill: Array<{ c: number } | null>; earned: number; tips: number;
  hearts: number; served: number; perfect: number; angry: number; t: number; over: boolean; won: boolean; max: number; cook: number; patienceMax: number; tipMult: number;
  events: Array<{ e: string; [k: string]: unknown }>;
}
type Act = { a: string; k?: string; slot?: number } | null;
interface Core {
  DAYS: typeof BURGER_DAYS; BINS: string[];
  newDay(level: number, up?: Record<string, number>): St; stepDay(st: St, dt: number): void; addItem(st: St, k: string): boolean;
  takePatty(st: St, slot: number): boolean; serve(st: St): { pay: number; tip: number; acc: number; mood: string } | null; trash(st: St): boolean;
  quality(c: number): string; accuracy(stack: Item[], order: string[]): number; starsFor(st: St): number; autoAct(st: St): Act; doAct(st: St, a: Act): boolean; unlockDay(k: string): number;
}
const core = new Function(`${BURGER_CORE}; return { DAYS, BINS, newDay, stepDay, addItem, takePatty, serve, trash, quality, accuracy, starsFor, autoAct, doAct, unlockDay };`)() as Core;

/** The bot plays a whole day: one tap every `every` seconds. */
function botDay(level: number, every = 0.5, up?: Record<string, number>): St {
  const st = core.newDay(level, up);
  let t = 0;
  while (!st.over && st.t < 900) {
    core.stepDay(st, 1 / 30);
    t += 1 / 30;
    if (t >= every) { t = 0; core.doAct(st, core.autoAct(st)); }
    st.events.length = 0;
  }
  return st;
}

describe('Burger Stack days', () => {
  it('has ten named days that grow: more customers, bigger burgers, new ingredients', () => {
    expect(core.DAYS.length).toBe(10);
    expect(BURGER_NAMES.length).toBe(10);
    for (let i = 1; i < 10; i++) {
      expect(core.DAYS[i].customers).toBeGreaterThanOrEqual(core.DAYS[i - 1].customers);
      expect(core.DAYS[i].items.length).toBeGreaterThanOrEqual(core.DAYS[i - 1].items.length);
    }
    expect(core.unlockDay('tomato')).toBe(3);
    expect(core.unlockDay('sauce')).toBe(7);
  });

  it('orders are real burgers: bun at the bottom, top bun on top, a patty on the bun, only open ingredients', () => {
    for (let lv = 1; lv <= 10; lv++) {
      const st = core.newDay(lv);
      expect(st.orders.length).toBe(core.DAYS[lv - 1].customers);
      for (const o of st.orders) {
        expect(o[0]).toBe('bun');
        expect(o[o.length - 1]).toBe('top');
        expect(o[1]).toBe('patty');
        expect(o.length).toBeLessThanOrEqual(12);
        for (const k of o) expect(core.unlockDay(k), `day ${lv}: ${k}`).toBeLessThanOrEqual(lv);
      }
      // The same day always brings the same orders (players can learn them).
      expect(core.newDay(lv).orders).toEqual(st.orders);
    }
    const sizes = [1, 10].map((lv) => core.newDay(lv).orders.reduce((s, o) => s + o.length, 0) / core.DAYS[lv - 1].customers);
    expect(sizes[1]).toBeGreaterThan(sizes[0] + 1.5);
  });

  for (let lv = 1; lv <= 10; lv++) {
    it(`day ${lv} (${BURGER_NAMES[lv - 1]}): a tidy cook gets through it with stars`, () => {
      const st = botDay(lv);
      expect(st.won, `day ${lv}: hearts ${st.hearts}, angry ${st.angry}`).toBe(true);
      expect(st.angry).toBe(0);
      expect(core.starsFor(st)).toBeGreaterThanOrEqual(lv === 1 ? 3 : 2);
      expect(st.served).toBe(st.orders.length);
    });
  }

  it('a slow cook (one tap every 3 s) still makes it through day 1 but earns fewer stars than a quick one', () => {
    const slow = botDay(1, 3), quick = botDay(1, 0.4);
    expect(slow.won).toBe(true);
    expect(slow.tips).toBeLessThan(quick.tips);
    expect(core.starsFor(slow)).toBeLessThan(core.starsFor(quick));
  });

  it('a cook who never taps loses all three hearts and earns nothing', () => {
    const st = core.newDay(1);
    while (!st.over) core.stepDay(st, 0.1);
    expect(st.won).toBe(false);
    expect(st.hearts).toBe(0);
    expect(st.earned).toBe(0);
    expect(st.events.some((e) => e.e === 'closed')).toBe(true);
    expect(core.starsFor(st)).toBe(0);
  });
});

describe('the grill and serving', () => {
  it('a patty is raw, then ready, then overdone, then burnt', () => {
    const st = core.newDay(1);
    core.addItem(st, 'patty');
    expect(st.grill[0]).not.toBeNull();
    const seen: string[] = [];
    for (let i = 0; i < 30 * 10; i++) { core.stepDay(st, 1 / 30); for (const e of st.events) if (e.e === 'patty') seen.push(String(e.q)); st.events.length = 0; }
    expect(seen).toEqual(['good', 'over', 'burnt']);
    expect(core.quality(0.2)).toBe('raw');
    expect(core.quality(0.7)).toBe('good');
    // Three slots: a fourth patty does not fit.
    const g = core.newDay(1);
    expect([1, 2, 3, 4].map(() => core.addItem(g, 'patty'))).toEqual([true, true, true, false]);
    expect(g.events.some((e) => e.e === 'grillFull')).toBe(true);
  });

  const withCustomer = (lv = 1) => { const st = core.newDay(lv); while (!st.cust) core.stepDay(st, 0.1); return st; };
  const build = (st: St, items: Item[]) => { st.stack = items.map((x) => ({ ...x })); };

  it('the exact burger pays its price and a tip for speed and perfect patties', () => {
    const st = withCustomer();
    const order = st.cust!.order;
    build(st, order.map((k) => (k === 'patty' ? { k, q: 'good' } : { k })));
    const ev = core.serve(st)!;
    expect(ev.mood).toBe('happy');
    expect(ev.acc).toBe(1);
    expect(ev.pay).toBe(order.reduce((s, k) => s + (k === 'patty' ? 3 : 1), 0));
    expect(ev.tip).toBeGreaterThan(0);
    expect(st.earned).toBe(ev.pay + ev.tip);
    // Served later: a smaller tip.
    const late = withCustomer();
    late.cust!.patience = late.cust!.max * 0.2;
    build(late, late.cust!.order.map((k) => (k === 'patty' ? { k, q: 'good' } : { k })));
    expect(core.serve(late)!.tip).toBeLessThan(ev.tip);
  });

  it('nearly right pays without a tip; wrong, raw or burnt burgers upset the customer and cost a heart', () => {
    const st = withCustomer(5);
    const order = st.cust!.order;
    // One layer missing out of many: close enough.
    const near = order.map((k) => (k === 'patty' ? { k, q: 'good' } : { k }));
    near.splice(near.length - 2, 1);
    build(st, near);
    if (core.accuracy(st.stack, order) >= 0.7) {
      const ev = core.serve(st)!;
      expect(ev.mood).toBe('meh');
      expect(ev.tip).toBe(0);
      expect(st.hearts).toBe(3);
    }
    const w = withCustomer(1);
    build(w, [{ k: 'bun' }, { k: 'patty', q: 'raw' }, { k: 'top' }]);
    const ev2 = core.serve(w)!;
    expect(ev2.mood).toBe('angry');
    expect(w.hearts).toBe(2);
    expect(core.accuracy([{ k: 'bun' }, { k: 'patty', q: 'burnt' }], ['bun', 'patty'])).toBe(0.5);
    // A customer who waits too long walks off: a heart.
    const s3 = withCustomer(1);
    for (let i = 0; i < 60 * 50 && s3.hearts === 3; i++) core.stepDay(s3, 1 / 60);
    expect(s3.hearts).toBe(2);
    expect(s3.events.some((e) => e.e === 'angry')).toBe(true);
  });

  it('upgrades: a hotter grill cooks faster, comfy chairs give more patience, the tip jar more tips', () => {
    const a = core.newDay(2), b = core.newDay(2, { grill: 2, patience: 3, tips: 1 });
    expect(b.cook).toBeCloseTo(a.cook * 1.5, 5);
    expect(b.patienceMax).toBeCloseTo(a.patienceMax * 1.45, 5);
    expect(b.tipMult).toBeCloseTo(1.25, 5);
    expect(botDay(2, 0.5, { tips: 3 }).tips).toBeGreaterThan(botDay(2, 0.5).tips);
  });

  it('locked ingredients cannot be used yet', () => {
    const st = withCustomer(1);
    expect(core.addItem(st, 'sauce')).toBe(false);
    expect(st.events.some((e) => e.e === 'locked')).toBe(true);
  });
});

// ---------- the play script, headless ----------

function shop(level: number, kitchen = '{}', demo = false, feed: 'play' | 'preview' | null = null) {
  const f = fakeGame({ level, medals: '', saveTick: 0, kitchen, stars: 0, won: false, canNext: false, resultTitle: '', buy: '', startDay: false, cash: 0 });
  f.feed.mode = feed;
  for (const n of ['body', 'head', 'hair', 'ear L', 'ear R', 'eye L', 'eye R', 'mouth', 'cheek L', 'cheek R']) f.named.set(`Customer ${n}`, new FakeActor(`Customer ${n}`, [-2, 4, 0]));
  for (let i = 1; i <= 3; i++) f.named.set(`Grill patty ${i}`, new FakeActor(`Grill patty ${i}`));
  for (let i = 1; i <= 8; i++) { f.named.set(`Bin ${i}`, new FakeActor(`Bin ${i}`)); f.named.set(`Bin ${i} lock`, new FakeActor(`Bin ${i} lock`)); }
  for (const n of ['Order bubble', 'Order title', 'Next marker', 'Patience fill']) f.named.set(n, new FakeActor(n));
  const s = runScript(BURGER_PLAY_SOURCE, 'Burger shop', f, new FakeActor('Shop'), { demo });
  s.start();
  const frame = (dt = 1 / 30) => { f.advance(dt); s.update(dt); };
  return { f, s, st: s.state, frame };
}
const spot = (a: NonNullable<Act>): [number, number, number] => {
  const L = BURGER_LAYOUT;
  if (a.a === 'serve') return [L.serve.x, L.serve.y, 0];
  if (a.a === 'trash') return [L.bin.x, L.bin.y, 0];
  if (a.a === 'take') return [L.grill.x, L.grill.ys[a.slot!], 0];
  const i = core.BINS.indexOf(a.k!);
  return [L.bins.xs[i % 4], L.bins.ys[Math.floor(i / 4)], 0];
};

describe('Burger shop script, headless', () => {
  it('waits in the kitchen, buys an upgrade with saved coins, then plays day 1 from taps to three stars', () => {
    const g = shop(1, JSON.stringify({ coins: 50 }));
    expect(g.f.screens.has('Kitchen')).toBe(true);
    expect(g.f.vars.get('coins')).toBe(50);
    for (let i = 0; i < 30; i++) g.frame();
    expect(g.st.st.t).toBe(0);                       // nothing runs before the shop opens
    g.f.vars.set('buy', 'tips'); g.frame();
    expect(JSON.parse(String(g.f.vars.get('kitchen'))).tips).toBe(1);
    expect(g.f.vars.get('coins')).toBe(20);
    expect(String(g.f.vars.get('upTips'))).toContain('Lv 1');
    g.f.vars.set('buy', 'grill'); g.frame();          // $30 needed, $20 left: refused
    expect(JSON.parse(String(g.f.vars.get('kitchen'))).grill).toBe(0);
    g.f.vars.set('startDay', true); g.frame();
    expect(g.f.screens.has('Kitchen')).toBe(false);
    let taps = 0, t = 0;
    for (let i = 0; i < 30 * 300 && !g.st.ended; i++) {
      g.frame(); t += 1 / 30;
      if (t >= 0.45) { t = 0; const a = core.autoAct(g.st.st as St); if (a) { g.s.on('pointerDown', { x: 0, y: 0, world: spot(a) }); taps++; } }
    }
    expect(taps).toBeGreaterThan(15);
    expect(g.st.st.won).toBe(true);
    g.f.advance(2);
    expect(g.f.screens.has('Results')).toBe(true);
    expect(g.f.vars.get('stars')).toBe(3);
    expect(g.f.vars.get('canNext')).toBe(true);
    expect(String(g.f.vars.get('medals'))[0]).toBe('3');
    const k = JSON.parse(String(g.f.vars.get('kitchen')));
    expect(k.coins).toBe(20 + g.st.st.earned);
    expect(k.best[0]).toBe(g.st.st.earned);
    expect(g.f.sounds).toContain('cheer');
    expect(g.f.texts.some((x) => x.startsWith('+$'))).toBe(true);
    // The burger layers and order minis were spawned from the templates.
    expect(g.f.spawned.some((a) => a.name.startsWith('Layer top'))).toBe(true);
  });

  it('a cook who never taps closes the shop: results without stars, nothing recorded', () => {
    const g = shop(1);
    g.f.vars.set('startDay', true);
    for (let i = 0; i < 30 * 400 && !g.st.ended; i++) g.frame();
    g.f.advance(2);
    expect(g.f.screens.has('Results')).toBe(true);
    expect(g.f.vars.get('won')).toBe(false);
    expect(g.f.vars.get('resultTitle')).toBe('Kitchen closed!');
    expect(String(g.f.vars.get('medals') || '').replace(/0/g, '')).toBe('');
  });

  it('taps outside the kitchen do nothing; a tap on a closed bin says when it opens', () => {
    const g = shop(1);
    g.f.vars.set('startDay', true); g.frame();
    for (let i = 0; i < 60; i++) g.frame();
    g.s.on('pointerDown', { x: 0, y: 0, world: [0, 8.5, 0] });
    expect(g.st.st.stack.length).toBe(0);
    g.s.on('pointerDown', { x: 0, y: 0, world: spot({ a: 'add', k: 'sauce' }) });
    expect(g.f.texts.some((t) => t.includes('opens on day 7'))).toBe(true);
  });

  it('the title demo cooks by itself and keeps going', () => {
    const g = shop(1, '{}', true);
    expect(g.f.screens.has('Kitchen')).toBe(false);
    for (let i = 0; i < 30 * 120; i++) g.frame();
    expect(g.st.st.served + (g.st.st.level === 3 ? 0 : 0)).toBeGreaterThan(0);
    expect(g.f.screens.has('Results')).toBe(false);
  });
});

describe('Burger Stack project', () => {
  const p = burgerStackProject();
  it('is a valid 2D project with title, days and the kitchen', () => {
    expect(projectProblems(p)).toEqual([]);
    expect(p.example).toBe('burgerstack');
    expect(p.mode).toBe('2d');
    expect(p.scenes.map((s) => s.name)).toEqual(['Title', 'Levels', 'Play']);
    expect(p.variables.find((v) => v.name === 'kitchen')?.saved).toBe(true);
    expect(p.screens.map((s) => s.name)).toEqual(expect.arrayContaining(['Shop HUD', 'Kitchen', 'Pause', 'Results', 'Title screen']));
  });
  it('has every template the script spawns, hidden, and every object it looks up', () => {
    const spawned = new Set([...BURGER_PLAY_SOURCE.matchAll(/"(Layer [a-z]+)"/g)].map((m) => m[1]));
    expect(spawned.size).toBe(8);
    for (const sc of p.scenes.filter((s) => s.name !== 'Levels')) {
      for (const n of spawned) { const o = sc.objects.find((x) => x.name === n); expect(o, `${sc.name}: ${n}`).toBeDefined(); expect(o!.visible).toBe(false); }
      for (const n of ['Customer mouth', 'Grill patty 3', 'Bin 8', 'Bin 8 lock', 'Order bubble', 'Next marker', 'Patience fill', 'Serve button']) expect(sc.objects.some((o) => o.name === n), `${sc.name}: ${n}`).toBe(true);
    }
  });
  it('compiles its scripts', () => {
    for (const s of p.scripts) expect(compileScript(s).error, s.name).toBeUndefined();
  });
});

describe('Burger Stack in a game feed', () => {
  /** A cook tapping like the tests' bot until the day is over; returns the taps. */
  function cookDay(g: ReturnType<typeof shop>) {
    let taps = 0, t = 0;
    for (let i = 0; i < 30 * 300 && !g.st.ended; i++) {
      g.frame(); t += 1 / 30;
      if (t >= 0.45) { t = 0; const a = core.autoAct(g.st.st as St); if (a) { g.s.on('pointerDown', { x: 0, y: 0, world: spot(a) }); taps++; } }
    }
    g.f.advance(2);
    return taps;
  }

  it('the preview card cooks day 3 by itself on the play screen and ignores touches', () => {
    const g = shop(1, '{}', false, 'preview');
    expect(g.st.demo).toBe(true);
    expect(g.st.st.level).toBe(3);
    expect(g.f.screens.has('Kitchen')).toBe(false);
    let served = 0;
    for (let i = 0; i < 30 * 40; i++) {
      g.frame();
      served = Math.max(served, g.st.st.served);
      if (i % 20 === 0) g.s.on('pointerDown', { x: 0, y: 0, world: spot({ a: 'trash' }) });
    }
    expect(served).toBeGreaterThan(2);
    expect(g.f.sounds).not.toContain('whoosh');   // the trash taps did nothing
    expect(g.f.screens.has('Results')).toBe(false);
    expect(g.f.feed.overs).toEqual([]);
  });

  it('a run opens the shop at once (no kitchen, no saved upgrades needed) and chains days 1 to 3', () => {
    for (const level of [1, 2, 3]) {
      const g = shop(level, '{}', false, 'play');
      expect(g.f.screens.has('Kitchen')).toBe(false);
      expect(g.st.phase).toBe('play');
      expect(cookDay(g)).toBeGreaterThan(10);
      expect(g.st.st.won).toBe(true);
      // The day's takings are the live score (cash); the Results screen is the feed's next day or end of the run.
      expect(g.f.vars.get('cash')).toBe(g.st.st.earned);
      expect(g.f.screens.has('Results')).toBe(true);
      expect(g.f.vars.get('canNext')).toBe(level < 3);
    }
  });

  it('three upset customers close the shop: the run is over', () => {
    const g = shop(1, '{}', false, 'play');
    for (let i = 0; i < 30 * 400 && !g.st.ended; i++) g.frame();
    g.f.advance(2);
    expect(g.f.vars.get('won')).toBe(false);
    expect(g.f.vars.get('canNext')).toBe(false);
    expect(g.f.screens.has('Results')).toBe(true);
  });

  it('the gallery example carries its feed setup: day 1 at once, its own demo, the days add up', () => {
    const p = EXAMPLES.find((e) => e.id === 'burgerstack')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play', set: { level: 1 } }, preview: { scene: 'Play', autoplay: 'none' }, results: { screens: ['Results'], next: 'canNext', level: 'level', addUp: true }, score: 'cash' });
    expect(p.settings.feed!.palette).toHaveLength(6);
    expect(p.variables.some((v) => v.name === 'cash')).toBe(true);
  });
});
