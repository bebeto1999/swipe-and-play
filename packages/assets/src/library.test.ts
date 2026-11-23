import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  LIBRARY_BUDGET_BYTES,
  LIBRARY_FILE,
  LIBRARY_MIN_LOOKS,
  MANIFESTS,
  describeIssues,
  libraryEntries,
  slotEntries,
  validateLibrary,
  type Library,
} from '@sap/templates';
import { afterEach, describe, expect, it } from 'vitest';
import { LIBRARY_DIR, checkLibrary, writeLibrary } from './disk';
import { LIBRARY_LICENSE, buildLibrary, builtLibrary } from './library';

const bytesOf = (content: string | Uint8Array) => (typeof content === 'string' ? Buffer.from(content, 'utf8') : Buffer.from(content));

describe('the library build (step 19)', () => {
  it('is deterministic: two builds write the same files, byte for byte', () => {
    const a = buildLibrary();
    const b = buildLibrary();
    expect(a.files.map((f) => f.path)).toEqual(b.files.map((f) => f.path));
    a.files.forEach((file, i) => expect(bytesOf(file.content).equals(bytesOf(b.files[i]!.content)), file.path).toBe(true));
    expect(builtLibrary()).toBe(builtLibrary());
  });

  it('has a manifest that passes the shared schema: every slot of every template with enough looks', () => {
    const { library, files } = buildLibrary();
    const checked = validateLibrary(library);
    expect(checked.ok, checked.ok ? '' : describeIssues(checked.issues)).toBe(true);
    for (const manifest of MANIFESTS) {
      expect(Object.keys(library.templates[manifest.id] ?? {}), manifest.id).toEqual(manifest.assetSlots.map((s) => s.id));
      for (const slot of manifest.assetSlots) expect(slotEntries(library, manifest.id, slot.id).length, `${manifest.id}/${slot.id}`).toBeGreaterThanOrEqual(LIBRARY_MIN_LOOKS[slot.kind]);
    }
    const json = files.find((f) => f.path === LIBRARY_FILE);
    expect(JSON.parse(String(json?.content))).toEqual(library);
    expect(library.license).toEqual(LIBRARY_LICENSE);
    expect(library.license.terms).toMatch(/Original work of the Swipe And Play project/);
  });

  it('keeps every file in its budget and its entry true to the file (size, path)', () => {
    const { library, files } = buildLibrary();
    const byPath = new Map(files.map((f) => [f.path, bytesOf(f.content)]));
    const entries = libraryEntries(library);
    expect(entries.length).toBe(files.length - 1);
    for (const entry of entries) {
      const bytes = byPath.get(entry.url.slice('/library/'.length));
      expect(bytes, entry.id).toBeDefined();
      expect(bytes!.length, entry.id).toBe(entry.bytes);
      expect(entry.bytes, `${entry.id} within the ${entry.kind} budget`).toBeLessThanOrEqual(LIBRARY_BUDGET_BYTES[entry.kind]);
    }
  });

  it('is on disk exactly as built (run `npm run library` or `npm run catalog` after changing a generator)', () => {
    expect(existsSync(LIBRARY_DIR), LIBRARY_DIR).toBe(true);
    expect(checkLibrary(LIBRARY_DIR, buildLibrary())).toEqual([]);
    const onDisk = JSON.parse(readFileSync(join(LIBRARY_DIR, LIBRARY_FILE), 'utf8')) as Library;
    for (const entry of libraryEntries(onDisk)) expect(statSync(join(LIBRARY_DIR, entry.url.slice('/library/'.length))).size, entry.id).toBe(entry.bytes);
  });
});

describe('writing the library', () => {
  let dir = '';
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true });
    dir = '';
  });

  it('writes, converges on a rerun, rewrites a damaged file and removes strays', () => {
    dir = mkdtempSync(join(tmpdir(), 'sap-library-'));
    const built = buildLibrary();
    const first = writeLibrary(dir, built);
    expect(first.written.length).toBe(built.files.length);
    expect(checkLibrary(dir, built)).toEqual([]);
    expect(writeLibrary(dir, built)).toMatchObject({ written: [], removed: [] });

    writeFileSync(join(dir, 'tap-timing', 'hero', 'neon.svg'), '<svg/>');
    writeFileSync(join(dir, 'tap-timing', 'hero', 'old.svg'), '<svg/>');
    expect(checkLibrary(dir, built)).toEqual(['differs: library/tap-timing/hero/neon.svg', 'stray: library/tap-timing/hero/old.svg']);
    const again = writeLibrary(dir, built);
    expect(again.written).toEqual(['tap-timing/hero/neon.svg']);
    expect(again.removed).toEqual(['tap-timing/hero/old.svg']);
    rmSync(join(dir, 'runner', 'jump', 'chip.wav'));
    expect(checkLibrary(dir, built)).toEqual(['missing: library/runner/jump/chip.wav']);
    // v1.2 step 2 doubled the library (212 entries): writing it twice under a busy suite takes longer than the default 5 s.
  }, 30_000);
});
