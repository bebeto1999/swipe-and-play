import { describe, expect, it } from 'vitest';
import { authRedirectUrl, identityTaken, readAuthReturn, returnUrl, signInCancelled } from './authReturn';

const SITE = 'https://swipeandplay.pages.dev';

describe('the way back from Google', () => {
  it('goes to this origin’s root (localhost in dev, the live site in production)', () => {
    expect(authRedirectUrl('http://localhost:5173')).toBe('http://localhost:5173/');
    expect(authRedirectUrl(`${SITE}/`)).toBe(`${SITE}/`);
  });

  it('reads a one-time code, tokens in the hash, or an error (query or hash); nothing else is a return', () => {
    expect(readAuthReturn(`${SITE}/?code=abc123`)).toEqual({ kind: 'code', code: 'abc123' });
    expect(readAuthReturn(`${SITE}/#access_token=at&refresh_token=rt&expires_in=3600&token_type=bearer`)).toEqual({ kind: 'tokens', accessToken: 'at', refreshToken: 'rt' });
    const taken = readAuthReturn(`${SITE}/?error=server_error&error_code=identity_already_exists&error_description=Identity+is+already+linked+to+another+user#error=server_error&error_code=identity_already_exists`);
    expect(taken).toEqual({ kind: 'error', error: 'server_error', code: 'identity_already_exists', description: 'Identity is already linked to another user' });
    expect(taken && identityTaken(taken)).toBe(true);
    const denied = readAuthReturn(`${SITE}/#error=access_denied&error_description=The+user+denied`);
    expect(denied && signInCancelled(denied)).toBe(true);
    expect(denied && identityTaken(denied)).toBe(false);
    expect(readAuthReturn(`${SITE}/?g=neon-metronome`)).toBeNull();
    expect(readAuthReturn(`${SITE}/?c=v1.x.1.abc.k.check`)).toBeNull();
    expect(readAuthReturn('not a url')).toBeNull();
  });

  it('puts the page back where the player was, or the same address without the sign-in parameters (deep links kept)', () => {
    expect(returnUrl(`${SITE}/?code=abc`, '/?profile=1')).toBe('/?profile=1');
    expect(returnUrl(`${SITE}/?code=abc`, '/?g=dune-dash&order=hand')).toBe('/?g=dune-dash&order=hand');
    expect(returnUrl(`${SITE}/?g=dune-dash&code=abc&sb_flow_id=f`)).toBe('/?g=dune-dash');
    expect(returnUrl(`${SITE}/?g=dune-dash#access_token=at&refresh_token=rt`)).toBe('/?g=dune-dash');
    expect(returnUrl(`${SITE}/?error=access_denied#error=access_denied`)).toBe('/');
    // A back that is not a path of this origin is never followed.
    expect(returnUrl(`${SITE}/?code=abc`, 'https://elsewhere.test/')).toBe('/');
    expect(returnUrl(`${SITE}/?code=abc`, '//elsewhere.test/x')).toBe('/');
  });
});
