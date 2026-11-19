import { createHash } from 'node:crypto';
import path from 'node:path';
import { expect, test, type Frame, type Page } from '@playwright/test';
import { swipe, tap } from './helpers/gestures';
import { GAMES_ORIGIN } from './playwright.config';
import { skipWelcome } from './helpers/welcome';

// Your own picture as a game asset (step 36), on a phone. A signed-in account of 16 and over (the device's
// identity seeded as Supabase would leave it: `sap:account` with `band: 'adult'`; the e2e runs without
// Supabase) opens the editor, adds a picture from a fixture file to the runner slot through the photo tool
// (frame, remove the background, the consent box, Use this picture), sees it in the live preview (the
// frame's game has the picture as a data: URL, handed over with the game), tests it in play mode, and
// publishes: the feed opens on it, it plays there and again after a reload (the picture comes back from
// the device's IndexedDB), and it is listed as kept on this device. No request leaves localhost. A teen
// account and a guest get no photo option; the guest gets one line inviting a sign-in.

const FIXTURE = path.join(__dirname, 'fixtures', 'photo.png');
type InlineGame = { title: string; assets: Record<string, string> };

const inlineFrames = (page: Page): Frame[] => page.frames().filter((f) => f.url().startsWith(`${GAMES_ORIGIN}/play/`) && f.url().includes('game=inline'));
const runnerIn = (frame: Frame) => frame.evaluate(() => ((window as unknown as { __sapGame?: () => InlineGame | null }).__sapGame?.() ?? null)?.assets.runner ?? null);

/** The device's identity as a sign-in leaves it: the guest it grew from and the account with its age band. */
async function signedIn(page: Page, band: 'adult' | 'teen') {
  await page.addInitScript((ageBand) => {
    const at = '2026-11-18T10:00:00.000Z';
    localStorage.setItem('sap:guest', JSON.stringify({ id: 'e2e-guest-photo', createdAt: at }));
    localStorage.setItem('sap:account', JSON.stringify({ id: `e2e-${ageBand}-account`, createdAt: at, upgradedAt: at, formerGuestId: 'e2e-guest-photo', name: 'Robin', band: ageBand }));
  }, band);
}

/** New game, the runner template, the editor open. */
async function newRunner(page: Page) {
  await page.goto('/?create=1&debug=1');
  await page.getByTestId('create-new').click();
  await page.locator('[data-testid="pick-template"][data-template="runner"]').click();
  await expect(page.getByTestId('create-editor')).toHaveAttribute('data-template', 'runner');
}

test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
});

test('an adult account puts its own picture in the runner slot: the preview, a test run and the feed play it, kept on this device', async ({ page }) => {
  test.setTimeout(150_000);
  const requests: string[] = [];
  page.on('request', (request) => requests.push(request.url()));
  await signedIn(page, 'adult');
  await newRunner(page);
  const editor = page.getByTestId('create-editor');
  await expect(editor).toHaveAttribute('data-photos', 'allowed');
  await expect(page.getByTestId('photo-sign-in')).toHaveCount(0);
  await expect(page.locator('[data-testid="photo-open"]')).toHaveCount(4);

  // The photo tool: a picture from the device (the fixture file), framed, its background cut.
  await page.locator('[data-testid="photo-open"][data-asset-slot="runner"]').click();
  const sheet = page.getByTestId('photo-sheet');
  await expect(sheet).toHaveAttribute('data-state', 'choosing');
  await expect(sheet.getByTestId('photo-camera')).toHaveAttribute('capture', '');
  await sheet.getByTestId('photo-file').setInputFiles(FIXTURE);
  await expect(sheet).toHaveAttribute('data-state', 'framing');
  await expect(sheet.getByTestId('photo-box')).toBeVisible();
  // Zoom in a little (the slider by keyboard) and drag the picture sideways with a finger on the box.
  await sheet.getByTestId('photo-zoom').focus();
  await sheet.getByTestId('photo-zoom').press('ArrowRight');
  await sheet.getByTestId('photo-zoom').press('ArrowRight');
  await expect(sheet.getByTestId('photo-zoom')).toHaveValue('1.1');
  const box = await sheet.getByTestId('photo-box').boundingBox();
  if (!box) throw new Error('no picture box');
  await swipe(page, 'left', { from: { x: Math.round(box.x + box.width * 0.7), y: Math.round(box.y + box.height / 2) }, distance: Math.round(box.width * 0.3) });
  await sheet.getByTestId('photo-remove-background').click();
  await expect(sheet.getByTestId('photo-undo')).toBeEnabled();

  // The consent gate: nothing is placed until the box is ticked.
  await sheet.getByTestId('photo-use').click({ force: true });
  await expect(sheet.getByTestId('photo-say')).toHaveText('Tick the box first.');
  await sheet.getByTestId('photo-consent').check();
  await sheet.getByTestId('photo-use').click();
  await expect(sheet).toHaveCount(0);
  const tile = page.locator('[data-asset-slot="runner"][data-look="photo"]');
  await expect(tile).toHaveAttribute('aria-pressed', 'true');
  await expect(tile.locator('img')).toHaveAttribute('src', /^data:image\/(webp|png);base64,/);
  await expect(page.getByTestId('photo-held')).toContainText('stays on this device');

  // The live preview runs the picture: handed to the frame with the game, as a data: URL.
  const host = page.locator('[data-testid="create-preview"] [data-testid="game-host"]');
  await expect.poll(() => inlineFrames(page).length).toBe(1);
  const preview = inlineFrames(page)[0] as Frame;
  await expect.poll(() => runnerIn(preview), { timeout: 15_000 }).toMatch(/^data:image\/(webp|png);base64,/);
  await expect(host).toHaveAttribute('data-state', 'playing');
  const bytes = await preview.evaluate(() => {
    const data = (window as unknown as { __sapGame?: () => InlineGame | null }).__sapGame?.()?.assets.runner ?? '';
    return Math.floor(((data.length - data.indexOf(',') - 1) * 3) / 4);
  });
  expect(bytes, 'under 200 KB').toBeLessThanOrEqual(200 * 1024);

  // Test on this phone: Play runs it with the picture.
  await page.locator('[data-field="title"] input').fill('Selfie Sprint');
  await page.getByTestId('test-draft').click();
  const card = page.getByTestId('test-player').getByTestId('game-card');
  await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: 15_000 });
  const playBox = await card.locator('.card__play').boundingBox();
  if (!playBox) throw new Error('no Play pill');
  await tap(page, { x: Math.round(playBox.x + playBox.width / 2), y: Math.round(playBox.y + playBox.height / 2) });
  await expect(card).toHaveAttribute('data-phase', /playing|over/);
  await expect.poll(() => runnerIn(inlineFrames(page)[0] as Frame), { timeout: 15_000 }).toMatch(/^data:image\//);
  // Mid-run the Back icon has faded with the card's chrome (v1.1 step 1): Escape is the keyboard's way back.
  await page.keyboard.press('Escape');
  await expect(editor).toBeVisible();

  // Publish: on this device only, said so; the feed opens on it and plays the picture.
  await page.getByTestId('publish').click();
  await expect(page.getByTestId('publish-note')).toContainText('Selfie Sprint is in your feed on this device. Its picture wasn’t checked, so it stays here.');
  const active = page.locator('[data-testid="game-card"][data-active="true"]');
  await expect(active.getByRole('heading', { level: 2 })).toHaveText('Selfie Sprint');
  await expect(active.getByTestId('creator-line').getByText('Robin')).toBeVisible(); // v1.1 step 3: the creator line (no handle picked yet: the first name, no link)
  await expect(active.locator('[data-testid="game-host"]')).toHaveAttribute('data-state', 'playing', { timeout: 15_000 });
  await expect.poll(() => runnerIn(inlineFrames(page)[0] as Frame), { timeout: 15_000 }).toMatch(/^data:image\//);

  // A reload: the feed's card reads the picture back from this device's IndexedDB.
  await page.reload();
  await expect(page.locator('[data-testid="game-card"][data-active="true"] [data-testid="game-host"]')).toHaveAttribute('data-state', 'playing', { timeout: 15_000 });
  await expect.poll(() => runnerIn(inlineFrames(page)[0] as Frame), { timeout: 15_000 }).toMatch(/^data:image\//);

  // Listed as kept on this device, with why.
  await page.goto('/?create=1&debug=1');
  const row = page.locator('[data-creation]').first();
  await expect(row).toHaveAttribute('data-state', 'held');
  await expect(row.getByTestId('creation-state')).toHaveText('On this device');

  // Nothing left the device: every request stayed on the two local origins (or was a data: URL).
  const elsewhere = requests.filter((url) => !/^(http:\/\/localhost:517[34]\/|data:|blob:)/.test(url));
  expect(elsewhere).toEqual([]);
});

test('a teen account (13 to 15) gets the library only, no photo option', async ({ page }) => {
  await signedIn(page, 'teen');
  await newRunner(page);
  await expect(page.getByTestId('create-editor')).toHaveAttribute('data-photos', 'teen');
  await expect(page.locator('[data-asset-slot="runner"][data-look="neon"]')).toBeVisible();
  await expect(page.getByTestId('photo-open')).toHaveCount(0);
  await expect(page.getByTestId('photo-sign-in')).toHaveCount(0);
});

test('a guest (age unknown) gets the library and one line inviting a sign-in', async ({ page }) => {
  await newRunner(page);
  await expect(page.getByTestId('create-editor')).toHaveAttribute('data-photos', 'guest');
  await expect(page.locator('[data-asset-slot="runner"][data-look="neon"]')).toBeVisible();
  await expect(page.getByTestId('photo-open')).toHaveCount(0);
  await expect(page.getByTestId('photo-sign-in')).toHaveText('Sign in on your profile to use your own pictures.');
});

// Step 37: the check before a picture can be shared, with the web origin's function mocked (the e2e runs
// without Supabase: a dev-only stand-in token, `window.__sapPhotoCheckToken`, lets the photo tool call
// `/api/photos/check`, which `page.route` answers). The answers: approved (the draft names the bucket key,
// the game is shared like any other), refused (one calm line, nothing placed), and a failure (the picture
// stays on this device, as in step 36).
test.describe('the picture check before sharing (step 37)', () => {
  const USER = '0f8c2d3e-1a2b-4c5d-8e9f-0123456789ab';

  /** The photo tool on the runner slot with the fixture picture, framed and the consent box ticked. */
  async function pictureReady(page: Page) {
    await page.addInitScript(() => {
      (window as unknown as { __sapPhotoCheckToken?: string }).__sapPhotoCheckToken = 'e2e-token';
    });
    await signedIn(page, 'adult');
    await newRunner(page);
    await page.locator('[data-testid="photo-open"][data-asset-slot="runner"]').click();
    const sheet = page.getByTestId('photo-sheet');
    await sheet.getByTestId('photo-file').setInputFiles(FIXTURE);
    await expect(sheet).toHaveAttribute('data-state', 'framing');
    await sheet.getByTestId('photo-consent').check();
    return sheet;
  }

  /** The runner slot of the draft as saved on the device. */
  const savedRunner = (page: Page) =>
    page.evaluate(() => {
      const raw = localStorage.getItem('sap:creations:e2e-adult-account');
      const games = raw ? (JSON.parse(raw) as { games: Array<{ draft: { assets: Record<string, string> } }> }).games : [];
      return games[0]?.draft.assets.runner ?? null;
    });

  test('approved: the draft names the picture’s bucket key, the preview still plays this device’s copy, and Publish shares the game', async ({ page }) => {
    test.setTimeout(120_000);
    const checks: Array<{ method: string; type: string | undefined; auth: string | undefined; bytes: number }> = [];
    let key = '';
    await page.route('**/api/photos/check', async (route) => {
      const request = route.request();
      const body = request.postDataBuffer() ?? Buffer.alloc(0);
      const type = request.headers()['content-type'];
      checks.push({ method: request.method(), type, auth: request.headers().authorization, bytes: body.length });
      key = `photos/${USER}/${createHash('sha256').update(body).digest('hex')}.${type === 'image/png' ? 'png' : 'webp'}`;
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ verdict: 'approved', key }) });
    });
    const sheet = await pictureReady(page);
    await sheet.getByTestId('photo-use').click();
    await expect(sheet).toHaveCount(0);
    expect(checks).toEqual([{ method: 'POST', type: expect.stringMatching(/^image\/(webp|png)$/), auth: 'Bearer e2e-token', bytes: expect.any(Number) }]);
    expect(checks[0]?.bytes).toBeLessThanOrEqual(200 * 1024);
    await expect(page.locator('[data-asset-slot="runner"][data-look="photo"]')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId('photo-held')).toHaveCount(0);
    await expect.poll(() => savedRunner(page)).toBe(key);
    // The preview frame gets this device's copy with the game (no request to the bucket).
    await expect.poll(() => inlineFrames(page).length).toBe(1);
    await expect.poll(() => runnerIn(inlineFrames(page)[0] as Frame), { timeout: 15_000 }).toMatch(/^data:image\/(webp|png);base64,/);
    // Publish: shared like any game (no Supabase here, so it waits in this device's feed, not held).
    await page.locator('[data-field="title"] input').fill('Checked Sprint');
    await page.getByTestId('publish').click();
    await expect(page.getByTestId('publish-note')).toHaveText('Checked Sprint is in your feed on this device. Others see it once it passes review.');
    const active = page.locator('[data-testid="game-card"][data-active="true"]');
    await expect(active.getByRole('heading', { level: 2 })).toHaveText('Checked Sprint');
    await expect(active.locator('[data-testid="game-host"]')).toHaveAttribute('data-state', 'playing', { timeout: 15_000 });
    await expect.poll(() => (inlineFrames(page)[0] ? runnerIn(inlineFrames(page)[0] as Frame) : null), { timeout: 15_000 }).toMatch(/^data:image\//);
    await page.goto('/?create=1&debug=1');
    await expect(page.locator('[data-creation]').first()).not.toHaveAttribute('data-state', 'held');
  });

  test('refused: one calm line, never the reason, nothing placed; a failed check keeps the picture on this device', async ({ page }) => {
    let answer: 'refused' | 'fail' = 'refused';
    await page.route('**/api/photos/check', async (route) => {
      if (answer === 'fail') await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'unavailable' }) });
      else await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ verdict: 'refused' }) });
    });
    const sheet = await pictureReady(page);
    await sheet.getByTestId('photo-use').click();
    const line = sheet.getByTestId('photo-check');
    await expect(line).toHaveText('This picture can’t be used in shared games. Try another, or use the library art.');
    await expect(line).toHaveAttribute('role', 'status');
    await expect(sheet).toHaveAttribute('data-state', 'framing');
    expect(await savedRunner(page)).toMatch(/^\/library\//);

    // The check out of order: Use this picture places it on this device only, as before step 37.
    answer = 'fail';
    await sheet.getByTestId('photo-use').click();
    await expect(sheet).toHaveCount(0);
    await expect(page.getByTestId('photo-held')).toContainText('stays on this device');
    await expect.poll(() => savedRunner(page)).toMatch(/^photo:p-[a-z0-9]{10}$/);
  });
});
