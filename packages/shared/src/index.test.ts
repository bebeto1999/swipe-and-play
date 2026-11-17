import { describe, expect, it } from 'vitest';
import { APP_NAME, DEV_ORIGINS, TAGLINE } from './index';

describe('shared constants', () => {
  it('names the product', () => {
    expect(APP_NAME).toBe('Swipe And Play');
    expect(TAGLINE).toMatch(/^Swipe\. Play\./);
  });

  it('keeps the feed and the games on different dev origins (the iframe sandbox depends on it)', () => {
    expect(new URL(DEV_ORIGINS.web).origin).not.toBe(new URL(DEV_ORIGINS.games).origin);
  });
});
