/**
 * Plays the OLD Tile Trio, Clean & Shine and Block Drop (the sources the first versions were made of) and writes every step down, so that a port of their rules can be played beside them with the same input.
 * npx vite-node unity-games/tools/port-group16.ts -- <folder to write trio.bin, clean.bin, block.bin and old16.json into>
 * Doubles. Each file: runs; per run a few numbers (level, seed) and its steps; per step dt, the key and where, then what the game holds.
 */
import fs from 'node:fs';
import path from 'node:path';
import { LAYOUT, TILE_TRIO_SOURCE, TRIO_LEVELS, TRIO_SPECS } from '../../packages/mminer/src/examples/merge/tiletrio';
import { BLOCK_DROP_SOURCE, PIECES, TRAY_X, TRAY_Y } from '../../packages/mminer/src/examples/puzzle/blockdrop';
import { CLEAN_LAYOUT, CLEAN_LEVELS, CLEAN_PLAY_SOURCE, DIRT, TOOLS } from '../../packages/mminer/src/examples/sim/cleanshine';
import { FakeActor, fakeGame, runScript } from '../../packages/mminer/test/helpers/fake-game';

const dir = process.argv.slice(2).filter((a) => a !== '--')[0]; if (!dir) throw new Error('port-group16.ts -- <folder>'); fs.mkdirSync(dir, { recursive: true });
const rnd = (s: number) => () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
const save = (name: string, out: number[]) => { const f = path.join(dir, name); fs.writeFileSync(f, Buffer.from(new Float64Array(out).buffer)); console.log(f, (out.length * 8 / 1e6).toFixed(1), 'MB'); };
const step = (q: number, R: () => number) => (q % 3 === 0 ? 1 / 60 : q % 3 === 1 ? 1 / 30 : 0.004 + R() * 0.045);
const hash = (a: number[]) => a.reduce((s, v, i) => s + (v + 1) * (i + 1) * (i + 3), 0);

fs.writeFileSync(path.join(dir, 'old16.json'), JSON.stringify({ trio: TRIO_SPECS, clean: CLEAN_LEVELS, dirt: DIRT, tools: TOOLS, pieces: PIECES }));

{ // ---- Tile Trio, 200 runs over the ten levels. Key: 0; 1 + a tile; 200 + a waiting one; 300 undo, 301 shuffle, 302 back three.
  const out: number[] = [200]; let sum = 0, won = 0; for (let q = 0; q < 200; q++) {
    const R = rnd(q * 7919 + 5), level = 1 + (q % 10), f = fakeGame({ level, progress: '{}' }); f.feed.mode = 'play' as never; const me = new FakeActor('Pile') as FakeActor & Record<string, () => void>, s = runScript(TILE_TRIO_SOURCE, 'Tile pile', f, me, { level: 0, seed: q + 1 }); s.start(); const st: any = s.state, head = out.length + 3; out.push(level, q + 1, hash(TRIO_LEVELS[level - 1]!.tiles.flatMap((t) => [t.c, t.r, t.l, t.s])), 0);
    const skill = [0, 0.5, 0.9, 1][q % 4]!; let n = 0, now = 0, next = 0.3; while (!st.over && n < 9000) {
      const dt = step(q, R); let key = 0; now += dt; f.advance(dt); s.update(dt);
      if (now >= next) {
        next = now + 0.15 + R() * 1.6; const r = R(), free = st.board.filter((t: any) => st.core.isFree(t));
        if (st.tray.length > 4 && r < 0.35) key = 300 + Math.floor(R() * 3); else if (st.hold.length && r < 0.5) key = 200 + Math.floor(R() * st.hold.length); else if (!free.length || R() < 0.05) key = st.board.length ? 1 + st.board[Math.floor(R() * st.board.length)].i : 0;
        else { const v = (t: any) => st.tray.filter((u: any) => u.s === t.s).length * 10 + Math.min(3, free.filter((u: any) => u.s === t.s).length) * 2 + R(); key = 1 + (R() < skill ? free.map((t: any) => [v(t), t] as const).sort((a: any, b: any) => b[0] - a[0])[0]![1] : free[Math.floor(R() * free.length)]).i; }
        if (key >= 300) [me.undo!, me.shuffle!, me.backThree!][key - 300]!(); else if (key >= 200) st.core.tapHold(key - 200); else if (key) st.core.tapTile(st.board.find((t: any) => t.i === key - 1));
      }
      out.push(dt, key, Number(f.vars.get('tilesCleared')), hash(st.board.flatMap((t: any) => [t.i, t.c, t.r, t.l])), hash(st.tray.map((t: any) => t.i)), hash(st.hold.map((t: any) => t.i)), st.combo, st.boost.undo * 100 + st.boost.shuffle * 10 + st.boost.back, st.over ? 1 : 0); n++;
    }
    out[head] = n; sum += Number(f.vars.get('tilesCleared')); if (f.vars.get('won')) won++;
  }
  console.log(`trio: ${(sum / 200).toFixed(1)} tiles, ${won} of 200 won, waiting row at ${LAYOUT.holdY}`); save('trio.bin', out);
}
{ // ---- Clean & Shine, every job four times. Key: 0, 1 down, 2 move, 3 up; then x and y.
  const out: number[] = [48]; let sum = 0, won = 0; for (let q = 0; q < 48; q++) {
    const R = rnd(q * 104729 + 11), level = 1 + (q % 12), f = fakeGame({ level, medals: '', saveTick: 0, coins: 0, bestTimes: '{}', stars: 0, won: false, canNext: false }); f.feed.mode = 'play' as never; const dirt = new FakeActor('Dirt', [0, 0, 1]); f.named.set('Dirt', dirt); for (let i = 1; i <= 4; i++) { f.named.set(`Tool tile ${i}`, new FakeActor(`Tool tile ${i}`)); f.named.set(`Tool tile ${i} lock`, new FakeActor('lock')); } for (const t of TOOLS) f.named.set(`Tool ${t.id}`, new FakeActor(t.id));
    const s = runScript(CLEAN_PLAY_SOURCE, 'Cleaning', f, new FakeActor('Washer'), { demo: false }); s.start(); const st: any = s.state, L = CLEAN_LEVELS[level - 1]!, head = out.length + 1; out.push(level, 0); let n = 0, now = 0, down = false, t = 0, lift = 0.3; const speed = [0.9, 4, 8, 14][Math.floor(q / 12)]!;
    while (!st.over && n < 9000) {
      const dt = step(q, R); let key = 0, x = 0, y = 0; now += dt; f.advance(dt); s.update(dt);
      const need = TOOLS.findIndex((o) => (o.for as string[]).includes(L.stages[st.stage] ?? ''));
      if (st.over) { /* time is up */ } else if (now < lift) { if (down) { key = 3; down = false; } }
      else if (!down && (st.tool !== TOOLS[need]!.id ? R() < 0.8 : R() < 0.03)) { const i = R() < 0.75 ? need : Math.floor(R() * 4); key = 1; x = CLEAN_LAYOUT.bar.xs[i]! + R() - 0.5; y = CLEAN_LAYOUT.bar.y + R() - 0.5; lift = now + 0.1; down = true; }
      else { t += dt * speed; const rows = Math.max(2, Math.round(L.h / 0.8)), k = (t / L.w) % (2 * rows), row = Math.floor(k), u = k - row; key = down ? 2 : 1; down = true; x = (row % 2 ? 0.5 - u : u - 0.5) * L.w * 1.05 + (R() - 0.5) * 0.3; y = CLEAN_LAYOUT.obj[1] - L.h / 2 + ((row % rows) + 0.5) * (L.h / rows) + (R() - 0.5) * 0.3; if (R() < 0.004) lift = now + 0.2 + R(); }
      if (key === 3) s.on('pointerUp', { x: 0, y: 0 }); else if (key) s.on(key === 1 ? 'pointerDown' : 'pointerMove', { x: 0, y: 0, world: [x, y, 0] });
      out.push(dt, key, x, y, Number(f.vars.get('coins')), st.pct, st.stage, Number(f.vars.get('timeLeft')), TOOLS.findIndex((o) => o.id === st.tool), L.stages[st.stage] ? dirt.maskLeft(`stage${st.stage + 1}`) : 0, st.over ? 1 : 0); n++;
    }
    out[head] = n; sum += Number(f.vars.get('coins')); if (f.vars.get('won')) won++;
  }
  console.log(`clean: ${(sum / 48).toFixed(1)} coins, ${won} of 48 done`); save('clean.bin', out);
}
{ // ---- Block Drop, 120 runs. Key: 0, 1 down, 2 move, 3 up, 4 taken away; then x and y.
  const out: number[] = [120]; let sum = 0; for (let q = 0; q < 120; q++) {
    const R = rnd(q * 15485863 + 3), f = fakeGame({ bestScore: 0 }); f.feed.mode = 'play' as never; const s = runScript(BLOCK_DROP_SOURCE, 'Block drop', f, new FakeActor('Board'), { seed: q + 1 }); s.start(); const st: any = s.state, C = st.core, head = out.length + 1; out.push(q + 1, 0); let n = 0, todo: Array<[number, number, number]> = [], after = 0; const skill = [0, 0.7, 1][q % 3]!;
    while (after < 90 && n < 20000) {
      const dt = step(q, R); let key = 0, x = 0, y = 0; f.advance(dt); s.update(dt);
      const left = st.tray.filter((p: any) => p && !p.dim); if (!todo.length && !st.over && left.length && R() < 0.4) {
        let best: any = null; for (const p of left) for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (C.fits(st.grid, p.cells, c, r)) { const l = C.linesWith(st.grid, p.cells, c, r); let touch = 0; for (const [a, b] of p.cells) for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const cc = c + a + i!, rr = r + b + j!; if (cc < 0 || rr < 0 || cc > 7 || rr > 7 || st.grid[rr][cc]) touch++; } const v = R() < skill ? (l.rows.length + l.cols.length) * 100 + touch - p.cells.length * 0.5 : R() * 20; if (!best || v > best.v) best = { p, c, r, v }; }
        if (best) { const a: [number, number] = [TRAY_X[best.p.slot]! + R() - 0.5, TRAY_Y + R() - 0.5], w = C.fingerFor(best.p, best.c, best.r), to: [number, number] = [w[0] + (R() - 0.5) * 0.5, w[1] + (R() - 0.5) * 0.5], r = R();
          if (r < 0.6) todo = [[1, ...a], [2, (a[0] + to[0]) / 2, (a[1] + to[1]) / 2], [2, ...to], [3, ...to]]; else if (r < 0.9) todo = [[1, ...a], [3, ...a], [1, to[0], to[1] + 1.9], [3, to[0], to[1] + 1.9]]; else if (r < 0.95) todo = [[1, ...a], [2, ...to], [4, 0, 0]]; else todo = [[1, ...a], [3, R() * 6 - 3, R() * 8 - 4]]; }
      }
      if (todo.length) { [key, x, y] = todo.shift()!; const p = { x: 0, y: 0, world: [x, y, 0], cancelled: key === 4 }; s.on(key === 1 ? 'pointerDown' : key === 2 ? 'pointerMove' : 'pointerUp', p); }
      if (st.over) after++; out.push(dt, key, x, y, Number(f.vars.get('score')), st.streak, st.dry, st.lines, hash(st.grid.flatMap((r: any[]) => r.map((c) => (c ? 1 : 0)))), hash(st.tray.flatMap((p: any) => (p ? [p.slot, ...p.cells.flat(), p.dim ? 1 : 0] : [9]))), st.drag ? st.drag.slot : -1, st.over ? 1 : 0); n++;
    }
    out[head] = n; sum += st.score;
  }
  console.log(`block: ${(sum / 120).toFixed(0)} points`); save('block.bin', out);
}
