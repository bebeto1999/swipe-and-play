import { expect, test, type Frame, type Page } from '@playwright/test';
import { swipe, tap } from './helpers/gestures';
import { POP_PARADE, buildUrl, frameOf } from './helpers/games';
import { GAMES_ORIGIN, WEB_ORIGIN } from './playwright.config';

// The sandboxed game host, end to end from the feed origin: `/?host=<catalog id>` mounts GameHost
// around a catalog game. The iframe is cross-origin and sandboxed, the game origin answers with a
// CSP that only the feed may frame, the bridge handshake drives preview and play, score and over
// reach the host, a finger tap reaches the game through the sandbox, a vertical swipe over the game
// still scrolls the feed page (the input rule), and closing the host removes the frame. The merge
// with mMiner (2026-12-08): every catalog game is a third-party build, framed `sandbox="allow-scripts"`
// alone (an opaque origin); the proofs use Pop Parade, whose run ends on its own and whose first tap
// pops a balloon. Nothing here asserts "still playing" in play mode.

type HostSeen = { type: string; at: number; [key: string]: unknown };
type HostTouch = { type: string; defaultPrevented: boolean };
declare global {
  interface Window {
    __hostMessages: HostSeen[];
    __hostStates: string[];
    __hostTouches: HostTouch[];
    /** Step 42: every CSP violation in this document (a caught one, such as zod's eval probe, logs nothing). */
    __hostCsp: string[];
  }
}

const READY_BUDGET_MS = 10_000;
const demo = (id: string, extra = '') => `/?host=${id}&debug=1${extra}`;

/** In every frame: log bridge messages, the player page's state list and touch events. */
async function record(page: Page) {
  await page.addInitScript(() => {
    window.__hostMessages = [];
    window.__hostStates = [];
    window.__hostTouches = [];
    window.__hostCsp = [];
    document.addEventListener('securitypolicyviolation', (event) => window.__hostCsp.push(`${event.violatedDirective} ${event.blockedURI}`));
    window.addEventListener('message', (event) => {
      const data = event.data as { type?: unknown };
      if (typeof data?.type === 'string' && data.type.startsWith('sap:')) {
        window.__hostMessages.push({ ...(event.data as Record<string, unknown>), type: data.type, at: performance.now() });
      }
    });
    for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) {
      window.addEventListener(type, (event) => window.__hostTouches.push({ type: event.type, defaultPrevented: event.defaultPrevented }), { passive: true });
    }
    const watch = () => {
      const body = document.body;
      if (!body) return;
      const push = () => {
        const state = body.dataset.state ?? '';
        if (state && window.__hostStates[window.__hostStates.length - 1] !== state) window.__hostStates.push(state);
      };
      push();
      new MutationObserver(push).observe(body, { attributes: true, attributeFilter: ['data-state'] });
    };
    if (document.body) watch();
    else document.addEventListener('DOMContentLoaded', watch, { once: true });
  });
}

const messagesOf = (where: Page | Frame) => where.evaluate(() => window.__hostMessages);
const GAME = POP_PARADE;
const gameFrame = (page: Page) => frameOf(page, GAME.id);

async function frameCentre(page: Page) {
  const box = await page.locator('iframe').boundingBox();
  const viewport = page.viewportSize();
  if (!box || !viewport) throw new Error('the game iframe has no box');
  const top = Math.max(box.y, 0);
  const bottom = Math.min(box.y + box.height, viewport.height);
  return { x: Math.round(box.x + box.width / 2), y: Math.round((top + bottom) / 2) };
}

test('a catalog game runs inside the sandboxed host: cross-origin, handshake, play, score, over, close', async ({ page }) => {
  const cspViolations: string[] = [];
  page.on('console', (message) => {
    if (/content security policy/i.test(message.text())) cspViolations.push(message.text());
  });
  await record(page);
  const started = Date.now();
  await page.goto(demo(GAME.id));

  const host = page.getByTestId('game-host');
  const iframe = host.locator('iframe');
  // A third-party build: scripts only, never the game origin (its document's origin is opaque).
  await expect(iframe).toHaveAttribute('sandbox', 'allow-scripts');
  await expect(iframe).toHaveAttribute('allow', /accelerometer/);
  await expect(iframe).toHaveAttribute('referrerpolicy', 'no-referrer');
  await expect(iframe).toHaveAttribute('loading', 'eager');
  await expect(iframe).toHaveAttribute('src', buildUrl(GAME));

  // Preview on entry: ready within the budget, then the host sends preview and the game plays.
  await expect(host).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  const readyMs = Date.now() - started;
  test.info().annotations.push({ type: 'time-to-playing-in-host-ms', description: String(readyMs) });
  expect(readyMs).toBeLessThan(READY_BUDGET_MS);

  const frame = gameFrame(page);
  if (!frame) throw new Error('the game frame is missing');
  expect(new URL(frame.url()).origin).toBe(GAMES_ORIGIN);
  expect(await frame.evaluate(() => self.origin), 'the build runs with an opaque origin').toBe('null');
  expect(new URL(page.url()).origin).toBe(WEB_ORIGIN);
  const ready = (await messagesOf(page)).find((m) => m.type === 'sap:ready');
  expect(ready?.needsVerticalInput).toBe(false);
  await expect.poll(() => messagesOf(frame)).toContainEqual(expect.objectContaining({ type: 'sap:mode', mode: 'preview' }));
  await expect.poll(() => frame.evaluate(() => window.__hostStates)).toContain('playing');
  expect((await messagesOf(page)).filter((m) => m.type === 'sap:score' || m.type === 'sap:over')).toHaveLength(0);
  await expect(page.getByTestId('host-state')).toHaveText('Playing');

  // Play: the host sends play, and a finger tap reaches the game through the sandbox: it pops the balloon that is in
  // reach at the start of every run, and the score reaches the host (a tap sent before the run reached the game pops
  // nothing: tap again until one does).
  await page.getByRole('button', { name: 'Play' }).click();
  await expect.poll(() => messagesOf(frame)).toContainEqual(expect.objectContaining({ type: 'sap:mode', mode: 'play' }));
  await expect.poll(() => frame.evaluate(() => window.__hostStates)).toContain('playing');
  for (let i = 0; i < 6 && !(await messagesOf(page)).some((m) => m.type === 'sap:score'); i += 1) {
    await tap(page, await frameCentre(page));
    await page.waitForTimeout(300);
  }
  await expect.poll(async () => (await messagesOf(page)).filter((m) => m.type === 'sap:score').length).toBeGreaterThan(0);
  await expect.poll(async () => Number(await page.getByTestId('score').textContent())).toBeGreaterThan(0);

  // The game ends on its own (the balloons escape): over reaches the host.
  await expect(host).toHaveAttribute('data-state', 'over', { timeout: 20_000 });
  const over = (await messagesOf(page)).find((m) => m.type === 'sap:over');
  expect(over).toMatchObject({ score: expect.any(Number), seconds: expect.any(Number) });
  await expect(page.getByTestId('over')).toContainText(`${String(over?.score)} points`);

  // Play again restarts through the bridge.
  await page.getByRole('button', { name: 'Play again' }).click();
  await expect.poll(() => messagesOf(frame)).toContainEqual(expect.objectContaining({ type: 'sap:restart' }));

  // Step 42: no violation inside either document either (the live smoke test found zod's caught eval probe).
  expect(await frame.evaluate(() => window.__hostCsp), 'no CSP violation in the game frame').toEqual([]);
  expect(await page.evaluate(() => window.__hostCsp), 'no CSP violation on the feed page').toEqual([]);

  // Close: the frame is gone from the page and from the browser.
  await page.getByRole('button', { name: 'Close' }).click();
  await expect(page.locator('iframe')).toHaveCount(0);
  await expect.poll(() => page.frames().length).toBe(1);
  expect(cspViolations, 'no CSP violation while the game ran').toEqual([]);
});

test('the game origin answers with a CSP that only the feed may frame', async ({ request }) => {
  // (The engine player page, /play/, went with the engine: the landing page is the game origin's own page now.)
  for (const path of ['/', '/?x=1']) {
    const response = await request.get(`${GAMES_ORIGIN}${path}`);
    expect(response.ok(), path).toBe(true);
    const csp = response.headers()['content-security-policy'] ?? '';
    const directives = new Map(csp.split(';').map((d) => d.trim().split(/\s+/)).map(([name, ...values]) => [name, values]));
    expect(directives.get('frame-ancestors'), `${path} frame-ancestors`).toContain(WEB_ORIGIN);
    expect(directives.get('frame-ancestors')).not.toContain('*');
    expect(directives.get('object-src')).toEqual(["'none'"]);
    expect(directives.get('script-src')).toEqual(["'self'"]);
    expect(directives.get('default-src')).toEqual(["'self'"]);
    expect(directives.get('connect-src')).toContain(WEB_ORIGIN);
    expect(directives.get('img-src')).toContain(WEB_ORIGIN);
    expect(directives.get('base-uri')).toEqual(["'none'"]);
    expect(response.headers()['cross-origin-resource-policy']).toBe('cross-origin');
    const html = await response.text();
    expect(html, `${path} has no inline script`).not.toMatch(/<script\b(?![^>]*\bsrc=)[^>]*>/i);
    expect(html, `${path} has no inline style block`).not.toMatch(/<style\b/i);
  }
  // Step 41 (the owner's decision): a third-party build's pages, and only they, may compile WebAssembly; they
  // answer CORS to their own opaque origin (`null`: module scripts, fetches and wasm of their own files).
  for (const path of ['/builds/pop-parade/', '/builds/pop-parade/pop-parade.js']) {
    const response = await request.get(`${GAMES_ORIGIN}${path}`, { headers: { Origin: 'null' } });
    expect(response.ok(), path).toBe(true);
    const directives = new Map((response.headers()['content-security-policy'] ?? '').split(';').map((d) => d.trim().split(/\s+/)).map(([name, ...values]) => [name, values]));
    expect(directives.get('script-src'), `${path} script-src`).toEqual(["'self'", "'wasm-unsafe-eval'"]);
    expect(directives.get('worker-src')).toEqual(["'none'"]);
    expect(directives.get('frame-ancestors')).toContain(WEB_ORIGIN);
    expect(response.headers()['access-control-allow-origin'], `${path} CORS for the opaque origin`).toBe('null');
  }
});

test('a vertical swipe over the hosted game scrolls the feed page and tells the game nothing', async ({ page }) => {
  await record(page);
  await page.goto(demo(GAME.id));
  const host = page.getByTestId('game-host');
  await expect(host).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  const frame = gameFrame(page);
  if (!frame) throw new Error('the game frame is missing');
  const from = await frameCentre(page);

  expect(await page.evaluate(() => window.scrollY)).toBe(0);
  await swipe(page, 'up', { from });
  await expect.poll(() => page.evaluate(() => window.scrollY), { message: 'the feed page scrolled' }).toBeGreaterThan(40);

  const touches = await frame.evaluate(() => window.__hostTouches);
  expect(touches.some((t) => t.type === 'touchstart'), 'the swipe went over the game').toBe(true);
  expect(touches.every((t) => !t.defaultPrevented)).toBe(true);
  await expect(host).toHaveAttribute('data-state', 'playing'); // preview mode keeps playing
});

test('an unknown id never mounts a frame', async ({ page }) => {
  // (Branch app-without-engine: the half of this proof that loaded a broken engine game, `/dev/broken.json` in the engine
  // player, and read its `load-error` went with the engine and its fixtures.)
  await record(page);
  await page.goto(demo('no-such-game'));
  await expect(page.getByRole('alert')).toContainText('no-such-game');
  await expect(page.locator('iframe')).toHaveCount(0);
});
