import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CLIP_BUDGET_BYTES, CLIP_FPS } from '@sap/shared';
import { CLIP_MANIFEST_FILE, CLIP_MANIFEST_VERSION, CLIP_STILL_BUDGET_BYTES, validateClipManifest, type ClipEntry, type ClipManifest } from '../clipsSchema';
import { previewClips, type GameEntry } from '../entry';

/**
 * The clip manifest on disk (step 22): `clips.json` beside `index.json`, written by the recorder
 * (`record.ts`) and read by the catalog check (`checkCatalog` → `clipProblems`). The schema is
 * `clipsSchema.ts`; this module keeps the files and the manifest in step.
 */

/** The SHA-256 of a file's bytes, lower-case hex. */
export const sha256 = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

/** The URL prefix the published catalog's folder is served at. */
export const CATALOG_BASE = '/catalog/';

/**
 * A catalog URL's path under its folder (`/catalog/assets/a/x.mp4` → `assets/a/x.mp4`); the deck media step: `base` is the
 * prefix the folder is served at (`/catalog/v2/` for the gated catalog, `apps/web/catalog-v2/`).
 */
export const catalogPath = (url: string, base: string = CATALOG_BASE): string => (url.startsWith(base) ? url.slice(base.length) : url.replace(/^\/catalog\//, ''));

/** What the clip tools read of a catalog game: its id and its preview (a v1 game's entry, or a gated deck's line). */
export type ClipGame = Pick<GameEntry, 'id' | 'preview'>;

/** Where a catalog's files are: its folder on disk and the URL prefix it is served at (the published catalog by default). */
export interface ClipCatalog {
  base?: string;
}

/** The catalog games that name a clip, in hand order. */
export const clipGames = <T extends ClipGame>(entries: ReadonlyArray<T>): T[] => entries.filter((entry) => previewClips(entry.preview).length > 0);

export const emptyClipManifest = (): ClipManifest => ({ version: CLIP_MANIFEST_VERSION, budgetBytes: CLIP_BUDGET_BYTES, clips: [] });

/** The manifest on disk: null when there is none, the raw JSON otherwise (check it with `validateClipManifest`). */
export function readClipManifest(dir: string): unknown {
  const path = join(dir, CLIP_MANIFEST_FILE);
  if (!existsSync(path)) return null;
  return JSON.parse(readFileSync(path, 'utf8')) as unknown;
}

/** The manifest with `entry` in it (replacing the game's old one), in catalog order; games no longer in the catalog dropped. */
export function withClip(manifest: ClipManifest, entry: ClipEntry, order: ReadonlyArray<string>): ClipManifest {
  const clips = [...manifest.clips.filter((c) => c.id !== entry.id && order.includes(c.id)), entry];
  clips.sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id));
  return { ...manifest, version: CLIP_MANIFEST_VERSION, budgetBytes: CLIP_BUDGET_BYTES, clips };
}

export function writeClipManifest(dir: string, manifest: ClipManifest): void {
  writeFileSync(join(dir, CLIP_MANIFEST_FILE), `${JSON.stringify(manifest, null, 2)}\n`);
}

/** What a file on disk is: its size and hash, or null when it is missing. */
function onDisk(dir: string, url: string, base?: string): { bytes: number; sha256: string } | null {
  const path = join(dir, catalogPath(url, base));
  if (!existsSync(path) || !statSync(path).isFile()) return null;
  const content = readFileSync(path);
  return { bytes: content.length, sha256: sha256(content) };
}

/**
 * How the recorded clips differ from what the catalog needs: one line per problem, empty when every
 * game that names a clip has its entry in `clips.json` (valid, the catalog's files, the catalog's
 * length), each file within its budget and exactly the file the entry describes (size and SHA-256:
 * both come from the same recording). A missing file or manifest is reported by `missingRecorded`;
 * a clip's content is never compared with anything else (encoders are not byte-stable).
 */
export function clipProblems(dir: string, entries: ReadonlyArray<ClipGame>, { base = CATALOG_BASE }: ClipCatalog = {}): string[] {
  const games = clipGames(entries);
  if (games.length === 0 || !existsSync(join(dir, CLIP_MANIFEST_FILE))) return [];
  let json: unknown;
  try {
    json = readClipManifest(dir);
  } catch (error) {
    return [`invalid: ${CLIP_MANIFEST_FILE} is not JSON (${error instanceof Error ? error.message : String(error)})`];
  }
  const checked = validateClipManifest(json, { ids: games.map((g) => g.id), fps: CLIP_FPS, assets: `${base}assets/` });
  if (!checked.ok) return checked.issues.map((issue) => `invalid: ${CLIP_MANIFEST_FILE} ${issue.path}: ${issue.message}`);
  return games.flatMap((game) => {
    const entry = checked.value.clips.find((c) => c.id === game.id);
    return entry ? entryProblems(dir, game, entry, { base }) : []; // the validation named a missing entry
  });
}

/** How one game's manifest entry and files differ from the catalog and from each other (see `clipProblems`). */
export function entryProblems(dir: string, game: ClipGame, entry: ClipEntry, { base = CATALOG_BASE }: ClipCatalog = {}): string[] {
  const problems: string[] = [];
  const again = `(record it again: npm run catalog:clips -- --force ${game.id})`;
  const wanted = previewClips(game.preview);
  const listed = entry.files.map((f) => f.url);
  if (listed.join(' ') !== wanted.join(' ')) problems.push(`differs: ${CLIP_MANIFEST_FILE} lists ${listed.join(', ')} for ${game.id}, the catalog names ${wanted.join(', ')} ${again}`);
  if (entry.still.url !== game.preview?.still) problems.push(`differs: ${CLIP_MANIFEST_FILE} names ${entry.still.url} as the still of ${game.id}, the catalog ${game.preview?.still ?? 'none'} ${again}`);
  if (game.preview?.seconds !== undefined && entry.seconds !== game.preview.seconds) problems.push(`differs: the clip of ${game.id} is ${entry.seconds} s, the catalog says ${game.preview.seconds} s ${again}`);
  for (const [file, budget] of [...entry.files.map((f) => [f, CLIP_BUDGET_BYTES] as const), [entry.still, CLIP_STILL_BUDGET_BYTES] as const]) {
    const disk = onDisk(dir, file.url, base);
    if (!disk) continue; // missingRecorded names it
    if (disk.bytes > budget) problems.push(`over budget: ${catalogPath(file.url, base)} is ${disk.bytes} bytes, the budget ${budget}`);
    if (disk.bytes !== file.bytes || disk.sha256 !== file.sha256) problems.push(`stale: ${catalogPath(file.url, base)} is not the file ${CLIP_MANIFEST_FILE} describes ${again}`);
  }
  return problems;
}

/**
 * The catalog check's line about the clips: how many games have theirs, the formats and the size range
 * against the budget (only meaningful once `clipProblems` is empty).
 */
export function clipSummary(dir: string, entries: ReadonlyArray<ClipGame>, { base = CATALOG_BASE }: ClipCatalog = {}): string {
  const games = clipGames(entries);
  if (games.length === 0) return 'clips: none named';
  const checked = validateClipManifest(readClipManifest(dir), { assets: `${base}assets/` });
  if (!checked.ok) return 'clips: clips.json does not validate';
  const files = checked.value.clips.flatMap((c) => c.files);
  const kb = (bytes: number) => `${Math.round(bytes / 1024)} KB`;
  const names: Record<string, string> = { mp4: 'MP4 (H.264)', webm: 'WebM (VP9)' };
  const formats = [...new Set(files.map((f) => f.url.split('.').pop() ?? ''))].map((ext) => names[ext] ?? ext).join(' and ');
  return `clips: ${checked.value.clips.length} of ${entries.length} games recorded from real play, ${formats}, ${kb(Math.min(...files.map((f) => f.bytes)))} to ${kb(Math.max(...files.map((f) => f.bytes)))} (budget ${kb(CLIP_BUDGET_BYTES)} each)`;
}
