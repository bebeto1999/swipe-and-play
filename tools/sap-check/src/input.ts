import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, extname, join, relative, resolve } from 'node:path';
import { readZip, ZipError } from './zip';

/**
 * What the developer handed the checker (step 40): an HTML5 build (a folder with an `index.html`, or a
 * zip of one), or something the feed cannot run. Three tiers on the board: a web game with source (the
 * AI integration agent, a later build), a web build without source (Godot, Unity WebGL, Construct...:
 * checked and wrapped as is, tagged handle mode when it needs vertical swipes), and native games, which
 * are not supported: they get the "export to the web first" guidance.
 */
export type NativeKind = 'windows' | 'android' | 'ios' | 'macos' | 'linux' | 'unity-project' | 'unity-desktop' | 'godot-project' | 'godot-desktop' | 'construct-project' | 'gamemaker-project';

export interface Html5Build {
  kind: 'html5';
  /** The folder served as the build (an unpacked zip lives in a temp folder until `dispose`). */
  dir: string;
  /** What was given: a folder or a zip. */
  from: 'folder' | 'zip';
  /** The given path. */
  path: string;
  files: number;
  bytes: number;
  /** The engine the files look made with, when one is recognised (information only). */
  engine: string | null;
  /** The SDK version a `sap-sdk.js` in the build declares, when it has one. */
  sdk: string | null;
  dispose(): void;
}

export interface NativeBuild {
  kind: 'native';
  what: NativeKind;
  path: string;
  /** The file or folder that gave it away. */
  evidence: string;
  guidance: string;
}

export interface UnknownBuild {
  kind: 'unknown';
  path: string;
  reason: string;
}

export type BuildInput = Html5Build | NativeBuild | UnknownBuild;

const NATIVE_FILES: ReadonlyArray<[RegExp, NativeKind]> = [
  [/\.(exe|msi|msix|appx)$/i, 'windows'],
  [/\.(apk|aab|xapk)$/i, 'android'],
  [/\.ipa$/i, 'ios'],
  [/\.(dmg|pkg)$/i, 'macos'],
  [/\.(x86_64|x86|appimage|deb|rpm)$/i, 'linux'],
  [/\.c3p$/i, 'construct-project'],
  [/\.yyp$/i, 'gamemaker-project'],
];

const EXPORTS: Record<NativeKind, string> = {
  windows: 'a Windows program',
  android: 'an Android app',
  ios: 'an iPhone app',
  macos: 'a Mac app',
  linux: 'a Linux program',
  'unity-project': 'a Unity project (no WebGL build in it)',
  'unity-desktop': 'a Unity desktop build',
  'godot-project': 'a Godot project (no web export in it)',
  'godot-desktop': 'a Godot desktop export',
  'construct-project': 'a Construct project file',
  'gamemaker-project': 'a GameMaker project',
};

/** The guidance for a native game: what it is and how to make the web build the checker takes. */
export function nativeGuidance(what: NativeKind): string {
  return [
    `This is ${EXPORTS[what]}, not an HTML5 build: Swipe And Play runs games in a browser frame, so native games are not supported. Export it to the web first, then check that folder (or a zip of it):`,
    '- Unity: File > Build Settings > WebGL (Compression Format: Disabled or with Decompression Fallback).',
    '- Godot: Project > Export > Web (single-threaded, no SharedArrayBuffer).',
    '- Construct 3: Menu > Export > Web (HTML5).',
    '- GameMaker: the HTML5 or GX.games target.',
    '- Defold: Project > Bundle > HTML5. Phaser, PixiJS, PlayCanvas, Cocos: the build folder with its index.html.',
    'The web build must start from an index.html at its root; docs/sdk.md says what else the checker looks at.',
  ].join('\n');
}

const MAX_SCAN = 20_000;

interface Listing {
  files: string[]; // relative, `/`-separated
  bytes: number;
}

function list(dir: string): Listing {
  const files: string[] = [];
  let bytes = 0;
  const walk = (at: string) => {
    for (const name of readdirSync(at)) {
      if (files.length >= MAX_SCAN) return;
      const path = join(at, name);
      const stat = statSync(path);
      if (stat.isDirectory()) walk(path);
      else if (stat.isFile()) {
        files.push(relative(dir, path).replace(/\\/g, '/'));
        bytes += stat.size;
      }
    }
  };
  walk(dir);
  return { files: files.sort(), bytes };
}

/** A native kind from a folder's files, or null. */
function nativeIn(files: ReadonlyArray<string>, hasHtml: boolean): { what: NativeKind; evidence: string } | null {
  const top = (name: string) => files.find((f) => f === name || f.startsWith(`${name}/`));
  if (!hasHtml && top('ProjectSettings') && top('Assets')) return { what: 'unity-project', evidence: 'Assets/ and ProjectSettings/' };
  if (!hasHtml && files.includes('project.godot')) return { what: 'godot-project', evidence: 'project.godot' };
  for (const file of files) for (const [pattern, what] of NATIVE_FILES) if (pattern.test(file) && !hasHtml) return { what, evidence: file };
  if (!hasHtml && files.some((f) => /(^|\/)UnityPlayer\.(dll|so|dylib)$/.test(f))) return { what: 'unity-desktop', evidence: files.find((f) => /UnityPlayer\./.test(f)) ?? '' };
  if (!hasHtml && files.some((f) => f.endsWith('.pck'))) return { what: 'godot-desktop', evidence: files.find((f) => f.endsWith('.pck')) ?? '' };
  return null;
}

/** The engine a web build looks made with (information for the report). */
export function engineOf(files: ReadonlyArray<string>, read: (file: string) => string): string | null {
  const has = (pattern: RegExp) => files.some((f) => pattern.test(f));
  if (has(/(^|\/)Build\/[^/]+\.loader\.js$/) || has(/UnityLoader\.js$/) || has(/\.unityweb$/)) return 'Unity WebGL';
  if (has(/\.pck$/) && has(/\.wasm$/)) return 'Godot (web export)';
  if (has(/(^|\/)c3runtime\.js$/) || has(/(^|\/)scripts\/c3main\.js$/) || has(/(^|\/)c2runtime\.js$/)) return 'Construct';
  if (has(/(^|\/)html5game\//)) return 'GameMaker';
  if (has(/(^|\/)dmloader\.js$/)) return 'Defold';
  if (has(/playcanvas[^/]*\.js$/)) return 'PlayCanvas';
  if (has(/phaser[^/]*\.js$/i)) return 'Phaser';
  if (has(/cocos2d-js[^/]*\.js$/) || has(/(^|\/)cocos-js\//)) return 'Cocos';
  const html = files.includes('index.html') ? read('index.html') : '';
  if (/phaser/i.test(html)) return 'Phaser';
  if (/pixi(\.min)?\.js/i.test(html)) return 'PixiJS';
  return null;
}

/** The version a `sap-sdk.js` copy in the build declares (its banner), or null. */
export function sdkOf(files: ReadonlyArray<string>, read: (file: string) => string): string | null {
  const file = files.find((f) => /(^|\/)sap-sdk(\.min)?\.m?js$/.test(f));
  if (!file) return null;
  return /@sap\/sdk (\d+\.\d+\.\d+)/.exec(read(file))?.[1] ?? 'unknown version';
}

/**
 * Looks at a folder, a zip or a single file. A zip is unpacked (safely, `zip.ts`) into a fresh temp
 * folder; a folder whose only content is one sub-folder (a zip's usual wrapper) is entered.
 */
export function readBuild(given: string): BuildInput {
  const path = resolve(given);
  let stat;
  try {
    stat = statSync(path);
  } catch {
    return { kind: 'unknown', path, reason: `${given} does not exist` };
  }
  if (stat.isFile()) {
    if (/\.zip$/i.test(path)) return unzipBuild(path);
    for (const [pattern, what] of NATIVE_FILES) if (pattern.test(path)) return { kind: 'native', what, path, evidence: basename(path), guidance: nativeGuidance(what) };
    if (/\.html?$/i.test(path)) {
      if (basename(path).toLowerCase() === 'index.html') return folderBuild(dirname(path), path, 'folder', () => undefined);
      return { kind: 'unknown', path, reason: 'give the build folder (with its index.html) or a zip of it, not a single page' };
    }
    return { kind: 'unknown', path, reason: `${basename(path)} is not a build: give the build folder, a zip of it, or the native file (${extname(path) || 'no extension'})` };
  }
  return folderBuild(path, path, 'folder', () => undefined);
}

function unzipBuild(path: string): BuildInput {
  let entries;
  try {
    entries = readZip(readFileSync(path));
  } catch (error) {
    return { kind: 'unknown', path, reason: error instanceof ZipError ? error.message : `the zip cannot be read: ${String(error)}` };
  }
  const dir = mkdtempSync(join(tmpdir(), 'sap-check-'));
  for (const entry of entries) {
    const target = resolve(dir, entry.name);
    if (!target.startsWith(dir)) continue; // safeEntryName already refused it; belt and braces
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, entry.data);
  }
  return folderBuild(dir, path, 'zip', () => rmSync(dir, { recursive: true, force: true }));
}

function folderBuild(dir: string, path: string, from: 'folder' | 'zip', dispose: () => void): BuildInput {
  let root = dir;
  let listing = list(root);
  // A zip of a folder: one sub-folder and nothing else at the top.
  const tops = new Set(listing.files.map((f) => f.split('/')[0]));
  if (!listing.files.includes('index.html') && tops.size === 1) {
    const only = [...tops][0] ?? '';
    if (listing.files.every((f) => f.startsWith(`${only}/`))) {
      root = join(dir, only);
      listing = list(root);
    }
  }
  const hasHtml = listing.files.includes('index.html');
  const native = nativeIn(listing.files, hasHtml);
  if (native) {
    dispose();
    return { kind: 'native', what: native.what, path, evidence: native.evidence, guidance: nativeGuidance(native.what) };
  }
  if (!hasHtml) {
    dispose();
    const pages = listing.files.filter((f) => /\.html?$/i.test(f));
    const reason = listing.files.length === 0 ? 'the folder is empty' : pages.length ? `no index.html at the build's root (found ${pages.slice(0, 3).join(', ')}): the feed opens /builds/<id>/, so the page must be index.html` : 'no index.html: this is not an HTML5 build';
    return { kind: 'unknown', path, reason };
  }
  const read = (file: string) => {
    try {
      return readFileSync(join(root, file), 'utf8');
    } catch {
      return '';
    }
  };
  return { kind: 'html5', dir: root, from, path, files: listing.files.length, bytes: listing.bytes, engine: engineOf(listing.files, read), sdk: sdkOf(listing.files, read), dispose };
}

/** A catalog-style id from a folder or file name (`My Game_v2.zip` → `my-game-v2`). */
export function idFrom(path: string): string {
  const name = basename(path).replace(/\.(zip|html?)$/i, '');
  const id = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 40);
  return /^[a-z]/.test(id) ? id : `game-${id || 'build'}`.slice(0, 40).replace(/-+$/, '');
}
