import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { tab } from './helpers/chrome';
import { tap } from './helpers/gestures';
import { handOrder } from './helpers/order';
import { skipWelcome } from './helpers/welcome';

// Stories everywhere (the owner, 2026-12-16: "the same thing as Instagram where clicking a profile will lead you to the
// profile story no matter where it is (comment or the profile page)"), on a phone. A face of a person with a live story
// wears the ring; a tap on it opens their stories: in the comments (the viewer over the thread, Escape back to the
// thread), on a creator's page and on one's own profile (the big face's ring is now the story's), and on a card's creator
// line (the face opens the story, the name still opens the page). A face of a person without a story is as before.
// Hermetic: the stories come from the dev-only stand-in `window.__sapTeasers` (its `storiesOf` answers as `stories_of`
// does), the comments from `window.__sapComments`, the creator's page from `window.__sapSocial`. `RING_SHOTS=<folder>`
// keeps phone screenshots for the owner.

const READY_BUDGET_MS = 10_000;
const SHOTS = process.env.RING_SHOTS ?? '';
const PHONE = { width: 360, height: 780 };
const ROOT = path.resolve(__dirname, '../..');
const VIDEO = readFileSync(path.join(ROOT, 'apps/web/public/catalog/assets/meldrop/preview.mp4'));
const POSTER = readFileSync(path.join(__dirname, 'fixtures', 'photo.png'));
const USER_ID = '11111111-2222-4333-8444-555555555555';

test.use({ viewport: PHONE });

declare global {
  interface Window {
    __ringAsks?: string[][];
  }
}

/** The stories' stand-in: mia_plays, kofi, robin_r (the account here) and the house have a live story; nobody else. */
async function seedStories(page: Page) {
  await page.addInitScript((userId) => {
    if (window.top !== window) return;
    window.__ringAsks = [];
    const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
    const story = (n: number, hoursAgo: number, mine = false) => {
      const id = `aaaaaaaa-bbbb-4ccc-8ddd-00000000000${n}`;
      return { id, kind: 'video', source: 'run', game: null, title: null, sticker: null, best: null, caption: null, video: `teasers/${userId}/${id}.0123abcd.mp4`, poster: `teasers/${userId}/${id}.0123abcd.webp`, picture: null, face: false, at: ago(hoursAgo), until: new Date(Date.now() + (24 - hoursAgo) * 3_600_000).toISOString(), mine };
    };
    const people: Record<string, unknown> = {
      mia_plays: { person: { handle: 'mia_plays', avatar: 'star-pink', adult: true }, followed: false, rising: false, suggested: false, teasers: [story(1, 2)] },
      kofi: { person: { handle: 'kofi', avatar: 'leaf-lime', adult: true }, followed: false, rising: false, suggested: false, teasers: [story(2, 3), story(3, 1)] },
      robin_r: { person: { handle: 'robin_r', avatar: 'star-pink', adult: true }, followed: false, rising: false, suggested: false, teasers: [story(4, 1, true)] },
      swipeandplay: { person: { handle: 'swipeandplay', avatar: 'bolt-lime', house: true, adult: true }, followed: false, rising: false, suggested: false, teasers: [story(5, 4)] },
    };
    (window as unknown as { __sapTeasers: unknown }).__sapTeasers = {
      home: async () => ({ mine: [], creators: [] }),
      status: async () => ({ can: true, adult: true, today: 0, limit: 5, opens: 0, opens_limit: 15, games: [], recent: [] }),
      post: async () => ({ ok: false, error: 'unavailable' }),
      remove: async () => true,
      storiesOf: async (handles: string[]) => {
        window.__ringAsks?.push([...handles]);
        return { creators: handles.flatMap((handle) => (people[handle] ? [people[handle]] : [])) };
      },
    };
  }, USER_ID);
  await page.route(
    (url) => url.pathname.startsWith('/teasers/'),
    (route) => (route.request().url().endsWith('.webp') ? route.fulfill({ status: 200, contentType: 'image/png', body: POSTER }) : route.fulfill({ status: 200, contentType: 'video/mp4', body: VIDEO })),
  );
}

/** A signed-in account of 16 and over, robin_r, as a Google sign-in leaves it. */
async function signedIn(page: Page) {
  await page.addInitScript(() => {
    if (window.top !== window) return;
    const at = '2026-11-23T10:00:00.000Z';
    localStorage.setItem('sap:guest', JSON.stringify({ id: 'e2e-guest-rings', createdAt: at }));
    localStorage.setItem('sap:account', JSON.stringify({ id: 'e2e-rings-account', createdAt: at, upgradedAt: at, formerGuestId: 'e2e-guest-rings', name: 'Robin', band: 'adult', handle: 'robin_r', avatar: 'star-pink' }));
  });
}

/** A thread: mia_plays (a story) and lena_k (none). */
async function stubComments(page: Page) {
  await page.addInitScript(() => {
    if (window.top !== window) return;
    const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
    const rows = [
      { id: 1, handle: 'mia_plays', avatar: 'star-pink', body: 'The third level is so good.', at: ago(60), likes: 3 },
      { id: 2, handle: 'lena_k', avatar: 'leaf-lime', body: 'Love the music.', at: ago(5), likes: 0 },
    ];
    (window as unknown as { __sapComments: unknown }).__sapComments = {
      counts: async (ids: string[]) => new Map(ids.map((id) => [id, { open: true, comments: 2, shares: 0 }])),
      list: async () => ({ rows, social: true }),
      post: async () => ({ ok: false }),
      remove: async () => true,
      report: async () => true,
      like: async () => ({ likes: 0, liked: false }),
      pin: async () => true,
    };
  });
}

/** Kofi's page. */
async function stubCreator(page: Page) {
  await page.addInitScript(() => {
    if (window.top !== window) return;
    (window as unknown as { __sapSocial: unknown }).__sapSocial = {
      creatorPage: async (handle: string) => (handle === 'kofi' ? { handle: 'kofi', name: 'Kofi', avatar: 'leaf-lime', house: false, games: [], plays: 6, followers: 2, following: false } : null),
      counts: async () => new Map(),
      scoreRank: async () => null,
      creatorGames: async () => [],
      checkHandle: async () => null,
      setIdentity: async () => ({ ok: true }),
      myIdentity: async () => null,
    };
  });
}

const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
};
const centreOf = async (locator: Locator) => {
  const box = await locator.boundingBox();
  if (!box) throw new Error('no box');
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
};
/** The element on top at a locator's centre belongs to `over` (nothing covers it). */
const onTop = (page: Page, at: { x: number; y: number }, testId: string) =>
  page.evaluate(([x, y, id]) => Boolean(document.elementFromPoint(x as number, y as number)?.closest(`[data-testid="${id}"]`)), [at.x, at.y, testId] as const);

test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
  await handOrder(page);
  await seedStories(page);
});

test('in the comments: a commenter with a story wears the ring, a tap opens it over the thread, Escape goes back to the thread', async ({ page }) => {
  await signedIn(page);
  await stubComments(page);
  await page.goto('/');
  const card = page.locator('[data-active="true"] [data-testid="game-card"]');
  await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
  await tap(page, await centreOf(card.getByTestId('rail-comment')));
  const sheet = page.getByTestId('comment-sheet');
  await expect(sheet.getByTestId('comment')).toHaveCount(2);
  const mia = sheet.getByTestId('comment').filter({ hasText: '@mia_plays' });
  const lena = sheet.getByTestId('comment').filter({ hasText: '@lena_k' });
  const ring = mia.getByTestId('story-ring');
  await expect(ring).toBeVisible();
  await expect(ring).toHaveAttribute('aria-label', 'View @mia_plays’s story');
  await expect(ring).not.toHaveAttribute('data-seen', 'true');
  await expect(lena.getByTestId('story-ring'), 'no story, no ring').toHaveCount(0);
  // One read for the screen's faces, not one per face.
  const asks = await page.evaluate(() => window.__ringAsks ?? []);
  expect(asks.flat()).toEqual(expect.arrayContaining(['mia_plays', 'lena_k']));
  await page.waitForTimeout(400);
  await shot(page, '1-comments-ring');
  await tap(page, await centreOf(ring));
  const viewer = page.getByTestId('teaser-viewer');
  await expect(viewer).toBeVisible();
  await expect(viewer).toContainText('mia_plays');
  expect(await onTop(page, { x: PHONE.width / 2, y: PHONE.height / 2 }, 'teaser-viewer'), 'the story is over the comments').toBe(true);
  await page.waitForTimeout(400);
  await shot(page, '2-comments-story-open');
  await page.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);
  await expect(sheet.getByTestId('comment'), 'Escape closed the story only').toHaveCount(2);
  // Seen here: the ring goes grey.
  await expect(ring).toHaveAttribute('data-seen', 'true');
  await shot(page, '3-comments-ring-seen');
  await page.keyboard.press('Escape');
  await expect(sheet.getByTestId('comment')).toHaveCount(0);
});

test('a creator’s page: the big face’s ring is the story’s, a tap opens it; one’s own profile too', async ({ page }) => {
  await signedIn(page);
  await stubCreator(page);
  await page.goto('/?creator=kofi');
  const creatorPage = page.getByTestId('creator-page');
  await expect(creatorPage).toBeVisible();
  const face = creatorPage.getByTestId('story-ring');
  await expect(face).toHaveAttribute('aria-label', 'View @kofi’s story');
  await expect(face).toHaveAttribute('data-story', 'new');
  await page.waitForTimeout(300);
  await shot(page, '4-creator-page-ring');
  await tap(page, await centreOf(face));
  const viewer = page.getByTestId('teaser-viewer');
  await expect(viewer).toBeVisible();
  await expect(viewer).toContainText('kofi');
  await page.waitForTimeout(400);
  await shot(page, '5-creator-page-story-open');
  await page.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);
  // The keyboard: Enter on the face opens it, Escape gives the focus back to the face.
  await face.focus();
  await page.keyboard.press('Enter');
  await expect(viewer).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);
  await expect(face, 'the focus is back on the face').toBeFocused();
  // One's own profile: the story's ring on one's own face (mine).
  await page.goto('/');
  await tap(page, await centreOf(tab(page, 'Profile')));
  const own = page.getByTestId('profile-identity').getByTestId('story-ring');
  await expect(own).toHaveAttribute('aria-label', 'View @robin_r’s story');
  await page.waitForTimeout(300);
  await shot(page, '6-own-profile-ring');
  await tap(page, await centreOf(own));
  await expect(viewer).toBeVisible();
  await expect(viewer.getByRole('button', { name: /More/ }).first()).toBeVisible();
});

test('a creator without a story: the big face has no ring and is not a button', async ({ page }) => {
  await stubCreator(page);
  await page.addInitScript(() => {
    if (window.top !== window) return;
    const social = (window as unknown as { __sapSocial: { creatorPage: (h: string) => Promise<unknown> } }).__sapSocial;
    const kofi = social.creatorPage;
    social.creatorPage = async (handle: string) => (handle === 'ama' ? { handle: 'ama', name: 'Ama', avatar: 'wave-pink', house: false, games: [], plays: 1, followers: 0, following: false } : kofi(handle));
  });
  await page.goto('/?creator=ama');
  const creatorPage = page.getByTestId('creator-page');
  await expect(creatorPage).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window.__ringAsks ?? []).flat())).toContain('ama');
  await expect(creatorPage.getByTestId('story-ring')).toHaveCount(0);
  const face = creatorPage.locator('.creator__face');
  await expect(face).toHaveJSProperty('tagName', 'SPAN');
  expect(await face.evaluate((el) => getComputedStyle(el).backgroundImage)).toBe('none');
});

test('a card’s creator line: a tap on the face opens the story, a tap on the name still opens the page', async ({ page }) => {
  await page.goto('/');
  const card = page.locator('[data-active="true"] [data-testid="game-card"]');
  await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
  const line = card.getByTestId('creator-line');
  const ring = line.getByTestId('story-ring');
  await expect(ring).toBeVisible();
  await page.waitForTimeout(300);
  await shot(page, '7-card-creator-ring');
  await tap(page, await centreOf(ring));
  const viewer = page.getByTestId('teaser-viewer');
  await expect(viewer).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);
  await expect(page.getByTestId('creator-page')).toHaveCount(0);
  await tap(page, await centreOf(line.locator('.creator-line__name')));
  await expect(page.getByTestId('creator-page')).toBeVisible();
  await expect(viewer).toHaveCount(0);
});
