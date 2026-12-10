import { describe, expect, it } from 'vitest';
import { formatCount } from './counts';

describe('formatCount: counts written Instagram’s way (2026-12-09)', () => {
  it('writes up to 999 as the whole number', () => {
    expect(formatCount(0)).toBe('0');
    expect(formatCount(1)).toBe('1');
    expect(formatCount(20)).toBe('20');
    expect(formatCount(999)).toBe('999');
  });

  it('from 1,000: one decimal and K, M or B, the decimal dropped when it is 0', () => {
    expect(formatCount(1_000)).toBe('1K');
    expect(formatCount(1_234)).toBe('1.2K');
    expect(formatCount(1_240)).toBe('1.2K');
    expect(formatCount(12_500)).toBe('12.5K');
    expect(formatCount(100_000)).toBe('100K');
    expect(formatCount(1_000_000)).toBe('1M');
    expect(formatCount(1_200_000)).toBe('1.2M');
    expect(formatCount(3_456_789)).toBe('3.4M');
    expect(formatCount(2_000_000_000)).toBe('2B');
  });

  it('cuts down, never rounds up into the next letter', () => {
    expect(formatCount(1_299)).toBe('1.2K');
    expect(formatCount(1_999)).toBe('1.9K');
    expect(formatCount(999_999)).toBe('999.9K');
    expect(formatCount(999_999_999)).toBe('999.9M');
  });

  it('never writes a fraction, a negative or a non-number', () => {
    expect(formatCount(12.7)).toBe('12');
    expect(formatCount(-5)).toBe('0');
    expect(formatCount(Number.NaN)).toBe('0');
    expect(formatCount(Number.POSITIVE_INFINITY)).toBe('0');
  });
});
