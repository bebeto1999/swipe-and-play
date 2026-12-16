import { expect, test, type Page } from '@playwright/test';
import { skipWelcome } from './helpers/welcome';

// A creator takes one of their own games off Swipe And Play (2026-12-16, migration 20261216010000_creator_hide_delete.sql):
// each card in "Your games" has Hide (off the feed, Discover, search, their profile and shares; Show again brings it back)
// and Delete (gone for good, after one plain question). The e2e runs without Supabase: the dev-only stand-ins answer
// `my_games_reactions` (`window.__sapReactionsRpc`), `hide_my_game` and `show_my_game` (`window.__sapGameActionsRpc`) as
// PostgREST would, and DELETE /api/games/<id> (`window.__sapDeleteGame`, the HTTP status). Every call is written down on
// `window.__sapCalls`, so the spec checks what the card asked for. No request leaves localhost.

type Game = { game: string; title: string; status: string };

const GAME = (game: string, title: string, status: string) => ({
  game,
  title,
  status,
  published_at: '2026-12-09T10:00:00.000Z',
  seen: 9,
  started: 4,
  plays: 4,
  held: 1,
  quick_exits: 1,
  replays: 0,
  start_rate: null,
  hold_rate: null,
  quick_exit_rate: null,
  replay_rate: null,
});

type Stand = { games: Game[]; hide?: 'held'; remove?: number };

async function account(page: Page, stand: Stand) {
  await skipWelcome(page);
  await page.addInitScript(({ games, hide, remove }) => {
    const when = '2026-11-18T10:00:00.000Z';
    localStorage.setItem('sap:guest', JSON.stringify({ id: 'e2e-guest-hide', createdAt: when }));
    localStorage.setItem('sap:account', JSON.stringify({ id: 'e2e-adult-hide', createdAt: when, upgradedAt: when, formerGuestId: 'e2e-guest-hide', name: 'Robin', band: 'adult' }));
    const calls: unknown[] = [];
    const w = window as unknown as Record<string, unknown>;
    w.__sapCalls = calls;
    w.__sapReactionsRpc = async (fn: string) => {
      if (fn !== 'my_games_reactions') throw new Error(`unexpected ${fn}`);
      return {
        days: 90,
        min_players: 30,
        at: '2026-12-16T12:00:00.000Z',
        typical: { from: 'games', games: 12, start_rate: 0.4, hold_rate: 0.4, quick_exit_rate: 0.2, replay_rate: 0.1 },
        games: games.map((g) => ({ ...g })),
      };
    };
    w.__sapGameActionsRpc = async (fn: string, args: { p_game: string }) => {
      calls.push([fn, args.p_game]);
      if (fn === 'hide_my_game' && hide === 'held') throw Object.assign(new Error('not in the feed'), { code: '55000', status: 400, hint: 'held' });
      if (fn === 'hide_my_game') return { game: args.p_game, status: 'private' };
      if (fn === 'show_my_game') return { game: args.p_game, status: 'published' };
      throw new Error(`unexpected ${fn}`);
    };
    w.__sapDeleteGame = async (game: string) => {
      calls.push(['DELETE', game]);
      return remove ?? 200;
    };
  }, { ...stand, games: stand.games.map((g) => GAME(g.game, g.title, g.status)) } as Stand);
}

const calls = (page: Page) => page.evaluate(() => (window as unknown as { __sapCalls: unknown[] }).__sapCalls);

test('a creator hides a game, shows it again, then deletes it after one plain question', async ({ page }) => {
  await account(page, { games: [{ game: 'u-e2e0000000a1', title: 'Sticky Hop', status: 'published' }, { game: 'u-e2e0000000a2', title: 'Leaky Hop', status: 'published' }] });
  await page.goto('/?create=1');
  const section = page.getByTestId('your-games');
  await expect(section).toHaveAttribute('data-view', 'ready');
  const sticky = section.locator('[data-game="u-e2e0000000a1"]');

  // A game in the feed: Hide and Delete.
  await expect(sticky.getByTestId('your-game-actions').getByRole('button')).toHaveText(['Hide', 'Delete']);
  await expect(sticky.getByTestId('your-game-status')).toHaveCount(0);

  // Hide: the card says it is hidden and only the creator sees it; the button turns into Show again.
  await sticky.getByTestId('your-game-hide').click();
  await expect(sticky).toHaveAttribute('data-status', 'private');
  await expect(sticky.getByTestId('your-game-status')).toContainText('Hidden');
  await expect(sticky).toContainText('Only you can see it. It’s off the feed, Discover, search and your profile, and its links stop working, until you show it again.');
  await expect(sticky.getByTestId('your-game-actions').getByRole('button')).toHaveText(['Show again', 'Delete']);
  await expect(sticky.getByTestId('your-game-show')).toBeFocused();

  // Show again: back in the feed.
  await sticky.getByTestId('your-game-show').click();
  await expect(sticky).toHaveAttribute('data-status', 'published');
  await expect(sticky.getByTestId('your-game-status')).toHaveCount(0);
  await expect(sticky.getByTestId('your-game-hide')).toBeFocused();

  // Delete asks once, in plain words; Keep it changes nothing.
  await sticky.getByTestId('your-game-delete').click();
  const confirm = sticky.getByTestId('your-game-confirm');
  await expect(confirm.getByRole('heading')).toHaveText('Delete “Sticky Hop” for good?');
  await expect(confirm).toContainText('This can’t be undone. If you made it in the game maker, your project there stays.');
  await expect(sticky.getByTestId('your-game-keep')).toBeFocused();
  await sticky.getByTestId('your-game-keep').click();
  await expect(confirm).toHaveCount(0);
  await expect(sticky.getByTestId('your-game-delete')).toBeFocused();

  // The card fits the phone with its buttons and with the question open.
  await sticky.getByTestId('your-game-delete').click();
  const card = await sticky.boundingBox();
  const viewport = page.viewportSize();
  expect(card && viewport && card.x + card.width <= viewport.width).toBe(true);

  // Delete for good: the card leaves, a line says so, the other game stays.
  await sticky.getByTestId('your-game-delete-yes').click();
  await expect(sticky).toHaveCount(0);
  await expect(section.getByTestId('your-games-notice')).toHaveText('“Sticky Hop” was deleted.');
  await expect(section.getByTestId('your-game').getByRole('heading', { level: 4 })).toHaveText(['Leaky Hop']);

  expect(await calls(page)).toEqual([
    ['hide_my_game', 'u-e2e0000000a1'],
    ['show_my_game', 'u-e2e0000000a1'],
    ['DELETE', 'u-e2e0000000a1'],
  ]);
});

test('a hidden game opens with Show again; a game in review offers only Delete', async ({ page }) => {
  await account(page, { games: [{ game: 'u-e2e0000000b1', title: 'Quiet Hop', status: 'private' }, { game: 'u-e2e0000000b2', title: 'Held Hop', status: 'review' }] });
  await page.goto('/?create=1');
  const section = page.getByTestId('your-games');
  await expect(section).toHaveAttribute('data-view', 'ready');
  await expect(section.locator('[data-game="u-e2e0000000b1"]').getByTestId('your-game-actions').getByRole('button')).toHaveText(['Show again', 'Delete']);
  await expect(section.locator('[data-game="u-e2e0000000b2"]').getByTestId('your-game-actions').getByRole('button')).toHaveText(['Delete']);
});

test('a game moderation took while the card was open says only the review can bring it back', async ({ page }) => {
  await account(page, { games: [{ game: 'u-e2e0000000c1', title: 'Busy Hop', status: 'published' }], hide: 'held' });
  await page.goto('/?create=1');
  const busy = page.locator('[data-game="u-e2e0000000c1"]');
  await busy.getByTestId('your-game-hide').click();
  await expect(busy.getByTestId('your-game-problem')).toHaveText('This game is in review right now, so only the review can bring it back.');
  await expect(busy).toHaveAttribute('data-status', 'published');
});

test('a delete that fails keeps the card and says to try again', async ({ page }) => {
  await account(page, { games: [{ game: 'u-e2e0000000d1', title: 'Shaky Hop', status: 'published' }], remove: 503 });
  await page.goto('/?create=1');
  const shaky = page.locator('[data-game="u-e2e0000000d1"]');
  await shaky.getByTestId('your-game-delete').click();
  await shaky.getByTestId('your-game-delete-yes').click();
  await expect(shaky.getByTestId('your-game-problem')).toHaveText('That didn’t work. Check your connection and try again.');
  await expect(shaky).toBeVisible();
});

test('a game already gone from the server leaves the list with a plain line', async ({ page }) => {
  await account(page, { games: [{ game: 'u-e2e0000000e1', title: 'Lost Hop', status: 'published' }], remove: 404 });
  await page.goto('/?create=1');
  const lost = page.locator('[data-game="u-e2e0000000e1"]');
  await lost.getByTestId('your-game-delete').click();
  await lost.getByTestId('your-game-delete-yes').click();
  await expect(lost).toHaveCount(0);
  await expect(page.getByTestId('your-games-notice')).toHaveText('This game is no longer on Swipe And Play.');
});
