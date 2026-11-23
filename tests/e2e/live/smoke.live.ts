import { expect, test, type APIResponse, type Locator, type Page } from '@playwright/test';
import { swipe, tap } from '../helpers/gestures';
import { LIVE_GAMES_ORIGIN, LIVE_MEDIA_BASE, LIVE_WEB_ORIGIN } from '../live.config';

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
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
/** Step 28: the media bucket's origin (its base has no path today, a custom domain may add one). */
const MEDIA_ORIGIN = LIVE_MEDIA_BASE ? new URL(LIVE_MEDIA_BASE).origin : 'https://media.missing';
const IMMUTABLE = 'public, max-age=31536000, immutable';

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
  // Step 28: the media bucket's origin, and no broader source, beside Supabase and the feed itself.
  expect(LIVE_MEDIA_BASE, 'VITE_MEDIA_BASE in apps/web/.env.local (what npm run deploy built in)').toMatch(/^https:\/\//);
  expect(feedCsp).toMatch(new RegExp(`connect-src 'self' https://[a-z0-9]+\\.supabase\\.co ${escapeRegExp(MEDIA_ORIGIN)}(;|$)`));
  expect(feedCsp).toContain(`img-src 'self' data: ${MEDIA_ORIGIN};`);
  expect(feedCsp).toContain(`media-src 'self' ${MEDIA_ORIGIN};`);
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
  // Step 28: the media manifest is catalog data (the player reads it cross-origin).
  const manifest = await request.get(`${LIVE_WEB_ORIGIN}/catalog/media.json`, { headers: { Origin: LIVE_GAMES_ORIGIN } });
  expect(manifest.ok()).toBe(true);
  expect(header(manifest, 'Access-Control-Allow-Origin')).toBe('*');
  expect(Object.keys(((await manifest.json()) as { objects: Record<string, string> }).objects).length).toBeGreaterThan(100);

  const player = await request.get(`${LIVE_GAMES_ORIGIN}/play/`);
  expect(player.ok()).toBe(true);
  const gamesCsp = header(player, 'Content-Security-Policy') ?? '';
  expect(gamesCsp).toContain(`frame-ancestors ${LIVE_WEB_ORIGIN}`);
  expect(gamesCsp).toContain(`connect-src 'self' ${LIVE_WEB_ORIGIN}`);
  expect(gamesCsp).toContain(`img-src 'self' data: ${LIVE_WEB_ORIGIN} ${MEDIA_ORIGIN};`);
  expect(gamesCsp).toContain(`media-src 'self' blob: ${LIVE_WEB_ORIGIN} ${MEDIA_ORIGIN};`);
  expect(gamesCsp).toMatch(new RegExp(`connect-src [^;]*${escapeRegExp(MEDIA_ORIGIN)}`));
  expect(gamesCsp).toContain("script-src 'self';");
  expect(header(player, 'X-Robots-Tag')).toBe('noindex');
  expect(header(player, 'Access-Control-Allow-Origin'), 'no CORS on the player page').toBeUndefined();
  expect(gamesCsp, 'no WebAssembly on the player page').not.toContain('wasm');
  // Step 41 (the owner's decision): the third-party builds, sandboxed, may compile WebAssembly and answer CORS.
  const build = await request.get(`${LIVE_GAMES_ORIGIN}/builds/pop-parade/`, { headers: { Origin: 'null' } });
  expect(build.ok()).toBe(true);
  const buildCsp = header(build, 'Content-Security-Policy') ?? '';
  expect(buildCsp, 'one policy, not joined with the origin’s').not.toContain(',');
  expect(buildCsp).toContain("script-src 'self' 'wasm-unsafe-eval';");
  expect(buildCsp).toContain(`frame-ancestors ${LIVE_WEB_ORIGIN}`);
  expect(buildCsp).toContain("worker-src 'none'");
  expect(header(build, 'Access-Control-Allow-Origin')).toBe('*');
  expect(header(build, 'Cache-Control')).toBe('no-cache');
  expect(await (await request.get(`${LIVE_GAMES_ORIGIN}/robots.txt`)).text()).toContain('Disallow: /');
  const fixture = await request.get(`${LIVE_GAMES_ORIGIN}/dev/tap-timing.json`);
  expect(header(fixture, 'Content-Type') ?? '', 'the dev fixtures are not deployed').not.toContain('json');
});

test('a first visit on a phone: welcome, guest, feed, clips from R2, a swipe, a game plays in its sandboxed frame with its sprites from R2, the PWA, the anonymous session', async ({ page, context, request }) => {
  const errors: string[] = [];
  page.on('console', (message) => void (message.type() === 'error' && errors.push(message.text())));
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  const supabase: Array<{ path: string; status: number }> = [];
  // Step 28: every answer from the media bucket, in the page or any frame (game frames included).
  const media: Array<{ url: string; status: number; type: string }> = [];
  page.on('response', (response) => {
    const url = new URL(response.url());
    if (url.hostname.endsWith('.supabase.co')) supabase.push({ path: url.pathname, status: response.status() });
    if (response.url().startsWith(`${LIVE_MEDIA_BASE}/`)) media.push({ url: response.url(), status: response.status(), type: response.headers()['content-type'] ?? '' });
  });
  let firstClip = '';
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

  await test.step('Play as guest reaches a game card directly (v1.1 step 5: the mood question waits as the feed’s 4th card)', async () => {
    await page.getByRole('button', { name: 'Play as guest' }).click();
    await expect(page.getByTestId('feed')).toHaveAttribute('data-active-index', '0');
    await expect(page.locator('[data-active="true"][data-testid="game-card"]')).toBeVisible();
    await expect(page.getByTestId('taste'), 'no mood screen').toHaveCount(0);
    await expect(page.locator('li[data-mood="true"]')).toHaveAttribute('data-index', '3');
  });

  await test.step('the first card’s clip and poster come from the R2 bucket (200, their type, CORS for the web origin, immutable)', async () => {
    const card = page.locator('[data-active="true"][data-testid="game-card"]');
    const poster = (await card.locator('img.card__poster').getAttribute('src')) ?? '';
    const video = card.locator('video.card__clip');
    const clip = (await video.locator('source').first().getAttribute('src')) ?? '';
    expect(poster).toMatch(new RegExp(`^${escapeRegExp(LIVE_MEDIA_BASE)}/posters/[a-z0-9-]+\\.[0-9a-f]{8}\\.svg$`));
    expect(clip, 'the MP4 first').toMatch(new RegExp(`^${escapeRegExp(LIVE_MEDIA_BASE)}/clips/[a-z0-9-]+\\.[0-9a-f]{8}\\.mp4$`));
    expect(await video.getAttribute('crossorigin'), 'asked for with CORS (the service worker keeps a readable copy)').toBe('anonymous');
    expect(await card.locator('img.card__poster').getAttribute('crossorigin')).toBe('anonymous');
    for (const [url, type] of [
      [clip, 'video/mp4'],
      [poster, 'image/svg+xml'],
    ] as const) {
      const response = await request.get(url, { headers: { Origin: LIVE_WEB_ORIGIN } });
      expect(response.status(), url).toBe(200);
      expect(header(response, 'Content-Type')).toBe(type);
      expect(header(response, 'Access-Control-Allow-Origin')).toBe(LIVE_WEB_ORIGIN);
      expect(header(response, 'Cache-Control')).toBe(IMMUTABLE);
    }
    // The phone itself loaded them from there: the video plays the R2 MP4, the poster decoded.
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.currentSrc), { timeout: 20_000 }).toBe(clip);
    await expect.poll(() => card.locator('img.card__poster').evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    await expect.poll(() => media.filter((r) => r.url === clip && (r.status === 200 || r.status === 206)).length, { timeout: 20_000 }).toBeGreaterThan(0);
    expect(media.filter((r) => r.status >= 400), 'no failed request to the bucket').toEqual([]);
    test.info().annotations.push({ type: 'r2-clip', description: new URL(clip).pathname });
    firstClip = clip;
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

  await test.step('an engine game frame (sandboxed, on the game origin) loads its library sprites from the R2 bucket', async () => {
    // The playing card's frame, or the warm next card's when the played one is a third-party build: one of them is an engine game.
    const players = page.frames().filter((f) => f.url().startsWith(`${LIVE_GAMES_ORIGIN}/play/`));
    expect(players.length, 'an engine player frame is attached').toBeGreaterThan(0);
    const frame = players[0]!;
    const sandbox = (await (await frame.frameElement()).getAttribute('sandbox')) ?? '';
    expect(sandbox.split(' ').sort()).toEqual(['allow-same-origin', 'allow-scripts']);
    const libraryPrefix = `${LIVE_MEDIA_BASE}/library/`;
    const spritesIn = () => frame.evaluate((prefix) => performance.getEntriesByType('resource').map((e) => e.name).filter((name) => name.startsWith(prefix) && name.endsWith('.svg')), libraryPrefix);
    await expect.poll(async () => (await spritesIn()).length, { timeout: 15_000 }).toBeGreaterThan(0);
    const sprites = await spritesIn();
    for (const sprite of sprites) expect(sprite).toMatch(new RegExp(`^${escapeRegExp(libraryPrefix)}[a-z-]+/[a-z-]+/[a-z-]+\\.[0-9a-f]{8}\\.svg$`));
    await expect.poll(() => media.filter((r) => sprites.includes(r.url)).length, { message: 'the frame’s sprite requests were answered' }).toBeGreaterThan(0);
    for (const r of media.filter((m) => sprites.includes(m.url))) expect({ status: r.status, type: r.type }, r.url).toEqual({ status: 200, type: 'image/svg+xml' });
    test.info().annotations.push({ type: 'r2-sprites', description: `${sprites.length} in ${new URL(frame.url()).searchParams.get('game') ?? frame.url()}` });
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

  await test.step('the service worker keeps R2 media: CacheFirst in sap-media, a range request fetched whole, later ranges cut from the cache', async () => {
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)), { timeout: 15_000 }).toBe(true);
    const kept = await page.evaluate(async (url) => {
      const first = await fetch(url, { headers: { Range: 'bytes=0-' } });
      await first.arrayBuffer();
      // The worker stores its copy after it answered (its put waits on the whole body, which the card's own
      // video may be fetching at the same time): give the put up to 5 s instead of racing it.
      const media = await caches.open('sap-media');
      let cached = await media.match(url);
      for (const start = Date.now(); !cached && Date.now() - start < 5000; cached = await media.match(url)) await new Promise((done) => setTimeout(done, 200));
      const ranged = await fetch(url, { headers: { Range: 'bytes=0-99' } });
      return { first: first.status === 200 || first.status === 206, cached: cached?.status ?? null, type: cached?.headers.get('content-type') ?? null, ranged: ranged.status, bytes: (await ranged.arrayBuffer()).byteLength };
    }, firstClip);
    expect(kept).toEqual({ first: true, cached: 200, type: 'video/mp4', ranged: 206, bytes: 100 });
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

// v1.1 step 5 (`socmood`): the mood card on the live, ranked feed. A new player swipes to the 4th card,
// picks Aim and deals: the cards before it stay, and the ranked feed asks `feed_next` again from the
// card's place (a cursor of the three cards dealt before it) with the picks, so the server deals the
// rest (its opening's last two slots steered by the picks). It leaves one anonymous user in dev.
test('the mood card: Deal me these asks the ranked feed for the cards after it, from its place, with the picks', async ({ page }) => {
  const calls: Array<{ cursor: string | null; taste: number | null; status?: number }> = [];
  page.on('request', (request) => {
    if (!request.url().includes('/rest/v1/rpc/feed_next')) return;
    const body = JSON.parse(request.postData() ?? '{}') as { after_cursor?: string | null; taste?: number | null };
    calls.push({ cursor: body.after_cursor ?? null, taste: body.taste ?? null });
  });
  page.on('response', (response) => {
    if (!response.url().includes('/rest/v1/rpc/feed_next')) return;
    const open = calls.find((call) => call.status === undefined);
    if (open) open.status = response.status();
  });
  await page.addInitScript(() => {
    if (window.top !== window) return;
    window.localStorage.setItem('sap:welcomed', '1');
    window.localStorage.setItem('sap:offline-told', '1');
  });
  await page.goto(`${LIVE_WEB_ORIGIN}/?variant=swipe`);
  const feed = page.getByTestId('feed');
  await expect(feed).toHaveAttribute('data-active-index', '0', { timeout: 20_000 });
  await expect.poll(() => calls.filter((c) => c.status === 200).length, { timeout: 20_000 }).toBeGreaterThan(0);
  const dealt = () => page.locator('li[data-game]').evaluateAll((items) => items.map((li) => li.getAttribute('data-game') ?? ''));
  const before = await dealt();
  for (let i = 1; i <= 3; i += 1) {
    await swipeUp(page);
    await expect(feed).toHaveAttribute('data-active-index', String(i));
  }
  const card = page.getByTestId('mood-card');
  await expect(card).toBeInViewport();
  await card.getByRole('button', { name: 'Aim', exact: true }).click();
  await card.getByRole('button', { name: 'Deal me these' }).click();
  await expect(page.locator('li[data-mood="true"]')).toHaveCount(0);
  // aim: 4 in the mood mask, x 4, + 0 (no length said) = 16.
  await expect.poll(() => calls.find((c) => c.cursor === `v1:${before.slice(0, 3).join(',')}`), { timeout: 20_000 }).toMatchObject({ taste: 16, status: 200 });
  await expect(page.locator('[data-active="true"][data-testid="game-card"]')).toBeVisible({ timeout: 20_000 });
  expect((await dealt()).slice(0, 3), 'the cards before the card stay').toEqual(before.slice(0, 3));
  test.info().annotations.push({ type: 'after-the-card', description: (await dealt()).slice(3, 5).join(', ') });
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
    // v1.1 step 1: the one-time offline note would sit over the profile's Sign in for a few seconds.
    window.localStorage.setItem('sap:offline-told', '1');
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

test('the editor (step 35): the template pick and a draft play in sandboxed engine frames over the inline route, their library sprites from R2, no CSP violation; nothing is published', async ({ page }) => {
  const media: Array<{ url: string; status: number }> = [];
  page.on('response', (response) => {
    if (response.url().startsWith(`${LIVE_MEDIA_BASE}/`)) media.push({ url: response.url(), status: response.status() });
  });
  await page.addInitScript(() => {
    window.__liveCsp = [];
    document.addEventListener('securitypolicyviolation', (event) => window.__liveCsp?.push(`${event.violatedDirective} ${event.blockedURI}`));
    if (window.top !== window) return;
    window.localStorage.setItem('sap:welcomed', '1');
    window.localStorage.setItem('sap:taste', JSON.stringify({ moods: [], skipped: true }));
  });
  await page.goto(`${LIVE_WEB_ORIGIN}/?create=1&new=1`);
  const pick = page.getByTestId('template-pick');
  await expect(pick.locator('[data-testid="game-host"][data-inline="true"]')).toHaveCount(5);
  await expect(pick.locator('[data-template="runner"] [data-testid="game-host"]')).toHaveAttribute('data-state', 'playing', { timeout: 20_000 });
  await pick.locator('[data-testid="pick-template"][data-template="runner"]').click();
  const host = page.locator('[data-testid="create-preview"] [data-testid="game-host"]');
  await expect(host).toHaveAttribute('data-state', 'playing', { timeout: 20_000 });
  const frame = page.frames().find((f) => f.url() === `${LIVE_GAMES_ORIGIN}/play/?game=inline`);
  if (!frame) throw new Error('no inline player frame');
  expect(((await (await frame.frameElement()).getAttribute('sandbox')) ?? '').split(' ').sort()).toEqual(['allow-same-origin', 'allow-scripts']);
  const libraryPrefix = `${LIVE_MEDIA_BASE}/library/runner/`;
  const spritesIn = () => frame.evaluate((prefix) => performance.getEntriesByType('resource').map((e) => e.name).filter((name) => name.startsWith(prefix) && name.endsWith('.svg')), libraryPrefix);
  await expect.poll(async () => (await spritesIn()).length, { timeout: 15_000 }).toBeGreaterThan(1);
  await expect.poll(() => media.filter((r) => r.url.startsWith(libraryPrefix) && r.status === 200).length).toBeGreaterThan(1);
  // A change reaches the same frame (the live preview) and nothing goes wrong on the way.
  await page.locator('[data-asset-slot="runner"][data-look="ice"]').click();
  await expect.poll(async () => (await spritesIn()).some((s) => s.includes('/library/runner/runner/ice.')), { timeout: 15_000 }).toBe(true);
  const violations = [...(await page.evaluate(() => window.__liveCsp ?? [])), ...(await frame.evaluate(() => window.__liveCsp ?? []))];
  expect(violations, 'no CSP violation in the page or the frame').toEqual([]);
  test.info().annotations.push({ type: 'inline-sprites', description: `${(await spritesIn()).length} runner sprites from R2 in the editor's preview` });
});
