import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { SDK_GUIDE_URL, SDK_VERSION } from './sdk';

/**
 * The SDK's drop-in files (step 40), made from `src/sdk.ts` by the TypeScript compiler alone (no
 * bundler: the SDK has no imports, so a transpile is the whole build) and committed under `bundle/`:
 *
 * - `sap-sdk.js`: one classic script (an IIFE) a developer puts in their build and loads with one
 *   `<script src="sap-sdk.js"></script>`; it sets `window.SAP`.
 * - `sap-sdk.mjs`: the same as an ES module (`import { SAP } from './sap-sdk.mjs'`).
 * - `sap-sdk.d.ts`: the types, for the module and for the global `SAP`.
 *
 * Builds that ship the SDK in this repo (the reference build Pop Parade, the checker's fixtures) keep
 * a byte-for-byte copy of `sap-sdk.js` (`SDK_COPY_DIRS`); `npm run sdk` rewrites them all and
 * `npm run sdk -- --check` (and a unit test) fails when any differs.
 */
export const PACKAGE_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const ROOT_DIR = resolve(PACKAGE_DIR, '..', '..');
export const BUNDLE_DIR = join(PACKAGE_DIR, 'bundle');
export const SOURCE_FILE = join(PACKAGE_DIR, 'src', 'sdk.ts');
export const SDK_SCRIPT = 'sap-sdk.js';
/**
 * Folders whose sub-folders (builds) may carry a copy of `sap-sdk.js`, relative to the repo root (step 41: `apps/web/public/sdk/`,
 * the download on Submit a game). The merge (2026-12-08): `packages/mminer/media/sdk/`, the copy mMiner Studio puts in every
 * build it makes; the automated review rebuilds a studio game byte for byte with this repo's SDK, so a stale studio copy
 * would fail every studio game ("rebuild" on sap-sdk.js).
 */
export const SDK_COPY_DIRS = ['apps/games/public/builds', 'tools/sap-check/fixtures', 'apps/web/public', 'packages/mminer/media'] as const;

export interface BundleFile {
  name: string;
  content: string;
}

const banner = (what: string) =>
  `/*! @sap/sdk ${SDK_VERSION}: the Swipe And Play game SDK (${what}). Developer guide: ${SDK_GUIDE_URL} One file, no dependencies.\n * Generated from packages/sdk/src/sdk.ts by \`npm run sdk\`: do not edit. */\n`;

const lf = (text: string) => text.replace(/\r\n/g, '\n');

/** The three drop-in files, from the source text (deterministic for a given TypeScript version). */
export function bundleSdk(source: string = readFileSync(SOURCE_FILE, 'utf8')): BundleFile[] {
  const compile = (module: ts.ModuleKind) =>
    lf(ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2019, module, removeComments: false, newLine: ts.NewLineKind.LineFeed } }).outputText);
  const commonJs = compile(ts.ModuleKind.CommonJS)
    .replace(/^"use strict";\n/, '')
    .replace(/^\/\/# sourceMappingURL=.*$/m, '')
    .trimEnd();
  const indented = commonJs
    .split('\n')
    .map((line) => (line ? `  ${line}` : line))
    .join('\n');
  const script = `${banner('classic script: window.SAP')}(function () {\n  'use strict';\n  var exports = {};\n${indented}\n})();\n`;
  const esm = `${banner('ES module')}${compile(ts.ModuleKind.ESNext).replace(/^\/\/# sourceMappingURL=.*$/m, '').trimEnd()}\n`;
  const declared = ts.transpileDeclaration(source, { compilerOptions: { target: ts.ScriptTarget.ES2019, module: ts.ModuleKind.ESNext } });
  if (declared.diagnostics?.length) throw new Error(`sdk.ts: the declarations cannot be emitted on their own: ${declared.diagnostics.map((d) => ts.flattenDiagnosticMessageText(d.messageText, ' ')).join('; ')}`);
  const types = `${banner('types')}${lf(declared.outputText).trimEnd()}\n\ndeclare global {\n  interface Window {\n    SAP: SapSdk;\n  }\n  var SAP: SapSdk;\n}\n`;
  return [
    { name: SDK_SCRIPT, content: script },
    { name: 'sap-sdk.mjs', content: esm },
    { name: 'sap-sdk.d.ts', content: types },
  ];
}

/** Every committed copy of the classic script in a build (`<copy dir>/<build>/sap-sdk.js`), absolute paths. */
export function sdkCopies(root: string = ROOT_DIR): string[] {
  const copies: string[] = [];
  for (const dir of SDK_COPY_DIRS) {
    const base = join(root, dir);
    if (!existsSync(base)) continue;
    for (const name of readdirSync(base)) {
      const file = join(base, name, SDK_SCRIPT);
      if (statSync(join(base, name)).isDirectory() && existsSync(file)) copies.push(file);
    }
  }
  return copies.sort();
}

/** What differs from a fresh bundle: one line per stale or missing file (empty when everything is current). */
export function sdkProblems(root: string = ROOT_DIR, files: BundleFile[] = bundleSdk()): string[] {
  const problems: string[] = [];
  const read = (path: string) => (existsSync(path) ? lf(readFileSync(path, 'utf8')) : null);
  for (const file of files) {
    const path = join(BUNDLE_DIR, file.name);
    if (read(path) !== file.content) problems.push(`${relative(root, path).replace(/\\/g, '/')} is not the current bundle (npm run sdk)`);
  }
  const script = files.find((f) => f.name === SDK_SCRIPT)?.content;
  for (const copy of sdkCopies(root)) if (read(copy) !== script) problems.push(`${relative(root, copy).replace(/\\/g, '/')} is an old copy of ${SDK_SCRIPT} (npm run sdk)`);
  return problems;
}

/** Writes the bundle and refreshes every copy; returns the paths written. */
export function writeSdk(root: string = ROOT_DIR, files: BundleFile[] = bundleSdk()): string[] {
  const written: string[] = [];
  for (const file of files) {
    const path = join(BUNDLE_DIR, file.name);
    writeFileSync(path, file.content);
    written.push(path);
  }
  const script = files.find((f) => f.name === SDK_SCRIPT)?.content ?? '';
  for (const copy of sdkCopies(root)) {
    writeFileSync(copy, script);
    written.push(copy);
  }
  return written;
}
