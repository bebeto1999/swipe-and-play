import { describe, expect, it } from 'vitest';
import { explorePositions, RETIRE_RULES, type CatalogV2Index } from '@sap/shared/catalog-v2';
import { applyPlan, type FeedPlan } from '../feed/session';
import type { CatalogEntry } from './catalog';
import { catalogV2Media, mergeCatalogV2 } from './v2';

/** v2.0 step 20 (`e2catlg`): the gated catalog laid over the published one, and the feed dealing its decks into the exploration slots. */
const v1 = (id: string, template: string): CatalogEntry => ({ id, template, title: id, creator: 'Swipe And Play', tags: ['chill'], length: 'short', url: `/catalog/${id}.json` });
const games: CatalogEntry[] = [v1('dune-dash', 'runner'), v1('neon-metronome', 'tap-timing'), v1('backyard-hoops', 'flick'), v1('planet-pop-quiz', 'quiz'), v1('lighthouse-key', 'story'), v1('moon-hop', 'runner'), v1('ring-of-fire', 'tap-timing'), v1('ice-puck-panic', 'flick'), v1('snack-smarts', 'quiz'), v1('snow-day-detour', 'story')];
const deck = (id: string, kind: string) => ({ id, source: 'engine' as const, template: `deck-${kind}`, category: 'runner', kinds: [kind], shelf: kind, title: id, creator: 'Swipe And Play', creatorHandle: 'swipeandplay', tags: ['chill'], length: 'short' as const, url: `/catalog/v2/${id}.json`, pack: 'reef', entered: '2026-11-27', lite: ['speed'] });
const gated: CatalogV2Index = {
  v: 2,
  gate: 'VITE_SAP_V2_CATALOG',
  games: [deck('glow-road', 'run'), deck('dumpling-drums', 'beat'), deck('pearl-ricochet', 'aim')],
  converted: games.map((g) => g.id),
  classic: ['dune-dash', 'neon-metronome', 'backyard-hoops', 'moon-hop', 'ring-of-fire', 'ice-puck-panic'],
  retire: { rules: RETIRE_RULES, sunsets: [{ id: 'snack-smarts', since: '2026-12-01', sunset: '2026-12-15', holdRate: 0.1 }] },
};
const plan: FeedPlan = { algo: 'shuffle-v1', mode: 'personalized', seed: 4242, seen: [] } as FeedPlan;

describe('the decks’ media (the deck media step)', () => {
  it('a deck’s line carries its poster, clips and still to the card and the tiles; a line without them carries none', () => {
    const at = '/catalog/v2/assets/glow-road/';
    const preview = { poster: `${at}poster.svg`, clips: [`${at}preview.mp4`, `${at}preview.webm`], still: `${at}preview.webp`, seconds: 7 };
    const merged = mergeCatalogV2(games, { ...gated, games: [{ ...deck('glow-road', 'run'), preview }, deck('dumpling-drums', 'beat')] }, '2026-12-20');
    expect(merged.find((g) => g.id === 'glow-road')?.preview).toEqual(preview);
    expect(merged.find((g) => g.id === 'dumpling-drums')?.preview).toBeUndefined();
  });

  it('reads no gated media manifest without a media base (unit tests, the lint, the e2e)', async () => {
    let asked = 0;
    const fetchImpl = async () => {
      asked += 1;
      return new Response('{}');
    };
    expect(await catalogV2Media(fetchImpl)).toBeNull();
    expect(asked).toBe(0);
  });
});

describe('the gated catalog over the published one (step 20)', () => {
  it('keeps every v1 game under its id, marks the converted, the classic and the retired, and adds the decks as trial games', () => {
    const merged = mergeCatalogV2(games, gated, '2026-12-20');
    expect(merged.slice(0, games.length).map((g) => g.id)).toEqual(games.map((g) => g.id));
    expect(merged.find((g) => g.id === 'dune-dash')).toMatchObject({ converted: true, classic: true });
    expect(merged.find((g) => g.id === 'planet-pop-quiz')).toMatchObject({ converted: true });
    expect(merged.find((g) => g.id === 'planet-pop-quiz')?.classic).toBeUndefined();
    expect(merged.find((g) => g.id === 'snack-smarts')).toMatchObject({ retired: true });
    // Before its day it is still live.
    expect(mergeCatalogV2(games, gated, '2026-12-14').find((g) => g.id === 'snack-smarts')?.retired).toBeUndefined();
    const decks = merged.slice(games.length);
    expect(decks.map((d) => d.id)).toEqual(['glow-road', 'dumpling-drums', 'pearl-ricochet']);
    expect(decks[0]).toMatchObject({ added: '2026-11-27', trial: true, source: 'engine', template: 'deck-run', creatorHandle: 'swipeandplay', url: '/catalog/v2/glow-road.json', kinds: ['run'], lite: ['speed'] });
  });

  it('the feed deals the decks into its exploration slots and leaves a retired game out; a deep link opens either first', () => {
    const merged = mergeCatalogV2(games, gated, '2026-12-20');
    const order = applyPlan(merged, plan).map((g) => g.id);
    expect(order).not.toContain('snack-smarts');
    expect(order).toHaveLength(games.length - 1 + 3);
    const first = explorePositions(plan.seed, order.length)[0] as number;
    expect(['glow-road', 'dumpling-drums', 'pearl-ricochet']).toContain(order[first]);
    expect(order.slice(0, first).some((id) => ['glow-road', 'dumpling-drums', 'pearl-ricochet'].includes(id))).toBe(false);
    expect(applyPlan(merged, { ...plan, first: 'pearl-ricochet' })[0]?.id).toBe('pearl-ricochet');
    expect(applyPlan(merged, { ...plan, first: 'snack-smarts' })[0]?.id).toBe('snack-smarts');
  });

  it('without the gate’s marks the feed order is exactly the published one’s', () => {
    expect(applyPlan(games, plan).map((g) => g.id)).toEqual(applyPlan(games.map((g) => ({ ...g })), plan).map((g) => g.id));
    const merged = mergeCatalogV2(games, { ...gated, games: [], retire: { rules: RETIRE_RULES, sunsets: [] } }, '2026-12-20');
    expect(applyPlan(merged, plan).map((g) => g.id)).toEqual(applyPlan(games, plan).map((g) => g.id));
  });
});
