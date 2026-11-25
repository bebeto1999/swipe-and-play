import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { HEX_COLOUR_PATTERN, SHEET_GRID, slotKindOf, sheetPromptText, type ArtSlotKind, type SheetRequest } from '@sap/deck/art';
import { DECK_ID_PATTERN } from '@sap/deck/vocabulary';
import { nameProblems, type NameText } from '@sap/shared/names';

/**
 * A generated pack's recipe (v2.0 step 8, `e2pipe0`): `packages/packs/sheets/<pack>/recipe.json` says what the pack's
 * sheets hold, cell by cell, and how they become the fixed manifest (which cell is which slot and pose, which cells
 * are scenery for the three layers, which sounds); `sources.json` beside it records where every sheet came from (the
 * prompt word for word, the model, the seed, the credits, the date, the provider's license line), so a pack is
 * rebuilt from the saved sheets without spending again. The prompt of a sheet is `sheetPromptText` of the recipe's
 * theme, palette and the cells' subjects: the recipe is the prompt's source too.
 */
export const SHEETS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'sheets');
export const RECIPE_FILE = 'recipe.json';
export const SOURCES_FILE = 'sources.json';

export type { LayerName } from './draw';
import type { LayerName } from './draw';
export const LAYER_NAMES: readonly LayerName[] = ['far', 'mid', 'near'];

/** One cell of a sheet: a slot's frame (`slot` + `pose`), a piece of scenery for a layer, or nothing (`skip`). */
export interface RecipeCell {
  /** What the prompt asks the cell to hold. */
  subject: string;
  slot?: string;
  pose?: string;
  /** Scenery for a layer (placed by the builder, never a slot of its own). */
  scenery?: LayerName;
  /** A cell left out of the pack (a spare, or refused when looked at); the reason stays here. */
  skip?: string;
}

export interface RecipeSheet {
  /** The sheet's file in the pack's folder (the provider's PNG as downloaded). */
  file: string;
  /** `anchor`: the pack's style anchor (generated first, judged before any other); `rest`: made with the anchor as the reference. */
  role: 'anchor' | 'rest';
  kind: SheetRequest['kind'];
  /** Sixteen cells in reading order. */
  cells: RecipeCell[];
}

/** How a layer is laid out of a scenery cell: its height on the 512 by 1024 frame, how many copies, the base line. */
export interface RecipeLayer {
  /** The art's height in pixels on the layer (its width follows). */
  height: number;
  /** Copies across the 512 width (every other one mirrored), never crossing an edge. */
  copies: number;
  /** A flat band from this row down to the frame's foot, in this palette colour (the far land), edge to edge. */
  band?: { top: number; colour: string };
}

export interface RecipeSounds {
  /** The library's synth look for the six sounds and the loop (`own`). */
  synth: 'chip' | 'soft' | 'buzz' | 'bubble';
  /** The loop's key in semitones from C. */
  key: number;
  /** CC0 files replacing a synth sound or the loop, by id (`jump`, ..., `loop`): a file of `packages/packs/cc0/`. */
  cc0?: Record<string, string>;
}

export interface Recipe {
  pack: string;
  name: string;
  /** The theme in words for the browse index. */
  theme: string[];
  /** The theme as the prompt says it. */
  promptTheme: string;
  /** The prompt's palette (a steer for the model); the pack's own palette is measured from the art. */
  palette: string[];
  sheets: RecipeSheet[];
  layers: Record<LayerName, RecipeLayer>;
  sounds: RecipeSounds;
}

/** One sheet's provenance in `sources.json`. */
export interface SheetSource {
  file: string;
  prompt: string;
  model: string;
  /** The seed, or why there is none (gpt_image_2_6 exposes no seed). */
  seed: string;
  /** The anchor sheet (its job id) a `rest` sheet was made with as the reference. */
  reference?: string;
  resolution: string;
  quality: string;
  credits: number;
  date: string;
  job: string;
  license: string;
}

export interface Sources {
  pack: string;
  sheets: SheetSource[];
}

/**
 * v2.0 step 9 (`e2names`): other games' names in a recipe: its pack name (as a title), its theme words, the prompt's
 * theme and every cell's subject (our own art is never asked for in another game's name).
 */
export function recipeNameIssues(recipe: Pick<Recipe, 'name' | 'theme' | 'promptTheme' | 'sheets'>): string[] {
  const texts: NameText[] = [{ text: recipe.name, title: true }, ...recipe.theme.map((text) => ({ text })), { text: recipe.promptTheme }, ...recipe.sheets.flatMap((s) => s.cells.map((c) => ({ text: c.subject })))];
  return nameProblems(texts).map((p) => `names: "${p.text}": ${p.message}`);
}

/** Every recipe under a sheets folder whose words carry another game's name (`packs:check`). */
export function recipeNameProblems(dir = SHEETS_DIR): string[] {
  return recipeDirs(dir).flatMap((path) => {
    const recipe = readRecipe(path);
    return recipeNameIssues(recipe).map((issue) => `${recipe.pack} recipe: ${issue}`);
  });
}

/** What is wrong with a recipe (empty when it can be built). */
export function recipeIssues(recipe: Recipe): string[] {
  const issues: string[] = [...recipeNameIssues(recipe)];
  if (!DECK_ID_PATTERN.test(recipe.pack)) issues.push(`"${recipe.pack}" is not a pack id`);
  if (!recipe.palette.every((c) => HEX_COLOUR_PATTERN.test(c))) issues.push('a palette colour is #rrggbb in lower case');
  const seen = new Set<string>();
  for (const sheet of recipe.sheets) {
    if (sheet.cells.length !== SHEET_GRID * SHEET_GRID) issues.push(`${sheet.file}: ${SHEET_GRID * SHEET_GRID} cells, not ${sheet.cells.length}`);
    sheet.cells.forEach((cell, i) => {
      if (cell.skip) return;
      if (cell.scenery) return;
      if (!cell.slot || !slotKindOf(cell.slot)) issues.push(`${sheet.file} cell ${i + 1}: "${cell.slot ?? ''}" is not a slot id`);
      const key = `${cell.slot}.${cell.pose ?? 'still'}`;
      if (seen.has(key)) issues.push(`${sheet.file} cell ${i + 1}: ${key} twice`);
      seen.add(key);
    });
  }
  for (const name of LAYER_NAMES) {
    if (!recipe.sheets.some((s) => s.cells.some((c) => c.scenery === name && !c.skip))) issues.push(`no scenery for the ${name} layer`);
  }
  return issues;
}

/** The kind of a recipe cell's slot (null for scenery and skipped cells). */
export const cellKind = (cell: RecipeCell): ArtSlotKind | null => (cell.slot && !cell.skip ? slotKindOf(cell.slot) : null);

/** The prompt text of one sheet of a recipe (what is sent, word for word, and saved in `sources.json`). */
export function recipePrompt(recipe: Recipe, file: string): { text: string; key: string } {
  const sheet = recipe.sheets.find((s) => s.file === file);
  if (!sheet) throw new Error(`${recipe.pack} has no sheet ${file}`);
  return sheetPromptText({ theme: recipe.promptTheme, palette: recipe.palette, subjects: sheet.cells.map((c) => c.subject), kind: sheet.kind, reference: sheet.role === 'rest' });
}

export function readRecipe(dir: string): Recipe {
  return JSON.parse(readFileSync(join(dir, RECIPE_FILE), 'utf8')) as Recipe;
}

export function readSources(dir: string): Sources | null {
  const file = join(dir, SOURCES_FILE);
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Sources) : null;
}

/** The sheet folders under a directory: the directory itself when it holds a recipe, else its subfolders that do. */
export function recipeDirs(dir: string): string[] {
  if (!existsSync(dir)) return [];
  if (existsSync(join(dir, RECIPE_FILE))) return [dir];
  return readdirSync(dir)
    .map((name) => join(dir, name))
    .filter((path) => statSync(path).isDirectory() && existsSync(join(path, RECIPE_FILE)))
    .sort();
}

/** The theme words of a generated pack (its recipe), or null when no recipe names it. */
export function recipeTheme(id: string, dir = SHEETS_DIR): string[] | null {
  const file = join(dir, id, RECIPE_FILE);
  if (!existsSync(file)) return null;
  return [...readRecipe(join(dir, id)).theme];
}
