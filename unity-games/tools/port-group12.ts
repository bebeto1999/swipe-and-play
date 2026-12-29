/**
 * Plays the OLD Sunny Farm, Fruit Drop and Traffic Rush (the sources the first versions were made of) and writes every step down, so that a port of their rules can be played beside them with the same input.
 * npx vite-node unity-games/tools/port-group12.ts -- <folder to write farm.bin, fruit.bin and traffic.bin into>
 * Doubles. Each file: runs; per run a number (seed or way) and its steps; per step dt, the input, then what the game holds.
 */
import fs from 'node:fs';
import path from 'node:path';
import { FRUIT_DROP_SOURCE } from '../../packages/mminer/src/examples/merge/fruitdrop';
import { PLAYER_MODEL, RUSH_SOURCE, TRAFFIC_MODELS } from '../../packages/mminer/src/examples/racing/trafficrush';
import { libSize } from '../../packages/mminer/src/examples/racing/scene3d';
import { FARM_CORE } from '../../packages/mminer/src/examples/sim/sunnyfarm';
import { CirclePile } from '../../packages/mminer/src/runtime/circle-pile';
import { FakeActor, fakeGame, runScript } from '../../packages/mminer/test/helpers/fake-game';

const dir = process.argv.slice(2).filter((a) => a !== '--')[0]; if (!dir) throw new Error('port-group12.ts -- <folder>'); fs.mkdirSync(dir, { recursive: true });
const rnd = (s: number) => () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
const save = (name: string, out: number[]) => { const f = path.join(dir, name); fs.writeFileSync(f, Buffer.from(new Float64Array(out).buffer)); console.log(f, (out.length * 8 / 1e6).toFixed(1), 'MB'); };
const step = (q: number, R: () => number) => (q % 3 === 0 ? 1 / 60 : q % 3 === 1 ? 1 / 30 : 0.004 + R() * 0.045);

{ // ---- Sunny Farm: a day of the feed (120 s, four times as fast), by the old bot (quick, slow, with slips) and at random. Input: 0, 1..12 a plot touched, 13..17 a seed chosen, 18, 19 hens, cows, 20..22 an order, 23 the oven emptied, 24..27 a recipe.
  const C = new Function(`${FARM_CORE}; return { newFarm, tick, touchPlot, tapAnimal, bake, collectBakery, fill, autoFarm, levelOf };`)() as Record<string, (...a: any[]) => any>;
  const CROPS = ['wheat', 'corn', 'carrot', 'tomato', 'strawberry'], GOODS = [...CROPS, 'egg', 'milk', 'bread', 'cookies', 'pizza', 'cake'], RECIPES = ['bread', 'cookies', 'pizza', 'cake']; const out: number[] = [40]; let xp = 0;
  for (let q = 0; q < 40; q++) {
    const R = rnd(q * 7919 + 5), style = q % 4, f = C.newFarm!(0), head = out.length + 1; out.push(style, 0); let n = 0, now = 0, next = 0.5;
    const act = (key: number) => { if (key <= 12) C.touchPlot!(f, key - 1, now); else if (key <= 17) { if (CROPS.indexOf(CROPS[key - 13]!) < Math.min(5, C.levelOf!(f.xp))) f.sel = CROPS[key - 13]; } else if (key <= 19) C.tapAnimal!(f, key === 18 ? 'coop' : 'pen', now); else if (key <= 22) C.fill!(f, key - 20, now); else if (key === 23) C.collectBakery!(f, now); else C.bake!(f, RECIPES[key - 24], now); };
    while (now < 480) {
      const dt = step(q, R) * 4; let key = 0; now += dt;
      if (now >= next) { next = now + [1, 2.4, 5, 1.2][style]! * (0.6 + 0.8 * R()); const a = C.autoFarm!(f, now); if (style === 3 || R() < 0.08) key = 1 + Math.floor(R() * 27); else if (a) { if (a.a === 'plant' && f.sel !== a.crop) { key = 13 + CROPS.indexOf(a.crop); next = now + 0.4; } else key = a.a === 'plot' || a.a === 'plant' ? a.i + 1 : a.a === 'animal' ? (a.id === 'coop' ? 18 : 19) : a.a === 'fill' ? 20 + a.k : a.a === 'collect' ? 23 : 24 + RECIPES.indexOf(a.id); } }
      if (key) act(key); C.tick!(f, now); f.events = []; let inv = 0, plots = 0, ord = 0; GOODS.forEach((g, i) => { inv += Number(f.inv[g] || 0) * (i + 1) * 1.37; }); f.plots.forEach((p: any, i: number) => { if (p.c) plots += (CROPS.indexOf(p.c) + 1) * (i + 1); });
      f.orders.forEach((o: any, k: number) => { if (o) for (const it in o.items) ord += (GOODS.indexOf(it) + 1) * o.items[it] * (k + 1); }); out.push(dt, key, f.xp, f.coins, inv, plots, ord, f.orderN, f.truck.away ? 1 : 0, C.levelOf!(f.xp)); n++;
    }
    out[head] = n; xp += f.xp;
  }
  console.log(`farm: ${(xp / 40).toFixed(0)} xp a day`); save('farm.bin', out);
}
{ // ---- Fruit Drop: on the lowest place, on a twin, by luck. Input: 0, or 1 + the place (metres from the left wall) at which the thumb lets go.
  const out: number[] = [24]; let pts = 0, secs = 0;
  for (let q = 0; q < 24; q++) {
    const R = rnd(q * 104729 + 11), style = q % 3, f = fakeGame({ score: 0 }); f.feed.mode = 'play' as never; (f.game as any).circlePile = (o: any) => new CirclePile(o);
    const s = runScript(FRUIT_DROP_SOURCE, 'Fruit jar', f, new FakeActor('Jar'), { seed: q + 1 }); s.start(); const st: any = s.state, head = out.length + 1; out.push(q + 1, 0); let n = 0, next = 1;
    while (!st.over && n < 12000 && st.t < 200) {
      const dt = step(q, R); let key = 0;
      if (st.held && st.t >= next) {
        next = st.t + 0.5 + R() * 0.8; let x = -3.2 + R() * 6.4; if (style < 2) { const twin = st.fruits.filter((g: any) => g.lvl === st.held.lvl).sort((a: any, b: any) => b.body.y - a.body.y)[0]; if (style === 1 && twin) x = twin.body.x; else { let low = 99; for (let i = 0; i <= 8; i++) { const c = -2.9 + i * 0.725, top = st.core.heapTopAt(c, 0.4) + R() * 0.3; if (top < low) { low = top; x = c; } } } }
        key = 1 + x + 3.3; st.aim = key - 1 - 3.3; st.core.drop();
      }
      f.advance(dt); s.update(dt); let xy = 0, lv = 0; for (const g of st.fruits) { xy += g.body.x * 3 + g.body.y; lv += g.lvl * g.lvl; }
      out.push(dt, key, st.score, st.fruits.length, xy, lv, st.held ? st.held.lvl : 0, st.next, st.danger, st.over ? 1 : 0); n++;
    }
    out[head] = n; pts += st.score; secs += st.t;
  }
  console.log(`fruit: ${(pts / 24).toFixed(0)} points, ${(secs / 24).toFixed(0)} s`); save('fruit.bin', out);
}
{ // ---- Traffic Rush, the one-way road of the feed. Chance comes from one row of numbers that starts anew after the road is laid. Input: where the thumb wants the car (metres).
  console.log('sizes', JSON.stringify([PLAYER_MODEL, ...TRAFFIC_MODELS].map((id) => libSize(id)))); const out: number[] = [40], chance = Math.random; let pts = 0, secs = 0;
  for (let q = 0; q < 40; q++) {
    const R = rnd(q * 15485863 + 3), style = q % 4, f = fakeGame({ mode: 'one' }); f.feed.mode = 'play' as never; const s = runScript(RUSH_SOURCE, 'Traffic Rush', f, new FakeActor('Rush'), { mode: 'one' }); s.start(); Math.random = rnd(q + 1);
    const st: any = s.state, head = out.length + 1; out.push(q + 1, 0); let n = 0, next = 1, lane = 2; const L = [-4.8, -1.6, 1.6, 4.8];
    while (!st.over && n < 12000) {
      const dt = step(q, R); if (st.t >= next) {
        next = st.t + [0.25, 0.45, 0.8, 1][style]!; const ahead = (i: number) => { let d = 999; for (const c of st.cars) if (c.lane === i && c.s > st.s - 7) d = Math.min(d, c.s - st.s); return d; }; let best = lane, far = ahead(lane);
        if (style === 3) best = Math.floor(R() * 4); else for (let i = Math.max(0, lane - 1); i <= Math.min(3, lane + 1); i++) if (i !== lane && ahead(i) > 12 && ahead(i) - 10 > far) { best = i; far = ahead(i) - 10; } lane = best; st.tx = L[lane]! + (R() - 0.5) * 0.8;
      }
      const key = st.tx; f.advance(dt); s.update(dt); let cs = 0; for (const c of st.cars) cs += (c.s - st.s) * (c.lane + 1); out.push(dt, key, st.x, st.v, st.s, st.score, st.cars.length, cs, st.combo, st.over ? 1 : 0); n++;
    }
    out[head] = n; pts += st.score; secs += st.t;
  }
  Math.random = chance; console.log(`traffic: ${(pts / 40).toFixed(0)} points, ${(secs / 40).toFixed(0)} s`); save('traffic.bin', out);
}
