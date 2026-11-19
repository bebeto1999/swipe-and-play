import { expect, test, type Frame, type Page } from '@playwright/test';
import { swipe, tap } from './helpers/gestures';
import { GAMES_ORIGIN, WEB_ORIGIN } from './playwright.config';

// The sandboxed game host, end to end from the feed origin: `/?host=<catalog id>` mounts GameHost
// around a catalog game. The iframe is cross-origin and sandboxed, the game origin answers with a
// CSP that only the feed may frame, the bridge handshake drives preview and play, score and over
// reach the host, a finger tap reaches the game through the sandbox, a vertical swipe over the game
// still scrolls the feed page (the input rule), and closing the host removes the frame. Nothing here
// asserts "still playing" in play mode: the runner ends on its own.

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
const gameFrame = (page: Page) => page.frames().find((f) => f.url().startsWith(`${GAMES_ORIGIN}/play/`));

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
  await page.goto(demo('dune-dash'));

  const host = page.getByTestId('game-host');
  const iframe = host.locator('iframe');
  await expect(iframe).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin');
  await expect(iframe).toHaveAttribute('allow', /accelerometer/);
  await expect(iframe).toHaveAttribute('referrerpolicy', 'no-referrer');
  await expect(iframe).toHaveAttribute('loading', 'eager');
  const src = await iframe.getAttribute('src');
  expect(src?.startsWith(`${GAMES_ORIGIN}/play/?game=${encodeURIComponent(`${WEB_ORIGIN}/catalog/dune-dash.json`)}`)).toBe(true);

  // Preview on entry: ready within the budget, then the host sends preview and the game plays.
  await expect(host).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  const readyMs = Date.now() - started;
  test.info().annotations.push({ type: 'time-to-playing-in-host-ms', description: String(readyMs) });
  expect(readyMs).toBeLessThan(READY_BUDGET_MS);

  const frame = gameFrame(page);
  if (!frame) throw new Error('the game frame is missing');
  expect(new URL(frame.url()).origin).toBe(GAMES_ORIGIN);
  expect(new URL(page.url()).origin).toBe(WEB_ORIGIN);
  const ready = (await messagesOf(page)).find((m) => m.type === 'sap:ready');
  expect(ready?.needsVerticalInput).toBe(false);
  await expect.poll(() => messagesOf(frame)).toContainEqual(expect.objectContaining({ type: 'sap:mode', mode: 'preview' }));
  await expect.poll(() => frame.evaluate(() => window.__hostStates)).toContain('playing');
  expect((await messagesOf(page)).filter((m) => m.type === 'sap:score' || m.type === 'sap:over')).toHaveLength(0);
  await expect(page.getByTestId('host-state')).toHaveText('Playing');

  // Play: the host sends play, the runner scores distance at once, a tap reaches the game.
  await page.getByRole('button', { name: 'Play' }).click();
  await expect.poll(() => messagesOf(frame)).toContainEqual(expect.objectContaining({ type: 'sap:mode', mode: 'play' }));
  await expect.poll(async () => (await messagesOf(page)).filter((m) => m.type === 'sap:score').length).toBeGreaterThan(0);
  await expect.poll(async () => Number(await page.getByTestId('score').textContent())).toBeGreaterThan(0);
  await tap(page, await frameCentre(page));
  await expect.poll(() => frame.evaluate(() => (window.__sapInputs ?? []).map((i) => i.kind))).toContain('tap');

  // The runner ends on its own (a crate, a hole or the finish): over reaches the host.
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
  for (const path of ['/play/', '/', '/play/?game=x']) {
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
  await page.goto(demo('dune-dash'));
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
  expect(await frame.evaluate(() => window.__sapInputs ?? [])).toEqual([]);
  await expect(host).toHaveAttribute('data-state', 'playing'); // preview mode keeps playing
});

test('a game that fails to load puts the host in error, and an unknown id never mounts a frame', async ({ page }) => {
  await record(page);
  await page.goto(demo('custom', `&game=${encodeURIComponent(`${GAMES_ORIGIN}/dev/broken.json`)}`));
  const host = page.getByTestId('game-host');
  await expect(host).toHaveAttribute('data-state', 'error', { timeout: READY_BUDGET_MS });
  await expect(page.getByRole('alert')).toContainText(/could not load/i);
  const event = (await messagesOf(page)).find((m) => m.type === 'sap:event');
  expect(event).toMatchObject({ name: 'load-error' });
  await expect(page.getByRole('button', { name: 'Play' })).toBeDisabled();

  await page.goto(demo('no-such-game'));
  await expect(page.getByRole('alert')).toContainText('no-such-game');
  await expect(page.locator('iframe')).toHaveCount(0);
});
