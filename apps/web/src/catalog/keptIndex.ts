import type { CatalogIndex } from './catalog';

/**
 * The game list as it came, kept in memory for a few minutes (2026-12-28): the Feed, Home and the lists each ask for it as
 * they open, so a game opened from Home waited for the list again (on a hanging line for seconds). Only an answer that
 * reads is kept, never a failure, and never the list with the players' own games in it: that one follows the address
 * (`?g=`) and is put together at each call (`catalog.ts`).
 */
export const INDEX_KEPT_MS = 5 * 60_000;

let kept: { index: CatalogIndex; at: number } | null = null;

export const keptIndex = (now = Date.now()): CatalogIndex | null => (kept && now - kept.at < INDEX_KEPT_MS ? kept.index : null);

export function keepIndex(index: CatalogIndex, now = Date.now()): void {
  if (Array.isArray(index?.games)) kept = { index, at: now };
}

/** Tests only: the next load asks for the list again. */
export function forgetIndex(): void {
  kept = null;
}
