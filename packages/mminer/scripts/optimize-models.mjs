// Shrinks the textures inside generated GLB models: each embedded image becomes a 512 px JPEG
// (core glTF, no extension needed). Run: node scripts/optimize-models.mjs
import sharp from 'sharp';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';

const SRC = '../../assets-src/generated';
const OUT = 'media/library';
mkdirSync(OUT, { recursive: true });

const pad4 = (n) => (n + 3) & ~3;

async function shrink(name, size = 512, from = SRC, to = OUT) {
  const glb = readFileSync(`${from}/${name}.glb`);
  const jsonLen = glb.readUInt32LE(12);
  const json = JSON.parse(glb.subarray(20, 20 + jsonLen).toString('utf8'));
  const binStart = 20 + jsonLen + 8;
  const binLen = glb.readUInt32LE(20 + jsonLen);
  const bin = glb.subarray(binStart, binStart + binLen);

  // glTF defaults metallicFactor to 1: generated models that leave it out would render as dark chrome.
  for (const m of json.materials ?? []) {
    m.pbrMetallicRoughness = m.pbrMetallicRoughness ?? {};
    if (m.pbrMetallicRoughness.metallicFactor === undefined) m.pbrMetallicRoughness.metallicFactor = 0;
  }

  // Rebuild the binary chunk view by view, replacing image views with JPEGs.
  const imageViews = new Map((json.images ?? []).map((img, i) => [img.bufferView, i]));
  const parts = [];
  let offset = 0;
  for (let v = 0; v < json.bufferViews.length; v++) {
    const view = json.bufferViews[v];
    let data = bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
    if (imageViews.has(v)) {
      data = await sharp(data).resize({ width: size, height: size, fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 84, mozjpeg: true }).toBuffer();
      json.images[imageViews.get(v)].mimeType = 'image/jpeg';
    }
    const start = pad4(offset);
    if (start > offset) parts.push(Buffer.alloc(start - offset));
    view.byteOffset = start;
    view.byteLength = data.length;
    parts.push(data);
    offset = start + data.length;
  }
  const newBin = Buffer.concat([...parts, Buffer.alloc(pad4(offset) - offset)]);
  json.buffers = [{ byteLength: newBin.length }];

  let jsonBuf = Buffer.from(JSON.stringify(json), 'utf8');
  jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(pad4(jsonBuf.length) - jsonBuf.length, 0x20)]);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + jsonBuf.length + 8 + newBin.length, 8);
  const jh = Buffer.alloc(8); jh.writeUInt32LE(jsonBuf.length, 0); jh.writeUInt32LE(0x4e4f534a, 4);
  const bh = Buffer.alloc(8); bh.writeUInt32LE(newBin.length, 0); bh.writeUInt32LE(0x004e4942, 4);
  const out = Buffer.concat([header, jh, jsonBuf, bh, newBin]);
  mkdirSync(to, { recursive: true });
  writeFileSync(`${to}/${name}.glb`, out);
  console.log(`${name}.glb`.padEnd(12), `${(glb.length / 1024).toFixed(0)} KB -> ${(out.length / 1024).toFixed(0)} KB`);
}

for (const n of ['trophy', 'tree']) await shrink(n);
// The asset pack (library › Models): props and the hero from SAM 3D, the rigged hero from Meshy.
for (const n of ['crate', 'chest', 'boulder', 'barrel', 'mushroom', 'crystals', 'cactus', 'signpost', 'hero-static', 'hero-rigged']) {
  try { await shrink(n, 512, `${SRC}/pack`, `${OUT}/pack`); } catch (e) { console.warn(n, e.message); }
}
// Library convention (scripts/model-pivot.mjs): re-pivot the props into media/library/models/<id>.glb
// (bottom-centre origin, real size in metres, front along +Z) and refresh the manifest's file/bounds.
const { pivotPackModels } = await import('./model-pivot.mjs');
console.log(pivotPackModels(), 'pack models pivoted into media/library/models');
