import { describe, expect, it } from 'vitest';
import { PACKS_DIR } from './disk';
import { deriveDirs, deriveIssues, deriveNameIssues, readBasePack, readDerive, recolourImage, shadeOf, widenPalette } from './derive';
import { DRAWN_SHAPES, nearestOf } from './draw';
import { blank } from './pixels';
import type { Palette } from '@sap/assets';

const drawn = { sky: '#ffffff', sky2: '#ffffff', body: '#ff0000', body2: '#aa0000', trim: '#ffff00', accent: '#ffff00', pop: '#ff0000', ink: '#000000', light: '#ffffff', ground: '#000000', ground2: '#000000' } as Palette;
import { SHEETS_DIR } from './recipe';

/**
 * Derived packs (v2.0 step 10, `e2five0`): slots beside a base pack's, cut from step 8's saved hero sheets
 * (`sheets/loops/`) or drawn here, no credit spent. The two of part 10a are on disk: `puff-sky` (Sky Islands with the
 * songbird as its hero) and `neon-pulse` (Neon with the rhythm cube and a drawn spike).
 */
describe('derived packs', () => {
  const dirs = deriveDirs(SHEETS_DIR);

  it('the saved derive recipes are whole and carry no other game’s name; a renamed one is refused', () => {
    expect(dirs.map((d) => readDerive(d).pack).sort()).toEqual(['buggy-hills', 'glow-coils', 'neon-pulse', 'night-road', 'owlet-keep', 'puff-sky']);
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
      // (v2.0 step 10c: the snake arena's pack takes its heroes from the second saved sheet, heroes-b.)
      expect(hero?.source).toMatch(/^higgsfield gpt_image_2_6: loops\/heroes-(a\.webp cell \d+, job 6057e66e|b\.webp cell \d+, job aca44118)/);
      for (const d of recipe.drawn ?? []) expect(made.manifest.slots.find((s) => s.id === d.slot)?.license).toBe('own');
    }
  });

  it('v2.0 step 10b: a recolour moves one hue family to another colour and keeps the rest; drawn shapes take the base palette’s nearest colours', () => {
    const art = blank(3, 1);
    // A teal, its darker shade, and an ink pixel.
    art.rgba.set([0x2b, 0xb5, 0xa8, 255, 0x1d, 0x7a, 0x71, 255, 0x14, 0x14, 0x13, 255]);
    const red = recolourImage(art, '#2bb5a8', '#df3948');
    expect([...red.rgba.slice(0, 3)]).toEqual([0xdf, 0x39, 0x48]);
    expect(red.rgba[4]! > red.rgba[5]! && red.rgba[4]! > red.rgba[6]!).toBe(true);
    expect([...red.rgba.slice(8, 12)]).toEqual([0x14, 0x14, 0x13, 255]);
    expect(deriveIssues({ ...readDerive(dirs[0]!), sheets: [{ file: 'x.webp', key: '#ff00ff', sources: 's.json', cells: [{ cell: 1, slot: 'hero', recolour: { from: 'teal', to: '#000000' } }] }] })).toContain('x.webp cell 1: a recolour is two #rrggbb colours');
    const near = nearestOf(['#000000', '#ff0000', '#0000ff']);
    expect(near('#e01020')).toBe('#ff0000');
    for (const [name, shape] of Object.entries(DRAWN_SHAPES)) expect(shape.svg(drawn, near), name).toMatch(/^<svg /);
  });
});
