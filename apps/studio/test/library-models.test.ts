/**
 * Library model convention (shared decision 1): every non-rigged library model is a GLB whose origin is
 * the bottom centre of its mesh, at real size in metres (mesh height = manifest height) and facing +Z.
 * Also: the re-pivot script keeps it that way, drops stand at the floor point, and the new game art
 * (fruit, shop, racing, city, snake) is in the library and found by name.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { mediaFile } from '@sap/mminer/test/helpers/paths';
import { PACK_ANIMS, PACK_IMAGES, PACK_MODELS, PACK_SPRITES, dropPackModel, modelPlacement } from '@sap/mminer/library/pack';
import { artFor } from '@/ai/auto-art';
import { assetKind } from '@/ai/game-plan';
import { capabilitySheet } from '@/ai/capabilities';
// @ts-expect-error plain JS build script
import { pivotGlb, glbBufferBounds } from '@sap/mminer/scripts/model-pivot.mjs';

type Bounds = { centre: number[]; size: number[] };
const pivot = pivotGlb as (b: Buffer, o: { forward: string; height: number }) => Buffer;
const measure = glbBufferBounds as (b: Buffer) => Bounds;

/** Mesh bounds straight from the file: node transforms must be gone, so accessor min/max are the mesh. */
function fileBounds(file: string): { lo: number[]; hi: number[]; nodeTransforms: boolean } {
  const g = readFileSync(mediaFile(`library/${file}`));
  const j = JSON.parse(g.subarray(20, 20 + g.readUInt32LE(12)).toString('utf8'));
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
  for (const m of j.meshes) for (const p of m.primitives) {
    const a = j.accessors[p.attributes.POSITION];
    for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], a.min[k]); hi[k] = Math.max(hi[k], a.max[k]); }
  }
  const nodeTransforms = j.nodes.some((n: Record<string, unknown>) => n.matrix || n.translation || n.rotation || n.scale);
  return { lo, hi, nodeTransforms };
}

const STATIC = PACK_MODELS.filter((m) => !m.animated);
/** Things with a heading: their nose is along +Z, so they are longer along Z than across X (not the plane: wings). */
const HEADED = /^(veh-(?!plane)|kart-|sea-fish|sea-shark|sea-turtle|sea-boat|farm-(cow|pig|chicken|sheep|duck|tractor)|pet-(dog|cat|rabbit))/;

describe('library model convention', () => {
  it('every non-rigged model is a new-convention file facing +Z', () => {
    expect(STATIC.length).toBeGreaterThanOrEqual(100);
    for (const m of STATIC) {
      expect(m.file, m.id).toMatch(/^models\/[a-z0-9-]+\.glb$/);
      expect(m.forward, m.id).toBe('+z');
    }
  });

  it('has its origin at the bottom centre, at its real height in metres', () => {
    for (const m of STATIC) {
      const { lo, hi, nodeTransforms } = fileBounds(m.file);
      const h = hi[1] - lo[1];
      expect(nodeTransforms, m.id).toBe(false);
      expect(Math.abs(lo[1]), `${m.id} min y`).toBeLessThan(1e-4 + h * 1e-4);
      expect(Math.abs((lo[0] + hi[0]) / 2), `${m.id} centre x`).toBeLessThan(1e-3 * Math.max(1, h));
      expect(Math.abs((lo[2] + hi[2]) / 2), `${m.id} centre z`).toBeLessThan(1e-3 * Math.max(1, h));
      expect(h, `${m.id} height`).toBeCloseTo(m.height, 3);
      // The manifest's bounds are the file's.
      expect(m.bounds!.size[1], m.id).toBeCloseTo(h, 3);
      expect(m.bounds!.centre[1], m.id).toBeCloseTo(h / 2, 3);
    }
  });

  it('turns things that travel nose-first along +Z', () => {
    const headed = STATIC.filter((m) => HEADED.test(m.id));
    expect(headed.length).toBeGreaterThanOrEqual(25);
    for (const m of headed) expect(m.bounds!.size[2], m.id).toBeGreaterThan(m.bounds!.size[0]);
  });

  it('places a model by its floor point and scales by height / natural height', () => {
    const car = PACK_MODELS.find((m) => m.id === 'veh-car-red-3d')!;
    expect(modelPlacement(car, [1, 2, 3])).toEqual({ position: [1, 2, 3], scale: 1 });
    const p = modelPlacement(car, [0, 0, -4], car.height * 2);
    expect(p.position).toEqual([0, 0, -4]);
    expect(p.scale).toBeCloseTo(2, 4);
    const crate = PACK_MODELS.find((m) => m.id === 'crate')!;
    const o = dropPackModel([], crate, [2, 0, 1], 'Crate').objects[0];
    expect(o.position).toEqual([2, 0, 1]);
    expect(o.scale).toEqual([1, 1, 1]);
  });

  it('re-pivots a GLB (turn, real size, bottom centre) and is stable when run again', () => {
    // The old Blender cow: unit box, centred, nose along +X.
    const src = readFileSync(mediaFile('library/blender/farm-cow.glb'));
    const before = measure(src);
    expect(before.size[0]).toBeGreaterThan(before.size[2]);
    const out = pivot(src, { forward: '+x', height: 1.5 });
    const b = measure(out);
    expect(b.size[1]).toBeCloseTo(1.5, 4);
    expect(b.centre[1]).toBeCloseTo(0.75, 4);
    expect(Math.abs(b.centre[0]) + Math.abs(b.centre[2])).toBeLessThan(1e-3);
    expect(b.size[2]).toBeCloseTo(before.size[0] * (1.5 / before.size[1]), 3); // the length is now along Z
    const again = measure(pivot(out, { forward: '+z', height: 1.5 }));
    for (let k = 0; k < 3; k++) { expect(again.size[k]).toBeCloseTo(b.size[k], 4); expect(again.centre[k]).toBeCloseTo(b.centre[k], 4); }
  });
});

describe('new game art', () => {
  const FRUIT = ['apple', 'orange', 'banana', 'pear', 'strawberry', 'lemon', 'cherries', 'pineapple', 'grapes', 'kiwi', 'watermelon'];

  it('ships fruit with sliced halves, juice splats, shop, racing, city and snake pieces', () => {
    const images = new Set(PACK_IMAGES.map((i) => i.id));
    const models = new Set(PACK_MODELS.map((m) => m.id));
    for (const f of FRUIT) for (const id of [`fruit-${f}`, `fruit-${f}-half`]) {
      expect(images.has(id), id).toBe(true);
      expect(models.has(`${id}-3d`), `${id}-3d`).toBe(true);
    }
    for (const id of ['shop-shelf', 'shop-shelf-empty', 'shop-checkout', 'shop-cart', 'shop-basket', 'shop-price-tag', 'shop-cereal', 'shop-can', 'shop-bottle', 'shop-milk',
      'track-road', 'track-road-curve', 'track-finish', 'track-checkpoint', 'track-item-box', 'track-boost-pad', 'track-tyre-wall', 'kart-red', 'kart-blue', 'kart-green', 'kart-yellow',
      'city-building-red', 'city-building-blue', 'city-building-yellow', 'city-building-green', 'city-lamp-post', 'city-bench', 'city-barrier', 'city-barrier-high', 'city-rail-track',
      'snake-head', 'snake-body', 'snake-tail']) {
      expect(images.has(id), id).toBe(true);
      expect(models.has(`${id}-3d`), `${id}-3d`).toBe(true);
    }
    for (const c of ['red', 'orange', 'yellow', 'green', 'purple']) {
      const s = PACK_SPRITES.find((x) => x.id === `fruit-splat-${c}`)!;
      expect(s.clips[0].name).toBe('splash');
      expect(PACK_ANIMS.find((a) => a.id === s.clips[0].anim)!.loop).toBe(false);
    }
    expect(PACK_SPRITES.find((s) => s.id === 'track-item-box')?.clips[0].name).toBe('spin');
    expect(PACK_SPRITES.find((s) => s.id === 'kart-red')?.clips[0].name).toBe('drive');
  });

  it('finds the new art by name', () => {
    expect(artFor('Orange')?.id).toBe('fruit-orange');
    expect(artFor('Orange fish')?.id).toBe('sea-fish-orange');
    expect(artFor('Apple half')?.id).toBe('fruit-apple-half');
    expect(artFor('Sliced watermelon')?.id).toBe('fruit-watermelon-half');
    expect(artFor('Banana', [], 'model')?.id).toBe('fruit-banana-3d');
    expect(artFor('Juice splat')).toEqual({ kind: 'anim', id: 'fruit-splat-red' });
    expect(artFor('Green splat')?.id).toBe('fruit-splat-green');
    expect(artFor('Shelf')?.id).toBe('shop-shelf');
    expect(artFor('Empty shelf')?.id).toBe('shop-shelf-empty');
    expect(artFor('Shopping cart', [], 'model')?.id).toBe('shop-cart-3d');
    expect(artFor('Checkout')?.id).toBe('shop-checkout');
    expect(artFor('Watering can')?.id).toBe('farm-watering-can');
    expect(artFor('Item box')).toEqual({ kind: 'anim', id: 'track-item-box' });
    expect(artFor('Player kart', [], 'model')?.id).toBe('kart-red-3d');
    expect(artFor('Blue kart', [], 'model')?.id).toBe('kart-blue-3d');
    expect(artFor('Race car')?.id).toBe('veh-race-car');
    expect(artFor('Boost pad')?.id).toBe('track-boost-pad');
    expect(artFor('Building', [], 'model')?.id).toBe('city-building-red-3d');
    expect(artFor('Barrier')?.id).toBe('city-barrier');
    expect(artFor('Overhead barrier')?.id).toBe('city-barrier-high');
    expect(artFor('Snake head')?.id).toBe('snake-head');
    expect(artFor('Snake tail')?.id).toBe('snake-tail');
    expect(artFor('Snake body')?.id).toBe('snake-body');
    // Still left alone: parts, helpers, shapes.
    expect(artFor('Fish tail')).toBeNull();
    expect(artFor('Fruit spawner')).toBeNull();
    expect(artFor('Road')).toBeNull();
  });

  it('every new id in the capability sheet art guide exists', () => {
    const sheet = capabilitySheet();
    const guide = sheet.slice(sheet.indexOf('## Art by use'), sheet.indexOf('## Assets'));
    const ids = guide.match(/\b(?:fruit|shop|track|kart|city|snake)-[a-z0-9-]+\b/g) ?? [];
    expect(ids.length).toBeGreaterThanOrEqual(45);
    for (const id of ids) expect(assetKind(id), id).not.toBeNull();
  });
});
