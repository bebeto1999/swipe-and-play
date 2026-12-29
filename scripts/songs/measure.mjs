// Is a song from cut.mjs good enough to be hosted for good? node scripts/songs/measure.mjs [--host] [--table] [id ...]        (no id: every song that was cut)
//   --host    puts every song that passes into apps/games/public/assets, songs.json and song-info.json. A song that is hosted already keeps its words
//             (moods, genre, good for) as they stand in song-info.json; a new one takes them from orders.json. No file is ever deleted here: a live game
//             may play it.
//   --alike   how far the songs are from each other, the closest pairs first (all that were cut, whatever is asked for)
//   --table   writes the table of all measured songs, and of the old takes that were left out, into README.md, section "Measured"
// Each number is taken from the finished MP3, not from the take. What it was measured to be is kept beside it, so a second run is quick. It cannot tell
// whether a song is any good, or whether the words are sung right.
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { TAKES, FPS, RISES, beatsOf, evenness, filtered, levels, loudness, middle, partsOf, rises, samples, saveWav, wordsOf } from './ears.mjs';

const SR = 44100;
const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '..', '..'), CUT = path.join(TAKES, 'cut');
const ASSETS = path.join(ROOT, 'apps/games/public/assets'), LIST = path.join(ROOT, 'packages/mminer/src/library/songs.json'), INFO = path.join(ROOT, 'packages/mminer/src/library/song-info.json');

/** Every limit, with the words for a song that is past it. */
const LIMITS = {
  seam: { max: 4.5, says: (v) => `the joint may be heard (${v} dB)` },
  hole: { max: 0.35, says: (v) => `silent for ${v} s` },
  quiet: { min: -9, says: (v) => `a quiet place of ${v} dB` },
  loud: { max: 5, says: (v) => `a sudden loud place of ${v} dB` },
  verse: { max: 3, says: (v) => `chorus and verse ${v} dB apart` },
  beatMiddle: { max: 20, says: (v) => `half of the beats more than ${v} ms off` },
  beatWorst: { max: 45, says: (v) => `a beat ${v} ms off` },
  beatsFound: { min: 0.9, says: (v) => `only ${Math.round(v * 100)} % of the beats are clear` },
  struck: { max: 20, says: (v) => `beat 1 is ${v} ms beside the drums` },
  small: { max: 10, says: (v) => `${v} dB quieter on a small speaker` },
  smallBeats: { min: 0.8, says: (v) => `only ${Math.round(v * 100)} % of the beats are clear on a small speaker` },
  voice: { max: -30, says: (v, n) => `something like a voice, ${v} dB beside the whole, clearest ${n.voiceAt} s after beat 1 (try cut.mjs --no-voice, or listen)` },
  lines: { min: -18, says: (v) => `a line of the chorus with no voice (${v} dB)` },
  loudness: { min: -16.7, max: -15.3, says: (v) => `${v} LUFS instead of -16` },
  kb: { max: 300, says: (v) => `${v} KB` },
  jump: { max: 1, says: (v) => `a jump at the joint, ${v} times the largest step around it` },
};
const LIMITS_SUNG = { kb: { ...LIMITS.kb, max: 480 } };

const rms = (x, a = 0, b = x.length) => { let s = 0; for (let i = Math.max(0, a); i < Math.min(x.length, b); i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, b - a)); };
const dB = (v) => 20 * Math.log10(v + 1e-9);
const to = (v, n) => Number(v.toFixed(n));

/** How the beats the model hears lie to the beats of the loop: how far off in ms, and how many are there. Now and then it counts twice as fast for a while: a beat half way between two is no fault. */
function beatsBeside({ beats }, { from, to: end, bars }) {
  const beat = (end - from) / (bars * 4), inside = beats.filter((t) => t > from - 0.05 && t < end - 0.05), off = inside.map((t) => Math.abs((2 * (t - from)) / beat - Math.round((2 * (t - from)) / beat)) * beat * 500);
  const heard = new Set(inside.map((t) => (t - from) / beat).filter((p) => Math.abs(p - Math.round(p)) * beat < 0.06).map(Math.round));
  return { middle: off.length ? middle(off) : 999, worst: off.length ? Math.max(...off) : 999, found: heard.size / (bars * 4) };
}

/** How sharp hits lie within a beat, summed over the loop: `at(phase)`, 0 is the beat, 0.5 half way to the next. */
function withinBeat(r, { from, to: end, bars }) {
  const beat = (end - from) / (bars * 4), at = (t) => { const p = t * RISES, i = Math.floor(p); return (r[i] || 0) * (1 - p + i) + (r[i + 1] || 0) * (p - i); };
  return (phase) => { let s = 0; for (let b = 0; b < bars * 4; b++) s += at(from + (b + phase) * beat); return s; };
}

function measure(id) {
  const cut = JSON.parse(readFileSync(path.join(CUT, `${id}.json`), 'utf8')), mp3 = path.join(CUT, `${id}.mp3`), order = orders.find((s) => s.id === id);
  const bytes = readFileSync(mp3), sha = createHash('sha256').update(bytes).digest('hex').slice(0, 8), kept = path.join(CUT, `${id}.measured.json`);
  if (existsSync(kept)) { const k = JSON.parse(readFileSync(kept, 'utf8')); if (k.sha === sha && JSON.stringify(k.cut) === JSON.stringify(cut)) return k; }
  const x = samples(mp3, SR), a = Math.round(cut.from * SR), b = Math.round(cut.to * SR), loop = x.subarray(a, b), beat = (cut.to - cut.from) / (cut.bars * 4), n = {};
  const twice = new Float32Array(2 * loop.length); twice.set(loop); twice.set(loop, loop.length);

  n.seam = cut.seam; // of the take: in the finished file both sides lie over each other
  Object.assign(n, evenness(levels(x), Math.round(cut.from * FPS), Math.round(cut.to * FPS)));
  // The largest step from one sample to the next at the two places where a round is joined, beside the largest ones around them.
  const steps = (at) => { let near = 0, far = 0; for (let i = -2205; i < 2205; i++) { const d = Math.abs(twice[at + i + 1] - twice[at + i]); if (Math.abs(i) < 3) near = Math.max(near, d); else far = Math.max(far, d); } return near / far; };
  n.jump = Math.max(steps(loop.length - 1), steps(Math.round(cut.joint * SR) || loop.length - 1));
  n.loudness = loudness(twice);
  n.kb = bytes.length / 1024;

  const heard = beatsBeside(beatsOf(mp3), cut);
  Object.assign(n, { beatMiddle: heard.middle, beatWorst: heard.worst, beatsFound: heard.found });
  const hits = withinBeat(rises(x), cut);
  let best = 0;
  for (let ms = -60; ms <= 60; ms += 5) if (hits(ms / 1000 / beat) > hits(best / 1000 / beat) * 1.02) best = ms;
  n.struck = Math.abs(best);

  const small = filtered(x, SR, 'highpass=f=400,highpass=f=400'), file = path.join(CUT, `${id}.small.wav`);
  n.small = dB(rms(loop)) - dB(rms(small, a, b));
  saveWav(file, small);
  n.smallBeats = beatsBeside(beatsOf(file), cut).found;
  rmSync(file);

  const parts = partsOf(mp3), voice = samples(parts.vocals, SR), drums = samples(parts.drums, SR);
  if (order.lyrics) {
    // The words are looked for once more in the finished file, whose chorus comes first.
    const sections = order.lyrics.split(/\n\s*\n/).slice(0, cut.parts), chorus = sections[0].split('\n').length - 1, verseAt = cut.from + (cut.entries[1] ?? cut.bars) * 4 * beat;
    const words = wordsOf(mp3, sections.join('\n'));
    n.lines = Math.min(...words.slice(0, chorus).map((l) => dB(rms(voice, Math.round(l.words[0].from * SR), Math.round(l.words.at(-1).to * SR))) - dB(rms(loop))));
    n.verse = Math.abs(dB(rms(x, a, Math.round(verseAt * SR))) - dB(rms(x, Math.round(verseAt * SR), b)));
    n.begins = words[0].words[0].from - cut.from;
    n.ends = cut.to - words.at(-1).words.at(-1).to;
  } else {
    // What the model takes for a voice only in the finished file, and not in the whole take, is an instrument: `cut.voice` is what it heard there (cut.mjs --no-voice).
    n.voice = Math.min(dB(rms(voice, a, b)) - dB(rms(loop)), cut.voice ?? 0);
    const at = Array.from({ length: Math.floor((b - a) / SR / 0.2) - 4 }, (_, i) => rms(voice, a + i * (SR / 5), a + i * (SR / 5) + SR));
    n.voiceAt = at.indexOf(Math.max(...at)) * 0.2;
  }

  // Where the second half of a beat falls: the high hits between 0.42 and 0.72 of a beat, if there are any to speak of.
  const high = withinBeat(rises(filtered(drums, SR, 'highpass=f=3000')), cut), phases = Array.from({ length: 61 }, (_, i) => 0.42 + i * 0.005);
  const spot = phases.reduce((p, q) => (high(q) > high(p) ? q : p), 0.5), clear = high(spot) > 0.25 * Math.max(high(0), high(0.01), high(-0.01));
  n.swing = clear && spot > 0.535 ? spot : 0.5;

  const places = { seam: 2, hole: 2, quiet: 1, loud: 1, jump: 2, loudness: 1, kb: 0, beatMiddle: 0, beatWorst: 0, beatsFound: 2, struck: 0, small: 1, smallBeats: 2, voice: 0, voiceAt: 0, lines: 0, verse: 1, begins: 2, ends: 2, swing: 2 };
  for (const k of Object.keys(n)) n[k] = to(n[k], places[k]);
  const all = { sha, cut, numbers: n, sound: soundOf(loop, cut) };
  writeFileSync(kept, JSON.stringify(all));
  return all;
}

/** The colour of a sound (how loud each of 24 bands is, beside the whole) and its rhythm (which sixteenths of a bar are struck, low and high). */
export function soundOf(loop, { from, to: end, bars }) {
  const N = 2048, edges = Array.from({ length: 25 }, (_, i) => Math.round((60 * (9000 / 60) ** (i / 24) * N) / 22050)), y = filtered(loop, SR, 'anull', 22050), sums = new Float64Array(24);
  const cos = Float64Array.from({ length: N / 2 }, (_, k) => Math.cos((2 * Math.PI * k) / N)), sin = Float64Array.from({ length: N / 2 }, (_, k) => Math.sin((2 * Math.PI * k) / N));
  let frames = 0;
  for (let p = 0; p + N <= y.length; p += N * 2, frames++) {
    const re = new Float64Array(N), im = new Float64Array(N);
    for (let i = 0; i < N; i++) { let r = 0; for (let v = i, m = 1; m < N; m <<= 1, v >>= 1) r = (r << 1) | (v & 1); re[r] = y[p + i] * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N)); }
    for (let size = 2; size <= N; size <<= 1) for (let i = 0; i < N; i += size) for (let j = 0, half = size >> 1, step = N / size; j < half; j++) { const c = cos[j * step], s = sin[j * step], u = i + j, v = u + half, tr = re[v] * c + im[v] * s, ti = im[v] * c - re[v] * s; re[v] = re[u] - tr; im[v] = im[u] - ti; re[u] += tr; im[u] += ti; }
    for (let b = 0; b < 24; b++) for (let k = edges[b]; k < Math.max(edges[b] + 1, edges[b + 1]); k++) sums[b] += re[k] ** 2 + im[k] ** 2;
  }
  const colour = [...sums].map((s) => 10 * Math.log10(s / frames + 1e-6)), mean = colour.reduce((p, q) => p + q) / 24;
  const bar = (end - from) / bars, rhythm = [[40, 200], [1500, 5000]].flatMap(([a, b]) => {
    const r = rises(filtered(loop, SR, `highpass=f=${a},lowpass=f=${b}`)), at = Array.from({ length: 16 }, (_, k) => { let s = 0; for (let i = 0; i < bars; i++) { const c = Math.round((i + k / 16) * bar * RISES); for (let d = -2; d <= 2; d++) s += r[c + d] || 0; } return s / bars; });
    const top = Math.max(...at, 1e-9);
    return at.map((v) => v / top);
  });
  return { colour: colour.map((v) => to(v - mean, 1)), rhythm: rhythm.map((v) => to(v, 2)), bpm: to((bars * 240) / (end - from), 1) };
}

/** How far two songs are from each other: colour in dB, rhythm from 0 (the same) to 1, tempo in % (twice as fast is the same), and `far` of all three. */
export function apart(p, q) {
  const colour = Math.sqrt(p.colour.reduce((s, v, i) => s + (v - q.colour[i]) ** 2, 0) / 24);
  const dot = (u, v) => u.reduce((s, w, i) => s + w * v[i], 0), rhythm = 1 - dot(p.rhythm, q.rhythm) / Math.sqrt(dot(p.rhythm, p.rhythm) * dot(q.rhythm, q.rhythm) + 1e-9);
  const octaves = Math.log2(p.bpm / q.bpm), tempo = Math.abs(octaves - Math.round(octaves)) * 69.3;
  return { colour: to(colour, 1), rhythm: to(rhythm, 2), tempo: to(tempo, 0), far: to(colour / 4 + rhythm / 0.25 + Math.min(1, tempo / 10), 2) };
}

const limit = (k, sung) => (sung && LIMITS_SUNG[k]) || LIMITS[k];
/** Why a song may not go out; nothing when it may. The voice model takes some instruments for a voice: `noVoice` in orders.json says that a person has listened and nobody sings. */
function faults({ numbers }, { lyrics, noVoice }) {
  return Object.entries(numbers).flatMap(([k, v]) => { const l = k === 'voice' && noVoice ? null : limit(k, !!lyrics); return l && (v > (l.max ?? Infinity) || v < (l.min ?? -Infinity) || Number.isNaN(v)) ? [l.says(v, numbers)] : []; });
}

/** The real thing: each file goes through the browser's decoder and the loop code of the engine and the studio, two rounds and a little, in Edge. */
async function inEdge(list) {
  const { chromium } = await import('playwright-core');
  const code = stripTypeScriptTypes(readFileSync(path.join(ROOT, 'packages/mminer/src/runtime/loop.ts'), 'utf8')), found = {};
  const browser = await chromium.launch({ channel: 'msedge', args: ['--mute-audio'] });
  try {
    const page = await browser.newPage();
    for (const { id, cut } of list) for (const rate of [48000, 44100]) {
      const r = await page.evaluate(async ({ code, mp3, song, rate }) => {
        const { decodeSong, findMark, playLoop } = await import(`data:text/javascript;base64,${code}`), bytes = Uint8Array.from(atob(mp3), (c) => c.charCodeAt(0)).buffer;
        const L = song.to - song.from, ctx = new OfflineAudioContext(1, Math.ceil((2 * L + 1) * rate), rate), loaded = await decodeSong(ctx, bytes, song);
        const mark = findMark(loaded.buffer.getChannelData(0).subarray(0, Math.ceil(song.from * rate)), rate);
        playLoop(ctx, ctx.destination, loaded);
        const d = (await ctx.startRendering()).getChannelData(0), n = Math.round(L * rate);
        // Both rounds alike (the first 0.1 s fades in), no jump and no gap where the second begins.
        let differs = 0, near = 0, far = 0;
        for (let i = Math.round(0.1 * rate); i < n; i++) differs = Math.max(differs, Math.abs(d[i] - d[i + n]));
        for (let i = -2400; i < 2400; i++) { const s = Math.abs(d[n + i + 1] - d[n + i]); if (Math.abs(i) < 3) near = Math.max(near, s); else far = Math.max(far, s); }
        const ms = Math.round(rate / 1000), level = (p, q) => { let s = 0; for (let i = p; i < q; i++) s += d[i] ** 2; return Math.sqrt(s / (q - p)); };
        return { mark, late: loaded.from - song.from, differs, jump: near / far, gap: 20 * Math.log10(level(n - 5 * ms, n + 5 * ms) / Math.max(1e-9, Math.min(level(n - 60 * ms, n - 5 * ms), level(n + 5 * ms, n + 60 * ms)))) };
      }, { code: Buffer.from(code).toString('base64'), mp3: readFileSync(path.join(CUT, `${id}.mp3`)).toString('base64'), song: { from: cut.from, to: cut.to, mark: cut.mark }, rate });
      const wrong = [r.mark === null && 'Edge finds no mark', Math.abs(r.late) > 0.03 && `Edge starts it ${Math.round(r.late * 1000)} ms elsewhere`, r.jump > 1 && 'a jump between two rounds in Edge', r.gap < -20 && `a gap of ${r.gap.toFixed(0)} dB between two rounds in Edge`].filter(Boolean);
      (found[id] ??= []).push(...wrong.map((w) => `${w} (${rate})`));
      if (process.env.VERBOSE) console.log(id, rate, r);
    }
  } finally { await browser.close(); }
  return found;
}

const args = process.argv.slice(2), orders = JSON.parse(readFileSync(path.join(HERE, 'orders.json'), 'utf8'));
/** Every pair of measured songs, the closest first. Two takes of one and the same order are 0.7 to 4 apart (26 pairs, middle 1.4), two different songs 2.7 in the middle and never under 1.3 so far: below TOO_CLOSE somebody has to listen to both. */
const TOO_CLOSE = 1;
function pairs(ids) {
  const all = ids.map((id) => path.join(CUT, `${id}.measured.json`)).filter(existsSync).map((f) => JSON.parse(readFileSync(f, 'utf8')));
  return all.flatMap((p, i) => all.slice(i + 1).map((q) => ({ ids: [p.cut.id, q.cut.id], ...apart(p.sound, q.sound) }))).sort((p, q) => p.far - q.far);
}

/** The table of README.md: what each song was measured to be, then the old takes that could not be used. */
function table(list) {
  const name = (f) => path.basename(f).replace(/\.wav$/, ''), n = (v, unit = '') => `${String(v).replace('-', '−')}${unit}`;
  const rows = list.map(({ id, cut, numbers: v, faults: f }) => `| ${[`\`${id}\``, name(cut.take), `${cut.bars}, ${to(cut.to - cut.from, 1)} s`, to((cut.bars * 240) / (cut.to - cut.from), 1), n(v.seam), n(v.quiet), n(v.loud), `${v.beatMiddle}, ${v.beatWorst}`, n(v.small), n(v.voice ?? v.lines), v.kb, f.join('; ') || 'hosted'].join(' | ')} |`);
  const left = orders.flatMap((o) => Object.entries(o.failed ?? {}).map(([take, why]) => `| \`${o.id}\` | ${take} | ${why} |`));
  const text = `## Measured

Written by \`measure.mjs --table\`. Seam, quiet and loud place, small speaker and voice in dB (voice: beside the whole; in a sung song the faintest line of the chorus), beats in ms off the grid (the middle one, the worst).

| Song | Take | Bars | BPM | Seam | Quiet | Loud | Beats | Small | Voice | KB | |
|---|---|---|---|---|---|---|---|---|---|---|---|
${rows.join('\n')}

Takes that were left out. Each song has a new order in the same style in \`orders.json\`.

| Song | Take | Why |
|---|---|---|
${left.join('\n')}
`;
  const file = path.join(HERE, 'README.md'), old = readFileSync(file, 'utf8'), at = old.indexOf('## Measured'), next = at < 0 ? -1 : old.indexOf('\n## ', at);
  writeFileSync(file, `${(at < 0 ? old : old.slice(0, at)).trimEnd()}\n\n${text}${next < 0 ? '' : old.slice(next)}`);
}

/** One line per song, as the two lists are written. */
const lines = (list) => `[\n${list.map((s) => `  { ${Object.entries(s).map(([k, v]) => `${JSON.stringify(k)}: ${Array.isArray(v) ? `[${v.map((w) => JSON.stringify(w)).join(', ')}]` : JSON.stringify(v)}`).join(', ')} }`).join(',\n')}\n]\n`;
function host(good) {
  // songTitle() of songs.ts, which plain Node cannot load; songs.test.ts holds the two together.
  const title = (id) => id.split('-').map((w, i) => (i && ['a', 'an', 'and', 'at', 'for', 'in', 'of', 'on', 'the', 'to'].includes(w) ? w : w[0].toUpperCase() + w.slice(1))).join(' ').replace('Grandmas', "Grandma's");
  let songs = JSON.parse(readFileSync(LIST, 'utf8')), info = JSON.parse(readFileSync(INFO, 'utf8'));
  for (const { id, sha, cut, numbers } of good) {
    const file = `song-${id}-${sha}.mp3`, o = orders.find((s) => s.id === id), old = info.find((s) => s.id === id);
    copyFileSync(path.join(CUT, `${id}.mp3`), path.join(ASSETS, file));
    const seconds = cut.to - cut.from, words = old ?? { moods: o.moods, genre: o.genre, goodFor: o.goodFor };
    songs = [...songs.filter((s) => s.id !== id), { id, file, bars: cut.bars, from: cut.from, to: cut.to, mark: cut.mark, entries: cut.entries, swing: numbers.swing }];
    info = [...info.filter((s) => s.id !== id), { id, name: title(id), moods: words.moods, genre: words.genre, goodFor: words.goodFor, voice: !!o.lyrics, bpm: to((cut.bars * 240) / seconds, 2), seconds: to(seconds, 1), bytes: readFileSync(path.join(ASSETS, file)).length }];
    console.log('hosted', file);
  }
  const place = (s) => { const i = orders.findIndex((o) => o.id === s.id); return i < 0 ? orders.length : i; };
  writeFileSync(LIST, lines(songs.sort((p, q) => place(p) - place(q))));
  writeFileSync(INFO, lines(info.sort((p, q) => place(p) - place(q))));
}

if (import.meta.main) {
  const cutSongs = orders.map((s) => s.id).filter((id) => existsSync(path.join(CUT, `${id}.json`))), ids = args.filter((a) => !a.startsWith('--'));
  for (const id of ids) if (!cutSongs.includes(id)) throw new Error(`${id}: cut it first`);
  const list = [];
  for (const id of ids.length ? cutSongs.filter((v) => ids.includes(v)) : cutSongs) {
    const m = measure(id);
    list.push({ id, ...m, faults: faults(m, orders.find((s) => s.id === id)) });
    console.log(id.padEnd(22), list.at(-1).faults.join('; ') || 'ok', JSON.stringify(m.numbers));
  }
  const edge = await inEdge(list.filter((s) => !s.faults.length));
  for (const s of list) { s.faults.push(...(edge[s.id] ?? [])); if (edge[s.id]?.length) console.log(s.id, edge[s.id].join('; ')); }
  if (args.includes('--host')) host(list.filter((s) => !s.faults.length));
  if (args.includes('--table')) table(list);
  if (args.includes('--alike')) for (const p of pairs(cutSongs).slice(0, 15)) console.log(p.far < TOO_CLOSE ? 'TOO CLOSE' : '         ', p.far, p.ids.join(' and '), `colour ${p.colour} dB, rhythm ${p.rhythm}, tempo ${p.tempo} %`);
}
