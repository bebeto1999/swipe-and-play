import { photoIdOf } from '@sap/shared';
import type { PhotoCheck } from '../create/photoCheck';
import type { PhotoRecord, PhotoStore } from '../create/photos';

/**
 * v2.0 step 16's picture check for the drawings still on this device (each a drawing of the photo store), at Publish, for an
 * account of 13 and over: each approved one is named by its key from then on (the store keeps the key with its copy).
 * Shared by Studio's Publish and (v2.0 step 28) Lite's, so a drawing travels by one rule wherever a deck is published.
 * `refused` (one may not be shared) or `unavailable` (out of reach, or a picture that is not a drawing: it stays here) names
 * the first that did not pass. `keep` hears each keyed record (the world's pictures follow).
 */
export type DrawingsCheck = { state: 'ok'; keys: Record<string, string>; data: Record<string, string> } | { state: 'refused' | 'unavailable'; ref?: string };

export async function checkDrawings(refs: readonly string[], check: PhotoCheck, photoStore: PhotoStore, keep: (record: PhotoRecord) => void = () => undefined): Promise<DrawingsCheck> {
  const keys: Record<string, string> = {};
  const data: Record<string, string> = {};
  for (const ref of refs) {
    const id = photoIdOf(ref);
    const record = id ? await photoStore.get(id) : null;
    if (!record?.drawing) return { state: 'unavailable', ref };
    const result = await check({ type: record.type, data: record.data });
    if (result.verdict === 'refused') return { state: 'refused', ref };
    if (result.verdict !== 'approved') return { state: 'unavailable', ref };
    const keyed: PhotoRecord = { ...record, key: result.key };
    if (!(await photoStore.put(keyed))) return { state: 'unavailable', ref };
    keep(keyed);
    keys[ref] = result.key;
    data[result.key] = record.data;
  }
  return { state: 'ok', keys, data };
}
