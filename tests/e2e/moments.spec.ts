import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Frame, type Locator, type Page } from '@playwright/test';
import { tapToPlay } from './helpers/card';
import { tab } from './helpers/chrome';
import { MELDROP, frameOf } from './helpers/games';
import { handOrder } from './helpers/order';
import { livePreviews } from './helpers/clips';
import { skipWelcome } from './helpers/welcome';

// Part 6, "Share my run" (2026-12-10), on a phone with a fake camera and microphone. A signed-in adult (seeded as a sign-in
// leaves it: `sap:account`) plays Meldrop for 11 s (a calm game whose run never ends without input), and the run ends as a
// game ends it: the frame's own SDK, `SAP.over(420)` (the quick games that end on their own score 0 with no input, and 0 is
// never a best). The weekly-crown seed (`?record=crown`: a run under
// @sam's 1,300 goes on this week's board, the claim kept); the game's frame keeps the run's last seconds (the keeper,
// `/assets/sap-keep-*.js`), the card asks for them at the game over, and "Share my run" shows in the foot. The composer
// plays the clip, records a reaction (the fake camera) while it plays once, and posts to the moments' stand-in
// (`window.__sapMoments`, recording what it was given). Home (`window.__sapHome`) then shows the moment as a post, and the
// profile's Moments tab shows its poster. Hermetic: no Supabase, no media origin, nothing leaves the page.

const READY_BUDGET_MS = 10_000;
const SHOTS = process.env.MOMENT_SHOTS;
const POSTER = readFileSync(path.join(__dirname, 'fixtures', 'photo.png'));
const MOMENT_ID = 'aaaaaaaa-bbbb-4ccc-8ddd-000000000001';
const USER_ID = '11111111-2222-4333-8444-555555555555';
const GAME = MELDROP;
const RUN_SCORE = 420;
const RUN_MS = 11_000;
const CAPTION = `made this week’s top 3 on ${GAME.title}`;

type Posted = { game: string; score: number; kind: string; clipType: string; clipSize: number; clipMs: number; face: { type: string; size: number; ms: number; corner: string; mirror: boolean } | null };
declare global {
  interface Window {
    __momentPosts?: Posted[];
    __momentClip?: string;
    __momentAsked?: Array<[string, ...unknown[]]>;
  }
}

test.use({
  viewport: { width: 375, height: 812 },
  permissions: ['camera', 'microphone'],
  launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] },
});

/** A signed-in adult, @moussa, and the two stand-ins (moments and Home), in the app's page only. */
async function seed(page: Page) {
  await page.addInitScript(
    ({ momentId, userId, game, title, caption }) => {
      if (window.top !== window) return;
      const at = '2026-12-10T08:00:00.000Z';
      localStorage.setItem('sap:guest', JSON.stringify({ id: 'e2e-guest-moments', createdAt: at }));
      localStorage.setItem('sap:account', JSON.stringify({ id: 'e2e-moments-account', createdAt: at, upgradedAt: at, formerGuestId: 'e2e-guest-moments', name: 'Moussa', band: 'adult', handle: 'moussa', avatar: 'star-pink' }));
      window.__momentPosts = [];
      window.__momentAsked = [];
      const moment = () => ({
        id: momentId,
        game,
        title,
        kind: 'top3',
        score: window.__momentPosts?.[0]?.score ?? 120,
        caption,
        video: `moments/${userId}/${momentId}.0123abcd.mp4`,
        poster: `moments/${userId}/${momentId}.0123abcd.webp`,
        face: Boolean(window.__momentPosts?.[0]?.face),
        likes: 3,
        shares: 0,
        liked: false,
        mine: true,
        at: Date.now() - 60_000,
        player: { handle: 'moussa', avatar: 'star-pink', house: false, adult: true, verified: false },
      });
      type Upload = { game: string; score: number; kind: string; clip: Blob; clipMs: number; face?: { blob: Blob; ms: number; corner: string; mirror: boolean } };
      const stands = window as unknown as { __sapMoments: unknown; __sapHome: unknown };
      stands.__sapMoments = {
        async status(game?: string, score?: number) {
          window.__momentAsked?.push(['status', game, score]);
          const live = window.__momentPosts?.length ? [{ id: momentId, game, title, status: 'live' as const, reason: null, at: Date.now() - 60_000 }] : [];
          return { today: window.__momentPosts?.length ?? 0, limit: 3, claim: game === undefined ? null : { kind: 'top3' as const, caption }, recent: live };
        },
        async post(upload: Upload) {
          window.__momentPosts?.push({
            game: upload.game,
            score: upload.score,
            kind: upload.kind,
            clipType: upload.clip.type,
            clipSize: upload.clip.size,
            clipMs: upload.clipMs,
            face: upload.face ? { type: upload.face.blob.type, size: upload.face.blob.size, ms: upload.face.ms, corner: upload.face.corner, mirror: upload.face.mirror } : null,
          });
          // The clip's bytes, for the "server" below to serve back as the moment's video.
          window.__momentClip = await new Promise<string>((done) => {
            const reader = new FileReader();
            reader.onload = () => done(String(reader.result).replace(/^data:[^,]*,/, ''));
            reader.readAsDataURL(upload.clip);
          });
          return { ok: true as const, id: momentId, status: 'queued' as const, caption };
        },
        remove: async () => true,
        like: async (_id: string, on: boolean) => ({ liked: on, likes: on ? 4 : 3 }),
        share: async () => ({ shares: 1 }),
        player: async () => (window.__momentPosts?.length ? [moment()] : []),
      };
      stands.__sapHome = {
        page: async () => ({ posts: window.__momentPosts?.length ? [{ game, why: 'followed', at: Date.now() - 60_000, moment: moment() }] : [], cursor: '', done: true }),
        rising: async () => [],
        playerOfWeek: async () => null,
        searchPlayers: async () => [],
      };
    },
    { momentId: MOMENT_ID, userId: USER_ID, game: GAME.id, title: GAME.title, caption: CAPTION },
  );
}

/** The "server" for the moment's files: the posted clip as its video, a picture as its poster (media is off: same origin). */
async function serveMoment(page: Page) {
  await page.route((url) => url.pathname.startsWith('/moments/'), async (route) => {
    const url = route.request().url();
    if (url.endsWith('.webp')) return route.fulfill({ status: 200, contentType: 'image/png', body: POSTER });
    const clip = await page.evaluate(() => window.__momentClip ?? '');
    return route.fulfill({ status: 200, contentType: 'video/webm', body: Buffer.from(clip, 'base64') });
  });
}

const activeCard = (page: Page) => page.locator('[data-testid="game-card"][data-active="true"]');
const gameFrame = (page: Page): Frame | undefined => frameOf(page, GAME.id);
const shot = async (target: Page | Locator, name: string) => {
  if (SHOTS) await target.screenshot({ path: path.join(SHOTS, `vis-moment-${name}.png`) });
};

test.beforeEach(async ({ page }) => {
  await skipWelcome(page);
  await handOrder(page);
  await livePreviews(page);
  await seed(page);
  await serveMoment(page);
});

test('a top-3 run keeps its last seconds: Share my run, a reaction with the fake camera, Post; the moment on Home and in the profile’s Moments tab', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto(`/?g=${GAME.id}&record=crown`);
  const card = activeCard(page);
  await expect(card.getByRole('heading', { level: 2 })).toHaveText(GAME.title);
  await expect(card.locator('[data-testid="game-host"]')).toHaveAttribute('data-state', 'playing', { timeout: READY_BUDGET_MS });
  // The best is read before the run (the result needs it), and the keeper is on the build page.
  await expect(card.getByTestId('record-tag-button')).toBeVisible({ timeout: READY_BUDGET_MS });
  await expect.poll(() => gameFrame(page)?.evaluate(() => [...document.scripts].some((s) => /\/assets\/sap-keep-[0-9a-f]{8}\.js$/.test(s.src)))).toBe(true);

  await tapToPlay(page, card);
  await expect(card).toHaveAttribute('data-phase', 'playing');
  // 11 s of play (the keeper holds 10 to 20 s by then), then the game over as the game reports it: the week's claim kept,
  // the clip asked for and checked.
  await page.waitForTimeout(RUN_MS);
  await gameFrame(page)?.evaluate((score) => (window as unknown as { SAP: { over(score: number): void } }).SAP.over(score), RUN_SCORE);
  await expect(card.getByTestId('over')).toBeVisible({ timeout: READY_BUDGET_MS });
  await expect(card.getByTestId('over')).toContainText('420 points');
  const offer = card.getByTestId('share-run');
  await expect(offer).toBeVisible({ timeout: READY_BUDGET_MS });
  await expect(offer).toHaveText('Share my run');
  const asked = await page.evaluate(() => window.__momentAsked ?? []);
  expect(asked[0]).toEqual(['status', GAME.id, RUN_SCORE]);
  await shot(page, 'offer');

  await offer.click();
  const sheet = page.getByTestId('moment-composer');
  await expect(sheet).toBeVisible();
  await expect(sheet.getByTestId('moment-caption')).toContainText(CAPTION);
  const clip = sheet.getByTestId('moment-clip');
  await expect.poll(() => clip.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThanOrEqual(2);
  // It plays (and starts again from the kept window's start at its end: the composer's own loop, `onEnded`).
  await expect.poll(() => clip.evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime > 0)).toBe(true);

  // 16 and over: Add my reaction; the consent the first time; 3-2-1; the fake camera while the clip plays once.
  await sheet.getByTestId('moment-react').click();
  await sheet.getByTestId('moment-consent-yes').click();
  await expect(sheet.getByTestId('moment-count')).toBeVisible();
  await expect(sheet.getByTestId('moment-recording')).toBeVisible({ timeout: READY_BUDGET_MS });
  await expect(sheet.getByTestId('moment-face-controls')).toBeVisible({ timeout: 20_000 });
  await expect(sheet.getByTestId('moment-face')).toHaveAttribute('data-corner', 'top-right');
  await sheet.getByRole('radio', { name: 'Top left' }).check();
  await expect(sheet.getByTestId('moment-face')).toHaveAttribute('data-corner', 'top-left');
  // The clip keeps to its own 9:16 box, at most about half the screen; the caption and the controls sit below it.
  const layout = async () => {
    const box = async (target: Locator) => (await target.boundingBox())!;
    const stage = await box(sheet.locator('.moment__stage'));
    const caption = await box(sheet.getByTestId('moment-caption'));
    const controls = await box(sheet.getByTestId('moment-face-controls'));
    const viewport = page.viewportSize()!;
    expect(stage.height).toBeLessThanOrEqual(viewport.height * 0.5 + 1);
    expect(Math.abs(stage.width / stage.height - 9 / 16)).toBeLessThan(0.02);
    expect(stage.y + stage.height).toBeLessThanOrEqual(caption.y + 0.5);
    expect(caption.y + caption.height).toBeLessThanOrEqual(controls.y + 0.5);
  };
  await layout();
  await shot(page, 'composer');
  // A small phone (375×667): the same order, and the sheet scrolls down to Post.
  await page.setViewportSize({ width: 375, height: 667 });
  await layout();
  const postButton = sheet.getByTestId('moment-post');
  await postButton.scrollIntoViewIfNeeded();
  await expect(postButton).toBeInViewport({ ratio: 1 });
  await shot(page, 'composer-small');
  await page.setViewportSize({ width: 375, height: 812 });

  await sheet.getByTestId('moment-post').click();
  await expect(sheet.getByTestId('moment-checking')).toContainText('Checking your moment…');
  const [posted] = await page.evaluate(() => window.__momentPosts ?? []);
  expect(posted).toMatchObject({ game: GAME.id, kind: 'top3', clipType: expect.stringMatching(/^video\/webm/), face: { corner: 'top-left', mirror: true } });
  expect(posted?.clipSize).toBeGreaterThan(10_000);
  expect(posted?.score).toBe(RUN_SCORE);
  expect(posted?.clipMs).toBeGreaterThanOrEqual(10_000);
  expect(posted?.face?.size).toBeGreaterThan(10_000);
  expect(posted?.face?.type).toMatch(/^video\/webm/);
  await sheet.getByRole('button', { name: 'Done' }).click();
  await expect(sheet).toHaveCount(0);
  await expect(card.getByTestId('moment-sent')).toHaveText('Checking your moment…');

  // Home (the tab bar, the same page: the stand-ins keep what was posted): the moment as a post (the player, the caption
  // with the game's link, the video, Like with its count, Play).
  await tab(page, 'Home').click();
  const post = page.getByTestId('home').locator('.post--moment').first();
  await expect(post).toBeVisible({ timeout: READY_BUDGET_MS });
  await expect(post).toContainText('moussa');
  await expect(post.locator('.post__caption-game')).toHaveText(GAME.title);
  await expect(post.getByTestId('moment-play')).toHaveText(`Play ${GAME.title}`);
  await expect(post.locator('video')).toHaveCount(1);
  await expect.poll(() => post.locator('video').evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThanOrEqual(2);
  await post.scrollIntoViewIfNeeded();
  await shot(page, 'home');

  // The profile's Moments tab: the poster grid.
  await tab(page, 'Profile').click();
  const moments = page.getByRole('tab', { name: 'Moments' });
  await expect(moments).toBeVisible({ timeout: READY_BUDGET_MS });
  await moments.click();
  await expect(page.getByTestId('moment-tile')).toHaveCount(1);
  await expect(page.getByTestId('moment-tile').locator('img')).toHaveJSProperty('complete', true);
  await shot(page, 'profile');
});

test('Settings: "Keep my last 10 seconds" off: the frame is never armed and no offer shows', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    if (window.top !== window) return;
    localStorage.setItem('sap:settings', JSON.stringify({ v: 1, personalized: true, sound: true, reduceMotion: false, openInStudio: false, keepClip: false }));
  });
  await page.goto(`/?g=${GAME.id}&record=crown`);
  const card = activeCard(page);
  await expect(card.getByTestId('record-tag-button')).toBeVisible({ timeout: READY_BUDGET_MS });
  await tapToPlay(page, card);
  await expect(card).toHaveAttribute('data-phase', 'playing');
  await page.waitForTimeout(3_000);
  await gameFrame(page)?.evaluate((score) => (window as unknown as { SAP: { over(score: number): void } }).SAP.over(score), RUN_SCORE);
  await expect(card.getByTestId('over')).toBeVisible({ timeout: READY_BUDGET_MS });
  await page.waitForTimeout(1_000);
  await expect(card.getByTestId('share-run')).toHaveCount(0);
  expect(await page.evaluate(() => window.__momentAsked ?? [])).toEqual([]);
});
