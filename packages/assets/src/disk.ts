import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, posix, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { BuiltLibrary } from './library';

/**
 * The library on disk: `apps/web/public/library/`, served by the feed origin at `/library/*`
 * (cross-origin readable, cached like the catalog). Written only by `npm run library` (or
 * `npm run catalog`, which writes the library first); `--check` and the unit test compare.
 */
export const LIBRARY_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', 'apps', 'web', 'public', 'library');

const toBytes = (content: string | Uint8Array) => (typeof content === 'string' ? Buffer.from(content, 'utf8') : Buffer.from(content));

function listFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  const walk = (at: string) => {
    for (const name of readdirSync(at)) {
      const full = join(at, name);
      if (statSync(full).isDirectory()) walk(full);
      else out.push(relative(dir, full).split(sep).join(posix.sep));
    }
  };
  walk(dir);
  return out.sort();
}

/** Files under `dir` the build would not write. */
export function strayLibraryFiles(dir: string, built: BuiltLibrary): string[] {
  const wanted = new Set(built.files.map((f) => f.path));
  return listFiles(dir).filter((path) => !wanted.has(path));
}

export interface LibraryWriteReport {
  written: string[];
  unchanged: string[];
  removed: string[];
}

function removeEmptyDirs(dir: string): void {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (!statSync(full).isDirectory()) continue;
    removeEmptyDirs(full);
    if (readdirSync(full).length === 0) rmSync(full, { recursive: true, force: true });
  }
}

/** Writes the build into `dir`, touching only files whose bytes change, and removes strays: a rerun converges. */
export function writeLibrary(dir: string, built: BuiltLibrary): LibraryWriteReport {
  const report: LibraryWriteReport = { written: [], unchanged: [], removed: [] };
  mkdirSync(dir, { recursive: true });
  for (const file of built.files) {
    const target = join(dir, file.path);
    const bytes = toBytes(file.content);
    if (existsSync(target) && readFileSync(target).equals(bytes)) {
      report.unchanged.push(file.path);
      continue;
    }
    mkdirSync(dirname(target), { recursive: true });
    writeFileSync(target, bytes);
    report.written.push(file.path);
  }
  for (const stray of strayLibraryFiles(dir, built)) {
    rmSync(join(dir, stray), { force: true });
    report.removed.push(stray);
  }
  removeEmptyDirs(dir);
  return report;
}

/** How `dir` differs from the build: one line per missing, changed or stray file; empty when up to date. */
export function checkLibrary(dir: string, built: BuiltLibrary): string[] {
  const problems: string[] = [];
  for (const file of built.files) {
    const target = join(dir, file.path);
    if (!existsSync(target)) problems.push(`missing: library/${file.path}`);
    else if (!readFileSync(target).equals(toBytes(file.content))) problems.push(`differs: library/${file.path}`);
  }
  for (const stray of strayLibraryFiles(dir, built)) problems.push(`stray: library/${stray}`);
  return problems;
}
