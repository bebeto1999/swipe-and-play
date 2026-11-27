import { expect, test, type Locator, type Page } from '@playwright/test';
import { press, tap } from './helpers/gestures';
import { handOrder } from './helpers/order';
import { skipWelcome } from './helpers/welcome';

// v1.1 step 6 (`soctap`): rewarding the tap and comments, on a phone. A double tap on a preview likes the
// game (the heart burst, no play) and a single tap still plays after the double-tap wait; an account of 16
// and over (seeded as a sign-in leaves it: `sap:account`) sees Comment with its count, opens the thread and
// posts; a teen account and a guest see no Comment and no share count, and nothing is asked. The e2e runs
// without Supabase (dev servers with VITE_SUPABASE_OFF): the server's comment calls are the dev-only
// stand-in `window.__sapComments`, seeded by init script, which records what it was asked.

const READY_BUDGET_MS = 10_000;

type CommentCall = [string, ...unknown[]];
declare global {
  interface Window {
    __cmntCalls?: CommentCall[];
    __cmntHearts?: number;
  }
}

/** The stand-in server: one comment in the thread, real-looking counts, a post that passes. */
async function stubComments(page: Page) {
  await page.addInitScript(() => {
    const calls: CommentCall[] = [];
    window.__cmntCalls = calls;
    const rows = [{ id: 1, handle: 'mia_plays', avatar: 'star-pink', body: 'The third level is so good.', at: new Date(Date.now() - 5 * 60_000).toISOString() }];
    (window as unknown as { __sapComments: unknown }).__sapComments = {
      counts: async (ids: string[]) => (calls.push(['counts', ...ids]), new Map(ids.map((id) => [id, { open: true, comments: 24, shares: 31 }]))),
      list: async (game: string) => (calls.push(['list', game]), rows),
      post: async (game: string, body: string) => (calls.push(['post', game, body]), { ok: true, id: 2, body, at: new Date().toISOString() }),
      remove: async (id: number) => (calls.push(['remove', id]), true),
      report: async (id: number) => (calls.push(['report', id]), true),
    };
  });
}

/** The device's identity as a Google sign-in leaves it (the mocked session), of the given band, with a handle. */
async function signedIn(page: Page, band: 'adult' | 'teen') {
  await page.addInitScript((given) => {
    const at = '2026-11-23T10:00:00.000Z';
    localStorage.setItem('sap:guest', JSON.stringify({ id: 'e2e-guest-comments', createdAt: at }));
    localStorage.setItem('sap:account', JSON.stringify({ id: 'e2e-comments-account', createdAt: at, upgradedAt: at, formerGuestId: 'e2e-guest-comments', name: 'Robin', band: given, handle: given === 'adult' ? 'robin_r' : 'tia_t', avatar: 'star-pink' }));
  }, band);
}

/** Counts every heart burst that appears in the page (it goes again after its beat). */
async function countHearts(page: Page) {
  await page.addInitScript(() => {
    window.__cmntHearts = 0;
    new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (node instanceof HTMLElement && node.dataset.testid === 'heart-burst') window.__cmntHearts = (window.__cmntHearts ?? 0) + 1;
        }
      }
    }).observe(document, { childList: true, subtree: true });
  });
}

const activeCard = (page: Page) => page.locator('[data-active="true"] [data-testid="game-card"]');
const centreOf = async (locator: Locator) => {
  const box = await locator.boundingBox();
  if (!box) throw new Error('no box');
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
};
const calls = (page: Page) => page.evaluate(() => window.__cmntCalls ?? []);
/** The preview's own spot, clear of the sticker, the rail, the pill and the tab bar (chrome.spec's). */
const previewSpot = (page: Page) => {
  const viewport = page.viewportSize() ?? { width: 412, height: 839 };
  return { x: Math.round(viewport.width * 0.35), y: Math.round(viewport.height * 0.3) };
};

test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
  await handOrder(page);
});

test('a double tap on the preview likes the game with a heart and does not start it; a single tap still plays after the wait', async ({ page }) => {
  await countHearts(page);
  await page.goto('/');
  const card = activeCard(page);
  await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
  const like = card.getByRole('button', { name: /^Like/ });
  await expect(like).toHaveAttribute('aria-pressed', 'false');
  const spot = previewSpot(page);
  // Two quick taps on the same spot: the double.
  await press(page, 15, spot);
  await press(page, 15, { x: spot.x + 6, y: spot.y + 4 });
  await expect(like).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => page.evaluate(() => window.__cmntHearts ?? 0), 'the heart burst showed').toBeGreaterThan(0);
  // Past the wait, still the preview: the double tap liked, it did not play.
  await page.waitForTimeout(600);
  await expect(card).toHaveAttribute('data-phase', 'preview');
  await expect(card.getByTestId('card-tap')).toHaveCount(1);
  // One tap: after the double-tap wait, the game starts.
  await tap(page, spot);
  await expect(card).toHaveAttribute('data-phase', 'playing');
  await expect(card.getByTestId('card-tap'), 'no layer once the game runs').toHaveCount(0);
  await expect(like, 'the like stays').toHaveAttribute('aria-pressed', 'true');
});

test('an account of 16 and over sees Comment with its count, opens the thread and posts', async ({ page }) => {
  await stubComments(page);
  await signedIn(page, 'adult');
  await page.goto('/');
  const card = activeCard(page);
  await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
  const comment = card.getByTestId('rail-comment');
  await expect(comment).toHaveText('24');
  await expect(comment).toHaveAttribute('aria-label', 'Comment, 24 comments');
  await expect(card.getByRole('button', { name: 'Challenge a friend, 31 shares' })).toHaveText('31');
  await tap(page, await centreOf(comment));
  const sheet = page.getByTestId('comment-sheet');
  await expect(sheet.getByRole('dialog', { name: 'Comments' })).toBeVisible();
  await expect(sheet.getByTestId('comment')).toHaveCount(1);
  await expect(sheet.getByTestId('comment').first()).toContainText('@mia_plays');
  await expect(sheet.getByTestId('comment-field')).toBeFocused();
  await sheet.getByTestId('comment-field').fill('Took me ten tries, worth it');
  await expect(sheet.getByTestId('comment-left')).toHaveText('273 characters left');
  await sheet.getByTestId('comment-post').click();
  await expect(sheet.getByTestId('comment')).toHaveCount(2);
  await expect(sheet.getByTestId('comment').first()).toContainText('@robin_r');
  await expect(sheet.getByTestId('comment').first()).toContainText('Took me ten tries, worth it');
  await expect(sheet.getByTestId('comment-field')).toHaveValue('');
  const asked = await calls(page);
  const game = await page.locator('[data-active="true"][data-game]').getAttribute('data-game');
  expect(asked).toContainEqual(['post', game ?? expect.any(String), 'Took me ten tries, worth it']);
  // The game under the sheet held still; Escape closes it and the card is the same.
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(card).toHaveAttribute('data-phase', 'preview');
});

for (const who of ['a teen account', 'a guest'] as const) {
  test(`${who} sees no Comment and no counts, and nothing is asked`, async ({ page }) => {
    await stubComments(page);
    if (who === 'a teen account') await signedIn(page, 'teen');
    await page.goto('/');
    const card = activeCard(page);
    await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
    await page.waitForTimeout(500);
    await expect(card.getByTestId('rail-comment')).toHaveCount(0);
    await expect(card.getByRole('button', { name: 'Challenge a friend', exact: true }), 'no share count: the icon alone').toHaveText('');
    await expect(page.getByTestId('comment-sheet')).toHaveCount(0);
    expect(await calls(page)).toEqual([]);
  });
}
