import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { checkFrame, cutFrame, packIssues, PACK_SLOT_IDS, slotKindOf } from '@sap/deck/art';
import { checkAtlasFiles, packWeight, validateAtlasManifest } from '@sap/deck/atlas';
import { PACK_MAX_BYTES } from '@sap/deck/vocabulary';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildPack, type BuiltPack } from './build';
import { checkPacks, writeIndex, writePack } from './disk';
import { frameSources } from './frames';
import { openShell, type Shell } from './shell';
import { decodeWebp, encodeWebp } from './webp';
import { blank } from './pixels';

// The builder end to end on one look (v2.0 step 7), in the headless shell: the jungle look becomes a pack that
// passes the atlas manifest, the fixed manifest, every frame rule with the palette, and the weight; written to a
// folder, it passes the disk check; the WebP round-trips losslessly.

let shell: Shell;
let built: BuiltPack;

beforeAll(async () => {
  shell = await openShell();
  built = await buildPack('jungle', shell);
}, 120_000);

afterAll(async () => {
  await shell?.close();
});

describe('buildPack(jungle)', () => {
  it('fills the fixed manifest (and hero-2) with own-licensed frames from the library and this package', () => {
    expect(built.manifest.pack).toBe('jungle');
    expect(built.manifest.name).toBe('Jungle');
    const ids = built.manifest.slots.map((s) => s.id);
    for (const id of PACK_SLOT_IDS) expect(ids, id).toContain(id);
    expect(ids).toContain('hero-2');
    expect(packIssues(built.manifest)).toEqual([]);
    expect(built.manifest.slots.every((s) => s.license === 'own')).toBe(true);
    expect(built.manifest.slots.find((s) => s.id === 'hero')?.frames.map((f) => f.pose)).toEqual(['idle', 'move', 'jump', 'hurt']);
    expect(built.manifest.slots.find((s) => s.id === 'hero')?.source).toBe('library runner/runner (Jungle look)');
    expect(built.manifest.sounds?.map((s) => s.id)).toEqual(['jump', 'pickup', 'hurt', 'pop', 'win', 'lose', 'loop']);
    expect(built.manifest.atlases.map((a) => a.file)).toEqual(['layers-512.webp', 'props-128.webp', 'things-256.webp', 'ui-64.webp']);
    // Every layer records its first row with art (the sky above is see-through), the near one lowest; no sprite does.
    const top = (id: string) => built.manifest.slots.find((s) => s.id === id)!.frames[0]!.top;
    expect(top('layer-far')).toBeGreaterThan(400);
    expect(top('layer-mid')).toBeGreaterThan(top('layer-far')!);
    expect(top('layer-near')).toBeGreaterThan(top('layer-mid')!);
    expect(top('layer-near')).toBeLessThan(1000);
    expect(top('hero')).toBeUndefined();
    expect(top('tile')).toBeUndefined();
    expect(frameSources('jungle').length).toBe(built.frames.length);
  });

  it('passes the atlas manifest, the weight and every frame rule with its palette, from the WebP that ships', () => {
    const v = validateAtlasManifest(JSON.parse(JSON.stringify(built.manifest)));
    expect(v.ok ? [] : v.issues).toEqual([]);
    expect(packWeight(built.manifest)).toBeLessThan(PACK_MAX_BYTES / 3);
    expect(built.manifest.palette.length).toBeGreaterThanOrEqual(11);
    expect(built.manifest.palette.length).toBeLessThanOrEqual(32);
    const files = Object.fromEntries([...built.files].map(([name, bytes]) => [name, { bytes: bytes.length, ...(name.endsWith('.webp') ? { image: decodeWebp(bytes) } : {}) }]));
    const checked = checkAtlasFiles(built.manifest, files);
    expect(checked.issues).toEqual([]);
    expect(checked.frames.length).toBe(built.frames.length);
    // Each frame keeps its own palette exactly: nothing off it after the quantize.
    for (const frame of built.frames) {
      const kind = slotKindOf(frame.slot)!;
      const check = checkFrame(frame.image, kind, { palette: built.manifest.palette });
      expect(check.issues, `${frame.slot}.${frame.pose}`).toEqual([]);
      expect(check.offPalette, `${frame.slot}.${frame.pose}`).toBe(0);
    }
  });

  it('the WebP is lossless: the atlas decodes back to the pixels that were laid (every alpha exact, every visible colour exact)', () => {
    // libwebp may rewrite the colour UNDER a fully clear pixel (its `exact` flag is off in ffmpeg); nothing reads those.
    const sameVisible = (a: ArrayLike<number>, b: ArrayLike<number>) => {
      if (a.length !== b.length) return false;
      for (let i = 0; i < a.length; i += 4) {
        if (a[i + 3] !== b[i + 3]) return false;
        if (a[i + 3] !== 0 && (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2])) return false;
      }
      return true;
    };
    const atlas = built.atlases.find((a) => a.file === 'ui-64.webp')!;
    const back = decodeWebp(built.files.get('ui-64.webp')!);
    expect(back.width).toBe(atlas.w);
    expect(back.height).toBe(atlas.h);
    expect(sameVisible(back.rgba, atlas.image.rgba)).toBe(true);
    const heart = built.manifest.slots.find((s) => s.id === 'ui-heart')!.frames[0]!;
    const cut = cutFrame(back, heart.x, heart.y, 64, 64);
    expect(sameVisible(cut.rgba, built.frames.find((f) => f.slot === 'ui-heart')!.image.rgba)).toBe(true);
    // A synthetic round trip too, with every alpha level.
    const img = blank(16, 16);
    for (let i = 0; i < 256; i += 1) img.rgba.set([i, 255 - i, (i * 7) % 256, i], i * 4);
    const again = decodeWebp(encodeWebp(img));
    expect(sameVisible(again.rgba, img.rgba)).toBe(true);
    const big = built.atlases.find((a) => a.file === 'things-256.webp')!;
    expect(sameVisible(decodeWebp(built.files.get('things-256.webp')!).rgba, big.image.rgba)).toBe(true);
  });

  it('written to a folder, the pack and its index pass the disk check; a tampered file fails it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sap-packs-'));
    try {
      const report = writePack(dir, built);
      expect(report.written.length).toBe(built.files.size + 1);
      expect(writePack(dir, built).unchanged.length).toBe(built.files.size + 1);
      const index = writeIndex(dir);
      expect(index.packs.map((p) => p.id)).toEqual(['jungle']);
      expect(index.packs[0]?.theme).toEqual(['jungle', 'green', 'nature', 'wild']);
      expect(index.packs[0]?.slots.find((s) => s.id === 'hero')?.frames[1]).toMatchObject({ pose: 'move', url: '/packs/jungle/things-256.webp', w: 256, h: 256 });
      const good = checkPacks(dir);
      expect(good.problems).toEqual([]);
      expect(good.packs[0]?.weight).toBe(packWeight(built.manifest));
      const manifest = JSON.parse(readFileSync(join(dir, 'jungle', 'pack.json'), 'utf8')) as { atlases: Array<{ bytes: number }> };
      manifest.atlases[0]!.bytes += 1;
      writeFileSync(join(dir, 'jungle', 'pack.json'), JSON.stringify(manifest));
      const bad = checkPacks(dir);
      expect(bad.problems.some((p) => /weighs \d+ bytes, the manifest says/.test(p))).toBe(true);
      expect(bad.problems.some((p) => p.includes('packs.json does not match'))).toBe(true);
      // v2.0 step 9: a pack named after another game fails the disk check, in its manifest and in the index.
      writePack(dir, { ...built, manifest: { ...built.manifest, name: 'Angry Birds Jungle' } });
      writeIndex(dir);
      const named = checkPacks(dir);
      expect(named.problems).toContain('jungle: names: "Angry Birds Jungle": Angry Birds is the name of a game by Rovio: pick your own name.');
      expect(named.problems).toContain('packs.json: jungle names: "Angry Birds Jungle": Angry Birds is the name of a game by Rovio: pick your own name.');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
