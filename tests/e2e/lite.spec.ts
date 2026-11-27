import { expect, test, type Page, type Route } from '@playwright/test';
import { tapToPlay } from './helpers/card';
import { GAMES_ORIGIN } from './playwright.config';
import { skipWelcome } from './helpers/welcome';

// v2.0 step 28 (`o875u25`, the Engine UI/UX canvas's L1 to L5): Lite as three questions, on a phone. New game on Create's
// root makes a Lite game (a Studio draft marked `lite`) and asks who's your hero (a pack picture worn at once, kept on the
// device), how does it play (the kind of game: the deck becomes that kind's starter with the hero, the look and the name
// carried; its knobs) and make it look yours (the sky, the pack, the name); then Play it once (the feed's own card on the
// v2 runtime) and the publish screen: a guest reads how to publish, an account publishes through the deck branch (Checking,
// live); Keep going in Studio and the ⋯ open the SAME game in Studio's world; a game Studio changed (a card added) opens in
// Lite again with its kind locked; a v1 Lite game still opens the old form. `STEP28_SHOTS=<dir>` saves the screens.

type PublishBody = { game?: { v?: number; id?: string; title?: string; template?: string; cards?: Array<{ kind: string }> }; poster?: unknown };
const READY_MS = 20_000;
const shots = process.env.STEP28_SHOTS;
const shot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
};

type StoredDraft = { id: string; lite?: { starter: string; version: number }; deck: { title: string; pack: string; dials?: Record<string, string>; noRemix?: boolean; cards: Array<{ id: string; kind: string }>; things: Array<{ id: string; look: { art: string }; control?: unknown[] }> } };
/** The Studio drafts on this device (Lite's games are among them), by id. */
const stored = (page: Page) =>
  page.evaluate(() => {
    const out: Record<string, unknown> = {};
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i) ?? '';
      if (!key.startsWith('sap:studio:')) continue;
      const record = JSON.parse(localStorage.getItem(key) ?? '{}') as { decks?: Array<{ id: string }> };
      for (const d of record.decks ?? []) out[d.id] = d;
    }
    return out as Record<string, StoredDraft>;
  });
const heroArt = (draft: StoredDraft | undefined) => {
  const first = draft?.deck.cards[0];
  const hero = draft?.deck.things.find((t) => (t.control?.length ?? 0) > 0);
  return `${first?.kind ?? '?'}:${hero?.id ?? '?'}:${hero?.look.art ?? '?'}`;
};

async function signedIn(page: Page) {
  await page.addInitScript(() => {
    const at = '2026-11-27T10:00:00.000Z';
    localStorage.setItem('sap:guest', JSON.stringify({ id: 'e2e-guest-lite', createdAt: at }));
    localStorage.setItem('sap:account', JSON.stringify({ id: 'e2e-lite-account', createdAt: at, upgradedAt: at, formerGuestId: 'e2e-guest-lite', name: 'Robin', band: 'adult', handle: 'robin_r', avatar: 'star-pink' }));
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

/** New game on the root: Lite's first question on a fresh game; its id. */
async function newGame(page: Page): Promise<string> {
  await page.goto('/?create=1&debug=1');
  await page.getByTestId('create-new').click();
  await expect(page.getByTestId('lite')).toHaveAttribute('data-step', 'hero', { timeout: READY_MS });
  const id = new URL(page.url()).searchParams.get('lite') ?? '';
  expect(id).toMatch(/^s-[a-z0-9]{10}$/);
  return id;
}
const liteQuery = (page: Page) => {
  const url = new URL(page.url());
  return `${url.searchParams.get('lite')}:${url.searchParams.get('q')}`;
};

test.use({ viewport: { width: 375, height: 812 } });

test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
});

test('the three questions: a hero from the pack, the kind swapped with the hero carried, its knobs; the sky, the look and the name; Play it once; a guest’s publish screen; the same game in Studio and back in Lite, locked', async ({ page }) => {
  test.setTimeout(240_000);
  await page.goto('/?create=1&debug=1');
  await expect(page.getByTestId('create-new')).toBeVisible();
  await shot(page, 'step28-root');
  const id = await newGame(page);
  expect((await stored(page))[id]?.lite).toEqual({ starter: 'run-hop', version: 1 });
  await expect(page.getByTestId('lite-step')).toHaveText(/Step 1 of 3/);
  // The game plays behind the sheet (the frame on the game origin, the v2 runtime).
  await expect(page.locator('[data-testid="lite-preview"] [data-testid="game-host"]')).toHaveAttribute('data-state', /playing|ready/, { timeout: READY_MS });
  expect(page.frames().some((f) => f.url().startsWith(`${GAMES_ORIGIN}/play/`))).toBe(true);
  await expect(page.getByTestId('lite-pack-row')).toHaveAttribute('data-state', 'ready', { timeout: READY_MS });
  await shot(page, 'step28-q1-hero');

  // Question 1: a pack picture on the frog, kept on the device.
  await page.locator('[data-testid="lite-pack-picture"][data-slot="enemy-1"]').click();
  await expect(page.locator('[data-testid="lite-pack-picture"][data-slot="enemy-1"]')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => heroArt((await stored(page))[id])).toBe('run:frog:pack:enemy-1');
  await page.getByTestId('lite-next').click();
  await expect(page.getByTestId('lite')).toHaveAttribute('data-step', 'play');
  expect(liteQuery(page)).toBe(`${id}:play`);

  // Question 2: a fresh game may change its kind; Aim's starter takes the game, the hero's picture rides along; its knobs.
  await expect(page.getByTestId('lite-kinds')).toHaveAttribute('data-locked', 'false');
  await expect(page.getByTestId('lite-kind')).toHaveCount(7);
  await expect(page.getByTestId('lite-knob').locator('..').locator('[data-testid="lite-knob"]')).toHaveCount(2);
  await shot(page, 'step28-q2-play');
  await page.locator('[data-testid="lite-kind"][data-kind="aim"]').click();
  await expect(page.locator('[data-testid="lite-kind"][data-kind="aim"]')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => heroArt((await stored(page))[id])).toBe('aim:ball:pack:enemy-1');
  await expect(page.locator('[data-testid="lite-knob"]')).toHaveCount(2);
  await expect(page.locator('[data-testid="lite-knob"][data-dial="gravity"]')).toBeVisible();
  await page.locator('[data-testid="lite-knob"][data-dial="gravity"] [data-word="heavy"]').click();
  await expect.poll(async () => (await stored(page))[id]?.deck.dials?.gravity).toBe('heavy');
  await page.getByTestId('lite-next').click();
  await expect(page.getByTestId('lite')).toHaveAttribute('data-step', 'look');

  // Question 3: the sky, a look, Shuffle the look, the name (the names check reads it).
  await page.locator('[data-testid="lite-sky"] [data-word="night"]').click();
  await expect.poll(async () => (await stored(page))[id]?.deck.dials?.timeOfDay).toBe('night');
  await expect(page.getByTestId('lite-looks')).toHaveAttribute('data-state', 'ready', { timeout: READY_MS });
  await page.locator('[data-testid="lite-look"][data-pack="reef"]').click();
  await expect.poll(async () => (await stored(page))[id]?.deck.pack).toBe('reef');
  await page.getByTestId('lite-shuffle').click();
  await expect.poll(async () => (await stored(page))[id]?.deck.pack).not.toBe('reef');
  const name = page.getByTestId('lite-name');
  await name.fill('Flappy Bird');
  await expect(page.getByTestId('lite-name-problem')).toContainText('Flappy Bird is the name of a game');
  await name.fill('Moth Road');
  await expect(page.getByTestId('lite-name-problem')).toHaveCount(0);
  await expect.poll(async () => (await stored(page))[id]?.deck.title).toBe('Moth Road');
  await shot(page, 'step28-q3-look');

  // Play it once: the feed's own card full-screen on the v2 runtime; a tap plays.
  await page.getByTestId('lite-next').click();
  await expect(page.getByTestId('lite-try')).toBeVisible();
  const card = page.locator('[data-testid="lite-player"] [data-testid="game-card"]');
  await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_MS * 2 });
  await tapToPlay(page, card);
  await expect(card).toHaveAttribute('data-phase', 'playing', { timeout: READY_MS });
  const frame = page.frames().find((f) => f.url().startsWith(`${GAMES_ORIGIN}/play/`) && f.url().includes('game=inline'));
  expect(frame).toBeTruthy();
  await expect(frame!.locator('body')).toHaveAttribute('data-runtime', 'v2');
  await shot(page, 'step28-play-once');

  // Mid-run the Back icon has faded with the card's chrome: Escape is the keyboard's way back (Back to your game), which lands on
  // the publish screen. A guest reads how to publish; no pink Publish.
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('lite-publish')).toHaveAttribute('data-signed-in', 'false');
  expect(liteQuery(page)).toBe(`${id}:publish`);
  await expect(page.getByTestId('lite-guest')).toBeVisible();
  await expect(page.getByTestId('lite-publish-btn')).toHaveCount(0);
  await expect(page.getByTestId('lite-card-title')).toHaveText('Moth Road');
  await page.locator('[data-testid="lite-remix"][data-key="no"]').click();
  await expect.poll(async () => (await stored(page))[id]?.deck.noRemix).toBe(true);
  await shot(page, 'step28-publish-guest');

  // Keep going in Studio: the SAME game (its id), in Studio's world; a card added there.
  await page.getByTestId('lite-studio').click();
  await expect(page.getByTestId('studio-world')).toHaveAttribute('data-deck', id, { timeout: READY_MS });
  await expect(page.locator('[data-testid="studio-preview"] [data-testid="game-host"]')).toHaveAttribute('data-state', 'paused', { timeout: READY_MS });
  await shot(page, 'step28-studio-same-game');
  await page.getByTestId('deck-add').click();
  await page.locator('[data-testid="add-sheet"] [data-kind="ask"]').click();
  await expect.poll(async () => (await stored(page))[id]?.deck.cards.map((c) => c.kind)).toEqual(['aim', 'ask']);

  // Back to the root: the game's row says Lite, opens Lite; question 2 keeps the kind, Studio's card kept.
  await page.getByTestId('sub-back').click();
  await expect(page.getByTestId('create-yours')).toBeVisible();
  const row = page.locator(`li[data-creation="${id}"]`);
  await expect(row).toHaveAttribute('data-kind', 'studio');
  await expect(row).toContainText('Lite: Aim → Ask');
  await row.getByTestId('creation-row').click();
  await expect(page.getByTestId('lite')).toHaveAttribute('data-step', 'hero');
  await page.getByTestId('lite-next').click();
  await expect(page.getByTestId('lite-kinds')).toHaveAttribute('data-locked', 'true');
  await expect(page.getByTestId('lite-kinds-line')).toContainText('keeps playing as Aim → Ask');
  await expect(page.locator('[data-testid="lite-kind"][data-kind="run"]')).toBeDisabled();
  await shot(page, 'step28-studio-changed-in-lite');
  expect((await stored(page))[id]?.deck.cards.map((c) => c.kind)).toEqual(['aim', 'ask']);

  // The ⋯ on a question screen: the same game in Studio.
  await page.getByTestId('lite-more').click();
  await expect(page.getByTestId('lite-more-band')).toBeVisible();
  await page.getByTestId('lite-studio').click();
  await expect(page.getByTestId('studio-world')).toHaveAttribute('data-deck', id, { timeout: READY_MS });
});

test('an account publishes from Lite through the deck branch: Checking with the deck sent, then live; Ready on the root', async ({ page }) => {
  test.setTimeout(180_000);
  await signedIn(page);
  const publish = await holdPublish(page, (body) => ({ verdict: 'live', state: 'live', poster: `creator/${body.game?.id}/poster.0123abcd.webp`, publishedAt: '2026-11-27T10:00:00.000Z' }));
  const id = await newGame(page);
  await page.getByTestId('lite-next').click();
  await page.getByTestId('lite-next').click();
  await page.getByTestId('lite-name').fill('Robin Hops');
  await expect.poll(async () => (await stored(page))[id]?.deck.title).toBe('Robin Hops');
  await page.getByTestId('lite-next').click();
  await expect(page.getByTestId('lite-try')).toBeVisible();
  await page.getByTestId('player-back').click();
  await expect(page.getByTestId('lite-publish')).toHaveAttribute('data-signed-in', 'true');
  await shot(page, 'step28-publish-account');
  await page.getByTestId('lite-publish-btn').click();
  await expect(page.getByTestId('lite-publish-state')).toHaveAttribute('data-state', 'checking', { timeout: READY_MS });
  await expect.poll(() => publish.sent.length, { timeout: READY_MS }).toBe(1);
  const sent = publish.sent[0]?.game;
  expect(sent?.v).toBe(2);
  expect(sent?.id).toBe(id);
  expect(sent?.title).toBe('Robin Hops');
  expect(sent?.template).toBeUndefined();
  expect(typeof publish.sent[0]?.poster).toBe('string');
  publish.release();
  await expect(page.getByTestId('lite-publish-state')).toHaveAttribute('data-state', 'live', { timeout: READY_MS });
  await expect(page.getByTestId('lite-publish-state')).toContainText('Robin Hops');
  await shot(page, 'step28-published');
  await page.goto('/?create=1&debug=1');
  const row = page.locator(`li[data-creation="${id}"]`);
  await expect(row.getByTestId('creation-state')).toHaveText('Ready');
});

test('a v1 Lite game still opens the old form (the classic templates under New game), and its row opens it again', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/?create=1&debug=1');
  await page.getByTestId('create-classic').click();
  await expect(page.getByTestId('template-pick')).toBeVisible();
  await page.locator('[data-testid="pick-template"][data-template="runner"]').click();
  await expect(page.getByTestId('create-editor')).toBeVisible({ timeout: READY_MS });
  await page.waitForTimeout(600);
  await shot(page, 'step28-v1-lite-editor');
  const id = new URL(page.url()).searchParams.get('draft') ?? '';
  expect(id).toMatch(/^c-/);
  await page.goto('/?create=1&debug=1');
  const row = page.locator(`li[data-creation="${id}"]`);
  await expect(row).toHaveAttribute('data-kind', 'lite');
  await row.getByTestId('creation-row').click();
  await expect(page.getByTestId('create-editor')).toBeVisible({ timeout: READY_MS });
  expect(new URL(page.url()).searchParams.get('draft')).toBe(id);
});
