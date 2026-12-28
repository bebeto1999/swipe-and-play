/**
 * Plays the OLD Swing Hook, Paint Grab and Army Merge (the sources the first versions were made of) and writes every step down, so that a port of their rules can be played beside them with the same input.
 * npx vite-node unity-games/tools/port-group9.ts -- <folder to write swing.bin, paint.bin and army.bin into>
 * Doubles. Swing: runs; per run the level's parts, steps; per step hold, then 11 numbers. Paint: runs; per run level, frames; per frame dt, wanted heading (NaN none), then 12 numbers. Army: runs; per run seed, battles; per battle level, orders and frames, see below.
 */
import fs from 'node:fs';
import path from 'node:path';
import { SWING_CORE, SWING_LEVELS } from '../../packages/mminer/src/examples/runner/swinghook';
import { PAINT, PAINT_SOURCE } from '../../packages/mminer/src/examples/arcade/paintgrab';
import { ARMY_SOURCE, START_COINS } from '../../packages/mminer/src/examples/strategy/armymerge';
import { CellGrid, cellGridMethods } from '../../packages/mminer/src/runtime/cell-grid';
import { FakeActor, fakeGame, runScript } from '../../packages/mminer/test/helpers/fake-game';

const dir = process.argv.slice(2).filter((a) => a !== '--')[0]; if (!dir) throw new Error('port-group9.ts -- <folder>'); fs.mkdirSync(dir, { recursive: true });
const rnd = (s: number) => () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
const save = (name: string, out: number[]) => { const f = path.join(dir, name); fs.writeFileSync(f, Buffer.from(new Float64Array(out).buffer)); console.log(f, (out.length * 8 / 1e6).toFixed(1), 'MB'); };

{ // ---- Swing Hook: each level with a steady hand, a late one, a nervous one and blind ones
  const C: any = new Function(`${SWING_CORE}; return { newRun, stepRun, autoHold };`)(), out: number[] = [60]; let won = 0;
  for (let q = 0; q < 60; q++) {
    const lv = (q % 12) + 1, style = Math.floor(q / 12), R = rnd(q * 7919 + 5), L = SWING_LEVELS[lv - 1]!, st = C.newRun(lv); out.push(...L.start, ...L.launch, L.finish);
    out.push(L.hooks.length); for (const h of L.hooks) out.push(h[0]!, h[1]!, h[2] ?? 0, h[3] ?? 0, h[4] ?? 0); out.push(L.pads.length); for (const p of L.pads) out.push(...p); out.push(L.bumpers.length); for (const p of L.bumpers) out.push(...p); out.push(L.blocks.length); for (const p of L.blocks) out.push(...p);
    const head = out.length; out.push(0); let n = 0, hold = false, next = 0; const late: boolean[] = [];
    while (!st.over) {
      late.push(C.autoHold(st)); if (style === 0) hold = late[n]!; else if (style === 1) hold = late[Math.max(0, n - 6)]!; else if (style === 2) { hold = late[n]!; if (R() < 0.02) hold = !hold; } else if (n >= next) { hold = !hold; next = n + 10 + Math.floor(R() * (style === 3 ? 30 : 60)); }
      C.stepRun(st, hold); st.events.length = 0; out.push(hold ? 1 : 0, st.x, st.y, st.vx, st.vy, st.hook, st.len, st.ang, st.spin, st.flips, st.swings, st.over ? (st.won ? 2 : 1) : 0); n++;
    }
    won += st.won ? 1 : 0; out[head] = n;
  }
  console.log(`swing: ${won} of 60 runs reach the gate`); save('swing.bin', out);
}
{ // ---- Paint Grab: all eight levels; a careful painter (the old preview's), one with a shaky hand, one who roams
  const out: number[] = [40], N = PAINT.n; let won = 0;
  for (let q = 0; q < 40; q++) {
    const level = (q % 8) + 1, style = Math.floor(q / 8), R = rnd(q * 104729 + 11), f = fakeGame({ level, progress: '{}' }); f.feed.mode = 'play' as never; const grid = new CellGrid(N, N), size = N * PAINT.cs;
    f.named.set('Board', Object.assign(new FakeActor('Board'), cellGridMethods(grid, () => ({ x: 0, y: 0, w: size, h: size })))); for (const n of ['Player', 'Player name']) f.named.set(n, new FakeActor(n));
    const source = PAINT_SOURCE.replace('st.core = {', 'st.core = { demo: () => demoStep(st),'); if (source === PAINT_SOURCE) throw new Error('the old source has changed');
    const s = runScript(source, 'Paint arena', f, new FakeActor('Arena'), { level: 0 }); s.start(); const st: any = s.state, head = out.length + 1; out.push(level, 0); let n = 0, t = 0;
    while (!st.over && t < 150) {
      const dt = q % 3 === 0 ? 1 / 60 : q % 3 === 1 ? 1 / 30 : 0.004 + R() * 0.045; t += dt; let want = NaN;
      if (style < 4) { st.core.demo(); want = st.me.want + (style === 1 ? (R() - 0.5) * 0.8 : 0); } else if (R() < dt * 2) want = R() * 6.28; if (!Number.isNaN(want)) st.me.want = want;
      f.advance(dt); s.update(dt); const sum = (g: (u: any) => number) => st.units.reduce((a: number, u: any) => a + (u.alive ? g(u) * u.id : 0), 0); let h = 0; for (let i = 0; i < grid.cells.length; i++) h += grid.cells[i]! * ((i % 977) + 1);
      out.push(dt, want, st.me.x, st.me.y, st.me.ang, sum((u) => u.x), sum((u) => u.y), sum((u) => u.ang), sum((u) => u.trail.length), h, st.pct, st.kills, st.claims, st.over ? (st.won ? 2 : 1) : 0); n++;
    }
    won += st.won ? 1 : 0; out[head] = n;
  }
  console.log(`paint: ${won} of 40 runs reach the target`); save('paint.bin', out);
}
{ // ---- Army Merge: whole runs of up to twelve battles. An order is 1 buy a soldier, 2 buy an archer, 3 move a to b; then the fight, frame by frame.
  const out: number[] = [24]; let battles = 0;
  for (let q = 0; q < 24; q++) {
    const R = rnd(q * 15485863 + 3), seed = q + 7; let vars: Record<string, any> = { level: 1 + (q % 4) * 6, coins: START_COINS * (1 + (q % 4) * 12), army: '[]', boughtSoldiers: 0, boughtArchers: 0, bestLevel: 1, bestTier: 1, canNext: false, score: 0 }; const head = out.length + 1; out.push(seed, 0, vars.level, vars.coins); let n = 0;
    for (let b = 0; b < 12; b++) {
      const f = fakeGame(vars); f.feed.mode = 'play' as never; const s = runScript(ARMY_SOURCE, 'Army', f, new FakeActor('Army'), { seed }); s.start(); const st: any = s.state, orders: number[] = [], C = st.core; const num = (k: string) => Number(f.vars.get(k));
      for (let k = 0; k < 90; k++) { const m = C.findMerge(); if (m && R() < 0.9) { C.move(m.a, m.b); orders.push(3, m.a, m.b); continue; } if (R() < 0.15) { const a = Math.floor(R() * 15), c = Math.floor(R() * 15); C.move(a, c); orders.push(3, a, c); continue; } const arch = R() < 0.35; if (C.buy(arch ? 'archer' : 'soldier')) orders.push(arch ? 2 : 1, 0, 0); else if (!m) break; }
      out.push(orders.length / 3, ...orders, num('coins'), num('myPower'), num('enemyPower')); if (!C.fight()) { out.push(0); n++; break; } const at = out.length; out.push(0); let c = 0;
      while (st.phase === 'fight') { const dt = q % 2 ? 1 / 60 : 0.01 + R() * 0.03; f.advance(dt); s.update(dt); const S = (g: (u: any) => number) => st.army.reduce((a: number, u: any, i: number) => a + (u.dead ? 0 : g(u) * (i + 1)), 0); out.push(dt, S((u) => u.x), S((u) => u.z), S((u) => u.hp), S((u) => u.cd), st.arrows.length, st.army.filter((u: any) => u.dead).length, st.phase === 'over' ? (f.vars.get('won') ? 2 : 1) : 0); c++; }
      out[at] = c; out.push(num('coins'), num('score')); n++; battles++; vars = Object.fromEntries(['level', 'coins', 'army', 'boughtSoldiers', 'boughtArchers', 'bestLevel', 'bestTier', 'score'].map((k) => [k, f.vars.get(k)!])); if (!f.vars.get('won')) break; vars.level = Number(vars.level) + 1;
    }
    out[head] = n;
  }
  console.log(`army: ${battles} battles`); save('army.bin', out);
}
