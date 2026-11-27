import { createHash } from 'node:crypto';
import { expect, test, type Frame, type Locator, type Page, type Route } from '@playwright/test';
import { fingerPath, swipe, tap } from './helpers/gestures';
import { tapToPlay } from './helpers/card';
import { GAMES_ORIGIN } from './playwright.config';
import { livePreviews } from './helpers/clips';
import { handOrder } from './helpers/order';
import { skipWelcome } from './helpers/welcome';

// v1.2 step 6 (`crdraw0`), Draw it yourself, on a phone. A 13-to-15 account taps the runner in the editor's preview,
// picks "Draw your own" in its sheet and draws with finger strokes on the pixel tool's canvas (the canvas takes the
// finger, the sheet and the page do not move), floods the background with Fill and takes it back with Undo, and uses
// the drawing: the picture check (`/api/photos/check`, answered here with a dev-only stand-in token) approves it,
// the draft names its key, the preview frame plays this device's copy, Test on this phone plays it and Publish (the
// function answered here) sends the key. A guest draws too and Publish asks them to sign in, nothing sent. The
// keyboard paints a pixel with the arrow keys and Space. The catalog's drawn game plays in the feed.

type InlineGame = { title: string; assets: Record<string, string> };
type Hit = { target: { kind: string; id?: string }; box: { x: number; y: number; w: number; h: number } } | null;
const USER = '0f8c2d3e-1a2b-4c5d-8e9f-0123456789ab';

const inlineFrames = (page: Page): Frame[] => page.frames().filter((f) => f.url().startsWith(`${GAMES_ORIGIN}/play/`) && f.url().includes('game=inline'));
const gameIn = (frame: Frame) => frame.evaluate(() => (window as unknown as { __sapGame?: () => InlineGame | null }).__sapGame?.() ?? null);

async function previewFrame(page: Page, title: string): Promise<Frame> {
  let found: Frame | undefined;
  await expect
    .poll(
      async () => {
        for (const f of inlineFrames(page)) if ((await gameIn(f).catch(() => null))?.title === title) found = f;
        return found !== undefined;
      },
      { timeout: 15_000 },
    )
    .toBe(true);
  return found as Frame;
}

/** A finger tap on the preview where the runner is drawn, again (it moves) until its sheet opens. */
async function tapRunner(page: Page, frame: Frame) {
  const layer = page.getByTestId('preview-tap');
  const sheet = page.getByTestId('part-sheet');
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const box = await layer.boundingBox();
    const at = await frame.evaluate(() => {
      const hit = (window as unknown as { __sapHit?: (x: number, y: number) => Hit }).__sapHit;
      if (!hit) return null;
      for (let y = 6; y < innerHeight; y += 6) for (let x = 6; x < innerWidth; x += 6) {
        const found = hit(x, y);
        if (found?.target.kind === 'slot' && found.target.id === 'runner') return { x: found.box.x + found.box.w / 2, y: found.box.y + found.box.h / 2 };
      }
      return null;
    });
    if (box && at) {
      await tap(page, { x: Math.round(box.x + at.x), y: Math.round(box.y + at.y) });
      try {
        await expect(sheet).toHaveAttribute('data-part', 'slot:runner', { timeout: 2500 });
        return;
      } catch {
        if (await sheet.count()) await page.getByTestId('part-sheet-close').click();
      }
    } else await page.waitForTimeout(400);
  }
  throw new Error('no sheet for the runner');
}

/** A finger tap on the middle of an element, brought to the middle of the screen first. */
async function tapOn(page: Page, target: Locator) {
  await target.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'nearest' }));
  const box = await target.boundingBox();
  if (!box) throw new Error('nothing to tap');
  await tap(page, { x: Math.round(box.x + box.width / 2), y: Math.round(box.y + box.height / 2) });
}

async function signedIn(page: Page, band: 'adult' | 'teen') {
  await page.addInitScript((who) => {
    const at = '2026-11-23T10:00:00.000Z';
    localStorage.setItem('sap:guest', JSON.stringify({ id: 'e2e-guest-draw', createdAt: at }));
    localStorage.setItem('sap:account', JSON.stringify({ id: 'e2e-draw-account', createdAt: at, upgradedAt: at, formerGuestId: 'e2e-guest-draw', name: 'Tia', band: who, handle: 'tia_draws', avatar: 'star-pink' }));
    const w = window as unknown as { __sapPublishToken?: string; __sapPhotoCheckToken?: string };
    w.__sapPublishToken = 'e2e-token';
    w.__sapPhotoCheckToken = 'e2e-token';
  }, band);
}

async function newRunner(page: Page, title: string) {
  await page.goto('/?create=1&debug=1');
  await page.getByTestId('create-classic').click();
  await page.locator('[data-testid="pick-template"][data-template="runner"]').click();
  await expect(page.getByTestId('create-editor')).toHaveAttribute('data-template', 'runner');
  await page.locator('[data-field="title"] input').fill(title);
}

/** Points across the canvas, by fractions of its box. */
async function onCanvas(page: Page, fractions: Array<[number, number]>) {
  const box = await page.getByTestId('draw-canvas').boundingBox();
  if (!box) throw new Error('no canvas');
  return fractions.map(([fx, fy]) => ({ x: Math.round(box.x + box.width * fx), y: Math.round(box.y + box.height * fy) }));
}

const painted = (page: Page) => page.getByTestId('draw-sheet').evaluate((el) => Number(el.getAttribute('data-painted')));
const savedRunner = (page: Page, owner: string) =>
  page.evaluate((who) => {
    const raw = localStorage.getItem(`sap:creations:${who}`);
    const games = raw ? (JSON.parse(raw) as { games: Array<{ draft: { assets: Record<string, string> } }> }).games : [];
    return games[0]?.draft.assets.runner ?? null;
  }, owner);

test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
});

test('a teen draws the runner from the preview: finger strokes, fill and undo, checked, in the preview, a test run and published', async ({ page }) => {
  test.setTimeout(180_000);
  await signedIn(page, 'teen');
  const checks: Array<{ type: string | undefined; bytes: number }> = [];
  let key = '';
  await page.route('**/api/photos/check', async (route: Route) => {
    const body = route.request().postDataBuffer() ?? Buffer.alloc(0);
    checks.push({ type: route.request().headers()['content-type'], bytes: body.length });
    key = `photos/${USER}/${createHash('sha256').update(body).digest('hex')}.png`;
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ verdict: 'approved', key, drawing: true }) });
  });
  const sent: Array<{ game?: InlineGame }> = [];
  await page.route('**/api/games/publish', async (route: Route) => {
    const body = route.request().postDataJSON() as { game?: InlineGame & { id?: string } };
    sent.push(body);
    await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ verdict: 'live', id: body.game?.id, creator: 'tia_draws', publishedAt: '2026-11-23T12:00:00Z' }) });
  });

  await newRunner(page, 'Pixel Pal');
  const editor = page.getByTestId('create-editor');
  await expect(editor).toHaveAttribute('data-photos', 'teen');
  await expect(page.getByTestId('photo-open')).toHaveCount(0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await tapRunner(page, await previewFrame(page, 'Pixel Pal'));
  await tapOn(page, page.getByTestId('sheet-draw-open'));
  const sheet = page.getByTestId('draw-sheet');
  await expect(sheet).toHaveAttribute('data-size', '32');
  await expect(page.getByTestId('draw-canvas')).toBeFocused();

  // Finger strokes: only the canvas takes them (the sheet's scroll and the page's stay where they were, no zoom).
  const panel = sheet.locator('.sheet__panel');
  const before = await panel.evaluate((el) => ({ sheet: el.scrollTop, page: window.scrollY, zoom: window.visualViewport?.scale ?? 1 }));
  await fingerPath(page, await onCanvas(page, [[0.25, 0.3], [0.75, 0.3], [0.75, 0.7]]));
  await fingerPath(page, await onCanvas(page, [[0.3, 0.75], [0.3, 0.45]]));
  const stroked = await painted(page);
  expect(stroked).toBeGreaterThan(30);
  expect(await panel.evaluate((el) => ({ sheet: el.scrollTop, page: window.scrollY, zoom: window.visualViewport?.scale ?? 1 }))).toEqual(before);

  // Fill floods the see-through background; Undo takes the fill back as one step.
  await tapOn(page, page.locator('[data-testid="draw-tool"][data-tool="fill"]'));
  await tap(page, (await onCanvas(page, [[0.04, 0.04]]))[0]);
  await expect.poll(() => painted(page)).toBeGreaterThan(900);
  await tapOn(page, page.getByTestId('draw-undo'));
  await expect.poll(() => painted(page)).toBe(stroked);

  // The rest of the sheet still scrolls under a finger (only the canvas holds it).
  const tall = await panel.evaluate((el) => el.scrollHeight > el.clientHeight + 40);
  if (tall) {
    const note = await sheet.locator('.photo__note').first().boundingBox();
    const from = note ? { x: Math.round(note.x + 20), y: Math.round(Math.min(note.y + note.height / 2, 760)) } : undefined;
    await panel.evaluate((el) => el.scrollTo(0, 0));
    await swipe(page, 'up', { from, distance: 200, durationMs: 300, restMs: 120 });
    await expect.poll(() => panel.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  }

  // Use this drawing: checked first (a PNG), then the slot names its key and the tile shows it.
  await tapOn(page, page.getByTestId('draw-use'));
  await expect(sheet).toHaveCount(0);
  expect(checks).toEqual([{ type: 'image/png', bytes: expect.any(Number) }]);
  await expect.poll(() => savedRunner(page, 'e2e-draw-account')).toBe(key);
  await expect(page.locator('[data-asset-slot="runner"][data-look="drawing"]').first()).toHaveAttribute('aria-pressed', 'true');
  // The preview plays this device's copy of the drawing (a PNG data URL, handed over with the game).
  await expect.poll(async () => (await gameIn(await previewFrame(page, 'Pixel Pal')))?.assets.runner ?? '', { timeout: 15_000 }).toMatch(/^data:image\/png;base64,/);

  // Test on this phone: a tap on it runs it with the drawing (v2.0 step 10+: no Play pill).
  if (await page.getByTestId('part-sheet').count()) await page.getByTestId('part-sheet-close').click();
  await page.getByTestId('test-draft').click();
  const card = page.getByTestId('test-player').getByTestId('game-card');
  await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: 15_000 });
  await tapToPlay(page, card);
  await expect(card).toHaveAttribute('data-phase', /playing|over/);
  await expect.poll(async () => (inlineFrames(page)[0] ? (await gameIn(inlineFrames(page)[0] as Frame))?.assets.runner : '') ?? '', { timeout: 15_000 }).toMatch(/^data:image\/png/);
  await page.keyboard.press('Escape');
  await expect(editor).toBeVisible();

  // Publish: the function gets the drawing's key; the game is live.
  await page.getByTestId('publish').click();
  await expect(page.getByTestId('publish-note')).toContainText('Pixel Pal is live');
  expect(sent.at(-1)?.game?.assets.runner).toBe(key);
});

test('a guest draws on the device and is asked to sign in at Publish; nothing is sent', async ({ page }) => {
  test.setTimeout(120_000);
  const away: string[] = [];
  page.on('request', (request) => {
    if (/\/api\//.test(request.url())) away.push(request.url());
  });
  await newRunner(page, 'Guest Doodle');
  await expect(page.getByTestId('create-editor')).toHaveAttribute('data-photos', 'guest');
  const open = page.locator('[data-testid="draw-open"][data-asset-slot="runner"]');
  await expect(open).toHaveText('Draw your own');
  await tapOn(page, open);
  await expect(page.getByTestId('draw-sheet')).toBeVisible();
  await expect(page.getByTestId('draw-sheet')).toContainText('Your drawing stays on this device.');
  await fingerPath(page, await onCanvas(page, [[0.2, 0.5], [0.8, 0.5]]));
  await expect.poll(() => painted(page)).toBeGreaterThan(10);
  await tapOn(page, page.getByTestId('draw-use'));
  await expect(page.getByTestId('draw-sheet')).toHaveCount(0);
  const guest = await page.evaluate(() => JSON.parse(localStorage.getItem('sap:guest') ?? '{}').id as string);
  await expect.poll(() => savedRunner(page, guest)).toMatch(/^photo:p-[a-z0-9]{10}$/);
  await expect(open).toHaveText('Edit your drawing');
  await page.getByTestId('publish').click();
  await expect(page.getByTestId('publish-note')).toContainText('Guest Doodle is in your feed on this device. Sign in on your profile to publish it for everyone.');
  expect(away).toEqual([]);
});

test('the keyboard draws a pixel: arrows move the cursor, Space paints, the line says where; Escape closes', async ({ page }) => {
  await newRunner(page, 'Key Pixel');
  const open = page.locator('[data-testid="draw-open"][data-asset-slot="runner"]');
  await open.scrollIntoViewIfNeeded();
  await open.focus();
  await page.keyboard.press('Enter');
  const canvas = page.getByTestId('draw-canvas');
  await expect(canvas).toBeFocused();
  for (const key of ['ArrowRight', 'ArrowRight', 'ArrowRight', 'ArrowDown', 'ArrowDown']) await page.keyboard.press(key);
  await expect(page.getByTestId('draw-cursor')).toHaveText('Column 20, row 19: see-through');
  await page.keyboard.press('Space');
  await expect(page.getByTestId('draw-cursor')).toHaveText('Column 20, row 19: Neon main');
  expect(await painted(page)).toBe(1);
  // The focus ring shows on the canvas and the next control (Tab).
  expect(await canvas.evaluate((el) => el.matches(':focus-visible'))).toBe(true);
  await page.keyboard.press('Tab');
  await expect(page.locator('[data-testid="draw-tool"][data-tool="pencil"]')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('draw-sheet')).toHaveCount(0);
  await expect(open).toBeFocused();
});

test('the catalog’s drawn game plays in the feed: its runner is the drawing’s PNG', async ({ page }) => {
  test.setTimeout(90_000);
  await handOrder(page);
  await livePreviews(page);
  await page.goto('/?g=pixel-pup&debug=1');
  const card = page.locator('[data-testid="game-card"][data-active="true"]');
  await expect(card.getByRole('heading', { level: 2 })).toHaveText('Pixel Pup');
  await expect(card.locator('[data-testid="game-host"]')).toHaveAttribute('data-state', /ready|playing/, { timeout: 15_000 });
  const frame = page.frames().find((f) => f.url().startsWith(`${GAMES_ORIGIN}/play/`) && f.url().includes('pixel-pup')) as Frame;
  expect(frame, 'the game frame').toBeDefined();
  // The frame loaded the drawing's PNG (the game's own asset beside its poster), not a library picture.
  await expect
    .poll(() => frame.evaluate(() => performance.getEntriesByType('resource').map((e) => new URL(e.name).pathname).filter((path) => path.includes('/pixel-pup/') || path.includes('/runner/runner/'))), { timeout: 15_000 })
    .toContain('/catalog/assets/pixel-pup/runner.png');
  await tapToPlay(page, card);
  await expect(card).toHaveAttribute('data-phase', /playing|over/);
  // A finger tap jumps the drawn pup.
  const box = await card.boundingBox();
  if (!box) throw new Error('no card');
  await expect
    .poll(
      async () => {
        await tap(page, { x: Math.round(box.x + box.width * 0.5), y: Math.round(box.y + box.height * 0.3) });
        return frame.evaluate(() => (window as unknown as { __sapInspect?: () => { grounded?: boolean } }).__sapInspect?.()?.grounded);
      },
      { timeout: 10_000 },
    )
    .toBe(false);
});
