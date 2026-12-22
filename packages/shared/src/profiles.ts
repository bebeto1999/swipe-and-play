import { t } from './i18n';
import { COMMENT_FLAGS } from './comments';
import { contactFlags, type ContactFlag } from './descriptions';

/**
 * The Instagram-style profile (the owner's requests of 2026-12-09): a photo, a name and a bio on a player's page. The ONE
 * rule for the name and the bio, here: the web app's Edit profile sheet checks it as the player types, the profile function
 * (`apps/api` `profileText.ts`) checks it again before the word list and the model, and the SQL holds the same shape
 * (`supabase/migrations/20261210050000_profiles_social.sql`).
 *
 * - The name: 16 and over only; one line of 1 to `PROFILE_NAME_MAX` characters, tidy (no run of spaces, none at either end), no
 *   control character, no way to reach someone (a link, an email address, a phone number, an @name).
 * - The bio: everyone (13 to 15 too); 1 to `PROFILE_BIO_MAX` characters on at most `PROFILE_BIO_LINES_MAX` lines, tidy (each
 *   line trimmed, no blank line), no control character but the line break, no way to reach someone.
 *
 * Both are written only through the profile function (the word list, then the model), never straight from the app. '' (or
 * null) is no name or no bio. The name is a person's name ("Mario Rossi", "Awa Ndiaye"): the names check for other games'
 * names (`@sap/shared/names`) never runs on it or on the bio (the owner, 2026-12-09); the owner's verified badge answers
 * impersonation.
 */
export const PROFILE_NAME_MAX = 30;
export const PROFILE_BIO_MAX = 150;
export const PROFILE_BIO_LINES_MAX = 4;
/** Saves of the name and bio one account may make in 24 hours (refused ones count: each costs the filter's model calls). */
export const PROFILE_TEXTS_PER_DAY = 20;
/** The function's path (same origin). */
export const PROFILE_TEXT_PATH = '/api/profile';

/** What the filter may flag on a name or a bio: the comments' flags (the word list, the patterns, the model). */
export const PROFILE_TEXT_FLAGS = [...COMMENT_FLAGS] as const;
export type ProfileTextFlag = (typeof PROFILE_TEXT_FLAGS)[number];

/** What can be wrong with a name or a bio as typed: its length, its lines, a hidden character, a way to reach someone. */
export type ProfileTextProblem = 'long' | 'lines' | 'hidden' | ContactFlag;

const HIDDEN = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/;
const HIDDEN_ANY = /[\u0000-\u001f\u007f-\u009f]/;

/** Characters, as Postgres' `char_length` counts them (an emoji is one). */
export const profileTextLength = (text: string): number => [...text].length;

/** The name as kept: one line, every run of white space one space, trimmed. It never cuts. */
export const tidyProfileName = (raw: unknown): string => String(raw ?? '').replace(/\s+/g, ' ').trim();

/** The bio as kept: line ends as `\n`, every run of spaces inside a line one space, each line trimmed, blank lines dropped. It never cuts. */
export function tidyBio(raw: unknown): string {
  return String(raw ?? '')
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[^\S\n]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');
}

/** What is wrong with a tidy name; none for '' (no name). */
export function profileNameProblems(text: string): ProfileTextProblem[] {
  if (!text) return [];
  const out: ProfileTextProblem[] = [];
  if (profileTextLength(text) > PROFILE_NAME_MAX) out.push('long');
  if (HIDDEN_ANY.test(text)) out.push('hidden');
  out.push(...contactFlags(text));
  return out;
}

/** What is wrong with a tidy bio; none for '' (no bio). */
export function bioProblems(text: string): ProfileTextProblem[] {
  if (!text) return [];
  const out: ProfileTextProblem[] = [];
  if (profileTextLength(text) > PROFILE_BIO_MAX) out.push('long');
  if (text.split('\n').length > PROFILE_BIO_LINES_MAX) out.push('lines');
  if (HIDDEN.test(text)) out.push('hidden');
  out.push(...contactFlags(text));
  return out;
}

/** What the player reads for each problem (the field's name first). */
export function profileTextProblemLine(field: 'name' | 'bio', problem: ProfileTextProblem): string {
  const what = field === 'name' ? t('Your name') : t('Your bio');
  switch (problem) {
    case 'long':
      return t`${what} is too long: ${field === 'name' ? PROFILE_NAME_MAX : PROFILE_BIO_MAX} characters at most.`;
    case 'lines':
      return t`Your bio has more than ${PROFILE_BIO_LINES_MAX} lines.`;
    case 'hidden':
      return t`${what} has a hidden character. Type it again.`;
    case 'link':
      return t`${what} has a link: take it out.`;
    case 'email':
      return t`${what} has an email address: take it out.`;
    case 'phone':
      return t`${what} has a phone number: take it out.`;
    case 'handle':
      return t`${what} has an @name: take it out.`;
  }
}

/** A kept name that reads, or null (a value that does not read is dropped; the page around it stays). */
export function profileNameOf(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = tidyProfileName(value);
  return text && text === value && profileNameProblems(text).length === 0 ? text : null;
}

/** A kept bio that reads, or null. */
export function bioOf(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const text = tidyBio(value);
  return text && text === value && bioProblems(text).length === 0 ? text : null;
}
