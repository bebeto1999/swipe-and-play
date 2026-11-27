import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CATALOG_V2_FLAG, catalogV2Build, catalogV2On } from './gateRules';

/**
 * v2.0 step 20 (`e2catlg`): THE GATE HOLDS OFF IN PRODUCTION. The rebuilt catalog goes public only after the owner's
 * five-teen Studio test (`e2scope`): a production page, with or without `?catalog=v2`, reads the published catalog; a
 * production build carries none of the gated files; nothing committed sets the flag; the converter's own switch is untouched.
 * (`vite.config.ts` `catalogV2` also refuses a production build whose output names `/catalog/v2/`: `npm run build` proves it.)
 */
const ROOT = join(__dirname, '..', '..', '..', '..');
const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');
const query = (search: string) => new URLSearchParams(search);

describe('the catalog gate (step 20)', () => {
  it('is OFF on a production page, whatever the query says', () => {
    for (const search of ['', '?catalog=v2', '?catalog=v2&v2=1', '?catalog=1']) expect(catalogV2On({ flag: undefined, dev: false, query: query(search) })).toBe(false);
    expect(catalogV2On({ flag: '', dev: false, query: query('?catalog=v2') })).toBe(false);
    expect(catalogV2On({ flag: '0', dev: false, query: query('?catalog=v2') })).toBe(false);
  });

  it('turns on with the build flag, or with ?catalog=v2 on a dev or lint page only', () => {
    expect(catalogV2On({ flag: '1', dev: false, query: query('') })).toBe(true);
    expect(catalogV2On({ flag: undefined, dev: true, query: query('?catalog=v2') })).toBe(true);
    expect(catalogV2On({ flag: undefined, dev: true, query: query('') })).toBe(false);
    expect(catalogV2On({ flag: undefined, dev: true, query: query('?catalog=v1') })).toBe(false);
  });

  it('a production build serves no gated file; the flag or the lint build does', () => {
    expect(catalogV2Build(undefined, 'production')).toBe(false);
    expect(catalogV2Build('', 'production')).toBe(false);
    expect(catalogV2Build('true', 'production')).toBe(false);
    expect(catalogV2Build('1', 'production')).toBe(true);
    expect(catalogV2Build(undefined, 'lint')).toBe(true);
  });

  it('nothing committed turns it on: no env file, build or deploy script sets the flag, and the v2 switch keeps its default', () => {
    expect(CATALOG_V2_FLAG).toBe('VITE_SAP_V2_CATALOG');
    for (const file of ['apps/web/.env.example', 'package.json', 'apps/web/package.json', 'scripts/deploy.mjs', 'scripts/lint-design.mjs']) {
      expect(read(file), file).not.toMatch(/VITE_SAP_V2_CATALOG\s*[=:]\s*['"]?1/);
    }
    // The converter's switch (step 13) is not the gate's to change: on only with its own flag or a dev page's ?v2=1.
    expect(read('apps/games/src/runtimeSwitch.ts')).toContain("if (env.flag === '1') return true;\n  return env.dev && env.query.get('v2') === '1';");
    // The build is held by the plugin: without the flag it refuses an output that names the gated catalog.
    const config = read('apps/web/vite.config.ts');
    expect(config).toContain('catalogV2(catalogV2Build(env.VITE_SAP_V2_CATALOG, mode))');
    expect(config).toContain('the gated catalog reached a build without VITE_SAP_V2_CATALOG=1');
  });

  it('the gated code sits behind the folded constant: the catalog loader, the feed order and the player page ask it first', () => {
    expect(read('apps/web/src/catalog/catalog.ts')).toContain("if (CATALOG_V2_ALLOWED && catalogV2Page()) index = await (await import('./v2')).withCatalogV2(index, signal);");
    expect(read('apps/web/src/feed/session.ts')).toContain("if (CATALOG_V2_ALLOWED && games.some((g) => gatedMark(g, 'trial') || gatedMark(g, 'retired')))");
    expect(read('apps/web/src/game/GameHost.tsx')).toContain("if (CATALOG_V2_ALLOWED && catalogV2Page()) url.searchParams.set('v2', '1');");
    // v2.0 step 20b: the Classic shelf, the deck templates and the Studio starters ask it too.
    expect(read('apps/web/src/grid/Grid.tsx')).toContain('CATALOG_V2_ALLOWED && catalogV2Page() && listed ? listed.filter((g) => g.classic) : null');
    expect(read('apps/web/src/studio/catalogStarters.ts')).toContain('export const catalogStartersOn = (): boolean => CATALOG_V2_ALLOWED && catalogV2Page();');
    expect(read('apps/web/src/studio/catalogStarters.ts')).toContain('const url = CATALOG_V2_ALLOWED ? CATALOG_V2_INDEX_URL : null;');
    expect(read('apps/web/src/create/Create.tsx')).toContain('{catalogStartersOn() ? <DeckTemplates');
    expect(read('apps/web/src/studio/Studio.tsx')).toContain('{gated ? <CatalogStarters');
    expect(read('apps/web/src/catalog/gate.ts')).toContain("import.meta.env.DEV || import.meta.env.MODE === 'lint' || import.meta.env.VITE_SAP_V2_CATALOG === '1'");
  });
});
