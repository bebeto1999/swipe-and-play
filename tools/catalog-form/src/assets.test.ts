import { MANIFESTS } from '@sap/templates';
import { describe, expect, it } from 'vitest';
import { POSTER_SIZE, posterFor, svgFor, wav, wavFor, type Palette } from './assets';

const palette: Palette = { bg: '#101418', bg2: '#202830', primary: '#ff4fa3', secondary: '#43e0ff', accent: '#b6f542', ink: '#101418' };

describe('stand-in assets', () => {
  it('draws an SVG for every image slot of every manifest and a WAV for every sound slot', () => {
    for (const manifest of MANIFESTS) {
      for (const slot of manifest.assetSlots) {
        if (slot.kind === 'image') {
          const out = svgFor(manifest.id, slot.id, slot.size ?? { w: 64, h: 64 }, palette, 7);
          expect(out, `${manifest.id}/${slot.id}`).toMatch(/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg" viewBox="0 0 \d+ \d+"/);
          expect(out?.trimEnd().endsWith('</svg>')).toBe(true);
          expect(out).toContain(palette.primary.length > 0 ? '#' : '');
        } else {
          const out = wavFor(slot.id, 7);
          expect(out, `${manifest.id}/${slot.id}`).not.toBeNull();
          expect(Buffer.from(out!.subarray(0, 4)).toString('ascii')).toBe('RIFF');
          expect(Buffer.from(out!.subarray(8, 12)).toString('ascii')).toBe('WAVE');
        }
      }
    }
  });

  it('knows nothing about other slots', () => {
    expect(svgFor('tap-timing', 'sidekick', { w: 32, h: 32 }, palette, 1)).toBeNull();
    expect(wavFor('fanfare', 1)).toBeNull();
  });

  it('is deterministic: the same inputs give the same bytes, another seed another picture', () => {
    const a = svgFor('tap-timing', 'backdrop', { w: 720, h: 1280 }, palette, 42);
    const b = svgFor('tap-timing', 'backdrop', { w: 720, h: 1280 }, palette, 42);
    const c = svgFor('tap-timing', 'backdrop', { w: 720, h: 1280 }, palette, 43);
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(Buffer.from(wavFor('crash', 5)!).equals(Buffer.from(wavFor('crash', 5)!))).toBe(true);
  });

  it('draws a phone-shaped poster for every template from the palette, deterministically (step 12)', () => {
    expect(POSTER_SIZE.h / POSTER_SIZE.w).toBeCloseTo(16 / 9, 1);
    for (const manifest of MANIFESTS) {
      const out = posterFor(manifest.id, palette, 11);
      expect(out, manifest.id).toMatch(new RegExp(`^<svg xmlns="http://www\\.w3\\.org/2000/svg" viewBox="0 0 ${POSTER_SIZE.w} ${POSTER_SIZE.h}"`));
      expect(out?.trimEnd().endsWith('</svg>')).toBe(true);
      expect(out).toContain(palette.primary);
      expect(out).toContain(palette.bg);
      expect(out).not.toContain('<text');
      expect(posterFor(manifest.id, palette, 11)).toBe(out);
      expect(posterFor(manifest.id, palette, 12)).not.toBe(out);
    }
    expect(posterFor('sudoku', palette, 1)).toBeNull();
    expect(posterFor('runner', palette, 1, { w: 90, h: 160 })).toContain('viewBox="0 0 90 160"');
  });

  it('writes a well-formed 8-bit mono WAV header', () => {
    const bytes = wav(0.1, (t) => Math.sin(t * 1000));
    const view = new DataView(bytes.buffer);
    expect(bytes.length).toBe(44 + 1600);
    expect(view.getUint32(4, true)).toBe(36 + 1600);
    expect(view.getUint16(20, true)).toBe(1);
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(16000);
    expect(view.getUint16(34, true)).toBe(8);
    expect(view.getUint32(40, true)).toBe(1600);
    expect(Math.max(...bytes.subarray(44))).toBeLessThanOrEqual(255);
  });
});
