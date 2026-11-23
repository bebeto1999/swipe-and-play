import { expect, test, type Frame, type Page } from '@playwright/test';
import { press, swipe, tap, type Point } from './helpers/gestures';
import { GAMES_ORIGIN, WEB_ORIGIN } from './playwright.config';
import { skipWelcome } from './helpers/welcome';

// The input rule, end to end on a phone. Game side: a vertical swipe or drag over a running engine
// game is left to the browser (every touch event reaches the window with defaultPrevented false)
// and the engine produces nothing for the game, while a tap, a hold and a horizontal drag arrive
// as the inputs the manifest allows. Host side: a game embedded in a scrollable page, same-origin
// and cross-origin (the feed's case), and a vertical swipe over the game scrolls the page around it.
// `?debug=1` makes play.ts fill `window.__sapInputs` with every input the engine produces for the
// game, before the player's playing-state gate, so nothing here depends on a game's pacing.

type TouchSeen = { type: string; defaultPrevented: boolean };
type InputSeen = { kind: string; phase?: string; x?: number; y?: number };
declare global {
  interface Window {
    __sapTouches: TouchSeen[];
    __sapInputs?: InputSeen[];
  }
}

async function recordTouches(page: Page) {
  await page.addInitScript(() => {
    window.__sapTouches = [];
    for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) {
      window.addEventListener(type, (event) => window.__sapTouches.push({ type: event.type, defaultPrevented: event.defaultPrevented }), { passive: true });
    }
  });
}

const playUrl = (game: string) => `${GAMES_ORIGIN}/play/?game=${encodeURIComponent(game)}&mode=play&debug=1`;
const inputsOf = (where: Page | Frame) => where.evaluate(() => window.__sapInputs ?? []);
const touchesOf = (where: Page | Frame) => where.evaluate(() => window.__sapTouches);
const phasesOf = async (where: Page | Frame) => (await inputsOf(where)).map((i) => `${i.kind}:${i.phase ?? ''}`);

async function stageCentre(page: Page): Promise<Point> {
  const box = await page.getByTestId('stage').boundingBox();
  if (!box) throw new Error('the stage has no box');
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}

// A returning visitor: `/` opens on the feed, not on the welcome (step 15, welcome.spec.ts).
test.beforeEach(({ page }) => skipWelcome(page));

test('a vertical swipe or drag over a running game is the browser’s and tells the game nothing', async ({ page }) => {
  await recordTouches(page);
  await page.goto(playUrl('/dev/flick.json'));
  await expect(page.getByTestId('status')).toHaveText('playing');
  const from = await stageCentre(page);
  await swipe(page, 'up', { from });
  await swipe(page, 'down', { from });
  // A slow vertical drag, longer than the hold time: not a hold, not a drag either.
  await swipe(page, 'up', { from, durationMs: 600 });

  const touches = await touchesOf(page);
  expect(touches.filter((t) => t.type === 'touchstart')).toHaveLength(3);
  expect(touches.filter((t) => t.type === 'touchmove').length).toBeGreaterThan(0);
  expect(touches.filter((t) => t.type === 'touchend' || t.type === 'touchcancel')).toHaveLength(3);
  expect(touches.every((t) => !t.defaultPrevented), 'no touch event was prevented').toBe(true);
  expect(await inputsOf(page)).toEqual([]);
  await expect(page.getByTestId('status')).toHaveText('playing');
});

test('a vertical swipe over a tap-and-hold game is neither a tap nor a hold', async ({ page }) => {
  await recordTouches(page);
  await page.goto(playUrl('/dev/runner.json'));
  await expect(page.getByTestId('status')).toHaveText('playing');
  const from = await stageCentre(page);
  await swipe(page, 'up', { from });
  await swipe(page, 'down', { from, durationMs: 500 });

  expect(await inputsOf(page)).toEqual([]);
  const touches = await touchesOf(page);
  expect(touches.filter((t) => t.type === 'touchstart')).toHaveLength(2);
  expect(touches.every((t) => !t.defaultPrevented)).toBe(true);
});

test('a tap, a hold and a horizontal drag arrive as the inputs the manifest allows', async ({ page }) => {
  // tap-timing allows tap (v1.2 step 3: and hold, for its hold notes; a quick tap is still a tap).
  await page.goto(playUrl('/dev/tap-timing.json'));
  await expect(page.getByTestId('status')).toHaveText('playing');
  await tap(page, await stageCentre(page));
  await expect.poll(() => inputsOf(page)).toEqual([{ kind: 'tap', x: expect.any(Number), y: expect.any(Number) }]);

  // The runner allows tap and hold: a finger held past the hold time is a hold with a start and an end.
  await page.goto(playUrl('/dev/runner.json'));
  await expect(page.getByTestId('status')).toHaveText('playing');
  await press(page, 420, await stageCentre(page));
  await expect.poll(() => phasesOf(page)).toEqual(['hold:start', 'hold:end']);

  // Flick allows horizontal drag (and tilt): a sideways swipe is a drag with a start, moves and an end.
  await page.goto(playUrl('/dev/flick.json'));
  await expect(page.getByTestId('status')).toHaveText('playing');
  await swipe(page, 'right', { from: await stageCentre(page) });
  await expect.poll(async () => (await phasesOf(page)).at(-1)).toBe('hdrag:end');
  const phases = await phasesOf(page);
  expect(phases[0]).toBe('hdrag:start');
  expect(phases).toContain('hdrag:move');
  expect(phases.every((p) => p.startsWith('hdrag:'))).toBe(true);
});

/** On a host page with the game in `iframe[name=game]`: swipe up over the game; the host scrolls, the game gets nothing. */
async function expectSwipeToScrollHost(page: Page) {
  const iframe = page.locator('iframe[name="game"]');
  const game = page.frameLocator('iframe[name="game"]');
  await expect(game.getByTestId('status')).toHaveText('playing');
  const frame = page.frames().find((f) => f.url().startsWith(`${GAMES_ORIGIN}/play/`));
  if (!frame) throw new Error('the game frame is missing');
  const box = await iframe.boundingBox();
  const viewport = page.viewportSize();
  if (!box || !viewport) throw new Error('the game iframe has no box');
  const top = Math.max(box.y, 0);
  const bottom = Math.min(box.y + box.height, viewport.height);
  const from = { x: Math.round(box.x + box.width / 2), y: Math.round((top + bottom) / 2) };

  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await swipe(page, 'up', { from });
  await expect.poll(() => page.evaluate(() => window.scrollY), { message: 'the host page scrolled' }).toBeGreaterThan(40);

  const touches = await touchesOf(frame);
  expect(touches.some((t) => t.type === 'touchstart'), 'the swipe went over the game').toBe(true);
  expect(touches.every((t) => !t.defaultPrevented)).toBe(true);
  expect(await inputsOf(frame)).toEqual([]);
  await expect(game.getByTestId('status')).toHaveText('playing');
}

test('host, same origin: a vertical swipe over the embedded game scrolls the page around it', async ({ page }) => {
  await recordTouches(page);
  await page.goto(`${GAMES_ORIGIN}/dev/scroll.html`);
  await expectSwipeToScrollHost(page);
});

test('host, cross-origin like the feed: a vertical swipe over the embedded game scrolls the page around it', async ({ page }) => {
  await recordTouches(page);
  await page.goto('/');
  await page.setContent(
    `<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1">` +
      `<style>html,body{margin:0}.head{height:25vh}.tail{height:100vh}iframe{display:block;width:100%;height:100vh;border:0}</style></head>` +
      `<body><div class="head"></div><iframe name="game" title="game" src="${playUrl('/dev/flick.json')}"></iframe><div class="tail"></div></body></html>`,
  );
  expect(new URL(page.url()).origin, 'the host page stays on the feed origin').toBe(WEB_ORIGIN);
  await expectSwipeToScrollHost(page);
});
