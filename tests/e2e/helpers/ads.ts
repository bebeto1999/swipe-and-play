import type { Page } from '@playwright/test';

/**
 * Ads between games (step 34): dev builds show the placeholder ads (an interstitial card after a few
 * finished runs, a rewarded Continue on a game over that declares it). The specs written before step 34
 * must not meet a break or an extra button on a result sticker: `adsOff(page)` sets the dev hook
 * `window.__sapAds = 'off'` before any page script runs (every frame, every navigation; harmless on the
 * game origin). `swipeArm` and `skipTaste` call it, so every spec using a helper (`skipWelcome`,
 * `handOrder`, `feedSeed`) is ad-free by default. `ads.spec.ts` opens its pages with `?ads=placeholder`,
 * which wins over the hook (`apps/web/src/ads/ads.ts`, `adsMode`).
 */
export async function adsOff(page: Page) {
  await page.addInitScript(() => {
    window.__sapAds = 'off';
  });
}

/** The URL switch that wins over the hook (dev and lint builds only). */
export const ADS_ON = 'ads=placeholder';

declare global {
  interface Window {
    __sapAds?: string;
  }
}
