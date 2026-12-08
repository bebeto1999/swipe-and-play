// Writes the studio's PWA icons: public/icons/icon.svg, icon-192.png, icon-512.png.
// An amber rounded square (#F2B33D) with the dark cube glyph from the runtime splash.
// Pure Node: a tiny PNG encoder (filter 0, deflateSync, CRC32) so nothing has to be installed.
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outDir = join(here, '..', 'public', 'icons');
mkdirSync(outDir, { recursive: true });

const AMBER = [0xf2, 0xb3, 0x3d];
const DARK = [0x14, 0x16, 0x1b];

// The cube from src/runtime/standalone.ts, in a 24-unit box: outline hexagon + three inner edges.
const CUBE_SEGMENTS = [
  [12, 2, 21, 7], [21, 7, 21, 17], [21, 17, 12, 22], [12, 22, 3, 17], [3, 17, 3, 7], [3, 7, 12, 2],
  [12, 12, 21, 7], [12, 12, 12, 22], [12, 12, 3, 7],
];

// ---- SVG ----
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
  <rect width="64" height="64" rx="18" fill="#F2B33D"/>
  <g fill="none" stroke="#14161B" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" transform="translate(14 14) scale(1.5)">
    <path d="M12 2l9 5v10l-9 5-9-5V7z"/>
    <path d="M12 12l9-5M12 12v10M12 12L3 7"/>
  </g>
</svg>
`;
writeFileSync(join(outDir, 'icon.svg'), svg);

// ---- raster helpers ----
function roundedRectCoverage(x, y, size, radius) {
  // Signed distance to a rounded square filling [0,size]; coverage from the distance (1 px anti-aliasing).
  const half = size / 2;
  const px = Math.abs(x - half) - (half - radius);
  const py = Math.abs(y - half) - (half - radius);
  const outside = Math.hypot(Math.max(px, 0), Math.max(py, 0));
  const inside = Math.min(Math.max(px, py), 0);
  const d = outside + inside - radius;
  return clamp01(0.5 - d);
}

function segmentDistance(x, y, ax, ay, bx, by) {
  const vx = bx - ax, vy = by - ay;
  const wx = x - ax, wy = y - ay;
  const len2 = vx * vx + vy * vy;
  const t = len2 > 0 ? clamp01((wx * vx + wy * vy) / len2) : 0;
  return Math.hypot(x - (ax + t * vx), y - (ay + t * vy));
}

function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }

function render(size) {
  const radius = size * 0.28;
  const glyph = size * 0.56;          // the splash uses a 36 px glyph on a 64 px tile
  const scale = glyph / 24;
  const offset = (size - glyph) / 2;
  const halfStroke = (2.2 * scale) / 2;
  const segs = CUBE_SEGMENTS.map(([ax, ay, bx, by]) => [offset + ax * scale, offset + ay * scale, offset + bx * scale, offset + by * scale]);
  const rows = [];
  for (let y = 0; y < size; y++) {
    const row = Buffer.alloc(1 + size * 4);
    row[0] = 0; // filter: none
    for (let x = 0; x < size; x++) {
      const cx = x + 0.5, cy = y + 0.5;
      const tile = roundedRectCoverage(cx, cy, size, radius);
      let d = Infinity;
      for (const [ax, ay, bx, by] of segs) { const sd = segmentDistance(cx, cy, ax, ay, bx, by); if (sd < d) d = sd; }
      const ink = clamp01(halfStroke - d + 0.5);
      const r = AMBER[0] + (DARK[0] - AMBER[0]) * ink;
      const g = AMBER[1] + (DARK[1] - AMBER[1]) * ink;
      const b = AMBER[2] + (DARK[2] - AMBER[2]) * ink;
      const o = 1 + x * 4;
      row[o] = Math.round(r); row[o + 1] = Math.round(g); row[o + 2] = Math.round(b); row[o + 3] = Math.round(tile * 255);
    }
    rows.push(row);
  }
  return Buffer.concat(rows);
}

// ---- PNG encoder ----
const CRC_TABLE = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
  const typeAndData = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(typeAndData), 0);
  return Buffer.concat([len, typeAndData, crc]);
}

function png(size, raw) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;  // bit depth
  ihdr[9] = 6;  // colour type: RGBA
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

for (const size of [192, 512]) {
  const file = join(outDir, `icon-${size}.png`);
  writeFileSync(file, png(size, render(size)));
  console.log(`wrote ${file}`);
}
console.log(`wrote ${join(outDir, 'icon.svg')}`);
