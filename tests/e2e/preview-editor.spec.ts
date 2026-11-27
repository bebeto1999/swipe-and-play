import { expect, test, type Frame, type Locator, type Page, type Route } from '@playwright/test';
import { pressAndDrag, tap } from './helpers/gestures';
import { GAMES_ORIGIN } from './playwright.config';
import { skipWelcome } from './helpers/welcome';

// v1.2 step 5 (`credit0`), the preview is the editor, on a phone; v2.0 step 2 ("Lite in Style 3"): the editor IS the
// paused game. The preview fills the screen under the pill "Paused · tap anything to change it"; callouts stand on the
// things the engine drew (`sap:parts`), the hero's in lime, each with a hint; a tap on a callout, or a finger tap on
// the thing itself (`sap:hit`, answered `sap:event hit`), opens that part's choices in place; a pick changes the preview
// at once and the form below agrees (one draft). The rail: Undo, Shuffle the look (every picture and the sky in one
// step), Feel (the words in a sheet: Hectic sets the form's slider to 9; a value no word names reads Custom); Undo and
// Redo across the views; the level chips in the form's Levels group (added, then moved by a long press and a sideways
// drag); the bottom bar's doors (Look · Sound · Rules · Levels) scroll to the form's groups; the pink Play it is Test
// on this phone; Publish (cream) with the function answered here sends every change. Then a quiz question edited by
// a tap on it, and the Parts row used with the keyboard. The frame's `debug=1` hooks read the game it runs
// (`__sapGame()`) and ask what is where (`__sapHit(x, y)`) so a finger can aim at a part that moves.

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

/**
 * Where in the frame a part is drawn now: a point that answers it (found with the frame's own hit test over a grid),
 * preferably its box's middle. `avoid` (page coordinates of the stage's top left) lets the search skip points the
 * editor's own chrome covers (a callout, the rail, the pill): the finger must land on the game there.
 */
async function findPart(page: Page, frame: Frame, match: { kind: string; id?: string; answer?: boolean }, avoid?: { x: number; y: number }): Promise<{ x: number; y: number } | null> {
  const candidates = await frame.evaluate((want) => {
    const hit = (window as unknown as { __sapHit?: (x: number, y: number) => Hit }).__sapHit;
    if (!hit) return [];
    const out: Array<{ x: number; y: number }> = [];
    for (let y = 6; y < innerHeight; y += 6) {
      for (let x = 6; x < innerWidth; x += 6) {
        const found = hit(x, y);
        if (!found || found.target.kind !== want.kind) continue;
        if (want.id !== undefined && found.target.id !== want.id) continue;
        if (want.answer !== undefined && (found.target.answer !== undefined) !== want.answer) continue;
        if (out.length === 0) {
          // A part may lie under another (the sky under the runner): aim where the part itself answers.
          const middle = { x: found.box.x + found.box.w / 2, y: found.box.y + found.box.h / 2 };
          const there = hit(middle.x, middle.y);
          if (there && there.target.kind === want.kind && there.target.id === want.id) out.push(middle);
        }
        out.push({ x, y });
        if (out.length > 400) return out;
      }
    }
    return out;
  }, match);
  if (!avoid) return candidates[0] ?? null;
  for (const at of candidates) {
    const covered = await page.evaluate(([x, y]) => {
      const el = document.elementFromPoint(x as number, y as number);
      return !!el && !el.closest('[data-testid="preview-tap"]');
    }, [avoid.x + at.x, avoid.y + at.y]);
    if (!covered) return at;
  }
  return null;
}

/** A finger tap on the preview where the part is (clear of the callouts); again (it moves) until its sheet opens. */
async function tapPart(page: Page, frame: Frame, match: { kind: string; id?: string; answer?: boolean }, key: string | RegExp) {
  const layer = page.getByTestId('preview-tap');
  const sheet = page.getByTestId('part-sheet');
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const box = await layer.boundingBox();
    const at = box ? await findPart(page, frame, match, { x: box.x, y: box.y }) : null;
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

test('the paused game is the editor: the pill, callouts on the things, a callout and a finger open the sheets, the rail, feel words, undo across views, level chips, the doors, publish', async ({ page }) => {
  test.setTimeout(180_000);
  await signedIn(page);
  const sent: PublishBody[] = [];
  await page.route('**/api/games/publish', async (route: Route) => {
    const body = route.request().postDataJSON() as PublishBody;
    sent.push(body);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ verdict: 'live', id: (body.game as { id?: string } | undefined)?.id, creator: 'robin_t', publishedAt: '2026-11-23T12:00:00Z' }) });
  });

  await page.goto('/?create=1&debug=1');
  await page.getByTestId('create-classic').click();
  await page.locator('[data-testid="pick-template"][data-template="runner"]').click();
  const editor = page.getByTestId('create-editor');
  await expect(editor).toHaveAttribute('data-template', 'runner');
  await expect(editor).toHaveAttribute('data-preview-mode', 'edit');

  // The paused game fills the screen: the preview as wide as the viewport, the pill over it, the bar at the foot.
  const viewport = page.viewportSize();
  const world = await page.getByTestId('create-preview').boundingBox();
  if (!viewport || !world) throw new Error('no world');
  expect(world.width).toBeGreaterThanOrEqual(viewport.width - 1);
  expect(world.height).toBeGreaterThan(viewport.height * 0.5);
  await expect(page.getByTestId('preview-note')).toHaveText('Paused · tap anything to change it');
  const bar = await page.getByTestId('editor-bar').boundingBox();
  if (!bar) throw new Error('no bar');
  expect(bar.y + bar.height).toBeLessThanOrEqual(viewport.height);
  expect(bar.y).toBeGreaterThanOrEqual(world.y + world.height - 2);
  await expect(page.getByTestId('door')).toHaveText(['Look', 'Sound', 'Rules', 'Levels']);
  await expect(page.locator('[data-testid="door"][data-door="look"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('test-draft')).toHaveText('Play it');
  await expect(page.getByTestId('publish')).toHaveText('Publish');

  await page.locator('[data-field="title"] input').fill('Tap Dash');
  await page.locator('[data-testid="door"][data-door="look"]').click();
  await previewFrame(page, 'Tap Dash');

  // The callouts stand on the things the engine drew: the hero in lime with its hint, the sky and the ground too.
  const heroCallout = page.locator('[data-testid="callout"][data-part="slot:runner"]');
  await expect(heroCallout).toBeVisible({ timeout: READY_BUDGET_MS });
  await expect(heroCallout).toHaveAttribute('data-active', 'true');
  await expect(heroCallout).toContainText('Your runner:');
  await expect(heroCallout).toContainText('tap to change or draw it');
  await expect(page.locator('[data-testid="callout"][data-part="part:sky"]')).toContainText('Sky: Day');
  await expect(page.locator('[data-testid="callout"][data-part="part:sky"]')).toContainText('tap for dusk or night');
  await expect(page.locator('[data-testid="callout"][data-part="slot:ground"]')).toBeVisible();
  for (const callout of await page.getByTestId('callout').all()) {
    const box = await callout.boundingBox();
    if (!box) throw new Error('a callout without a box');
    expect(box.x).toBeGreaterThanOrEqual(world.x);
    expect(box.x + box.width).toBeLessThanOrEqual(world.x + world.width + 1);
    expect(box.y).toBeGreaterThanOrEqual(world.y);
    expect(box.y + box.height).toBeLessThanOrEqual(world.y + world.height + 1);
  }

  // A tap on the hero's callout opens its looks in place; a pick changes the preview at once, and the form agrees.
  await tapOn(page, heroCallout);
  await expect(page.getByTestId('part-sheet')).toHaveAttribute('data-part', 'slot:runner');
  await expect(page.getByTestId('part-sheet')).toContainText('Runner');
  await tapOn(page, page.locator('[data-testid="sheet-look"][data-look="ice"]'));
  await expect(page.locator('[data-testid="sheet-look"][data-look="ice"]')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await gameIn(await previewFrame(page, 'Tap Dash')))?.assets.runner ?? '').toMatch(/\/library\/runner\/runner\/ice\.svg$/);
  await expect(page.locator('[data-asset-slot="runner"][data-look="ice"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(heroCallout).toContainText('Your runner: Ice');
  await page.getByTestId('part-sheet-close').click();
  await expect(page.getByTestId('part-sheet')).toHaveCount(0);

  // A finger on the sky itself (the engine's hit test) opens its time of day, as chips; the sky's callout takes the lime.
  await tapPart(page, await previewFrame(page, 'Tap Dash'), { kind: 'part', id: 'sky' }, 'part:sky');
  await expect(page.getByTestId('hit-highlight')).toHaveAttribute('data-part', 'part:sky');
  await expect(page.locator('[data-testid="callout"][data-part="part:sky"]')).toHaveAttribute('data-active', 'true');
  await expect(heroCallout).not.toHaveAttribute('data-active', 'true');
  await tapOn(page, page.locator('[data-testid="sheet-choice"][data-choice="night"]'));
  await expect.poll(async () => (await gameIn(await previewFrame(page, 'Tap Dash')))?.params.theme).toBe('night');
  await expect(page.locator('[data-field="params.theme"] [data-choice="night"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('[data-testid="callout"][data-part="part:sky"]')).toContainText('Sky: Night');
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('part-sheet')).toHaveCount(0);

  // The rail's Shuffle the look: the pictures and the sky change in one step; Undo takes them all back.
  await tapOn(page, page.getByTestId('shuffle-look'));
  await expect.poll(async () => (await gameIn(await previewFrame(page, 'Tap Dash')))?.assets.runner ?? '').not.toMatch(/ice\.svg$/);
  await expect.poll(async () => (await gameIn(await previewFrame(page, 'Tap Dash')))?.params.theme).not.toBe('night');
  await tapOn(page, page.getByTestId('undo'));
  await expect.poll(async () => (await gameIn(await previewFrame(page, 'Tap Dash')))?.assets.runner ?? '').toMatch(/ice\.svg$/);
  await expect.poll(async () => (await gameIn(await previewFrame(page, 'Tap Dash')))?.params.theme).toBe('night');

  // Feel words, in the rail's Feel sheet: Hectic sets the run speed the form shows; a value the form sets that no word names reads Custom.
  await tapOn(page, page.getByTestId('feel-open'));
  await expect(page.getByTestId('feel-sheet')).toBeVisible();
  const speedFeel = page.locator('[data-testid="feel"][data-param="speed"]');
  await expect(speedFeel).toHaveAttribute('data-feel', 'Normal');
  await tapOn(page, speedFeel.locator('[data-feel="Hectic"]'));
  await expect(speedFeel.locator('[data-feel="Hectic"]')).toHaveAttribute('aria-pressed', 'true');
  const speedValue = page.locator('[data-field="params.speed"] [data-testid="param-value"]');
  await expect(speedValue).toHaveText('9');
  await expect.poll(async () => (await gameIn(await previewFrame(page, 'Tap Dash')))?.params.speed).toBe(9);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('feel-sheet')).toHaveCount(0);
  await expect(page.getByTestId('feel-open')).toBeFocused();
  const slider = page.locator('[data-field="params.speed"] input[type="range"]');
  await slider.focus();
  await slider.press('ArrowRight');
  await expect(speedValue).toHaveText('9.5');
  await tapOn(page, page.getByTestId('feel-open'));
  await expect(speedFeel.getByTestId('feel-custom')).toContainText('Custom');
  // One undo and redo over both views: back to Hectic, then the form's 9.5 again.
  await tapOn(page, page.getByTestId('undo'));
  await expect(speedValue).toHaveText('9');
  await expect(speedFeel).toHaveAttribute('data-feel', 'Hectic');
  await tapOn(page, page.getByTestId('redo'));
  await expect(speedValue).toHaveText('9.5');
  await expect(speedFeel).toHaveAttribute('data-feel', 'Custom');
  await page.getByTestId('feel-sheet-close').click();

  // The Levels door scrolls to the form's Levels group, where the chips are: add Hills, then move it first with a long press and a sideways drag.
  await page.locator('[data-testid="door"][data-door="levels"]').click();
  await expect(page.locator('[data-testid="door"][data-door="levels"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('level-chips')).toBeInViewport();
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

  // Look brings the paused game back; Play: the preview is the thumb's (no tap layer, no callouts, no rail); Edit again brings them back.
  await page.locator('[data-testid="door"][data-door="look"]').click();
  await expect(page.getByTestId('preview-note')).toBeInViewport();
  await page.getByTestId('preview-play').click();
  await expect(editor).toHaveAttribute('data-preview-mode', 'play');
  await expect(page.getByTestId('preview-tap')).toHaveCount(0);
  await expect(page.getByTestId('callout')).toHaveCount(0);
  await expect(page.getByTestId('undo')).toHaveCount(0);
  await page.getByTestId('preview-edit').click();
  await expect(page.getByTestId('preview-tap')).toHaveCount(1);
  await expect(heroCallout).toBeVisible({ timeout: READY_BUDGET_MS });

  // Publish (the function answered here): every change from every view went with the game.
  await page.getByTestId('publish').click();
  await expect.poll(() => sent.length).toBe(1);
  const game = sent[0]?.game;
  expect(game?.assets.runner).toBe('/library/runner/runner/ice.svg');
  expect(game?.params).toMatchObject({ theme: 'night', speed: 9.5 });
  expect(game?.levels.map((l) => l.pattern)).toEqual(['hills', 'flat']);
  await expect(page.getByTestId('publish-note')).toHaveText('Tap Dash is live. Everyone can play it now.');
});

test('a quiz question edited by a tap on it in the preview; its callout wears the lime and the fourth door is Words', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/?create=1&debug=1');
  await page.getByTestId('create-classic').click();
  await page.locator('[data-testid="pick-template"][data-template="quiz"]').click();
  await expect(page.getByTestId('create-editor')).toHaveAttribute('data-template', 'quiz');
  await expect(page.getByTestId('door')).toHaveText(['Look', 'Sound', 'Rules', 'Words']);
  await page.locator('[data-field="title"] input').fill('Tap Quiz');
  await page.locator('[data-testid="door"][data-door="look"]').click();
  const frame = await previewFrame(page, 'Tap Quiz');
  // The question card shows once the title card is over (slowly: Edit runs the preview at a gentle pace); its callout appears with it.
  await expect.poll(() => findPart(page, frame, { kind: 'question', answer: false }), { timeout: 30_000 }).not.toBeNull();
  const questionCallout = page.locator('[data-testid="callout"][data-part^="question:"]');
  await expect(questionCallout).toHaveAttribute('data-active', 'true', { timeout: 10_000 });
  await expect(questionCallout).toContainText('tap to change the words');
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
  await page.getByTestId('create-classic').click();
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
  // The focus goes back where the sheet came from: the row's chip (a sheet opened from a callout returns to the callout).
  await expect(hero).toBeFocused();
  await expect(page.locator('[data-testid="callout"][data-part="slot:hero"]')).toBeVisible({ timeout: 15_000 });
  await page.locator('[data-testid="callout"][data-part="slot:hero"]').click();
  await expect(sheet).toHaveAttribute('data-part', 'slot:hero');
  await page.keyboard.press('Escape');
  await expect(sheet).toHaveCount(0);
  await expect(page.locator('[data-testid="callout"][data-part="slot:hero"]')).toBeFocused();
});
