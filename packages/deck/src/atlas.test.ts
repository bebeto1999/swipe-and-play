import { describe, expect, it } from 'vitest';
import type { RgbaImage } from './art/image';
import { ART_SLOTS } from './art/spec';
import { celSprite, flatSprite, gradientSprite, SPRITES } from './art/testSprites';
import { checkAtlasFiles, packSlotIds, packWeight, validateAtlasManifest, type AtlasManifest } from './atlas';
import { describeIssues } from './validation';
import { validateDeck } from './validate';
import { PACK_MAX_BYTES } from './vocabulary';

// The atlas manifest (v2.0 step 6): a pack's frames on WebP atlases, its palette, a license on every asset, the
// 1.5 MB pack cap; and the files checked against it, every frame through the art spec.
const PALETTE = ['#141413', '#c8f03a', '#96ba28', '#fffdf8'];

function manifest(over: Partial<AtlasManifest> = {}): AtlasManifest {
  return {
    v: 1,
    pack: 'meadow',
    name: 'Meadow',
    palette: PALETTE,
    atlases: [
      { file: 'things-256.webp', w: 512, h: 256, bytes: 60_000 },
      { file: 'props-128.webp', w: 256, h: 128, bytes: 20_000 },
    ],
    slots: [
      { id: 'hero', frames: [{ pose: 'idle', atlas: 'things-256.webp', x: 0, y: 0 }, { pose: 'jump', atlas: 'things-256.webp', x: 256, y: 0 }], license: 'generated', source: 'higgsfield: meadow sheet 1, seed 4711' },
      { id: 'prop-1', frames: [{ pose: 'still', atlas: 'props-128.webp', x: 0, y: 0 }], license: 'cc0', source: 'https://example.org/coin' },
      { id: 'tile', frames: [{ pose: 'still', atlas: 'props-128.webp', x: 128, y: 0 }], license: 'cc-by-4.0', source: 'https://example.org/tile', credit: 'Tile by A. Artist' },
    ],
    sounds: [
      { id: 'jump', kind: 'sound', file: 'jump.mp3', bytes: 9000, license: 'own', source: 'the library' },
      { id: 'music', kind: 'loop', file: 'music.mp3', bytes: 300_000, license: 'generated', source: 'a sound model' },
    ],
    ...over,
  };
}
const issues = (value: unknown) => {
  const v = validateAtlasManifest(value);
  return v.ok ? [] : v.issues;
};

describe('validateAtlasManifest', () => {
  it('passes a pack on two atlases with a license on every asset, and weighs it', () => {
    const m = manifest();
    const v = validateAtlasManifest(JSON.stringify(m));
    expect(v.ok ? 'ok' : describeIssues(v.issues)).toBe('ok');
    expect(packWeight(m)).toBe(new TextEncoder().encode(JSON.stringify(m)).length + 80_000 + 309_000);
    expect(packSlotIds(m)).toEqual(['hero', 'prop-1', 'tile']);
  });

  it('gives validateDeck the pack’s slots, so a deck cannot name a slot the pack lacks', () => {
    const deck = { v: 2, id: 'meadow-hop', title: 'Meadow Hop', creator: 'harness', tags: [], length: 'short', pack: 'meadow',
      things: [{ id: 'frog', name: 'Frog', look: { art: 'pack:hero' }, body: { is: 'falls' } }, { id: 'bee', name: 'Bee', look: { art: 'pack:enemy-1' }, body: { is: 'floats' } }],
      cards: [{ id: 'run', kind: 'arena', put: [{ of: 'frog', x: 10, y: 10 }, { of: 'bee', x: 100, y: 10 }] }] };
    const v = validateDeck(deck, { packSlots: packSlotIds(manifest()) });
    expect(v.ok ? [] : v.issues).toEqual([{ path: 'things[1].look.art', message: '"enemy-1" is not a slot of the pack "meadow"' }]);
  });

  it('refuses the shape: a version, a slot id of no kind, a PNG atlas, a side not a power of two, a palette too small, an unknown license', () => {
    expect(issues({ ...manifest(), v: 2 })[0]?.message).toBe('an atlas manifest says v: 1');
    expect(issues(manifest({ slots: [{ ...manifest().slots[0]!, id: 'boss' }] }))[0]?.path).toBe('slots[0].id');
    expect(issues(manifest({ atlases: [{ file: 'things.png', w: 512, h: 256, bytes: 10 }] }))[0]?.path).toBe('atlases[0].file');
    expect(issues(manifest({ atlases: [{ file: 'things-256.webp', w: 500, h: 256, bytes: 10 }] }))[0]?.message).toContain('64, 128, 256, 512, 1024, 2048');
    expect(issues(manifest({ palette: ['#000000', '#ffffff'] }))[0]?.message).toBe('a palette has at least 4 colours');
    expect(issues(manifest({ slots: [{ ...manifest().slots[0]!, license: 'mine' as 'own' }] }))[0]?.message).toContain('is not a license tag');
    expect(issues('{').map((i) => i.message)).toEqual(['not JSON']);
  });

  it('holds frames to their kind’s size on the atlas grid, inside the atlas, apart, and their count to the kind', () => {
    const at = (x: number, y: number, atlas = 'things-256.webp') => ({ pose: `p${x}-${y}`, atlas, x, y });
    const slot = manifest().slots[0]!;
    expect(issues(manifest({ slots: [{ ...slot, frames: [at(128, 0)] }, ...manifest().slots.slice(1)] })).map((i) => i.message)).toContain('a hero frame sits on the atlas\'s 256 by 256 grid');
    expect(issues(manifest({ slots: [{ ...slot, frames: [at(0, 0), at(512, 0)] }, ...manifest().slots.slice(1)] })).map((i) => i.message)).toContain('the frame runs past the 512 by 256 atlas');
    expect(issues(manifest({ slots: [{ ...slot, frames: [at(0, 0), { ...at(0, 0), pose: 'again' }] }, ...manifest().slots.slice(1)] })).map((i) => i.message)).toContain('the frame overlaps another at 0, 0 of "things-256.webp"');
    expect(issues(manifest({ slots: [{ ...slot, frames: [0, 1, 2, 3, 4].map((k) => ({ ...at(0, 0), pose: `p${k}` })) }, ...manifest().slots.slice(1)] })).map((i) => i.message)).toContain('a hero has 1 to 4 frames, this one has 5');
    expect(issues(manifest({ slots: [{ ...slot, frames: [at(0, 0, 'missing.webp')] }, ...manifest().slots.slice(1)] })).map((i) => i.message)).toContain('no atlas "missing.webp" in the pack');
  });

  it('wants unique ids and poses, every atlas used, one music loop, sounds under their caps', () => {
    const m = manifest();
    expect(issues(manifest({ slots: [...m.slots, { ...m.slots[1]!, frames: [{ pose: 'still', atlas: 'things-256.webp', x: 0, y: 0 }] }] })).map((i) => i.message)).toContain('a second "prop-1": slot ids are unique');
    expect(issues(manifest({ atlases: [...m.atlases, { file: 'spare.webp', w: 256, h: 256, bytes: 10 }] })).map((i) => i.message)).toContain('"spare.webp" holds no frame');
    expect(issues(manifest({ sounds: [...m.sounds!, { ...m.sounds![1]!, id: 'music-2', file: 'music-2.mp3' }] })).map((i) => i.message)).toContain('a pack has one music loop, this one has 2');
    expect(issues(manifest({ sounds: [{ ...m.sounds![0]!, bytes: 60_000 }] })).map((i) => i.message)).toContain('a sound weighs at most 48 KB, this one weighs 59 KB');
  });

  it('a license carries its source and credit: CC0 and CC BY name an https page, CC BY its credit line', () => {
    const [hero, prop, tile] = manifest().slots;
    expect(issues(manifest({ slots: [hero!, { ...prop!, source: 'a website' }, tile!] })).map((i) => i.path)).toEqual(['slots[1].source']);
    // v2.0 step 8: the page first, then the license line the page gives.
    expect(issues(manifest({ slots: [hero!, { ...prop!, source: 'https://example.org/coin License: CC0' }, tile!] }))).toEqual([]);
    expect(issues(manifest({ slots: [hero!, { ...prop!, source: 'License: CC0 https://example.org/coin' }, tile!] })).map((i) => i.path)).toEqual(['slots[1].source']);
    const { credit: _credit, ...noCredit } = tile!;
    expect(issues(manifest({ slots: [hero!, prop!, noCredit] })).map((i) => i.message)).toEqual(['a CC BY asset carries its credit line']);
  });

  it('refuses a pack over 1.5 MB, counting the manifest, the atlases and the sounds', () => {
    const atlases = [0, 1].map((k) => ({ file: `heavy-${k}.webp`, w: 1024, h: 1024, bytes: 1_000_000 }));
    const slots = atlases.map((a, k) => ({ id: `prop-${k}`, frames: [{ pose: 'still', atlas: a.file, x: 0, y: 0 }], license: 'own' as const, source: 'test' }));
    const heavy = issues(manifest({ atlases, slots, sounds: [] }));
    expect(heavy.map((i) => i.message)).toEqual([expect.stringMatching(/^a pack \(its manifest, atlases and sounds\) weighs at most 1\.5 MB, this one weighs 1\.9 MB$/)]);
    expect(PACK_MAX_BYTES).toBe(1.5 * 1024 * 1024);
  });
});

/** An atlas of `w` by `h` with frames pasted at their places. */
function atlas(w: number, h: number, frames: Array<{ image: RgbaImage; x: number; y: number }>): RgbaImage {
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (const { image, x, y } of frames) for (let row = 0; row < image.height; row += 1) rgba.set(image.rgba.subarray(row * image.width * 4, (row + 1) * image.width * 4), ((y + row) * w + x) * 4);
  return { width: w, height: h, rgba };
}

describe('checkAtlasFiles', () => {
  const m = manifest();
  const tile: RgbaImage = (() => {
    const t = flatSprite(128);
    // A tile runs to its edges: fill the corners with the body colour.
    for (let i = 0; i < t.rgba.length; i += 4) if ((t.rgba[i + 3] ?? 0) < 255) t.rgba.set([200, 240, 58, 255], i);
    return t;
  })();
  const good = () => ({
    'things-256.webp': { bytes: 60_000, image: atlas(512, 256, [{ image: flatSprite(256), x: 0, y: 0 }, { image: celSprite(256), x: 256, y: 0 }]) },
    'props-128.webp': { bytes: 20_000, image: atlas(256, 128, [{ image: celSprite(128), x: 0, y: 0 }, { image: tile, x: 128, y: 0 }]) },
    'jump.mp3': { bytes: 9000 },
    'music.mp3': { bytes: 300_000 },
  });

  it('passes files that match the manifest, every frame flat or cel on the palette', () => {
    const check = checkAtlasFiles(m, good());
    expect(describeIssues(check.issues)).toBe('');
    expect(check.frames.map((f) => `${f.slot}.${f.pose}`)).toEqual(['hero.idle', 'hero.jump', 'prop-1.still', 'tile.still']);
  });

  it('names a missing file, a wrong weight, an atlas of another size and one it could not read', () => {
    const files: Record<string, { bytes: number; image?: RgbaImage }> = good();
    delete files['jump.mp3'];
    files['music.mp3'] = { bytes: 1 };
    files['props-128.webp'] = { bytes: 20_000 };
    files['things-256.webp'] = { bytes: 60_000, image: atlas(256, 256, []) };
    expect(checkAtlasFiles(m, files).issues).toEqual([
      { path: 'jump.mp3', message: 'missing' },
      { path: 'music.mp3', message: 'weighs 1 bytes, the manifest says 300000' },
      { path: 'things-256.webp', message: '256 by 256 pixels, the manifest says 512 by 256' },
      { path: 'props-128.webp', message: 'not decoded: its pixels were not checked' },
    ]);
  });

  it('runs every frame through the art spec: a lit frame, a glow, a drop shadow and off-palette colour are refused per frame', () => {
    const files = good();
    files['things-256.webp'].image = atlas(512, 256, [{ image: gradientSprite(256), x: 0, y: 0 }, { image: SPRITES['hard-shadow'](256), x: 256, y: 0 }]);
    files['props-128.webp'].image = atlas(256, 128, [{ image: SPRITES.glow(128), x: 0, y: 0 }, { image: tile, x: 128, y: 0 }]);
    const check = checkAtlasFiles(m, files);
    expect(check.frames.map((f) => [f.slot, f.pose, f.issues.map((i) => i.code)])).toEqual([
      ['hero', 'idle', ['soft-shading']],
      ['hero', 'jump', ['palette', 'drop-shadow']],
      ['prop-1', 'still', ['glow']],
      ['tile', 'still', []],
    ]);
    expect(check.issues.some((i) => i.path === 'hero.idle' && i.message.startsWith('soft shading'))).toBe(true);
  });

  it('a frame’s first row with art (v2.0 step 7, a layer’s `top`) is checked against the pixels and the frame’s height', () => {
    // The flat sprite sits inside its frame with a clear margin: a `top` under the art's first row passes, one past it is refused.
    const withTop = (top: number) => manifest({ slots: [{ ...m.slots[0]!, frames: [{ pose: 'idle', atlas: 'things-256.webp', x: 0, y: 0, top }, m.slots[0]!.frames[1]!] }, ...m.slots.slice(1)] });
    expect(issues(withTop(8))).toEqual([]);
    expect(checkAtlasFiles(withTop(8), good()).issues).toEqual([]);
    expect(checkAtlasFiles(withTop(200), good()).issues).toEqual([{ path: 'hero.idle', message: 'art above its first row with art (200)' }]);
    expect(issues(withTop(256)).map((i) => i.message)).toEqual(['the first row with art is inside the 256-row frame']);
    expect(issues(withTop(-1)).length).toBeGreaterThan(0);
  });

  it('finds art in a cell no frame claims (weight nobody sees)', () => {
    const files = good();
    const wide = manifest({ atlases: [{ file: 'things-256.webp', w: 1024, h: 256, bytes: 60_000 }, m.atlases[1]!] });
    files['things-256.webp'].image = atlas(1024, 256, [{ image: flatSprite(256), x: 0, y: 0 }, { image: celSprite(256), x: 256, y: 0 }, { image: flatSprite(256), x: 768, y: 0 }]);
    expect(checkAtlasFiles(wide, files).issues).toEqual([{ path: 'things-256.webp', message: expect.stringMatching(/^art at \d+, \d+ that no frame claims$/) }]);
    expect(ART_SLOTS.hero.w).toBe(256);
  });
});
