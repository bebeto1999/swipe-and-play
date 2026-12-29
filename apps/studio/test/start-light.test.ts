// @vitest-environment jsdom
/**
 * The game maker opens fast on a slow line (2026-12-28): the page has its name before any file has come, says so when one does
 * not come, and the example games (2.9 MB) are asked for only when the gallery opens or a game starts from one.
 */
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import ts from 'typescript';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { EXAMPLES } from '@sap/mminer/examples';
import { EXAMPLE_LIST } from '@/studio/screens/games/examples';
import { startStudio } from '@/i18n/start';

const ROOT = join(import.meta.dirname, '../../..');

/** The file a static import names, or null for a package from outside this project (and for a stylesheet or data). */
function fileOf(from: string, name: string): string | null {
  const base = name.startsWith('.') ? join(dirname(from), name)
    : name.startsWith('@/') ? join(ROOT, 'apps/studio/src', name.slice(2))
    : name.startsWith('@sap/mminer') ? join(ROOT, 'packages/mminer/src', name.slice('@sap/mminer'.length))
    : name.startsWith('@sap/shared') ? join(ROOT, 'packages/shared/src', name.slice('@sap/shared'.length))
    : null;
  if (!base || /\.(css|json)$/.test(base)) return null;
  const found = [base, `${base}.ts`, `${base}.tsx`, `${base}.js`, join(base, 'index.ts')].find((file) => /\.[jt]sx?$/.test(file) && existsSync(file));
  if (!found) throw new Error(`${name} in ${from}: no such file`);
  return found;
}

/** Every file that comes with `start`: what it imports, and what those import. `import type` and `import()` bring nothing with them. */
function comesWith(start: string): Set<string> {
  const seen = new Set<string>();
  const todo = [start];
  for (let file = todo.pop(); file; file = todo.pop()) {
    if (seen.has(file)) continue;
    seen.add(file);
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, false, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
    for (const node of source.statements) {
      if (!(ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) || !node.moduleSpecifier || !ts.isStringLiteral(node.moduleSpecifier)) continue;
      if (ts.isImportDeclaration(node) ? node.importClause?.isTypeOnly : node.isTypeOnly) continue;
      const next = /\?/.test(node.moduleSpecifier.text) ? null : fileOf(file, node.moduleSpecifier.text);
      if (next) todo.push(next);
    }
  }
  return seen;
}

afterEach(() => vi.restoreAllMocks());

describe('the start of the game maker', () => {
  it('leaves the example games out: only the names of their pictures and their sections come with it', () => {
    const files = [...comesWith(join(ROOT, 'apps/studio/src/boot.tsx'))].map((file) => relative(ROOT, file).replace(/\\/g, '/'));
    expect(files).toContain('apps/studio/src/studio/screens/games/Gallery.tsx');
    expect(files.filter((file) => file.startsWith('packages/mminer/src/examples/')).sort()).toEqual(['packages/mminer/src/examples/images.ts', 'packages/mminer/src/examples/types.ts']);
    // Nor does the build put them in one file with what the start needs.
    expect(readFileSync(join(ROOT, 'apps/studio/vite.config.ts'), 'utf8')).not.toMatch(/manualChunks/);
  });

  it('shows the same games on the home screen as the gallery has: ids, names, pictures, colours, 2D or 3D, in order', () => {
    expect(EXAMPLE_LIST).toEqual(EXAMPLES.map(({ id, name, mode, color, image }) => ({ id, name, mode, color, image })));
  });

  it('has the name on a dark ground in the page itself', () => {
    const page = new DOMParser().parseFromString(readFileSync(join(ROOT, 'apps/studio/index.html'), 'utf8'), 'text/html');
    expect(page.querySelector('#app')?.textContent?.trim()).toBe('mMiner');
    expect(page.querySelector('style')?.textContent).toMatch(/html \{ background: #0E0A14; \}/);
    // Nothing is drawn while a stylesheet of the head is on its way, so the one from another site comes after the name.
    expect(page.head.querySelector('link[rel="stylesheet"]')).toBeNull();
    const fonts = page.querySelector('#app ~ link[rel="stylesheet"]');
    expect(fonts?.getAttribute('href')).toMatch(/^https:\/\/fonts\.googleapis\.com\//);
  });

  it('says so when its files do not come, in the maker’s language, with a button that loads the page again', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const root = document.createElement('div');
    const reload = vi.fn();
    const broken = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module'));
    await startStudio(broken, root, reload);
    expect(root.textContent).toBe('Could not load. Check your internet.Try again');
    root.querySelector('button')!.click();
    expect(reload).toHaveBeenCalledTimes(1);
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['fr-SN']);
    await startStudio(broken, root, reload);
    expect(root.textContent).toBe('Le chargement a échoué. Vérifie ta connexion.Réessayer');
  });
});
