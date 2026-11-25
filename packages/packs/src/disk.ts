import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { IMAGE_LOOKS, isImageLook } from '@sap/assets';
import { packWeight, validateAtlasManifest, type AtlasManifest } from '@sap/deck/atlas';
import { PACK_INDEX_FILE, PACK_MANIFEST_FILE, bytesWords, isPackIndex, packIndex, type PackIndex } from '@sap/deck/art';
import { PACK_MAX_BYTES } from '@sap/deck/vocabulary';
import { nameProblems } from '@sap/shared/names';
import { checkBuiltPack, type BuiltPack } from './build';
import { recipeTheme } from './recipe';
import { deriveTheme } from './derive';

/**
 * The packs on disk (v2.0 step 7): `apps/web/public/packs/<id>/pack.json` with its atlases and sounds beside it,
 * and `apps/web/public/packs/packs.json`, the browse index; served by the feed origin at `/packs/*` with the
 * library's CORS and caching (`SHARED_DATA_PATHS`). `npm run packs` writes them; `npm run packs:check` checks what
 * is there (every manifest valid and whole, every file as declared, every frame through the art spec from the WebP
 * that ships, the index matching the manifests): a check of the artifacts, not a byte compare with a rebuild, since
 * the shell's rasterization may drift by a pixel across Chromium versions while the checks stay exact.
 */
export const PACKS_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'apps', 'web', 'public', 'packs');

export interface PackWriteReport {
  written: string[];
  unchanged: string[];
  removed: string[];
}

/** Writes one pack's folder, touching only files whose bytes change and removing strays. */
export function writePack(dir: string, built: BuiltPack): PackWriteReport {
  const report: PackWriteReport = { written: [], unchanged: [], removed: [] };
  const folder = join(dir, built.manifest.pack);
  mkdirSync(folder, { recursive: true });
  const wanted = new Map<string, Uint8Array>(built.files);
  wanted.set(PACK_MANIFEST_FILE, new TextEncoder().encode(`${JSON.stringify(built.manifest, null, 2)}\n`));
  for (const [name, bytes] of wanted) {
    const target = join(folder, name);
    const buffer = Buffer.from(bytes);
    if (existsSync(target) && readFileSync(target).equals(buffer)) {
      report.unchanged.push(`${built.manifest.pack}/${name}`);
      continue;
    }
    writeFileSync(target, buffer);
    report.written.push(`${built.manifest.pack}/${name}`);
  }
  for (const name of readdirSync(folder)) {
    if (wanted.has(name)) continue;
    rmSync(join(folder, name), { recursive: true, force: true });
    report.removed.push(`${built.manifest.pack}/${name}`);
  }
  return report;
}

/** The theme words of a pack: its look's tags when it is a library pack, its recipe's (step 8) when generated, else what the index already says. */
export function themeOf(id: string, fallback: ReadonlyArray<string> = []): string[] {
  return isImageLook(id) ? [...IMAGE_LOOKS[id].tags] : (recipeTheme(id) ?? deriveTheme(id) ?? [...fallback]);
}

/** Writes the index from the packs on disk (every folder with a valid manifest). */
export function writeIndex(dir: string): PackIndex {
  const index = indexOf(dir);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, PACK_INDEX_FILE), `${JSON.stringify(index, null, 2)}\n`);
  return index;
}

/** The pack folders on disk, sorted. */
export function packDirs(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((name) => statSync(join(dir, name)).isDirectory() && existsSync(join(dir, name, PACK_MANIFEST_FILE)))
    .sort();
}

export function readManifest(dir: string, id: string): AtlasManifest | null {
  const v = validateAtlasManifest(readFileSync(join(dir, id, PACK_MANIFEST_FILE), 'utf8'));
  return v.ok ? v.deck : null;
}

/** The index as the disk would have it. */
export function indexOf(dir: string): PackIndex {
  const existing = readIndex(dir);
  const packs = packDirs(dir).flatMap((id) => {
    const manifest = readManifest(dir, id);
    return manifest ? [{ manifest, theme: themeOf(id, existing?.packs.find((p) => p.id === id)?.theme ?? []) }] : [];
  });
  return packIndex(packs);
}

export function readIndex(dir: string): PackIndex | null {
  const file = join(dir, PACK_INDEX_FILE);
  if (!existsSync(file)) return null;
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
    return isPackIndex(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export interface PackOnDisk {
  id: string;
  manifest: AtlasManifest;
  weight: number;
  problems: string[];
}

/** Every pack on disk, checked, and the index's problems. */
export function checkPacks(dir: string): { packs: PackOnDisk[]; problems: string[] } {
  const problems: string[] = [];
  const packs: PackOnDisk[] = [];
  const ids = packDirs(dir);
  if (ids.length === 0) problems.push(`no packs under ${dir} (run: npm run packs)`);
  for (const id of ids) {
    const folder = join(dir, id);
    const raw: unknown = JSON.parse(readFileSync(join(folder, PACK_MANIFEST_FILE), 'utf8'));
    const files = new Map<string, Uint8Array>();
    for (const name of readdirSync(folder)) if (name !== PACK_MANIFEST_FILE) files.set(name, new Uint8Array(readFileSync(join(folder, name))));
    const own = checkBuiltPack(raw, files);
    const valid = validateAtlasManifest(raw);
    if (!valid.ok) {
      problems.push(...own.map((p) => `${id}: ${p}`));
      continue;
    }
    if (valid.deck.pack !== id) own.push(`the manifest says pack "${valid.deck.pack}" in the folder "${id}"`);
    const declared = new Set([...valid.deck.atlases.map((a) => a.file), ...(valid.deck.sounds ?? []).map((s) => s.file)]);
    for (const name of files.keys()) if (!declared.has(name)) own.push(`stray file ${name}`);
    // v2.0 step 9: a pack's name cannot carry another game's name.
    for (const p of nameProblems([{ text: valid.deck.name, title: true }])) own.push(`names: "${valid.deck.name}": ${p.message}`);
    const weight = packWeight(valid.deck);
    if (weight > PACK_MAX_BYTES) own.push(`weighs ${bytesWords(weight)}, the cap is ${bytesWords(PACK_MAX_BYTES)}`);
    packs.push({ id, manifest: valid.deck, weight, problems: own });
    problems.push(...own.map((p) => `${id}: ${p}`));
  }
  const index = readIndex(dir);
  if (!index) problems.push(`${PACK_INDEX_FILE} missing or not an index`);
  else if (JSON.stringify(index) !== JSON.stringify(indexOf(dir))) problems.push(`${PACK_INDEX_FILE} does not match the manifests (run: npm run packs)`);
  // v2.0 step 9: the browse index's names and theme words carry no other game's name.
  for (const entry of index?.packs ?? []) {
    for (const p of nameProblems([{ text: entry.name, title: true }, ...entry.theme.map((text) => ({ text }))])) problems.push(`${PACK_INDEX_FILE}: ${entry.id} names: "${p.text}": ${p.message}`);
  }
  return { packs, problems };
}
