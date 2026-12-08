// Turns the generated source art in assets-src/generated into small game-ready files in media/library.
// Run: node scripts/optimize-assets.mjs
import sharp from 'sharp';
import { mkdirSync, statSync } from 'node:fs';

const SRC = '../../assets-src/generated';
const OUT = 'media/library';
mkdirSync(OUT, { recursive: true });

const jobs = [
  // name, max width, max height, quality, trim transparent edges
  ['block-tile', 256, 256, 86, false],
  ['blockburst-bg', 540, 960, 80, false],
  ['runner-bg', 540, 960, 80, false],
  ['blockburst-logo', 640, 640, 86, true],
  ['shuttlerush-logo', 640, 640, 86, true],
  ['runner-hero', 256, 256, 88, true],
  ['runner-coin', 160, 160, 88, true],
  ['runner-spikes', 256, 256, 88, true],
  ['runner-cloud', 384, 384, 85, true],
];

for (const [name, w, h, quality, trim] of jobs) {
  let img = sharp(`${SRC}/${name}.png`);
  // The block tile is tinted in the game: stretch its shading so the bevel still reads under strong colours.
  if (name === 'block-tile') img = sharp(await img.greyscale().linear(2.06, -270).png().toBuffer());
  if (trim) img = sharp(await img.trim({ threshold: 1 }).png().toBuffer());
  const out = `${OUT}/${name}.webp`;
  const info = await img.resize({ width: w, height: h, fit: 'inside', withoutEnlargement: true }).webp({ quality, alphaQuality: 90, effort: 6 }).toFile(out);
  console.log(`${name}.webp`.padEnd(24), `${info.width}x${info.height}`.padEnd(10), `${(statSync(out).size / 1024).toFixed(0)} KB`);
}
