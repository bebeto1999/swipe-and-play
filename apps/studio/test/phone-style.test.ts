/**
 * The maker's shared style on a phone. Two buttons or fields beside each other (.mm-grid-2): columns that grow with their text pushed the second one off
 * a phone's edge ("+ Rules from a senten" on the Logic tab at 390 px, 2026-12-28).
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';

const css = readFileSync(fileURLToPath(new URL('../src/studio/theme.css', import.meta.url)), 'utf8');
const rule = (selector: string) => new RegExp(`^${selector.replace(/[.>]/g, '\\$&')} \\{([^}]*)\\}`, 'm').exec(css)?.[1] ?? '';

it('never squeezes a row of chips flat when the page is longer than the screen', () => {
  // A row that scrolls sideways has no least height of its own: the rule editor's groups were 2 px high (2026-12-28).
  expect(rule('.mm-body > .mm-chips')).toContain('flex: none');
});

it('keeps two columns inside the screen: they share its width, and a long button takes a second line', () => {
  expect(rule('.mm-grid-2')).toContain('grid-template-columns: minmax(0, 1fr) minmax(0, 1fr)');
  expect(rule('.mm-grid-2 > .mm-btn')).toContain('white-space: normal');
});

it('lets a tap through a message at the bottom: it has nothing to press, and stood over the big button of the Music tab (2026-12-29)', () => {
  expect(rule('.mm-toast')).toContain('pointer-events: none');
});
