import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { LIBRARY_DIR, builtLibrary } from '@sap/assets';
import { CATALOG_DEFINITIONS } from '../definitions';
import { buildCatalog } from '../form';
import { mediaProblems, mediaSummary, readMediaManifest, writeMediaManifest } from './check';
import { buildMediaManifest, collectMedia, mediaKey, type MediaFile } from './plan';

const CATALOG_DIR = join(__dirname, '..', '..', '..', '..', 'apps', 'web', 'public', 'catalog');
const SHA = 'ab'.repeat(32);
const file = (path: string, role: MediaFile['role'], sha256 = SHA): MediaFile => ({ path, role, file: path, bytes: 10, sha256, type: 'video/mp4', key: mediaKey(role, path, sha256) });
const clip = file('/catalog/assets/a/preview.mp4', 'clip');
const sprite = file('/library/runner/hero/neon.svg', 'library');

describe('the media check (step 28, npm run catalog:check)', () => {
  it('passes when every file has its current key', () => {
    expect(mediaProblems([clip, sprite], buildMediaManifest([clip, sprite]))).toEqual([]);
    expect(mediaSummary([clip, sprite])).toContain('2 files');
  });

  it('fails when the manifest is missing, invalid, or lacks a published game’s clip', () => {
    expect(mediaProblems([clip], null)).toEqual([expect.stringMatching(/^missing: catalog\/media\.json/)]);
    expect(mediaProblems([clip], { version: 1, objects: { 'x': 'y' } })).toEqual([expect.stringMatching(/^invalid:/)]);
    expect(mediaProblems([clip, sprite], buildMediaManifest([sprite]))).toEqual([expect.stringContaining('/catalog/assets/a/preview.mp4 has no entry')]);
  });

  it('fails when a clip was re-recorded since its upload (its hash, so its key, changed)', () => {
    const rerecorded = file(clip.path, 'clip', 'cd'.repeat(32));
    const problems = mediaProblems([rerecorded], buildMediaManifest([clip]));
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('changed since its upload');
    expect(problems[0]).toContain(rerecorded.key);
  });

  it('fails on an entry for a file the catalog no longer names', () => {
    expect(mediaProblems([clip], buildMediaManifest([clip, sprite]))).toEqual([expect.stringContaining('no longer names')]);
  });
});

describe('the manifest on disk', () => {
  let dir = '';
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('is written once for the same files and read back', () => {
    dir = mkdtempSync(join(tmpdir(), 'sap-media-'));
    expect(readMediaManifest(dir)).toBeNull();
    expect(writeMediaManifest(dir, buildMediaManifest([clip]))).toBe(true);
    expect(writeMediaManifest(dir, buildMediaManifest([clip]))).toBe(false);
    expect(readMediaManifest(dir)).toEqual(buildMediaManifest([clip]));
  });

  it('covers every clip, still, poster and library file of the committed catalog, as on disk (else run npm run media:upload)', () => {
    const files = collectMedia(buildCatalog(CATALOG_DEFINITIONS).entries, builtLibrary().library, { catalogDir: CATALOG_DIR, libraryDir: LIBRARY_DIR });
    expect(mediaProblems(files, readMediaManifest(CATALOG_DIR))).toEqual([]);
  });
});
