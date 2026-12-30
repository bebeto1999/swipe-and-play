// The recorded sounds of the Unity games. <id>.json beside this file is a game's recipe: which single notes, knocks and textures the local audio model
// (MOSS-SoundEffect, Apache 2.0) makes for it, and how they are layered into the sounds the game asks for by number. Unity is not needed: shell.js puts
// the finished sounds in place of the ones the game computes (data-kit), and those still play when the file does not come.
//   node unity-games/sounds/build.mjs check [id ...]     the recipe alone: names, numbers, ranges, every sound of the game named
//   node unity-games/sounds/build.mjs orders [id ...]    what is still to be made: name TAB seconds TAB prompt TAB file, one line each
//   node unity-games/sounds/build.mjs make [id ...]      picks the best take of each source, builds apps/games/music/kits/<id>.mp3 + .json, compares with today
// The takes themselves (big) lie outside the repository: C:/Dev/SwipeAndPlay-unity/sounds (src/<id>/<name>_<seed>.wav, lib/*.wav, ref/<id>/ = the computed ones).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const STORE = process.env.SAP_SOUNDS ?? 'C:/Dev/SwipeAndPlay-unity/sounds';
const KITS = path.join(ROOT, 'apps', 'games', 'music', 'kits');
const FF = createRequire(import.meta.url)('ffmpeg-static');
const SR = 48000;
const SEEDS = (process.env.SEEDS ?? '1').split(',').map(Number); // more takes only where the first is weak: SEEDS=2 orders <game> after a look at make
const LIB = readdirSync(path.join(STORE, 'lib')).filter((f) => f.endsWith('.wav')).map((f) => f.slice(0, -4));
const LIB_NOTES = ['kalimba', 'marimba', 'glass', 'musicbox', 'harp', 'bass', 'clarinet', 'flute', 'piano'];
const json = (f) => JSON.parse(readFileSync(f, 'utf8'));
const [cmd, ...ids] = process.argv.slice(2);
const games = ids.length ? ids : readdirSync(HERE).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5));

// ---- the recipe
const LAYER = { src: 'string', t: [0, 4], midi: [24, 108], speed: [0.25, 4], g: [0, 2], len: [0.02, 8], rel: [0.005, 4], to: [0.25, 4], glide: [0.01, 3], lp: [200, 20000], hp: [20, 8000], att: [0, 2], from: [0, 6] };
function check(id) {
  const bad = []; const say = (t) => bad.push(t); let r;
  try { r = json(path.join(HERE, `${id}.json`)); } catch (e) { return [`${id}: ${e.message}`]; }
  const ref = json(path.join(STORE, 'ref', id, 'list.json')).filter((s) => s.id !== 0);
  for (const [k, s] of Object.entries(r.sources ?? {})) {
    if (LIB.includes(k)) say(`source ${k}: the name is taken by the shared set`);
    if (!/^[a-z][a-z0-9]{1,14}$/.test(k)) say(`source ${k}: small letters and digits only`);
    if (!['note', 'hit', 'texture', 'phrase'].includes(s.kind)) say(`source ${k}: kind note, hit, texture or phrase`);
    if (!(s.secs >= 1 && s.secs <= 8)) say(`source ${k}: secs 1 to 8`);
    if (typeof s.prompt !== 'string' || s.prompt.length < 40 || s.prompt.length > 260) say(`source ${k}: a prompt of 40 to 260 letters`);
    if (/video ?game|sound effect|sfx/i.test(s.prompt)) say(`source ${k}: name a real object and what it does, not a "game sound"`);
  }
  if (!Number.isInteger(r.root) || r.root < 0 || r.root > 11) say('root: the note today\'s tune stands on, 0 (C) to 11 (B)');
  if (!['major', 'minor'].includes(r.mode)) say('mode: major or minor');
  for (const s of ref) {
    const o = r.sounds?.[s.id]; if (!o) { say(`sound ${s.id} (${s.secs} s) is missing; write {"keep": "why"} to leave the computed one`); continue; }
    if (o.keep) continue;
    if (typeof o.name !== 'string') say(`sound ${s.id}: name`);
    if (!(o.secs > 0.04 && o.secs <= 6)) say(`sound ${s.id}: secs`);
    if (!o.loop && o.secs > s.secs * 1.8 + 0.4) say(`sound ${s.id}: ${o.secs} s, today's is ${s.secs} s: it would drag`);
    if (o.db !== undefined && !(o.db >= -6 && o.db <= 4)) say(`sound ${s.id}: db -6 to 4`);
    if (o.room !== undefined && !(o.room >= 0 && o.room <= 1)) say(`sound ${s.id}: room 0 to 1`);
    if (!Array.isArray(o.layers) || !o.layers.length || o.layers.length > 24) { say(`sound ${s.id}: 1 to 24 layers`); continue; }
    if (!o.loop && Math.min(...o.layers.map((l) => l.t ?? 0)) > 0.02) say(`sound ${s.id}: nothing sounds at once: a player hears it as late`);
    for (const l of o.layers) {
      for (const [k, v] of Object.entries(l)) { const lim = LAYER[k]; if (!lim) say(`sound ${s.id}: a layer has no "${k}"`); else if (Array.isArray(lim) && !(v >= lim[0] && v <= lim[1])) say(`sound ${s.id}: ${k} ${v} is outside ${lim.join(' to ')}`); }
      const src = r.sources?.[l.src]; if (!src && !LIB.includes(l.src)) say(`sound ${s.id}: no source "${l.src}"`);
      if (l.midi !== undefined && !(src ? src.kind === 'note' : LIB_NOTES.includes(l.src))) say(`sound ${s.id}: midi only for a note, "${l.src}" is none; use speed`);
      if ((l.t ?? 0) >= o.secs) say(`sound ${s.id}: a layer begins after the end`);
    }
  }
  for (const k of Object.keys(r.sounds ?? {})) if (!ref.some((s) => String(s.id) === k)) say(`sound ${k}: the game has no such number`);
  if (!r.sources || Object.keys(r.sources).length < 3) say('at least 3 sources of the game\'s own');
  if (Object.keys(r.sources ?? {}).length > (r.many ? 24 : 9)) say(`at most 9 sources, 24 with "many": true (a street has more voices than a table)`);
  const used = new Set(Object.values(r.sounds ?? {}).flatMap((o) => (o.layers ?? []).map((l) => l.src))); for (const k of Object.keys(r.sources ?? {})) if (!used.has(k)) say(`source ${k} is never used`);
  return bad.map((b) => `${id}: ${b}`);
}

// ---- sound
const read = (f) => { const r = spawnSync(FF, ['-v', 'error', '-i', f, '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1e9 }).stdout; return new Float32Array(r.buffer.slice(r.byteOffset, r.byteOffset + r.length)); };
const wav = (f, x) => { const b = Buffer.alloc(44 + x.length * 2); b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40); for (let i = 0; i < x.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, x[i])) * 32767), 44 + i * 2); writeFileSync(f, b); };
/** Level of every 5 ms, the starts of sounds in it, its quiet floor. */
function look(x) { const h = 240, m = Math.floor(x.length / h), e = []; for (let k = 0; k < m; k++) { let s = 0; for (let i = 0; i < h; i++) s += x[k * h + i] ** 2; e.push(10 * Math.log10(s / h + 1e-9)); } const top = Math.max(...e); const on = []; for (let k = 0; k < m; k++) { const b = Math.max(-90, ...e.slice(Math.max(0, k - 6), Math.max(0, k - 1))); if (e[k] - b > 12 && e[k] > top - 20 && (!on.length || k - on[on.length - 1] > 16)) on.push(k); } const floor = [...e].sort((a, b) => a - b)[Math.floor(m * 0.1)]; return { e, top, floor, on: on.map((k) => k * h) }; }
/** The pitch at a place, with how clear it is (0 to 1). */
function pitch(x, a, lo = 55, hi = 3200) { const n = 6144, s = x.subarray(a, a + n * 2); if (s.length < n * 2) return [0, 0]; const L0 = Math.floor(SR / hi), L1 = Math.min(n - 2, Math.ceil(SR / lo)), c = []; for (let L = L0; L <= L1; L++) { let p = 0, q = 0, r = 0; for (let i = 0; i < n; i += 2) { p += s[i] * s[i + L]; q += s[i] * s[i]; r += s[i + L] * s[i + L]; } c[L] = p / Math.sqrt(q * r + 1e-12); } let m = 0; for (let L = L0 + 1; L < L1; L++) m = Math.max(m, c[L]); for (let L = L0 + 1; L < L1; L++) if (c[L] > 0.93 * m && c[L] >= c[L - 1] && c[L] >= c[L + 1]) { const d = (c[L - 1] - c[L + 1]) / (2 * (c[L - 1] - 2 * c[L] + c[L + 1]) || 1); return [SR / (L + d), c[L]]; } return [0, 0]; }
/** The spectrum of the first 0.68 s after a place: a struck bar, bell or glass has no plain row of overtones, and its pitch is its strongest low partial. */
function spectrum(x, a) {
  const N = 32768, re = new Float64Array(N), im = new Float64Array(N); for (let i = 0; i < N; i++) re[i] = (x[a + i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N));
  for (let i = 1, j = 0; i < N; i++) { let b = N >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) [re[i], re[j]] = [re[j], re[i]]; }
  for (let L = 2; L <= N; L <<= 1) { const w = (-2 * Math.PI) / L, cr = Math.cos(w), ci = Math.sin(w); for (let i = 0; i < N; i += L) { let ur = 1, ui = 0; for (let k = 0; k < L / 2; k++) { const p = i + k, q = p + L / 2, tr = re[q] * ur - im[q] * ui, ti = re[q] * ui + im[q] * ur; re[q] = re[p] - tr; im[q] = im[p] - ti; re[p] += tr; im[p] += ti; [ur, ui] = [ur * cr - ui * ci, ur * ci + ui * cr]; } } }
  const P = Float64Array.from({ length: N / 2 }, (_, k) => re[k] ** 2 + im[k] ** 2), hzOf = (k) => (k * SR) / N, bin = (h) => Math.round((h * N) / SR); let all = 0; for (let k = bin(60); k < bin(14000); k++) all += P[k];
  const near = (h) => { let e = 0; for (let k = Math.max(1, bin(h * 0.97)); k <= bin(h * 1.03); k++) e += P[k]; return e / (all + 1e-12); };
  let best = 0, at = 0; for (let k = bin(80); k < bin(7500); k++) if (P[k] >= P[k - 1] && P[k] > P[k + 1]) { const v = P[k] / (1 + (hzOf(k) / 4000) ** 2); if (v > best) { best = v; at = k; } }
  const d = at ? (P[at - 1] - P[at + 1]) / (2 * (P[at - 1] - 2 * P[at] + P[at + 1]) || 1) : 0; return { main: hzOf(at + d), near };
}
/** One take: where it begins, its pitch, and how far it is what was asked for (the higher the better). */
function judge(x, kind) {
  const q = look(x), at = q.on[0] ?? 0, peak = q.e.indexOf(Math.max(...q.e.slice(Math.floor(at / 240), Math.floor(at / 240) + 40))); let score = Math.min(40, q.top - q.floor) / 10, hz = 0, why = [];
  if (kind === 'note') {
    const p = [0.06, 0.14, 0.25, 0.4].map((t) => pitch(x, at + Math.round(t * SR))).filter((v) => v[0] > 0); const good = p.filter((v) => v[1] > 0.8);
    if (!good.length) { const sp = spectrum(x, at + Math.round(0.02 * SR)); hz = sp.main; const own = sp.near(hz); score += 5 * own - 4; why.push(`no steady tone, taken by its strongest partial ${hz.toFixed(0)} Hz (${Math.round(own * 100)} %)${own < 0.2 ? ': WEAK' : ''}`); } else { const s = good.map((v) => v[0]).sort((a, b) => a - b); hz = s[Math.floor(s.length / 2)]; const off = Math.max(...good.map((v) => Math.abs(12 * Math.log2(v[0] / hz)))); score += 4 * (good.reduce((a, v) => a + v[1], 0) / good.length) - Math.min(6, off * 4) + good.length * 0.4; const sp = spectrum(x, at + Math.round(0.03 * SR)); // no steady row of overtones, or a "pitch" at which nothing sounds: the strongest partial
      if (off > 0.35 || (sp.near(hz) < 0.02 && !(sp.near(hz * 2) > 0.03 && sp.near(hz * 3) > 0.03))) { const was = hz; hz = sp.main; const own = sp.near(hz); score += Math.min(6, off * 4) - 1.5 + 3 * own; why.push(`${was.toFixed(0)} Hz was unsteady, taken by its strongest partial (${Math.round(own * 100)} %)`); }
      const thin = bright(x.subarray(at, at + SR)) / hz; if (thin > 5) { score -= Math.min(3, (thin - 5) * 0.4); why.push(`thin: ${thin.toFixed(1)} times its pitch`); } }
    if (q.on.length > 1) { score -= 1.2 * (q.on.length - 1); why.push(`${q.on.length} notes`); }
  }
  if (kind === 'hit') { let d = peak; while (d < q.e.length && q.e[d] > q.e[peak] - 20) d++; const ms = (d - peak) * 5; score += 3 - Math.min(3, ms / 200); if (q.on.length > 1 && q.on[1] - at < 1.2 * SR) { score -= 1.5; why.push(`${q.on.length} hits`); } const rise = peak - Math.floor(at / 240); score -= Math.min(2, rise / 10); if (ms > 900) why.push(`rings ${ms} ms`); }
  if (kind === 'texture') { const mid = q.e.slice(Math.floor(q.e.length * 0.15), Math.floor(q.e.length * 0.85)), m = mid.reduce((a, b) => a + b, 0) / mid.length, sd = Math.sqrt(mid.reduce((a, b) => a + (b - m) ** 2, 0) / mid.length); score = 6 - sd; if (sd > 5) why.push(`uneven ${sd.toFixed(1)} dB`); }
  return { at: kind === 'texture' ? 0 : at, hz, score, why: why.join(', ') };
}
const interp = (x, p) => { const i = Math.floor(p), f = p - i; if (i < 1 || i >= x.length - 2) return i >= 0 && i < x.length ? x[i] : 0; const a = x[i - 1], b = x[i], c = x[i + 1], d = x[i + 2]; return b + 0.5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))); };
const cache = new Map();
/** A round note to stand under a take that rings octaves above what it is to play. */
const bodyFor = (p) => (/glass|porcelain|ceramic|crystal|cup|bowl|jar|ice/i.test(p) ? 'glass' : /bell|metal|steel|brass|bronze|pan|knife|iron|tin|silver/i.test(p) ? 'musicbox' : /string|pluck|guitar|harp|cello|violin/i.test(p) ? 'harp' : 'marimba'); // not the kalimba: that take sounds a second note a fourth below its own
function source(id, r, name) {
  const key = LIB.includes(name) ? name : `${id}/${name}`; if (cache.has(key)) return cache.get(key);
  let s; const kind = r.sources?.[name]?.kind ?? (LIB_NOTES.includes(name) ? 'note' : 'hit');
  const files = LIB.includes(name) ? [path.join(STORE, 'lib', `${name}.wav`)] : readdirSync(path.join(STORE, 'src', id)).filter((f) => f.startsWith(`${name}_`) && f.endsWith('.wav')).map((f) => path.join(STORE, 'src', id, f));
  const used = Object.values(r.sounds).flatMap((o) => (o.layers ?? []).filter((l) => l.src === name && l.midi !== undefined).map((l) => l.midi)).sort((a, b) => a - b), mid = used.length ? 440 * 2 ** ((used[used.length >> 1] - 69) / 12) : 0;
  for (const f of files) { const x = read(f), j = judge(x, kind); if (kind === 'note' && mid && j.hz) { const far = Math.abs(Math.log2(j.hz / mid)); if (far > 1) j.score -= Math.min(5, (far - 1) * 2.5); } if (!s || j.score > s.score) s = { x, ...j, file: path.basename(f) }; } if (!s) throw new Error(`${id}: no take of ${name}`);
  const fix = r.pick?.[name]; if (fix) { const x = read(path.join(STORE, 'src', id, fix.file ?? s.file)); s = { x, ...judge(x, kind), file: fix.file ?? s.file }; if (fix.at !== undefined) s.at = Math.round(fix.at * SR); if (fix.hz) s.hz = fix.hz; }
  let x = s.x.slice(Math.max(0, s.at - Math.round(0.003 * SR))), top = 0; for (let i = 0; i < Math.min(x.length, 2 * SR); i++) top = Math.max(top, Math.abs(x[i])); x = x.map((v) => (v / (top || 1)) * 0.9); s = { ...s, x, kind };
  if (kind === 'note' && mid && s.hz && !LIB.includes(name)) { const up = Math.round(Math.log2(s.hz / mid) - 0.45); if (up >= 1) { s.hz /= 2 ** up; s.body = r.sources[name].body ?? bodyFor(r.sources[name].prompt); s.why = [s.why, `rings ${up} octave${up > 1 ? 's' : ''} too high: ${s.body} under it`].filter(Boolean).join('; '); } } cache.set(key, s); return s;
}
function layer(o, s, l, shift) {
  const n = Math.min(o.length, Math.round((l.len ?? 1) * SR)), st = Math.round((l.t ?? 0) * SR), R = (l.rel ?? 0.08) * SR; const step = l.midi !== undefined ? (440 * 2 ** ((l.midi + shift - 69) / 12)) / s.hz : l.speed ?? 1; if (!(step > 0) || !Number.isFinite(step)) throw new Error(`no pitch in ${s.file}`);
  let p = (l.from ?? 0) * SR, y = 0, hy = 0, hv = 0; const cut = l.hp ?? (s.kind === 'texture' ? 140 : 0); const lp = l.lp ? 1 - Math.exp((-2 * Math.PI * l.lp) / SR) : 1, hp = cut ? Math.exp((-2 * Math.PI * cut) / SR) : 0;
  for (let i = 0; i < n && st + i < o.length; i++) { const q = Math.min(1, i / ((l.glide ?? 0.08) * SR)); let v = interp(s.x, p); p += step * (1 + ((l.to ?? 1) - 1) * q); if (cut) { hy = hp * (hy + v - hv); hv = v; v = hy; } y += lp * (v - y); let e = l.g ?? 1; const left = n - i; if (left < R) e *= 0.5 - 0.5 * Math.cos((Math.PI * left) / R); if (l.att) e *= Math.min(1, i / (l.att * SR)); o[st + i] += y * e; }
}
/** Two gentle poles. */
function lowpass(x, c) { const k = 1 - Math.exp((-2 * Math.PI * c) / SR); let a = 0, b = 0; return x.map((v) => { a += k * (v - a); b += k * (a - b); return b; }); }
/** A small room: a few short echoes, darker each time. */
function room(x, wet) { const o = new Float32Array(x); for (const [d, g] of [[0.0297, 0.62], [0.0371, 0.58], [0.0411, 0.54], [0.0437, 0.5]]) { const n = Math.round(d * SR), l = new Float32Array(x.length); let lp = 0; for (let i = 0; i < x.length; i++) { const f = i >= n ? l[i - n] : 0; lp += 0.35 * (f - lp); l[i] = x[i] + lp * g; if (i >= n) o[i] += l[i - n] * g * wet * 0.35; } } return o; }
/** The loudest 60 ms, rumble left out: what one hears as its level. */
function level(x) { const r = Math.exp((-2 * Math.PI * 150) / SR); let y = 0, p = 0, b = 0; const h = x.map((v) => { y = r * (y + v - p); p = v; return y; }), w = Math.min(2880, x.length); for (let i = 0; i + w <= h.length; i += 240) { let s = 0; for (let j = 0; j < w; j++) s += h[i + j] ** 2; b = Math.max(b, s / w); } return 10 * Math.log10(b + 1e-12); }
/** How long until it is nearly as loud as it gets: a late sound feels slow. */
function rise(x) { const q = look(x), k = q.e.findIndex((e) => e > q.top - 10); return (Math.max(0, k) * 240) / SR; }
/** Where its weight lies, in Hz (a rough middle of the spectrum from the crossings of zero). */
function bright(x) { let z = 0, e = 0, d = 0; for (let i = 1; i < x.length; i++) { e += x[i] ** 2; d += (x[i] - x[i - 1]) ** 2; z++; } return Math.round((Math.sqrt(d / (e + 1e-12)) * SR) / (2 * Math.PI)); }

function make(id) {
  const r = json(path.join(HERE, `${id}.json`)), ref = json(path.join(STORE, 'ref', id, 'list.json')); const keyFile = path.join(STORE, 'music', 'keys.json'); const key = existsSync(keyFile) ? json(keyFile)[id] : undefined;
  let shift = 0; if (key) { const rel = (m, n) => (m === 'minor' ? n + 3 : n) % 12; shift = (rel(key.mode, key.root) - rel(r.mode, r.root) + 12) % 12; if (shift > 6) shift -= 12; if (Math.abs(shift) > 3) shift += shift < 0 ? 7 : -7; } // far away: the key next door shares all notes but one, and its chord belongs to both
  const out = path.join(STORE, 'out', id); mkdirSync(out, { recursive: true }); const made = [], notes = [];
  for (const s of ref) {
    const o = r.sounds[s.id]; if (!o || o.keep) continue; const PAD = o.loop ? Math.round(0.25 * SR) : 0; let x = new Float32Array(Math.round(o.secs * SR) + PAD);
    for (const l of o.layers) { const q = source(id, r, l.src); if (q.body && l.midi !== undefined) { layer(x, source(id, r, q.body), { ...l, src: q.body, g: (l.g ?? 1) * 0.8, from: 0 }, shift); layer(x, q, { ...l, g: (l.g ?? 1) * 0.3 }, shift); } else layer(x, q, l, shift); }
    if (o.room && !o.loop) { const y = new Float32Array(x.length + Math.round(0.12 * SR)); y.set(x); x = room(y, o.room); }
    if (o.loop) { const n = x.length - PAD, y = x.slice(0, n); for (let i = 0; i < PAD; i++) { const k = i / PAD; y[i] = x[i] * Math.sqrt(k) + x[n + i] * Math.sqrt(1 - k); } x = y; }
    else { const f = Math.min(x.length >> 2, Math.round(0.02 * SR)); for (let i = 0; i < f; i++) x[x.length - 1 - i] *= i / f; }
    // much sharper than the sound players know: taken back a little, never below a clear 2600 Hz
    const refOld = read(path.join(STORE, 'ref', id, `${s.id}.wav`)), cap = Math.max(2600, bright(refOld) * 2.4), was = bright(x); let soft = 0; if (!o.loop && was > cap) { for (const c of [12000, 9500, 7500, 6000, 4800, 3800, 3000]) { const y = lowpass(x, c); soft = c; if (bright(y) <= cap || c === 3000) { x = y; break; } } }
    const want = s.db + (o.db ?? 0); let g = 10 ** ((want - level(x)) / 20), peak = 0; for (const v of x) peak = Math.max(peak, Math.abs(v)); peak *= g; const less = peak > 1.3 ? 20 * Math.log10(1.3 / peak) : 0; g *= 10 ** (less / 20); peak = Math.min(peak, 1.3); /* a thin sound is left quieter, not bent out of shape */ x = x.map((v) => v * g); if (peak > 0.8) x = x.map((v) => { const a = Math.abs(v); return a < 0.55 ? v : Math.sign(v) * (0.55 + 0.3 * Math.tanh((a - 0.55) / 0.3)); }); // room for what the mp3 adds
    const old = refOld; const late = o.loop ? 0 : rise(x) - rise(old); const w = []; if (late > 0.045) w.push(`${Math.round(late * 1000)} ms later than today`); const d = level(x) - want; if (Math.abs(d) > 3.5) w.push(`${d.toFixed(1)} dB off, it is thin`);
    wav(path.join(out, `${s.id}.wav`), x); made.push({ id: s.id, x, loop: !!o.loop, rise: rise(x), top: Math.max(...x.slice(0, 480).map(Math.abs)) }); notes.push(`  ${String(s.id).padStart(2)} ${o.name.padEnd(12)} ${(x.length / SR).toFixed(2)} s (today ${s.secs}) ${bright(x)} Hz (today ${bright(old)})${soft ? `, softened from ${was}` : ''}${w.length ? '  <-- ' + w.join('; ') : ''}`);
  }
  // the page finds a decoder's delay by the first sound of the file: it must begin at once
  made.sort((a, b) => a.loop - b.loop || (b.top > 0.06) - (a.top > 0.06) || a.rise - b.rise); const GAP = Math.round(0.12 * SR); let n = GAP * 2; const parts = [], at = [];
  for (const m of made) { const wrap = m.loop ? Math.round(0.03 * SR) : 0; if (wrap) { parts.push([n - wrap, m.x.slice(-wrap)], [n + m.x.length, m.x.slice(0, wrap)]); } parts.push([n, m.x]); at.push(`${m.id}:${(n / SR).toFixed(5)}:${(m.x.length / SR).toFixed(5)}`); n += m.x.length + GAP + wrap * 2; }
  const all = new Float32Array(n); for (const [i, x] of parts) all.set(x, i); mkdirSync(KITS, { recursive: true }); const raw = path.join(out, 'kit.f32'), mp3 = path.join(KITS, `${id}.mp3`); const enc = () => { writeFileSync(raw, Buffer.from(all.buffer)); spawnSync(FF, ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(SR), '-ac', '1', '-i', raw, '-map_metadata', '-1', '-b:a', '80k', mp3]); }; enc();
  // the mp3 can come out louder than what went in: a sound over 0.95 there is turned down by that much and the file made again (at most three times)
  for (let round = 0; round < 3; round++) { const r = spawnSync(FF, ['-v', 'error', '-i', mp3, '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1e9 }).stdout, y = new Float32Array(r.buffer.slice(r.byteOffset, r.byteOffset + (r.length & ~3))); let over = 0; for (const [i, x] of parts) { let p = 0; for (let k = i; k < Math.min(y.length, i + x.length); k++) p = Math.max(p, Math.abs(y[k])); if (p > 0.95) { over++; for (let k = i; k < i + x.length; k++) all[k] *= 0.93 / p; } } if (!over) break; enc(); } unlinkSync(raw);
  writeFileSync(path.join(KITS, `${id}.json`), `${JSON.stringify({ at: at.join(',') })}\n`);
  console.log(`${id}: ${made.length} sounds, ${(n / SR).toFixed(1)} s, ${Math.round(readFileSync(mp3).length / 1024)} KB, moved ${shift} half steps to the music`); for (const [k, s] of cache) if (k.startsWith(`${id}/`)) console.log(`  source ${k.slice(id.length + 1).padEnd(12)} ${s.file.padEnd(22)} score ${s.score.toFixed(1)} ${s.hz ? `${s.hz.toFixed(0)} Hz` : ''}${s.why ? `  <-- ${s.why}` : ''}`); console.log(notes.join('\n'));
}

if (cmd === 'check') { let n = 0; for (const id of games) for (const b of check(id)) { n++; console.log(b); } console.log(n ? `${n} to mend` : `${games.length} right`); process.exit(n ? 1 : 0); }
else if (cmd === 'orders') { for (const id of games) { const r = json(path.join(HERE, `${id}.json`)); for (const seed of SEEDS) for (const [k, s] of Object.entries(r.sources)) { const f = `${STORE}/src/${id}/${k}_${seed}.wav`, said = `${f}.txt`; if (!existsSync(f) || !existsSync(said) || readFileSync(said, 'utf8') !== s.prompt) console.log([seed, id, k, s.secs, s.kind, s.prompt, f].join('\t')); } } }
else if (cmd === 'make') { let bad = 0; for (const id of games) { try { make(id); } catch (e) { bad++; console.log(`${id}: ${e.message}`); } cache.clear(); } process.exit(bad ? 1 : 0); }
else console.log('check | orders | make');
