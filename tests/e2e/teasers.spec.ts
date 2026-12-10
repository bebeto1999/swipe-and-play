import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Frame, type Locator, type Page } from '@playwright/test';
import { tapToPlay } from './helpers/card';
import { MELDROP, frameOf } from './helpers/games';
import { handOrder } from './helpers/order';
import { livePreviews } from './helpers/clips';
import { skipWelcome, welcomed } from './helpers/welcome';

// Part 2, "Teasers" (2026-12-10, not live), on a phone with a fake camera and microphone. Hermetic: no Supabase, no media
// origin; the teasers' server calls are the stand-in `window.__sapTeasers` (dev builds only), which records what it was given.
// - The creator (seeded as a sign-in leaves it, `sap:account`, with the house's handle so the catalog's Meldrop is THEIR
//   game) plays Meldrop for 11 s and the run ends as a game ends it (`SAP.over(420)`); the result offers "Use for my
//   teaser"; the maker opens on that run: a sticker, a track, a face and voice with the fake camera (16 and over), Share.
// - Under 16: the same maker shows "Face from 16" greyed and sends no face.
// - The viewer (opened by the dev seed `?teasers=view`; the circle on Home opens it in home.spec.ts): two creators, segments, a tap to move on,
//   "Beat my 1,535", ··· Report (the app's sheet, "Report this teaser"), and Play <game> into the Feed.
// Part 3 (not live): "From my phone" in the maker (opened from Home's "Your teaser"): the phone's picker gets the catalog's
// Meldrop preview (a 7 s H.264 MP4, 480x854); the app plays it once and re-records it here (WebM in Chromium) and shares
// it to the stand-in as an import, with its sound from 16 and without under 16. (Suggested creators: home.spec.ts.)

const READY_BUDGET_MS = 10_000;
const SHOTS = process.env.TEASER_SHOTS;
const ROOT = path.resolve(__dirname, '../..');
const VIDEO_PATH = path.join(ROOT, 'apps/web/public/catalog/assets/meldrop/preview.mp4');
const VIDEO = readFileSync(VIDEO_PATH);
const POSTER = readFileSync(path.join(__dirname, 'fixtures', 'photo.png'));
const USER_ID = '11111111-2222-4333-8444-555555555555';
const tid = (n: number) => `aaaaaaaa-bbbb-4ccc-8ddd-00000000000${n}`;
const GAME = MELDROP;
const RUN_MS = 11_000;

type Posted = {
  game: string;
  sticker: string | null;
  music: string | null;
  clipType: string;
  clipSize: number;
  clipMs: number;
  face: { type: string; size: number; ms: number; corner: string; mirror: boolean } | null;
  source: string | null;
  sound: boolean | null;
};
declare global {
  interface Window {
    __teaserPosts?: Posted[];
  }
}

test.use({
  viewport: { width: 375, height: 812 },
  permissions: ['camera', 'microphone'],
  launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] },
});

/** A signed-in account and the teasers' stand-in, in the app's page only. */
async function seed(page: Page, account: { handle: string; band: 'adult' | 'teen' }) {
  await page.addInitScript(
    ({ handle, band, userId, game, title, ids: [first, second, third, posted] }) => {
      if (window.top !== window) return;
      const at = '2026-12-10T08:00:00.000Z';
      localStorage.setItem('sap:guest', JSON.stringify({ id: 'e2e-guest-teasers', createdAt: at }));
      localStorage.setItem('sap:account', JSON.stringify({ id: 'e2e-teasers-account', createdAt: at, upgradedAt: at, formerGuestId: 'e2e-guest-teasers', name: 'Creator', band, handle, avatar: 'star-pink' }));
      window.__teaserPosts = [];
      const key = (id: string, ext: string) => `teasers/${userId}/${id}.0123abcd.${ext}`;
      const row = (id: string, sticker: string | null, best: number | null, hoursAgo: number) => ({
        id,
        game,
        title,
        sticker,
        best,
        video: key(id, 'mp4'),
        poster: key(id, 'webp'),
        face: false,
        at: new Date(Date.now() - hoursAgo * 3_600_000).toISOString(),
        until: new Date(Date.now() + (24 - hoursAgo) * 3_600_000).toISOString(),
        mine: false,
      });
      type Upload = { game: string; sticker: string | null; music: string | null; clip: Blob; clipMs: number; face?: { blob: Blob; ms: number; corner: string; mirror: boolean }; source?: string; sound?: boolean };
      (window as unknown as { __sapTeasers: unknown }).__sapTeasers = {
        home: async () => ({
          mine: [],
          creators: [
            { person: { handle: 'fatima', avatar: 'star-pink', adult: true, verified: false }, followed: false, rising: true, teasers: [row(first, 'new-game', null, 3), row(second, 'beat-my-score', 1535, 1)] },
            { person: { handle: 'tia_t', avatar: 'bolt-lime', adult: false, photo: 'photos/never.webp' }, followed: true, rising: false, teasers: [row(third, 'coming-soon', null, 2)] },
          ],
        }),
        status: async () => ({ can: true, adult: band === 'adult', today: window.__teaserPosts?.length ?? 0, limit: 3, games: [{ id: game, title }], recent: [] }),
        async post(upload: Upload) {
          window.__teaserPosts?.push({
            game: upload.game,
            sticker: upload.sticker,
            music: upload.music,
            clipType: upload.clip.type,
            clipSize: upload.clip.size,
            clipMs: upload.clipMs,
            face: upload.face ? { type: upload.face.blob.type, size: upload.face.blob.size, ms: upload.face.ms, corner: upload.face.corner, mirror: upload.face.mirror } : null,
            source: upload.source ?? null,
            sound: upload.sound ?? null,
          });
          return { ok: true as const, id: posted, status: 'queued' as const };
        },
        remove: async () => true,
      };
    },
    { ...account, userId: USER_ID, game: GAME.id, title: GAME.title, ids: [tid(1), tid(2), tid(3), tid(4)] as [string, string, string, string] },
  );
}

/** The "server" for the teasers' files (media is off: same origin): a real video and a picture. */
async function serveTeasers(page: Page) {
  await page.route(
    (url) => url.pathname.startsWith('/teasers/'),
    (route) => (route.request().url().endsWith('.webp') ? route.fulfill({ status: 200, contentType: 'image/png', body: POSTER }) : route.fulfill({ status: 200, contentType: 'video/mp4', body: VIDEO })),
  );
}

const activeCard = (page: Page) => page.locator('[data-testid="game-card"][data-active="true"]');
const gameFrame = (page: Page): Frame | undefined => frameOf(page, GAME.id);
const shot = async (target: Page | Locator, name: string) => {
  if (SHOTS) await target.screenshot({ path: path.join(SHOTS, `teaser-${name}.png`) });
};

/** Meldrop for 11 s, then the game over as the game reports it; the result's "Use for my teaser". */
async function runOwnGame(page: Page): Promise<Locator> {
  await page.goto(`/?g=${GAME.id}`);
  const card = activeCard(page);
  await expect(card.getByRole('heading', { level: 2 })).toHaveText(GAME.title);
  await expect(card.locator('[data-testid="game-host"]')).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  await expect.poll(() => gameFrame(page)?.evaluate(() => [...document.scripts].some((s) => /\/assets\/sap-keep-[0-9a-f]{8}\.js$/.test(s.src)))).toBe(true);
  await tapToPlay(page, card);
  await expect(card).toHaveAttribute('data-phase', 'playing');
  await page.waitForTimeout(RUN_MS);
  await gameFrame(page)?.evaluate(() => (window as unknown as { SAP: { over(score: number): void } }).SAP.over(420));
  await expect(card.getByTestId('over')).toBeVisible({ timeout: READY_BUDGET_MS });
  const offer = card.getByTestId('use-for-teaser');
  await expect(offer).toBeVisible({ timeout: READY_BUDGET_MS });
  await expect(offer).toHaveText('Use for my teaser');
  return offer;
}

test.describe('the maker', () => {
  test.beforeEach(async ({ page }) => {
    await skipWelcome(page);
    await handOrder(page);
    await livePreviews(page);
    await serveTeasers(page);
  });

  test('16 and over: a run of one’s own game, Use for my teaser, a sticker, a track, a face and voice, Share teaser', async ({ page }) => {
    test.setTimeout(120_000);
    await seed(page, { handle: 'swipeandplay', band: 'adult' });
    const offer = await runOwnGame(page);
    await shot(page, 'offer');

    await offer.click();
    const sheet = page.getByTestId('teaser-maker');
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('heading', { name: 'New teaser' })).toBeVisible();
    await expect(sheet.getByTestId('teaser-game')).toHaveText(GAME.title);
    const clip = sheet.getByTestId('teaser-clip');
    await expect.poll(() => clip.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThanOrEqual(2);
    await expect.poll(() => clip.evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime > 0)).toBe(true);
    await expect(sheet.getByTestId('teaser-sticker')).toHaveText('New game');
    await expect(sheet).toContainText('Checked before anyone sees it. Gone after 24 hours. 3 a day.');

    await sheet.locator('[data-testid="teaser-sticker-chip"][data-sticker="beat-my-score"]').click();
    await expect(sheet.getByTestId('teaser-sticker')).toHaveText('Beat my score');
    await sheet.getByTestId('teaser-tool-music').click();
    await expect(sheet.getByTestId('teaser-music')).toHaveCount(6);
    await sheet.getByTestId('teaser-music').first().click();

    // Face, voice: the consent the first time; 3-2-1; the fake camera while the run plays once.
    await sheet.getByTestId('teaser-tool-face').click();
    await sheet.getByTestId('teaser-record-face').click();
    await sheet.getByTestId('teaser-consent-yes').click();
    await expect(sheet.getByTestId('teaser-count')).toBeVisible();
    await expect(sheet.getByTestId('teaser-recording')).toBeVisible({ timeout: READY_BUDGET_MS });
    await expect(sheet.getByTestId('teaser-face-controls')).toBeVisible({ timeout: 25_000 });
    await sheet.getByRole('radio', { name: 'Top right' }).check();
    await expect(sheet.getByTestId('teaser-face')).toHaveAttribute('data-corner', 'top-right');
    // The stage keeps its 9:16 box, at most about half the screen; Share teaser is on screen or a scroll away.
    const stage = (await sheet.getByTestId('teaser-stage').boundingBox())!;
    expect(stage.height).toBeLessThanOrEqual(812 * 0.5 + 1);
    expect(Math.abs(stage.width / stage.height - 9 / 16)).toBeLessThan(0.02);
    await sheet.getByTestId('teaser-tool-sticker').click();
    await shot(page, 'maker-adult');

    const share = sheet.getByTestId('teaser-share');
    await share.scrollIntoViewIfNeeded();
    await share.click();
    await expect(sheet.getByTestId('teaser-checking')).toContainText('Checking your teaser…');
    const [posted] = await page.evaluate(() => window.__teaserPosts ?? []);
    expect(posted).toMatchObject({ game: GAME.id, sticker: 'beat-my-score', music: expect.any(String), clipType: expect.stringMatching(/^video\/webm/), face: { corner: 'top-right', mirror: true } });
    expect(posted?.clipSize).toBeGreaterThan(10_000);
    expect(posted?.clipMs).toBeGreaterThanOrEqual(10_000);
    expect(posted?.face?.size).toBeGreaterThan(10_000);
    await sheet.getByRole('button', { name: 'Done' }).click();
    await expect(sheet).toHaveCount(0);
  });

  test('under 16: "Face from 16" greyed, the teen line, and no face sent', async ({ page }) => {
    test.setTimeout(120_000);
    await seed(page, { handle: 'swipeandplay', band: 'teen' });
    const offer = await runOwnGame(page);
    await offer.click();
    const sheet = page.getByTestId('teaser-maker');
    await expect(sheet).toHaveAttribute('data-band', 'teen');
    await expect(sheet.getByTestId('teaser-face-teen')).toBeDisabled();
    await expect(sheet.getByTestId('teaser-face-teen')).toHaveText('Face from 16');
    await expect(sheet.getByTestId('teaser-tool-face')).toHaveCount(0);
    await expect(sheet.getByTestId('teaser-teen-line')).toHaveText('Under 16: your game or video, and our music only.');
    await expect.poll(() => sheet.getByTestId('teaser-clip').evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThanOrEqual(2);
    await shot(page, 'maker-teen');
    await sheet.getByTestId('teaser-share').click();
    await expect(sheet.getByTestId('teaser-checking')).toBeVisible();
    const [posted] = await page.evaluate(() => window.__teaserPosts ?? []);
    expect(posted).toMatchObject({ game: GAME.id, sticker: 'new-game', face: null });
  });
});

test.describe('the viewer', () => {
  test.beforeEach(async ({ page }) => {
    // Home is the landing (no `handOrder`: it lands on the feed), so Play <game> goes to the Feed.
    await welcomed(page);
    await livePreviews(page);
    await serveTeasers(page);
    await seed(page, { handle: 'moussa', band: 'adult' });
  });

  test('two creators: segments, a tap to move on, the sticker drawn over the video, Report, then Play <game> into the Feed', async ({ page }) => {
    test.setTimeout(90_000);
    await page.goto('/?teasers=view');
    const viewer = page.getByTestId('teaser-viewer');
    await expect(viewer).toBeVisible({ timeout: READY_BUDGET_MS });
    await expect(viewer).toHaveAttribute('data-creator', 'fatima');
    await expect(viewer).toHaveAttribute('data-teaser', tid(1));
    await expect(viewer.locator('.teaser-view__bar')).toHaveCount(2);
    await expect(viewer.getByText('Rising', { exact: true })).toBeVisible();
    await expect(viewer.getByTestId('teaser-sticker')).toHaveText('New game');
    await expect(viewer.getByTestId('teaser-play')).toHaveText(`Play ${GAME.title}`);
    const video = viewer.getByTestId('teaser-video');
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThanOrEqual(2);
    await expect(video).toHaveJSProperty('muted', true);

    // A tap on the right: the next teaser, "Beat my 1,535" with the creator's best.
    const box = (await viewer.getByTestId('teaser-media').boundingBox())!;
    await page.mouse.click(box.x + box.width * 0.8, box.y + box.height * 0.45);
    await expect(viewer).toHaveAttribute('data-teaser', tid(2));
    await expect(viewer.getByTestId('teaser-sticker')).toHaveText('Beat my 1,535');
    await expect.poll(() => viewer.getByTestId('teaser-video').evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThanOrEqual(2);
    await shot(page, 'viewer');

    // The next creator: under 16, the drawn avatar only (the stand-in's photo is never shown).
    await page.mouse.click(box.x + box.width * 0.8, box.y + box.height * 0.45);
    await expect(viewer).toHaveAttribute('data-creator', 'tia_t');
    await expect(viewer.locator('img.face__photo')).toHaveCount(0);
    const seen = await page.evaluate(() => JSON.parse(localStorage.getItem('sap:teasers-seen') ?? '{}') as Record<string, number>);
    expect(Object.keys(seen).sort()).toEqual([tid(1), tid(2), tid(3)]);

    // ··· Report: the app's sheet; the teaser is hidden here at once.
    await viewer.getByTestId('teaser-more').click();
    await viewer.getByTestId('teaser-report').click();
    const report = page.getByTestId('report-sheet');
    await expect(report.getByRole('heading', { name: 'Report this teaser' })).toBeVisible();
    await report.getByRole('radio').first().check();
    await report.getByRole('button', { name: 'Report and hide' }).click();
    await expect(report).toHaveCount(0);
    await expect(page.getByTestId('report-note')).toContainText('@tia_t’s teaser');

    // Again from the start: Play Meldrop opens the game in the Feed.
    await page.goto('/?teasers=view');
    await expect(viewer).toBeVisible({ timeout: READY_BUDGET_MS });
    await viewer.getByTestId('teaser-play').click();
    await expect(viewer).toHaveCount(0);
    await expect(activeCard(page).getByRole('heading', { level: 2 })).toHaveText(GAME.title, { timeout: READY_BUDGET_MS });
    expect(new URL(page.url()).searchParams.get('g')).toBe(GAME.id);
  });
});

test.describe('a video from the phone (Part 3)', () => {
  test.beforeEach(async ({ page }) => {
    // Home is the landing: "Your teaser" opens the maker with no run of the game yet.
    await welcomed(page);
    await livePreviews(page);
    await serveTeasers(page);
  });

  /** Home's "Your teaser" (no live teaser: the maker), then "From my phone" with the catalog's 7 s MP4. */
  async function importFromPhone(page: Page, shots = false): Promise<Locator> {
    await page.goto('/');
    const yours = page.getByTestId('circles').getByTestId('your-teaser');
    await expect(yours).toBeVisible({ timeout: READY_BUDGET_MS });
    await yours.click();
    const sheet = page.getByTestId('teaser-maker');
    await expect(sheet).toBeVisible({ timeout: READY_BUDGET_MS });
    const fromPhone = sheet.getByTestId('teaser-import-empty');
    await expect(fromPhone).toHaveText('From my phone');
    await expect(sheet.getByTestId('teaser-play-to-record')).toBeVisible();
    await expect(sheet.getByTestId('teaser-import-input')).toHaveAttribute('accept', 'video/*');
    if (shots) await shot(page, 'maker-from-phone');
    const chooser = page.waitForEvent('filechooser');
    await fromPhone.click();
    await (await chooser).setFiles(VIDEO_PATH);
    // It plays once on the stage while it is re-recorded (7 s), then takes the run's place.
    await expect(sheet.getByTestId('teaser-importing')).toHaveText('Getting your video ready…', { timeout: READY_BUDGET_MS });
    await expect(sheet.getByTestId('teaser-clip')).toBeVisible({ timeout: 20_000 });
    await expect(sheet.getByTestId('teaser-stage')).toHaveAttribute('data-source', 'import');
    const clip = sheet.getByTestId('teaser-clip');
    await expect.poll(() => clip.evaluate((v: HTMLVideoElement) => [v.readyState >= 2, v.videoWidth, v.videoHeight])).toEqual([true, 480, 854]);
    return sheet;
  }

  test('16 and over: the video re-recorded at 480x854 with its sound, shared as an import', async ({ page }) => {
    test.setTimeout(90_000);
    await seed(page, { handle: 'swipeandplay', band: 'adult' });
    const sheet = await importFromPhone(page, true);
    await expect(sheet.getByTestId('teaser-run-line')).toHaveText(/^Your video, 7 s, with its sound\.$/);
    await expect(sheet.getByTestId('teaser-import-remove')).toBeVisible();
    await sheet.getByTestId('teaser-tool-run').click();
    await shot(page, 'maker-imported');
    const share = sheet.getByTestId('teaser-share');
    await share.scrollIntoViewIfNeeded();
    await share.click();
    await expect(sheet.getByTestId('teaser-checking')).toContainText('Checking your teaser…');
    const [posted] = await page.evaluate(() => window.__teaserPosts ?? []);
    expect(posted).toMatchObject({ game: GAME.id, source: 'import', sound: true, face: null, clipType: expect.stringMatching(/^video\/webm/) });
    // About the video's 7 s, well under the clip piece's 6 MB.
    expect(posted?.clipMs).toBeGreaterThanOrEqual(6_000);
    expect(posted?.clipMs).toBeLessThanOrEqual(8_500);
    expect(posted?.clipSize).toBeGreaterThan(10_000);
    expect(posted?.clipSize).toBeLessThan(6 * 1024 * 1024);
  });

  test('under 16: the same video without its own sound (a recording with no sound track), never claimed', async ({ page }) => {
    test.setTimeout(90_000);
    await seed(page, { handle: 'swipeandplay', band: 'teen' });
    const sheet = await importFromPhone(page);
    await sheet.getByTestId('teaser-tool-run').click();
    await expect(sheet.getByTestId('teaser-run-line')).toHaveText('Your video, 7 s. Under 16 its own sound is taken out.');
    await expect(sheet.getByTestId('teaser-clip')).toHaveJSProperty('muted', true);
    await sheet.getByTestId('teaser-share').click();
    await expect(sheet.getByTestId('teaser-checking')).toBeVisible();
    const [posted] = await page.evaluate(() => window.__teaserPosts ?? []);
    expect(posted).toMatchObject({ game: GAME.id, source: 'import', sound: false, face: null });
    expect(posted?.clipType).not.toMatch(/opus|mp4a/);
  });
});
