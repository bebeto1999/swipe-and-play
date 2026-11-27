import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CLIP_BUDGET_BYTES } from '@sap/shared';
import { CLIP_MANIFEST_FILE, type ClipEntry, type GameEntry } from '@sap/templates';
import { afterEach, describe, expect, it } from 'vitest';
import { CLIP_PREVIEW, DEFINITIONS } from '../definitions';
import { buildCatalog, checkCatalog } from '../form';
import { catalogPath, clipGames, clipProblems, emptyClipManifest, sha256, withClip, writeClipManifest } from './manifest';

// The clip manifest on disk (step 22): a one-game catalog in a temp folder, its "recorded" files
// written by hand, and the manifest the recorder would write for them.

let dir = '';
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true });
  dir = '';
});

const def = () => ({ ...structuredClone(DEFINITIONS[0]!), preview: { ...CLIP_PREVIEW } });

function recorded(game: GameEntry, sizes: { mp4?: number; webm?: number; webp?: number } = {}): ClipEntry {
  const file = (url: string, size: number) => {
    const bytes = Buffer.alloc(size, url.length % 251);
    const path = join(dir, url.replace(/^\/catalog\//, ''));
    mkdirSync(join(path, '..'), { recursive: true });
    writeFileSync(path, bytes);
    return { url, bytes: size, sha256: sha256(bytes) };
  };
  const [mp4, webm] = game.preview!.clips!;
  return {
    id: game.id,
    files: [
      { type: 'video/mp4; codecs="avc1.4D401F"', ...file(mp4!, sizes.mp4 ?? 200_000) },
      { type: 'video/webm; codecs="vp9"', ...file(webm!, sizes.webm ?? 150_000) },
    ],
    still: { type: 'image/webp', ...file(game.preview!.still!, sizes.webp ?? 20_000) },
    seconds: 7,
    window: { from: 2.8, to: 9.8 },
    liveliness: 0.5,
    recordedAt: '2026-11-18T09:00:00.000Z',
    from: 'real-play',
    take: { seconds: 20, fps: 25, firstFrame: true },
  };
}

describe('the clip manifest on disk (step 22)', () => {
  it('is up to date when every clip game has its entry and every file is the one it describes', () => {
    dir = mkdtempSync(join(tmpdir(), 'sap-clips-'));
    const built = buildCatalog([def()]);
    const game = clipGames(built.entries)[0]!;
    expect(clipGames(built.entries).map((g) => g.id)).toEqual([game.id]);
    writeClipManifest(dir, withClip(emptyClipManifest(), recorded(game), [game.id]));
    expect(clipProblems(dir, built.entries)).toEqual([]);
  });

  it('reports a game without an entry, a file that is not the one described, and a file over the budget', () => {
    dir = mkdtempSync(join(tmpdir(), 'sap-clips-'));
    const built = buildCatalog([def()]);
    const game = clipGames(built.entries)[0]!;
    writeClipManifest(dir, emptyClipManifest());
    expect(clipProblems(dir, built.entries)).toEqual([`invalid: ${CLIP_MANIFEST_FILE} clips: no clip for "${game.id}"`]);

    const entry = recorded(game);
    writeClipManifest(dir, withClip(emptyClipManifest(), entry, [game.id]));
    writeFileSync(join(dir, 'assets', game.id, 'preview.webm'), 'something else');
    expect(clipProblems(dir, built.entries)).toEqual([`stale: assets/${game.id}/preview.webm is not the file ${CLIP_MANIFEST_FILE} describes (record it again: npm run catalog:clips -- --force ${game.id})`]);

    writeFileSync(join(dir, 'assets', game.id, 'preview.webm'), Buffer.alloc(CLIP_BUDGET_BYTES + 1));
    expect(clipProblems(dir, built.entries)[0]).toBe(`over budget: assets/${game.id}/preview.webm is ${CLIP_BUDGET_BYTES + 1} bytes, the budget ${CLIP_BUDGET_BYTES}`);

    const big = recorded(game, { mp4: CLIP_BUDGET_BYTES + 1 });
    writeClipManifest(dir, withClip(emptyClipManifest(), big, [game.id]));
    expect(clipProblems(dir, built.entries)).toEqual([`invalid: ${CLIP_MANIFEST_FILE} clips[0].files[0].bytes: ${CLIP_BUDGET_BYTES + 1} bytes is over the clip budget of ${CLIP_BUDGET_BYTES}`]);
  });

  it('wants the entry to match what the catalog names: files, still and length', () => {
    dir = mkdtempSync(join(tmpdir(), 'sap-clips-'));
    const built = buildCatalog([def()]);
    const game = clipGames(built.entries)[0]!;
    const entry = recorded(game);
    writeClipManifest(dir, withClip(emptyClipManifest(), { ...entry, seconds: 8, window: { from: 1, to: 9 }, files: entry.files.slice(1) }, [game.id]));
    const problems = clipProblems(dir, built.entries);
    expect(problems).toHaveLength(2);
    expect(problems[0]).toMatch(/^differs: clips\.json lists .*preview\.webm for /);
    expect(problems[1]).toMatch(/is 8 s, the catalog says 7 s/);
  });

  it('is part of the catalog check: the manifest and every clip file are recorded files', () => {
    dir = mkdtempSync(join(tmpdir(), 'sap-clips-'));
    const built = buildCatalog([def()]);
    expect(checkCatalog(dir, built).filter((p) => p.startsWith('missing:') && p.includes(CLIP_MANIFEST_FILE))).toHaveLength(1);
  });

  it('keeps one entry per game in catalog order, replacing a game’s old entry and dropping games that left', () => {
    dir = mkdtempSync(join(tmpdir(), 'sap-clips-'));
    const games = buildCatalog(DEFINITIONS.slice(0, 3).map((d) => ({ ...d, preview: { ...CLIP_PREVIEW } }))).entries;
    const [a, b, c] = games.map((g) => recorded(g));
    let manifest = withClip(emptyClipManifest(), c!, games.map((g) => g.id));
    manifest = withClip(manifest, a!, games.map((g) => g.id));
    manifest = withClip(manifest, { ...b!, liveliness: 0.1 }, games.map((g) => g.id));
    manifest = withClip(manifest, { ...b!, liveliness: 0.9 }, games.map((g) => g.id));
    expect(manifest.clips.map((e) => [e.id, e.liveliness])).toEqual([
      [a!.id, 0.5],
      [b!.id, 0.9],
      [c!.id, 0.5],
    ]);
    expect(withClip(manifest, a!, [a!.id]).clips.map((e) => e.id), 'games no longer in the catalog go').toEqual([a!.id]);
  });
});

describe('a gated catalog’s clips (the deck media step)', () => {
  it('holds the decks’ clips.json to the same rules under the gated folder’s own prefix', () => {
    dir = mkdtempSync(join(tmpdir(), 'sap-clips-'));
    const at = '/catalog/v2/assets/puff-flyer/';
    const deck = { id: 'puff-flyer', preview: { poster: `${at}poster.svg`, clips: [`${at}preview.mp4`, `${at}preview.webm`], still: `${at}preview.webp`, seconds: 7 } };
    const file = (url: string, size: number) => {
      const bytes = Buffer.alloc(size, 7);
      const path = join(dir, url.replace(/^\/catalog\/v2\//, ''));
      mkdirSync(join(path, '..'), { recursive: true });
      writeFileSync(path, bytes);
      return { url, bytes: size, sha256: sha256(bytes) };
    };
    const entry: ClipEntry = {
      id: deck.id,
      files: [
        { type: 'video/mp4; codecs="avc1.4D401F"', ...file(`${at}preview.mp4`, 1000) },
        { type: 'video/webm; codecs="vp9"', ...file(`${at}preview.webm`, 1000) },
      ],
      still: { type: 'image/webp', ...file(`${at}preview.webp`, 100) },
      seconds: 7,
      window: { from: 2, to: 9 },
      liveliness: 0.4,
      recordedAt: '2026-11-27T09:00:00.000Z',
      from: 'real-play',
      take: { seconds: 20, fps: 25, firstFrame: true },
    };
    writeClipManifest(dir, withClip(emptyClipManifest(), entry, [deck.id]));
    expect(catalogPath(`${at}preview.mp4`, '/catalog/v2/')).toBe('assets/puff-flyer/preview.mp4');
    expect(clipProblems(dir, [deck], { base: '/catalog/v2/' })).toEqual([]);
    // Read as the published catalog's, the same files are in the wrong folder.
    expect(clipProblems(dir, [deck]).join('\n')).toMatch(/not in the game's folder \/catalog\/assets\/puff-flyer\//);
    writeFileSync(join(dir, 'assets', 'puff-flyer', 'preview.webm'), Buffer.alloc(1000, 8));
    expect(clipProblems(dir, [deck], { base: '/catalog/v2/' })).toEqual(['stale: assets/puff-flyer/preview.webm is not the file clips.json describes (record it again: npm run catalog:clips -- --force puff-flyer)']);
  });
});
