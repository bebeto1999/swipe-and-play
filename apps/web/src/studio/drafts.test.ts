import { describe, expect, it } from 'vitest';
import { validateDeck } from '@sap/deck';
import { runner, starterGame } from '@sap/templates';
import { memoryKeyValue } from '../test/supabase';
import { createStudioDrafts, newStudioId, parseDrafts, studioKey } from './drafts';
import { STARTERS, deckFromLite, deckFromStarter } from './starters';

// v2.0 step 14: Studio's drafts on the device (per owner, newest first, memory when storage refuses), the starters
// (every one a valid deck under the new id) and a Lite game opened in Studio (step 13's converter, its notes kept).

describe('Studio drafts', () => {
  it('keeps decks per owner, newest edited first', () => {
    let clock = 1000;
    let owner = 'guest-1';
    const storage = memoryKeyValue();
    const drafts = createStudioDrafts({ storage, owner: () => owner, now: () => (clock += 10) });
    const a = drafts.create({ id: 's-a', deck: deckFromStarter(STARTERS[0]!, 's-a', 'a guest') });
    drafts.create({ id: 's-b', deck: deckFromStarter(STARTERS[1]!, 's-b', 'a guest') });
    expect(drafts.list().map((d) => d.id)).toEqual(['s-b', 's-a']);
    drafts.save('s-a', { ...a.deck, title: 'Frog Hop Two' });
    expect(drafts.list().map((d) => d.id)).toEqual(['s-a', 's-b']);
    expect(parseDrafts(storage.getItem(studioKey('guest-1')))).toHaveLength(2);
    owner = 'guest-2';
    expect(drafts.list()).toEqual([]);
    owner = 'guest-1';
    drafts.remove('s-b');
    expect(drafts.list().map((d) => d.id)).toEqual(['s-a']);
    expect(drafts.get('s-a')?.deck.title).toBe('Frog Hop Two');
  });

  it('lives in memory when storage refuses', () => {
    const drafts = createStudioDrafts({ storage: null, owner: () => 'g' });
    drafts.create({ id: 's-a', deck: deckFromStarter(STARTERS[0]!, 's-a', 'a guest') });
    expect(drafts.get('s-a')).toBeTruthy();
    expect(drafts.stored()).toBe(false);
  });

  it('reads a broken record as none', () => {
    expect(parseDrafts('{oops')).toEqual([]);
    expect(parseDrafts(JSON.stringify({ v: 1, decks: [{ id: 'x' }] }))).toEqual([]);
  });

  it('makes ids that are game ids', () => {
    expect(newStudioId(() => 0.5)).toMatch(/^s-[a-z0-9]{10}$/);
  });
});

describe('where a Studio game starts', () => {
  it('copies every starter under the new id, a valid deck', () => {
    for (const starter of STARTERS) {
      const deck = deckFromStarter(starter, 's-abcdefghij', 'mia');
      expect(validateDeck(deck).ok, starter.name).toBe(true);
      expect(deck.id).toBe('s-abcdefghij');
      expect(starter.deck.id).not.toBe('s-abcdefghij');
    }
  });

  it('opens a Lite game as a deck with the converter’s notes', () => {
    const game = starterGame(runner, { id: 'c-lite000001', creator: 'a guest' }) as unknown as Record<string, unknown>;
    const opened = deckFromLite(game, 's-abcdefghij', 'a guest');
    expect(opened.ok).toBe(true);
    if (!opened.ok) return;
    expect(opened.deck.id).toBe('s-abcdefghij');
    expect(opened.deck.lite?.template).toBe('runner');
    expect(opened.deck.cards[0]?.kind).toBe('run');
    expect(Array.isArray(opened.notes)).toBe(true);
  });

  it('says why a game that cannot convert does not open', () => {
    const opened = deckFromLite({ template: 'runner', title: '' }, 's-abcdefghij', 'a guest');
    expect(opened.ok).toBe(false);
  });
});
