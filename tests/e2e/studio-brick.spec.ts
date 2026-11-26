import { expect, test, type Page, type Route } from '@playwright/test';
import { GAMES_ORIGIN } from './playwright.config';
import { skipWelcome } from './helpers/welcome';

// v2.0 step 15 (`e2brick`), Brick Maker and the brick shelf, on a phone. A guest makes a brick of the Run starter's coin and
// its rule card in Studio's world, puts it on the shelf (kept on this device: a guest's never goes to the server), opens
// another Studio game and drops the brick in from the shelf: the coin lands on that game's card, renamed where it clashes,
// and the world plays it. An account (the e2e's stand-in token, the publish function answered by `page.route`) puts a brick
// on the shelf for everyone (what goes is `{brick}`, never a game), drops someone else's brick from the shelf for everyone
// (the stand-in rows `window.__sapBrickShelf`) with its credit, and publishes the game with that credit; the bar's line
// says, truly, that it passed the checks and waits for Studio games to open to players.
// With `STUDIO_SHOTS=<dir>` the screens are saved there (the step's look check).

const READY_MS = 20_000;
const shots = process.env.STUDIO_SHOTS;
const shot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
};

type Stored = { id: string; deck: { things: Array<{ id: string; name: string }>; cards: Array<{ put: Array<{ of: string }>; moments?: unknown[] }>; bricks?: unknown[] } };
const storedDecks = (page: Page) =>
  page.evaluate(() => {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i) ?? '';
      if (key.startsWith('sap:studio:')) return (JSON.parse(localStorage.getItem(key) ?? '{}') as { decks: Stored[] }).decks;
    }
    return [] as Stored[];
  });

/** A starter's game in Studio's world, its first frame drawn and held. */
async function openStarter(page: Page, starter: string) {
  await page.goto(`/?create=1&studio=1&start=${starter}&debug=1`);
  await expect(page.getByTestId('studio-world')).toBeVisible({ timeout: READY_MS });
  await expect(page.locator('[data-testid="studio-preview"] [data-testid="game-host"]')).toHaveAttribute('data-state', 'paused', { timeout: READY_MS });
  expect(page.frames().some((f) => f.url().startsWith(`${GAMES_ORIGIN}/play/`))).toBe(true);
  return new URL(page.url()).searchParams.get('deck') ?? '';
}

/** Brick Maker on the world: the things picked by id, the rule cards by index, its name, then Put it on the shelf. */
async function makeBrick(page: Page, things: string[], moments: number[], name: string) {
  await page.getByTestId('brick-make').click();
  const sheet = page.getByTestId('brick-sheet');
  await expect(sheet).toBeVisible();
  for (const id of things) await sheet.locator(`[data-testid="brick-thing"][data-thing="${id}"]`).click();
  for (const i of moments) await sheet.locator(`[data-testid="brick-moment"][data-index="${i}"]`).click();
  await sheet.getByTestId('brick-name').fill(name);
  return sheet;
}

test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
});

test('make → shelf → drop: a guest’s brick of the coin and its rule card, kept on this device, dropped into another game', async ({ page }) => {
  test.setTimeout(120_000);
  const target = await openStarter(page, 'arena-swarm');
  const source = await openStarter(page, 'run-hop');
  expect(source).not.toBe(target);

  // Make a brick: the coin, the rule card "when coins reach 3", a name.
  const sheet = await makeBrick(page, ['coin'], [1], 'Coin run');
  await expect(sheet.locator('[data-testid="brick-thing"][data-thing="coin"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(sheet.locator('[data-testid="brick-moment"][data-index="1"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(sheet.getByTestId('brick-reads')).toHaveText('Reads as: Coin, with 1 rule card.');
  await expect(sheet.getByTestId('brick-along')).toContainText('Comes along: Coins.');
  await shot(page, 'step15-1-brick-maker');
  await sheet.getByTestId('brick-put').click();
  await expect(sheet.getByTestId('brick-made')).toHaveText('Coin run is made. On your shelf on this device. It drops into any of your Studio games.');
  await shot(page, 'step15-2-brick-made');
  // The game it came from is unchanged.
  const before = (await storedDecks(page)).find((d) => d.id === source)?.deck;
  expect(before?.things.filter((t) => t.id.startsWith('coin'))).toHaveLength(1);

  // The other game: Drop in a brick.
  await page.goto(`/?create=1&studio=1&deck=${target}&debug=1`);
  await expect(page.locator('[data-testid="studio-preview"] [data-testid="game-host"]')).toHaveAttribute('data-state', 'paused', { timeout: READY_MS });
  await page.getByTestId('brick-drop').click();
  const shelf = page.getByTestId('shelf-sheet');
  await expect(shelf.getByRole('heading')).toHaveText('The brick shelf');
  const row = shelf.locator('[data-testid="shelf-brick"][data-from="yours"]');
  await expect(row).toHaveCount(1);
  await expect(row).toContainText('Coin run');
  await expect(row).toContainText('Coin, with 1 rule card · On this device');
  await expect(shelf.getByTestId('shelf-everyone')).toContainText('Bricks other people put on the shelf show up here.');
  await shot(page, 'step15-3-shelf');
  await row.click();
  await expect(shelf.getByTestId('shelf-dropped')).toHaveText('Coin run is in this game now, on its card.');
  await shot(page, 'step15-4-dropped');

  // Kept on the device: the coin on the Arena game's card with its rule card; no credit for one's own brick.
  const after = (await storedDecks(page)).find((d) => d.id === target)?.deck;
  const coin = after?.things.find((t) => t.name === 'Coin');
  expect(coin).toBeTruthy();
  expect(after?.cards[0]?.put.some((p) => p.of === coin?.id)).toBe(true);
  expect(after?.bricks).toBeUndefined();
  // The world plays the game with it: the frame is given the new deck and holds still on its first frame again.
  await shelf.getByTestId('shelf-done').click();
  await expect(page.locator(`[data-testid="studio-thing"][data-thing="${coin?.id}"]`)).toBeVisible();
  await expect(page.locator('[data-testid="studio-preview"] [data-testid="game-host"]')).toHaveAttribute('data-state', 'paused', { timeout: READY_MS });
  const frame = page.frames().find((f) => f.url().startsWith(`${GAMES_ORIGIN}/play/`));
  // (The runtime's own hit record of what it drew: the coin is among the parts.)
  const drawn = () =>
    frame?.evaluate((want) => ((window as unknown as { __sapParts?: () => Array<{ target: { kind: string; id?: string } }> }).__sapParts?.() ?? []).some((p) => p.target.kind === 'part' && p.target.id === want), coin?.id ?? '').catch(() => false);
  await expect.poll(drawn, { timeout: READY_MS }).toBe(true);
  await shot(page, 'step15-5-world-with-brick');
});

test('an account: a brick on the shelf for everyone ({brick} sent), someone else’s brick dropped in with its credit, the game published with it', async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => {
    const at = '2026-11-23T10:00:00.000Z';
    localStorage.setItem('sap:guest', JSON.stringify({ id: 'e2e-guest-brick', createdAt: at }));
    localStorage.setItem('sap:account', JSON.stringify({ id: 'e2e-brick-account', createdAt: at, upgradedAt: at, formerGuestId: 'e2e-guest-brick', name: 'Robin', band: 'adult', handle: 'robin_r', avatar: 'star-pink' }));
    const w = window as unknown as { __sapPublishToken?: string; __sapBrickShelf?: unknown };
    w.__sapPublishToken = 'e2e-token';
    w.__sapBrickShelf = [
      {
        id: 'b-kofibees01',
        title: 'Buzzing bee',
        creator: 'kofi',
        published_at: '2026-11-26T09:00:00Z',
        brick: { v: 2, brick: 'b-kofibees01', title: 'Buzzing bee', creator: 'kofi', things: [{ id: 'bee', name: 'Bee', look: { art: 'pack:enemy-1', size: 'small' }, body: { is: 'floats' } }], put: [{ of: 'bee', x: 220, y: 300 }] },
      },
    ];
  });
  const sent: Array<Record<string, unknown>> = [];
  await page.route('**/api/games/publish', async (route: Route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    sent.push(body);
    const id = body.brick ? (body.brick as { brick: string }).brick : (body.game as { id: string }).id;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ verdict: 'live', id, creator: 'robin_r', publishedAt: '2026-11-26T12:00:00Z', poster: null }) });
  });
  const id = await openStarter(page, 'run-hop');

  // A brick for everyone: what goes is the brick alone.
  const sheet = await makeBrick(page, ['block'], [], 'Block wall');
  await sheet.getByTestId('brick-put').click();
  await expect(sheet.getByTestId('brick-made')).toHaveAttribute('data-state', 'live');
  await expect(sheet.getByTestId('brick-made')).toHaveText('Block wall is on the shelf. Anyone building in Studio can drop it into a game, with your name on it.');
  expect(sent).toHaveLength(1);
  expect(sent[0]?.game).toBeUndefined();
  expect(sent[0]?.brick).toMatchObject({ v: 2, title: 'Block wall', things: [{ id: 'block', name: 'Block' }] });
  await shot(page, 'step15-6-brick-on-shelf');

  // The shelf for everyone: kofi's bee (not the creator's own, which is under Your bricks).
  await sheet.getByTestId('brick-see-shelf').click();
  const shelf = page.getByTestId('shelf-sheet');
  await expect(shelf.locator('[data-testid="shelf-brick"][data-from="yours"]')).toContainText('Block wall');
  await expect(shelf.locator('[data-testid="shelf-brick"][data-from="yours"]')).toContainText('On the shelf');
  const theirs = shelf.locator('[data-testid="shelf-brick"][data-from="shelf"]');
  await expect(theirs).toHaveCount(1);
  await expect(theirs).toContainText('Buzzing bee');
  await expect(theirs).toContainText('Bee · by kofi');
  await shot(page, 'step15-7-shelf-everyone');
  await theirs.click();
  await expect(shelf.getByTestId('shelf-dropped')).toHaveText('Buzzing bee is in this game now, on its card.');
  await shelf.getByTestId('shelf-done').click();
  await expect(page.getByTestId('brick-credits')).toHaveText('Made with Buzzing bee by kofi.');
  const deck = (await storedDecks(page)).find((d) => d.id === id)?.deck;
  expect(deck?.bricks).toEqual([{ id: 'b-kofibees01', title: 'Buzzing bee', creator: 'kofi' }]);
  expect(deck?.things.some((t) => t.id === 'bee')).toBe(true);
  await shot(page, 'step15-8-credit');

  // Publish the game with its credit: the deck goes with `bricks`; the bar says it truly.
  await page.getByTestId('studio-name').fill('Bee Hop');
  await page.getByTestId('studio-publish').click();
  await expect(page.getByTestId('studio-publish-state')).toHaveText('Bee Hop passed the checks. It’s saved for when Studio games open to players.', { timeout: READY_MS });
  const game = sent.find((b) => b.game)?.game as { bricks?: unknown } | undefined;
  expect(game?.bricks).toEqual([{ id: 'b-kofibees01', title: 'Buzzing bee', creator: 'kofi' }]);
  await page.getByTestId('studio-publish-state').scrollIntoViewIfNeeded();
  await shot(page, 'step15-9-live-line');
});
