import { expect, test, type Page, type Route } from '@playwright/test';
import { GAMES_ORIGIN } from './playwright.config';
import { skipWelcome } from './helpers/welcome';

// v2.0 step 14d (`e2studi`), Studio's Publish and Copy to another game, on a phone. An account (the e2e's stand-in
// token `window.__sapPublishToken`, as publish.spec does; the publish function answered by `page.route`) names a Studio
// game and publishes it from the world's bar: Checking while the server checks (what goes is the DECK, v: 2 with no
// template, and the poster the device drew of its first card), then live (v2.0 step 15: in true words, "passed the checks",
// since no feed plays decks until the catalog step), and Studio's home says Ready. A title with another
// game's name is refused on the phone, naming it, before anything is sent; Fix it lands in Name it. Then a thing's tray
// copies the bee into another of the creator's Studio games, and that game opens with it on its first card.
// With `STUDIO_SHOTS=<dir>` the screens are saved there (the step's look check).

type PublishBody = { game?: { v?: number; id?: string; title?: string; template?: string; preview?: unknown; things?: Array<{ id: string }> }; poster?: unknown };
const READY_MS = 20_000;
const shots = process.env.STUDIO_SHOTS;
const shot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
};

async function signedIn(page: Page) {
  await page.addInitScript(() => {
    const at = '2026-11-23T10:00:00.000Z';
    localStorage.setItem('sap:guest', JSON.stringify({ id: 'e2e-guest-studio', createdAt: at }));
    localStorage.setItem('sap:account', JSON.stringify({ id: 'e2e-studio-account', createdAt: at, upgradedAt: at, formerGuestId: 'e2e-guest-studio', name: 'Robin', band: 'adult', handle: 'robin_r', avatar: 'star-pink' }));
    (window as unknown as { __sapPublishToken?: string }).__sapPublishToken = 'e2e-token';
  });
}

/** Answers the publish function with `answer` once released; records what was sent. */
async function holdPublish(page: Page, answer: (body: PublishBody) => Record<string, unknown>) {
  const sent: PublishBody[] = [];
  let release: () => void = () => undefined;
  const gate = new Promise<void>((resolve) => (release = resolve));
  await page.route('**/api/games/publish', async (route: Route) => {
    const body = route.request().postDataJSON() as PublishBody;
    sent.push(body);
    await gate;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(answer(body)) });
  });
  return { sent, release: () => release() };
}

/** A starter's game in Studio's world, its first frame drawn and held. */
async function openStarter(page: Page, starter: string) {
  await page.goto(`/?create=1&studio=1&start=${starter}&debug=1`);
  // (The first page of a run waits for the dev server to build Studio's chunk.)
  await expect(page.getByTestId('studio-world')).toBeVisible({ timeout: READY_MS });
  await expect(page.locator('[data-testid="studio-preview"] [data-testid="game-host"]')).toHaveAttribute('data-state', 'paused', { timeout: READY_MS });
  expect(page.frames().some((f) => f.url().startsWith(`${GAMES_ORIGIN}/play/`))).toBe(true);
  return new URL(page.url()).searchParams.get('deck') ?? '';
}

test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
  await signedIn(page);
});

test('Studio’s Publish: a name of another game refused on the phone, then Checking with the deck and its poster sent, live, Ready on Studio’s home', async ({ page }) => {
  test.setTimeout(120_000);
  const server = await holdPublish(page, (body) => ({ verdict: 'live', id: body.game?.id, creator: 'robin_r', publishedAt: '2026-11-26T12:00:00Z', poster: `creator/${body.game?.id}/poster.0123abcd.webp` }));
  const id = await openStarter(page, 'run-hop');
  expect(id).toMatch(/^s-[a-z0-9]{10}$/);
  // The bar: the pink Play it beside the cream Publish.
  await expect(page.getByTestId('studio-play')).toBeVisible();
  await expect(page.getByTestId('studio-publish')).toHaveText('Publish');

  // Name it: another game's name, refused on the phone before anything is sent.
  const name = page.getByTestId('studio-name');
  await name.fill('Fl4ppy Bird 2');
  await page.getByTestId('studio-publish').click();
  const state = page.getByTestId('studio-publish-state');
  await expect(state).toHaveAttribute('data-state', 'refused');
  await expect(state).toHaveAttribute('data-name', 'Flappy Bird');
  await expect(state).toContainText('Flappy Bird is the name of a game by .GEARS: pick your own name.');
  expect(server.sent).toHaveLength(0);
  await page.getByTestId('studio-publish-fix').click();
  await expect(name).toBeFocused();
  await shot(page, 'studio-14d-1-refused-name');

  // Our own name: Checking while the server checks.
  await name.fill('Pond Hop');
  await page.getByTestId('studio-publish').scrollIntoViewIfNeeded();
  await page.getByTestId('studio-publish').click();
  await expect(state).toHaveAttribute('data-state', 'checking');
  await expect(page.getByTestId('studio-publish')).toHaveText('Checking…');
  await expect(page.getByTestId('studio-publish')).toHaveAttribute('aria-disabled', 'true');
  await expect.poll(() => server.sent.length).toBe(1);
  await shot(page, 'studio-14d-2-checking');
  // What went: the deck itself (v: 2, no template, no preview) under its Studio id, and the poster of its first card.
  const body = server.sent[0]!;
  expect(body.game).toMatchObject({ v: 2, id, title: 'Pond Hop' });
  expect(body.game?.template).toBeUndefined();
  expect(body.game?.preview).toBeUndefined();
  expect(typeof body.poster === 'string' && /^data:image\/(webp|png);base64,/.test(body.poster)).toBe(true);
  expect((body.poster as string).length).toBeGreaterThan(2000);

  // Live: in true words (v2.0 step 15), it passed the checks and waits for Studio games to open to players.
  server.release();
  await expect(state).toHaveText('Pond Hop passed the checks. It’s saved for when Studio games open to players.');
  await expect(page.getByTestId('studio-publish')).toHaveText('Publish');
  await shot(page, 'studio-14d-3-live');

  // Studio's home: the row says Ready (v2.0 step 15: was Live).
  await page.goto('/?create=1&studio=1&debug=1');
  const row = page.locator(`[data-studio="${id}"]`);
  await expect(row).toHaveAttribute('data-state', 'live');
  await expect(row.getByTestId('studio-row-state')).toHaveText('Ready');
  await shot(page, 'studio-14d-4-home-live');
});

test('a refusal by the server: the calm reason under Publish, still a draft, Not published on Studio’s home', async ({ page }) => {
  test.setTimeout(90_000);
  const server = await holdPublish(page, () => ({ verdict: 'refused', reason: 'words' }));
  const id = await openStarter(page, 'run-hop');
  await page.getByTestId('studio-publish').click();
  await expect(page.getByTestId('studio-publish-state')).toHaveAttribute('data-state', 'checking');
  server.release();
  const state = page.getByTestId('studio-publish-state');
  await expect(state).toHaveAttribute('data-state', 'refused');
  await expect(state).toHaveAttribute('data-reason', 'words');
  await expect(state).toContainText('Some of the words can’t be used. Change them and publish again.');
  await page.goto('/?create=1&studio=1&debug=1');
  await expect(page.locator(`[data-studio="${id}"] [data-testid="studio-row-state"]`)).toHaveText('Not published');
});

test('Copy to another game: the bee of one Studio game into another, which opens with it on its first card', async ({ page }) => {
  test.setTimeout(120_000);
  // Two Studio games on the device: a Run one, then an Arena one.
  const target = await openStarter(page, 'run-hop');
  const source = await openStarter(page, 'arena-swarm');
  expect(source).not.toBe(target);

  // The bee's tray, then Copy to another game.
  await page.locator('[data-testid="studio-thing"][data-thing="bee"]').click();
  await expect(page.getByTestId('tray-sheet')).toHaveAttribute('data-thing', 'bee');
  await page.getByTestId('tray-copy').click();
  const sheet = page.getByTestId('copy-sheet');
  await expect(sheet).toHaveAttribute('data-thing', 'bee');
  await expect(sheet.getByRole('heading')).toHaveText('Copy Bee to another game');
  await expect(sheet.getByTestId('copy-game')).toHaveCount(1);
  await shot(page, 'studio-14d-5-copy-sheet');
  await sheet.locator(`[data-testid="copy-game"][data-game="${target}"]`).click();
  await expect(page.getByTestId('copy-done')).toContainText('Bee is in Frog Hop now, on its first card.');
  await shot(page, 'studio-14d-6-copied');

  // Kept on the device: the other game has the bee on its first card; this one is unchanged.
  const decks = await page.evaluate(() => {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i) ?? '';
      if (key.startsWith('sap:studio:')) return (JSON.parse(localStorage.getItem(key) ?? '{}') as { decks: Array<{ id: string; deck: { things: Array<{ id: string }>; cards: Array<{ put: Array<{ of: string }> }> } }> }).decks;
    }
    return [];
  });
  const into = decks.find((d) => d.id === target)?.deck;
  expect(into?.things.map((t) => t.id)).toContain('bee');
  expect(into?.cards[0]?.put.some((p) => p.of === 'bee')).toBe(true);
  expect(decks.find((d) => d.id === source)?.deck.things.filter((t) => t.id === 'bee')).toHaveLength(1);

  // Open it: that game's world, with the bee to tap.
  await page.getByTestId('copy-open').click();
  await expect(page.getByTestId('studio-world')).toHaveAttribute('data-deck', target);
  await expect(page.locator('[data-testid="studio-thing"][data-thing="bee"]')).toBeVisible();
  await expect(page.locator('[data-testid="studio-preview"] [data-testid="game-host"]')).toHaveAttribute('data-state', 'paused', { timeout: READY_MS });
  await shot(page, 'studio-14d-7-opened');
});

// v2.0 step 29 (`xovyv8y`): a custom dial past its cap (a hand-edited deck: Studio's slider stops at the ends) is refused
// on the phone in the dial's words, nothing sent; the game still plays, at the clamp. `STEP29_SHOTS=<dir>` saves the screen.
test('Publish refuses a custom dial past its cap in the dial’s words; the world still plays it', async ({ page }) => {
  test.setTimeout(120_000);
  const server = await holdPublish(page, () => ({ verdict: 'live' }));
  const id = await openStarter(page, 'run-hop');
  // The deck on the device gets Gravity 4x by hand (past the 3x cap), then Studio opens it again.
  await page.evaluate((deckId) => {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i) ?? '';
      if (!key.startsWith('sap:studio:')) continue;
      const record = JSON.parse(localStorage.getItem(key) ?? '{}') as { decks?: Array<{ id: string; deck: { dials?: Record<string, unknown> } }> };
      const draft = record.decks?.find((d) => d.id === deckId);
      if (!draft) continue;
      draft.deck.dials = { ...(draft.deck.dials ?? {}), gravity: 'heavy', gravityX: 4 };
      localStorage.setItem(key, JSON.stringify(record));
    }
  }, id);
  await page.reload();
  await expect(page.getByTestId('studio-world')).toBeVisible({ timeout: READY_MS });
  await expect(page.locator('[data-testid="studio-preview"] [data-testid="game-host"]')).toHaveAttribute('data-state', 'paused', { timeout: READY_MS });
  // The dials show it as the capped "Your own · 3x" (what the game plays at).
  await page.getByTestId('studio-feel').click();
  await expect(page.getByTestId('dials-sheet').locator('[data-dial="gravity"] [data-testid="dial-custom"]')).toHaveText('Your own · 3x');
  await page.getByTestId('dials-close').click();
  await page.getByTestId('studio-publish').click();
  const state = page.getByTestId('studio-publish-state');
  await expect(state).toHaveAttribute('data-state', 'refused');
  await expect(state).toContainText('Gravity goes from 0x to 3x: 4x plays at 3x.');
  expect(server.sent).toHaveLength(0);
  if (process.env.STEP29_SHOTS) await page.screenshot({ path: `${process.env.STEP29_SHOTS}/step29-5-clamp-word.png` });
});
