import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { swipe, tap } from './helpers/gestures';
import { skipWelcome } from './helpers/welcome';

// v2.0 step 26 (`jcj28me`, the Engine UI/UX canvas's A3): Discover as shelves. Above the grid, horizontal shelves of the same
// poster tiles: New this week (a deck's `entered`, a published game's day), By mood with a Change link, Made in Studio (a lime
// Studio tag on the tile), Remixes of games you liked (a remix whose chain holds a game liked on this device), then step 20b's
// Classic (behind the catalog gate). A shelf swipes sideways and snaps to a tile, shows no scrollbar on a phone, and the next
// tile peeks in at the screen's edge; an empty shelf is not drawn; with the gate OFF only the shelves with games show. The same
// tiles open the same player over the grid. No pink on the screen. Today is fixed (the decks entered on 2026-11-27).
// `STEP26_SHOTS=<dir>` saves the screens (`step26-*`).

const shots = process.env.STEP26_SHOTS;
const shot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
};
const TODAY = new Date('2026-11-27T12:00:00Z');
const GUEST = 'e2e-guest-shelves';
const glow = JSON.parse(readFileSync(path.resolve(__dirname, '../../apps/web/catalog-v2/glow-road.json'), 'utf8')) as Record<string, unknown>;
const gated = JSON.parse(readFileSync(path.resolve(__dirname, '../../apps/web/catalog-v2/index.json'), 'utf8')) as { classic: string[] };

/** Two published Studio games (`creator_games`' shape): a remix of Glow Road and one of the maker's own. */
const studioRow = (id: string, title: string, creator: string, at: string, remix: boolean) => ({
  id,
  template: 'deck-run',
  category: 'runner',
  title,
  creator,
  creator_handle: creator,
  avatar: 'leaf-lime',
  moods: ['chill'],
  length: 'short',
  published_at: at,
  definition: {
    ...glow,
    id,
    title,
    creator,
    ...(remix ? { remix: { of: 'glow-road', chain: [{ id: 'glow-road', creator: 'Swipe And Play', title: 'Glow Road' }] } } : {}),
  },
});
const ROWS = [studioRow('s-nora000001', 'Moth Road', 'nora_n', '2026-11-26T09:00:00Z', true), studioRow('s-kofi000001', 'Lantern Hop', 'kofi', '2026-11-25T09:00:00Z', false)];

async function setUp(page: Page, options: { likes?: string[]; rows?: unknown[] } = {}) {
  await page.clock.setFixedTime(TODAY);
  await skipWelcome(page);
  await page.addInitScript(
    ({ guest, likes, rows }) => {
      if (location.port !== '5173') return;
      const at = Date.parse('2026-11-27T10:00:00.000Z');
      localStorage.setItem('sap:guest', JSON.stringify({ id: guest, createdAt: '2026-11-27T10:00:00.000Z' }));
      if (likes.length) localStorage.setItem(`sap:reactions:${guest}`, JSON.stringify({ v: 1, like: Object.fromEntries(likes.map((id) => [id, at])), save: {} }));
      (window as unknown as Record<string, unknown>).__sapSocial = {
        creatorPage: async () => null,
        counts: async () => new Map(),
        scoreRank: async () => null,
        creatorGames: async () => rows,
        checkHandle: async () => null,
        setIdentity: async (handle: string, avatar: string) => ({ ok: true, handle, avatar }),
        myIdentity: async () => null,
      };
    },
    { guest: GUEST, likes: options.likes ?? [], rows: options.rows ?? [] },
  );
}

const shelves = (page: Page) => page.locator('[data-shelf]').evaluateAll((all) => all.map((s) => s.getAttribute('data-shelf')));
const shelf = (page: Page, id: string) => page.locator(`[data-shelf="${id}"]`);
const list = (s: Locator) => s.locator('.shelf__list');
const ids = (s: Locator) => s.locator('[data-shelf-game]').evaluateAll((all) => all.map((li) => li.getAttribute('data-shelf-game')));
async function openDiscover(page: Page, query = '&catalog=v2') {
  await page.goto(`/?variant=grid${query}`);
  await expect(page.getByTestId('grid')).toBeVisible();
  await expect(page.locator('[data-testid="grid"] li[data-game]').first()).toBeVisible();
}
/** Scrolls the shelf to the top of Discover's scroller, for its screen. */
const toTop = (s: Locator) => s.evaluate((el) => el.scrollIntoView({ block: 'start' }));

/** No pink anywhere on Discover's own screen (the tab bar's + Create is the app's chrome, not Discover's). */
async function noPink(page: Page) {
  const pink = await page.getByTestId('grid').evaluate((root) => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--color-accent)';
    root.appendChild(probe);
    const accent = getComputedStyle(probe).color;
    probe.style.color = 'var(--color-accent-deep)';
    const deep = getComputedStyle(probe).color;
    probe.remove();
    const found: string[] = [];
    for (const el of root.querySelectorAll('*')) {
      const s = getComputedStyle(el);
      for (const c of [s.color, s.backgroundColor, s.borderTopColor, s.outlineColor]) if ((c === accent || c === deep) && (el as HTMLElement).offsetParent !== null) found.push(`${el.tagName}.${el.className}`);
    }
    return found;
  });
  expect(pink, 'nothing pink on Discover').toEqual([]);
}

test.use({ viewport: { width: 375, height: 812 } });

test('the gate on: New this week, By mood, Made in Studio, Remixes of games you liked, then Classic; the Studio tag; no pink', async ({ page }) => {
  test.setTimeout(120_000);
  await setUp(page, { likes: ['glow-road'], rows: ROWS });
  await openDiscover(page);
  await expect.poll(() => shelves(page)).toEqual(['new', 'mood', 'studio', 'remixes', 'classic']);
  // New this week: the creator games of this week first (newest first), then the decks that entered today.
  const fresh = shelf(page, 'new');
  await expect(fresh.locator('.shelf__title')).toHaveText('New this week');
  expect((await ids(fresh)).slice(0, 2)).toEqual(['puff-flyer', 'neon-rhythm-run']);
  await expect(fresh.locator('[data-shelf-game]')).toHaveCount(12);
  await toTop(fresh);
  await shot(page, 'step26-new');
  // By mood: a mood's games under "By mood: <mood>" and a Change link.
  const mood = shelf(page, 'mood');
  await expect(mood.locator('.shelf__title')).toHaveText(/^By mood: /);
  await expect(mood.getByRole('button', { name: /Change/ })).toBeVisible();
  await toTop(mood);
  await shot(page, 'step26-mood');
  // Made in Studio: the published Studio games, newest first, each with the lime Studio tag.
  const studio = shelf(page, 'studio');
  expect(await ids(studio)).toEqual(['s-nora000001', 's-kofi000001']);
  const tag = studio.locator('.tile__tag').first();
  await expect(tag).toHaveText('Studio');
  const [tagBg, lime] = await tag.evaluate((el) => {
    const probe = document.createElement('span');
    probe.style.backgroundColor = 'var(--color-accent-2)';
    document.body.appendChild(probe);
    const l = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return [getComputedStyle(el).backgroundColor, l];
  });
  expect(tagBg).toBe(lime);
  await toTop(studio);
  await shot(page, 'step26-studio');
  // Remixes of games you liked: Glow Road is liked here, Moth Road remixes it.
  const remixes = shelf(page, 'remixes');
  expect(await ids(remixes)).toEqual(['s-nora000001']);
  await toTop(remixes);
  await shot(page, 'step26-remixes');
  // Classic: step 20b's shelf folded in as the last shelf, its games in the catalog's hand order.
  const classic = shelf(page, 'classic');
  expect(await ids(classic)).toEqual(gated.classic);
  await toTop(classic);
  await shot(page, 'step26-classic');
  await noPink(page);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'the page never scrolls sideways').toBe(true);
});

test('a shelf swipes sideways and snaps to a tile; no scrollbar on a phone; the next tile peeks in at the edge', async ({ page }) => {
  test.setTimeout(120_000);
  await setUp(page, { rows: ROWS });
  await openDiscover(page);
  const fresh = shelf(page, 'new');
  const row = list(fresh);
  await expect(row).toBeVisible();
  const style = await row.evaluate((el) => {
    const s = getComputedStyle(el);
    return { snap: s.scrollSnapType, bar: s.scrollbarWidth, overflow: s.overflowX, scrollbarSpace: (el as HTMLElement).offsetHeight - el.clientHeight };
  });
  expect(style.snap).toContain('x');
  expect(style.snap).toContain('mandatory');
  expect(style.bar).toBe('none');
  expect(style.scrollbarSpace, 'no scrollbar takes room').toBe(0);
  // The edge peek: a tile cut by the screen's right edge says there is more.
  const view = page.viewportSize();
  if (!view) throw new Error('no viewport');
  const boxes = await fresh.locator('[data-shelf-game]').evaluateAll((all) => all.map((li) => li.getBoundingClientRect().toJSON() as { x: number; width: number }));
  const peeking = boxes.find((b) => b.x < view.width && b.x + b.width > view.width);
  expect(peeking, 'a tile peeks in at the right edge').toBeTruthy();
  expect((peeking?.x ?? view.width) <= view.width - 24, 'a fair part of it shows').toBe(true);
  await toTop(fresh);
  await shot(page, 'step26-edge-peek');
  // A finger swipes the shelf sideways (the page does not move) and it comes to rest on a tile.
  const rowBox = await row.boundingBox();
  if (!rowBox) throw new Error('no row');
  const pageTop = await page.getByTestId('grid').evaluate((el) => el.scrollTop);
  await swipe(page, 'left', { from: { x: Math.round(rowBox.x + rowBox.width * 0.7), y: Math.round(rowBox.y + rowBox.height * 0.4) }, distance: 160, durationMs: 300, restMs: 120 });
  await expect.poll(() => row.evaluate((el) => el.scrollLeft)).toBeGreaterThan(40);
  // Snapped: once it rests, a tile's start lies on the row's padding edge.
  await expect
    .poll(async () =>
      row.evaluate((el) => {
        const pad = parseFloat(getComputedStyle(el).scrollPaddingLeft) || 0;
        const left = el.getBoundingClientRect().left + pad;
        return Math.min(...[...el.querySelectorAll('li')].map((li) => Math.abs(li.getBoundingClientRect().left - left)));
      }),
    )
    .toBeLessThan(2);
  expect(await page.getByTestId('grid').evaluate((el) => el.scrollTop), 'a sideways swipe never scrolls the page').toBe(pageTop);
  await shot(page, 'step26-swiped');
});

test('By mood’s Change link: the moods with games, a pick fills the shelf and is kept on the device', async ({ page }) => {
  test.setTimeout(120_000);
  await setUp(page);
  await openDiscover(page);
  const mood = shelf(page, 'mood');
  await toTop(mood);
  const change = mood.getByRole('button', { name: /Change/ });
  await tap(page, await centre(change));
  const picker = mood.getByRole('group', { name: 'Pick a mood' });
  await expect(picker).toBeVisible();
  await shot(page, 'step26-mood-change');
  await tap(page, await centre(picker.getByRole('button', { name: 'Silly' })));
  await expect(mood.locator('.shelf__title')).toHaveText('By mood: Silly');
  await expect(picker).toHaveCount(0);
  const tagged = await mood.locator('[data-shelf-game]').evaluateAll((all) => all.map((li) => li.getAttribute('data-moods') ?? ''));
  expect(tagged.length).toBeGreaterThan(0);
  for (const tags of tagged) expect(tags.split(' ')).toContain('silly');
  await page.reload();
  await expect(shelf(page, 'mood').locator('.shelf__title')).toHaveText('By mood: Silly');
});

test('a shelf tile opens in the same player over the grid; Back returns to Discover', async ({ page }) => {
  test.setTimeout(120_000);
  await setUp(page, { likes: ['glow-road'], rows: ROWS });
  await openDiscover(page);
  const studio = shelf(page, 'studio');
  await toTop(studio);
  const tile = studio.locator('[data-shelf-game="s-nora000001"] .tile');
  await tap(page, await centre(tile));
  const player = page.getByTestId('grid-player');
  await expect(player).toBeVisible();
  await expect(player.getByTestId('game-card')).toHaveAttribute('data-phase', /preview|loading/, { timeout: 20_000 });
  await expect(player.getByTestId('card-sticker')).toContainText('Moth Road');
  await page.waitForTimeout(600);
  await shot(page, 'step26-player');
  await page.keyboard.press('Escape');
  await expect(player).toHaveCount(0);
  await expect(studio).toBeVisible();
});

test('the gate off: only the shelves that have games (By mood over the published catalog)', async ({ page }) => {
  test.setTimeout(120_000);
  await setUp(page, { likes: ['glow-road'], rows: ROWS });
  await openDiscover(page, '');
  await expect.poll(() => shelves(page)).toEqual(['mood']);
  await expect(page.getByTestId('classic-shelf')).toHaveCount(0);
  await noPink(page);
  await shot(page, 'step26-gate-off');
});

test('an empty shelf hides itself: nothing liked, no Remixes shelf', async ({ page }) => {
  test.setTimeout(120_000);
  await setUp(page, { rows: ROWS });
  await openDiscover(page);
  await expect.poll(() => shelves(page)).toEqual(['new', 'mood', 'studio', 'classic']);
  await toTop(shelf(page, 'studio'));
  await shot(page, 'step26-empty-shelf');
});

async function centre(locator: Locator) {
  const b = await locator.boundingBox();
  if (!b) throw new Error('no box');
  return { x: Math.round(b.x + b.width / 2), y: Math.round(b.y + b.height / 2) };
}
