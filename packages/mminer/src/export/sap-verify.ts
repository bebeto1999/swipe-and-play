/**
 * The feed's own check of a Swipe & Play build at publish. The studio sends the zip and a review
 * manifest from the creator's browser, so the review trusts neither: it unzips the build and calls
 * verifySapBuild, which
 *   - reads the project out of game.js (line 2, as sapGameJs writes it),
 *   - builds the game again from that project, the zip's own asset bytes, the feed's SDK and the
 *     engine swipeandplay.json names, and wants every file byte for byte: nothing runs but the engine,
 *     the SDK and the project's own scripts, and the project read here is the one that runs,
 *   - makes the review manifest itself (own = not on the library's list, whatever the client said),
 *   - applies the feed's limits (12 own pictures, 1024 px, the AI scripts' policy, the build's own
 *     error checks),
 *   - and lists every picture the photo check must see: own images and the images inside own models.
 * The review adds what needs a service or the account: the photo check, the text filter and names
 * check on manifest.texts and manifest.scriptStrings, and the age rule (a face needs 16 and over).
 *
 * No DOM and no fetch, and it never runs the game's scripts: they are only parsed, to know the build
 * will load. The default parser constructs a Function without calling it, which needs eval (Node has
 * it); a host without eval passes its own parser (opts.parse, e.g. one built on acorn).
 */
import { strFromU8 } from 'fflate';
import type { Project } from '../core/schema';
import { scriptBody, violatesPolicy } from '../runtime/scripts';
import { usedAssetIds } from './assets';
import { MMINER_VERSION } from './bundle';
import { OWN_PICTURE_LIMIT, OWN_PICTURE_SIDE } from './own-pictures';
import { sapReviewManifest, sha256Hex, type SapReviewManifest, type SapReviewPicture } from './sap-review';
import { assembleSapFiles, assetPath, PIXEL_FONT_PATH, sapChecks, type ScriptParser } from './swipeandplay';

export type { ScriptParser } from './swipeandplay';

export interface SapVerifyOptions {
  /** The feed SDK as the game origin serves it: the build's sap-sdk.js must be these exact bytes. */
  sdk: string;
  /** sha256 of every library file (library/index.json): pictures with these bytes are mMiner's art. */
  library: ReadonlySet<string>;
  /** The shared engine files the game origin hosts, as swipeandplay.json names them (/assets/mminer-runtime-<sha8>.js). */
  runtimes: ReadonlySet<string>;
  /** sha256 of engine files accepted as runtime.js inside the zip. None (the default): the build must name a shared one. */
  inlineRuntimes?: ReadonlySet<string>;
  /**
   * The syntax check for each script's function body as it ships in game.js, parsed on its own (with
   * acorn: a classic script with allowReturnOutsideFunction): its error text, or null when it parses.
   * It must not run the code. Default: parseWithFunction (needs eval).
   */
  parse?: ScriptParser;
}

/**
 * Parses a function body by constructing a Function from it and never calling it, so nothing in it
 * runs. The constructor parses the body on its own, so a body that would close its function does not
 * parse. Throws where eval is refused (a Worker, a page whose policy forbids it): pass opts.parse there.
 */
export function parseWithFunction(body: string): string | null {
  try {
    new Function(body);
    return null;
  } catch (e) {
    if (e instanceof EvalError) throw new Error(`This host refuses eval, so scripts cannot be parsed here: pass opts.parse (${e.message}).`);
    return (e as Error).message;
  }
}

export type SapProblemCode =
  | 'files' | 'game-js' | 'listing' | 'runtime' | 'version' | 'rebuild'
  | 'pictures' | 'picture-size' | 'picture-unreadable' | 'ai-script' | 'feed-check';

export interface SapProblem { code: SapProblemCode; text: string; file?: string }

/** A picture the photo check must look at: an own image, or an image inside an own model. */
export interface SapPhoto {
  /** The file in the zip (for an image inside a model, the model's file). */
  file: string;
  /** For an image inside a model: its index in the model's images. */
  image?: number;
  /** sha256 of the picture's own bytes. */
  sha256: string;
  mime: string;
  bytes: Uint8Array;
  use: SapReviewPicture['use'];
  width?: number;
  height?: number;
}

export interface SapVerifyResult {
  /** No problems: the build is what mMiner makes, within the feed's limits. The photo check, text filter and age rule still decide. */
  ok: boolean;
  problems: SapProblem[];
  /** The review manifest made here from the build (null when game.js holds no project). */
  manifest: SapReviewManifest | null;
  /** The project as it runs (null when game.js holds no project). */
  project: Project | null;
  /** The creator's own pictures and models (by hash, not the client's word). */
  ownPictures: number;
  /** Own pictures used as a face photo: these need a publisher of 16 and over. */
  faces: number;
  /** Everything the photo check must see. */
  photos: SapPhoto[];
}

/** The files a feed build is made of, besides assets/<id>.<ext>. */
const FIXED_FILES = new Set(['index.html', 'game.css', PIXEL_FONT_PATH, 'game.js', 'sap-sdk.js', 'swipeandplay.json', 'runtime.js']);
const ASSET_FILE = /^assets\/[A-Za-z0-9_-]+\.[a-z0-9]{2,5}$/;
const PROJECT_LINE = 'window.__MMINER_PROJECT__ = ';

/** Checks an unzipped Swipe & Play build (path → bytes) for the feed's review. */
export async function verifySapBuild(files: Record<string, Uint8Array>, opts: SapVerifyOptions): Promise<SapVerifyResult> {
  const problems: SapProblem[] = [];
  const done = (project: Project | null, manifest: SapReviewManifest | null, photos: SapPhoto[] = []): SapVerifyResult => {
    const own = manifest?.pictures.filter((x) => x.own) ?? [];
    return { ok: problems.length === 0, problems, manifest, project, ownPictures: own.length, faces: own.filter((x) => x.use === 'face').length, photos };
  };

  for (const path of Object.keys(files)) {
    if (!FIXED_FILES.has(path) && !ASSET_FILE.test(path)) problems.push({ code: 'files', file: path, text: `${path} is not part of a feed build.` });
  }
  const read = files['game.js'] ? readProject(strFromU8(files['game.js'])) : null;
  if (!read) {
    problems.push({ code: 'game-js', file: 'game.js', text: 'game.js is missing or does not hold a game as mMiner writes it.' });
    return done(null, null);
  }
  const { project } = read;
  const sameVersion = read.version === MMINER_VERSION;
  if (!sameVersion) problems.push({ code: 'version', file: 'game.js', text: `Built by mMiner ${read.version ?? '(unknown)'}, checked by ${MMINER_VERSION}: reload the studio and publish again.` });

  // The engine: a shared file the game origin hosts, or (when allowed) runtime.js inside.
  let runtimeUrl: string | undefined;
  try {
    const listing = JSON.parse(strFromU8(files['swipeandplay.json'] ?? new Uint8Array())) as { runtime?: unknown };
    if (listing.runtime !== undefined) runtimeUrl = String(listing.runtime);
  } catch {
    problems.push({ code: 'listing', file: 'swipeandplay.json', text: 'swipeandplay.json is missing or not JSON.' });
  }
  const inline = files['runtime.js'];
  if (runtimeUrl !== undefined) {
    if (!opts.runtimes.has(runtimeUrl)) problems.push({ code: 'runtime', file: 'swipeandplay.json', text: `The engine ${runtimeUrl} is not one the feed hosts.` });
  } else if (!inline) {
    problems.push({ code: 'runtime', text: 'The build names no shared engine and has no runtime.js.' });
  } else if (!opts.inlineRuntimes?.has(await sha256Hex(inline))) {
    problems.push({ code: 'runtime', file: 'runtime.js', text: 'runtime.js is not an engine the feed takes: the build must use a shared one.' });
  }

  try {
    const used = usedAssetIds(project);
    const assets: Record<string, Uint8Array> = {};
    for (const a of project.assets) {
      const bytes = used.has(a.id) ? files[assetPath(a)] : undefined;
      if (bytes) assets[a.id] = bytes;
    }

    // Built again from the project: every file the same, nothing more, nothing less.
    if (sameVersion) {
      const want = assembleSapFiles(project, { runtime: inline ? strFromU8(inline) : '', runtimeUrl, sdk: opts.sdk, assets });
      for (const path of new Set([...Object.keys(want), ...Object.keys(files)])) {
        if (!FIXED_FILES.has(path) && !ASSET_FILE.test(path)) continue; // reported above
        const a = want[path], b = files[path];
        if (!a) problems.push({ code: 'rebuild', file: path, text: `${path} is in the build, but mMiner would not put it there.` });
        else if (!b) problems.push({ code: 'rebuild', file: path, text: `${path} is missing from the build.` });
        else if (!sameBytes(a, b)) problems.push({ code: 'rebuild', file: path, text: `${path} is not what mMiner builds from this game. Reload the game maker and publish again.` });
      }
    }

    const manifest = await sapReviewManifest(project, { assets, library: opts.library });
    const own = manifest.pictures.filter((x) => x.own);
    if (own.length > OWN_PICTURE_LIMIT) problems.push({ code: 'pictures', text: `The game has ${own.length} own pictures and models; the feed takes ${OWN_PICTURE_LIMIT}.` });
    const photos: SapPhoto[] = [];
    for (const pic of own) {
      const bytes = files[pic.file];
      if (!bytes) continue;
      if (/\.(glb|gltf)$/i.test(pic.file)) {
        const inside = modelImages(bytes);
        if (!inside) { problems.push({ code: 'picture-unreadable', file: pic.file, text: `The model ${pic.name} cannot be read, so its pictures cannot be checked.` }); continue; }
        for (const [i, img] of inside.entries()) {
          const size = imageSize(img);
          if (!size) { problems.push({ code: 'picture-unreadable', file: pic.file, text: `A picture inside the model ${pic.name} is not PNG, JPEG, WebP or GIF, so it cannot be checked.` }); continue; }
          photos.push({ file: pic.file, image: i, sha256: await sha256Hex(img), mime: size.mime, bytes: img, use: pic.use, width: size.width, height: size.height });
        }
        continue;
      }
      const size = imageSize(bytes);
      if (!size) { problems.push({ code: 'picture-unreadable', file: pic.file, text: `${pic.name} is not a PNG, JPEG, WebP or GIF picture, so it cannot be checked.` }); continue; }
      if (Math.max(size.width, size.height) > OWN_PICTURE_SIDE) problems.push({ code: 'picture-size', file: pic.file, text: `${pic.name} is ${size.width}×${size.height}; own pictures are at most ${OWN_PICTURE_SIDE} px on their longest side.` });
      photos.push({ file: pic.file, sha256: pic.sha256, mime: size.mime, bytes, use: pic.use, width: size.width, height: size.height });
    }

    for (const s of project.scripts) {
      if (s.from !== 'ai') continue;
      const bad = violatesPolicy(scriptBody(s));
      if (bad) problems.push({ code: 'ai-script', text: `The AI's script "${s.name}" ${bad}, which AI scripts may not do.` });
    }
    const bytes = Object.values(files).reduce((n, b) => n + b.byteLength, 0);
    // Scripts are only parsed here, never run (scriptInfo would run their top level).
    for (const c of sapChecks(project, bytes, { parse: opts.parse ?? parseWithFunction })) if (c.level === 'error') problems.push({ code: 'feed-check', text: c.text });

    return done(project, manifest, photos);
  } catch (e) {
    problems.push({ code: 'game-js', file: 'game.js', text: `The game in game.js cannot be built: ${(e as Error).message}` });
    return done(project, null);
  }
}

/** The project game.js carries, and the mMiner version its first line names; null when it is not there. */
export function readProject(js: string): { project: Project; version: string | null } | null {
  const lines = js.split('\n', 2);
  const line = lines[1] ?? '';
  if (!line.startsWith(PROJECT_LINE) || !line.endsWith(';')) return null;
  let p: unknown;
  try { p = JSON.parse(line.slice(PROJECT_LINE.length, -1)); } catch { return null; }
  if (!looksLikeProject(p)) return null;
  const version = /made with mMiner (\S+), built for Swipe & Play\. \*\/$/.exec(lines[0] ?? '')?.[1] ?? null;
  return { project: p, version };
}

function looksLikeProject(p: unknown): p is Project {
  if (!p || typeof p !== 'object') return false;
  const o = p as Record<string, unknown>;
  const arr = (v: unknown) => Array.isArray(v);
  if (!arr(o.scenes) || !arr(o.assets) || !arr(o.scripts) || !arr(o.screens) || !arr(o.variables)) return false;
  if (!o.settings || typeof o.settings !== 'object') return false;
  const objects = (xs: unknown, key: string) => (xs as unknown[]).every((x) => !!x && typeof x === 'object' && arr((x as Record<string, unknown>)[key]));
  return objects(o.scenes, 'objects') && objects(o.scenes, 'rules') && objects(o.screens, 'elements')
    && (o.assets as unknown[]).every((a) => !!a && typeof a === 'object' && typeof (a as Record<string, unknown>).id === 'string' && !!(a as Record<string, unknown>).meta)
    && (o.scripts as unknown[]).every((s) => !!s && typeof s === 'object' && typeof (s as Record<string, unknown>).source === 'string');
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  if (a.byteLength !== b.byteLength) return false;
  for (let i = 0; i < a.byteLength; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** A picture's type and size from its first bytes (PNG, JPEG, WebP, GIF); null for anything else. */
export function imageSize(b: Uint8Array): { mime: string; width: number; height: number } | null {
  const n = b.byteLength;
  const u16be = (i: number) => (b[i] << 8) | b[i + 1];
  const u16le = (i: number) => b[i] | (b[i + 1] << 8);
  const u24le = (i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
  const u32be = (i: number) => ((b[i] << 24) >>> 0) + ((b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]);
  const ascii = (i: number, len: number) => String.fromCharCode(...b.subarray(i, i + len));
  const ok = (mime: string, width: number, height: number) => (width > 0 && height > 0 ? { mime, width, height } : null);
  if (n >= 24 && b[0] === 0x89 && ascii(1, 3) === 'PNG' && ascii(12, 4) === 'IHDR') return ok('image/png', u32be(16), u32be(20));
  if (n >= 10 && (ascii(0, 6) === 'GIF87a' || ascii(0, 6) === 'GIF89a')) return ok('image/gif', u16le(6), u16le(8));
  if (n >= 30 && ascii(0, 4) === 'RIFF' && ascii(8, 4) === 'WEBP') {
    const chunk = ascii(12, 4);
    if (chunk === 'VP8 ' && b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a) return ok('image/webp', u16le(26) & 0x3fff, u16le(28) & 0x3fff);
    if (chunk === 'VP8L' && b[20] === 0x2f) {
      return ok('image/webp', 1 + (((b[22] & 0x3f) << 8) | b[21]), 1 + (((b[24] & 0x0f) << 10) | (b[23] << 2) | ((b[22] & 0xc0) >> 6)));
    }
    if (chunk === 'VP8X') return ok('image/webp', 1 + u24le(24), 1 + u24le(27));
    return null;
  }
  if (n >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < n) {
      if (b[i] !== 0xff) return null;
      const m = b[i + 1];
      if (m === 0xff) { i++; continue; }                                      // fill byte
      if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) { i += 2; continue; } // no length
      if (m === 0xd9 || m === 0xda) return null;                              // no frame header before the image data
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return ok('image/jpeg', u16be(i + 7), u16be(i + 5));
      i += 2 + u16be(i + 2);
    }
  }
  return null;
}

interface GltfJson {
  images?: Array<{ uri?: string; bufferView?: number; mimeType?: string }>;
  bufferViews?: Array<{ buffer?: number; byteOffset?: number; byteLength?: number }>;
  buffers?: Array<{ uri?: string }>;
}

/** The pictures inside a glTF model (.glb, or .gltf with data: URIs); null when the model cannot be read. */
export function modelImages(bytes: Uint8Array): Uint8Array[] | null {
  let json: GltfJson;
  let bin: Uint8Array | undefined;
  try {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (bytes.byteLength >= 20 && dv.getUint32(0, true) === 0x46546c67) { // 'glTF'
      const jsonLen = dv.getUint32(12, true);
      if (dv.getUint32(16, true) !== 0x4e4f534a || 20 + jsonLen > bytes.byteLength) return null; // 'JSON'
      json = JSON.parse(strFromU8(bytes.subarray(20, 20 + jsonLen))) as GltfJson;
      const at = 20 + jsonLen;
      if (at + 8 <= bytes.byteLength && dv.getUint32(at + 4, true) === 0x004e4942) bin = bytes.subarray(at + 8, Math.min(bytes.byteLength, at + 8 + dv.getUint32(at, true))); // 'BIN\0'
    } else {
      json = JSON.parse(strFromU8(bytes)) as GltfJson;
    }
  } catch { return null; }
  if (!json || typeof json !== 'object') return null;
  const buffer = (i: number | undefined): Uint8Array | undefined => {
    const b = json.buffers?.[i ?? 0];
    if (b?.uri) return dataUri(b.uri);
    return (i ?? 0) === 0 ? bin : undefined;
  };
  const out: Uint8Array[] = [];
  for (const img of json.images ?? []) {
    if (img.uri) {
      // An outside file is not in the zip (the model shows without it); only a data: picture ships.
      const d = dataUri(img.uri);
      if (d) out.push(d);
      continue;
    }
    const view = json.bufferViews?.[img.bufferView ?? -1];
    const buf = view ? buffer(view.buffer) : undefined;
    if (!view || !buf) continue;
    const from = view.byteOffset ?? 0;
    const to = from + (view.byteLength ?? 0);
    if (from < 0 || to > buf.byteLength || to <= from) return null;
    out.push(buf.subarray(from, to));
  }
  return out;
}

function dataUri(uri: string): Uint8Array | undefined {
  const m = /^data:[^,]*;base64,(.*)$/s.exec(uri);
  if (!m) return undefined;
  try {
    const bin = atob(m[1]);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch { return undefined; }
}
