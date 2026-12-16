import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { GAMES_ORIGIN } from './playwright.config';
import { tapToPlay } from './helpers/card';
import { frameOf } from './helpers/games';
import { livePreviews } from './helpers/clips';
import { skipWelcome } from './helpers/welcome';

// Remix, rethought (the owner, 2026-12-16): put yourself in a game. Every game made in the studio has a fifth, red button
// on the rail (Remix), a red "Remix this game" on its end card and a row on Create; a remix credits only the original's
// creator ("Remix of <title> by @<them>"), says whose voice it has, and an original shows "N remixes", which opens the
// face wall. Hermetic: no Supabase. The studio games come from the dev-only stand-in `window.__sapStudioRows` (rows as
// the players' read of public.games answers them) and the face wall and its counts from `window.__sapRemixesRpc`; the two
// Studio builds (`/u/<id>/`) are a house build served in their place. `REMIX_SHOTS=<folder>` keeps a phone screenshot
// of each screen for the owner.

const SHOTS = process.env.REMIX_SHOTS ?? '';
const BUILDS = path.resolve(__dirname, '../../apps/games/public/builds');
const ASSETS = path.resolve(__dirname, '../../apps/games/public/assets');
const PHOTO = readFileSync(path.join(__dirname, 'fixtures', 'photo.png'));
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary' };
const ORIGINAL = 'u-e2e00000b001';
const REMIX = 'u-e2e00000b002';
const ROW = { source: 'submitted', template: 'html5', category: 'runner', moods: ['silly'], length: 'short', handle_mode: false, status: 'published' };
const ROWS = [
  { ...ROW, id: REMIX, title: 'Lantern Leap with @amara', creator: 'amara', creator_handle: 'amara', build_url: `/u/${REMIX}/`, created_at: '2026-12-16T09:00:00Z', remix_of: ORIGINAL, remix_root: ORIGINAL, remix: { line: 'Beat my score if you can!', look: 'sunset', face: 'assets/a_face.png', faceKind: 'photo', sounds: { start: 'assets/a_start.wav' } }, remix_in_feed: true },
  { ...ROW, id: ORIGINAL, title: 'Lantern Leap', creator: 'kofi', creator_handle: 'kofi', build_url: `/u/${ORIGINAL}/`, created_at: '2026-12-15T09:00:00Z' },
  { ...ROW, id: 'followme', title: 'Follow Me', creator: 'Swipe And Play', creator_handle: 'swipeandplay', build_url: '/builds/followme/', created_at: '2026-12-01T09:00:00Z' },
];
const WALL = {
  game: ORIGINAL,
  total: 2,
  remixes: [
    { id: REMIX, title: 'Lantern Leap with @amara', creator: 'amara', handle: 'amara', build_url: `/u/${REMIX}/`, remix: { face: 'assets/a_face.png', faceKind: 'photo' }, created_at: '2026-12-16T09:00:00Z' },
    { id: 'u-e2e00000b003', title: 'Lantern Leap with @tunde', creator: 'tunde', handle: 'tunde', build_url: '/u/u-e2e00000b003/', remix: { line: 'Ha!' }, created_at: '2026-12-16T08:00:00Z' },
  ],
};

async function seed(page: Page, signedIn: boolean) {
  await skipWelcome(page);
  await livePreviews(page);
  await page.addInitScript(
    ({ rows, wall, signedIn }) => {
      if (window.top !== window) return;
      const at = '2026-12-10T08:00:00.000Z';
      if (signedIn) {
        localStorage.setItem('sap:guest', JSON.stringify({ id: 'e2e-guest-remix', createdAt: at }));
        localStorage.setItem('sap:account', JSON.stringify({ id: 'e2e-remix-account', createdAt: at, upgradedAt: at, formerGuestId: 'e2e-guest-remix', name: 'Awa', band: 'adult', handle: 'awa', avatar: 'star-pink' }));
      }
      const w = window as unknown as Record<string, unknown>;
      const calls: unknown[] = [];
      w.__sapCalls = calls;
      w.__sapStudioRows = rows;
      w.__sapRemixesRpc = async (fn: string, args: Record<string, unknown>) => {
        calls.push([fn, args]);
        if (fn === 'remix_counts') return (args.p_games as string[]).map((game) => ({ game, remixes: game === wall.game ? wall.total : 0 }));
        return args.p_game === wall.game ? wall : { game: args.p_game, total: 0, remixes: [] };
      };
    },
    { rows: ROWS, wall: WALL, signedIn },
  );
  // The Studio builds: a house build in their place; their faces, the e2e's photo; any other file of theirs, none.
  // As the game origin answers a Studio build: any origin may read it (the frame is sandboxed, an opaque origin).
  const cors = { 'Access-Control-Allow-Origin': '*' };
  await page.route(`${GAMES_ORIGIN}/u/**`, (route) => {
    const rest = new URL(route.request().url()).pathname.replace(/^\/u\/[^/]+\//, '') || 'index.html';
    if (/^assets\/a_face\.png$/.test(rest)) return route.fulfill({ body: PHOTO, contentType: 'image/png', headers: cors });
    const file = path.join(BUILDS, 'followme', rest);
    const type = TYPES[path.extname(file)] ?? 'application/octet-stream';
    if (!rest.includes('..') && existsSync(file)) return route.fulfill({ body: readFileSync(file), contentType: type, headers: { ...cors, 'Content-Type': type } });
    return route.fulfill({ status: 404, body: '', headers: cors });
  });
  // The engine's runtime those builds load from the origin's /assets/: answered here too (a page this route answered is not
  // on the loopback address space as Chrome counts it, so its own requests to the dev server would be refused).
  await page.route(`${GAMES_ORIGIN}/assets/**`, (route) => {
    const file = path.join(ASSETS, path.basename(new URL(route.request().url()).pathname));
    if (!existsSync(file)) return route.continue();
    const type = TYPES[path.extname(file)] ?? 'application/octet-stream';
    return route.fulfill({ body: readFileSync(file), contentType: type, headers: { ...cors, 'Content-Type': type } });
  });
}

const activeCard = (page: Page) => page.locator('[data-testid="game-card"][data-active="true"]');
const activeItem = (page: Page) => page.locator('li[data-active="true"]');
const railButton = (card: Locator, action: string) => card.locator(`.card__rail [data-action="${action}"]`);
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
};

test('a house game built in the studio: the red fifth button; a guest is asked to sign in, an account goes to the remix screen', async ({ page }) => {
  await seed(page, false);
  await page.goto('/?g=followme');
  const card = activeCard(page);
  await expect(activeItem(page)).toHaveAttribute('data-game', 'followme', { timeout: 15_000 });
  await expect(card.locator('.card__rail [data-action]')).toHaveCount(5);
  expect(await card.locator('.card__rail [data-action]').evaluateAll((all) => all.map((b) => b.getAttribute('data-action')))).toEqual(['like', 'share', 'save', 'remix', 'more']);
  const remix = railButton(card, 'remix');
  await expect(remix).toHaveText('Remix');
  await expect(remix).toHaveAttribute('aria-label', 'Remix this game');
  await shot(page, '1-rail');
  await remix.click();
  await expect(page.getByTestId('sign-in-sheet')).toBeVisible();

  await page.evaluate(() => {
    const at = '2026-12-10T08:00:00.000Z';
    localStorage.setItem('sap:account', JSON.stringify({ id: 'e2e-remix-account', createdAt: at, upgradedAt: at, formerGuestId: 'e2e-guest-remix', name: 'Awa', band: 'adult', handle: 'awa', avatar: 'star-pink' }));
  });
  await page.goto('/?g=followme');
  await expect(railButton(activeCard(page), 'remix')).toBeVisible({ timeout: 15_000 });
  await railButton(activeCard(page), 'remix').click();
  await page.waitForURL(/\/studio\/#\/remix\/followme$/);
});

test('a game that was not built in the studio has no Remix', async ({ page }) => {
  await seed(page, true);
  await page.goto('/?g=meldrop');
  const card = activeCard(page);
  await expect(activeItem(page)).toHaveAttribute('data-game', 'meldrop', { timeout: 15_000 });
  await expect(card.locator('.card__rail [data-action]')).toHaveCount(4);
  await expect(railButton(card, 'remix')).toHaveCount(0);
});

test('the end card: a red Remix this game beside Play again, naming who stays credited', async ({ page }) => {
  test.setTimeout(60_000);
  await seed(page, true);
  await page.goto('/?g=followme');
  const card = activeCard(page);
  await expect(card.locator('[data-testid="game-host"]')).toHaveAttribute('data-state', 'playing', { timeout: 15_000 });
  await tapToPlay(page, card);
  await expect(card).toHaveAttribute('data-phase', 'playing');
  await page.waitForTimeout(3_000);
  await frameOf(page, 'followme')?.evaluate(() => (window as unknown as { SAP: { over(score: number): void } }).SAP.over(120));
  const pill = card.getByTestId('end-remix');
  await expect(pill).toBeVisible({ timeout: 15_000 });
  await expect(pill).toHaveText('Remix this game');
  await expect(card.getByTestId('end-remix-line')).toHaveText('Put your face and your voice in it.');
  await page.waitForTimeout(600);
  await shot(page, '2-end-card');
  await pill.click();
  await page.waitForURL(/\/studio\/#\/remix\/followme$/);
});

test('a remix credits the original and says whose voice it has; the original shows its remixes and opens the face wall', async ({ page }) => {
  await seed(page, true);
  await page.goto(`/?g=${REMIX}`);
  const card = activeCard(page);
  await expect(activeItem(page)).toHaveAttribute('data-game', REMIX, { timeout: 15_000 });
  const credit = card.getByTestId('remix-credit');
  await expect(credit).toHaveText('Remix of Lantern Leap by @kofi');
  await expect(credit).toHaveAttribute('href', `/?g=${ORIGINAL}`);
  await expect(card.getByTestId('remix-voice')).toHaveText('Voice: @amara');
  await expect(card.getByTestId('remix-count')).toHaveCount(0);
  await expect(card.locator('[data-testid="game-host"] iframe')).toHaveAttribute('style', /sepia|saturate|hue-rotate|brightness/);
  await page.waitForTimeout(800);
  await shot(page, '3-remix-card');

  await page.goto(`/?g=${ORIGINAL}`);
  const original = activeCard(page);
  await expect(activeItem(page)).toHaveAttribute('data-game', ORIGINAL, { timeout: 15_000 });
  await expect(original.getByTestId('remix-credit')).toHaveCount(0);
  const count = original.getByTestId('remix-count');
  await expect(count).toHaveText('2 remixes');
  await count.click();
  const wall = page.getByTestId('remix-wall');
  await expect(wall).toBeVisible();
  await expect(wall.getByRole('heading', { level: 2 })).toHaveText('2 people put themselves in Lantern Leap');
  await expect(wall.getByTestId('remix-wall-face')).toHaveCount(2);
  await expect(wall.getByTestId('remix-wall-face').first().locator('img')).toHaveAttribute('src', `${GAMES_ORIGIN}/u/${REMIX}/assets/a_face.png`);
  await page.waitForTimeout(500);
  await shot(page, '4-face-wall');
  await wall.getByRole('button', { name: 'Newest' }).click();
  expect(await page.evaluate(() => (window as unknown as { __sapCalls: unknown[] }).__sapCalls)).toContainEqual(['game_remixes', { p_game: ORIGINAL, p_order: 'new', p_limit: 30, p_offset: 0 }]);
  await wall.getByTestId('remix-wall-remix').click();
  await page.waitForURL(new RegExp(`/studio/#/remix/${ORIGINAL}$`));
});

test('Create: Remix a game you liked', async ({ page }) => {
  await seed(page, true);
  await page.goto('/?g=followme');
  const card = activeCard(page);
  await expect(activeItem(page)).toHaveAttribute('data-game', 'followme', { timeout: 15_000 });
  await railButton(card, 'like').click();
  await expect(railButton(card, 'like')).toHaveAttribute('aria-pressed', 'true');
  await page.goto('/?create=1');
  const row = page.getByTestId('create-remix');
  await expect(row).toBeVisible({ timeout: 15_000 });
  await expect(row.getByTestId('create-remix-game')).toHaveAttribute('href', '/studio/#/remix/followme');
  await row.scrollIntoViewIfNeeded();
  await page.waitForTimeout(500);
  await shot(page, '5-create');
});
