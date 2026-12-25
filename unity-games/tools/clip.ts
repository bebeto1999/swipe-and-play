import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { CLIP_BUDGET_BYTES, CLIP_FROM, clipFormatOf, clipType } from '@sap/shared';
import { CLIP_STILL_BUDGET_BYTES, CLIP_STILL_TYPE, type ClipEntry, type ClipManifest } from '../../tools/catalog-form/src/clipsSchema';
import { bestWindow, frameDifferences } from '../../tools/catalog-form/src/clips/liveliness';
import { emptyClipManifest, readClipManifest, sha256, withClip, writeClipManifest } from '../../tools/catalog-form/src/clips/manifest';
import { CATALOG_DEFINITIONS } from '../../tools/catalog-form/src/definitions';

// `npx --no-install vite-node unity-games/tools/clip.ts -- <game id> <folder of PNG frames> [--from <second>]`
// The clips of a Unity game: Unity renders its preview mode (the one the feed plays) frame by frame on a fixed clock, 20 s at
// 25 fps, larger than needed; this takes the liveliest 7 s (or the ones from `--from`), scales them down to the clip size and
// writes the MP4, the WebM, the still and their line in clips.json, with the recorder's own formats and budgets
// (`tools/catalog-form/src/clips/record.ts`). The clip has the run's own sound: the same 7 s of `take.wav` (`mix.ts`), with a
// short fade at both ends and the same loudness in every game.
const FPS = 25;
const SECONDS = 7;
const FADE = .15;
/** Loudness of every clip (LUFS, the whole clip) and the highest true peak a finished file may have (dBTP). */
const LOUDNESS = -16;
const PEAK = -1;
const AUDIO_KBITS = 96;
const args = process.argv.slice(2).filter((a) => a !== '--');
const [id, folder] = args;
const fromArg = args.indexOf('--from') >= 0 ? Number(args[args.indexOf('--from') + 1]) : null;
if (!id || !folder) throw new Error('usage: clip.ts <game id> <folder of frames> [--from <second>]');
const ffmpeg = createRequire(import.meta.url)('ffmpeg-static') as string;
const frames = resolve(folder);
const names = readdirSync(frames).filter((n) => /^f\d{5}\.png$/.test(n)).sort();
const wav = join(frames, 'take.wav');
if (!existsSync(wav)) throw new Error('no take.wav in the folder: record the take with sound=1, then run mix.ts on it');
const catalog = resolve('apps/web/public/catalog');
const SCALE = 'scale=480:854:flags=area';

function run(list: string[]): Buffer {
  const result = spawnSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', ...list], { maxBuffer: 1 << 30 });
  if (result.status !== 0) throw new Error(result.stderr?.toString() || 'ffmpeg failed');
  return result.stdout;
}

const grey = run(['-framerate', String(FPS), '-i', join(frames, 'f%05d.png'), '-vf', 'scale=54:96:flags=area,format=gray', '-f', 'rawvideo', '-']);
const diffs = frameDifferences(new Uint8Array(grey.buffer, grey.byteOffset, grey.length), 54 * 96);
const length = SECONDS * FPS;
const best = fromArg === null ? bestWindow(diffs, { length, start: 0, blocked: [] }) : bestWindow(diffs.slice(0, Math.round(fromArg * FPS) + length), { length, start: Math.round(fromArg * FPS), blocked: [] });
if (!best) throw new Error('the take is too short');

/** Loudness and true peak of a file's sound, after a filter if one is given (EBU R 128). */
function loudness(file: string, filter?: string): { lufs: number; peak: number } {
  const result = spawnSync(ffmpeg, ['-hide_banner', '-nostats', '-i', file, '-vn', '-af', `${filter ? `${filter},` : ''}ebur128=peak=true:framelog=quiet`, '-f', 'null', '-'], { maxBuffer: 1 << 28 });
  const said = (result.stderr?.toString() ?? '').split('Summary:').pop() ?? '';
  const lufs = Number(/I:\s+(-?[\d.]+) LUFS/.exec(said)?.[1]), peak = Number(/Peak:\s+(-?[\d.]+) dBFS/.exec(said)?.[1]);
  if (result.status !== 0 || !Number.isFinite(lufs) || !Number.isFinite(peak)) throw new Error(`no loudness for ${file}: silent, or no sound`);
  return { lufs, peak };
}
const work = mkdtempSync(join(tmpdir(), 'sap-clip-'));
const part = join(work, 'part.wav');
run(['-y', '-ss', String(best.from / FPS), '-i', wav, '-t', String(SECONDS), '-af', `afade=t=in:d=${FADE},afade=t=out:st=${SECONDS - FADE}:d=${FADE}`, '-c:a', 'pcm_f32le', part]);
/** The clip's sound at the common loudness, its peaks rounded off under `limit` (dB); measured again because rounding off takes loudness away. */
function levelled(limit: number): string {
  const file = join(work, 'sound.wav');
  let gain = LOUDNESS - loudness(part).lufs;
  const chain = () => `volume=${gain.toFixed(2)}dB,aresample=192000,alimiter=limit=${(10 ** (limit / 20)).toFixed(4)}:attack=2:release=60:level=disabled:latency=1,aresample=48000,atrim=end_sample=${SECONDS * 48000}`;
  for (let i = 0; i < 5; i++) { const off = LOUDNESS - loudness(part, chain()).lufs; if (Math.abs(off) < .1) break; gain += off; }
  run(['-y', '-i', part, '-af', chain(), '-c:a', 'pcm_f32le', file]);
  return file;
}

const out = join(catalog, 'assets', id);
mkdirSync(out, { recursive: true });
/** The picture's quality (CRF, lower is better), from the best worth having to the worst: the best one inside the budget is searched for. */
const QUALITY: Record<string, [number, number]> = { mp4: [22, 40], webm: [31, 56] };
const files: ClipEntry['files'] = [];
const said: string[] = [];
for (const ext of ['mp4', 'webm']) {
  const url = `/catalog/assets/${id}/preview.${ext}`;
  const file = join(out, `preview.${ext}`);
  const common = ['-vf', SCALE, '-pix_fmt', 'yuv420p', '-fflags', '+bitexact', '-map_metadata', '-1'];
  const heard = [...(ext === 'mp4' ? ['-c:a', 'aac', '-profile:a', 'aac_low'] : ['-c:a', 'libopus']), '-b:a', `${AUDIO_KBITS}k`, '-ar', '48000', '-ac', '2', '-flags:a', '+bitexact'];
  // Packing the sound can push a peak up again: then its ceiling comes down a little.
  let limit = PEAK - .5, sound = levelled(limit);
  for (let i = 0; i < 6; i++) {
    const packed = join(work, ext === 'mp4' ? 'packed.m4a' : 'packed.webm');
    run(['-y', '-i', sound, ...heard, packed]);
    const { peak } = loudness(packed);
    if (peak < PEAK) break;
    limit -= peak - PEAK + .2; sound = levelled(limit);
  }
  const encode = (q: number) => {
    const codec = ext === 'mp4' ? ['-c:v', 'libx264', '-profile:v', 'main', '-level:v', '3.1', '-preset', 'slow', '-tune', 'animation', '-crf', String(q), '-flags:v', '+bitexact', '-movflags', '+faststart'] : ['-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', String(q), '-deadline', 'good', '-cpu-used', '2', '-row-mt', '1', '-flags:v', '+bitexact'];
    run(['-y', '-framerate', String(FPS), '-start_number', String(best.from), '-i', join(frames, 'f%05d.png'), '-i', sound, '-map', '0:v', '-map', '1:a', '-frames:v', String(length), ...common, ...codec, ...heard, file]);
    return statSync(file).size <= CLIP_BUDGET_BYTES;
  };
  let [good, bad] = QUALITY[ext] ?? [30, 40], used = good;
  if (!encode(good)) {
    // `good` is too big from here on, `bad` is taken to fit.
    while (bad - good > 1) { const q = (good + bad) >> 1; if (encode(q)) bad = q; else good = q; }
    used = bad; encode(used);
  }
  const bytes = readFileSync(file);
  if (bytes.length > CLIP_BUDGET_BYTES) throw new Error(`${file} stays over the budget`);
  const format = clipFormatOf(url);
  if (!format) throw new Error(url);
  files.push({ type: clipType(format), url, bytes: bytes.length, sha256: sha256(bytes) });
  const { lufs, peak } = loudness(file);
  if (peak >= PEAK) throw new Error(`${file}: true peak ${peak} dB`);
  said.push(`${ext} ${Math.round(bytes.length / 1024)} KB (crf ${used}, ${lufs} LUFS, peak ${peak} dB)`);
}
rmSync(work, { recursive: true, force: true });
const still = join(out, 'preview.webp');
for (const q of [86, 80, 70, 60, 50]) {
  run(['-y', '-i', join(frames, names[best.from] ?? ''), '-vf', SCALE, '-frames:v', '1', '-c:v', 'libwebp', '-quality', String(q), '-compression_level', '6', '-map_metadata', '-1', still]);
  if (statSync(still).size <= CLIP_STILL_BUDGET_BYTES) break;
}
const stillBytes = readFileSync(still);
const round = (v: number, p: number) => Math.round(v * 10 ** p) / 10 ** p;
const entry: ClipEntry = {
  id,
  files,
  still: { type: CLIP_STILL_TYPE, url: `/catalog/assets/${id}/preview.webp`, bytes: stillBytes.length, sha256: sha256(stillBytes) },
  seconds: SECONDS,
  window: { from: round(best.from / FPS, 2), to: round((best.from + length) / FPS, 2) },
  liveliness: round(best.liveliness, 3),
  recordedAt: new Date().toISOString(),
  from: CLIP_FROM,
  take: { seconds: round(names.length / FPS, 2), fps: FPS, firstFrame: true },
};
const manifest = (readClipManifest(catalog) as ClipManifest | null) ?? emptyClipManifest();
writeClipManifest(catalog, withClip(manifest, entry, CATALOG_DEFINITIONS.map((d) => d.id)));
console.log(`${id}: ${said.join(', ')}, still ${Math.round(stillBytes.length / 1024)} KB, window ${entry.window.from} to ${entry.window.to} s, liveliness ${entry.liveliness}`);
