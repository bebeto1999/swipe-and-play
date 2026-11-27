import { expect, test, type Page } from '@playwright/test';
import { fingerPath, tap, type Point } from './helpers/gestures';
import { GAMES_ORIGIN } from './playwright.config';

// v2.0 step 20c (`e2catlg`): the catalog's mixed decks at their dev URLs (`/dev/decks/catalog/<name>.json`) on the phone:
// each boots on its pack and plays its first card to a real finger, and the decks whose first card leads somewhere are
// followed there (a story's choice into its game, a throw into a pot). `CATALOG_SHOTS=<dir>` saves each mid-play
// (`step20c-<name>.png`). Proofs read `__sapRuntime()`, never a clock.

type Snapshot = Record<string, number | boolean | string>;
declare global {
  interface Window {
    __sapRuntime?: () => Snapshot;
  }
}

const runtime = (page: Page): Promise<Snapshot> => page.evaluate(() => window.__sapRuntime?.() ?? {});
const playUrl = (name: string) => `${GAMES_ORIGIN}/play/?game=${encodeURIComponent(`/dev/decks/catalog/${name}.json`)}&mode=play&debug=1`;
const SHOTS = process.env.CATALOG_SHOTS;

async function stagePoint(page: Page, x: number, y: number): Promise<Point> {
  const b = await page.getByTestId('stage').boundingBox();
  if (!b) throw new Error('the stage has no box');
  const k = Math.min(b.width / 360, b.height / 640);
  return { x: Math.round(b.x + (b.width - 360 * k) / 2 + x * k), y: Math.round(b.y + (b.height - 640 * k) / 2 + y * k) };
}

async function boot(page: Page, name: string, title: string, pack: string, card: string, kind: string) {
  await page.goto(playUrl(name));
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  await expect(page).toHaveTitle(`${title} · Swipe And Play`);
  expect((await runtime(page)).pack).toBe(pack);
  await expect.poll(async () => (await runtime(page)).packArt).toBe('ready');
  expect(await runtime(page)).toMatchObject({ card, cardKind: kind });
}

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/step20c-${name}.png` });
}

const verbs = async (page: Page) => Number((await runtime(page)).verbs);

test('Driving Test (Ask → Run): the theory test on a running engine: the fuel drains while the question waits', async ({ page }) => {
  await boot(page, 'driving-test', 'Driving Test', 'hill-road', 'theory', 'ask');
  const fuel = Number((await runtime(page))['count:fuel']);
  await expect.poll(async () => Number((await runtime(page))['count:fuel']), { timeout: 5000 }).toBeLessThan(fuel);
  await shot(page, 'driving-test');
});

test('Pearl Dive (Run → Ask): a tap swims the fish up through the reef', async ({ page }) => {
  await boot(page, 'pearl-dive', 'Pearl Dive', 'reef', 'dive', 'run');
  const before = await verbs(page);
  for (let i = 0; i < 6; i += 1) await tap(page, await stagePoint(page, 180, 300));
  await expect.poll(() => verbs(page)).toBeGreaterThan(before);
  await shot(page, 'pearl-dive');
});

test('Snack Shack (Ask → Arena): the orders are picture answers', async ({ page }) => {
  await boot(page, 'snack-shack', 'Snack Shack', 'snack-kitchen', 'orders', 'ask');
  await page.waitForTimeout(800);
  await shot(page, 'snack-shack');
});

test('Candy Parade (Beat → Run): the march comes down the lane to the pack’s music', async ({ page }) => {
  await boot(page, 'candy-parade', 'Candy Parade', 'candy', 'drum', 'beat');
  expect((await runtime(page)).music).toBe(true);
  await expect.poll(async () => Number((await runtime(page)).cardTime), { timeout: 8000 }).toBeGreaterThan(3.2);
  await shot(page, 'candy-parade');
});

test('Moon Base Lights (Arena → Tell): the base is pitch black, the astronaut walks to a sideways drag', async ({ page }) => {
  await boot(page, 'moon-base', 'Moon Base Lights', 'moon-camp', 'dark-base', 'arena');
  expect((await runtime(page)).darkness).toBe('black');
  const from = await stagePoint(page, 180, 560);
  const before = await verbs(page);
  await fingerPath(page, [from, { x: from.x - 30, y: from.y }, { x: from.x - 80, y: from.y }], { steps: 6, stepMs: 30, restMs: 400 });
  await expect.poll(() => verbs(page)).toBeGreaterThan(before);
  await shot(page, 'moon-base');
});

test('The Ogre’s Gate (Tell → Arena | Ask | Run): the story’s choice is the game: “Dodge his barrels” goes into the yard', async ({ page }) => {
  await boot(page, 'ogre-gate', 'The Ogre\'s Gate', 'stone-keep', 'gate', 'tell');
  await shot(page, 'ogre-gate-story');
  // Three choices: the first pill's middle is 424 down.
  await tap(page, await stagePoint(page, 180, 424));
  await tap(page, await stagePoint(page, 180, 300));
  await expect.poll(async () => (await runtime(page)).card, { timeout: 5000 }).toBe('barrels');
  expect((await runtime(page)).cardKind).toBe('arena');
  await page.waitForTimeout(1500);
  await shot(page, 'ogre-gate');
});

test('Hatchling Hike (Run → Arena): a tap hops the baby dino as the volcano rumbles', async ({ page }) => {
  await boot(page, 'hatchling-hike', 'Hatchling Hike', 'fern-valley', 'rumble', 'run');
  const before = await verbs(page);
  await tap(page, await stagePoint(page, 180, 300));
  await expect.poll(() => verbs(page)).toBeGreaterThan(before);
  await shot(page, 'hatchling-hike');
});

test('Two Pots Trail (Aim → Run | Ask → Tell): a sideways pull throws the sun stone toward the pots', async ({ page }) => {
  await boot(page, 'two-pots', 'Two Pots Trail', 'desert', 'fork', 'aim');
  const from = await stagePoint(page, 120, 580);
  const b = await page.getByTestId('stage').boundingBox();
  const k = Math.min(b!.width / 360, b!.height / 640);
  const back = { x: Math.round(from.x - 64 * k), y: Math.round(from.y + 64 * k) };
  await fingerPath(page, [from, { x: from.x - 24, y: from.y }, back, back], { steps: 6, stepMs: 20, restMs: 120 });
  await expect.poll(async () => Number((await runtime(page)).launches)).toBe(1);
  await page.waitForTimeout(500);
  await shot(page, 'two-pots');
});
