// From two takes of a track to one seamless loop: node unity-games/sounds/tracks.mjs [id ...]; id:72 takes that take and no other
// For each take: its real tempo near the one asked for, how even it is, silence, holes and vocals of the arrangement left out; the best whole number of bars whose
// end sounds like its beginning; the better take goes to apps/games/music/tracks/<id>.mp3 (-16 LUFS, 64 kbit/s) and tracks.json. Measured, not heard.
import { spawnSync } from 'node:child_process'; import { existsSync, readFileSync, readdirSync, unlinkSync, writeFileSync } from 'node:fs'; import { createRequire } from 'node:module'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { decode, joinAt } from './joins.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url)), MUSIC = path.resolve(HERE, '..', '..', 'apps', 'games', 'music'), SRC = 'C:/Dev/SwipeAndPlay-unity/sounds/music', FF = createRequire(import.meta.url)('ffmpeg-static'), SR = 44100, A = 11025, H = 110, FPS = A / H;
const rd = (f, af, sr) => { const r = spawnSync(FF, ['-v', 'error', '-i', f, '-af', af, '-ac', '1', '-ar', String(sr), '-f', 'f32le', '-'], { maxBuffer: 1e9 }).stdout; return new Float32Array(r.buffer.slice(r.byteOffset, r.byteOffset + r.length)); };
const asked = {}; for (const f of readdirSync(HERE).filter((v) => v.endsWith('.json'))) { const r = JSON.parse(readFileSync(path.join(HERE, f), 'utf8')); if (r.music) asked[f.slice(0, -5)] = r.music.bpm; }
for (const l of readFileSync(path.join(HERE, 'music-own.txt'), 'utf8').split(/\r?\n/)) if (l && l[0] !== '#') asked[l.split(' | ')[0]] = +l.match(/(\d+) BPM/)[1];

function take(f, bpm0) {
  const x = rd(f, 'anull', SR), F = [[40, 130], [130, 300], [300, 700], [700, 1500], [1500, 3000], [3000, 5200]].map(([a, b]) => rd(f, `highpass=f=${a},lowpass=f=${b}`, A)); const m = Math.floor(F[0].length / H);
  const E = F.map((b) => Float64Array.from({ length: m }, (_, k) => { let s = 0; for (let i = 0; i < H; i++) s += b[k * H + i] ** 2; return 10 * Math.log10(s / H + 1e-7); })); const all = Float64Array.from({ length: m }, (_, k) => 10 * Math.log10(E.reduce((s, b) => s + 10 ** (b[k] / 10), 0) + 1e-9));
  let end = m; while (end > 60 && all[end - 1] < -42) end--; end -= 10; // the fall to silence at the end is no part of it
  // tempo: how well the rises of all bands repeat after one beat, two and four, near the tempo asked for (or half or twice of it: the bars stay the same)
  const on = Float64Array.from({ length: end }, (_, k) => (k < 2 ? 0 : E.reduce((s, b) => s + Math.max(0, b[k] - b[k - 2]), 0))); const mean = on.reduce((a, b) => a + b, 0) / end; let best = [0, bpm0];
  const rises = (bpm) => { const L = (60 / bpm) * FPS; let c = 0; for (const q of [4, 8, 16]) { const d = L * q, i0 = Math.floor(d), g = d - i0; let s = 0, n = 0; for (let k = 0; k + i0 + 1 < end; k++) { s += (on[k] - mean) * ((on[k + i0] - mean) * (1 - g) + (on[k + i0 + 1] - mean) * g); n++; } c += s / Math.max(1, n); } return c; };
  for (let bpm = bpm0 * 0.94; bpm <= bpm0 * 1.06; bpm += 0.05) { const c = rises(bpm); if (c > best[0]) best = [c, bpm]; }
  // a take does not always keep to the tempo asked for (72 to 126 % were seen): a tempo further off is taken when it fits clearly better, or the loop holds no whole bars
  let far = [0, 0]; for (let bpm = bpm0 * 0.7; bpm <= bpm0 * 1.42; bpm += 0.05) { const c = rises(bpm); if (c > far[0]) far = [c, bpm]; } if (far[0] > best[0] * 1.3) best = far;
  const bpm = best[1], strong = best[0] / 3 / (on.reduce((s, v) => s + (v - mean) ** 2, 0) / end + 1e-9), beat = (60 / bpm) * FPS;
  // holes: places where everything stops for more than 0.3 s (short rests of a plucked tune are music); each costs 4 a second, added up in `gone`
  const usual = [...all.slice(0, end)].sort((a, b) => a - b)[end >> 1], gone = new Float64Array(m + 1); for (let k = 0, a = -1; k <= m; k++) { if (k < m && all[k] < usual - 12) { if (a < 0) a = k; } else if (a >= 0) { if (k - a > 0.3 * FPS) for (let i = a; i < k; i++) gone[i + 1] = 4 / FPS; a = -1; } } for (let k = 0; k < m; k++) gone[k + 1] += gone[k];
  const w = Math.round(1.2 * FPS), w2 = Math.round(FPS); let loop = null;
  for (let bars = 6; bars <= 26; bars++) { const L0 = bars * 4 * beat; if (L0 < 18 * FPS || L0 > end - 25) continue; for (let R = 20; R + L0 + 3 < end; R += 3) for (let d = -4; d <= 4; d += 2) { const e = Math.round(R + L0 + d); if (e > end - 4) continue; let s = 0, c = 0; for (let q = -Math.min(w, R - 1); q < w2; q += 3) { if (e + q >= end) break; for (const b of E) { s += Math.abs(b[R + q] - b[e + q]); c++; } } s /= c; const cost = s + (Math.max(0, 26 * FPS - L0) / FPS) * 0.05 + (bars % 4 ? (bars % 2 ? 2 : 0.7) : 0) + gone[Math.min(m, e)] - gone[R]; if (!loop || cost < loop.cost) loop = { cost, s, R, e, bars, holes: (gone[Math.min(m, e)] - gone[R]) / 4 }; } }
  if (!loop) return null;
  let quiet = 0; const mid = [...all.slice(loop.R, loop.e)].sort((a, b) => a - b)[Math.floor((loop.e - loop.R) / 2)]; for (let k = loop.R; k + 200 < loop.e; k += 20) { let s = 0; for (let i = 0; i < 200; i++) s += all[k + i]; quiet = Math.min(quiet, s / 200 - mid); } // the quietest two seconds of the loop
  return { x, bpm, strong, loop, quiet, cost: loop.cost + Math.max(0, -quiet - 3) * 0.35 + Math.max(0, 0.3 - strong) * 4 + Math.abs(bpm / bpm0 - 1) * 10 };
}
const file = path.join(MUSIC, 'tracks.json'), tracks = JSON.parse(readFileSync(file, 'utf8')); const ids = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(asked);
for (const word of ids) {
  const [id, only] = word.split(':');
  const takes = readdirSync(SRC).filter((f) => new RegExp(`^${id}_${only || '\\d+'}\\.wav$`).test(f)).map((f) => ({ f, ...take(path.join(SRC, f), asked[id]) })).filter((t) => t.loop).sort((a, b) => a.cost - b.cost); if (!takes.length) { console.log(id, 'no take'); continue; }
  const { x, loop: best, bpm, f } = takes[0]; let R = Math.round((best.R / FPS) * SR); const e0 = Math.round((best.e / FPS) * SR); let top = [-2, 0];
  for (let d = -1800; d <= 1800; d += 3) { let c = 0, p = 0, q = 0; for (let i = -6000; i < 6000; i += 6) { const u = x[R + i] || 0, z = x[e0 + d + i] || 0; c += u * z; p += u * u; q += z * z; } const k = c / Math.sqrt(p * q + 1e-9); if (k > top[0]) top = [k, d]; }
  const u = top[0] > 0.6, e = e0 + (top[0] > 0.3 ? top[1] : 0), X = Math.round((u ? 0.012 : 0.03) * SR), N = Math.min(x.length, e + Math.round(0.25 * SR)), y = new Float32Array(e + Math.round(0.25 * SR)); y.set(x.subarray(0, N));
  for (let i = 0; i < X; i++) { const g = (i + 1) / X, a = u ? 1 - g : Math.cos((g * Math.PI) / 2), b = u ? g : Math.sin((g * Math.PI) / 2); y[e - X + i] = x[e - X + i] * a + (x[R - X + i] || 0) * b; } for (let i = e; i < y.length; i++) y[i] = x[R + i - e] || 0;
  let s1 = 0, sa = 0; for (let i = 0; i < 2 * SR; i++) s1 += x[i] * x[i]; for (let i = R; i < e; i++) sa += x[i] * x[i]; const start = 10 * Math.log10(s1 / (2 * SR) + 1e-12) - 10 * Math.log10(sa / (e - R)) < -4 ? R / SR : 0;
  const raw = path.join(SRC, `${id}.f32`), mp3 = path.join(MUSIC, 'tracks', `${id}.mp3`); writeFileSync(raw, Buffer.from(y.buffer)); const lu = spawnSync(FF, ['-hide_banner', '-f', 'f32le', '-ar', String(SR), '-ac', '1', '-i', raw, '-af', 'ebur128', '-f', 'null', '-']).stderr.toString(); const I = +lu.match(/I:\s+(-?[\d.]+) LUFS/g).pop().match(/-?[\d.]+/)[0];
  spawnSync(FF, ['-v', 'error', '-y', '-f', 'f32le', '-ar', String(SR), '-ac', '1', '-i', raw, '-af', `volume=${(-16 - I).toFixed(2)}dB,alimiter=limit=0.89:level=false`, '-map_metadata', '-1', '-b:a', '64k', mp3]); unlinkSync(raw);
  const later = joinAt(decode(mp3), R / SR, e / SR); // the quietest place to jump back, after the crossfade: joins.mjs
  tracks[id] = { start: +start.toFixed(4), from: +(R / SR + later).toFixed(5), to: +(e / SR + later).toFixed(5) }; const warn = [best.s > 4.5 ? 'the seam may be heard' : '', takes[0].quiet < -9 ? `a quiet place of ${takes[0].quiet.toFixed(0)} dB` : '', takes[0].strong < 0.12 ? 'no clear beat' : '', best.holes > 0.35 ? `silent for ${best.holes.toFixed(1)} s in all` : ''].filter(Boolean).join('; ');
  console.log(id.padEnd(13), f.replace(/^.*_|\.wav/g, ''), `${bpm.toFixed(1)} BPM (asked ${asked[id]})`, `loop ${((e - R) / SR).toFixed(1)} s, ${best.bars} bars, seam ${best.s.toFixed(1)} dB, wave ${top[0].toFixed(2)}, quietest ${takes[0].quiet.toFixed(1)}, beat ${takes[0].strong.toFixed(2)}`, takes[1] ? `| other take ${takes[1].cost.toFixed(1)} against ${takes[0].cost.toFixed(1)}` : '', `${Math.round(readFileSync(mp3).length / 1024)} KB`, warn ? `<-- ${warn}` : '');
}
if (!process.env.DRY) { const keys = Object.keys(tracks).sort(); writeFileSync(file, `{\n${keys.map((k) => ` ${JSON.stringify(k)}: ${JSON.stringify(tracks[k])}`).join(',\n')}\n}\n`); }
