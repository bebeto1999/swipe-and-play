// From takes to loops: node scripts/songs/cut.mjs [--no-voice] [id ...]        (no id: every song that has a take)
//   --no-voice   a loop is also kept clear of the places where the voice model hears somebody: for a song that measure.mjs refused for a voice
//                (a minute or two more for each take)
// VERBOSE=1 prints the best places of each take (for measure.mjs: what Edge measured).
//
// An old take is the `take` of its line in orders.json (or several), new ones lie where make.mjs puts them (<id>_<seed>.wav); of several the best is used. The
// finished file and its numbers go to C:/Dev/Ace Step/output/maker-songs/cut; measure.mjs tests them there and hosts what passes. Measured, not heard.
//
// The loop finder is that of unity-games/sounds/tracks.mjs (the games' own music), with the beats from a beat model instead of a guess:
//   a loop    an even number of bars whose end sounds like its beginning, best a multiple of four and 28 s or more; then turned round so that the file
//             begins on beat 1 of a bar and the joint lies inside;
//   a song    with a voice: begins at the bar in which the first chorus begins, best goes on to the second chorus (the recording itself makes that
//             change), and is joined where nobody sings.
// The file: a short sharp mark in silence, by which a player finds the loop whatever its decoder does (packages/mminer/src/runtime/loop.ts), then a
// little of the song's own sound before the loop and after it; one channel, 64 kbit/s, -16 LUFS, the bass lowered where a phone would play too little else.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findMark } from '../../packages/mminer/src/runtime/loop.ts';
import { TAKES, FPS, RISES, beatsOf, evenness, filtered, levels, loudness, middle, partsOf, rises, samples, saveMp3, wordsOf } from './ears.mjs';

const SR = 44100;
const SHORTEST = 18, LONG = 28, LONGEST = 36.4, LONGEST_SUNG = 58; // seconds; 36.4 is what 300 KB hold, 58 s 480 KB
const MARK = 0.15, FROM = 0.5, AROUND = 0.2; // seconds in the file: the mark, beat 1, the song's own sound on both sides
const CUT = path.join(TAKES, 'cut');

/** The model's beats as one even count: a beat too many left out, a missing one put in, and which of them begin a bar. */
function count({ beats: t, downbeats }) {
  const step = middle(t.slice(1).map((v, i) => v - t[i]));
  // from the longest stretch of even beats outwards
  let best = [0, 0];
  for (let i = 1, from = 0; i <= t.length; i++) if (i === t.length || Math.abs(t[i] - t[i - 1] - step) > 0.05) { if (i - from > best[1] - best[0]) best = [from, i]; from = i; }
  const even = t.slice(...best), beat = (even.at(-1) - even[0]) / (even.length - 1);
  const walk = (from, way) => {
    const out = [];
    for (let p = from; ;) {
      const want = p + way * beat;
      if (want < t[0] - 0.2 || want > t.at(-1) + 0.2) return out;
      p = t.reduce((a, v) => (Math.abs(v - want) < Math.min(0.07, Math.abs(a - want)) ? v : a), want);
      out.push(p);
    }
  };
  const all = [...walk(even[0], -1).reverse(), ...even, ...walk(even.at(-1), 1)];
  const votes = [0, 0, 0, 0];
  for (const d of downbeats) { const i = all.findIndex((v) => Math.abs(v - d) < 0.05); if (i >= 0) votes[i % 4]++; }
  return { all, first: votes.indexOf(Math.max(...votes)), sure: Math.max(...votes) / Math.max(1, downbeats.length) };
}

/** The line through the beats, and how far they wander from it (smoothed: the model answers in steps of 20 ms). */
function line(t) {
  const n = t.length, mx = (n - 1) / 2, my = t.reduce((a, b) => a + b) / n;
  let a = 0, c = 0;
  t.forEach((v, i) => { a += (i - mx) * (v - my); c += (i - mx) ** 2; });
  const beat = a / c, off = t.map((v, i) => v - (my + beat * (i - mx)));
  const smooth = off.map((_, i) => middle(off.slice(Math.max(0, i - 4), i + 5))).map((_, i, m) => { const w = m.slice(Math.max(0, i - 2), i + 3); return w.reduce((p, q) => p + q) / w.length; });
  return { beat, start: my - beat * mx, smooth, wander: Math.max(...smooth.map(Math.abs)) };
}

/** A take whose tempo wavers, set on an exact grid (as audio-models/fit.cjs does for the rhythm games); `was` tells where in the take a moment lay. */
function straighten(x, { beat, start, smooth }) {
  const src = smooth.map((s, i) => start + beat * i + s), n = src.length, y = new Float32Array(x.length);
  const at = (t) => { const k = (t - start) / beat; if (k <= 0) return src[0] + k * beat; if (k >= n - 1) return src[n - 1] + (k - n + 1) * beat; const i = Math.floor(k); return src[i] + (k - i) * (src[i + 1] - src[i]); };
  for (let i = 0; i < y.length; i++) {
    const p = at(i / SR) * SR, j = Math.floor(p), f = p - j, [a, b, c, d] = [x[j - 1] || 0, x[j] || 0, x[j + 1] || 0, x[j + 2] || 0];
    y[i] = b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
  }
  return { y, was: at };
}

/** How loud the split-off voice is beside the whole between two steps of the levels, in dB. */
function voiceIn(take, was, all) {
  const { all: v } = levels(samples(partsOf(take).vocals, SR)), sum = [[0], [0]];
  for (let k = 0; k < all.length; k++) { sum[0].push(sum[0][k] + 10 ** ((v[Math.round(was(k / FPS) * FPS)] ?? -90) / 10)); sum[1].push(sum[1][k] + 10 ** (all[k] / 10)); }
  return (R, e) => 10 * Math.log10((sum[0][e] - sum[0][R]) / (sum[1][e] - sum[1][R]));
}

/** What is to be known of a take before it is cut. */
function study(take) {
  const beats = count(beatsOf(take)), grid = line(beats.all);
  let x = samples(take, SR), was = (t) => t;
  const bent = grid.wander > 0.012;
  if (bent) ({ y: x, was } = straighten(x, grid));
  // The model may sit a little beside the beat all through a song: beat 1 is where the drums are struck.
  const r = rises(x);
  const struck = (shift) => { let s = 0; for (let i = 0; i < beats.all.length; i++) { const k = Math.round((grid.start + i * grid.beat + shift) * RISES); s += (r[k - 1] || 0) / 2 + (r[k] || 0) + (r[k + 1] || 0) / 2; } return s; };
  let shift = 0;
  for (let d = -0.06; d <= 0.0601; d += 0.005) if (struck(d) > struck(shift) * 1.02) shift = d;
  const { E, all, ear } = levels(x);
  let end = all.length;
  while (end > 60 && all[end - 1] < -42) end--;
  end -= 10; // the fall to silence at the end is no part of it
  return { take, x, was, voice: noVoice ? voiceIn(take, was, all) : () => -99, E, all, ear, end, bent, shift, sure: beats.sure, beat: grid.beat, start: grid.start + shift + beats.first * grid.beat }; // start: beat 1 of the first bar
}

/** How unlike the sound around two places is, in dB: what goes before and after the joint of a loop. */
function seam({ E, end }, R, e) {
  let s = 0, c = 0;
  for (let q = -Math.min(Math.round(1.2 * FPS), R - 1); q < FPS; q += 3) { if (e + q >= end) break; for (const b of E) { s += Math.abs(b[R + q] - b[e + q]); c++; } }
  return s / c;
}

/** The best loop: any place `allowed` (steps of the levels), a whole number of bars out of `lengths`; `extra` is what else speaks against it, in dB. */
function find(s, lengths, allowed = (R) => R >= 20, extra = () => 0) {
  const found = [];
  for (const bars of lengths) {
    const L = bars * 4 * s.beat * FPS, regions = new Map();
    for (let R = 2; R + L + 6 < s.end; R += 2) {
      const e = Math.round(R + L);
      if (!allowed(R, e)) continue;
      const v = seam(s, R, e), k = Math.floor((2 * R) / FPS);
      if (!regions.has(k) || v < regions.get(k).seam) regions.set(k, { bars, R, e, seam: v });
    }
    found.push(...regions.values());
  }
  for (const f of found) {
    const v = evenness(s, f.R, f.e);
    // What measure.mjs will refuse costs more than any preference.
    f.cost = f.seam + extra(f) + Math.max(0, LONG - f.bars * 4 * s.beat) * 0.06 + (f.bars % 4 ? 0.7 : 0) + Math.max(0, -v.quiet - 3) * 0.2
      + 20 * ((f.seam > 4.4) + (v.quiet < -8.7) + (v.loud > 4.8) + (v.hole > 0.33) + (s.voice(f.R, f.e) > -31));
    Object.assign(f, v);
  }
  found.sort((a, b) => a.cost - b.cost);
  if (process.env.VERBOSE) for (const f of found.slice(0, 8)) console.log(`   ${f.bars} bars from ${(f.R / FPS).toFixed(2)} s: seam ${f.seam.toFixed(1)}, quiet ${f.quiet.toFixed(1)}, loud ${f.loud.toFixed(1)}, hole ${f.hole.toFixed(2)}, cost ${f.cost.toFixed(1)}`);
  return found[0];
}

/** Where the parts of a sung take begin, and where nobody sings. The word model is given the words, so it puts them somewhere even when the take has not got to them: what the voice does decides. */
function sung(s, lyrics) {
  const names = lyrics.split('\n').map((l) => l.trim()).filter(Boolean), lines = wordsOf(s.take, lyrics), parts = [];
  let k = 0;
  for (const n of names) if (n.startsWith('[')) parts.push({ name: n.slice(1, -1), from: null }); else { parts.at(-1).from ??= lines[k].words[0].from; parts.at(-1).to = lines[k].words.at(-1).to; k++; }
  // A second chorus sung in a tenth of the time of the first is not there.
  for (const p of [...parts].reverse()) { const same = parts.find((q) => q.name === p.name); if (p.to - p.from < 0.5 * (same.to - same.from) || (p.to - p.from) < 4) parts.splice(parts.indexOf(p), 1); }
  const words = lines.flatMap((l) => l.words), v = samples(partsOf(s.take).vocals, 16000), level = Array.from({ length: Math.floor(v.length / 800) }, (_, i) => { let p = 0; for (let j = 0; j < 800; j++) p += v[i * 800 + j] ** 2; return 10 * Math.log10(p / 800 + 1e-9); });
  const loud = [...level].sort((p, q) => p - q)[Math.floor(level.length * 0.9)] - 16, at = (t) => Math.floor(t * 20);
  const silent = (t) => [-2, -1, 0, 1, 2].every((d) => (level[at(t) + d] ?? -99) < loud);
  parts[0].from = level.findIndex((l, i) => l > loud && level[i + 1] > loud && level[i + 2] > loud) / 20;
  const now = (t) => { let p = t; for (let i = 0; i < 5; i++) p -= s.was(p) - t; return p; };
  for (const p of parts) { p.from = now(p.from); p.to = now(p.to); }
  return { parts, silent: (t) => silent(s.was(t)), between: (t) => silent(s.was(t)) || !words.some((w) => w.from < s.was(t) + 0.03 && w.to > s.was(t) - 0.03) };
}

function choose(s, order) {
  const bar = 4 * s.beat, all = Array.from({ length: 40 }, (_, i) => i + 1);
  if (!order.lyrics) {
    const f = find(s, all.filter((n) => n % 2 === 0 && n * bar >= SHORTEST && n * bar <= LONGEST));
    if (!f) return null;
    // Begin where a group of four bars begins, the joint somewhere behind it.
    const n = Math.ceil((f.R / FPS + 0.05 - s.start) / (4 * bar));
    let from = s.start + n * 4 * bar;
    while (from > f.e / FPS - 0.05) from -= bar;
    return { ...f, from, entries: all.map((i) => (i - 1) * 4).filter((b) => b < f.bars) };
  }
  const { parts, silent, between } = sung(s, order.lyrics), [first, second] = parts.filter((p) => /chorus/i.test(p.name)), verse = parts.find((p) => /verse/i.test(p.name));
  const barAt = (t) => Math.floor((t - s.start) / bar + 0.02), begin = barAt(first.from), again = second ? Math.round((second.from - first.from) / bar) : 0; // bars from one chorus to the next
  const f = find(s, all.filter((n) => n * bar >= SHORTEST && n * bar <= LONGEST_SUNG),
    (R, e) => between(R / FPS) && between(e / FPS) && (R / FPS <= Math.max(first.from, 0.1) || Math.round((e - R) / FPS / bar) === again), // joined after the first chorus has begun, the song begins with the second
    ({ bars, R, e }) => (bars === again ? 0 : 1) + (silent(R / FPS) ? 0 : 1) + (silent(e / FPS) ? 0 : 1) + (verse && e / FPS < verse.to - 0.3 ? 2 : 0));
  if (!f) return null;
  let from = s.start + begin * bar;
  while (from < f.R / FPS) from += f.bars * bar;
  return { ...f, from, parts: parts.filter((p) => p.from < first.from + f.bars * bar - 4).length, entries: [0, verse ? barAt(verse.from) - begin : 0].filter((b, i) => b < f.bars && (!i || b > 0)) };
}

/** One round of the loop as numbers: the end laid over what came before its beginning, then turned so that it begins at `from`. */
function round({ x }, { R, e, from }) {
  let a = Math.round((R / FPS) * SR), b = a + Math.round(((e - R) / FPS) * SR);
  // The waves of both places are brought together, as long as the beat does not notice.
  let top = [-2, 0];
  for (let d = -660; d <= 660; d += 3) { let c = 0, p = 0, q = 0; for (let i = -6000; i < 6000; i += 6) { const u = x[a + i] || 0, v = x[b + d + i] || 0; c += u * v; p += u * u; q += v * v; } const k = c / Math.sqrt(p * q + 1e-9); if (k > top[0]) top = [k, d]; }
  if (top[0] > 0.3) b += top[1];
  const alike = top[0] > 0.6, X = Math.round((alike ? 0.012 : 0.03) * SR), one = x.slice(a, b);
  for (let i = 0; i < X; i++) { const g = (i + 1) / X, [out, into] = alike ? [1 - g, g] : [Math.cos((g * Math.PI) / 2), Math.sin((g * Math.PI) / 2)]; one[b - a - X + i] = x[b - X + i] * out + (x[a - X + i] || 0) * into; }
  const turn = (((Math.round(from * SR) - a) % one.length) + one.length) % one.length, y = new Float32Array(one.length);
  y.set(one.subarray(turn)); y.set(one.subarray(0, turn), one.length - turn);
  return { y, joint: (one.length - turn) / SR, wave: top[0], moved: top[0] > 0.3 ? top[1] / SR : 0 };
}

const power = (x) => { let s = 0; for (const v of x) s += v * v; return 10 * Math.log10(s / x.length); };
/** Three rounds go through a filter and the middle one is kept, so that it holds the joint like any other place. */
const thrice = (y, filter) => { const n = y.length, three = new Float32Array(3 * n); for (let k = 0; k < 3; k++) three.set(y, k * n); return filter ? filtered(three, SR, filter).slice(n, 2 * n) : three; };

/** A song that lives in its bass is gone on a phone: the bass is lowered (at most 9 dB) until the rest is at most 9.7 dB quieter than the whole (measure.mjs asks for 10). */
function forPhones(y) {
  for (let g = 0; ; g++) {
    const x = g ? thrice(y, `bass=g=${-g}:f=220:width_type=q:w=0.6`) : y;
    if (g === 9 || power(x) - power(thrice(x, 'highpass=f=400,highpass=f=400')) <= 9.7) return { x, lowered: g };
  }
}

/** At one loudness, its loudest peaks held. */
function level(y, wanted) {
  const n = y.length, three = thrice(y);
  let gain = wanted - loudness(three), out;
  for (let i = 0; i < 3; i++) { out = filtered(three, SR, `volume=${gain.toFixed(2)}dB,alimiter=limit=0.89:level=false:latency=true`).slice(n, 2 * n); const miss = wanted - loudness(out); if (Math.abs(miss) < 0.15) break; gain += miss; }
  return out;
}

/** The MP3. It is a little quieter than what goes into it, so it is made twice. */
function finish(id, y) {
  const first = write(id, level(y, -16)), miss = -16 - loudness(samples(first.mp3, SR).subarray(Math.round(FROM * SR), Math.round(FROM * SR) + y.length));
  return write(id, level(y, -16 + miss));
}

function write(id, y) {
  const n = y.length, from = Math.round(FROM * SR), side = Math.round(AROUND * SR), f = new Float32Array(from + n + side + 2205);
  for (let i = 0; i < 31; i++) f[Math.round(MARK * SR) + i] = 0.85 * Math.sin(((i + 0.5) / 31) * Math.PI);
  for (let i = -side; i < n + side; i++) f[from + i] = y[(i + n) % n] * Math.min(1, (i + side) / (0.05 * SR), (n + side - i) / (0.05 * SR));
  const mp3 = path.join(CUT, `${id}.mp3`);
  saveMp3(mp3, f, SR, 'anull');
  return { mp3, mark: findMark(samples(mp3, SR).subarray(0, from), SR), bytes: readFileSync(mp3).length };
}

const orders = JSON.parse(readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'orders.json'), 'utf8')), noVoice = process.argv.includes('--no-voice'), ids = process.argv.slice(2).filter((a) => !a.startsWith('--'));
for (const id of ids) if (!orders.some((s) => s.id === id)) throw new Error(`${id}: not in orders.json`);
mkdirSync(CUT, { recursive: true });
for (const order of orders.filter((s) => !ids.length || ids.includes(s.id))) {
  const takes = order.take ? [order.take].flat() : existsSync(TAKES) ? readdirSync(TAKES).filter((f) => new RegExp(`^${order.id}_\\d+\\.wav$`).test(f)).map((f) => path.join(TAKES, f)) : [];
  if (!takes.length) { if (ids.length) console.log(order.id, 'has no take yet'); continue; }
  const found = takes.map((take) => { const s = study(take); return { s, f: choose(s, order) }; }).filter((t) => t.f).sort((a, b) => a.f.cost - b.f.cost);
  if (!found.length) { console.log(order.id, 'NO LOOP'); continue; }
  const { s, f } = found[0], { y, joint, wave, moved } = round(s, f), { x, lowered } = forPhones(y), { mark, bytes } = finish(order.id, x), bpm = (f.bars * 240 * SR) / y.length;
  const numbers = { id: order.id, take: s.take, bars: f.bars, from: FROM, to: Number((FROM + y.length / SR).toFixed(6)), mark: Number(mark.toFixed(5)), entries: f.entries, seam: Number(f.seam.toFixed(2)), joint: Number(joint.toFixed(3)), parts: f.parts, lowered, ...(noVoice ? { voice: Number(s.voice(f.R, f.e).toFixed(1)) } : {}) };
  writeFileSync(path.join(CUT, `${order.id}.json`), `${JSON.stringify(numbers)}\n`);
  console.log(order.id.padEnd(22), path.basename(s.take).padEnd(22), `${bpm.toFixed(1)} BPM (${order.bpm})`, `${f.bars} bars ${(y.length / SR).toFixed(1)} s`, `seam ${f.seam.toFixed(1)}`, `quiet ${f.quiet.toFixed(1)}`, `loud ${f.loud.toFixed(1)}`, `hole ${f.hole.toFixed(2)}`,
    `wave ${wave.toFixed(2)} moved ${(moved * 1000).toFixed(0)} ms`, `beat 1 ${(s.shift * 1000).toFixed(0)} ms beside the model, bars sure ${s.sure.toFixed(2)}`, s.bent ? 'STRAIGHTENED' : '', lowered ? `BASS -${lowered} dB` : '', noVoice ? `voice ${numbers.voice.toFixed(0)}` : '', `${Math.round(bytes / 1024)} KB`, found[1] ? `other take ${found[1].f.cost.toFixed(1)} against ${f.cost.toFixed(1)}` : '');
}
