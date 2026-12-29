/**
 * The words of Word Wheel and Five Letters. Reads the lists of the old games (packages/mminer/src/examples/word/words-data.ts) and the plain text files in unity-games/words:
 * more-3 to more-6.txt (further real words, only accepted, never asked for), never.txt (words that are nowhere accepted), and writes the C# files the games are built with.
 * To use another word list: put its words into the more-*.txt files (any order, any white space, other lengths are ignored) and run this again.
 */
import fs from 'node:fs';
import * as D from '../packages/mminer/src/examples/word/words-data.ts';
const here = new URL('./words/', import.meta.url), read = (f) => { const u = new URL(f, here); return fs.existsSync(u) ? fs.readFileSync(u, 'utf8').split(/\s+/).filter((w) => /^[a-z]+$/.test(w)) : []; };
export const never = new Set(read('never.txt'));
export const old = Object.fromEntries([3, 4, 5, 6].map((n) => [n, D[`WORDS_${n}`].split(' ').filter((w) => w && !never.has(w))]));
export const all = Object.fromEntries([3, 4, 5, 6].map((n) => [n, [...new Set([...old[n], ...read(`more-${n}.txt`).filter((w) => w.length === n && !never.has(w))])].sort()]));
export const answers = D.ANSWERS_5.split(' ').filter((w) => w && !never.has(w));
const count = (w) => { const m = {}; for (const c of w) m[c] = (m[c] ?? 0) + 1; return m; };
export const fits = (w, base) => { const a = count(w), b = count(base); return Object.keys(a).every((c) => a[c] <= (b[c] ?? 0)); };
export const from = (base, lists) => [6, 5, 4, 3].filter((n) => n <= base.length).flatMap((n) => lists[n].filter((w) => fits(w, base)));
