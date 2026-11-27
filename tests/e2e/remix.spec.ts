import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Locator, type Page, type Route } from '@playwright/test';
import { tap } from './helpers/gestures';
import { skipWelcome } from './helpers/welcome';

// v2.0 step 22 (`e2remix`), remix across games, on a phone, behind the catalog gate (`?catalog=v2` on the dev server). A
// card's Remix door opens Studio on the remixer's own copy of the game, credited ("Remix of Glow Road by Swipe And Play");
// published, it goes through the same publish function (the e2e answers it with `page.route`); a published Studio game
// from the server (the stand-in `window.__sapSocial`) plays in the feed with its chain of credit under the creator line; a
// game whose maker said no remix keeps the door dimmed and says why; This game's Remixes flag turns it on and off; the
// creator's stats count the remixes (the stand-in `window.__sapStatsRpc`). With `STEP22_SHOTS=<dir>` the screens are saved.

const READY_MS = 20_000;
const shots = process.env.STEP22_SHOTS;
const shot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
};
const CATALOG_V2 = path.resolve(__dirname, '../../apps/web/catalog-v2');
const glow = JSON.parse(readFileSync(path.join(CATALOG_V2, 'glow-road.json'), 'utf8')) as Record<string, unknown>;

/** A published Studio game as `creator_games` hands it out (its definition, the server's name and handle). */
function deckRow(id: string, title: string, handle: string, extra: Record<string, unknown>) {
  const definition = { ...glow, id, title, creator: handle, ...extra };
  return { id, template: 'deck-run', category: 'runner', title, creator: handle, creator_handle: handle, avatar: 'star-pink', moods: ['chill'], length: 'short', definition };
}
const MIRA = deckRow('s-mira000001', 'Moth Party', 'mira_m', { remix: { of: 's-kofi000001', chain: [{ id: 'glow-road', creator: 'Swipe And Play', title: 'Glow Road' }, { id: 's-kofi000001', creator: 'kofi', title: 'Moth Road' }] } });
const NORA = deckRow('s-nora000001', 'Nora’s Night Walk', 'nora_n', { noRemix: true });

async function setUp(page: Page) {
  await skipWelcome(page);
  await page.addInitScript((rows) => {
    const at = '2026-11-27T10:00:00.000Z';
    localStorage.setItem('sap:guest', JSON.stringify({ id: 'e2e-guest-remix', createdAt: at }));
    localStorage.setItem('sap:account', JSON.stringify({ id: 'e2e-remix-account', createdAt: at, upgradedAt: at, formerGuestId: 'e2e-guest-remix', name: 'Robin', band: 'adult', handle: 'robin_r', avatar: 'star-pink' }));
    const w = window as unknown as Record<string, unknown>;
    w.__sapPublishToken = 'e2e-token';
    w.__sapSocial = {
      creatorPage: async () => null,
      counts: async () => new Map(),
      scoreRank: async () => null,
      creatorGames: async () => rows,
      checkHandle: async () => null,
      setIdentity: async (handle: string, avatar: string) => ({ ok: true, handle, avatar }),
      myIdentity: async () => null,
    };
    // The creator's stats: a week and a month of numbers for the live remix, and its remixes counted.
    const buckets = [0, 1, 2, 3, 5, 10, 20, 30, 60];
    const upto = [1, 2, 3, 5, 10, 20, 30, 60, null];
    const statsRow = (game: string, days: number, n: number) => ({ game, title: 'Moth Lantern Road', status: 'published', days, since: '2026-11-27', impressions: 40 * n, preview_watches: 36 * n, preview_ratio: 0.5, plays: 24 * n, play_taps: 22 * n, play_rate: 0.55, holds: 9 * n, hold_rate: 0.4, replays: 5 * n, replay_rate: 0.2, quick_exits: 6 * n, quick_exit_rate: 0.25, played_returns: 3 * n, comebacks: n, comeback_rate: null, likes: 4 * n, saves: n, exits: buckets.map((from, i) => ({ from, to: upto[i], left: i === 3 ? 4 * n : n, over: n })), small_sample: false, min_sample: 20, counted_until: '2026-11-27T11:55:00Z' });
    w.__sapStatsRpc = async (fn: string, args?: { p_id?: string }) => {
      const game = args?.p_id ?? '';
      if (fn === 'my_game_remixes') return { game, remixes: 4, direct: 3 };
      if (fn === 'my_game_stats') return [statsRow(game, 7, 1), statsRow(game, 28, 3)];
      return [];
    };
  }, [MIRA, NORA]);
}

const activeCard = (page: Page) => page.locator('[data-active="true"] [data-testid="game-card"]');
const centreOf = async (locator: Locator) => {
  const box = await locator.boundingBox();
  if (!box) throw new Error('no box');
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
};
/** A finger tap on a control (a tap fires on release). */
const tapOn = async (page: Page, locator: Locator) => tap(page, await centreOf(locator));
const openCard = async (page: Page, id: string) => {
  await page.goto(`/?catalog=v2&g=${id}&variant=swipe`);
  await expect(page.locator('li[data-active="true"]')).toHaveAttribute('data-game', id, { timeout: READY_MS });
  const card = activeCard(page);
  await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_MS });
  return card;
};

test.beforeEach(async ({ page }) => setUp(page));

test('a catalog deck’s Remix door opens Studio on the remixer’s own credited copy; published through the same checks; its stats count remixes', async ({ page }) => {
  test.setTimeout(150_000);
  const sent: Array<{ game?: { id?: string; remix?: unknown; creator?: string } }> = [];
  await page.route('**/api/games/publish', async (route: Route) => {
    const body = route.request().postDataJSON() as (typeof sent)[number];
    sent.push(body);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ verdict: 'live', id: body.game?.id, creator: 'robin_r', publishedAt: '2026-11-27T12:00:00Z', poster: null }) });
  });
  const card = await openCard(page, 'glow-road');
  // v2.0 step 24: the door waits under the rail's More.
  await tapOn(page, card.getByTestId('rail-more'));
  const door = card.getByTestId('rail-remix');
  await expect(door).toHaveAttribute('data-remix', 'yes');
  await expect(door).toHaveText('Remix');
  await shot(page, 'step22-remix-door');

  await tapOn(page, door);
  const world = page.getByTestId('studio-world');
  await expect(world).toBeVisible({ timeout: READY_MS });
  const id = new URL(page.url()).searchParams.get('deck') ?? '';
  expect(id).toMatch(/^s-[a-z0-9]{10}$/);
  await expect(page.getByTestId('studio-remix-credit')).toContainText('Remix of Glow Road by Swipe And Play');
  await expect(page.locator('[data-testid="studio-preview"] [data-testid="game-host"]')).toHaveAttribute('data-state', 'paused', { timeout: READY_MS });
  await page.getByTestId('studio-remix').scrollIntoViewIfNeeded();
  await shot(page, 'step22-studio-remix');

  // Change it (a new name), then Publish: the deck goes with its chain of credit, by the remixer.
  await page.getByTestId('studio-name').fill('Moth Lantern Road');
  await page.getByTestId('studio-publish').click();
  await expect(page.getByTestId('studio-publish-state')).toContainText('Moth Lantern Road is live', { timeout: READY_MS });
  expect(sent).toHaveLength(1);
  expect(sent[0]?.game).toMatchObject({ id, remix: { of: 'glow-road', chain: [{ id: 'glow-road', creator: 'Swipe And Play', title: 'Glow Road' }] } });

  // The "no remix" flag under This game: one edit, and its line.
  const flag = page.getByTestId('studio-remix-flag');
  await flag.scrollIntoViewIfNeeded();
  await expect(flag).toHaveAttribute('data-no', 'false');
  await flag.locator('[data-key="no"]').click();
  await expect(flag).toHaveAttribute('data-no', 'true');
  await expect(page.getByTestId('studio-remix-flag-line')).toContainText('No one can remix it');
  await shot(page, 'step22-no-remix-flag');
  await flag.locator('[data-key="open"]').click();
  await expect(flag).toHaveAttribute('data-no', 'false');

  // Studio's home: the live game's Stats, with its remixes counted.
  await page.goto('/?create=1&studio=1');
  const row = page.locator(`[data-studio="${id}"]`);
  await expect(row.getByTestId('studio-row-stats')).toBeVisible({ timeout: READY_MS });
  await row.getByTestId('studio-row-stats').click();
  await expect(page.getByTestId('stats')).toBeVisible();
  await expect(page.getByTestId('stats-remixes-line')).toHaveText('4 games remix it, 3 of them straight from it.');
  await page.getByTestId('stats-remixes').scrollIntoViewIfNeeded();
  await shot(page, 'step22-stats-remixes');
});

test('a published remix plays in the feed with its chain of credit; remixed again, the chain grows', async ({ page }) => {
  test.setTimeout(120_000);
  const card = await openCard(page, 's-mira000001');
  const credit = card.getByTestId('card-remix');
  await expect(credit).toContainText('Remix of Moth Road by kofi');
  await expect(credit).toContainText('and 1 before');
  await expect(credit).toHaveAttribute('data-chain', '2');
  await expect(card.getByTestId('game-host')).toHaveAttribute('data-inline', 'true');
  await shot(page, 'step22-credit-chain');

  await tapOn(page, card.getByTestId('rail-more'));
  await tapOn(page, card.getByTestId('rail-remix'));
  await expect(page.getByTestId('studio-world')).toBeVisible({ timeout: READY_MS });
  await expect(page.getByTestId('studio-remix-credit')).toContainText('Remix of Moth Party by mira_m and 2 before');
});

test('a game whose maker said no remix: the door stays, dimmed, and says why; nothing opens', async ({ page }) => {
  test.setTimeout(90_000);
  const card = await openCard(page, 's-nora000001');
  await tapOn(page, card.getByTestId('rail-more'));
  const door = card.getByTestId('rail-remix');
  await expect(door).toHaveAttribute('data-remix', 'no');
  await expect(door).toHaveAttribute('aria-disabled', 'true');
  await tapOn(page, door);
  await expect(card.getByTestId('share-note')).toContainText('can’t be remixed');
  await shot(page, 'step22-no-remix-card');
  expect(new URL(page.url()).searchParams.get('create')).toBeNull();
});

test('with the gate off there is no Remix door and no published Studio game in the feed', async ({ page }) => {
  test.setTimeout(60_000);
  await page.goto('/?g=dune-dash&variant=swipe');
  await expect(page.locator('li[data-active="true"]')).toHaveAttribute('data-game', 'dune-dash', { timeout: READY_MS });
  await expect(activeCard(page).locator('.card__rail [data-action]')).toHaveCount(4);
  await activeCard(page).getByTestId('rail-more').click();
  await expect(activeCard(page).locator('.card__rail [data-action]')).toHaveCount(5);
  await expect(activeCard(page).getByTestId('rail-report')).toBeVisible();
  await expect(page.getByTestId('rail-remix')).toHaveCount(0);
  await expect(page.locator('li[data-game="s-mira000001"]')).toHaveCount(0);
});
