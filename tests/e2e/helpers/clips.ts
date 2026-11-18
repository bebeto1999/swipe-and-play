import type { Page } from '@playwright/test';

/**
 * Preview clips (step 22): every catalog game has a clip recorded from real play, so by default every
 * card previews its clip and keeps its game frame HELD until Play (no game loop runs in preview).
 * The live engine preview stays the fallback (a clip that cannot load, a game without one). Specs
 * whose proofs are about the live preview (its warm start and budgets, the census of one running
 * frame, the reveal, the peek and grace of a running preview) call `livePreviews` before `goto`: it
 * sets the dev hook `window.__sapClips = 'off'` (read by GameCard's `detectPreviewEnv` in dev builds
 * only), so every card previews live as a game without a clip does. The clip path itself is proved
 * by preview.spec, sources.spec and the clip census in preload.spec.
 */
export async function livePreviews(page: Page) {
  await page.addInitScript(() => {
    window.__sapClips = 'off';
  });
}

declare global {
  interface Window {
    __sapClips?: string;
  }
}
