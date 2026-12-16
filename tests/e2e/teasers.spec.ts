import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Frame, type Locator, type Page } from '@playwright/test';
import { tapToPlay } from './helpers/card';
import { tab } from './helpers/chrome';
import { MELDROP, SKY_RUNNER, frameOf } from './helpers/games';
import { handOrder } from './helpers/order';
import { livePreviews } from './helpers/clips';
import { skipWelcome, welcomed } from './helpers/welcome';

// "Stories" (docs/stories.md, 2026-12-11, not live), on a phone with a fake camera and microphone. They were "teasers"
// (Parts 2 and 3, docs/home-b-and-teasers.md): the table, the calls and most test ids keep that name; a player reads
// "story". Hermetic: no Supabase, no media origin; the stories' server calls are the stand-in `window.__sapTeasers` (dev
// builds only), which records what it was given and answers as the server would (a refused caption, the day's counts).
// - The maker ("New story", from Home's "Your story" or a result's "Share to my story"): the app's camera (the shutter's
//   tap is a photo, held it is a video), the phone's gallery (a picture or a video), the session's last run; then the
//   preview with Text (a caption, 16 and over), Sticker, Music (a clip), Tag a game (optional), Face (16 and over, a clip).
//   No game is needed. A picture is made small by the app (a JPEG, 1920 on its longest side at most); a video is played
//   once and re-recorded at 720x1280 (the catalog's Meldrop preview stands in for the phone's video: a 7 s H.264 MP4).
// - Under 16: no caption field and no face control at all, the line that says no people, a video without its own sound.
// - Five a day, fifteen tries: the maker says which one is reached.
// - Every signed-in account with a handle: "Share to my story" after a run of ANY game (here the house's Meldrop, played by
//   someone else).
// - The viewer (opened by the dev seed `?teasers=view`; the circle on Home opens it in home.spec.ts): a photo whole for 5 s
//   with no Play and no sound button, a video with its game's Play, segments, a tap to move on, "Beat my 1,535", ··· Report
//   (the app's sheet, "Report this story"), and Play <game> into the Feed.
// - Activity: "Your stories" with what became of each, and why one was refused.
// Screenshots (the owner's review): STORY_SHOTS=<folder> writes them as PNG.

const READY_BUDGET_MS = 10_000;
const SHOTS = process.env.STORY_SHOTS;
const ROOT = path.resolve(__dirname, '../..');
const VIDEO_PATH = path.join(ROOT, 'apps/web/public/catalog/assets/meldrop/preview.mp4');
const VIDEO = readFileSync(VIDEO_PATH);
const POSTER = readFileSync(path.join(__dirname, 'fixtures', 'photo.png'));
const USER_ID = '11111111-2222-4333-8444-555555555555';
const tid = (n: number) => `aaaaaaaa-bbbb-4ccc-8ddd-00000000000${n}`;
const GAME = MELDROP;
const OTHER = SKY_RUNNER;
const RUN_MS = 11_000;
const PHONE = { width: 360, height: 780 };
/** The photo story's id in the viewer's and Activity's fixtures: its picture is the drawn "devlog" one. */
const PHOTO_STORY = tid(5);
const PHOTO_BYTES = 1_572_864;

type Posted = {
  game: string | null;
  sticker: string | null;
  music: string | null;
  caption: string | null;
  photo: { type: string; size: number; width: number; height: number } | null;
  clip: { type: string; size: number; ms: number } | null;
  face: { type: string; size: number; ms: number; corner: string; mirror: boolean } | null;
  source: string | null;
  sound: boolean | null;
};
declare global {
  interface Window {
    __storyPosts?: Posted[];
  }
}

test.use({
  viewport: PHONE,
  permissions: ['camera', 'microphone'],
  launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] },
});

/** A picture for the phone's gallery, drawn here (no real person, no real place): a code editor and a small game, 2400x3200. */
let PICTURE: Buffer = POSTER;
test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  const data = await page.evaluate(() => {
    const W = 2400;
    const H = 3200;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const c = canvas.getContext('2d')!;
    const ground = c.createLinearGradient(0, 0, W, H);
    ground.addColorStop(0, '#1b1530');
    ground.addColorStop(1, '#0d1b2a');
    c.fillStyle = ground;
    c.fillRect(0, 0, W, H);
    const box = (x: number, y: number, w: number, h: number, r: number, fill: string) => {
      c.fillStyle = fill;
      c.beginPath();
      c.roundRect(x, y, w, h, r);
      c.fill();
    };
    // The editor's window: a title bar, then lines of code as coloured strokes.
    box(160, 220, W - 320, 1500, 48, '#221a3a');
    box(160, 220, W - 320, 130, 48, '#2e2450');
    ['#ff6b5e', '#ffc857', '#5ee6a8'].forEach((colour, i) => {
      c.fillStyle = colour;
      c.beginPath();
      c.arc(250 + i * 90, 285, 26, 0, Math.PI * 2);
      c.fill();
    });
    const inks = ['#ff8a7a', '#7ad7ff', '#c9b8ff', '#5ee6a8', '#ffc857'];
    for (let line = 0; line < 14; line += 1) {
      const y = 440 + line * 88;
      const indent = [0, 1, 2, 2, 3, 2, 1, 1, 2, 3, 3, 2, 1, 0][line]! * 110;
      let x = 280 + indent;
      for (let word = 0; word < 2 + ((line * 7) % 4); word += 1) {
        const w = 150 + ((line * 53 + word * 97) % 330);
        if (x + w > W - 300) break;
        box(x, y, w, 40, 20, inks[(line + word * 2) % inks.length]!);
        x += w + 44;
      }
    }
    // The game it makes: a small level with a ball in the middle of its jump.
    box(160, 1860, W - 320, 1120, 48, '#102a43');
    box(160, 2700, W - 320, 280, 48, '#1f6f5c');
    box(520, 2440, 520, 90, 30, '#5ee6a8');
    box(1320, 2180, 620, 90, 30, '#5ee6a8');
    c.strokeStyle = 'rgba(255, 255, 255, 0.5)';
    c.lineWidth = 16;
    c.setLineDash([36, 44]);
    c.beginPath();
    c.moveTo(780, 2400);
    c.quadraticCurveTo(1180, 1820, 1620, 2130);
    c.stroke();
    c.setLineDash([]);
    c.fillStyle = '#ff6b5e';
    c.beginPath();
    c.arc(1190, 2040, 96, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#ffc857';
    for (const [x, y] of [[420, 2020], [2010, 1990], [1720, 2560]] as const) {
      c.beginPath();
      c.arc(x, y, 44, 0, Math.PI * 2);
      c.fill();
    }
    return canvas.toDataURL('image/png');
  });
  PICTURE = Buffer.from(data.slice(data.indexOf(',') + 1), 'base64');
  await page.close();
});
const picture = () => ({ name: 'devlog.png', mimeType: 'image/png', buffer: PICTURE });

interface SeedOptions {
  handle: string;
  band: 'adult' | 'teen';
  /** The day so far, before anything is shared here: stories shared, uploads tried. */
  today?: number;
  opens?: number;
  /** What the upload answers before it takes one (a caption that did not pass). */
  refusals?: Array<{ ok: false; error: string; why?: string }>;
  /** The circles' first creator: the two video stories of a game, or a photo story with no game. */
  first?: 'video' | 'photo';
  /** Activity's "Your stories": one live, one being checked, two refused. */
  recent?: boolean;
}

/** A signed-in account and the stories' stand-in, in the app's page only. */
async function seed(page: Page, options: SeedOptions) {
  await page.addInitScript(
    ({ handle, band, userId, game, title, ids: [first, second, third, posted, photoStory, fourth], today, opens, refusals, photoFirst, recent }) => {
      if (window.top !== window) return;
      const at = '2026-12-10T08:00:00.000Z';
      localStorage.setItem('sap:guest', JSON.stringify({ id: 'e2e-guest-stories', createdAt: at }));
      localStorage.setItem('sap:account', JSON.stringify({ id: 'e2e-stories-account', createdAt: at, upgradedAt: at, formerGuestId: 'e2e-guest-stories', name: 'Demo', band, handle, avatar: 'star-pink' }));
      window.__storyPosts = [];
      let accepted = 0;
      const key = (id: string, ext: string) => `teasers/${userId}/${id}.0123abcd.${ext}`;
      const ago = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
      const times = (hoursAgo: number) => ({ at: ago(hoursAgo), until: new Date(Date.now() + (24 - hoursAgo) * 3_600_000).toISOString(), mine: false });
      // The database's JSON (docs/stories.md 2.2): a video of a game, a video or a photo with none.
      const video = (id: string, sticker: string | null, best: number | null, hoursAgo: number, tagged = true, caption: string | null = null) => ({
        id, kind: 'video', source: 'run', game: tagged ? game : null, title: tagged ? title : null, sticker, best, caption, video: key(id, 'mp4'), poster: key(id, 'webp'), picture: null, face: false, ...times(hoursAgo),
      });
      const photo = (id: string, sticker: string | null, hoursAgo: number, caption: string | null) => ({
        id, kind: 'photo', source: 'photo', game: null, title: null, sticker, best: null, caption, video: null, poster: key(id, 'webp'), picture: key(id, 'webp'), face: false, ...times(hoursAgo),
      });
      const makers = [
        { person: { handle: 'ada_makes', avatar: 'star-pink', adult: true, verified: false }, followed: false, rising: true, teasers: [video(first, 'new-game', null, 3), video(second, 'beat-my-score', 1535, 1)] },
        { person: { handle: 'tia_t', avatar: 'bolt-lime', adult: false, photo: 'photos/never.webp' }, followed: true, rising: false, teasers: [video(third, 'coming-soon', null, 2)] },
      ];
      const devlog = { person: { handle: 'rio_builds', avatar: 'moon-paper', adult: true }, followed: true, rising: false, teasers: [photo(photoStory, 'devlog', 2, 'Day 3: the jump finally feels right'), video(fourth, 'update', null, 1, true, 'Level 2 is in')] };
      type Upload = { game: string | null; sticker: string | null; music: string | null; clip?: Blob; clipMs?: number; photo?: Blob; face?: { blob: Blob; ms: number; corner: string; mirror: boolean }; source?: string; sound?: boolean; caption?: string };
      (window as unknown as { __sapTeasers: unknown }).__sapTeasers = {
        home: async () => ({ mine: [], creators: photoFirst ? [devlog, ...makers] : [...makers, devlog] }),
        status: async () => ({
          can: true,
          adult: band === 'adult',
          today: today + accepted,
          limit: 5,
          opens: opens + (window.__storyPosts?.length ?? 0),
          opens_limit: 15,
          games: [{ id: game, title }],
          recent: recent
            ? [
                { id: posted, kind: 'video', game, title, caption: null, status: 'queued', reason: null, at: ago(0.1) },
                { id: photoStory, kind: 'photo', game: null, title: null, caption: 'Day 3: the jump finally feels right', status: 'live', reason: null, at: ago(2) },
                { id: first, kind: 'video', game: null, title: null, caption: null, status: 'refused', reason: 'picture', rule: 'violence', at_ms: 4200, score: 0.83, at: ago(5) },
                { id: second, kind: 'photo', game: null, title: null, caption: 'my desk today', status: 'refused', reason: 'picture', rule: 'sexual', at_ms: null, score: 0.41, at: ago(26) },
              ]
            : [],
        }),
        async post(upload: Upload) {
          let picture: Posted['photo'] = null;
          if (upload.photo) {
            const bitmap = await createImageBitmap(upload.photo);
            picture = { type: upload.photo.type, size: upload.photo.size, width: bitmap.width, height: bitmap.height };
            bitmap.close();
          }
          window.__storyPosts?.push({
            game: upload.game,
            sticker: upload.sticker,
            music: upload.music,
            caption: upload.caption ?? null,
            photo: picture,
            clip: upload.clip ? { type: upload.clip.type, size: upload.clip.size, ms: upload.clipMs ?? 0 } : null,
            face: upload.face ? { type: upload.face.blob.type, size: upload.face.blob.size, ms: upload.face.ms, corner: upload.face.corner, mirror: upload.face.mirror } : null,
            source: upload.source ?? null,
            sound: upload.sound ?? null,
          });
          const refusal = refusals.shift();
          if (refusal) return refusal;
          accepted += 1;
          return { ok: true as const, id: posted, status: 'queued' as const };
        },
        remove: async () => true,
      };
    },
    {
      handle: options.handle,
      band: options.band,
      userId: USER_ID,
      game: GAME.id,
      title: GAME.title,
      ids: [tid(1), tid(2), tid(3), tid(4), PHOTO_STORY, tid(6)] as [string, string, string, string, string, string],
      today: options.today ?? 0,
      opens: options.opens ?? 0,
      refusals: options.refusals ?? [],
      photoFirst: options.first === 'photo',
      recent: options.recent === true,
    },
  );
}

/** The "server" for the stories' files (media is off: same origin): a real video, a poster, and the photo story's picture. */
async function serveStories(page: Page) {
  await page.route(
    (url) => url.pathname.startsWith('/teasers/'),
    (route) => {
      const url = route.request().url();
      if (!url.endsWith('.webp')) return route.fulfill({ status: 200, contentType: 'video/mp4', body: VIDEO });
      return route.fulfill({ status: 200, contentType: 'image/png', body: url.includes(PHOTO_STORY) ? PICTURE : POSTER });
    },
  );
}

/**
 * A phone's keyboard, faked (as comments.spec.ts does): `window.visualViewport` is a stand-in the test resizes, as the
 * keyboard shrinks the visible part of the page and the layout stays.
 */
async function fakeKeyboard(page: Page) {
  await page.addInitScript(() => {
    if (window.top !== window) return;
    const fake = Object.assign(new EventTarget(), { height: window.innerHeight, offsetTop: 0, scale: 1, width: window.innerWidth, offsetLeft: 0, pageTop: 0, pageLeft: 0 });
    Object.defineProperty(window, 'visualViewport', { configurable: true, get: () => fake });
    (window as unknown as { __keyboard: (px: number) => void }).__keyboard = (px) => {
      fake.height = window.innerHeight - px;
      fake.dispatchEvent(new Event('resize'));
    };
  });
}
const keyboard = (page: Page, px: number) => page.evaluate((h) => (window as unknown as { __keyboard: (px: number) => void }).__keyboard(h), px);

/** What the browser says of the camera, faked: it would ask, or it is refused (the fake device itself always opens). */
async function cameraSays(page: Page, state: 'prompt' | 'denied') {
  await page.addInitScript((given) => {
    if (window.top !== window) return;
    const query = navigator.permissions.query.bind(navigator.permissions);
    navigator.permissions.query = (what: PermissionDescriptor) => ((what.name as string) === 'camera' ? Promise.resolve({ state: given } as PermissionStatus) : query(what));
    if (given === 'denied') navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('Permission denied', 'NotAllowedError'));
  }, state);
}

const activeCard = (page: Page) => page.locator('[data-testid="game-card"][data-active="true"]');
const gameFrame = (page: Page): Frame | undefined => frameOf(page, GAME.id);
const posts = (page: Page) => page.evaluate(() => window.__storyPosts ?? []);
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
};
const toolNames = (sheet: Locator) => sheet.locator('.story-make__tool').allTextContents();
/** Everything of `inner` is on the part of the screen `height` leaves (a small phone, or what a keyboard leaves). */
async function expectOnScreen(page: Page, inner: Locator, what: string, height = page.viewportSize()!.height) {
  const box = await inner.boundingBox();
  expect(box, `${what}: drawn`).not.toBeNull();
  expect(box!.y, `${what}: its top is on the screen`).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height, `${what}: its foot is on the screen`).toBeLessThanOrEqual(height);
  expect(box!.x, `${what}: its left is on the screen`).toBeGreaterThanOrEqual(0);
  expect(box!.x + box!.width, `${what}: its right is on the screen`).toBeLessThanOrEqual(page.viewportSize()!.width);
}

/** Home's "Your story" (no live story: the maker), on the app's camera. */
async function openMaker(page: Page): Promise<Locator> {
  await page.goto('/');
  const yours = page.getByTestId('circles').getByTestId('your-teaser');
  await expect(yours).toBeVisible({ timeout: READY_BUDGET_MS });
  await expect(yours).toHaveAttribute('aria-label', 'New story');
  await expect(yours).toContainText('Your story');
  await yours.click();
  const sheet = page.getByTestId('story-maker');
  await expect(sheet).toBeVisible({ timeout: READY_BUDGET_MS });
  await expect(sheet.getByRole('heading', { name: 'New story' })).toBeVisible();
  return sheet;
}
/** The live camera: the fake device's picture is playing in the stage. */
async function cameraLive(sheet: Locator) {
  await expect(sheet.getByTestId('story-stage')).toHaveAttribute('data-camera', 'live', { timeout: READY_BUDGET_MS });
  await expect.poll(() => sheet.getByTestId('story-camera').evaluate((v: HTMLVideoElement) => v.videoWidth > 0 && !v.paused)).toBe(true);
}
/** The gallery's picker with this file. */
async function fromGallery(page: Page, sheet: Locator, file: string | { name: string; mimeType: string; buffer: Buffer }) {
  await expect(sheet.getByTestId('story-gallery-input')).toHaveAttribute('accept', 'image/*,video/*');
  const chooser = page.waitForEvent('filechooser');
  await sheet.getByTestId('story-gallery').click();
  await (await chooser).setFiles(file);
}
/** A picture from the gallery, on the preview. */
async function photoFromGallery(page: Page, sheet: Locator) {
  await fromGallery(page, sheet, picture());
  const photo = sheet.getByTestId('story-photo');
  await expect(photo).toBeVisible({ timeout: READY_BUDGET_MS });
  await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(1440);
}
/** A video from the gallery: it plays once on the stage while it is re-recorded (7 s), then is on the preview at 720x1280. */
async function videoFromGallery(page: Page, sheet: Locator) {
  await fromGallery(page, sheet, VIDEO_PATH);
  await expect(sheet.getByTestId('story-importing')).toHaveText('Getting your video ready…', { timeout: READY_BUDGET_MS });
  const clip = sheet.getByTestId('story-clip');
  await expect(clip).toBeVisible({ timeout: 20_000 });
  await expect.poll(() => clip.evaluate((v: HTMLVideoElement) => [v.readyState >= 2, v.videoWidth, v.videoHeight])).toEqual([true, 720, 1280]);
  await expect(clip).toHaveAttribute('aria-label', 'Your video');
}
const shareStory = async (sheet: Locator) => {
  await sheet.getByTestId('story-share').click();
  await expect(sheet.getByTestId('story-checking')).toContainText('Checking your story…', { timeout: READY_BUDGET_MS });
};

/** Meldrop (the house's game) for 11 s, then the game over as the game reports it; the result's "Share to my story". */
async function runAGame(page: Page): Promise<Locator> {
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
  const offer = card.getByTestId('share-to-story');
  await expect(offer).toBeVisible({ timeout: READY_BUDGET_MS });
  await expect(offer).toHaveText('Share to my story');
  await expect(card.getByTestId('use-for-teaser')).toHaveCount(0);
  return offer;
}

test.describe('the maker: the camera, the gallery, a photo', () => {
  test.beforeEach(async ({ page }) => {
    // Home is the landing: "Your story" opens the maker.
    await welcomed(page);
    await livePreviews(page);
    await serveStories(page);
  });

  test('a photo from the gallery with no game: made small by the app, a sticker, Share story, on small phones too', async ({ page }) => {
    test.setTimeout(90_000);
    await seed(page, { handle: 'ada_makes', band: 'adult' });
    const sheet = await openMaker(page);
    // The app's camera first (already allowed here): the shutter, Flip, the gallery beside it; no run yet, so no "My last run".
    await cameraLive(sheet);
    await expect(sheet).toHaveAttribute('data-step', 'capture');
    await expect(sheet.getByTestId('story-shutter')).toHaveAttribute('aria-label', 'Take a photo. Hold to record a video.');
    await expect(sheet.getByTestId('story-flip')).toBeVisible();
    await expect(sheet.getByTestId('story-gallery')).toHaveText('Gallery');
    await expect(sheet.getByTestId('story-last-run')).toHaveCount(0);
    await expect(sheet).toContainText('Tap for a photo. Hold for a video, up to 15 seconds.');
    await expect(sheet.getByTestId('story-teen-line')).toHaveCount(0);
    for (const id of ['story-close', 'story-flip', 'story-gallery', 'story-shutter']) await expectOnScreen(page, sheet.getByTestId(id), id);
    await shot(page, '01-camera');

    await photoFromGallery(page, sheet);
    await expect(sheet).toHaveAttribute('data-step', 'preview');
    // A photo: a caption, a sticker, a game to tag; no track and no face bubble. No game: no Play button; no sticker yet.
    expect(await toolNames(sheet)).toEqual(['Text', 'Sticker', 'Tag a game']);
    await expect(sheet.getByTestId('story-play-tag')).toHaveCount(0);
    await expect(sheet.getByTestId('teaser-sticker')).toHaveCount(0);
    await expect(sheet).toContainText('Checked before anyone sees it. Gone after 24 hours. 5 a day.');
    await expect(sheet.getByTestId('story-share')).toHaveText('Share story');
    await shot(page, '02-photo-preview');

    // The six stickers; "Beat my score" waits for a tagged game.
    await sheet.getByTestId('story-tool-sticker').click();
    await expect(sheet.getByTestId('story-sticker-chip')).toHaveText(['New game', 'Beat my score', 'Update', 'Coming soon', 'Devlog', 'Behind the scenes']);
    await expect(sheet.locator('[data-testid="story-sticker-chip"][data-sticker="beat-my-score"]')).toBeDisabled();
    await sheet.locator('[data-testid="story-sticker-chip"][data-sticker="behind-the-scenes"]').click();
    await expect(sheet.getByTestId('teaser-sticker')).toHaveText('Behind the scenes');
    await sheet.locator('[data-testid="story-sticker-chip"][data-sticker="devlog"]').click();
    await expect(sheet.getByTestId('teaser-sticker')).toHaveText('Devlog');
    await shot(page, '03-sticker-picker');

    // Small phones: the tools and Share story stay on the screen, with a tool open and without.
    for (const [width, height] of [[360, 640], [320, 568]] as const) {
      await page.setViewportSize({ width, height });
      for (const id of ['story-close', 'story-change', 'story-tool-text', 'story-tool-sticker', 'story-tool-tag', 'story-share']) await expectOnScreen(page, sheet.getByTestId(id), `${width}x${height} ${id}`);
      const stage = (await sheet.getByTestId('story-stage').boundingBox())!;
      expect(stage.height, `${width}x${height}: the picture keeps room with the stickers open`).toBeGreaterThanOrEqual(height * 0.3);
      if (width === 320) await shot(page, '04-photo-preview-320x568-sticker-open');
      await sheet.getByTestId('story-tool-sticker').click();
      await expect(sheet.getByTestId('story-options')).toHaveCount(0);
      await expectOnScreen(page, sheet.getByTestId('story-share'), `${width}x${height} Share story, tools closed`);
      if (width === 320) await shot(page, '05-photo-preview-320x568');
      await sheet.getByTestId('story-tool-sticker').click();
    }
    await page.setViewportSize(PHONE);

    await shareStory(sheet);
    await expect(sheet.getByTestId('story-checking')).toContainText('You’ll see in Activity when it’s live.');
    await shot(page, '09-checking');
    const [posted, ...more] = await posts(page);
    expect(more).toHaveLength(0);
    // The app's own JPEG (never the 2400x3200 PNG as chosen): 1920 on its longest side, under 1.5 MB. No game, no caption.
    expect(posted).toEqual({ game: null, sticker: 'devlog', music: null, caption: null, photo: { type: 'image/jpeg', size: expect.any(Number), width: 1440, height: 1920 }, clip: null, face: null, source: 'photo', sound: null });
    expect(posted?.photo?.size).toBeGreaterThan(10_000);
    expect(posted?.photo?.size).toBeLessThanOrEqual(PHOTO_BYTES);
    await sheet.getByRole('button', { name: 'Done' }).click();
    await expect(sheet).toHaveCount(0);
  });

  test('a camera photo: the shutter’s tap takes the live picture; Change goes back to the camera', async ({ page }) => {
    test.setTimeout(60_000);
    await seed(page, { handle: 'ada_makes', band: 'adult' });
    const sheet = await openMaker(page);
    await cameraLive(sheet);
    const lens = await sheet.getByTestId('story-camera').evaluate((v: HTMLVideoElement) => [v.videoWidth, v.videoHeight, v.clientWidth, v.clientHeight] as const);
    await sheet.getByTestId('story-shutter').click();
    const photo = sheet.getByTestId('story-photo');
    await expect(photo).toBeVisible({ timeout: READY_BUDGET_MS });
    await expect(sheet).toHaveAttribute('data-step', 'preview');
    await shot(page, '02b-camera-photo-preview');
    // The camera is let go on the preview, and opens again on Change.
    await expect(sheet.getByTestId('story-camera')).toHaveCount(0);
    await sheet.getByTestId('story-change').click();
    await cameraLive(sheet);
    // The other lens, then a photo again.
    await sheet.getByTestId('story-flip').click();
    await expect(sheet.getByTestId('story-camera')).toHaveAttribute('data-facing', 'user');
    await cameraLive(sheet);
    await sheet.getByTestId('story-shutter').click();
    await expect(photo).toBeVisible({ timeout: READY_BUDGET_MS });
    await shareStory(sheet);
    const [posted] = await posts(page);
    expect(posted).toMatchObject({ game: null, sticker: null, source: 'photo', clip: null, caption: null, photo: { type: 'image/jpeg' } });
    // What was on the screen, no more: the view covers its box, so the photo has the view's shape, cut from the lens's frame.
    const { width, height, size } = posted!.photo!;
    expect(Math.abs(width / height - lens[2] / lens[3]), 'the shape of the view').toBeLessThan(0.01);
    expect(width === lens[0] || height === lens[1], 'cut from the frame, not stretched').toBe(true);
    expect(size).toBeLessThanOrEqual(PHOTO_BYTES);
  });

  test('the shutter held: a video from the camera, re-recorded like a gallery video; let go too soon says so', async ({ page }) => {
    test.setTimeout(90_000);
    await seed(page, { handle: 'ada_makes', band: 'adult' });
    const sheet = await openMaker(page);
    await cameraLive(sheet);
    const box = (await sheet.getByTestId('story-shutter').boundingBox())!;
    const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    // Held one second: too short for a video (3 s at least), nothing kept.
    await page.mouse.move(at.x, at.y);
    await page.mouse.down();
    await expect(sheet.getByTestId('story-recording')).toBeVisible();
    await page.waitForTimeout(1_000);
    await page.mouse.up();
    await expect(sheet.getByTestId('story-problem')).toHaveText('Hold the button for at least 3 seconds to record a video.');
    await expect(sheet).toHaveAttribute('data-step', 'capture');
    // Held four seconds: a video.
    await cameraLive(sheet);
    await page.mouse.down();
    await expect(sheet.getByTestId('story-recording')).toBeVisible();
    await page.waitForTimeout(4_200);
    await expect(sheet).toContainText('Recording. Let go when you are done.');
    await shot(page, '01b-camera-recording');
    await page.mouse.up();
    await expect(sheet.getByTestId('story-importing')).toBeVisible({ timeout: READY_BUDGET_MS });
    const clip = sheet.getByTestId('story-clip');
    await expect(clip).toBeVisible({ timeout: 30_000 });
    await expect.poll(() => clip.evaluate((v: HTMLVideoElement) => [v.readyState >= 2, v.videoWidth, v.videoHeight])).toEqual([true, 720, 1280]);
    expect(await toolNames(sheet)).toEqual(['Text', 'Sticker', 'Music', 'Tag a game', 'Face']);
    await shareStory(sheet);
    const [posted] = await posts(page);
    expect(posted).toMatchObject({ game: null, source: 'import', sound: true, photo: null, face: null });
    expect(posted?.clip?.type).toMatch(/^video\/webm/);
    expect(posted?.clip?.ms).toBeGreaterThanOrEqual(3_000);
    expect(posted?.clip?.ms).toBeLessThanOrEqual(8_000);
    expect(posted?.clip?.size).toBeGreaterThan(10_000);
  });

  test('the camera is asked for from a tap only; refused, the phone’s own camera and the gallery take its place', async ({ page, context }) => {
    test.setTimeout(60_000);
    await seed(page, { handle: 'ada_makes', band: 'adult' });
    await cameraSays(page, 'prompt');
    const sheet = await openMaker(page);
    const ask = sheet.getByTestId('story-camera-ask');
    await expect(ask).toContainText('Take a photo or a video for your story.');
    await expect(sheet.getByTestId('story-shutter')).toHaveCount(0);
    await expect(sheet.getByTestId('story-gallery')).toBeEnabled();
    await shot(page, '01c-camera-ask');
    await sheet.getByTestId('story-camera-on').click();
    await cameraLive(sheet);
    await expect(sheet.getByTestId('story-shutter')).toBeVisible();

    // Another phone, where the camera is refused: no dead end.
    const other = await context.newPage();
    await welcomed(other);
    await seed(other, { handle: 'ada_makes', band: 'adult' });
    await cameraSays(other, 'denied');
    const refused = await openMaker(other);
    const off = refused.getByTestId('story-camera-off');
    await expect(off).toHaveAttribute('data-problem', 'denied');
    await expect(off).toContainText('The camera is not allowed here.');
    await expect(refused.getByTestId('story-shutter')).toHaveCount(0);
    await expect(refused.getByTestId('story-photo-input')).toHaveAttribute('capture', 'environment');
    await expect(refused.getByTestId('story-video-input')).toHaveAttribute('accept', 'video/*');
    for (const id of ['story-take-photo', 'story-take-video', 'story-gallery']) await expectOnScreen(other, refused.getByTestId(id), id);
    await shot(other, '01d-camera-refused');
    const chooser = other.waitForEvent('filechooser');
    await refused.getByTestId('story-take-photo').click();
    await (await chooser).setFiles(picture());
    await expect(refused.getByTestId('story-photo')).toBeVisible({ timeout: READY_BUDGET_MS });
    await shareStory(refused);
    expect((await posts(other))[0]).toMatchObject({ source: 'photo', game: null, photo: { width: 1440, height: 1920 } });
    await other.close();
  });
});

test.describe('the maker: a video, a caption, a tagged game', () => {
  test.beforeEach(async ({ page }) => {
    await welcomed(page);
    await livePreviews(page);
    await serveStories(page);
  });

  test('16 and over: a gallery video with a caption and a tagged game, shared as an import with its sound', async ({ page }) => {
    test.setTimeout(120_000);
    await fakeKeyboard(page);
    await seed(page, { handle: 'ada_makes', band: 'adult' });
    const sheet = await openMaker(page);
    await videoFromGallery(page, sheet);
    expect(await toolNames(sheet)).toEqual(['Text', 'Sticker', 'Music', 'Tag a game', 'Face']);

    // Text: a caption, counted, drawn over the video as plain text.
    await sheet.getByTestId('story-tool-text').click();
    const field = sheet.getByTestId('story-caption-input');
    await expect(sheet.getByTestId('story-caption-count')).toHaveText('0/80');
    await field.fill('Level 2 is in <b>today</b>');
    await expect(sheet.getByTestId('story-caption-count')).toHaveText('26/80');
    const drawn = sheet.getByTestId('story-caption');
    await expect(drawn).toHaveText('Level 2 is in <b>today</b>');
    expect(await drawn.evaluate((el) => el.children.length), 'text, never markup').toBe(0);
    // The keyboard takes 300px: the field and Share story sit right above it.
    await field.focus();
    await keyboard(page, 300);
    await expect(sheet).toHaveAttribute('data-keyboard', 'open');
    for (const id of ['story-caption-input', 'story-share', 'story-close']) await expectOnScreen(page, sheet.getByTestId(id), `keyboard up: ${id}`, PHONE.height - 300);
    if (SHOTS) {
      // The screenshot only: a grey block where the phone's keyboard would be.
      await page.evaluate(() => {
        const block = document.createElement('div');
        block.id = 'e2e-keyboard';
        block.textContent = 'keyboard (simulated)';
        block.style.cssText = 'position:fixed;left:0;right:0;bottom:0;height:300px;z-index:99999;display:grid;place-items:center;background:#2a2a2e;color:#9a9aa2;font:14px system-ui';
        document.body.appendChild(block);
      });
      await shot(page, '06-caption-keyboard');
      await page.evaluate(() => document.getElementById('e2e-keyboard')?.remove());
    }
    await keyboard(page, 0);
    await expect(sheet).not.toHaveAttribute('data-keyboard', 'open');
    await field.fill('Level 2 is in');
    await shot(page, '06b-caption');

    // Music: six tracks.
    await sheet.getByTestId('story-tool-music').click();
    await expect(sheet.getByTestId('story-music')).toHaveCount(6);
    await shot(page, '07-music-picker');
    await sheet.getByTestId('story-music').first().click();

    // Tag a game: optional; the handy game first, any published game by a search; the tag adds the Play button.
    await sheet.getByTestId('story-tool-tag').click();
    await expect(sheet.getByTestId('story-tag-line')).toHaveText('Optional. A tagged game adds a Play button to your story.');
    await expect(sheet.getByTestId('story-tag-game')).toHaveText([GAME.title]);
    await expect(sheet.getByTestId('story-play-tag')).toHaveCount(0);
    await sheet.getByTestId('story-tag-search').fill(OTHER.title.slice(0, 5));
    const found = sheet.locator(`[data-testid="story-tag-game"][data-game="${OTHER.id}"]`);
    await expect(found).toHaveText(OTHER.title, { timeout: READY_BUDGET_MS });
    await found.click();
    await expect(sheet.getByTestId('story-tag-line')).toHaveText(`Tagged: ${OTHER.title}. Viewers get a Play button.`);
    await expect(sheet.getByTestId('story-play-tag')).toHaveText(`Play ${OTHER.title}`);
    await shot(page, '08-tag-a-game');
    // With a game, "Beat my score" can be picked.
    await sheet.getByTestId('story-tool-sticker').click();
    await sheet.locator('[data-testid="story-sticker-chip"][data-sticker="beat-my-score"]').click();
    await expect(sheet.getByTestId('teaser-sticker')).toHaveText('Beat my score');
    for (const id of ['story-tool-text', 'story-tool-face', 'story-share']) await expectOnScreen(page, sheet.getByTestId(id), id);
    await shot(page, '08b-video-preview');

    await shareStory(sheet);
    const [posted] = await posts(page);
    expect(posted).toMatchObject({ game: OTHER.id, sticker: 'beat-my-score', music: expect.any(String), caption: 'Level 2 is in', source: 'import', sound: true, face: null, photo: null });
    expect(posted?.clip?.type).toMatch(/^video\/webm/);
    // About the video's 7 s, well under the clip piece's 6 MB.
    expect(posted?.clip?.ms).toBeGreaterThanOrEqual(6_000);
    expect(posted?.clip?.ms).toBeLessThanOrEqual(8_500);
    expect(posted?.clip?.size).toBeGreaterThan(10_000);
    expect(posted?.clip?.size).toBeLessThan(6 * 1024 * 1024);
  });

  test('a caption the server refuses (422): its line, the story kept, sent again with other words', async ({ page }) => {
    test.setTimeout(60_000);
    await seed(page, { handle: 'ada_makes', band: 'adult', refusals: [{ ok: false, error: 'caption', why: 'contact' }, { ok: false, error: 'caption', why: 'words' }] });
    const sheet = await openMaker(page);
    await photoFromGallery(page, sheet);
    await sheet.getByTestId('story-tool-text').click();
    await sheet.getByTestId('story-caption-input').fill('find me at @ada_makes');
    await sheet.getByTestId('story-tool-text').click();
    await expect(sheet.getByTestId('story-caption-input')).toHaveCount(0);
    await sheet.getByTestId('story-share').click();
    await expect(sheet.getByTestId('story-problem')).toHaveText('A caption can’t have links, emails, phone numbers or @names.');
    // Nothing was stored: the picture and the words are still here, the field open on them.
    await expect(sheet.getByTestId('story-photo')).toBeVisible();
    await expect(sheet.getByTestId('story-caption-input')).toHaveValue('find me at @ada_makes');
    await expect(sheet.getByTestId('story-share')).toBeEnabled();
    await expectOnScreen(page, sheet.getByTestId('story-share'), 'Share story under the refusal');
    await shot(page, '06c-caption-refused');
    await sheet.getByTestId('story-caption-input').fill('other words');
    await expect(sheet.getByTestId('story-problem')).toHaveCount(0);
    await sheet.getByTestId('story-share').click();
    await expect(sheet.getByTestId('story-problem')).toHaveText('Some words in the caption aren’t allowed.');
    await sheet.getByTestId('story-caption-input').fill('my desk today');
    await shareStory(sheet);
    const sent = await posts(page);
    expect(sent.map((post) => post.caption)).toEqual(['find me at @ada_makes', 'other words', 'my desk today']);
    expect(new Set(sent.map((post) => post.photo?.size)).size, 'the same picture each time').toBe(1);
  });

  test('under 16: no caption field and no face at all, the line that says no people, a video without its own sound', async ({ page }) => {
    test.setTimeout(90_000);
    await seed(page, { handle: 'tia_t', band: 'teen' });
    const sheet = await openMaker(page);
    await expect(sheet).toHaveAttribute('data-band', 'teen');
    await cameraLive(sheet);
    // On the camera: the note, over the picture. The microphone is never asked for (the camera's stream has no sound track).
    await expect(sheet.getByTestId('story-teen-line')).toHaveText('Under 16: no people in the picture, please. A video’s own sound is taken out.');
    expect(await sheet.getByTestId('story-camera').evaluate((v: HTMLVideoElement) => (v.srcObject as MediaStream).getAudioTracks().length)).toBe(0);
    await expectOnScreen(page, sheet.getByTestId('story-teen-line'), 'the note on the camera');
    await shot(page, '10-under-16-camera');

    // A photo: stickers and a tagged game as for everyone; no Text, no Face.
    await photoFromGallery(page, sheet);
    expect(await toolNames(sheet)).toEqual(['Sticker', 'Tag a game']);
    await expect(sheet.getByTestId('story-tool-text')).toHaveCount(0);
    await expect(sheet.getByTestId('story-tool-face')).toHaveCount(0);
    await expect(sheet.getByTestId('story-caption-input')).toHaveCount(0);
    await expect(sheet.getByTestId('story-teen-line')).toHaveText('Under 16: no people in the picture, please.');
    await sheet.getByTestId('story-tool-sticker').click();
    await sheet.locator('[data-testid="story-sticker-chip"][data-sticker="coming-soon"]').click();
    await expectOnScreen(page, sheet.getByTestId('story-share'), 'Share story under the note');
    await shot(page, '11-under-16-photo');

    // A video: its own sound is taken out (a recording with no sound track), and never claimed.
    await sheet.getByTestId('story-change').click();
    await videoFromGallery(page, sheet);
    expect(await toolNames(sheet)).toEqual(['Sticker', 'Music', 'Tag a game']);
    await expect(sheet.getByTestId('story-teen-line')).toHaveText('Under 16: no people in the picture, please. A video’s own sound is taken out.');
    await expect(sheet.getByTestId('story-clip')).toHaveJSProperty('muted', true);
    await shot(page, '12-under-16-video');
    await shareStory(sheet);
    const [posted] = await posts(page);
    expect(posted).toMatchObject({ game: null, sticker: 'coming-soon', caption: null, face: null, photo: null, source: 'import', sound: false });
    expect(posted?.clip?.type).not.toMatch(/opus|mp4a/);
  });

  test('five stories shared today: the maker says so; fifteen tries: the other line', async ({ page, context }) => {
    await seed(page, { handle: 'ada_makes', band: 'adult', today: 5, opens: 6 });
    const sheet = await openMaker(page);
    const limit = sheet.getByTestId('story-limit');
    await expect(limit).toHaveAttribute('data-limit', 'limit');
    await expect(limit).toContainText('You have shared 5 stories today.');
    await expect(sheet.getByTestId('story-gallery')).toHaveCount(0);
    await expect(sheet.getByTestId('story-share')).toHaveCount(0);
    await shot(page, '13-limit-five-a-day');
    await limit.getByRole('button', { name: 'Close' }).click();
    await expect(sheet).toHaveCount(0);

    const other = await context.newPage();
    await welcomed(other);
    await seed(other, { handle: 'ada_makes', band: 'adult', today: 2, opens: 15 });
    const tried = (await openMaker(other)).getByTestId('story-limit');
    await expect(tried).toHaveAttribute('data-limit', 'tries');
    await expect(tried).toContainText('Too many tries today. Come back tomorrow.');
    await shot(other, '14-limit-tries');
    await other.close();
  });
});

test.describe('after a run', () => {
  test.beforeEach(async ({ page }) => {
    await skipWelcome(page);
    await handOrder(page);
    await livePreviews(page);
    await serveStories(page);
  });

  test('16 and over: Share to my story after a run of someone else’s game; a track, a face and voice, Share story', async ({ page }) => {
    test.setTimeout(120_000);
    // Not the game's maker: Meldrop is the house's.
    await seed(page, { handle: 'ada_makes', band: 'adult' });
    const offer = await runAGame(page);
    await expectOnScreen(page, offer, 'Share to my story');
    await shot(page, '15-result-share-to-my-story');

    await offer.click();
    const sheet = page.getByTestId('story-maker');
    await expect(sheet).toBeVisible();
    await expect(sheet.getByRole('heading', { name: 'New story' })).toBeVisible();
    // Straight on the preview, on that run: its game is the run's (the Play button), nothing to pick.
    await expect(sheet).toHaveAttribute('data-step', 'preview');
    const clip = sheet.getByTestId('story-clip');
    await expect(clip).toHaveAttribute('aria-label', `Your run on ${GAME.title}`);
    await expect.poll(() => clip.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThanOrEqual(2);
    await expect.poll(() => clip.evaluate((v: HTMLVideoElement) => !v.paused && v.currentTime > 0)).toBe(true);
    await expect(sheet.getByTestId('story-play-tag')).toHaveText(`Play ${GAME.title}`);
    expect(await toolNames(sheet)).toEqual(['Text', 'Sticker', 'Music', 'Tag a game', 'Face']);
    await sheet.getByTestId('story-tool-tag').click();
    await expect(sheet.getByTestId('story-tag-line')).toHaveText(`Your run is on ${GAME.title}: viewers get its Play button.`);
    await expect(sheet.getByTestId('story-tag-search')).toHaveCount(0);

    await sheet.getByTestId('story-tool-sticker').click();
    await sheet.locator('[data-testid="story-sticker-chip"][data-sticker="beat-my-score"]').click();
    await expect(sheet.getByTestId('teaser-sticker')).toHaveText('Beat my score');
    await sheet.getByTestId('story-tool-music').click();
    await sheet.getByTestId('story-music').first().click();

    // Face, voice: the consent the first time; 3-2-1; the fake camera while the run plays once.
    await sheet.getByTestId('story-tool-face').click();
    await sheet.getByTestId('story-record-face').click();
    await expect(sheet.getByTestId('story-consent')).toContainText('shown with your story for 24 hours');
    await sheet.getByTestId('story-consent-yes').click();
    await expect(sheet.getByTestId('story-count')).toBeVisible();
    await expect(sheet.getByTestId('story-face-recording')).toBeVisible({ timeout: READY_BUDGET_MS });
    await expect(sheet.getByTestId('story-face-controls')).toBeVisible({ timeout: 25_000 });
    await sheet.getByRole('radio', { name: 'Top right' }).check();
    await expect(sheet.getByTestId('story-face')).toHaveAttribute('data-corner', 'top-right');
    // The clip keeps its 9:16 box; Share story is on the screen with the face's controls open.
    const frame = (await sheet.locator('.story-make__frame').boundingBox())!;
    expect(Math.abs(frame.width / frame.height - 9 / 16)).toBeLessThan(0.02);
    await expectOnScreen(page, sheet.getByTestId('story-share'), 'Share story with the face controls');
    await shot(page, '16-run-preview-face');

    await shareStory(sheet);
    const [posted] = await posts(page);
    expect(posted).toMatchObject({ game: GAME.id, sticker: 'beat-my-score', music: expect.any(String), caption: null, photo: null, source: null, sound: null, face: { corner: 'top-right', mirror: true } });
    expect(posted?.clip?.type).toMatch(/^video\/webm/);
    expect(posted?.clip?.size).toBeGreaterThan(10_000);
    expect(posted?.clip?.ms).toBeGreaterThanOrEqual(10_000);
    expect(posted?.face?.size).toBeGreaterThan(10_000);
    await sheet.getByRole('button', { name: 'Done' }).click();
    await expect(sheet).toHaveCount(0);

    // The run is kept for the session: Home's "Your story" offers "My last run".
    await tab(page, 'Home').click();
    await page.getByTestId('circles').getByTestId('your-teaser').click();
    await expect(sheet).toHaveAttribute('data-step', 'capture');
    await expect(sheet.getByTestId('story-last-run')).toHaveText('My last run');
    await cameraLive(sheet);
    await shot(page, '01e-camera-with-last-run');
    await sheet.getByTestId('story-last-run').click();
    await expect(sheet.getByTestId('story-play-tag')).toHaveText(`Play ${GAME.title}`);
  });

  test('under 16: the same offer and the same run; no face, no caption, the note', async ({ page }) => {
    test.setTimeout(120_000);
    await seed(page, { handle: 'tia_t', band: 'teen' });
    const offer = await runAGame(page);
    await offer.click();
    const sheet = page.getByTestId('story-maker');
    await expect(sheet).toHaveAttribute('data-band', 'teen');
    expect(await toolNames(sheet)).toEqual(['Sticker', 'Music', 'Tag a game']);
    await expect(sheet.getByTestId('story-tool-face')).toHaveCount(0);
    await expect(sheet.getByTestId('story-tool-text')).toHaveCount(0);
    await expect(sheet.getByTestId('story-teen-line')).toHaveText('Under 16: no people in the picture, please.');
    await expect.poll(() => sheet.getByTestId('story-clip').evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThanOrEqual(2);
    await shareStory(sheet);
    const [posted] = await posts(page);
    expect(posted).toMatchObject({ game: GAME.id, sticker: null, face: null, caption: null, source: null });
  });
});

test.describe('the viewer', () => {
  test.beforeEach(async ({ page }) => {
    // Home is the landing (no `handOrder`: it lands on the feed), so Play <game> goes to the Feed.
    await welcomed(page);
    await livePreviews(page);
    await serveStories(page);
  });

  test('two creators: segments, a tap to move on, the sticker drawn over the video, Report, then Play <game> into the Feed', async ({ page }) => {
    test.setTimeout(90_000);
    await seed(page, { handle: 'moussa', band: 'adult' });
    await page.goto('/?teasers=view');
    const viewer = page.getByTestId('teaser-viewer');
    await expect(viewer).toBeVisible({ timeout: READY_BUDGET_MS });
    await expect(viewer).toHaveAttribute('data-creator', 'ada_makes');
    await expect(viewer).toHaveAttribute('data-teaser', tid(1));
    await expect(viewer).toHaveAttribute('data-kind', 'video');
    await expect(viewer.locator('.teaser-view__bar')).toHaveCount(2);
    await expect(viewer.getByText('Rising', { exact: true })).toBeVisible();
    await expect(viewer.getByTestId('teaser-sticker')).toHaveText('New game');
    await expect(viewer.getByTestId('teaser-play')).toHaveText(`Play ${GAME.title}`);
    const video = viewer.getByTestId('teaser-video');
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThanOrEqual(2);
    await expect(video).toHaveJSProperty('muted', true);
    await expect(viewer.getByTestId('teaser-sound')).toBeVisible();

    // A tap on the right: the next story, "Beat my 1,535" with the creator's best.
    const box = (await viewer.getByTestId('teaser-media').boundingBox())!;
    await page.mouse.click(box.x + box.width * 0.8, box.y + box.height * 0.45);
    await expect(viewer).toHaveAttribute('data-teaser', tid(2));
    await expect(viewer.getByTestId('teaser-sticker')).toHaveText('Beat my 1,535');
    await expect.poll(() => viewer.getByTestId('teaser-video').evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThanOrEqual(2);
    await shot(page, '18-viewer-video-with-game');

    // The next creator: under 16, the drawn avatar only (the stand-in's photo is never shown).
    await page.mouse.click(box.x + box.width * 0.8, box.y + box.height * 0.45);
    await expect(viewer).toHaveAttribute('data-creator', 'tia_t');
    await expect(viewer.locator('img.face__photo')).toHaveCount(0);
    const seen = await page.evaluate(() => JSON.parse(localStorage.getItem('sap:teasers-seen') ?? '{}') as Record<string, number>);
    expect(Object.keys(seen).sort()).toEqual([tid(1), tid(2), tid(3)]);

    // ··· Report: the app's sheet; the story is hidden here at once.
    await viewer.getByTestId('teaser-more').click();
    await viewer.getByTestId('teaser-report').click();
    const report = page.getByTestId('report-sheet');
    await expect(report.getByRole('heading', { name: 'Report this story' })).toBeVisible();
    await report.getByRole('radio').first().check();
    await report.getByRole('button', { name: 'Report and hide' }).click();
    await expect(report).toHaveCount(0);
    await expect(page.getByTestId('report-note')).toContainText('@tia_t’s story');

    // Again from the start: Play Meldrop opens the game in the Feed.
    await page.goto('/?teasers=view');
    await expect(viewer).toBeVisible({ timeout: READY_BUDGET_MS });
    await viewer.getByTestId('teaser-play').click();
    await expect(viewer).toHaveCount(0);
    await expect(activeCard(page).getByRole('heading', { level: 2 })).toHaveText(GAME.title, { timeout: READY_BUDGET_MS });
    expect(new URL(page.url()).searchParams.get('g')).toBe(GAME.id);
  });

  test('a photo story: the whole picture for 5 seconds, its caption, no Play and no sound button; then a video with its game', async ({ page }) => {
    test.setTimeout(60_000);
    await seed(page, { handle: 'moussa', band: 'adult', first: 'photo' });
    await page.goto('/?teasers=view');
    const viewer = page.getByTestId('teaser-viewer');
    await expect(viewer).toBeVisible({ timeout: READY_BUDGET_MS });
    const shown = Date.now();
    await expect(viewer).toHaveAttribute('data-creator', 'rio_builds');
    await expect(viewer).toHaveAttribute('data-teaser', PHOTO_STORY);
    await expect(viewer).toHaveAttribute('data-kind', 'photo');
    await expect(viewer.locator('.teaser-view__bar')).toHaveCount(2);
    const photo = viewer.getByTestId('teaser-photo');
    await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
    // Whole, never cropped: the picture is 3:4 on a 9:19.5 screen.
    expect(await photo.evaluate((img) => getComputedStyle(img).objectFit)).toBe('contain');
    await expect(photo).toHaveAttribute('alt', 'rio_builds’s photo');
    await expect(viewer.getByTestId('teaser-video')).toHaveCount(0);
    // No game: no Play button, no title, nothing of a game's to like or share; a photo has no sound button.
    await expect(viewer.getByTestId('teaser-play')).toHaveCount(0);
    await expect(viewer.getByTestId('teaser-sound')).toHaveCount(0);
    await expect(viewer.getByTestId('teaser-like')).toHaveCount(0);
    await expect(viewer).not.toContainText(GAME.title);
    await expect(viewer).not.toContainText('Swipe up');
    await expect(viewer.getByTestId('teaser-sticker')).toHaveText('Devlog');
    const caption = viewer.getByTestId('teaser-caption');
    await expect(caption).toHaveText('Day 3: the jump finally feels right');
    await expectOnScreen(page, caption, 'the caption');
    await expect(viewer.getByRole('button', { name: /Follow/ })).toBeVisible();
    await shot(page, '17-viewer-photo');

    // It moves on by itself after its 5 seconds: the same creator's video, with its game's Play button and a caption.
    await expect(viewer).toHaveAttribute('data-teaser', tid(6), { timeout: 9_000 });
    const held = Date.now() - shown;
    expect(held, 'about 5 seconds on the photo').toBeGreaterThanOrEqual(4_000);
    expect(held).toBeLessThanOrEqual(9_500);
    await expect(viewer).toHaveAttribute('data-kind', 'video');
    await expect(viewer.getByTestId('teaser-play')).toHaveText(`Play ${GAME.title}`);
    await expect(viewer.getByTestId('teaser-sound')).toBeVisible();
    await expect(viewer.getByTestId('teaser-caption')).toHaveText('Level 2 is in');
    await expect.poll(() => viewer.getByTestId('teaser-video').evaluate((v: HTMLVideoElement) => v.readyState)).toBeGreaterThanOrEqual(2);
    await expectOnScreen(page, viewer.getByTestId('teaser-play'), 'Play under the caption');
    await shot(page, '19-viewer-video-caption');
  });
});

test.describe('Activity', () => {
  test('Your stories: one being checked, one live, and why the refused ones were refused', async ({ page }) => {
    await welcomed(page);
    await livePreviews(page);
    await serveStories(page);
    await seed(page, { handle: 'ada_makes', band: 'adult', recent: true });
    await page.goto('/');
    await tab(page, 'Activity').click();
    const section = page.getByTestId('activity-teasers');
    await expect(section).toBeVisible({ timeout: READY_BUDGET_MS });
    await expect(section.getByRole('heading')).toHaveText('Your stories');
    const rows = section.getByTestId('activity-teaser');
    await expect(rows).toHaveCount(4);
    // Newest first. A story needs no game: a tagged one opens its game, the others are plain rows.
    await expect(rows.nth(0)).toContainText('Your story is being checked');
    await expect(rows.nth(0)).toContainText(GAME.title);
    await expect(rows.nth(1)).toContainText('Your story is live');
    await expect(rows.nth(1)).toContainText('Day 3: the jump finally feels right');
    await expect(rows.nth(2)).toContainText('Your story couldn’t be used: something in it did not pass the picture check.');
    await expect(rows.nth(2).getByTestId('activity-detail')).toHaveText('The picture check flagged the frame at 0:04.');
    await expect(rows.nth(3)).toContainText('Your story couldn’t be used: something in it did not pass the picture check.');
    await expect(rows.nth(3).getByTestId('activity-detail')).toHaveText('The picture check flagged the photo.');
    await expect(section).not.toContainText(/teaser/i);
    for (let i = 0; i < 4; i += 1) await expectOnScreen(page, rows.nth(i), `row ${i + 1}`, 10_000);
    await shot(page, '20-activity-stories');

    // A refused story no longer stands in the way: the maker opens on the camera, with 5 a day.
    await tab(page, 'Home').click();
    await page.getByTestId('circles').getByTestId('your-teaser').click();
    const sheet = page.getByTestId('story-maker');
    await cameraLive(sheet);
    await expect(sheet.getByTestId('story-limit')).toHaveCount(0);
  });
});
