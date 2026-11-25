import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PACK_SLOT_IDS, packIssues } from '@sap/deck/art';
import { validateAtlasManifest } from '@sap/deck/atlas';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { checkPacks, writeIndex, writePack } from './disk';
import { buildSheetPack, type SheetPackBuild } from './fromSheets';
import type { Recipe } from './recipe';
import { openShell, type Shell } from './shell';
import { box, disc, peak, sheetOf, type Rgb } from './testSheets';
import { encodePngFile } from './webp';

// A generated pack end to end (v2.0 step 8) from a SYNTHETIC sheet in a temporary folder: the recipe's cells become
// the fixed manifest (one hero pose's cell left empty, so step 7's transform stands in for it; no rest sheet, so the
// puff, the heart and the star are this package's own drawings in the measured palette), the scenery becomes the
// three layers, a CC0 file fills the win sound, and the pack passes every check the pipeline runs and the disk check.

const YELLOW: Rgb = [255, 210, 63];
const TEAL: Rgb = [43, 181, 168];
const CORAL: Rgb = [255, 122, 89];
const PURPLE: Rgb = [138, 92, 194];
const SAND: Rgb = [242, 208, 138];

let shell: Shell;
let dir: string;
let out: string;
let build: SheetPackBuild;

const recipe: Recipe = {
  pack: 'test-sheet',
  name: 'Test Sheet',
  theme: ['test'],
  promptTheme: 'a test',
  palette: ['#141413', '#ffd23f', '#2bb5a8', '#ff7a59', '#8a5cc2', '#f2d08a'],
  sheets: [
    {
      file: 'anchor.png',
      role: 'anchor',
      kind: 'mixed',
      cells: [
        { slot: 'hero', pose: 'idle', subject: 'a disc' },
        { slot: 'hero', pose: 'move', subject: 'a disc' },
        { slot: 'hero', pose: 'jump', subject: 'a disc' },
        { slot: 'hero', pose: 'hurt', subject: 'left empty on purpose' },
        { slot: 'enemy-1', pose: 'idle', subject: 'a disc' },
        { slot: 'enemy-2', pose: 'idle', subject: 'a disc' },
        { slot: 'enemy-3', pose: 'idle', subject: 'a disc' },
        { slot: 'hero-2', pose: 'idle', subject: 'a disc' },
        { slot: 'prop-1', pose: 'still', subject: 'a disc' },
        { slot: 'prop-2', pose: 'still', subject: 'a disc' },
        { slot: 'prop-3', pose: 'still', subject: 'a disc' },
        { slot: 'tile', pose: 'still', subject: 'a box' },
        { slot: 'tile-2', pose: 'still', subject: 'a box' },
        { scenery: 'far', subject: 'a peak' },
        { scenery: 'mid', subject: 'a peak' },
        { scenery: 'near', subject: 'a peak' },
      ],
    },
  ],
  layers: { far: { height: 180, copies: 2, band: { top: 900, colour: '#f2d08a' } }, mid: { height: 140, copies: 2 }, near: { height: 90, copies: 3 } },
  sounds: { synth: 'chip', key: 0, cc0: { win: 'junkala-512/sfx_sounds_fanfare1.wav' } },
};

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'sap-sheet-'));
  out = mkdtempSync(join(tmpdir(), 'sap-sheet-packs-'));
  const s = sheetOf(1024, null);
  const centre = (cell: number) => [(cell % 4) * 256 + 128, Math.floor(cell / 4) * 256 + 128] as const;
  const fills: Rgb[] = [YELLOW, YELLOW, YELLOW, YELLOW, CORAL, PURPLE, TEAL, CORAL, YELLOW, TEAL, PURPLE];
  for (const cell of [0, 1, 2, 4, 5, 6, 7, 8, 9, 10]) {
    const [x, y] = centre(cell);
    disc(s, x + (cell === 1 ? 6 : 0), y, cell === 0 || cell === 1 ? 112 : 118, fills[cell]!, 8);
  }
  for (const cell of [11, 12]) {
    const [x, y] = centre(cell);
    box(s, x - 100, y - 100, 200, 200, cell === 11 ? SAND : CORAL, 8);
  }
  for (const cell of [13, 14, 15]) {
    const [x, y] = centre(cell);
    peak(s, x, y + 110, 200, 220, TEAL, 6);
  }
  writeFileSync(join(dir, 'anchor.png'), encodePngFile(s));
  writeFileSync(join(dir, 'recipe.json'), JSON.stringify(recipe));
  shell = await openShell();
  build = await buildSheetPack(dir, shell);
}, 120_000);

afterAll(async () => {
  await shell?.close();
  rmSync(dir, { recursive: true, force: true });
  rmSync(out, { recursive: true, force: true });
});

describe('buildSheetPack (a synthetic sheet)', () => {
  it('fills the fixed manifest from the cells, the transforms and the own drawings, with their licenses', () => {
    const m = build.built.manifest;
    expect(m.pack).toBe('test-sheet');
    expect(packIssues(m)).toEqual([]);
    for (const id of PACK_SLOT_IDS) expect(m.slots.map((s) => s.id), id).toContain(id);
    expect(m.slots.find((s) => s.id === 'hero')?.license).toBe('generated');
    expect(m.slots.find((s) => s.id === 'hero')?.frames.map((f) => f.pose).sort()).toEqual(['hurt', 'idle', 'jump', 'move']);
    expect(m.slots.find((s) => s.id === 'hero')?.source).toMatch(/^higgsfield unrecorded model: test-sheet\/anchor\.png cell 1/);
    expect(m.slots.find((s) => s.id === 'fx')?.license).toBe('own');
    expect(m.slots.find((s) => s.id === 'ui-heart')?.license).toBe('own');
    expect(m.slots.find((s) => s.id === 'layer-far')?.license).toBe('generated');
    expect(m.slots.find((s) => s.id === 'hero-2')).toBeDefined();
    expect(m.palette.length).toBeGreaterThanOrEqual(4);
    expect(m.palette.length).toBeLessThanOrEqual(32);
    const fates = (fate: string) => build.report.filter((r) => r.fate === fate).map((r) => `${r.slot}.${r.pose}`);
    expect(fates('dropped')).toEqual(['hero.hurt']);
    expect(fates('fallback').sort()).toEqual(['fx.puff-1', 'fx.puff-2', 'fx.puff-3', 'fx.puff-4', 'hero.hurt', 'ui-heart.full', 'ui-star.full']);
    expect(fates('scenery')).toEqual(['layer-far.still', 'layer-mid.still', 'layer-near.still']);
    expect(build.cuts[0]?.alpha).toBe(true);
  });

  it('carries the CC0 win sound with its page and license line, the synth for the rest', () => {
    const sounds = build.built.manifest.sounds ?? [];
    const win = sounds.find((s) => s.id === 'win');
    expect(win?.license).toBe('cc0');
    expect(win?.source).toMatch(/^https:\/\/opengameart\.org\/content\/512-sound-effects-8-bit-style .*CC0/);
    expect(sounds.find((s) => s.id === 'jump')?.license).toBe('own');
    expect(sounds.find((s) => s.id === 'loop')?.kind).toBe('loop');
  });

  it('passes the atlas manifest and, written to a folder, the disk check', () => {
    const v = validateAtlasManifest(JSON.parse(JSON.stringify(build.built.manifest)));
    expect(v.ok ? [] : v.issues).toEqual([]);
    writePack(out, build.built);
    writeIndex(out);
    const { problems, packs } = checkPacks(out);
    expect(problems).toEqual([]);
    expect(packs.map((p) => p.id)).toEqual(['test-sheet']);
  });

  it('refuses a recipe whose saved prompt is not the recipe’s (a sheet and its recipe travel together)', async () => {
    writeFileSync(join(dir, 'sources.json'), JSON.stringify({ pack: 'test-sheet', sheets: [{ file: 'anchor.png', prompt: 'another prompt', model: 'm', seed: 's', resolution: '1k', quality: 'medium', credits: 1, date: '2026-11-25', job: 'j', license: 'l' }] }));
    await expect(buildSheetPack(dir, shell)).rejects.toThrow(/not the recipe's/);
    rmSync(join(dir, 'sources.json'));
  });
});
