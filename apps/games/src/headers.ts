import { cspHeader, STUDIO_GAME_SANDBOX, type CspOptions } from './csp';

/**
 * The game origin's response headers in production (step 42's `dist/_headers`, moved here from
 * `vite.config.ts` in step 40 without a change of value): one source for the file Cloudflare Pages reads
 * (`headersFile`), the preview server and the developer checker's local game origin (`headersFor`,
 * `tools/sap-check`), so a build is checked under exactly the rules it will be served with.
 */

/** The built bundle (`/assets/*`, hashed file names from Vite): cached for a year, immutable (step 11). */
export const ASSETS_CACHE_CONTROL = 'public, max-age=31536000, immutable';
/**
 * Step 42: the pages (HTML) are revalidated on every load. 2026-12-07: the engine player page (`/play/`) went with
 * the old engine. The merge (2026-12-08): the new engine has no player page here; its studio's play frame is
 * `/studio-play/*`, and a published studio game is a build at `/u/<id>/`, served by the `/u/*` function with the cache
 * the review stored (`studioGames.ts`; this value only for a file stored without one). The feed frames every game
 * `sandbox="allow-scripts"` alone (the merge's step 9).
 */
export const REVALIDATE_CACHE_CONTROL = 'no-cache';
export const REVALIDATE_PATHS = ['/', '/builds/*', '/studio-play/*'] as const;
/**
 * Step 42: not indexed until the owner decides to launch (`X-Robots-Tag: noindex` on every path and a
 * disallow-all `public/robots.txt`; the feed's twin is `SEARCH_INDEXING` in apps/web/src/hosting/headers.ts;
 * docs/deploy.md "Not indexed yet").
 */
export const SEARCH_INDEXING = false;
/**
 * 2026-12-28: the games' biggest files, packed with brotli before they go up (`scripts/packed.mjs`): sent as they are and named as such, so
 * the browser unpacks them. `no-transform` keeps the edge from packing them a second time; hashed names, cached like the bundle.
 */
export const PACKED_PATH = '/packed/*';
export const PACKED_CACHE_CONTROL = `${ASSETS_CACHE_CONTROL}, no-transform`;
/** The paths any origin may read (`Access-Control-Allow-Origin: *`): the hashed bundle, the packed files, (step 41) the third-party builds and (the merge) the studio's play frame. */
export const CORS_PATHS = ['/assets/*', PACKED_PATH, '/builds/*', '/studio-play/*'] as const;
/**
 * Step 41 (the owner's decision: WebAssembly for submitted games, limited to their sandbox): the third-party
 * builds' folder. Its pages get their own policy (`cspHeader({build: true})`: `'wasm-unsafe-eval'` added to
 * script-src) in place of the origin's, and CORS for any origin: a build page runs sandboxed without
 * `allow-same-origin`, so its module scripts, `fetch`/XHR of its own files and `WebAssembly.instantiateStreaming`
 * are CORS requests from the opaque origin `null` (public files, no credentials). Every other path keeps
 * step 42's headers byte for byte.
 */
export const BUILDS_PATH = '/builds/*';
/**
 * The merge (2026-12-08, the owner's decision 1): the mMiner studio's play frame, where the game being made is compiled
 * and run. Its pages get `cspHeader({studioPlay: true})` (`'unsafe-eval'`, `data:`/`blob:` for images, media and
 * fetches, fetches to no other origin) in place of the origin's, and CORS like the builds (it runs sandboxed, an opaque
 * origin). The studio moved in at the plan's step 5 (docs/merge-mminer.md): `packages/mminer/dist-play/`, served and
 * copied by vite.config.ts.
 */
export const STUDIO_PLAY_PATH = '/studio-play/*';

/**
 * 2026-12-28: the 3D models of our own engine's games (up to 3.6 MB a game). The edge packs a file by its type, and `model/gltf-binary` is not
 * on its list (developers.cloudflare.com/speed/optimization/content/compression), so they went out whole. This type is on the list and means what
 * they are to a browser, plain bytes: the engine reads them by their name. A quarter to a tenth of the bytes, and nothing changes for a browser.
 */
export const MODELS_PATH = '/builds/*.glb';
export const MODELS_CONTENT_TYPE = 'application/x-protobuf';

/** The policy options of a path that replaces the origin's policy, or null for the origin's own. */
function ownPolicy(path: string): Partial<CspOptions> | null {
  if (path === BUILDS_PATH) return { build: true };
  if (path === STUDIO_PLAY_PATH) return { studioPlay: true };
  return null;
}

interface Rule {
  path: string;
  comment?: string[];
  /** Headers an earlier rule set that this rule replaces: detached BEFORE its own (Pages applies rules in file order). */
  replace?: string[];
  headers: Array<[string, string]>;
  detach?: string[];
}

function rules(production: CspOptions): Rule[] {
  return [
    {
      path: '/*',
      headers: [
        ['Content-Security-Policy', cspHeader(production)],
        ['Cross-Origin-Resource-Policy', 'cross-origin'],
        ['X-Content-Type-Options', 'nosniff'],
        ['Referrer-Policy', 'no-referrer'],
        ...(SEARCH_INDEXING ? [] : ([['X-Robots-Tag', 'noindex']] as Array<[string, string]>)),
      ],
      detach: ['Access-Control-Allow-Origin'],
    },
    ...REVALIDATE_PATHS.map((path, i): Rule => {
      const own = ownPolicy(path);
      const comment = [
        ...(i === 0 ? ['# The pages (the third-party builds, the origin page): revalidated on every load, so a deploy is picked up at once.'] : []),
        ...(path === BUILDS_PATH
          ? [
              "# Step 41: the third-party builds (sandboxed, an opaque origin) get the origin's policy plus 'wasm-unsafe-eval' (WebAssembly,",
              '# the owner\'s decision) in place of the one above, and CORS: their module scripts, fetches and wasm are CORS requests.',
            ]
          : []),
        ...(path === STUDIO_PLAY_PATH
          ? [
              "# The merge (the owner's decision 1, 2026-12-08): the studio's play frame (sandboxed, an opaque origin) gets 'unsafe-eval' and",
              '# data:/blob: for images, media and fetches, fetches to no other origin, in place of the policy above; CORS like the builds.',
            ]
          : []),
      ];
      return {
        path,
        ...(comment.length ? { comment } : {}),
        ...(own ? { replace: ['Content-Security-Policy'] } : {}),
        headers: [
          ['Cache-Control', REVALIDATE_CACHE_CONTROL],
          ...(own
            ? ([
                ['Content-Security-Policy', cspHeader({ ...production, ...own })],
                ['Access-Control-Allow-Origin', '*'],
              ] as Array<[string, string]>)
            : []),
        ],
      };
    }),
    {
      path: MODELS_PATH,
      comment: ["# The models of our own engine's games: a type the edge packs (model/gltf-binary it sends as it is, four times the bytes)."],
      headers: [['Content-Type', MODELS_CONTENT_TYPE]],
    },
    {
      path: '/assets/*',
      comment: [
        '# The bundle: hashed file names, so it is cached for a year.',
        '# Readable from any origin: a third-party build page runs sandboxed (opaque origin "null") and loads its module scripts with CORS.',
      ],
      headers: [
        ['Cache-Control', ASSETS_CACHE_CONTROL],
        ['Access-Control-Allow-Origin', '*'],
      ],
    },
    {
      path: PACKED_PATH,
      comment: ["# The games' biggest files, already packed (scripts/packed.mjs): the browser unpacks them, the edge leaves them alone."],
      headers: [
        ['Content-Encoding', 'br'],
        ['Cache-Control', PACKED_CACHE_CONTROL],
        ['Access-Control-Allow-Origin', '*'],
      ],
    },
  ];
}

/** `dist/_headers` (Cloudflare Pages format): step 42's rules, plus (step 41) the third-party builds' own policy and CORS. */
export function headersFile(production: CspOptions): string {
  const lines = [
    '# Headers for the game origin (Cloudflare Pages format). Generated by apps/games/vite.config.ts; see docs/game-host.md',
    '# and docs/deploy.md. No header is set by two rules that can match one path (Pages would join the values) unless the later one detaches it first.',
    '# Pages adds Access-Control-Allow-Origin: * everywhere: detached on /*, set again on /assets/*, /packed/*, /builds/* and /studio-play/* only.',
  ];
  for (const rule of rules(production)) {
    lines.push(...(rule.comment ?? []), rule.path, ...(rule.replace ?? []).map((name) => `  ! ${name}`), ...rule.headers.map(([name, value]) => `  ${name}: ${value}`), ...(rule.detach ?? []).map((name) => `  ! ${name}`), '');
  }
  return lines.join('\n');
}

/** Whether a Pages path pattern matches a request path (`/x/*` the folder and below, `/*` everything, `/x/*.y` such files below it, else exact). */
export function matchesPath(pattern: string, path: string): boolean {
  const bare = path.split(/[?#]/, 1)[0] ?? path;
  const [start = '', end] = pattern.split('*', 2);
  if (end !== undefined) return bare.length >= start.length + end.length && bare.startsWith(start) && bare.endsWith(end);
  return bare === pattern;
}

/**
 * 2026-12-29: a game page with a mark of the policy it is served under, as a comment at its end. A browser that kept the page asks again with its
 * ETag, and Safari keeps the OLD policy when the answer is "not changed" (WebKit leaves every `content-` header of a 304 out): a phone that had met a
 * wrong policy would stay with it. With the mark a new policy is a new page. The function's pages (`/u/*`) get it in their ETag too.
 */
export function policyMark(policy: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < policy.length; i++) hash = Math.imul(hash ^ policy.charCodeAt(i), 0x01000193) >>> 0;
  return hash.toString(16).padStart(8, '0');
}
export function withPolicyMark(html: string, policy: string): string {
  return `${html.replace(/\n?<!-- policy [0-9a-f]{8} -->\n?$/, '').replace(/\n*$/, '')}\n<!-- policy ${policyMark(policy)} -->\n`;
}

/** The headers the deployed game origin sends for one path (every matching rule of `headersFile`, in order). */
export function headersFor(path: string, production: CspOptions): Record<string, string> {
  const headers: Record<string, string> = {};
  for (const rule of rules(production)) {
    if (!matchesPath(rule.path, path)) continue;
    for (const name of rule.replace ?? []) delete headers[name];
    for (const [name, value] of rule.headers) headers[name] = value;
    for (const name of rule.detach ?? []) delete headers[name];
  }
  return headers;
}

/**
 * The merge (2026-12-08, docs/merge-mminer.md "The review" item 4, "Play"): the headers of a studio game the automated
 * review published, served from the media bucket at `/u/<game id>/` (`STUDIO_GAME_PATH` in `@sap/shared`) by the game
 * origin's Pages Function (`functions/u/[[path]].ts`, `src/studioGames.ts`). Pages does not apply `_headers` to a
 * function's responses, so the function sends these itself: what a catalog build's page gets on `/builds/*`
 * (its policy with `'wasm-unsafe-eval'` and `frame-ancestors` the feed, CORP, `nosniff`, no referrer, noindex, CORS for
 * the opaque origin of the feed's sandboxed frame, `Cache-Control: no-cache`), read from the rules above so the two can
 * never drift, plus one directive a catalog build's page does not get: the policy's `sandbox` (`STUDIO_GAME_SANDBOX`,
 * the feed frame's own for other people's games), so a studio game opened outside the feed (its `/u/` address typed or
 * linked) still runs with an opaque origin, as in the feed. Anyone with an account may publish one; the catalog's builds
 * are the house's. The function replaces `Cache-Control` with the stored file's own (a year, immutable). `_headers` gets
 * no `/u/*` rule: Pages would never apply it.
 */
export function studioGameHeaders(production: CspOptions): Record<string, string> {
  const headers = headersFor(BUILDS_PATH.slice(0, -1), production);
  headers['Content-Security-Policy'] = `${headers['Content-Security-Policy']}; sandbox ${STUDIO_GAME_SANDBOX.join(' ')}`;
  return headers;
}
