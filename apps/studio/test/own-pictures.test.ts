/**
 * The creator's own pictures in a Swipe & Play build: the library's hash list is current, a game
 * takes at most 12 own pictures and models (import refuses the 13th, the feed check blocks more),
 * and own images go into the build at most 1024 px on their longest side.
 */
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { newAsset, newObject, newProject } from '@sap/mminer/core/defaults';
import type { Asset, Project } from '@sap/mminer/core/schema';
import { downscaleOwnPictures, OWN_PICTURE_LIMIT, OWN_PICTURE_SIDE, ownPictures, type PictureResizer } from '@sap/mminer/export/own-pictures';
import { sapChecks } from '@sap/mminer/export/swipeandplay';
import { MEDIA, mediaFile } from '@sap/mminer/test/helpers/paths';

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
}

/** A game whose first scene shows n imported photos (each on a sprite). */
function withOwnPhotos(n: number): { p: Project; photos: Asset[] } {
  const p = newProject('Photos', '2d');
  const photos: Asset[] = [];
  for (let i = 0; i < n; i++) {
    const a = newAsset(`Photo ${i}`, 'image', 'import', 100, { width: 800, height: 600 });
    a.mime = 'image/jpeg';
    a.blobKey = `${p.id}/${a.id}`;
    photos.push(a);
    p.assets.push(a);
    const o = newObject('sprite', `Photo ${i}`);
    o.sprite = { asset: a.id, width: 1, height: 1 };
    p.scenes[0].objects.push(o);
  }
  return { p, photos };
}

describe('the library hash list', () => {
  it('lists every library file with its current sha256 (npm run library:index)', () => {
    const list = JSON.parse(readFileSync(mediaFile('library/index.json'), 'utf8')) as { version: number; files: Array<{ file: string; sha256: string; bytes: number }> };
    expect(list.version).toBe(1);
    const onDisk = walk(join(MEDIA, 'library')).filter((f) => !f.endsWith(join('library', 'index.json')));
    const listed = new Map(list.files.map((f) => [f.file, f]));
    for (const full of onDisk) {
      const file = relative(MEDIA, full).split('\\').join('/');
      const entry = listed.get(file);
      expect(entry, `${file} is missing from library/index.json`).toBeDefined();
      const bytes = readFileSync(full);
      expect(entry!.sha256, file).toBe(createHash('sha256').update(bytes).digest('hex'));
      expect(entry!.bytes, file).toBe(bytes.length);
    }
    expect(list.files.length).toBe(onDisk.length);
  });
});

describe('own pictures', () => {
  it('counts imports, face photos and studio drawings, never library files', () => {
    const { p } = withOwnPhotos(2);
    p.assets.push(newAsset('Coin', 'image', 'library', 10, { url: 'library/pack/coin.webp' }));
    const drawn = newAsset('Star', 'image', 'library', 10, { library: 'star' });
    drawn.blobKey = `${p.id}/${drawn.id}`;
    p.assets.push(drawn, newAsset('Boing', 'audio', 'import', 10, {}));
    expect(ownPictures(p).map((a) => a.name)).toEqual(['Photo 0', 'Photo 1', 'Star']);
  });

  it(`blocks a feed build that uses more than ${OWN_PICTURE_LIMIT}`, () => {
    const ok = sapChecks(withOwnPhotos(OWN_PICTURE_LIMIT).p);
    expect(ok.some((c) => /of your own pictures/.test(c.text))).toBe(false);
    const over = sapChecks(withOwnPhotos(OWN_PICTURE_LIMIT + 2).p).find((c) => /of your own pictures/.test(c.text));
    expect(over?.level).toBe('error');
    expect(over?.text).toMatch(/uses 14 of your own pictures.*up to 12.*Remove 2/);
  });

  it(`refuses the ${OWN_PICTURE_LIMIT + 1}th own picture at import, with the reason`, async () => {
    const store = await import('../src/studio/store');
    const { importFiles } = await import('../src/studio/import/index');
    const { p } = withOwnPhotos(OWN_PICTURE_LIMIT);
    store.project.value = p;
    try {
      const warnings: string[] = [];
      const added = await importFiles([new File([new Uint8Array([1])], 'cat.png', { type: 'image/png' })], p.id, { warn: (w) => warnings.push(w) });
      expect(added).toEqual([]);
      expect(warnings.join(' ')).toMatch(/cat\.png was not added\. A game can have up to 12 of your own pictures/);
    } finally { store.project.value = null; }
  });

  it(`downscales own images over ${OWN_PICTURE_SIDE} px for the build, and nothing else`, async () => {
    const { p, photos } = withOwnPhotos(2);
    photos[0].meta = { width: 3000, height: 1500 };
    photos[1].meta = { width: 800, height: 600 };
    const lib = newAsset('Coin', 'image', 'library', 10, { url: 'library/pack/coin.webp', width: 4096, height: 4096 });
    p.assets.push(lib);
    const seen: string[] = [];
    const resize: PictureResizer = async (bytes, mime, maxSide) => {
      seen.push(`${bytes.length}:${mime}:${maxSide}`);
      return { bytes: new Uint8Array([7, 7]), mime: 'image/webp', width: 1024, height: 512 };
    };
    const assets = { [photos[0].id]: new Uint8Array(30), [photos[1].id]: new Uint8Array(8), [lib.id]: new Uint8Array(40) };
    const out = await downscaleOwnPictures(p, assets, resize);
    expect(seen).toEqual(['30:image/jpeg:1024']);
    expect(out.assets[photos[0].id]).toEqual(new Uint8Array([7, 7]));
    expect(out.assets[photos[1].id]).toBe(assets[photos[1].id]);
    expect(out.assets[lib.id]).toBe(assets[lib.id]);
    const shipped = out.project.assets.find((a) => a.id === photos[0].id)!;
    expect([shipped.mime, shipped.meta.width, shipped.meta.height, shipped.bytes]).toEqual(['image/webp', 1024, 512, 2]);
    // The creator's project itself is untouched.
    expect(photos[0].meta.width).toBe(3000);
    expect(out.project).not.toBe(p);
  });
});
