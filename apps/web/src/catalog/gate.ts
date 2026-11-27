/**
 * v2.0 step 20 (`e2catlg`): THE CATALOG GATE. The rebuilt catalog (the first-party decks, the converted games under the
 * same ids, the Classic shelf, retirement by hold rate) goes public only after the owner's five-teen Studio test
 * (`e2scope`), so everything it changes sits behind this one switch, OFF in every production build:
 *
 * - a build turns it on only when it is built with `VITE_SAP_V2_CATALOG=1` (the owner's decision, HANDOFF owner items);
 * - the dev server (the e2e, the owner's look) and the design lint's build (`--mode lint`) turn it on for a page opened
 *   with `?catalog=v2`;
 * - anything else (a production page with the query too) is the live feed of v1.2, unchanged.
 *
 * `CATALOG_V2_ALLOWED` is folded by Vite at build time: in a production build without the flag it is `false`, so every
 * `if (CATALOG_V2_ALLOWED && ...)` branch and the lazy `./v2` chunk behind it are dropped from the bundle, and the build
 * refuses to finish if `catalog/v2` reaches its output (`vite.config.ts` `catalogV2`). `gate.test.ts` holds it off.
 */
import { catalogV2On } from './gateRules';

export * from './gateRules';

/** Folded at build time: false in a production build without the flag (the gated code and its chunk drop out). */
export const CATALOG_V2_ALLOWED: boolean = import.meta.env.DEV || import.meta.env.MODE === 'lint' || import.meta.env.VITE_SAP_V2_CATALOG === '1';

let page: boolean | null = null;

/** The page's own gate, read once from the address it was opened at (a later tab switch that drops the query keeps it). */
export function catalogV2Page(): boolean {
  if (!CATALOG_V2_ALLOWED) return false;
  if (page === null) {
    const search = typeof window === 'undefined' ? '' : window.location.search;
    page = catalogV2On({ flag: import.meta.env.VITE_SAP_V2_CATALOG, dev: import.meta.env.DEV || import.meta.env.MODE === 'lint', query: new URLSearchParams(search) });
  }
  return page;
}

/** Tests only: forget the page's reading. */
export function resetCatalogV2Page(value: boolean | null = null): void {
  page = value;
}
