/**
 * Local-first storage: projects and asset blobs in IndexedDB. Nothing leaves the device unless a
 * sync adapter is configured (see sync.ts).
 */
import { del, entries, get, keys, set, type UseStore } from 'idb-keyval';

const req = <T>(r: IDBRequest<T>) => new Promise<T>((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

/**
 * Like idb-keyval's createStore, but repairs a database that exists without its store (an older
 * play page opened it first): it reopens at the next version and creates the store.
 */
function createStore(dbName: string, storeName: string): UseStore {
  const open = async (): Promise<IDBDatabase> => {
    const r = indexedDB.open(dbName);
    r.onupgradeneeded = () => { if (!r.result.objectStoreNames.contains(storeName)) r.result.createObjectStore(storeName); };
    const db = await req(r);
    if (db.objectStoreNames.contains(storeName)) return db;
    const version = db.version + 1;
    db.close();
    const r2 = indexedDB.open(dbName, version);
    r2.onupgradeneeded = () => { if (!r2.result.objectStoreNames.contains(storeName)) r2.result.createObjectStore(storeName); };
    return req(r2);
  };
  let dbp: Promise<IDBDatabase> | null = null;
  // An iPhone ends the process that keeps the databases while the app is in the background: the connection is dead from then on
  // (2026-12-29: nothing could be saved until the page was loaded again). It is forgotten then, and opened again at the next use;
  // the addresses of files made from it are dead with it, so those are made anew as well.
  const connection = () => (dbp ??= open().then(
    (db) => { db.onclose = () => { dbp = null; urlCache.clear(); }; return db; },
    (e) => { dbp = null; throw e; },
  ));
  const at = (db: IDBDatabase, txMode: IDBTransactionMode) => db.transaction(storeName, txMode).objectStore(storeName);
  return async (txMode, callback) => {
    const db = await connection();
    let store: IDBObjectStore;
    try { store = at(db, txMode); }
    catch { dbp = null; urlCache.clear(); store = at(await connection(), txMode); }
    return callback(store);
  };
}
import type { Project } from '../core/schema';
import { uid } from '../core/ids';

const projects = createStore('mminer-projects', 'projects');
const blobs = createStore('mminer-blobs', 'blobs');
const meta = createStore('mminer-meta', 'meta');

export interface ProjectSummary { id: string; name: string; updatedAt: number; example?: string; scenes: number; mode: string; }

export async function listProjects(): Promise<ProjectSummary[]> {
  const all = await entries<string, Project>(projects);
  return all
    .map(([, p]) => ({ id: p.id, name: p.name, updatedAt: p.updatedAt, example: p.example, scenes: p.scenes.length, mode: p.mode }))
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function loadProject(id: string): Promise<Project | undefined> {
  return get<Project>(id, projects);
}

export async function saveProject(p: Project): Promise<void> {
  await set(p.id, p, projects);
}

export async function deleteProject(id: string): Promise<void> {
  await del(id, projects);
  await del(`thumb:${id}`, meta).catch(() => { /* no picture */ });
  const all = await keys<string>(blobs);
  for (const k of all) if (k.startsWith(`${id}/`)) await del(k, blobs);
}

/** A copy of a project with a new id and name (blobs copied under the new id), as stored. */
export function copyOfProject(p: Project, name = `${p.name} copy`, id = uid('p')): Project {
  const c = JSON.parse(JSON.stringify(p)) as Project;
  const now = Date.now();
  c.id = id; c.name = name; c.createdAt = now; c.updatedAt = now;
  for (const a of c.assets) if (a.blobKey && a.blobKey.startsWith(`${p.id}/`)) a.blobKey = `${id}/${a.blobKey.slice(p.id.length + 1)}`;
  return c;
}

export async function duplicateProject(id: string): Promise<Project | undefined> {
  const p = await loadProject(id);
  if (!p) return undefined;
  const c = copyOfProject(p);
  for (let i = 0; i < p.assets.length; i++) {
    const from = p.assets[i].blobKey, to = c.assets[i].blobKey;
    if (!from || !to || from === to) continue;
    const b = await getBlob(from);
    if (b) await putBlob(to, b);
  }
  await saveProject(c);
  const t = await getThumb(id);
  if (t) await setThumb(c.id, t);
  return c;
}

export async function renameProject(id: string, name: string): Promise<void> {
  const p = await loadProject(id);
  if (!p) return;
  await saveProject({ ...p, name, updatedAt: Date.now() });
}

/** Small picture of a saved project (a data URL, about 180 px wide), kept beside it in the meta store. */
export async function getThumb(id: string): Promise<string | undefined> {
  return get<string>(`thumb:${id}`, meta);
}

export async function setThumb(id: string, dataUrl: string): Promise<void> {
  await set(`thumb:${id}`, dataUrl, meta);
}

/** A file as its bytes: Safari keeps no Blob in the database of a private tab (2026-12-29), but it keeps these. */
interface KeptBytes { type: string; bytes: ArrayBuffer }

export async function putBlob(key: string, blob: Blob): Promise<void> {
  try { await set(key, blob, blobs); }
  catch { await set(key, { type: blob.type, bytes: await blob.arrayBuffer() } satisfies KeptBytes, blobs); }
}

export async function getBlob(key: string): Promise<Blob | undefined> {
  const kept = await get<Blob | KeptBytes>(key, blobs);
  return kept && 'bytes' in kept && kept.bytes instanceof ArrayBuffer ? new Blob([kept.bytes], { type: kept.type }) : (kept as Blob | undefined);
}

export async function deleteBlob(key: string): Promise<void> {
  await del(key, blobs);
}

export async function getMeta<T>(key: string, fallback: T): Promise<T> {
  const v = await get<T>(key, meta);
  return v === undefined ? fallback : v;
}

export async function setMeta<T>(key: string, value: T): Promise<void> {
  await set(key, value, meta);
}

export async function wipeEverything(): Promise<void> {
  for (const k of await keys<string>(projects)) await del(k, projects);
  for (const k of await keys<string>(blobs)) await del(k, blobs);
  for (const k of await keys<string>(meta)) await del(k, meta);
  try { localStorage.clear(); } catch { /* ignore */ }
}

/** Object URLs for blobs, cached per key, so the viewport and exports can load them. */
const urlCache = new Map<string, string>();
export async function blobUrl(key: string): Promise<string | undefined> {
  const cached = urlCache.get(key);
  if (cached) return cached;
  const b = await getBlob(key);
  if (!b) return undefined;
  const url = URL.createObjectURL(b);
  urlCache.set(key, url);
  return url;
}

export function forgetBlobUrl(key: string) {
  const u = urlCache.get(key);
  if (u) { URL.revokeObjectURL(u); urlCache.delete(key); }
}
