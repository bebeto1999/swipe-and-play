/**
 * Swipe And Play part 6 ("Share my run"): the game origin adds its rolling recorder (`KEEPER_URL`,
 * packages/mminer/src/play/keep-clip.ts, hosted by scripts/keep-clip.mjs) to the feed's game pages, so the feed can ask
 * a card's frame for the last 10 seconds of a run at its game over:
 * - the catalog builds (`/builds/<id>/index.html`): when the game origin is built (vite.config.ts `sap:keeper`, the
 *   files under public/builds/ stay the developer's own) and by its dev server;
 * - the Studio games (`/u/<id>/index.html`): by the /u/* function as it serves the page (studioGames.ts), with an ETag of
 *   its own, so every game already published gets it with no new review.
 * One classic script tag before `</body>`, from this origin (the pages' policy allows scripts from 'self' only): the
 * game's own files, the hosted runtimes and sap-sdk.js are never changed.
 */
import { KEEPER_URL } from './keeper-url';

export { KEEPER_URL };

/** The tag added to a page. */
export const keeperTag = (url: string = KEEPER_URL): string => `<script src="${url}"></script>`;

/** The page with the keeper before its last `</body>` (at its end without one); a page that has a keeper keeps its own. */
export function withKeeper(html: string, url: string = KEEPER_URL): string {
  if (/\/assets\/sap-keep-[0-9a-f]{8}\.js/.test(html)) return html;
  const tag = keeperTag(url);
  const at = html.toLowerCase().lastIndexOf('</body>');
  return at < 0 ? `${html}\n${tag}\n` : `${html.slice(0, at)}${tag}\n${html.slice(at)}`;
}

/**
 * 2026-12-29, iPhones: the helper every game page loads before anything else (`public/assets/sap-own-<hash>.js`, where it says why): in a sandboxed
 * frame Safari refuses to draw a game's own pictures with WebGL unless they were asked for with CORS, which engines do only for another site's.
 * Named by the hash of its content (keeper.test.ts holds them together); the files under public/builds/ and the stored games are never changed.
 */
export const OWN_FILES_URL = '/assets/sap-own-83d5f236.js';
export function withOwnFiles(html: string, url: string = OWN_FILES_URL): string {
  if (/\/assets\/sap-own-[0-9a-f]{8}\.js/.test(html)) return html;
  const tag = `<script src="${url}"></script>`;
  const head = /<head(?:\s[^>]*)?>/i.exec(html);
  if (head) return `${html.slice(0, head.index + head[0].length)}\n${tag}${html.slice(head.index + head[0].length)}`;
  // No <head> written: before the page's first script, or at its end.
  const at = html.search(/<script\b/i);
  return at < 0 ? `${html}\n${tag}\n` : `${html.slice(0, at)}${tag}\n${html.slice(at)}`;
}

/**
 * 2026-12-29: hosted engine files with a mended copy beside them (`scripts/mend-runtimes.mjs` makes the copies and says what each mends). A game goes on
 * naming the file it was published with; its page loads the mended one. An entry stays for good, as the files do.
 */
export const MENDED_RUNTIMES: Readonly<Record<string, string>> = {
  '3ed224e9': 'd586ca05',
  '44e11e55': '82481043',
  a3465215: '79c5682e',
};
export function withMendedRuntime(html: string): string {
  return html.replace(/(\/assets\/mminer-runtime-)([0-9a-f]{8})(\.js)/g, (_, before: string, hash: string, after: string) => `${before}${MENDED_RUNTIMES[hash] ?? hash}${after}`);
}

/** Everything the game origin does to a game's page: the picture helper first, a mended engine, the recorder last. */
export const dressed = (html: string): string => withOwnFiles(withMendedRuntime(withKeeper(html)));
/** What `dressed` brings beside the recorder, for the ETag of a page that is dressed as it is served. */
export const DRESS = [OWN_FILES_URL, ...Object.values(MENDED_RUNTIMES)].join(' ');

/** The ETag of a page served with the keeper: the stored object's, marked with the keeper's hash (a new keeper, a new tag). */
export function keeperEtag(etag: string, url: string = KEEPER_URL): string {
  const weak = etag.startsWith('W/');
  const bare = (weak ? etag.slice(2) : etag).replace(/^"|"$/g, '');
  const hash = /sap-keep-([0-9a-f]{8})\.js$/.exec(url)?.[1] ?? 'keep';
  return `${weak ? 'W/' : ''}"${bare}-k${hash}"`;
}
