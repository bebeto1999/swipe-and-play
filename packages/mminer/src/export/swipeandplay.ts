/**
 * Swipe & Play export: a feed build, zipped with index.html at the top, for the Swipe & Play game
 * origin (/builds/<id>/ in `sandbox="allow-scripts"`, an opaque origin). Its Content-Security-Policy
 * runs scripts, styles and fonts from the build's own files only: no inline <script> or style=""
 * attribute, no eval or new Function, no workers, no blob: images, nothing from another origin.
 *
 *   index.html          links game.css; loads sap-sdk.js, game.js, runtime.js (no inline code)
 *   game.css            the page and the screens' stylesheet
 *   game.js             the project, the boot options, and every script compiled ahead of time
 *   runtime.js          the engine (public/runtime/mminer-runtime.js)
 *   sap-sdk.js          the feed's SDK (public/sdk/sap-sdk.js, @sap/sdk 1.x)
 *   assets/<id>.<ext>   every asset the game uses
 *   swipeandplay.json   the listing: title, run length, moods, handle mode
 *
 * The plain HTML export (bundle.ts) stays one file with no SDK, for any other site.
 */
import type { RemixListing } from '@sap/shared/remix';
import { strToU8, zipSync } from 'fflate';
import { FEED_CATEGORIES, FEED_MOODS, type Asset, type FeedCategory, type FeedMood, type Project, type Scene, type Script } from '../core/schema';
import { clone } from '../core/defaults';
import type { BootOptions } from '../runtime/bridge';
import { feedStarts, needsVerticalInput, resultsScenes, scoreVarOf } from '../runtime/feed';
import { findImports, scriptBody, scriptFunctionSource } from '../runtime/scripts';
import { scriptInfo } from '../play/script-info';
import { BASE_CSS, themeCss } from '../runtime/ui-themes';
import { PIXEL_FONT_URL } from '../runtime/fonts/pixel-font';
import { songById, songsNamedIn } from '../library/songs';
import { usedAssetIds } from './assets';
import { OWN_PICTURE_LIMIT, ownPictures } from './own-pictures';
import { escapeHtml, MMINER_VERSION, needsDraco } from './bundle';
import { slugify } from './sizes';
import { descriptionProblemText, descriptionProblems, tidyDescription } from './description';
import { isFeedSong, nearestFeedSong, type FeedSong } from './song';

/** The feed's limit on everything a first run downloads. */
export const SAP_MAX_BYTES = 15 * 1024 * 1024;
/** The SDK version the build ships (public/sdk/sap-sdk.js). */
export const SAP_SDK_VERSION = '1.1.0';

export type FeedCheckLevel = 'error' | 'warn' | 'ok';
export interface FeedCheck { level: FeedCheckLevel; text: string }

/** The listing the feed's catalog needs (also written as swipeandplay.json). */
export interface SapListing {
  /** The build folder's name (lower case and dashes): the example id, else the title. */
  id: string;
  title: string;
  /** One or two lines under the title on the card (2026-12-09), tidied; absent when the game has none. */
  description?: string;
  length: 'short' | 'medium';
  moods: FeedMood[];
  category?: FeedCategory;
  /** The song under the card until Play (2026-12-22): the creator's, else the nearest to the game's own music; absent: the feed picks one. */
  song?: FeedSong;
  /** bg, bg2, primary, secondary, accent, ink: the card's stand-in poster. */
  palette?: string[];
  needsVerticalInput: boolean;
  engine: string;
  sdk: string;
  /** The shared engine file the build loads (runtimeUrl), when it does not carry runtime.js itself. */
  runtime?: string;
  /** A remix (2026-12-16): the game it was made from and what the player put in it (@sap/shared/remix). */
  remix?: RemixListing;
}

/** A build folder id: lower-case letters, digits and dashes, starting with a letter, at most 40. */
export function sapId(project: Project): string {
  const raw = (project.example || project.name || 'game').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  const id = /^[a-z]/.test(raw) ? raw : `game-${raw}`;
  return id.slice(0, 40).replace(/-+$/, '') || 'game';
}

export function sapListing(project: Project, runtimeUrl?: string): SapListing {
  const f = project.settings.feed ?? {};
  // Tidied, and left out when there is none: a game without one keeps the listing (and so the build) it had.
  const description = tidyDescription(typeof f.description === 'string' ? f.description : '');
  const song = isFeedSong(f.song) ? f.song : nearestFeedSong(project);
  return {
    id: sapId(project),
    title: project.name || 'Game',
    ...(description ? { description } : {}),
    length: f.length ?? 'short',
    moods: (f.moods ?? []).slice(0, 3),
    ...(f.category ? { category: f.category } : {}),
    ...(song ? { song } : {}),
    ...(f.palette ? { palette: [...f.palette] } : {}),
    needsVerticalInput: needsVerticalInput(project),
    engine: `mMiner ${MMINER_VERSION}`,
    sdk: SAP_SDK_VERSION,
    ...(runtimeUrl ? { runtime: runtimeUrl } : {}),
    ...(project.remix ? { remix: remixListing(project) } : {}),
  };
}

/** A remix's listing: what it was made from, its line and look, and where its face and sounds are in the build. */
export function remixListing(project: Project): RemixListing {
  const r = project.remix!;
  const pathOf = (id: string | undefined) => {
    const a = id ? project.assets.find((x) => x.id === id) : undefined;
    return a ? assetPath(a) : undefined;
  };
  const out: RemixListing = { of: r.of };
  if (r.line) out.line = r.line;
  if (r.look && r.look !== 'none') out.look = r.look as RemixListing['look'];
  const face = pathOf(r.face);
  if (face) {
    out.face = face;
    out.faceKind = project.assets.find((x) => x.id === r.face)?.meta.drawn === true ? 'drawn' : 'photo';
  }
  const sounds: NonNullable<RemixListing['sounds']> = {};
  for (const slot of ['jump', 'start', 'end'] as const) {
    const path = pathOf(r.sounds?.[slot]);
    if (path) sounds[slot] = path;
  }
  if (Object.keys(sounds).length) out.sounds = sounds;
  return out;
}

/** The shared engine file's name on the game origin: the content's sha256, first 8 hex. */
export function sharedRuntimeName(sha256Hex: string): string { return `mminer-runtime-${sha256Hex.slice(0, 8).toLowerCase()}.js`; }

/**
 * Whether anything in the game can go to a scene: a Go to scene action (a rule's, or a button's on a screen)
 * in another scene that names it, or a script that goes to scenes (it may work the name out while it runs).
 */
export function reachesScene(project: Project, scene: Scene): boolean {
  const names = (a: { type: string; params: Record<string, unknown> }) => a.type === 'goToScene' && (a.params.scene === scene.name || a.params.scene === scene.id);
  if (project.scenes.some((sc) => sc !== scene && sc.rules.some((r) => r.then.some(names)))) return true;
  if (project.screens.some((sc) => !scene.hud.includes(sc.id) && sc.elements.some((e) => (e.actions ?? []).some(names)))) return true;
  return project.scripts.some((s) => /\bgoToScene\s*\(/.test(s.source));
}

/** The results scenes of the feed settings ("Run ends on") that the game has and something can go to. */
export function endingScenes(project: Project): Scene[] {
  return resultsScenes(project).filter((s) => reachesScene(project, s));
}

/**
 * Whether the run ever ends in a feed: a results scene named in the feed settings ("Run ends on") that
 * something in the game goes to, a results screen named there, the End the run action, or a script that
 * calls game.feed.over(). Used by the checks, the readiness advice, the studio's publish step and the review.
 */
export function endsRuns(project: Project): boolean {
  if (project.settings.feed?.results?.screens?.length) return true;
  if (endingScenes(project).length) return true;
  if (project.scripts.some((s) => /\bfeed\s*\.\s*over\s*\(/.test(s.source))) return true;
  return project.scenes.some((sc) => sc.rules.some((r) => r.then.some((a) => a.type === 'endRun')));
}

/**
 * The creator's line for a game that never ends in the feed (endsRuns is false): plain words, no code.
 * Developers: the End the run action or game.feed.over() in a script end a run too (docs/sdk.md).
 */
export function noEndingText(project: Project): string {
  const named = resultsScenes(project);
  if (named.length) return `Your game never ends in the feed: nothing in it goes to the ${named[0].name} scene. Add a rule that goes to that scene when the player wins or loses.`;
  return 'Your game never ends in the feed. Under "Run ends on", choose the scene that shows the result.';
}

/** Developer scripts that load a library from a URL (a feed build may load nothing from elsewhere). */
function externalImports(project: Project): string[] {
  const out: string[] = [];
  for (const s of project.scripts) {
    if (s.from !== 'developer') continue;
    const urls = s.imports && s.imports.length > 0 ? s.imports : findImports(s.source);
    out.push(...urls);
  }
  return out;
}

/**
 * A syntax check of one function body, parsed on its own (as new Function(body) does; for a parser of
 * whole programs: a classic script with return allowed at its top level). Its error text out, or null
 * when it parses. It must only parse, never run the code. Parsed on its own, a body cannot close the
 * function game.js wraps it in (an unmatched "}" does not parse), so a script's code stays inside it.
 */
export type ScriptParser = (body: string) => string | null;

/** The body of the function a script ships as in game.js (scriptFunctionSource: between its braces). */
export function shippedScriptBody(s: Pick<Script, 'source'> & { compiled?: string }): string {
  return `"use strict";\n${scriptBody(s)}\n`;
}

/**
 * Scripts whose code does not parse (they would break the whole game.js file). With a parser, only
 * that parser looks at the code; without one, scriptInfo() answers, which in Node runs each
 * script's top level: never call it that way on scripts from someone else.
 */
export function brokenScripts(project: Project, parse?: ScriptParser): string[] {
  const bad: string[] = [];
  for (const s of project.scripts) {
    const broken = parse ? parse(shippedScriptBody(s)) !== null : !scriptInfo(s).parses;
    if (broken) bad.push(s.name || s.id);
  }
  return bad;
}

/**
 * What stops the build or would make the feed treat it worse, before anything is built. With
 * opts.parse, scripts are only parsed by it (the feed's check of someone else's build); without,
 * the studio's scriptInfo() answers.
 */
export function sapChecks(project: Project, bytes = 0, opts: { parse?: ScriptParser } = {}): FeedCheck[] {
  const out: FeedCheck[] = [];
  const f = project.settings.feed ?? {};
  if (needsDraco(project)) out.push({ level: 'error', text: 'A compressed (Draco) model needs workers, which the feed does not allow. Import the model without Draco compression.' });
  const ext = externalImports(project);
  if (ext.length) out.push({ level: 'error', text: `A script loads ${ext[0]}${ext.length > 1 ? ` and ${ext.length - 1} more` : ''}: a feed build may load nothing from another site.` });
  const broken = brokenScripts(project, opts.parse);
  if (broken.length) out.push({ level: 'error', text: `The script "${broken[0]}" has an error and would stop the game. Fix it in Logic first.` });
  if (bytes > SAP_MAX_BYTES) out.push({ level: 'error', text: `The build is ${(bytes / 1048576).toFixed(1)} MB; the feed takes 15 MB at most.` });
  const own = ownPictures(project, usedAssetIds(project)).length;
  if (own > OWN_PICTURE_LIMIT) out.push({ level: 'error', text: `The game uses ${own} of your own pictures and models; the feed checks each one and takes up to ${OWN_PICTURE_LIMIT}. Remove ${own - OWN_PICTURE_LIMIT} in Assets, or use library art instead.` });
  if (project.settings.orientation === 'landscape') out.push({ level: 'warn', text: 'The feed is a portrait phone screen: a landscape game plays small.' });
  if (!f.preview?.scene) out.push({ level: 'warn', text: 'No demo for the preview: the card plays the game with stand-in taps. A demo of its own shows it better.' });
  else out.push({ level: 'ok', text: 'The preview plays a demo by itself.' });
  // Drag mode is a normal choice since 2026-12-22 (a warning before: the feed's edge handle was easy to miss).
  if (f.verticalInput) out.push({ level: 'ok', text: 'Drag mode: the feed holds still while the game plays, so drags work in every direction. The player moves on with the Skip tab on the right edge.' });
  else out.push({ level: 'ok', text: 'Taps, holds and sideways drags: a swipe up or down moves to the next game.' });
  if (!scoreVarOf(project)) out.push({ level: 'warn', text: 'No score: the feed shows 0. Keep the points in a number variable called score.' });
  if (!f.moods?.length) out.push({ level: 'warn', text: 'No moods picked for the listing (chill, quick-reflex, aim, rhythm, brainy, silly).' });
  // A warning for the zip (a build still packs), but inside Swipe And Play it is required: the Studio's publish
  // checklist and the review both refuse a game whose run never ends (2026-12-14).
  if (!endsRuns(project)) out.push({ level: 'warn', text: noEndingText(project) });
  const missing = (f.results?.screens ?? []).filter((n) => !project.screens.some((s) => s.name === n || s.id === n));
  if (missing.length) out.push({ level: 'warn', text: `The feed settings name a results screen "${missing[0]}" the game does not have.` });
  const gone = (f.results?.scenes ?? []).filter((n) => !project.scenes.some((s) => s.name === n || s.id === n));
  if (gone.length) out.push({ level: 'warn', text: '"Run ends on" names a scene the game does not have any more. Choose the scene that shows the result.' });
  // A song we do not have plays nothing: a slip in a rule or a script, or a project from outside.
  for (const id of songsNamedIn(project)) if (!songById(id)) out.push({ level: 'warn', text: `There is no song called "${id}", so it will not play. Choose another one (Music in Assets).` });
  const starts = feedStarts(project);
  for (const [what, st] of [['Play', starts.play], ['The preview', starts.preview]] as const) {
    if (!project.scenes.some((s) => s.id === st.scene || s.name === st.scene)) out.push({ level: 'error', text: `${what} starts in a scene the game does not have (${st.scene}).` });
  }
  return out;
}

/** The feed's longest title (Swipe & Play's games.title). */
export const SAP_TITLE_MAX = 60;
/** The most moods a game lists. */
export const SAP_MOODS_MAX = 3;

/**
 * What Publish needs before it sends a build: the listing the feed sorts and shows by, held to the
 * Swipe & Play review's rules (its listingReasons) so they never come back as refusals: a title of 1 to
 * SAP_TITLE_MAX characters with no control characters, a category, at most three known moods, a length
 * of short or medium. Errors only; the downloads do not need them.
 */
export function sapListingChecks(project: Project): FeedCheck[] {
  const out: FeedCheck[] = [];
  const listing = sapListing(project);
  const shown = listing.title.trim();
  if (!shown) out.push({ level: 'error', text: 'Give the game a title.' });
  else if (shown.length > SAP_TITLE_MAX) out.push({ level: 'error', text: `The title is ${shown.length} characters; the feed takes ${SAP_TITLE_MAX} at most.` });
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(listing.title)) out.push({ level: 'error', text: 'The title has a line break or another hidden character. Type it again on one line.' });
  if (!listing.category || !(FEED_CATEGORIES as string[]).includes(listing.category)) out.push({ level: 'error', text: 'Pick what kind of game it is.' });
  const moods = listing.moods;
  if (moods.length > SAP_MOODS_MAX || new Set(moods).size !== moods.length || moods.some((m) => !(FEED_MOODS as string[]).includes(m))) out.push({ level: 'error', text: 'Pick at most three moods from the list.' });
  if (listing.length !== 'short' && listing.length !== 'medium') out.push({ level: 'error', text: 'Pick how long a run is: short or medium.' });
  // The description (optional): one or two lines of at most 120 characters, no link, email or phone number.
  const description = listing.description ?? '';
  for (const problem of descriptionProblems(description)) out.push({ level: 'error', text: descriptionProblemText(problem, description) });
  return out;
}

const EXT_BY_MIME: Record<string, string> = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg',
  'audio/mpeg': 'mp3', 'audio/mp3': 'mp3', 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/webm': 'webm', 'audio/aac': 'aac', 'audio/mp4': 'm4a',
  'model/gltf-binary': 'glb', 'model/gltf+json': 'gltf',
};

/** Where an asset goes in the build: assets/<id>.<ext>. */
export function assetPath(asset: Asset): string {
  const fromUrl = typeof asset.meta.url === 'string' ? /\.([a-z0-9]{2,5})(?:[?#].*)?$/i.exec(asset.meta.url)?.[1]?.toLowerCase() : undefined;
  const ext = fromUrl ?? (asset.mime ? EXT_BY_MIME[asset.mime] : undefined)
    ?? (asset.kind === 'model' || asset.kind === 'character' ? (asset.meta.format === 'gltf' ? 'gltf' : 'glb') : asset.kind === 'audio' ? 'mp3' : 'png');
  return `assets/${asset.id.replace(/[^A-Za-z0-9_-]/g, '_')}.${ext}`;
}

export function sapIndexHtml(project: Project, runtimeSrc = 'runtime.js'): string {
  const title = escapeHtml(project.name || 'Game');
  return [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, maximum-scale=1, user-scalable=no">',
    `<meta name="generator" content="mMiner ${MMINER_VERSION}">`,
    `<title>${title}</title>`,
    '<link rel="stylesheet" href="game.css">',
    '</head>',
    '<body>',
    '<noscript>This game needs JavaScript.</noscript>',
    '<script src="sap-sdk.js"></script>',
    '<script src="game.js"></script>',
    `<script src="${escapeHtml(runtimeSrc)}"></script>`,
    '</body>',
    '</html>',
    '',
  ].join('\n');
}

/** Where the pixel font goes in the build (the CSP's font-src takes the build's files, not data: URLs). */
export const PIXEL_FONT_PATH = 'fonts/pixel.woff';

/**
 * The page's own rules plus the screens' stylesheet (every theme: the HUD picks one by class). No
 * overscroll-behavior: a vertical swipe the game lets through must chain on to the feed's scroll.
 */
export function sapCss(): string {
  const themes = themeCss().split(PIXEL_FONT_URL).join(PIXEL_FONT_PATH);
  return `html,body{height:100%;margin:0;background:#14161B;color:#F2F3F5;overflow:hidden;-webkit-tap-highlight-color:transparent}\n${BASE_CSS}\n${themes}\n`;
}

function base64Bytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** game.js: the project, the boot options and the scripts compiled ahead of time. */
export function sapGameJs(project: Project, assetPaths: Record<string, string>): string {
  const options: BootOptions = { target: 'swipeandplay', cssFile: true, splash: false, blobs: assetPaths };
  if (project.settings.quality.mode === 'fixed') options.quality = project.settings.quality.tier;
  const lines = [
    // One line, and the name cannot close the comment (the feed's check reads the project from line 2).
    `/* ${(project.name || 'Game').replace(/[\r\n\u2028\u2029]+/g, ' ').replace(/\*\//g, '* /')}: made with mMiner ${MMINER_VERSION}, built for Swipe & Play. */`,
    `window.__MMINER_PROJECT__ = ${JSON.stringify(project)};`,
    `window.__MMINER_OPTIONS__ = ${JSON.stringify(options)};`,
    'window.__MMINER_SCRIPTS__ = {',
  ];
  for (const s of project.scripts) lines.push(`${JSON.stringify(s.id)}: ${scriptFunctionSource(s)},`);
  lines.push('};', '');
  return lines.join('\n');
}

export interface SapParts {
  runtime: string;
  /** Load the engine from this shared URL (e.g. /assets/mminer-runtime-<sha8>.js) instead of shipping runtime.js. */
  runtimeUrl?: string;
  sdk: string;
  /** The bytes of every asset the game uses, by asset id. */
  assets: Record<string, Uint8Array>;
}

/** The project as it ships in a feed: no splash (the card shows its own poster). */
export function projectForFeed(project: Project): Project {
  const p = clone(project);
  p.settings.splash = false;
  return p;
}

/** Every file of the build, by path. Pure. */
export function assembleSapFiles(project: Project, parts: SapParts): Record<string, Uint8Array> {
  const p = projectForFeed(project);
  const used = usedAssetIds(p);
  const files: Record<string, Uint8Array> = {};
  const paths: Record<string, string> = {};
  for (const a of p.assets) {
    const bytes = parts.assets[a.id];
    if (!used.has(a.id) || !bytes) continue;
    const path = assetPath(a);
    paths[a.id] = path;
    files[path] = bytes;
  }
  files['index.html'] = strToU8(sapIndexHtml(p, parts.runtimeUrl));
  files['game.css'] = strToU8(sapCss());
  files[PIXEL_FONT_PATH] = base64Bytes(PIXEL_FONT_URL.slice(PIXEL_FONT_URL.indexOf(',') + 1));
  files['game.js'] = strToU8(sapGameJs(p, paths));
  if (!parts.runtimeUrl) files['runtime.js'] = strToU8(parts.runtime);
  files['sap-sdk.js'] = strToU8(parts.sdk);
  files['swipeandplay.json'] = strToU8(`${JSON.stringify(sapListing(p, parts.runtimeUrl), null, 2)}\n`);
  return files;
}

export function sapFilename(project: Project): string { return `${slugify(project.name)}-swipeandplay.zip`; }

/**
 * Every entry's date in a feed zip. Fixed, and given in local time as zip dates are, so one project
 * always packs to the same bytes: Swipe & Play answers the same zip with its existing review.
 */
const sapZipDate = (): Date => new Date(2026, 0, 1, 0, 0, 0);

export function zipFiles(files: Record<string, Uint8Array>): Uint8Array {
  // Already-compressed media are stored, text is deflated.
  const mtime = sapZipDate();
  const entries: Record<string, [Uint8Array, { level: 0 | 6; mtime: Date }]> = {};
  for (const [path, bytes] of Object.entries(files)) entries[path] = [bytes, { level: /\.(png|jpe?g|webp|gif|mp3|ogg|m4a|aac|webm|glb)$/i.test(path) ? 0 : 6, mtime }];
  return zipSync(entries);
}

export interface SapBuild { zip: Uint8Array; files: Array<{ path: string; bytes: number }>; bytes: number; checks: FeedCheck[]; filename: string }

/** Packs a feed build from its parts (the studio gathers them in buildSapPackage; tests and scripts pass them in). */
export function packSap(project: Project, parts: SapParts): SapBuild {
  const files = assembleSapFiles(project, parts);
  const bytes = Object.values(files).reduce((n, b) => n + b.byteLength, 0);
  return {
    zip: zipFiles(files),
    files: Object.entries(files).map(([path, b]) => ({ path, bytes: b.byteLength })).sort((a, b) => a.path.localeCompare(b.path)),
    bytes,
    checks: sapChecks(project, bytes),
    filename: sapFilename(project),
  };
}
