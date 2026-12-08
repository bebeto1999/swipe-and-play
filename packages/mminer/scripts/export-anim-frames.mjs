/**
 * Samples every clip of the animation library (src/runtime/anim/library.ts) at 24 fps into
 * assets-src/blender/anim-frames.json, for scripts/blender/clips_to_actions.py (which keys them onto a
 * rigged character in Blender). Uses Vite's module loader so the TypeScript and @/ aliases just work.
 *
 *   node scripts/export-anim-frames.mjs [id,id,...]
 */
import { createServer } from 'vite';
import { mkdir, writeFile } from 'node:fs/promises';

const FPS = 24;
const only = process.argv[2] ? new Set(process.argv[2].split(',')) : null;

const server = await createServer({ server: { middlewareMode: true, hmr: false }, appType: 'custom', logLevel: 'error' });
try {
  const lib = await server.ssrLoadModule('/src/runtime/anim/library.ts');
  const { samplePose, CHANNELS } = await server.ssrLoadModule('/src/runtime/anim/clip.ts');
  const clips = (lib.ANIM_LIBRARY ?? []).filter((c) => !only || only.has(c.id));
  const out = { fps: FPS, channels: CHANNELS, clips: [] };
  for (const c of clips) {
    const n = Math.max(2, Math.round(c.duration * FPS) + (c.loop ? 0 : 1));
    const frames = [];
    for (let i = 0; i < n; i++) {
      const p = samplePose(c, (i / FPS));
      frames.push(CHANNELS.map((ch) => Math.round((p[ch] ?? 0) * 1000) / 1000));
    }
    out.clips.push({ id: c.id, name: c.name, category: c.category, loop: c.loop, frames });
  }
  await mkdir('../../assets-src/blender', { recursive: true });
  await writeFile('../../assets-src/blender/anim-frames.json', JSON.stringify(out));
  console.log(`${out.clips.length} clips sampled at ${FPS} fps`);
} finally {
  await server.close();
}
