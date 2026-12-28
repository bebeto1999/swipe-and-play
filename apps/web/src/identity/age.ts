import { t } from '@sap/shared/i18n';
import { safeLocalStorage, type KeyValueStore } from './guest';

/**
 * The age question before an account (step 24; the rule, the laws it aims at and what a lawyer must
 * confirm in `docs/safety.md` "Accounts and age"). A neutral bracket picker, asked only when a player
 * chooses to make an account (guests are never asked): nothing in the question hints at the answer
 * that "works", and no birthdate is asked or kept.
 *
 * - Under 13: no account (COPPA's line). The player stays a guest and the app keeps working; this
 *   device remembers the answer (`AGE_GATE_KEY`), so the Sign in screen does not ask again at once
 *   (a neutral age screen should not invite a second try). Nothing is sent anywhere.
 * - 13 to 15: an account, its profile marked `age_band = 'teen'` (the later creator limits of steps
 *   36 and 37 read it; a client can never lift it, `supabase/migrations/20261118210000_accounts.sql`).
 * - 16 and over: `adult`.
 * Only the band is stored, on the account's profile. The Personalized feed's default for teens stays
 * the owner's open decision (`PERSONALIZED_DEFAULT` is unchanged).
 */
export const AGE_BRACKETS = ['under-13', '13-15', '16-plus'] as const;
export type AgeBracket = (typeof AGE_BRACKETS)[number];

/** How the picker says each bracket (plain, neutral, in age order). */
export const AGE_BRACKET_LABELS: Readonly<Record<AgeBracket, string>> = {
  'under-13': t('Under 13'),
  '13-15': t('13 to 15'),
  '16-plus': t('16 or over'),
};

/** What an account's profile keeps: the band, never the bracket's numbers or a birthdate. */
export const AGE_BANDS = ['teen', 'adult'] as const;
export type AgeBand = (typeof AGE_BANDS)[number];

/** This device's memory of an under-13 answer (`localStorage`, a `sap:` key: Clear everything removes it). */
export const AGE_GATE_KEY = 'sap:age-gate';

export const isAgeBracket = (value: unknown): value is AgeBracket => typeof value === 'string' && (AGE_BRACKETS as readonly string[]).includes(value);
export const isAgeBand = (value: unknown): value is AgeBand => value === 'teen' || value === 'adult';

/** The band a bracket gives, or null: under 13 makes no account. */
export function bandOf(bracket: AgeBracket): AgeBand | null {
  if (bracket === '13-15') return 'teen';
  if (bracket === '16-plus') return 'adult';
  return null;
}

/** Two answers for one account (another device's and this one's): the younger band wins (the safer one). */
export function youngerBand(a: AgeBand | null | undefined, b: AgeBand | null | undefined): AgeBand | null {
  if (a === 'teen' || b === 'teen') return 'teen';
  return a ?? b ?? null;
}

/** Whether this device was told the player is under 13. */
export function underAgeOnDevice(storage: KeyValueStore | null = safeLocalStorage()): boolean {
  try {
    return Boolean(storage?.getItem(AGE_GATE_KEY));
  } catch {
    return false;
  }
}

/** Remembers an under-13 answer on this device (the time only). Returns false when nothing could be stored. */
export function rememberUnderAge(storage: KeyValueStore | null = safeLocalStorage(), now: number = Date.now()): boolean {
  if (!storage) return false;
  try {
    storage.setItem(AGE_GATE_KEY, JSON.stringify({ v: 1, at: now }));
    return true;
  } catch {
    return false;
  }
}
