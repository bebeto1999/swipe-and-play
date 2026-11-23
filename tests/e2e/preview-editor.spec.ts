import { expect, test, type Frame, type Locator, type Page, type Route } from '@playwright/test';
import { pressAndDrag, tap } from './helpers/gestures';
import { GAMES_ORIGIN } from './playwright.config';
import { skipWelcome } from './helpers/welcome';

// v1.2 step 5 (`credit0`), the preview is the editor, on a phone. In Edit (the default) a finger tap on the live
// preview asks the engine what is there (`sap:hit`, answered `sap:event hit`): the tapped part is highlighted and
// its choices open in place in a sheet; a pick changes the preview at once and the form below agrees (one draft).
// The character, the sky, a feel chip (Hectic: the form's slider says 9), a value the form sets that no word
// names (Custom), Undo and Redo across both views, the level chips (added, then moved by a long press and a
// sideways drag), Publish with the function answered here. Then a quiz question edited by a tap on it, and the
// Parts row used with the keyboard. The frame's `debug=1` hooks read the game it runs (`__sapGame()`) and ask
// what is where (`__sapHit(x, y)`, the same hit test as the bridge's) so a tap can aim at a part that moves.

type Hit = { target: { kind: string; id?: string; index?: number; answer?: number }; box: { x: number; y: number; w: number; h: number } } | null;
type InlineGame = { title: string; assets: Record<string, string>; params: Record<string, unknown>; levels: Array<{ pattern: string }>; content?: { questions?: Array<{ text: string }> } };
type PublishBody = { game?: InlineGame };

const READY_BUDGET_MS = 15_000;
const inlineFrames = (page: Page): Frame[] => page.frames().filter((f) => f.url().startsWith(`${GAMES_ORIGIN}/play/`) && f.url().includes('game=inline'));
const gameIn = (frame: Frame) => frame.evaluate(() => (window as unknown as { __sapGame?: () => InlineGame | null }).__sapGame?.() ?? null);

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

/** Where in the frame a part is drawn now (its box's middle), found with the frame's own hit test over a grid. */
async function findPart(frame: Frame, match: { kind: string; id?: string; answer?: boolean }): Promise<{ x: number; y: number } | null> {
  return frame.evaluate((want) => {
    const hit = (window as unknown as { __sapHit?: (x: number, y: number) => Hit }).__sapHit;
    if (!hit) return null;
    for (let y = 6; y < innerHeight; y += 6) {
      for (let x = 6; x < innerWidth; x += 6) {
        const found = hit(x, y);
        if (!found || found.target.kind !== want.kind) continue;
        if (want.id !== undefined && found.target.id !== want.id) continue;
        if (want.answer !== undefined && (found.target.answer !== undefined) !== want.answer) continue;
        const middle = { x: found.box.x + found.box.w / 2, y: found.box.y + found.box.h / 2 };
        // A part may lie under another (the sky under the runner): aim where the part itself answers.
        const there = hit(middle.x, middle.y);
        return there && there.target.kind === want.kind && there.target.id === want.id ? middle : { x, y };
      }
    }
    return null;
  }, match);
}

/** A finger tap on the preview where the part is; again (it moves) until its sheet opens. */
async function tapPart(page: Page, frame: Frame, match: { kind: string; id?: string; answer?: boolean }, key: string | RegExp) {
  const layer = page.getByTestId('preview-tap');
  const sheet = page.getByTestId('part-sheet');
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const box = await layer.boundingBox();
    const at = await findPart(frame, match);
    if (box && at) {
      await tap(page, { x: Math.round(box.x + at.x), y: Math.round(box.y + at.y) });
      try {
        await expect(sheet).toHaveAttribute('data-part', key, { timeout: 2500 });
        return;
      } catch {
        if (await sheet.count()) await page.getByTestId('part-sheet-close').click();
      }
    } else await page.waitForTimeout(400);
  }
  throw new Error(`no sheet for ${key}`);
}

/** A finger tap on the middle of an element, brought to the middle of the screen first. */
async function tapOn(page: Page, target: Locator) {
  await target.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'nearest' }));
  const box = await target.boundingBox();
  if (!box) throw new Error('nothing to tap');
  await tap(page, { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) });
}

async function signedIn(page: Page, band: 'adult' | 'teen' = 'adult') {
  await page.addInitScript((who) => {
    const at = '2026-11-23T10:00:00.000Z';
    localStorage.setItem('sap:guest', JSON.stringify({ id: 'e2e-guest-tap', createdAt: at }));
    localStorage.setItem('sap:account', JSON.stringify({ id: 'e2e-tap-account', createdAt: at, upgradedAt: at, formerGuestId: 'e2e-guest-tap', name: 'Robin', band: who, handle: 'robin_t', avatar: 'star-pink' }));
    (window as unknown as { __sapPublishToken?: string }).__sapPublishToken = 'e2e-token';
  }, band);
}

test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
});

test('the preview is the editor: tap the character and the sky, feel chips, undo across both views, drag level chips, publish', async ({ page }) => {
  test.setTimeout(180_000);
  await signedIn(page);
  const sent: PublishBody[] = [];
  await page.route('**/api/games/publish', async (route: Route) => {
    const body = route.request().postDataJSON() as PublishBody;
    sent.push(body);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ verdict: 'live', id: (body.game as { id?: string } | undefined)?.id, creator: 'robin_t', publishedAt: '2026-11-23T12:00:00Z' }) });
  });

  await page.goto('/?create=1&debug=1');
  await page.getByTestId('create-new').click();
  await page.locator('[data-testid="pick-template"][data-template="runner"]').click();
  const editor = page.getByTestId('create-editor');
  await expect(editor).toHaveAttribute('data-template', 'runner');
  await expect(editor).toHaveAttribute('data-preview-mode', 'edit');
  await page.locator('[data-field="title"] input').fill('Tap Dash');
  // The one-time hint, until the first tap on the game.
  await expect(page.getByTestId('tap-hint')).toHaveText(/Tap anything in the game to change it/);
  await page.evaluate(() => window.scrollTo(0, 0));
  const frame = await previewFrame(page, 'Tap Dash');

  // The character: a finger on it highlights it and opens its looks; a pick changes the preview at once, and the form agrees.
  await tapPart(page, frame, { kind: 'slot', id: 'runner' }, 'slot:runner');
  await expect(page.getByTestId('tap-hint')).toHaveCount(0);
  await expect(page.getByTestId('part-sheet')).toContainText('Runner');
  await tapOn(page, page.locator('[data-testid="sheet-look"][data-look="ice"]'));
  await expect(page.locator('[data-testid="sheet-look"][data-look="ice"]')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await gameIn(await previewFrame(page, 'Tap Dash')))?.assets.runner ?? '').toMatch(/\/library\/runner\/runner\/ice\.svg$/);
  await expect(page.locator('[data-asset-slot="runner"][data-look="ice"]')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('part-sheet-close').click();
  await expect(page.getByTestId('part-sheet')).toHaveCount(0);

  // The sky: its time of day, as chips.
  await page.evaluate(() => window.scrollTo(0, 0));
  await tapPart(page, await previewFrame(page, 'Tap Dash'), { kind: 'part', id: 'sky' }, 'part:sky');
  await expect(page.getByTestId('hit-highlight')).toHaveAttribute('data-part', 'part:sky');
  await tapOn(page, page.locator('[data-testid="sheet-choice"][data-choice="night"]'));
  await expect.poll(async () => (await gameIn(await previewFrame(page, 'Tap Dash')))?.params.theme).toBe('night');
  await expect(page.locator('[data-field="params.theme"] [data-choice="night"]')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('part-sheet')).toHaveCount(0);

  // Feel words: Hectic sets the run speed the form shows; a value the form sets that no word names reads Custom.
  const speedFeel = page.locator('[data-testid="feel"][data-param="speed"]');
  await expect(speedFeel).toHaveAttribute('data-feel', 'Normal');
  await tapOn(page, speedFeel.locator('[data-feel="Hectic"]'));
  await expect(speedFeel.locator('[data-feel="Hectic"]')).toHaveAttribute('aria-pressed', 'true');
  const speedValue = page.locator('[data-field="params.speed"] [data-testid="param-value"]');
  await expect(speedValue).toHaveText('9');
  await expect.poll(async () => (await gameIn(await previewFrame(page, 'Tap Dash')))?.params.speed).toBe(9);
  const slider = page.locator('[data-field="params.speed"] input[type="range"]');
  await slider.focus();
  await slider.press('ArrowRight');
  await expect(speedValue).toHaveText('9.5');
  await expect(speedFeel.getByTestId('feel-custom')).toContainText('Custom');
  // One undo and redo over both views: back to Hectic, then the form's 9.5 again.
  await tapOn(page, page.getByTestId('undo'));
  await expect(speedValue).toHaveText('9');
  await expect(speedFeel).toHaveAttribute('data-feel', 'Hectic');
  await tapOn(page, page.getByTestId('redo'));
  await expect(speedValue).toHaveText('9.5');
  await expect(speedFeel).toHaveAttribute('data-feel', 'Custom');

  // Level chips: add Hills, then move it first with a long press and a sideways drag.
  await tapOn(page, page.getByTestId('level-chip-add'));
  await tapOn(page, page.locator('[data-testid="level-add-pattern"][data-pattern="hills"]'));
  const chips = page.getByTestId('level-chip');
  await expect(chips).toHaveCount(2);
  await expect(page.getByTestId('level')).toHaveCount(2);
  const second = page.locator('[data-testid="level-chip"][data-index="1"] [data-testid="level-chip-main"]');
  const first = page.locator('[data-testid="level-chip"][data-index="0"] [data-testid="level-chip-main"]');
  await second.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  const from = await second.boundingBox();
  const to = await first.boundingBox();
  if (!from || !to) throw new Error('no chips');
  await pressAndDrag(page, { x: Math.round(from.x + from.width / 2), y: Math.round(from.y + from.height / 2) }, { x: Math.round(to.x + 6), y: Math.round(from.y + from.height / 2) });
  await expect.poll(() => chips.evaluateAll((els) => els.map((el) => el.getAttribute('data-pattern')))).toEqual(['hills', 'flat']);
  await expect.poll(() => page.getByTestId('level').evaluateAll((els) => els.map((el) => el.getAttribute('data-pattern')))).toEqual(['hills', 'flat']);
  await expect(page.locator('[data-testid="level-chip"][data-index="0"] [data-testid="level-chip-main"]')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await gameIn(await previewFrame(page, 'Tap Dash')))?.levels.map((l) => l.pattern).join(',')).toBe('hills,flat');

  // Play: the preview is the thumb's (no tap layer); Edit again brings the layer back.
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByTestId('preview-play').click();
  await expect(editor).toHaveAttribute('data-preview-mode', 'play');
  await expect(page.getByTestId('preview-tap')).toHaveCount(0);
  await page.getByTestId('preview-edit').click();
  await expect(page.getByTestId('preview-tap')).toHaveCount(1);

  // Publish (the function answered here): every change from both views went with the game.
  await page.getByTestId('publish').click();
  await expect.poll(() => sent.length).toBe(1);
  const game = sent[0]?.game;
  expect(game?.assets.runner).toBe('/library/runner/runner/ice.svg');
  expect(game?.params).toMatchObject({ theme: 'night', speed: 9.5 });
  expect(game?.levels.map((l) => l.pattern)).toEqual(['hills', 'flat']);
  await expect(page.getByTestId('publish-note')).toHaveText('Tap Dash is live. Everyone can play it now.');
});

test('a quiz question edited by a tap on it in the preview', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/?create=1&debug=1');
  await page.getByTestId('create-new').click();
  await page.locator('[data-testid="pick-template"][data-template="quiz"]').click();
  await expect(page.getByTestId('create-editor')).toHaveAttribute('data-template', 'quiz');
  await page.locator('[data-field="title"] input').fill('Tap Quiz');
  await page.evaluate(() => window.scrollTo(0, 0));
  const frame = await previewFrame(page, 'Tap Quiz');
  // The question card shows once the title card is over (slowly: Edit runs the preview at a gentle pace).
  await expect.poll(() => findPart(frame, { kind: 'question', answer: false }), { timeout: 30_000 }).not.toBeNull();
  await tapPart(page, frame, { kind: 'question', answer: false }, /^question:\d+$/);
  const key = (await page.getByTestId('part-sheet').getAttribute('data-part')) ?? '';
  const index = Number(key.split(':')[1]);
  const words = page.getByTestId('sheet-question-text');
  await expect(words).toBeFocused();
  await words.fill('Which ocean is the biggest?');
  await expect.poll(async () => (await gameIn(await previewFrame(page, 'Tap Quiz')))?.content?.questions?.[index]?.text).toBe('Which ocean is the biggest?');
  await expect(page.getByTestId('question-text').nth(index)).toHaveValue('Which ocean is the biggest?');
});

test('the Parts row opens the same sheet from the keyboard; Escape gives the focus back', async ({ page }) => {
  await page.goto('/?create=1&debug=1');
  await page.getByTestId('create-new').click();
  await page.locator('[data-testid="pick-template"][data-template="tap-timing"]').click();
  await expect(page.getByTestId('create-editor')).toHaveAttribute('data-template', 'tap-timing');
  const row = page.getByTestId('parts-row');
  await expect(row.getByTestId('part')).toHaveText(['Hero', 'Target', 'Backdrop', 'Title']);
  const hero = row.locator('[data-part="slot:hero"]');
  await hero.focus();
  await page.keyboard.press('Enter');
  const sheet = page.getByTestId('part-sheet');
  await expect(sheet).toHaveAttribute('data-part', 'slot:hero');
  await expect(hero).toHaveAttribute('aria-expanded', 'true');
  // The focus is in the sheet, on the chosen look; Tab to the next look and Space picks it.
  const chosen = sheet.locator('[data-testid="sheet-look"][aria-pressed="true"]');
  await expect(chosen).toBeFocused();
  await page.keyboard.press('Tab');
  const next = sheet.locator('[data-testid="sheet-look"]:focus');
  const look = await next.getAttribute('data-look');
  await page.keyboard.press('Space');
  await expect(sheet.locator(`[data-testid="sheet-look"][data-look="${look}"]`)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator(`[data-asset-slot="hero"][data-look="${look}"]`)).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => document.activeElement?.matches(':focus-visible'))).toBe(true);
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(hero).toBeFocused();
});
