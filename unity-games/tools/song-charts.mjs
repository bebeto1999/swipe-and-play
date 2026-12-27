// node unity-games/tools/song-charts.mjs <Game> <folder of the Unity project> : the songs of Shell/<Game>.json ("songs") -> Assets/Games/<Game>/<Game>.Songs.cs
// Beside each song lies its list (<song>.json: drum hits, sung words, parts, all in beats). The list knows drums and voice only, so every quarter of a beat is
// measured here as well: how much new sound begins there (spectral flux, against the song's own middle). A game may put something only where one hears something.
import { spawnSync } from 'node:child_process'; import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const [game, root] = process.argv.slice(2), shell = path.join(root, 'Shell'), R = 22050, W = 1024, H = 110;
const ffmpeg = createRequire(import.meta.url)('ffmpeg-static');
const cos = new Float32Array(W), sin = new Float32Array(W), win = new Float32Array(W); for (let i = 0; i < W; i++) { cos[i] = Math.cos(2 * Math.PI * i / W); sin[i] = Math.sin(2 * Math.PI * i / W); win[i] = .5 - .5 * cos[i]; }
function fft(re, im) { for (let i = 1, k = 0; i < W; i++) { let bit = W >> 1; for (; k & bit; bit >>= 1) k ^= bit; k ^= bit; if (i < k) { [re[i], re[k]] = [re[k], re[i]]; [im[i], im[k]] = [im[k], im[i]]; } } for (let len = 2; len <= W; len <<= 1) { const st = W / len; for (let i = 0; i < W; i += len) for (let k = 0; k < len / 2; k++) { const c = cos[k * st], s = -sin[k * st], a = i + k, d = a + len / 2, tr = re[d] * c - im[d] * s, ti = re[d] * s + im[d] * c; re[d] = re[a] - tr; im[d] = im[a] - ti; re[a] += tr; im[a] += ti; } } }
function fresh(file) {
  const got = spawnSync(ffmpeg, ['-loglevel', 'error', '-i', file, '-ac', '1', '-ar', String(R), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 }), x = new Float32Array(got.stdout.buffer.slice(got.stdout.byteOffset, got.stdout.byteOffset + got.stdout.length));
  const n = Math.floor((x.length - W) / H), flux = new Float32Array(n); let prev = null;
  for (let f = 0; f < n; f++) { const re = new Float32Array(W), im = new Float32Array(W); for (let i = 0; i < W; i++) re[i] = x[f * H + i] * win[i]; fft(re, im); const m = new Float32Array(256); let s = 0; for (let k = 3; k < 256; k++) { m[k] = Math.log(1 + 30 * Math.hypot(re[k], im[k])); if (prev) s += Math.max(0, m[k] - prev[k]); } prev = m; flux[f] = s; }
  const mid = [...flux].sort((a, b) => a - b)[n >> 1] || 1;
  return (t, w = .03) => { let best = 0, at = 0; for (let f = Math.max(1, Math.ceil(((t - w) * R - W * .62) / H)); f <= ((t + w) * R - W * .62) / H && f < n; f++) { const v = (flux[f - 1] + flux[f] + (flux[f + 1] || 0)) / 3; if (v > best) { best = v; at = (f * H + W * .62) / R - t; } } return [best / mid, at * 1000]; };
}
const names = JSON.parse(fs.readFileSync(path.join(shell, game + '.json'), 'utf8')).songs, out = [];
for (const rel of names) {
  const j = JSON.parse(fs.readFileSync(path.join(shell, rel.replace('.mp3', '.json')), 'utf8')), hear = fresh(path.join(shell, rel)), end = j.end, Q = end * 4, B = 60 / j.bpm;
  const low = Array(Q).fill(0), high = Array(Q).fill(0), note = Array(Q).fill(0); for (const h of j.hits) { const q = Math.round(h.b * 4); if (q >= 0 && q < Q) { low[q] = Math.max(low[q], h.low); high[q] = Math.max(high[q], h.high); } }
  const all = []; for (let q = 0; q < Q; q++) { const [v, ms] = hear(j.first + q / 4 * B); note[q] = v; if (low[q] > .5 || high[q] > .7) all.push(ms); }
  const digit = (v) => (v <= .04 ? '.' : String(Math.min(9, Math.round(v * 9)))), dig = (v) => (v < .6 ? '.' : String(Math.min(9, Math.round(v * 1.5)))); all.sort((a, b) => a - b);
  const sung = j.sung.filter((s) => s.b < end).map((s) => [Math.round(s.b * 4), Math.max(1, Math.round(s.len * 4)), s.high]), words = j.words.filter((s) => s.b < end).map((s) => [Math.round(s.b * 4), Math.max(1, Math.round(s.len * 4)), s.w]);
  const quiet = sung.filter(([q]) => q >= 0 && note[q] < 1.3 && low[q] < .3 && high[q] < .4).length;
  console.log(rel.padEnd(26), 'hits', j.hits.length, 'of them heard on the grid', j.hits.filter((h) => h.b < end && h.b >= 0 && hear(j.first + h.b * B)[0] > 1.4).length, 'half of the clear ones begin', all[all.length >> 1]?.toFixed(0), 'ms from it; sung', sung.length, 'of them without a clear start', quiet);
  const lines = (a) => a.join('');
  out.push(`            new("${j.name}", ${j.bpm}f, ${(+j.first.toFixed(5))}f, ${end}, "${j.parts.filter((p) => p.at < end).map((p) => `${p.at}:${p.kind}:${p.energy}`).join(' ')}",\n                "${lines(low.map(digit))}",\n                "${lines(high.map(digit))}",\n                "${lines(note.map(dig))}",\n                "${sung.map((s) => s.join(':')).join(' ')}",\n                "${words.map((s) => s.join(':')).join(' ')}"),`);
}
fs.writeFileSync(path.join(root, 'Assets', 'Games', game, `${game}.Songs.cs`), `namespace Sap
{
    /// <summary>The songs of this game as lists, written by tools/song-charts.mjs from the lists beside the songs. Do not change by hand. Per song: name, beats a minute, second of beat 0,
    /// beat where the next song takes over, parts (beat:kind:energy), then for every quarter of a beat the kick, the snare and hats, and how much new sound begins (each 1 to 9, "." for
    /// nothing), the sung notes (quarter:length:height 0 to 3) and the sung words.</summary>
    public sealed partial class ${game}
    {
        static readonly Sung[] SONGS =
        {
${out.join('\n')}
        };
    }
}
`);
console.log('written', (fs.statSync(path.join(root, 'Assets', 'Games', game, `${game}.Songs.cs`)).size / 1024).toFixed(1), 'KB');
