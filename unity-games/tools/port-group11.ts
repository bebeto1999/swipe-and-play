/**
 * Plays the OLD Shelf Sort, Sky Runner and Snow Outpost (the sources the first versions were made of) and writes every step down, so that a port of their rules can be played beside them with the same input.
 * npx vite-node unity-games/tools/port-group11.ts -- <folder to write shelf.bin, sky.bin and snow.bin into>
 * Doubles. Each file: runs; per run a number (level) and its steps; per step dt, the input, then what the game holds.
 */
import fs from 'node:fs';
import path from 'node:path';
import { SHELF_LEVELS, SHELF_SORT_SOURCE } from '../../packages/mminer/src/examples/merge/shelfsort';
import { LOOP_AT, LOOP_TO, RUN_SPEED, runnerProject } from '../../packages/mminer/src/examples/runner';
import { SNOW_LEVELS, SNOW_OUTPOST_SOURCE } from '../../packages/mminer/src/examples/strategy/snowoutpost';
import { PhysicsWorld, type Body } from '../../packages/mminer/src/runtime/physics';
import { colliderFor } from '../../packages/mminer/src/runtime/world';
import { FakeActor, fakeGame, runScript } from '../../packages/mminer/test/helpers/fake-game';

const dir = process.argv.slice(2).filter((a) => a !== '--')[0]; if (!dir) throw new Error('port-group11.ts -- <folder>'); fs.mkdirSync(dir, { recursive: true });
const rnd = (s: number) => () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
const save = (name: string, out: number[]) => { const f = path.join(dir, name); fs.writeFileSync(f, Buffer.from(new Float64Array(out).buffer)); console.log(f, (out.length * 8 / 1e6).toFixed(1), 'MB'); };
const step = (q: number, R: () => number) => (q % 3 === 0 ? 1 / 60 : q % 3 === 1 ? 1 / 30 : 0.004 + R() * 0.045);

{ // ---- Shelf Sort: every level, played with the old hint's moves (quick, slow, with slips) and at random. Input: 0, or 1 + a move as fi fj ti tj in fours of base 16.
  const out: number[] = [48]; let won = 0;
  for (let q = 0; q < 48; q++) {
    const level = (q % SHELF_LEVELS.length) + 1, style = Math.floor(q / 8), R = rnd(q * 7919 + 5), f = fakeGame({ level, progress: '{}' }); f.feed.mode = 'play' as never;
    const s = runScript(SHELF_SORT_SOURCE, 'Shelves', f, new FakeActor('Store'), { level: 0, seed: q + 1 }); s.start(); const st: any = s.state, head = out.length + 1; out.push(level, 0); let n = 0, next = 1;
    while (!st.over && n < 20000) {
      const dt = step(q, R); let key = 0; if (st.t >= next) {
        next = st.t + [0.5, 0.9, 1.6, 0.7, 0.4, 3][style]! * (0.6 + 0.8 * R()); let m = style === 4 || (style === 3 && R() < 0.3) ? { fi: Math.floor(R() * st.shelves.length), fj: Math.floor(R() * 3), ti: Math.floor(R() * st.shelves.length), tj: Math.floor(R() * 3) } : st.core.findMove();
        if (m) { key = 1 + m.fi * 4096 + m.fj * 256 + m.ti * 16 + m.tj; st.core.move(m.fi, m.fj, m.ti, m.tj); }
      }
      f.advance(dt); s.update(dt); let h = 0; st.shelves.forEach((sh: any, i: number) => sh.layers.forEach((row: any, l: number) => row.forEach((it: any, j: number) => { if (it) h += (it.g + 1) * (i * 31 + l * 7 + j + 1); })));
      out.push(dt, key, st.score, st.moves, st.cleared, st.combo, h, st.over ? (f.vars.get('won') ? 2 : 1) : 0); n++;
    }
    out[head] = n; won += f.vars.get('won') ? 1 : 0;
  }
  console.log(`shelf: ${won} of 48 levels cleared`); save('shelf.bin', out);
}
{ // ---- Sky Runner: the engine's own physics with the project's bodies, the frame in the engine's order. Input 1: a tap.
  const p = runnerProject(), run = p.scenes.find((x) => x.name === 'Run')!, names = ['Player', 'Spike 1', 'Spike 2', 'Spike 3', 'Coin 1', 'Coin 2', 'Coin 3', 'Coin 4']; const out: number[] = [40]; let coins = 0, secs = 0;
  for (let q = 0; q < 40; q++) {
    const R = rnd(q * 104729 + 11), head = out.length + 1; out.push(q, 0); let score = 0, over = false, t = 0, faster = 10, k = 1, clock = 0; const body: Record<string, Body> = {}, at: Record<string, number[]> = {}, base: Record<string, number> = {};
    const ph = new PhysicsWorld({ enter: (a, b) => { if (over) return; if (b.id.startsWith('Coin')) { score++; at[b.id] = [LOOP_TO, 1]; } else if (b.id.startsWith('Spike')) over = true; } }); ph.gravity = run.gravity ?? 18; ph.floorY = 0;
    for (const n of names) { const o = run.objects.find((x) => x.name === n)!, c = colliderFor(o); at[n] = [o.position[0], o.position[1]]; base[n] = o.position[1]; const b = { id: n, type: o.physics!.body, shape: c.shape, pos: [...o.position], half: [...c.half], radius: c.radius, height: c.height, vel: [0, 0, 0], mass: 1, bounce: 0, friction: 0.5, drag: 0, gravityScale: 1, lockZ: true, enabled: true, kinematicVel: [0, 0, 0], grounded: false, touching: new Set() } as unknown as Body; body[n] = b; ph.add(b); }
    let n = 0; const power = Number(run.objects.find((o) => o.name === 'Player')!.behaviours.find((b) => b.ref === 'tapJump')!.settings.power), style = q % 4;
    while (!over && n < 12000) {
      const dt = step(q, R); let tap = 0; const P = body['Player']!; if (style < 3) { const eta = Math.min(...['Spike 1', 'Spike 2', 'Spike 3'].map((s) => (at[s]![0]! > P.pos[0]! ? (at[s]![0]! - P.pos[0]!) / (5 * k) : 9))); if (P.grounded && eta < [0.36, 0.42, 0.5][style]! * (0.8 + 0.4 * R())) tap = 1; } else if (R() < dt * 1.2) tap = 1;
      if (tap && P.grounded) { P.vel[1] = power; P.grounded = false; }
      clock += dt; for (const m of names.slice(1)) body[m]!.pos = [at[m]![0]!, at[m]![1]!, 0]; ph.step(dt);
      for (const m of names.slice(1)) { const a = at[m]!; a[0]! += RUN_SPEED * k * dt; if (a[0]! < LOOP_AT) a[0] = LOOP_TO; if (m.startsWith('Coin')) a[1] = base[m]! + Math.sin(clock * 2 * Math.PI * 2) * 0.12; }
      t += dt; if (t >= faster) { k *= 1.1; faster = t + 10; } out.push(dt, tap, P.pos[1]!, P.vel[1]!, at['Spike 1']![0]!, at['Spike 3']![0]!, at['Coin 2']![0]!, at['Coin 4']![1]!, score, over ? 1 : 0); n++;
    }
    out[head] = n; coins += score; secs += t;
  }
  console.log(`sky: ${coins} coins in 40 runs, ${(secs / 40).toFixed(1)} s each`); save('sky.bin', out);
}
{ // ---- Snow Outpost: every map, the old preview's own bot, the same without building, and at random. Input: 0, 1..3 one more to wood, coal, food, 4..6 one less, 7 the furnace, 8..10 build up wood, coal, food, 11.. a hut.
  const JOBS = ['wood', 'coal', 'food'], out: number[] = [48]; let won = 0;
  for (let q = 0; q < 48; q++) {
    const level = (q % SNOW_LEVELS.length) + 1, style = Math.floor(q / 6) % 4, R = rnd(q * 15485863 + 3), f = fakeGame({ level, progress: '{}', score: 0 }); f.feed.mode = 'play' as never; for (const n of ['Panel', 'Furnace']) f.named.set(n, new FakeActor(n));
    const s = runScript(SNOW_OUTPOST_SOURCE, 'Camp', f, new FakeActor('Camp'), { level: 0, view: 0 }); s.start(); const st: any = s.state, c = st.core, head = out.length + 1; out.push(level, 0); let n = 0, next = 1;
    const act = (key: number) => { if (key >= 1 && key <= 3) c.assign(JOBS[key - 1], 1); else if (key <= 6) c.assign(JOBS[key - 4], -1); else if (key === 7) c.upgrade('furnace'); else if (key <= 10) c.upgrade(JOBS[key - 8]); else c.upgrade('hut' + (key - 11)); };
    while (!st.over && n < 30000) {
      const dt = step(q, R); let key = 0; if (st.t >= next) {
        next = st.t + 0.7 + 0.6 * R(); if (style === 3) key = 1 + Math.floor(R() * 14); else { const want = [Math.ceil(c.eat() / 0.3), Math.ceil(c.burn() / 0.3) + 1]; const w = c.workers('coal') < want[1]! ? 2 : c.workers('food') < want[0]! ? 3 : 1; const hut = st.huts.findIndex((x: boolean) => !x); if (style < 2 && st.furnace < 3 && st.res.wood >= (st.furnace === 1 ? 45 : 90) && st.res.coal >= (st.furnace === 1 ? 15 : 35)) key = 7; else if (style === 0 && hut >= 0 && st.furnace > 1 && st.res.wood >= 25 + 10 * st.huts.filter(Boolean).length && st.folk.length >= c.beds() - 1) key = 11 + hut; else if (c.idle()) key = w; else if (R() < 0.1) key = 4 + Math.floor(R() * 3); }
        if (key) act(key);
      }
      f.advance(dt); s.update(dt); let hp = 0, xy = 0; for (const p of st.folk) { hp += p.hp; xy += p.x * 3 + p.y; }
      out.push(dt, key, st.res.wood, st.res.coal, st.res.food, st.temp, st.folk.length, hp, xy, st.furnace, st.outFor, st.over ? (f.vars.get('won') ? 2 : 1) : 0); n++;
    }
    out[head] = n; won += f.vars.get('won') ? 1 : 0;
  }
  console.log(`snow: ${won} of 48 maps won`); save('snow.bin', out);
}
