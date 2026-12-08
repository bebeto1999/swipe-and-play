/**
 * Car Jam, headless: every lot is well formed (cars inside the lot, no two on one bay, none on a
 * cone, lots that grow) and can be cleared (taking free cars one round at a time empties it); a bot
 * that only taps free cars clears every level with three stars; tapping blocked cars bumps them back
 * into their bays and costs stars; doing nothing runs the clock out; taps find cars by their bays.
 */
import { describe, expect, it } from 'vitest';
import { CAR_JAM_SOURCE, CELL, JAM_LEVELS, carCells, carJamProject, clearRounds, pathCells } from '../src/examples/merge/carjam';
import { EXAMPLES } from '../src/examples';
import { FakeActor, fakeGame, runScript } from './helpers/fake-game';

interface Car { i: number; c: number; r: number; d: number; len: number; state: string; a: FakeActor | null }

function start(levelNo: number) {
  const f = fakeGame({ level: levelNo, progress: '{}' });
  const me = new FakeActor('Car park');
  const s = runScript(CAR_JAM_SOURCE, 'Car park', f, me, { level: 0, view: 0 });
  s.start();
  const frame = (n = 1) => { for (let i = 0; i < n; i++) { f.advance(1 / 30); s.update(1 / 30); } };
  frame(15);
  return { f, s, st: s.state, frame };
}
type G = ReturnType<typeof start>;
const parked = (g: G) => g.st.cars.filter((c: Car) => c.state === 'parked') as Car[];
const freeCars = (g: G) => parked(g).filter((c) => g.st.core.lookAhead(c).hit === null);

describe('Car Jam lots', () => {
  it('ten lots that grow', () => {
    expect(JAM_LEVELS.length).toBe(10);
    for (let i = 1; i < JAM_LEVELS.length; i++) {
      const a = JAM_LEVELS[i - 1], b = JAM_LEVELS[i];
      expect(b.cols * b.rows).toBeGreaterThanOrEqual(a.cols * a.rows);
      expect(b.cars.length).toBeGreaterThanOrEqual(a.cars.length);
    }
    expect(JAM_LEVELS[0].cars.length).toBe(4);
    expect(JAM_LEVELS[9].cars.length).toBeGreaterThanOrEqual(18);
    expect(JAM_LEVELS[9].depth).toBeGreaterThanOrEqual(4);
    expect(JAM_LEVELS.some((L) => L.cars.some((c) => c.len === 3))).toBe(true);
  });

  for (const L of JAM_LEVELS) {
    it(`${L.name}: well formed and can be cleared`, () => {
      const used = new Set<string>();
      for (const [c, r] of L.cones) used.add(`${c},${r}`);
      for (const car of L.cars) {
        for (const [c, r] of carCells(car)) {
          expect(c >= 0 && r >= 0 && c < L.cols && r < L.rows, `${L.name} car inside the lot`).toBe(true);
          expect(used.has(`${c},${r}`), `${L.name} bay ${c},${r} taken twice`).toBe(false);
          used.add(`${c},${r}`);
        }
        expect(car.m).toBeTruthy();
      }
      const rounds = clearRounds(L);
      expect(rounds).not.toBeNull();
      expect(rounds!.flat().sort((a, b) => a - b)).toEqual(L.cars.map((_, i) => i));
      // Not everything is free at the start (except in the first, easy lot).
      if (L !== JAM_LEVELS[0]) expect(rounds![0].length).toBeLessThan(L.cars.length);
      // The lot fits a phone: at most 7 bays across.
      expect(L.cols).toBeLessThanOrEqual(7);
      for (const car of L.cars) expect(pathCells(car, L.cols, L.rows).length).toBeLessThan(Math.max(L.cols, L.rows));
    });
  }
});

describe('Car park script, headless', () => {
  for (let n = 1; n <= JAM_LEVELS.length; n++) {
    it(`tapping only free cars clears level ${n} (${JAM_LEVELS[n - 1].name}) with three stars`, () => {
      const g = start(n);
      let taps = 0;
      while (!g.st.over && taps < 200) {
        const free = freeCars(g);
        if (free.length) { expect(g.st.core.tapCar(free[0])).toBe('out'); taps++; }
        g.frame(20);
      }
      expect(taps).toBe(JAM_LEVELS[n - 1].cars.length);
      expect(g.st.over).toBe(true);
      expect(g.f.vars.get('won')).toBe(true);
      expect(g.st.bumps).toBe(0);
      expect(JSON.parse(String(g.f.vars.get('progress'))).s[n - 1]).toBe(3);
      g.frame(60);
      expect(g.f.screens.has('Results')).toBe(true);
      expect(g.f.vars.get('canNext')).toBe(n < JAM_LEVELS.length);
      // Every car drove all the way out and was cleared away.
      g.frame(150);
      expect(g.st.cars.every((c: Car) => c.state === 'gone' && c.a!.dead)).toBe(true);
    });
  }

  it('a blocked car bumps and rolls back into its bay; bumps cost stars', () => {
    const g = start(4);
    const blocked = parked(g).filter((c) => g.st.core.lookAhead(c).hit !== null);
    expect(blocked.length).toBeGreaterThan(0);
    const car = blocked[0];
    const home = [...car.a!.position];
    expect(g.st.core.tapCar(car)).toBe('bump');
    expect(g.st.core.tapCar(car)).toBe('none'); // busy while bumping
    g.frame(8);
    expect(car.a!.position).not.toEqual(home);
    g.frame(60);
    expect(car.state).toBe('parked');
    expect(car.a!.position).toEqual(home);
    expect(g.st.bumps).toBe(1);
    expect(g.f.vars.get('starsNow')).toBe('★★☆');
    expect(g.f.sounds).toContain('hit');
    // Clear the lot with three more bumps: one star.
    for (let k = 0; k < 2; k++) { const b = parked(g).find((c) => g.st.core.lookAhead(c).hit !== null); if (b) g.st.core.tapCar(b); g.frame(60); }
    while (!g.st.over) { const free = freeCars(g); if (free.length) g.st.core.tapCar(free[0]); g.frame(20); }
    expect(g.f.vars.get('won')).toBe(true);
    expect(JSON.parse(String(g.f.vars.get('progress'))).s[3]).toBe(1);
    expect(g.f.vars.get('resultStars')).toBe('★☆☆');
  });

  it('doing nothing runs out the clock', () => {
    const g = start(1);
    g.frame(30 * (JAM_LEVELS[0].time + 1));
    expect(g.st.over).toBe(true);
    expect(g.f.vars.get('won')).toBe(false);
    expect(g.f.vars.get('resultTitle')).toBe('Out of time!');
    expect(g.f.vars.get('carsLeft')).toBe(JAM_LEVELS[0].cars.length);
  });

  it('a tap on a bay drives its car; a tap on empty ground does nothing', () => {
    const g = start(2);
    const car = freeCars(g)[0];
    const cells = carCells(car);
    const [c, r] = cells[cells.length - 1];
    g.s.on('pointerDown', { x: 0, y: 0, world: [g.st.core.cellX(c), 0, g.st.core.cellZ(r)] });
    expect(car.state).toBe('leaving');
    expect(g.f.vars.get('carsLeft')).toBe(JAM_LEVELS[1].cars.length - 1);
    const before = parked(g).length;
    g.s.on('pointerDown', { x: 0, y: 0, world: [40, 0, 40] });
    expect(parked(g).length).toBe(before);
    // A leaving car follows the ring road to the exit, north of the lot.
    g.frame(10);
    expect(car.a!.position).not.toEqual([0, 0, 0]);
    g.frame(150);
    expect(car.state).toBe('gone');
    expect(g.f.sounds).toContain('coin');
    expect(CELL).toBeGreaterThan(1.3);
  });

  it('quick taps in a row make a flow combo', () => {
    const g = start(3);
    const free = freeCars(g);
    expect(free.length).toBeGreaterThanOrEqual(2);
    g.st.core.tapCar(free[0]); g.frame(5); g.st.core.tapCar(free[1]);
    expect(g.f.texts).toContain('Flow x2');
  });

  it('is in the gallery with a menu, a level select and a play scene built from car models', () => {
    expect(EXAMPLES.find((e) => e.id === 'carjam')?.section).toBe('merge');
    const p = carJamProject();
    expect(p.scenes.map((s) => s.name)).toEqual(['Menu', 'Levels', 'Play']);
    const play = p.scenes.find((s) => s.name === 'Play')!;
    for (const n of ['Red car', 'Blue car', 'Taxi', 'Police car', 'Race car', 'Lorry', 'Bus', 'Cone', 'Asphalt', 'Road', 'Exit gate', 'Car park']) {
      expect(play.objects.some((o) => o.name === n), n).toBe(true);
    }
    // Every model points at an asset of the project.
    const ids = new Set(p.assets.map((a) => a.id));
    for (const s of p.scenes) for (const o of s.objects) if (o.render?.asset) expect(ids.has(o.render.asset), o.name).toBe(true);
    for (const s of p.scenes) for (const o of s.objects) if (o.sprite?.asset) expect(ids.has(o.sprite.asset), o.name).toBe(true);
  });
});

describe('Car Jam in a game feed', () => {
  function feedStart(levelNo: number, mode: 'play' | 'preview') {
    const f = fakeGame({ level: levelNo, progress: '{}' });
    f.feed.mode = mode;
    const s = runScript(CAR_JAM_SOURCE, 'Car park', f, new FakeActor('Car park'), { level: 0, view: 0 });
    s.start();
    const frame = (n = 1) => { for (let i = 0; i < n; i++) { f.advance(1 / 30); s.update(1 / 30); } };
    frame(15);
    return { f, s, st: s.state, frame };
  }
  const tapBay = (g: { s: { on: (n: string, p: unknown) => void }; st: G['st'] }, car: Car) => {
    const cells = carCells(car);
    const [c, r] = cells[cells.length - 1];
    g.s.on('pointerDown', { x: 0, y: 0, world: [g.st.core.cellX(c), 0, g.st.core.cellZ(r)] });
  };

  it('the preview card drives cars out by itself and ignores touches', () => {
    const g = feedStart(5, 'preview');
    const car = parked(g as unknown as G).find((c) => g.st.core.lookAhead(c).hit === null)!;
    tapBay(g, car);
    expect(car.state).toBe('parked');
    g.frame(30 * 40);
    expect(Number(g.f.vars.get('carsOut'))).toBeGreaterThan(8);
  });

  it('a run is the first five lots: the cars out count, the fifth lot or the clock ends it', () => {
    for (const n of [1, 5]) {
      const g = feedStart(n, 'play');
      while (!g.st.over) { const free = freeCars(g as unknown as G); if (free.length) g.st.core.tapCar(free[0]); g.frame(20); }
      expect(g.f.vars.get('won')).toBe(true);
      expect(g.f.vars.get('carsOut')).toBe(JAM_LEVELS[n - 1].cars.length);
      expect(g.f.vars.get('canNext')).toBe(n < 5);
      g.frame(60);
      expect(g.f.screens.has('Results')).toBe(true);
    }
    const idle = feedStart(2, 'play');
    idle.frame(30 * (JAM_LEVELS[1].time + 3));
    expect(idle.f.vars.get('won')).toBe(false);
    expect(idle.f.vars.get('canNext')).toBe(false);
  });

  it('the gallery example carries its feed setup', () => {
    const p = EXAMPLES.find((e) => e.id === 'carjam')!.make();
    expect(p.settings.feed).toMatchObject({ play: { scene: 'Play', set: { level: 1 } }, preview: { scene: 'Play', autoplay: 'none' }, results: { screens: ['Results'], next: 'canNext', addUp: true }, score: 'carsOut' });
    expect(p.settings.feed!.palette).toHaveLength(6);
  });
});
