import { describe, expect, it } from 'vitest';
import { runner, starterGame, type Game } from '@sap/templates';
import { COALESCE_MS, canRedo, canUndo, draftHistoryOf, pushDraft, redoDraft, undoDraft } from './draftHistory';
import { TAP_HINT_KEY, tapHintDone, tapHintWanted } from './tapHint';
import { memoryKeyValue } from '../test/supabase';

const base = starterGame(runner, { id: 'history', creator: 'a guest', title: 'One' });
const titled = (game: Game, title: string): Game => ({ ...game, title });

describe('the editor’s one undo and redo (v1.2 step 5)', () => {
  it('a change from any view is a step; undo and redo walk them; a new change drops what was undone', () => {
    let h = draftHistoryOf(base);
    expect(canUndo(h)).toBe(false);
    h = pushDraft(h, { ...base, params: { ...base.params, speed: 9 } }, { at: 1 });
    h = pushDraft(h, { ...h.present, params: { ...h.present.params, theme: 'night' } }, { at: 2 });
    expect(canUndo(h)).toBe(true);
    h = undoDraft(h);
    expect(h.present.params).toMatchObject({ speed: 9, theme: 'day' });
    expect(canRedo(h)).toBe(true);
    h = redoDraft(h);
    expect(h.present.params.theme).toBe('night');
    h = undoDraft(undoDraft(h));
    expect(h.present).toBe(base);
    expect(undoDraft(h)).toBe(h);
    h = pushDraft(h, titled(base, 'Two'), { at: 3 });
    expect(canRedo(h)).toBe(false);
    expect(redoDraft(h)).toBe(h);
  });

  it('typing in one field within a moment is one step; another field, a pause or a keyless change is a new one', () => {
    let h = draftHistoryOf(base);
    h = pushDraft(h, titled(base, 'T'), { key: 'title', at: 1000 });
    h = pushDraft(h, titled(h.present, 'Ti'), { key: 'title', at: 1200 });
    h = pushDraft(h, titled(h.present, 'Tip'), { key: 'title', at: 1400 });
    expect(h.past).toHaveLength(1);
    h = pushDraft(h, titled(h.present, 'Tips'), { key: 'title', at: 1400 + COALESCE_MS + 1 });
    expect(h.past).toHaveLength(2);
    h = pushDraft(h, { ...h.present, texts: { ...h.present.texts, gameover: 'Oh' } }, { key: 'texts.gameover', at: 4000 });
    h = pushDraft(h, { ...h.present, tags: ['chill'] }, { at: 4001 });
    h = pushDraft(h, { ...h.present, tags: ['chill', 'silly'] }, { at: 4002 });
    expect(h.past).toHaveLength(5);
    expect(undoDraft(undoDraft(undoDraft(undoDraft(h)))).present.title).toBe('Tip');
    // The same draft again is no step at all.
    expect(pushDraft(h, h.present)).toBe(h);
  });
});

describe('the one-time hint (v1.2 step 5)', () => {
  it('shows until it is done, then never again on this device; no storage, no hint', () => {
    const storage = memoryKeyValue();
    expect(tapHintWanted(storage)).toBe(true);
    tapHintDone(storage);
    expect(storage.getItem(TAP_HINT_KEY)).toBe('1');
    expect(tapHintWanted(storage)).toBe(false);
    expect(tapHintWanted(null)).toBe(false);
    const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
    expect(tapHintWanted(broken)).toBe(false);
    expect(() => tapHintDone(broken)).not.toThrow();
  });
});
