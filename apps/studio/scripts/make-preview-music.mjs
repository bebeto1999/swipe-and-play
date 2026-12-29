/**
 * The preview editor's music library (part 5a, 2026-12-09): six short tracks MADE HERE, in code, by this script.
 * No sample, loop or sound comes from anywhere else: every note is a sine, saw, square or triangle wave or seeded
 * noise computed below, so the tracks are ours and free to use (public/preview-music/NOTICE.txt).
 *
 *   node apps/studio/scripts/make-preview-music.mjs [--out <dir>]
 *
 * Writes <id>.mp3 (mono, 44.1 kHz, 64 kb/s, loudness evened to about -16 LUFS) into apps/studio/public/preview-music/
 * (and the same at -24 LUFS into its quiet/, for the previews in the feed), and prints each track's length, loudness, bytes and SHA-256 for `PREVIEW_MUSIC` in packages/shared/src/preview.ts
 * (apps/studio/test/preview-music.test.ts holds the committed files and that list equal). The noise is seeded, so a
 * run gives the same sound; the MP3 bytes depend on the encoder (ffmpeg-static from node_modules), so a new encoder
 * means new hashes: run it, then copy the printed lines.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const FFMPEG = require('ffmpeg-static');
const SR = 44100;
const TARGET_LUFS = -16;
/** The set under the feed's previews (`quiet/`): iPhones ignore a page's volume, so the level is in the file (2026-12-29). `PREVIEW_MUSIC_REF_LUFS` at half volume. */
const QUIET_LUFS = -24;
const here = fileURLToPath(new URL('.', import.meta.url));
const outArg = process.argv.indexOf('--out');
const OUT = outArg > 0 ? process.argv[outArg + 1] : join(here, '..', 'public', 'preview-music');

// ---------- the instruments ----------

const midi = (n) => 440 * 2 ** ((n - 69) / 12);
function rng(seed) { let s = seed >>> 0; return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296 * 2 - 1; }; }
const lpA = (fc) => 1 - Math.exp((-2 * Math.PI * fc) / SR);
const saw = (ph) => 2 * (ph - Math.floor(ph + 0.5));
const square = (ph, duty = 0.5) => (ph - Math.floor(ph) < duty ? 1 : -1);
const tri = (ph) => 1 - 4 * Math.abs(ph - Math.floor(ph + 0.5));

class Track {
  constructor(bpm, bars, seed) {
    this.bpm = bpm; this.bars = bars; this.beat = 60 / bpm;
    this.seconds = bars * 4 * this.beat;
    this.buf = new Float32Array(Math.ceil((this.seconds + 0.01) * SR));
    this.noise = rng(seed);
  }
  at(bar, beat) { return (bar * 4 + beat) * this.beat; }
  /** Adds a voice: fn(t, i) for each sample of `dur` seconds from `start` (cut at the track's end: a clean loop point). */
  add(start, dur, fn) {
    const i0 = Math.round(start * SR), n = Math.round(dur * SR);
    for (let i = 0; i < n && i0 + i < this.buf.length; i++) this.buf[i0 + i] += fn(i / SR, i);
  }
  kick(start, gain = 0.9, deep = false) {
    const len = deep ? 0.6 : 0.35;
    let ph = 0;
    this.add(start, len, (t) => {
      const f = (deep ? 38 : 45) + (deep ? 90 : 75) * Math.exp(-t * 28);
      ph += f / SR;
      return Math.sin(2 * Math.PI * ph) * Math.exp(-t * (deep ? 6 : 9)) * gain;
    });
  }
  snare(start, gain = 0.45) {
    let lp = 0, ph = 0;
    this.add(start, 0.22, (t) => {
      const n = this.noise(); lp += lpA(1800) * (n - lp);
      ph += 185 / SR;
      return ((n - lp) * 0.8 * Math.exp(-t * 16) + Math.sin(2 * Math.PI * ph) * 0.35 * Math.exp(-t * 30)) * gain;
    });
  }
  hat(start, gain = 0.12, open = false) {
    let lp = 0;
    this.add(start, open ? 0.25 : 0.06, (t) => {
      const n = this.noise(); lp += lpA(7000) * (n - lp);
      return (n - lp) * Math.exp(-t * (open ? 14 : 60)) * gain;
    });
  }
  crash(start, gain = 0.18) {
    let lp = 0;
    this.add(start, 2, (t) => { const n = this.noise(); lp += lpA(5000) * (n - lp); return (n - lp) * Math.exp(-t * 2.2) * gain; });
  }
  /** A filtered saw or square with an envelope: bass, pads, brass, plucks. */
  synth(start, dur, note, o = {}) {
    const { wave = 'saw', gain = 0.2, attack = 0.005, release = 0.08, cutoff = 1800, env = 0, envDecay = 8, detune = 0, duty = 0.5, vibrato = 0 } = o;
    const f = midi(note);
    let p1 = 0, p2 = 0.37, lp = 0, lp2 = 0;
    const osc = (ph) => (wave === 'saw' ? saw(ph) : wave === 'square' ? square(ph, duty) : wave === 'tri' ? tri(ph) : Math.sin(2 * Math.PI * ph));
    this.add(start, dur + release, (t) => {
      const vib = vibrato ? 1 + 0.004 * Math.sin(2 * Math.PI * 5.5 * t) * Math.min(1, t * 2) : 1;
      p1 += (f * vib * (1 + detune)) / SR; p2 += (f * vib * (1 - detune)) / SR;
      const x = detune ? (osc(p1) + osc(p2)) / 2 : osc(p1);
      const fc = Math.min(SR * 0.45, cutoff * (1 + env * Math.exp(-t * envDecay)));
      const a = lpA(fc);
      lp += a * (x - lp); lp2 += a * (lp - lp2);
      const amp = t < attack ? t / attack : t < dur ? 1 : Math.max(0, 1 - (t - dur) / release);
      return lp2 * amp * gain;
    });
  }
  /** A bell or electric piano: sines with a bright first moment and a long fade. */
  bell(start, dur, note, gain = 0.18, decay = 2.5) {
    const f = midi(note);
    this.add(start, dur, (t) => {
      const e = Math.exp(-t * decay) * Math.min(1, t / 0.004);
      return (Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(2 * Math.PI * 2 * f * t) * Math.exp(-t * 6) + 0.12 * Math.sin(2 * Math.PI * 3.01 * f * t) * Math.exp(-t * 9)) * e * gain;
    });
  }
  chord(start, dur, notes, o) { for (const n of notes) this.synth(start, dur, n, { ...o, gain: (o.gain ?? 0.2) / Math.sqrt(notes.length) }); }
  /** Peak at -1 dBFS and a short fade at both ends (no click when it starts or stops). */
  finish() {
    let peak = 0;
    for (const v of this.buf) peak = Math.max(peak, Math.abs(v));
    const k = peak > 0 ? 0.89 / peak : 1;
    const fade = Math.round(0.01 * SR);
    for (let i = 0; i < this.buf.length; i++) {
      const edge = Math.min(1, i / fade, (this.buf.length - 1 - i) / fade);
      this.buf[i] = Math.tanh(this.buf[i] * k * 1.1) * edge;
    }
    return this.buf;
  }
}

// ---------- the six tracks ----------

const TRACKS = [
  {
    id: 'upbeat', name: 'Upbeat', bpm: 124, bars: 16, seed: 11,
    make(t) {
      const prog = [[60, 64, 67], [55, 59, 62], [57, 60, 64], [53, 57, 60]]; // C G Am F
      for (let bar = 0; bar < t.bars; bar++) {
        const ch = prog[bar % 4];
        for (let b = 0; b < 4; b++) { t.kick(t.at(bar, b)); t.hat(t.at(bar, b + 0.5), 0.14); }
        t.snare(t.at(bar, 1)); t.snare(t.at(bar, 3));
        for (let e = 0; e < 8; e++) t.synth(t.at(bar, e / 2), t.beat * 0.4, ch[0] - 24 + (e % 2 ? 12 : 0), { wave: 'saw', gain: 0.22, cutoff: 500, env: 3, envDecay: 18 });
        t.chord(t.at(bar, 0), t.beat * 3.8, ch.map((n) => n + 12), { wave: 'saw', gain: 0.16, attack: 0.03, release: 0.2, cutoff: 1400, detune: 0.004 });
        if (bar >= 4) for (let s = 0; s < 16; s++) t.synth(t.at(bar, s / 4), t.beat * 0.2, ch[s % 3] + 24, { wave: 'square', gain: 0.07, cutoff: 3000, duty: 0.25 });
        if (bar % 8 === 0) t.crash(t.at(bar, 0), 0.12);
      }
    },
  },
  {
    id: 'chill', name: 'Chill', bpm: 84, bars: 8, seed: 23,
    make(t) {
      const prog = [[57, 60, 64, 67], [50, 53, 57, 60], [55, 59, 62, 65], [48, 52, 55, 59]]; // Am7 Dm7 G7 Cmaj7
      for (let bar = 0; bar < t.bars; bar++) {
        const ch = prog[bar % 4];
        t.kick(t.at(bar, 0), 0.7); t.kick(t.at(bar, 2.5), 0.6);
        t.snare(t.at(bar, 1), 0.28); t.snare(t.at(bar, 3), 0.28);
        for (let e = 0; e < 8; e++) t.hat(t.at(bar, e / 2 + (e % 2 ? 0.08 : 0)), e % 2 ? 0.05 : 0.08);
        for (const n of ch) t.bell(t.at(bar, 0), t.beat * 4, n, 0.07, 1.2);
        t.bell(t.at(bar, 2), t.beat * 2, ch[2] + 12, 0.05, 2);
        t.synth(t.at(bar, 0), t.beat * 1.8, ch[0] - 24, { wave: 'tri', gain: 0.32, cutoff: 400, release: 0.1 });
        t.synth(t.at(bar, 2.5), t.beat * 1.2, ch[0] - 24 + 7, { wave: 'tri', gain: 0.28, cutoff: 400, release: 0.1 });
      }
    },
  },
  {
    id: 'epic', name: 'Epic', bpm: 100, bars: 12, seed: 37,
    make(t) {
      const prog = [[50, 53, 57], [46, 50, 53], [53, 57, 60], [48, 52, 55]]; // Dm Bb F C
      for (let bar = 0; bar < t.bars; bar++) {
        const ch = prog[bar % 4];
        t.kick(t.at(bar, 0), 1, true); t.kick(t.at(bar, 2), 0.8, true); t.kick(t.at(bar, 3.5), 0.6, true);
        if (bar >= 4) { t.snare(t.at(bar, 1), 0.35); t.snare(t.at(bar, 3), 0.35); }
        t.chord(t.at(bar, 0), t.beat * 3.9, [...ch, ch[0] + 12], { wave: 'saw', gain: 0.2, attack: 0.35, release: 0.4, cutoff: 1100, detune: 0.006, vibrato: 1 });
        t.synth(t.at(bar, 0), t.beat * 3.8, ch[0] - 24, { wave: 'saw', gain: 0.24, cutoff: 300, release: 0.2 });
        t.chord(t.at(bar, 0), t.beat * 0.45, ch.map((n) => n + 12), { wave: 'saw', gain: 0.18, cutoff: 900, env: 4, envDecay: 10 });
        if (bar >= 4) for (let e = 0; e < 8; e++) t.synth(t.at(bar, e / 2), t.beat * 0.35, ch[e % 3] + 24, { wave: 'tri', gain: 0.08, cutoff: 4000 });
        if (bar % 4 === 0) t.crash(t.at(bar, 0), 0.16);
      }
    },
  },
  {
    id: 'funky', name: 'Funky', bpm: 108, bars: 12, seed: 41,
    make(t) {
      const prog = [[52, 55, 59, 62], [57, 61, 64, 67]]; // Em7 A7
      const bassLine = [[0, 0], [0.75, 12], [1.5, 10], [2, 0], [2.75, 7], [3.25, 10], [3.5, 12]];
      const clav = [0.5, 1.25, 2.5, 3.25, 3.75];
      for (let bar = 0; bar < t.bars; bar++) {
        const ch = prog[Math.floor(bar / 2) % 2];
        t.kick(t.at(bar, 0)); t.kick(t.at(bar, 1.75), 0.7); t.kick(t.at(bar, 2.5), 0.8);
        t.snare(t.at(bar, 1)); t.snare(t.at(bar, 3));
        for (let s = 0; s < 16; s++) t.hat(t.at(bar, s / 4), s % 4 === 2 ? 0.12 : 0.06, s === 14);
        for (const [beat, step] of bassLine) t.synth(t.at(bar, beat), t.beat * 0.3, ch[0] - 24 + step, { wave: 'square', gain: 0.26, cutoff: 350, env: 5, envDecay: 25, duty: 0.4 });
        for (const beat of clav) t.chord(t.at(bar, beat), t.beat * 0.15, ch.map((n) => n + 12), { wave: 'square', gain: 0.13, cutoff: 1500, env: 2, envDecay: 30, duty: 0.3 });
      }
    },
  },
  {
    id: 'retro', name: 'Retro', bpm: 140, bars: 16, seed: 53,
    make(t) {
      const prog = [[60, 63, 67], [56, 60, 63], [63, 67, 70], [58, 62, 65]]; // Cm Ab Eb Bb
      const tune = [0, 2, 1, 2, 0, 1, 2, 1];
      for (let bar = 0; bar < t.bars; bar++) {
        const ch = prog[bar % 4];
        t.synth(t.at(bar, 0), t.beat * 0.2, 96, { wave: 'square', gain: 0 }); // keeps the grid even
        for (let b = 0; b < 4; b++) {
          let lp = 0;
          t.add(t.at(bar, b), 0.05, (s) => { const n = t.noise(); lp += lpA(b % 2 ? 6000 : 1200) * (n - lp); return (b % 2 ? n - lp : lp) * Math.exp(-s * 50) * (b % 2 ? 0.25 : 0.5); });
        }
        for (let e = 0; e < 8; e++) t.synth(t.at(bar, e / 2), t.beat * 0.45, ch[0] - 12 + (e % 2 ? 7 : 0), { wave: 'tri', gain: 0.3, cutoff: 8000, release: 0.01 });
        for (let e = 0; e < 8; e++) t.synth(t.at(bar, e / 2), t.beat * 0.42, ch[tune[e]] + 12 + (bar >= 8 && e === 7 ? 2 : 0), { wave: 'square', gain: 0.09, cutoff: 9000, duty: 0.25, release: 0.01 });
        if (bar >= 8) for (let s = 0; s < 16; s++) t.synth(t.at(bar, s / 4), t.beat * 0.2, ch[s % 3] + 24, { wave: 'square', gain: 0.04, cutoff: 9000, duty: 0.125, release: 0.005 });
      }
    },
  },
  {
    id: 'calm', name: 'Calm', bpm: 72, bars: 8, seed: 67,
    make(t) {
      const prog = [[53, 57, 60, 64], [57, 60, 64, 67], [58, 62, 65, 69], [60, 64, 67, 70]]; // Fmaj7 Am7 Bbmaj7 C7
      for (let bar = 0; bar < t.bars; bar++) {
        const ch = prog[bar % 4];
        t.chord(t.at(bar, 0), t.beat * 4, ch, { wave: 'tri', gain: 0.22, attack: 0.6, release: 0.8, cutoff: 1200, detune: 0.003 });
        t.synth(t.at(bar, 0), t.beat * 3.6, ch[0] - 24, { wave: 'sine', gain: 0.28, attack: 0.05, release: 0.4, cutoff: 2000 });
        for (let e = 0; e < 4; e++) t.bell(t.at(bar, e + (bar % 2 ? 0.5 : 0)), t.beat * 2, ch[(e + bar) % 4] + 12, 0.06, 1.6);
      }
    },
  },
];

// ---------- files ----------

function wav(samples) {
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) data.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767))), i * 2);
  const h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVE', 8); h.write('fmt ', 12);
  h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 2, 28);
  h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

function ffmpeg(args) {
  const r = spawnSync(FFMPEG, ['-hide_banner', '-nostdin', ...args], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${r.stderr.slice(-800)}`);
  return r.stderr;
}

/** Integrated loudness (LUFS) and true peak (dBFS), by ffmpeg's EBU R128 scanner. */
function measure(file) {
  const log = ffmpeg(['-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-']);
  const summary = log.slice(log.lastIndexOf('Summary:'));
  const i = Number(/I:\s+(-?[\d.]+) LUFS/.exec(summary)?.[1]);
  const peak = Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(summary)?.[1]);
  return { lufs: i, peak };
}

mkdirSync(join(OUT, 'quiet'), { recursive: true });
const tmp = join(tmpdir(), `sap-preview-music-${process.pid}`);
mkdirSync(tmp, { recursive: true });
const lines = [];
try {
  for (const spec of TRACKS) {
    const t = new Track(spec.bpm, spec.bars, spec.seed);
    spec.make(t);
    const raw = join(tmp, `${spec.id}.wav`);
    writeFileSync(raw, wav(t.finish()));
    const before = measure(raw);
    const gain = Math.min(TARGET_LUFS - before.lufs, -1.5 - before.peak);
    const encode = (file, db) => ffmpeg(['-y', '-i', raw, '-af', `volume=${db.toFixed(2)}dB`, '-ac', '1', '-ar', String(SR), '-c:a', 'libmp3lame', '-b:a', '64k', '-map_metadata', '-1', '-id3v2_version', '0', '-write_xing', '1', file]);
    const mp3 = join(OUT, `${spec.id}.mp3`);
    encode(mp3, gain);
    encode(join(OUT, 'quiet', `${spec.id}.mp3`), QUIET_LUFS - before.lufs);
    console.log(`${spec.id} quiet: ${measure(join(OUT, 'quiet', `${spec.id}.mp3`)).lufs.toFixed(1)} LUFS`);
    const after = measure(mp3);
    const bytes = readFileSync(mp3);
    const durationMs = Math.round(t.seconds * 1000);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    lines.push(`  { id: '${spec.id}', name: '${spec.name}', file: '${spec.id}.mp3', durationMs: ${durationMs}, bpm: ${spec.bpm}, loudnessLufs: ${after.lufs.toFixed(1)}, bytes: ${bytes.length}, sha256: '${sha256}' },`);
    console.log(`${spec.id}: ${(durationMs / 1000).toFixed(2)} s, ${after.lufs.toFixed(1)} LUFS, peak ${after.peak.toFixed(1)} dBFS, ${bytes.length} bytes`);
  }
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
console.log('\nPREVIEW_MUSIC entries:\n' + lines.join('\n'));
