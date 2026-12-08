/** Gathers a Swipe & Play build's parts in the studio (runtime, SDK, asset bytes) and packs it (swipeandplay.ts). */
import { assetUrl, mediaBase } from '../library/media';
import type { Project } from '../core/schema';
import { getBlob } from '../storage/db';
import { usedAssetIds } from './assets';
import { runtimeSource } from './runtime-source';
import { strToU8 } from 'fflate';
import { packSap, projectForFeed, sharedRuntimeName, type SapBuild } from './swipeandplay';
import { sapReviewManifest, sha256Hex, type SapReviewManifest } from './sap-review';
import { downscaleOwnPictures, type PictureResizer } from './own-pictures';

let sdkCache: Promise<string> | null = null;

/** The feed's SDK as shipped with mMiner (public/sdk/sap-sdk.js). */
export function sdkSource(): Promise<string> {
  if (!sdkCache) {
    sdkCache = fetch(`${mediaBase()}sdk/sap-sdk.js`, { cache: 'no-cache' }).then(async (r) => {
      const ct = r.headers.get('content-type') ?? '';
      if (!r.ok || ct.includes('text/html')) throw new Error('The Swipe & Play SDK (public/sdk/sap-sdk.js) is missing.');
      return r.text();
    }).catch((e) => { sdkCache = null; throw e; });
  }
  return sdkCache;
}

/** The bytes of every asset the game uses: imports from the device, library art from mMiner. */
export async function collectAssetBytes(project: Project): Promise<Record<string, Uint8Array>> {
  const used = usedAssetIds(project);
  const out: Record<string, Uint8Array> = {};
  await Promise.all(project.assets.filter((a) => used.has(a.id)).map(async (a) => {
    try {
      if (a.blobKey) {
        const b = await getBlob(a.blobKey);
        if (b) out[a.id] = new Uint8Array(await b.arrayBuffer());
      } else if (typeof a.meta.url === 'string') {
        const r = await fetch(assetUrl(a.meta.url));
        if (r.ok && !(r.headers.get('content-type') ?? '').includes('text/html')) out[a.id] = new Uint8Array(await r.arrayBuffer());
      }
    } catch { /* missing: the object shows without its art */ }
  }));
  return out;
}

let libraryCache: Promise<Set<string> | undefined> | null = null;

/** sha256 of every library file (library/index.json, written by scripts/library-index.mjs); undefined when missing. */
export function libraryHashes(): Promise<Set<string> | undefined> {
  if (!libraryCache) {
    libraryCache = fetch(`${mediaBase()}library/index.json`).then(async (r) => {
      if (!r.ok || (r.headers.get('content-type') ?? '').includes('text/html')) throw new Error('no library list');
      const j = await r.json() as { files?: Array<{ sha256?: unknown }> };
      return new Set((j.files ?? []).map((x) => x.sha256).filter((h): h is string => typeof h === 'string'));
    }).catch(() => { libraryCache = null; return undefined; });
  }
  return libraryCache;
}

/** Downscales a picture with a canvas, keeping its type where the browser can encode it. */
const canvasResize: PictureResizer = async (bytes, mime, maxSide) => {
  let bmp: ImageBitmap;
  try { bmp = await createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mime })); } catch { return null; } // cannot be read here: ships as it is
  try {
    const longest = Math.max(bmp.width, bmp.height);
    if (longest <= maxSide) return null;
    const k = maxSide / longest;
    const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) return null;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, 0, 0, w, h);
    const want = /jpe?g/i.test(mime) ? 'image/jpeg' : /webp/i.test(mime) ? 'image/webp' : 'image/png';
    const blob = await new Promise<Blob | null>((res) => c.toBlob(res, want, want === 'image/png' ? undefined : 0.9));
    if (!blob) return null;
    return { bytes: new Uint8Array(await blob.arrayBuffer()), mime: blob.type || 'image/png', width: w, height: h };
  } catch {
    return null;
  } finally { bmp.close(); }
};

/** Where the game origin hosts this engine file: /assets/mminer-runtime-<first 8 hex of its sha256>.js. */
export async function sharedRuntimeUrl(runtime: string): Promise<string> {
  return `/assets/${sharedRuntimeName(await sha256Hex(strToU8(runtime)))}`;
}

export interface SapPackageOptions {
  /**
   * Name the engine file the game origin hosts instead of shipping runtime.js (2.8 MB): what Publish
   * sends inside Swipe & Play, whose deploy hosts every runtime the studio was built with.
   */
  sharedRuntime?: boolean;
}

/**
 * The feed build plus its review manifest (what Publish sends: the zip and the manifest, see
 * sap-review.ts). The creator's own pictures go in at most 1024 px on their longest side, and the
 * manifest hashes exactly the bytes in the zip.
 */
export async function buildSapPackage(project: Project, opts: SapPackageOptions = {}): Promise<SapBuild & { review: SapReviewManifest }> {
  const shipped = projectForFeed(project);
  const [runtime, sdk, raw, library] = await Promise.all([runtimeSource(), sdkSource(), collectAssetBytes(shipped), libraryHashes()]);
  const { project: p, assets } = await downscaleOwnPictures(project, raw, canvasResize);
  const runtimeUrl = opts.sharedRuntime ? await sharedRuntimeUrl(runtime) : undefined;
  return { ...packSap(p, { runtime, runtimeUrl, sdk, assets }), review: await sapReviewManifest(p, { assets, library }) };
}
