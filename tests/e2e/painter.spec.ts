import { expect, test, type Frame, type Locator, type Page, type Route } from '@playwright/test';
import { livePreviews } from './helpers/clips';
import { swipe, tap } from './helpers/gestures';
import { skipWelcome } from './helpers/welcome';
import { GAMES_ORIGIN } from './playwright.config';

// v1.2 step 4 (`crlevel`): the level painter and rule cards. A runner made in the editor: "Advanced: paint the
// level" opens the painter under the levels; the timeline scrolls sideways under a horizontal finger drag; three
// obstacles and a coin arc go on it with finger taps; a rule card is made in the composer (added only once it is
// whole); "Watch from" scrubs the live preview to a second of the level (the frame's run is there at once, the
// engine fast-forwarded); "Play from here" hands the preview to the thumb from that second (no thumb: the run
// ends at the next crate, which a preview never does); then Publish with the function answered by `page.route`
// sends the painted level and the card. Last, the catalog's painted game in the feed: its live preview plays
// itself through the painted level and turns to dusk on its card at 10 s; Play, and the first painted crate is
// jumped. Frames are read through the player's `debug=1` hooks (`__sapInspect()`, `__sapGame()`).

type Info = Record<string, number | string | boolean>;
type InlineGame = { title: string; levels: Array<{ pieces?: Array<{ at: number; kind: string }> }>; rules?: unknown[] };
type PublishBody = { game?: InlineGame & { id?: string } };

const READY_BUDGET_MS = 15_000;
const inspect = (frame: Frame): Promise<Info> => frame.evaluate(() => (window as unknown as { __sapInspect?: () => Info }).__sapInspect?.() ?? {});
const gameIn = (frame: Frame) => frame.evaluate(() => (window as unknown as { __sapGame?: () => InlineGame | null }).__sapGame?.() ?? null);
const inlineFrames = (page: Page): Frame[] => page.frames().filter((f) => f.url().startsWith(`${GAMES_ORIGIN}/play/`) && f.url().includes('game=inline'));
const stateOf = (frame: Frame) => frame.evaluate(() => document.body.dataset.state ?? '');

/** The editor preview's frame once it runs a game whose title is `title`. */
async function previewFrame(page: Page, title: string): Promise<Frame> {
  let found: Frame | undefined;
  await expect
    .poll(
      async () => {
        for (const f of inlineFrames(page)) if ((await gameIn(f).catch(() => null))?.title === title) found = f;
        return found !== undefined;
      },
      { timeout: READY_BUDGET_MS },
    )
    .toBe(true);
  return found as Frame;
}

/** A finger tap on the middle of an element, brought to the middle of the screen first (clear of the held preview band and the tab bar). */
async function tapOn(page: Page, target: Locator) {
  await target.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'nearest' }));
  const box = await target.boundingBox();
  if (!box) throw new Error('nothing to tap');
  await tap(page, { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) });
}

const spot = (page: Page, at: number) => page.locator(`[data-testid="paint-spot"][data-at="${at}"][data-lane="0"]`);

async function signedIn(page: Page) {
  await page.addInitScript(() => {
    const at = '2026-11-23T10:00:00.000Z';
    localStorage.setItem('sap:guest', JSON.stringify({ id: 'e2e-guest-paint', createdAt: at }));
    localStorage.setItem('sap:account', JSON.stringify({ id: 'e2e-paint-account', createdAt: at, upgradedAt: at, formerGuestId: 'e2e-guest-paint', name: 'Robin', band: 'adult', handle: 'robin_r', avatar: 'star-pink' }));
    (window as unknown as { __sapPublishToken?: string }).__sapPublishToken = 'e2e-token';
  });
}

test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
});

test('paint a runner level with taps, add a rule card, scrub the preview, play from here, publish', async ({ page }) => {
  test.setTimeout(150_000);
  await signedIn(page);
  const sent: PublishBody[] = [];
  await page.route('**/api/games/publish', async (route: Route) => {
    const body = route.request().postDataJSON() as PublishBody;
    sent.push(body);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ verdict: 'live', id: body.game?.id, creator: 'robin_r', publishedAt: '2026-11-23T12:00:00Z' }) });
  });

  await page.goto('/?create=1&debug=1');
  await page.getByTestId('create-new').click();
  await page.locator('[data-testid="pick-template"][data-template="runner"]').click();
  const editor = page.getByTestId('create-editor');
  await expect(editor).toHaveAttribute('data-template', 'runner');
  await page.locator('[data-field="title"] input').fill('Paint Dash');
  await expect(editor).toHaveAttribute('data-valid', 'true');

  // The advanced tools sit behind one entry under the levels.
  await expect(page.getByTestId('painter')).toHaveCount(0);
  const entry = page.getByTestId('advanced-open');
  await expect(entry).toHaveText('Advanced: paint the level');
  await tapOn(page, entry);
  await expect(entry).toHaveAttribute('aria-expanded', 'true');
  await expect(page.getByTestId('paint-line')).toContainText('built for you');

  // The timeline scrolls sideways under a horizontal finger drag (the browser's own pan).
  const track = page.getByTestId('paint-track');
  await track.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const box = await track.boundingBox();
  if (!box) throw new Error('no track');
  await swipe(page, 'left', { from: { x: Math.round(box.x + box.width * 0.8), y: Math.round(box.y + box.height * 0.6) }, distance: Math.round(box.width * 0.5) });
  await expect.poll(() => track.evaluate((el) => el.scrollLeft)).toBeGreaterThan(20);

  // Three obstacles and a coin arc, each by a finger tap: the palette's thing, then its spot.
  for (const [kind, at] of [['crate', 3], ['tower', 6], ['row', 9.5], ['coins', 12]] as const) {
    await tapOn(page, page.locator(`[data-testid="paint-kind"][data-kind="${kind}"]`));
    await expect(page.locator(`[data-testid="paint-kind"][data-kind="${kind}"]`)).toHaveAttribute('aria-pressed', 'true');
    await tapOn(page, spot(page, at));
    await expect(spot(page, at)).toHaveAttribute('data-kind', kind);
  }
  await expect(page.getByTestId('paint-line')).toContainText('painted with 4 things');
  // The live preview plays the painted level: its game names the four pieces.
  const frame = await previewFrame(page, 'Paint Dash');
  await expect.poll(async () => (await gameIn(frame))?.levels[0]?.pieces?.map((p) => `${p.at}:${p.kind}`).join(' ')).toBe('3:crate 6:tower 9.5:row 12:coins');

  // A rule card: half-made, it cannot be added; whole, it is listed in words.
  const add = page.getByTestId('add-rule');
  await expect(add).toHaveAttribute('aria-disabled', 'true');
  await tapOn(page, page.locator('[data-testid="rule-when"][data-when="time"]'));
  await tapOn(page, page.locator('[data-testid="rule-effect"][data-effect="sky"]'));
  await tapOn(page, page.locator('[data-testid="rule-to"][data-to="night"]'));
  await expect(page.getByTestId('rule-sentence')).toHaveText('At 30 s: night.');
  await tapOn(page, add);
  await expect(page.getByTestId('rule-card')).toHaveCount(1);
  await expect(page.getByTestId('rule-card')).toContainText('At 30 s: night.');
  await expect.poll(async () => (await gameIn(frame))?.rules?.length ?? 0).toBe(1);

  // Scrub: "Watch from" 8 s; the preview's run is there at once and plays on from it (it never starts over at 0 s).
  // (The placement above already watches from just before the coins: 10 s.) The slider, by its keys: 0, then 16 steps of 0.5 s.
  const watch = page.getByTestId('paint-watch');
  await expect(page.getByTestId('paint-watch-value')).toHaveText('10 s');
  await watch.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await watch.focus();
  await page.keyboard.press('Home');
  for (let i = 0; i < 16; i += 1) await page.keyboard.press('ArrowRight');
  await expect(page.getByTestId('paint-watch-value')).toHaveText('8 s');
  const from = 8;
  let watched = await previewFrame(page, 'Paint Dash');
  await expect.poll(async () => Number((await inspect((watched = await previewFrame(page, 'Paint Dash')))).time), { timeout: READY_BUDGET_MS }).toBeGreaterThanOrEqual(from);
  await page.waitForTimeout(600);
  expect(Number((await inspect(watched)).time)).toBeGreaterThanOrEqual(from);
  expect(await stateOf(watched)).toBe('playing');

  // Play from here: the preview is the thumb's from that second. Untouched, the run ends at the next painted crate (a preview never ends).
  await tapOn(page, page.getByTestId('play-from-here'));
  await expect(page.getByTestId('play-from-here')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('preview-note')).toHaveAttribute('data-state', 'playing');
  await expect(page.getByTestId('preview-note')).toContainText(`Playing from ${from} s`);
  const host = page.locator('[data-testid="create-preview"] [data-testid="game-host"]');
  await expect(host).toHaveAttribute('data-state', 'over', { timeout: 20_000 });
  expect(Number((await inspect(await previewFrame(page, 'Paint Dash'))).time)).toBeGreaterThan(from);
  await tapOn(page, page.getByTestId('play-from-here'));
  await expect(page.getByTestId('preview-note')).toHaveAttribute('data-state', 'live');

  // Publish (the function answered here): the painted level and the card go with the game; the feed opens on it.
  await page.getByTestId('publish').click();
  await expect.poll(() => sent.length).toBe(1);
  expect(sent[0]?.game?.levels[0]?.pieces?.map((p) => p.kind)).toEqual(['crate', 'tower', 'row', 'coins']);
  expect(sent[0]?.game?.rules).toEqual([{ when: 'time', value: 30, effect: 'sky', to: 'night' }]);
  await expect(page.getByTestId('publish-note')).toHaveText('Paint Dash is live. Everyone can play it now.');
  await expect(page.getByTestId('feed')).toBeVisible();
});

test('the catalog’s painted game in the feed: its live preview plays the painted level and turns to dusk at 10 s; Play jumps the first painted crate', async ({ page }) => {
  test.setTimeout(120_000);
  await livePreviews(page);
  await page.goto('/?g=midnight-boardwalk&debug=1');
  await expect(page.locator('li[data-active="true"]')).toHaveAttribute('data-game', 'midnight-boardwalk');
  let frame: Frame | undefined;
  await expect.poll(() => (frame = page.frames().find((f) => f.url().includes('/play/') && f.url().includes(encodeURIComponent('/catalog/midnight-boardwalk.json')))) !== undefined, { timeout: READY_BUDGET_MS }).toBe(true);
  const live = frame as Frame;
  // The preview plays itself through the painted level (20 pieces in all) and its first card fires at 10 s.
  await expect.poll(async () => Number((await inspect(live)).painted), { timeout: READY_BUDGET_MS }).toBe(20);
  await expect.poll(async () => (await inspect(live)).sky, { timeout: 30_000 }).toBe('dusk');
  expect(Number((await inspect(live)).time)).toBeGreaterThanOrEqual(10);
  expect(Number((await inspect(live)).cardsFired)).toBeGreaterThanOrEqual(1);

  // Play: the first painted crate is three seconds in; a finger tap on the upper half jumps it.
  const card = page.locator('[data-active="true"] [data-testid="game-card"]');
  const pill = card.locator('.card__play');
  const pbox = await pill.boundingBox();
  if (!pbox) throw new Error('no Play');
  await tap(page, { x: Math.round(pbox.x + pbox.width / 2), y: Math.round(pbox.y + pbox.height / 2) });
  await expect(card).toHaveAttribute('data-phase', /playing|over/);
  const fbox = await page.locator('[data-active="true"] [data-testid="game-host"] iframe').boundingBox();
  if (!fbox) throw new Error('no frame');
  const at = { x: Math.round(fbox.x + fbox.width / 2), y: Math.round(fbox.y + fbox.height * 0.3) };
  await expect.poll(async () => (await inspect(live)).sky, { timeout: READY_BUDGET_MS }).toBe('day');
  let cleared = false;
  for (let tries = 0; tries < 2 && !cleared; tries += 1) {
    const deadline = Date.now() + 6000;
    while (Date.now() < deadline) {
      const now = await inspect(live);
      if (now.ending !== 'none') break;
      if (now.grounded === true && Number(now.nextHazardIn) > 0 && Number(now.nextHazardIn) < 0.32) {
        await tap(page, at);
        break;
      }
      await page.waitForTimeout(15);
    }
    await page.waitForTimeout(1200);
    const after = await inspect(live);
    cleared = after.ending === 'none' && Number(after.time) > 3.6;
    if (!cleared && after.ending !== 'none') {
      // A busy page delivered the tap late: the same run again.
      await card.getByRole('button', { name: 'Play again' }).click();
      await expect.poll(async () => (await inspect(live)).ending, { timeout: READY_BUDGET_MS }).toBe('none');
    }
  }
  expect(cleared, 'the first painted crate jumped').toBe(true);
});
