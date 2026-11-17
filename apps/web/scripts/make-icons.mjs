// Writes the PNG app icons (192 and 512) without any image dependency.
// Run: node apps/web/scripts/make-icons.mjs
import { deflateSync, crc32 } from 'node:zlib';
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, '..', 'public', 'icons');

const BG = [17, 17, 17];
const ACCENT = [255, 214, 10];
const LIGHT = [245, 245, 245];

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const typeBuf = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])) >>> 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function png(size, pixel) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      const [r, g, b] = pixel(x / size, y / size);
      const i = y * (size * 3 + 1) + 1 + x * 3;
      raw[i] = r;
      raw[i + 1] = g;
      raw[i + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type RGB
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

// Same motif as icon.svg: an up chevron, a card, a down chevron, on a dark square.
function pixel(u, v) {
  const inTriUp = v >= 0.19 && v <= 0.375 && Math.abs(u - 0.5) <= (v - 0.19) * (0.09375 / 0.1875);
  const inTriDown = v >= 0.625 && v <= 0.81 && Math.abs(u - 0.5) <= (0.81 - v) * (0.09375 / 0.1875);
  const inCard = u >= 0.34375 && u <= 0.65625 && v >= 0.40625 && v <= 0.625;
  if (inTriUp || inTriDown) return ACCENT;
  if (inCard) return LIGHT;
  return BG;
}

for (const size of [192, 512]) {
  writeFileSync(join(out, `icon-${size}.png`), png(size, pixel));
  console.log(`wrote icons/icon-${size}.png`);
}
