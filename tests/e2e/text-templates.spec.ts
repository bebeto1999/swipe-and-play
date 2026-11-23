import { expect, test, type Frame, type Page, type Route } from '@playwright/test';
import { tap } from './helpers/gestures';
import { skipWelcome } from './helpers/welcome';

// v1.2 step 2 (`crtmpl2`): the text templates, Quiz and Choice story. A quiz is made in the editor from its
// question list (write a question and its answers, add an answer, mark the right one, add a question) and
// published (the publish function answered by `page.route`, the dev-only token seeded by init script, as in
// publish.spec); then a catalog quiz and a catalog story are played in the feed with real finger taps on the
// answers and choices, located by the template's own layout (`window.__sapInspect()` in the frame, `debug=1`):
// a right answer scores, and the story runs to its ending and the result sticker. Nothing waits on a game's
// pacing but the story's own timer-free taps.

type PublishBody = { game?: { id?: string; title?: string; template?: string; content?: { kind?: string; questions?: Array<{ text: string; answers: string[]; correct: number }> } }; poster?: unknown };

const READY_BUDGET_MS = 15_000;
const activeCard = (page: Page) => page.locator('[data-active="true"] [data-testid="game-card"]');

async function signedIn(page: Page) {
  await page.addInitScript(() => {
    const at = '2026-11-23T10:00:00.000Z';
    localStorage.setItem('sap:guest', JSON.stringify({ id: 'e2e-guest-quiz', createdAt: at }));
    localStorage.setItem('sap:account', JSON.stringify({ id: 'e2e-quiz-account', createdAt: at, upgradedAt: at, formerGuestId: 'e2e-guest-quiz', name: 'Robin', band: 'teen', handle: 'robin_q', avatar: 'star-pink' }));
    (window as unknown as { __sapPublishToken?: string }).__sapPublishToken = 'e2e-token';
  });
}

/** The engine frame playing catalog game `id` (its JSON in the frame's URL). */
async function frameOf(page: Page, id: string): Promise<Frame> {
  let found: Frame | undefined;
  await expect.poll(() => (found = page.frames().find((f) => f.url().includes('/play/') && f.url().includes(encodeURIComponent(`/catalog/${id}.json`)))) !== undefined, { timeout: READY_BUDGET_MS }).toBe(true);
  return found as Frame;
}

const inspect = (frame: Frame) => frame.evaluate(() => (window as unknown as { __sapInspect?: () => Record<string, number | string | boolean> }).__sapInspect?.() ?? {});

/** A finger tap on the point the template reports (`<key>x`, `<key>y`, canvas pixels) inside the active card's frame. */
async function tapIn(page: Page, frame: Frame, key: string) {
  const info = await inspect(frame);
  const box = await page.locator('[data-active="true"] [data-testid="game-host"] iframe').boundingBox();
  if (!box) throw new Error('no frame box');
  await tap(page, { x: box.x + Number(info[`${key}x`]), y: box.y + Number(info[`${key}y`]) });
}

/**
 * Taps `key` until the frame's state moves on (`moved`): a tap the busy page delivers past the input layer's
 * hold threshold reads as a hold, which a tap-only template ignores (HANDOFF "Known issues"); a hold never
 * counts, so a retry cannot answer twice. Resolves with how many taps it took.
 */
async function tapUntil(page: Page, frame: Frame, key: string, moved: (info: Record<string, number | string | boolean>) => boolean, within = 1500): Promise<number> {
  for (let tries = 1; tries <= 3; tries += 1) {
    await tapIn(page, frame, key);
    const deadline = Date.now() + within;
    while (Date.now() < deadline) {
      if (moved(await inspect(frame))) return tries;
      await page.waitForTimeout(50);
    }
  }
  throw new Error(`three taps on ${key} changed nothing`);
}

async function play(page: Page, id: string): Promise<Frame> {
  await page.goto(`/?g=${id}&debug=1`);
  const card = activeCard(page);
  await expect(page.locator('li[data-active="true"]')).toHaveAttribute('data-game', id);
  await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_BUDGET_MS });
  const box = await page.locator('[data-active="true"] .card__play').boundingBox();
  if (!box) throw new Error('no Play');
  await tap(page, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
  await expect(card).toHaveAttribute('data-phase', 'playing');
  return frameOf(page, id);
}

test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
});

test('a quiz made in the editor: questions and answers as lists, the right one marked, character counts, then published live (teen, library art)', async ({ page }) => {
  test.setTimeout(90_000);
  await signedIn(page);
  const sent: PublishBody[] = [];
  await page.route('**/api/games/publish', async (route: Route) => {
    const body = route.request().postDataJSON() as PublishBody;
    sent.push(body);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ verdict: 'live', id: body.game?.id, creator: 'robin_q', publishedAt: '2026-11-23T12:00:00Z' }) });
  });
  await page.goto('/?create=1&debug=1');
  await page.getByTestId('create-new').click();
  await page.locator('[data-testid="pick-template"][data-template="quiz"]').click();
  const editor = page.getByTestId('create-editor');
  await expect(editor).toHaveAttribute('data-template', 'quiz');
  await expect(page.getByTestId('question-list')).toBeVisible();
  await page.locator('[data-field="title"] input').fill('Ocean Quiz');

  // Question 1: its words (the count follows as you type), three answers, the second one right.
  const first = page.getByTestId('question').nth(0);
  await first.getByTestId('question-text').fill('Which animal is a mammal?');
  await expect(first.getByTestId('char-count').first()).toHaveText('25/100');
  const answers = first.getByTestId('answer-text');
  await answers.nth(0).fill('Shark');
  await answers.nth(1).fill('Dolphin');
  await answers.nth(2).fill('Tuna');
  await first.getByTestId('mark-right').nth(1).check();
  await expect(first.getByTestId('answer').nth(1)).toHaveAttribute('data-correct', 'true');

  // A third question: empty at first (the draft says what is missing), then written.
  await page.getByTestId('add-question').click();
  await expect(page.getByTestId('question')).toHaveCount(3);
  await expect(editor).toHaveAttribute('data-valid', 'false');
  const third = page.getByTestId('question').nth(2);
  await expect(third.getByTestId('question-issues')).toContainText('Write question 3.');
  await third.getByTestId('question-text').fill('Which ocean is the largest?');
  await third.getByTestId('answer-text').nth(0).fill('Atlantic');
  await third.getByTestId('answer-text').nth(1).fill('Pacific');
  await third.getByTestId('add-answer').click();
  await third.getByTestId('answer-text').nth(2).fill('Indian');
  await third.getByTestId('mark-right').nth(1).check();
  // The second (starter) question goes; two remain, the minimum (no Remove past it).
  await page.getByTestId('question').nth(1).getByTestId('remove-question').click();
  await expect(page.getByTestId('question')).toHaveCount(2);
  await expect(page.getByTestId('question').nth(0).getByTestId('remove-question')).toBeDisabled();
  await expect(editor).toHaveAttribute('data-valid', 'true');

  await page.getByTestId('publish').click();
  await expect(page.getByTestId('publish-note')).toHaveText('Ocean Quiz is live. Everyone can play it now.');
  expect(sent).toHaveLength(1);
  expect(sent[0]?.game).toMatchObject({ template: 'quiz', title: 'Ocean Quiz' });
  expect(sent[0]?.game?.content?.questions).toEqual([
    { text: 'Which animal is a mammal?', answers: ['Shark', 'Dolphin', 'Tuna'], correct: 1 },
    { text: 'Which ocean is the largest?', answers: ['Atlantic', 'Pacific', 'Indian'], correct: 1 },
  ]);
  // The feed opens on it.
  await expect(page.locator('li[data-index="0"]')).toHaveAttribute('data-game', sent[0]?.game?.id ?? '');
});

test('a catalog quiz plays in the feed: a finger on the right answer scores', async ({ page }) => {
  test.setTimeout(90_000);
  const frame = await play(page, 'planet-pop-quiz');
  // The title card, then the first question with its four answers.
  await expect.poll(async () => (await inspect(frame)).phase, { timeout: READY_BUDGET_MS }).toBe('ask');
  const info = await inspect(frame);
  expect(info.answers).toBe(4);
  await tapUntil(page, frame, `answer${String(info.correct)}`, (now) => now.phase !== 'ask');
  expect((await inspect(frame)).right).toBe(1);
  await expect(activeCard(page).getByTestId('score')).not.toHaveText('0');
  expect(Number(await activeCard(page).getByTestId('score').textContent())).toBeGreaterThanOrEqual(100);
});

test('a catalog story plays in the feed: finger taps on its choices reach an ending, and the result sticker says the score', async ({ page }) => {
  test.setTimeout(120_000);
  const frame = await play(page, 'robot-on-the-roof');
  const card = activeCard(page);
  await expect.poll(async () => (await inspect(frame)).phase, { timeout: READY_BUDGET_MS }).toBe('scene');
  // Always the first choice: look for a battery, give it the battery, a good ending. Each tap lands well inside
  // the story's 5 s timer (a turn within 1.5 s of the choices showing is the finger's, not the timer's).
  const path: string[] = [];
  for (let step = 0; step < 2; step += 1) {
    await expect.poll(async () => { const now = await inspect(frame); return now.phase === 'scene' && Number(now.choices) > 0; }).toBe(true);
    const scene = String((await inspect(frame)).scene);
    path.push(scene);
    await tapUntil(page, frame, 'choice0', (now) => now.scene !== scene || now.phase === 'turn', 1200);
  }
  expect(path).toEqual(['s1', 's2']);
  await expect.poll(async () => (await inspect(frame)).ending, { timeout: 20_000 }).toBe('good');
  const over = card.getByTestId('over');
  await expect(over).toBeVisible({ timeout: 20_000 });
  await expect(over).toContainText('80 points');
});
