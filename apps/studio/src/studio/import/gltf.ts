/**
 * Pure helpers for the import pipeline: glTF/GLB header parsing, file-name hints, formatting.
 * No DOM here so they can run in tests and in a worker.
 */

import { t } from '@sap/shared/i18n';
import { tn } from '@sap/shared/i18n';

export interface GltfSummary {
  /** Uses KHR_draco_mesh_compression: needs the Draco decoder at load time. */
  draco: boolean;
  meshes: number;
  primitives: number;
  /** Triangle count derived from accessor counts (0 when it cannot be told). */
  triangles: number;
  textures: number;
  images: number;
  animations: number;
  /** Has skins: a rigged model. */
  skinned: boolean;
  /** Points at buffers or images outside the file (not bundled by mMiner). */
  external: boolean;
  generator?: string;
}

const GLB_MAGIC = 0x46546c67; // 'glTF' little-endian
const CHUNK_JSON = 0x4e4f534a; // 'JSON'

/** True when the buffer starts with the GLB magic. */
export function isGlb(buf: ArrayBuffer): boolean {
  if (buf.byteLength < 12) return false;
  return new DataView(buf).getUint32(0, true) === GLB_MAGIC;
}

/**
 * Reads the JSON chunk of a GLB (12-byte header, then chunks of [length, type, data]).
 * Returns null for anything that is not a GLB 2 with a JSON chunk.
 */
export function parseGlbJson(buf: ArrayBuffer): Record<string, unknown> | null {
  if (buf.byteLength < 20) return null;
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== GLB_MAGIC) return null;
  const version = dv.getUint32(4, true);
  if (version !== 2) return null;
  const total = Math.min(dv.getUint32(8, true), buf.byteLength);
  let off = 12;
  while (off + 8 <= total) {
    const len = dv.getUint32(off, true);
    const type = dv.getUint32(off + 4, true);
    if (type === CHUNK_JSON) {
      const bytes = new Uint8Array(buf, off + 8, Math.max(0, Math.min(len, total - off - 8)));
      try {
        const json = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
        return json && typeof json === 'object' ? json as Record<string, unknown> : null;
      } catch { return null; }
    }
    const pad = len % 4 ? 4 - (len % 4) : 0;
    off += 8 + len + pad;
  }
  return null;
}

/** Parses a .gltf (JSON text) document; null when it is not glTF. */
export function parseGltfText(text: string): Record<string, unknown> | null {
  try {
    const json = JSON.parse(text) as unknown;
    if (!json || typeof json !== 'object') return null;
    const asset = (json as Record<string, unknown>).asset as { version?: unknown } | undefined;
    return asset && typeof asset === 'object' && 'version' in asset ? json as Record<string, unknown> : null;
  } catch { return null; }
}

type AnyRec = Record<string, unknown>;
const list = (json: AnyRec, key: string): AnyRec[] => Array.isArray(json[key]) ? (json[key] as unknown[]).filter((x): x is AnyRec => !!x && typeof x === 'object') : [];
const strings = (v: unknown): string[] => Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];

/** What the model contains, from its JSON alone (cheap, no decoding). */
export function summarizeGltf(json: Record<string, unknown>): GltfSummary {
  const ext = [...strings(json.extensionsUsed), ...strings(json.extensionsRequired)];
  const draco = ext.includes('KHR_draco_mesh_compression');
  const meshes = list(json, 'meshes');
  const accessors = list(json, 'accessors');
  let primitives = 0;
  let triangles = 0;
  for (const m of meshes) {
    const prims = Array.isArray(m.primitives) ? (m.primitives as AnyRec[]) : [];
    for (const p of prims) {
      if (!p || typeof p !== 'object') continue;
      primitives++;
      const mode = typeof p.mode === 'number' ? p.mode : 4;
      const attrs = (p.attributes ?? {}) as AnyRec;
      const idx = typeof p.indices === 'number' ? accessors[p.indices] : undefined;
      const pos = typeof attrs.POSITION === 'number' ? accessors[attrs.POSITION] : undefined;
      const count = typeof idx?.count === 'number' ? idx.count : typeof pos?.count === 'number' ? pos.count : undefined;
      if (typeof count === 'number') {
        if (mode === 4) triangles += Math.floor(count / 3);
        else if (mode === 5 || mode === 6) triangles += Math.max(0, count - 2);
      }
    }
  }
  const externalUri = (o: AnyRec) => typeof o.uri === 'string' && !(o.uri as string).startsWith('data:');
  const external = list(json, 'buffers').some(externalUri) || list(json, 'images').some(externalUri);
  const assetInfo = (json.asset ?? {}) as AnyRec;
  return {
    draco, meshes: meshes.length, primitives, triangles,
    textures: list(json, 'textures').length, images: list(json, 'images').length,
    animations: list(json, 'animations').length, skinned: list(json, 'skins').length > 0,
    external, generator: typeof assetInfo.generator === 'string' ? assetInfo.generator : undefined,
  };
}

/**
 * A grid hint in a file name: `hero_4x1.png`, `coin-8x2.webp`, `run 6x1.png` → cols × rows.
 * The token must stand on its own (separated by _ - space or the extension).
 */
export function gridHintFromName(name: string): { cols: number; rows: number } | null {
  const m = /(?:^|[_\-\s.])(\d{1,3})x(\d{1,3})(?=$|[_\-\s.])/i.exec(name);
  if (!m) return null;
  const cols = parseInt(m[1], 10), rows = parseInt(m[2], 10);
  if (!(cols >= 1 && rows >= 1) || cols * rows < 2 || cols > 256 || rows > 256) return null;
  return { cols, rows };
}

/** File name without its extension. */
export function stripExtension(name: string): string {
  const i = name.lastIndexOf('.');
  if (i <= 0 || name.length - i > 6) return name;
  return name.slice(0, i);
}

/** A readable asset name from a file name: no extension, no grid hint, no underscores. */
export function cleanName(fileName: string): string {
  let n = stripExtension(fileName.split(/[\\/]/).pop() ?? fileName);
  if (/^\.[a-z0-9]{1,5}$/i.test(n)) n = ''; // ".png": only an extension
  n = n.replace(/(?:^|[_\-\s.])\d{1,3}x\d{1,3}(?=$|[_\-\s.])/i, '');
  n = n.replace(/[_\-]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!n) return t('Import');
  return n[0].toUpperCase() + n.slice(1);
}

export type ImportKind = 'image' | 'audio' | 'model' | 'json';

const IMAGE_EXT = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp', 'avif']);
const AUDIO_EXT = new Set(['mp3', 'ogg', 'oga', 'wav', 'm4a', 'aac', 'flac', 'weba', 'opus']);
const MODEL_EXT = new Set(['glb', 'gltf']);

export function extensionOf(name: string): string {
  const i = name.lastIndexOf('.');
  return i < 0 ? '' : name.slice(i + 1).toLowerCase();
}

/** Which importer handles a file, from its mime type or extension. */
export function kindForFile(file: { name: string; type?: string }): ImportKind | null {
  const ext = extensionOf(file.name);
  if (MODEL_EXT.has(ext)) return 'model';
  const mime = (file.type ?? '').toLowerCase();
  if (mime.startsWith('image/')) return 'image';
  if (mime.startsWith('audio/')) return 'audio';
  if (IMAGE_EXT.has(ext)) return 'image';
  if (AUDIO_EXT.has(ext)) return 'audio';
  if (ext === 'json' || mime === 'application/json') return 'json';
  return null;
}

export function mimeForExtension(ext: string): string {
  switch (ext) {
    case 'png': return 'image/png'; case 'jpg': case 'jpeg': return 'image/jpeg'; case 'webp': return 'image/webp'; case 'gif': return 'image/gif'; case 'avif': return 'image/avif'; case 'bmp': return 'image/bmp';
    case 'mp3': return 'audio/mpeg'; case 'ogg': case 'oga': return 'audio/ogg'; case 'wav': return 'audio/wav'; case 'm4a': return 'audio/mp4'; case 'aac': return 'audio/aac'; case 'flac': return 'audio/flac'; case 'weba': return 'audio/webm'; case 'opus': return 'audio/opus';
    case 'glb': return 'model/gltf-binary'; case 'gltf': return 'model/gltf+json';
    default: return 'application/octet-stream';
  }
}

/** "0 MB", "48 KB", "1.2 MB": what an asset adds to an export. */
export function formatBytes(n: number): string {
  if (!n || n <= 0) return '0 MB';
  if (n < 1024) return `${n} B`;
  if (n < 100 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  const mb = n / (1024 * 1024);
  return `${mb < 10 ? mb.toFixed(1) : Math.round(mb).toString()} MB`;
}

/** A plain-words line for a model's meta (draco, rigged, triangles). */
export function describeModelMeta(meta: Record<string, unknown>): string {
  const parts: string[] = [];
  if (meta.draco) parts.push('compressed');
  if (meta.skinned) parts.push('rigged');
  if (typeof meta.animations === 'number' && meta.animations > 0) parts.push(tn(meta.animations, '{n} animation', '{n} animations'));
  if (typeof meta.triangles === 'number' && meta.triangles > 0) parts.push(`${meta.triangles >= 1000 ? `${Math.round(meta.triangles / 1000)}k` : meta.triangles} triangles`);
  if (meta.external) parts.push(t('needs outside files'));
  return parts.join(' · ');
}
