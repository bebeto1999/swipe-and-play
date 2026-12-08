/**
 * Builds the small pixel font the 'retro' game UI theme uses ("mMiner Pixel", original 5×7 glyphs
 * drawn for mMiner) as a WOFF 1.0 file and writes it as a data URL to src/runtime/fonts/pixel-font.ts.
 *
 *   node scripts/make-pixel-font.mjs
 *
 * Each glyph is a 5×7 grid (an 8th row hangs below the baseline for , ; and the like). Pixel blobs are
 * traced into outlines (shared edges removed), so the font has no seams at any size. Lowercase maps to
 * the capitals. One pixel is 125 units of a 1000-unit em: at 16 px the pixels are exactly 2 px.
 */
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const G = {
  ' ': [],
  A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  B: ['####.', '#...#', '#...#', '####.', '#...#', '#...#', '####.'],
  C: ['.###.', '#...#', '#....', '#....', '#....', '#...#', '.###.'],
  D: ['####.', '#...#', '#...#', '#...#', '#...#', '#...#', '####.'],
  E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
  F: ['#####', '#....', '#....', '####.', '#....', '#....', '#....'],
  G: ['.###.', '#...#', '#....', '#.###', '#...#', '#...#', '.####'],
  H: ['#...#', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
  I: ['.###.', '..#..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  J: ['..###', '...#.', '...#.', '...#.', '...#.', '#..#.', '.##..'],
  K: ['#...#', '#..#.', '#.#..', '##...', '#.#..', '#..#.', '#...#'],
  L: ['#....', '#....', '#....', '#....', '#....', '#....', '#####'],
  M: ['#...#', '##.##', '#.#.#', '#.#.#', '#...#', '#...#', '#...#'],
  N: ['#...#', '#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#'],
  O: ['.###.', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  P: ['####.', '#...#', '#...#', '####.', '#....', '#....', '#....'],
  Q: ['.###.', '#...#', '#...#', '#...#', '#.#.#', '#..#.', '.##.#'],
  R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
  S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
  T: ['#####', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  U: ['#...#', '#...#', '#...#', '#...#', '#...#', '#...#', '.###.'],
  V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
  W: ['#...#', '#...#', '#...#', '#.#.#', '#.#.#', '#.#.#', '.#.#.'],
  X: ['#...#', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '#...#'],
  Y: ['#...#', '#...#', '.#.#.', '..#..', '..#..', '..#..', '..#..'],
  Z: ['#####', '....#', '...#.', '..#..', '.#...', '#....', '#####'],
  0: ['.###.', '#...#', '#..##', '#.#.#', '##..#', '#...#', '.###.'],
  1: ['..#..', '.##..', '..#..', '..#..', '..#..', '..#..', '.###.'],
  2: ['.###.', '#...#', '....#', '...#.', '..#..', '.#...', '#####'],
  3: ['#####', '...#.', '..#..', '...#.', '....#', '#...#', '.###.'],
  4: ['...#.', '..##.', '.#.#.', '#..#.', '#####', '...#.', '...#.'],
  5: ['#####', '#....', '####.', '....#', '....#', '#...#', '.###.'],
  6: ['..##.', '.#...', '#....', '####.', '#...#', '#...#', '.###.'],
  7: ['#####', '....#', '...#.', '..#..', '.#...', '.#...', '.#...'],
  8: ['.###.', '#...#', '#...#', '.###.', '#...#', '#...#', '.###.'],
  9: ['.###.', '#...#', '#...#', '.####', '....#', '...#.', '.##..'],
  '!': ['..#..', '..#..', '..#..', '..#..', '..#..', '.....', '..#..'],
  '"': ['.#.#.', '.#.#.', '.#.#.', '.....', '.....', '.....', '.....'],
  '#': ['.#.#.', '.#.#.', '#####', '.#.#.', '#####', '.#.#.', '.#.#.'],
  $: ['..#..', '.####', '#.#..', '.###.', '..#.#', '####.', '..#..'],
  '%': ['##...', '##..#', '...#.', '..#..', '.#...', '#..##', '...##'],
  '&': ['.##..', '#..#.', '#.#..', '.#...', '#.#.#', '#..#.', '.##.#'],
  "'": ['..#..', '..#..', '.#...', '.....', '.....', '.....', '.....'],
  '(': ['...#.', '..#..', '.#...', '.#...', '.#...', '..#..', '...#.'],
  ')': ['.#...', '..#..', '...#.', '...#.', '...#.', '..#..', '.#...'],
  '*': ['.....', '..#..', '#.#.#', '.###.', '#.#.#', '..#..', '.....'],
  '+': ['.....', '..#..', '..#..', '#####', '..#..', '..#..', '.....'],
  ',': ['.....', '.....', '.....', '.....', '.....', '.##..', '..#..', '.#...'],
  '-': ['.....', '.....', '.....', '#####', '.....', '.....', '.....'],
  '.': ['.....', '.....', '.....', '.....', '.....', '.##..', '.##..'],
  '/': ['.....', '....#', '...#.', '..#..', '.#...', '#....', '.....'],
  ':': ['.....', '.##..', '.##..', '.....', '.##..', '.##..', '.....'],
  ';': ['.....', '.##..', '.##..', '.....', '.##..', '..#..', '.#...'],
  '<': ['...#.', '..#..', '.#...', '#....', '.#...', '..#..', '...#.'],
  '=': ['.....', '.....', '#####', '.....', '#####', '.....', '.....'],
  '>': ['.#...', '..#..', '...#.', '....#', '...#.', '..#..', '.#...'],
  '?': ['.###.', '#...#', '....#', '...#.', '..#..', '.....', '..#..'],
  '@': ['.###.', '#...#', '....#', '.##.#', '#.#.#', '#.#.#', '.###.'],
  '[': ['.###.', '.#...', '.#...', '.#...', '.#...', '.#...', '.###.'],
  '\\': ['.....', '#....', '.#...', '..#..', '...#.', '....#', '.....'],
  ']': ['.###.', '...#.', '...#.', '...#.', '...#.', '...#.', '.###.'],
  '^': ['..#..', '.#.#.', '#...#', '.....', '.....', '.....', '.....'],
  _: ['.....', '.....', '.....', '.....', '.....', '.....', '#####'],
  '`': ['.#...', '..#..', '...#.', '.....', '.....', '.....', '.....'],
  '{': ['...#.', '..#..', '..#..', '.#...', '..#..', '..#..', '...#.'],
  '|': ['..#..', '..#..', '..#..', '..#..', '..#..', '..#..', '..#..'],
  '}': ['.#...', '..#..', '..#..', '...#.', '..#..', '..#..', '.#...'],
  '~': ['.....', '.....', '.#...', '#.#.#', '...#.', '.....', '.....'],
  '×': ['.....', '#...#', '.#.#.', '..#..', '.#.#.', '#...#', '.....'], // ×
  '·': ['.....', '.....', '.....', '..#..', '.....', '.....', '.....'], // ·
  '•': ['.....', '.....', '.###.', '.###.', '.###.', '.....', '.....'], // •
  '←': ['.....', '..#..', '.#...', '#####', '.#...', '..#..', '.....'], // ←
  '→': ['.....', '..#..', '...#.', '#####', '...#.', '..#..', '.....'], // →
  '★': ['..#..', '..#..', '#####', '.###.', '.###.', '.#.#.', '#...#'], // ★
  '♥': ['.....', '.#.#.', '#####', '#####', '.###.', '..#..', '.....'], // ♥
};

const P = 125; // units per pixel
const ADV = 6 * P;
const ASC = 1000, DESC = 250;

/** Traces filled pixels into closed outlines (clockwise outside, counter-clockwise holes; y up). */
function trace(rows) {
  const edges = new Map();
  const key = (a, b) => `${a[0]},${a[1]}>${b[0]},${b[1]}`;
  const add = (a, b) => { const r = key(b, a); if (edges.has(r)) edges.delete(r); else edges.set(key(a, b), [a, b]); };
  rows.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      if (row[c] !== '#') continue;
      const x = c, y = 6 - r; // row 6 sits on the baseline, row 7 hangs below
      add([x, y], [x, y + 1]); add([x, y + 1], [x + 1, y + 1]); add([x + 1, y + 1], [x + 1, y]); add([x + 1, y], [x, y]);
    }
  });
  const from = new Map();
  for (const [k, e] of edges) { const s = `${e[0][0]},${e[0][1]}`; if (!from.has(s)) from.set(s, []); from.get(s).push(k); }
  const contours = [];
  while (edges.size) {
    const firstKey = edges.keys().next().value;
    let e = edges.get(firstKey);
    const pts = [];
    while (e) {
      const k = key(e[0], e[1]);
      edges.delete(k);
      const s = `${e[0][0]},${e[0][1]}`;
      from.set(s, from.get(s).filter((x) => x !== k));
      pts.push(e[0]);
      const nextFrom = (from.get(`${e[1][0]},${e[1][1]}`) ?? []).filter((x) => edges.has(x));
      if (!nextFrom.length) break;
      // At a corner where two blobs touch, turn right (keeps loops simple).
      const dir = [e[1][0] - e[0][0], e[1][1] - e[0][1]];
      const right = [dir[1], -dir[0]];
      const pick = nextFrom.find((x) => { const n = edges.get(x); return n[1][0] - n[0][0] === right[0] && n[1][1] - n[0][1] === right[1]; }) ?? nextFrom[0];
      e = edges.get(pick);
    }
    // Drop points in the middle of straight runs.
    const simple = pts.filter((p, i) => {
      const a = pts[(i - 1 + pts.length) % pts.length], b = pts[(i + 1) % pts.length];
      return !((a[0] === p[0] && p[0] === b[0]) || (a[1] === p[1] && p[1] === b[1]));
    });
    contours.push(simple.map(([x, y]) => [x * P, y * P]));
  }
  return contours;
}

class Buf {
  constructor() { this.b = []; }
  u8(v) { this.b.push(v & 255); return this; }
  u16(v) { this.b.push((v >> 8) & 255, v & 255); return this; }
  i16(v) { return this.u16(v < 0 ? v + 65536 : v); }
  u32(v) { this.b.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255); return this; }
  bytes(a) { for (const x of a) this.b.push(x); return this; }
  tag(s) { for (const ch of s) this.b.push(ch.charCodeAt(0)); return this; }
  get length() { return this.b.length; }
  out() { return Uint8Array.from(this.b); }
}

// ---- glyph order: .notdef, then the table above ----
const chars = Object.keys(G);
const glyphs = [{ name: '.notdef', contours: [[[P, 0], [P, 7 * P], [5 * P, 7 * P], [5 * P, 0]], [[2 * P, P], [4 * P, P], [4 * P, 6 * P], [2 * P, 6 * P]]] }];
for (const ch of chars) glyphs.push({ ch, contours: trace(G[ch]) });

const glyf = new Buf();
const loca = [];
let maxPoints = 0, maxContours = 0;
const bounds = [];
for (const g of glyphs) {
  loca.push(glyf.length);
  if (!g.contours.length) { bounds.push(null); continue; }
  const all = g.contours.flat();
  const xs = all.map((p) => p[0]), ys = all.map((p) => p[1]);
  const bb = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  bounds.push(bb);
  maxPoints = Math.max(maxPoints, all.length); maxContours = Math.max(maxContours, g.contours.length);
  glyf.i16(g.contours.length).i16(bb[0]).i16(bb[1]).i16(bb[2]).i16(bb[3]);
  let n = -1;
  for (const c of g.contours) { n += c.length; glyf.u16(n); }
  glyf.u16(0); // no instructions
  for (let i = 0; i < all.length; i++) glyf.u8(1); // on-curve, 16-bit deltas
  let px = 0; for (const p of all) { glyf.i16(p[0] - px); px = p[0]; }
  let py = 0; for (const p of all) { glyf.i16(p[1] - py); py = p[1]; }
  while (glyf.length % 4) glyf.u8(0);
}
loca.push(glyf.length);
const numGlyphs = glyphs.length;
const allB = bounds.filter(Boolean);
const fxMin = Math.min(...allB.map((b) => b[0])), fyMin = Math.min(...allB.map((b) => b[1]));
const fxMax = Math.max(...allB.map((b) => b[2])), fyMax = Math.max(...allB.map((b) => b[3]));

const locaB = new Buf(); for (const o of loca) locaB.u32(o);

const head = new Buf().u32(0x00010000).u32(0x00010000).u32(0).u32(0x5F0F3CF5).u16(0x000B).u16(1000)
  .u32(0).u32(0xE0000000).u32(0).u32(0xE0000000) // created / modified (any fixed date)
  .i16(fxMin).i16(fyMin).i16(fxMax).i16(fyMax).u16(0).u16(8).i16(2).i16(1).i16(0);

const lsbs = bounds.map((b) => (b ? b[0] : 0));
const hhea = new Buf().u32(0x00010000).i16(ASC).i16(-DESC).i16(0).u16(ADV).i16(Math.min(...lsbs)).i16(Math.min(...bounds.map((b) => (b ? ADV - b[2] : 0))))
  .i16(fxMax).i16(1).i16(0).i16(0).i16(0).i16(0).i16(0).i16(0).i16(0).u16(numGlyphs);

const maxp = new Buf().u32(0x00010000).u16(numGlyphs).u16(maxPoints).u16(maxContours).u16(0).u16(0).u16(2).u16(0).u16(0).u16(0).u16(0).u16(0).u16(0).u16(0).u16(0);

const hmtx = new Buf(); for (let i = 0; i < numGlyphs; i++) hmtx.u16(ADV).i16(lsbs[i]);

// cmap format 4: capitals, digits, punctuation, lowercase → capitals, a few symbols.
const map = new Map();
chars.forEach((ch, i) => { map.set(ch.codePointAt(0), i + 1); });
for (let c = 97; c <= 122; c++) map.set(c, map.get(c - 32));
map.set(0xA0, map.get(32));
const codes = [...map.keys()].filter((c) => c <= 0xFFFF).sort((a, b) => a - b);
const segs = codes.map((c) => ({ start: c, end: c, delta: (map.get(c) - c + 65536) % 65536 }));
segs.push({ start: 0xFFFF, end: 0xFFFF, delta: 1 });
const segX2 = segs.length * 2;
const searchRange = 2 * 2 ** Math.floor(Math.log2(segs.length));
const sub = new Buf().u16(4).u16(16 + segs.length * 8).u16(0).u16(segX2).u16(searchRange).u16(Math.log2(searchRange / 2)).u16(segX2 - searchRange);
for (const s of segs) sub.u16(s.end);
sub.u16(0);
for (const s of segs) sub.u16(s.start);
for (const s of segs) sub.u16(s.delta);
for (let i = 0; i < segs.length; i++) sub.u16(0);
const cmap = new Buf().u16(0).u16(1).u16(3).u16(1).u32(12).bytes(sub.out());

const os2 = new Buf().u16(4).i16(ADV).u16(400).u16(5).u16(0)
  .i16(650).i16(600).i16(0).i16(75).i16(650).i16(600).i16(0).i16(350).i16(P).i16(375).i16(0)
  .bytes([2, 0, 6, 9, 0, 0, 0, 0, 0, 0]) // panose: monospaced
  .u32(1).u32(0).u32(0).u32(0).tag('MMNR').u16(0x40).u16(32).u16(0x2665)
  .i16(ASC).i16(-DESC).i16(0).u16(ASC).u16(DESC).u32(1).u32(0).i16(5 * P).i16(7 * P).u16(0).u16(32).u16(1);

const names = [[0, 'Original glyphs drawn for mMiner'], [1, 'mMiner Pixel'], [2, 'Regular'], [3, 'mMiner Pixel Regular 1.0'], [4, 'mMiner Pixel'], [5, 'Version 1.0'], [6, 'mMinerPixel-Regular']];
const strs = names.map(([, s]) => { const b = new Buf(); for (const ch of s) b.u16(ch.charCodeAt(0)); return b.out(); });
const name = new Buf().u16(0).u16(names.length).u16(6 + names.length * 12);
let off = 0;
names.forEach(([id], i) => { name.u16(3).u16(1).u16(0x409).u16(id).u16(strs[i].length).u16(off); off += strs[i].length; });
for (const s of strs) name.bytes(s);

const post = new Buf().u32(0x00030000).u32(0).i16(-P).i16(P).u32(1).u32(0).u32(0).u32(0).u32(0);

const tables = { 'OS/2': os2, cmap, glyf, head, hhea, hmtx, loca: locaB, maxp, name, post };
const tags = Object.keys(tables).sort();

function checksum(bytes) {
  let sum = 0;
  for (let i = 0; i < bytes.length; i += 4) sum = (sum + (((bytes[i] << 24) | ((bytes[i + 1] ?? 0) << 16) | ((bytes[i + 2] ?? 0) << 8) | (bytes[i + 3] ?? 0)) >>> 0)) >>> 0;
  return sum;
}
const pad = (a) => { const n = (a.length + 3) & ~3; const o = new Uint8Array(n); o.set(a); return o; };

// Build the plain sfnt first to get head.checkSumAdjustment right.
const data = Object.fromEntries(tags.map((t) => [t, tables[t].out()]));
const sf = new Buf();
const nT = tags.length, es = Math.floor(Math.log2(nT));
sf.u32(0x00010000).u16(nT).u16(16 * 2 ** es).u16(es).u16(nT * 16 - 16 * 2 ** es);
let at = 12 + 16 * nT;
const dir = [];
for (const t of tags) { dir.push({ t, at, len: data[t].length, sum: checksum(pad(data[t])) }); at += pad(data[t]).length; }
for (const d of dir) sf.tag(d.t).u32(d.sum).u32(d.at).u32(d.len);
for (const t of tags) sf.bytes(pad(data[t]));
const sfnt = sf.out();
const adj = (0xB1B0AFBA - checksum(sfnt)) >>> 0;
const headAt = dir.find((d) => d.t === 'head').at;
data.head[8] = adj >>> 24; data.head[9] = (adj >>> 16) & 255; data.head[10] = (adj >>> 8) & 255; data.head[11] = adj & 255;

// WOFF 1.0 wrapper (zlib per table).
const parts = tags.map((t) => { const raw = data[t]; const z = deflateSync(raw, { level: 9 }); return { t, raw, comp: z.length < raw.length ? z : raw, sum: dir.find((d) => d.t === t).sum }; });
const total = 44 + 20 * parts.length + parts.reduce((s, p) => s + pad(p.comp).length, 0);
const w = new Buf().tag('wOFF').u32(0x00010000).u32(total).u16(parts.length).u16(0).u32(sfnt.length).u16(1).u16(0).u32(0).u32(0).u32(0).u32(0).u32(0);
let wo = 44 + 20 * parts.length;
for (const p of parts) { w.tag(p.t).u32(wo).u32(p.comp.length).u32(p.raw.length).u32(p.sum); wo += pad(p.comp).length; }
for (const p of parts) w.bytes(pad(p.comp));
const woff = w.out();
void headAt;

const b64 = Buffer.from(woff).toString('base64');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = resolve(root, 'src/runtime/fonts/pixel-font.ts');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, `/**
 * "mMiner Pixel": a 5×7 pixel font drawn for mMiner (original glyphs), used by the 'retro' game UI
 * theme. WOFF ${woff.length} bytes (sfnt ${sfnt.length}), ${numGlyphs} glyphs, lowercase shows as capitals.
 * Generated by scripts/make-pixel-font.mjs; do not edit by hand.
 */
export const PIXEL_FONT_FAMILY = 'mMiner Pixel';
export const PIXEL_FONT_URL = 'data:font/woff;base64,${b64}';
`);
console.log(`pixel font: ${numGlyphs} glyphs, sfnt ${sfnt.length} B, woff ${woff.length} B, base64 ${b64.length} chars → ${out}`);
