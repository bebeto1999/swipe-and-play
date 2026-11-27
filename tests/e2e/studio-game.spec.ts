import { expect, test, type Page } from '@playwright/test';
import { GAMES_ORIGIN } from './playwright.config';
import { skipWelcome } from './helpers/welcome';

// v2.0 step 21 (`e2progr`), the game's own sheets on Studio's world, on a phone: Progress (the progression stickers as feel-word
// pills, each one edit kept on the device, the reading under them) and, since 21b, the Studio tier (free during the beta: every
// Studio game is at it, 50 cards and 200 things, the creator's own art, soft shadows on a dark card with a light). With
// `STEP21_SHOTS=<dir>` the screens are saved there.

const READY_MS = 20_000;
const SHOTS = process.env.STEP21_SHOTS;
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/step21-${name}.png` });
};

type Stored = { id: string; deck: { progress?: unknown; daily?: boolean; tier?: string } };
const storedDeck = (page: Page, id: string) =>
  page.evaluate((deck) => {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i) ?? '';
      if (key.startsWith('sap:studio:')) return (JSON.parse(localStorage.getItem(key) ?? '{}') as { decks: Stored[] }).decks.find((d) => d.id === deck)?.deck ?? null;
    }
    return null;
  }, id);

/** A starter's game in Studio's world, its first frame drawn and held. */
async function openStarter(page: Page, starter: string) {
  await page.goto(`/?create=1&studio=1&start=${starter}&debug=1`);
  await expect(page.getByTestId('studio-world')).toBeVisible({ timeout: READY_MS });
  await expect(page.locator('[data-testid="studio-preview"] [data-testid="game-host"]')).toHaveAttribute('data-state', 'paused', { timeout: READY_MS });
  expect(page.frames().some((f) => f.url().startsWith(`${GAMES_ORIGIN}/play/`))).toBe(true);
  return new URL(page.url()).searchParams.get('deck') ?? '';
}

test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
});

test('Progress: a best run, levels and an unlock, one edit each, read in plain words and kept', async ({ page }) => {
  test.setTimeout(90_000);
  const id = await openStarter(page, 'mixed-frog');
  await page.getByTestId('studio-progress').click();
  const sheet = page.getByTestId('progress-sheet');
  await expect(sheet).toBeVisible();
  await expect(sheet.getByTestId('progress-reads')).toHaveText('Reads as: Nothing is kept: every game starts the same.');
  const pill = (row: string, key: string) => sheet.locator(`[data-testid="progress-row"][data-row="${row}"] [data-testid="progress-pill"][data-key="${key}"]`);
  await pill('best', 'homework').click();
  await expect(pill('best', 'homework')).toHaveAttribute('aria-pressed', 'true');
  await pill('levels', 'on').click();
  await expect(pill('levels', 'on')).toHaveAttribute('aria-pressed', 'true');
  // An unlock: a thing's chip, then when it comes.
  const thing = sheet.getByTestId('progress-thing').first();
  const name = (await thing.textContent())?.trim() ?? '';
  await thing.click();
  await sheet.locator('[data-testid="progress-when-pill"][data-key="level-3"]').click();
  await expect(sheet.locator('[data-testid="progress-when-pill"][data-key="level-3"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(sheet.getByTestId('progress-reads')).toContainText('Keeps your best homework eaten.');
  await expect(sheet.getByTestId('progress-reads')).toContainText('Every card is a level (4 in all)');
  await expect(sheet.getByTestId('progress-reads')).toContainText(`comes at level 3.`);
  expect(name.length).toBeGreaterThan(0);
  const deck = await storedDeck(page, id);
  expect(deck?.progress).toMatchObject({ best: 'homework', levels: true, unlocks: [{ level: 3 }] });
  await sheet.evaluate((el) => void (el.scrollTop = 0));
  await shot(page, 'studio-progress');
  await sheet.evaluate((el) => void (el.scrollTop = el.scrollHeight));
  await shot(page, 'studio-progress-unlock');
  // Undo walks the last pick back (one edit each).
  await page.getByTestId('progress-close').click();
  await page.getByTestId('studio-undo').click();
  expect((await storedDeck(page, id))?.progress).toEqual({ best: 'homework', levels: true });
});

test('the Studio tier: free during the beta, a Studio game at it, its caps and what this game uses', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/?create=1&studio=1&debug=1');
  await expect(page.getByTestId('studio-home-tier')).toHaveText('Studio tier: free during the beta.', { timeout: READY_MS });
  const id = await openStarter(page, 'mixed-frog');
  expect((await storedDeck(page, id))?.tier).toBe('studio');
  await page.getByTestId('studio-tier').click();
  const sheet = page.getByTestId('tier-sheet');
  await expect(sheet.getByTestId('tier-free')).toHaveText('Free for everyone during the beta.');
  await expect(sheet.getByTestId('tier-value')).toHaveText(['4 of 50', /^\d+ of 200$/, 'Drawn by you', 'On']);
  await expect(sheet).not.toContainText(/price|pay|buy/i);
  await sheet.evaluate((el) => void (el.scrollTop = 0));
  await shot(page, 'studio-tier');
  await page.getByTestId('tier-done').click();
  // Add a card says the tier's room.
  await page.getByTestId('deck-add').click();
  await expect(page.getByTestId('add-room')).toHaveText('4 of 50 cards');
});

test('the Studio tier casts soft shadows: the catalog’s Night Lantern as a Studio game, its world in the dark', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/?create=1&studio=1&start=catalog-night-lantern&catalog=v2&debug=1');
  await expect(page.getByTestId('studio-world')).toBeVisible({ timeout: READY_MS });
  await expect(page.locator('[data-testid="studio-preview"] [data-testid="game-host"]')).toHaveAttribute('data-state', 'paused', { timeout: READY_MS });
  const frame = page.frames().find((f) => f.url().startsWith(`${GAMES_ORIGIN}/play/`));
  if (!frame) throw new Error('no world frame');
  await expect.poll(() => frame.evaluate(() => (window as unknown as { __sapRuntime?: () => Record<string, unknown> }).__sapRuntime?.().shadows)).toBe(true);
  await page.getByTestId('studio-tier').click();
  await expect(page.locator('[data-testid="tier-row"][data-row="shadows"]')).toContainText('Lights cast soft shadows on this game’s dark cards.');
  await page.getByTestId('tier-done').click();
  await page.getByTestId('studio-world').scrollIntoViewIfNeeded();
  await shot(page, 'studio-tier-shadows');
});
