import type { Deck } from '@sap/deck';
import { CARD_KIND_LABELS, DIAL_LABELS, type CardKind, type Dial } from '@sap/deck/vocabulary';
import type { CatalogV2Deck, CatalogV2Index } from '@sap/shared/catalog-v2';
import { CATALOG_V2_ALLOWED, CATALOG_V2_INDEX_URL, catalogV2Page } from '../catalog/gate';
import type { Starter } from './starters';

/**
 * v2.0 step 20b (`e2catlg`), BEHIND THE CATALOG GATE (`catalog/gate.ts`): each first-party deck of the gated catalog is a
 * game, a starter deck and a Lite template at once. Studio's home lists them under "From the catalog" and Lite's Pick a
 * template under "New templates"; either way the creator's game is a COPY under a new id (`deckFromStarter`, as for the
 * eight starters), the catalog's deck unchanged. The index and each deck are fetched from `/catalog/v2/` only on a gated
 * page; a production page without the flag never asks.
 */
export const CATALOG_STARTER_PREFIX = 'catalog-';

/** Whether a starter name names a catalog deck (`catalog-<id>`). */
export const isCatalogStarter = (name: string): boolean => name.startsWith(CATALOG_STARTER_PREFIX) && name.length > CATALOG_STARTER_PREFIX.length;

/** The gate, as these lists ask it. */
export const catalogStartersOn = (): boolean => CATALOG_V2_ALLOWED && catalogV2Page();

let index: Promise<CatalogV2Deck[]> | null = null;

/** The gated catalog's decks (none when the gate is off or the index cannot be read), once a page. */
export function catalogDecks(fetcher: typeof fetch = fetch): Promise<CatalogV2Deck[]> {
  // The URL only behind the folded constant: a production build without the flag carries no `/catalog/v2/` (its build refuses one).
  const url = CATALOG_V2_ALLOWED ? CATALOG_V2_INDEX_URL : null;
  if (!url || !catalogStartersOn()) return Promise.resolve([]);
  index ??= fetcher(new URL(url, window.location.href).toString())
    .then((r) => (r.ok ? (r.json() as Promise<CatalogV2Index>) : null))
    .then((i) => (i && Array.isArray(i.games) ? i.games : []))
    .catch(() => []);
  return index;
}

/** One catalog deck as a starter: its JSON fetched from the feed origin (null when it cannot be read or the gate is off). */
export async function catalogStarter(name: string, fetcher: typeof fetch = fetch): Promise<Starter | null> {
  if (!isCatalogStarter(name) || !catalogStartersOn()) return null;
  const id = name.slice(CATALOG_STARTER_PREFIX.length);
  const entry = (await catalogDecks(fetcher)).find((d) => d.id === id);
  if (!entry) return null;
  try {
    const response = await fetcher(new URL(entry.url, window.location.href).toString());
    if (!response.ok) return null;
    const deck = (await response.json()) as Deck;
    const kinds = new Set(deck.cards.map((c) => c.kind));
    return { name, kind: entry.shelf === 'mixed' || kinds.size > 1 ? 'mixed' : (deck.cards[0]?.kind ?? 'run'), deck };
  } catch {
    return null;
  }
}

/** "Run → Ask → Arena" (a deck's cards' kinds, each once in order). */
export function kindsLine(kinds: readonly string[]): string {
  const seen: string[] = [];
  for (const k of kinds) if (!seen.includes(k)) seen.push(k);
  return seen.map((k) => CARD_KIND_LABELS[k as CardKind] ?? k).join(' → ');
}

/** "Lite: Speed, Gravity and Time of day" (the Lite template's knobs). */
export function knobsLine(lite: readonly string[]): string {
  const words = lite.map((d) => DIAL_LABELS[d as Dial] ?? d);
  if (!words.length) return 'Lite: the title and the pictures';
  const list = words.length === 1 ? words[0] : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`;
  return `Lite: ${list}`;
}

/** Tests only: forget the page's index. */
export function resetCatalogDecks(): void {
  index = null;
}

let pending: string | null = null;

/** Lite's Pick a template hands Studio a catalog deck to start from (read once by Studio's home as it opens). */
export function requestCatalogStart(name: string): void {
  pending = name;
}

export function takeCatalogStart(): string | null {
  const name = pending;
  pending = null;
  return name;
}
