/** AI-made games use library art: name matching, backgrounds, the art guide's ids, templates. */
import { describe, expect, it } from 'vitest';
import { artFor, backgroundFor } from '@/ai/auto-art';
import { buildProjectFromPlan, assetKind } from '@/ai/game-plan';
import { offlineChoice, offlinePlan, OFFLINE_GENRES } from '@/ai/offline-games';
import { capabilitySheet as buildCapabilitySheet } from '@/ai/capabilities';

describe('auto art', () => {
  it('matches common names to library art and leaves geometry alone', () => {
    expect(artFor('Coin')).toEqual({ kind: 'anim', id: 'coin' });
    expect(artFor('Red Gem 2')).toEqual({ kind: 'anim', id: 'gem' });
    expect(artFor('Enemy', ['bat'])).toEqual({ kind: 'anim', id: 'bat' });
    expect(artFor('Life heart')?.id).toBe('items-heart');
    expect(artFor('Player')?.id).toBe('hero');
    expect(artFor('Crate', [], 'model')?.id).toBe('crate');
    expect(artFor('Ground')).toBeNull();
    expect(artFor('Left wall')).toBeNull();
  });

  it('picks backgrounds that suit the game', () => {
    expect(backgroundFor('Hook Drop: a fishing game under the sea')).toBe('bg-underwater');
    expect(backgroundFor('Star Raid space shooter')).toBe('bg-space');
    expect(backgroundFor('Cosy farm')).toBe('bg-forest');
    expect(backgroundFor('Quiz Time')).toBeNull();
  });

  it('every id in the capability sheet art guide exists', () => {
    const sheet = buildCapabilitySheet();
    const guide = sheet.slice(sheet.indexOf('## Art by use'), sheet.indexOf('## Assets'));
    expect(guide.length).toBeGreaterThan(200);
    const ids = guide.match(/\b(?:items|tiles|interface|space|bg|art)-[a-z0-9-]+\b/g) ?? [];
    expect(ids.length).toBeGreaterThan(30);
    for (const id of ids) expect(assetKind(id), id).not.toBeNull();
    for (const id of ['hero', 'slime', 'bat', 'bee', 'coin', 'gem', 'explosion', 'hero-rigged', 'crate', 'chest', 'barrel', 'boulder', 'tree', 'mushroom', 'cactus', 'crystals', 'signpost', 'trophy']) expect(assetKind(id), id).not.toBeNull();
  });

  it('turns a named 2D shape into art and adds a background', () => {
    const plan = offlinePlan(offlineChoice('make me fishing game', []));
    const play = plan.scenes.find((s) => s.role === 'play')!;
    play.objects.push({ ...play.objects[0], name: 'Coin', kind: 'primitive', asset: '', tags: [], behaviours: [], parent: null } as never);
    const { project } = buildProjectFromPlan(plan);
    const scene = project.scenes.find((s) => s.name === play.name)!;
    const coin = scene.objects.find((o) => o.name === 'Coin' || o.name.startsWith('Coin'))!;
    expect(coin.kind).toBe('sprite');
    expect(coin.sprite?.clips?.length).toBeGreaterThan(0);
    const bg = scene.objects.find((o) => o.name === 'Background');
    expect(bg?.sprite?.asset).toBeTruthy();
    expect(project.assets.some((a) => String(a.meta.url).includes('bg-underwater'))).toBe(true);
  });

  it('offline templates now carry library art', () => {
    for (const g of OFFLINE_GENRES) {
      const { project } = buildProjectFromPlan(offlinePlan(offlineChoice(`make me a ${g} game`, [])));
      expect(project.assets.length, g).toBeGreaterThan(0);
    }
  });
});

describe('sea pack art', () => {
  it('fish and friends find the Blender sea pack', () => {
    expect(artFor('Fish')).toEqual({ kind: 'anim', id: 'sea-fish-orange' });
    expect(artFor('Golden fish')).toEqual({ kind: 'anim', id: 'sea-fish-gold' });
    expect(artFor('FishGold')?.id).toBe('sea-fish-orange');
    expect(artFor('Jellyfish')?.id).toBe('sea-jellyfish');
    expect(artFor('Boat')?.id).toBe('sea-boat');
    expect(artFor('Shark', [], 'model')?.id).toBe('sea-shark-3d');
    for (const id of ['sea-fish-orange', 'sea-shark', 'sea-crab', 'sea-boat', 'sea-hook', 'sea-shark-3d']) expect(assetKind(id), id).not.toBeNull();
  });
});

describe('shape parts', () => {
  it('a fish built from shapes becomes one fish picture; its tail and eye go', () => {
    const plan = offlinePlan(offlineChoice('make me fishing game', []));
    const play = plan.scenes.find((s) => s.role === 'play')!;
    const base = { ...play.objects[0], kind: 'primitive' as const, asset: '', tags: [], behaviours: [], parent: null };
    play.objects.push({ ...base, name: 'FishSmall' } as never, { ...base, name: 'FishSmallTail' } as never, { ...base, name: 'FishSmallEye' } as never);
    const { project } = buildProjectFromPlan(plan);
    const scene = project.scenes.find((s) => s.name === play.name)!;
    expect(scene.objects.find((o) => o.name === 'FishSmall')?.kind).toBe('sprite');
    expect(scene.objects.some((o) => o.name === 'FishSmallTail' || o.name === 'FishSmallEye')).toBe(false);
    expect(artFor('Fish tail')).toBeNull();
  });
});

describe('vehicles, food, farm and sports art', () => {
  it('maps everyday names to the Blender packs and keeps shapes', () => {
    expect(artFor('Player car')?.id).toBe('veh-car-red');
    expect(artFor('Police')?.id).toBe('veh-police');
    expect(artFor('Pizza')?.id).toBe('food-pizza');
    expect(artFor('Cow')?.id).toBe('farm-cow');
    expect(artFor('Puppy')?.id).toBe('pet-dog');
    expect(artFor('Seed')?.id).toBe('farm-crop-sprout');
    expect(artFor('Soccer ball')?.id).toBe('sport-football');
    expect(artFor('Ball')?.id).toBe('sport-beach-ball');
    expect(artFor('Net')).toBeNull();
    expect(artFor('Gate')).toBeNull();
    expect(artFor('Basket')).toBeNull();
    expect(artFor('Car wheel')).toBeNull();
    expect(artFor('Tractor', [], 'model')?.id).toBe('farm-tractor-3d');
    for (const id of ['veh-bus', 'food-cake', 'farm-barn', 'sport-goal', 'pet-frog-3d']) expect(assetKind(id), id).not.toBeNull();
  });
});
