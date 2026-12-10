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

/** Comment likes one account may give in 24 hours (2026-12-09, comments like Instagram; likes taken back do not count). */
export const COMMENT_LIKES_PER_DAY = 300;

/** Invisible and direction-changing characters that only hide what a comment says (stripped before anything reads it). */
// eslint-disable-next-line no-control-regex
const HIDDEN_CHARACTERS = /[\u0000-\u001f\u007f-\u009f­͏؜ᅟᅠ឴឵᠎​-‏‪-‮⁠-⁯ㅤ︀-️﻿ﾠ]/g;

/** The emoji presentation selector, kept right after a pictograph (the quick ❤️ of 2026-12-09) and stripped anywhere else. */
const EMOJI_STYLE = '️';
const KEPT_STYLE = /(\p{Extended_Pictographic})️/gu;
/** A private-use stand-in while the hidden characters go (it is one of them in no list, and never left in the result). */
const KEEP_MARK = '';

/**
 * A comment as it is checked and kept: hidden characters out, every run of white space (new lines
 * included) one space, trimmed. The app, the function and the SQL agree on it (the SQL wants it trimmed).
 * Since 2026-12-09 the emoji presentation selector stays right after a pictograph, so "❤️" keeps its colour
 * (stripped, it drew as a plain text heart on some phones); anywhere else it goes like every hidden character.
 */
export function normalizeComment(text: string): string {
  return text
    .replace(/\s+/g, ' ')
    .replace(new RegExp(KEEP_MARK, 'g'), '')
    .replace(KEPT_STYLE, `$1${KEEP_MARK}`)
    .replace(HIDDEN_CHARACTERS, '')
    .replace(new RegExp(KEEP_MARK, 'g'), EMOJI_STYLE)
    .replace(/ {2,}/g, ' ')
    .trim();
}

/** A handle as a mention reads it (the handle rule: 3 to 20 of a to z, 0 to 9 and _). */
const MENTION = /^@([a-z0-9_]{3,20}) ([\s\S]*)$/;

/**
 * A reply that starts with "@handle " (2026-12-09: a reply to a reply names whom it answers): the handle and the words after
 * it, else null. The server names the mention only when that handle is in the thread (`open_comment`'s `mention`); the
 * filter then screens the words after it, and screens anything else whole (where an @name is refused).
 */
export function replyMention(body: string): { handle: string; rest: string } | null {
  const match = MENTION.exec(body);
  return match ? { handle: match[1] ?? '', rest: match[2] ?? '' } : null;
}

/** A comment's length as the server counts it (code points). */
export const commentLength = (text: string): number => [...text].length;

/** Why a body cannot be sent at all (before any filter): nothing left, or too long. Null when it can. */
export function commentBodyProblem(text: string): 'empty' | 'long' | null {
  const body = normalizeComment(text);
  if (!body) return 'empty';
  return commentLength(body) > COMMENT_MAX ? 'long' : null;
}
