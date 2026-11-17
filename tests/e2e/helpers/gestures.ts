import type { Page } from '@playwright/test';

export type SwipeDirection = 'up' | 'down' | 'left' | 'right';

export interface Point {
  x: number;
  y: number;
}

export interface SwipeOptions {
  /** Pixels travelled. Default: half the shorter viewport side. */
  distance?: number;
  /** touchmove events between start and end. Default 12. */
  steps?: number;
  /** Total finger time in ms. Default 180 (a flick). */
  durationMs?: number;
  /** Where the finger lands first. Default: the viewport centre. */
  from?: Point;
}

const VECTORS: Record<SwipeDirection, readonly [number, number]> = {
  up: [0, -1],
  down: [0, 1],
  left: [-1, 0],
  right: [1, 0],
};

type TouchType = 'touchStart' | 'touchMove' | 'touchEnd';

/** One finger on the glass, sent through CDP as real touch events (Chromium only). */
async function finger(page: Page, run: (touch: (type: TouchType, at?: Point) => Promise<void>) => Promise<void>) {
  const cdp = await page.context().newCDPSession(page);
  const touch = async (type: TouchType, at?: Point) => {
    const touchPoints = at ? [{ x: at.x, y: at.y, radiusX: 2.5, radiusY: 2.5, force: 1, id: 1 }] : [];
    await cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  };
  try {
    await run(touch);
  } finally {
    await cdp.detach();
  }
}

function centre(page: Page): Point {
  const viewport = page.viewportSize();
  if (!viewport) throw new Error('a gesture needs a page with a viewport');
  return { x: Math.round(viewport.width / 2), y: Math.round(viewport.height / 2) };
}

/**
 * A finger swipe (touchstart, touchmove..., touchend), the way a phone sends it. Playwright's own
 * touchscreen only taps. Used to prove that vertical swipes always reach the feed, even over a game.
 */
export async function swipe(page: Page, direction: SwipeDirection, options: SwipeOptions = {}) {
  const viewport = page.viewportSize();
  if (!viewport) throw new Error('swipe() needs a page with a viewport');

  const distance = options.distance ?? Math.round(Math.min(viewport.width, viewport.height) / 2);
  const steps = options.steps ?? 12;
  const durationMs = options.durationMs ?? 180;
  const from = options.from ?? centre(page);
  const [dx, dy] = VECTORS[direction];

  await finger(page, async (touch) => {
    await touch('touchStart', from);
    for (let i = 1; i <= steps; i += 1) {
      const x = Math.round(from.x + (dx * distance * i) / steps);
      const y = Math.round(from.y + (dy * distance * i) / steps);
      await touch('touchMove', { x, y });
      await page.waitForTimeout(durationMs / steps);
    }
    await touch('touchEnd');
  });
}

/** A finger held still for `ms` and lifted: a hold to the engine when `ms` passes its hold time. */
export async function press(page: Page, ms: number, at: Point = centre(page)) {
  await finger(page, async (touch) => {
    await touch('touchStart', at);
    await page.waitForTimeout(ms);
    await touch('touchEnd');
  });
}

/** A quick finger tap. */
export async function tap(page: Page, at: Point = centre(page)) {
  await press(page, 40, at);
}
