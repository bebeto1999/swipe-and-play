import { expect, test, type Page } from '@playwright/test';
import { fingerPath, swipe, tap, type Point } from './helpers/gestures';
import { GAMES_ORIGIN } from './playwright.config';

// v2.0 step 18 (`crtmpl2`): the card kinds' decks at their dev URLs (`/dev/decks/cards/<name>.json`), a sample of them on the
// phone: real CDP fingers for the gestures (a sideways pull, a vertical swipe that is the feed's), an in-page thumb for
// timing to the music (a CDP finger lags a few ticks: as the snake arena's thumb). Proofs read `__sapRuntime()`, never a clock.

type Snapshot = Record<string, number | boolean | string>;
declare global {
  interface Window {
    __sapRuntime?: () => Snapshot;
  }
}

const runtime = (page: Page): Promise<Snapshot> => page.evaluate(() => window.__sapRuntime?.() ?? {});
const inputs = (page: Page) => page.evaluate(() => window.__sapInputs ?? []);
const playUrl = (name: string) => `${GAMES_ORIGIN}/play/?game=${encodeURIComponent(`/dev/decks/cards/${name}.json`)}&mode=play&debug=1`;

type PartBox = { target: { kind: string; id?: string }; box: { x: number; y: number; w: number; h: number } };
async function partAt(page: Page, id: string): Promise<{ point: Point; box: PartBox['box'] } | null> {
  const stage = await page.getByTestId('stage').boundingBox();
  const parts = (await page.evaluate(() => (window as unknown as { __sapParts?: () => unknown[] }).__sapParts?.() ?? [])) as PartBox[];
  const found = parts.find((p) => p.target.kind === 'part' && p.target.id === id);
  if (!stage || !found) return null;
  return { point: { x: Math.round(stage.x + found.box.x + found.box.w / 2), y: Math.round(stage.y + found.box.y + found.box.h / 2) }, box: found.box };
}

test('Moon Putt (Aim): a vertical swipe is the feed’s; a sideways pull leaves the rover where it lies, the release putts it, and the next shot waits where it stopped', async ({ page }) => {
  await page.goto(playUrl('moon-putt'));
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  await expect(page).toHaveTitle('Moon Putt · Swipe And Play');
  expect((await runtime(page)).pack).toBe('moon-camp');
  await expect.poll(async () => (await runtime(page)).packArt).toBe('ready');
  expect(await runtime(page)).toMatchObject({ card: 'hole-1', shots: 4, inFlight: false, launches: 0 });
  const rover = await partAt(page, 'rover');
  expect(rover).not.toBeNull();
  await swipe(page, 'up', { from: rover!.point, distance: 140, durationMs: 300 });
  expect(await inputs(page)).toEqual([]);
  const tee = await runtime(page);
  // A pull: sideways first (the claim), then back and down; held still before the lift: the rover never moves while pulled.
  const scale = rover!.box.w / 40;
  const from = rover!.point;
  const back = { x: Math.round(from.x - 70 * scale), y: Math.round(from.y + 70 * scale) };
  await fingerPath(page, [from, { x: from.x - 24, y: from.y }, back, back], { steps: 6, stepMs: 20, restMs: 120 });
  await expect.poll(async () => Number((await runtime(page)).launches)).toBe(1);
  // It flies, lands, rolls to rest; the next shot waits there (or it found the flag and hole 2 began).
  await expect.poll(async () => {
    const s = await runtime(page);
    return (s.card === 'hole-1' && Number(s.shots) === 3 && s.inFlight === false) || s.card === 'hole-2';
  }, { timeout: 15_000 }).toBe(true);
  const after = await runtime(page);
  if (after.card === 'hole-1') expect(Math.abs(Number(after.heroX) - Number(tee.heroX))).toBeGreaterThan(40);
});

test('Keep the Fire (Beat): the notes come down the two lanes to the pack’s music; taps on the beat score; let go, the misses put the flames out and the card is lost', async ({ page }) => {
  await page.goto(playUrl('keep-the-fire'));
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  await expect(page).toHaveTitle('Keep the Fire · Swipe And Play');
  expect((await runtime(page)).pack).toBe('ember');
  await expect.poll(async () => (await runtime(page)).packArt).toBe('ready');
  expect((await runtime(page)).music).toBe(true);
  await expect.poll(async () => String((await runtime(page)).litThings).split(',').sort().join(',')).toBe('flame-a,flame-b,flame-c');
  // A thumb in the page taps each of the first four notes in its lane as it reaches the line (the deck's beat, read from the deck).
  await page.evaluate(async () => {
    const deck = (await (await fetch('/dev/decks/cards/keep-the-fire.json')).json()) as { beats: Array<{ taps: Array<{ t: number; lane?: number }> }> };
    const stage = document.querySelector('#stage') as HTMLElement;
    const box = stage.getBoundingClientRect();
    const notes = deck.beats[0]!.taps.slice(0, 4).map((n) => ({ at: n.t / 1000 + 2, lane: n.lane ?? 0, done: false }));
    await new Promise<void>((resolve) => {
      const tick = () => {
        const now = Number(window.__sapRuntime?.().cardTime ?? 0);
        for (const n of notes) {
          if (n.done || now < n.at - 0.03) continue;
          n.done = true;
          const at = { clientX: box.left + box.width * (n.lane === 0 ? 0.25 : 0.75), clientY: box.top + box.height * 0.8, pointerId: 7, isPrimary: true, pointerType: 'touch' };
          stage.dispatchEvent(new PointerEvent('pointerdown', at));
          stage.dispatchEvent(new PointerEvent('pointerup', at));
        }
        if (notes.every((n) => n.done)) resolve();
        else requestAnimationFrame(tick);
      };
      tick();
    });
  });
  await expect.poll(async () => Number((await runtime(page))['count:score'])).toBeGreaterThanOrEqual(3);
  // Hands off: two misses put the left flame out, the card is lost at six.
  await expect.poll(async () => String((await runtime(page)).litThings), { timeout: 15_000 }).not.toContain('flame-a');
  await expect(page.locator('body')).toHaveAttribute('data-state', 'over', { timeout: 30_000 });
});

// Stage units (the world's 360 by 640, letterboxed in the stage) to the page's pixels.
async function stagePoint(page: Page, x: number, y: number): Promise<Point> {
  const b = await page.getByTestId('stage').boundingBox();
  if (!b) throw new Error('the stage has no box');
  const k = Math.min(b.width / 360, b.height / 640);
  return { x: Math.round(b.x + (b.width - 360 * k) / 2 + x * k), y: Math.round(b.y + (b.height - 640 * k) / 2 + y * k) };
}

test('Sun Riddles (Ask): a tap on the right picture answer scores and moves the sun; a wrong one costs a life', async ({ page }) => {
  await page.goto(playUrl('sun-riddles'));
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  await expect(page).toHaveTitle('Sun Riddles · Swipe And Play');
  await expect.poll(async () => (await runtime(page)).packArt).toBe('ready');
  // The first riddle's answers are pills from 300 down, 60 apart: "The sun" is the first.
  await tap(page, await stagePoint(page, 180, 324));
  await expect.poll(async () => Number((await runtime(page))['count:right'])).toBe(1);
  expect((await runtime(page)).sky).toBe('day');
  // The second riddle (after the reveal): "A pot" is wrong (a cactus is right).
  await expect.poll(async () => Number((await runtime(page)).question), { timeout: 5000 }).toBe(1);
  await tap(page, await stagePoint(page, 180, 324));
  await expect.poll(async () => Number((await runtime(page))['count:lives'])).toBe(2);
});

test('The Lost Kite (Tell): the story’s choice leads into play: “Fly after it”, a tap, and the chase (a Run card) begins', async ({ page }) => {
  await page.goto(playUrl('lost-kite'));
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  await expect(page).toHaveTitle('The Lost Kite · Swipe And Play');
  await expect.poll(async () => (await runtime(page)).packArt).toBe('ready');
  expect(await runtime(page)).toMatchObject({ card: 'gust', cardKind: 'tell' });
  // Three choices: the first pill's middle is 424 down.
  await tap(page, await stagePoint(page, 180, 424));
  await tap(page, await stagePoint(page, 180, 300));
  await expect.poll(async () => (await runtime(page)).card, { timeout: 5000 }).toBe('chase');
  expect((await runtime(page)).cardKind).toBe('run');
  // A tap flaps the bluebird.
  const before = Number((await runtime(page)).verbs);
  await tap(page, await stagePoint(page, 180, 300));
  await expect.poll(async () => Number((await runtime(page)).verbs)).toBeGreaterThan(before);
});

test('Pollen Bug (Dress): the look tapped on the dressing card (its picture on its pill) is the bug that plays the catch, at its size', async ({ page }) => {
  await page.goto(playUrl('pollen-bug'));
  await expect(page.locator('body')).toHaveAttribute('data-state', 'playing');
  await expect(page).toHaveTitle('Pollen Bug · Swipe And Play');
  await expect.poll(async () => (await runtime(page)).packArt).toBe('ready');
  expect(await runtime(page)).toMatchObject({ card: 'pick', cardKind: 'dress' });
  // The third look, "Big Beetle": the pills stand from 380 down, 54 apart.
  await tap(page, await stagePoint(page, 180, 380 + 2 * 54 + 22));
  await expect.poll(async () => (await runtime(page)).card, { timeout: 5000 }).toBe('catch');
  const bug = await partAt(page, 'bug');
  const stage = await page.getByTestId('stage').boundingBox();
  const k = Math.min(stage!.width / 360, stage!.height / 640);
  // A big look is 96 stage units across (the ladybug is 40).
  expect(Math.round(bug!.box.w / k)).toBe(96);
});
