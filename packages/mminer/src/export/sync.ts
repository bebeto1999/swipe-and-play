/**
 * Project sync to a computer: the project as plain files (project.json, scripts/*.js, assets/*),
 * through the File System Access API when the browser has it, else as a zip both ways.
 * The folder is the developer's: open it in VS Code, put it in Git. Pull brings edits back.
 */
import { strToU8, strFromU8, unzipSync, zipSync } from 'fflate';
import type { Asset, Project, Script } from '../core/schema';
import { getBlob, getMeta, putBlob, setMeta } from '../storage/db';
import { slugify } from './sizes';

// ---- minimal File System Access types (not all in lib.dom yet) ----

export interface WritableLike { write(data: BufferSource | Blob | string): Promise<void>; close(): Promise<void> }
export interface FileHandleLike { kind: 'file'; name: string; getFile(): Promise<File>; createWritable(): Promise<WritableLike> }
export interface FolderHandle {
  kind: 'directory';
  name: string;
  getFileHandle(name: string, opts?: { create?: boolean }): Promise<FileHandleLike>;
  getDirectoryHandle(name: string, opts?: { create?: boolean }): Promise<FolderHandle>;
  values(): AsyncIterable<FileHandleLike | FolderHandle>;
  queryPermission?(opts: { mode: 'read' | 'readwrite' }): Promise<'granted' | 'denied' | 'prompt'>;
  requestPermission?(opts: { mode: 'read' | 'readwrite' }): Promise<'granted' | 'denied' | 'prompt'>;
}

export function canUseFolders(): boolean {
  return typeof window !== 'undefined' && 'showDirectoryPicker' in window;
}

export async function pickFolder(): Promise<FolderHandle | null> {
  if (!canUseFolders()) return null;
  try {
    const picker = (window as unknown as { showDirectoryPicker(opts?: { mode?: 'read' | 'readwrite'; id?: string }): Promise<FolderHandle> }).showDirectoryPicker;
    return await picker.call(window, { mode: 'readwrite', id: 'mminer-sync' });
  } catch { return null; } // the user closed the picker
}

async function ensurePermission(handle: FolderHandle, mode: 'read' | 'readwrite'): Promise<boolean> {
  try {
    if (handle.queryPermission && (await handle.queryPermission({ mode })) === 'granted') return true;
    if (handle.requestPermission) return (await handle.requestPermission({ mode })) === 'granted';
    return true;
  } catch { return false; }
}

// ---- remembered handles (memory + IndexedDB when the browser can store them) ----

const handles = new Map<string, FolderHandle>();

export async function rememberFolder(projectId: string, handle: FolderHandle): Promise<void> {
  handles.set(projectId, handle);
  try { await setMeta(`syncFolder:${projectId}`, handle); } catch { /* handles are not storable here */ }
}

export async function recallFolder(projectId: string): Promise<FolderHandle | null> {
  const mem = handles.get(projectId);
  if (mem) return mem;
  try {
    const stored = await getMeta<FolderHandle | null>(`syncFolder:${projectId}`, null);
    if (stored && typeof stored === 'object' && 'getFileHandle' in stored) { handles.set(projectId, stored); return stored; }
  } catch { /* ignore */ }
  return null;
}

export async function forgetFolder(projectId: string): Promise<void> {
  handles.delete(projectId);
  try { await setMeta(`syncFolder:${projectId}`, null); } catch { /* ignore */ }
}

// ---- the file layout ----

export interface SyncFile { path: string; data: Uint8Array | string }

const HEADER_RE = /^\s*\/\/\s*@mminer\s+id=(\S+)(?:\s+name="([^"\n]*)")?[^\n]*\n?/;

export function scriptHeader(s: Script): string {
  return `// @mminer id=${s.id} name="${s.name.replace(/"/g, "'")}" from=${s.from} lang=${s.lang}\n// Edit freely. Pull from folder in mMiner > Settings brings this file back into the project.\n`;
}

export function stripScriptHeader(text: string): string {
  const m = HEADER_RE.exec(text);
  if (!m) return text;
  let rest = text.slice(m[0].length);
  rest = rest.replace(/^\/\/ Edit freely\. Pull from folder[^\n]*\n?/, '');
  return rest;
}

export function scriptIdOf(text: string): string | null {
  const m = HEADER_RE.exec(text);
  return m ? m[1] : null;
}

function unique(base: string, taken: Set<string>, id: string): string {
  let name = base;
  if (taken.has(name)) name = `${base}-${id.replace(/^[a-z]+_/, '')}`;
  taken.add(name);
  return name;
}

/** scripts/<slug>.js|.ts, stable for a given project. */
export function scriptFileNames(project: Project): Map<string, { source: string; compiled?: string }> {
  const taken = new Set<string>();
  const out = new Map<string, { source: string; compiled?: string }>();
  for (const s of project.scripts) {
    const base = unique(slugify(s.name), taken, s.id);
    if (s.lang === 'ts') out.set(s.id, { source: `scripts/${base}.ts`, compiled: s.compiled ? `scripts/${base}.js` : undefined });
    else out.set(s.id, { source: `scripts/${base}.js` });
  }
  return out;
}

const EXT_BY_MIME: Record<string, string> = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg',
  'audio/mpeg': 'mp3', 'audio/ogg': 'ogg', 'audio/wav': 'wav', 'audio/x-wav': 'wav', 'audio/mp4': 'm4a', 'audio/webm': 'weba',
  'model/gltf-binary': 'glb', 'model/gltf+json': 'gltf', 'font/ttf': 'ttf', 'font/otf': 'otf', 'font/woff2': 'woff2',
  'application/json': 'json', 'text/plain': 'txt',
};
const DEFAULT_EXT: Record<Asset['kind'], string> = { model: 'glb', image: 'png', spritesheet: 'png', audio: 'mp3', character: 'glb', effect: 'json', shader: 'glsl', font: 'ttf' };

function extOf(a: Asset): string {
  const fromName = /\.([a-z0-9]{1,5})$/i.exec(a.name)?.[1]?.toLowerCase();
  if (fromName) return fromName;
  if (a.mime && EXT_BY_MIME[a.mime]) return EXT_BY_MIME[a.mime];
  return DEFAULT_EXT[a.kind] ?? 'bin';
}

/** assets/<name>.<ext> for every imported asset, stable for a given project. */
export function assetFileNames(project: Project): Map<string, string> {
  const taken = new Set<string>();
  const out = new Map<string, string>();
  for (const a of project.assets) {
    if (a.source !== 'import') continue;
    const ext = extOf(a);
    const base = unique(slugify(a.name.replace(/\.[a-z0-9]{1,5}$/i, '')), taken, a.id);
    out.set(a.id, `assets/${base}.${ext}`);
  }
  return out;
}

function readme(project: Project): string {
  return `# ${project.name} (mMiner project)

- project.json: the whole game (scenes, rules, screens, variables, assets, settings). Scripts live in it too; the files under scripts/ are the editable copies.
- scripts/: one file per behaviour. The first line (// @mminer id=...) links the file to the project; keep it.
- assets/: the files you imported.

Pull from folder in mMiner > Settings reads scripts/ back into the project (matched by that first line) and loads assets whose file is missing on the phone.
Put this folder in Git if you like; mMiner keeps no copy.
`;
}

/** Every file the folder (or zip) holds. */
export async function projectFiles(project: Project): Promise<SyncFile[]> {
  const files: SyncFile[] = [{ path: 'project.json', data: JSON.stringify(project, null, 2) + '\n' }, { path: 'README.md', data: readme(project) }];
  const scriptNames = scriptFileNames(project);
  for (const s of project.scripts) {
    const names = scriptNames.get(s.id)!;
    files.push({ path: names.source, data: scriptHeader(s) + s.source });
    if (names.compiled && s.compiled) files.push({ path: names.compiled, data: `// @mminer compiled-from=${s.id}\n${s.compiled}` });
  }
  const assetNames = assetFileNames(project);
  for (const a of project.assets) {
    const path = assetNames.get(a.id);
    if (!path || !a.blobKey) continue;
    const b = await getBlob(a.blobKey);
    if (!b) continue;
    files.push({ path, data: new Uint8Array(await b.arrayBuffer()) });
  }
  return files;
}

// ---- folder push / pull ----

async function writeFile(dir: FolderHandle, path: string, data: Uint8Array | string): Promise<void> {
  const parts = path.split('/');
  let d = dir;
  for (const part of parts.slice(0, -1)) d = await d.getDirectoryHandle(part, { create: true });
  const fh = await d.getFileHandle(parts[parts.length - 1], { create: true });
  const w = await fh.createWritable();
  await w.write(typeof data === 'string' ? data : (data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer));
  await w.close();
}

async function readText(dir: FolderHandle, path: string): Promise<string | null> {
  try {
    const parts = path.split('/');
    let d = dir;
    for (const part of parts.slice(0, -1)) d = await d.getDirectoryHandle(part);
    const fh = await d.getFileHandle(parts[parts.length - 1]);
    return await (await fh.getFile()).text();
  } catch { return null; }
}

async function readBlob(dir: FolderHandle, path: string): Promise<Blob | null> {
  try {
    const parts = path.split('/');
    let d = dir;
    for (const part of parts.slice(0, -1)) d = await d.getDirectoryHandle(part);
    const fh = await d.getFileHandle(parts[parts.length - 1]);
    return await fh.getFile();
  } catch { return null; }
}

export interface PushResult { files: number; folder: string }

export async function pushToFolder(handle: FolderHandle, project: Project): Promise<PushResult> {
  if (!(await ensurePermission(handle, 'readwrite'))) throw new Error('No permission to write in that folder.');
  const files = await projectFiles(project);
  for (const f of files) await writeFile(handle, f.path, f.data);
  return { files: files.length, folder: handle.name };
}

export interface PullResult { project: Project; scriptsChanged: string[]; assetsLoaded: number; fromProjectJson: boolean }

/** Applies script files to a project document, matching by the id header. Returns the changed names. */
export function applyScriptFiles(project: Project, texts: Array<{ path: string; text: string }>): string[] {
  const changed: string[] = [];
  const names = scriptFileNames(project);
  for (const { path, text } of texts) {
    if (!path.startsWith('scripts/')) continue;
    if (/^\/\/\s*@mminer\s+compiled-from=/.test(text)) {
      const id = /compiled-from=(\S+)/.exec(text)?.[1];
      const s = id ? project.scripts.find((x) => x.id === id) : undefined;
      if (s) { const js = text.replace(/^[^\n]*\n/, ''); if (js !== s.compiled) { s.compiled = js; } }
      continue;
    }
    const id = scriptIdOf(text);
    let s = id ? project.scripts.find((x) => x.id === id) : undefined;
    if (!s) { for (const [sid, n] of names) if (n.source === path) { s = project.scripts.find((x) => x.id === sid); break; } }
    if (!s) continue;
    const expected = names.get(s.id)?.source;
    if (expected && expected !== path && texts.some((t) => t.path === expected)) continue; // an older file of a renamed script
    const source = stripScriptHeader(text);
    if (source !== s.source) {
      s.source = source;
      s.updatedAt = Date.now();
      if (s.lang === 'ts') s.compiled = undefined; // the Code screen compiles it again
      changed.push(s.name);
    }
  }
  return changed;
}

function parseProjectJson(text: string): Project {
  const p = JSON.parse(text) as Project;
  if (!p || p.v !== 1 || !p.id || !Array.isArray(p.scenes)) throw new Error('project.json is not an mMiner project.');
  return p;
}

export async function pullFromFolder(handle: FolderHandle, current: Project): Promise<PullResult> {
  if (!(await ensurePermission(handle, 'read'))) throw new Error('No permission to read that folder.');
  const json = await readText(handle, 'project.json');
  const project = json ? parseProjectJson(json) : JSON.parse(JSON.stringify(current)) as Project;
  const texts: Array<{ path: string; text: string }> = [];
  try {
    const scripts = await handle.getDirectoryHandle('scripts');
    for await (const entry of scripts.values()) {
      if (entry.kind !== 'file' || !/\.(js|ts)$/i.test(entry.name)) continue;
      texts.push({ path: `scripts/${entry.name}`, text: await (await entry.getFile()).text() });
    }
  } catch { /* no scripts folder */ }
  const scriptsChanged = applyScriptFiles(project, texts);
  let assetsLoaded = 0;
  const assetNames = assetFileNames(project);
  for (const a of project.assets) {
    const path = assetNames.get(a.id);
    if (!path) continue;
    if (!a.blobKey) a.blobKey = `${project.id}/${a.id}`;
    if (await getBlob(a.blobKey)) continue;
    const b = await readBlob(handle, path);
    if (!b) continue;
    await putBlob(a.blobKey, a.mime ? new Blob([b], { type: a.mime }) : b);
    a.bytes = b.size;
    assetsLoaded++;
  }
  project.updatedAt = Date.now();
  return { project, scriptsChanged, assetsLoaded, fromProjectJson: !!json };
}

// ---- zip both ways (browsers without the folder API) ----

export function zipFromFiles(files: SyncFile[]): Uint8Array {
  const entries: Record<string, Uint8Array> = {};
  for (const f of files) entries[f.path] = typeof f.data === 'string' ? strToU8(f.data) : f.data;
  return zipSync(entries, { level: 6 });
}

export async function buildSyncZip(project: Project): Promise<{ bytes: Uint8Array; filename: string }> {
  return { bytes: zipFromFiles(await projectFiles(project)), filename: `${slugify(project.name)}-project.zip` };
}

export interface ZipImport { project: Project; scriptsChanged: string[]; assetsLoaded: number }

/** Reads a project zip (the layout above). Writes asset blobs to storage; returns the project to open. */
export async function readSyncZip(bytes: Uint8Array): Promise<ZipImport> {
  const entries = unzipSync(bytes);
  // Accept a zip whose files sit inside one top-level folder.
  const names = Object.keys(entries);
  const root = names.includes('project.json') ? '' : (names.find((n) => n.endsWith('/project.json'))?.replace(/project\.json$/, '') ?? '');
  const at = (p: string) => entries[root + p];
  const json = at('project.json');
  if (!json) throw new Error('No project.json in that zip.');
  const project = parseProjectJson(strFromU8(json));
  const texts: Array<{ path: string; text: string }> = [];
  for (const n of names) {
    if (!n.startsWith(`${root}scripts/`) || !/\.(js|ts)$/i.test(n)) continue;
    texts.push({ path: n.slice(root.length), text: strFromU8(entries[n]) });
  }
  const scriptsChanged = applyScriptFiles(project, texts);
  let assetsLoaded = 0;
  const assetNames = assetFileNames(project);
  for (const a of project.assets) {
    const path = assetNames.get(a.id);
    if (!path) continue;
    const data = at(path);
    if (!data) continue;
    if (!a.blobKey) a.blobKey = `${project.id}/${a.id}`;
    if (await getBlob(a.blobKey)) continue;
    const copy = new Uint8Array(data.byteLength); copy.set(data);
    await putBlob(a.blobKey, new Blob([copy.buffer], a.mime ? { type: a.mime } : undefined));
    a.bytes = data.byteLength;
    assetsLoaded++;
  }
  project.updatedAt = Date.now();
  return { project, scriptsChanged, assetsLoaded };
}
