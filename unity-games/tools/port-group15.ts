/**
 * Plays the OLD Word Wheel, Five Letters and Number Place (the sources the first versions were made of) and writes every step down, so that a port of their rules can be played beside them with the same input.
 * npx vite-node unity-games/tools/port-group15.ts -- <folder to write wheel.bin, five.bin, number.bin and words15.txt into>
 * Doubles. Each file: runs; per run a few numbers (seed, level) and its steps; per step dt, the key, then what the game holds.
 */
import fs from 'node:fs';
import path from 'node:path';
import { FIVE_LETTERS_SOURCE } from '../../packages/mminer/src/examples/word/fiveletters';
import { NUMBER_PLACE_SOURCE } from '../../packages/mminer/src/examples/word/numberplace';
import { WHEEL_LAYOUT, WHEEL_LEVELS, WORD_WHEEL_SOURCE } from '../../packages/mminer/src/examples/word/wordwheel';
import { ANSWERS, WORDS_BY_LENGTH } from '../../packages/mminer/src/examples/word/words';
import { FakeActor, fakeGame, runScript } from '../../packages/mminer/test/helpers/fake-game';

const dir = process.argv.slice(2).filter((a) => a !== '--')[0]; if (!dir) throw new Error('port-group15.ts -- <folder>'); fs.mkdirSync(dir, { recursive: true });
const rnd = (s: number) => () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
const save = (name: string, out: number[]) => { const f = path.join(dir, name); fs.writeFileSync(f, Buffer.from(new Float64Array(out).buffer)); console.log(f, (out.length * 8 / 1e6).toFixed(1), 'MB'); };
const step = (q: number, R: () => number) => (q % 3 === 0 ? 1 / 60 : q % 3 === 1 ? 1 / 30 : 0.004 + R() * 0.045);
const hash = (a: number[]) => a.reduce((s, v, i) => s + (v + 1) * (i + 1) * (i + 3), 0);
const text = (w: string) => hash([...w].map((c) => c.charCodeAt(0)));

fs.writeFileSync(path.join(dir, 'words15.txt'), [WORDS_BY_LENGTH[5]!.join(' '), ANSWERS.join(' '), ...WHEEL_LEVELS.map((L) => [L.base, L.words.map((p) => `${p.w},${p.r},${p.c},${p.d}`).join(' '), L.bonus.join(' ')].join('|'))].join('\n'));

{ // ---- Word Wheel, every level three times. Key: 0; 1 to 9 a finger lands on letter 0 to 8, 10 beside them; 11 to 20 the same for a move; 21 up; 22 taken away; 23 shuffle; 24 hint.
  const out: number[] = [72]; let points = 0; for (let q = 0; q < 72; q++) {
    const R = rnd(q * 7919 + 5), level = 1 + (q % 24), f = fakeGame({ level, progress: '{}', coins: 100 }); f.feed.mode = 'play' as never; const me = new FakeActor('Wheel') as FakeActor & Record<string, () => void>, s = runScript(WORD_WHEEL_SOURCE, 'Word wheel', f, me, { level: 0, seed: q + 1 }); s.start(); const st: any = s.state, head = out.length + 2; out.push(level, q + 1, 0);
    const L = WHEEL_LEVELS[level - 1]!, all = [...L.words.map((w) => w.w), ...L.bonus], at = (i: number) => (i < 0 ? [0, WHEEL_LAYOUT.wheelY, 0] : st.core.letterPos(i)); let n = 0, todo: number[] = [];
    while (!st.over && n < 6000) {
      const dt = step(q, R); let key = 0; f.advance(dt); s.update(dt);
      if (!todo.length && R() < 0.5) {
        const letters: string[] = st.core.letters(), used = new Set<number>(); let way: number[]; if (R() < 0.75) way = [...all[Math.floor(R() * all.length)]!].map((ch) => { const i = letters.findIndex((l, k) => l === ch && !used.has(k)); used.add(i); return i; }); else way = Array.from({ length: 1 + Math.floor(R() * letters.length) }, () => Math.floor(R() * (letters.length + 1)) - 1);
        const on = (i: number) => (i < 0 ? 10 : i + 1); if (R() < 0.03) todo = [23]; else if (R() < 0.03) todo = [24]; else if (R() < 0.25) todo = [...way, -1].flatMap((i) => [on(i), 21]); else { todo = [on(way[0]!), ...way.slice(1).flatMap((i) => (R() < 0.3 ? [20, on(i) + 10] : [on(i) + 10])), R() < 0.04 ? 22 : 21]; }
      }
      if (todo.length) { key = todo.shift()!; if (key <= 10) s.on('pointerDown', { x: 0, y: 0, world: at(key === 10 ? -1 : key - 1) }); else if (key <= 20) s.on('pointerMove', { x: 0, y: 0, world: at(key === 20 ? -1 : key - 11) }); else if (key === 21) s.on('pointerUp', { x: 0, y: 0 }); else if (key === 22) s.on('pointerUp', { x: 0, y: 0, cancelled: true }); else if (key === 23) me.shuffle!(); else me.hint!(); }
      const cells = Object.values(st.cells) as Array<{ shown: boolean }>; out.push(dt, key, Number(f.vars.get('wordsFound')), Number(f.vars.get('coins')), hash(st.path), hash(cells.map((c) => (c.shown ? 1 : 0))), hash(st.letters.map((l: { slot: number }) => l.slot)), st.tapPath ? 1 : 0, st.hints, st.over ? 1 : 0); n++;
    }
    out[head] = n; points += Number(f.vars.get('wordsFound'));
  }
  console.log(`wheel: ${(points / 72).toFixed(1)} words a level`); save('wheel.bin', out);
}
{ // ---- Five Letters, 120 words. Key: 0, 1 to 26 a letter, 27 enter, 28 back.
  const out: number[] = [120]; let won = 0; for (let q = 0; q < 120; q++) {
    const R = rnd(q * 104729 + 11), f = fakeGame({ mode: 'practice' }); f.feed.mode = 'play' as never; const s = runScript(FIVE_LETTERS_SOURCE, 'Five letters', f, new FakeActor('Board'), { day: 0, seed: q + 1 }); s.start(); const st: any = s.state, head = out.length + 1; out.push(q + 1, 0); let n = 0, todo = '', after = 0;
    while (after < 200 && n < 20000) {
      const dt = step(q, R); let key = 0; f.advance(dt); s.update(dt);
      if (!todo && R() < 0.1) { const w = R() < 0.12 ? st.answer : R() < 0.1 ? 'qzxjk' : R() < 0.1 ? 'cat' : (R() < 0.5 ? ANSWERS : WORDS_BY_LENGTH[5]!)[Math.floor(R() * 600)]!; todo = (R() < 0.15 ? 'ab<<' : '') + w + (R() < 0.1 ? 'x' : '') + '>' + (R() < 0.1 ? '' : '<<<<<'); }
      if (todo) { const c = todo[0]!; todo = todo.slice(1); key = c === '>' ? 27 : c === '<' ? 28 : c.charCodeAt(0) - 96; st.core.type(key === 27 ? 'enter' : key === 28 ? 'back' : c); }
      if (st.over) after++; out.push(dt, key, Number(f.vars.get('score')), st.row, text(st.current), hash([...'abcdefghijklmnopqrstuvwxyz'].map((k) => st.keyState[k] ?? 5)), st.busy ? 1 : 0, st.shakes, st.over ? 1 : 0); n++;
    }
    out[head] = n; if (Number(f.vars.get('score'))) won++;
  }
  console.log(`five: ${won} of 120 found`); save('five.bin', out);
}
{ // ---- Number Place, 60 puzzles: 40 of the feed, 20 of the three kinds. Key: 0; 1 to 81 a cell; 101 to 109 a number; 111 to 114 undo, erase, notes, hint.
  const D = ['easy', 'medium', 'hard'], out: number[] = [60]; let done = 0; for (let q = 0; q < 60; q++) {
    const R = rnd(q * 15485863 + 3), feed = q < 40, f = fakeGame({ difficulty: D[q % 3]!, best: '{}' }); if (feed) f.feed.mode = 'play' as never; const s = runScript(NUMBER_PLACE_SOURCE, 'Number place', f, new FakeActor('Grid'), { seed: q + 1 }); s.start(); const st: any = s.state, head = out.length + 2; out.push(q + 1, feed ? 3 : q % 3, 0, hash(st.puzzle), hash(st.solution)); let n = 0, good = [1, 0.985, 0.93][q % 3]!;
    while (!st.over && n < 6000) {
      const dt = step(q, R); let key = 0; f.advance(dt); s.update(dt);
      if (R() < 0.4) { const open = st.val.map((v: number, i: number) => (v ? -1 : i)).filter((i: number) => i >= 0); if (R() < 0.12) key = 111 + Math.floor(R() * 4); else if (st.sel < 0 || st.val[st.sel] || R() < 0.1) key = 1 + (R() < 0.9 && open.length ? open[Math.floor(R() * open.length)]! : Math.floor(R() * 81)); else key = 100 + (st.notesMode || R() > good ? 1 + Math.floor(R() * 9) : st.solution[st.sel]); }
      if (key > 110) st.core.tool(['undo', 'erase', 'notes', 'hint'][key - 111]); else if (key > 100) st.core.place(key - 100); else if (key) st.core.select(key - 1);
      out.push(dt, key, feed ? Number(f.vars.get('placed')) : 0, st.mistakes, st.hints, hash(st.val), hash(st.notes.map((o: object) => Object.keys(o).reduce((a, k) => a + (1 << Number(k)), 0))), st.notesMode ? 1 : 0, st.undo.length, st.over ? 1 : 0); n++;
    }
    out[head] = n; if (st.val.every((v: number, i: number) => v === st.solution[i])) done++;
  }
  console.log(`number: ${done} of 60 solved`); save('number.bin', out);
}
