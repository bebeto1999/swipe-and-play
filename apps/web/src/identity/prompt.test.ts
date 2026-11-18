import { describe, expect, it } from 'vitest';
import { memoryKeyValue } from '../test/supabase';
import { PROMPT_KEY, createSignInPrompt, promptReason } from './prompt';

describe('the gentle sign-in prompt', () => {
  it('follows a beaten personal best or a saved game, never an un-save or anything else', () => {
    expect(promptReason({ name: 'best', data: { score: 12, prev: 9 } })).toBe('best');
    expect(promptReason({ name: 'save', data: {} })).toBe('save');
    expect(promptReason({ name: 'save', data: { undo: true } })).toBeNull();
    expect(promptReason({ name: 'like', data: {} })).toBeNull();
  });

  it('shows at most once per session, and only when the player may be asked', () => {
    const storage = memoryKeyValue();
    let eligible = false;
    const prompt = createSignInPrompt({ storage, eligible: () => eligible });
    expect(prompt.offer('best'), 'not now (an account, onboarding, a sheet open)').toBe(false);
    expect(prompt.shown()).toBe(false);
    eligible = true;
    expect(prompt.offer('save')).toBe(true);
    expect(prompt.offer('best'), 'once').toBe(false);
    expect(storage.getItem(PROMPT_KEY)).toBe('1');
    // A reload in the same tab session: still shown.
    expect(createSignInPrompt({ storage, eligible: () => true }).offer('best')).toBe(false);
    // Without storage: once for the page.
    const memory = createSignInPrompt({ storage: null, eligible: () => true });
    expect([memory.offer('best'), memory.offer('best')]).toEqual([true, false]);
  });
});
