import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { explorePositions } from '../../packages/shared/src/catalog-v2';
import { feedSeed } from './helpers/order';
import { skipWelcome } from './helpers/welcome';
import { GAMES_ORIGIN } from './playwright.config';

// v2.0 step 20 (`e2catlg`): the rebuilt catalog, BEHIND THE GATE. Without it (every production page, and a dev page without
// the query) the feed deals the published catalog of v1.2 exactly; with `?catalog=v2` on the dev server it deals every v1
// game under its own id plus the first-party decks, a deck in the first exploration slot after the opening, a deck playing
// on the v2 runtime in the card's frame and a v1 game played converted (the game origin's `?v2=1`).

type Entry = { id: string };
const read = <T>(file: string): T => JSON.parse(readFileSync(path.resolve(__dirname, '../../', file), 'utf8')) as T;
const published = read<{ games: Entry[] }>('apps/web/public/catalog/index.json').games.map((g) => g.id);
const decks = read<{ games: Entry[] }>('apps/web/catalog-v2/index.json').games.map((g) => g.id);
const SEED = 20_2611;

const dealt = (page: Page) => page.locator('li[data-game]').evaluateAll((items) => items.map((li) => li.getAttribute('data-game') ?? ''));
const activeFrame = (page: Page) => page.locator('li[data-active="true"] iframe');

async function open(page: Page, url: string, count: number) {
  await skipWelcome(page);
  await feedSeed(page, SEED);
  await page.goto(url);
  await expect(page.getByTestId('feed')).toBeVisible();
  await expect(page.locator('li[data-game]')).toHaveCount(count);
}

test('the gate off: the feed deals the published catalog alone, no deck and no conversion', async ({ page }) => {
  await open(page, '/', published.length);
  const order = await dealt(page);
  expect(new Set(order)).toEqual(new Set(published));
  for (const id of decks) expect(order).not.toContain(id);
  await expect(activeFrame(page)).toHaveAttribute('src', /\/play\/\?game=/);
  expect(await activeFrame(page).getAttribute('src')).not.toContain('v2=1');
  // The gated files are only ever read on a gated page.
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.reload();
  await expect(page.locator('li[data-game]')).toHaveCount(published.length);
  expect(requests.some((u) => u.includes('/catalog/v2/'))).toBe(false);
});

test('the gate on (?catalog=v2): every v1 game under its id and every deck, a deck in the first exploration slot', async ({ page }) => {
  await open(page, '/?catalog=v2', published.length + decks.length);
  const order = await dealt(page);
  expect(new Set(order)).toEqual(new Set([...published, ...decks]));
  const first = explorePositions(SEED, order.length)[0] as number;
  expect(decks, `card ${first}: ${order.join(', ')}`).toContain(order[first]);
  expect(order.slice(0, first).filter((id) => decks.includes(id))).toEqual([]);
});

test('the gate on: a deck plays on the v2 runtime in its card, and a v1 game plays converted under its own id', async ({ page }) => {
  await open(page, '/?catalog=v2&g=dumpling-drums', published.length + decks.length);
  await expect(page.locator('li[data-active="true"]')).toHaveAttribute('data-game', 'dumpling-drums');
  await expect(activeFrame(page)).toHaveAttribute('src', /catalog%2Fv2%2Fdumpling-drums\.json/);
  const deckFrame = page.frameLocator('li[data-active="true"] iframe');
  await expect(deckFrame.locator('body')).toHaveAttribute('data-runtime', 'v2', { timeout: 20_000 });

  await page.goto('/?catalog=v2&g=dune-dash');
  await expect(page.locator('li[data-active="true"]')).toHaveAttribute('data-game', 'dune-dash');
  await expect(activeFrame(page)).toHaveAttribute('src', new RegExp(`^${GAMES_ORIGIN}/play/\\?game=.*catalog%2Fdune-dash\\.json.*v2=1`));
  const v1Frame = page.frameLocator('li[data-active="true"] iframe');
  await expect(v1Frame.locator('body')).toHaveAttribute('data-runtime', 'v2', { timeout: 20_000 });
  await expect(v1Frame.locator('body')).toHaveAttribute('data-converted', '1');
});
