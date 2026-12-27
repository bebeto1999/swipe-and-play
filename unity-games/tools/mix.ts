import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// `npx --no-install vite-node unity-games/tools/mix.ts -- <folder of a take recorded with sound=1>`
// The take's sound, as a player hears it: sound.json lists what the game told the page (play, loop, fade) on the frames' own
// clock, s<id>.f32 are the samples it made. This does with them what `Shell/shell.js` does with WebAudio (one gain per sound, equal-power
// pan, the same voice limit, the same compressor and the game's own volume) and writes <folder>/take.wav: 48 kHz, stereo, float.
const RATE = 48000;
const VOICES = 22;
interface Heard { t: number; /** track: the recorded song from its second `from` on, until a cut or the next track. */ kind: 'play' | 'loop' | 'fade' | 'track' | 'cut' | 'add' | 'end'; from?: number; id: number; vol: number; pitch: number; pan?: number; secs?: number; /** Planned ahead on the song's clock: the page counts these apart. */ song?: number }
interface Take { game: string; fps: number; frames: number; rate: number; events: Heard[] }

/** A buffer read between its samples, as the browser does for another speed or rate. */
function sampleAt(data: Float32Array, at: number, loop: boolean): number {
  const i = Math.floor(at), a = data[i] ?? 0, b = data[i + 1] ?? (loop ? (data[0] ?? 0) : 0);
  return a + (b - a) * (at - i);
}

/** The value of an AudioParam that ramps up once and is then sent towards new targets. */
interface Glide { now: number; to: number; tau: number; ramp: number }

/** Recorded instruments in place of computed sounds (apps/games/music/kits, `data-kit` in the page), and which of them are the melody: those ring on. */
function instruments(game: string): { sounds: Map<number, Float32Array>; melody: number[] } | null {
  const base = fileURLToPath(new URL(`../../apps/games/music/kits/${game.toLowerCase()}`, import.meta.url)); if (!existsSync(`${base}.json`)) return null;
  const list = JSON.parse(readFileSync(`${base}.json`, 'utf8')) as { at: string; melody: number[] };
  const got = spawnSync(createRequire(import.meta.url)('ffmpeg-static') as string, ['-hide_banner', '-loglevel', 'error', '-i', `${base}.mp3`, '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
  if (got.status !== 0) throw new Error(got.stderr.toString());
  const all = new Float32Array(got.stdout.buffer.slice(got.stdout.byteOffset, got.stdout.byteOffset + got.stdout.length));
  return { melody: list.melody, sounds: new Map(list.at.split(',').map((s) => { const [id, at, secs] = s.split(':').map(Number) as [number, number, number]; return [id, all.slice(Math.round(at * RATE), Math.round((at + secs) * RATE))]; })) };
}

/** `echo` in shell.js: a delay of .27 s through a low pass at 2200 Hz (WebAudio's: Q of 1 dB), fed back at .28, heard at .2. */
function echo(from: Float32Array, into: Float32Array): void {
  const w = 2 * Math.PI * 2200 / RATE, al = Math.sin(w) / (2 * 10 ** (1 / 20)), c = Math.cos(w), a0 = 1 + al, b0 = (1 - c) / 2 / a0, b1 = (1 - c) / a0, a1 = -2 * c / a0, a2 = (1 - al) / a0;
  const D = Math.round(.27 * RATE), line = new Float32Array(from.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < from.length; i++) { const x = i >= D ? line[i - D]! : 0, y = b0 * x + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = x; y2 = y1; y1 = y; line[i] = from[i]! + .28 * y; into[i]! += .2 * y; }
}

function mix(folder: string, take: Take): [Float32Array, Float32Array] {
  const length = Math.round((take.frames / take.fps) * RATE), left = new Float32Array(length), right = new Float32Array(length);
  const made = new Map<number, Float32Array>(), kit = instruments(take.game);
  const rateOf = (id: number) => (kit?.sounds.has(id) ? RATE : take.rate);
  const sound = (id: number) => {
    const recorded = kit?.sounds.get(id); if (recorded) return recorded;
    let data = made.get(id);
    if (!data) { const raw = readFileSync(join(folder, `s${id}.f32`)); data = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length)); made.set(id, data); }
    return data;
  };
  let playing: number[] = [], skipped = 0;
  const ring = kit ? [new Float32Array(length), new Float32Array(length)] as const : null;
  for (const e of take.events.filter((x) => x.kind === 'play').sort((a, b) => a.t - b.t)) {
    playing = playing.filter((end) => end > e.t);
    if (!e.song && playing.length > VOICES) { skipped++; continue; }
    const data = sound(e.id), step = (rateOf(e.id) / RATE) * e.pitch, rings = ring && e.song && kit!.melody.includes(e.id), from = Math.round(e.t * RATE), n = Math.ceil((data.length - 1) / step);
    if (!e.song) playing.push(e.t + data.length / rateOf(e.id) / e.pitch);
    const x = (Math.max(-1, Math.min(1, e.pan ?? 0)) + 1) * Math.PI / 4, l = e.pan ? Math.cos(x) : 1, r = e.pan ? Math.sin(x) : 1;
    for (let i = 0; i < n && from + i < length; i++) { const v = sampleAt(data, i * step, false) * e.vol; left[from + i]! += v * l; right[from + i]! += v * r; if (rings) { ring[0][from + i]! += v * l; ring[1][from + i]! += v * r; } }
  }
  if (ring) { echo(ring[0], left); echo(ring[1], right); }
  // Loops: a loop told to start again starts from its beginning; a fade for a loop that never started changes nothing.
  for (const id of new Set(take.events.filter((x) => x.kind === 'loop' && existsSync(join(folder, `s${x.id}.f32`))).map((x) => x.id))) { // a game without a looped tune asks for one all the same
    const told = take.events.filter((x) => x.id === id && x.kind !== 'play' && x.kind !== 'track' && x.kind !== 'cut' && x.kind !== 'add' && x.kind !== 'end'), data = sound(id);
    let next = 0, at = -1;
    const vol: Glide = { now: 0, to: 0, tau: 0, ramp: 0 }, pitch: Glide = { now: 1, to: 1, tau: 0, ramp: 0 };
    for (let i = 0; i < length; i++) {
      for (let e = told[next]; e && e.t * RATE <= i; e = told[++next]) {
        if (e.kind === 'loop') { at = 0; Object.assign(vol, { now: 0, to: e.vol, tau: 0, ramp: e.vol / (.25 * RATE) }); Object.assign(pitch, { now: e.pitch, to: e.pitch }); }
        else if (at >= 0) { const tau = Math.max(.01, (e.secs ?? 0) / 3) * RATE; Object.assign(vol, { to: e.vol, tau, ramp: 0 }); Object.assign(pitch, { to: e.pitch, tau }); }
      }
      if (at < 0) continue;
      if (vol.ramp) { vol.now = Math.min(vol.to, vol.now + vol.ramp); if (vol.now >= vol.to) vol.ramp = 0; } else if (vol.tau) vol.now += (vol.to - vol.now) / vol.tau;
      if (pitch.tau) pitch.now += (pitch.to - pitch.now) / pitch.tau;
      const v = sampleAt(data, at, true) * vol.now; left[i]! += v; right[i]! += v;
      at += (rateOf(id) / RATE) * pitch.now; if (at >= data.length) at -= data.length;
    }
  }
  // The recorded song (the game's own file, `song` in Shell/<Game>.json): what shell.js does in follow() and silence().
  const told = take.events.filter((x) => x.kind === 'track' || x.kind === 'cut');
  told.forEach((e, k) => {
    if (e.kind !== 'track') return;
    if (!shell.song) throw new Error(`${take.game} played a recorded song, but its Shell file names none`);
    const got = spawnSync(createRequire(import.meta.url)('ffmpeg-static') as string, ['-hide_banner', '-loglevel', 'error', '-i', join(SHELL, shell.song), '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
    if (got.status !== 0) throw new Error(got.stderr.toString());
    const data = new Float32Array(got.stdout.buffer.slice(got.stdout.byteOffset, got.stdout.byteOffset + got.stdout.length)), from = Math.max(0, e.from ?? 0);
    const start = Math.round((e.t + from - (e.from ?? 0)) * RATE), first = Math.round(from * RATE), stop = (told[k + 1]?.t ?? Infinity) * RATE, ramp = from > 0 ? .015 * RATE : 0;
    for (let i = Math.max(0, -start); start + i < length && first + i < data.length; i++) {
      const gone = start + i - stop; if (gone > .06 * RATE) break;
      const v = data[first + i]! * e.vol * (i < ramp ? i / ramp : 1) * (gone > 0 ? Math.exp(-gone / (.012 * RATE)) : 1); left[start + i]! += v; right[start + i]! += v;
    }
  });
  // A list of songs (`songs` in the Shell file): `add` starts song `id` at its second `from`, `end` lets the one added last fade for `secs`, `cut` stops all.
  const files = new Map<number, Float32Array>(), line = take.events.filter((x) => x.kind === 'add' || x.kind === 'end' || x.kind === 'cut'); // in the order the game said it
  line.forEach((e, k) => {
    if (e.kind !== 'add') return; let data = files.get(e.id);
    if (!data) { const name = shell.songs?.[e.id]; if (!name) throw new Error(`${take.game} played song ${e.id}, but its Shell file has none`); const got = spawnSync(createRequire(import.meta.url)('ffmpeg-static') as string, ['-hide_banner', '-loglevel', 'error', '-i', join(SHELL, name), '-ac', '1', '-ar', String(RATE), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 }); if (got.status !== 0) throw new Error(got.stderr.toString()); data = new Float32Array(got.stdout.buffer.slice(got.stdout.byteOffset, got.stdout.byteOffset + got.stdout.length)); files.set(e.id, data); }
    const cut = line.slice(k + 1).find((x) => x.kind === 'cut')?.t ?? Infinity, next = line[k + 1], end = next?.kind === 'end' ? next.t : Infinity, fade = Math.max(.01, next?.secs ?? 0), from = Math.max(0, e.from ?? 0), start = e.t + from - (e.from ?? 0);
    for (let i = Math.max(0, Math.round(-start * RATE)); ; i++) {
      const at = Math.round(start * RATE) + i, t = at / RATE, j = Math.round(from * RATE) + i; if (at >= length || j >= data.length || t > end + fade || t > cut + .06) break;
      const v = data[j]! * e.vol * (from > 0 ? Math.min(1, i / (.015 * RATE)) : 1) * (t > end ? 1 - (t - end) / fade : 1) * (t > cut ? Math.exp(-(t - cut) / .012) : 1); left[at]! += v; right[at]! += v;
    }
  });
  if (skipped) console.log(`${skipped} sounds over the page's voice limit left out, as there`);
  return [left, right];
}

/**
 * The browser's DynamicsCompressorNode (Chromium's kernel, the one Safari's came from too) with the page's settings: a soft knee
 * of 30 dB, a release that quickens with the reduction, and its make-up gain. Its 6 ms look-ahead is taken out again, so a hit stays on its frame.
 */
function compress(channels: [Float32Array, Float32Array], o: { threshold: number; ratio: number; attack: number; release: number }): void {
  const KNEE = 30, AHEAD = Math.round(.006 * RATE), DIVISION = 32, SPACING = 5;
  const db = (x: number) => 20 * Math.log10(x), lin = (x: number) => 10 ** (x / 20);
  const threshold = lin(o.threshold), kneeEnd = lin(o.threshold + KNEE), slope = 1 / o.ratio;
  const kneeCurve = (x: number, k: number) => (x < threshold ? x : threshold + (1 - Math.exp(-k * (x - threshold))) / k);
  const slopeAt = (x: number, k: number) => { if (x < threshold) return 1; const x2 = x * 1.001; return (db(kneeCurve(x2, k)) - db(kneeCurve(x, k))) / (db(x2) - db(x)); };
  let low = .1, high = 10000, k = 5;
  for (let i = 0; i < 15; i++) { if (slopeAt(kneeEnd, k) < slope) high = k; else low = k; k = Math.sqrt(low * high); }
  const kneeOut = db(kneeCurve(kneeEnd, k)), saturate = (x: number) => (x < kneeEnd ? kneeCurve(x, k) : lin(kneeOut + slope * (db(x) - db(kneeEnd))));
  const makeUp = (1 / saturate(1)) ** .6;
  const attackFrames = Math.max(.001, o.attack) * RATE, releaseFrames = o.release * RATE, saturateRelease = .0025 * RATE;
  // The release's speed: a quartic through these four points, 0 to 12 dB of reduction (the node's own release zones).
  const [y1, y2, y3, y4] = [.09, .16, .42, .98].map((z) => releaseFrames * z) as [number, number, number, number];
  const kA = .9999999999999998 * y1 + 1.8432219684323923e-16 * y2 - 1.9373394351676423e-16 * y3 + 8.824516011816245e-18 * y4;
  const kB = -1.5788320352845888 * y1 + 2.3305837032074286 * y2 - .9141194204840429 * y3 + .1623677525612032 * y4;
  const kC = .5334142869106424 * y1 - 1.272736789213631 * y2 + .9258856042207512 * y3 - .18656310191776226 * y4;
  const kD = .08783463138207234 * y1 - .1694162967925622 * y2 + .08588057951595272 * y3 - .00429891410546283 * y4;
  const kE = -.042416883008123074 * y1 + .1115693827987602 * y2 - .09764676325265872 * y3 + .028494263462021576 * y4;
  const n = channels[0].length, [l, r] = channels, outL = new Float32Array(n), outR = new Float32Array(n);
  let detector = 0, gain = 1, maxAttack = -1;
  for (let start = 0; start < n + AHEAD; start += DIVISION) {
    if (Number.isNaN(detector) || !Number.isFinite(detector)) detector = 1;
    const wanted = Math.asin(Math.max(0, Math.min(1, detector))) / (Math.PI / 2);
    const releasing = wanted > gain;
    let rate: number, diff = wanted === 0 ? (releasing ? -1 : 1) : db(gain / wanted);
    if (releasing) {
      maxAttack = -1; if (!Number.isFinite(diff)) diff = -1;
      const x = .25 * (Math.max(-12, Math.min(0, diff)) + 12);
      rate = lin(SPACING / (kA + kB * x + kC * x ** 2 + kD * x ** 3 + kE * x ** 4));
    } else {
      if (!Number.isFinite(diff)) diff = 1;
      if (maxAttack === -1 || maxAttack < diff) maxAttack = diff;
      rate = 1 - (.25 / Math.max(.5, maxAttack)) ** (1 / attackFrames);
    }
    for (let i = start; i < start + DIVISION && i < n + AHEAD; i++) {
      const loud = i < n ? Math.max(Math.abs(l[i]!), Math.abs(r[i]!)) : 0, cut = loud < .0001 ? 1 : saturate(loud) / loud;
      const back = Math.max(0, -db(cut)), quick = back < 2 ? (lin(2) ** (1 / saturateRelease)) - 1 : (lin(back) ** (1 / saturateRelease)) - 1;
      detector += (cut - detector) * (cut > detector ? quick : 1); detector = Math.min(1, detector);
      if (rate < 1) gain += (wanted - gain) * rate; else gain = Math.min(1, gain * rate);
      const to = i - AHEAD; if (to >= 0) { const g = Math.sin(gain * Math.PI / 2) * makeUp; outL[to] = l[to]! * g; outR[to] = r[to]! * g; }
    }
  }
  l.set(outL); r.set(outR);
}

function wav(l: Float32Array, r: Float32Array): Buffer {
  const head = Buffer.alloc(44), body = new Float32Array(l.length * 2);
  for (let i = 0; i < l.length; i++) { body[i * 2] = l[i]!; body[i * 2 + 1] = r[i]!; }
  head.write('RIFF', 0); head.writeUInt32LE(36 + body.byteLength, 4); head.write('WAVEfmt ', 8); head.writeUInt32LE(16, 16); head.writeUInt16LE(3, 20); head.writeUInt16LE(2, 22);
  head.writeUInt32LE(RATE, 24); head.writeUInt32LE(RATE * 8, 28); head.writeUInt16LE(8, 32); head.writeUInt16LE(32, 34); head.write('data', 36); head.writeUInt32LE(body.byteLength, 40);
  return Buffer.concat([head, Buffer.from(body.buffer)]);
}

const [given] = process.argv.slice(2).filter((a) => a !== '--');
if (!given) throw new Error('usage: mix.ts <folder of a take recorded with sound=1>');
const folder = resolve(given), take = JSON.parse(readFileSync(join(folder, 'sound.json'), 'utf8')) as Take;
const SHELL = fileURLToPath(new URL('../Shell/', import.meta.url));
const shell = JSON.parse(readFileSync(join(SHELL, `${take.game}.json`), 'utf8')) as { volume?: number; song?: string; songs?: string[] };
const channels = mix(folder, take);
if (process.env.DRY) writeFileSync(join(folder, 'dry.wav'), wav(...channels));
compress(channels, { threshold: -10, ratio: 5, attack: .003, release: .18 });
const volume = shell.volume ?? 1;
for (const c of channels) for (let i = 0; i < c.length; i++) c[i]! *= volume;
writeFileSync(join(folder, 'take.wav'), wav(...channels));
const peak = channels.reduce((m, c) => c.reduce((a, v) => Math.max(a, Math.abs(v)), m), 0);
console.log(`${take.game}: ${take.events.filter((e) => e.kind === 'play').length} sounds over ${(take.frames / take.fps).toFixed(2)} s, peak ${peak.toFixed(2)} -> take.wav`);
