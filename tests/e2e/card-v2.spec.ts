import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { tap } from './helpers/gestures';
import { TUTORIAL_KEY, tapToPlay } from './helpers/card';
import { skipWelcome } from './helpers/welcome';

// v2.0 step 24 (`0o76bzy`), the feed card v2 on a 375px phone: the game's sticker at the TOP (the title, the length, a
// remix's credit, the mood on its edge), the record's lime tag under it, the creator as a paper pill at the foot left, and
// the icon-only rail at the foot right in TikTok's order (Like, Comment, Save, Challenge a friend), with More (⋯) holding
// Remix and Report (two taps to the report sheet). Behind the catalog gate (`?catalog=v2`) for the creator decks and the
// remix; the record reads are the dev stand-in `window.__sapRecords`. Nothing of the chrome is cut at the screen's edges.
// With `STEP24_SHOTS=<dir>` the screens are saved.

const READY_MS = 20_000;
const OVER_MS = 20_000;
const shots = process.env.STEP24_SHOTS;
const shot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
};
const CATALOG_V2 = path.resolve(__dirname, '../../apps/web/catalog-v2');
const glow = JSON.parse(readFileSync(path.join(CATALOG_V2, 'glow-road.json'), 'utf8')) as Record<string, unknown>;

/** A published Studio game as `creator_games` hands it out (its definition, the server's name and handle). */
function deckRow(id: string, title: string, handle: string, extra: Record<string, unknown>) {
  const definition = { ...glow, id, title, creator: handle, ...extra };
  return { id, template: 'deck-run', category: 'runner', title, creator: handle, creator_handle: handle, avatar: 'leaf-lime', moods: ['chill'], length: 'short', definition };
}
const MIRA = deckRow('s-mira000001', 'Moth Party', 'mira_m', { remix: { of: 's-kofi000001', chain: [{ id: 'glow-road', creator: 'Swipe And Play', title: 'Glow Road' }, { id: 's-kofi000001', creator: 'kofi', title: 'Moth Road' }] } });
const NORA = deckRow('s-nora000001', 'Nora’s Night Walk', 'nora_n', {});

type Row = { game: string; score: number | null; holder: { handle: string | null; house: boolean } | null; mine: boolean };

async function setUp(page: Page, options: { records?: Row[]; tips?: boolean } = {}) {
  await skipWelcome(page);
  if (options.tips) {
    // A new player: the first-games tips are not done (runs after skipWelcome's seed, so it wins).
    await page.addInitScript((key) => {
      try {
        window.localStorage.removeItem(key);
      } catch {
        // A frame without storage.
      }
    }, TUTORIAL_KEY);
  }
  await page.addInitScript(
    ({ rows, records }) => {
      const w = window as unknown as Record<string, unknown>;
      w.__sapRecords = { records: async (ids: string[]) => new Map((records as Row[]).filter((r) => ids.includes(r.game)).map((r) => [r.game, r])) };
      w.__sapSocial = {
        creatorPage: async () => null,
        counts: async () => new Map(),
        scoreRank: async () => null,
        creatorGames: async () => rows,
        checkHandle: async () => null,
        setIdentity: async (handle: string, avatar: string) => ({ ok: true, handle, avatar }),
        myIdentity: async () => null,
      };
    },
    { rows: [MIRA, NORA], records: options.records ?? [] },
  );
}

const activeCard = (page: Page) => page.locator('[data-active="true"] [data-testid="game-card"]');
const box = async (locator: Locator) => {
  const b = await locator.boundingBox();
  if (!b) throw new Error('no box');
  return b;
};
const centreOf = async (locator: Locator) => {
  const b = await box(locator);
  return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
};
const tapOn = async (page: Page, locator: Locator) => tap(page, await centreOf(locator));
const openCard = async (page: Page, id: string) => {
  await page.goto(`/?catalog=v2&g=${id}&variant=swipe`);
  await expect(page.locator('li[data-active="true"]')).toHaveAttribute('data-game', id, { timeout: READY_MS });
  const card = activeCard(page);
  await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_MS });
  return card;
};
const overlap = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) => a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** Every visible piece of the chrome lies wholly on screen (nothing cut at an edge) and the page has no sideways scroll. */
async function nothingClipped(page: Page, card: Locator) {
  const view = page.viewportSize();
  if (!view) throw new Error('no viewport');
  const pieces = card.locator('.card__panel, .card__mood, .card__shoulder > *, .card__creator, .card__rail .rail__btn, .rail__menu, .card__tip, .card__result');
  for (let i = 0; i < (await pieces.count()); i += 1) {
    const b = await pieces.nth(i).boundingBox();
    if (!b) continue;
    const what = await pieces.nth(i).evaluate((el) => el.className);
    expect(b.x, `${what} is cut at the left`).toBeGreaterThanOrEqual(0);
    expect(b.y, `${what} is cut at the top`).toBeGreaterThanOrEqual(0);
    expect(b.x + b.width, `${what} is cut at the right`).toBeLessThanOrEqual(view.width);
    expect(b.y + b.height, `${what} is cut at the foot`).toBeLessThanOrEqual(view.height);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

/** The layout of card v2: the sticker at the top, the creator pill at the foot left, the rail at the foot right, apart. */
async function cardV2(page: Page, card: Locator) {
  const view = await box(card);
  const sticker = await box(card.getByTestId('card-sticker'));
  const creator = await box(card.getByTestId('card-creator'));
  const rail = await box(card.locator('.card__rail'));
  expect(sticker.y - view.y, 'the game’s sticker sits at the top').toBeLessThan(view.height * 0.2);
  expect(creator.y - view.y, 'the creator pill sits at the foot').toBeGreaterThan(view.height * 0.7);
  expect(creator.x - view.x, 'at the left').toBeLessThan(view.width / 4);
  expect(rail.x + rail.width - view.x, 'the rail at the right').toBeGreaterThan(view.width * 0.8);
  expect(rail.y + rail.height - view.y, 'at the foot').toBeGreaterThan(view.height * 0.7);
  await apart(card);
  await nothingClipped(page, card);
}

/** A box a little inside its own (a tilted sticker's box is a few pixels larger than the sticker). */
const inset = (b: { x: number; y: number; width: number; height: number }, by = 4) => ({ x: b.x + by, y: b.y + by, width: b.width - 2 * by, height: b.height - 2 * by });

/** No two of the chrome's stickers lie on each other: the game's sticker, its tags, the creator pill, the rail, the result. */
async function apart(card: Locator) {
  const named = ['card-sticker', 'card-creator', 'record-tag', 'challenge-target', 'over', 'paused', 'tip'];
  const boxes: Array<{ name: string; b: { x: number; y: number; width: number; height: number } }> = [];
  for (const name of named) {
    const el = card.getByTestId(name);
    if ((await el.count()) === 0) continue;
    const b = await el.boundingBox();
    if (b && b.width > 1) boxes.push({ name, b });
  }
  const rail = await card.locator('.card__rail').boundingBox();
  if (rail) boxes.push({ name: 'rail', b: rail });
  for (let i = 0; i < boxes.length; i += 1) {
    for (let j = i + 1; j < boxes.length; j += 1) {
      expect(overlap(inset(boxes[i]!.b), inset(boxes[j]!.b)), `${boxes[i]!.name} lies on ${boxes[j]!.name}`).toBe(false);
    }
  }
}

test.use({ viewport: { width: 375, height: 812 } });

test('a creator’s game: the game’s sticker on top, the creator pill at the foot left, the icon-only rail in TikTok’s order', async ({ page }) => {
  test.setTimeout(90_000);
  await setUp(page);
  const card = await openCard(page, 's-nora000001');
  const sticker = card.getByTestId('card-sticker');
  await expect(sticker.getByRole('heading', { level: 2 })).toHaveText('Nora’s Night Walk');
  await expect(sticker.getByTestId('card-length')).toHaveText('Short game');
  await expect(sticker.getByTestId('card-mood')).toHaveAttribute('data-tag', 'chill');
  await expect(sticker.getByTestId('creator-line'), 'the sticker holds only the game').toHaveCount(0);
  const creator = card.getByTestId('card-creator');
  await expect(creator.getByTestId('creator-line')).toHaveAttribute('data-creator', 'nora_n');
  await expect(creator.getByTestId('creator-link')).toContainText('@nora_n');
  await expect(creator.getByTestId('follow')).toHaveText(/Follow/);
  const rail = card.locator('.card__rail');
  await expect(rail.locator('[data-action]')).toHaveCount(4);
  expect(await rail.locator('[data-action]').evaluateAll((els) => els.map((el) => el.getAttribute('data-action')))).toEqual(['like', 'save', 'challenge', 'more']);
  expect(await rail.locator('.rail__btn').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')))).toEqual(['Like', 'Save', 'Challenge a friend', 'More']);
  await expect(rail, 'icon-only: no words on the rail').toHaveText('');
  await cardV2(page, card);
  await shot(page, 'step24-creator-game');
});

test('a first-party catalog deck: Swipe And Play in the creator pill', async ({ page }) => {
  test.setTimeout(90_000);
  await setUp(page);
  const card = await openCard(page, 'glow-road');
  await expect(card.getByTestId('card-creator')).toContainText('Swipe And Play');
  await cardV2(page, card);
  await shot(page, 'step24-catalog-deck');
});

test('a remix: its credit line in the game’s sticker, under the title', async ({ page }) => {
  test.setTimeout(90_000);
  await setUp(page);
  const card = await openCard(page, 's-mira000001');
  const sticker = card.getByTestId('card-sticker');
  const credit = sticker.getByTestId('card-remix');
  await expect(credit).toContainText('Remix of Moth Road by kofi');
  await expect(credit).toContainText('and 1 before');
  const title = await box(sticker.getByRole('heading', { level: 2 }));
  expect((await box(credit)).y, 'under the title').toBeGreaterThanOrEqual(title.y + title.height - 2);
  await expect(card.getByTestId('card-creator')).toContainText('@mira_m');
  await cardV2(page, card);
  await shot(page, 'step24-remix');
});

test('a game with a record: the lime tag under the sticker, clear of it and the rail; tapping it offers the holder and Beat', async ({ page }) => {
  test.setTimeout(90_000);
  await setUp(page, { records: [{ game: 'candy-limbo', score: 1300, holder: { handle: 'sam', house: false }, mine: false }] });
  const card = await openCard(page, 'candy-limbo');
  const tag = card.getByTestId('record-tag-button');
  await expect(tag).toHaveText('Best · @sam · 1,300');
  const sticker = await box(card.getByTestId('card-sticker'));
  const tagBox = await box(tag);
  expect(tagBox.y, 'under the sticker').toBeGreaterThan(sticker.y + sticker.height - 8);
  expect(overlap(tagBox, await box(card.locator('.card__rail')))).toBe(false);
  expect(overlap(tagBox, await box(card.getByTestId('card-creator')))).toBe(false);
  await cardV2(page, card);
  await shot(page, 'step24-record-tag');
  await tapOn(page, tag);
  await expect(card.getByTestId('record-tag-arm')).toHaveText('Beat 1,300');
  await nothingClipped(page, card);
  await shot(page, 'step24-record-tag-open');
});

test('a game under 20 plays: no record tag, no counts; the card as it is', async ({ page }) => {
  test.setTimeout(90_000);
  await setUp(page);
  const card = await openCard(page, 'candy-limbo');
  await page.waitForTimeout(500);
  await expect(card.getByTestId('record-tag')).toHaveCount(0);
  await expect(card.locator('.card__rail [data-count]')).toHaveCount(0);
  await cardV2(page, card);
  await shot(page, 'step24-under-20-plays');
});

test('Challenge a friend: no score yet, the game’s link; after a run, a challenge to beat it, from the rail', async ({ page, context }) => {
  test.setTimeout(120_000);
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await setUp(page);
  const card = await openCard(page, 'candy-limbo');
  const challenge = card.getByTestId('rail-challenge');
  await tapOn(page, challenge);
  await expect(card.getByTestId('share-note')).toHaveText('Link copied');
  const first = await page.evaluate(() => navigator.clipboard.readText());
  expect(new URL(first).searchParams.get('s'), 'no score yet: the game shared').toBe('share');
  await tapToPlay(page, card);
  await expect(card.getByTestId('over')).toBeVisible({ timeout: OVER_MS });
  await page.waitForTimeout(2800); // the first note gone
  await tapOn(page, card.getByTestId('rail-challenge'));
  await expect(card.getByTestId('share-note')).toHaveText('Link copied');
  const second = await page.evaluate(() => navigator.clipboard.readText());
  const url = new URL(second);
  expect(url.searchParams.get('s'), 'a challenge').toBe('challenge');
  expect(url.searchParams.get('c')).toBeTruthy();
  await apart(card);
  await nothingClipped(page, card);
  await shot(page, 'step24-challenge');
});

test('More holds Remix and Report: Report is two taps from the card; a tap outside closes More and plays nothing', async ({ page }) => {
  test.setTimeout(90_000);
  await setUp(page);
  const card = await openCard(page, 'glow-road');
  const more = card.getByTestId('rail-more');
  await expect(more).toHaveAttribute('aria-expanded', 'false');
  await tapOn(page, more);
  await expect(more).toHaveAttribute('aria-expanded', 'true');
  const menu = card.getByTestId('rail-menu');
  await expect(menu.getByTestId('rail-remix')).toHaveText('Remix');
  await expect(menu.getByTestId('rail-report')).toHaveText('Report');
  await nothingClipped(page, card);
  await shot(page, 'step24-more');

  // A tap on the game outside More closes it, and does not play.
  await tap(page, { x: 120, y: 420 });
  await expect(menu).toHaveCount(0);
  await page.waitForTimeout(600);
  await expect(card).toHaveAttribute('data-phase', 'preview');

  // Two taps: More, then Report: the report sheet.
  await tapOn(page, more);
  await tapOn(page, card.getByTestId('rail-report'));
  await expect(page.getByRole('dialog', { name: /Report this game/ })).toBeVisible();
  await shot(page, 'step24-report-sheet');
});

test('the first-games tip sits in the free space between the game’s sticker and the foot', async ({ page }) => {
  test.setTimeout(90_000);
  await setUp(page, { tips: true, records: [{ game: 'candy-limbo', score: 1300, holder: { handle: 'sam', house: false }, mine: false }] });
  const card = await openCard(page, 'candy-limbo');
  const tip = card.getByTestId('tip');
  await expect(tip).toHaveAttribute('data-tip', 'play');
  await expect(card.getByTestId('record-tag-button')).toBeVisible();
  const tipBox = await box(tip);
  for (const other of [card.getByTestId('card-sticker'), card.getByTestId('record-tag-button'), card.getByTestId('card-creator'), card.locator('.card__rail')]) {
    expect(overlap(tipBox, await box(other)), 'the tip clear of the stickers').toBe(false);
  }
  await nothingClipped(page, card);
  await shot(page, 'step24-tip');
});

test('nothing of the app is cut at the screen’s right edge beside the rail (the pink round there is the game’s own magnet)', async ({ page }) => {
  test.setTimeout(90_000);
  // Step 23's shot showed a small pink round cut at the right edge beside the rail on Candy Limbo: it is the runner's magnet
  // power-up (a pink disc with a white magnet) drawn inside the game's canvas, flying in from the right. Here: every element of
  // the app's own page lies on screen, and the round's spot is the game frame's.
  await setUp(page, { records: [{ game: 'candy-limbo', score: 1300, holder: { handle: 'sam', house: false }, mine: false }] });
  const card = await openCard(page, 'candy-limbo');
  await expect(card.getByTestId('record-tag-button')).toBeVisible();
  const cut = await page.evaluate(() => {
    const width = window.innerWidth;
    const out: string[] = [];
    for (const el of document.querySelectorAll('[data-active="true"] .card__chrome *, .tabbar *')) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden' && (r.right > width + 0.5 || r.left < -0.5)) out.push(`${el.tagName}.${el.className}`);
    }
    return out;
  });
  expect(cut, 'app elements cut at an edge').toEqual([]);
  const rail = await box(card.locator('.card__rail'));
  const spot = { x: 372, y: Math.round(rail.y + rail.height / 2) };
  const there = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest('.card__rail, iframe, [data-testid="card-tap"], .card__chrome')?.className ?? document.elementFromPoint(x, y)?.tagName, spot);
  expect(String(there), 'beside the rail at the edge: the game itself (its tap layer over its frame)').toMatch(/card__tap|IFRAME/i);
  await nothingClipped(page, card);
  await shot(page, 'step24-fix2-edge-a');
  await page.waitForTimeout(700);
  await shot(page, 'step24-fix2-edge-b');
});

test('a game opened from Discover: the same card, its sticker under the Back round', async ({ page }) => {
  test.setTimeout(90_000);
  await setUp(page);
  await page.goto('/?variant=grid');
  await page.getByTestId('tile').first().click();
  const card = page.getByTestId('grid-player').getByTestId('game-card');
  await expect(card).toHaveAttribute('data-phase', 'preview', { timeout: READY_MS });
  const back = page.getByTestId('player-corner').locator('a, button').first();
  const backBox = await box(back);
  const sticker = await box(card.getByTestId('card-sticker'));
  expect(sticker.y, 'the sticker starts under the Back round').toBeGreaterThan(backBox.y + backBox.height - 4);
  await apart(card);
  await nothingClipped(page, card);
  await shot(page, 'step24-opened-game');
});

test.describe('on a desktop browser', () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });
  test('the card in its phone column, the same layout', async ({ page }) => {
    test.setTimeout(90_000);
    await setUp(page, { records: [{ game: 'candy-limbo', score: 1300, holder: { handle: 'sam', house: false }, mine: false }] });
    const card = await openCard(page, 'candy-limbo');
    await expect(card.getByTestId('record-tag-button')).toBeVisible();
    await cardV2(page, card);
    await shot(page, 'step24-desktop');
  });
});
