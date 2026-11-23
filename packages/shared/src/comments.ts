// v1.1 step 6 (`soctap`): real text comments, only between accounts of 16 and over. Plain TS with no
// imports: the web app's main bundle, the server function (apps/api) and the tests read it, and the SQL of
// `supabase/migrations/20261123010000_comments.sql` spells the same numbers and lists out
// (`apps/web/src/supabase/schema.test.ts` compares them). The rules: docs/safety.md "Comments".

/** A comment's longest body, in characters (code points, what Postgres' char_length counts). */
export const COMMENT_MAX = 300;

/** Comments one account may post in 24 hours (refused ones count: each costs a filter run). */
export const COMMENTS_PER_DAY = 30;

/** Comment reports one account may file in 24 hours. */
export const COMMENT_REPORTS_PER_DAY = 10;

/** Where a comment stands: shown, hidden (a report, pending review, or never passed the filter), deleted. */
export const COMMENT_STATUSES = ['visible', 'hidden', 'deleted'] as const;
export type CommentStatus = (typeof COMMENT_STATUSES)[number];

/** What the filter said: still running, passed, refused, or it could not answer (fail closed: not shown). */
export const COMMENT_VERDICTS = ['pending', 'passed', 'refused', 'error'] as const;
export type CommentVerdict = (typeof COMMENT_VERDICTS)[number];

/**
 * What the filter can flag (kept with the refused attempt for the owner, never told to the player): the
 * word list's and the patterns' (`word`, `link`, `email`, `phone`, `handle`: an @name or another app's
 * name with a contact ask), then the model's (`insult`, `hate`, `sexual`, `contact`, `selfharm`, `threat`)
 * and `uncertain` (a missing or malformed answer). Append only.
 */
export const COMMENT_FLAGS = ['word', 'link', 'email', 'phone', 'handle', 'insult', 'hate', 'sexual', 'contact', 'selfharm', 'threat', 'uncertain'] as const;
export type CommentFlag = (typeof COMMENT_FLAGS)[number];

/** Invisible and direction-changing characters that only hide what a comment says (stripped before anything reads it). */
// eslint-disable-next-line no-control-regex
const HIDDEN_CHARACTERS = /[\u0000-\u001f\u007f-\u009f­͏؜ᅟᅠ឴឵᠎​-‏‪-‮⁠-⁯ㅤ︀-️﻿ﾠ]/g;

/**
 * A comment as it is checked and kept: hidden characters out, every run of white space (new lines
 * included) one space, trimmed. The app, the function and the SQL agree on it (the SQL wants it trimmed).
 */
export function normalizeComment(text: string): string {
  return text.replace(/\s+/g, ' ').replace(HIDDEN_CHARACTERS, '').replace(/ {2,}/g, ' ').trim();
}

/** A comment's length as the server counts it (code points). */
export const commentLength = (text: string): number => [...text].length;

/** Why a body cannot be sent at all (before any filter): nothing left, or too long. Null when it can. */
export function commentBodyProblem(text: string): 'empty' | 'long' | null {
  const body = normalizeComment(text);
  if (!body) return 'empty';
  return commentLength(body) > COMMENT_MAX ? 'long' : null;
}
