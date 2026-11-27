/**
 * v2.0 step 20: the catalog gate's rules without `import.meta.env` (so `vite.config.ts` can read them in Node); the page's
 * own gate is `gate.ts`, which re-exports these.
 */
export const CATALOG_V2_PARAM = 'catalog';
export const CATALOG_V2_VALUE = 'v2';
/** The build flag's name (a `VITE_` variable, read at build time). */
export const CATALOG_V2_FLAG = 'VITE_SAP_V2_CATALOG';
/** Where the gated catalog is served on the feed origin (written by `npm run catalog` into `apps/web/catalog-v2/`). */
export const CATALOG_V2_BASE = '/catalog/v2/';
export const CATALOG_V2_INDEX_URL = `${CATALOG_V2_BASE}index.json`;
/** The deck media step: the decks' media manifest (local path to R2 key), written by `npm run media:upload` beside the index. */
export const CATALOG_V2_MEDIA_URL = `${CATALOG_V2_BASE}media.json`;

export interface CatalogGateEnv {
  /** `import.meta.env.VITE_SAP_V2_CATALOG`. */
  flag: string | undefined;
  /** A build whose pages may ask by query: the dev server or the design lint's build. */
  dev: boolean;
  query: URLSearchParams;
}

/** Whether the gated catalog is on for a page: the build flag, or `?catalog=v2` on a dev or lint page. */
export function catalogV2On(env: CatalogGateEnv): boolean {
  if (env.flag === '1') return true;
  return env.dev && env.query.get(CATALOG_V2_PARAM) === CATALOG_V2_VALUE;
}

/** Whether a build may serve the gated catalog's files at all: with the flag, or the lint build (never production without it). */
export function catalogV2Build(flag: string | undefined, mode: string): boolean {
  return flag === '1' || mode === 'lint';
}
