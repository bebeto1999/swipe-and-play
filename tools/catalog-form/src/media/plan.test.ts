import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { builtLibrary } from '@sap/assets';
import { MEDIA_CACHE_CONTROL, isMediaKey, parseMediaManifest } from '@sap/shared';
import { CATALOG_DEFINITIONS } from '../definitions';
import { buildCatalog } from '../form';
import { CATALOG_V2_DIR, buildDeckCatalog, sunsetsOnDisk } from '../deckCatalog';
import { mediaProblems } from './check';
import { HASH_LENGTH, MEDIA_TYPES, buildMediaManifest, collectDeckMedia, collectMedia, deckMediaSources, diskPath, mediaKey, mediaManifestText, mediaSources, mediaType, planUpload, putHeaders, readMediaFile, sha256Hex, type MediaFile, type Presence } from './plan';

const SHA = 'fe8ed7f70b4a5572ff00d6fca9cfee052b19ecf4ccb0796d7208bfa5050ddcd5';
const OTHER = '0'.repeat(64);

describe('media keys (step 28): named by content hash, cached forever', () => {
  it('names a game’s clip, still and poster by its id and the first 8 hex digits of the SHA-256', () => {
    expect(HASH_LENGTH).toBe(8);
    expect(mediaKey('clip', '/catalog/assets/neon-metronome/preview.mp4', SHA)).toBe('clips/neon-metronome.fe8ed7f7.mp4');
    expect(mediaKey('clip', '/catalog/assets/neon-metronome/preview.webm', SHA)).toBe('clips/neon-metronome.fe8ed7f7.webm');
    expect(mediaKey('still', '/catalog/assets/neon-metronome/preview.webp', SHA)).toBe('stills/neon-metronome.fe8ed7f7.webp');
    expect(mediaKey('poster', '/catalog/assets/neon-metronome/poster.svg', SHA)).toBe('posters/neon-metronome.fe8ed7f7.svg');
  });

  it('keeps the library’s template, slot and look in the key', () => {
    expect(mediaKey('library', '/library/tap-timing/backdrop/night-city.svg', SHA)).toBe('library/tap-timing/backdrop/night-city.fe8ed7f7.svg');
    expect(mediaKey('library', '/library/runner/jump/chip.wav', SHA)).toBe('library/runner/jump/chip.fe8ed7f7.wav');
  });

  it('changes the key when the bytes change, and refuses a path its role does not live at', () => {
    expect(mediaKey('clip', '/catalog/assets/a/preview.mp4', SHA)).not.toBe(mediaKey('clip', '/catalog/assets/a/preview.mp4', OTHER));
    expect(() => mediaKey('library', '/catalog/assets/a/poster.svg', SHA)).toThrow(/not a library file/);
    expect(() => mediaKey('clip', '/library/runner/hero/neon.svg', SHA)).toThrow(/preview file/);
    expect(() => mediaKey('clip', '/catalog/assets/a/preview.mp4', 'nothex')).toThrow(/SHA-256/);
  });

  it('gives each extension its content type and refuses others', () => {
    expect(MEDIA_TYPES).toEqual({ mp4: 'video/mp4', webm: 'video/webm', webp: 'image/webp', svg: 'image/svg+xml', png: 'image/png', wav: 'audio/wav' });
    // v1.2 step 6: a catalog game's own drawing, under drawings/<id>/<slot>.<hash8>.png.
    expect(mediaKey('drawing', '/catalog/assets/pixel-pup/runner.png', SHA)).toBe('drawings/pixel-pup/runner.fe8ed7f7.png');
    expect(() => mediaKey('drawing', '/catalog/assets/pixel-pup/poster.svg', SHA)).toThrow(/drawing/);
    expect(mediaType('/catalog/assets/a/preview.MP4')).toBe('video/mp4');
    expect(() => mediaType('/catalog/a.json')).toThrow(/content type/);
  });

  it('stores every object with its type, the year-long immutable cache header and its SHA-256', () => {
    expect(putHeaders({ type: 'video/mp4', sha256: SHA })).toEqual({ 'content-type': 'video/mp4', 'cache-control': 'public, max-age=31536000, immutable', 'x-amz-meta-sha256': SHA });
    expect(MEDIA_CACHE_CONTROL).toContain('immutable');
  });
});

describe('the media the catalog names', () => {
  const built = buildCatalog(CATALOG_DEFINITIONS);
  const library = builtLibrary().library;

  it('lists each game’s poster, clips (MP4 first) and still, then every library file, each path once', () => {
    const sources = mediaSources(built.entries, library);
    const first = built.entries[0]!.id;
    expect(sources.slice(0, 4)).toEqual([
      { path: `/catalog/assets/${first}/poster.svg`, role: 'poster' },
      { path: `/catalog/assets/${first}/preview.mp4`, role: 'clip' },
      { path: `/catalog/assets/${first}/preview.webm`, role: 'clip' },
      { path: `/catalog/assets/${first}/preview.webp`, role: 'still' },
    ]);
    expect(sources.filter((s) => s.role === 'clip')).toHaveLength(built.entries.length * 2);
    expect(sources.filter((s) => s.role === 'library')).toHaveLength(Object.values(library.templates).flatMap((slots) => Object.values(slots).flat()).length);
    expect(new Set(sources.map((s) => s.path)).size).toBe(sources.length);
  });

  it('reads the real files into valid keys under the four prefixes', () => {
    const files = collectMedia(built.entries, library, { catalogDir: join(__dirname, '..', '..', '..', '..', 'apps', 'web', 'public', 'catalog'), libraryDir: join(__dirname, '..', '..', '..', '..', 'apps', 'web', 'public', 'library') });
    expect(files.every((f) => isMediaKey(f.key) && f.key.includes(`.${f.sha256.slice(0, 8)}.`))).toBe(true);
    expect(files.filter((f) => f.type === 'video/mp4')).toHaveLength(built.entries.length);
  });
});

describe('reading a file', () => {
  let dir = '';
  afterEach(() => rmSync(dir, { recursive: true, force: true }));

  it('maps local paths to the two folders and hashes what is on disk', () => {
    dir = mkdtempSync(join(tmpdir(), 'sap-media-'));
    const dirs = { catalogDir: join(dir, 'catalog'), libraryDir: join(dir, 'library') };
    mkdirSync(join(dirs.catalogDir, 'assets', 'a'), { recursive: true });
    writeFileSync(join(dirs.catalogDir, 'assets', 'a', 'preview.mp4'), 'clip bytes');
    expect(diskPath('/library/runner/hero/neon.svg', dirs)).toBe(join(dirs.libraryDir, 'runner', 'hero', 'neon.svg'));
    const file = readMediaFile({ path: '/catalog/assets/a/preview.mp4', role: 'clip' }, dirs);
    expect(file).toMatchObject({ bytes: 10, sha256: sha256Hex(Buffer.from('clip bytes')), type: 'video/mp4', key: `clips/a.${sha256Hex(Buffer.from('clip bytes')).slice(0, 8)}.mp4` });
    expect(() => readMediaFile({ path: '/catalog/assets/a/preview.webm', role: 'clip' }, dirs)).toThrow(/missing/);
    expect(() => diskPath('/catalog-x/a.svg', dirs)).toThrow();
  });
});

describe('the upload plan', () => {
  const file = (path: string, sha256: string, bytes = 100): MediaFile => ({ path, role: 'clip', file: path, bytes, sha256, type: 'video/mp4', key: mediaKey('clip', path, sha256) });
  const a = file('/catalog/assets/a/preview.mp4', SHA, 300);
  const b = file('/catalog/assets/b/preview.mp4', OTHER, 200);

  it('uploads what the bucket lacks and skips what it holds (HEAD first: idempotent)', () => {
    const stored = new Map<string, Presence>([[a.key, { present: true, sha256: SHA, bytes: 300 }]]);
    const plan = planUpload([a, b], (key) => stored.get(key) ?? { present: false });
    expect(plan.upload).toEqual([b]);
    expect(plan.present).toEqual([a]);
    expect(plan).toMatchObject({ conflicts: [], uploadBytes: 200, totalBytes: 500 });
    const again = planUpload([a, b], () => ({ present: true }));
    expect(again.upload).toEqual([]);
    expect(again.present).toHaveLength(2);
  });

  it('never overwrites a key holding other bytes', () => {
    expect(planUpload([a], () => ({ present: true, sha256: OTHER })).conflicts).toEqual([a]);
    expect(planUpload([a], () => ({ present: true, bytes: 1 })).conflicts).toEqual([a]);
    expect(planUpload([a], () => ({ present: true, bytes: 300 })).present).toEqual([a]);
  });

  it('plans each key once', () => {
    const plan = planUpload([a, { ...a, path: '/catalog/assets/a/copy.mp4' }], () => ({ present: false }));
    expect(plan.upload).toHaveLength(1);
  });

  it('writes a sorted, valid manifest of local path → key, the same bytes for the same files', () => {
    const manifest = buildMediaManifest([b, a]);
    expect(Object.keys(manifest.objects)).toEqual([a.path, b.path]);
    expect(manifest.objects[a.path]).toBe(a.key);
    expect(parseMediaManifest(JSON.parse(mediaManifestText(manifest)))).toEqual(manifest);
    expect(mediaManifestText(buildMediaManifest([a, b]))).toBe(mediaManifestText(manifest));
  });
});

describe('the gated decks’ media (the deck media step)', () => {
  const v1 = buildCatalog(CATALOG_DEFINITIONS);
  const decks = buildDeckCatalog(v1.games, undefined, sunsetsOnDisk());

  it('a deck’s poster, clips and still take the same kind of keys as a v1 game’s', () => {
    expect(mediaKey('clip', '/catalog/v2/assets/puff-flyer/preview.mp4', SHA)).toBe('clips/puff-flyer.fe8ed7f7.mp4');
    expect(mediaKey('still', '/catalog/v2/assets/puff-flyer/preview.webp', SHA)).toBe('stills/puff-flyer.fe8ed7f7.webp');
    expect(mediaKey('poster', '/catalog/v2/assets/puff-flyer/poster.svg', SHA)).toBe('posters/puff-flyer.fe8ed7f7.svg');
    expect(() => mediaKey('clip', '/catalog/v3/assets/puff-flyer/preview.mp4', SHA)).toThrow(/preview file/);
  });

  it('lists every deck’s poster, clips (MP4 first) and still, in catalog order, and maps them to the gated folder', () => {
    const sources = deckMediaSources(decks.entries);
    expect(sources).toHaveLength(decks.entries.length * 4);
    const first = decks.entries[0]!.id;
    expect(sources.slice(0, 4)).toEqual([
      { path: `/catalog/v2/assets/${first}/poster.svg`, role: 'poster' },
      { path: `/catalog/v2/assets/${first}/preview.mp4`, role: 'clip' },
      { path: `/catalog/v2/assets/${first}/preview.webm`, role: 'clip' },
      { path: `/catalog/v2/assets/${first}/preview.webp`, role: 'still' },
    ]);
    const dirs = { catalogDir: 'c', libraryDir: 'l', gatedDir: 'g' };
    expect(diskPath(`/catalog/v2/assets/${first}/poster.svg`, dirs)).toBe(join('g', 'assets', first, 'poster.svg'));
    expect(() => diskPath(`/catalog/v2/assets/${first}/poster.svg`, { catalogDir: 'c', libraryDir: 'l' })).toThrow(/gated/);
    expect(() => deckMediaSources([{ id: 'x', preview: { poster: '/catalog/assets/x/poster.svg' } }])).toThrow(/not under/);
  });

  it('reads the real files into valid keys; a deck not in the gated media.json is refused as a v1 game’s file is', () => {
    const files = collectDeckMedia(decks.entries, { catalogDir: 'unused', libraryDir: 'unused', gatedDir: CATALOG_V2_DIR });
    expect(files.length).toBe(decks.entries.length * 4);
    for (const file of files) expect(isMediaKey(file.key), file.key).toBe(true);
    const manifest = buildMediaManifest(files);
    expect(parseMediaManifest(JSON.parse(mediaManifestText(manifest)))).toEqual(manifest);
    expect(mediaProblems(files, manifest, 'catalog-v2/media.json')).toEqual([]);
    const { [files[1]!.path]: _dropped, ...rest } = manifest.objects;
    expect(mediaProblems(files, { version: 1, objects: rest }, 'catalog-v2/media.json')).toEqual([`media: ${files[1]!.path} has no entry in catalog-v2/media.json: not in the bucket (npm run media:upload)`]);
    expect(mediaProblems(files, { version: 1, objects: { ...manifest.objects, [files[0]!.path]: 'posters/x.00000000.svg' } }, 'catalog-v2/media.json')[0]).toMatch(/changed since its upload/);
    expect(mediaProblems(files, null, 'catalog-v2/media.json')).toEqual(['missing: catalog-v2/media.json (npm run media:upload writes it)']);
  });
});
