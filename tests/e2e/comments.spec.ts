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
// 2026-12-09 (comments like Instagram): replies folded under their comment, the heart on a comment, the creator's pin and the
// keyboard: the sheet stays above it (a faked `visualViewport` resize, as a phone's keyboard gives).

const READY_BUDGET_MS = 10_000;

type CommentCall = [string, ...unknown[]];
declare global {
  interface Window {
    __cmntCalls?: CommentCall[];
    __cmntHearts?: number;
  }
}

/**
 * The stand-in server: a thread (one comment, or with `social` a comment with two replies and the creator's like, and
 * another), real-looking counts, a post that passes (a reply goes under its comment), likes and pins that answer.
 */
async function stubComments(page: Page, social = false) {
  await page.addInitScript((rich) => {
    const calls: CommentCall[] = [];
    window.__cmntCalls = calls;
    const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString();
    const rows = rich
      ? [
          { id: 1, handle: 'mia_plays', avatar: 'star-pink', body: 'The third level is so good.', at: ago(60 * 26), likes: 1200, liked: false, byCreator: true, creatorAvatar: 'moon-paper' },
          { id: 3, handle: 'tom_tom', avatar: 'wave-pink', body: 'Same, took ages.', at: ago(90), parent: 1, likes: 2 },
          { id: 4, handle: 'lena_k', avatar: 'leaf-lime', body: '@tom_tom hold the jump', at: ago(30), parent: 1, likes: 0 },
          { id: 5, handle: 'lena_k', avatar: 'leaf-lime', body: 'Love the music.', at: ago(5), likes: 0 },
        ]
      : [{ id: 1, handle: 'mia_plays', avatar: 'star-pink', body: 'The third level is so good.', at: ago(5), likes: 0 }];
    const parentOf = (id: number) => rows.find((row) => row.id === id)?.parent ?? id;
    (window as unknown as { __sapComments: unknown }).__sapComments = {
      counts: async (ids: string[]) => (calls.push(['counts', ...ids]), new Map(ids.map((id) => [id, { open: true, comments: 24, shares: 31 }]))),
      list: async (game: string) => (calls.push(['list', game]), { rows, social: true }),
      post: async (game: string, body: string, parent?: number | null) => (calls.push(['post', game, body, parent ?? null]), { ok: true, id: 9, body, at: new Date().toISOString(), parent: parent == null ? null : parentOf(parent) }),
      remove: async (id: number) => (calls.push(['remove', id]), true),
      report: async (id: number) => (calls.push(['report', id]), true),
      like: async (id: number, on: boolean) => (calls.push(['like', id, on]), { likes: (rows.find((row) => row.id === id)?.likes ?? 0) + (on ? 1 : 0), liked: on }),
      pin: async (id: number, on: boolean) => (calls.push(['pin', id, on]), true),
    };
  }, social);
}

/** The device's identity as a Google sign-in leaves it (the mocked session), of the given band, with a handle. */
async function signedIn(page: Page, band: 'adult' | 'teen', handle = band === 'adult' ? 'robin_r' : 'tia_t') {
  await page.addInitScript(
    ([given, name]) => {
      const at = '2026-11-23T10:00:00.000Z';
      localStorage.setItem('sap:guest', JSON.stringify({ id: 'e2e-guest-comments', createdAt: at }));
      localStorage.setItem('sap:account', JSON.stringify({ id: 'e2e-comments-account', createdAt: at, upgradedAt: at, formerGuestId: 'e2e-guest-comments', name: 'Robin', band: given, handle: name, avatar: 'star-pink' }));
    },
    [band, handle] as const,
  );
}

/**
 * A phone's keyboard, faked: `window.visualViewport` is a stand-in the test resizes (a real one cannot be), as the
 * keyboard shrinks the visible part of the page and the layout stays.
 */
async function fakeKeyboard(page: Page) {
  await page.addInitScript(() => {
    const fake = Object.assign(new EventTarget(), { height: window.innerHeight, offsetTop: 0, scale: 1, width: window.innerWidth, offsetLeft: 0, pageTop: 0, pageLeft: 0 });
    Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => fake });
    (window as unknown as { __keyboard: (px: number, top?: number) => void }).__keyboard = (px, top = 0) => {
      fake.height = window.innerHeight - px;
      fake.offsetTop = top;
      fake.dispatchEvent(new Event('resize'));
      fake.dispatchEvent(new Event('scroll'));
    };
  });
}
const keyboard = (page: Page, px: number, top = 0) => page.evaluate(([h, t]) => (window as unknown as { __keyboard: (px: number, top?: number) => void }).__keyboard(h, t), [px, top] as const);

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
/** The comment sheet has slid up (2026-12-09: its rise is over), so a box measured now is where a finger lands. */
const risen = (sheet: Locator) => expect.poll(() => sheet.getByRole('dialog').evaluate((el) => el.getAnimations().filter((a) => a.playState === 'running').length)).toBe(0);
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
  // The stand-in game counts send no shares here: the share count is the comment counts' (an older server's).
  await expect(card.getByRole('button', { name: 'Share, 31 shares' })).toHaveText('31');
  await tap(page, await centreOf(comment));
  const sheet = page.getByTestId('comment-sheet');
  await expect(sheet.getByRole('dialog', { name: 'Comments' })).toBeVisible();
  await expect(sheet.getByTestId('comment')).toHaveCount(1);
  await expect(sheet.getByTestId('comment').first()).toContainText('@mia_plays');
  await risen(sheet);
  // 2026-12-09: on a phone the keyboard waits for the player (the field is not focused by itself); Post waits for words.
  await expect(sheet.getByTestId('comment-field')).not.toBeFocused();
  await expect(sheet.getByTestId('comment-post')).toHaveAttribute('aria-disabled', 'true');
  await tap(page, await centreOf(sheet.getByTestId('comment-field')));
  await expect(sheet.getByTestId('comment-field')).toBeFocused();
  await sheet.getByTestId('comment-field').fill('Took me ten tries, worth it');
  await expect(sheet.getByTestId('comment-left'), 'the counter only near the end').toHaveCount(0);
  await sheet.getByTestId('comment-post').click();
  await expect(sheet.getByTestId('comment')).toHaveCount(2);
  await expect(sheet.getByTestId('comment').first()).toContainText('@robin_r');
  await expect(sheet.getByTestId('comment').first()).toContainText('Took me ten tries, worth it');
  await expect(sheet.getByTestId('comment-field')).toHaveValue('');
  const asked = await calls(page);
  const game = await page.locator('[data-active="true"][data-game]').getAttribute('data-game');
  expect(asked).toContainEqual(['post', game ?? expect.any(String), 'Took me ten tries, worth it', null]);
  // The game under the sheet held still; Escape closes it and the card is the same.
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(card).toHaveAttribute('data-phase', 'preview');
});

for (const who of ['a teen account', 'a guest'] as const) {
  test(`${who} sees no Comment and no comment counts, and nothing is asked`, async ({ page }) => {
    await stubComments(page);
    if (who === 'a teen account') await signedIn(page, 'teen');
    await page.goto('/');
    const card = activeCard(page);
    await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
    await page.waitForTimeout(500);
    await expect(card.getByTestId('rail-comment')).toHaveCount(0);
    await expect(card.getByRole('button', { name: 'Share', exact: true }), 'no game counts here: the icon alone').toHaveText('');
    await expect(page.getByTestId('comment-sheet')).toHaveCount(0);
    expect(await calls(page)).toEqual([]);
  });
}

test('2026-12-09: replies fold under their comment, a reply to a reply starts with @handle, the heart likes a comment', async ({ page }) => {
  await stubComments(page, true);
  await signedIn(page, 'adult');
  await page.goto('/');
  const card = activeCard(page);
  await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
  await tap(page, await centreOf(card.getByTestId('rail-comment')));
  const sheet = page.getByTestId('comment-sheet');
  await expect(sheet.getByRole('dialog', { name: 'Comments' })).toBeVisible();
  await risen(sheet);
  // The most liked first, its count Instagram's way, the creator's like; the replies folded.
  const top = sheet.getByTestId('comment').first();
  await expect(top).toContainText('@mia_plays');
  await expect(top.getByTestId('comment-likes').first()).toHaveText('1.2K');
  await expect(top.getByTestId('comment-by-creator')).toContainText('by creator');
  await expect(top.getByTestId('comment-reply')).toHaveCount(0);
  await tap(page, await centreOf(top.getByTestId('comment-replies')));
  await expect(top.getByTestId('comment-reply')).toHaveCount(2);
  await expect(top.getByTestId('comment-replies')).toHaveText('Hide replies');
  // Reply to Tom's reply: the field starts with @tom_tom, the reply goes under Mia's comment.
  await tap(page, await centreOf(top.getByTestId('comment-reply').first().getByTestId('comment-reply-to')));
  await expect(sheet.getByTestId('comment-replying')).toHaveText('Replying to @tom_tom');
  const field = sheet.getByTestId('comment-field');
  await expect(field).toBeFocused();
  await expect(field).toHaveValue('@tom_tom ');
  await field.press('End');
  await field.pressSequentially('nice');
  await tap(page, await centreOf(sheet.getByTestId('comment-post')));
  await expect(top.getByTestId('comment-reply')).toHaveCount(3);
  await expect(top.getByTestId('comment-reply').last()).toContainText('@tom_tom nice');
  await expect(sheet.getByTestId('comment-replying')).toHaveCount(0);
  const game = await page.locator('[data-active="true"][data-game]').getAttribute('data-game');
  // The reply names the comment it goes under (Mia's), its words name Tom.
  expect(await calls(page)).toContainEqual(['post', game ?? expect.any(String), '@tom_tom nice', 1]);
  // The heart on Lena's comment: liked, with its count; again: taken back.
  const lena = sheet.getByTestId('comment').filter({ hasText: 'Love the music.' });
  const heart = lena.getByTestId('comment-like');
  await expect(heart).toHaveAttribute('aria-pressed', 'false');
  // The thread scrolls inside the sheet: Lena's comment is brought into it first.
  await heart.scrollIntoViewIfNeeded();
  await tap(page, await centreOf(heart));
  await expect(heart).toHaveAttribute('aria-pressed', 'true');
  await expect(heart.getByTestId('comment-likes')).toHaveText('1');
  await tap(page, await centreOf(heart));
  await expect(heart).toHaveAttribute('aria-pressed', 'false');
  await expect(heart.getByTestId('comment-likes')).toHaveCount(0);
  expect((await calls(page)).filter((call) => call[0] === 'like')).toEqual([
    ['like', 5, true],
    ['like', 5, false],
  ]);
});

test('2026-12-09: the creator pins a comment from its ⋯ (it goes first, "Pinned") and unpins it; a quick emoji goes in the field', async ({ page }) => {
  await stubComments(page, true);
  // The stand-in account holds the house's handle: the card's creator, as far as the sheet can tell.
  await signedIn(page, 'adult', 'swipeandplay');
  await page.goto('/');
  const card = activeCard(page);
  await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
  await tap(page, await centreOf(card.getByTestId('rail-comment')));
  const sheet = page.getByTestId('comment-sheet');
  const lena = sheet.getByTestId('comment').filter({ hasText: 'Love the music.' });
  await expect(lena).toBeVisible();
  await risen(sheet);
  await tap(page, await centreOf(lena.getByTestId('comment-more')));
  await tap(page, await centreOf(lena.getByTestId('comment-pin')));
  await expect(sheet.getByTestId('comment').first()).toContainText('Love the music.');
  await expect(sheet.getByTestId('comment').first().getByTestId('comment-pinned')).toHaveText('Pinned');
  await expect(sheet.getByTestId('comments-note')).toHaveText('Comment pinned.');
  await tap(page, await centreOf(sheet.getByTestId('comment').first().getByTestId('comment-more')));
  await tap(page, await centreOf(sheet.getByTestId('comment').first().getByTestId('comment-unpin')));
  await expect(sheet.getByTestId('comment-pinned')).toHaveCount(0);
  expect((await calls(page)).filter((call) => call[0] === 'pin')).toEqual([
    ['pin', 5, true],
    ['pin', 5, false],
  ]);
  await tap(page, await centreOf(sheet.getByTestId('comment-emoji').nth(2)));
  await expect(sheet.getByTestId('comment-field')).toHaveValue('🔥');
  await expect(sheet.getByTestId('comment-post')).not.toHaveAttribute('aria-disabled', 'true');
});

test('2026-12-09: with the keyboard up the comment sheet sits on it, the field in view; it lets go when the keyboard goes', async ({ page }) => {
  await stubComments(page, true);
  await signedIn(page, 'adult');
  await fakeKeyboard(page);
  await page.goto('/');
  const card = activeCard(page);
  await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
  await tap(page, await centreOf(card.getByTestId('rail-comment')));
  const sheet = page.getByTestId('comment-sheet');
  const panel = sheet.getByRole('dialog', { name: 'Comments' });
  await expect(panel).toBeVisible();
  await risen(sheet);
  const height = page.viewportSize()?.height ?? 839;
  await expect.poll(async () => Math.round(((await panel.boundingBox())?.y ?? 0) + ((await panel.boundingBox())?.height ?? 0)), 'the sheet on the screen’s foot').toBe(height);
  await tap(page, await centreOf(sheet.getByTestId('comment-field')));
  // The keyboard takes 330px: the sheet ends where it starts and the field is above it.
  await keyboard(page, 330);
  await expect(sheet).toHaveAttribute('data-keyboard', 'open');
  const visible = height - 330;
  await expect.poll(async () => Math.round(((await panel.boundingBox())?.y ?? 0) + ((await panel.boundingBox())?.height ?? 0))).toBe(visible);
  const field = await sheet.getByTestId('comment-field').boundingBox();
  expect(field && field.y + field.height <= visible).toBe(true);
  expect(field && field.y >= 0).toBe(true);
  // iOS scrolls the page under the keyboard: the sheet goes with the visible part.
  await keyboard(page, 330, 120);
  await expect.poll(async () => Math.round((await sheet.boundingBox())?.y ?? -1)).toBe(120);
  // The keyboard goes: the sheet is back on the screen's foot.
  await keyboard(page, 0);
  await expect(sheet).not.toHaveAttribute('data-keyboard', 'open');
  await expect.poll(async () => Math.round(((await panel.boundingBox())?.y ?? 0) + ((await panel.boundingBox())?.height ?? 0))).toBe(height);
});
