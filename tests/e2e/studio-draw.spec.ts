import { createHash } from 'node:crypto';
import { expect, test, type Frame, type Page, type Route } from '@playwright/test';
import { GAMES_ORIGIN } from './playwright.config';
import { fingerPath } from './helpers/gestures';
import { skipWelcome } from './helpers/welcome';

// v2.0 step 16 (`crdraw0`), the Hero tray in Studio, on a phone. A teen (the e2e's stand-in account and tokens) opens the Run
// starter, taps the frog's picture on its tray, draws it with v1.2's pixel tool (finger strokes on the canvas), has it
// checked (the picture check answered by `page.route`: the drawing's PNG goes, a key comes back), and the world's runtime
// draws it (the frame got the drawing with the deck); then "Draw a thing" adds a drawn thing that takes stickers; Publish
// sends the deck with the drawings' keys and a poster. A guest reports someone else's brick on the shelf for everyone (the
// stand-in rows `window.__sapBrickShelf`, the reports `window.__sapBrickReports`): the brick is off the shelf at once and the
// report names it and its reason.
// With `STUDIO_SHOTS=<dir>` the screens are saved there (the step's look check).

const READY_MS = 20_000;
const USER = '0f8c2d3e-1a2b-4c5d-8e9f-0123456789ab';
const shots = process.env.STUDIO_SHOTS;
const shot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
};

type Stored = { id: string; deck: { things: Array<{ id: string; name: string; look: { art: string }; body: { is: string } }>; cards: Array<{ put: Array<{ of: string }> }> } };
const storedDecks = (page: Page) =>
  page.evaluate(() => {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i) ?? '';
      if (key.startsWith('sap:studio:')) return (JSON.parse(localStorage.getItem(key) ?? '{}') as { decks: Stored[] }).decks;
    }
    return [] as Stored[];
  });
const worldFrame = (page: Page): Frame | undefined => page.frames().find((f) => f.url().startsWith(`${GAMES_ORIGIN}/play/`));
/** The world's runtime: the own pictures it loaded (a drawing). */
const picturesDrawn = (page: Page) => worldFrame(page)?.evaluate(() => Number((window as unknown as { __sapRuntime?: () => { pictures?: number } }).__sapRuntime?.().pictures ?? 0)).catch(() => 0) ?? Promise.resolve(0);

/** A starter's game in Studio's world, its first frame drawn and held. */
async function openStarter(page: Page, starter: string) {
  await page.goto(`/?create=1&studio=1&start=${starter}&debug=1`);
  await expect(page.getByTestId('studio-world')).toBeVisible({ timeout: READY_MS });
  await expect(page.locator('[data-testid="studio-preview"] [data-testid="game-host"]')).toHaveAttribute('data-state', 'paused', { timeout: READY_MS });
  return new URL(page.url()).searchParams.get('deck') ?? '';
}

/** Finger strokes on the pixel tool's canvas (by fractions of its box), resting before each lift, then Use this drawing. */
async function drawAndUse(page: Page, second = false) {
  const sheet = page.getByTestId('draw-sheet');
  await expect(sheet).toBeVisible();
  const box = await page.getByTestId('draw-canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  const at = (fx: number, fy: number) => ({ x: Math.round(box.x + box.width * fx), y: Math.round(box.y + box.height * fy) });
  await fingerPath(page, [at(0.3, 0.3), at(0.7, 0.3), at(0.7, 0.7), at(0.3, 0.7)], { restMs: 120 });
  await fingerPath(page, second ? [at(0.2, 0.8), at(0.8, 0.2)] : [at(0.4, 0.45), at(0.6, 0.55)], { restMs: 120 });
  await expect.poll(() => sheet.evaluate((el) => Number(el.getAttribute('data-painted')))).toBeGreaterThan(20);
  await page.getByTestId('draw-use').click();
  await expect(sheet).toHaveCount(0);
}

test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
});

test('a teen draws the frog in the Hero tray: checked, worn under its key, drawn by the world; a drawn thing takes stickers; Publish sends the keys', async ({ page }) => {
  test.setTimeout(150_000);
  await page.addInitScript(() => {
    const at = '2026-11-23T10:00:00.000Z';
    localStorage.setItem('sap:guest', JSON.stringify({ id: 'e2e-guest-hero', createdAt: at }));
    localStorage.setItem('sap:account', JSON.stringify({ id: 'e2e-hero-account', createdAt: at, upgradedAt: at, formerGuestId: 'e2e-guest-hero', name: 'Tia', band: 'teen', handle: 'tia_draws', avatar: 'star-pink' }));
    const w = window as unknown as { __sapPublishToken?: string; __sapPhotoCheckToken?: string };
    w.__sapPublishToken = 'e2e-token';
    w.__sapPhotoCheckToken = 'e2e-token';
  });
  // The check's key names the bytes' sha256 (the app checks it against what it sent).
  const checks: Array<{ type: string | undefined; bytes: number }> = [];
  const keys: string[] = [];
  await page.route('**/api/photos/check', async (route: Route) => {
    const body = route.request().postDataBuffer() ?? Buffer.alloc(0);
    checks.push({ type: route.request().headers()['content-type'], bytes: body.length });
    keys.push(`photos/${USER}/${createHash('sha256').update(body).digest('hex')}.png`);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ verdict: 'approved', key: keys.at(-1), drawing: true }) });
  });
  const sent: Array<Record<string, unknown>> = [];
  await page.route('**/api/games/publish', async (route: Route) => {
    const body = route.request().postDataJSON() as Record<string, unknown>;
    sent.push(body);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ verdict: 'live', id: (body.game as { id: string }).id, creator: 'tia_draws', publishedAt: '2026-11-26T12:00:00Z', poster: null }) });
  });
  const id = await openStarter(page, 'run-hop');

  // The frog's tray: its Look's picture is a door to the Hero tray.
  await page.locator('[data-testid="studio-thing"][data-thing="frog"]').click();
  const tray = page.getByTestId('tray-sheet');
  await expect(tray.getByTestId('tray-picture')).toHaveText('From the pack');
  await tray.getByTestId('tray-picture').click();
  const sheet = page.getByTestId('picture-sheet');
  await expect(sheet.getByRole('heading')).toHaveText('Frog’s picture');
  await expect(sheet.locator('[data-testid="picture-pack"]')).toHaveCount(12);
  await expect(sheet.locator('[data-testid="picture-pack"][data-slot="hero"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(sheet).toContainText('Drawings are checked before a game with one can be shared.');
  await shot(page, 'step16-1-hero-tray');

  // Draw it: the pixel tool, finger strokes, Use this drawing: checked (a PNG), worn under its key.
  await sheet.getByTestId('picture-draw').click();
  await expect(page.getByTestId('draw-sheet')).toContainText('For “Frog”. The library’s colours only.');
  await shot(page, 'step16-2-pixel-tool');
  await drawAndUse(page);
  expect(checks).toEqual([{ type: 'image/png', bytes: expect.any(Number) }]);
  const KEY = keys[0] ?? '';
  await expect.poll(async () => (await storedDecks(page)).find((d) => d.id === id)?.deck.things.find((t) => t.id === 'frog')?.look.art).toBe(KEY);
  await expect(sheet.locator(`[data-testid="picture-drawing"][data-ref="${KEY}"]`)).toHaveAttribute('aria-pressed', 'true');
  await expect(sheet.getByTestId('picture-edit')).toBeVisible();
  // The world plays it: the frame was handed this device's copy with the deck, and the runtime loaded it.
  await expect(page.locator('[data-testid="studio-preview"] [data-testid="game-host"]')).toHaveAttribute('data-state', 'paused', { timeout: READY_MS });
  await expect.poll(() => picturesDrawn(page), { timeout: READY_MS }).toBeGreaterThanOrEqual(1);
  await shot(page, 'step16-3-frog-drawn');

  // Draw a thing: a new drawn thing on the card, its tray open; it takes stickers like any other.
  await sheet.getByTestId('picture-done').click();
  await page.getByTestId('tray-done').click();
  await page.getByTestId('studio-draw-thing').scrollIntoViewIfNeeded();
  await page.getByTestId('studio-draw-thing').click();
  await drawAndUse(page, true);
  const KEY_2 = keys[1] ?? '';
  expect(KEY_2).not.toBe(KEY);
  await expect(page.getByTestId('tray-sheet')).toHaveAttribute('data-thing', 'drawing');
  await page.locator('[data-testid="tray-row"][data-tray="body"] [data-testid="tray-pill"][data-pill="is"]').click();
  await page.locator('[data-testid="tray-choice"][data-choice="floats"]').click();
  await expect.poll(async () => (await storedDecks(page)).find((d) => d.id === id)?.deck.things.find((t) => t.id === 'drawing')).toMatchObject({ name: 'Drawing', look: { art: KEY_2 }, body: { is: 'floats' } });
  const deck = (await storedDecks(page)).find((d) => d.id === id)?.deck;
  expect(deck?.cards[0]?.put.some((p) => p.of === 'drawing')).toBe(true);
  await expect(page.locator('[data-testid="studio-thing"][data-thing="drawing"]')).toHaveText('Drawing');
  await expect.poll(() => picturesDrawn(page), { timeout: READY_MS }).toBeGreaterThanOrEqual(2);

  // Publish: the deck goes with the drawings' keys (none still on the device) and a poster.
  await page.getByTestId('tray-done').click();
  // (The whole world in view for the look check: the drawn thing stands in its upper half.)
  await page.evaluate(() => document.querySelector('.studio-world .grid')?.scrollTo(0, 0));
  await shot(page, 'step16-4-drawn-thing');
  await page.getByTestId('studio-name').fill('Pixel Pond');
  await page.getByTestId('studio-publish').click();
  await expect(page.getByTestId('studio-publish-state')).toHaveText('Pixel Pond passed the checks. It’s saved for when Studio games open to players.', { timeout: READY_MS });
  const game = sent[0]?.game as { things: Array<{ id: string; look: { art: string } }> } | undefined;
  expect(game?.things.find((t) => t.id === 'frog')?.look.art).toBe(KEY);
  expect(game?.things.find((t) => t.id === 'drawing')?.look.art).toBe(KEY_2);
  expect(JSON.stringify(game)).not.toContain('photo:');
  expect(typeof sent[0]?.poster).toBe('string');
});

test('a guest reports someone else’s brick on the shelf: a reason, Send report, off the shelf at once, the report names it', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    const w = window as unknown as { __sapBrickShelf?: unknown; __sapBrickReports?: unknown[] };
    w.__sapBrickReports = [];
    w.__sapBrickShelf = [
      {
        id: 'b-kofibees01',
        title: 'Buzzing bee',
        creator: 'kofi',
        published_at: '2026-11-26T09:00:00Z',
        brick: { v: 2, brick: 'b-kofibees01', title: 'Buzzing bee', creator: 'kofi', things: [{ id: 'bee', name: 'Bee', look: { art: 'pack:enemy-1', size: 'small' }, body: { is: 'floats' } }], put: [{ of: 'bee', x: 220, y: 300 }] },
      },
      {
        id: 'b-anahive001',
        title: 'Bee hive',
        creator: 'ana',
        published_at: '2026-11-26T08:00:00Z',
        brick: { v: 2, brick: 'b-anahive001', title: 'Bee hive', creator: 'ana', things: [{ id: 'hive', name: 'Hive', look: { art: 'pack:prop-2' }, body: { is: 'still' } }], put: [{ of: 'hive', x: 120, y: 300 }] },
      },
    ];
  });
  await openStarter(page, 'mixed-frog');
  await page.getByTestId('brick-drop').click();
  const shelf = page.getByTestId('shelf-sheet');
  await expect(shelf.locator('[data-testid="shelf-brick"][data-from="shelf"]')).toHaveCount(2);
  await shelf.locator('[data-testid="shelf-report"][data-brick="b-kofibees01"]').click();
  const box = shelf.getByTestId('shelf-report-box');
  await expect(box).toContainText('Report Buzzing bee?');
  await box.locator('[data-testid="shelf-report-reason"][data-reason="copied"]').click();
  await expect(box.locator('[data-testid="shelf-report-reason"][data-reason="copied"]')).toHaveAttribute('aria-pressed', 'true');
  await box.scrollIntoViewIfNeeded();
  await shot(page, 'step16-5-report-brick');
  await box.getByTestId('shelf-report-send').click();
  await expect(shelf.getByTestId('shelf-reported')).toHaveText('Thanks. Buzzing bee is off the shelf while it’s looked at.');
  await expect(shelf.locator('[data-testid="shelf-brick"][data-from="shelf"]')).toHaveCount(1);
  await expect(shelf.locator('[data-testid="shelf-brick"][data-brick="b-kofibees01"]')).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __sapBrickReports?: unknown[] }).__sapBrickReports)).toEqual([{ brick: 'b-kofibees01', reason: 'copied' }]);
  await shelf.getByTestId('shelf-reported').scrollIntoViewIfNeeded();
  await shot(page, 'step16-6-reported');

  // Opened again (a reload): the reported brick stays off this device's shelf.
  await page.reload();
  await expect(page.getByTestId('studio-world')).toBeVisible({ timeout: READY_MS });
  await page.getByTestId('brick-drop').click();
  await expect(page.getByTestId('shelf-sheet').locator('[data-testid="shelf-brick"][data-from="shelf"]')).toHaveCount(1);
  await expect(page.getByTestId('shelf-sheet').locator('[data-testid="shelf-brick"][data-brick="b-anahive001"]')).toHaveCount(1);
});
