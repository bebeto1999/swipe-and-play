import { expect, test, type Page } from '@playwright/test';
import { GUEST_KEY, skipWelcome } from './helpers/welcome';
import { WEB_ORIGIN } from './playwright.config';

// Creator stats per game (step 39), on a phone: a guest with one published game (seeded in its creations
// record, sent for review) opens Your games from the profile's Create pill, taps the game's Stats pill and
// reads the numbers the server gave: the funnel (saw it, tapped Play, held past 20 s, came back), where
// players left as bars with labelled axes and the same numbers as a table, plain advice, the 7-day window;
// Back returns to the list. The e2e servers run without Supabase, so the server's `my_game_stats` is played
// by the dev-only stand-in `window.__sapStatsRpc` (rows exactly as PostgREST sends them); a game the server
// has no row for shows its honest empty state, and a failed request offers Try again. No request leaves
// localhost.

type StatsCall = { fn: string; args?: { p_id?: string } };
declare global {
  interface Window {
    __statsCalls?: StatsCall[];
    __sapStatsRpc?: (fn: string, args?: Record<string, unknown>) => Promise<unknown>;
  }
}

const GUEST = 'e2e-stats-guest';
const GAME = 'c-e2estats01';
const BUCKETS = [0, 1, 2, 3, 5, 10, 20, 30, 60];
const UPTO = [1, 2, 3, 5, 10, 20, 30, 60, null];

/** A row of `my_game_stats` as PostgREST sends it. */
function row(days: 7 | 28, numbers: Record<string, number | null>, left: number[], over: number[] = []) {
  return {
    game: GAME,
    title: 'Dune Dash',
    status: 'published',
    days,
    since: '2026-10-22',
    impressions: 0,
    preview_watches: 0,
    preview_ratio: null,
    plays: 0,
    play_taps: 0,
    play_rate: null,
    holds: 0,
    hold_rate: null,
    replays: 0,
    replay_rate: null,
    quick_exits: 0,
    quick_exit_rate: null,
    played_returns: 0,
    comebacks: 0,
    comeback_rate: null,
    likes: 0,
    saves: 0,
    ...numbers,
    exits: BUCKETS.map((from, i) => ({ from, to: UPTO[i], left: left[i] ?? 0, over: over[i] ?? 0 })),
    small_sample: (numbers.impressions ?? 0) < 20,
    min_sample: 20,
    counted_until: '2026-11-18T23:55:00Z',
  };
}

const ROWS = [
  row(7, { impressions: 12, plays: 6, play_taps: 5, holds: 1 }, [3, 1]),
  row(28, { impressions: 160, preview_watches: 150, preview_ratio: 0.48, plays: 96, play_taps: 80, play_rate: 0.5, holds: 18, hold_rate: 0.188, replays: 16, replay_rate: 0.167, quick_exits: 30, quick_exit_rate: 0.313, played_returns: 24, comebacks: 6, comeback_rate: 0.25, likes: 9, saves: 3 }, [22, 9, 5, 4, 3, 1, 0, 0, 0], [0, 0, 1, 2, 3, 2, 0, 0, 0]),
];

/** A guest whose creations record holds one published runner game in `state`, and what the stand-in RPC answers. */
async function seed(page: Page, state: string, answer: unknown[] | 'fail') {
  await skipWelcome(page);
  await page.addInitScript(
    ({ guest, game, state, guestKey, answer }) => {
      try {
        if (window.location.port !== '5173') return;
        const now = Date.now();
        window.localStorage.setItem(guestKey, JSON.stringify({ id: guest, createdAt: new Date(now).toISOString() }));
        const draft = { id: game, template: 'runner', title: 'Dune Dash' };
        window.localStorage.setItem(`sap:creations:${guest}`, JSON.stringify({ v: 1, games: [{ id: game, template: 'runner', category: 'runner', draft, createdAt: now, updatedAt: now, published: draft, publishedAt: now, submission: { state, at: now } }] }));
        window.__statsCalls = [];
        window.__sapStatsRpc = async (fn: string, args?: Record<string, unknown>) => {
          // v2.0 step 22: the remix counts are their own call (none here: no Remixes section; `remix.spec.ts` covers it).
          if (fn === 'my_game_remixes') return null;
          window.__statsCalls?.push({ fn, args: args as StatsCall['args'] });
          if (answer === 'fail') throw new Error('offline');
          return answer;
        };
      } catch {
        // A frame without storage: nothing to seed there.
      }
    },
    { guest: GUEST, game: GAME, state, guestKey: GUEST_KEY, answer },
  );
}

/** Every request the page makes that leaves localhost. */
function outside(page: Page): string[] {
  const urls: string[] = [];
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith('http') && url.hostname !== 'localhost' && url.hostname !== '127.0.0.1') urls.push(request.url());
  });
  return urls;
}

test('a creator opens a published game’s stats from Your games: the funnel, where players left (bars and a table), advice, the 7-day window, and Back', async ({ page }) => {
  await seed(page, 'review', ROWS);
  const away = outside(page);
  await page.goto('/?profile=1');
  await page.getByTestId('tab-bar').getByRole('link', { name: 'Create', exact: true }).click(); // v1.1 step 2: the + Create tab
  await expect(page.getByTestId('create')).toBeVisible();

  const item = page.locator(`li[data-creation="${GAME}"]`);
  await expect(item.getByTestId('creation-state')).toHaveText('In review');
  // v2.0 step 27: See its stats sits under the row's ⋯ (a guest's row shows no figures: `create-root.spec.ts` has an account's).
  await expect(item.getByTestId('creation-figures')).toHaveCount(0);
  await item.getByTestId('creation-more').click();
  const pill = item.getByTestId('creation-stats');
  await expect(pill).toHaveAccessibleName('See its stats: Dune Dash');
  await pill.click();
  await expect(page).toHaveURL(new RegExp(`[?&]stats=${GAME}`));

  const stats = page.getByTestId('stats');
  await expect(stats).toHaveAttribute('data-view', 'numbers');
  // Only my_game_stats for this game (React's development StrictMode asks twice on mount; the first answer is dropped; a
  // guest's root asks for no figures: v2.0 step 27).
  expect(new Set((await page.evaluate(() => window.__statsCalls ?? [])).map((c) => JSON.stringify(c)))).toEqual(new Set([JSON.stringify({ fn: 'my_game_stats', args: { p_id: GAME } })]));
  await expect(page.getByTestId('stats-game')).toHaveText('Dune Dash. Published for everyone.');

  // The funnel of the last 28 days.
  await expect(page.getByTestId('funnel-count')).toHaveText(['160', '80', '18', '6']);
  await expect(page.getByTestId('funnel-share')).toHaveText(['50% of views', '19% of runs', '25% of return visits']);

  // Where players left: one bar per bucket with someone in it, the tallest the axis' top, labelled axes.
  const chart = page.getByTestId('stats-chart');
  await expect(chart).toHaveAttribute('data-max', '22');
  await expect(chart.getByTestId('chart-bar')).toHaveCount(6);
  await expect(chart).toContainText('Players who left');
  await expect(chart).toContainText('Seconds into the run');
  await expect(page.getByTestId('chart-summary')).toHaveText('44 players left a run early; the most, 22, at 0 to 1 s.');
  const bar = await chart.locator('[data-bucket="0"]').boundingBox();
  const half = await chart.locator('[data-bucket="3"]').boundingBox();
  expect(bar && half && Math.abs(half.height / bar.height - 4 / 22)).toBeLessThan(0.02);
  // The same numbers as a table, behind "Show as a table".
  await expect(page.getByTestId('stats-table')).toBeHidden();
  await page.getByText('Show as a table').click();
  await expect(page.getByTestId('stats-table').locator('tbody tr').first()).toHaveText(/0 to 1 s\s*22\s*0/);
  await expect(page.getByTestId('stats-table').locator('tbody tr')).toHaveCount(9);

  // Advice from the numbers: most who leave do so in the first 3 seconds; few runs last past 20 s.
  await expect(page.getByTestId('advice-line')).toHaveText([
    'Most players who leave do so in the first 3 seconds: make the first second clearer.',
    'Only 19% of runs last past 20 seconds: give players something new to do before then.',
  ]);

  // The last 7 days: too few for any rate, the counts still shown.
  await page.getByRole('button', { name: 'Last 7 days' }).click();
  await expect(stats).toHaveAttribute('data-window', '7');
  await expect(page.getByTestId('funnel-count')).toHaveText(['12', '5', '1', '0']);
  await expect(page.getByTestId('funnel-share')).toHaveText(['Not enough plays yet', 'Not enough plays yet', 'Not enough plays yet']);
  await expect(page.getByTestId('advice-line')).toHaveText(['Not enough plays yet to say what works. Advice shows here once 20 players have met your game.']);

  // Back: the list again (the phone's back works the same: the screen was a history entry).
  await page.getByRole('button', { name: 'Back to your games' }).click();
  await expect(page.getByTestId('create')).toBeVisible();
  await expect(page).not.toHaveURL(/[?&]stats=/);
  expect(away).toEqual([]);
});

test('a game only on this device says why it has no numbers', async ({ page }) => {
  await seed(page, 'local', []);
  await page.goto(`/?create=1&stats=${GAME}`);
  const empty = page.getByTestId('stats-empty');
  await expect(empty).toHaveAttribute('data-reason', 'device');
  await expect(empty).toContainText('Only on this device so far');
  await expect(page.getByTestId('stats-funnel')).toHaveCount(0);
  // Only my_game_stats for this game (React's development StrictMode asks twice on mount; the first answer is dropped).
  expect(new Set((await page.evaluate(() => window.__statsCalls ?? [])).map((c) => JSON.stringify(c)))).toEqual(new Set([JSON.stringify({ fn: 'my_game_stats', args: { p_id: GAME } })]));
});

test('a request that fails says so, and Try again asks once more', async ({ page }) => {
  await seed(page, 'review', 'fail');
  await page.goto(`${WEB_ORIGIN}/?create=1&stats=${GAME}`);
  await expect(page.getByTestId('stats-failed')).toContainText('The numbers could not be loaded');
  const before = await page.evaluate(() => window.__statsCalls?.length ?? 0);
  await page.getByTestId('stats-retry').click();
  await expect.poll(() => page.evaluate(() => window.__statsCalls?.length ?? 0)).toBe(before + 1);
  await expect(page.getByTestId('stats-failed')).toBeVisible();
});
