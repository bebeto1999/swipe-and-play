import { INPUT_KINDS as SHARED_INPUT_KINDS } from '@sap/shared';
import { describe, expect, it } from 'vitest';
import { CAPS, CARD_KINDS, CARD_KIND_HINTS, CONTROL_FITS, CONTROL_VERBS, DIALS, DIAL_DEFAULTS, DIAL_WORDS, DRAWING_MAX_PX, EFFECT_KINDS, GAME_MAX_BYTES, INPUT_KINDS, PACK_MAX_BYTES, TRAYS, artKind, capMessage, isArtRef } from './vocabulary';

describe('the vocabulary', () => {
  it('has the seven card kinds and the six trays, each with its words', () => {
    expect(CARD_KINDS).toEqual(['run', 'arena', 'aim', 'beat', 'ask', 'tell', 'dress']);
    for (const kind of CARD_KINDS) expect(CARD_KIND_HINTS[kind].length).toBeGreaterThan(8);
    expect(TRAYS).toEqual(['look', 'body', 'moves', 'control', 'touch', 'counts']);
  });

  it('takes the input rule from @sap/shared and gives every gesture at least one verb, every verb a gesture', () => {
    expect(INPUT_KINDS).toBe(SHARED_INPUT_KINDS);
    for (const on of INPUT_KINDS) expect(CONTROL_FITS[on].length).toBeGreaterThan(0);
    for (const verb of CONTROL_VERBS) expect(INPUT_KINDS.some((on) => CONTROL_FITS[on].includes(verb)), verb).toBe(true);
    expect(Object.keys(CONTROL_FITS)).not.toContain('vswipe');
  });

  it('every dial has words and a default among them', () => {
    for (const dial of DIALS) expect(DIAL_WORDS[dial]).toContain(DIAL_DEFAULTS[dial]);
    expect(EFFECT_KINDS).toContain('solid');
  });

  it('the caps are the boxes’ numbers; the Studio tier lifts cards and things only', () => {
    expect(CAPS.free).toMatchObject({ cards: 8, things: 60, onScreen: 60, moments: 12, lights: 8, drawingPx: 64 });
    expect(CAPS.studio).toMatchObject({ cards: 50, things: 200, onScreen: 60, moments: 12, lights: 8, uploads: true, softShadows: true });
    expect(PACK_MAX_BYTES).toBe(1.5 * 1024 * 1024);
    expect(GAME_MAX_BYTES).toBe(6 * 1024 * 1024);
    expect(DRAWING_MAX_PX).toBe(64);
  });

  it('a cap’s breach reads in plain words, with the Studio lift when there is one', () => {
    expect(capMessage('cards in a game', 8, 9, 50)).toBe('at most 8 cards in a game, this one has 9 (the Studio tier allows 50)');
    expect(capMessage('lights lit at once on a card', 8, 11, 8)).toBe('at most 8 lights lit at once on a card, this one has 11');
  });

  it('knows the four shapes of an art ref and refuses the rest', () => {
    expect(artKind('pack:hero')).toBe('pack');
    expect(artKind('pack:Hero!')).toBeNull();
    expect(artKind('photos/0f3c2b1a-5d6e-4f70-8a9b-0c1d2e3f4a5b/ab.png')).toBe('screened');
    expect(artKind('photo:abc')).toBe('local');
    expect(artKind('library/frog.svg')).toBe('url');
    expect(artKind('/catalog/assets/runner/hero.svg')).toBe('url');
    expect(artKind('https://evil.example/x.png')).toBeNull();
    expect(artKind('//evil.example/x.png')).toBeNull();
    expect(artKind('data:image/png;base64,AAAA')).toBeNull();
    expect(artKind('javascript:alert(1)')).toBeNull();
    expect(artKind('a b.png')).toBeNull();
    expect(artKind('')).toBeNull();
    expect(isArtRef(42)).toBe(false);
  });
});
