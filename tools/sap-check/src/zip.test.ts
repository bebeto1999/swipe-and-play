import { describe, expect, it } from 'vitest';
import { inspectZip, storedZip, SUBMISSION_MAX_BYTES, SUBMISSION_ZIP_LIMITS } from '@sap/shared';
import { BUDGET } from './judge';
import { readZip, safeEntryName, writeZip, ZIP_LIMITS, ZipError } from './zip';

const text = (value: string) => new TextEncoder().encode(value);

describe('the zip reader and writer', () => {
  it('round-trips files, deterministically', () => {
    const entries = [
      { name: 'game/index.html', data: text('<!doctype html>') },
      { name: 'game/empty.txt', data: new Uint8Array(0) },
      { name: 'game/big.bin', data: new Uint8Array(100_000).fill(7) },
    ];
    const zip = writeZip(entries);
    expect(Buffer.from(writeZip(entries)).equals(Buffer.from(zip))).toBe(true);
    const back = readZip(zip);
    expect(back.map((e) => e.name)).toEqual(entries.map((e) => e.name));
    expect(back.map((e) => e.data.length)).toEqual([15, 0, 100_000]);
    expect(zip.length).toBeLessThan(1000);
  });

  it('refuses paths that climb out of the folder', () => {
    for (const name of ['../evil.js', 'a/../../evil.js', '/etc/passwd', 'C:/Windows/x.dll', 'a\\..\\..\\x']) expect(() => safeEntryName(name), name).toThrow(ZipError);
    expect(safeEntryName('a/./b//c.js')).toBe('a/b/c.js');
    expect(safeEntryName('folder/')).toBeNull();
  });

  it('refuses too many files, files too large, damaged data and what is not a zip', () => {
    const zip = writeZip([
      { name: 'a.txt', data: text('a') },
      { name: 'b.txt', data: new Uint8Array(5000) },
    ]);
    expect(() => readZip(zip, { maxEntries: 1, maxEntryBytes: 1e6, maxTotalBytes: 1e6 })).toThrow(/too many files/);
    expect(() => readZip(zip, { maxEntries: 10, maxEntryBytes: 1000, maxTotalBytes: 1e6 })).toThrow(/too large/);
    expect(() => readZip(zip, { maxEntries: 10, maxEntryBytes: 1e6, maxTotalBytes: 3000 })).toThrow(/unpacks to more/);
    const damaged = Uint8Array.from(writeZip([{ name: 'a.txt', data: text('hello hello hello') }]));
    const central = damaged.length - 22 - 46 - 'a.txt'.length;
    damaged[central + 16] = (damaged[central + 16] ?? 0) ^ 0xff; // the central directory's CRC no longer matches the data
    expect(() => readZip(damaged)).toThrow(/checksum/);
    expect(() => readZip(text('not a zip at all, just words'))).toThrow(/not a zip/);
  });
});

describe('step 41: the checker and the upload agree', () => {
  it('unpacks with the upload’s zip limits, and its size budget is the upload’s cap (15 MB)', () => {
    expect(ZIP_LIMITS).toEqual(SUBMISSION_ZIP_LIMITS);
    expect(BUDGET.transferBytes).toBe(SUBMISSION_MAX_BYTES);
  });

  it('reads every zip the upload takes (a stored zip with a wrapping folder) and the upload refuses what it refuses', () => {
    const zip = storedZip([['game/index.html', '<!doctype html>'], ['game/game.js', 'SAP.ready()']]);
    expect(inspectZip(zip)).toMatchObject({ ok: true, entry: 'game/index.html', files: 2 });
    expect(readZip(zip).map((e) => e.name)).toEqual(['game/index.html', 'game/game.js']);
    const climbing = storedZip([['../x.js', 'x'], ['index.html', 'x']]);
    expect(inspectZip(climbing)).toMatchObject({ ok: false, problem: 'unsafe-path' });
    expect(() => readZip(climbing)).toThrow(ZipError);
  });
});
