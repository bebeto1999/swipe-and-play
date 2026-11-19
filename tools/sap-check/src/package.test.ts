import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildExternal } from '@sap/catalog-form';
import { validateEntry } from '@sap/templates';
import { afterAll, describe, expect, it } from 'vitest';
import { FIXTURES_DIR } from './fixtures';
import { fieldProblems, packageBuild, packageDefinition, PackageError } from './package';

const FIELDS = { id: 'swing-dot', title: 'Swing Dot', creator: 'Fixture Games', moods: ['quick-reflex'], length: 'short', category: 'timing' };

describe('the package entry', () => {
  it('is the catalog form external kind: a submitted build at /builds/<id>/ with a recorded clip', () => {
    const definition = packageDefinition(FIELDS, { handleMode: false });
    expect(definition).toMatchObject({ kind: 'external', id: 'swing-dot', source: 'submitted', build: '/builds/swing-dot/', tags: ['quick-reflex'], preview: { clip: 'preview.webm', seconds: 7 } });
    expect(definition.handleMode).toBeUndefined();
    const { entry } = buildExternal(definition);
    expect(validateEntry(entry).ok).toBe(true);
    expect(entry.preview?.clips).toEqual(['/catalog/assets/swing-dot/preview.mp4', '/catalog/assets/swing-dot/preview.webm']);
  });

  it('carries the checker handle-mode tag', () => {
    expect(packageDefinition(FIELDS, { handleMode: true }).handleMode).toBe(true);
    expect(buildExternal(packageDefinition(FIELDS, { handleMode: true })).entry.handleMode).toBe(true);
  });

  it('refuses fields the catalog would refuse, in plain words', () => {
    expect(fieldProblems({ ...FIELDS, id: '2048', moods: ['happy', 'silly', 'chill', 'aim'], length: 'long', category: 'puzzle', title: '' })).toEqual([
      '--id: lower-case letters, digits and dashes, starting with a letter (at most 40)',
      '--title: 1 to 60 characters',
      '--moods: 1 to 3 different moods, comma-separated',
      '--moods: "happy" is not a mood (chill, quick-reflex, aim, rhythm, brainy, silly)',
      '--length: short or medium (a run up to 60 s, or up to 5 minutes)',
      '--category: one of timing, runner, physics',
    ]);
    expect(() => packageDefinition({ ...FIELDS, moods: [] }, { handleMode: false })).toThrow(PackageError);
  });
});

describe('packaging a build (the checker runs first)', () => {
  const out = mkdtempSync(join(tmpdir(), 'sap-package-'));
  afterAll(() => rmSync(out, { recursive: true, force: true }));

  it('writes a folder ready to publish, the build untouched, and copies it to the game origin on request', async () => {
    const games = join(out, 'games-builds');
    const result = await packageBuild({ ...FIELDS, build: join(FIXTURES_DIR, 'good'), out, clip: false, compare: false, toGames: games, now: () => new Date('2026-11-18T12:00:00Z') });
    const dir = join(out, 'swing-dot');
    expect(result.dir).toBe(dir);
    for (const file of ['builds/swing-dot/index.html', 'builds/swing-dot/game.js', 'builds/swing-dot/sap-sdk.js', 'catalog/swing-dot.json', 'catalog/assets/swing-dot/poster.svg', 'definition.json', 'check.json', 'check.txt', 'package.json']) expect(existsSync(join(dir, file)), file).toBe(true);
    expect(readFileSync(join(dir, 'builds/swing-dot/game.js'), 'utf8')).toBe(readFileSync(join(FIXTURES_DIR, 'good', 'game.js'), 'utf8'));
    const entry = JSON.parse(readFileSync(join(dir, 'catalog/swing-dot.json'), 'utf8')) as unknown;
    expect(validateEntry(entry).ok).toBe(true);
    expect(entry).toEqual(buildExternal(result.definition).entry);
    const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { check: { verdict: string }; wrapping: string; files: Array<{ path: string; sha256: string }> };
    expect(manifest.check.verdict).toBe('pass');
    expect(manifest.wrapping).toContain('nothing is injected');
    expect(manifest.files.map((f) => f.path)).toContain('builds/swing-dot/sap-sdk.js');
    expect(existsSync(join(games, 'swing-dot', 'index.html'))).toBe(true);
    await expect(packageBuild({ ...FIELDS, build: join(FIXTURES_DIR, 'good'), out, clip: false, compare: false })).rejects.toThrow(/exists/);
  });

  it('packages nothing when the checker fails the build', async () => {
    const attempt = packageBuild({ ...FIELDS, id: 'noisy', build: join(FIXTURES_DIR, 'autoplay'), out, clip: false, compare: false });
    await expect(attempt).rejects.toBeInstanceOf(PackageError);
    await attempt.catch((error: PackageError) => expect(error.report?.verdict).toBe('fail'));
    expect(existsSync(join(out, 'noisy'))).toBe(false);
  });
});
