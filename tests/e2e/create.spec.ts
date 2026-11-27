import { expect, test, type Frame, type Page } from '@playwright/test';
import { swipe } from './helpers/gestures';
import { tapToPlay } from './helpers/card';
import { GAMES_ORIGIN, WEB_ORIGIN } from './playwright.config';
import { skipWelcome } from './helpers/welcome';

// The game editor for casual creators (step 35), on a phone: from the profile's Create pill, New game,
// the three templates each with a live preview, Use Runner, then the editor generated from the manifest.
// Two pictures, one slider and a level are changed; the preview (the real engine player, handed the
// draft over the bridge: `/play/?game=inline` + `sap:game`) runs each change, read inside the frame
// through the player's `?debug=1` hooks (`__sapGame()`: the game it runs, its library paths resolved
// against the feed origin; `__sapGames`: how many games the page started). "Test on this phone" opens the
// draft full-screen like a feed card and plays it. Publish puts it in this device's feed (first, the page
// opens on it), by "a guest"; a vertical swipe over the editor-made game is the browser's and tells the
// game nothing (the input rule holds by construction), and a swipe up pages on. The e2e servers run without
// Supabase: the submission stays `local` (submit_game is proved by `npm run check:supabase`).

type CreateTouch = { type: string; defaultPrevented: boolean };
type InlineGame = { title: string; creator: string; assets: Record<string, string>; params: Record<string, unknown>; levels: Array<{ pattern: string }> };
declare global {
  interface Window {
    __createTouches: CreateTouch[];
    __sapGame?: () => InlineGame | null;
    __sapGames?: number;
  }
}

const inlineFrames = (page: Page): Frame[] => page.frames().filter((f) => f.url().startsWith(`${GAMES_ORIGIN}/play/`) && f.url().includes('game=inline'));
const gameIn = (frame: Frame) => frame.evaluate(() => window.__sapGame?.() ?? null);
const gamesStarted = (frame: Frame) => frame.evaluate(() => window.__sapGames ?? 0);

test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
  // Every touch in every frame, as it reached the window (the input rule's proof).
  await page.addInitScript(() => {
    window.__createTouches = [];
    for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) {
      window.addEventListener(type, (event) => window.__createTouches.push({ type: event.type, defaultPrevented: event.defaultPrevented }), { passive: true });
    }
  });
});

test('make a runner game: two pictures, a slider and a level changed with the preview following; test it on the phone; publish it into the feed, where the input rule holds', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/?profile=1&debug=1');

  // The Create place is the tab bar's + Create (v1.1 step 2; the profile's pill before).
  await page.getByTestId('tab-bar').getByRole('link', { name: 'Create', exact: true }).click(); // v1.1 step 2: the + Create tab
  await expect(page.getByTestId('create')).toBeVisible();
  // v2.0 step 27: no games yet, so the root opens on the starters (no empty list); Lite's templates are New game under them.
  await expect(page.getByTestId('create-starters')).toBeVisible();
  await expect(page.getByTestId('create-yours')).toHaveCount(0);
  await page.getByTestId('create-classic').click();

  // Five templates (v1.2 step 2 added quiz and story), each a live preview: the real player, playing its starter over the inline route.
  const pick = page.getByTestId('template-pick');
  await expect(pick.getByTestId('pick-template')).toHaveCount(5);
  await expect(pick.locator('[data-testid="game-host"][data-inline="true"]')).toHaveCount(5);
  await expect(pick.locator('[data-template="runner"] [data-testid="game-host"]')).toHaveAttribute('data-state', 'playing', { timeout: 15_000 });
  await pick.locator('[data-testid="pick-template"][data-template="runner"]').click();

  // The editor, its preview playing the starter draft.
  const editor = page.getByTestId('create-editor');
  await expect(editor).toHaveAttribute('data-template', 'runner');
  const host = page.locator('[data-testid="create-preview"] [data-testid="game-host"]');
  await expect(host).toHaveAttribute('data-state', 'playing', { timeout: 15_000 });
  await expect.poll(() => inlineFrames(page).length).toBe(1);
  const frame = inlineFrames(page)[0] as Frame;
  await expect.poll(async () => (await gameIn(frame))?.title).toBe('My runner game');
  const started = await gamesStarted(frame);
  const draftId = new URL(page.url()).searchParams.get('draft');
  expect(draftId).toMatch(/^c-[a-z0-9]{10}$/);

  // Two pictures from the library, one slider, one more level.
  await page.locator('[data-asset-slot="runner"][data-look="ice"]').click();
  await page.locator('[data-asset-slot="obstacle"][data-look="desert"]').click();
  await expect(page.locator('[data-asset-slot="runner"][data-look="ice"]')).toHaveAttribute('aria-pressed', 'true');
  const speed = page.locator('[data-field="params.speed"] input[type="range"]');
  await speed.focus();
  await speed.press('ArrowRight');
  await speed.press('ArrowRight');
  await expect(page.locator('[data-field="params.speed"] [data-testid="param-value"]')).toHaveText('7');
  await page.getByTestId('level-pattern').selectOption('hills');
  await page.getByTestId('add-level').click();
  await expect(page.getByTestId('level')).toHaveCount(2);
  await expect(page.getByTestId('length-line')).toContainText('Your levels run 50 s: a short game.');

  // The preview caught up: the frame runs the changed game (its library paths resolved on the feed origin).
  await expect
    .poll(async () => {
      const game = await gameIn(frame);
      return game ? { runner: game.assets.runner, obstacle: game.assets.obstacle, speed: game.params.speed, levels: game.levels.map((l) => l.pattern) } : null;
    })
    .toEqual({ runner: `${WEB_ORIGIN}/library/runner/runner/ice.svg`, obstacle: `${WEB_ORIGIN}/library/runner/obstacle/desert.svg`, speed: 7, levels: ['flat', 'hills'] });
  expect(await gamesStarted(frame)).toBeGreaterThan(started);
  await expect(host).toHaveAttribute('data-state', 'playing');
  await expect(page.getByTestId('field-error')).toHaveCount(0);

  // A name, then Test on this phone: full screen, like a feed card; a tap on it runs it.
  await page.locator('[data-field="title"] input').fill('Ice Dash');
  await page.getByTestId('test-draft').click();
  const player = page.getByTestId('test-player');
  const card = player.getByTestId('game-card');
  await expect(card.getByRole('heading', { level: 2 })).toHaveText('Ice Dash');
  await expect(card.getByTestId('creator-line').getByText('a guest')).toBeVisible();
  await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: 15_000 });
  // v2.0 step 10+: no Play pill: one tap on the screen plays.
  await tapToPlay(page, card);
  await expect(card).toHaveAttribute('data-phase', /playing|over/);
  await expect.poll(async () => (await gameIn(inlineFrames(page)[0] as Frame))?.title).toBe('Ice Dash');
  // Mid-run the Back icon has faded with the card's chrome (v1.1 step 1): Escape is the keyboard's way back.
  await page.keyboard.press('Escape');
  await expect(editor).toBeVisible();

  // Publish: the feed opens on the game, first, with its creator; the note says where it stands.
  await page.getByTestId('publish').click();
  await expect(page.getByTestId('publish-note')).toContainText('Ice Dash is in your feed on this device');
  const feed = page.getByTestId('feed');
  await expect(feed).toBeVisible();
  expect(new URL(page.url()).searchParams.get('g')).toBe(draftId);
  const first = feed.locator('li[data-index="0"]');
  await expect(first).toHaveAttribute('data-game', draftId ?? '');
  const active = page.locator('[data-testid="game-card"][data-active="true"]');
  await expect(active.getByRole('heading', { level: 2 })).toHaveText('Ice Dash');
  await expect(active.getByTestId('creator-line').getByText('a guest')).toBeVisible();
  await expect(active.locator('[data-testid="game-host"]')).toHaveAttribute('data-inline', 'true');
  await expect(active.locator('[data-testid="game-host"]')).toHaveAttribute('data-state', 'playing', { timeout: 15_000 });

  // The input rule in the editor-made game: a vertical swipe over it is the browser's (nothing prevented)
  // and the engine produces nothing for the game; a swipe up pages on.
  const feedFrame = inlineFrames(page)[0] as Frame;
  await expect.poll(async () => (await gameIn(feedFrame))?.title).toBe('Ice Dash');
  const box = await active.boundingBox();
  if (!box) throw new Error('the card has no box');
  const from = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height * 0.35) };
  await swipe(page, 'down', { from });
  await swipe(page, 'down', { from, durationMs: 500 });
  const touches = [...(await page.evaluate(() => window.__createTouches)), ...(await feedFrame.evaluate(() => window.__createTouches))];
  expect(touches.filter((t) => t.type === 'touchstart').length, 'the swipes landed').toBeGreaterThanOrEqual(2);
  expect(touches.every((t) => !t.defaultPrevented), 'no touch event was prevented').toBe(true);
  expect(await feedFrame.evaluate(() => (window as unknown as { __sapInputs?: unknown[] }).__sapInputs ?? [])).toEqual([]);
  // A thumb swipe up (feed.spec's: 60% of the feed's height) pages on.
  const feedBox = await feed.boundingBox();
  if (!feedBox) throw new Error('the feed has no box');
  await swipe(page, 'up', { from: { x: from.x, y: Math.round(feedBox.y + feedBox.height * 0.65) }, distance: Math.round(feedBox.height * 0.6), steps: 16, durationMs: 240 });
  await expect(feed).toHaveAttribute('data-active-index', '1', { timeout: 10_000 });

  // Back on the profile's Create: the game is listed, published on this device.
  await page.goto('/?create=1&debug=1');
  const row = page.locator(`[data-creation="${draftId}"]`);
  await expect(row).toHaveAttribute('data-state', 'local');
  await expect(row.getByTestId('creation-state')).toHaveText('In your feed');
});

test('a draft autosaves on the device and comes back after a reload', async ({ page }) => {
  await page.goto('/?create=1&new=1');
  await page.locator('[data-testid="pick-template"][data-template="flick"]').click();
  await expect(page.getByTestId('create-editor')).toHaveAttribute('data-template', 'flick');
  await page.locator('[data-field="title"] input').fill('Ice Hockey Mine');
  await page.locator('[data-field="params.table"] [data-choice="ice"]').click();
  // The autosave runs a moment after the last change.
  await page.waitForTimeout(800);
  await page.reload();
  await expect(page.locator('[data-field="title"] input')).toHaveValue('Ice Hockey Mine');
  await expect(page.locator('[data-field="params.table"] [data-choice="ice"]')).toHaveAttribute('aria-pressed', 'true');
  // Back to the list: the draft is there.
  await page.getByRole('button', { name: 'Back to your games' }).click();
  await expect(page.getByTestId('creation-row')).toHaveCount(1);
  await expect(page.getByTestId('creation-state')).toHaveText('Draft');
});
