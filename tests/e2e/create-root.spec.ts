import { readFileSync } from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { skipWelcome } from './helpers/welcome';

// v2.0 step 27 (`nurvkrq`, the Engine UI/UX canvas's A1): the Create tab's root. Your games first (Lite and Studio games
// together, each a small row with where it stands and, for an account, its plays and hold rate from creator stats; the row
// opens the game, a ⋯ opens the same game in Studio, a Lite game as a copy), then the starters (the Run fixture, and behind the
// catalog gate step 10's five loops) with Lite's templates as New game, then two liked games to remix (behind the gate). No
// pink on the screen; the tab's plus is ink there. `STEP27_SHOTS=<dir>` saves the screens (`step27-*`).

const shots = process.env.STEP27_SHOTS;
const shot = async (page: Page, name: string) => {
  if (shots) await page.screenshot({ path: `${shots}/${name}.png` });
};
const fixture = (name: string) => JSON.parse(readFileSync(path.resolve(__dirname, `../../packages/deck/fixtures/${name}.json`), 'utf8')) as Record<string, unknown>;
const ACCOUNT = 'seed-account';
const GUEST = 'e2e-guest-root';
const PUCK = 'c-puck000001';
const SKY = 'c-skyrun0001';
const MOTH = 's-moth000001';
const REMIX = 's-remix00001';

const BUCKETS = [0, 1, 2, 3, 5, 10, 20, 30, 60];
const UPTO = [1, 2, 3, 5, 10, 20, 30, 60, null];
/** A row of `my_games_stats` as PostgREST sends it (the last 28 days). */
const statsRow = (game: string, title: string, plays: number, holds: number, holdRate: number | null) => ({
  game,
  title,
  status: 'published',
  days: 28,
  since: '2026-10-31',
  impressions: plays * 2,
  preview_watches: plays,
  preview_ratio: 0.5,
  plays,
  play_taps: plays,
  play_rate: 0.5,
  holds,
  hold_rate: holdRate,
  replays: 0,
  replay_rate: null,
  quick_exits: 0,
  quick_exit_rate: null,
  played_returns: 0,
  comebacks: 0,
  comeback_rate: null,
  likes: 0,
  saves: 0,
  exits: BUCKETS.map((from, i) => ({ from, to: UPTO[i], left: 0, over: 0 })),
  small_sample: plays < 20,
  min_sample: 20,
  counted_until: '2026-11-27T10:00:00Z',
});

/** A guest (and, with `account`, the dev stand-in account), its likes, and the stats stand-in. */
async function setUp(page: Page, options: { likes?: string[]; stats?: unknown[] } = {}) {
  await skipWelcome(page);
  await page.addInitScript(
    ({ guest, likes, stats }) => {
      if (location.port !== '5173') return;
      if (!localStorage.getItem('sap:guest')) localStorage.setItem('sap:guest', JSON.stringify({ id: guest, createdAt: '2026-11-27T10:00:00.000Z' }));
      const at = Date.parse('2026-11-27T10:00:00.000Z');
      if (likes.length) for (const owner of [guest, 'seed-account']) localStorage.setItem(`sap:reactions:${owner}`, JSON.stringify({ v: 1, like: Object.fromEntries(likes.map((id, i) => [id, at - i * 60_000])), save: {} }));
      (window as unknown as Record<string, unknown>).__sapStatsRpc = async (fn: string) => (fn === 'my_games_stats' ? stats : fn === 'my_game_remixes' ? null : []);
    },
    { guest: GUEST, likes: options.likes ?? [], stats: options.stats ?? [] },
  );
}

/** Makes a runner in Lite (a real game, so Studio can open it) and returns the device's creations record's owner key. */
async function makeRunner(page: Page): Promise<void> {
  await page.getByTestId('create-classic').click();
  await page.locator('[data-testid="pick-template"][data-template="runner"]').click();
  await expect(page.getByTestId('create-editor')).toBeVisible();
  await page.waitForTimeout(600); // the editor's autosave (AUTOSAVE_MS 400)
}

/** On `owner`'s records: the runner as Puck Party (live) and a draft Sky Run beside it; a live Studio game and a remix draft. */
async function seedGames(page: Page, owner: string) {
  const run = fixture('run-hop');
  const mixed = fixture('mixed-frog');
  await page.evaluate(
    ({ owner, puck, sky, moth, remix, run, mixed }) => {
      const key = `sap:creations:${owner}`;
      const record = JSON.parse(localStorage.getItem(key) ?? '{"v":1,"games":[]}') as { v: number; games: Array<Record<string, unknown>> };
      const made = record.games[0] as Record<string, unknown> & { draft: Record<string, unknown> };
      const now = Date.now();
      const live = { ...made, id: puck, draft: { ...made.draft, id: puck, title: 'Puck Party' }, updatedAt: now - 60_000, published: { ...made.draft, id: puck, title: 'Puck Party' }, publishedAt: now - 60_000, submission: { state: 'live', at: now - 60_000 } };
      const draft = { ...made, id: sky, draft: { ...made.draft, id: sky, title: 'Sky Run' }, updatedAt: now - 1_000 };
      localStorage.setItem(key, JSON.stringify({ v: 1, games: [draft, live] }));
      const studio = [
        { id: moth, deck: { ...run, id: moth, title: 'Moth Road', creator: 'Sam' }, createdAt: now - 3_600_000, updatedAt: now - 120_000, from: { kind: 'starter', id: 'run-hop' }, submission: { state: 'live', at: now - 120_000 } },
        { id: remix, deck: { ...mixed, id: remix, title: 'Frog Goes to Space', creator: 'Sam', remix: { of: 's-kofi000001', chain: [{ id: 'frog-goes-to-school', creator: 'Swipe And Play', title: 'Frog Goes to School' }, { id: 's-kofi000001', creator: 'kofi', title: 'Frog Goes to Space' }] } }, createdAt: now - 7_200_000, updatedAt: now - 180_000, from: { kind: 'remix', id: 's-kofi000001' } },
      ];
      localStorage.setItem(`sap:studio:${owner}`, JSON.stringify({ v: 1, decks: studio }));
    },
    { owner, puck: PUCK, sky: SKY, moth: MOTH, remix: REMIX, run, mixed },
  );
}

const rows = (page: Page) => page.getByTestId('creation-row').evaluateAll((all) => all.map((r) => `${r.getAttribute('data-kind')}:${r.querySelector('.create__row-title')?.textContent ?? ''}`));
const item = (page: Page, id: string) => page.locator(`li[data-creation="${id}"]`);

/** No pink on the root's own screen, and nothing wider than the phone. */
async function plainScreen(page: Page) {
  const pink = await page.getByTestId('create').evaluate((root) => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--color-accent)';
    root.appendChild(probe);
    const accent = getComputedStyle(probe).color;
    probe.remove();
    const found: string[] = [];
    for (const el of root.querySelectorAll('*')) {
      const s = getComputedStyle(el);
      for (const c of [s.color, s.backgroundColor, s.borderTopColor]) if (c === accent && (el as HTMLElement).offsetParent !== null) found.push(`${el.tagName}.${el.className}`);
    }
    return found;
  });
  expect(pink, 'nothing pink on the root').toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  // The tab's plus is ink while the Create tab shows.
  const [plus, ink] = await page.locator('.tabbar__tab--create .tabbar__pill').evaluate((el) => {
    const probe = document.createElement('span');
    probe.style.backgroundColor = 'var(--color-ink)';
    document.body.appendChild(probe);
    const i = getComputedStyle(probe).backgroundColor;
    probe.remove();
    return [getComputedStyle(el).backgroundColor, i];
  });
  expect(plus).toBe(ink);
}

test.use({ viewport: { width: 375, height: 812 } });

test('a creator’s root: Lite and Studio games together, plays and hold rate, the ⋯ into Studio (a Lite game as a copy)', async ({ page }) => {
  test.setTimeout(150_000);
  await setUp(page, { stats: [statsRow(PUCK, 'Puck Party', 1312, 307, 0.234), statsRow(MOTH, 'Moth Road', 12, 2, null)] });
  await page.goto('/?create=1&account=seed&debug=1');
  await makeRunner(page);
  await seedGames(page, ACCOUNT);
  await page.goto('/?create=1&account=seed&debug=1');
  await expect(page.getByTestId('create-yours')).toBeVisible();
  await expect.poll(() => rows(page)).toEqual(['lite:Sky Run', 'lite:Puck Party', 'studio:Moth Road', 'studio:Frog Goes to Space']);
  await expect(item(page, SKY).getByTestId('creation-state')).toHaveText('Draft');
  await expect(item(page, PUCK).getByTestId('creation-state')).toHaveText('Live');
  await expect(item(page, MOTH).getByTestId('creation-state')).toHaveText('Ready');
  await expect(item(page, REMIX).getByTestId('creation-state')).toHaveText('Remix');
  await expect(item(page, REMIX)).toContainText('Remix of Frog Goes to Space by kofi');
  await expect(item(page, PUCK).getByTestId('creation-figures')).toHaveText('1,312 plays, 23% held');
  await expect(item(page, MOTH).getByTestId('creation-figures')).toHaveText('12 plays, a hold rate from 20 plays');
  await expect(item(page, SKY).getByTestId('creation-figures')).toHaveCount(0);
  await plainScreen(page);
  await shot(page, 'step27-creator');

  // The ⋯ of the live Lite game: what Studio does with it, and its stats.
  await item(page, PUCK).getByTestId('creation-more').click();
  const menu = item(page, PUCK).getByTestId('creation-menu');
  await expect(menu).toContainText('Studio opens a copy of it, card by card. This game stays as it is here.');
  await expect(menu.getByTestId('creation-stats')).toBeVisible();
  await shot(page, 'step27-menu');
  await menu.getByTestId('creation-studio').click();
  await expect(page.getByTestId('studio-world')).toBeVisible();
  await expect(page).toHaveURL(/[?&]deck=s-/);
  // Back: the root again, the copy among Your games, the Lite game as it was.
  await page.getByTestId('sub-back').first().click();
  await expect(page.getByTestId('create-yours')).toBeVisible();
  await expect.poll(async () => (await rows(page)).filter((r) => r === 'studio:Puck Party').length).toBe(1);
  await expect(item(page, PUCK).getByTestId('creation-state')).toHaveText('Live');

  // The ⋯ of a Studio game opens that same game; the row of a Lite game opens Lite's editor.
  await item(page, MOTH).getByTestId('creation-more').click();
  await expect(item(page, MOTH).getByTestId('creation-menu')).toContainText('Studio opens this game with every thing, card and rule in it.');
  await shot(page, 'step27-menu-studio');
  await item(page, MOTH).getByTestId('creation-studio').click();
  await expect(page).toHaveURL(new RegExp(`[?&]deck=${MOTH}`));
  await expect(page.getByTestId('studio-world')).toBeVisible();
  await page.getByTestId('sub-back').first().click();
  await item(page, SKY).getByTestId('creation-row').click();
  await expect(page.getByTestId('create-editor')).toBeVisible();
});

test('a new child with no games: the starters first, no empty list; a starter opens its copy', async ({ page }) => {
  test.setTimeout(90_000);
  await setUp(page);
  await page.goto('/?create=1&debug=1');
  await expect(page.getByTestId('create-starters')).toBeVisible();
  await expect(page.getByTestId('create-yours')).toHaveCount(0);
  await expect(page.getByTestId('create-empty')).toHaveCount(0);
  await expect(page.getByTestId('root-starter')).toHaveCount(1);
  await expect(page.getByTestId('root-starter')).toContainText('Frog Hop');
  await expect(page.getByTestId('create-remix')).toHaveCount(0);
  await plainScreen(page);
  await shot(page, 'step27-new-child');
  // v2.0 step 28: a starter opens Lite's three questions on the creator's copy (a Studio draft marked Lite's); its Back is the root.
  await page.getByTestId('root-starter').click();
  await expect(page.getByTestId('lite')).toHaveAttribute('data-step', 'hero', { timeout: 30_000 });
  await page.getByTestId('sub-back').first().click();
  await expect.poll(() => rows(page)).toEqual(['studio:Frog Hop']);
  await expect(page.locator('li[data-creation]').first()).toHaveAttribute('data-lite', 'true');
});

test('a guest: their games without figures, and one line on where the numbers come from', async ({ page }) => {
  test.setTimeout(90_000);
  await setUp(page, { stats: [statsRow(PUCK, 'Puck Party', 1312, 307, 0.234)] });
  await page.goto('/?create=1&debug=1');
  await makeRunner(page);
  await seedGames(page, GUEST);
  await page.goto('/?create=1&debug=1');
  await expect.poll(() => rows(page)).toEqual(['lite:Sky Run', 'lite:Puck Party', 'studio:Moth Road', 'studio:Frog Goes to Space']);
  await expect(page.getByTestId('creation-figures')).toHaveCount(0);
  await expect(page.getByTestId('create-yours')).toContainText('Plays and hold rate show here once you sign in and publish a game.');
  await shot(page, 'step27-guest');
});

test('behind the catalog gate: the five loops among the starters, and remix one you liked (with likes and without)', async ({ page }) => {
  test.setTimeout(120_000);
  await setUp(page, { likes: ['pearl-dive', 'glow-road', 'puff-flyer'] });
  await page.goto('/?create=1&debug=1&catalog=v2');
  await expect(page.getByTestId('root-starter')).toHaveCount(6);
  expect(await page.getByTestId('root-starter').evaluateAll((all) => all.map((a) => a.getAttribute('data-starter')))).toEqual(['run-hop', 'catalog-puff-flyer', 'catalog-neon-rhythm-run', 'catalog-hilltop-buggy', 'catalog-owlet-sling', 'catalog-glow-snake-arena']);
  const remix = page.getByTestId('create-remix');
  await expect(remix.getByTestId('remix-pick')).toHaveCount(2);
  expect(await remix.getByTestId('remix-pick').evaluateAll((all) => all.map((a) => a.getAttribute('data-game')))).toEqual(['pearl-dive', 'glow-road']);
  await plainScreen(page);
  await remix.scrollIntoViewIfNeeded();
  await shot(page, 'step27-remix-likes');
  await page.getByTestId('create-starters').scrollIntoViewIfNeeded();
  await shot(page, 'step27-starters-gated');
  // A pick is step 22's door: Studio makes the remixer's own credited copy.
  await remix.getByTestId('remix-pick').first().click();
  await expect(page.getByTestId('studio-world')).toBeVisible({ timeout: 30_000 });
  await expect(page.getByTestId('studio-remix-credit')).toContainText('Pearl Dive');
});

test('behind the gate with no likes: one line on how the remix list fills; the gate off: no remix section, the Run starter alone', async ({ page }) => {
  test.setTimeout(90_000);
  await setUp(page);
  await page.goto('/?create=1&debug=1&catalog=v2');
  const remix = page.getByTestId('create-remix');
  await expect(remix).toHaveAttribute('data-picks', '0');
  await expect(remix).toContainText('Like a game in the feed (a double tap) and it shows up here, ready to remix.');
  await remix.scrollIntoViewIfNeeded();
  await shot(page, 'step27-remix-none');
  await page.goto('/?create=1&debug=1');
  await expect(page.getByTestId('create-starters')).toBeVisible();
  await expect(page.getByTestId('create-remix')).toHaveCount(0);
  await expect(page.getByTestId('root-starter')).toHaveCount(1);
  await shot(page, 'step27-gate-off');
});
