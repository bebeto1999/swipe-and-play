import { expect, test, type Frame, type Page } from '@playwright/test';
import { tap } from './helpers/gestures';
import { GAMES_ORIGIN } from './playwright.config';
import { skipWelcome } from './helpers/welcome';

// v1.2 step 3 (`crvarnt`): template variants change what the thumb does. A variant game of the catalog plays
// in the feed (Candy Limbo, the runner that ducks: a finger on the lower half ducks, on the upper half jumps;
// no vertical swipe), and a runner made in the editor with "Double jump" from its "How it plays" chips runs
// that move in the preview and in Test on this phone (two taps, one air jump). The frames are read through
// the player's `debug=1` hooks (`__sapInspect()`, `__sapGame()`); a tap a busy page delivers past the hold
// threshold reads as a hold, which both moves accept too (a hold low ducks, a hold high jumps), so the
// proofs hold either way. Nothing waits on a game's pacing beyond the first hazard, three seconds in.

type VariantInfo = Record<string, number | string | boolean>;
type InlineGame = { title: string; params: Record<string, unknown> };

const READY_BUDGET_MS = 15_000;
const activeCard = (page: Page) => page.locator('[data-active="true"] [data-testid="game-card"]');
const inspect = (frame: Frame): Promise<VariantInfo> => frame.evaluate(() => (window as unknown as { __sapInspect?: () => VariantInfo }).__sapInspect?.() ?? {});
const inlineFrames = (page: Page): Frame[] => page.frames().filter((f) => f.url().startsWith(`${GAMES_ORIGIN}/play/`) && f.url().includes('game=inline'));
const gameIn = (frame: Frame) => frame.evaluate(() => (window as unknown as { __sapGame?: () => InlineGame | null }).__sapGame?.() ?? null);

/** The engine frame playing catalog game `id`. */
async function frameOf(page: Page, id: string): Promise<Frame> {
  let found: Frame | undefined;
  await expect.poll(() => (found = page.frames().find((f) => f.url().includes('/play/') && f.url().includes(encodeURIComponent(`/catalog/${id}.json`)))) !== undefined, { timeout: READY_BUDGET_MS }).toBe(true);
  return found as Frame;
}

/** Polls the frame's state until `test` holds (or `within` ms pass); true when it held. */
async function until(page: Page, frame: Frame, test: (info: VariantInfo) => boolean, within: number): Promise<boolean> {
  const deadline = Date.now() + within;
  while (Date.now() < deadline) {
    if (test(await inspect(frame))) return true;
    await page.waitForTimeout(25);
  }
  return false;
}

/** The Play pill of a card, by a finger. */
async function play(page: Page, card: ReturnType<typeof activeCard>) {
  await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
  const box = await card.locator('.card__play').boundingBox();
  if (!box) throw new Error('no Play');
  await tap(page, { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) });
  await expect(card).toHaveAttribute('data-phase', /playing|over/);
}

test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
});

test('a variant game in the feed: Candy Limbo ducks for a finger on the lower half and jumps for one on the upper half', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/?g=candy-limbo&debug=1');
  await expect(page.locator('li[data-active="true"]')).toHaveAttribute('data-game', 'candy-limbo');
  const card = activeCard(page);
  // Its variant is the catalog line's (the feed's spread counts it).
  const line = await page.evaluate(async () => ((await (await fetch('/catalog/index.json')).json()) as { games: Array<{ id: string; variant?: string }> }).games.find((g) => g.id === 'candy-limbo'));
  expect(line?.variant).toBe('duck+magnet');
  await play(page, card);
  const frame = await frameOf(page, 'candy-limbo');
  await expect.poll(async () => (await inspect(frame)).move).toBe('duck');
  const info = await inspect(frame);
  const box = await page.locator('[data-active="true"] [data-testid="game-host"] iframe').boundingBox();
  if (!box) throw new Error('no frame box');
  const x = Math.round(box.x + box.width / 2);
  // The lower half: down it goes (a tap ducks for a moment, a hold for as long as it lasts).
  await tap(page, { x, y: Math.round(box.y + Number(info.duckZoneY) + (box.height - Number(info.duckZoneY)) / 2) });
  expect(await until(page, frame, (now) => now.ducking === true, 1500), 'ducked').toBe(true);
  expect(Number((await inspect(frame)).height)).toBe(0);
  // The upper half: a jump, as in every runner.
  await until(page, frame, (now) => now.ducking === false, 1500);
  await tap(page, { x, y: Math.round(box.y + Number(info.duckZoneY) * 0.45) });
  expect(await until(page, frame, (now) => now.grounded === false, 1500), 'jumped').toBe(true);
  expect((await inspect(frame)).ducking).toBe(false);
  // Nothing the page sent the game was a vertical gesture: the input layer only ever reports the four allowed kinds.
  const kinds = await frame.evaluate(() => ((window as unknown as { __sapInputs?: Array<{ kind: string }> }).__sapInputs ?? []).map((i) => i.kind));
  expect(kinds.length).toBeGreaterThan(0);
  expect(kinds.every((k) => k === 'tap' || k === 'hold')).toBe(true);
});

test('make a runner with double jump in the editor: the chip, its hint, the preview runs it; Test on this phone jumps twice', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/?create=1&debug=1');
  await page.getByTestId('create-new').click();
  await page.locator('[data-testid="pick-template"][data-template="runner"]').click();
  const editor = page.getByTestId('create-editor');
  await expect(editor).toHaveAttribute('data-template', 'runner');
  // "How it plays": the input rule, then the move, the obstacles and the power-up as chips.
  const playSection = page.locator('[data-section="play"]');
  await expect(playSection.getByRole('heading')).toHaveText('How it plays');
  await expect(playSection).toContainText('Players tap and hold. Never a vertical swipe');
  const move = page.locator('[data-field="params.move"]').first();
  await expect(move.locator('[data-choice="jump"]')).toHaveAttribute('aria-pressed', 'true');
  await move.locator('[data-choice="double-jump"]').click();
  await expect(move.locator('[data-choice="double-jump"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(move.getByTestId('param-hint')).toHaveText('Tap again in the air for a second jump over wide gaps.');
  await page.locator('[data-field="params.powerup"]').first().locator('[data-choice="shield"]').click();

  // The preview runs the changed game.
  await expect(page.locator('[data-testid="create-preview"] [data-testid="game-host"]')).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  await expect.poll(() => inlineFrames(page).length).toBeGreaterThan(0);
  await expect.poll(async () => (await gameIn(inlineFrames(page)[0] as Frame))?.params.move).toBe('double-jump');
  await page.locator('[data-field="title"] input').fill('Sky Hop');
  await expect(editor).toHaveAttribute('data-valid', 'true');

  // Test on this phone: Play, then two taps on the upper half, the second in the air.
  await page.getByTestId('test-draft').click();
  const card = page.getByTestId('test-player').getByTestId('game-card');
  await expect(card.getByRole('heading', { level: 2 })).toHaveText('Sky Hop');
  await play(page, card);
  let frame: Frame | undefined;
  await expect.poll(async () => {
    for (const f of inlineFrames(page)) if ((await gameIn(f))?.title === 'Sky Hop' && (await inspect(f)).move === 'double-jump') frame = f;
    return frame !== undefined;
  }, { timeout: READY_BUDGET_MS }).toBe(true);
  const live = frame as Frame;
  const box = await page.getByTestId('test-player').locator('[data-testid="game-host"] iframe').boundingBox();
  if (!box) throw new Error('no frame box');
  const at = { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height * 0.3) };
  let jumped = false;
  for (let tries = 0; tries < 3 && !jumped; tries += 1) {
    await until(page, live, (now) => now.grounded === true, 2000);
    await tap(page, at);
    if (!(await until(page, live, (now) => now.grounded === false, 1200))) continue;
    await page.waitForTimeout(120);
    await tap(page, at);
    jumped = await until(page, live, (now) => Number(now.airJumps) === 1, 1500);
  }
  expect(jumped, 'one air jump').toBe(true);
});
