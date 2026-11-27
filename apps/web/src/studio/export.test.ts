import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { inspectZip, storedZip } from '@sap/shared';
import type { Deck } from '@sap/deck';
import { EXPORT_PLAYER_URL } from '@sap/runtime/export';
import { STARTERS, deckFromStarter } from './starters';
import { EXPORT_COPY, makeExport, sizeWords, type ExportSources } from './export';

const run = deckFromStarter(STARTERS.find((s) => s.name === 'run-hop')!, 's-export0001', 'me');
const PNG = 'data:image/png;base64,iVBORw0KGgo=';

/** The web app's files, faked: the player, the jungle pack's manifest and its files, a library picture. */
function fake(photos: Record<string, string> = {}): ExportSources & { asked: string[] } {
  const asked: string[] = [];
  const manifest = JSON.parse(readFileSync(join(__dirname, '..', '..', 'public', 'packs', 'jungle', 'pack.json'), 'utf8')) as { atlases: Array<{ file: string }>; sounds: Array<{ file: string }> };
  return {
    asked,
    fetchText: async (url) => {
      asked.push(url);
      if (url === EXPORT_PLAYER_URL) return '/* player */';
      if (url === '/packs/jungle/pack.json') return JSON.stringify(manifest);
      throw new Error(`no ${url}`);
    },
    fetchBytes: async (url) => {
      asked.push(url);
      if (url.startsWith('/packs/jungle/') || url.startsWith('/library/')) return new Uint8Array([1, 2, 3]);
      throw new Error(`no ${url}`);
    },
    devicePhotos: async (refs) => Object.fromEntries(refs.filter((r) => photos[r]).map((r) => [r, photos[r] as string])),
    day: () => '2026-11-27',
  };
}

describe('Export as HTML5 (v2.0 step 21c)', () => {
  it('gathers the player, the pack and the pictures from the app and zips them in one folder that follows the rules', async () => {
    const drawn: Deck = { ...run, things: run.things.map((t) => (t.id === 'coin' ? { ...t, look: { ...t.look, art: 'photo:abc' } } : t)) };
    const sources = fake({ 'photo:abc': PNG });
    const made = await makeExport(drawn, sources);
    expect(made.name).toBe('s-export0001-html5.zip');
    expect(made.left).toEqual([]);
    expect(inspectZip(made.zip)).toMatchObject({ ok: true, entry: 's-export0001/index.html' });
    expect(sources.asked.slice(0, 2)).toEqual([EXPORT_PLAYER_URL, '/packs/jungle/pack.json']);
    expect(sources.asked).toContain('/packs/jungle/things-256.webp');
    expect(sources.asked).toContain('/packs/jungle/loop.wav');
    // Nothing leaves the app's own origin.
    expect(sources.asked.every((u) => u.startsWith('/'))).toBe(true);
  });

  it('a picture not on this device is left out and said; a player that cannot be read stops it', async () => {
    const drawn: Deck = { ...run, things: run.things.map((t) => (t.id === 'coin' ? { ...t, look: { ...t.look, art: 'photo:gone' } } : t)) };
    const made = await makeExport(drawn, fake());
    expect(made.left).toEqual(['photo:gone']);
    expect(EXPORT_COPY.left(1)).toBe('One picture isn’t on this device, so it shows as a shape.');
    const broken = { ...fake(), fetchText: async () => Promise.reject(new Error('offline')) };
    await expect(makeExport(run, broken)).rejects.toThrow('offline');
  });

  it('sizes in words', () => {
    expect(sizeWords(500)).toBe('1 KB');
    expect(sizeWords(421_888)).toBe('412 KB');
    expect(sizeWords(1_300_000)).toBe('1.2 MB');
    expect(storedZip([['a/index.html', 'x']]).length).toBeGreaterThan(0);
  });
});
