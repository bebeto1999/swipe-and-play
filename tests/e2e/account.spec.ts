import { expect, test, type Locator, type Page } from '@playwright/test';
import { tap } from './helpers/gestures';
import { skipWelcome } from './helpers/welcome';

// Accounts (step 24), on a phone, with Supabase OFF (the e2e's dev servers): the Sign in screen from the
// profile (what an account gives, the neutral age question, Continue with Google, Not now), the age gate
// (under 13: no account, the device remembers), and the gentle prompt after a saved game (once a session).
// The Google round trip itself needs the owner's Google test users: it is unit-tested on a mocked client
// (identity/account.test.ts) and tried by hand (docs/safety.md "Accounts and age"). Nothing here may
// leave the two dev origins: every request is recorded and checked.

const sheet = (page: Page) => page.getByRole('dialog', { name: 'Keep your games' });
const ageChip = (page: Page, label: string) => sheet(page).getByRole('group', { name: 'How old are you?' }).getByRole('button', { name: label });
const google = (page: Page) => sheet(page).getByTestId('sign-in-google');
const activeCard = (page: Page) => page.locator('[data-testid="game-card"][data-active="true"]');
const railButton = (scope: Locator, action: string) => scope.locator(`.card__rail [data-action="${action}"]`);
/**
 * A finger's tap on a control of the feed's card (v1.1 step 2): Playwright's click retries a control that
 * is still settling from the press before (its 1px press and hover nudge) with other scroll alignments,
 * and one of them (`block: start`) pages the snapping feed on: a real tap never scrolls.
 */
async function tapOn(page: Page, locator: Locator) {
  await expect(locator).toBeVisible();
  const box = await locator.boundingBox();
  if (!box) throw new Error('no box');
  await tap(page, { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) });
}

/** Every request the page makes, to prove nothing leaves localhost. */
function recordRequests(page: Page): string[] {
  const urls: string[] = [];
  page.on('request', (request) => urls.push(request.url()));
  return urls;
}
const offLocalhost = (urls: readonly string[]) => urls.filter((url) => !/^(https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/|data:|blob:)/.test(url));

async function openSignIn(page: Page) {
  await page.goto('/?profile=1');
  const signIn = page.getByTestId('profile').getByRole('button', { name: 'Sign in' });
  await signIn.click();
  await expect(sheet(page)).toBeVisible();
  return signIn;
}

test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
});

test('the Sign in screen: what an account gives, the age question, Continue with Google (nothing leaves the device here), Not now', async ({ page }) => {
  const requests = recordRequests(page);
  const signIn = await openSignIn(page);
  await expect(sheet(page)).toContainText('Your best scores and the games you played');
  await expect(sheet(page)).toContainText('guest id');
  await expect(page.getByRole('main')).toHaveAttribute('inert', '');
  await expect(sheet(page).getByRole('button', { name: 'Not now' })).toBeFocused();
  await expect(sheet(page)).not.toContainText(/phone/i);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'nothing sideways').toBe(true);

  // No age yet: the one action asks for it first.
  await expect(google(page)).toHaveAttribute('aria-disabled', 'true');
  await google(page).click({ force: true }); // aria-disabled: Playwright waits on it, the refused tap is the point
  await expect(sheet(page).getByRole('alert')).toHaveText('Pick your age first.');
  await ageChip(page, '16 or over').click();
  await expect(ageChip(page, '16 or over')).toHaveAttribute('aria-pressed', 'true');
  await expect(sheet(page).getByRole('alert')).toHaveCount(0);
  // Supabase is off in the e2e: sign-in says so plainly, and the player stays a guest.
  await google(page).click();
  await expect(sheet(page).getByRole('alert')).toHaveText('Signing in isn’t available here. You can keep playing as a guest.');
  await sheet(page).getByRole('button', { name: 'Not now' }).click();
  await expect(sheet(page)).toHaveCount(0);
  await expect(signIn).toBeFocused();
  await expect(page.getByTestId('profile-private')).toHaveText('Private, and kept on this device until you sign in.');
  expect(await page.evaluate(() => window.localStorage.getItem('sap:link')), 'no sign-in was started').toBeNull();
  expect(offLocalhost(requests), 'no request left the dev origins').toEqual([]);
});

test('under 13: no account, said plainly once; the device remembers it, so the screen says only that (a reload too)', async ({ page }) => {
  const requests = recordRequests(page);
  const signIn = await openSignIn(page);
  await ageChip(page, 'Under 13').click();
  await google(page).click();
  await expect(sheet(page).getByTestId('sign-in-under-13')).toHaveText('Accounts are for players 13 and over. Keep playing as a guest: your games and bests stay on this device.');
  await expect(sheet(page).getByRole('button', { name: 'Keep playing' })).toBeFocused();
  await sheet(page).getByRole('button', { name: 'Keep playing' }).click();
  await expect(sheet(page)).toHaveCount(0);

  await signIn.click();
  await expect(sheet(page).getByTestId('sign-in-under-13')).toBeVisible();
  await expect(sheet(page).getByRole('group', { name: 'How old are you?' }), 'no second try').toHaveCount(0);
  await page.keyboard.press('Escape');
  await expect(sheet(page)).toHaveCount(0);

  await page.reload();
  await page.getByTestId('profile').getByRole('button', { name: 'Sign in' }).click();
  await expect(sheet(page).getByTestId('sign-in-under-13')).toBeVisible();
  // Only the answer's time is kept, on this device: no band, no birthdate, nothing sent.
  const kept = await page.evaluate(() => JSON.parse(window.localStorage.getItem('sap:age-gate') ?? 'null') as Record<string, unknown> | null);
  expect(Object.keys(kept ?? {}).sort()).toEqual(['at', 'v']);
  expect(offLocalhost(requests)).toEqual([]);
});

test('a saved game offers, once a session, to keep your bests on any device: Not now, and it stays away', async ({ page }) => {
  const requests = recordRequests(page);
  await page.goto('/');
  const card = activeCard(page);
  await expect(card).toBeVisible();
  const prompt = page.getByTestId('sign-in-prompt');
  await expect(prompt).toHaveCount(0);
  await railButton(card, 'save').click();
  await expect(prompt).toBeVisible();
  await expect(prompt).toContainText('Keep your bests on any device');
  await expect(activeCard(page).getByTestId('sign-in-prompt'), 'at the top of the card that was saved, clear of every Back bar').toBeVisible();
  await prompt.getByRole('button', { name: 'Not now' }).click();
  await expect(prompt).toHaveCount(0);
  // Un-save and save again, and a reload in the same tab: no second prompt.
  await tapOn(page, railButton(activeCard(page), 'save'));
  await expect(railButton(activeCard(page), 'save')).toHaveAttribute('aria-pressed', 'false');
  await tapOn(page, railButton(activeCard(page), 'save'));
  await expect(railButton(activeCard(page), 'save')).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await tapOn(page, railButton(activeCard(page), 'save'));
  await expect(railButton(activeCard(page), 'save')).toHaveAttribute('aria-pressed', 'false');
  await tapOn(page, railButton(activeCard(page), 'save'));
  await expect(railButton(activeCard(page), 'save')).toHaveAttribute('aria-pressed', 'true');
  await expect(prompt).toHaveCount(0);
  expect(offLocalhost(requests)).toEqual([]);
});

test('the prompt’s Sign in opens the Sign in screen over the feed (the feed inert under it)', async ({ page }) => {
  await page.goto('/');
  const card = activeCard(page);
  await railButton(card, 'save').click();
  await page.getByTestId('sign-in-prompt').getByRole('button', { name: 'Sign in' }).click();
  await expect(sheet(page)).toBeVisible();
  await expect(page.getByTestId('sign-in-prompt')).toHaveCount(0);
  await expect(page.getByRole('main')).toHaveAttribute('inert', '');
  await sheet(page).getByRole('button', { name: 'Not now' }).click();
  await expect(sheet(page)).toHaveCount(0);
});
