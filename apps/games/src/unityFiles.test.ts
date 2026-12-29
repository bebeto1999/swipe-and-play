import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { afterEach, expect, it } from 'vitest';
// @ts-expect-error plain JavaScript, shared with scripts/deploy.mjs
import { wrongUnityFiles } from '../../../scripts/unity-files.mjs';

const made: string[] = [];
afterEach(() => made.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })));

function site(code: string, size: number) {
  const dir = mkdtempSync(path.join(tmpdir(), 'sap-unity-'));
  made.push(dir);
  mkdirSync(path.join(dir, 'assets'));
  mkdirSync(path.join(dir, 'builds', 'fall'), { recursive: true });
  mkdirSync(path.join(dir, 'builds', 'ours'));
  writeFileSync(path.join(dir, 'assets', 'unity-code-1.bin'), gzipSync(Buffer.alloc(500)));
  writeFileSync(path.join(dir, 'builds', 'fall', 'index.html'), `<div id="load" data-code="/assets/${code}" data-bytes="9">`);
  writeFileSync(path.join(dir, 'builds', 'fall', 'loader.js'), `x={wasmFileSize:${size},a:1}`);
  writeFileSync(path.join(dir, 'builds', 'ours', 'index.html'), '<p>a game of our own engine</p>');
  return dir;
}

it('every Unity game in the repo has the page, the code and the data of one build', () => {
  expect(wrongUnityFiles(fileURLToPath(new URL('../public', import.meta.url)))).toEqual([]);
}, 60_000);

it('finds data that was made with other code, and code that is missing', () => {
  expect(wrongUnityFiles(site('unity-code-1.bin', 500))).toEqual([]);
  expect(wrongUnityFiles(site('unity-code-1.bin', 501)).join()).toMatch(/^fall: its data was made with other code than \/assets\/unity-code-1\.bin/);
  expect(wrongUnityFiles(site('unity-code-2.bin', 500))).toEqual(['fall: /assets/unity-code-2.bin is not there']);
});
