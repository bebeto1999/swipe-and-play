import { expect, test, type Locator, type Page } from '@playwright/test';
import { MELDROP, POP_PARADE } from './helpers/games';
import { tap } from './helpers/gestures';
import { handOrder } from './helpers/order';
import { skipWelcome } from './helpers/welcome';

// v1.1 step 3 (`soccrtr`): creators are people, on a phone. A signed-in account (seeded as a sign-in leaves
// it: `sap:account`) picks its handle and avatar on the profile; every card's sticker carries the creator
// line (the house account "Swipe And Play" with its mark), which opens the creator page; Follow; real counts
// on the rail. The e2e runs without Supabase (dev servers with VITE_SUPABASE_OFF): the server's social calls
// are the dev-only stand-in `window.__sapSocial`, seeded by init script, which records what it was asked.
// The merge with mMiner (2026-12-08): the proof that a published creator game (an engine definition from the
// server, `creatorGames`, run inline in the engine player) appears in the feed went with the engine: the feed
// no longer asks for creator games. Afterglow (2026-12-07) renamed the avatar grounds (paper is cyan now).

const READY_BUDGET_MS = 10_000;
/** The house account's games on its page (the page shows a tile only for a game the catalog has). */
const HOUSE_GAMES = [POP_PARADE, MELDROP];

type SocialCall = [string, ...unknown[]];
declare global {
  interface Window {
    __crtrCalls?: SocialCall[];
  }
}

/** The stand-in server: a house page with counts, rail counts. */
async function stubSocial(page: Page) {
  await page.addInitScript(({ houseGames, counted }) => {
    const calls: SocialCall[] = [];
    window.__crtrCalls = calls;
    const pages: Record<string, unknown> = {
      swipeandplay: { handle: 'swipeandplay', name: 'Swipe And Play', avatar: 'mark', house: true, games: houseGames, plays: 1240, followers: 31, following: false },
    };
    (window as unknown as { __sapSocial: unknown }).__sapSocial = {
      creatorPage: async (handle: string) => (calls.push(['creatorPage', handle]), pages[handle] ?? null),
      counts: async (ids: string[]) => (calls.push(['counts', ...ids]), new Map(ids.includes(counted) ? [[counted, { plays: 40, likes: 1240, saves: 12 }]] : [])),
      scoreRank: async () => null,
      creatorGames: async () => (calls.push(['creatorGames']), []),
      checkHandle: async (handle: string) => (calls.push(['checkHandle', handle]), handle === 'taken_one' ? 'taken' : null),
      setIdentity: async (handle: string, avatar: string) => (calls.push(['setIdentity', handle, avatar]), { ok: true, handle, avatar }),
      myIdentity: async () => null,
    };
  }, { houseGames: HOUSE_GAMES.map((g) => ({ id: g.id, title: g.title })), counted: POP_PARADE.id });
}

/** The device's identity as a Google sign-in leaves it (the mocked session): an account of 16 and over. */
async function signedIn(page: Page) {
  await page.addInitScript(() => {
    const at = '2026-11-19T10:00:00.000Z';
    localStorage.setItem('sap:guest', JSON.stringify({ id: 'e2e-guest-creator', createdAt: at }));
    localStorage.setItem('sap:account', JSON.stringify({ id: 'e2e-creator-account', createdAt: at, upgradedAt: at, formerGuestId: 'e2e-guest-creator', name: 'Robin', band: 'adult' }));
  });
}

const activeCard = (page: Page) => page.locator('[data-active="true"] [data-testid="game-card"]');
const centreOf = async (locator: Locator) => {
  const box = await locator.boundingBox();
  if (!box) throw new Error('no box');
  return { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) };
};
const tapOn = async (page: Page, locator: Locator) => tap(page, await centreOf(locator));

test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
  await handOrder(page);
});

test('an account picks its handle and an avatar on the profile; the server is asked and the device keeps them', async ({ page }) => {
  await stubSocial(page);
  await signedIn(page);
  await page.goto('/?profile=1&variant=swipe');
  const row = page.getByTestId('profile-identity');
  await expect(row).toContainText('No handle yet');
  await row.getByTestId('identity-open').click();
  const sheet = page.getByTestId('identity-sheet');
  await expect(sheet).toBeVisible();
  const input = sheet.getByTestId('handle-input');
  await input.fill('taken_one');
  await expect(sheet.getByTestId('handle-problem')).toHaveText('Someone already has that handle. Try another.');
  await input.fill('Robin Plays');
  await expect(input).toHaveValue('robin_plays');
  await sheet.getByRole('radio', { name: 'Moon, cyan' }).click();
  await expect(sheet.getByRole('radio', { name: 'Moon, cyan' })).toHaveAttribute('aria-checked', 'true');
  await sheet.getByTestId('identity-save').click();
  await expect(sheet).toHaveCount(0);
  await expect(row).toContainText('@robin_plays');
  await expect(row.locator('[data-avatar="moon-paper"]')).toHaveCount(1);
  const calls = await page.evaluate(() => window.__crtrCalls ?? []);
  expect(calls).toContainEqual(['setIdentity', 'robin_plays', 'moon-paper']);
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('sap:account') ?? '{}') as { handle?: string; avatar?: string });
  expect(stored).toMatchObject({ handle: 'robin_plays', avatar: 'moon-paper' });
});

test('the card’s creator line opens the house account’s page (real counts, its games); Follow; Back returns to the card', async ({ page }) => {
  test.setTimeout(90_000);
  await stubSocial(page);
  await signedIn(page);
  await page.goto(`/?g=${POP_PARADE.id}&variant=swipe`);
  const card = activeCard(page);
  await expect(card).toHaveAttribute('data-phase', /preview|loading/, { timeout: READY_BUDGET_MS });
  const line = card.getByTestId('creator-line');
  await expect(line).toHaveAttribute('data-creator', 'swipeandplay');
  await expect(line.getByTestId('creator-link')).toHaveText('Swipe And Play');
  await expect(line.locator('[data-avatar="mark"]')).toHaveCount(1);
  // The rail's real counts (the stand-in server says 40 plays, 1,240 likes, 12 saves).
  await expect(card.locator('[data-action="like"]')).toHaveAttribute('data-count', '1240');
  await expect(card.locator('[data-action="like"]')).toContainText('1,240');

  await tapOn(page, line.getByTestId('creator-link'));
  const creatorPage = page.getByTestId('creator-page');
  await expect(creatorPage).toBeVisible();
  await expect(creatorPage).toHaveAttribute('data-handle', 'swipeandplay');
  expect(new URL(page.url()).searchParams.get('creator')).toBe('swipeandplay');
  await expect(creatorPage.getByRole('heading', { level: 2 })).toHaveText('Swipe And Play');
  await expect(creatorPage.getByTestId('creator-stats')).toContainText('31');
  await expect(creatorPage.getByTestId('creator-stats')).toContainText('1,240');
  await expect(creatorPage.getByTestId('tile')).toHaveCount(HOUSE_GAMES.length);
  await expect(creatorPage.getByTestId('creator-report')).toHaveCount(0);

  const follow = creatorPage.getByTestId('follow');
  await expect(follow).toHaveAttribute('aria-pressed', 'false');
  await follow.click();
  await expect(follow).toHaveAttribute('aria-pressed', 'true');
  await expect(follow).toContainText('Following');
  const follows = await page.evaluate(() => JSON.parse(localStorage.getItem('sap:follows:e2e-creator-account') ?? '{}') as { follows?: Record<string, number> });
  expect(Object.keys(follows.follows ?? {})).toEqual(['swipeandplay']);

  await page.goBack();
  await expect(creatorPage).toHaveCount(0);
  await expect(activeCard(page).getByTestId('creator-line').getByTestId('follow')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('li[data-active="true"]')).toHaveAttribute('data-game', POP_PARADE.id);
});
