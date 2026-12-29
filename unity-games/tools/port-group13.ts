/**
 * Plays the OLD Brain Bits (all five small games), Quiz Duel and Double Up (the sources the first versions were made of) and writes every step down, so that a port of their rules can be played beside them with the same input.
 * npx vite-node unity-games/tools/port-group13.ts -- <folder to write brain.bin, quiz.bin, double.bin and quiz-bank.json into>
 * Doubles. Each file: runs; per run a few numbers (seed, kind or rival) and its steps; per step dt, the key, then what the game holds.
 */
import fs from 'node:fs';
import path from 'node:path';
import { COLOUR_CLASH_SOURCE, MEMORY_GRID_SOURCE, PATTERN_RECALL_SOURCE, QUICK_SUMS_SOURCE, SPEED_SORT_SOURCE } from '../../packages/mminer/src/examples/word/brainbits';
import { QUIZ_BANK } from '../../packages/mminer/src/examples/word/quiz-bank';
import { QUIZ_DUEL_SOURCE } from '../../packages/mminer/src/examples/word/quizduel';
import { DOUBLE_UP_SOURCE } from '../../packages/mminer/src/examples/puzzle/doubleup';
import { FakeActor, fakeGame, runScript } from '../../packages/mminer/test/helpers/fake-game';

const dir = process.argv.slice(2).filter((a) => a !== '--')[0]; if (!dir) throw new Error('port-group13.ts -- <folder>'); fs.mkdirSync(dir, { recursive: true });
const rnd = (s: number) => () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
const save = (name: string, out: number[]) => { const f = path.join(dir, name); fs.writeFileSync(f, Buffer.from(new Float64Array(out).buffer)); console.log(f, (out.length * 8 / 1e6).toFixed(1), 'MB'); };
const step = (q: number, R: () => number) => (q % 3 === 0 ? 1 / 60 : q % 3 === 1 ? 1 / 30 : 0.004 + R() * 0.045);
const hash = (a: number[]) => a.reduce((s, v, i) => s + (v + 1) * (i + 1) * (i + 3), 0);

{ // ---- Brain Bits: 24 runs of each of the five. Key: 0, or 1 + the button (no / yes; answer 1 to 4; tile; left / right; pad).
  const PH: Record<string, number> = { wait: 0, show: 1, recall: 2, done: 3, watch: 4, play: 5 };
  const KINDS: Array<[string, string, (st: any, right: boolean, R: () => number) => number, (st: any) => number[]]> = [
    [COLOUR_CLASH_SOURCE, 'Colour clash', (st, ok) => (st.match === ok ? 2 : 1), (st) => [st.score, st.streak, st.mult, st.match ? 1 : 0, st.right, st.wrong]],
    [QUICK_SUMS_SOURCE, 'Quick sums', (st, ok, R) => 1 + (ok ? st.core.right() : Math.floor(R() * 4)), (st) => [st.score, st.level, st.p.ans, hash(st.p.choices), st.right, st.wrong]],
    [MEMORY_GRID_SOURCE, 'Memory grid', (st, ok, R) => (st.phase !== 'recall' ? 1 : 1 + (ok ? st.lit.find((k: number) => !st.found[k]) : Math.floor(R() * st.g * st.g))), (st) => [st.score, st.n, st.round, st.misses, PH[st.phase]!, st.lit ? hash(st.lit) : 0]],
    [SPEED_SORT_SOURCE, 'Speed sort', (st, ok) => (st.core.goesLeft() === ok ? 1 : 2), (st) => [st.score, st.streak, st.mult, st.count, st.core.goesLeft() ? 1 : 0, st.rule.kind === 'shape' ? 0 : 1]],
    [PATTERN_RECALL_SOURCE, 'Pattern recall', (st, ok, R) => 1 + (ok && st.phase === 'play' ? st.seq[st.at] : Math.floor(R() * 4)), (st) => [st.score, st.seq.length, hash(st.seq), st.at ?? 0, st.strikes, PH[st.phase]!]],
  ];
  const out: number[] = [KINDS.length * 24]; KINDS.forEach(([src, name, wish, holds], k) => { let pts = 0, secs = 0; for (let q = 0; q < 24; q++) {
    const R = rnd(q * 7919 + k * 31 + 5), f = fakeGame({ brain: '{}' }); f.feed.mode = 'play' as never; const s = runScript(src, name, f, new FakeActor('Coach'), { seed: q + 1, day: 1 }); s.start(); const st: any = s.state, head = out.length + 2; out.push(k, q + 1, 0); let n = 0, now = 0, next = 0.5;
    while (!st.over && n < 20000) {
      const dt = step(q, R); let key = 0; now += dt;
      if (now >= next) { next = now + [0.5, 0.9, 1.6][q % 3]! * (0.5 + R()); key = wish(st, R() < [0.97, 0.85, 0.7, 0.4][q % 4]!, R); if (name === 'Colour clash') st.core.answer(key === 2); else if (name === 'Quick sums') st.core.pick(key - 1); else if (name === 'Memory grid') st.core.tap(key - 1); else if (name === 'Speed sort') st.core.sort(key === 1); else st.core.press(key - 1); }
      f.advance(dt); s.update(dt); out.push(dt, key, ...holds(st), st.over ? 1 : 0); n++;
    }
    out[head] = n; pts += st.score; secs += now;
  } console.log(`${name}: ${(pts / 24).toFixed(0)} points, ${(secs / 24).toFixed(0)} s`); }); save('brain.bin', out);
}
{ // ---- Quiz Duel: every rival twelve times. Key: 0, or 1 + the button.
  fs.writeFileSync(path.join(dir, 'quiz-bank.json'), JSON.stringify(QUIZ_BANK.map((c) => ({ id: c.id, name: c.name, color: c.color, questions: c.questions })))); const PH: Record<string, number> = { intro: 0, pick: 1, wait: 2, question: 3, reveal: 4, end: 5 };
  const out: number[] = [96]; let won = 0, secs = 0; for (let q = 0; q < 96; q++) {
    const R = rnd(q * 104729 + 11), rival = 1 + (q % 8), f = fakeGame({ level: rival, progress: '{}' }); f.feed.mode = 'play' as never; const s = runScript(QUIZ_DUEL_SOURCE, 'Quiz duel', f, new FakeActor('Duel'), { level: 0, seed: q + 1 }); s.start(); const st: any = s.state, head = out.length + 2; out.push(rival, q + 1, 0); let n = 0, now = 0, next = 0.5;
    while (!st.over && n < 20000) {
      const dt = step(q, R); let key = 0; now += dt; if (now >= next) { next = now + [1, 3, 6][q % 3]! * (0.4 + 1.2 * R()); key = 1 + Math.floor(R() * 4); if (st.phase === 'question' && R() < 0.8) key = 1 + st.q.rightIndex; if (st.phase === 'pick') { if (!st.botPicks) st.core.pick(key - 1); } else st.core.answer(key - 1); }
      f.advance(dt); s.update(dt); out.push(dt, key, PH[st.phase]!, st.round, st.qNo, st.you, st.bot, st.right, st.botRight, st.q ? st.q.text.length * 10 + st.q.rightIndex : -1, st.q ? st.botPick * 10 + st.botTime : -1, st.over ? 1 : 0); n++;
    }
    out[head] = n; secs += now; if (st.you > st.bot) won++;
  }
  console.log(`quiz: ${won} of 96 won, ${(secs / 96).toFixed(0)} s a match`); save('quiz.bin', out);
}
{ // ---- Double Up, the two minutes of the feed: into a corner, by luck, very fast. Key: 0, or left, right, up, down.
  const D = ['left', 'right', 'up', 'down'], out: number[] = [40]; let pts = 0, moves = 0; for (let q = 0; q < 40; q++) {
    const R = rnd(q * 15485863 + 3), f = fakeGame({}); f.feed.mode = 'play' as never; const s = runScript(DOUBLE_UP_SOURCE, 'Double up', f, new FakeActor('Board'), { seed: q + 1 }); s.start(); const st: any = s.state, head = out.length + 1; out.push(q + 1, 0); let n = 0, now = 0, next = 0.4;
    while (!st.over && n < 20000) {
      const dt = step(q, R); let key = 0; now += dt; if (now >= next) { next = now + [0.3, 0.6, 0.05][q % 3]! * (0.6 + 0.8 * R()); key = 1 + Math.floor(R() * 4); if (q % 2) { for (const d of [3, 0, 1, 2]) if (st.core.slide(st.grid, D[d]).moved) { key = d + 1; break; } } st.core.move(D[key - 1]); }
      f.advance(dt); s.update(dt); out.push(dt, key, st.score, st.moves, st.streak, hash(st.grid), st.maxSeen, st.queued ? D.indexOf(st.queued) + 1 : 0, st.clock, st.over ? 1 : 0); n++;
    }
    out[head] = n; pts += st.score; moves += st.moves;
  }
  console.log(`double: ${(pts / 40).toFixed(0)} points, ${(moves / 40).toFixed(0)} moves`); save('double.bin', out);
}
