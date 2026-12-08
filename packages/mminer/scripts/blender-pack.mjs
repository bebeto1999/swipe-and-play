/**
 * Turns the Blender Asset Lab output (assets-src/blender/out: <id>.png sprites, <id>_fNN.png animation
 * frames, <id>.glb models, <pack>.json lists) into library files and the manifest
 * src/library/blender-manifest.json, which src/library/pack.ts merges into the Assets
 * screen and the AI game maker's art list. Sprites and thumbnails go to media/library/blender; models
 * go to media/library/models/<id>.glb in the library convention (scripts/model-pivot.mjs: origin at the
 * bottom centre, real size in metres, front along +Z). Older media/library/blender/<id>.glb files are
 * left alone for saved projects that still point at them.
 *
 *   node scripts/blender-pack.mjs
 */
import sharp from 'sharp';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { pivotGlb, glbBufferBounds } from './model-pivot.mjs';

const SRC = '../../assets-src/blender/out';
const OUT = 'media/library/blender';
const MODELS = 'media/library/models';
const MANIFEST = 'src/library/blender-manifest.json';

/**
 * [real height in metres, sprite height in world units] by id. The model is scaled to its real height
 * (scale 1 in a game = natural size). Items not listed use their list's `height` / `spriteHeight`.
 */
const SIZE = {
  // sea
  'sea-fish-orange': [0.3, 0.8], 'sea-fish-blue': [0.3, 0.8], 'sea-fish-green': [0.3, 0.8], 'sea-fish-purple': [0.3, 0.8],
  'sea-fish-red': [0.3, 0.8], 'sea-fish-gold': [0.3, 0.8], 'sea-shark': [1.0, 1.0], 'sea-boat': [0.9, 1.2], 'sea-turtle': [0.4, 0.8],
  'sea-octopus': [0.6, 0.9], 'sea-jellyfish': [0.45, 0.9], 'sea-crab': [0.15, 0.7], 'sea-hook': [0.1, 0.6], 'sea-seaweed': [1.2, 1.2],
  // vehicles
  'veh-car-red': [1.5, 1.2], 'veh-car-blue': [1.5, 1.2], 'veh-police': [1.6, 1.2], 'veh-taxi': [1.6, 1.2], 'veh-race-car': [1.1, 1.0],
  'veh-truck': [2.8, 1.6], 'veh-bus': [3.2, 2.0], 'veh-plane': [3.5, 2.0], 'veh-helicopter': [3.0, 1.5], 'veh-train': [3.8, 1.6],
  // food (real sizes are small: a plan scales them up as pickups)
  'food-burger': [0.12, 0.5], 'food-pizza': [0.04, 0.5], 'food-cake': [0.25, 0.5], 'food-icecream': [0.2, 0.5],
  'food-donut': [0.04, 0.5], 'food-carrot': [0.2, 0.5], 'food-cookie': [0.015, 0.5], 'food-watermelon': [0.15, 0.5],
  // farm & animals
  'farm-cow': [1.5, 1.4], 'farm-pig': [0.9, 0.9], 'farm-chicken': [0.45, 0.6], 'farm-sheep': [1.0, 1.0], 'pet-dog': [0.7, 0.8],
  'pet-cat': [0.45, 0.7], 'pet-rabbit': [0.45, 0.6], 'farm-duck': [0.4, 0.5], 'pet-frog': [0.2, 0.5], 'farm-barn': [6, 2.4],
  'farm-fence': [1.1, 1.0], 'farm-hay': [1.0, 1.0], 'farm-tractor': [2.5, 1.6], 'farm-crop-sprout': [0.3, 0.5],
  'farm-crop-young': [0.5, 0.6], 'farm-crop-ripe': [0.8, 0.8], 'farm-watering-can': [0.4, 0.5],
  // sports
  'sport-football': [0.22, 0.5], 'sport-basketball': [0.24, 0.5], 'sport-tennis-ball': [0.07, 0.5], 'sport-beach-ball': [0.5, 0.5],
  'sport-goal': [2.44, 2.0], 'sport-hoop': [3.9, 2.4], 'sport-cone': [0.5, 0.5], 'sport-medal': [0.15, 0.5],
};

/**
 * Where a model's front looks in the lab's export (glTF axes). The lab builds side-view things facing
 * Blender +X (exported as +X); library models face +Z, so those are turned. Items can say `forward` in
 * their list; otherwise anything that travels (vehicles, animals, fish, boats) is taken to face +X and
 * everything else already shows its good side to +Z.
 */
const HEADING = /^(veh-|sea-fish|sea-shark|sea-turtle|sea-boat|farm-(cow|pig|chicken|sheep|duck|tractor)|pet-(dog|cat|rabbit|frog))/;
export const forwardOf = (it) => it.forward ?? (HEADING.test(it.id) ? '+x' : '+z');

/** Name of the animated loop, by what the thing is. */
const CLIP = (id) => /fish|shark|turtle/.test(id) ? 'swim' : /jelly|octopus/.test(id) ? 'float' : /crab/.test(id) ? 'walk' : /weed|plant|grass|tree/.test(id) ? 'sway' : 'idle';

async function trimmed(path) {
  return sharp(await sharp(path).trim({ threshold: 1 }).png().toBuffer());
}

async function main() {
  await mkdir(OUT, { recursive: true });
  await mkdir(MODELS, { recursive: true });
  const lists = (await readdir(SRC)).filter((f) => f.endsWith('.json'));
  const manifest = { images: [], animations: [], sprites: [], models: [] };
  for (const list of lists) {
    const items = JSON.parse(await readFile(`${SRC}/${list}`, 'utf8'));
    for (const it of items) {
      const png = `${SRC}/${it.id}.png`;
      if (!existsSync(png)) { console.warn(`missing ${png}`); continue; }
      const [modelH, spriteH] = SIZE[it.id] ?? [it.height ?? 1, it.spriteHeight ?? Math.min(2.4, Math.max(0.5, it.height ?? 0.8))];
      // Still picture.
      const img = await (await trimmed(png)).resize(256, 256, { fit: 'inside' }).webp({ quality: 88, alphaQuality: 90 }).toBuffer();
      const meta = await sharp(img).metadata();
      await writeFile(`${OUT}/${it.id}.webp`, img);
      manifest.images.push({ id: it.id, name: it.name, set: it.set, file: `blender/${it.id}.webp`, bytes: img.length, width: meta.width, height: meta.height });
      // Animation strip: frames share one crop box so the object does not jump between frames.
      if (it.frames > 0) {
        const frames = [];
        for (let i = 0; i < it.frames; i++) frames.push(`${SRC}/${it.id}_f${String(i).padStart(2, '0')}.png`);
        const raws = await Promise.all(frames.map((f) => sharp(f).ensureAlpha().raw().toBuffer({ resolveWithObject: true })));
        const { width: W, height: H } = raws[0].info;
        let x0 = W, y0 = H, x1 = 0, y1 = 0;
        for (const r of raws) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (r.data[(y * W + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
        const box = { left: Math.max(0, x0 - 2), top: Math.max(0, y0 - 2), width: Math.min(W, x1 + 3) - Math.max(0, x0 - 2), height: Math.min(H, y1 + 3) - Math.max(0, y0 - 2) };
        const fh = 160, fw = Math.round((box.width / box.height) * fh);
        const tiles = await Promise.all(frames.map((f) => sharp(f).extract(box).resize(fw, fh).png().toBuffer()));
        const strip = await sharp({ create: { width: fw * tiles.length, height: fh, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
          .composite(tiles.map((t, i) => ({ input: t, left: i * fw, top: 0 }))).webp({ quality: 86, alphaQuality: 90 }).toBuffer();
        await writeFile(`${OUT}/${it.id}-anim.webp`, strip);
        const animId = `${it.id}-anim`;
        manifest.animations.push({ id: animId, name: `${it.name} (animated)`, set: it.set, file: `blender/${animId}.webp`, bytes: strip.length, frames: tiles.length, frameWidth: fw, frameHeight: fh, fps: it.fps ?? 8, loop: it.loop ?? true });
        manifest.sprites.push({ id: it.id, name: it.name, set: it.set, blurb: it.blurb ?? it.clip ?? CLIP(it.id), clips: [{ name: it.clip ?? CLIP(it.id), anim: animId }], height: spriteH });
      }
      // 3D model (library convention) + thumbnail.
      const glb = `${SRC}/${it.id}.glb`;
      if (existsSync(glb)) {
        const out = pivotGlb(await readFile(glb), { forward: forwardOf(it), height: modelH });
        await writeFile(`${MODELS}/${it.id}.glb`, out);
        const thumb = await (await trimmed(png)).resize(192, 192, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).flatten({ background: '#2A2E37' }).webp({ quality: 82 }).toBuffer();
        await writeFile(`${OUT}/thumb-${it.id}.webp`, thumb);
        manifest.models.push({ id: `${it.id}-3d`, name: it.name, set: it.set, file: `models/${it.id}.glb`, thumb: `blender/thumb-${it.id}.webp`, bytes: out.length, height: modelH, animated: false, forward: '+z', bounds: glbBufferBounds(out) });
      }
    }
  }
  await writeFile(MANIFEST, JSON.stringify(manifest, null, 1) + '\n');
  console.log(`${manifest.images.length} images, ${manifest.sprites.length} animated sprites, ${manifest.models.length} models`);
}

if (process.argv[1]?.replace(/\\/g, '/').endsWith('scripts/blender-pack.mjs')) main().catch((e) => { console.error(e); process.exit(1); });
