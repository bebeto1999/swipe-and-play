/**
 * A count as the app writes it under an icon or on a page, Instagram's way (the owner's request of 2026-12-09): up to 999
 * the whole number; from 1,000 one decimal and a letter, cut down (never rounded up, so 999,999 is "999.9K", never "1000K"),
 * the decimal dropped when it is 0: 1,234 is "1.2K", 12,500 "12.5K", 1,000 "1K", 1,200,000 "1.2M", 2,000,000,000 "2B".
 * A screen reader still hears the whole number (the button's name says it in full); this is the drawn figure only.
 */

import { language } from './i18n';
const STEPS: ReadonlyArray<{ at: number; letter: string }> = [
  { at: 1_000_000_000, letter: 'B' },
  { at: 1_000_000, letter: 'M' },
  { at: 1_000, letter: 'K' },
];
/** French writes them after a space, with a comma: 1,2 k, 3 M, 2 Md. */
const FRENCH: Readonly<Record<string, string>> = { B: 'Md', M: 'M', K: 'k' };

export function formatCount(n: number): string {
  if (!Number.isFinite(n)) return '0';
  const whole = Math.max(0, Math.floor(n));
  for (const { at, letter } of STEPS) {
    if (whole < at) continue;
    const tenths = Math.floor(whole / (at / 10));
    const figure = tenths % 10 === 0 ? String(tenths / 10) : (tenths / 10).toFixed(1);
    return language() === 'fr' ? `${figure.replace('.', ',')}\u00a0${FRENCH[letter]}` : `${figure}${letter}`;
  }
  return String(whole);
}
