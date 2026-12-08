/**
 * The generated asset pack: every listed file ships, strips are cut to their frame grid, drops make
 * valid objects and reuse assets, and the clip players switch clips like a character rig.
 */
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync, statSync } from 'node:fs';
import sharp from 'sharp';
import { mediaFile } from './helpers/paths';
import * as pc from 'playcanvas';
import { PACK_ANIMS, PACK_IMAGES, PACK_MODELS, PACK_SPRITES, dropPackImage, dropPackModel, dropPackSprite } from '../src/library/pack';
import { clipName, spriteClipPlayer, type AssetProvider } from '../src/runtime/world';
import type { Asset } from '../src/core/schema';

const file = (f: string) => mediaFile(`library/${f}`);

describe('asset pack files', () => {
  it('lists a full pack', () => {
    expect(PACK_ANIMS.length).toBeGreaterThanOrEqual(10);
    expect(PACK_IMAGES.length).toBeGreaterThanOrEqual(60);
    expect(PACK_MODELS.length).toBeGreaterThanOrEqual(10);
    expect(PACK_SPRITES.length).toBeGreaterThanOrEqual(7);
    const ids = [...PACK_ANIMS, ...PACK_IMAGES, ...PACK_MODELS].map((x) => x.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('ships every file at the listed size', () => {
    for (const x of [...PACK_ANIMS, ...PACK_IMAGES, ...PACK_MODELS]) {
      expect(existsSync(file(x.file)), x.file).toBe(true);
      expect(statSync(file(x.file)).size, x.file).toBe(x.bytes);
    }
    for (const m of PACK_MODELS) expect(existsSync(file(m.thumb)), m.thumb).toBe(true);
  });

  it('cuts strips to frames × frame width', async () => {
    for (const a of PACK_ANIMS) {
      const meta = await sharp(file(a.file)).metadata();
      expect(meta.width, a.id).toBe(a.frames * a.frameWidth);
      expect(meta.height, a.id).toBe(a.frameHeight);
    }
  });

  it('gives the rigged hero idle, walk and run clips', () => {
    const hero = PACK_MODELS.find((m) => m.animated)!;
    const glb = readFileSync(file(hero.file));
    const json = JSON.parse(glb.subarray(20, 20 + glb.readUInt32LE(12)).toString('utf8')) as { animations: Array<{ name: string }> };
    expect(json.animations.map((a, i) => clipName(a.name, i))).toEqual(['idle', 'walk', 'run']);
  });
});

describe('dropping pack items', () => {
  it('makes an animated sprite with named clips and reuses its assets', () => {
    const hero = PACK_SPRITES.find((s) => s.id === 'hero')!;
    const first = dropPackSprite([], hero, [0, 0, 0], 'Hero');
    const o = first.objects[0];
    expect(o.sprite?.clips?.map((c) => c.name)).toEqual(['idle', 'run', 'jump']);
    expect(first.newAssets).toHaveLength(3);
    expect(first.newAssets.every((a) => a.kind === 'spritesheet' && typeof a.meta.url === 'string' && !a.blobKey)).toBe(true);
    expect(o.sprite?.clips?.find((c) => c.name === 'jump')?.loop).toBe(false);
    const again = dropPackSprite(first.newAssets, hero, [1, 0, 0], 'Hero 2');
    expect(again.newAssets).toHaveLength(0);
    expect(again.objects[0].sprite?.clips?.[0].asset).toBe(o.sprite?.clips?.[0].asset);
  });

  it('fills a portrait camera view with a background', () => {
    const bg = PACK_IMAGES.find((x) => x.set === 'Backgrounds')!;
    const d = dropPackImage([], bg, [0, 0, 0], 'Forest', { position: [0, 1, 10], ortho: true, orthoHeight: 6, fov: 50 });
    const o = d.objects[0];
    expect(o.sprite!.height).toBeGreaterThanOrEqual(12);
    expect(o.sprite!.width).toBeGreaterThanOrEqual(12 * (9 / 16));
    expect(o.position).toEqual([0, 1, -6]);
    expect(o.locked).toBe(true);
  });

  it('stands models on the floor and keeps the rigged hero at real size', () => {
    const crate = PACK_MODELS.find((m) => m.id === 'crate')!;
    const c = dropPackModel([], crate, [2, 0, 0], 'Crate').objects[0];
    // The measured mesh (not a unit box) stands on the floor, centred on the drop point, at the named height.
    const b = crate.bounds!;
    const s = c.scale[0];
    expect(c.scale).toEqual([s, s, s]);
    expect(b.size[1] * s).toBeCloseTo(crate.height, 5);
    expect(c.position[1] + (b.centre[1] - b.size[1] / 2) * s).toBeCloseTo(0, 5);
    expect(c.position[0] + b.centre[0] * s).toBeCloseTo(2, 5);
    // Every library model that is not rigged has its bounds measured.
    for (const m of PACK_MODELS.filter((x) => !x.animated)) expect(m.bounds?.size[1], m.id).toBeGreaterThan(0);
    const hero = PACK_MODELS.find((m) => m.animated)!;
    const h = dropPackModel([], hero, [0, 0, 0], 'Hero').objects[0];
    expect(h.scale).toEqual([1, 1, 1]);
    expect(h.position[1]).toBe(0);
  });
});

describe('clip players', () => {
  it('names glTF clips by what they are', () => {
    expect(clipName('Armature|Idle|baselayer', 0)).toBe('idle');
    expect(clipName('Armature|Running|baselayer', 1)).toBe('run');
    expect(clipName('mixamo.com', 2)).toBe('mixamo com');
    expect(clipName('', 3)).toBe('clip4');
  });

  it('switches sprite strips and holds the last frame of a one-shot clip', async () => {
    const tex = {} as pc.Texture;
    const assets: AssetProvider = {
      get: () => undefined as Asset | undefined, url: async () => undefined,
      texture: async () => tex, container: async () => undefined,
    };
    const quad = new pc.Entity('sprite');
    const mat = new pc.StandardMaterial();
    const rig = spriteClipPlayer(quad, mat, [
      { name: 'idle', asset: 'a1', frames: 4, fps: 10 },
      { name: 'jump', asset: 'a2', frames: 3, fps: 10, loop: false },
    ], assets);
    await Promise.resolve(); await Promise.resolve();
    expect(rig.clips).toEqual(['idle', 'jump']);
    expect(rig.current).toBe('idle');
    expect(mat.emissiveMapTiling.x).toBeCloseTo(1 / 4);
    rig.update(0.25, 0);
    expect(mat.emissiveMapOffset.x).toBeCloseTo(2 / 4);
    rig.play('Jump');
    expect(rig.current).toBe('jump');
    expect(mat.emissiveMapTiling.x).toBeCloseTo(1 / 3);
    rig.update(2, 0);
    expect(mat.emissiveMapOffset.x).toBeCloseTo(2 / 3);
    rig.play('nope');
    expect(rig.current).toBe('jump');
  });
});
