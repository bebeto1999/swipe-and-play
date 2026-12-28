/**
 * Plays the OLD Hop Road, Stack Tower and Helix Fall (the sources the first versions were made of) and writes every step down, so that a port of their rules can be played beside them with the same input.
 * npx vite-node unity-games/tools/port-group10.ts -- <folder to write hop.bin, stack.bin and helix.bin into>
 * Doubles. Each file: runs; per run a number (seed, 0, level) and its steps; per step dt, the input, then what the game holds.
 */
import fs from 'node:fs';
import path from 'node:path';
import { HOP_SOURCE } from '../../packages/mminer/src/examples/arcade/hoproad';
import { STACK_SOURCE } from '../../packages/mminer/src/examples/arcade/stacktower';
import { HELIX_LEVELS, HELIX_SOURCE } from '../../packages/mminer/src/examples/arcade/helixfall';
import { FakeActor, fakeGame, runScript } from '../../packages/mminer/test/helpers/fake-game';

const dir = process.argv.slice(2).filter((a) => a !== '--')[0]; if (!dir) throw new Error('port-group10.ts -- <folder>'); fs.mkdirSync(dir, { recursive: true });
const rnd = (s: number) => () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
const save = (name: string, out: number[]) => { const f = path.join(dir, name); fs.writeFileSync(f, Buffer.from(new Float64Array(out).buffer)); console.log(f, (out.length * 8 / 1e6).toFixed(1), 'MB'); };
const step = (q: number, R: () => number) => (q % 3 === 0 ? 1 / 60 : q % 3 === 1 ? 1 / 30 : 0.004 + R() * 0.045);

{ // ---- Hop Road: the old preview's look-ahead, the same with pauses and slips, and one who hops at random. Input 1 forward, 2 left, 3 right, 4 back.
  const out: number[] = [60], KEY = ['', 'f', 'l', 'r', 'b'], GO = ['', '', 'ArrowLeft', 'ArrowRight', 'ArrowDown']; GO[1] = 'ArrowUp'; let rows = 0; const how: Record<string, number> = {};
  for (let q = 0; q < 60; q++) {
    const R = rnd(q * 7919 + 5), f = fakeGame({ best: 0, coins: 0, score: 0 }); f.feed.mode = 'play' as never; for (const n of ['Mochi', 'Edge shade left', 'Edge shade right']) f.named.set(n, new FakeActor(n));
    const source = HOP_SOURCE.replace('st.core = {', 'st.core = { demo: () => demoMove(st),'); if (source === HOP_SOURCE) throw new Error('the old source has changed');
    const s = runScript(source, 'Hop road', f, new FakeActor('World'), { seed: q + 1 }); s.start(); const st: any = s.state, head = out.length + 1; out.push(q + 1, 0); let n = 0;
    while (!st.over && n < 12000) {
      const dt = step(q, R); let key = 0; if (q % 4 < 2) { if (!st.hop && (q % 4 === 0 || R() < 0.3)) { const d = st.core.demo(); if (d) key = KEY.indexOf(d); } } else if (R() < dt * (q % 4 === 2 ? 2 : 6)) key = R() < 0.7 ? 1 : 2 + Math.floor(R() * 3);
      if (key) s.on('keyDown', GO[key]); f.advance(dt); s.update(dt); let h = 0; for (const k in st.rows) { const o = st.rows[k]; h += o.r * (['grass', 'road', 'river', 'rail'].indexOf(o.type) + 1) + (o.coin ?? 9) * 3; for (const c of o.trees) h += c * 1.7; for (const m of o.movers) h += st.core.moverX(m, st.t) * m.len; if (o.train) h += o.train.period + o.train.phase; }
      out.push(dt, key, st.x, st.r, st.f, st.hop ? st.hop.k : -1, st.best, st.coins, st.over ? 1 : 0, h); n++;
    }
    out[head] = n; rows += st.best; how[st.how ?? 'goes on'] = (how[st.how ?? 'goes on'] ?? 0) + 1;
  }
  console.log(`hop: ${rows} rows in 60 runs, ends ${JSON.stringify(how)}`); save('hop.bin', out);
}
{ // ---- Stack Tower: drops with errors from none to large
  const out: number[] = [40]; let sum = 0;
  for (let q = 0; q < 40; q++) {
    const R = rnd(q * 104729 + 11), f = fakeGame({ best: 0, score: 0 }); f.feed.mode = 'play' as never; for (const n of ['Base slab', 'Backdrop']) f.named.set(n, new FakeActor(n));
    const s = runScript(STACK_SOURCE, 'Stack builder', f, new FakeActor('Tower')); s.start(); const st: any = s.state, head = out.length + 1; out.push(0, 0); let n = 0, aim = 0, was = st.cur.off;
    while (!st.over && n < 20000) {
      const dt = step(q, R); let tap = 0; if ((was - aim) * (st.cur.off - aim) <= 0 && n > 3) { tap = 1; } was = st.cur.off; if (tap) { s.on('pointerDown', { x: 200, y: 400 }); aim = (R() - 0.5) * 0.08 * (q % 10); if (R() < 0.02) aim = 3.6; if (st.cur) was = st.cur.off; }
      f.advance(dt); s.update(dt); const c = st.cur ?? { off: 0, w: 0, d: 0 }, top = st.slabs[st.slabs.length - 1]; out.push(dt, tap, st.cur ? c.off : 0, c.w, c.d, top.x, top.z, st.score, st.combo, st.over ? 1 : 0); n++;
    }
    out[head] = n; sum += st.score;
  }
  console.log(`stack: ${sum} slabs in 40 runs`); save('stack.bin', out);
}
{ // ---- Helix Fall: every level, turned towards the next gap quickly, slowly, and at random
  const out: number[] = [60]; let won = 0;
  for (let q = 0; q < 60; q++) {
    const level = (q % HELIX_LEVELS) + 1, style = Math.floor(q / HELIX_LEVELS), R = rnd(q * 15485863 + 3), f = fakeGame({ level, progress: '{}' }); f.feed.mode = 'play' as never; for (const n of ['Ball', 'Sun light', 'Backdrop', 'Glow', 'Goal', 'Goal ring', 'Pole']) f.named.set(n, new FakeActor(n));
    const s = runScript(HELIX_SOURCE, 'Helix tower', f, new FakeActor('Tower'), { level: 0 }); s.start(); const st: any = s.state, head = out.length + 1; out.push(level, 0); let n = 0, drift = 0; s.on('pointerDown', { x: 0, y: 0 }); let px = 0;
    while (!st.over && n < 9000) {
      const dt = step(q, R); let turn = 0; if (style < 3 && st.next < st.floors.length) { let best: number | null = null; st.floors[st.next].forEach((k: string, i: number) => { if (k !== 'gap') return; const d = ((((i + 0.5) * 22.5 - st.ang) % 360) + 540) % 360 - 180; if (best === null || Math.abs(d) < Math.abs(best)) best = d; }); const most = [420, 150, 60][style]! * dt; if (best !== null) turn = Math.max(-most, Math.min(most, best)); } else { if (R() < dt) drift = (R() - 0.5) * 300; turn = drift * dt; }
      px -= turn / 0.55; s.on('pointerMove', { x: px, y: 0 }); f.advance(dt); s.update(dt); out.push(dt, turn, st.ang, st.y, st.vy, st.next, st.combo, st.fire ? 1 : 0, st.score, st.bounces, st.smashes, st.over ? (st.won ? 2 : 1) : 0); n++;
    }
    out[head] = n; won += st.won ? 1 : 0;
  }
  console.log(`helix: ${won} of 60 levels cleared`); save('helix.bin', out);
}
