import { expect, test, type Page } from '@playwright/test';
import { skipWelcome } from './helpers/welcome';

// The owner's polish plan, point 4 (2026-12-09): creator numbers with plain advice. The e2e runs without Supabase, so the
// dev-only stand-in `window.__sapReactionsRpc` answers `my_games_reactions` as PostgREST would. An adult account opens the
// Create tab: "Your games" sits between the game maker and "Made a game elsewhere?", each game a card with its five numbers
// (the share and the typical game's share beside each count) and its advice: tips for a game players leave, praise for one
// they keep playing, a line waiting for players on a new one. A server without the function leaves the section out; a
// guest never sees it. No request leaves localhost.

const ANSWER = {
  days: 90,
  min_players: 30,
  at: '2026-12-09T12:00:00.000Z',
  typical: { from: 'games', games: 12, start_rate: 0.4, hold_rate: 0.4, quick_exit_rate: 0.2, replay_rate: 0.1 },
  games: [
    { game: 'u-e2e000000003', title: 'Fresh Hop', status: 'published', published_at: '2026-12-09T10:00:00.000Z', seen: 9, started: 4, plays: 4, held: 1, quick_exits: 1, replays: 0, start_rate: null, hold_rate: null, quick_exit_rate: null, replay_rate: null },
    { game: 'u-e2e000000002', title: 'Leaky Hop', status: 'published', published_at: '2026-12-08T10:00:00.000Z', seen: 400, started: 60, plays: 100, held: 15, quick_exits: 45, replays: 10, start_rate: 0.15, hold_rate: 0.15, quick_exit_rate: 0.45, replay_rate: 0.1 },
    { game: 'u-e2e000000001', title: 'Sticky Hop', status: 'published', published_at: '2026-12-07T10:00:00.000Z', seen: 1200, started: 480, plays: 600, held: 420, quick_exits: 60, replays: 120, start_rate: 0.4, hold_rate: 0.7, quick_exit_rate: 0.1, replay_rate: 0.2 },
  ],
};

async function account(page: Page, answer: unknown) {
  await skipWelcome(page);
  await page.addInitScript((reply) => {
    const when = '2026-11-18T10:00:00.000Z';
    localStorage.setItem('sap:guest', JSON.stringify({ id: 'e2e-guest-advice', createdAt: when }));
    localStorage.setItem('sap:account', JSON.stringify({ id: 'e2e-adult-advice', createdAt: when, upgradedAt: when, formerGuestId: 'e2e-guest-advice', name: 'Robin', band: 'adult' }));
    (window as unknown as { __sapReactionsRpc?: (fn: string) => Promise<unknown> }).__sapReactionsRpc = async (fn) => {
      if (fn !== 'my_games_reactions') throw new Error(`unexpected ${fn}`);
      if (reply === 'missing') throw Object.assign(new Error('Could not find the function'), { code: 'PGRST202', status: 404 });
      return reply;
    };
  }, answer);
}

test('an account sees each of its games with its numbers, the typical game beside them, and plain advice', async ({ page }) => {
  await account(page, ANSWER);
  await page.goto('/?create=1');
  const section = page.getByTestId('your-games');
  await expect(section).toHaveAttribute('data-view', 'ready');
  // Right under the game maker, above "Made a game elsewhere?" (other sections may sit around them).
  const heads = await page.getByTestId('create').getByRole('heading', { level: 3 }).allTextContents();
  // The polish plan, point 5: this week's challenge sits between the game maker and Your games.
  expect(heads.indexOf('This week’s challenge')).toBe(heads.indexOf('Make your own') + 1);
  expect(heads.indexOf('Your games')).toBe(heads.indexOf('This week’s challenge') + 1);
  expect(heads.indexOf('Made a game elsewhere?')).toBeGreaterThan(heads.indexOf('Your games'));
  await expect(section.getByTestId('your-games-line')).toHaveText('How players reacted over the last 90 days, next to a typical game here, with tips to make yours better.');

  const games = section.getByTestId('your-game');
  await expect(games.getByRole('heading', { level: 4 })).toHaveText(['Fresh Hop', 'Leaky Hop', 'Sticky Hop']);

  // A new game: the counts, no shares, the advice waits for players.
  await expect(games.nth(0).getByTestId('your-game-advice')).toHaveText(['Advice after 30 players (9 so far).']);
  await expect(games.nth(0).getByText(/Typical/)).toHaveCount(0);

  // A game players leave: the numbers in plain words, then three tips.
  const leaky = games.nth(1);
  await expect(leaky.getByTestId('your-game-number').locator('dt')).toHaveText(['Saw it', 'Started it', 'Kept playing past 20 s', 'Left within 5 s', 'Played again']);
  await expect(leaky.locator('[data-number="started"] dd')).toContainText('15% of those who saw it');
  await expect(leaky.locator('[data-number="started"] dd')).toContainText('Typical: 40%');
  await expect(leaky.locator('[data-number="quick"] dd')).toContainText('45% of runs');
  await expect(leaky.getByTestId('your-game-advice')).toHaveText([
    'The cover and first moment don’t invite a tap. Show the action in the very first second.',
    'Make the start clearer: show the goal in the first 5 seconds.',
    'Add feedback: sounds, effects, a score that climbs.',
  ]);

  // A game players keep playing: praise.
  await expect(games.nth(2).getByTestId('your-game-advice')).toHaveAttribute('data-tone', 'praise');

  // The card fits the phone: nothing runs off its right edge.
  const card = await leaky.boundingBox();
  const viewport = page.viewportSize();
  expect(card && viewport && card.x + card.width <= viewport.width).toBe(true);
});

test('a server without the function leaves the section out', async ({ page }) => {
  await account(page, 'missing');
  await page.goto('/?create=1');
  await expect(page.getByTestId('create-maker')).toBeVisible();
  await expect(page.getByTestId('create-submit')).toBeVisible();
  await expect(page.getByTestId('your-games')).toHaveCount(0);
});

test('a guest never sees it', async ({ page }) => {
  await skipWelcome(page);
  await page.goto('/?create=1');
  await expect(page.getByTestId('create-maker-signin')).toBeVisible();
  await expect(page.getByTestId('your-games')).toHaveCount(0);
});
