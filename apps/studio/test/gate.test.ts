/**
 * The studio's door inside Swipe & Play: only an account opens the game maker (the owner's rule,
 * 2026-12-08). The screen itself is checked in a browser; here, what opens it and when it asks again.
 */
import { describe, expect, it } from 'vitest';
import { GATE_WORDS, gateFor } from '@/studio/gate';
import { accountsOn, APP_CREATE_URL, BACK_TO_APP, onAccountChange, recheckOn, SIGN_IN_URL, tokenOf } from '@/studio/account';

describe('the studio gate', () => {
  it('opens for an account and shows the sign-in screen to a guest', () => {
    expect(gateFor('access-token')).toBe('open');
    expect(gateFor(null)).toBe('sign-in');
    // A guest is no session, or Supabase's anonymous user: neither has a token.
    expect(gateFor(tokenOf(null))).toBe('sign-in');
    expect(gateFor(tokenOf({ access_token: 't', user: { id: 'g', is_anonymous: true } }))).toBe('sign-in');
    expect(gateFor(tokenOf({ access_token: 't', user: { id: 'a', is_anonymous: false } }))).toBe('open');
  });

  it('asks again after a sign-in, a sign-out or a guest becoming an account, not on every token refresh', () => {
    for (const e of ['SIGNED_IN', 'SIGNED_OUT', 'USER_UPDATED']) expect(recheckOn(e)).toBe(true);
    for (const e of ['INITIAL_SESSION', 'TOKEN_REFRESHED', 'PASSWORD_RECOVERY', 'MFA_CHALLENGE_VERIFIED']) expect(recheckOn(e)).toBe(false);
  });

  it('says who the maker is for and sends a guest to the app to sign in', () => {
    expect(GATE_WORDS.body).toMatch(/accounts/);
    expect(GATE_WORDS.body).toMatch(/13 and over/);
    expect(SIGN_IN_URL).toBe('/');
  });

  it('has a way back to the app’s Create tab (the owner, 2026-12-09)', () => {
    expect(APP_CREATE_URL).toBe('/?create=1');
    expect(BACK_TO_APP).toBe('Back to Swipe & Play');
  });

  it('on its own the studio has no accounts: nothing to check and nothing to listen to', () => {
    expect(accountsOn()).toBe(false);
    let called = 0;
    const off = onAccountChange(() => { called++; });
    expect(() => off()).not.toThrow();
    expect(called).toBe(0);
  });
});
