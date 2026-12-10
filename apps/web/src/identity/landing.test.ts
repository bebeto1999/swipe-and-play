import { describe, expect, it } from 'vitest';
import { landingAfterSignIn } from './landing';

describe('where a sign-in lands (part 4a, 2026-12-09)', () => {
  it('lands on Home from the profile, the welcome, Home, the old Discover or Activity', () => {
    for (const back of ['/?profile=1', '/', '/?welcome=1', '/?home=1', '/?discover=1', '/?activity=1', '/?feed=1', '/?u=someone'])
      expect(landingAfterSignIn(back), back).toBe('/');
  });

  it('keeps the game the player was on, on the feed', () => {
    expect(landingAfterSignIn('/?g=meldrop&s=share')).toBe('/?feed=1&g=meldrop');
    expect(landingAfterSignIn('/?discover=1&g=pop-parade')).toBe('/?feed=1&g=pop-parade');
    expect(landingAfterSignIn('/?feed=1&g=pop-parade')).toBe('/?feed=1&g=pop-parade');
  });

  it('leaves Create where it was: the player signed in to make a game', () => {
    expect(landingAfterSignIn('/?create=1')).toBe('/?create=1');
  });

  it('lands on Home without a back, or with one that is not a same-origin path', () => {
    for (const back of [null, undefined, '', 'https://evil.example/', '//evil.example/x', 'profile=1'])
      expect(landingAfterSignIn(back), String(back)).toBe('/');
  });
});
