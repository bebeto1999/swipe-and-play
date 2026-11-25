import { describe, expect, it } from 'vitest';
import { KEY_DISTANCE_MIN, MIXED_VIEW, SHEET_GRID, SHEET_GRID_WORDS, SHEET_NEGATIVE, SHEET_REFERENCE_WORDS, SHEET_STYLE, keyColourFor, sheetPrompt, sheetPromptText } from './prompt';

// The prompt rules for step 8's sheets (v2.0 step 6): the fixed style string, the negative terms, the key colour.
const MEADOW = ['#141413', '#c8f03a', '#96ba28', '#fffdf8', '#8ed3f5', '#f3efe6'];

describe('sheetPrompt', () => {
  it('carries the style string word for word, the palette, the key colour and every cell in order', () => {
    const { prompt, negative, key } = sheetPrompt({ theme: 'a sunny meadow', palette: MEADOW, subjects: ['a frog, idle', 'the frog, jumping'], kind: 'hero' });
    expect(prompt.startsWith(SHEET_STYLE)).toBe(true);
    for (const colour of MEADOW) expect(prompt).toContain(colour);
    expect(key).toBe('#ff00ff');
    expect(prompt).toContain('Solid flat #ff00ff background');
    expect(prompt).toContain('1. a frog, idle; 2. the frog, jumping');
    expect(prompt).toContain('one hero of 256 by 256 pixels');
    expect(negative.split(', ')).toEqual([...SHEET_NEGATIVE]);
  });

  it('names every kind of baked light the checker refuses among the negative terms', () => {
    for (const term of ['gradient', 'soft shading', 'specular highlight', 'rim light', 'glow', 'drop shadow', 'cast shadow', 'contact shadow', 'ambient occlusion', 'texture']) expect(SHEET_NEGATIVE).toContain(term);
    expect(SHEET_STYLE).toContain('no light direction');
    expect(SHEET_STYLE).toContain('4 by 4 grid');
    expect(SHEET_GRID).toBe(4);
  });

  it('picks a key colour far from the palette, and refuses a palette that leaves none', () => {
    expect(keyColourFor(['#ff10f0', '#141413', '#ffffff', '#808080'])).toBe('#00ff00');
    expect(keyColourFor(['#ff10f0', '#10f010', '#ffffff', '#808080'])).toBe('#00ffff');
    expect(keyColourFor(['#ff10f0', '#10f010', '#10f0f0', '#808080'])).toBeNull();
    expect(() => sheetPrompt({ theme: 't', palette: ['#ff10f0', '#10f010', '#10f0f0', '#808080'], subjects: ['x'], kind: 'prop' })).toThrow(/too near the palette/);
    expect(KEY_DISTANCE_MIN).toBeGreaterThanOrEqual(64);
  });

  it('writes a mixed anchor sheet (v2.0 step 8) and one text for a model without a negative field', () => {
    const { prompt } = sheetPrompt({ theme: 'a reef', palette: MEADOW, subjects: ['a fish, idle', 'a sand block'], kind: 'mixed' });
    expect(prompt).toContain(MIXED_VIEW);
    expect(prompt).toContain(SHEET_GRID_WORDS);
    expect(prompt).toContain('cut out on its own as one sprite');
    const { text, key } = sheetPromptText({ theme: 'a reef', palette: MEADOW, subjects: ['a fish'], kind: 'mixed' });
    expect(key).toBe('#ff00ff');
    expect(text.startsWith(SHEET_STYLE)).toBe(true);
    expect(text.endsWith(`Do not draw: ${SHEET_NEGATIVE.join(', ')}.`)).toBe(true);
    expect(text).not.toContain(SHEET_REFERENCE_WORDS);
    expect(sheetPrompt({ theme: 'a reef', palette: MEADOW, subjects: ['a heart'], kind: 'mixed', reference: true }).prompt).toContain(SHEET_REFERENCE_WORDS);
  });

  it('holds a sheet to sixteen cells and sets the view by kind', () => {
    expect(() => sheetPrompt({ theme: 't', palette: MEADOW, subjects: Array.from({ length: 17 }, (_, i) => `thing ${i}`), kind: 'prop' })).toThrow(/1 to 16/);
    expect(sheetPrompt({ theme: 't', palette: MEADOW, subjects: ['a heart'], kind: 'ui' }).prompt).toContain('front view');
    expect(sheetPrompt({ theme: 't', palette: MEADOW, subjects: ['grass block'], kind: 'tile' }).prompt).toContain('join edge to edge');
  });
});
