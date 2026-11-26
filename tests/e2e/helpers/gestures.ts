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
  /**
   * Hold the finger still this long at the end before lifting: a drag that stops, not a flick. Default 0
   * (a flick). A flick leaves the browser a fling, and Chromium swallows the click of the next tap that
   * stops a live fling (by design: a tap that stops a fling is not a click). In the headless shell a fling
   * over a `touch-action: none` element or a page that draws no frames can outlive the test's next steps,
   * so the next `tap`/`tapToPlay` anywhere on the page loses its click. A drag of an object into place
   * (the photo box, a canvas) should rest before lifting, as a finger does; the feed's flicks are safe
   * (a spec waits for the settle, and `scrollend` means the fling is over).
   */
  restMs?: number;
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
    if (options.restMs) await page.waitForTimeout(options.restMs);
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

/**
 * v1.2 step 5: a finger pressed and held still for `holdMs` (a long press), then slid to `to` in `steps` moves over
 * `durationMs`, then lifted: the level chips' drag to reorder.
 */
export async function pressAndDrag(page: Page, from: Point, to: Point, options: { holdMs?: number; steps?: number; durationMs?: number } = {}) {
  const holdMs = options.holdMs ?? 650;
  const steps = options.steps ?? 12;
  const durationMs = options.durationMs ?? 360;
  await finger(page, async (touch) => {
    await touch('touchStart', from);
    await page.waitForTimeout(holdMs);
    for (let i = 1; i <= steps; i += 1) {
      await touch('touchMove', { x: Math.round(from.x + ((to.x - from.x) * i) / steps), y: Math.round(from.y + ((to.y - from.y) * i) / steps) });
      await page.waitForTimeout(durationMs / steps);
    }
    await page.waitForTimeout(120);
    await touch('touchEnd');
  });
}

/**
 * v1.2 step 6: one finger down at the first point, through every other point (`steps` moves between each pair,
 * `stepMs` apart), then lifted: a stroke on the pixel tool's canvas.
 */
export async function fingerPath(page: Page, points: readonly Point[], options: { steps?: number; stepMs?: number; restMs?: number } = {}) {
  const steps = options.steps ?? 4;
  const stepMs = options.stepMs ?? 16;
  const [first, ...rest] = points;
  if (!first) return;
  await finger(page, async (touch) => {
    await touch('touchStart', first);
    let from = first;
    for (const to of rest) {
      for (let i = 1; i <= steps; i += 1) {
        await touch('touchMove', { x: Math.round(from.x + ((to.x - from.x) * i) / steps), y: Math.round(from.y + ((to.y - from.y) * i) / steps) });
        await page.waitForTimeout(stepMs);
      }
      from = to;
    }
    // (v2.0 step 14b: a drawn path rests before it lifts, as a finger does: see `SwipeOptions.restMs`.)
    if (options.restMs) await page.waitForTimeout(options.restMs);
    await touch('touchEnd');
  });
}

/**
 * v2.0 step 14b: two fingers on the glass, the way a phone sends a pinch: the first lands on `a`, the second on `b`
 * `gapMs` later (CDP sends the second touchStart with both points: one new finger), both slide `closeBy` pixels toward
 * each other in `steps` moves, rest, and lift together. Studio's world pairs the two things under them for a touch rule.
 */
export async function pinch(page: Page, a: Point, b: Point, options: { gapMs?: number; closeBy?: number; steps?: number; restMs?: number } = {}) {
  const gapMs = options.gapMs ?? 60;
  const closeBy = options.closeBy ?? 12;
  const steps = options.steps ?? 4;
  const cdp = await page.context().newCDPSession(page);
  const point = (at: Point, id: number) => ({ x: Math.round(at.x), y: Math.round(at.y), radiusX: 2.5, radiusY: 2.5, force: 1, id });
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', touchPoints: ReturnType<typeof point>[]) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  try {
    await send('touchStart', [point(a, 1)]);
    await page.waitForTimeout(gapMs);
    await send('touchStart', [point(a, 1), point(b, 2)]);
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const ux = (b.x - a.x) / len;
    const uy = (b.y - a.y) / len;
    for (let i = 1; i <= steps; i += 1) {
      const k = (closeBy / 2) * (i / steps);
      await send('touchMove', [point({ x: a.x + ux * k, y: a.y + uy * k }, 1), point({ x: b.x - ux * k, y: b.y - uy * k }, 2)]);
      await page.waitForTimeout(16);
    }
    await page.waitForTimeout(options.restMs ?? 120);
    await send('touchEnd', []);
  } finally {
    await cdp.detach();
  }
}
