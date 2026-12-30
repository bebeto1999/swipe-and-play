// Where a looped track jumps back: node unity-games/sounds/joins.mjs [--write] [id ...]
// The file goes on for 0.25 s after `to` with the same sound as after `from`, so the jump may stand anywhere in there. At `to` itself the crossfade is not quite
// over (the limiter of tracks.mjs delays the sound by 5 ms, some browsers add up to 50 ms more): 29 of 76 tracks clicked once per round (2026-12-29).
// joinAt() looks for the place, 60 to 180 ms later, where both sides are most alike sample by sample. Measured, not heard.
import { spawnSync } from 'node:child_process'; import { readFileSync, writeFileSync } from 'node:fs'; import { createRequire } from 'node:module'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const HERE = path.dirname(fileURLToPath(import.meta.url)), MUSIC = path.resolve(HERE, '..', '..', 'apps', 'games', 'music'), FF = createRequire(import.meta.url)('ffmpeg-static'), SR = 44100;
export const decode = (f) => { const r = spawnSync(FF, ['-v', 'error', '-i', f, '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1e9 }).stdout; return new Float32Array(r.buffer.slice(r.byteOffset, r.byteOffset + (r.length >> 2) * 4)); };
/** The jump at `to` + o against the usual unrest of the sound there, in dB: over 3 stands out. */
export function click(x, from, to, o) {
  const a = Math.round((from + o) * SR), b = Math.round((to + o) * SR), y = [...x.subarray(b - 1500, b), ...x.subarray(a, a + 1500)], d = []; for (let i = 2; i < y.length; i++) d.push(Math.abs(y[i] - 2 * y[i - 1] + y[i - 2]));
  const rest = [...d.slice(0, 1480), ...d.slice(1520)].sort((m, n) => m - n); return 20 * Math.log10((Math.max(...d.slice(1494, 1504)) + 1e-7) / (rest[Math.floor(rest.length * 0.98)] + 1e-7));
}
/** The best shift in seconds for from and to; low and high say where to look. */
export function joinAt(x, from, to, low = 0.06, high = 0.18) {
  const A = Math.round(from * SR), B = Math.round(to * SR), W = 24, e = []; const lo = Math.round(low * SR), hi = Math.min(Math.round(high * SR), x.length - B - W - 2200); if (hi <= lo) return low;
  for (let o = lo; o < hi; o++) { let s = 0; for (let i = -W; i <= W; i++) { const u = x[A + o + i] - x[B + o + i]; s += u * u + (i ? 0 : 60 * u * u); } e.push([s, o]); }
  e.sort((m, n) => m[0] - n[0]); let best = [1e9, lo]; for (const [, o] of e.slice(0, 40)) { const c = Math.max(...[-1, 0, 1].map((k) => click(x, from, to, (o + k) / SR))); if (c < best[0]) best = [c, o]; } return best[1] / SR;
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const file = path.join(MUSIC, 'tracks.json'), t = JSON.parse(readFileSync(file, 'utf8')), write = process.argv.includes('--write'), only = process.argv.slice(2).filter((a) => a[0] !== '-'); let was = 0, is = 0, n = 0;
  for (const id of only.length ? only : Object.keys(t)) {
    const v = t[id], x = decode(path.join(MUSIC, 'tracks', `${id}.mp3`)), room = x.length / SR - v.to, before = click(x, v.from, v.to, 0); n++; if (before > 3) was++;
    if (room < 0.17) { console.log(id.padEnd(13), `already moved (${room.toFixed(2)} s left), ${before.toFixed(1)} dB`); if (before > 3) is++; continue; }
    const o = joinAt(x, v.from, v.to, room < 0.24 ? 0.01 : 0.06, room - 0.07), after = click(x, v.from, v.to, o); if (after > 3) is++; if (before > 3 || after > 0) console.log(id.padEnd(13), `click ${before.toFixed(1)} dB -> ${after.toFixed(1)} dB, ${(o * 1000).toFixed(0)} ms later`);
    v.from = +(v.from + o).toFixed(5); v.to = +(v.to + o).toFixed(5);
  }
  console.log(n, 'tracks, over 3 dB before', was, 'after', is); if (write) { const keys = Object.keys(t).sort(); writeFileSync(file, `{\n${keys.map((k) => ` ${JSON.stringify(k)}: ${JSON.stringify(t[k])}`).join(',\n')}\n}\n`); console.log('written'); }
}
