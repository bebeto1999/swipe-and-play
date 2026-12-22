/**
 * Game descriptions (the owner, 2026-12-09: "a game has a description of one or two lines, shown with the game, like an
 * Instagram caption"). The ONE rule, here: the Studio (a copy in `@sap/mminer` `export/description.ts`, held equal by
 * `tools/review/src/studio-copies.test.ts`, since the engine has no `@sap/shared`), the review job, the web app and the
 * catalog form all read it; the SQL holds the shape (`supabase/migrations/20261210040000_game_descriptions.sql`).
 *
 * A description is optional, at most `DESCRIPTION_MAX` characters (code points, as Postgres counts them) on at most
 * `DESCRIPTION_LINES_MAX` lines (one line break), tidy (each line trimmed, no blank line, no other control character), and
 * carries no link, email address, phone number or @name: a teen may write it and everyone reads it. The words themselves (the
 * comment filter's list, other games' names) are the review's, on the server.
 */

import { t } from './i18n';

/** The longest description, in characters. */
export const DESCRIPTION_MAX = 120;
/** At most two lines: one line break. */
export const DESCRIPTION_LINES_MAX = 2;

/** What can be wrong with a description: its length, its lines, a hidden character, or a way to reach someone. */
export type DescriptionProblem = 'long' | 'lines' | 'hidden' | ContactFlag;
/** A way to reach someone: a link, an email address, a phone number, an @name (there are no mentions in the feed). */
export type ContactFlag = 'link' | 'email' | 'phone' | 'handle';

/**
 * Links, emails, phone numbers and @names, read on lower-case text: the comment filter's patterns (`apps/api` `screenWords` takes
 * them from here, so the Studio's check and the review's agree).
 */
export const LINK_PATTERNS: readonly RegExp[] = [
  /\bhttps?\s*:\s*\/\//,
  /\bwww\s*\./,
  /\b[a-z0-9][a-z0-9-]{0,62}\s*(?:\.|\(dot\)|\[dot\]|\sdot\s)\s*(?:com|net|org|io|gg|ly|tv|app|xyz|info|biz|ru|tk|cc|site|online|link)\b/,
  /\bdot\s+com\b/,
];
export const EMAIL_PATTERN = /[a-z0-9._%+-]+\s*(?:@|\(at\)|\[at\])\s*[a-z0-9-]+\s*(?:\.|\(dot\)|\[dot\]|\sdot\s)\s*[a-z]{2,}/;
/** Eight digits or more with only phone separators between them (a score is written with commas: never one). */
export const PHONE_PATTERN = /(?:\+?\d[\s().-]*){8,}/;
/** An @name: there are no mentions in the app, and an @ handle is how a player is found on another one. */
export const AT_NAME_PATTERN = /(?:^|[^a-z0-9_])@\s?[a-z0-9_.]{2,}/;

/** The ways to reach someone a text carries, in this order: link, email, phone, @name. */
export function contactFlags(text: string): ContactFlag[] {
  const lower = text.toLowerCase();
  const out: ContactFlag[] = [];
  if (LINK_PATTERNS.some((pattern) => pattern.test(lower))) out.push('link');
  if (EMAIL_PATTERN.test(lower)) out.push('email');
  if (PHONE_PATTERN.test(lower)) out.push('phone');
  if (AT_NAME_PATTERN.test(lower)) out.push('handle');
  return out;
}

/** Characters, as Postgres' `char_length` counts them (an emoji is one). */
export const descriptionLength = (text: string): number => [...text].length;

/** Control characters other than the line break. */
const HIDDEN = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/;

/**
 * The form's tidy: line ends as `\n`, every run of spaces (tabs too) inside a line one space, each line trimmed, blank
 * lines dropped. It never cuts: a description too long stays too long, and says so.
 */
export function tidyDescription(raw: string): string {
  return String(raw ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[^\S\n]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

/** What is wrong with a description as it is kept or sent (tidy it first); none for '' (no description). */
export function descriptionProblems(text: string): DescriptionProblem[] {
  if (!text) return [];
  const out: DescriptionProblem[] = [];
  if (descriptionLength(text) > DESCRIPTION_MAX) out.push('long');
  if (text.split('\n').length > DESCRIPTION_LINES_MAX) out.push('lines');
  if (HIDDEN.test(text)) out.push('hidden');
  out.push(...contactFlags(text));
  return out;
}

/** What the creator reads for each problem. */
export const DESCRIPTION_PROBLEM_TEXT: Readonly<Record<DescriptionProblem, string>> = {
  long: t`The description is too long: ${DESCRIPTION_MAX} characters at most.`,
  lines: t('The description has more than two lines: keep it to one or two.'),
  hidden: t('The description has a hidden character. Type it again.'),
  link: t('The description has a link: take it out.'),
  email: t('The description has an email address: take it out.'),
  phone: t('The description has a phone number: take it out.'),
  handle: t('The description has an @name: take it out.'),
};

/**
 * A kept description that reads (tidied: an untidy one is shown tidy), or null: not text, blank, or a problem (a bad
 * value is dropped; the game around it stays).
 */
export function descriptionOf(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = tidyDescription(value);
  return text && descriptionProblems(text).length === 0 ? text : null;
}

/**
 * A text made to fit as a description (the AI maker's pitch, a pre-fill the creator can change): tidy, its first two lines,
 * then at most `DESCRIPTION_MAX` characters, cut at a word with "…". '' when it carries a way to reach someone (a link, an
 * email, a phone number, an @name) or a hidden character.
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
