import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, join, resolve } from 'node:path';
import { ART_SLOTS, PACK_MANIFEST_FILE, checkFrame, slotKindOf, type ArtSlotKind, type LicenseTag, type RgbaImage } from '@sap/deck/art';
import { validateAtlasManifest, type AtlasManifest } from '@sap/deck/atlas';
import { DECK_ID_PATTERN } from '@sap/deck/vocabulary';
import { nameProblems, type NameText } from '@sap/shared/names';
import { assemblePack, renderSources, type BuiltPack, type PackFrameIn, type PackSoundIn } from './build';
import { DRAWN_SHAPES, nearestOf, type DrawnShape } from './draw';
import { drawPaletteOf, SHEET_PALETTE_MERGE } from './fromSheets';
import { hardenAlpha, parseHex, quantize } from './pixels';
import { SHEETS_DIR } from './recipe';
import { cutCell, cutSheet, despeckle, extractPalette, fitFrame, fitScale, stretchFrame } from './sheetcut';
import type { Shell } from './shell';
import { decodeImage, decodeWebp } from './webp';

/**
 * A DERIVED pack (v2.0 step 10, `e2five0`): slots beside an existing pack's. `packages/packs/sheets/<id>/derive.json`
 * names a base pack already on disk (`apps/web/public/packs/<base>/`), cells of saved sheets anywhere under
 * `packages/packs/sheets/` (the five loops' heroes in `sheets/loops/`) that become slots of the new pack (the base's slot
 * of the same id is replaced: the flyer's songbird is `hero`), and shapes this package draws for itself (`DRAWN_SHAPES`:
 * the runner's spike). The base's frames, layers and sounds are kept pixel for pixel and byte for byte: the new palette is
 * the base's plus the new art's own colours (median cut, near colours folded, those near a base colour dropped, the most
 * used first, 32 at most), so every base pixel is still on it. Each new frame is cut, scaled at one scale per slot,
 * hardened, snapped to the palette, despeckled and checked with `checkFrame`; a refused frame stops the pack (no
 * fallback: the art was looked at before it was named here). No credit is spent: the sheets are the ones step 8 saved.
 */
export const DERIVE_FILE = 'derive.json';
/** The art spec's palette cap (a pack has 4 to 32 colours). */
export const PALETTE_MAX = 32;

export interface DeriveCell {
  /** The cell's number on its sheet, 1 to 16 in reading order. */
  cell: number;
  slot: string;
  pose?: string;
  /**
   * v2.0 step 10b: the cell in another colour: every pixel of the `from` colour's hue (within `RECOLOUR_HUE` degrees, and
   * coloured enough) takes the `to` colour's hue, saturation and lightness by the same steps (its shade tone with it);
   * the rest (the outline, the cream, a stripe of another hue) is kept. The hill driver's buggy in two more paints.
   */
  recolour?: { from: string; to: string };
}

export interface DeriveSheet {
  /** The sheet, relative to the derive folder (`../loops/heroes-a.webp`). */
  file: string;
  /** The key colour its prompt asked for (the cutter keys by alpha when the sheet came back see-through). */
  key: string;
  /** Where its provenance is (a `sources.json` with the prompt word for word), relative to the derive folder. */
  sources: string;
  cells: DeriveCell[];
}

export interface DeriveRecipe {
  pack: string;
  name: string;
  theme: string[];
  /** The pack whose frames, layers and sounds this one keeps. */
  base: string;
  sheets: DeriveSheet[];
  drawn?: Array<{ slot: string; draw: DrawnShape }>;
}

export class DerivePackError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DerivePackError';
  }
}

export function readDerive(dir: string): DeriveRecipe {
  return JSON.parse(readFileSync(join(dir, DERIVE_FILE), 'utf8')) as DeriveRecipe;
}

/** The derive folders under a directory (the directory itself when it holds a `derive.json`). */
export function deriveDirs(dir = SHEETS_DIR): string[] {
  if (!existsSync(dir)) return [];
  if (existsSync(join(dir, DERIVE_FILE))) return [dir];
  return readdirSync(dir)
    .map((name) => join(dir, name))
    .filter((path) => statSync(path).isDirectory() && existsSync(join(path, DERIVE_FILE)))
    .sort();
}

/** The theme words of a derived pack, or null when no derive folder names it. */
export function deriveTheme(id: string, dir = SHEETS_DIR): string[] | null {
  const folder = join(dir, id);
  return existsSync(join(folder, DERIVE_FILE)) ? [...readDerive(folder).theme] : null;
}

/** Other games' names in a derive recipe (its pack name as a title, its theme words). */
export function deriveNameIssues(recipe: Pick<DeriveRecipe, 'name' | 'theme'>): string[] {
  const texts: NameText[] = [{ text: recipe.name, title: true }, ...recipe.theme.map((text) => ({ text }))];
  return nameProblems(texts).map((p) => `names: "${p.text}": ${p.message}`);
}

/** Every derive recipe whose words carry another game's name (`packs:check`). */
export function deriveNameProblems(dir = SHEETS_DIR): string[] {
  return deriveDirs(dir).flatMap((path) => {
    const recipe = readDerive(path);
    return deriveNameIssues(recipe).map((issue) => `${recipe.pack} derive: ${issue}`);
  });
}

/** What is wrong with a derive recipe (empty when it can be built). */
export function deriveIssues(recipe: DeriveRecipe): string[] {
  const issues = [...deriveNameIssues(recipe)];
  if (!DECK_ID_PATTERN.test(recipe.pack)) issues.push(`"${recipe.pack}" is not a pack id`);
  if (!DECK_ID_PATTERN.test(recipe.base) || recipe.base === recipe.pack) issues.push(`"${recipe.base}" is not another pack's id`);
  const seen = new Set<string>();
  const slotOf = (slot: string, pose: string, at: string) => {
    if (!slotKindOf(slot)) issues.push(`${at}: "${slot}" is not a slot id`);
    const key = `${slot}.${pose}`;
    if (seen.has(key)) issues.push(`${at}: ${key} twice`);
    seen.add(key);
  };
  for (const sheet of recipe.sheets) {
    for (const c of sheet.cells) {
      if (!Number.isInteger(c.cell) || c.cell < 1 || c.cell > 16) issues.push(`${sheet.file}: cell ${c.cell} is not 1 to 16`);
      if (c.recolour && !(HEX.test(c.recolour.from) && HEX.test(c.recolour.to))) issues.push(`${sheet.file} cell ${c.cell}: a recolour is two #rrggbb colours`);
      slotOf(c.slot, c.pose ?? 'still', `${sheet.file} cell ${c.cell}`);
    }
  }
  for (const d of recipe.drawn ?? []) {
    if (!(d.draw in DRAWN_SHAPES)) issues.push(`drawn ${d.slot}: no shape "${d.draw}"`);
    slotOf(d.slot, 'still', `drawn ${d.slot}`);
  }
  return issues;
}

const HEX = /^#[0-9a-f]{6}$/i;
/** v2.0 step 10b: how near a pixel's hue must be to a recolour's `from` (degrees), and how coloured (HSL saturation). */
export const RECOLOUR_HUE = 28;
export const RECOLOUR_SATURATION = 0.18;

function hsl(r: number, g: number, b: number): [number, number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === rn ? (gn - bn) / d + (gn < bn ? 6 : 0) : max === gn ? (bn - rn) / d + 2 : (rn - gn) / d + 4;
  return [h * 60, s, l];
}
function rgbOfHsl(h: number, s: number, l: number): [number, number, number] {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

/** v2.0 step 10b: an image with the `from` colour's hue family moved to the `to` colour (`DeriveCell.recolour`). */
export function recolourImage(image: RgbaImage, from: string, to: string): RgbaImage {
  const [fr, fg, fb] = channels(from);
  const [tr, tg, tb] = channels(to);
  const [fh, fs, fl] = hsl(fr, fg, fb);
  const [th, ts, tl] = hsl(tr, tg, tb);
  const out = new Uint8ClampedArray(image.rgba);
  for (let i = 0; i < out.length; i += 4) {
    if ((out[i + 3] ?? 0) === 0) continue;
    const [h, s, l] = hsl(out[i] ?? 0, out[i + 1] ?? 0, out[i + 2] ?? 0);
    const off = Math.abs(((h - fh + 540) % 360) - 180);
    if (off > RECOLOUR_HUE || s < RECOLOUR_SATURATION) continue;
    const [r, g, b] = rgbOfHsl((th + (h - fh) + 360) % 360, Math.max(0, Math.min(1, fs > 0 ? (s * ts) / fs : ts)), Math.max(0, Math.min(1, l + (tl - fl))));
    out[i] = r;
    out[i + 1] = g;
    out[i + 2] = b;
  }
  return { width: image.width, height: image.height, rgba: out };
}

/** One sheet's provenance from a `sources.json` (a generated pack's `sheets` or `loops/`'s `files`). */
export function sheetSource(sourcesFile: string, file: string): { model: string; job: string; prompt: string } | null {
  if (!existsSync(sourcesFile)) return null;
  const parsed = JSON.parse(readFileSync(sourcesFile, 'utf8')) as { sheets?: unknown[]; files?: unknown[] };
  const list = (parsed.sheets ?? parsed.files ?? []) as Array<{ file?: string; model?: string; job?: string; prompt?: string }>;
  const found = list.find((s) => s.file === file);
  return found ? { model: found.model ?? 'unrecorded model', job: found.job ?? '', prompt: found.prompt ?? '' } : null;
}

/** A base pack's frames as images (cut from its atlases by the manifest), its sounds as bytes. */
export function readBasePack(packsDir: string, id: string): { manifest: AtlasManifest; frames: PackFrameIn[]; sounds: PackSoundIn[] } {
  const folder = join(packsDir, id);
  const file = join(folder, PACK_MANIFEST_FILE);
  if (!existsSync(file)) throw new DerivePackError(`no base pack "${id}" on disk (run: npm run packs)`);
  const valid = validateAtlasManifest(readFileSync(file, 'utf8'));
  if (!valid.ok) throw new DerivePackError(`the base pack "${id}" does not pass its own check`);
  const manifest = valid.deck;
  const atlases = new Map(manifest.atlases.map((a) => [a.file, decodeWebp(new Uint8Array(readFileSync(join(folder, a.file))))]));
  const frames: PackFrameIn[] = [];
  for (const slot of manifest.slots) {
    const kind = slotKindOf(slot.id);
    if (!kind) continue;
    const { w, h } = ART_SLOTS[kind];
    for (const f of slot.frames) {
      const atlas = atlases.get(f.atlas);
      if (!atlas) throw new DerivePackError(`${id}: no atlas ${f.atlas}`);
      const rgba = new Uint8ClampedArray(w * h * 4);
      for (let row = 0; row < h; row += 1) rgba.set(atlas.rgba.subarray(((f.y + row) * atlas.width + f.x) * 4, ((f.y + row) * atlas.width + f.x + w) * 4), row * w * 4);
      frames.push({ slot: slot.id, pose: f.pose, kind, image: { width: w, height: h, rgba }, license: slot.license as LicenseTag, source: slot.source, ...(slot.credit ? { credit: slot.credit } : {}) });
    }
  }
  const sounds: PackSoundIn[] = (manifest.sounds ?? []).map((s) => ({ id: s.id, kind: s.kind, file: s.file, bytes: new Uint8Array(readFileSync(join(folder, s.file))), license: s.license as LicenseTag, source: s.source, ...(s.credit ? { credit: s.credit } : {}) }));
  return { manifest, frames, sounds };
}

const channels = (hex: string): [number, number, number] => {
  const c = parseHex(hex);
  return [(c >> 16) & 255, (c >> 8) & 255, c & 255];
};
const near = (a: string, b: string, merge: number) => {
  const [r1, g1, b1] = channels(a);
  const [r2, g2, b2] = channels(b);
  return Math.max(Math.abs(r1 - r2), Math.abs(g1 - g2), Math.abs(b1 - b2)) < merge;
};

/** The palette colour nearest `hex` a third darker (never `hex` itself): a drawn shape's one shade tone. */
export function shadeOf(hex: string, palette: ReadonlyArray<string>): string {
  const [r, g, b] = channels(hex).map((v) => v * 0.68) as [number, number, number];
  let best = hex;
  let bestD = Number.POSITIVE_INFINITY;
  for (const c of palette) {
    if (c === hex) continue;
    const [r2, g2, b2] = channels(c);
    const d = (r - r2) ** 2 + (g - g2) ** 2 + (b - b2) ** 2;
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

/** The base palette plus the new art's own colours: the most used first, none near a base colour, `PALETTE_MAX` in all. */
export function widenPalette(base: ReadonlyArray<string>, images: ReadonlyArray<RgbaImage>, max = PALETTE_MAX, merge = SHEET_PALETTE_MERGE): string[] {
  const room = max - base.length;
  if (room <= 0 || !images.length) return [...base];
  const candidates = extractPalette(images, max, merge).filter((c) => !base.some((b) => near(b, c, merge)));
  if (!candidates.length) return [...base];
  // Rank by the pixels each would take in the widened palette.
  const all = [...base, ...candidates];
  const use = new Map<string, number>();
  for (const image of images) {
    const snapped = quantize(image, all);
    for (let i = 0; i < snapped.rgba.length; i += 4) {
      if ((snapped.rgba[i + 3] ?? 0) < 128) continue;
      const hex = `#${(((snapped.rgba[i] ?? 0) << 16) | ((snapped.rgba[i + 1] ?? 0) << 8) | (snapped.rgba[i + 2] ?? 0)).toString(16).padStart(6, '0')}`;
      use.set(hex, (use.get(hex) ?? 0) + 1);
    }
  }
  const ranked = [...candidates].sort((a, b) => (use.get(b) ?? 0) - (use.get(a) ?? 0) || a.localeCompare(b));
  return [...base, ...ranked.slice(0, room)];
}

/** Builds a derived pack from its folder (`packsDir`: where its base is on disk). */
export async function buildDerivedPack(dir: string, packsDir: string, shell: Shell): Promise<BuiltPack> {
  const recipe = readDerive(dir);
  const problems = deriveIssues(recipe);
  if (problems.length) throw new DerivePackError(`${recipe.pack}: ${problems.join('; ')}`);
  const base = readBasePack(packsDir, recipe.base);

  // 1. The new art: each sheet's named cells, one scale per slot (tiles stretched), hardened.
  const raw: Array<{ slot: string; pose: string; kind: ArtSlotKind; image: RgbaImage; license: LicenseTag; source: string }> = [];
  for (const sheet of recipe.sheets) {
    const path = resolve(dir, sheet.file);
    const image = decodeImage(new Uint8Array(readFileSync(path)));
    const cut = cutSheet(image, sheet.key);
    const provenance = sheetSource(resolve(dir, sheet.sources), basename(sheet.file));
    const where = `${basename(dirname(path))}/${basename(path)}`;
    const bySlot = new Map<string, Array<{ cell: DeriveCell; art: RgbaImage }>>();
    for (const c of sheet.cells) {
      const found = cut.cells[c.cell - 1];
      const cutArt = found ? cutCell(image, cut, found) : null;
      if (!cutArt) throw new DerivePackError(`${recipe.pack}: ${where} cell ${c.cell} is empty`);
      const art = c.recolour ? recolourImage(cutArt, c.recolour.from, c.recolour.to) : cutArt;
      bySlot.set(c.slot, [...(bySlot.get(c.slot) ?? []), { cell: c, art }]);
    }
    for (const [slot, list] of bySlot) {
      const kind = slotKindOf(slot)!;
      const spec = ART_SLOTS[kind];
      const scale = Math.min(...list.map((l) => fitScale(l.art.width, l.art.height, spec.w)));
      for (const { cell, art } of list) {
        const framed = kind === 'tile' ? stretchFrame(art, spec.w, spec.h) : fitFrame(art, spec.w, spec.h, scale);
        const job = provenance?.job ? `, job ${provenance.job.slice(0, 8)}` : '';
        raw.push({ slot, pose: cell.pose ?? 'still', kind, image: hardenAlpha(framed), license: 'generated', source: `higgsfield ${provenance?.model ?? 'unrecorded model'}: ${where} cell ${cell.cell}${job} (sheets/${basename(dirname(path))}/sources.json)`.slice(0, 200) });
      }
    }
  }

  // 2. The palette: the base's, widened by the new art's colours; the drawn shapes take the base's own colours.
  const palette = widenPalette(base.manifest.palette, raw.map((r) => r.image));
  const own = { ...drawPaletteOf(base.manifest.palette) };
  // The drawn shapes' one shade tone: the base colour nearest the pop colour a third darker.
  own.body2 = shadeOf(own.pop, base.manifest.palette);
  const drawn = await renderSources(
    (recipe.drawn ?? []).map((d) => ({ slot: d.slot, pose: 'still', kind: DRAWN_SHAPES[d.draw].kind, svg: DRAWN_SHAPES[d.draw].svg(own, nearestOf(base.manifest.palette)), source: '' })),
    shell,
  );
  for (const d of drawn) raw.push({ slot: d.slot, pose: 'still', kind: d.kind, image: hardenAlpha(d.image), license: 'own', source: `drawn by @sap/packs in the ${recipe.name} palette (a ${(recipe.drawn ?? []).find((x) => x.slot === d.slot)?.draw ?? 'shape'})` });

  // 3. Every new frame snapped, despeckled and checked; a refusal stops the pack.
  const frames: PackFrameIn[] = [];
  for (const r of raw) {
    const image = despeckle(quantize(r.image, palette));
    const issues = checkFrame(image, r.kind, { palette }).issues;
    if (issues.length) throw new DerivePackError(`${recipe.pack} ${r.slot}.${r.pose}: ${issues.map((i) => i.message).join('; ')}`);
    frames.push({ slot: r.slot, pose: r.pose, kind: r.kind, image, license: r.license, source: r.source });
  }

  // 4. The base's frames, but for the slots the new art replaces; the new art after them (the fixed manifest's order first).
  const replaced = new Set(frames.map((f) => f.slot));
  const kept = base.frames.filter((f) => !replaced.has(f.slot));
  const order = [...new Set([...base.frames.map((f) => f.slot), ...frames.map((f) => f.slot)])];
  const all = [...kept, ...frames].sort((a, b) => order.indexOf(a.slot) - order.indexOf(b.slot));
  return assemblePack({ pack: recipe.pack, name: recipe.name, theme: [...recipe.theme], palette, frames: all, sounds: base.sounds });
}
