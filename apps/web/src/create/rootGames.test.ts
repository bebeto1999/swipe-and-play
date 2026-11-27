import { describe, expect, it } from 'vitest';
import type { CatalogV2Deck } from '@sap/shared/catalog-v2';
import type { CatalogEntry } from '../catalog/catalog';
import { memoryKeyValue } from '../test/supabase';
import { statsRow } from '../test/stats';
import { STUDIO_KEY_PREFIX, STUDIO_SUBMISSION_STATES, STUDIO_VERSION, createStudioDrafts } from '../studio/drafts';
import { STUDIO_PUBLISH_COPY } from '../studio/publish';
import { STARTERS, deckFromStarter } from '../studio/starters';
import type { Creation } from './creations';
import { readGameStats } from './gameStats';
import { LOOP_STARTERS, RUN_STARTER, STUDIO_RECORD_PREFIX, STUDIO_RECORD_VERSION, STUDIO_STATE_WORDS, figuresLine, kindsOf, readStudioGames, remixPicks, requestLiteStart, requestStudioOpen, rootStarters, takeLiteStart, takeStudioOpen, yourGames } from './rootGames';

const entry = (id: string, over: Partial<CatalogEntry> = {}): CatalogEntry => ({ id, template: 'runner', title: id, creator: 'kofi', tags: [], length: 'short', url: `/catalog/${id}.json`, ...over });

describe('Create’s root (v2.0 step 27): the model', () => {
  it('reads Studio’s games from the record Studio writes, without @sap/deck, and holds its key, version and words equal', () => {
    expect(STUDIO_RECORD_PREFIX).toBe(STUDIO_KEY_PREFIX);
    expect(STUDIO_RECORD_VERSION).toBe(STUDIO_VERSION);
    for (const state of STUDIO_SUBMISSION_STATES) expect(STUDIO_STATE_WORDS[state]).toBe(STUDIO_PUBLISH_COPY.states[state]);

    const storage = memoryKeyValue();
    let clock = 1_000;
    const drafts = createStudioDrafts({ storage, owner: () => 'guest-1', now: () => (clock += 1000) });
    const mixed = STARTERS.find((s) => s.name === 'mixed-frog')!;
    const run = STARTERS.find((s) => s.name === 'run-hop')!;
    drafts.create({ id: 's-mixed00001', deck: deckFromStarter(mixed, 's-mixed00001', 'a guest'), from: { kind: 'starter', id: 'mixed-frog' } });
    drafts.create({ id: 's-remix00001', deck: { ...deckFromStarter(run, 's-remix00001', 'a guest'), remix: { of: 'frog-hop', chain: [{ id: 'frog-hop', creator: 'kofi', title: 'Frog Hop' }] } }, from: { kind: 'remix', id: 'frog-hop' } });
    drafts.mark('s-mixed00001', (d) => ({ ...d, submission: { state: 'refused', at: 1, reason: 'words', message: 'Some of the words can’t be used.' } }));

    const rows = readStudioGames(storage, 'guest-1');
    expect(rows.map((r) => [r.id, r.state, r.kinds])).toEqual([
      ['s-remix00001', 'draft', 'Run'],
      ['s-mixed00001', 'refused', kindsOf(mixed.deck.cards)],
    ]);
    expect(rows[0]?.remix).toBe('Remix of Frog Hop by kofi');
    expect(rows[1]?.message).toBe('Some of the words can’t be used.');
    // v2.0 step 30: a row carries its deck; a live one the time the function marked it live.
    expect(rows[0]?.deck?.id).toBe('s-remix00001');
    expect(rows[0]?.liveAt).toBeUndefined();
    drafts.mark('s-remix00001', (d) => ({ ...d, submission: { state: 'live', at: 1_700_000_000_000 } }));
    expect(readStudioGames(storage, 'guest-1')[0]).toMatchObject({ id: 's-remix00001', state: 'live', liveAt: 1_700_000_000_000 });
    expect(kindsOf(mixed.deck.cards)).toMatch(/^Run → /);
    // Another owner, a broken record, a record of another version: nothing.
    expect(readStudioGames(storage, 'guest-2')).toEqual([]);
    storage.setItem('sap:studio:guest-3', '{nope');
    expect(readStudioGames(storage, 'guest-3')).toEqual([]);
    storage.setItem('sap:studio:guest-4', JSON.stringify({ v: 9, decks: [] }));
    expect(readStudioGames(storage, 'guest-4')).toEqual([]);
    expect(readStudioGames(null, 'guest-1')).toEqual([]);
  });

  it('v2.0 step 28: a draft marked Lite’s reads as a Lite game; the hand-over to Lite is read once', () => {
    const storage = memoryKeyValue();
    let clock = 1_000;
    const drafts = createStudioDrafts({ storage, owner: () => 'guest-1', now: () => (clock += 1000) });
    const run = STARTERS.find((s) => s.name === 'run-hop')!;
    drafts.create({ id: 's-lite000001', deck: deckFromStarter(run, 's-lite000001', 'a guest'), from: { kind: 'starter', id: 'run-hop' }, lite: { starter: 'run-hop', version: 1 } });
    drafts.create({ id: 's-studio0001', deck: deckFromStarter(run, 's-studio0001', 'a guest'), from: { kind: 'starter', id: 'run-hop' } });
    const rows = readStudioGames(storage, 'guest-1');
    expect(rows.map((r) => [r.id, r.lite ?? false])).toEqual([
      ['s-studio0001', false],
      ['s-lite000001', true],
    ]);
    expect(takeLiteStart()).toBeNull();
    requestLiteStart('catalog-puff-flyer');
    expect(takeLiteStart()).toBe('catalog-puff-flyer');
    expect(takeLiteStart()).toBeNull();
  });

  it('lists Lite and Studio games together, the newest edited first', () => {
    const lite = [{ id: 'c-old', updatedAt: 1 }, { id: 'c-new', updatedAt: 30 }] as unknown as Creation[];
    const studio = [{ id: 's-mid', title: 'Mid', kinds: 'Run', updatedAt: 20, state: 'live' as const }];
    expect(yourGames(lite, studio).map((g) => [g.kind, g.id])).toEqual([
      ['lite', 'c-new'],
      ['studio', 's-mid'],
      ['lite', 'c-old'],
    ]);
  });

  it('words a game’s plays and hold rate from creator stats, and says when there are too few plays for a rate', () => {
    const stats = (over: Record<string, unknown>) => readGameStats(statsRow(over)) ?? undefined;
    expect(figuresLine(undefined)).toBeNull();
    expect(figuresLine(stats({ plays: 1312, hold_rate: 0.234 }))).toBe('1,312 plays, 23% held');
    expect(figuresLine(stats({ plays: 1, holds: 0, hold_rate: null }))).toBe('1 play, a hold rate from 20 plays');
  });

  it('offers the Run fixture as a starter, and the five loops only once the gated catalog holds them', () => {
    expect(rootStarters([])).toEqual([RUN_STARTER]);
    expect(STARTERS.find((s) => s.name === RUN_STARTER.name)?.deck.title).toBe(RUN_STARTER.title);
    const deck = (id: string, kinds: string[]): CatalogV2Deck => ({ id, source: 'engine', template: 'deck-run', category: 'runner', kinds, shelf: 'run', title: `T ${id}`, creator: 'Swipe And Play', creatorHandle: 'swipeandplay', tags: [], length: 'short', url: `/catalog/v2/${id}.json`, pack: 'jungle', entered: '2026-11-27', lite: [] });
    const catalog = [deck('bee-swarm', ['arena']), ...LOOP_STARTERS.map((id) => deck(id, ['run', 'run']))];
    const starters = rootStarters(catalog);
    expect(starters.map((s) => s.name)).toEqual(['run-hop', ...LOOP_STARTERS.map((id) => `catalog-${id}`)]);
    expect(starters[1]).toEqual({ name: 'catalog-puff-flyer', title: 'T puff-flyer', kinds: 'Run' });
  });

  it('picks two liked (then saved) games that may be remixed, never one’s own, a submitted build or one that says no remix', () => {
    const games = [entry('a'), entry('b', { noRemix: true }), entry('c', { source: 'submitted' } as Partial<CatalogEntry>), entry('d'), entry('e'), entry('mine'), entry('old', { retired: true })];
    const picks = remixPicks(games, ['mine', 'b', 'c', 'old', 'd', 'gone'], ['a', 'e'], new Set(['mine']));
    expect(picks.map((g) => g.id)).toEqual(['d', 'a']);
    expect(remixPicks(games, [], [], new Set())).toEqual([]);
    expect(remixPicks(games, ['a', 'a'], ['a'], new Set()).map((g) => g.id)).toEqual(['a']);
  });

  it('hands a Lite game to Studio once', () => {
    requestStudioOpen('c-lite1');
    expect(takeStudioOpen()).toBe('c-lite1');
    expect(takeStudioOpen()).toBeNull();
  });
});
