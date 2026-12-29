/**
 * Plays the OLD Pour Sort, Mahjong Match and Patience (the sources the first versions were made of) and writes every step down, so that a port of their rules can be played beside them with the same input.
 * npx vite-node unity-games/tools/port-group14.ts -- <folder to write pour.bin, mahjong.bin, patience.bin and mahjong-specs.json into>
 * Doubles. Each file: runs; per run a few numbers and its steps; per step dt and the key (Patience: the move), then what the game holds.
 */
import fs from 'node:fs';
import path from 'node:path';
import { MAHJONG_SOURCE, MJ_LEVELS, MJ_SPECS, buildMahjong } from '../../packages/mminer/src/examples/board/mahjongmatch';
import { DEALS, patienceCore } from '../../packages/mminer/src/examples/board/patience';
import { POUR_SORT_SOURCE, POUR_SPECS, makeLevel } from '../../packages/mminer/src/examples/puzzle/poursort';
import { FakeActor, fakeGame, runScript } from '../../packages/mminer/test/helpers/fake-game';

const dir = process.argv.slice(2).filter((a) => a !== '--')[0]; if (!dir) throw new Error('port-group14.ts -- <folder>'); fs.mkdirSync(dir, { recursive: true });
const rnd = (s: number) => () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
const save = (name: string, out: number[]) => { const f = path.join(dir, name); fs.writeFileSync(f, Buffer.from(new Float64Array(out).buffer)); console.log(f, (out.length * 8 / 1e6).toFixed(1), 'MB'); };
const step = (q: number, R: () => number) => (q % 3 === 0 ? 1 / 60 : q % 3 === 1 ? 1 / 30 : 0.004 + R() * 0.045);
const hash = (a: number[]) => a.reduce((s, v, i) => (s * 31 + v + 7 + i) % 1000003, 0);
const piles = (t: number[][]) => hash(t.flatMap((x) => [...x, 90]));

{ // ---- Pour Sort: first 200 deals by their numbers, then every level three times. Key: 0, 1 + a tube, 50 undo, 51 one more tube.
  const out: number[] = [200]; for (let q = 0; q < 200; q++) { const colors = 3 + (q % 10), empties = 1 + (q % 3), seed = 1 + q * 37; out.push(colors, empties, seed, piles(makeLevel('', colors, empties, seed).tubes)); }
  out.push(60); let done = 0; for (let q = 0; q < 60; q++) {
    const lv = q % 20, spec = POUR_SPECS[lv]!, R = rnd(q * 7919 + 5), f = fakeGame({ level: lv + 1, progress: '{}' }); f.feed.mode = 'play' as never; const actor = new FakeActor('Tubes'), s = runScript(POUR_SORT_SOURCE, 'Pour sort', f, actor, { level: 0 }); s.start(); const st: any = s.state, head = out.length + 3; out.push(spec.colors, spec.empties, spec.seed, 0); let n = 0, now = 0, next = 0.6;
    while (!st.over && n < 6000 && now < 150) {
      const dt = step(q, R); let key = 0; now += dt; if (now >= next) { next = now + 0.15 + R() * 0.7; const r = R(); if (r < 0.02) { key = 50; (actor as any).undo(); } else if (r < 0.022) { key = 51; (actor as any).addTube(); } else { const N = st.tubes.length; let i = Math.floor(R() * N); if (st.sel >= 0 && R() < 0.9) for (let k = 0; k < N; k++) if (st.core.pourAmount(st.tubes, st.sel, (i + k) % N)) { i = (i + k) % N; break; } key = 1 + i; st.core.tap(i); } }
      f.advance(dt); s.update(dt); out.push(dt, key, piles(st.tubes), st.sel, st.moves, st.undos, st.busy ? 1 : 0, st.history.length, st.over ? 1 : 0); n++;
    }
    out[head] = n; if (st.over) done++;
  }
  console.log(`pour: ${done} of 60 solved by luck`); save('pour.bin', out);
}
{ // ---- Mahjong Match: 240 boards by their numbers, then the feed's clock over every layout. Key: 0, 1 + a tile, 500 undo, 501 hint, 502 shuffle.
  fs.writeFileSync(path.join(dir, 'mahjong-specs.json'), JSON.stringify(MJ_SPECS)); const L = (b: any) => hash(b.tiles.flatMap((t: any) => [t.c, t.r, t.l, t.k, t.s])); const out: number[] = [240]; for (let q = 0; q < 240; q++) { const seed = q < 12 ? 7300 + q * 53 : 1 + q * 101; const b = buildMahjong(MJ_SPECS[q % 12]!, seed); out.push(q % 12, seed, L(b), b.tiles.length, b.par, hash(b.order.flat())); }
  out.push(48); let pts = 0; for (let q = 0; q < 48; q++) {
    const lv = q % 12, R = rnd(q * 104729 + 11), f = fakeGame({ level: lv + 1, progress: '{}', score: 0 }); f.feed.mode = 'play' as never; const actor = new FakeActor('Board'), s = runScript(MAHJONG_SOURCE.replace(/__never__/g, ''), 'Mahjong board', f, actor, { level: 0, seed: q + 1 }); s.start(); const st: any = s.state, head = out.length + 2; out.push(lv, q + 1, 0); let n = 0, now = 0, next = 0.6;
    while (!st.over && n < 9000) {
      const dt = step(q, R); let key = 0; now += dt; if (now >= next) { next = now + [0.4, 0.8, 1.6, 0.6][q % 4]! * (0.5 + R()); const r = R(); if (r < 0.02) { key = 500; (actor as any).undo(); } else if (r < 0.03) { key = 501; (actor as any).hint(); } else if (r < 0.035) { key = 502; (actor as any).shuffle(); } else { const here = st.core.present(); let t = here[Math.floor(R() * here.length)]; if (R() < 0.9) { const p = st.core.pairs(); if (p.length) { t = p[Math.floor(R() * p.length)][0]; if (st.sel) { const m = p.find((x: any) => x.includes(st.sel)); if (m) t = m[0] === st.sel ? m[1] : m[0]; } } } key = t ? 1 + t.i : 0; if (t) st.core.tapTile(t); } }
      f.advance(dt); s.update(dt); const here = st.core.present(); out.push(dt, key, Number(f.vars.get('score')), st.pairsDone, st.combo, here.length, hash(here.flatMap((t: any) => [t.i, t.c, t.r, t.l])), st.sel ? st.sel.i : -1, st.boost.hint, st.boost.shuffle, st.moves, st.over ? 1 : 0); n++;
    }
    out[head] = n; pts += Number(f.vars.get('score'));
  }
  console.log(`mahjong: ${(pts / 48).toFixed(0)} points, boards ${MJ_LEVELS.map((l) => l.tiles.length).join(' ')}`); save('mahjong.bin', out);
}
{ // ---- Patience: the winnable deals and 200 others, by the steady player with slips. Pile: 0 to 3 foundations, 4 to 10 columns, 11 waste. Move: -1 draw, or from * 10000 + idx * 100 + to.
  const C = patienceCore(), P = (p: string) => (p === 'w' ? 11 : p[0] === 'f' ? Number(p[1]) : 4 + Number(p[1])), N = ['f0', 'f1', 'f2', 'f3', 't0', 't1', 't2', 't3', 't4', 't5', 't6', 'w'], out: number[] = [], seeds: Array<[number, number]> = [...DEALS[1].map((s) => [s, 1] as [number, number]), ...DEALS[3].map((s) => [s, 3] as [number, number]), ...Array.from({ length: 200 }, (_, i) => [1 + i * 7919, i % 2 ? 3 : 1] as [number, number])]; out.push(seeds.length); let won = 0;
  seeds.forEach(([seed, draw], q) => {
    const s = C.pDeal(seed, draw), R = rnd(q * 31 + 7), head = out.length + 2; out.push(seed, draw, 0); let n = 0;
    while (n < 500 && !C.pWon(s)) {
      const bot = C.pBot(s), slip = q >= 120 ? 0.15 : 0; let mv: number; if (R() < slip) { const from = N[Math.floor(R() * 12)]!, pile = C.pPile(s, from), idx = Math.floor(R() * Math.max(1, pile.length)), to = C.pTapTarget(s, from, idx) ?? N[Math.floor(R() * 11)]!; mv = P(from) * 10000 + idx * 100 + P(to); C.pMove(s, from, idx, to); } else if (!bot) break; else if (bot === 'draw') { mv = -1; C.pDraw(s); } else { mv = P(bot.from) * 10000 + bot.idx * 100 + P(bot.to); C.pMove(s, bot.from, bot.idx, bot.to); }
      const m = C.pMoves(s); out.push(mv, piles([s.stock, s.waste, ...s.found, ...s.tab]), hash(s.up.map(Number)), s.score, s.moves, s.recycles, m.length ? P(m[0]!.from) * 10000 + m[0]!.idx * 100 + P(m[0]!.to) + m.length * 1e6 : 0, C.pStuck(s) ? 1 : 0, C.pCanFinish(s) ? 1 : 0); n++;
    }
    out[head] = n; if (C.pWon(s)) won++;
  });
  console.log(`patience: ${won} of ${seeds.length} won`); save('patience.bin', out); fs.writeFileSync(path.join(dir, 'patience-deals.json'), JSON.stringify(DEALS));
}
