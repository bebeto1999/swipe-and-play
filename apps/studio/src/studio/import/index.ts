/**
 * Import pipeline: files from the phone become project assets with a blob in IndexedDB.
 *
 * - images: downscaled to 2048 px on the long side when bigger, stored as PNG/WebP; a grid hint in
 *   the name (`run_4x1.png`) or the post-import question makes a sprite sheet.
 * - audio: stored as is; the length is read when that is cheap.
 * - .glb / .gltf: stored as is; the JSON chunk is read for mesh counts and outside files. Draco-compressed
 *   files are refused (their decoder needs workers, which the game feed does not allow).
 *
 * Blob keys are `${projectId}/${asset.id}`; `bytes` is what the asset adds to an export.
 */
import { t as tr, tn } from '@sap/shared/i18n';
import type { Asset, Project } from '@sap/mminer/core/schema';
import { newAsset } from '@sap/mminer/core/defaults';
import { blobUrl, deleteBlob, forgetBlobUrl, putBlob } from '@sap/mminer/storage/db';
import { forgetAssetCache } from '@sap/mminer/export/assets';
import { OWN_PICTURE_LIMIT, OWN_PICTURES_FULL, ownPictures } from '@sap/mminer/export/own-pictures';
import { project as projectSignal, update, upsertAsset } from '../store';
import {
  cleanName, extensionOf, gridHintFromName, isGlb, kindForFile, mimeForExtension, parseGlbJson, parseGltfText, summarizeGltf,
} from './gltf';

export * from './gltf';

export const MAX_IMAGE_SIDE = 2048;

export interface ImportOptions {
  /** Called with plain-words warnings (outside files, unknown types) so the screen can toast them. */
  warn?: (text: string) => void;
  /** Long-side limit for images (default 2048). */
  maxSide?: number;
}

/** How many more pictures and models of their own the open game can take (the feed checks each one). */
export function ownPictureRoom(): number {
  const p = projectSignal.value;
  return p ? OWN_PICTURE_LIMIT - ownPictures(p).length : Infinity;
}

/** Imports every file, adds each asset to the project, and returns the assets that made it. */
export async function importFiles(files: File[], projectId: string, opts: ImportOptions = {}): Promise<Asset[]> {
  const out: Asset[] = [];
  const full: string[] = [];
  for (const f of files) {
    try {
      // Pictures and models past the feed's limit stay out (sounds do not count).
      if (kindForFile(f) !== 'audio' && ownPictureRoom() <= 0) { full.push(f.name); continue; }
      const a = await importFile(f, projectId, opts);
      if (a) { upsertAsset(a); out.push(a); }
    } catch (e) {
      opts.warn?.(tr`Could not import ${f.name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  if (full.length) opts.warn?.(`${full.length === 1 ? tr`${full[0]} was not added.` : tn(full.length, '{n} file was not added.', '{n} files were not added.')} ${tr(OWN_PICTURES_FULL)}`);
  return out;
}

/** Imports one file into a stored blob + Asset (not yet added to the project). */
export async function importFile(file: File, projectId: string, opts: ImportOptions = {}): Promise<Asset | null> {
  switch (kindForFile(file)) {
    case 'image': return importImage(file, projectId, opts);
    case 'audio': return importAudio(file, projectId);
    case 'model': return importModel(file, projectId, opts);
    case 'json': return importJson(file, projectId, opts);
    default:
      opts.warn?.(tr`${file.name} is not a file mMiner can use. Images, audio, .glb and .gltf work.`);
      return null;
  }
}

// ---------- images ----------

interface Decoded { source: CanvasImageSource; width: number; height: number; close(): void }

async function decodeImage(file: Blob): Promise<Decoded> {
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file);
      return { source: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() };
    } catch { /* fall back to an <img> */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = () => reject(new Error(tr('not an image the browser can read')));
      i.src = url;
    });
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => URL.revokeObjectURL(url) };
  } catch (e) { URL.revokeObjectURL(url); throw e; }
}

function canvasToBlob(c: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(b) : reject(new Error(tr('could not encode the image')))), type, quality));
}

async function importImage(file: File, projectId: string, opts: ImportOptions): Promise<Asset> {
  const maxSide = opts.maxSide ?? MAX_IMAGE_SIDE;
  const img = await decodeImage(file);
  let { width, height } = img;
  let blob: Blob = file;
  let mime = file.type || mimeForExtension(extensionOf(file.name));
  const meta: Record<string, unknown> = {};
  const longest = Math.max(width, height);
  if (longest > maxSide) {
    const k = maxSide / longest;
    const w = Math.max(1, Math.round(width * k)), h = Math.max(1, Math.round(height * k));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error(tr('no canvas'));
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img.source, 0, 0, w, h);
    const keepPng = /png|gif|bmp/i.test(mime);
    blob = keepPng ? await canvasToBlob(c, 'image/png') : await canvasToBlob(c, 'image/webp', 0.9);
    // No WebP encoder here (every iPhone): a photo has nothing see-through and goes as JPEG, a tenth of its PNG; anything else as PNG.
    if (!keepPng && blob.type !== 'image/webp') blob = /jpe?g|hei[cf]/i.test(`${mime} ${file.name}`) ? await canvasToBlob(c, 'image/jpeg', 0.88) : await canvasToBlob(c, 'image/png');
    mime = blob.type || 'image/png';
    meta.downscaledFrom = [width, height];
    width = w; height = h;
  }
  img.close();
  meta.width = width;
  meta.height = height;
  const asset = newAsset(cleanName(file.name), 'image', 'import', blob.size, meta);
  asset.mime = mime;
  const grid = gridHintFromName(file.name);
  if (grid) applySheetMeta(asset, grid.cols, grid.rows);
  asset.blobKey = `${projectId}/${asset.id}`;
  await putBlob(asset.blobKey, blob);
  return asset;
}

/** Turns an image asset's meta into a sprite-sheet grid (mutates and returns the asset). */
export function applySheetMeta(asset: Asset, cols: number, rows = 1): Asset {
  const w = Number(asset.meta.width) || 0, h = Number(asset.meta.height) || 0;
  cols = Math.max(1, Math.round(cols)); rows = Math.max(1, Math.round(rows));
  asset.kind = 'spritesheet';
  asset.meta = {
    ...asset.meta, cols, rows, frames: cols * rows, fps: Number(asset.meta.fps) || 8,
    frameWidth: w ? Math.floor(w / cols) : undefined, frameHeight: h ? Math.floor(h / rows) : undefined,
  };
  return asset;
}

/** The post-import answer "yes, it is a sprite sheet with N frames across": updates the project. */
export function markAsSpriteSheet(asset: Asset, cols: number, rows = 1): Asset {
  const a = applySheetMeta({ ...asset, meta: { ...asset.meta } }, cols, rows);
  upsertAsset(a);
  return a;
}

/** Back to a plain image. */
export function markAsImage(asset: Asset): Asset {
  const meta = { ...asset.meta };
  delete meta.cols; delete meta.rows; delete meta.frames; delete meta.fps; delete meta.frameWidth; delete meta.frameHeight;
  const a: Asset = { ...asset, kind: 'image', meta };
  upsertAsset(a);
  return a;
}

// ---------- audio ----------

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error('timeout')), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, (e) => { clearTimeout(t); reject(e); });
  });
}

async function audioSeconds(file: Blob): Promise<number | undefined> {
  if (file.size > 12 * 1024 * 1024) return undefined; // decoding a big file is not cheap
  const w = window as unknown as { OfflineAudioContext?: typeof OfflineAudioContext; webkitOfflineAudioContext?: typeof OfflineAudioContext };
  const AC = w.OfflineAudioContext || w.webkitOfflineAudioContext;
  if (!AC) return undefined;
  const ctx = new AC(1, 1, 44100);
  const buf = await file.arrayBuffer();
  const decoded = await withTimeout(ctx.decodeAudioData(buf), 5000);
  return decoded.duration;
}

async function importAudio(file: File, projectId: string): Promise<Asset> {
  const meta: Record<string, unknown> = {};
  try {
    const s = await audioSeconds(file);
    if (s && Number.isFinite(s)) meta.seconds = Math.round(s * 10) / 10;
  } catch { /* unknown length: fine */ }
  const asset = newAsset(cleanName(file.name), 'audio', 'import', file.size, meta);
  asset.mime = file.type || mimeForExtension(extensionOf(file.name));
  asset.blobKey = `${projectId}/${asset.id}`;
  await putBlob(asset.blobKey, file);
  return asset;
}

// ---------- models ----------

async function importModel(file: File, projectId: string, opts: ImportOptions, jsonText?: string): Promise<Asset | null> {
  const buf = jsonText === undefined ? await file.arrayBuffer() : null;
  const binary = buf ? isGlb(buf) : false;
  let json: Record<string, unknown> | null = null;
  if (buf && binary) json = parseGlbJson(buf);
  else json = parseGltfText(jsonText ?? new TextDecoder().decode(buf ?? new ArrayBuffer(0)));
  const meta: Record<string, unknown> = { format: binary ? 'glb' : 'gltf' };
  if (json) {
    const s = summarizeGltf(json);
    // Draco needs decoder workers, which the game feed and its play page do not allow: refuse it here, at the door.
    if (s.draco) {
      opts.warn?.(tr`${file.name} is compressed with Draco, which games can't open in the feed. Export it again without Draco compression (in Blender: glTF export, Compression off) and import that file.`);
      return null;
    }
    Object.assign(meta, s);
    if (s.external) opts.warn?.(tr`${file.name} points at files outside itself (textures or buffers). Those are not bundled: a .glb with everything inside works best.`);
  } else {
    meta.unparsed = true;
    opts.warn?.(tr`${file.name} could not be read as glTF. It is stored anyway; if it does not show, re-export it as a .glb.`);
  }
  const asset = newAsset(cleanName(file.name), 'model', 'import', file.size, meta);
  asset.mime = binary ? 'model/gltf-binary' : 'model/gltf+json';
  asset.blobKey = `${projectId}/${asset.id}`;
  await putBlob(asset.blobKey, file);
  return asset;
}

async function importJson(file: File, projectId: string, opts: ImportOptions): Promise<Asset | null> {
  const text = await file.text();
  if (parseGltfText(text)) return importModel(file, projectId, opts, text);
  let json: unknown = null;
  try { json = JSON.parse(text); } catch { /* not JSON */ }
  if (json && typeof json === 'object' && 'frames' in (json as Record<string, unknown>)) {
    opts.warn?.(tr`${file.name} describes a sprite sheet. Import the sheet image itself and name it like hero_8x1.png so mMiner knows the grid.`);
  } else {
    opts.warn?.(tr`${file.name} is a JSON file mMiner does not know what to do with.`);
  }
  return null;
}

// ---------- using and removing assets ----------

/** A URL the browser can show or load for this asset (blob: for imports, meta.url otherwise). */
export async function assetUrl(asset: Asset): Promise<string | undefined> {
  if (asset.blobKey) return blobUrl(asset.blobKey);
  return typeof asset.meta.url === 'string' ? asset.meta.url : undefined;
}

/** Where an asset is used: object names with their scene, screens, the game icon. */
export function assetUsage(p: Project, assetId: string): string[] {
  const out: string[] = [];
  for (const s of p.scenes) for (const o of s.objects) {
    const refs = [o.render?.asset, o.render?.material?.texture, o.render?.material?.shader, o.sprite?.asset, o.sound?.asset, o.character?.asset, o.character?.face];
    if (refs.includes(assetId)) out.push(p.scenes.length > 1 ? `${o.name} (${s.name})` : o.name);
  }
  for (const sc of p.screens) if (sc.elements.some((e) => e.image === assetId)) out.push(`screen ${sc.name}`);
  if (p.settings.icon === assetId) out.push(tr('the game icon'));
  return out;
}

function clearReferences(d: Project, assetId: string) {
  for (const s of d.scenes) for (const o of s.objects) {
    if (o.render?.asset === assetId) o.render.asset = undefined;
    if (o.render?.material?.texture === assetId) o.render.material.texture = undefined;
    if (o.render?.material?.shader === assetId) o.render.material.shader = undefined;
    if (o.sprite?.asset === assetId) { o.sprite.asset = undefined; o.sprite.frames = undefined; o.sprite.fps = undefined; }
    if (o.sound?.asset === assetId) { o.sound.asset = undefined; o.sound.preset = o.sound.preset ?? 'point'; }
    if (o.character?.asset === assetId) o.character.asset = undefined;
    if (o.character?.face === assetId) o.character.face = undefined;
  }
  for (const sc of d.screens) for (const e of sc.elements) if (e.image === assetId) e.image = undefined;
  if (d.settings.icon === assetId) d.settings.icon = undefined;
}

/** Removes the blob and the asset, and clears every reference to it in the project. */
export async function deleteAsset(asset: Asset): Promise<void> {
  if (asset.blobKey) {
    try { await deleteBlob(asset.blobKey); } catch { /* already gone */ }
    forgetBlobUrl(asset.blobKey);
    forgetAssetCache(asset.blobKey);
  }
  if (!projectSignal.value) return;
  update((d) => { d.assets = d.assets.filter((a) => a.id !== asset.id); clearReferences(d, asset.id); });
}

/** Stores a blob made in the studio (a drawn sprite, a face photo) as an asset of the open project. */
export async function storeBlobAsset(projectId: string, name: string, kind: Asset['kind'], blob: Blob, meta: Record<string, unknown> = {}, source: Asset['source'] = 'import'): Promise<Asset> {
  const asset = newAsset(name, kind, source, blob.size, meta);
  asset.mime = blob.type || undefined;
  asset.blobKey = `${projectId}/${asset.id}`;
  await putBlob(asset.blobKey, blob);
  upsertAsset(asset);
  return asset;
}
