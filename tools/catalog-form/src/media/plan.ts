import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';
import { MEDIA_CACHE_CONTROL, MEDIA_MANIFEST_VERSION, isMediaKey, isMediaPath, type MediaManifest } from '@sap/shared';
import { previewClips, type GameEntry } from '../entry';

/**
 * The media upload's plan (step 28, `npm run media:upload`): which local files go to the R2 bucket,
 * under which content-hashed key, with which headers, and the media manifest that maps each local path
 * to its key. Pure apart from reading the files (`collectMedia`); the network is `r2.ts`, the command
 * line `media-cli.ts`.
 *
 * Keys carry the first 8 hex digits of the file's SHA-256, so an object never changes once written
 * (`Cache-Control: public, max-age=31536000, immutable`): a re-recorded clip or a redrawn picture is a
 * new key, the next upload adds it, and the old object stays for players still holding the old manifest
 * (nothing is ever deleted or overwritten).
 *
 * 2026-12-07: the built-in library's files, the engine games' drawings and the gated decks' media went with the old
 * engine; the catalog's media are its games' posters, clips and stills. (Their objects stay in the bucket: nothing is
 * ever deleted there.)
 */

/** What a file is in the catalog: a preview clip encoding, a clip's still or a game's poster. */
export type MediaRole = 'clip' | 'still' | 'poster';

export interface MediaSource {
  /** The local path on the feed origin (`/catalog/assets/<id>/preview.mp4`). */
  path: string;
  role: MediaRole;
}

export interface MediaFile extends MediaSource {
  /** The file on disk. */
  file: string;
  bytes: number;
  /** Lower-case hex SHA-256 of the bytes. */
  sha256: string;
  /** The `Content-Type` it is stored and served with. */
  type: string;
  /** Its key in the bucket. */
  key: string;
}

/** Hex digits of the SHA-256 in a key: 32 bits, never shared by two files of one game or slot in practice (the upload refuses a clash). */
export const HASH_LENGTH = 8;

/** Content types by extension: the container's MIME type (a clip's codecs go in the `<source type>`, not the header). */
export const MEDIA_TYPES: Readonly<Record<string, string>> = {
  mp4: 'video/mp4',
  webm: 'video/webm',
  webp: 'image/webp',
  svg: 'image/svg+xml',
  png: 'image/png',
  wav: 'audio/wav',
};

const extensionOf = (path: string): string => {
  const name = path.slice(path.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : '';
};

/** The content type of a media path; throws on an extension the bucket does not take. */
export function mediaType(path: string): string {
  const type = MEDIA_TYPES[extensionOf(path)];
  if (!type) throw new Error(`media: no content type for ${path}`);
  return type;
}

export const sha256Hex = (bytes: Uint8Array): string => createHash('sha256').update(bytes).digest('hex');

const ROLE_PREFIX: Readonly<Record<MediaRole, string>> = { clip: 'clips', still: 'stills', poster: 'posters' };

/**
 * The bucket key of a file: `clips/<id>.<hash8>.mp4` (and `.webm`), `stills/<id>.<hash8>.webp`,
 * `posters/<id>.<hash8>.svg` for a game's preview files under `/catalog/assets/<id>/`. Throws on a path that is not
 * where its role says it lives.
 */
export function mediaKey(role: MediaRole, path: string, sha256: string): string {
  if (!/^[0-9a-f]{64}$/.test(sha256)) throw new Error(`media: ${path}: not a SHA-256: ${sha256}`);
  const hash = sha256.slice(0, HASH_LENGTH);
  const ext = extensionOf(path);
  const match = /^\/catalog\/assets\/([^/]+)\/[^/]+$/.exec(path);
  if (!match) throw new Error(`media: ${path} is not a game's preview file (/catalog/assets/<id>/<file>)`);
  const key = `${ROLE_PREFIX[role]}/${match[1]}.${hash}.${ext}`;
  if (!isMediaKey(key)) throw new Error(`media: ${path} makes the key ${key}, which the bucket does not take`);
  return key;
}

/** Every media file the catalog names, in a stable order: per game in hand order its poster, its clip encodings (MP4 first) and its still. Each path once. */
export function mediaSources(entries: ReadonlyArray<GameEntry>): MediaSource[] {
  const sources: MediaSource[] = [];
  const seen = new Set<string>();
  const add = (path: string | undefined, role: MediaRole) => {
    if (!path || seen.has(path)) return;
    if (!isMediaPath(path) || !path.startsWith('/catalog/assets/')) throw new Error(`media: ${path} is not under /catalog/assets/`);
    seen.add(path);
    sources.push({ path, role });
  };
  for (const entry of entries) {
    add(entry.preview?.poster, 'poster');
    for (const clip of previewClips(entry.preview)) add(clip, 'clip');
    add(entry.preview?.still, 'still');
  }
  return sources;
}

export interface MediaDirs {
  /** `apps/web/public/catalog` (served at `/catalog`). */
  catalogDir: string;
}

/** Where a local media path lives on disk. */
export function diskPath(path: string, { catalogDir }: MediaDirs): string {
  if (path.startsWith('/catalog/')) return join(catalogDir, ...path.slice('/catalog/'.length).split('/'));
  throw new Error(`media: ${path} is not under /catalog/`);
}

/** A source read from disk: its size, hash, type and key. Throws when the file is missing or empty. */
export function readMediaFile(source: MediaSource, dirs: MediaDirs): MediaFile {
  const file = diskPath(source.path, dirs);
  if (!existsSync(file) || !statSync(file).isFile()) throw new Error(`media: ${source.path} is missing on disk (${posix.basename(file)})`);
  const bytes = readFileSync(file);
  if (bytes.length === 0) throw new Error(`media: ${source.path} is empty`);
  const sha256 = sha256Hex(bytes);
  return { ...source, file, bytes: bytes.length, sha256, type: mediaType(source.path), key: mediaKey(source.role, source.path, sha256) };
}

export function collectMedia(entries: ReadonlyArray<GameEntry>, dirs: MediaDirs): MediaFile[] {
  return keyed(mediaSources(entries).map((source) => readMediaFile(source, dirs)));
}

/** The files, refused when two different files make one key. */
function keyed(files: MediaFile[]): MediaFile[] {
  const byKey = new Map<string, MediaFile>();
  for (const file of files) {
    const other = byKey.get(file.key);
    if (other && other.sha256 !== file.sha256) throw new Error(`media: ${file.path} and ${other.path} make the same key ${file.key}`);
    byKey.set(file.key, file);
  }
  return files;
}

/** The headers of the PUT that stores a file: its type, the immutable cache header and its full SHA-256 as metadata. */
export function putHeaders(file: Pick<MediaFile, 'type' | 'sha256'>): Record<string, string> {
  return { 'content-type': file.type, 'cache-control': MEDIA_CACHE_CONTROL, 'x-amz-meta-sha256': file.sha256 };
}

/** What a HEAD said about a key: absent, or present with the SHA-256 stored beside it (absent for an object stored without it) and its size. */
export type Presence = { present: false } | { present: true; sha256?: string; bytes?: number };

export interface UploadPlan {
  /** Files whose key the bucket lacks: to PUT. */
  upload: MediaFile[];
  /** Files already stored under their key: skipped. */
  present: MediaFile[];
  /** Keys the bucket holds with other bytes (a hash clash, or a hand-made object): never overwritten, the run stops. */
  conflicts: MediaFile[];
  /** Bytes to upload, and of every file. */
  uploadBytes: number;
  totalBytes: number;
}

/**
 * Splits the files by what the bucket holds: an absent key is uploaded, a key holding the same bytes
 * (stored SHA-256, else the size) is skipped, a key holding other bytes is a conflict. Each key once.
 */
export function planUpload(files: ReadonlyArray<MediaFile>, presence: (key: string) => Presence): UploadPlan {
  const plan: UploadPlan = { upload: [], present: [], conflicts: [], uploadBytes: 0, totalBytes: 0 };
  const done = new Set<string>();
  for (const file of files) {
    if (done.has(file.key)) continue;
    done.add(file.key);
    plan.totalBytes += file.bytes;
    const found = presence(file.key);
    if (!found.present) {
      plan.upload.push(file);
      plan.uploadBytes += file.bytes;
    } else if ((found.sha256 !== undefined && found.sha256 !== file.sha256) || (found.sha256 === undefined && found.bytes !== undefined && found.bytes !== file.bytes)) {
      plan.conflicts.push(file);
    } else {
      plan.present.push(file);
    }
  }
  return plan;
}

/** The media manifest of the files the bucket holds, sorted by path (the same files give the same bytes). */
export function buildMediaManifest(files: ReadonlyArray<Pick<MediaFile, 'path' | 'key'>>): MediaManifest {
  const objects: Record<string, string> = {};
  for (const file of [...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))) objects[file.path] = file.key;
  return { version: MEDIA_MANIFEST_VERSION, objects };
}

export const mediaManifestText = (manifest: MediaManifest): string => `${JSON.stringify(manifest, null, 2)}\n`;

/** `12.3 MB`-style sizes for the command line. */
export function sizeText(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
}
