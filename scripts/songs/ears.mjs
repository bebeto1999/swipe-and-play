// What cut.mjs and measure.mjs hear with: ffmpeg, and three models of C:/Dev/Ace Step's engine (beats, voice apart from the band, when each word is
// sung), always on the processor: the graphics card belongs to the recordings. Each answer is kept beside the takes (a song's bytes name it), because
// the voice of one song takes a minute or two. It waits while the computer has too little free memory: a recording may be running.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';

const FFMPEG = createRequire(import.meta.url)('ffmpeg-static');
const ENGINE = 'C:/Dev/Ace Step/engine/audiocpp_cli.exe';
const MODELS = 'C:/Dev/SwipeAndPlay-unity/audio-models';
export const TAKES = process.env.SONGS_OUT ?? 'C:/Dev/Ace Step/output/maker-songs';
const KEPT = path.join(TAKES, 'heard');
const NEEDS = { sep: 4e9, midi: 1.5e9, align: 3e9 }; // bytes

// Below everything else on this computer; the programs started from here take it over.
os.setPriority(os.constants.priority.PRIORITY_BELOW_NORMAL);

export function ffmpeg(args, input) {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-nostdin', '-y', ...args.map(String)], { input, maxBuffer: 1e9 });
  if (r.status !== 0) throw new Error(`ffmpeg: ${r.stderr.toString().trim().split('\n').slice(-3).join(' ')}`);
  return r;
}

/** A sound file as numbers, one channel. */
export function samples(file, rate = 44100, filter = 'anull') {
  const out = ffmpeg(['-v', 'error', '-i', file, '-af', filter, '-ac', 1, '-ar', rate, '-f', 'f32le', '-']).stdout;
  return new Float32Array(out.buffer.slice(out.byteOffset, out.byteOffset + (out.length & ~3)));
}

const RAW = (rate) => ['-f', 'f32le', '-ar', rate, '-ac', 1, '-i', '-'];
const bytes = (x) => Buffer.from(x.buffer, x.byteOffset, x.byteLength);
export function saveWav(file, x, rate = 44100) { ffmpeg(['-v', 'error', ...RAW(rate), '-c:a', 'pcm_s16le', file], bytes(x)); }

/** How loud it is as a whole, in LUFS. */
export function loudness(x, rate = 44100) {
  const text = ffmpeg([...RAW(rate), '-af', 'ebur128', '-f', 'null', '-'], bytes(x)).stderr.toString();
  return Number(text.match(/I:\s+(-?[\d.]+|-inf) LUFS/g).pop().match(/-?[\d.]+|-inf/)[0].replace('-inf', '-99'));
}
export function saveMp3(file, x, rate, filter) { ffmpeg(['-v', 'error', ...RAW(rate), '-af', filter, '-map_metadata', -1, '-b:a', '64k', file], bytes(x)); }

const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
function engine(task, args) {
  for (let i = 0; os.freemem() < NEEDS[task]; i++) {
    if (i % 12 === 0) console.log(`waiting for memory: ${(os.freemem() / 1e9).toFixed(1)} GB free, ${task} needs ${NEEDS[task] / 1e9}`);
    sleep(5000);
  }
  const r = spawnSync(ENGINE, ['--task', task, ...args, '--backend', 'cpu', '--threads', '4'], { cwd: path.dirname(ENGINE), encoding: 'utf8', maxBuffer: 1e8 });
  if (r.status !== 0) throw new Error(`${task}: ${`${r.stdout ?? ''}${r.stderr ?? ''}`.trim().split('\n').slice(-2).join(' ').slice(0, 300)}`);
  return r.stdout + r.stderr;
}

/** The folder where the answers about this file are kept. */
function folder(file) {
  const dir = path.join(KEPT, `${path.basename(file).replace(/\.\w+$/, '')}-${createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 8)}`);
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** Every beat, and those that begin a bar, in seconds (the model answers in steps of 20 ms). */
export function beatsOf(file) {
  const dir = folder(file), out = path.join(dir, 'beats.json'), wav = path.join(dir, 'in.wav');
  if (!existsSync(out)) {
    ffmpeg(['-v', 'error', '-i', file, '-ar', 44100, '-ac', 2, wav]);
    const text = engine('midi', ['--family', 'beat_this', '--model', `${MODELS}/beat_this-final0.gguf`, '--audio', wav, '--out', path.join(dir, 'artifact.json'), '--request-option', 'output_format=json']);
    const { beats, downbeats } = JSON.parse(text.match(/\{"schema".*\}/)[0]).data;
    writeFileSync(out, JSON.stringify({ beats, downbeats }));
    for (const f of [wav, path.join(dir, 'artifact.json')]) rmSync(f, { force: true });
  }
  return JSON.parse(readFileSync(out, 'utf8'));
}

/** The voice and the drums alone, as files. A minute or two for a song. */
export function partsOf(file) {
  const dir = folder(file), vocals = path.join(dir, 'vocals.flac'), drums = path.join(dir, 'drums.flac');
  if (!existsSync(vocals)) {
    const wav = path.join(dir, 'in.wav'), tmp = path.join(dir, 'parts');
    mkdirSync(tmp, { recursive: true });
    ffmpeg(['-v', 'error', '-i', file, '-ar', 44100, '-ac', 2, wav]);
    engine('sep', ['--family', 'htdemucs', '--model', `${MODELS}/htdemucs-q8_0.gguf`, '--audio', wav, '--out-dir', tmp]);
    ffmpeg(['-v', 'error', '-i', path.join(tmp, 'drums.wav'), '-ac', 1, drums]);
    ffmpeg(['-v', 'error', '-i', path.join(tmp, 'vocals.wav'), '-ac', 1, `${vocals}.tmp.flac`]);
    renameSync(`${vocals}.tmp.flac`, vocals);
    rmSync(tmp, { recursive: true }); rmSync(wav);
  }
  return { vocals, drums };
}

/** When each word is sung, by line of the lyrics: [{ line, words: [{ word, from, to }] }]. It is given the words, so it finds times, not mistakes. */
export function wordsOf(file, lyrics) {
  const lines = lyrics.split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('['));
  const text = lines.join(' ');
  const dir = folder(file), out = path.join(dir, `words-${createHash('sha256').update(text).digest('hex').slice(0, 8)}.json`);
  if (!existsSync(out)) {
    const wav = path.join(dir, 'voice16.wav');
    ffmpeg(['-v', 'error', '-i', partsOf(file).vocals, '-ar', 16000, '-ac', 1, wav]);
    const said = engine('align', ['--family', 'qwen3_forced_aligner', '--model', `${MODELS}/qwen3-forced-aligner-0.6b-q8_0.gguf`, '--audio', wav, '--text', text, '--language', 'English', '--words-out', `${out}.tmp`]);
    const raw = existsSync(`${out}.tmp`) ? readFileSync(`${out}.tmp`, 'utf8') : '';
    const list = /^\s*[[{]/.test(raw) ? JSON.parse(raw) : JSON.parse(said.match(/word_timestamps=(\[.*\])/)[1]);
    writeFileSync(out, JSON.stringify((list.words ?? list).map((w) => ({ word: w.word, from: w.start_sample / 16000, to: w.end_sample / 16000 }))));
    for (const f of [wav, `${out}.tmp`]) rmSync(f, { force: true });
  }
  const words = JSON.parse(readFileSync(out, 'utf8'));
  let k = 0;
  return lines.map((line) => { const n = line.split(/\s+/).length; k += n; return { line, words: words.slice(k - n, k) }; });
}

/** Sound that is numbers already, filtered and in another rate if asked. */
export function filtered(x, rate, filter, to = rate) {
  const out = ffmpeg(['-v', 'error', ...RAW(rate), '-af', filter, '-ar', to, '-f', 'f32le', '-'], bytes(x)).stdout;
  return new Float32Array(out.buffer.slice(out.byteOffset, out.byteOffset + (out.length & ~3)));
}

/** Steps a second of `levels`. */
export const FPS = 11025 / 110;
/** The level in dB of six bands and of all together, a hundred times a second: what the loop finder of unity-games/sounds/tracks.mjs hears. `ear` is the same as loudness meters weigh it: a deep drum counts less than it does in `all`. */
export function levels(x, rate = 44100) {
  const bands = [[40, 130], [130, 300], [300, 700], [700, 1500], [1500, 3000], [3000, 5200]].map(([a, b]) => filtered(x, rate, `highpass=f=${a},lowpass=f=${b}`, 11025));
  const n = Math.floor(bands[0].length / 110);
  const E = bands.map((b) => Float64Array.from({ length: n }, (_, k) => { let s = 0; for (let i = 0; i < 110; i++) s += b[k * 110 + i] ** 2; return 10 * Math.log10(s / 110 + 1e-7); }));
  const k = filtered(x, rate, 'highpass=f=60,treble=f=1700:g=4:width_type=q:w=0.7', 11025);
  const ear = Float64Array.from({ length: n }, (_, j) => { let s = 0; for (let i = 0; i < 110; i++) s += (k[j * 110 + i] || 0) ** 2; return 10 * Math.log10(s / 110 + 1e-9); });
  return { E, ear, all: Float64Array.from({ length: n }, (_, k) => 10 * Math.log10(E.reduce((s, b) => s + 10 ** (b[k] / 10), 0) + 1e-9)) };
}

export const middle = (list) => { const s = [...list].sort((a, b) => a - b); return s[s.length >> 1]; };

/** How even a round of the loop is, from the level of its steps: the longest hole (seconds), the quietest two seconds and the loudest 0.4 (dB beside the middle). */
export function evenness({ all, ear }, first, last) {
  all = all.slice(first, last); ear = ear.slice(first, last);
  const n = all.length, mid = middle(all), at = (k) => all[k % n]; // the loop goes round, so a stretch may too
  let hole = 0;
  for (let k = 0, run = 0; k < 2 * n; k++) { run = at(k) < mid - 12 ? run + 1 : 0; hole = Math.max(hole, Math.min(run, n)); }
  const mean = (from, len) => { let s = 0; for (let i = 0; i < len; i++) s += at(from + i); return s / len; };
  const power = (from, len) => { let s = 0; for (let i = 0; i < len; i++) s += 10 ** (ear[(from + i) % n] / 10); return 10 * Math.log10(s / len); };
  const stretches = Array.from({ length: Math.floor(n / 5) }, (_, k) => power(k * 5, 40)), usual = middle(stretches);
  let quiet = 0;
  for (let k = 0; k < n; k += 20) quiet = Math.min(quiet, mean(k, 200) - mid);
  return { hole: hole / FPS, quiet, loud: Math.max(...stretches) - usual };
}

/** How sharply the sound rises, every 5 ms: low drums and high ones. Where that is most, something is struck. */
export const RISES = 200;
export function rises(x, rate = 44100) {
  const parts = [[40, 200], [1500, 5000]].map(([a, b]) => {
    const y = filtered(x, rate, `highpass=f=${a},lowpass=f=${b}`, 16000), n = Math.floor(y.length / 80);
    const e = Float64Array.from({ length: n }, (_, k) => { let s = 0; for (let i = 0; i < 80; i++) s += y[k * 80 + i] ** 2; return Math.sqrt(s / 80); });
    const r = e.map((v, k) => (k < 2 ? 0 : Math.max(0, v - e[k - 2]))), top = [...r].sort((p, q) => p - q)[Math.floor(n * 0.98)] || 1;
    return r.map((v) => Math.min(1, v / top));
  });
  return parts[0].map((v, k) => v + parts[1][k]);
}
