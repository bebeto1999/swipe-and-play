import { LIBRARY_BUDGET_BYTES, MANIFESTS } from '@sap/templates';
import { describe, expect, it } from 'vitest';
import { hasImage, imageFor, slotSize } from './images/index';
import { IMAGE_LOOK_IDS, IMAGE_LOOKS, SOUND_LOOK_IDS, libraryLooks } from './looks';
import { nest, svgBody } from './svg';

const imageSlots = MANIFESTS.flatMap((m) => m.assetSlots.filter((s) => s.kind === 'image').map((s) => ({ template: m.id, slot: s.id, size: s.size })));

describe('the library pictures (step 19)', () => {
  it('draws every image slot of every template in every look, in the slot box, from shapes only', () => {
    expect(imageSlots.length).toBeGreaterThanOrEqual(10);
    for (const { template, slot, size } of imageSlots) {
      for (const look of IMAGE_LOOK_IDS) {
        const name = `${template}/${slot}/${look}`;
        const svg = imageFor(template, slot, look);
        expect(svg, name).not.toBeNull();
        expect(hasImage(template, slot, look)).toBe(true);
        expect(svg, name).toMatch(new RegExp(`^<svg xmlns="http://www\\.w3\\.org/2000/svg" viewBox="0 0 ${size!.w} ${size!.h}" width="${size!.w}" height="${size!.h}">`));
        expect(svg!.trimEnd().endsWith('</svg>'), name).toBe(true);
        // Legally clean and self-contained: no text (so no font), no images, no links, no scripts.
        expect(svg, name).not.toMatch(/<text|<image|<use|<script|<style|<foreignObject|href=|font-|@import|https?:\/\/(?!www\.w3\.org\/2000\/svg)/);
        // Every gradient id carries the entry's name, so pictures nested together never clash.
        for (const [, id] of svg!.matchAll(/ id="([^"]+)"/g)) expect(id!.startsWith(`${template}-${slot}-${look}-`), `${name} id ${id}`).toBe(true);
        expect(Buffer.byteLength(svg!), name).toBeLessThanOrEqual(LIBRARY_BUDGET_BYTES.image);
        expect(svg, `${name} uses its look's colours`).toContain(Object.values(IMAGE_LOOKS[look].palette).find((c) => svg!.includes(c)) ?? '#none');
      }
    }
  });

  it('is deterministic: the same picture twice, byte for byte; each look is its own picture', () => {
    for (const { template, slot } of imageSlots) {
      const drawn = IMAGE_LOOK_IDS.map((look) => imageFor(template, slot, look));
      expect(IMAGE_LOOK_IDS.map((look) => imageFor(template, slot, look))).toEqual(drawn);
      expect(new Set(drawn).size, `${template}/${slot}: eight different pictures`).toBe(IMAGE_LOOK_IDS.length);
    }
  });

  it('draws nothing it does not know: other slots, sound slots, sound looks, other templates', () => {
    expect(imageFor('tap-timing', 'sidekick', 'neon')).toBeNull();
    expect(imageFor('tap-timing', 'hit', 'neon')).toBeNull();
    expect(imageFor('tap-timing', 'hero', SOUND_LOOK_IDS[0])).toBeNull();
    expect(imageFor('sudoku', 'hero', 'neon')).toBeNull();
    expect(hasImage('runner', 'jump', 'neon')).toBe(false);
    expect(slotSize('runner', 'ground')).toEqual({ w: 720, h: 160 });
    expect(slotSize('runner', 'jump')).toBeNull();
  });

  it('nests a picture in another (the posters do) keeping its own coordinates', () => {
    const svg = imageFor('flick', 'puck', 'ice')!;
    const body = svgBody(svg);
    expect(body.startsWith('<')).toBe(true);
    expect(body).not.toContain('<svg');
    expect(nest(body, { w: 128, h: 128 }, 10, 20, 64, 64)).toMatch(/^<svg x="10" y="20" width="64" height="64" viewBox="0 0 128 128" preserveAspectRatio="xMidYMid meet">/);
  });

  it('lists every look once with its kind, label and tags', () => {
    const looks = libraryLooks();
    expect(looks.map((l) => l.id)).toEqual([...IMAGE_LOOK_IDS, ...SOUND_LOOK_IDS]);
    expect(new Set(looks.map((l) => l.id)).size).toBe(looks.length);
    for (const look of looks) expect(look.tags.length, look.id).toBeGreaterThan(0);
  });
});
