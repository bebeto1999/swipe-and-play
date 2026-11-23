/**
 * v1.2 step 3 (`crvarnt`): the feed's diversity key with template variants. A game's VARIANT is the word
 * `@sap/templates` `variantOf` makes from the params its template lists as variants (the runner's move, a tap
 * game's lanes): '' when the game plays as its template always did. The key is the order key (the template,
 * or `html5` for a build), then `:` and the variant when there is one. The server's `feed_next` builds the
 * same key from `public.games.variant` (`supabase/migrations/20261123040000_variants.sql`).
 *
 * The rule (client `feed/order.ts` `spreadTemplates` and SQL `feed_next` alike): neighbours differ by
 * TEMPLATE wherever the games allow (unchanged since step 17); where they cannot (one template left, or
 * dominating), neighbours of the same template differ by VARIANT wherever the games allow. Plain TS, no
 * imports: the web bundle reads it.
 */
export const VARIANT_KEY_SEPARATOR = ':';
/** The longest variant word a catalog line or a games row carries (every variant set off its default fits well inside). */
export const VARIANT_MAX_LENGTH = 120;

/** The diversity key: `key` alone for a game without a variant, else `key:variant`. */
export function variantKey(key: string, variant?: string | null): string {
  return variant ? `${key}${VARIANT_KEY_SEPARATOR}${variant}` : key;
}

/** A variant word as a catalog line or a server row may carry it: lower-case words joined by `+`, or ''. */
export function isVariantWord(value: unknown): value is string {
  return typeof value === 'string' && value.length <= VARIANT_MAX_LENGTH && /^([a-z][a-z0-9-]*(\+[a-z][a-z0-9-]*)*)?$/.test(value);
}
