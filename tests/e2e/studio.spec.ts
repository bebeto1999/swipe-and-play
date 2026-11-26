import { expect, test, type Frame, type Page } from '@playwright/test';
import { tap } from './helpers/gestures';
import { GAMES_ORIGIN } from './playwright.config';
import { skipWelcome } from './helpers/welcome';

// v2.0 step 14a (`e2studi`), Studio on a phone: Your games' More door opens Studio; a starter card becomes the
// creator's game; the world is the game itself, paused on the v2 runtime over the inline route; a finger tap on the
// frog (aimed by the frame's own hit test, `__sapHit`) opens its sticker tray; a pill's choice (Falls → Bounces)
// restarts the world on the new deck at once and is kept on the device; Undo and Redo walk the JSON patches; the dials
// (Speed → Hectic) react and "Try it for 5 s" runs it at full pace; Play it plays the game full-screen on the v2
// runtime. Then a Lite runner made in Create opens in Studio as a copy, card by card, with the converter's notes.
// With `STUDIO_SHOTS=<dir>` the screens are saved there (the step's look check).

type Hit = { target: { kind: string; id?: string }; box: { x: number; y: number; w: number; h: number } } | null;
const READY_MS = 20_000;
const shots = process.env.STUDIO_SHOTS;
const shot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
};

const inlineFrames = (page: Page): Frame[] => page.frames().filter((f) => f.url().startsWith(`${GAMES_ORIGIN}/play/`) && f.url().includes('game=inline'));
/** The world's frame once it runs a deck on the v2 runtime. */
async function worldFrame(page: Page): Promise<Frame> {
  let found: Frame | undefined;
  await expect
    .poll(
      async () => {
        for (const f of inlineFrames(page)) if ((await f.evaluate(() => document.body.dataset.runtime).catch(() => null)) === 'v2') found = f;
        return found !== undefined;
      },
      { timeout: READY_MS },
    )
    .toBe(true);
  return found as Frame;
}
const playersIn = (frame: Frame) => frame.evaluate(() => (window as unknown as { __sapGames?: number }).__sapGames ?? 0);

/** Where the thing `id` is drawn now (the middle of its box in the frame's own record), in page coordinates, if the finger lands on the world's tap layer there. */
async function thingAt(page: Page, frame: Frame, id: string): Promise<{ x: number; y: number } | null> {
  const host = await page.locator('[data-testid="studio-preview"] iframe').boundingBox();
  if (!host) return null;
  const box = await frame.evaluate((want) => {
    const parts = (window as unknown as { __sapParts?: () => Array<NonNullable<Hit>> }).__sapParts?.() ?? [];
    return parts.find((p) => p.target.kind === 'part' && p.target.id === want)?.box ?? null;
  }, id);
  if (!box) return null;
  const at = { x: host.x + box.x + box.w / 2, y: host.y + box.y + box.h / 2 };
  const clear = await page.evaluate(([x, y]) => !!document.elementFromPoint(x as number, y as number)?.closest('[data-testid="studio-tap"]'), [at.x, at.y]);
  return clear ? at : null;
}

/** A finger tap on the thing (it moves: aim again until its tray opens). */
async function tapThing(page: Page, frame: Frame, id: string) {
  await expect
    .poll(
      async () => {
        const at = await thingAt(page, frame, id);
        if (at) await tap(page, at);
        return page.getByTestId('tray-sheet').getAttribute('data-thing', { timeout: 1500 }).catch(() => null);
      },
      { timeout: READY_MS, intervals: [300, 600, 1000] },
    )
    .toBe(id);
}

const storedBody = (page: Page, thing: string) =>
  page.evaluate((id) => {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i) ?? '';
      if (!key.startsWith('sap:studio:')) continue;
      const record = JSON.parse(localStorage.getItem(key) ?? '{}') as { decks?: Array<{ deck: { things: Array<{ id: string; body: { is: string } }> } }> };
      return record.decks?.[0]?.deck.things.find((t) => t.id === id)?.body.is ?? null;
    }
    return null;
  }, thing);

test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
});

test('Studio behind the More door: a starter card, tap the frog for its stickers, swap one, undo, the dials, play it on v2', async ({ page }) => {
  test.setTimeout(150_000);
  await page.goto('/?create=1&debug=1');
  await page.getByTestId('create-studio').scrollIntoViewIfNeeded();
  await shot(page, 'studio-0-more-door');
  await page.getByTestId('create-studio').click();
  await expect(page.getByTestId('studio-home')).toBeVisible();
  await expect(page.getByTestId('studio-starter')).toHaveCount(8);
  await shot(page, 'studio-1-home');
  await page.locator('[data-testid="studio-starter"][data-starter="run-hop"]').click();

  // The world: the deck paused on the v2 runtime, the pill, the rail, Play it.
  await expect(page.getByTestId('studio-world')).toBeVisible();
  await expect(page.getByTestId('studio-pill')).toHaveText('Paused · tap anything to change it');
  const frame = await worldFrame(page);
  // It drew its first frame (the things where the card puts them) and holds still there.
  await expect(page.locator('[data-testid="studio-preview"] [data-testid="game-host"]')).toHaveAttribute('data-state', 'paused', { timeout: READY_MS });
  await shot(page, 'studio-2-world');

  // A finger on the frog opens its tray: six rows, the canvas's pills, "Reads as".
  await tapThing(page, frame, 'frog');
  const tray = page.getByTestId('tray-sheet');
  await expect(tray.getByTestId('tray-row')).toHaveCount(6);
  await expect(tray.locator('[data-tray="control"] [data-testid="tray-pill"]')).toHaveText(['Tap → Jump', 'Hold → Float']);
  await expect(page.getByTestId('tray-reads')).toContainText('Frog is');
  await tray.locator('[data-tray="body"] [data-pill="is"]').click();
  await shot(page, 'studio-3-tray');

  // Falls → Bounces: a new player on the new deck, kept on the device.
  const before = await playersIn(frame);
  await tray.locator('[data-testid="tray-choice"][data-choice="bounces"]').click();
  await expect(tray.locator('[data-tray="body"] [data-pill="is"]')).toHaveText('Bounces');
  await expect.poll(() => playersIn(frame)).toBeGreaterThan(before);
  await expect.poll(() => storedBody(page, 'frog')).toBe('bounces');
  await page.getByTestId('tray-done').click();

  // Undo and Redo: one patch step each way.
  await page.getByTestId('studio-undo').click();
  await expect.poll(() => storedBody(page, 'frog')).toBe('falls');
  await page.getByTestId('studio-redo').click();
  await expect.poll(() => storedBody(page, 'frog')).toBe('bounces');

  // The dials: Hectic, then Try it for 5 s.
  await page.getByTestId('studio-feel').click();
  const dials = page.getByTestId('dials-sheet');
  await dials.locator('[data-dial="speed"] [data-word="hectic"]').click();
  await expect(dials.locator('[data-dial="speed"] [data-word="hectic"]')).toHaveAttribute('aria-pressed', 'true');
  await dials.getByTestId('dials-try').click();
  await expect(page.getByTestId('studio-pill')).toHaveText('Trying it for 5 s');
  await shot(page, 'studio-4-dials');
  await expect(page.getByTestId('studio-pill')).toHaveText('Paused · tap anything to change it', { timeout: 10_000 });
  await dials.getByTestId('dials-close').click();

  // Play it: the game full-screen on the v2 runtime.
  await page.getByTestId('studio-play').click();
  await expect(page.getByTestId('studio-test')).toBeVisible();
  const played = page.getByTestId('studio-test').locator('iframe');
  await expect(played).toBeVisible();
  await expect
    .poll(async () => {
      for (const f of inlineFrames(page)) if ((await f.evaluate(() => document.body.dataset.runtime).catch(() => null)) === 'v2') return true;
      return false;
    }, { timeout: READY_MS })
    .toBe(true);
  await shot(page, 'studio-5-play');
});

test('a Lite runner opens in Studio as a copy with the converter’s notes', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/?create=1&debug=1');
  await page.getByTestId('create-new').click();
  await page.locator('[data-testid="pick-template"][data-template="runner"]').click();
  await expect(page.getByTestId('create-editor')).toBeVisible();
  await page.goto('/?create=1&studio=1&debug=1');
  await expect(page.getByTestId('studio-lite')).toHaveCount(1);
  await page.getByTestId('studio-lite').click();
  await expect(page.getByTestId('studio-world')).toBeVisible();
  await expect(page.getByTestId('studio-row-line')).toContainText('Run');
  await worldFrame(page);
  await expect(page.locator('[data-testid="studio-thing"]').first()).toBeVisible();
  await shot(page, 'studio-6-lite');
  // The Lite game is still in Your games, as it was.
  await page.getByTestId('sub-back').first().click();
  await expect(page.getByTestId('studio-row')).toHaveCount(1);
});
