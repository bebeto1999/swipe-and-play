import { describe, expect, it } from 'vitest';
import { fakeSupabase } from '../test/supabase';
import { PHOTO_COPY, consentGate, photoAccess, readAccountBand } from './photoRules';

describe('who may use their own pictures (step 36, the owner’s default)', () => {
  it('a signed-in account of 16 and over: yes', () => {
    expect(photoAccess({ kind: 'account', id: 'acct-1', name: 'Ana', band: 'adult' })).toBe('allowed');
  });

  it('a teen account (13 to 15): no, the library only', () => {
    expect(photoAccess({ kind: 'account', id: 'acct-2', band: 'teen' })).toBe('teen');
  });

  it('a guest (age unknown): no, invited to sign in', () => {
    expect(photoAccess({ kind: 'guest' })).toBe('guest');
    expect(PHOTO_COPY.signIn).toBe('Sign in on your profile to use your own pictures.');
  });

  it('an account whose band the device does not know yet: not until it does', () => {
    expect(photoAccess({ kind: 'account', id: 'acct-3' })).toBe('unknown');
  });
});

describe('the consent gate before a picture is placed', () => {
  it('needs a picture, then the box ticked; it says what is missing', () => {
    expect(consentGate({ picture: false, consent: true })).toEqual({ ok: false, say: PHOTO_COPY.pickFirst });
    expect(consentGate({ picture: true, consent: false })).toEqual({ ok: false, say: PHOTO_COPY.tickFirst });
    expect(consentGate({ picture: true, consent: true })).toEqual({ ok: true });
    expect(PHOTO_COPY.consent).toBe('This is me, my pet or my stuff, or I have permission from the people in it.');
    expect(PHOTO_COPY.checked).toBe('Use this picture sends it for a safety check. A picture that passes is kept online so your game can be shared.');
  });
});

describe('the band the server keeps', () => {
  it('is read from the account’s own profile row; anything else is no band', async () => {
    const tables = { profiles: [{ id: 'acct-1', age_band: 'adult' }, { id: 'acct-2', age_band: 'teen' }, { id: 'acct-3', age_band: null }] };
    const adult = fakeSupabase({ session: { id: 'acct-1', anonymous: false }, tables });
    expect(await readAccountBand(adult.client, 'acct-1')).toBe('adult');
    // Another player's row is not readable (RLS): no band.
    expect(await readAccountBand(adult.client, 'acct-2')).toBeNull();
    expect(await readAccountBand(fakeSupabase({ session: { id: 'acct-2', anonymous: false }, tables }).client, 'acct-2')).toBe('teen');
    expect(await readAccountBand(fakeSupabase({ session: { id: 'acct-3', anonymous: false }, tables }).client, 'acct-3')).toBeNull();
  });
});
