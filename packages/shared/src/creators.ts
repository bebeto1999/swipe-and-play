// v1.1 step 3 (`soccrtr`): creators are people. A creator is a handle and an avatar: the house account

import { t } from './i18n';
// (the team, every first-party catalog game) and players with an ACCOUNT who picked a handle (guests have
// none). Plain TS with no imports: the web app's main bundle, the catalog form and the tests read it, and
// the SQL of `supabase/migrations/20261119040000_creators.sql` spells the same lists out
// (`apps/web/src/supabase/schema.test.ts` compares them).

/** The house account: the team behind Swipe And Play, credited with every first-party game. */
export const HOUSE_HANDLE = 'swipeandplay';
/** The name the house account shows in place of a handle. */
export const HOUSE_NAME = 'Swipe And Play';
/** The house account's avatar: the app's mark (never one a player can pick). */
export const HOUSE_AVATAR = 'mark';

export const HANDLE_MIN = 3;
export const HANDLE_MAX = 20;
/** Lower-case letters, digits and underscores, 3 to 20 of them. */
export const HANDLE_PATTERN = /^[a-z0-9_]{3,20}$/;

/** Handles nobody may take: the app's own words and roles (the house handle is one). */
export const RESERVED_HANDLES: readonly string[] = [
  'swipeandplay', 'swipe_and_play', 'swipe', 'play', 'sap', 'admin', 'administrator', 'mod', 'moderator',
  'support', 'help', 'staff', 'team', 'official', 'owner', 'root', 'system', 'security', 'safety', 'review',
  'report', 'reports', 'creator', 'creators', 'guest', 'anonymous', 'everyone', 'null', 'undefined', 'me',
  'you', 'feed', 'discover', 'create', 'activity', 'profile', 'settings', 'saved', 'about', 'api', 'www',
  'app', 'games', 'game', 'house', 'google', 'apple',
];

/**
 * Words that pass for the platform or its people anywhere in a handle (after the letters are read through
 * `handleLetters`: underscores dropped, digits read as letters): "swipe_and_play_tv", "the0fficial".
 */
export const HANDLE_PLATFORM_WORDS: readonly string[] = [
  'swipeandplay', 'swipenplay', 'swipeplay', 'official', 'admin', 'moderator', 'support', 'staff',
];

/** A basic list of words refused anywhere in a handle (read like the platform words). */
export const HANDLE_BLOCKED_WORDS: readonly string[] = [
  'fuck', 'fck', 'shit', 'cunt', 'bitch', 'nigg', 'fag', 'slut', 'whore', 'porn', 'wanker', 'twat',
  'dildo', 'pussy', 'penis', 'vagina', 'bastard', 'nazi', 'hitler', 'retard',
];

/** Short words refused only as a whole handle or a whole part between underscores ("ass", never "class"; "rapist", never "therapist"). */
export const HANDLE_BLOCKED_SEGMENTS: readonly string[] = [
  'ass', 'arse', 'cock', 'dick', 'tit', 'tits', 'cum', 'sex', 'sexy', 'rape', 'rapist', 'wank', 'kys', 'boob',
  'boobs', 'nude', 'nudes', 'horny', 'kkk',
];

/** Digits read as the letters they stand in for, twice (1 as i, then as l). */
const LEET: ReadonlyArray<Readonly<Record<string, string>>> = [
  { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '9': 'g' },
  { '0': 'o', '1': 'l', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '9': 'g' },
];

/** What a player typed as a handle: lower case, no "@" in front, spaces, dashes and dots as underscores. */
export function normalizeHandle(input: string): string {
  return input
    .trim()
    .replace(/^@+/, '')
    .toLowerCase()
    .replace(/[\s.-]+/g, '_');
}

/** The handle's letters as a reader sees them: underscores dropped, each digit read as a letter (two ways). */
export function handleLetters(handle: string): string[] {
  const bare = handle.replace(/_/g, '');
  return LEET.map((map) => bare.replace(/[0-9]/g, (digit) => map[digit] ?? digit));
}

export const HANDLE_PROBLEMS = ['short', 'long', 'characters', 'reserved', 'house', 'blocked'] as const;
export type HandleProblem = (typeof HANDLE_PROBLEMS)[number];

/** What is wrong with a handle (already normalized), or null: the same order as the SQL's `private.handle_issue`. */
export function handleProblem(handle: string): HandleProblem | null {
  if (handle.length < HANDLE_MIN) return 'short';
  if (handle.length > HANDLE_MAX) return 'long';
  if (!HANDLE_PATTERN.test(handle) || !/[a-z0-9]/.test(handle)) return 'characters';
  if (RESERVED_HANDLES.includes(handle)) return 'reserved';
  const letters = handleLetters(handle);
  if (letters.some((word) => RESERVED_HANDLES.includes(word) || HANDLE_PLATFORM_WORDS.some((platform) => word.includes(platform)))) return 'house';
  if (letters.some((word) => HANDLE_BLOCKED_WORDS.some((bad) => word.includes(bad)))) return 'blocked';
  const segments = handle.split('_').filter(Boolean);
  const segmentLetters = segments.flatMap(handleLetters);
  if ([...segments, ...segmentLetters, ...letters].some((part) => HANDLE_BLOCKED_SEGMENTS.includes(part))) return 'blocked';
  return null;
}

/** Each problem in plain words (the handle picker's error line). */
export const HANDLE_PROBLEM_WORDS: Readonly<Record<HandleProblem | 'taken', string>> = {
  short: t`At least ${HANDLE_MIN} characters.`,
  long: t`At most ${HANDLE_MAX} characters.`,
  characters: t('Use lower-case letters, numbers and underscores only.'),
  reserved: t('That handle is kept for the app. Try another.'),
  house: t('That handle looks like the app’s own. Try another.'),
  blocked: t('That handle isn’t allowed. Try another.'),
  taken: t('Someone already has that handle. Try another.'),
};

export const isHandle = (value: unknown): value is string => typeof value === 'string' && HANDLE_PATTERN.test(value);

/** The library avatars (drawn in code by the web app): a glyph on a tone. Append only. */
export const AVATAR_TONES = ['pink', 'lime', 'ink', 'paper'] as const;
export type AvatarTone = (typeof AVATAR_TONES)[number];
export const AVATAR_GLYPHS = ['star', 'bolt', 'heart', 'moon', 'drop', 'leaf', 'note', 'flower', 'wave', 'diamond', 'cloud', 'smile'] as const;
export type AvatarGlyph = (typeof AVATAR_GLYPHS)[number];

/** The avatars a player can pick (everyone, teens included: no photos), one per glyph, the tones taking turns. */
export const AVATARS: readonly string[] = AVATAR_GLYPHS.map((glyph, i) => `${glyph}-${AVATAR_TONES[i % AVATAR_TONES.length]}`);

export const isAvatar = (value: unknown): value is string => typeof value === 'string' && AVATARS.includes(value);

/** An avatar's glyph and tone; the house mark, or null for an id that is neither. */
export function avatarParts(id: string | null | undefined): { glyph: AvatarGlyph | 'mark'; tone: AvatarTone } | null {
  if (id === HOUSE_AVATAR) return { glyph: 'mark', tone: 'pink' };
  if (!isAvatar(id)) return null;
  const [glyph, tone] = id.split('-') as [AvatarGlyph, AvatarTone];
  return { glyph, tone };
}

/** A starting avatar for a picker (stable per seed: the account id). */
export function defaultAvatar(seed: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return AVATARS[h % AVATARS.length] ?? AVATARS[0]!;
}

/**
 * The no-invented-counts rule: a creator's plays and followers (and how many players beat a score) are
 * shown only from this many plays (or followers, or players) up; below it nothing is shown, never a small
 * number. Since 2026-12-09 (the owner's request) the card's rail no longer waits for it: a game's likes,
 * saves, shares and comments show their real number from the first one, and nothing while it is 0.
 */
export const COUNTS_MIN = 20;
