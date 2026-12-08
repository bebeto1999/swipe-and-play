/**
 * One-tap HTML export: one self-contained file with the project, its assets as data URLs and the
 * runtime bundle inline. `assembleHtml` is pure (tested); `buildHtml` gathers the parts in the studio.
 */
import { mediaBase } from '../library/media';
import type { Project } from '../core/schema';
import { clone } from '../core/defaults';
import type { BootOptions } from '../runtime/bridge';
import { getPlan } from '../core/plan';
import { collectAssetDataUrls, usedAssetIds } from './assets';
import { runtimeSource } from './runtime-source';
import { slugify } from './sizes';

export const MMINER_VERSION = '0.1.0';

export interface BundleParts {
  /** The runtime bundle text (public/runtime/mminer-runtime.js). */
  runtime: string;
  /** Asset id → data URL for every asset the game uses. */
  blobs: Record<string, string>;
  options: BootOptions;
  /** Data URL of the icon image, when the project has one. */
  iconDataUrl?: string;
}

export interface BuiltHtml { html: string; bytes: number; warnings: string[]; filename: string }

const LINE_SEP = String.fromCharCode(0x2028);
const PARA_SEP = String.fromCharCode(0x2029);

/** JSON that is safe inside a <script> block: no `<`, no line separators. */
export function jsonForScript(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .split(LINE_SEP).join('\\u2028')
    .split(PARA_SEP).join('\\u2029');
}

/** Script text that cannot close its own <script> block early. */
export function escapeScriptText(js: string): string {
  return js.replace(/<\/script/gi, (m) => `<\\/${m.slice(2)}`);
}

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

/** The amber cube as a tiny SVG favicon, for games without an icon. */
export const DEFAULT_ICON_SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="18" fill="#F2B33D"/><g fill="none" stroke="#14161B" stroke-width="3.3" stroke-linejoin="round" stroke-linecap="round" transform="translate(14 14) scale(1.5)"><path d="M12 2l9 5v10l-9 5-9-5V7z"/><path d="M12 12l9-5M12 12v10M12 12L3 7"/></g></svg>';
export const DEFAULT_ICON_DATA_URL = `data:image/svg+xml,${encodeURIComponent(DEFAULT_ICON_SVG)}`;

/** Builds the HTML text from its parts. Pure. */
export function assembleHtml(project: Project, parts: BundleParts): string {
  const title = escapeHtml(project.name || 'Game');
  const icon = parts.iconDataUrl || DEFAULT_ICON_DATA_URL;
  const head = [
    '<!doctype html>',
    '<html lang="en">',
    '<head>',
    '<meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover, maximum-scale=1, user-scalable=no">',
    '<meta name="theme-color" content="#14161B">',
    '<meta name="mobile-web-app-capable" content="yes">',
    '<meta name="apple-mobile-web-app-capable" content="yes">',
    '<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">',
    `<meta name="apple-mobile-web-app-title" content="${title}">`,
    `<meta name="generator" content="mMiner ${MMINER_VERSION}">`,
    `<title>${title}</title>`,
    `<link rel="icon" href="${icon}">`,
    `<link rel="apple-touch-icon" href="${icon}">`,
    '<style>html,body{height:100%;margin:0;background:#14161B;color:#F2F3F5;overflow:hidden;overscroll-behavior:none;-webkit-tap-highlight-color:transparent}</style>',
    '</head>',
    '<body>',
    '<noscript>This game needs JavaScript.</noscript>',
  ].join('\n');
  const data = `<script>window.__MMINER_PROJECT__=${jsonForScript(project)};window.__MMINER_OPTIONS__=${jsonForScript(parts.options)};window.__MMINER_BLOBS__=${jsonForScript(parts.blobs)}</script>`;
  const runtime = `<script>${escapeScriptText(parts.runtime)}</script>`;
  return `${head}\n${data}\n${runtime}\n</body>\n</html>\n`;
}

/** The project as it ships: the free plan always shows the splash. */
export function projectForExport(project: Project, plan = getPlan()): Project {
  const p = clone(project);
  if (plan === 'free') { p.settings.splash = true; p.settings.storePackage = false; }
  return p;
}

export function exportOptions(project: Project, plan = getPlan()): BootOptions {
  const o: BootOptions = { splash: project.settings.splash || plan === 'free' };
  if (project.settings.quality.mode === 'fixed') o.quality = project.settings.quality.tier;
  return o;
}

export function needsDraco(project: Project): boolean {
  const used = usedAssetIds(project);
  return project.assets.some((a) => a.kind === 'model' && used.has(a.id) && !!a.meta?.draco);
}

function bytesToBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

async function fetchDataUrl(url: string, mime: string): Promise<string | null> {
  try {
    const r = await fetch(url, { cache: 'force-cache' });
    if (!r.ok) return null;
    const ct = r.headers.get('content-type') ?? '';
    if (ct.includes('text/html')) return null; // SPA fallback page, not the file
    return `data:${mime};base64,${bytesToBase64(new Uint8Array(await r.arrayBuffer()))}`;
  } catch { return null; }
}

/** Draco decoder files from the media folder (draco/), as data URLs; null when the folder is missing. */
export async function dracoDataUrls(): Promise<{ jsUrl: string; wasmUrl: string } | null> {
  const base = mediaBase();
  const [js, wasm] = await Promise.all([
    fetchDataUrl(`${base}draco/draco_decoder_gltf.js`, 'text/javascript'),
    fetchDataUrl(`${base}draco/draco_decoder_gltf.wasm`, 'application/wasm'),
  ]);
  return js && wasm ? { jsUrl: js, wasmUrl: wasm } : null;
}

/** Gathers the runtime, assets and options and builds the file. */
export async function buildHtml(project: Project): Promise<BuiltHtml> {
  const warnings: string[] = [];
  const plan = getPlan();
  const shipped = projectForExport(project, plan);
  const [runtime, blobs] = await Promise.all([runtimeSource(), collectAssetDataUrls(shipped, true)]);
  const options = exportOptions(shipped, plan);
  if (needsDraco(shipped)) {
    const draco = await dracoDataUrls();
    if (draco) options.draco = draco;
    else warnings.push('A model needs the Draco decoder and public/draco/ is missing: compressed models will not open.');
  }
  const iconId = shipped.settings.icon;
  const iconDataUrl = iconId ? blobs[iconId] : undefined;
  if (iconId && !iconDataUrl) warnings.push('The icon file could not be read; the default icon is used.');
  const html = assembleHtml(shipped, { runtime, blobs, options, iconDataUrl });
  return { html, bytes: new Blob([html]).size, warnings, filename: `${slugify(project.name)}.html` };
}

/** A Blob from raw bytes (copies, so any typed-array view works). */
export function bytesToBlob(bytes: Uint8Array, type: string): Blob {
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return new Blob([copy], { type });
}

/** Hands a file to the browser's download. */
export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { a.remove(); URL.revokeObjectURL(url); }, 4000);
}
