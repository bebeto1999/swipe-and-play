import { describe, expect, it } from 'vitest';
import { VARIANT_MAX_LENGTH, isVariantWord, variantKey } from './variants';

describe('variant keys (v1.2 step 3)', () => {
  it('is the order key alone without a variant, key:variant with one', () => {
    expect(variantKey('runner')).toBe('runner');
    expect(variantKey('runner', '')).toBe('runner');
    expect(variantKey('runner', null)).toBe('runner');
    expect(variantKey('runner', 'duck+shield')).toBe('runner:duck+shield');
    expect(variantKey('html5', 'x')).toBe('html5:x');
  });

  it('knows a variant word: lower-case ids joined by +, or empty', () => {
    for (const ok of ['', 'duck', 'double-jump+shield', 'two+holds', 'no-holds']) expect(isVariantWord(ok), ok).toBe(true);
    for (const bad of ['Duck', 'duck+', '+duck', 'duck shield', 3, null, 'a'.repeat(VARIANT_MAX_LENGTH + 1)]) expect(isVariantWord(bad), String(bad)).toBe(false);
  });
});
