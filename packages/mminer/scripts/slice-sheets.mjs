/**
 * Cuts the generated grid sheets in assets-src/generated/pack into game-ready library files:
 *   - animations: frames in reading order → one evenly spaced horizontal strip (frames share a
 *     baseline or centre), WebP, plus its frame count and size;
 *   - sets: every cell → its own trimmed WebP.
 * Items are found from the alpha channel (connected blobs on a slightly grown mask), and each blob
 * goes to the grid cell holding its centre, so art that spills over a cell edge is kept whole.
 * Writes media/library/pack/* and src/examples/pack-manifest.json (read by src/library/pack.ts).
 *
 *   node scripts/slice-sheets.mjs
 */
import sharp from 'sharp';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const SRC = '../../assets-src/generated/pack';
const OUT = 'media/library/pack';
const MANIFEST = 'src/library/pack-manifest.json';

/** Sheets: grid, and what each cell (reading order) becomes. */
const SHEETS = [
  { file: 'hero-run.png', cols: 3, rows: 2, anims: [{ id: 'hero-run', name: 'Hero run', set: 'Characters', cells: [0, 1, 2, 3, 4, 5], fps: 12, align: 'bottom', height: 192 }] },
  { file: 'hero-idle-jump.png', cols: 3, rows: 2, anims: [
    { id: 'hero-idle', name: 'Hero idle', set: 'Characters', cells: [0, 1, 2, 1], fps: 5, align: 'bottom', height: 192 },
    { id: 'hero-jump', name: 'Hero jump', set: 'Characters', cells: [3, 4, 5], fps: 8, align: 'bottom', height: 192, loop: false },
  ] },
  { file: 'slime.png', cols: 3, rows: 2, anims: [
    { id: 'slime-hop', name: 'Slime hop', set: 'Enemies', cells: [0, 1, 2], fps: 6, align: 'bottom', height: 160 },
    { id: 'slime-defeat', name: 'Slime defeat', set: 'Enemies', cells: [3, 4, 5], fps: 8, align: 'bottom', height: 160, loop: false },
  ] },
  { file: 'flyers.png', cols: 3, rows: 2, anims: [
    { id: 'bat-fly', name: 'Bat flap', set: 'Enemies', cells: [0, 1, 2, 1], fps: 12, align: 'center', height: 160 },
    { id: 'bee-fly', name: 'Bee flap', set: 'Enemies', cells: [3, 4, 5, 4], fps: 14, align: 'center', height: 160 },
  ] },
  { file: 'pickups.png', cols: 3, rows: 2, anims: [
    { id: 'coin-spin', name: 'Coin spin', set: 'Pickups', cells: [0, 1, 2, 1], fps: 10, align: 'center', height: 128, mirrorBack: true },
    { id: 'gem-twinkle', name: 'Gem twinkle', set: 'Pickups', cells: [3, 4, 5, 4], fps: 8, align: 'center', height: 128 },
  ] },
  { file: 'explosion.png', cols: 3, rows: 2, anims: [{ id: 'explosion', name: 'Explosion', set: 'Effects', cells: [0, 1, 2, 3, 4, 5], fps: 14, align: 'center', height: 192, loop: false }] },
  { file: 'items.png', cols: 4, rows: 4, set: 'Items', size: 128, names: ['Heart', 'Star', 'Ruby', 'Emerald', 'Key', 'Potion', 'Shield', 'Sword', 'Bomb', 'Small chest', 'Apple', 'Mushroom', 'Lightning', 'Clock', 'Magnet', 'Crystal'] },
  { file: 'tiles.png', cols: 4, rows: 4, set: 'Tiles', size: 128, square: true, names: ['Grass block', 'Dirt block', 'Stone block', 'Brick block', 'Plank block', 'Ice block', 'Lava block', 'Spikes', 'Ladder', 'Door', 'Goal flag', 'Spring', 'Crate', 'Cloud platform', 'Bridge plank', 'Sign'] },
  { file: 'ui.png', cols: 4, rows: 4, set: 'Interface', size: 128, names: ['Play button', 'Pause button', 'Settings button', 'Home button', 'Restart button', 'Close button', 'Sound button', 'Help button', 'Three stars', 'Empty star', 'Wooden panel', 'Blue panel', 'Progress bar', 'Health bar', 'Trophy badge', 'Lock'] },
  { file: 'space.png', cols: 4, rows: 4, set: 'Space', size: 128, alphaCut: 150, names: ['Player ship', 'Red ship', 'Alien saucer', 'Alien fighter', 'Enemy drone', 'Boss ship', 'Small asteroid', 'Big asteroid', 'Blue laser', 'Red laser', 'Plasma ball', 'Missile', 'Shield bubble', 'Double shot', 'Fuel can', 'Sparkle'] },
];
const BACKGROUNDS = [
  { file: 'bg-forest.png', id: 'bg-forest', name: 'Forest background' },
  { file: 'bg-space.png', id: 'bg-space', name: 'Space background' },
  { file: 'bg-underwater.png', id: 'bg-underwater', name: 'Underwater background' },
];

/** Art first made for the example games (media/library root), listed in the library as is. */
const GAME_ART = [
  { id: 'art-blob-runner', name: 'Blob runner', set: 'Game art', file: 'runner-hero.webp' },
  { id: 'art-star-coin', name: 'Star coin', set: 'Game art', file: 'runner-coin.webp' },
  { id: 'art-crystal-spikes', name: 'Crystal spikes', set: 'Game art', file: 'runner-spikes.webp' },
  { id: 'art-cloud', name: 'Cloud', set: 'Game art', file: 'runner-cloud.webp' },
  { id: 'art-block-tile', name: 'Block tile (tintable)', set: 'Game art', file: 'block-tile.webp' },
  { id: 'art-block-burst-logo', name: 'Block Burst logo', set: 'Game art', file: 'blockburst-logo.webp' },
  { id: 'art-shuttle-rush-logo', name: 'Shuttle Rush logo', set: 'Game art', file: 'shuttlerush-logo.webp' },
  { id: 'bg-sky', name: 'Sky background', set: 'Backgrounds', file: 'runner-bg.webp' },
  { id: 'bg-night-blocks', name: 'Starry night background', set: 'Backgrounds', file: 'blockburst-bg.webp' },
];

/** 3D pack: thumbnails cut from the source images (quadrant of a 2×2 sheet, or the whole image). */
const MODELS = [
  { id: 'crate', name: 'Wooden crate', set: 'Props', src: 'props-a.png', quad: 0, height: 1 },
  { id: 'chest', name: 'Treasure chest', set: 'Props', src: 'props-a.png', quad: 1, height: 0.8 },
  { id: 'boulder', name: 'Mossy boulder', set: 'Nature', src: 'props-a.png', quad: 2, height: 1 },
  { id: 'barrel', name: 'Barrel', set: 'Props', src: 'props-a.png', quad: 3, height: 1.1 },
  { id: 'mushroom', name: 'Toadstool', set: 'Nature', src: 'props-b.png', quad: 0, height: 1.2 },
  { id: 'crystals', name: 'Crystal cluster', set: 'Nature', src: 'props-b.png', quad: 1, height: 1 },
  { id: 'cactus', name: 'Cactus', set: 'Nature', src: 'props-b.png', quad: 2, height: 1.4 },
  { id: 'signpost', name: 'Signpost', set: 'Props', src: 'props-b.png', quad: 3, height: 1.3 },
  { id: 'trophy', name: 'Golden trophy', set: 'Props', src: '../trophy-source.png', glb: 'trophy.glb', height: 0.9 },
  { id: 'tree', name: 'Cartoon tree', set: 'Nature', src: '../tree-source.png', glb: 'tree.glb', height: 3 },
  { id: 'hero-static', name: 'Hero statue', set: 'Characters', src: 'hero-tpose.png', height: 1.3 },
  { id: 'hero-rigged', name: 'Hero (animated)', set: 'Characters', src: 'hero-tpose.png', height: 1.3, animated: true },
];

const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Finds blobs on the alpha mask and returns, per grid cell, the union box of the blobs centred in it. */
async function load(path, alphaCut = 0) {
  const { data, info } = await sharp(path).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (alphaCut > 0) for (let i = 3; i < data.length; i += 4) data[i] = data[i] < alphaCut ? 0 : Math.round(((data[i] - alphaCut) / (255 - alphaCut)) * 255);
  return { data, info, png: await sharp(data, { raw: { width: info.width, height: info.height, channels: 4 } }).png().toBuffer() };
}

async function cellBoxes(src, cols, rows) {
  const { data, info } = src;
  const W = info.width, H = info.height, C = info.channels;
  // Downsample the mask 4× for speed, grow it by one cell so near parts join up.
  const S = 4, w = Math.ceil(W / S), h = Math.ceil(H / S);
  const mask = new Uint8Array(w * h);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (data[(y * W + x) * C + 3] > 24) mask[((y / S) | 0) * w + ((x / S) | 0)] = 1;
  const grown = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!mask[y * w + x]) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const yy = y + dy, xx = x + dx;
      if (yy >= 0 && yy < h && xx >= 0 && xx < w) grown[yy * w + xx] = 1;
    }
  }
  const label = new Int32Array(w * h).fill(-1);
  const boxes = Array.from({ length: cols * rows }, () => null);
  let n = 0;
  for (let i = 0; i < w * h; i++) {
    if (!grown[i] || label[i] >= 0) continue;
    const stack = [i]; label[i] = n;
    let x0 = w, y0 = h, x1 = 0, y1 = 0, count = 0; const pts = [];
    while (stack.length) {
      const j = stack.pop(); const x = j % w, y = (j / w) | 0;
      if (mask[j]) { count++; pts.push(j); if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; }
      for (const k of [j - 1, j + 1, j - w, j + w]) {
        if (k < 0 || k >= w * h || label[k] >= 0 || !grown[k]) continue;
        if ((k === j - 1 && x === 0) || (k === j + 1 && x === w - 1)) continue;
        label[k] = n; stack.push(k);
      }
    }
    n++;
    if (count < 12) continue; // specks
    const add = (k, b) => { const cur = boxes[k]; boxes[k] = cur ? { x0: Math.min(cur.x0, b.x0), y0: Math.min(cur.y0, b.y0), x1: Math.max(cur.x1, b.x1), y1: Math.max(cur.y1, b.y1) } : b; };
    // A blob wider or taller than ~1.3 cells is several items touching: split its pixels by the grid.
    if ((x1 - x0) * S > (W / cols) * 1.3 || (y1 - y0) * S > (H / rows) * 1.3) {
      for (const j of pts) {
        const x = (j % w) * S, y = ((j / w) | 0) * S;
        const col = Math.min(cols - 1, Math.floor((x / W) * cols)), row = Math.min(rows - 1, Math.floor((y / H) * rows));
        add(row * cols + col, { x0: x, y0: y, x1: Math.min(W, x + S), y1: Math.min(H, y + S) });
      }
      continue;
    }
    const cx = ((x0 + x1) / 2) * S, cy = ((y0 + y1) / 2) * S;
    const col = Math.min(cols - 1, Math.floor((cx / W) * cols)), row = Math.min(rows - 1, Math.floor((cy / H) * rows));
    add(row * cols + col, { x0: x0 * S, y0: y0 * S, x1: Math.min(W, (x1 + 1) * S), y1: Math.min(H, (y1 + 1) * S) });
  }
  return { boxes, W, H };
}

async function crop(png, b) {
  return sharp(png).extract({ left: b.x0, top: b.y0, width: b.x1 - b.x0, height: b.y1 - b.y0 }).png().toBuffer();
}

async function main() {
  await mkdir(OUT, { recursive: true });
  const manifest = { animations: [], images: [] };
  for (const sh of SHEETS) {
    const path = `${SRC}/${sh.file}`;
    if (!existsSync(path)) { console.warn(`missing ${path}`); continue; }
    const src = await load(path, sh.alphaCut);
    const { boxes } = await cellBoxes(src, sh.cols, sh.rows);
    if (sh.anims) {
      for (const a of sh.anims) {
        const frames = a.cells.map((c) => boxes[c]);
        if (frames.some((f) => !f)) { console.warn(`${a.id}: empty cell`, a.cells.map((c, i) => (frames[i] ? '' : c)).join(' ')); continue; }
        // One scale for the whole clip (so the character does not change size), frames share a cell size.
        const maxW = Math.max(...frames.map((f) => f.x1 - f.x0)), maxH = Math.max(...frames.map((f) => f.y1 - f.y0));
        const scale = (a.height - 8) / maxH;
        const fw = Math.ceil(maxW * scale) + 8, fh = a.height;
        const layers = [];
        for (let i = 0; i < frames.length; i++) {
          const f = frames[i];
          const w = Math.max(1, Math.round((f.x1 - f.x0) * scale)), h = Math.max(1, Math.round((f.y1 - f.y0) * scale));
          const img = await sharp(await crop(src.png, f)).resize(w, h).png().toBuffer();
          const left = i * fw + Math.round((fw - w) / 2);
          const top = a.align === 'bottom' ? fh - 4 - h : Math.round((fh - h) / 2);
          layers.push({ input: img, left, top });
        }
        const out = `${OUT}/${a.id}.webp`;
        const buf = await sharp({ create: { width: fw * frames.length, height: fh, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
          .composite(layers).webp({ quality: 88, alphaQuality: 90 }).toBuffer();
        await writeFile(out, buf);
        manifest.animations.push({ id: a.id, name: a.name, set: a.set, file: `pack/${a.id}.webp`, bytes: buf.length, frames: frames.length, frameWidth: fw, frameHeight: fh, fps: a.fps, loop: a.loop !== false });
        console.log(`anim ${a.id}: ${frames.length} × ${fw}×${fh}, ${buf.length} B`);
      }
    } else {
      for (let i = 0; i < sh.names.length; i++) {
        const b = boxes[i];
        if (!b) { console.warn(`${sh.file}: cell ${i} (${sh.names[i]}) empty`); continue; }
        const id = `${slug(sh.set)}-${slug(sh.names[i])}`;
        let img = sharp(await crop(src.png, b));
        img = sh.square
          ? img.resize(sh.size, sh.size, { fit: 'fill' })
          : img.resize(sh.size, sh.size, { fit: 'inside' });
        const buf = await img.webp({ quality: 88, alphaQuality: 90 }).toBuffer();
        const meta = await sharp(buf).metadata();
        await writeFile(`${OUT}/${id}.webp`, buf);
        manifest.images.push({ id, name: sh.names[i], set: sh.set, file: `pack/${id}.webp`, bytes: buf.length, width: meta.width, height: meta.height });
      }
      console.log(`set ${sh.set}: ${sh.names.length} cells`);
    }
  }
  for (const bg of BACKGROUNDS) {
    const path = `${SRC}/${bg.file}`;
    if (!existsSync(path)) { console.warn(`missing ${path}`); continue; }
    const buf = await sharp(path).resize(540, 960, { fit: 'cover' }).webp({ quality: 80 }).toBuffer();
    await writeFile(`${OUT}/${bg.id}.webp`, buf);
    manifest.images.push({ id: bg.id, name: bg.name, set: 'Backgrounds', file: `pack/${bg.id}.webp`, bytes: buf.length, width: 540, height: 960 });
  }
  for (const a of GAME_ART) {
    const path = `media/library/${a.file}`;
    if (!existsSync(path)) { console.warn(`missing ${path}`); continue; }
    const meta = await sharp(path).metadata();
    const { statSync } = await import('node:fs');
    manifest.images.push({ id: a.id, name: a.name, set: a.set, file: a.file, bytes: statSync(path).size, width: meta.width, height: meta.height });
  }
  manifest.models = [];
  for (const m of MODELS) {
    const path = `${SRC}/${m.src}`;
    const glb = m.glb ? `media/library/${m.glb}` : `${OUT}/${m.id}.glb`;
    if (!existsSync(path) || !existsSync(glb)) { console.warn(`model ${m.id}: missing source or glb`); continue; }
    let img = sharp(path);
    const meta = await img.metadata();
    if (m.quad !== undefined) {
      const w = Math.floor(meta.width / 2), h = Math.floor(meta.height / 2);
      img = sharp(await img.extract({ left: (m.quad % 2) * w, top: Math.floor(m.quad / 2) * h, width: w, height: h }).png().toBuffer());
    }
    // Key out the white studio background (soft edge), then sit the prop on the card colour.
    const trimmed = await img.trim({ background: '#ffffff', threshold: 18 }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const px = trimmed.data;
    // Only white reachable from the border is background (white spots on a mushroom stay).
    const tw = trimmed.info.width, th = trimmed.info.height;
    const whiteish = (p) => { const i = p * 4, lo = Math.min(px[i], px[i + 1], px[i + 2]), hi = Math.max(px[i], px[i + 1], px[i + 2]); return hi - lo < 18 && lo > 226; };
    const seen = new Uint8Array(tw * th), stack = [];
    for (let x = 0; x < tw; x++) stack.push(x, (th - 1) * tw + x);
    for (let y = 0; y < th; y++) stack.push(y * tw, y * tw + tw - 1);
    while (stack.length) {
      const p = stack.pop();
      if (seen[p] || !whiteish(p)) continue;
      seen[p] = 1;
      const lo = Math.min(px[p * 4], px[p * 4 + 1], px[p * 4 + 2]);
      px[p * 4 + 3] = Math.round(Math.max(0, Math.min(1, (255 - lo) / 29)) * 255);
      const x = p % tw;
      if (x > 0) stack.push(p - 1); if (x < tw - 1) stack.push(p + 1);
      if (p >= tw) stack.push(p - tw); if (p < (th - 1) * tw) stack.push(p + tw);
    }
    const keyed = await sharp(px, { raw: { width: trimmed.info.width, height: trimmed.info.height, channels: 4 } }).png().toBuffer();
    const buf = await sharp(keyed)
      .resize(192, 192, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).flatten({ background: '#2A2E37' }).webp({ quality: 82 }).toBuffer();
    await writeFile(`${OUT}/thumb-${m.id}.webp`, buf);
    const { statSync } = await import('node:fs');
    manifest.models.push({ id: m.id, name: m.name, set: m.set, file: m.glb ?? `pack/${m.id}.glb`, thumb: `pack/thumb-${m.id}.webp`, bytes: statSync(glb).size, height: m.height, animated: !!m.animated });
  }
  const prev = existsSync(MANIFEST) ? JSON.parse(await readFile(MANIFEST, 'utf8')) : {};
  await writeFile(MANIFEST, JSON.stringify({ ...prev, ...manifest }, null, 1) + '\n');
  // Library convention (scripts/model-pivot.mjs): models/<id>.glb with the origin at the bottom centre,
  // real size in metres (PACK_SOURCES heights) and the front along +Z; then the real mesh bounds.
  const { pivotPackModels } = await import('./model-pivot.mjs');
  pivotPackModels(MANIFEST);
  const { addBounds } = await import('./model-bounds.mjs');
  addBounds(MANIFEST);
  console.log(`${manifest.animations.length} animations, ${manifest.images.length} images`);
}

main().catch((e) => { console.error(e); process.exit(1); });
