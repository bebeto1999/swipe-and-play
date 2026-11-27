import { expect, test, type Page } from '@playwright/test';
import { skipWelcome } from './helpers/welcome';

// v2.0 step 22 (`e2remix`, part 22b): a brick from the shelf remixed, on a phone. The shelf's seed (`&shelf=seed`, with
// `&remixseed=brick`: ada's remix of kofi's bee and nora's coin that says no remix; the stand-in shelf for everyone with no
// server) lists a remixed brick with its chain of credit; Remix on kofi's bee drops it into the game and opens Make a brick
// on it, credited ("Remix of Buzzing bee by kofi"); closed and reopened, the remix is still there; put on the shelf, the
// brick carries its chain; nora's coin keeps its Remix dimmed and says why. With `STEP22_SHOTS=<dir>` the screens are saved.

const READY_MS = 20_000;
const shots = process.env.STEP22_SHOTS;
const shot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
};

test.beforeEach(async ({ page }) => skipWelcome(page));

test('a shelf brick remixed: credited on the shelf, opened in the game, made again as a remix with its chain; one that says no stays shut', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/?create=1&studio=1&deck=seed-arena-swarm&shelf=seed&remixseed=brick&debug=1');
  await expect(page.getByTestId('studio-world')).toBeVisible({ timeout: READY_MS });
  // (The shelf's seed opens Drop in a brick at once.)
  const sheet = page.getByTestId('shelf-sheet');
  await expect(sheet).toBeVisible();
  await expect(sheet.getByTestId('shelf-everyone')).toHaveAttribute('data-state', 'ready', { timeout: READY_MS });
  const ada = sheet.locator('[data-testid="shelf-item"][data-brick="b-seedada001"]');
  await expect(ada.getByTestId('shelf-remix-credit')).toContainText('Remix of Buzzing bee by kofi');
  await shot(page, 'step22-shelf-remixed-brick');

  // nora's coin says no remix: Remix dimmed, a tap says why.
  const nora = sheet.locator('[data-testid="shelf-item"][data-brick="b-seednora01"]');
  await expect(nora.getByTestId('shelf-remix')).toHaveAttribute('aria-disabled', 'true');
  await nora.getByTestId('shelf-remix').dispatchEvent('click');
  await expect(nora.getByTestId('shelf-remix-no')).toContainText('can’t be remixed');

  // Remix kofi's bee: in the game, Make a brick on it, credited.
  const kofi = sheet.locator('[data-testid="shelf-item"][data-brick="b-seedswarm01"]');
  await kofi.getByTestId('shelf-remix').click();
  const maker = page.getByTestId('brick-sheet');
  await expect(maker).toBeVisible();
  await expect(maker.getByTestId('brick-remix-credit')).toContainText('Remix of Buzzing bee by kofi');
  await expect(maker.locator('[data-testid="brick-thing"][aria-pressed="true"]')).not.toHaveCount(0);
  await shot(page, 'step22-brick-remix');

  // Closed and opened again (after a change in the world), still a remix.
  await page.getByTestId('brick-close').click();
  await expect(page.getByTestId('brick-remixing')).toContainText('Remixing Buzzing bee by kofi');
  await page.getByTestId('brick-make').click();
  await expect(page.getByTestId('brick-remix-credit')).toContainText('Remix of Buzzing bee by kofi');
  await page.getByTestId('brick-name').fill('Bee storm');
  await page.getByTestId('brick-remix-flag').locator('[data-key="no"]').click();
  await page.getByTestId('brick-put').click();
  await expect(page.getByTestId('brick-made')).toBeVisible();
  const kept = await page.evaluate(() => {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i) ?? '';
      if (!key.startsWith('sap:bricks:')) continue;
      const shelf = JSON.parse(localStorage.getItem(key) ?? '{}') as { bricks?: Array<{ brick: { title: string; remix?: unknown; noRemix?: boolean } }> };
      const made = shelf.bricks?.find((b) => b.brick.title === 'Bee storm');
      if (made) return made.brick;
    }
    return null;
  });
  expect(kept).toMatchObject({ noRemix: true, remix: { of: 'b-seedswarm01', chain: [{ id: 'b-seedswarm01', creator: 'kofi', title: 'Buzzing bee' }] } });
  await page.getByTestId('brick-done').click();
  await expect(page.getByTestId('brick-remixing')).toHaveCount(0);
});
