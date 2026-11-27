import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { tapToPlay } from './helpers/card';
import { skipWelcome } from './helpers/welcome';

// The deck media step (after the v2.0 deploy): the gated catalog's first-party decks have the media a v1 game has, behind the
// same gate: the form's drawn poster on every tile and card, and a clip and still recorded from real play on the card before
// Play. Discover's shelves and grid and the feed card read them from `/catalog/v2/assets/<id>/` (R2 through the gated
// media.json in a build with a media base; the e2e's servers keep media local). `DECKCLIPS_SHOTS=<dir>` saves the screens.

const shots = process.env.DECKCLIPS_SHOTS;
const shot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/deckclips-${name}.png` });
};
const TODAY = new Date('2026-11-27T12:00:00Z');
type Line = { id: string; title: string; preview?: { poster?: string; clips?: string[]; still?: string; seconds?: number } };
const decks = (JSON.parse(readFileSync(path.resolve(__dirname, '../../apps/web/catalog-v2/index.json'), 'utf8')) as { games: Line[] }).games;
const DECK = decks.find((d) => d.id === 'puff-flyer') ?? decks[0]!;

test.use({ viewport: { width: 375, height: 812 } });

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(TODAY);
  await skipWelcome(page);
});

/** Whether an <img> has loaded a real picture. */
const loaded = (img: Locator) => img.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0);

test('every deck’s line names its poster, its clips (MP4 first) and still under the gated folder', () => {
  expect(decks.length).toBeGreaterThanOrEqual(30);
  for (const deck of decks) {
    const at = `/catalog/v2/assets/${deck.id}/`;
    expect(deck.preview, deck.id).toEqual({ poster: `${at}poster.svg`, clips: [`${at}preview.mp4`, `${at}preview.webm`], still: `${at}preview.webp`, seconds: 7 });
  }
});

test('the gate on: Discover’s shelves and grid show each deck’s drawn poster, never a blank tile', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto('/?variant=grid&catalog=v2');
  await expect(page.getByTestId('grid')).toBeVisible();
  const fresh = page.getByTestId('new-shelf');
  await expect(fresh).toBeVisible();
  const first = fresh.locator('[data-shelf-game]').first();
  const id = await first.getAttribute('data-shelf-game');
  expect(decks.map((d) => d.id)).toContain(id);
  const poster = first.locator('img.tile__poster');
  await expect(poster).toHaveAttribute('src', new RegExp(`/catalog/v2/assets/${id}/poster\\.svg$`));
  await expect.poll(() => loaded(poster)).toBe(true);
  await expect(fresh.locator('.tile__poster--none')).toHaveCount(0);
  await shot(page, 'discover-new');
  // Every deck's tile in the grid of all games: a poster, loaded (the tiles are lazy: each scrolled into view).
  for (const deck of decks) {
    const tile = page.locator(`[data-testid="grid"] li[data-game="${deck.id}"] img.tile__poster`);
    await tile.scrollIntoViewIfNeeded();
    await expect(tile, deck.id).toHaveAttribute('src', new RegExp(`/catalog/v2/assets/${deck.id}/poster\\.svg$`));
    await expect.poll(() => loaded(tile), { message: deck.id }).toBe(true);
  }
  await page.locator(`[data-testid="grid"] li[data-game="${decks[0]!.id}"]`).scrollIntoViewIfNeeded();
  await shot(page, 'discover-grid');
});

test('the gate on: a deck’s card plays its recorded clip over its poster before Play, its frame held; Play starts the deck', async ({ page }) => {
  test.setTimeout(90_000);
  await page.goto(`/?catalog=v2&g=${DECK.id}`);
  const card = page.locator('[data-testid="game-card"][data-active="true"]');
  await expect(card.getByRole('heading', { level: 2 })).toHaveText(DECK.title);
  await expect(card).toHaveAttribute('data-preview', 'clip');
  await expect(card.locator('img.card__poster')).toHaveAttribute('src', new RegExp(`/catalog/v2/assets/${DECK.id}/poster\\.svg$`));
  const video = card.locator('video[data-testid="clip"]');
  const sources = await video.locator('source').evaluateAll((els) => els.map((el) => el.getAttribute('src') ?? ''));
  expect(sources.at(-1)).toMatch(new RegExp(`/catalog/v2/assets/${DECK.id}/preview\\.webm$`));
  await expect(video).toHaveAttribute('poster', new RegExp(`/catalog/v2/assets/${DECK.id}/preview\\.webp$`));
  await expect(card).toHaveAttribute('data-clip', 'playing');
  await expect.poll(() => video.evaluate((el: HTMLVideoElement) => el.currentTime), { timeout: 10_000 }).toBeGreaterThan(0.5);
  await expect(page.locator('[data-active="true"] [data-testid="game-host"]')).toHaveAttribute('data-held', 'true');
  await shot(page, 'card-before-play');
  await tapToPlay(page, card);
  await expect(card).toHaveAttribute('data-phase', 'playing');
  await expect(card).toHaveAttribute('data-revealed', 'true', { timeout: 15_000 });
  await expect(card).toHaveAttribute('data-clip', 'paused');
});

test('the gate off: nothing of the decks’ media is asked for', async ({ page }) => {
  const asked: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/catalog/v2/')) asked.push(r.url());
  });
  await page.goto('/?variant=grid');
  await expect(page.locator('[data-testid="grid"] li[data-game]').first()).toBeVisible();
  for (const deck of decks) await expect(page.locator(`li[data-game="${deck.id}"]`)).toHaveCount(0);
  expect(asked).toEqual([]);
});
