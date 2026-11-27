import { expect, test, type Page, type Route } from '@playwright/test';
import { skipWelcome } from './helpers/welcome';

// v1.2 step 1 (`crpub01`): Publish is automatic after the checks. An account publishes from the editor: the
// device draws the poster from the game's own pictures, Publish shows Checking while the web origin's
// function checks the game (here answered by `page.route`: the e2e runs without Supabase, and the dev-only
// stand-in token `window.__sapPublishToken`, seeded by init script, sends Publish to the function as an
// account), then the feed opens on the game, live for everyone, and Your games says Live. A refused title
// says so calmly next to Publish, the game stays a draft, Fix puts the cursor in the title, and Your games
// says Not published with a Fix. v2.0 step 9: a title with another game's name is refused on the phone, naming
// the name, before anything is sent.

type PublishBody = { game?: { id?: string; title?: string; template?: string }; poster?: unknown };

/** The device's identity as a Google sign-in leaves it (the mocked session): an account of 16 and over, with a handle. */
async function signedIn(page: Page) {
  await page.addInitScript(() => {
    const at = '2026-11-23T10:00:00.000Z';
    localStorage.setItem('sap:guest', JSON.stringify({ id: 'e2e-guest-publish', createdAt: at }));
    localStorage.setItem('sap:account', JSON.stringify({ id: 'e2e-publish-account', createdAt: at, upgradedAt: at, formerGuestId: 'e2e-guest-publish', name: 'Robin', band: 'adult', handle: 'robin_r', avatar: 'star-pink' }));
    (window as unknown as { __sapPublishToken?: string }).__sapPublishToken = 'e2e-token';
  });
}

/** Answers the publish function with `answer` once the test lets it (`release`); records what was sent. */
async function holdPublish(page: Page, answer: (body: PublishBody) => Record<string, unknown>) {
  const sent: PublishBody[] = [];
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route('**/api/games/publish', async (route: Route) => {
    const body = route.request().postDataJSON() as PublishBody;
    sent.push(body);
    await gate;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answer(body)) });
  });
  return { sent, release: () => release() };
}

/** New game, the runner template, a name: the editor ready to publish. */
async function newRunner(page: Page, title: string) {
  await page.goto('/?create=1&debug=1');
  await page.getByTestId('create-classic').click();
  await page.locator('[data-testid="pick-template"][data-template="runner"]').click();
  await expect(page.getByTestId('create-editor')).toHaveAttribute('data-template', 'runner');
  await page.locator('[data-field="title"] input').fill(title);
  await expect(page.getByTestId('create-editor')).toHaveAttribute('data-valid', 'true');
  return new URL(page.url()).searchParams.get('draft') ?? '';
}

test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
  await signedIn(page);
});

test('an account publishes from the editor: Checking while the server checks, then live in the feed with its poster, and Live in Your games', async ({ page }) => {
  test.setTimeout(90_000);
  const server = await holdPublish(page, (body) => ({ verdict: 'live', id: body.game?.id, creator: 'robin_r', publishedAt: '2026-11-23T12:00:00Z', poster: `creator/${body.game?.id}/poster.0123abcd.webp` }));
  const id = await newRunner(page, 'Ice Dash');
  expect(id).toMatch(/^c-[a-z0-9]{10}$/);

  await page.getByTestId('publish').click();
  // Checking: the button says so and holds, the line under it says what is checked.
  await expect(page.getByTestId('publish-state')).toHaveAttribute('data-state', 'checking');
  await expect(page.getByTestId('publish')).toHaveText('Checking…');
  await expect(page.getByTestId('publish')).toHaveAttribute('aria-disabled', 'true');
  await expect.poll(() => server.sent.length).toBe(1);
  // What went: the game as the editor made it (library paths only) and the poster the device drew from it.
  const body = server.sent[0]!;
  expect(body.game).toMatchObject({ id, title: 'Ice Dash', template: 'runner' });
  expect(typeof body.poster === 'string' && /^data:image\/(webp|png);base64,/.test(body.poster)).toBe(true);

  // Live: the feed opens on the game, and the note says everyone can play it now.
  server.release();
  await expect(page.getByTestId('publish-note')).toHaveText('Ice Dash is live. Everyone can play it now.');
  await expect(page.getByTestId('feed')).toBeVisible();
  expect(new URL(page.url()).searchParams.get('g')).toBe(id);
  await expect(page.locator('li[data-index="0"]')).toHaveAttribute('data-game', id);
  // The card shows the poster it went live with (the device's own copy) under the live preview.
  await expect(page.locator('li[data-index="0"] [data-testid="game-card"]')).toHaveAttribute('data-poster', 'true');

  // Your games: Live, with its Stats.
  await page.goto('/?create=1&debug=1');
  const row = page.locator(`[data-creation="${id}"]`);
  await expect(row).toHaveAttribute('data-state', 'live');
  await expect(row.getByTestId('creation-state')).toHaveText('Live');
  // v2.0 step 27: See its stats sits under the row's ⋯.
  await row.getByTestId('creation-more').click();
  await expect(row.getByTestId('creation-stats')).toBeVisible();
});

test('v2.0 step 9: a title with another game’s name is refused on the phone, naming it, before anything is sent; our own name then publishes', async ({ page }) => {
  test.setTimeout(90_000);
  const server = await holdPublish(page, (body) => ({ verdict: 'live', id: body.game?.id, creator: 'robin_r', publishedAt: '2026-11-23T12:00:00Z', poster: `creator/${body.game?.id}/poster.0123abcd.webp` }));
  await newRunner(page, 'Fl4ppy Bird 2');
  await page.getByTestId('publish').click();

  const state = page.getByTestId('publish-state');
  await expect(state).toHaveAttribute('data-state', 'refused');
  await expect(state).toHaveAttribute('data-reason', 'title');
  await expect(state).toHaveAttribute('data-name', 'Flappy Bird');
  await expect(state).toContainText('Flappy Bird is the name of a game by .GEARS: pick your own name.');
  // Nothing went to the server, and the editor stays the editor with Publish ready.
  expect(server.sent.length).toBe(0);
  await expect(page.getByTestId('create-editor')).toBeVisible();
  await expect(page.getByTestId('publish')).toHaveText('Publish');
  // One tap to the title, a name of our own, and Publish goes to the server's checks.
  await page.getByTestId('publish-fix').click();
  await expect(page.locator('[data-field="title"] input')).toBeFocused();
  await page.locator('[data-field="title"] input').fill('Puff Flyer');
  await page.getByTestId('publish').click();
  await expect(page.getByTestId('publish-state')).toHaveAttribute('data-state', 'checking');
  await expect.poll(() => server.sent.length).toBe(1);
  expect(server.sent[0]?.game?.title).toBe('Puff Flyer');
  server.release();
  await expect(page.getByTestId('publish-note')).toHaveText('Puff Flyer is live. Everyone can play it now.');
});

test('a title the filter refuses: the calm reason next to Publish, still a draft, Fix to the title, Not published in Your games', async ({ page }) => {
  test.setTimeout(90_000);
  const server = await holdPublish(page, () => ({ verdict: 'refused', reason: 'title' }));
  const id = await newRunner(page, 'Add me on snapchat');
  await page.getByTestId('publish').click();
  await expect(page.getByTestId('publish-state')).toHaveAttribute('data-state', 'checking');
  server.release();

  const state = page.getByTestId('publish-state');
  await expect(state).toHaveAttribute('data-state', 'refused');
  await expect(state).toHaveAttribute('data-reason', 'title');
  await expect(state).toContainText('The title can’t be used. Change it and publish again.');
  // Still the editor, never the feed; Publish is Publish again.
  await expect(page.getByTestId('create-editor')).toBeVisible();
  await expect(page.getByTestId('publish')).toHaveText('Publish');
  await expect(page.getByTestId('publish-note')).toHaveText('');
  // One tap to the field.
  await page.getByTestId('publish-fix').click();
  await expect(page.locator('[data-field="title"] input')).toBeFocused();

  await page.goto('/?create=1&debug=1');
  const row = page.locator(`[data-creation="${id}"]`);
  await expect(row).toHaveAttribute('data-state', 'refused');
  await expect(row.getByTestId('creation-state')).toHaveText('Not published');
  await expect(row).toContainText('The title can’t be used.');
  await expect(row.getByTestId('creation-fix')).toBeVisible();
});
