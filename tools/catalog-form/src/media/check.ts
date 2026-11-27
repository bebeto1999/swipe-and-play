import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MEDIA_MANIFEST_FILE, parseMediaManifest, type MediaManifest } from '@sap/shared';
import { mediaManifestText, sizeText, type MediaFile } from './plan';

/**
 * The media manifest on disk (step 28): `apps/web/public/catalog/media.json`, written by
 * `npm run media:upload` once the files are in the bucket, read by the app and the player (through
 * `@sap/shared` `createMediaResolver`) and checked by `npm run catalog:check` (`mediaProblems`).
 */

/** The manifest's raw JSON, or null when there is none (check it with `parseMediaManifest`). Throws on a file that is not JSON. */
export function readMediaManifest(catalogDir: string): unknown {
  const path = join(catalogDir, MEDIA_MANIFEST_FILE);
  if (!existsSync(path)) return null;
  return JSON.parse(readFileSync(path, 'utf8')) as unknown;
}

/** Writes the manifest; returns false when the file already held exactly these bytes. */
export function writeMediaManifest(catalogDir: string, manifest: MediaManifest): boolean {
  const path = join(catalogDir, MEDIA_MANIFEST_FILE);
  const text = mediaManifestText(manifest);
  if (existsSync(path) && readFileSync(path, 'utf8') === text) return false;
  writeFileSync(path, text);
  return true;
}

const UPLOAD = 'npm run media:upload';

/**
 * How the manifest differs from the media the catalog names: one line per file without an entry
 * (never uploaded: the app would load it from the feed origin), per file whose entry names another key
 * (its bytes changed since the upload: the app would load the OLD object), and per entry for a file the
 * catalog no longer names. Empty when every published game's clip, still and poster and every library
 * file is in the bucket as it is on disk.
 */
export function mediaProblems(files: ReadonlyArray<MediaFile>, json: unknown, where: string = `catalog/${MEDIA_MANIFEST_FILE}`): string[] {
  if (json === null) return [`missing: ${where} (${UPLOAD} writes it)`];
  const manifest = parseMediaManifest(json);
  if (!manifest) return [`invalid: ${where} is not a version 1 media manifest (${UPLOAD} rewrites it)`];
  const problems: string[] = [];
  const named = new Set<string>();
  for (const file of files) {
    named.add(file.path);
    const key = manifest.objects[file.path];
    if (key === undefined) problems.push(`media: ${file.path} has no entry in ${where}: not in the bucket (${UPLOAD})`);
    else if (key !== file.key) problems.push(`media: ${file.path} changed since its upload (${where} names ${key}, the file is ${file.key}; ${UPLOAD})`);
  }
  for (const path of Object.keys(manifest.objects)) {
    if (!named.has(path)) problems.push(`media: ${where} lists ${path}, which the catalog no longer names (${UPLOAD} rewrites it)`);
  }
  return problems;
}

/** The catalog check's line about the media (meaningful once `mediaProblems` is empty). */
export function mediaSummary(files: ReadonlyArray<MediaFile>, where: string = MEDIA_MANIFEST_FILE): string {
  const count = (role: MediaFile['role']) => files.filter((f) => f.role === role).length;
  const bytes = files.reduce((sum, f) => sum + f.bytes, 0);
  if (count('library') === 0 && count('drawing') === 0) return `media: ${files.length} files in ${where}, all in the bucket as on disk (clips ${count('clip')}, stills ${count('still')}, posters ${count('poster')}; ${sizeText(bytes)})`;
  return `media: ${files.length} files in ${where}, all in the bucket as on disk (clips ${count('clip')}, stills ${count('still')}, posters ${count('poster')}, library ${count('library')}${count('drawing') ? `, drawings ${count('drawing')}` : ''}; ${sizeText(bytes)})`;
}
