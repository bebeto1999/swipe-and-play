/**
 * A game's description in the Swipe & Play feed (2026-12-09): one or two lines under the title, like an Instagram
 * caption. A COPY of Swipe & Play's one rule (`@sap/shared` `descriptions.ts`: the engine has no `@sap/shared`), held equal
 * to it by `tools/review/src/studio-copies.test.ts` (the constants, the patterns and the answers over a table of texts).
 * Change both or neither.
 *
 * At most DESCRIPTION_MAX characters (code points, as Postgres counts them) on at most DESCRIPTION_LINES_MAX lines, tidy,
 * and no link, email address, phone number or @name: a teen may write it and everyone reads it. The words themselves (rude words,
 * other games' names) are the review's.
 */

export const DESCRIPTION_MAX = 120;
export const DESCRIPTION_LINES_MAX = 2;

export type DescriptionProblem = 'long' | 'lines' | 'hidden' | 'link' | 'email' | 'phone' | 'handle';

/** Links, emails, phone numbers and @names, read on lower-case text (the review's comment filter reads the same ones). */
export const LINK_PATTERNS: readonly RegExp[] = [
  /\bhttps?\s*:\s*\/\//,
  /\bwww\s*\./,
  /\b[a-z0-9][a-z0-9-]{0,62}\s*(?:\.|\(dot\)|\[dot\]|\sdot\s)\s*(?:com|net|org|io|gg|ly|tv|app|xyz|info|biz|ru|tk|cc|site|online|link)\b/,
  /\bdot\s+com\b/,
];
export const EMAIL_PATTERN = /[a-z0-9._%+-]+\s*(?:@|\(at\)|\[at\])\s*[a-z0-9-]+\s*(?:\.|\(dot\)|\[dot\]|\sdot\s)\s*[a-z]{2,}/;
export const PHONE_PATTERN = /(?:\+?\d[\s().-]*){8,}/;
/** An @name (there are no mentions in the feed). */
export const AT_NAME_PATTERN = /(?:^|[^a-z0-9_])@\s?[a-z0-9_.]{2,}/;

/** Characters, as Postgres' `char_length` counts them (an emoji is one). */
export const descriptionLength = (text: string): number => [...text].length;

const HIDDEN = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/;

/** Line ends as `\n`, every run of spaces inside a line one space, each line trimmed, blank lines dropped. Never cuts. */
export function tidyDescription(raw: string): string {
  return String(raw ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[^\S\n]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

/** What is wrong with a (tidy) description; none for ''. */
export function descriptionProblems(text: string): DescriptionProblem[] {
  if (!text) return [];
  const out: DescriptionProblem[] = [];
  if (descriptionLength(text) > DESCRIPTION_MAX) out.push('long');
  if (text.split('\n').length > DESCRIPTION_LINES_MAX) out.push('lines');
  if (HIDDEN.test(text)) out.push('hidden');
  const lower = text.toLowerCase();
  if (LINK_PATTERNS.some((pattern) => pattern.test(lower))) out.push('link');
  if (EMAIL_PATTERN.test(lower)) out.push('email');
  if (PHONE_PATTERN.test(lower)) out.push('phone');
  if (AT_NAME_PATTERN.test(lower)) out.push('handle');
  return out;
}

/** What the creator reads for each problem (the long one with the count). */
export function descriptionProblemText(problem: DescriptionProblem, text: string): string {
  switch (problem) {
    case 'long': return `The description is ${descriptionLength(text)} characters; the feed takes ${DESCRIPTION_MAX} at most.`;
    case 'lines': return 'The description has more than two lines: keep it to one or two.';
    case 'hidden': return 'The description has a hidden character. Type it again.';
    case 'link': return 'The description has a link: take it out.';
    case 'email': return 'The description has an email address: take it out.';
    case 'phone': return 'The description has a phone number: take it out.';
    case 'handle': return 'The description has an @name: take it out.';
  }
}

/**
 * A text made to fit as a description (the AI maker's pitch, as a pre-fill the creator can change): tidy, its first two
 * lines, at most DESCRIPTION_MAX characters cut at a word with "…"; '' when it has a link, an email, a phone number, an
 * @name or a hidden character.
 */
export function fitDescription(raw: string): string {
  let text = tidyDescription(raw).split('\n').slice(0, DESCRIPTION_LINES_MAX).join('\n');
  const chars = [...text];
  if (chars.length > DESCRIPTION_MAX) {
    const head = chars.slice(0, DESCRIPTION_MAX - 1).join('');
    const space = Math.max(head.lastIndexOf(' '), head.lastIndexOf('\n'));
    const cut = space >= DESCRIPTION_MAX / 2 ? head.slice(0, space) : head;
    text = `${cut.replace(/[\s,;:.!?-]+$/, '')}…`;
  }
  return descriptionProblems(text).length ? '' : text;
}
