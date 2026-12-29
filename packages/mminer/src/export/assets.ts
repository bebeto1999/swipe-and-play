/** Collects imported asset blobs as data URLs, for the sandboxed play test and for exports. */
import { assetUrl } from '../library/media';
import type { Project } from '../core/schema';
import { getBlob } from '../storage/db';

const cache = new Map<string, { size: number; url: string }>();

export function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });
}

function bytesToBase64(bytes: Uint8Array): string {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** A served file as a data URL; null when it is not there. */
export async function fetchDataUrl(url: string, mime: string): Promise<string | null> {
  try {
    const r = await fetch(url, { cache: 'force-cache' });
    if (!r.ok) return null;
    const ct = r.headers.get('content-type') ?? '';
    if (ct.includes('text/html')) return null; // SPA fallback page, not the file
    return `data:${mime};base64,${bytesToBase64(new Uint8Array(await r.arrayBuffer()))}`;
  } catch { return null; }
}

/** Returns asset id → data URL for every imported asset the project references. */
export async function collectAssetDataUrls(project: Project, onlyUsed = true): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const used = onlyUsed ? usedAssetIds(project) : new Set(project.assets.map((a) => a.id));
  for (const a of project.assets) {
    if (!used.has(a.id)) continue;
    // Library art shipped with mMiner (media/library) is referenced by URL: inline it too, so the
    // sandboxed play test and exported files work without reaching back to the studio.
    if (!a.blobKey && typeof a.meta.url === 'string') {
      const key = `url:${a.meta.url}`;
      const hit = cache.get(key);
      if (hit) { out[a.id] = hit.url; continue; }
      try {
        const res = await fetch(assetUrl(a.meta.url));
        if (!res.ok) continue;
        const b = await res.blob();
        const url = await blobToDataUrl(b);
        cache.set(key, { size: b.size, url });
        out[a.id] = url;
      } catch { /* offline and not cached: the object shows without its art */ }
      continue;
    }
    if (!a.blobKey) continue;
    const hit = cache.get(a.blobKey);
    if (hit) { out[a.id] = hit.url; continue; }
    const b = await getBlob(a.blobKey);
    if (!b) continue;
    const url = await blobToDataUrl(b);
    cache.set(a.blobKey, { size: b.size, url });
    out[a.id] = url;
  }
  return out;
}

/** Which assets a project really uses (objects, screens, icon, faces). */
export function usedAssetIds(project: Project): Set<string> {
  const used = new Set<string>();
  for (const s of project.scenes) for (const o of s.objects) {
    if (o.render?.asset) used.add(o.render.asset);
    if (o.render?.material?.texture) used.add(o.render.material.texture);
    if (o.render?.material?.shader) used.add(o.render.material.shader);
    if (o.sprite?.asset) used.add(o.sprite.asset);
    // Animation clips are strips of their own (run, jump, defeat): ship each one, not only the first.
    for (const c of o.sprite?.clips ?? []) if (c.asset) used.add(c.asset);
    if (o.sound?.asset) used.add(o.sound.asset);
    if (o.character?.asset) used.add(o.character.asset);
    if (o.character?.face) used.add(o.character.face);
  }
  for (const sc of project.screens) for (const e of sc.elements) if (e.image) used.add(e.image);
  if (project.settings.icon) used.add(project.settings.icon);
  return used;
}

export function forgetAssetCache(blobKey: string) { cache.delete(blobKey); }
