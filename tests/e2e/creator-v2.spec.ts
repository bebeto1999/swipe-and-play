import { expect, test, type Page } from '@playwright/test';
import { GAMES_ORIGIN } from './playwright.config';
import { skipWelcome } from './helpers/welcome';

// v2.0 step 30 (`kq0kpj0`): the creator page, Activity and Settings for v2.0. The server's social calls are the dev-only
// stand-in `window.__sapSocial` (seeded by init script, as creators.spec does): a creator page with the scorecard's third
// figure (remixes) and Studio games (the lime Studio tag on their tiles, a remix line under a remixed one), a teen's page
// with no figure at all; Activity's "Your games" group above Challenges ("is live" from the device's live Studio deck,
// "@kofi remixed" and "@sam took the record" from the server), a teen account's rows without the record; Settings' Creator
// group first (the remix default lands on a new game's deck, "Open my games in Studio" turns a Lite row into Studio's).
// `STEP30_SHOTS=<dir>` saves the screens (`step30-*`).

const shots = process.env.STEP30_SHOTS;
const shot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
};
const READY_MS = 20_000;
const NOW = Date.UTC(2026, 10, 27, 12, 0, 0);

type Deck = Record<string, unknown>;
/** The Run fixture from the game origin (a valid deck for a Studio game the stand-in server sends). */
async function runDeck(page: Page): Promise<Deck> {
  const answer = await page.request.get(`${GAMES_ORIGIN}/dev/decks/run-hop.json`);
  return (await answer.json()) as Deck;
}

async function signedIn(page: Page, band: 'adult' | 'teen') {
  await page.addInitScript((b) => {
    const at = '2026-11-19T10:00:00.000Z';
    localStorage.setItem('sap:guest', JSON.stringify({ id: 'e2e-guest-c30', createdAt: at }));
    localStorage.setItem('sap:account', JSON.stringify({ id: 'e2e-account-c30', createdAt: at, upgradedAt: at, formerGuestId: 'e2e-guest-c30', name: 'Robin', band: b, handle: 'robin_r', avatar: 'star-pink' }));
  }, band);
}

/** A live Studio deck of the account's on this device (the publish function's live answer kept as the submission). */
async function liveStudioGame(page: Page, deck: Deck) {
  await page.addInitScript(
    ({ d, at }) => {
      const mine = { ...d, id: 'c-mine-live', title: 'Moth Road', creator: 'robin_r' };
      const record = { v: 1, decks: [{ id: 'c-mine-live', deck: mine, createdAt: at - 3 * 86_400_000, updatedAt: at - 2 * 86_400_000, from: { kind: 'starter', id: 'run-hop' }, submission: { state: 'live', at: at - 2 * 86_400_000 } }] };
      for (const owner of ['e2e-account-c30', 'e2e-guest-c30']) localStorage.setItem(`sap:studio:${owner}`, JSON.stringify(record));
    },
    { d: deck, at: NOW },
  );
}

async function stubSocial(page: Page, deck: Deck) {
  await page.addInitScript(
    ({ d, at }) => {
      const parent = { ...d, id: 'c-mia-run', title: 'Mia Run', creator: 'mia_plays' };
      const remix = { ...d, id: 'c-mia-remix', title: 'Mia Run Again', creator: 'mia_plays', remix: { of: 'puff-flyer', chain: [{ id: 'puff-flyer', creator: 'Swipe And Play', title: 'Puff Flyer' }] } };
      const row = (id: string, title: string, definition: unknown, handle: string) => ({ id, template: 'deck-run', category: 'runner', title, creator: handle, creator_handle: handle, avatar: 'star-pink', moods: [], length: 'short', definition, published_at: new Date(at - 86_400_000).toISOString() });
      const pages: Record<string, unknown> = {
        mia_plays: { handle: 'mia_plays', name: 'mia_plays', avatar: 'star-pink', house: false, games: [{ id: 'c-mia-remix', title: 'Mia Run Again' }, { id: 'c-mia-run', title: 'Mia Run' }], plays: 1240, followers: 31, remixes: 3, following: false },
        tia_teen: { handle: 'tia_teen', name: 'tia_teen', avatar: 'leaf-lime', house: false, games: [{ id: 'c-tia-run', title: 'Tia Run' }], plays: null, followers: null, remixes: null, following: false },
      };
      const rows = [row('c-mia-remix', 'Mia Run Again', remix, 'mia_plays'), row('c-mia-run', 'Mia Run', parent, 'mia_plays'), row('c-tia-run', 'Tia Run', { ...d, id: 'c-tia-run', title: 'Tia Run', creator: 'tia_teen' }, 'tia_teen')];
      (window as unknown as { __sapSocial: unknown }).__sapSocial = {
        creatorPage: async (handle: string) => pages[handle] ?? null,
        counts: async () => new Map(),
        scoreRank: async () => null,
        creatorGames: async (ids?: string[]) => (ids ? rows.filter((r) => ids.includes(r.id)) : rows),
        checkHandle: async () => null,
        setIdentity: async (handle: string, avatar: string) => ({ ok: true, handle, avatar }),
        myIdentity: async () => ({ handle: 'robin_r', avatar: 'star-pink' }),
        // The server's rows about the account's own game (the migration 20261127040000_creator_activity.sql).
        creatorActivity: async () => [
          { kind: 'record', game: 'c-mine-live', title: 'Moth Road', byHandle: 'sam_plays', score: 1240, at: at - 3_600_000 },
          { kind: 'remix', game: 'c-mine-live', title: 'Moth Road', remix: 'c-kofi-remix', remixTitle: 'Moth Road', byHandle: 'kofi', byName: 'kofi', at: at - 86_400_000 },
        ],
      };
    },
    { d: deck, at: NOW },
  );
}

test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
});

test('a creator page: the third figure (remixes), the Studio tag on the tiles, the remix line under a remixed game; a teen’s page has no figure', async ({ page }) => {
  const deck = await runDeck(page);
  await signedIn(page, 'adult');
  await stubSocial(page, deck);
  // (A published Studio game plays behind the catalog gate: the page opens with it on, as the gated deploy will.)
  await page.goto('/?creator=mia_plays&catalog=v2');
  const creator = page.getByTestId('creator-page');
  await expect(creator).toHaveAttribute('data-view', 'shown', { timeout: READY_MS });
  const stats = page.getByTestId('creator-stats');
  await expect(stats).toHaveAttribute('data-stats', '3');
  await expect(stats.locator('[data-stat="remixes"] dd')).toHaveText('3');
  await expect(stats.locator('[data-stat="remixes"] dt')).toHaveText('remixes');
  const tiles = page.getByTestId('tile');
  await expect(tiles).toHaveCount(2);
  await expect(tiles.nth(0)).toHaveAttribute('data-studio', 'true');
  await expect(tiles.nth(1)).toHaveAttribute('data-studio', 'true');
  await expect(tiles.nth(0).getByTestId('creator-tile-remix')).toHaveText('Remix of Puff Flyer by Swipe And Play');
  await expect(tiles.nth(1).getByTestId('creator-tile-remix')).toHaveCount(0);
  await shot(page, 'step30-creator-page');

  await page.goto('/?creator=tia_teen&catalog=v2');
  await expect(page.getByTestId('creator-page')).toHaveAttribute('data-view', 'shown', { timeout: READY_MS });
  await expect(page.getByTestId('creator-games')).toBeVisible();
  await expect(page.getByTestId('creator-stats')).toHaveCount(0);
  await expect(page.getByTestId('tile')).toHaveAttribute('data-studio', 'true');
  await shot(page, 'step30-teen-creator');
});

test('Activity’s "Your games" above Challenges: the record, the remix and the live rows for an account; a teen account’s rows without the record', async ({ page }) => {
  const deck = await runDeck(page);
  await signedIn(page, 'adult');
  await stubSocial(page, deck);
  await liveStudioGame(page, deck);
  await page.goto('/?activity=1');
  const mine = page.getByTestId('activity-mine');
  await expect(mine).toBeVisible({ timeout: READY_MS });
  const rows = mine.getByTestId('activity-mine-row');
  await expect(rows).toHaveCount(3, { timeout: READY_MS });
  const kinds = await mine.locator('li[data-kind]').evaluateAll((els) => els.map((el) => el.getAttribute('data-kind')));
  expect(kinds).toEqual(['record', 'remix', 'live']);
  await expect(rows.nth(0)).toContainText('@sam_plays took the record on Moth Road with 1,240.');
  await expect(rows.nth(1)).toContainText('@kofi remixed Moth Road.');
  await expect(rows.nth(2)).toContainText('Moth Road is live.');
  // Above Challenges (empty here: the sticker), the likes line under.
  const heads = await page.locator('[data-testid="activity"] h3').evaluateAll((els) => els.map((el) => el.textContent));
  expect(heads[0]).toBe('Your games');
  await shot(page, 'step30-activity-rows');
  // A row opens the game in the player.
  await rows.nth(2).click();
  await expect(page.getByTestId('activity-player')).toBeVisible();
  await page.getByRole('button', { name: 'Back to Activity' }).click();
  await expect(page.getByTestId('activity-player')).toHaveCount(0);
});

test('a 13-15 account: the remix and live rows, never a record row', async ({ page }) => {
  const deck = await runDeck(page);
  await signedIn(page, 'teen');
  await stubSocial(page, deck);
  await liveStudioGame(page, deck);
  await page.goto('/?activity=1');
  const mine = page.getByTestId('activity-mine');
  await expect(mine).toBeVisible({ timeout: READY_MS });
  await expect(mine.getByTestId('activity-mine-row')).toHaveCount(2, { timeout: READY_MS });
  const kinds = await mine.locator('li[data-kind]').evaluateAll((els) => els.map((el) => el.getAttribute('data-kind')));
  expect(kinds).toEqual(['remix', 'live']);
  await shot(page, 'step30-teen-activity');
});

test('Settings’ Creator group first: the remix default lands on a new game’s deck; Open my games in Studio turns a Lite row into Studio’s world', async ({ page }) => {
  await page.goto('/?settings=1');
  const creator = page.getByTestId('settings-creator');
  await expect(creator).toBeVisible();
  const heads = await page.locator('[data-testid="settings"] h3').evaluateAll((els) => els.map((el) => el.textContent));
  expect(heads[0]).toBe('Creator');
  await expect(page.getByTestId('setting-remixOpen')).toHaveAttribute('aria-checked', 'true');
  await expect(page.getByTestId('setting-openInStudio')).toHaveAttribute('aria-checked', 'false');
  await expect(page.getByTestId('settings-tier')).toHaveText('Studio tier: free for everyone during the beta.');
  await shot(page, 'step30-settings-creator');
  await page.getByTestId('setting-remixOpen').click();
  await expect(page.getByTestId('setting-remixOpen')).toHaveAttribute('aria-checked', 'false');

  // New game: Lite's three questions on a deck that starts with "No remix".
  await page.goto('/?create=1');
  await page.getByTestId('create-new').click();
  await expect(page.getByTestId('lite')).toBeVisible({ timeout: READY_MS });
  const id = new URL(page.url()).searchParams.get('lite') ?? '';
  expect(id).toMatch(/^s-/);
  const noRemix = await page.evaluate((deckId) => {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i) ?? '';
      if (!key.startsWith('sap:studio:')) continue;
      const record = JSON.parse(localStorage.getItem(key) ?? '{}') as { decks?: Array<{ id: string; deck: { noRemix?: boolean } }> };
      const draft = record.decks?.find((d) => d.id === deckId);
      if (draft) return draft.deck.noRemix ?? false;
    }
    return null;
  }, id);
  expect(noRemix).toBe(true);

  // Open my games in Studio: the Lite game's row opens Studio's world on the same game.
  await page.goto('/?settings=1');
  await page.getByTestId('setting-openInStudio').click();
  await expect(page.getByTestId('setting-openInStudio')).toHaveAttribute('aria-checked', 'true');
  await page.goto('/?create=1');
  const row = page.locator(`li[data-creation="${id}"]`);
  await expect(row).toBeVisible();
  await expect(row).not.toHaveAttribute('data-lite', 'true');
  await row.getByTestId('creation-row').click();
  await expect(page.getByTestId('studio-world')).toBeVisible({ timeout: READY_MS });
  expect(new URL(page.url()).searchParams.get('deck')).toBe(id);
});
