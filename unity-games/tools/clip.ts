import { spawnSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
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
// (`tools/catalog-form/src/clips/record.ts`).
const FPS = 25;
const SECONDS = 7;
const args = process.argv.slice(2).filter((a) => a !== '--');
const [id, folder] = args;
const fromArg = args.indexOf('--from') >= 0 ? Number(args[args.indexOf('--from') + 1]) : null;
if (!id || !folder) throw new Error('usage: clip.ts <game id> <folder of frames> [--from <second>]');
const ffmpeg = createRequire(import.meta.url)('ffmpeg-static') as string;
const frames = resolve(folder);
const names = readdirSync(frames).filter((n) => /^f\d{5}\.png$/.test(n)).sort();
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

const out = join(catalog, 'assets', id);
mkdirSync(out, { recursive: true });
const LADDERS: Record<string, number[]> = { mp4: [22, 24, 27, 30, 33, 36, 40], webm: [31, 33, 37, 41, 45, 50, 56] };
const files: ClipEntry['files'] = [];
const said: string[] = [];
for (const ext of ['mp4', 'webm']) {
  const url = `/catalog/assets/${id}/preview.${ext}`;
  const file = join(out, `preview.${ext}`);
  const common = ['-vf', SCALE, '-an', '-pix_fmt', 'yuv420p', '-fflags', '+bitexact', '-map_metadata', '-1'];
  let used = 0;
  for (const q of LADDERS[ext] ?? []) {
    const codec = ext === 'mp4' ? ['-c:v', 'libx264', '-profile:v', 'main', '-level:v', '3.1', '-preset', 'slow', '-tune', 'animation', '-crf', String(q), '-flags:v', '+bitexact', '-movflags', '+faststart'] : ['-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', String(q), '-deadline', 'good', '-cpu-used', '2', '-row-mt', '1', '-flags:v', '+bitexact'];
    run(['-y', '-framerate', String(FPS), '-start_number', String(best.from), '-i', join(frames, 'f%05d.png'), '-frames:v', String(length), ...common, ...codec, file]);
    used = q;
    if (statSync(file).size <= CLIP_BUDGET_BYTES) break;
  }
  const bytes = readFileSync(file);
  if (bytes.length > CLIP_BUDGET_BYTES) throw new Error(`${file} stays over the budget`);
  const format = clipFormatOf(url);
  if (!format) throw new Error(url);
  files.push({ type: clipType(format), url, bytes: bytes.length, sha256: sha256(bytes) });
  said.push(`${ext} ${Math.round(bytes.length / 1024)} KB (crf ${used})`);
}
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
