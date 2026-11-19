import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FloorError, GAMES_SQL_CATALOG_DIR, GAMES_SQL_FILE, catalogFloor, checkFloor, gamesSql, gamesSqlFromDisk, gamesSqlUpToDate, mirrorRow, sqlText, writeGamesSql, type MirrorIndexEntry } from './games-sql';
import { INDEX_FILE } from './form';

const ENGINE: MirrorIndexEntry = { id: 'neon-test', template: 'tap-timing', category: 'timing', title: 'Neon Test', creator: 'Swipe And Play', creatorHandle: 'swipeandplay', tags: ['rhythm', 'chill'], length: 'short', url: '/catalog/neon-test.json', preview: { poster: '/catalog/assets/neon-test/poster.svg', seconds: 7 } };
const BUILD: MirrorIndexEntry = { id: 'pop-test', source: 'submitted', template: 'html5', category: 'timing', title: 'Pop Test', creator: 'A Developer', tags: ['silly'], length: 'short', url: '/catalog/pop-test.json', build: '/builds/pop-test/', handleMode: true };
const readGame = (url: string) => ({ id: url.replace(/^\/catalog\/|\.json$/g, ''), template: 'tap-timing', title: "It's a test" });

describe('games.sql (step 25): the Supabase games mirror from the catalog', () => {
  it('an engine game carries its JSON as the definition; a build its path, html5 and no definition', () => {
    expect(mirrorRow(ENGINE, readGame)).toEqual({ id: 'neon-test', source: 'engine', template: 'tap-timing', title: 'Neon Test', creator: 'Swipe And Play', creatorHandle: 'swipeandplay', category: 'timing', moods: ['rhythm', 'chill'], length: 'short', definition: readGame('/catalog/neon-test.json'), buildUrl: null, preview: ENGINE.preview, handleMode: false });
    expect(mirrorRow(BUILD, () => { throw new Error('a build has no JSON to read'); })).toMatchObject({ source: 'submitted', template: 'html5', definition: null, buildUrl: '/builds/pop-test/', preview: null, handleMode: true });
  });

  it('refuses what the mirror’s checks would refuse', () => {
    expect(() => mirrorRow({ ...ENGINE, tags: ['loud'] }, readGame)).toThrow(/moods/);
    expect(() => mirrorRow({ ...ENGINE, tags: ['chill', 'aim', 'silly', 'rhythm'] }, readGame)).toThrow(/moods/);
    expect(() => mirrorRow({ ...ENGINE, id: 'has space' }, readGame)).toThrow(/id/);
    expect(() => mirrorRow({ ...ENGINE, title: 'x'.repeat(81) }, readGame)).toThrow(/title/);
    expect(() => mirrorRow({ ...ENGINE, category: 'puzzle' }, readGame)).toThrow(/category/);
    expect(() => mirrorRow({ ...BUILD, build: 'https://elsewhere.example/' }, readGame)).toThrow(/path/);
    expect(() => mirrorRow(ENGINE, () => ({ blob: 'x'.repeat(70_000) }))).toThrow(/64 KB/);
    // v1.1 step 3: the creator's handle fits the mirror's check (a build by a developer without one writes null).
    expect(() => mirrorRow({ ...ENGINE, creatorHandle: 'Not A Handle' }, readGame)).toThrow(/handle/);
    expect(mirrorRow(BUILD, readGame).creatorHandle).toBeNull();
  });

  it('writes one idempotent upsert: new rows published, existing rows updated only when a field changed, their status never touched', () => {
    const sql = gamesSql([mirrorRow(ENGINE, readGame), mirrorRow(BUILD, readGame)]);
    expect(sql).toContain('insert into public.games as g (id, source, template, title, creator, creator_handle, category, moods, length, definition, build_url, preview, handle_mode, status)');
    expect(sql).toContain("array['rhythm', 'chill']::text[]");
    expect(sql).toContain(`'{"id":"neon-test","template":"tap-timing","title":"It''s a test"}'::jsonb`);
    expect(sql).toContain("'/builds/pop-test/'");
    expect(sql).toMatch(/on conflict \(id\) do update set[\s\S]*updated_at = now\(\)\nwhere \(g\.source,[\s\S]*\)\s+is distinct from \(excluded\.source/);
    expect(sql.slice(sql.indexOf('on conflict'))).not.toMatch(/status = excluded\.status/);
    expect(sql).toContain('-- 2 games (tap-timing 1, html5 1).');
    expect(sql).not.toMatch(/\d{4}-\d{2}-\d{2}T/);
    expect(gamesSql([mirrorRow(ENGINE, readGame)])).toBe(gamesSql([mirrorRow(ENGINE, readGame)]));
    expect(gamesSql([mirrorRow({ ...ENGINE, tags: [] }, readGame)])).toContain("'{}'::text[]");
    expect(sqlText("O'Brien")).toBe("'O''Brien'");
  });

  it('the committed supabase/seed/games.sql is the catalog’s (run npm run games:sql when it changes), every game in it', () => {
    expect(gamesSqlUpToDate(), 'npm run games:sql').toBe(true);
    const index = JSON.parse(readFileSync(join(GAMES_SQL_CATALOG_DIR, INDEX_FILE), 'utf8')) as { games: { id: string }[] };
    const sql = readFileSync(GAMES_SQL_FILE, 'utf8');
    for (const game of index.games) expect(sql, game.id).toContain(`  ('${game.id}', `);
    expect(gamesSqlFromDisk()).toBe(sql);
  });
});

describe('games.sql (step 33): only games that pass the technical floor reach the mirror', () => {
  const index = JSON.parse(readFileSync(join(GAMES_SQL_CATALOG_DIR, INDEX_FILE), 'utf8')) as { games: MirrorIndexEntry[] };
  const fromDisk = (url: string) => JSON.parse(readFileSync(join(GAMES_SQL_CATALOG_DIR, url.replace(/^\/catalog\//, '')), 'utf8')) as Record<string, unknown>;
  const engine = index.games.find((game) => (game.source ?? 'engine') === 'engine') as MirrorIndexEntry;
  const build = index.games.find((game) => game.source === 'submitted') as MirrorIndexEntry;

  it('every committed catalog game passes the engine’s validator, an engine game and a build alike', () => {
    for (const game of index.games) expect(() => checkFloor(game, fromDisk), game.id).not.toThrow();
    expect(engine && build).toBeTruthy();
  });

  it('refuses a game whose JSON fails the validator (no levels, an unknown template, a build off the game origin) or names another game', () => {
    const json = fromDisk(engine.url);
    expect(() => checkFloor(engine, () => ({ ...json, levels: [] }))).toThrow(new RegExp(`${engine.id} does not pass the engine's validator`));
    expect(() => checkFloor(engine, () => ({ ...json, template: 'made-up' }))).toThrow(/validator/);
    expect(() => checkFloor(engine, () => ({ ...json, id: 'another-game' }))).toThrow(/another game/);
    expect(() => checkFloor(build, () => ({ ...fromDisk(build.url), build: 'https://elsewhere.example/' }))).toThrow(/validator/);
    expect(() => checkFloor({ ...build, source: 'licensed' }, fromDisk)).toThrow(/another game or source/);
  });

  it('writes nothing while the catalog does not pass npm run catalog:check', () => {
    const dir = mkdtempSync(join(tmpdir(), 'sap-games-sql-'));
    const file = join(dir, 'games.sql');
    try {
      expect(() => writeGamesSql(file, GAMES_SQL_CATALOG_DIR, () => ['missing: neon-metronome/preview.mp4'])).toThrow(FloorError);
      expect(existsSync(file)).toBe(false);
      expect(writeGamesSql(file, GAMES_SQL_CATALOG_DIR, () => [])).toBe(true);
      expect(readFileSync(file, 'utf8')).toBe(readFileSync(GAMES_SQL_FILE, 'utf8'));
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('the committed catalog passes the floor (the same check as npm run catalog:check)', () => {
    expect(catalogFloor()).toEqual([]);
  }, 60_000);
});
