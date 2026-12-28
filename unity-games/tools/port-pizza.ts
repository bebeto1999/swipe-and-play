/**
 * Plays Pizza Rush's OLD rules (the source the live game is made of) and writes down every frame, so that `check=Port` in Unity can play the new ones with the same input beside them.
 * npx vite-node unity-games/tools/port-pizza.ts -- <file to write>
 * The file is doubles: how many runs; per run day, cash, things bought, seed, frames; per frame dt, walk x, walk z, then 32 numbers of the state after it.
 */
import fs from 'node:fs';
import { PIZZA_CORE } from '../../packages/mminer/src/examples/sim/pizzarush';

const G = new Function(`${PIZZA_CORE}\nreturn { newDay, step, autoChef, rng };`)();
const out: number[] = [], IS = ['queue', 'toTable', 'eat', 'leave'];
const sum = (l: any[], f: (v: any, i: number) => number) => l.reduce((n, v, i) => n + f(v, i) * (i + 1), 0);
function numbers(s: any): number[] {
  const m = s.me, h = s.helper;
  return [m.x, m.z, m.yaw, m.cd, sum(m.stack, (v) => v), h.x, h.z, h.yaw, sum(h.stack, (v) => v), sum(s.ovens, (o) => sum(o.stack, (v) => v)), sum(s.ovens, (o) => o.t), sum(s.counter, (v) => v), sum(s.window, (v) => v), s.cash, s.next, s.paid, s.served, s.lost,
    sum(s.piles, (p) => p.amt), sum(s.tables, (t) => t.who), sum(s.queue, (v) => v), s.cust.length, sum(s.cust, (c) => c.x), sum(s.cust, (c) => c.z), sum(s.cust, (c) => IS.indexOf(c.state) + 5 * c.want), sum(s.cust, (c) => c.wait + c.eat), sum(s.cust, (c) => sum(c.got, (v) => v)), s.cars.length, sum(s.cars, (c) => c.z), sum(s.cars, (c) => c.wait + c.got.length + (c.state === 'out' ? 7 : 0)), s.over ? 1 : 0, s.stars];
}
interface Run { day: number; cash: number; next: number; seed: number; who: 'bot' | 'random' | 'lazy' | 'walls'; dt: 'even' | 'phone' | 'slow' }
const runs: Run[] = [{ day: 3, cash: 120, next: 6, seed: 4242, who: 'bot', dt: 'even' }];
const DTS = ['even', 'phone', 'slow'] as const;
for (let i = 0; i < 9; i++) runs.push({ day: 1, cash: 0, next: 0, seed: 7919 + i * 107, who: (['bot', 'random', 'lazy'] as const)[i % 3]!, dt: DTS[(i / 3) | 0]! });
for (let i = 0; i < 12; i++) runs.push({ day: 2 + i, cash: i * 90, next: i + 1, seed: 31 + i * 997, who: (['bot', 'bot', 'random', 'walls'] as const)[i % 4]!, dt: DTS[i % 3]! });
// a shop with money for everything, so that every purchase happens within the day
for (let i = 0; i < 4; i++) runs.push({ day: 5 + i * 3, cash: 6000, next: i * 2, seed: 77 + i, who: 'bot', dt: DTS[i % 3]! });
out.push(runs.length);
for (const [n, r] of runs.entries()) {
  const s = G.newDay({ day: r.day, cash: r.cash, next: r.next, paid: 0, best: {} }, r.seed), rnd = G.rng(5000 + n), at = out.push(r.day, r.cash, r.next, r.seed, 0) - 1; let frames = 0, wx = 0, wz = 0, again = 0;
  while (!s.over) {
    const dt = r.dt === 'even' ? 1 / 60 : r.dt === 'phone' ? 0.012 + rnd() * 0.012 : 0.03 + rnd() * 0.07;
    if (r.who === 'bot') { const v = G.autoChef(s); wx = v.dx; wz = v.dz; }
    else if ((again -= dt) <= 0) { again = 0.2 + rnd() * 1.2; const a = rnd() * 6.2831853, k = r.who === 'walls' ? 1 : rnd() < 0.25 ? 0 : rnd(); wx = Math.cos(a) * k; wz = Math.sin(a) * k; if (r.who === 'lazy' && rnd() < 0.6) { const v = G.autoChef(s); wx = v.dx; wz = v.dz; } }
    G.step(s, dt, { dx: wx, dz: wz }); s.events = []; out.push(dt, wx, wz, ...numbers(s)); frames++;
  }
  out[at] = frames; console.log(`run ${n}: day ${r.day}, ${r.who}, ${r.dt}: served ${s.served} of ${s.goal}, lost ${s.lost}, cash ${s.cash}, bought ${s.next}, cars ${s.carN}, ${frames} frames`);
}
const file = process.argv.slice(2).filter((a) => a !== '--')[0]; if (!file) throw new Error('port-pizza.ts -- <file to write>');
fs.writeFileSync(file, Buffer.from(Float64Array.from(out).buffer));
