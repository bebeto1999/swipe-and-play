/**
 * Measures every library model's mesh bounds (centre and size in the file's own units) and stores them
 * on its entry in src/library/pack-manifest.json and blender-manifest.json, so the studio can
 * stand a dropped model exactly on the floor at the height it should have (src/library/pack.ts).
 * Library models follow the convention in scripts/model-pivot.mjs (bottom-centre origin, metres, facing +Z),
 * so for them centre x/z ≈ 0, bottom = 0 and size[1] = height.
 * Run after adding models: node scripts/model-bounds.mjs (scripts/blender-pack.mjs runs it too).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { glbBufferBounds } from './model-pivot.mjs';

/** Bounds of a GLB's meshes (every node transform applied, rotations included). */
export function glbBounds(file) {
  return glbBufferBounds(readFileSync(file));
}

export function addBounds(manifestFile) {
  const m = JSON.parse(readFileSync(manifestFile, 'utf8'));
  let n = 0;
  for (const model of m.models ?? []) {
    if (model.animated) continue; // rigged characters stand on their own origin (feet)
    const b = glbBounds(`media/library/${model.file}`);
    if (b) { model.bounds = b; n++; }
  }
  writeFileSync(manifestFile, JSON.stringify(m, null, 1) + '\n');
  return n;
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1].endsWith('model-bounds.mjs')) {
  for (const f of ['src/library/pack-manifest.json', 'src/library/blender-manifest.json']) console.log(f, addBounds(f), 'models measured');
}
