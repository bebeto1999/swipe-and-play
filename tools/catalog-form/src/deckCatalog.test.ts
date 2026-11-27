import { describe, expect, it } from 'vitest';
import { HOUSE_HANDLE, HOUSE_NAME } from '@sap/shared';
import { nameProblems } from '@sap/shared/names';
import { CLASSIC_TEMPLATES } from '@sap/shared/catalog-v2';
import { deckNameProblems, deckTexts } from '@sap/deck';
import { CATALOG_DEFINITIONS } from './definitions';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { CATALOG_V2_DIR, DECK_CLIP_SECONDS, DeckCatalogError, GAMES_V2_SQL_FILE, buildDeckCatalog, checkDeckCatalog, deckPreview, deckStrays, gamesV2Sql, liteKnobs, missingDeckMedia, readFixture, sunsetsOnDisk, writeDeckCatalog } from './deckCatalog';
import { DECK_DEFINITIONS } from './decks';
import { buildCatalog } from './form';

/**
 * v2.0 step 20 (`e2catlg`): the gated catalog (`apps/web/catalog-v2/`), built from `decks.ts` beside the v1 catalog. Every
 * deck is a valid game wearing a pack on disk, its every name passes the names check, it is the house account's, three or
 * more a card kind with no pack twice among a kind; the v1 games keep their ids (converted, the first three templates on
 * the Classic shelf); the files on disk are what the definitions build.
 */
const v1 = buildCatalog(CATALOG_DEFINITIONS).games;
const built = buildDeckCatalog(v1, DECK_DEFINITIONS, sunsetsOnDisk());

describe('the gated catalog (step 20)', () => {
  it('is on disk exactly as the definitions build it (npm run catalog writes it)', () => {
    expect(checkDeckCatalog(CATALOG_V2_DIR, built)).toEqual([]);
  });

  it('every deck: valid with its pack, the house account’s, every title and name through the names check', () => {
    for (const deck of built.decks) {
      expect(deck.creator, deck.id).toBe(HOUSE_NAME);
      expect(deck.source).toBe('engine');
      expect(deckNameProblems(deck), deck.id).toEqual([]);
      expect(nameProblems([{ text: deck.title, title: true }]), deck.id).toEqual([]);
      expect(deck.remix, deck.id).toBeUndefined();
      expect(deck.preview, deck.id).toBeUndefined();
      expect(deckTexts(deck).join(' '), deck.id).not.toMatch(/flappy|angry bird|slither|geometry dash|hill climb/i);
    }
    for (const entry of built.index.games) {
      expect(entry).toMatchObject({ creator: HOUSE_NAME, creatorHandle: HOUSE_HANDLE, source: 'engine', url: `/catalog/v2/${entry.id}.json` });
      expect(entry.lite).toEqual(liteKnobs(entry.kinds as never));
    }
  });

  it('three decks or more a card kind, no pack twice among a kind, the mixed ones of several kinds', () => {
    const byShelf = new Map<string, string[]>();
    for (const entry of built.index.games) byShelf.set(entry.shelf, [...(byShelf.get(entry.shelf) ?? []), entry.pack]);
    for (const kind of ['run', 'arena', 'aim', 'beat', 'ask', 'tell', 'dress']) {
      const packs = byShelf.get(kind) ?? [];
      expect(packs.length, kind).toBeGreaterThanOrEqual(3);
      expect(new Set(packs).size, kind).toBe(packs.length);
    }
    for (const entry of built.index.games) {
      if (entry.shelf === 'mixed') expect(new Set(entry.kinds).size, entry.id).toBeGreaterThan(1);
      else expect(entry.kinds[0], entry.id).toBe(entry.shelf);
    }
    expect(built.index.games.length).toBeGreaterThanOrEqual(24);
  });

  it('20c: ten mixed decks, no pack twice among them, about thirty in all', () => {
    const mixed = built.index.games.filter((g) => g.shelf === 'mixed');
    expect(mixed).toHaveLength(10);
    expect(new Set(mixed.map((g) => g.pack)).size).toBe(10);
    expect(built.index.games.length).toBeGreaterThanOrEqual(30);
    for (const entry of mixed) expect(entry.lite.length, entry.id).toBeGreaterThan(0);
  });

  it('the v1 games keep their ids: every engine game converts, the first three templates’ games are the Classic shelf', () => {
    const ids = new Set(v1.map((g) => g.id));
    for (const entry of built.index.games) expect(ids.has(entry.id), entry.id).toBe(false);
    expect(built.index.converted).toEqual(v1.map((g) => g.id));
    expect(built.index.classic).toEqual(v1.filter((g) => (CLASSIC_TEMPLATES as readonly string[]).includes(g.template)).map((g) => g.id));
    expect(built.index.retire.sunsets).toEqual([]);
  });

  it('refuses a deck id a v1 game has, an id twice, and a deck whose title names another game', () => {
    const one = DECK_DEFINITIONS[0]!;
    expect(() => buildDeckCatalog(v1, [{ ...one, id: 'dune-dash' }])).toThrow(DeckCatalogError);
    expect(() => buildDeckCatalog(v1, [one, one])).toThrow(/twice/);
    const read = (from: string) => ({ ...(readFixture(from) as object), title: 'Flappy Bird' });
    expect(() => buildDeckCatalog(v1, [one], [], read)).toThrow(/Flappy Bird is the name of a game/);
  });

  it('the decks’ games rows (supabase/seed/games-v2.sql, NOT applied) are what the catalog builds, every deck published with its definition', () => {
    const sql = readFileSync(GAMES_V2_SQL_FILE, 'utf8');
    expect(sql).toBe(gamesV2Sql(built));
    expect(sql).toContain('NOT APPLIED. Apply it ONLY with the gated deploy');
    for (const entry of built.index.games) expect(sql).toContain(`('${entry.id}', 'engine', '${entry.template}', `);
    expect(sql).toContain("on conflict (id) do update set");
  });
});

describe('the decks’ media (the deck media step)', () => {
  it('every deck’s line names its poster, its clips (MP4 first) and still under the gated folder, 7 s, as a v1 game’s', () => {
    for (const entry of built.index.games) {
      const at = `/catalog/v2/assets/${entry.id}/`;
      expect(entry.preview, entry.id).toEqual({ poster: `${at}poster.svg`, clips: [`${at}preview.mp4`, `${at}preview.webm`], still: `${at}preview.webp`, seconds: DECK_CLIP_SECONDS });
    }
    expect(built.entries.map((e) => e.id)).toEqual(built.index.games.map((g) => g.id));
    expect(built.recorded).toEqual([...built.index.games.flatMap((g) => deckPreview(g.id).recorded), 'clips.json']);
  });

  it('the poster is the form’s own file, written with the catalog and held byte for byte: the same deck gives the same bytes', () => {
    const again = buildDeckCatalog(v1, DECK_DEFINITIONS, sunsetsOnDisk());
    const posters = built.files.filter((f) => f.path.endsWith('/poster.svg'));
    expect(posters.map((f) => f.path)).toEqual(built.index.games.map((g) => `assets/${g.id}/poster.svg`));
    for (const file of posters) {
      expect(again.files.find((f) => f.path === file.path)?.content, file.path).toBe(file.content);
      expect(file.content).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="360" height="640"/);
      expect(file.content).toContain('data:image/webp;base64,');
    }
  });

  it('a recorded clip or still missing, an edited poster and a stray are each refused; the write leaves the recorded media alone', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sap-decks-'));
    try {
      const one = buildDeckCatalog(v1, [DECK_DEFINITIONS[0]!]);
      const id = one.index.games[0]!.id;
      writeDeckCatalog(dir, one);
      expect(missingDeckMedia(dir, one)).toEqual([`assets/${id}/preview.mp4`, `assets/${id}/preview.webm`, `assets/${id}/preview.webp`, 'clips.json']);
      expect(checkDeckCatalog(dir, one)).toContain(`missing: catalog-v2/assets/${id}/preview.mp4 (recorded by npm run catalog:clips)`);
      for (const file of ['preview.mp4', 'preview.webm', 'preview.webp']) writeFileSync(join(dir, 'assets', id, file), 'x');
      writeFileSync(join(dir, 'assets', id, 'poster.svg'), '<svg/>');
      writeFileSync(join(dir, 'assets', id, 'other.png'), 'x');
      mkdirSync(join(dir, 'assets', 'gone'));
      writeFileSync(join(dir, 'assets', 'gone', 'poster.svg'), 'x');
      writeFileSync(join(dir, 'media.json'), '{}');
      expect(deckStrays(dir, one)).toEqual([`assets/${id}/other.png`, 'assets/gone/poster.svg'].sort());
      const problems = checkDeckCatalog(dir, one);
      expect(problems).toContain(`differs: catalog-v2/assets/${id}/poster.svg`);
      expect(problems).toContain(`stray: catalog-v2/assets/${id}/other.png`);
      const report = writeDeckCatalog(dir, one);
      expect(report.written).toEqual([`assets/${id}/poster.svg`]);
      expect(report.removed).toEqual([`assets/${id}/other.png`, 'assets/gone/poster.svg'].sort());
      expect(report.missing).toEqual(['clips.json']);
      expect(readFileSync(join(dir, 'assets', id, 'preview.mp4'), 'utf8')).toBe('x');
      expect(readFileSync(join(dir, 'media.json'), 'utf8')).toBe('{}');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
