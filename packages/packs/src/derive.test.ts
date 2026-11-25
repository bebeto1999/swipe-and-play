import { describe, expect, it } from 'vitest';
import { PACKS_DIR } from './disk';
import { deriveDirs, deriveIssues, deriveNameIssues, readBasePack, readDerive, shadeOf, widenPalette } from './derive';
import { blank } from './pixels';
import { SHEETS_DIR } from './recipe';

/**
 * Derived packs (v2.0 step 10, `e2five0`): slots beside a base pack's, cut from step 8's saved hero sheets
 * (`sheets/loops/`) or drawn here, no credit spent. The two of part 10a are on disk: `puff-sky` (Sky Islands with the
 * songbird as its hero) and `neon-pulse` (Neon with the rhythm cube and a drawn spike).
 */
describe('derived packs', () => {
  const dirs = deriveDirs(SHEETS_DIR);

  it('the saved derive recipes are whole and carry no other game’s name; a renamed one is refused', () => {
    expect(dirs.map((d) => readDerive(d).pack).sort()).toEqual(['neon-pulse', 'puff-sky']);
    for (const dir of dirs) expect(deriveIssues(readDerive(dir)), dir).toEqual([]);
    expect(deriveNameIssues({ name: 'Geometry Dash Pulse', theme: ['neon'] })).toEqual(['names: "Geometry Dash Pulse": Geometry Dash is the name of a game by RobTop Games: pick your own name.']);
    const recipe = readDerive(dirs[0]!);
    expect(deriveIssues({ ...recipe, base: recipe.pack })).toContain(`"${recipe.pack}" is not another pack's id`);
    expect(deriveIssues({ ...recipe, drawn: [{ slot: 'prop-x', draw: 'saw' as never }] })).toContain('drawn prop-x: no shape "saw"');
  });

  it('widens the base palette with the new art’s own colours: the base first and whole, none near it, 32 at most', () => {
    const art = blank(4, 1);
    art.rgba.set([255, 0, 0, 255, 250, 4, 2, 255, 0, 0, 250, 255, 0, 0, 250, 255]);
    const wide = widenPalette(['#000000', '#ffffff'], [art]);
    expect(wide.slice(0, 2)).toEqual(['#000000', '#ffffff']);
    expect(wide.length).toBe(4);
    expect(widenPalette(Array.from({ length: 32 }, (_, i) => `#0000${i.toString(16).padStart(2, '0')}`), [art])).toHaveLength(32);
    expect(widenPalette(['#ff0000', '#0000fa'], [art])).toEqual(['#ff0000', '#0000fa']);
    expect(shadeOf('#ff4fa3', ['#ff4fa3', '#b8237a', '#f4f1ea'])).toBe('#b8237a');
  });

  it('keeps the base pack’s frames pixel for pixel and its sounds byte for byte; the new slots are generated or drawn', () => {
    for (const dir of dirs) {
      const recipe = readDerive(dir);
      const base = readBasePack(PACKS_DIR, recipe.base);
      const made = readBasePack(PACKS_DIR, recipe.pack);
      const newSlots = new Set([...recipe.sheets.flatMap((s) => s.cells.map((c) => c.slot)), ...(recipe.drawn ?? []).map((d) => d.slot)]);
      expect(made.manifest.palette.slice(0, base.manifest.palette.length)).toEqual(base.manifest.palette);
      expect(made.manifest.palette.length).toBeLessThanOrEqual(32);
      for (const f of base.frames.filter((x) => !newSlots.has(x.slot))) {
        const twin = made.frames.find((x) => x.slot === f.slot && x.pose === f.pose);
        expect(twin, `${recipe.pack} ${f.slot}.${f.pose}`).toBeDefined();
        expect(Buffer.from(twin!.image.rgba).equals(Buffer.from(f.image.rgba)), `${recipe.pack} ${f.slot}.${f.pose}`).toBe(true);
      }
      for (const s of base.sounds) expect(Buffer.from(made.sounds.find((x) => x.id === s.id)!.bytes).equals(Buffer.from(s.bytes))).toBe(true);
      const hero = made.manifest.slots.find((s) => s.id === 'hero');
      expect(hero?.frames.map((f) => f.pose)).toEqual(['idle', 'move', 'jump', 'hurt']);
      expect(hero?.license).toBe('generated');
      expect(hero?.source).toMatch(/^higgsfield gpt_image_2_6: loops\/heroes-a\.webp cell \d+, job 6057e66e/);
      for (const d of recipe.drawn ?? []) expect(made.manifest.slots.find((s) => s.id === d.slot)?.license).toBe('own');
    }
  });
});
