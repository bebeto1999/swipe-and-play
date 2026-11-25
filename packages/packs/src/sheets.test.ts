import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CC0_DIR, readCc0Sources } from './cc0';
import { SHEETS_DIR, readRecipe, readSources, recipeDirs, recipeIssues, recipePrompt } from './recipe';

// The saved sheets on disk (v2.0 step 8): every generated pack's folder holds its recipe, its sheets and their
// provenance, so the pack rebuilds without spending a credit: each sheet's prompt in sources.json is the recipe's
// word for word, with the model, the seed (none), the credits, the date, the job and the provider's line; every CC0
// file the recipes name is in cc0/sources.json with its https page and license line, and is on disk.

const dirs = recipeDirs(SHEETS_DIR);

describe('packages/packs/sheets', () => {
  it('holds ten generated packs, each recipe whole', () => {
    expect(dirs.length).toBeGreaterThanOrEqual(10);
    for (const dir of dirs) expect(recipeIssues(readRecipe(dir)), dir).toEqual([]);
  });

  it('records every sheet: the prompt word for word, the model, the credits and the provider line', () => {
    let credits = 0;
    for (const dir of dirs) {
      const recipe = readRecipe(dir);
      const sources = readSources(dir);
      expect(sources?.pack, dir).toBe(recipe.pack);
      for (const sheet of recipe.sheets) {
        expect(existsSync(join(dir, sheet.file)), `${recipe.pack}/${sheet.file}`).toBe(true);
        const saved = sources?.sheets.find((s) => s.file === sheet.file);
        expect(saved, `${recipe.pack}/${sheet.file}`).toBeDefined();
        expect(saved?.prompt).toBe(recipePrompt(recipe, sheet.file).text);
        expect(saved?.model).toBe('gpt_image_2_6');
        expect(saved?.seed).toMatch(/^none/);
        expect(saved?.license).toMatch(/Higgsfield/);
        if (sheet.role === 'rest') expect(saved?.reference).toBe(sources?.sheets.find((s) => s.file === 'anchor.webp')?.job);
        credits += saved?.credits ?? 0;
      }
    }
    // The packs' sheets cost 27.5 credits (ten anchors at 1.75, ten rest sheets at 1): within the owner's 60.
    expect(credits).toBe(27.5);
  });

  it('lists every CC0 file a recipe names, with its https page and license line, on disk', () => {
    const files = readCc0Sources();
    for (const entry of files) {
      expect(existsSync(join(CC0_DIR, entry.file)), entry.file).toBe(true);
      expect(entry.page).toMatch(/^https:\/\//);
      expect(entry.license).toMatch(/CC0/);
    }
    for (const dir of dirs) for (const file of Object.values(readRecipe(dir).sounds.cc0 ?? {})) expect(files.map((f) => f.file), `${dir} ${file}`).toContain(file);
    expect(JSON.parse(readFileSync(join(CC0_DIR, 'sources.json'), 'utf8')).files.length).toBe(files.length);
  });
});
