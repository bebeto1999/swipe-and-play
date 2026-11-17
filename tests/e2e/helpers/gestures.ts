import type { Page } from '@playwright/test';

export type SwipeDirection = 'up' | 'down' | 'left' | 'right';

export interface SwipeOptions {
  /** Pixels travelled. Default: half the shorter viewport side. */
  distance?: number;
  /** touchmove events between start and end. Default 12. */
  steps?: number;
  /** Total finger time in ms. Default 180 (a flick). */
  durationMs?: number;
  /** Where the finger lands first. Default: the viewport centre. */
  from?: { x: number; y: number };
}

const VECTORS: Record<SwipeDirection, readonly [number, number]> = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
};

/**
 * A finger swipe sent through CDP as real touch events (touchstart, touchmove..., touchend),
 * the way a phone sends them. Playwright's own touchscreen only taps. Chromium only.
 * Later steps use it to prove that vertical swipes always reach the feed, even over a game.
 */
export async function swipe(page: Page, direction: SwipeDirection, options: SwipeOptions = {}) {
  const viewport = page.viewportSize();
  if (!viewport) throw new Error('swipe() needs a page with a viewport');

  const distance = options.distance ?? Math.round(Math.min(viewport.width, viewport.height) / 2);
  const steps = options.steps ?? 12;
  const durationMs = options.durationMs ?? 180;
  const from = options.from ?? { x: Math.round(viewport.width / 2), y: Math.round(viewport.height / 2) };
  const [dx, dy] = VECTORS[direction];

  const cdp = await page.context().newCDPSession(page);
  const finger = (x: number, y: number) => [{ x, y, radiusX: 2.5, radiusY: 2.5, force: 1, id: 1 }];
  try {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: finger(from.x, from.y) });
    for (let i = 1; i <= steps; i += 1) {
      const x = Math.round(from.x + (dx * distance * i) / steps);
      const y = Math.round(from.y + (dy * distance * i) / steps);
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: finger(x, y) });
      await page.waitForTimeout(durationMs / steps);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  } finally {
    await cdp.detach();
  }
}
