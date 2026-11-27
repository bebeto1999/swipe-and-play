import { describe, expect, it } from 'vitest';
import type { PackManifestData } from '@sap/deck';
import type { DeckPosterPlan } from '@sap/deck/poster';
import { posterSvg, svgNumber, svgSize, type DeckPosterSources } from './deckPoster';

/**
 * The deck media step: a catalog deck's poster as an SVG, drawn from Studio's poster plan the way its canvas draws it (each
 * pack picture its atlas frame through a nested viewBox, the atlas embedded once), the same bytes every time.
 */
const pack: PackManifestData = {
  v: 1,
  pack: 'reef',
  name: 'Reef',
  palette: ['#000000'],
  atlases: [
    { file: 'things-256.webp', w: 1024, h: 512, bytes: 4 },
    { file: 'layers-512.webp', w: 1024, h: 2048, bytes: 4 },
  ],
  slots: [
    { id: 'hero', frames: [{ pose: 'idle', atlas: 'things-256.webp', x: 256, y: 0 }] },
    { id: 'layer-far', frames: [{ pose: 'idle', atlas: 'layers-512.webp', x: 0, y: 0 }] },
  ],
} as unknown as PackManifestData;

const sources = (files: Record<string, string>, packs: Record<string, PackManifestData> = { reef: pack }): DeckPosterSources => ({
  pack: (id) => packs[id] ?? null,
  file: (path) => (files[path] === undefined ? null : Buffer.from(files[path] as string)),
});
const disk = sources({ '/packs/reef/things-256.webp': 'THINGS', '/packs/reef/layers-512.webp': 'LAYERS', '/library/runner/hero/neon.svg': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 32"></svg>' });

const plan = (over: Partial<DeckPosterPlan> = {}): DeckPosterPlan => ({
  width: 360,
  height: 640,
  top: '#8ED3F5',
  bottom: '#DDF3FF',
  pack: 'reef',
  sprites: [
    { slot: 'layer-far', x: 0, y: 0, w: 360, h: 640, fit: 'layer' },
    { slot: 'hero', x: 100, y: 200, w: 64, h: 64, fit: 'contain' },
    { slot: 'hero', x: 10, y: 20, w: 32, h: 32, fit: 'contain' },
  ],
  ...over,
});

describe('a catalog deck’s poster SVG (the deck media step)', () => {
  it('paints the sky, then each sprite as its atlas frame, each atlas embedded once', () => {
    const svg = posterSvg(plan(), disk) ?? '';
    expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" width="360" height="640" viewBox="0 0 360 640">')).toBe(true);
    expect(svg).toContain('<stop offset="0" stop-color="#8ED3F5"/><stop offset="1" stop-color="#DDF3FF"/>');
    expect(svg).toContain(`<image id="p0" width="1024" height="2048" href="data:image/webp;base64,${Buffer.from('LAYERS').toString('base64')}"/>`);
    expect(svg.match(/data:image\/webp;base64,/g)).toHaveLength(2);
    // The far layer: its 512 by 1024 frame across the poster's width, its foot on the poster's foot (drawImage's arguments).
    expect(svg).toContain('<svg x="0" y="-80" width="360" height="720" viewBox="0 0 512 1024" preserveAspectRatio="none"><use href="#p0"/></svg>');
    expect(svg).toContain('<svg x="100" y="200" width="64" height="64" viewBox="256 0 256 256" preserveAspectRatio="none"><use href="#p1"/></svg>');
    expect(svg).toContain('<svg x="10" y="20" width="32" height="32" viewBox="256 0 256 256" preserveAspectRatio="none"><use href="#p1"/></svg>');
    expect(posterSvg(plan(), disk)).toBe(svg);
  });

  it('tiles a ground strip across at its height, and draws a library picture whole, contained in its box', () => {
    const svg = posterSvg(plan({ sprites: [{ slot: 'hero', x: 0, y: 600, w: 720, h: 40, fit: 'tile' }, { url: '/library/runner/hero/neon.svg', x: 0, y: 0, w: 40, h: 40, fit: 'contain' }] }), disk) ?? '';
    expect(svg.match(/viewBox="256 0 256 256"/g)).toHaveLength(9); // 40 px tiles from 0 to the poster's 360
    expect(svg).toContain('<svg x="320" y="600" width="40" height="40" viewBox="256 0 256 256"');
    expect(svg).toContain('href="data:image/svg+xml;base64,');
    expect(svg).toContain('<svg x="0" y="10" width="40" height="20" viewBox="0 0 64 32" preserveAspectRatio="none">');
  });

  it('refuses a plan whose pack is missing, and skips a slot or a file it cannot find', () => {
    expect(posterSvg(plan(), sources({}, {}))).toBeNull();
    const svg = posterSvg(plan({ sprites: [{ slot: 'nope', x: 0, y: 0, w: 10, h: 10, fit: 'contain' }] }), disk) ?? '';
    expect(svg).not.toContain('<use');
    expect(posterSvg(plan({ pack: null, sprites: [] }), sources({}, {}))).toContain('<rect width="360" height="640" fill="url(#sky)"/>');
  });

  it('writes numbers the same way every time', () => {
    expect([svgNumber(1 / 3), svgNumber(-0.001), svgNumber(12), svgNumber(2.005)]).toEqual(['0.33', '0', '12', '2.01']);
    expect(svgSize('<svg width="48" height="24" viewBox="0 0 10 10">')).toEqual({ w: 48, h: 24 });
    expect(svgSize('<svg viewBox="0 0 64 32">')).toEqual({ w: 64, h: 32 });
    expect(svgSize('<svg>')).toBeNull();
  });
});
