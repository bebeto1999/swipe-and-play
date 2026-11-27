import { afterEach, describe, expect, it } from 'vitest';
import { resetCatalogV2Page } from '../catalog/gate';
import { CATALOG_STARTER_PREFIX, catalogDecks, catalogStarter, isCatalogStarter, kindsLine, knobsLine, requestCatalogStart, resetCatalogDecks, takeCatalogStart } from './catalogStarters';

/** v2.0 step 20b (`e2catlg`): the gated catalog's decks as Studio starters and Lite templates. */
const deck = { v: 2, id: 'glow-road', title: 'Glow Road', creator: 'Swipe And Play', tags: ['chill'], length: 'short', counts: [], things: [], cards: [{ id: 'road', kind: 'run', put: [] }] };
const index = { v: 2, gate: 'VITE_SAP_V2_CATALOG', games: [{ id: 'glow-road', url: '/catalog/v2/glow-road.json', title: 'Glow Road', kinds: ['run'], shelf: 'run', lite: ['speed'] }], converted: [], classic: [], retire: { rules: {}, sunsets: [] } };
const fetcher = (async (url: string) => {
  const body = String(url).endsWith('/index.json') ? index : deck;
  return new Response(JSON.stringify(body), { status: 200 });
}) as unknown as typeof fetch;

afterEach(() => {
  resetCatalogV2Page();
  resetCatalogDecks();
});

describe('the catalog’s decks as starters and templates (step 20b)', () => {
  it('names, lines and the hand-over from Lite to Studio', () => {
    expect(isCatalogStarter(`${CATALOG_STARTER_PREFIX}glow-road`)).toBe(true);
    expect(isCatalogStarter('run-hop')).toBe(false);
    expect(isCatalogStarter(CATALOG_STARTER_PREFIX)).toBe(false);
    expect(kindsLine(['dress', 'run', 'ask', 'run'])).toBe('Dress → Run → Ask');
    expect(knobsLine(['speed', 'gravity', 'timeOfDay'])).toBe('Lite: Speed, Gravity and Time of day');
    expect(knobsLine(['timeOfDay'])).toBe('Lite: Time of day');
    requestCatalogStart('catalog-glow-road');
    expect(takeCatalogStart()).toBe('catalog-glow-road');
    expect(takeCatalogStart()).toBeNull();
  });

  it('with the gate off, nothing is fetched and no deck is a starter', async () => {
    resetCatalogV2Page(false);
    let asked = 0;
    const counting = ((url: string) => {
      asked += 1;
      return fetcher(url);
    }) as unknown as typeof fetch;
    expect(await catalogDecks(counting)).toEqual([]);
    expect(await catalogStarter('catalog-glow-road', counting)).toBeNull();
    expect(asked).toBe(0);
  });

  it('with the gate on, a catalog deck becomes a starter of its kind', async () => {
    resetCatalogV2Page(true);
    expect((await catalogDecks(fetcher)).map((d) => d.id)).toEqual(['glow-road']);
    const starter = await catalogStarter('catalog-glow-road', fetcher);
    expect(starter).toMatchObject({ name: 'catalog-glow-road', kind: 'run' });
    expect(starter?.deck.title).toBe('Glow Road');
    expect(await catalogStarter('catalog-nothing', fetcher)).toBeNull();
  });
});
