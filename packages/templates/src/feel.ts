/**
 * v1.2 step 5 (`credit0`): FEEL LABELS. A number a creator feels rather than reads (run speed, gravity, beats
 * per minute, seconds per question) may carry, in its manifest entry, two to four words, each naming one value
 * inside the param's range: Chill, Normal, Hectic. The editor's preview side shows them as chips (a tap sets
 * the value, the preview reacts at once); a value set on the form's slider that matches none reads
 * {@link FEEL_CUSTOM}. The words map to the param's existing value, so a game, its checks, `templateShape` and
 * the server are unchanged; a param without feel words stays on the form alone.
 *
 * The manifest's refine checks them with {@link feelLabelIssues}: each value inside `min..max` and on the
 * step grid, strictly ascending (so no value twice), no word twice (case aside), never the word "Custom".
 */

/** What a value that matches no feel word reads. Reserved: no manifest may use it as a word. */
export const FEEL_CUSTOM = 'Custom';

export interface FeelLabel {
  label: string;
  value: number;
}

/** The part of a number param the feel words are checked against (structural: no import of the manifest's types). */
export interface FeelParam {
  id?: string;
  label?: string;
  type?: string;
  min: number;
  max: number;
  step: number;
  default?: number;
  feel?: readonly FeelLabel[];
}

const near = (a: number, b: number) => Math.abs(a - b) < 1e-9;
const onGrid = (value: number, min: number, step: number) => {
  const k = (value - min) / step;
  return Math.abs(k - Math.round(k)) < 1e-6;
};

/** What is wrong with a param's feel words (`at`: the path under `feel`); empty when they are sound. */
export function feelLabelIssues(param: FeelParam): Array<{ at: Array<string | number>; message: string }> {
  const issues: Array<{ at: Array<string | number>; message: string }> = [];
  const words = new Set<string>();
  (param.feel ?? []).forEach((entry, i) => {
    if (entry.value < param.min || entry.value > param.max) issues.push({ at: [i, 'value'], message: `a feel value must be between ${param.min} and ${param.max}` });
    else if (!onGrid(entry.value, param.min, param.step)) issues.push({ at: [i, 'value'], message: `a feel value must sit on the ${param.step} step grid` });
    const previous = param.feel?.[i - 1];
    if (previous && !(entry.value > previous.value)) issues.push({ at: [i, 'value'], message: 'feel values go in ascending order, each once' });
    const word = entry.label.trim().toLowerCase();
    if (word === FEEL_CUSTOM.toLowerCase()) issues.push({ at: [i, 'label'], message: `"${FEEL_CUSTOM}" is what a value without a word reads` });
    else if (words.has(word)) issues.push({ at: [i, 'label'], message: `the feel word "${entry.label}" is there twice` });
    words.add(word);
  });
  return issues;
}

/** A param's feel words, or null when it has none (a choice, a switch, or a number the creator reads). */
export function feelOf(param: { type: string; feel?: readonly FeelLabel[] }): readonly FeelLabel[] | null {
  return param.type === 'number' && param.feel && param.feel.length >= 2 ? param.feel : null;
}

/** The word for `value` (the entry whose value it is), else {@link FEEL_CUSTOM}; null for a param without words. */
export function feelLabel(param: { type: string; feel?: readonly FeelLabel[] }, value: unknown): string | null {
  const feel = feelOf(param);
  if (!feel) return null;
  if (typeof value !== 'number') return FEEL_CUSTOM;
  return feel.find((entry) => near(entry.value, value))?.label ?? FEEL_CUSTOM;
}

/** The value a word stands for, or null when the param has no such word. */
export function feelValue(param: { type: string; feel?: readonly FeelLabel[] }, label: string): number | null {
  return feelOf(param)?.find((entry) => entry.label === label)?.value ?? null;
}

/** The number params of a manifest that carry feel words, in the manifest's order (the preview side's chip rows). */
export function feelParams<P extends { type: string; feel?: readonly FeelLabel[] }>(manifest: { params: readonly P[] }): P[] {
  return manifest.params.filter((param) => feelOf(param) !== null);
}
