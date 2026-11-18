import { expect, test, type APIResponse, type Locator, type Page } from '@playwright/test';
import { swipe, tap } from '../helpers/gestures';
import { LIVE_GAMES_ORIGIN, LIVE_WEB_ORIGIN } from '../live.config';

// Step 42: the deployed app on a phone, as a first visitor meets it (`npm run e2e:live`; docs/deploy.md).
// It reaches the network and the Supabase DEV project: every run leaves one anonymous user there, as
// `npm run check:supabase` does. It reads the session from the device but never prints a token.

declare global {
  interface Window {
    /** Every CSP violation in this document (page and each frame). */
    __liveCsp?: string[];
    /** Every `data-state` the feed's game hosts went through, in order. */
    __liveStates?: string[];
  }
}

const header = (response: APIResponse, name: string) => response.headers()[name.toLowerCase()];

async function centreOf(target: Locator) {
  const box = await target.boundingBox();
  if (!box) throw new Error('the target has no box');
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
}

/** A thumb swipe of 60% of the feed's height from its lower middle (as feed.spec's `swipeFeed`). */
async function swipeUp(page: Page) {
  const box = await page.getByTestId('feed').boundingBox();
  if (!box) throw new Error('the feed has no box');
  const from = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height * 0.65) };
  await swipe(page, 'up', { from, distance: Math.round(box.height * 0.6), steps: 16, durationMs: 240 });
}

test('the headers: CSP on both origins, noindex, caching, CORS only on the shared game data', async ({ request }) => {
  const page = await request.get(`${LIVE_WEB_ORIGIN}/`);
  expect(page.ok()).toBe(true);
  const feedCsp = header(page, 'Content-Security-Policy') ?? '';
  expect(feedCsp).toContain(`frame-src ${LIVE_GAMES_ORIGIN}`);
  expect(feedCsp).toContain("frame-ancestors 'none'");
  expect(feedCsp).toMatch(/connect-src 'self' https:\/\/[a-z0-9]+\.supabase\.co(;|$)/);
  expect(header(page, 'X-Robots-Tag')).toBe('noindex');
  expect(header(page, 'X-Content-Type-Options')).toBe('nosniff');
  expect(header(page, 'Cache-Control')).toBe('no-cache');
  expect(header(page, 'Access-Control-Allow-Origin'), 'no CORS on the shell').toBeUndefined();

  const script = /<script type="module" crossorigin src="(\/assets\/[^"]+\.js)"/.exec(await page.text())?.[1];
  expect(script, 'index.html loads a hashed bundle').toBeTruthy();
  expect(header(await request.get(`${LIVE_WEB_ORIGIN}${script}`), 'Cache-Control')).toBe('public, max-age=31536000, immutable');
  expect(header(await request.get(`${LIVE_WEB_ORIGIN}/sw.js`), 'Cache-Control')).toBe('no-cache');
  expect(await (await request.get(`${LIVE_WEB_ORIGIN}/robots.txt`)).text()).toContain('Disallow: /');

  const catalog = await request.get(`${LIVE_WEB_ORIGIN}/catalog/index.json`, { headers: { Origin: LIVE_GAMES_ORIGIN } });
  expect(catalog.ok()).toBe(true);
  expect(header(catalog, 'Access-Control-Allow-Origin')).toBe('*');
  expect(header(catalog, 'Cache-Control')).toBe('public, max-age=300, stale-while-revalidate=86400');
  expect(header(catalog, 'Vary') ?? '').not.toMatch(/origin/i);
  expect(((await catalog.json()) as { games: unknown[] }).games.length).toBeGreaterThan(0);

  const player = await request.get(`${LIVE_GAMES_ORIGIN}/play/`);
  expect(player.ok()).toBe(true);
  const gamesCsp = header(player, 'Content-Security-Policy') ?? '';
  expect(gamesCsp).toContain(`frame-ancestors ${LIVE_WEB_ORIGIN}`);
  expect(gamesCsp).toContain(`connect-src 'self' ${LIVE_WEB_ORIGIN}`);
  expect(gamesCsp).toContain("script-src 'self';");
  expect(header(player, 'X-Robots-Tag')).toBe('noindex');
  expect(header(player, 'Access-Control-Allow-Origin'), 'no CORS on the player page').toBeUndefined();
  expect(await (await request.get(`${LIVE_GAMES_ORIGIN}/robots.txt`)).text()).toContain('Disallow: /');
  const fixture = await request.get(`${LIVE_GAMES_ORIGIN}/dev/tap-timing.json`);
  expect(header(fixture, 'Content-Type') ?? '', 'the dev fixtures are not deployed').not.toContain('json');
});

test('a first visit on a phone: welcome, guest, feed, a swipe, a game plays in its sandboxed frame, the PWA, the anonymous session', async ({ page, context }) => {
  const errors: string[] = [];
  page.on('console', (message) => void (message.type() === 'error' && errors.push(message.text())));
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  const supabase: Array<{ path: string; status: number }> = [];
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (url.hostname.endsWith('.supabase.co')) supabase.push({ path: url.pathname, status: response.status() });
  });
  // Every document (the page and each game frame, sandboxed ones included) records its CSP violations;
  // the page also records every state its game hosts reach (a game may play and end in seconds).
  await page.addInitScript(() => {
    window.__liveCsp = [];
    document.addEventListener('securitypolicyviolation', (event) => window.__liveCsp?.push(`${event.violatedDirective} ${event.blockedURI}`));
    if (window.top !== window) return;
    window.__liveStates = [];
    new MutationObserver((records) => {
      for (const record of records) {
        const el = record.target as HTMLElement;
        if (el.dataset.testid === 'game-host' && el.dataset.state && el.closest('[data-active="true"]')) window.__liveStates?.push(el.dataset.state);
      }
    }).observe(document, { subtree: true, attributes: true, attributeFilter: ['data-state'] });
  });

  await test.step('the welcome loads', async () => {
    const response = await page.goto('/?variant=swipe');
    expect(response?.ok()).toBe(true);
    await expect(page.getByTestId('welcome').getByRole('heading', { level: 2 })).toHaveText('Swipe. Play. No more choosing.');
  });

  await test.step('Play as guest reaches the feed (through the mood screen)', async () => {
    await page.getByRole('button', { name: 'Play as guest' }).click();
    await expect(page.getByTestId('taste')).toBeVisible();
    await page.getByTestId('taste').getByRole('button', { name: 'Skip' }).click();
    await expect(page.getByTestId('feed')).toHaveAttribute('data-active-index', '0');
    await expect(page.locator('[data-active="true"][data-testid="game-card"]')).toBeVisible();
  });

  await test.step('a vertical swipe moves to the next card', async () => {
    await swipeUp(page);
    await expect(page.getByTestId('feed')).toHaveAttribute('data-active-index', '1');
  });

  await test.step('a game reaches playing in its cross-origin sandboxed frame', async () => {
    const card = page.locator('[data-active="true"][data-testid="game-card"]');
    const host = card.getByTestId('game-host');
    await expect(host).toHaveAttribute('data-state', /ready|playing/);
    await page.evaluate(() => void (window.__liveStates = []));
    await tap(page, await centreOf(card.locator('.card__play')));
    await expect.poll(() => page.evaluate(() => window.__liveStates ?? []), { timeout: 20_000 }).toContain('playing');
    const iframe = host.locator('iframe');
    const src = (await iframe.getAttribute('src')) ?? '';
    expect(new URL(src).origin).toBe(LIVE_GAMES_ORIGIN);
    const sandbox = (await iframe.getAttribute('sandbox')) ?? '';
    expect(sandbox.split(' ')).toContain('allow-scripts');
    const source = (await host.getAttribute('data-source')) ?? 'engine';
    expect(sandbox.includes('allow-same-origin')).toBe(source === 'engine');
    const frame = await (await iframe.elementHandle())?.contentFrame();
    expect(frame, 'the game frame is attached').toBeTruthy();
    expect(new URL(frame?.url() ?? '').origin).toBe(LIVE_GAMES_ORIGIN);
    expect(LIVE_GAMES_ORIGIN).not.toBe(new URL(page.url()).origin);
    test.info().annotations.push({ type: 'played', description: `${source}: ${(await card.locator('h2').first().textContent()) ?? ''}` });
  });

  await test.step('the service worker takes over and the manifest is installable', async () => {
    const worker = await page.evaluate(async () => {
      const registration = await Promise.race([navigator.serviceWorker.ready, new Promise<null>((resolve) => setTimeout(() => resolve(null), 30_000))]);
      return registration ? { scope: registration.scope, state: registration.active?.state ?? null } : null;
    });
    expect(worker).toEqual({ scope: `${LIVE_WEB_ORIGIN}/`, state: 'activated' });
    const cdp = await context.newCDPSession(page);
    const manifest = await cdp.send('Page.getAppManifest');
    expect(manifest.url).toBe(`${LIVE_WEB_ORIGIN}/manifest.webmanifest`);
    expect(manifest.errors).toEqual([]);
    const installable = await cdp.send('Page.getInstallabilityErrors');
    expect(installable.installabilityErrors).toEqual([]);
    await cdp.detach();
  });

  await test.step('the anonymous Supabase session starts and the ranked feed answers', async () => {
    // Only booleans leave the page: the session's token is never read into the test.
    const session = () =>
      page.evaluate(() => {
        const raw = window.localStorage.getItem('sap:auth');
        if (!raw) return null;
        const stored = JSON.parse(raw) as { user?: { is_anonymous?: boolean }; access_token?: unknown };
        return { anonymous: stored.user?.is_anonymous === true, token: typeof stored.access_token === 'string', cloud: Boolean(window.localStorage.getItem('sap:cloud')) };
      });
    await expect.poll(session, { timeout: 20_000 }).toEqual({ anonymous: true, token: true, cloud: true });
    expect(supabase.filter((r) => r.path === '/auth/v1/signup').map((r) => r.status)).toEqual([200]);
    expect(supabase.some((r) => r.path === '/rest/v1/rpc/feed_next' && r.status === 200), 'feed_next answered').toBe(true);
    expect(supabase.filter((r) => r.status >= 400), 'no failed Supabase request').toEqual([]);
  });

  await test.step('no CSP violation and no console error in the page or any frame', async () => {
    for (const frame of page.frames()) {
      const violations = await frame.evaluate(() => window.__liveCsp ?? []).catch(() => [] as string[]);
      expect(violations, `CSP violations in ${frame.url()}`).toEqual([]);
    }
    expect(errors.filter((e) => /content security policy/i.test(e)), 'CSP errors in the console').toEqual([]);
    expect(errors, 'console errors').toEqual([]);
  });

  await test.step('offline, the installed shell still opens', async () => {
    await context.setOffline(true);
    await page.reload();
    await expect(page.getByTestId('shell')).toBeVisible();
    await expect(page.getByTestId('feed')).toBeVisible();
    await context.setOffline(false);
  });
});

// Step 24: the live app reaches Google's own sign-in page through the guest's link request (the Google
// provider and manual linking are on in the project, the CSP lets the auth call through), with the
// project's callback. It stops on Google's page: no Google account is ever used here (the round trip
// is the owner's manual test, docs/safety.md "Accounts and age"). It leaves one anonymous user marked
// adult and a pending sign-in in this throwaway browser.
test('Sign in: the age question, then Continue with Google leaves for Google’s sign-in page with the project’s callback', async ({ page }) => {
  const violations: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error' && /Content Security Policy/i.test(message.text())) violations.push(message.text());
  });
  await page.addInitScript(() => {
    window.localStorage.setItem('sap:welcomed', '1');
    window.localStorage.setItem('sap:taste', JSON.stringify({ moods: [], skipped: true }));
  });
  await page.goto(`${LIVE_WEB_ORIGIN}/?profile=1`);
  await page.getByTestId('profile').getByRole('button', { name: 'Sign in' }).click();
  const sheet = page.getByRole('dialog', { name: 'Keep your games' });
  await expect(sheet).toBeVisible();
  // The anonymous session first (the link request needs it): the app makes it right after the first paint.
  await expect.poll(() => page.evaluate(() => Boolean(window.localStorage.getItem('sap:cloud'))), { timeout: 15_000 }).toBe(true);
  await sheet.getByRole('group', { name: 'How old are you?' }).getByRole('button', { name: '16 or over' }).click();
  const authorize = page.waitForRequest((request) => request.url().startsWith('https://accounts.google.com/'), { timeout: 20_000 });
  await sheet.getByTestId('sign-in-google').click();
  const first = new URL((await authorize).url());
  expect(first.searchParams.get('redirect_uri') ?? '', 'Google returns to the project’s callback').toMatch(/^https:\/\/[a-z0-9]+\.supabase\.co\/auth\/v1\/callback$/);
  expect(violations, 'no CSP violation on the way').toEqual([]);
});
