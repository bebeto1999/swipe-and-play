/**
 * v2.0 step 22 (`e2remix`): a remix's credit as players read it (the feed card, Studio, the shelf). No imports at all: the
 * feed card's main bundle reads it through `@sap/deck/remixWords` without the deck package's zod.
 */
export interface RemixCreditWords {
  readonly id: string;
  readonly creator: string;
  readonly title?: string | undefined;
}

/** "Remix of Puff Flyer by Swipe And Play" (the parent), or "Remix of a game by kofi" for a credit without a title. */
export function remixLine(remix: { readonly chain: readonly RemixCreditWords[] }, noun: 'game' | 'brick' = 'game'): string | null {
  const parent = remix.chain.at(-1);
  if (!parent) return null;
  return `Remix of ${parent.title ?? `a ${noun}`} by ${parent.creator}`;
}

/** "Bee Swarm by Swipe And Play, then Bee Party by kofi": the whole chain, oldest first (for a screen reader). */
export function remixChainWords(remix: { readonly chain: readonly RemixCreditWords[] }, noun: 'game' | 'brick' = 'game'): string {
  return remix.chain.map((c) => `${c.title ?? `a ${noun}`} by ${c.creator}`).join(', then ');
}

/** How many makers came before the parent (the card's "and 2 before"), 0 for a first remix. */
export const remixEarlier = (remix: { readonly chain: readonly RemixCreditWords[] }): number => Math.max(0, remix.chain.length - 1);

/** "and 1 before", "and 3 before" (nothing for a first remix). */
export const earlierWords = (n: number): string => (n <= 0 ? '' : `and ${n} before`);
