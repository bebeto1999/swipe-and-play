import { afterEach, describe, expect, it } from 'vitest';
import { setLanguage } from '@sap/shared/i18n';
import { FR } from '../i18n/fr';
import { followingLabel } from './ProfileBits';

afterEach(() => setLanguage('en'));

describe('the word under the number of people followed', () => {
  it('French counts it: 0 and 1 abonnement, 2 abonnements; English says "following" for any number', () => {
    expect([0, 1, 2].map(followingLabel)).toEqual(['following', 'following', 'following']);
    setLanguage('fr', FR);
    expect([0, 1, 2].map(followingLabel)).toEqual(['abonnement', 'abonnement', 'abonnements']);
  });
});
