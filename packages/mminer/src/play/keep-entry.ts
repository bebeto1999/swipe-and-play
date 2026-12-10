/**
 * The game origin's rolling recorder as one classic script (`/assets/sap-keep-<sha8>.js`, built by vite.keep.config.ts
 * into dist-keep/sap-keep.js and hosted by scripts/keep-clip.mjs): Swipe And Play part 6, "Share my run". It starts only
 * inside a frame (the feed's card), once per page, and never throws into the game's page.
 */
import { installKeeper } from './keep-clip';

declare global {
  interface Window { __sapKeep?: boolean }
}

try {
  if (typeof window !== 'undefined' && window.parent !== window && !window.__sapKeep) {
    window.__sapKeep = true;
    installKeeper(window);
  }
} catch {
  /* the game runs on without it */
}
