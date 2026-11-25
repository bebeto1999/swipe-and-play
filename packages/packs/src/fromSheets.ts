import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Palette } from '@sap/assets';
import { ART_SLOTS, PACK_SLOTS, checkFrame, keyColourFor, slotKindOf, type ArtSlotKind, type RgbaImage } from '@sap/deck/art';
import { assemblePack, renderSources, type BuiltPack, type PackFrameIn, type PackSoundIn } from './build';
import { heartFrame, puffFrame, starFrame } from './draw';
import { HERO_POSE_TRANSFORMS } from './frames';
import { blank, hardenAlpha, quantize } from './pixels';
import { LAYER_NAMES, readRecipe, readSources, recipeIssues, recipePrompt, type LayerName, type Recipe, type RecipeCell, type SheetSource } from './recipe';
import { cutCell, cutSheet, despeckle, extractPalette, fitFrame, fitScale, mirror, over, rgbOf, scaleArea, stretchFrame, SheetCutError, type SheetCut } from './sheetcut';
import type { Shell } from './shell';
import { synthSounds } from './sounds';
import { cc0Sound } from './cc0';
import { decodeImage, encodePngFile } from './webp';

/**
 * A generated pack from its saved sheets (v2.0 step 8, `e2pipe0`): `packages/packs/sheets/<pack>/` holds the
 * provider's sheets, `recipe.json` (what each cell is) and `sources.json` (where each sheet came from). Each sheet is
 * cut and keyed (`sheetcut.ts`), each cell becomes its slot's frame (a sprite centred at the art spec's margin, the
 * poses of one slot at one scale, a tile stretched to its edges), the scenery cells are laid into the three layers,
 * the pack's palette is measured from the art (median cut), every frame hardened, snapped to it and despeckled, and
 * checked with `checkFrame` and the palette. A required slot whose frame is refused or missing falls back (the hero's
 * poses to step 7's transforms of its idle frame, the puff, the heart and the star to this package's own drawings
 * in the pack's colours, `own`); an extra slot is dropped; the rest (an enemy, a tile, a layer) stops the pack.
 * Then the same `assemblePack` as the library looks: atlases, manifest, `checkBuiltPack`.
 */

/** Where the far, mid and near scenery stand on a layer (the world's ground is layer y 960: `LAYER_GROUND_Y`). */
export const LAYER_BASE: Readonly<Record<LayerName, number>> = { far: 905, mid: 935, near: 980 };
/** The palette's size for a generated pack (median cut, then near colours folded: the art spec allows 32). */
export const SHEET_PALETTE_MAX = 32;
/** Colours closer than this on every channel fold into one (so a flat material is one colour, not a dither of two). */
export const SHEET_PALETTE_MERGE = 16;

export interface CellReport {
  sheet: string;
  cell: number;
  slot: string;
  pose: string;
  /** What became of the cell: in the pack, a fallback, dropped (with why), or scenery. */
  fate: 'ok' | 'fallback' | 'dropped' | 'scenery' | 'skipped';
  issues: string[];
}

export interface SheetPackBuild {
  built: BuiltPack;
  report: CellReport[];
  /** The cut of every sheet (for the contact sheet's notes). */
  cuts: Array<{ file: string; key: string; drift: number; specks: number; lines: number; alpha: boolean }>;
}

export class SheetPackError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SheetPackError';
  }
}

/** A palette for this package's own drawings (the fallbacks), picked from the pack's measured palette. */
export function drawPaletteOf(palette: ReadonlyArray<string>): Palette {
  const rgb = palette.map((hex) => ({ hex, c: rgbOf(hex) }));
  const luma = ({ c }: { c: readonly number[] }) => 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
  const by = (score: (c: readonly number[]) => number) => [...rgb].sort((a, b) => score(b.c) - score(a.c))[0]?.hex ?? '#141413';
  const ink = [...rgb].sort((a, b) => luma(a) - luma(b))[0]?.hex ?? '#141413';
  const light = [...rgb].sort((a, b) => luma(b) - luma(a))[0]?.hex ?? '#ffffff';
  const pop = by((c) => c[0]! - (c[1]! + c[2]!) / 2);
  const accent = by((c) => c[0]! + c[1]! - 2 * c[2]!);
  return { sky: light, sky2: light, body: pop, body2: pop, trim: accent, accent, pop, ink, light, ground: ink, ground2: ink } as Palette;
}

/** The provenance line of one cell, as the manifest's `source` (at most 200 characters). */
export function cellSource(recipe: Recipe, source: SheetSource | undefined, file: string, cell: number): string {
  const job = source?.job ? `, job ${source.job.slice(0, 8)}` : '';
  const model = source?.model ?? 'unrecorded model';
  return `higgsfield ${model}: ${recipe.pack}/${file} cell ${cell + 1}${job} (sheets/${recipe.pack}/sources.json)`.slice(0, 200);
}

interface Cut {
  sheet: string;
  index: number;
  cell: RecipeCell;
  art: RgbaImage | null;
  touches: boolean;
}

/** Cuts every sheet of a recipe into its cells' art (null where a cell is empty). */
function cutAll(dir: string, recipe: Recipe): { cuts: Cut[]; notes: SheetPackBuild['cuts'] } {
  const key = keyColourFor(recipe.palette);
  if (!key) throw new SheetPackError(`${recipe.pack}: no key colour fits the palette`);
  const cuts: Cut[] = [];
  const notes: SheetPackBuild['cuts'] = [];
  for (const sheet of recipe.sheets) {
    const path = join(dir, sheet.file);
    if (!existsSync(path)) {
      for (const [index, cell] of sheet.cells.entries()) cuts.push({ sheet: sheet.file, index, cell, art: null, touches: false });
      notes.push({ file: sheet.file, key, drift: -1, specks: 0, lines: 0, alpha: false });
      continue;
    }
    const image = decodeImage(new Uint8Array(readFileSync(path)));
    const cut: SheetCut = cutSheet(image, key);
    notes.push({ file: sheet.file, key: cut.alpha ? 'alpha' : `#${cut.key.map((v) => v.toString(16).padStart(2, '0')).join('')}`, drift: cut.drift, specks: cut.dropped.specks, lines: cut.dropped.lines, alpha: cut.alpha });
    for (const [index, cell] of sheet.cells.entries()) {
      const found = cut.cells[index];
      cuts.push({ sheet: sheet.file, index, cell, art: found ? cutCell(image, cut, found) : null, touches: found?.touchesBorder ?? false });
    }
  }
  return { cuts, notes };
}

/** A layer from its scenery: the copies across the width (every other one mirrored), the far band under them. */
export function layerFrom(art: RgbaImage, name: LayerName, layer: Recipe['layers'][LayerName]): RgbaImage {
  const { w: LW, h: LH } = ART_SLOTS.layer;
  const frame = blank(LW, LH);
  if (layer.band) {
    const [r, g, b] = rgbOf(layer.band.colour);
    for (let y = layer.band.top; y < LH; y += 1) for (let x = 0; x < LW; x += 1) frame.rgba.set([r, g, b, 255], (y * LW + x) * 4);
  }
  const room = Math.floor(LW / layer.copies) - 8;
  let scale = layer.height / art.height;
  if (art.width * scale > room) scale = room / art.width;
  if (scale > 1) throw new SheetCutError(`the ${name} scenery is ${art.width} by ${art.height} pixels, too small for a ${layer.height} pixel layer`);
  const w = Math.max(1, Math.round(art.width * scale));
  const h = Math.max(1, Math.round(art.height * scale));
  const piece = hardenAlpha(scaleArea(art, w, h));
  const flipped = mirror(piece);
  for (let k = 0; k < layer.copies; k += 1) {
    const centre = (LW / layer.copies) * (k + 0.5);
    over(frame, k % 2 ? flipped : piece, Math.round(centre - w / 2), LAYER_BASE[name] - h);
  }
  return frame;
}

/** A frame image through the palette: hard alpha, snapped, despeckled. */
const finish = (image: RgbaImage, palette: ReadonlyArray<string>): RgbaImage => despeckle(quantize(hardenAlpha(image), palette));

/** The hero's pose `pose` as step 7's transform of its idle frame (rasterized by the shell from a PNG data URL). */
async function poseFallback(idle: RgbaImage, pose: keyof typeof HERO_POSE_TRANSFORMS, shell: Shell): Promise<RgbaImage> {
  const { w } = ART_SLOTS.hero;
  const data = Buffer.from(encodePngFile(idle)).toString('base64');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${w}" viewBox="0 0 ${w} ${w}"><g transform="${HERO_POSE_TRANSFORMS[pose]}"><image href="data:image/png;base64,${data}" x="${w * 0.04}" y="${w * 0.04}" width="${w * 0.92}" height="${w * 0.92}"/></g></svg>`;
  return shell.render(svg, w, w);
}

/** Builds a generated pack from its folder (the shell renders the fallbacks only). */
export async function buildSheetPack(dir: string, shell: Shell): Promise<SheetPackBuild> {
  const recipe = readRecipe(dir);
  const problems = recipeIssues(recipe);
  if (problems.length) throw new SheetPackError(`${recipe.pack}: ${problems.join('; ')}`);
  const sources = readSources(dir);
  for (const sheet of recipe.sheets) {
    const saved = sources?.sheets.find((s) => s.file === sheet.file);
    if (saved && saved.prompt !== recipePrompt(recipe, sheet.file).text) throw new SheetPackError(`${recipe.pack}/${sheet.file}: the prompt in sources.json is not the recipe's (edit the recipe only together with a new sheet)`);
  }
  const { cuts, notes } = cutAll(dir, recipe);
  const report: CellReport[] = [];
  const sourceOf = (file: string, cell: number) => cellSource(recipe, sources?.sheets.find((s) => s.file === file), file, cell);

  // 1. Each slot's frames at one scale (a sprite's poses keep their sizes to each other), tiles stretched.
  const bySlot = new Map<string, Cut[]>();
  for (const cut of cuts) {
    if (cut.cell.skip) {
      report.push({ sheet: cut.sheet, cell: cut.index + 1, slot: cut.cell.slot ?? cut.cell.scenery ?? '', pose: cut.cell.pose ?? '', fate: 'skipped', issues: [cut.cell.skip] });
      continue;
    }
    if (cut.cell.scenery) continue;
    const slot = cut.cell.slot!;
    bySlot.set(slot, [...(bySlot.get(slot) ?? []), cut]);
  }
  const raw: Array<{ slot: string; pose: string; kind: ArtSlotKind; image: RgbaImage; source: string; cut: Cut }> = [];
  const missing: CellReport[] = [];
  for (const [slot, list] of bySlot) {
    const kind = slotKindOf(slot)!;
    const spec = ART_SLOTS[kind];
    const present = list.filter((c) => c.art);
    for (const c of list.filter((c) => !c.art)) missing.push({ sheet: c.sheet, cell: c.index + 1, slot, pose: c.cell.pose ?? 'still', fate: 'dropped', issues: ['the cell is empty (or its sheet is not saved yet)'] });
    if (kind === 'tile') {
      for (const c of present) {
        try {
          raw.push({ slot, pose: c.cell.pose ?? 'still', kind, image: stretchFrame(c.art!, spec.w, spec.h), source: sourceOf(c.sheet, c.index), cut: c });
        } catch (error) {
          missing.push({ sheet: c.sheet, cell: c.index + 1, slot, pose: c.cell.pose ?? 'still', fate: 'dropped', issues: [error instanceof Error ? error.message : String(error)] });
        }
      }
      continue;
    }
    const scale = Math.min(...present.map((c) => fitScale(c.art!.width, c.art!.height, spec.w)));
    for (const c of present) {
      try {
        raw.push({ slot, pose: c.cell.pose ?? 'still', kind, image: fitFrame(c.art!, spec.w, spec.h, scale), source: sourceOf(c.sheet, c.index), cut: c });
      } catch (error) {
        missing.push({ sheet: c.sheet, cell: c.index + 1, slot, pose: c.cell.pose ?? 'still', fate: 'dropped', issues: [error instanceof Error ? error.message : String(error)] });
      }
    }
  }

  // 2. The layers from the scenery cells.
  const layers: Array<{ slot: string; image: RgbaImage; source: string }> = [];
  for (const name of LAYER_NAMES) {
    const cut = cuts.find((c) => c.cell.scenery === name && !c.cell.skip && c.art);
    if (!cut?.art) throw new SheetPackError(`${recipe.pack}: no scenery for the ${name} layer`);
    layers.push({ slot: `layer-${name}`, image: layerFrom(cut.art, name, recipe.layers[name]), source: `${sourceOf(cut.sheet, cut.index)}, laid out by @sap/packs`.slice(0, 200) });
    report.push({ sheet: cut.sheet, cell: cut.index + 1, slot: `layer-${name}`, pose: 'still', fate: 'scenery', issues: [] });
  }

  // 3. The palette from every frame's opaque pixels (hardened, as they will ship), then each frame through it.
  const palette = extractPalette([...raw.map((f) => hardenAlpha(f.image)), ...layers.map((l) => hardenAlpha(l.image))], SHEET_PALETTE_MAX, SHEET_PALETTE_MERGE);
  if (palette.length < 4) throw new SheetPackError(`${recipe.pack}: only ${palette.length} colours in the art`);
  const frames: PackFrameIn[] = [];
  for (const f of raw) {
    const image = finish(f.image, palette);
    const issues = checkFrame(image, f.kind, { palette }).issues.map((i) => `${i.code}: ${i.message}`);
    if (f.cut.touches) issues.push('note: the art reached its cell’s border on the sheet');
    const refused = issues.some((i) => !i.startsWith('note:'));
    report.push({ sheet: f.cut.sheet, cell: f.cut.index + 1, slot: f.slot, pose: f.pose, fate: refused ? 'dropped' : 'ok', issues });
    if (!refused) frames.push({ slot: f.slot, pose: f.pose, kind: f.kind, image, license: 'generated', source: f.source });
  }
  for (const l of layers) {
    const image = finish(l.image, palette);
    const issues = checkFrame(image, 'layer', { palette }).issues;
    if (issues.length) throw new SheetPackError(`${recipe.pack} ${l.slot}: ${issues.map((i) => i.message).join('; ')}`);
    frames.push({ slot: l.slot, pose: 'still', kind: 'layer', image, license: 'generated', source: l.source });
  }
  report.push(...missing);

  // 4. The fallbacks for required slots the sheets did not fill.
  const has = (slot: string, pose?: string) => frames.some((f) => f.slot === slot && (pose === undefined || f.pose === pose));
  const ownDrawn = drawPaletteOf(palette);
  const fallback = async (slot: string, pose: string, kind: ArtSlotKind, svg: string) => {
    const [rendered] = await renderSources([{ slot, pose, kind, svg, source: '' }], shell);
    const image = finish(rendered!.image, palette);
    const issues = checkFrame(image, kind, { palette }).issues;
    if (issues.length) throw new SheetPackError(`${recipe.pack} ${slot}.${pose} fallback: ${issues.map((i) => i.message).join('; ')}`);
    frames.push({ slot, pose, kind, image, license: 'own', source: `drawn by @sap/packs in the ${recipe.name} palette (the sheet's cell was refused or missing)` });
    report.push({ sheet: '-', cell: 0, slot, pose, fate: 'fallback', issues: [] });
  };
  const heroIdle = frames.find((f) => f.slot === 'hero' && f.pose === 'idle');
  for (const pose of ['move', 'jump', 'hurt'] as const) {
    if (has('hero', pose) || !heroIdle) continue;
    const image = finish(await poseFallback(heroIdle.image, pose, shell), palette);
    const issues = checkFrame(image, 'hero', { palette }).issues;
    if (issues.length) throw new SheetPackError(`${recipe.pack} hero.${pose} fallback: ${issues.map((i) => i.message).join('; ')}`);
    frames.push({ slot: 'hero', pose, kind: 'hero', image, license: 'generated', source: `${heroIdle.source.slice(0, 150)}, step 7's ${pose} transform` });
    report.push({ sheet: '-', cell: 0, slot: 'hero', pose, fate: 'fallback', issues: [] });
  }
  if (frames.filter((f) => f.slot === 'fx').length < 4) {
    for (let i = frames.length - 1; i >= 0; i -= 1) if (frames[i]!.slot === 'fx') frames.splice(i, 1);
    for (let k = 0; k < 4; k += 1) await fallback('fx', `puff-${k + 1}`, 'fx', puffFrame(ownDrawn, k));
  }
  if (!has('ui-heart')) await fallback('ui-heart', 'full', 'ui', heartFrame(ownDrawn));
  if (!has('ui-star')) await fallback('ui-star', 'full', 'ui', starFrame(ownDrawn));
  // An extra slot with fewer frames than its sheet asked for (an fx strip with a gap) is dropped whole.
  for (const [slot, list] of bySlot) {
    if (PACK_SLOTS.some((s) => s.id === slot)) continue;
    const kept = frames.filter((f) => f.slot === slot).length;
    if (kept > 0 && kept < list.length && slotKindOf(slot) === 'fx') for (let i = frames.length - 1; i >= 0; i -= 1) if (frames[i]!.slot === slot) frames.splice(i, 1);
  }
  const lacking = PACK_SLOTS.filter((s) => !has(s.id)).map((s) => s.id);
  if (lacking.length) throw new SheetPackError(`${recipe.pack}: no frame for ${lacking.join(', ')} (${report.filter((r) => r.fate === 'dropped').map((r) => `${r.slot}.${r.pose}: ${r.issues.join('; ')}`).join(' | ')})`);

  // 5. Sounds: the recipe's synth look and key, CC0 files where it names them.
  const sounds: PackSoundIn[] = synthSounds(recipe.pack, recipe.sounds.synth, recipe.sounds.key).map((s) => {
    const cc0 = recipe.sounds.cc0?.[s.id];
    if (cc0) {
      const found = cc0Sound(cc0, s.kind);
      return { id: s.id, kind: s.kind, file: `${s.id}.wav`, bytes: found.bytes, license: 'cc0', source: found.source };
    }
    return { ...s, license: 'own', source: `synthesized by @sap/assets in the ${recipe.sounds.synth} sound look for the ${recipe.name} pack` };
  });

  // The fixed manifest's order first, then the extras (as the library packs lay them).
  const order = (f: PackFrameIn) => {
    const i = PACK_SLOTS.findIndex((s) => s.id === f.slot);
    return i < 0 ? PACK_SLOTS.length : i;
  };
  frames.sort((a, b) => order(a) - order(b));
  const built = assemblePack({ pack: recipe.pack, name: recipe.name, theme: [...recipe.theme], palette, frames, sounds });
  return { built, report, cuts: notes };
}
