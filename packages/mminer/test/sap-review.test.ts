/**
 * The review manifest that goes with a Swipe & Play build at publish: the creator's own pictures
 * (photo check, faces flagged; library art recognised by its sha256) and every text a player can see
 * (text filter, names check).
 */
import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { newAsset, newProject } from '../src/core/defaults';
import type { Project } from '../src/core/schema';
import { usedAssetIds } from '../src/export/assets';
import { sapReviewManifest, sha256Hex, stringLiterals } from '../src/export/sap-review';
import { assetPath, projectForFeed } from '../src/export/swipeandplay';
import { EXAMPLES } from '../src/examples';
import { mediaFile } from './helpers/paths';

const LIBRARY = new Set((JSON.parse(readFileSync(mediaFile('library/index.json'), 'utf8')) as { files: Array<{ sha256: string }> }).files.map((x) => x.sha256));
const sha = (b: Uint8Array) => createHash('sha256').update(b).digest('hex');

/** The bytes a build ships, read from media/ as the export CLI does. */
function shippedBytes(project: Project): Record<string, Uint8Array> {
  const p = projectForFeed(project);
  const used = usedAssetIds(p);
  const out: Record<string, Uint8Array> = {};
  for (const a of p.assets) {
    const url = a.meta.url;
    if (!used.has(a.id) || typeof url !== 'string') continue;
    const file = mediaFile(url);
    if (existsSync(file)) out[a.id] = new Uint8Array(readFileSync(file));
  }
  return out;
}

describe('string literals of a script', () => {
  it('finds quoted strings and the fixed parts of template literals, not comments', () => {
    const src = [
      '// "not this"',
      '/* nor \'this\' */',
      'game.popText("NEW BEST!", p); const k = \'hit\';',
      'game.popText(`Level ${n + 1} done`, at);',
      'const s = "say \\"hi\\"";',
    ].join('\n');
    expect(stringLiterals(src)).toEqual(['NEW BEST!', 'hit', 'Level ', ' done', 'say "hi"']);
  });
});

describe('the review manifest', () => {
  it('lists the creator\'s own pictures apart from library art by hash, with a face flagged', async () => {
    const p = newProject('Face Off', '2d');
    const photo = newAsset('My photo', 'image', 'import', 1000, {});
    photo.mime = 'image/jpeg';
    const art = newAsset('Coin', 'image', 'library', 500, { url: './library/pack/coin.webp' });
    p.assets.push(photo, art);
    const scene = p.scenes[0];
    const hero = { ...scene.objects[0], id: 'h1', name: 'Hero', character: { preset: 'kid', face: photo.id } } as unknown as typeof scene.objects[0];
    const coin = { ...scene.objects[0], id: 'c1', name: 'Coin', sprite: { asset: art.id, width: 1, height: 1 } } as unknown as typeof scene.objects[0];
    scene.objects.push(hero, coin);
    const photoBytes = new Uint8Array([1, 2, 3]), coinBytes = new Uint8Array([4, 5, 6]);
    const m = await sapReviewManifest(p, { assets: { [photo.id]: photoBytes, [art.id]: coinBytes }, library: new Set([sha(coinBytes)]) });
    expect(m.title).toBe('Face Off');
    expect(m.pictures).toEqual(expect.arrayContaining([
      { file: assetPath(photo), sha256: sha(photoBytes), name: 'My photo', own: true, use: 'face' },
      { file: assetPath(art), sha256: sha(coinBytes), name: 'Coin', own: false, use: 'sprite' },
    ]));
    // A "library" file whose bytes are not on the library's list is the creator's own.
    const m2 = await sapReviewManifest(p, { assets: { [photo.id]: photoBytes, [art.id]: new Uint8Array([9]) }, library: new Set([sha(coinBytes)]) });
    expect(m2.pictures.find((x) => x.name === 'Coin')?.own).toBe(true);
    // A picture with no bytes is not in the zip, so not in the manifest either.
    const m3 = await sapReviewManifest(p, { assets: { [art.id]: coinBytes }, library: new Set([sha(coinBytes)]) });
    expect(m3.pictures.map((x) => x.name)).toEqual(['Coin']);
  });

  it('hashes with Web Crypto the same as Node', async () => {
    const b = new TextEncoder().encode('mMiner');
    expect(await sha256Hex(b)).toBe(sha(b));
  });

  it('gathers what players read: screens, world text, popText, text variables and words in scripts', async () => {
    const ex = EXAMPLES.find((e) => e.id === 'eggbasket')!.make();
    const m = await sapReviewManifest(ex, { assets: shippedBytes(ex), library: LIBRARY });
    expect(m.id).toBe('eggbasket');
    expect(m.texts[0]).toEqual({ where: 'title', text: ex.name });
    expect(m.texts.some((t) => t.where.startsWith('screen '))).toBe(true);
    expect(m.scriptStrings.map((t) => t.text)).toEqual(expect.arrayContaining(['NEW BEST!', 'FASTER!']));
    // Keys, colours and reference names are not text for players.
    for (const t of m.scriptStrings) {
      expect(t.text).not.toMatch(/^#[0-9a-f]{3,8}$/i);
      expect(ex.variables.map((v) => v.name)).not.toContain(t.text);
    }
  });

  it('builds for every example, whose pictures are all library art on the library list', async () => {
    let pictures = 0;
    for (const e of EXAMPLES) {
      const p = e.make();
      const m = await sapReviewManifest(p, { assets: shippedBytes(p), library: LIBRARY });
      expect(m.version).toBe(1);
      expect(m.texts.length, e.id).toBeGreaterThan(0);
      // Nothing for the photo check: the examples use mMiner's art only (npm run library:index after library changes).
      expect(m.pictures.filter((x) => x.own).map((x) => x.file), e.id).toEqual([]);
      pictures += m.pictures.length;
    }
    expect(pictures).toBeGreaterThan(100);
  }, 180_000);
});
