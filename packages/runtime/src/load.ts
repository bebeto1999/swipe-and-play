import { describeIssues, isDeckJson, validateDeckForPlay, type Deck, type Issue, type Tier } from '@sap/deck';

/**
 * A deck the runtime can play (v2.0 step 4): `validateDeck` is the one check (the schema, the tier's caps:
 * 8 cards, 60 things, 60 on a card, 12 moments, 8 lights, 6 MB; every reference; the input rule), so the
 * caps are enforced at load and a deck past them never reaches the simulation. `DeckLoadError` carries the
 * issues the player page shows, like the v1 `GameLoadError`. v2.0 step 9: the player loads through
 * `validateDeckForPlay`, every rule but other games' names (a publishing rule the gates run: a game already out
 * never stops playing when the list grows, and the list stays out of the player's bundle).
 */
export class DeckLoadError extends Error {
  readonly issues: ReadonlyArray<Issue>;
  readonly url: string | null;

  constructor(message: string, issues: ReadonlyArray<Issue>, url: string | null = null) {
    super(message);
    this.name = 'DeckLoadError';
    this.issues = issues;
    this.url = url;
  }
}

export interface LoadDeckOptions {
  /** The account's tier (the player passes none: the deck's own tier applies, free by default). */
  tier?: Tier;
  /** Where the JSON came from, for the error. */
  url?: string | null;
}

/** Checks a parsed JSON value (or its text) and returns the deck, or throws a `DeckLoadError` naming the issues. */
export function loadDeck(input: unknown, options: LoadDeckOptions = {}): Deck {
  const url = options.url ?? null;
  if (typeof input !== 'string' && !isDeckJson(input)) throw new DeckLoadError('Not a deck: the JSON does not say v: 2', [{ path: 'v', message: 'a deck says v: 2' }], url);
  const checked = validateDeckForPlay(input, options.tier ? { tier: options.tier } : {});
  if (!checked.ok) throw new DeckLoadError(`The deck cannot be played: ${describeIssues(checked.issues.slice(0, 3))}`, checked.issues, url);
  return checked.deck;
}
