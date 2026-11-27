import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Deck } from '@sap/deck';
import { inspectZip, storedZip } from '@sap/shared';
import { EXPORT_CSS, exportCredits, exportFiles, exportFolder, exportIndexHtml, exportPictureRefs, exportZipName } from './files';
import { buildExportPlayer } from './build';
import { checked } from '../test/decks';

const FIXTURES = join(__dirname, '..', '..', '..', 'deck', 'fixtures');
const PACKS = join(__dirname, '..', '..', '..', '..', 'apps', 'web', 'public', 'packs');
const deck: Deck = checked(JSON.parse(readFileSync(join(FIXTURES, 'run-hop.json'), 'utf8')));
const pack = JSON.parse(readFileSync(join(PACKS, 'jungle', 'pack.json'), 'utf8'));
const packFiles: Record<string, Uint8Array> = Object.fromEntries([...pack.atlases.map((a: { file: string }) => a.file), ...pack.sounds.map((s: { file: string }) => s.file)].map((f: string) => [f, new Uint8Array(readFileSync(join(PACKS, 'jungle', f)))]));
const drawn: Deck = { ...deck, things: deck.things.map((t) => (t.id === 'coin' ? { ...t, look: { ...t.look, art: 'photo:abc123' } } : t)) };
const PNG = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]);
const input = { deck: drawn, player: '/* player */', pack, packFiles, pictures: { 'photo:abc123': { bytes: PNG, type: 'png' as const } }, day: '2026-11-27', site: 'https://swipeandplay.pages.dev' };

describe('the exported game’s files (v2.0 step 21)', () => {
  it('one folder named after the game: the page, its look, the game, the player, the credits, the pack, the pictures', () => {
    const files = exportFiles(input);
    const names = files.map(([n]) => n);
    expect(exportFolder(deck)).toBe('fixture-run-hop');
    expect(exportZipName(deck)).toBe('fixture-run-hop-html5.zip');
    expect(names.slice(0, 5)).toEqual(['fixture-run-hop/index.html', 'fixture-run-hop/style.css', 'fixture-run-hop/game.js', 'fixture-run-hop/player.js', 'fixture-run-hop/CREDITS.txt']);
    expect(names).toContain('fixture-run-hop/pack/things-256.webp');
    expect(names).toContain('fixture-run-hop/pictures/1.png');
    // The sounds ride in game.js (no fetch: it plays from a folder opened on the device too).
    expect(names.some((n) => n.endsWith('.wav'))).toBe(false);
    const zip = storedZip(files);
    expect(inspectZip(zip)).toMatchObject({ ok: true, entry: 'fixture-run-hop/index.html' });
    // The same game gives the same zip.
    expect(storedZip(exportFiles(input))).toEqual(zip);
  });

  it('follows the rules: no inline script or style, nothing from another site, the game as a plain script', () => {
    const html = exportIndexHtml({ title: 'A <b>"game"</b>', creator: 'Kofi & Ama' });
    expect(html).not.toMatch(/<script>|<script(?![^>]*src=)|style=|<style/);
    expect(html).toContain('<title>A &lt;b&gt;&quot;game&quot;&lt;/b&gt;</title>');
    expect(html).toContain('by Kofi &amp; Ama');
    expect(html.match(/(?:src|href)="([^"]+)"/g)?.every((a) => !/https?:|\/\//.test(a))).toBe(true);
    expect(EXPORT_CSS).toContain('touch-action: pan-y pinch-zoom');
    const game = exportFiles(input).find(([n]) => n.endsWith('/game.js'))?.[1] as string;
    const json = JSON.parse(game.slice(game.indexOf('= ') + 2, game.lastIndexOf(';')));
    expect(json.deck.id).toBe('fixture-run-hop');
    expect(json.pictures).toEqual({ 'photo:abc123': 'pictures/1.png' });
    expect(Object.keys(json.sounds).sort()).toEqual(pack.sounds.map((x: { file: string }) => x.file).sort());
    expect(json.pack.pack).toBe('jungle');
  });

  it('keeps the credit lines: the maker, the pack’s licences and sources, the pictures', () => {
    const credits = exportCredits({ ...input, deck: { ...drawn, bricks: [{ id: 'coin-run', title: 'Coin run', creator: 'kofi' }] } });
    expect(credits).toContain('Made by harness in Swipe And Play Studio (https://swipeandplay.pages.dev).');
    expect(credits).toContain('Made with the brick "Coin run" by kofi.');
    expect(credits).toContain('Art and sounds: the Jungle pack.');
    expect(credits).toContain('- own: synthesized by @sap/assets in the chip sound look for the Jungle pack');
    expect(credits).toContain('One picture drawn by harness.');
    expect(exportPictureRefs(drawn)).toEqual(['photo:abc123']);
    expect(exportPictureRefs(deck)).toEqual([]);
  });

  it('the player is one classic script: no import, no module, no address of its own', async () => {
    const player = await buildExportPlayer();
    expect(player.length).toBeGreaterThan(10_000);
    expect(player).not.toMatch(/^\s*import\s|\bimport\(|export\s*\{/m);
    expect(player).not.toContain('localhost');
    // No address of its own: the only ones in it are zod's JSON Schema names (identifiers, never fetched).
    const addresses = [...new Set(player.match(/https?:\/\/[a-z0-9.-]+\.[a-z]{2,}/gi) ?? [])];
    expect(addresses.filter((a) => !/json-schema\.org$/.test(a))).toEqual([]);
  }, 60_000);
});
